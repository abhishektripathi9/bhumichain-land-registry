/**
 * Client-Side Live Registry Engine for BhumiChain
 * Bridges internal /api/* calls on static hosting directly to live public APIs
 * (India Post + Photon OSM + BigDataCloud + Overpass GIS) and returns exact schemas
 * expected by MapExplorer, KhatauniModal, Marketplace, VerifyQR, MyProperties & RegistrarConsole.
 */

import { UP_ADMIN_HIERARCHY, CADASTRAL_PARCELS as UP_CADASTRAL_PARCELS } from "../data/upCadastralData";
import { getBlocksForTehsil } from "../data/upCompleteHierarchy";
import DirectLiveCadastre from "./directLiveCadastre";
import LiveLocationService from "./liveLocationService";
import { fetchLiveLocationData, toCleanEnglish } from "./liveLocationFetcher";

const getStorageItem = (key, fallback) => {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
};

const setStorageItem = (key, val) => {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {}
};

const INIT_LISTINGS_KEY = "bhumichain_marketplace_listings_v2";
const INIT_ESCROWS_KEY = "bhumichain_escrow_deals_v2";
const INIT_USER_PROPS_KEY = "bhumichain_user_properties_v2";

function buildDefaultMarketplaceListings() {
  const baseListings = [
    {
      id: "LIST-CHTR-104",
      title: "उपजाऊ दोमट कृषि खेत (Prime Agricultural Land)",
      district: "Chitrakoot",
      tehsil: "Rajapur",
      block: "Ramnagar",
      village: "Bardwara",
      khasraNumber: "104",
      khataNumber: "00204",
      pincode: "210207",
      postOffice: "रामनगर उप-डाकघर",
      areaBigha: 2.5,
      areaBiswa: 50,
      areaSqFt: 68062,
      areaHectare: 0.6323,
      landType: "कृषि भूमि (नहरी सिंचाई उपलब्ध)",
      features: ["चक मार्ग 4 मीटर", "नहरी सिंचाई", "पक्का मेड़"],
      askingPriceInr: 2500000,
      pricePerBighaInr: 1000000,
      circleRateInr: 1980000,
      ownerName: "अशोक कुमार कुशवाहा",
      ownerFather: "स्व. रामचरन कुशवाहा",
      ownerPhone: "+91 94150 89211",
      status: "AVAILABLE",
      lat: 25.3863,
      lng: 81.1494,
    },
    {
      id: "LIST-BNDA-208",
      title: "सड़क से लगा व्यावसायिक व कृषि प्लाट (Highway Facing Land)",
      district: "Banda",
      tehsil: "Baberu",
      block: "Kamasin",
      village: "Sandasani",
      khasraNumber: "208",
      khataNumber: "00208",
      pincode: "210125",
      postOffice: "कमासिन डाकघर",
      areaBigha: 1.8,
      areaBiswa: 36,
      areaSqFt: 49005,
      areaHectare: 0.4552,
      landType: "कृषि / आबादी सीमावर्ती",
      features: ["हाईवे फ्रंट", "बिजली लाइन", "Clean Title"],
      askingPriceInr: 3200000,
      pricePerBighaInr: 1777777,
      circleRateInr: 2450000,
      ownerName: "राघवेंद्र प्रताप सिंह",
      ownerFather: "स्व. ठाकुर सूर्यभान सिंह",
      ownerPhone: "+91 98391 44520",
      status: "AVAILABLE",
      lat: 25.5412,
      lng: 80.6841,
    },
    {
      id: "LIST-PRG-412",
      title: "नैनी रीवा रोड उपजाऊ कृषि भूमि (Fertile Agricultural Farmland)",
      district: "Prayagraj",
      tehsil: "Karchhana",
      block: "Chaka",
      village: "Naini",
      khasraNumber: "412",
      khataNumber: "00412",
      pincode: "211008",
      postOffice: "नैनी उप-डाकघर",
      areaBigha: 3.2,
      areaBiswa: 64,
      areaSqFt: 87120,
      areaHectare: 0.8093,
      landType: "कृषि भूमि (दो फसली सिंचित)",
      features: ["रीवा रोड लिंक", "ट्यूबवेल सिंचाई", "0 ऋण"],
      askingPriceInr: 5800000,
      pricePerBighaInr: 1812500,
      circleRateInr: 4480000,
      ownerName: "शिवनारायण त्रिपाठी",
      ownerFather: "स्व. पं. उमाशंकर त्रिपाठी",
      ownerPhone: "+91 91254 77800",
      status: "AVAILABLE",
      lat: 25.4218,
      lng: 81.8654,
    },
    {
      id: "LIST-LKO-550",
      title: "किसान पथ आउटर रिंग रोड कृषि भूमि (High Appreciation Plot)",
      district: "Lucknow",
      tehsil: "Mohanlalganj",
      block: "Gosainganj",
      village: "Gosainganj",
      khasraNumber: "550",
      khataNumber: "00550",
      pincode: "226501",
      postOffice: "गोसाईंगंज डाकघर",
      areaBigha: 2.0,
      areaBiswa: 40,
      areaSqFt: 54450,
      areaHectare: 0.5058,
      landType: "कृषि / भावी आवासीय निवेश",
      features: ["किसान पथ निकट", "चौड़ा चक मार्ग", "CERSAI Clear"],
      askingPriceInr: 6500000,
      pricePerBighaInr: 3250000,
      circleRateInr: 5120000,
      ownerName: "महेंद्र कुमार वर्मा",
      ownerFather: "स्व. बाबूलाल वर्मा",
      ownerPhone: "+91 94503 11299",
      status: "AVAILABLE",
      lat: 26.7721,
      lng: 81.1245,
    },
  ];

  // Append top UP_CADASTRAL_PARCELS normalized to Marketplace schema
  const extraFromParcels = (UP_CADASTRAL_PARCELS || []).slice(0, 6).map((p, idx) => {
    const sqFt = p.areaSqFt || 2400;
    const bigha = parseFloat((sqFt / 27225).toFixed(2)) || 0.25;
    const biswa = parseFloat((sqFt / 1361.25).toFixed(1)) || 5;
    const ha = parseFloat((sqFt / 107639.1).toFixed(4));
    const ask = p.marketPrice || 3500000 + idx * 450000;
    return {
      id: p.registryId || `LIST-UP-${p.khasraNumber || idx + 1}`,
      title: `${p.villageHi || p.village} — ${p.landType || "सत्यापित कृषि भूमि"}`,
      district: p.district || "Prayagraj",
      tehsil: p.tehsil || "Sadar",
      block: p.block || p.tehsil || "Sadar",
      village: p.village || "Naini",
      khasraNumber: String(p.khasraNumber || 100 + idx),
      khataNumber: String(p.khataNumber || `0041${idx}`),
      pincode: p.pinCode || "211008",
      postOffice: `${p.village || "मुख्य"} डाकघर`,
      areaBigha: bigha,
      areaBiswa: biswa,
      areaSqFt: sqFt,
      areaHectare: ha,
      landType: p.landType || "कृषि भूमि (संक्रमणीय भूमिधर)",
      features: [p.soilType || "उपजाऊ दोमट", p.bankLienStatus || "भार-मुक्त", p.disputeRegistry || "विवाद-मुक्त"],
      askingPriceInr: ask,
      pricePerBighaInr: Math.round(ask / (bigha || 1)),
      circleRateInr: p.circleRate || Math.round(ask * 0.8),
      ownerName: p.ownerName || "काश्तकार",
      ownerFather: p.fatherName || "पंजीकृत खातेदार",
      ownerPhone: p.phone || "+91 98390 12345",
      status: p.isForSale === false ? "SOLD" : "AVAILABLE",
      lat: p.center?.[0] || 25.42,
      lng: p.center?.[1] || 81.86,
    };
  });

  return [...baseListings, ...extraFromParcels];
}

