/**
 * Unified Real-Time API Pipeline for ALL 75 Uttar Pradesh Districts
 *
 * Chains 4 CORS-verified browser-friendly public APIs with ZERO forbidden User-Agent headers:
 * 1. Photon by Komoot (https://photon.komoot.io/api/) - Forward geocoding & settlement discovery
 * 2. India Post Live API (https://api.postalpincode.in/postoffice/<query>) - Real BO/SO offices, Blocks & Pincodes
 * 3. Open-Meteo Geocoding API (https://geocoding-api.open-meteo.com/v1/search) - Rural fallback geocoder
 * 4. OSM Overpass API (https://maps.mail.ru/osm/tools/overpass/api/interpreter priority) - Live villages & polygons
 *
 * Includes normalized memory + sessionStorage caching keyed by:
 *   `${district}|${tehsil}|${block}|${village}`
 */

const MEMORY_CACHE = new Map();
const SESSION_CACHE_PREFIX = "bhumichain_live_loc_v1:";
const DEFAULT_TIMEOUT_MS = 9000;

const OVERPASS_MIRRORS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

// UP District Name Aliases (official new names <-> legacy postal/census names)
export const UP_DISTRICT_ALIASES = {
  prayagraj: ["prayagraj", "allahabad"],
  ayodhya: ["ayodhya", "faizabad"],
  "sant ravidas nagar": ["bhadohi", "sant ravidas nagar", "sant ravidas nagar (bhadohi)"],
  bhadohi: ["bhadohi", "sant ravidas nagar"],
  amethi: ["amethi", "sultanpur", "gauriganj", "chhatrapati shahuji maharaj nagar"],
  shamli: ["shamli", "muzaffarnagar", "prabuddh nagar"],
  hapur: ["hapur", "ghaziabad", "panchsheel nagar"],
  sambhal: ["sambhal", "moradabad", "bheem nagar"],
  kasganj: ["kasganj", "etah", "kanshiram nagar"],
  "kanpur nagar": ["kanpur nagar", "kanpur"],
  "kanpur dehat": ["kanpur dehat", "ramabai nagar", "akbarpur"],
  "ambedkar nagar": ["ambedkar nagar", "akbarpur", "faizabad"],
  "gautam buddha nagar": ["gautam buddha nagar", "noida", "greater noida", "bulandshahr"],
  "sant kabir nagar": ["sant kabir nagar", "basti", "khalilabad"],
  kushinagar: ["kushinagar", "padrauna", "deoria"],
  maharajganj: ["maharajganj", "mahrajganj"],
  siddharthnagar: ["siddharthnagar", "siddharth nagar", "naugarh"],
  shravasti: ["shravasti", "shrawasti", "bhinga"],
  lakhimpur: ["lakhimpur", "kheri", "lakhimpur kheri"],
  "lakhimpur kheri": ["lakhimpur kheri", "kheri", "lakhimpur"],
  barabanki: ["barabanki", "bara banki"],
  hathras: ["hathras", "mahamaya nagar"],
  baghpat: ["baghpat", "bagpat"],
  kaushambi: ["kaushambi", "kausambi", "allahabad"],
  chandauli: ["chandauli", "varanasi"],
  sonbhadra: ["sonbhadra", "robertsganj"],
  auraiya: ["auraiya", "etawah"],
  kannauj: ["kannauj", "farrukhabad"],
  mahoba: ["mahoba", "hamirpur"],
  chitrakoot: ["chitrakoot", "karwi", "banda"],
};

/**
 * Strictly sanitize input to clean English ASCII characters for external API queries:
 * Removes Hindi Devanagari script, parenthetical annotations, and extra whitespace.
 */
