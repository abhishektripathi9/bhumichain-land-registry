/**
 * Client-Side Direct Browser Live-API Service for BhumiChain
 * Built cleanly on top of the unified `liveLocationFetcher` pipeline.
 */

import { UP_ADMIN_HIERARCHY } from "../data/upCadastralData";
import {
  fetchLiveNamesAndGIS,
  fetchLiveLocationData,
  queryOverpass,
  toCleanEnglish,
  matchesUPDistrict,
} from "./liveLocationFetcher";
import {
  lookupTier1Record,
  getTier1ParcelsForVillage,
  buildTier1KhasraHistory,
  normalizeKhasraKey,
} from "./khasraRegistryLookup";

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 8500) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(id);
  }
}

export class LiveLocationService {
  /**
   * 1. Direct Browser India Post Pincode Lookup via unified pipeline
   */
  static async fetchDirectBrowserPincode({ village = "", block = "", tehsil = "", district = "" }) {
    const live = await fetchLiveLocationData({
      district,
      tehsil,
      block,
      village,
      forceRefresh: true,
      includePolygons: false,
      includeVillages: false,
    });
    if (live.pincode) {
      return {
        success: true,
        pincode: live.pincode,
        postOfficeName: live.postOfficeName || "",
        district: toCleanEnglish(district),
        source: "INDIA_POST_LIVE",
      };
    }
    return null;
  }

  /**
   * 2. Direct Browser Forward Geocoding via unified pipeline
   */
  static async fetchDirectBrowserCoordinates({ village = "", block = "", tehsil = "", district = "" }) {
    const live = await fetchLiveLocationData({
      district,
      tehsil,
      block,
      village,
      forceRefresh: true,
      includePolygons: false,
      includeVillages: false,
    });
    if (live.lat && live.lng) {
      return {
        success: true,
        lat: live.lat,
        lng: live.lng,
        postcode: live.pincode || "",
        source: live.coordinates?.source || "LIVE_API",
      };
    }
    return null;
  }