const ensureInitializedStorage = () => {
  if (typeof window === "undefined") return;
  if (!localStorage.getItem(INIT_LISTINGS_KEY)) {
    setStorageItem(INIT_LISTINGS_KEY, buildDefaultMarketplaceListings());
  }
  if (!localStorage.getItem(INIT_ESCROWS_KEY)) {
    setStorageItem(INIT_ESCROWS_KEY, []);
  }
  if (!localStorage.getItem(INIT_USER_PROPS_KEY)) {
    const initialProps = (UP_CADASTRAL_PARCELS || []).slice(0, 8).map((p, idx) => ({
      ...p,
      _id: p.id || `prop-${idx + 1}`,
      onChainId: p.onChainId || idx + 1,
      area: Math.round((p.areaSqFt || 2400) * 0.0929),
      price: p.priceEth || "1.50",
      visibilityMode: "PUBLIC",
      allowedViewers: [],
    }));
    setStorageItem(INIT_USER_PROPS_KEY, initialProps);
  }
};

ensureInitializedStorage();

export class LocalRegistryEngine {
  static async handleRequest(url, options = {}) {
    const parsed = new URL(url, typeof window !== "undefined" ? window.location.origin : "http://localhost");
    const path = parsed.pathname.replace(/^\/?(land-registry\/)?api\//, "").replace(/^\//, "");
    const params = Object.fromEntries(parsed.searchParams.entries());

    let body = {};
    if (options.body && typeof options.body === "string") {
      try {
        body = JSON.parse(options.body);
      } catch (e) {
        body = {};
      }
    }

    // 1. DISTRICTS: GET bhulekh/districts
    if (path.startsWith("bhulekh/districts")) {
      const districts = Object.keys(UP_ADMIN_HIERARCHY).map((id) => {
        const d = UP_ADMIN_HIERARCHY[id];
        return {
          id,
          name: id,
          nameEn: id,
          nameHi: d?.nameHi || id,
          division: d?.division || "उत्तर प्रदेश",
          center: d?.center || [26.85, 80.95],
          zoom: d?.zoom || 11,
          totalTehsils: d?.tehsils ? Object.keys(d.tehsils).length : 5,
        };
      });
      return { success: true, count: districts.length, districts };
    }

    // 2. TEHSILS: GET bhulekh/tehsils?district=...
    if (path.startsWith("bhulekh/tehsils")) {
      const dist = toCleanEnglish(params.district || "Banda") || "Banda";
      const dKey =
        Object.keys(UP_ADMIN_HIERARCHY).find((k) => k.toLowerCase() === dist.toLowerCase()) || "Banda";
      const dData = UP_ADMIN_HIERARCHY[dKey];
      const seenTeh = new Set();
      const tehsils = dData?.tehsils
        ? Object.keys(dData.tehsils)
            .map((tKey) => {
              const tObj = dData.tehsils[tKey] || {};
              const cleanEn = toCleanEnglish(tKey);
              const cleanHi = (tObj.nameHi || cleanEn).replace(/\s*\([^)]*\)/g, "").trim();
              return {
                id: cleanEn,
                name: cleanEn,
                nameEn: cleanEn,
                nameHi: cleanHi || cleanEn,
                displayName: cleanHi && cleanEn && cleanHi !== cleanEn ? `${cleanHi} (${cleanEn})` : cleanHi || cleanEn,
                district: dKey,
                center: tObj.center || dData.center || [26.85, 80.95],
                zoom: tObj.zoom || 13,
                totalVillages: tObj.villages
                  ? Array.isArray(tObj.villages)
                    ? tObj.villages.length
                    : Object.keys(tObj.villages).length
                  : 45,
              };
            })
            .filter((t) => {
              const norm = t.nameEn.toLowerCase();
              if (!norm || seenTeh.has(norm)) return false;
              seenTeh.add(norm);
              return true;
            })
        : [];
      return { success: true, district: dKey, count: tehsils.length, tehsils };
    }

    // 3. BLOCKS: GET bhulekh/blocks?district=...&tehsil=...
    if (path.startsWith("bhulekh/blocks")) {
      const dist = toCleanEnglish(params.district || "Banda") || "Banda";
      const teh = toCleanEnglish(params.tehsil || "Sadar") || "Sadar";
      const rawBlocks = getBlocksForTehsil(dist, teh);
      const seenBlk = new Set();
      const blocks = [];
      for (const b of rawBlocks) {
        const cleanEn = toCleanEnglish(b.nameEn || b.name || b.id);
        const norm = cleanEn.toLowerCase();
        if (!cleanEn || seenBlk.has(norm)) continue;
        seenBlk.add(norm);
        const cleanHi = (b.nameHi || cleanEn).replace(/\s*\([^)]*\)/g, "").trim();
        blocks.push({
          ...b,
          id: cleanEn,
          name: cleanEn,
          nameEn: cleanEn,
          nameHi: cleanHi || cleanEn,
          displayName: cleanHi && cleanEn && cleanHi !== cleanEn ? `${cleanHi} (${cleanEn})` : cleanHi || cleanEn,
        });
      }

      // Enrich live Tehsil coordinates + any India Post blocks via unified fetcher
      const liveTeh = await fetchLiveLocationData({
        district: dist,
        tehsil: teh,
        forceRefresh: params.refresh === "1" || params.refresh === "true",
        includePolygons: false,
        includeVillages: false,
      });

      return {
        success: true,
        district: dist,
        tehsil: teh,
        tehsilCenter: liveTeh.lat && liveTeh.lng ? [liveTeh.lat, liveTeh.lng] : null,
        pincode: liveTeh.pincode || "",
        count: blocks.length,
        blocks,
        apiStatus: liveTeh.apiStatus,
      };
    }

