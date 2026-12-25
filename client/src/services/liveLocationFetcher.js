/**
 * Unified Real-Time API Pipeline for ALL 75 Uttar Pradesh Districts
 *
 * Chains 4 CORS-verified browser-friendly public APIs with ZERO forbidden User-Agent headers:
 * 1. Photon by Komoot (https://photon.komoot.io/api/) - Forward geocoding & settlement discovery
 * 2. India Post Live API (https://api.postalpincode.in/postoffice/<query>) - Real BO/SO offices, Blocks & Pincodes
 * 3. Open-Meteo Geocoding API (https://geocoding-api.open-meteo.com/v1/search) - Rural fallback geocoder
 * 4. OSM Overpass API (kumi.systems primary -> maps.mail.ru -> overpass-api.de) - Live villages & polygons
 *
 * Strictly network-first pipeline using clean English location keys.
 */

export const OVERPASS_TIMEOUT_MS = 12000;

export const OVERPASS_MIRRORS = [
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];

export const OVERPASS_HEADERS = {
  "Content-Type": "application/x-www-form-urlencoded",
  Accept: "application/json",
};

// Complete UP District Alias Map (all official renames, postal legacy names, & common spellings across all 75 districts)
export const UP_DISTRICT_ALIASES = {
  prayagraj: ["prayagraj", "allahabad"],
  allahabad: ["allahabad", "prayagraj"],
  ayodhya: ["ayodhya", "faizabad"],
  faizabad: ["faizabad", "ayodhya"],
  varanasi: ["varanasi", "benares", "banaras", "kashi"],
  "sant ravidas nagar": ["bhadohi", "sant ravidas nagar", "sant ravidas nagar (bhadohi)"],
  bhadohi: ["bhadohi", "sant ravidas nagar", "gyanpur"],
  amethi: ["amethi", "sultanpur", "gauriganj", "chhatrapati shahuji maharaj nagar"],
  shamli: ["shamli", "muzaffarnagar", "prabuddh nagar"],
  hapur: ["hapur", "ghaziabad", "panchsheel nagar"],
  sambhal: ["sambhal", "moradabad", "bheem nagar", "bhim nagar"],
  kasganj: ["kasganj", "etah", "kanshiram nagar", "kanshi ram nagar"],
  "kanshiram nagar": ["kanshiram nagar", "kanshi ram nagar", "kasganj", "etah"],
  "kanpur nagar": ["kanpur nagar", "kanpur"],
  "kanpur dehat": ["kanpur dehat", "ramabai nagar", "akbarpur"],
  "ambedkar nagar": ["ambedkar nagar", "akbarpur", "faizabad"],
  "gautam buddha nagar": ["gautam buddha nagar", "gautam budh nagar", "noida", "greater noida", "dadri"],
  noida: ["noida", "gautam buddha nagar", "gautam budh nagar", "greater noida"],
  "sant kabir nagar": ["sant kabir nagar", "sant kabeer nagar", "basti", "khalilabad"],
  kushinagar: ["kushinagar", "kushi nagar", "padrauna", "deoria"],
  maharajganj: ["maharajganj", "mahrajganj"],
  siddharthnagar: ["siddharthnagar", "siddharth nagar", "naugarh"],
  shravasti: ["shravasti", "shrawasti", "bhinga"],
  "lakhimpur kheri": ["lakhimpur kheri", "kheri", "lakhimpur"],
  kheri: ["kheri", "lakhimpur kheri", "lakhimpur"],
  lakhimpur: ["lakhimpur", "kheri", "lakhimpur kheri"],
  barabanki: ["barabanki", "bara banki"],
  hathras: ["hathras", "mahamaya nagar", "maha maya nagar"],
  amroha: ["amroha", "jyotiba phule nagar", "jp nagar"],
  badaun: ["badaun", "budaun"],
  raebareli: ["raebareli", "rae bareli"],
  bulandshahr: ["bulandshahr", "bulandshahar"],
  muzaffarnagar: ["muzaffarnagar", "muzaffar nagar"],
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
export function cleanQueryText(raw = "") {
  if (!raw || typeof raw !== "string") return "";
  // Fold Latin diacritics (e.g. "Bānda" -> "Banda", "Barābanki" -> "Barabanki") before ASCII stripping
  const normalized = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const outsideParens = normalized
    .replace(/\([^)]*\)/g, " ")
    .replace(/[\u0900-\u097F]+/g, " ")
    .replace(/^(Mauza|Kasba|Gram|Tehsil|Block|District)\s+/i, "")
    .replace(/[^\w\s.,'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Recover English token inside parentheses when outside text is Devanagari/empty (e.g., "बांदा (Banda)")
  const parenMatch = normalized.match(/\(([A-Za-z0-9\s.,'-]+)\)/);
  if (parenMatch && parenMatch[1]) {
    const insideClean = parenMatch[1]
      .replace(/^(Mauza|Kasba|Gram|Tehsil|Block|District)\s+/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!outsideParens || /^(Tehsil|Block|District|Rural|Urban)$/i.test(outsideParens)) {
      if (insideClean) return insideClean;
    }
  }
  return outsideParens;
}

export const toCleanEnglish = cleanQueryText;

export function cleanVillageName(raw = "") {
  if (!raw) return "";
  return String(raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)/g, " ")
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

const DEFAULT_TIMEOUT_MS = 9000;

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const httpStatus = `${res.status}${res.statusText ? ` ${res.statusText}` : res.status === 200 ? " OK" : ""}`.trim();
    if (!res.ok) {
      const err = new Error(`HTTP ${httpStatus}`);
      err.status = res.status;
      err.httpStatus = httpStatus;
      throw err;
    }
    const data = await res.json();
    return { data, statusCode: res.status, httpStatus };
  } finally {
    clearTimeout(timer);
  }
}

function logLiveApi(apiName, district, status, recordCount, rawData) {
  try {
    console.log("[REAL-API]", apiName, district || "UP", status, recordCount, rawData ?? "");
  } catch (err) {
    console.warn("[REAL-API] Console logging error:", err.message);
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

function readCache() {
  // Network-first architecture: never mask live District/Tehsil/Block/Village/Khasra requests with cached fallbacks
  return null;
}

function writeCache() {
  // Intentionally disabled so every live query hits Photon, Open-Meteo, India Post, and Overpass fresh
}

/**
 * 1. Photon by Komoot Forward Geocoder + Settlement Extractor
 */
async function queryPhoton({ district, tehsil, block, village }) {
  const queries = [];
  if (village && block && tehsil && district && block.toLowerCase() !== tehsil.toLowerCase()) {
    queries.push(`${village}, ${block}, ${tehsil}, ${district}, Uttar Pradesh, India`);
  }
  if (village && block && district) queries.push(`${village}, ${block}, ${district}, Uttar Pradesh, India`);
  if (village && district) queries.push(`${village}, ${district}, Uttar Pradesh, India`);
  if (block && district) queries.push(`${block}, ${district}, Uttar Pradesh, India`);
  if (tehsil && district && tehsil.toLowerCase() !== (block || "").toLowerCase()) {
    queries.push(`${tehsil}, ${district}, Uttar Pradesh, India`);
  }
  if (district) queries.push(`${district}, Uttar Pradesh, India`);

  let bestCoord = null;
  let bestScore = -999;
  let coarseDistrictCoord = null;
  const discoveredSettlements = [];
  const seenNames = new Set();
  let lastError = null;
  let lastHttpStatus = "pending";
  let timedOut = false;

  const targetPlaceLower = (village || block || tehsil || "").toLowerCase().trim();
  const isSettlementType = (p) =>
    p.osm_key === "place" ||
    ["village", "hamlet", "town", "suburb", "locality", "city", "neighbourhood", "quarter"].includes(
      String(p.osm_value || p.type || "").toLowerCase()
    );
  const isNonSettlementPOI = (p) =>
    ["railway", "highway", "amenity", "building", "shop", "tourism", "aeroway", "leisure", "landuse"].includes(
      String(p.osm_key || "").toLowerCase()
    );

  for (const q of queries) {
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5`;
      const { data, httpStatus } = await fetchJsonWithTimeout(url, {}, 8500);
      lastHttpStatus = httpStatus;
      const features = Array.isArray(data?.features) ? data.features : [];
      logLiveApi("Photon", district, httpStatus, features.length, { query: q, sample: features[0]?.properties?.name || null });

      const upFeatures = features.filter((f) => {
        const p = f.properties || {};
        const cc = (p.countrycode || "").toUpperCase();
        const st = (p.state || "").toLowerCase();
        return (!cc || cc === "IN") && (!st || st.includes("uttar pradesh"));
      });

      for (const f of upFeatures) {
        const [lon, lat] = f.geometry?.coordinates || [];
        const p = f.properties || {};
        if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) continue;

        const featCounty = p.county || p.state_district || p.city || "";
        const featCountyClean = cleanQueryText(featCounty).toLowerCase();
        const nameLower = cleanVillageName(p.name || "").toLowerCase();
        const cityLower = cleanVillageName(p.city || "").toLowerCase();
        const areaMatches =
          !featCountyClean ||
          matchesUPDistrict(featCounty, district) ||
          (tehsil && featCountyClean === cleanQueryText(tehsil).toLowerCase()) ||
          (block && featCountyClean === cleanQueryText(block).toLowerCase());
        if (featCountyClean && !areaMatches) continue;

        const exactNameMatch = Boolean(targetPlaceLower) && nameLower === targetPlaceLower;
        const prefixNameMatch =
          Boolean(targetPlaceLower) &&
          (nameLower.startsWith(targetPlaceLower) || cityLower === targetPlaceLower);
        const isSettlement = isSettlementType(p);
        const isPOI = isNonSettlementPOI(p);
        const isUPVerified = (p.state || "").toLowerCase().includes("uttar pradesh");
        if (!isUPVerified && !featCountyClean) continue;

        let score = 0;
        if (isSettlement) score += 100;
        if (isPOI) score -= 80;
        if (exactNameMatch) score += 80;
        else if (prefixNameMatch) score += 35;
        if (areaMatches && featCountyClean) score += 40;
        if (String(p.osm_value || p.type) === "administrative") score += 20;

        const settlementName = isSettlement
          ? cleanVillageName(p.name || p.city || p.district || "")
          : cleanVillageName(p.city || p.district || "");
        const isCoarse =
          !isSettlement ||
          isPOI ||
          (!exactNameMatch && !prefixNameMatch) ||
          String(p.osm_value || p.type) === "administrative";

        const coordEntry = {
          lat: parseFloat(lat),
          lng: parseFloat(lon),
          postcode: p.postcode || "",
          name: settlementName || cleanVillageName(p.city || p.county || p.name || ""),
          city: p.city || "",
          county: p.county || p.state_district || "",
          state: p.state || "Uttar Pradesh",
          displayName: [settlementName || p.name, p.city || p.county, p.state].filter(Boolean).join(", "),
          isCoarseDistrict: isCoarse,
          query: q,
          source: "PHOTON_KOMOOT_LIVE",
        };

        if (isSettlement && (exactNameMatch || prefixNameMatch) && score > bestScore) {
          bestScore = score;
          bestCoord = coordEntry;
        } else if (!coarseDistrictCoord && !isPOI) {
          coarseDistrictCoord = coordEntry;
        }

        const placeName = cleanVillageName(p.name || "");
        const norm = placeName.toLowerCase();
        if (placeName && isSettlement && !isPOI && (areaMatches || isUPVerified) && !seenNames.has(norm)) {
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

      if (bestCoord && !bestCoord.isCoarseDistrict && bestScore >= 180) break;
    } catch (err) {
      lastError = err.message;
      lastHttpStatus = err.name === "AbortError" ? "504 Timeout" : (err.httpStatus || err.message);
      if (err.name === "AbortError") timedOut = true;
      logLiveApi("Photon", district, lastHttpStatus, 0, { query: q, error: err.message });
    }
  }

  const chosen = bestCoord || coarseDistrictCoord;
  return {
    ok: Boolean(chosen),
    coord: chosen,
    settlements: discoveredSettlements,
    httpStatus: lastHttpStatus,
    error: lastError,
    timedOut,
  };
}

/**
 * 2. Open-Meteo Geocoding Fallback (when Photon misses or returns coarse district boundary)
 */
async function queryOpenMeteo({ district, tehsil, block, village }) {
  const candidates = [village, block, tehsil, district].filter(Boolean);
  let lastError = null;
  let lastHttpStatus = "standby";
  let timedOut = false;

  for (const name of candidates) {
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        name
      )}&count=10&countryCode=IN&language=en&format=json`;
      const { data, httpStatus } = await fetchJsonWithTimeout(url, {}, 8500);
      lastHttpStatus = httpStatus;
      const results = (data?.results || []).filter(
        (r) =>
          (!r.country_code || r.country_code === "IN") &&
          (r.admin1 || "").toLowerCase().includes("uttar pradesh")
      );
      logLiveApi("Open-Meteo", district, httpStatus, results.length, { query: name, sample: results[0]?.name || null });
      const isDistrictQuery = district && name.toLowerCase() === district.toLowerCase();
      const matched =
        results.find((r) => matchesUPDistrict(r.admin2 || r.name || "", district)) ||
        (isDistrictQuery ? results[0] : null);

      if (matched) {
        const matchedNameClean = cleanVillageName(matched.name || name).toLowerCase();
        const isDistrictOnlyMatch =
          Boolean(village || block) &&
          matchedNameClean === toCleanEnglish(district).toLowerCase();
        return {
          ok: true,
          httpStatus,
          coord: {
            lat: parseFloat(matched.latitude),
            lng: parseFloat(matched.longitude),
            postcode: "",
            name: cleanVillageName(matched.name || name),
            city: matched.name || name,
            county: toCleanEnglish(matched.admin2 || "") || district,
            state: matched.admin1 || "Uttar Pradesh",
            displayName: `${matched.name}, ${toCleanEnglish(matched.admin2 || "") || district}, Uttar Pradesh`,
            isCoarseDistrict: isDistrictOnlyMatch,
            query: name,
            source: "OPEN_METEO_LIVE",
          },
          error: null,
          timedOut: false,
        };
      }
    } catch (err) {
      lastError = err.message;
      lastHttpStatus = err.name === "AbortError" ? "504 Timeout" : (err.httpStatus || err.message);
      if (err.name === "AbortError") timedOut = true;
      logLiveApi("Open-Meteo", district, lastHttpStatus, 0, { query: name, error: err.message });
    }
  }

  return { ok: false, coord: null, httpStatus: lastHttpStatus, error: lastError, timedOut };
}

/**
 * 3. India Post Live API (Filtered strictly by State === "Uttar Pradesh" & matching District)
 */
async function queryIndiaPost({ district, tehsil, block, village, pincode }) {
  const targets = [];
  const pushTarget = (t) => {
    const clean = (t || "").trim();
    if (clean && !targets.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      targets.push(clean);
    }
  };
  pushTarget(village);
  pushTarget(block);
  pushTarget(tehsil);
  pushTarget(district);
  // Also include postal legacy alias when India Post indexes under previous district name
  const distAliases = UP_DISTRICT_ALIASES[(district || "").toLowerCase()] || [];
  if (distAliases[1]) pushTarget(distAliases[1]);

  const villages = [];
  const postOffices = [];
  const seenNames = new Set();
  const blocksDiscovered = new Map();
  let detectedPincode = String(pincode || "").trim();
  let primaryPostOffice = "";
  let primaryPostOfficeMeta = null;
  let lastError = null;
  let lastHttpStatus = "pending";
  let timedOut = false;

  const targetPlaceLower = (village || block || tehsil || "").toLowerCase().trim();

  const ingestOffices = (offices, sourceTag) => {
    for (const po of offices) {
      const isUP = (po.State || "").toLowerCase() === "uttar pradesh";
      const distMatch = matchesUPDistrict(po.District || "", district);
      if (!isUP || !distMatch) continue;

      const poName = String(po.Name || "").trim();
      const poClean = cleanVillageName(poName);
      const poBlockClean = po.Block && po.Block !== "NA" ? toCleanEnglish(po.Block) : "";
      const poDistClean = toCleanEnglish(po.District || "") || district;

      if (poName && !postOffices.some((x) => x.name.toLowerCase() === poName.toLowerCase() && x.pincode === po.Pincode)) {
        postOffices.push({
          name: poName,
          cleanName: poClean,
          branchType: po.BranchType || "Post Office",
          block: poBlockClean || block || tehsil,
          district: poDistClean,
          division: po.Division || "",
          state: po.State || "Uttar Pradesh",
          pincode: po.Pincode || "",
          source: sourceTag,
        });
      }

      const isExactVillageMatch =
        targetPlaceLower &&
        (poClean.toLowerCase() === targetPlaceLower || poName.toLowerCase() === targetPlaceLower);

      if (!primaryPostOfficeMeta || (isExactVillageMatch && !primaryPostOfficeMeta.exactMatch)) {
        detectedPincode = po.Pincode || detectedPincode;
        primaryPostOffice = poName;
        primaryPostOfficeMeta = {
          name: poName,
          cleanName: poClean,
          branchType: po.BranchType || "Post Office",
          block: poBlockClean || block || tehsil,
          district: poDistClean,
          state: po.State || "Uttar Pradesh",
          pincode: po.Pincode || detectedPincode,
          exactMatch: isExactVillageMatch,
        };
      }
      if (!detectedPincode && po.Pincode) detectedPincode = po.Pincode;

      if (poBlockClean) {
        if (!blocksDiscovered.has(poBlockClean.toLowerCase())) {
          blocksDiscovered.set(poBlockClean.toLowerCase(), {
            id: poBlockClean,
            nameEn: poBlockClean,
            nameHi: poBlockClean,
            tehsil: tehsil || po.Division || "",
            district,
            pincode: po.Pincode || "",
            source: sourceTag,
          });
        }
      }

      const norm = poClean.toLowerCase();
      if (poClean && norm.length >= 2 && !seenNames.has(norm)) {
        seenNames.add(norm);
        villages.push({
          code: String(po.Pincode || "210001") + String(villages.length + 1).padStart(2, "0"),
          nameEn: poClean,
          nameHi: poClean,
          pincode: po.Pincode || "",
          postOfficeName: poName,
          postOfficeBranchType: po.BranchType || "",
          block: block || poBlockClean || tehsil,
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
      const { data, httpStatus } = await fetchJsonWithTimeout(url, {}, 8500);
      lastHttpStatus = httpStatus;
      const countRaw = Array.isArray(data) && Array.isArray(data[0]?.PostOffice) ? data[0].PostOffice.length : 0;
      logLiveApi("India Post", district, httpStatus, countRaw, { query: target, status: data?.[0]?.Status || "Empty" });
      if (Array.isArray(data) && data[0]?.Status === "Success" && Array.isArray(data[0].PostOffice)) {
        ingestOffices(data[0].PostOffice, "INDIA_POST_OFFICE_LIVE");
        if (villages.length > 0 && detectedPincode) break;
      }
    } catch (err) {
      lastError = err.message;
      lastHttpStatus = err.name === "AbortError" ? "504 Timeout" : (err.httpStatus || err.message);
      if (err.name === "AbortError") timedOut = true;
      logLiveApi("India Post", district, lastHttpStatus, 0, { query: target, error: err.message });
    }
  }

  // Expand full delivery zone if a 6-digit Pincode was discovered or passed
  if (detectedPincode && /^\d{6}$/.test(detectedPincode)) {
    try {
      const pUrl = `https://api.postalpincode.in/pincode/${detectedPincode}`;
      const { data: pData, httpStatus } = await fetchJsonWithTimeout(pUrl, {}, 8500);
      lastHttpStatus = httpStatus;
      const countRaw = Array.isArray(pData) && Array.isArray(pData[0]?.PostOffice) ? pData[0].PostOffice.length : 0;
      logLiveApi("India Post PIN", district, httpStatus, countRaw, { pincode: detectedPincode });
      if (Array.isArray(pData) && pData[0]?.Status === "Success" && Array.isArray(pData[0].PostOffice)) {
        ingestOffices(pData[0].PostOffice, "INDIA_POST_PINCODE_ZONE");
      }
    } catch (err) {
      lastError = lastError || err.message;
      if (err.name === "AbortError") timedOut = true;
      logLiveApi("India Post PIN", district, err.name === "AbortError" ? "504 Timeout" : (err.httpStatus || err.message), 0, {
        pincode: detectedPincode,
        error: err.message,
      });
    }
  }

  return {
    ok: villages.length > 0 || Boolean(detectedPincode),
    pincode: detectedPincode,
    postOfficeName: primaryPostOffice,
    postOffice: primaryPostOfficeMeta,
    postOffices: postOffices.slice(0, 12),
    villages,
    blocks: Array.from(blocksDiscovered.values()),
    httpStatus: lastHttpStatus,
    error: lastError,
    timedOut,
  };
}

/**
 * 4. OSM Overpass API (Settlements + Physical Farmland Polygons + Named Landuse Elements)
 */
export async function queryOverpass({ lat, lng, fetchVillages = true, fetchPolygons = true, block = "", tehsil = "", district = "" }) {
  if (!lat || !lng) {
    return { ok: false, villages: [], polygons: [], elements: [], error: "No coordinates resolved", timedOut: false };
  }

  const cLat = parseFloat(lat);
  const cLng = parseFloat(lng);
  const villages = [];
  const polygons = [];
  const namedElements = [];
  const attemptErrors = [];
  let lastHttpStatus = "pending";
  let lastMirror = "";
  let hadHttp200 = false;
  let anyTimedOut = false;

  const queries = [];
  if (fetchVillages && fetchPolygons) {
    queries.push(
      `[out:json][timeout:10]; (node["place"~"village|hamlet|town|suburb|locality"](around:14000,${cLat},${cLng}); way["landuse"~"farmland|orchard|meadow|residential"](around:1800,${cLat},${cLng});); out body geom 45;`
    );
  } else if (fetchVillages) {
    queries.push(
      `[out:json][timeout:10]; node["place"~"village|hamlet|town|suburb|locality"](around:15000,${cLat},${cLng}); out body 40;`
    );
  } else if (fetchPolygons) {
    queries.push(
      `[out:json][timeout:10]; (node["place"~"village|hamlet|town|suburb|locality"](around:4000,${cLat},${cLng}); way["landuse"~"farmland|orchard|meadow|residential"](around:1800,${cLat},${cLng});); out geom 30;`
    );
  }

  for (const ep of OVERPASS_MIRRORS) {
    lastMirror = ep;
    try {
      const { data, httpStatus } = await fetchJsonWithTimeout(
        ep,
        {
          method: "POST",
          headers: OVERPASS_HEADERS,
          body: "data=" + encodeURIComponent(queries[0]),
        },
        OVERPASS_TIMEOUT_MS
      );
      lastHttpStatus = httpStatus;
      hadHttp200 = true;

      const elements = Array.isArray(data?.elements) ? data.elements : [];
      logLiveApi("Overpass", district, httpStatus, elements.length, { mirror: ep, lat: cLat, lng: cLng });
      for (const el of elements) {
        if (el.type === "node" && el.tags && (el.tags.name || el.tags["name:en"] || el.tags["name:hi"])) {
          const nameEn = cleanVillageName(el.tags["name:en"] || el.tags.name || "");
          const nameHi = cleanVillageName(el.tags["name:hi"] || el.tags.name || nameEn);
          if (nameEn) {
            namedElements.push({
              type: "place",
              place: el.tags.place || "settlement",
              name: nameEn,
              nameHi,
              landuse: el.tags.landuse || el.tags.place || "settlement",
            });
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
          if (el.tags?.name || el.tags?.landuse) {
            namedElements.push({
              type: "way",
              name: cleanVillageName(el.tags["name:en"] || el.tags.name || "") || `${el.tags.landuse || "landuse"} parcel`,
              landuse: el.tags.landuse || "farmland",
            });
          }
        }
      }

      if (elements.length > 0) {
        return {
          ok: true,
          villages,
          polygons,
          elements: namedElements.slice(0, 20),
          mirror: ep,
          httpStatus,
          error: null,
          timedOut: false,
        };
      }
    } catch (err) {
      lastHttpStatus = err.name === "AbortError" ? "504 Timeout" : (err.httpStatus || err.message);
      if (err.name === "AbortError") anyTimedOut = true;
      attemptErrors.push(`${ep}: ${lastHttpStatus}`);
      // Silently try the next Overpass mirror before reporting any error to UI
    }
  }

  if (hadHttp200) {
    return {
      ok: true,
      villages,
      polygons,
      elements: namedElements.slice(0, 20),
      mirror: lastMirror,
      httpStatus: lastHttpStatus,
      error: null,
      timedOut: false,
    };
  }

  const combinedError = attemptErrors.length > 0 ? attemptErrors.join(" | ") : "All Overpass mirrors unavailable";
  console.warn("[REAL-API] Overpass all mirrors failed:", combinedError);

  return {
    ok: false,
    villages,
    polygons,
    elements: namedElements.slice(0, 20),
    mirror: lastMirror,
    httpStatus: lastHttpStatus,
    error: combinedError,
    timedOut: anyTimedOut,
  };
}

/**
 * UNIFIED REAL-TIME LIVE LOCATION DATA PIPELINE
 * Works identically for ALL 75 UP Districts, ~348 Tehsils, ~826 Blocks, and every Village.
 */
export async function fetchLiveNamesAndGIS({
  district = "",
  tehsil = "",
  block = "",
  village = "",
  khasraNo = "",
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
  const cleanKhasra = String(khasraNo || "").trim();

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

  // Stage 2: Open-Meteo Geocoding Fallback (when Photon misses OR returned only coarse district center)
  let meteoRes = { ok: false, coord: null, httpStatus: "standby", error: null, timedOut: false };
  let resolvedCoord = photonRes.coord;
  if (!resolvedCoord || resolvedCoord.isCoarseDistrict) {
    meteoRes = await queryOpenMeteo({
      district: cleanDistrict,
      tehsil: cleanTehsil,
      block: cleanBlock,
      village: cleanVillage,
    });
    if (meteoRes.coord && (!resolvedCoord || !meteoRes.coord.isCoarseDistrict)) {
      resolvedCoord = meteoRes.coord;
    }
  }

  const lat = resolvedCoord?.lat || null;
  const lng = resolvedCoord?.lng || null;

  // Stage 3: OSM Overpass Live GIS (villages around block/tehsil + real farmland polygons + element names)
  let overpassRes = { ok: false, villages: [], polygons: [], elements: [], mirror: "", httpStatus: "standby", error: null, timedOut: false };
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

  // Best real-time resolved locality/village name from live APIs
  const liveLocalityName =
    (resolvedCoord && !resolvedCoord.isCoarseDistrict ? resolvedCoord.name : "") ||
    indiaPostRes.postOffice?.cleanName ||
    overpassRes.villages?.[0]?.nameEn ||
    resolvedCoord?.name ||
    cleanVillage ||
    cleanBlock;

  const liveLocality = resolvedCoord
    ? {
        name: liveLocalityName,
        city: resolvedCoord.city || "",
        county: resolvedCoord.county || cleanDistrict,
        state: resolvedCoord.state || "Uttar Pradesh",
        displayName:
          resolvedCoord.isCoarseDistrict && liveLocalityName
            ? `${liveLocalityName}, ${cleanDistrict}, ${resolvedCoord.state || "Uttar Pradesh"}`
            : resolvedCoord.displayName || `${liveLocalityName}, ${cleanDistrict}, Uttar Pradesh`,
        source:
          resolvedCoord.isCoarseDistrict && indiaPostRes.postOffice?.cleanName
            ? "INDIA_POST_LIVE"
            : resolvedCoord.source || "LIVE_API",
      }
    : indiaPostRes.postOffice
      ? {
          name: indiaPostRes.postOffice.cleanName,
          city: "",
          county: indiaPostRes.postOffice.district || cleanDistrict,
          state: indiaPostRes.postOffice.state || "Uttar Pradesh",
          displayName: `${indiaPostRes.postOffice.name} (${indiaPostRes.postOffice.pincode}), ${indiaPostRes.postOffice.district}`,
          source: "INDIA_POST_LIVE",
        }
      : null;

  const anyTimedOut = Boolean(photonRes.timedOut || meteoRes.timedOut || indiaPostRes.timedOut || overpassRes.timedOut);
  const errors = [
    photonRes.error ? `Photon: ${photonRes.error}` : null,
    meteoRes.error ? `Open-Meteo: ${meteoRes.error}` : null,
    indiaPostRes.error ? `India Post: ${indiaPostRes.error}` : null,
    overpassRes.error ? `Overpass GIS: ${overpassRes.error}` : null,
  ].filter(Boolean);

  const fetchedAt = new Date().toISOString();
  const result = {
    success: Boolean(lat || mergedVillages.length > 0 || resolvedPincode),
    fetchedAt,
    query: {
      district: cleanDistrict,
      tehsil: cleanTehsil,
      block: cleanBlock,
      village: cleanVillage,
      khasraNo: cleanKhasra,
      pincode: cleanPin,
    },
    coordinates: lat && lng ? { lat, lng, source: resolvedCoord?.source || "LIVE_API" } : null,
    lat,
    lng,
    pincode: resolvedPincode,
    postOfficeName: indiaPostRes.postOfficeName || "",
    postOffice: indiaPostRes.postOffice || null,
    postOffices: indiaPostRes.postOffices || [],
    liveLocality,
    liveVillageName: liveLocalityName,
    blocks: indiaPostRes.blocks,
    villages: mergedVillages,
    polygons: overpassRes.polygons,
    overpassElements: overpassRes.elements || [],
    latencyMs: Date.now() - t0,
    fromCache: false,
    apiStatus: {
      fetchedAt,
      latencyMs: Date.now() - t0,
      photon: { ok: photonRes.ok, timedOut: photonRes.timedOut, httpStatus: photonRes.httpStatus, error: photonRes.error, count: photonRes.settlements.length },
      openMeteo: { ok: meteoRes.ok, timedOut: meteoRes.timedOut, httpStatus: meteoRes.httpStatus, error: meteoRes.error, usedFallback: Boolean(meteoRes.coord) },
      indiaPost: { ok: indiaPostRes.ok, timedOut: indiaPostRes.timedOut, httpStatus: indiaPostRes.httpStatus, error: indiaPostRes.error, count: indiaPostRes.villages.length, pincode: indiaPostRes.pincode, postOfficeName: indiaPostRes.postOfficeName },
      overpass: { ok: overpassRes.ok, timedOut: overpassRes.timedOut, httpStatus: overpassRes.httpStatus, mirror: overpassRes.mirror, error: overpassRes.error, villageCount: overpassRes.villages.length, polygonCount: overpassRes.polygons.length, elementCount: (overpassRes.elements || []).length },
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

export const fetchLiveLocationData = fetchLiveNamesAndGIS;

export default {
  fetchLiveNamesAndGIS,
  fetchLiveLocationData,
  cleanQueryText,
  toCleanEnglish,
  cleanVillageName,
  matchesUPDistrict,
  UP_DISTRICT_ALIASES,
};