export function toCleanEnglish(raw = "") {
  if (!raw || typeof raw !== "string") return "";
  const primary = raw
    .replace(/\([^)]*\)/g, " ")
    .replace(/[\u0900-\u097F]+/g, " ")
    .replace(/^(Mauza|Kasba|Gram|Tehsil|Block|District)\s+/i, "")
    .replace(/[^\w\s.,'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (primary) return primary;

  // Recover English token inside parentheses for labels like "सदर (Sadar)"
  const parenMatch = raw.match(/\(([A-Za-z0-9\s.,'-]+)\)/);
  if (parenMatch && parenMatch[1]) {
    return parenMatch[1]
      .replace(/^(Mauza|Kasba|Gram|Tehsil|Block|District)\s+/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

export function cleanVillageName(raw = "") {
  if (!raw) return "";
  return raw
    .replace(/\s+(B\.O|S\.O|H\.O|SO|BO|HO|Branch Post Office|Sub Post Office|Head Post Office)$/i, "")
    .replace(/^(Mauza|Kasba|Gram|मौजा|कस्बा|ग्राम)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesUPDistrict(candidateDist = "", targetDist = "") {
  const cand = toCleanEnglish(candidateDist).toLowerCase();
  const targ = toCleanEnglish(targetDist).toLowerCase();
  if (!targ) return true;
  if (!cand) return false;
  if (cand === targ || cand.includes(targ) || targ.includes(cand)) return true;

  for (const [key, aliases] of Object.entries(UP_DISTRICT_ALIASES)) {
    if (targ === key || aliases.some((a) => targ.includes(a))) {
      if (aliases.some((a) => cand.includes(a))) return true;
    }
  }
  return false;
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function getCacheKey({ district = "", tehsil = "", block = "", village = "", pincode = "" }) {
  return [
    toCleanEnglish(district).toLowerCase(),
    toCleanEnglish(tehsil).toLowerCase(),
    toCleanEnglish(block).toLowerCase(),
    toCleanEnglish(village).toLowerCase(),
    String(pincode || "").trim(),
  ].join("|");
}

function readCache(key) {
  if (MEMORY_CACHE.has(key)) return MEMORY_CACHE.get(key);
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      const raw = sessionStorage.getItem(SESSION_CACHE_PREFIX + key);
      if (raw) {
        const parsed = JSON.parse(raw);
        MEMORY_CACHE.set(key, parsed);
        return parsed;
      }
    } catch (e) {}
  }
  return null;
}

function writeCache(key, data) {
  MEMORY_CACHE.set(key, data);
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      sessionStorage.setItem(SESSION_CACHE_PREFIX + key, JSON.stringify(data));
    } catch (e) {}
  }
}

/**
 * 1. Photon by Komoot Forward Geocoder + Settlement Extractor
 */
async function queryPhoton({ district, tehsil, block, village }) {
  const queries = [];
  if (village && block && district) queries.push(`${village}, ${block}, ${district}, Uttar Pradesh, India`);
  if (village && district) queries.push(`${village}, ${district}, Uttar Pradesh, India`);
  if (block && district) queries.push(`${block}, ${district}, Uttar Pradesh, India`);
  if (tehsil && district && tehsil.toLowerCase() !== block.toLowerCase()) {
    queries.push(`${tehsil}, ${district}, Uttar Pradesh, India`);
  }
  if (district) queries.push(`${district}, Uttar Pradesh, India`);

  let bestCoord = null;
  const discoveredSettlements = [];
  const seenNames = new Set();
  let lastError = null;
  let timedOut = false;

  for (const q of queries) {
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10`;
      const data = await fetchJsonWithTimeout(url, {}, 8500);
      const features = Array.isArray(data?.features) ? data.features : [];

      const upFeatures = features.filter((f) => {
        const p = f.properties || {};
        const cc = (p.countrycode || "").toUpperCase();
        const st = (p.state || "").toLowerCase();
        return (!cc || cc === "IN") && (!st || st.includes("uttar pradesh"));
      });

      const candidates = upFeatures.length > 0 ? upFeatures : features;
      for (const f of candidates) {
        const [lon, lat] = f.geometry?.coordinates || [];
        const p = f.properties || {};
        if (!lat || !lon) continue;

        const featDist = p.county || p.state_district || p.city || "";
        const distMatches = !district || !featDist || matchesUPDistrict(featDist, district);

        if (!bestCoord && distMatches) {
          bestCoord = {
            lat: parseFloat(lat),
            lng: parseFloat(lon),
            postcode: p.postcode || "",
            displayName: [p.name, p.city || p.county, p.state].filter(Boolean).join(", "),
            query: q,
            source: "PHOTON_KOMOOT_LIVE",
          };
        }

        const placeName = cleanVillageName(p.name || "");
        const norm = placeName.toLowerCase();
        const isSettlement =
          !p.osm_value ||
          ["village", "hamlet", "town", "suburb", "locality", "city", "neighbourhood", "administrative"].includes(
            p.osm_value
          );
        if (placeName && isSettlement && distMatches && !seenNames.has(norm)) {
          seenNames.add(norm);
          discoveredSettlements.push({
            code: String(p.osm_id || `PH${discoveredSettlements.length + 1}`),
            nameEn: placeName,
            nameHi: placeName,
            lat: parseFloat(lat),
            lng: parseFloat(lon),
            pincode: p.postcode || "",
            district,
            tehsil,
            block,
            source: "PHOTON_OSM_LIVE",
          });
        }
      }

      if (bestCoord) break;
    } catch (err) {
      lastError = err.message;
      if (err.name === "AbortError") timedOut = true;
    }
  }

  return {
    ok: Boolean(bestCoord),
    coord: bestCoord,
    settlements: discoveredSettlements,
    error: lastError,
    timedOut,
  };
}

/**
 * 2. Open-Meteo Geocoding Fallback (when Photon returns empty for rural villages/blocks)
 */
async function queryOpenMeteo({ district, tehsil, block, village }) {
  const candidates = [village, block, tehsil, district].filter(Boolean);
  let lastError = null;
  let timedOut = false;

  for (const name of candidates) {
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        name
      )}&count=10&language=en&format=json`;
      const data = await fetchJsonWithTimeout(url, {}, 8500);
      const results = (data?.results || []).filter(
        (r) =>
          r.country_code === "IN" &&
          (r.admin1 || "").toLowerCase().includes("uttar pradesh")
      );
      const matched =
        results.find((r) => matchesUPDistrict(r.admin2 || "", district)) || results[0];

      if (matched) {
        return {
          ok: true,
          coord: {
            lat: parseFloat(matched.latitude),
            lng: parseFloat(matched.longitude),
            postcode: "",
            displayName: `${matched.name}, ${matched.admin2 || district}, Uttar Pradesh`,
            query: name,
            source: "OPEN_METEO_LIVE",
          },
          error: null,
          timedOut: false,
        };
      }
    } catch (err) {
      lastError = err.message;
      if (err.name === "AbortError") timedOut = true;
    }
  }

  return { ok: false, coord: null, error: lastError, timedOut };
}

/**
 * 3. India Post Live API (Filtered strictly by State === "Uttar Pradesh" & matching District)
 */
async function queryIndiaPost({ district, tehsil, block, village, pincode }) {
  const targets = [];
  if (village) targets.push(village);
  if (block && !targets.some((t) => t.toLowerCase() === block.toLowerCase())) targets.push(block);
  if (tehsil && !targets.some((t) => t.toLowerCase() === tehsil.toLowerCase())) targets.push(tehsil);

  const villages = [];
  const seenNames = new Set();
  const blocksDiscovered = new Map();
  let detectedPincode = String(pincode || "").trim();
  let primaryPostOffice = "";
  let lastError = null;
  let timedOut = false;

  const ingestOffices = (offices, sourceTag) => {
    for (const po of offices) {
      const isUP = (po.State || "").toLowerCase() === "uttar pradesh";
      const distMatch = matchesUPDistrict(po.District || "", district);
      if (!isUP || !distMatch) continue;

      if (!detectedPincode && po.Pincode) detectedPincode = po.Pincode;
      if (!primaryPostOffice && po.Name) primaryPostOffice = po.Name;

      if (po.Block && po.Block !== "NA") {
        const bClean = toCleanEnglish(po.Block);
        if (bClean && !blocksDiscovered.has(bClean.toLowerCase())) {
          blocksDiscovered.set(bClean.toLowerCase(), {
            id: bClean,
            nameEn: bClean,
            nameHi: bClean,
            tehsil: tehsil || po.Division || "",
            district,
            pincode: po.Pincode || "",
            source: sourceTag,
          });
        }
      }

      const vName = cleanVillageName(po.Name);
      const norm = vName.toLowerCase();
      if (vName && norm.length >= 2 && !seenNames.has(norm)) {
        seenNames.add(norm);
        villages.push({
          code: String(po.Pincode || "210001") + String(villages.length + 1).padStart(2, "0"),
          nameEn: vName,
          nameHi: vName,
          pincode: po.Pincode || "",
          postOfficeName: po.Name,
          block: block || (po.Block && po.Block !== "NA" ? toCleanEnglish(po.Block) : tehsil),
          tehsil,
          district,
          source: sourceTag,
        });
      }
    }
  };

  for (const target of targets) {
    try {
      const url = `https://api.postalpincode.in/postoffice/${encodeURIComponent(target)}`;
      const data = await fetchJsonWithTimeout(url, {}, 8500);
      if (Array.isArray(data) && data[0]?.Status === "Success" && Array.isArray(data[0].PostOffice)) {
        ingestOffices(data[0].PostOffice, "INDIA_POST_OFFICE_LIVE");
        if (villages.length > 0 && detectedPincode) break;
      }
    } catch (err) {
      lastError = err.message;
      if (err.name === "AbortError") timedOut = true;
    }
  }

  // Expand full delivery zone if a 6-digit Pincode was discovered or passed
  if (detectedPincode && /^\d{6}$/.test(detectedPincode)) {
    try {
      const pUrl = `https://api.postalpincode.in/pincode/${detectedPincode}`;
      const pData = await fetchJsonWithTimeout(pUrl, {}, 8500);
      if (Array.isArray(pData) && pData[0]?.Status === "Success" && Array.isArray(pData[0].PostOffice)) {
        ingestOffices(pData[0].PostOffice, "INDIA_POST_PINCODE_ZONE");
      }
    } catch (err) {
      lastError = lastError || err.message;
      if (err.name === "AbortError") timedOut = true;
    }
  }

  return {
    ok: villages.length > 0 || Boolean(detectedPincode),
    pincode: detectedPincode,
    postOfficeName: primaryPostOffice,
    villages,
    blocks: Array.from(blocksDiscovered.values()),
    error: lastError,
    timedOut,
  };
}

/**
 * 4. OSM Overpass API (Settlements + Physical Farmland Polygons)
 */
async function queryOverpass({ lat, lng, fetchVillages = true, fetchPolygons = true, block = "", tehsil = "", district = "" }) {
  if (!lat || !lng) {
    return { ok: false, villages: [], polygons: [], error: "No coordinates resolved", timedOut: false };
  }

  const cLat = parseFloat(lat);
  const cLng = parseFloat(lng);
  const villages = [];
  const polygons = [];
  let lastError = null;
  let timedOut = false;

  const queries = [];
  if (fetchVillages && fetchPolygons) {
    queries.push(
      `[out:json][timeout:8]; (node["place"~"village|hamlet|town|suburb"](around:14000,${cLat},${cLng}); way["landuse"~"farmland|orchard|meadow|residential"](around:1200,${cLat},${cLng});); out body geom 45;`
    );
  } else if (fetchVillages) {
    queries.push(
      `[out:json][timeout:8]; node["place"~"village|hamlet|town|suburb"](around:15000,${cLat},${cLng}); out body 40;`
    );
  } else if (fetchPolygons) {
    queries.push(
      `[out:json][timeout:8]; way["landuse"~"farmland|orchard|meadow|residential"](around:1200,${cLat},${cLng}); out geom 25;`
    );
  }

  for (const ep of OVERPASS_MIRRORS) {
    try {
      const data = await fetchJsonWithTimeout(
        ep,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            Accept: "*/*",
          },
          body: "data=" + encodeURIComponent(queries[0]),
        },
        9000
      );

      const elements = Array.isArray(data?.elements) ? data.elements : [];
      for (const el of elements) {
        if (el.type === "node" && el.tags && (el.tags.name || el.tags["name:en"] || el.tags["name:hi"])) {
          const nameEn = cleanVillageName(el.tags["name:en"] || el.tags.name || "");
          const nameHi = cleanVillageName(el.tags["name:hi"] || el.tags.name || nameEn);
          if (nameEn) {
            villages.push({
              code: String(el.id || `OSM${villages.length + 1}`),
              nameEn,
              nameHi,
              lat: parseFloat(el.lat),
              lng: parseFloat(el.lon),
              block,
              tehsil,
              district,
              source: "OSM_OVERPASS_GIS",
            });
          }
        } else if (el.type === "way" && Array.isArray(el.geometry) && el.geometry.length >= 3) {
          polygons.push(el.geometry.map((pt) => [parseFloat(pt.lat), parseFloat(pt.lon)]));
        }
      }

      if (elements.length > 0) {
        return { ok: true, villages, polygons, mirror: ep, error: null, timedOut: false };
      }
    } catch (err) {
      lastError = err.message;
      if (err.name === "AbortError") timedOut = true;
    }
  }

  return { ok: villages.length > 0 || polygons.length > 0, villages, polygons, error: lastError, timedOut };
}

/**
 * UNIFIED REAL-TIME LIVE LOCATION DATA PIPELINE
 * Works identically for ALL 75 UP Districts, ~348 Tehsils, ~826 Blocks, and every Village.
 */
export async function fetchLiveLocationData({
  district = "",
  tehsil = "",
  block = "",
  village = "",
  pincode = "",
  forceRefresh = false,
  includePolygons = true,
  includeVillages = true,
} = {}) {
  const cleanDistrict = toCleanEnglish(district);
  const cleanTehsil = toCleanEnglish(tehsil);
  const cleanBlock = toCleanEnglish(block);
  const cleanVillage = cleanVillageName(toCleanEnglish(village));
  const cleanPin = String(pincode || "").trim();

  const cacheKey = getCacheKey({
    district: cleanDistrict,
    tehsil: cleanTehsil,
    block: cleanBlock,
    village: cleanVillage,
    pincode: cleanPin,
  });

  if (!forceRefresh) {
    const cached = readCache(cacheKey);
    if (cached) {
      return { ...cached, fromCache: true };
    }
  }

  const t0 = Date.now();

  // Stage 1: Run Photon Forward Geocode + India Post Live API in parallel
  const [photonRes, indiaPostRes] = await Promise.all([
    queryPhoton({
      district: cleanDistrict,
      tehsil: cleanTehsil,
      block: cleanBlock,
      village: cleanVillage,
    }),
    queryIndiaPost({
      district: cleanDistrict,
      tehsil: cleanTehsil,
      block: cleanBlock,
      village: cleanVillage,
      pincode: cleanPin,
    }),
  ]);

  // Stage 2: Open-Meteo Geocoding Fallback if Photon didn't resolve coordinates
  let meteoRes = { ok: false, coord: null, error: null, timedOut: false };
  let resolvedCoord = photonRes.coord;
  if (!resolvedCoord) {
    meteoRes = await queryOpenMeteo({
      district: cleanDistrict,
      tehsil: cleanTehsil,
      block: cleanBlock,
      village: cleanVillage,
    });
    resolvedCoord = meteoRes.coord;
  }

  const lat = resolvedCoord?.lat || null;
  const lng = resolvedCoord?.lng || null;

  // Stage 3: OSM Overpass Live GIS (villages around block/tehsil + real farmland polygons)
  let overpassRes = { ok: false, villages: [], polygons: [], error: null, timedOut: false };
  if (lat && lng && (includeVillages || includePolygons)) {
    overpassRes = await queryOverpass({
      lat,
      lng,
      fetchVillages: includeVillages,
      fetchPolygons: includePolygons,
      block: cleanBlock,
      tehsil: cleanTehsil,
      district: cleanDistrict,
    });
  }

  // Merge & deduplicate real villages from India Post + Overpass + Photon settlements
  const mergedVillages = [];
  const seenVillages = new Set();
  const resolvedPincode = indiaPostRes.pincode || resolvedCoord?.postcode || cleanPin || "";

  const pushVillage = (v) => {
    if (!v || !v.nameEn) return;
    const norm = v.nameEn.toLowerCase().trim();
    if (norm.length < 2 || seenVillages.has(norm)) return;
    seenVillages.add(norm);
    mergedVillages.push({
      ...v,
      pincode: v.pincode || resolvedPincode,
      lat: v.lat || lat || 0,
      lng: v.lng || lng || 0,
      displayName:
        v.nameHi && v.nameEn && v.nameHi !== v.nameEn
          ? `${v.nameHi} (${v.nameEn})`
          : v.nameHi || v.nameEn,
    });
  };

  indiaPostRes.villages.forEach(pushVillage);
  overpassRes.villages.forEach(pushVillage);
  photonRes.settlements.forEach(pushVillage);

  const anyTimedOut = Boolean(photonRes.timedOut || meteoRes.timedOut || indiaPostRes.timedOut || overpassRes.timedOut);
  const errors = [
    photonRes.error ? `Photon: ${photonRes.error}` : null,
    meteoRes.error ? `Open-Meteo: ${meteoRes.error}` : null,
    indiaPostRes.error ? `India Post: ${indiaPostRes.error}` : null,
    overpassRes.error ? `Overpass GIS: ${overpassRes.error}` : null,
  ].filter(Boolean);

  const result = {
    success: Boolean(lat || mergedVillages.length > 0 || resolvedPincode),
    query: {
      district: cleanDistrict,
      tehsil: cleanTehsil,
      block: cleanBlock,
      village: cleanVillage,
      pincode: cleanPin,
    },
    coordinates: lat && lng ? { lat, lng, source: resolvedCoord?.source || "LIVE_API" } : null,
    lat,
    lng,
    pincode: resolvedPincode,
    postOfficeName: indiaPostRes.postOfficeName || "",
    blocks: indiaPostRes.blocks,
    villages: mergedVillages,
    polygons: overpassRes.polygons,
    latencyMs: Date.now() - t0,
    fromCache: false,
    apiStatus: {
      photon: { ok: photonRes.ok, timedOut: photonRes.timedOut, error: photonRes.error, count: photonRes.settlements.length },
      openMeteo: { ok: meteoRes.ok, timedOut: meteoRes.timedOut, error: meteoRes.error, usedFallback: !photonRes.ok },
      indiaPost: { ok: indiaPostRes.ok, timedOut: indiaPostRes.timedOut, error: indiaPostRes.error, count: indiaPostRes.villages.length, pincode: indiaPostRes.pincode },
      overpass: { ok: overpassRes.ok, timedOut: overpassRes.timedOut, error: overpassRes.error, villageCount: overpassRes.villages.length, polygonCount: overpassRes.polygons.length },
      anyTimedOut,
      errors,
      officialPortalUrl: "https://upbhulekh.gov.in",
    },
  };

  if (result.success) {
    writeCache(cacheKey, result);
  }

  return result;
}

export default {
  fetchLiveLocationData,
  toCleanEnglish,
  cleanVillageName,
  matchesUPDistrict,
  UP_DISTRICT_ALIASES,
};