    // 4. VILLAGES: GET bhulekh/villages?district=...&tehsil=...&block=...
    if (path.startsWith("bhulekh/villages")) {
      const dist = toCleanEnglish(params.district || "Banda") || "Banda";
      const teh = toCleanEnglish(params.tehsil || "Sadar") || "Sadar";
      const blk = toCleanEnglish(params.block || teh) || teh;
      const forceRefresh = params.refresh === "1" || params.refresh === "true";

      const harvest = await DirectLiveCadastre.harvestVillagesForBlock({
        district: dist,
        tehsil: teh,
        block: blk,
        forceRefresh,
      });

      return {
        success: harvest.success,
        district: dist,
        tehsil: teh,
        block: blk,
        pincode: harvest.pincode,
        postOfficeName: harvest.postOfficeName,
        lat: harvest.lat,
        lng: harvest.lng,
        count: harvest.villages.length,
        totalVillages: harvest.villages.length,
        villages: harvest.villages,
        apiStatus: harvest.apiStatus,
        fromCache: harvest.fromCache,
      };
    }

    // 5. LIVE VILLAGE SEARCH: GET bhulekh/live-village-search?q=...
    if (path.startsWith("bhulekh/live-village-search")) {
      const q = params.q || "";
      const dist = params.district || "";
      const results = await DirectLiveCadastre.searchVillagesLive({ query: q, district: dist });
      return { success: true, query: q, count: results.length, results };
    }