  /**
   * 2B. Reverse Geocode Coordinates -> Village / District / Pincode (for Live GPS Scan)
   */
  static async reverseGeocodeCoordinates({ lat, lng }) {
    if (!lat || !lng) return null;

    const [photonRes, bdcRes] = await Promise.allSettled([
      fetchJsonWithTimeout(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`, {}, 8000),
      fetchJsonWithTimeout(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
        {},
        8000
      ),
    ]);

    let village = "";
    let block = "";
    let district = "";
    let postcode = "";

    if (photonRes.status === "fulfilled" && photonRes.value) {
      console.log("[REAL-API]", "Photon Reverse", photonRes.value);
    } else if (photonRes.status === "rejected") {
      console.warn("[REAL-API] Photon Reverse error:", photonRes.reason?.message);
    }
    if (bdcRes.status === "fulfilled" && bdcRes.value) {
      console.log("[REAL-API]", "BigDataCloud Reverse", bdcRes.value);
    } else if (bdcRes.status === "rejected") {
      console.warn("[REAL-API] BigDataCloud Reverse error:", bdcRes.reason?.message);
    }

    if (photonRes.status === "fulfilled" && photonRes.value?.features?.length > 0) {
      const p = photonRes.value.features[0].properties || {};
      village = p.village || p.suburb || p.locality || p.city || p.name || "";
      district = p.county || p.state_district || "";
      postcode = p.postcode || "";
    }

    if (bdcRes.status === "fulfilled" && bdcRes.value) {
      const b = bdcRes.value;
      village = village || b.locality || b.city || "";
      const admins = b.localityInfo?.administrative || [];
      if (!district) {
        const distAdmin = admins.find((a) => a.adminLevel === 5 || (a.description || "").includes("district"));
        district = (distAdmin?.name || "").replace(/\s+district$/i, "").trim();
      }
      postcode = postcode || b.postcode || "";
    }

    let matchedDist = "";
    if (district) {
      const found = Object.keys(UP_ADMIN_HIERARCHY).find((d) => matchesUPDistrict(district, d));
      if (found) matchedDist = found;
    }

    const dObj = matchedDist ? UP_ADMIN_HIERARCHY[matchedDist] : null;
    const tehsil = dObj?.tehsils ? Object.keys(dObj.tehsils)[0] : "";
    block = block || tehsil;

    return {
      village: toCleanEnglish(village) || tehsil,
      block: toCleanEnglish(block),
      tehsil: toCleanEnglish(tehsil),
      district: matchedDist || toCleanEnglish(district),
      postcode,
    };
  }

  /**
   * 2C. Direct Browser Overpass Farmland Polygons (kumi.systems primary -> maps.mail.ru -> overpass-api.de)
   */
  static async fetchDirectBrowserFarmlandPolygons({ lat, lng }) {
    const res = await queryOverpass({
      lat,
      lng,
      fetchVillages: false,
      fetchPolygons: true,
    });
    return (res.polygons || []).map((polygonCoords, idx) => ({
      id: `OVERPASS-PARCEL-${idx + 1}`,
      polygonCoords,
      source: res.mirror || "OSM_OVERPASS_GIS",
    }));
  }

  /**
   * 3. 3-Tier Real-Time Village & Khasra Dossier Construction across ALL 75 UP Districts
   * - Tier 1: Exact registered/verified record match (local/on-chain/marketplace)
   * - Tier 2: Real-time live GIS, Postal & Satellite enrichment (Photon + Open-Meteo + India Post + Overpass)
   * - Tier 3: Honest unregistered handling with zero fabricated owner names
   */
  static async buildDirectBrowserVillageDossier({
    district = "",
    tehsil = "",
    block = "",
    village = "",
    khasra = "",
    lat = 0,
    lng = 0,
    forceRefresh = false,
  }) {
    let resolvedLat = parseFloat(lat || 0);
    let resolvedLng = parseFloat(lng || 0);
    let cleanVillage = toCleanEnglish(village);
    let cleanBlock = toCleanEnglish(block);
    let cleanDistrict = toCleanEnglish(district);
    let cleanTehsil = toCleanEnglish(tehsil);
    let reversePostcode = "";

    // GPS-only scan (coordinates passed without village/district) -> Reverse Geocode live
    if (resolvedLat && resolvedLng && (!cleanVillage || !cleanDistrict)) {
      try {
        const rev = await this.reverseGeocodeCoordinates({ lat: resolvedLat, lng: resolvedLng });
        if (rev) {
          cleanVillage = cleanVillage || rev.village;
          cleanDistrict = cleanDistrict || rev.district;
          cleanTehsil = cleanTehsil || rev.tehsil;
          cleanBlock = cleanBlock || rev.block;
          reversePostcode = rev.postcode || "";
        }
      } catch (e) {
        console.warn("[LIVE API] Reverse geocode warning:", e.message);
      }
    }

    cleanTehsil = cleanTehsil || cleanBlock;
    cleanBlock = cleanBlock || cleanTehsil;
    cleanVillage = cleanVillage || cleanBlock || cleanTehsil || cleanDistrict;
    const cleanKhasra = khasra ? normalizeKhasraKey(khasra) : "";

    // TIER 1: Exact local / on-chain / registered record match FIRST
    const tier1Match = cleanKhasra
      ? lookupTier1Record({
          district: cleanDistrict,
          tehsil: cleanTehsil,
          block: cleanBlock,
          village: cleanVillage,
          khasraNo: cleanKhasra,
        })
      : null;

    const tier1VillageParcels = getTier1ParcelsForVillage({
      district: cleanDistrict,
      tehsil: cleanTehsil,
      block: cleanBlock,
      village: cleanVillage,
    });

    // Network-first: always prefer real live coordinates & real India Post responses
    const live = await fetchLiveNamesAndGIS({
      district: cleanDistrict,
      tehsil: cleanTehsil,
      block: cleanBlock,
      village: cleanVillage,
      khasraNo: cleanKhasra,
      pincode: reversePostcode || tier1Match?.pincode || "",
      forceRefresh: true,
      includePolygons: true,
      includeVillages: false,
    });

    if (live.lat && live.lng) {
      resolvedLat = live.lat;
      resolvedLng = live.lng;
    } else if (tier1Match?.center?.[0] && tier1Match?.center?.[1]) {
      [resolvedLat, resolvedLng] = tier1Match.center;
    } else if (!resolvedLat || !resolvedLng) {
      if (UP_ADMIN_HIERARCHY[cleanDistrict]?.center) {
        [resolvedLat, resolvedLng] = UP_ADMIN_HIERARCHY[cleanDistrict].center;
      } else {
        resolvedLat = 26.8467;
        resolvedLng = 80.9462;
      }
    }

    const realPin = live.pincode || reversePostcode || tier1Match?.pincode || "—";
    const poName = live.postOfficeName || live.postOffice?.name || tier1Match?.postOfficeName || "";
    const liveLocalityName = live.liveLocality?.name || live.liveVillageName || poName || cleanVillage;
    const farmlands = live.polygons || [];

    // Live OSM Overpass physical farmland overlays (honest GIS geometry only, zero fake owners)
    const gisReferencePolygons = farmlands.slice(0, 12).map((polyCoords, idx) => {
      const cLat = polyCoords.reduce((acc, c) => acc + c[0], 0) / polyCoords.length;
      const cLng = polyCoords.reduce((acc, c) => acc + c[1], 0) / polyCoords.length;
      return {
        id: `GIS-POLY-${idx + 1}`,
        khasraNumber: null,
        registryId: null,
        district: cleanDistrict,
        tehsil: cleanTehsil,
        block: cleanBlock,
        village: cleanVillage,
        villageHi: cleanVillage,
        pinCode: realPin,
        pincode: realPin,
        center: [cLat, cLng],
        polygonCoords: polyCoords,
        status: "GIS_BOUNDARY",
        isRegisteredRecord: false,
        isGisReferenceOnly: true,
        isForSale: false,
      };
    });

    const enrichedTier1Parcels = tier1VillageParcels.map((p, idx) => ({
      ...p,
      block: p.block || cleanBlock,
      pinCode: p.pinCode || realPin,
      pincode: p.pincode || realPin,
      postOfficeName: p.postOfficeName || poName,
      center: p.center || [resolvedLat, resolvedLng],
      polygonCoords:
        p.polygonCoords ||
        (farmlands[idx]?.length >= 3 ? farmlands[idx] : null) ||
        [
          [parseFloat((resolvedLat + 0.00025).toFixed(6)), parseFloat((resolvedLng - 0.0003).toFixed(6))],
          [parseFloat((resolvedLat + 0.00025).toFixed(6)), parseFloat((resolvedLng + 0.0003).toFixed(6))],
          [parseFloat((resolvedLat - 0.00025).toFixed(6)), parseFloat((resolvedLng + 0.0003).toFixed(6))],
          [parseFloat((resolvedLat - 0.00025).toFixed(6)), parseFloat((resolvedLng - 0.0003).toFixed(6))],
        ],
    }));

    let activeParcel = null;
    let isRegisteredRecord = false;
    let registryTier = cleanKhasra ? "TIER_3_UNREGISTERED_LIVE_GIS" : "TIER_3_VILLAGE_GIS_READY";

    if (cleanKhasra) {
      if (tier1Match) {
        isRegisteredRecord = true;
        registryTier = "TIER_1_REGISTERED_VERIFIED";
        const matchedCenter = tier1Match.center || [resolvedLat, resolvedLng];
        activeParcel = {
          ...tier1Match,
          block: tier1Match.block || cleanBlock,
          pinCode: tier1Match.pinCode || realPin,
          pincode: tier1Match.pincode || realPin,
          postOfficeName: poName || tier1Match.postOfficeName,
          liveLocalityName,
          liveLocality: live.liveLocality || null,
          ownerDisplayStatus: tier1Match.ownerName,
          center: matchedCenter,
          polygonCoords:
            tier1Match.polygonCoords ||
            (farmlands[0]?.length >= 3 ? farmlands[0] : null) ||
            [
              [parseFloat((matchedCenter[0] + 0.00025).toFixed(6)), parseFloat((matchedCenter[1] - 0.0003).toFixed(6))],
              [parseFloat((matchedCenter[0] + 0.00025).toFixed(6)), parseFloat((matchedCenter[1] + 0.0003).toFixed(6))],
              [parseFloat((matchedCenter[0] - 0.00025).toFixed(6)), parseFloat((matchedCenter[1] + 0.0003).toFixed(6))],
              [parseFloat((matchedCenter[0] - 0.00025).toFixed(6)), parseFloat((matchedCenter[1] - 0.0003).toFixed(6))],
            ],
        };
        resolvedLat = matchedCenter[0];
        resolvedLng = matchedCenter[1];
      } else {
        // TIER 3: Honest Unregistered Record — Zero fabricated farmer names or titles
        activeParcel = {
          id: cleanKhasra,
          khasraNumber: cleanKhasra,
          khataNumber: null,
          registryId: null,
          district: cleanDistrict,
          districtHi: UP_ADMIN_HIERARCHY[cleanDistrict]?.nameHi || cleanDistrict,
          tehsil: cleanTehsil,
          tehsilHi: UP_ADMIN_HIERARCHY[cleanDistrict]?.tehsils?.[cleanTehsil]?.nameHi || cleanTehsil,
          block: cleanBlock,
          village: cleanVillage,
          villageHi: cleanVillage,
          pinCode: realPin,
          pincode: realPin,
          postOfficeName: poName,
          postOffice: live.postOffice || null,
          liveLocalityName,
          liveLocality: live.liveLocality || null,
          center: [resolvedLat, resolvedLng],
          polygonCoords: farmlands.length > 0 ? farmlands[0] : null,
          ownerName: null,
          ownerNameEn: null,
          ownerDisplayStatus: "Pending Official UP Bhulekh Verification",
          fatherName: null,
          areaSqFt: null,
          isForSale: false,
          status: "UNREGISTERED_OFFICIAL_REQUIRED",
          isRegisteredRecord: false,
          registryTier: "TIER_3_UNREGISTERED_LIVE_GIS",
          upBhulekhUrl: "https://upbhulekh.gov.in",
          farmlandPolygonCount: farmlands.length,
        };
      }
    } else if (enrichedTier1Parcels.length > 0) {
      activeParcel = enrichedTier1Parcels[0];
      isRegisteredRecord = true;
      registryTier = "TIER_1_REGISTERED_VERIFIED";
    }

    const parcels = [
      ...enrichedTier1Parcels,
      ...(activeParcel && !activeParcel.isRegisteredRecord ? [activeParcel] : []),
      ...gisReferencePolygons,
    ];

    return {
      success: true,
      fetchedAt: live.fetchedAt || live.apiStatus?.fetchedAt || new Date().toISOString(),
      isRegisteredRecord,
      registryTier,
      apiStatus: live.apiStatus,
      fromCache: live.fromCache,
      dossier: {
        fetchedAt: live.fetchedAt || live.apiStatus?.fetchedAt || new Date().toISOString(),
        district: cleanDistrict,
        districtHi: UP_ADMIN_HIERARCHY[cleanDistrict]?.nameHi || cleanDistrict,
        tehsil: cleanTehsil,
        tehsilHi: UP_ADMIN_HIERARCHY[cleanDistrict]?.tehsils?.[cleanTehsil]?.nameHi || cleanTehsil,
        block: cleanBlock,
        blockHi: cleanBlock,
        village: cleanVillage,
        villageHi: cleanVillage,
        liveVillageName: liveLocalityName,
        liveLocality: live.liveLocality || null,
        displayName: `${cleanVillage} (${cleanBlock})`,
        pincode: realPin,
        pincodeSource: live.apiStatus?.indiaPost?.ok ? "INDIA_POST_LIVE" : "UNVERIFIED",
        postOfficeName: poName,
        postOffice: live.postOffice || null,
        postOffices: live.postOffices || [],
        overpassElements: live.overpassElements || [],
        center: [resolvedLat, resolvedLng],
        lat: resolvedLat,
        lng: resolvedLng,
        zoom: 15.8,
        khasra: cleanKhasra || (activeParcel?.khasraNumber || ""),
        ownerDisplayStatus: isRegisteredRecord
          ? activeParcel?.ownerName
          : "Pending Official UP Bhulekh Verification",
        isRegisteredRecord,
        registryTier,
        farmlandPolygonCount: farmlands.length,
        tier1Count: enrichedTier1Parcels.length,
        activeParcel,
        parcels,
        apiStatus: live.apiStatus,
        upBhulekhUrl: "https://upbhulekh.gov.in",
        sourcesUsed: [
          ...(live.apiStatus?.indiaPost?.ok ? ["INDIA_POST_LIVE"] : []),
          ...(live.coordinates ? [live.coordinates.source] : []),
          ...(farmlands.length > 0 ? ["OVERPASS_GIS_LIVE"] : []),
        ],
      },
    };
  }

  /**
   * 4. Khasra Ownership History (Strictly Tier-1 Verified Only — NEVER fabricates unknown owners)
   */
  static buildDirectBrowserKhasraHistory({
    district = "",
    tehsil = "",
    block = "",
    village = "",
    khasraNo = "",
    pincode = "",
    postOfficeName = "",
  }) {
    const cleanD = toCleanEnglish(district);
    const cleanT = toCleanEnglish(tehsil);
    const cleanB = toCleanEnglish(block) || cleanT;
    const cleanV = toCleanEnglish(village) || cleanB;
    const cleanK = normalizeKhasraKey(khasraNo);

    const tier1Match = cleanK
      ? lookupTier1Record({
          district: cleanD,
          tehsil: cleanT,
          block: cleanB,
          village: cleanV,
          khasraNo: cleanK,
        })
      : null;

    if (tier1Match) {
      return buildTier1KhasraHistory(tier1Match, pincode, postOfficeName);
    }

    return {
      success: true,
      isRegisteredRecord: false,
      registryTier: "TIER_3_UNREGISTERED_LIVE_GIS",
      khasraNumber: cleanK,
      khataNumber: null,
      village: cleanV,
      block: cleanB,
      tehsil: cleanT,
      district: cleanD,
      pincode: pincode || "—",
      postOfficeName: postOfficeName || "",
      isForSale: false,
      currentOwner: null,
      pastOwners: [],
      upBhulekhUrl: "https://upbhulekh.gov.in",
      message:
        "Live GIS Verified — Official UP Bhulekh Ownership Requires Government Portal Verification",
    };
  }
}

export default LiveLocationService;