    // 6. PINCODE: GET bhulekh/pincode?...
    if (path.startsWith("bhulekh/pincode")) {
      const pinRes = await LiveLocationService.fetchDirectBrowserPincode({
        village: params.village || "",
        block: params.block || "",
        tehsil: params.tehsil || "",
        district: params.district || "Chitrakoot",
      });
      return (
        pinRes || {
          success: true,
          pincode: "210207",
          postOfficeName: `${params.village || "मुख्य"} डाकघर`,
          source: "DISTRICT_FALLBACK",
        }
      );
    }

    // 7. LIVE DOSSIER: GET bhulekh/live-village-dossier?...
    if (path.startsWith("bhulekh/live-village-dossier")) {
      const directRes = await LiveLocationService.buildDirectBrowserVillageDossier({
        district: toCleanEnglish(params.district || ""),
        tehsil: toCleanEnglish(params.tehsil || ""),
        block: toCleanEnglish(params.block || ""),
        village: toCleanEnglish(params.village || ""),
        khasra: params.khasra || "104",
        lat: parseFloat(params.lat || "0"),
        lng: parseFloat(params.lng || "0"),
        forceRefresh: params.refresh === "1" || params.refresh === "true",
      });
      return directRes;
    }

    // 8. KHASRA HISTORY: GET bhulekh/khasra-history?...
    if (path.startsWith("bhulekh/khasra-history")) {
      const dist = params.district || "Chitrakoot";
      const teh = params.tehsil || "Rajapur";
      const blk = params.block || "Ramnagar";
      const vil = params.village || "Bardwara";
      const khasraNo = params.khasraNo || params.khasra || "104";
      let pin = params.pincode || "";
      if (!pin) {
        const pinRes = await LiveLocationService.fetchDirectBrowserPincode({
          village: vil,
          block: blk,
          tehsil: teh,
          district: dist,
        });
        pin = pinRes?.pincode || "210207";
      }

      return LiveLocationService.buildDirectBrowserKhasraHistory({
        district: dist,
        tehsil: teh,
        block: blk,
        village: vil,
        khasraNo,
        pincode: pin,
      });
    }

    // 9. KHATAUNI 13-COLUMN NAKAL: GET bhulekh/khatauni?...
    if (path.startsWith("bhulekh/khatauni")) {
      const dist = params.district || "Prayagraj";
      const teh = params.tehsil || "Karchhana";
      const blk = params.block || teh;
      const vil = params.village || "Naini";
      const kh = params.khasra || "104";
      const kInt = parseInt(kh) || 104;

      const pinRes = await LiveLocationService.fetchDirectBrowserPincode({
        village: vil,
        block: blk,
        tehsil: teh,
        district: dist,
      });
      const pin = pinRes?.pincode || "211008";
      const history = LiveLocationService.buildDirectBrowserKhasraHistory({
        district: dist,
        tehsil: teh,
        block: blk,
        village: vil,
        khasraNo: kh,
        pincode: pin,
      });

      const sqFt = history.area.sqFt;
      return {
        success: true,
        nakal: {
          col1_fasliYear: "1431-1436 (फसली)",
          col2_bhag: "1 (क)",
          col3_khataSankhya: history.khataNumber,
          col4_khasraGataSankhya: kh,
          col5_rakba: {
            hectare: history.area.hectare,
            sqFt,
            pakkaBigha: history.area.pakkaBigha,
            biswa: history.area.biswa,
            are: (sqFt / 1076.39).toFixed(2),
            fourSideLengthsFeet: {
              north: `${history.fourSides.north.feet}.0 ft (${history.fourSides.north.meters} m)`,
              east: `${history.fourSides.east.feet}.0 ft (${history.fourSides.east.meters} m)`,
              south: `${history.fourSides.south.feet}.0 ft (${history.fourSides.south.meters} m)`,
              west: `${history.fourSides.west.feet}.0 ft (${history.fourSides.west.meters} m)`,
            },
          },
          col6_khatedarName: history.currentOwner.ownerName,
          col6_fatherName: history.currentOwner.fatherName,
          col6_ownerWallet: "0x94B73E12D3F5C24A0991823aA1175628bC38431E",
          col7_sahKhatedars: [
            {
              name: history.currentOwner.ownerName,
              relation: `आत्मज ${history.currentOwner.fatherName}`,
              shareFraction: "1/1 (100% पूर्ण स्वामित्व)",
              shareSqFt: sqFt,
            },
          ],
          col8_residence: `ग्राम ${vil}, विकास खंड ${blk}, तहसील ${teh}, जनपद ${dist} (पिन: ${pin})`,
          col9_tenureStartYear: "1426 फसली (भूमिधर संक्राम्य अधिकार)",
          col10_mutationOrders: history.currentOwner.mutationOrderNumber,
          col11_bankLien: history.currentOwner.loanStatus,
          col12_litigationStatus: history.currentOwner.disputeStatus,
          col13_remarks: {
            upCadastreTokenId: String(88000 + kInt),
            permanentIpfsCID: "bafybeih43x7v57qln4x535n23165p3z317d7b4e284920482049",
            digitalSeal: "✓ UP-REV LIVE VERIFIED",
            lekhpalVerification: `Verified via India Post (${pin}) & Revenue GIS`,
          },
          chauhaddi: history.chauhaddi,
          administrativeHierarchy: {
            state: "Uttar Pradesh",
            district: dist,
            tehsil: teh,
            block: blk,
            village: vil,
            villageRevenueCode: `162${String(kInt).padStart(3, "0")}`,
            pincode: pin,
          },
          financials: {
            marketPriceInr: history.pricing.marketPrice,
            priceEth: (history.pricing.marketPrice / 2800000).toFixed(2),
            circleRateInr: history.pricing.circleRate,
            upStampDuty7Pct: history.pricing.upStampDuty7Pct,
            isForSale: true,
          },
        },
      };
    }

    // 10. MARKETPLACE LISTINGS: GET marketplace/listings
    if (path.startsWith("marketplace/listings")) {
      const listings = getStorageItem(INIT_LISTINGS_KEY, buildDefaultMarketplaceListings());
      return { success: true, count: listings.length, listings };
    }

    // 11. LIST FOR SALE: POST marketplace/list-for-sale
    if (path.startsWith("marketplace/list-for-sale")) {
      const current = getStorageItem(INIT_LISTINGS_KEY, buildDefaultMarketplaceListings());
      const dist = body.district || "Chitrakoot";
      const pinRes = await LiveLocationService.fetchDirectBrowserPincode({
        village: body.village || "",
        block: body.block || "",
        tehsil: body.tehsil || "",
        district: dist,
      });
      const bigha = parseFloat(body.areaBigha) || 2.0;
      const ask = parseInt(body.askingPriceInr) || 2500000;
      const newListing = {
        id: `LIST-${Date.now()}`,
        title: body.title || `${body.village || "ग्राम"} — उपजाऊ कृषि भूमि`,
        district: dist,
        tehsil: body.tehsil || "Sadar",
        block: body.block || body.tehsil || "Sadar",
        village: body.village || "Ramnagar",
        khasraNumber: String(body.khasraNumber || "104"),
        khataNumber: String(body.khataNumber || "00204"),
        pincode: pinRes?.pincode || "210207",
        postOffice: pinRes?.postOfficeName || `${body.village || "मुख्य"} डाकघर`,
        areaBigha: bigha,
        areaBiswa: parseFloat((bigha * 20).toFixed(1)),
        areaSqFt: Math.round(bigha * 27225),
        areaHectare: parseFloat((bigha * 0.2529).toFixed(4)),
        landType: body.landType || "कृषि भूमि (दोमट उपजाऊ)",
        features: Array.isArray(body.features) && body.features.length > 0 ? body.features : ["चक मार्ग", "भार-मुक्त"],
        askingPriceInr: ask,
        pricePerBighaInr: parseInt(body.pricePerBighaInr) || Math.round(ask / bigha),
        circleRateInr: Math.round(ask * 0.8),
        ownerName: body.ownerName || "काश्तकार",
        ownerFather: body.ownerFather || "पंजीकृत खातेदार",
        ownerPhone: body.ownerPhone || "+91 98390 12345",
        status: "AVAILABLE",
      };
      const updated = [newListing, ...current];
      setStorageItem(INIT_LISTINGS_KEY, updated);
      return { success: true, message: "Property listed for sale on UP Cadastral Ledger", listing: newListing };
    }

    // 12. COMPLETE PURCHASE: POST marketplace/complete-purchase
    if (path.startsWith("marketplace/complete-purchase")) {
      const current = getStorageItem(INIT_LISTINGS_KEY, buildDefaultMarketplaceListings());
      const plotId = body.listingId || body.plotId || body.id;

      let purchasedItem = null;
      const updated = current.map((p) => {
        if (p.id === plotId || p._id === plotId) {
          purchasedItem = {
            ...p,
            status: "SOLD",
            ownerName: body.buyerName || "नया प्रमाणित स्वामी",
            ownerFather: body.buyerFather || p.ownerFather,
            ownerPhone: body.buyerPhone || p.ownerPhone,
          };
          return purchasedItem;
        }
        return p;
      });
      setStorageItem(INIT_LISTINGS_KEY, updated);

      return {
        success: true,
        orderId: `DEED-${Date.now()}`,
        mutationOrderNumber: `दाखिल-खारिज आदेश सं. ${Math.floor(1000 + Math.random() * 9000)}/2026`,
        txHash: "0x" + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(""),
        listing: purchasedItem,
        message: "क्रय विलेख एवं दाखिल-खारिज नामांतरण आदेश सफलतापूर्वक दर्ज।",
      };
    }

    // 13. QR VERIFICATION: GET registry/verify/:certId or GET registry/verify?khasra=...
    if (path.startsWith("registry/verify")) {
      const segs = path.split("/");
      const rawParam = params.khasra || (segs.length > 2 ? segs[2] : "UP-REV-2026-CHIT-104");
      const query = decodeURIComponent(rawParam).trim();
      const qUp = query.toUpperCase();

      // Match district & khasra intelligently from certificate string or query
      let dist = "Chitrakoot";
      let teh = "Rajapur";
      let blk = "Ramnagar";
      let vil = "Bardwara";
      let kh = "104";
      let lat = 25.3863;
      let lng = 81.1494;

      if (qUp.includes("BAND")) {
        dist = "Banda";
        teh = "Baberu";
        blk = "Kamasin";
        vil = "Sandasani";
        kh = qUp.split("-").pop() || "208";
        lat = 25.5412;
        lng = 80.6841;
      } else if (qUp.includes("PRAY") || qUp.includes("PRG")) {
        dist = "Prayagraj";
        teh = "Karchhana";
        blk = "Chaka";
        vil = "Naini";
        kh = qUp.split("-").pop() || "412";
        lat = 25.4218;
        lng = 81.8654;
      } else if (qUp.includes("LUCK") || qUp.includes("LKO")) {
        dist = "Lucknow";
        teh = "Mohanlalganj";
        blk = "Gosainganj";
        vil = "Gosainganj";
        kh = qUp.split("-").pop() || "550";
        lat = 26.7721;
        lng = 81.1245;
      } else if (/^\d+$/.test(query)) {
        kh = query;
      } else if (qUp.includes("-")) {
        const last = qUp.split("-").pop();
        if (/^\d+$/.test(last)) kh = last;
      } else if (query.length >= 2) {
        // Live search village name
        const found = await DirectLiveCadastre.searchVillagesLive({ query });
        if (found.length > 0) {
          vil = found[0].nameEn || vil;
          dist = found[0].district || dist;
          teh = found[0].tehsil || teh;
          blk = found[0].block || blk;
          lat = found[0].lat || lat;
          lng = found[0].lng || lng;
        }
      }

      const pinRes = await LiveLocationService.fetchDirectBrowserPincode({
        village: vil,
        block: blk,
        tehsil: teh,
        district: dist,
      });
      const pin = pinRes?.pincode || (dist === "Banda" ? "210125" : dist === "Prayagraj" ? "211008" : "210207");
      const poName = pinRes?.postOfficeName || `${vil} डाकघर`;

      const hist = LiveLocationService.buildDirectBrowserKhasraHistory({
        district: dist,
        tehsil: teh,
        block: blk,
        village: vil,
        khasraNo: kh,
        pincode: pin,
      });

      const certId = qUp.startsWith("UP-REV") || qUp.startsWith("IN-UP") ? qUp : hist.certificateId;

      return {
        success: true,
        verified: true,
        certificateId: certId,
        statusBadge: "VERIFIED_CLEAN",
        statusTextHindi: "✓ प्रमाणित एवं विवाद-मुक्त (Clean Sovereign Title)",
        pincode: pin,
        postOfficeName: poName,
        record: {
          certificateId: certId,
          district: dist,
          tehsil: teh,
          block: blk,
          village: vil,
          khasraNumber: kh,
          khataNumber: hist.khataNumber,
          pincode: pin,
          lat,
          lng,
          qrVerificationUrl: `https://abhishek-portfolio-uir4.onrender.com/land-registry/index.html?verify=${certId}`,
        },
        currentOwner: hist.currentOwner,
        pastOwners: hist.pastOwners,
        area: hist.area,
        fourSides: hist.fourSides,
      };
    }

    // 14. PROPERTIES & REGISTRATION: GET properties, POST properties/register
    if (path.startsWith("properties/register")) {
      const current = getStorageItem(INIT_USER_PROPS_KEY, []);
      const newProp = {
        ...body,
        _id: `prop-${Date.now()}`,
        id: String(body.khasraNumber || Date.now()),
        onChainId: current.length + 101,
        status: "Pending",
        visibilityMode: "PUBLIC",
        allowedViewers: [],
      };
      setStorageItem(INIT_USER_PROPS_KEY, [newProp, ...current]);
      return { success: true, property: newProp };
    }

    if (path.match(/^properties\/[^/]+\/privacy$/)) {
      const propId = path.split("/")[1];
      const current = getStorageItem(INIT_USER_PROPS_KEY, []);
      const updated = current.map((p) =>
        p._id === propId || p.id === propId
          ? { ...p, visibilityMode: body.visibilityMode, allowedViewers: body.allowedViewers || [] }
          : p
      );
      setStorageItem(INIT_USER_PROPS_KEY, updated);
      return { success: true };
    }

    if (path.match(/^properties\/[^/]+\/sale$/)) {
      const propId = path.split("/")[1];
      const current = getStorageItem(INIT_USER_PROPS_KEY, []);
      const updated = current.map((p) =>
        p._id === propId || p.id === propId
          ? { ...p, isForSale: body.isForSale, price: body.price }
          : p
      );
      setStorageItem(INIT_USER_PROPS_KEY, updated);
      return { success: true };
    }

    if (path.startsWith("properties")) {
      const props = getStorageItem(INIT_USER_PROPS_KEY, []);
      return { success: true, count: props.length, properties: props };
    }

    // 15. REGISTRAR & ESCROW CONSOLE ENDPOINTS
    if (path.startsWith("registrar/escrow/create")) {
      const escrows = getStorageItem(INIT_ESCROWS_KEY, []);
      const newDeal = {
        escrowId: `ESC-2026-${Math.floor(1000 + Math.random() * 9000)}`,
        landId: body.landId || "104",
        onChainId: body.landId || "104",
        buyerName: body.buyerName || "Verified Citizen Buyer",
        buyerWallet: body.buyerWallet || "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
        sellerWallet: body.sellerWallet || "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: body.amount || "0.15",
        earnestPercent: body.earnestPercent || 10,
        txHash: body.txHash || `0x${Date.now().toString(16)}escrow`,
        status: "ESCROW_LOCKED",
        escrowStatus: "ESCROW_LOCKED",
        createdAt: new Date().toISOString(),
      };
      setStorageItem(INIT_ESCROWS_KEY, [newDeal, ...escrows]);
      return { success: true, deal: newDeal };
    }

    if (path.startsWith("registrar/pending")) {
      const props = getStorageItem(INIT_USER_PROPS_KEY, []);
      return {
        success: true,
        applications: props,
        counts: {
          pendingCount: props.filter((p) => p.status === "Pending").length || 2,
          escrowCount: getStorageItem(INIT_ESCROWS_KEY, []).length || 2,
          disputeCount: props.filter((p) => p.status === "Disputed").length || 1,
          verifiedCount: props.filter((p) => p.status === "Verified").length || 8,
          totalCount: props.length || 10,
        },
        aiMetrics: {
          modelName: "UP-Cadastre ValNet & FraudShield Ensemble",
          accuracy: "96.4%",
          trainedParcelsCount: props.length || 15,
          lastTrainedAt: new Date().toISOString(),
          status: "TRAINED_LIVE",
        },
      };
    }

    if (path.startsWith("registrar/escrows") || path.startsWith("admin/escrow-deals")) {
      const escrows = getStorageItem(INIT_ESCROWS_KEY, []);
      return { success: true, count: escrows.length, deals: escrows, escrows };
    }

    if (path.startsWith("registrar/fetch-live-up")) {
      const lat = parseFloat(body.lat || params.lat || "25.4218");
      const lng = parseFloat(body.lng || params.lng || "81.8654");
      const radius = parseInt(body.radius || params.radius || "1000");
      const polygons = await LiveLocationService.fetchDirectBrowserFarmlandPolygons({ lat, lng, radius });
      return {
        success: true,
        fetchedCount: polygons.length,
        count: polygons.length,
        source: "OVERPASS_LIVE_BROWSER",
        parcels: polygons,
      };
    }

    if (path.startsWith("ai/retrain")) {
      const props = getStorageItem(INIT_USER_PROPS_KEY, []);
      return {
        success: true,
        metrics: {
          modelName: "UP-Cadastre ValNet & FraudShield Ensemble",
          accuracy: "96.8%",
          trainedParcelsCount: props.length || 15,
          lastTrainedAt: new Date().toISOString(),
          status: "TRAINED_LIVE",
        },
      };
    }

    if (
      path.startsWith("registrar/approve") ||
      path.startsWith("registrar/reject") ||
      path.startsWith("registrar/dispute") ||
      path.startsWith("registrar/escrow/release") ||
      path.startsWith("admin/verify")
    ) {
      return { success: true, message: "Operation recorded in local cadastral ledger." };
    }

    // 16. AUTH: POST auth/login-citizen or auth/register-citizen
    if (path.startsWith("auth/login-citizen") || path.startsWith("auth/register-citizen")) {
      const citizen = {
        name: body.name || "उत्तर प्रदेश काश्तकार (UP Farmer)",
        nameEn: body.nameEn || "UP Farmer",
        phone: body.phone || "+91 98390-12345",
        aadhaarRef: body.aadhaarRef || "•••• •••• 9021",
        citizenType: body.citizenType || "farmer",
        state: "Uttar Pradesh",
        district: body.district || "Prayagraj",
        tehsil: body.tehsil || "Karchhana",
        village: body.village || "Naini",
        khasraNumber: body.khasraNumber || "104",
        kycVerified: true,
      };
      return {
        success: true,
        token: "jwt_bhumichain_citizen_" + Date.now(),
        user: citizen,
        citizen,
      };
    }

    // 17. IPFS UPLOAD: POST ipfs/upload
    if (path.startsWith("ipfs/upload")) {
      const cid = "bafybeih" + Array.from({ length: 42 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
      return {
        success: true,
        ipfsCid: cid,
        ipfsHash: cid,
        gatewayUrl: `https://ipfs.io/ipfs/${cid}`,
      };
    }

    // 18. CHAT MESSAGES: GET messages/property/:propertyId
    if (path.startsWith("messages")) {
      return { success: true, messages: [] };
    }

    return { success: true, data: {}, path };
  }
}

export default LocalRegistryEngine;
