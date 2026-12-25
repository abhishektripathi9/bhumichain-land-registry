/**
 * Bilingual (Hindi Devanagari + English) UP Bhulekh Form 45 Khatauni Parser & Area Converter
 *
 * Parses user-copied official records from https://upbhulekh.gov.in and maps them
 * cleanly into BhumiChain's 13-column Form 45 Khatauni schema without fabricating defaults.
 */

const HINDI_DIGIT_MAP = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

export function normalizeDigits(str = "") {
  return String(str).replace(/[०-९]/g, (d) => HINDI_DIGIT_MAP[d] ?? d);
}

/**
 * Exact UP Board of Revenue metric conversions from Hectare:
 * 1 Hectare = 10,000 m² = 107,639.104 sq.ft
 * Standard UP Pakka Bigha = 27,225 sq.ft (20 Biswa = 1 Pakka Bigha; 1 Biswa = 1,361.25 sq.ft)
 */
export function hectareToAreaMetrics(hectareInput) {
  const ha = parseFloat(normalizeDigits(String(hectareInput || "")).replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(ha) || ha <= 0) {
    return {
      hectare: "",
      sqFt: 0,
      sqMeters: 0,
      pakkaBigha: 0,
      biswa: 0,
    };
  }

  const sqFt = Math.round(ha * 107639.104);
  const sqMeters = parseFloat((ha * 10000).toFixed(2));
  const pakkaBigha = parseFloat((sqFt / 27225).toFixed(3));
  const biswa = parseFloat((sqFt / 1361.25).toFixed(2));

  return {
    hectare: ha.toFixed(4),
    sqFt,
    sqMeters,
    pakkaBigha,
    biswa,
  };
}

function matchFirst(text, patterns = []) {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1] && m[1].trim()) {
      return m[1].trim();
    }
  }
  return "";
}

function cleanFieldValue(val = "") {
  return String(val)
    .replace(/^[:\-\s|–—]+/, "")
    .replace(/[\r\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Parse pasted text copied from upbhulekh.gov.in (Hindi or English, labeled or tabular)
 */
export function parseUPBhulekhText(rawText = "") {
  const normalized = normalizeDigits(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return { success: false, parsedFieldsCount: 0, fields: {} };
  }

  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Fasli Year (फसली वर्ष)
  let fasliYear = matchFirst(normalized, [
    /(?:फसली\s*वर्ष|Fasli\s*Year)\s*[:\-–]?\s*([0-9]{4}\s*[-–]\s*[0-9]{4}(?:\s*(?:फसली|Fasli))?)/i,
    /\b(14[2-4][0-9]\s*[-–]\s*14[2-4][0-9])\b/,
  ]);
  fasliYear = cleanFieldValue(fasliYear);

  // 2. Bhag (भाग)
  let bhag = matchFirst(normalized, [
    /(?:भाग|Bhag)\s*[:\-–]?\s*([0-9]{1,3}(?:\s*\([क-हa-zA-Z]\))?)/i,
  ]);
  bhag = cleanFieldValue(bhag);

  // 3. Khata Sankhya (खाता संख्या)
  let khataNumber = matchFirst(normalized, [
    /(?:खाता\s*संख्या|खाता\s*सं\.?|Khata(?:\s*(?:No\.?|Number|Sankhya))?)\s*[:\-–]?\s*([0-9]{2,6})/i,
  ]);
  khataNumber = cleanFieldValue(khataNumber);

  // 4. Khasra / Gata Numbers (खसरा / गाटा संख्या)
  let khasraNumbers = matchFirst(normalized, [
    /(?:खसरा\s*\/\s*गाटा\s*संख्या|गाटा\s*संख्या|खसरा\s*संख्या|गाटा\s*सं\.?|खसरा\s*सं\.?|Khasra\s*(?:\/\s*Gata)?(?:\s*(?:No\.?|Number|Numbers))?|Gata\s*(?:No\.?|Number))\s*[:\-–]?\s*([0-9][0-9a-zA-Z\u0900-\u097F\/,\s\-]{0,50})/i,
  ]);
  if (khasraNumbers) {
    // Stop at next obvious field keyword if same-line pasted
    khasraNumbers = khasraNumbers
      .split(/\s+(?:क्षेत्रफल|हेक्टेयर|खातेदार|मालगुजारी|Area|Hectare|Owner)/i)[0]
      .replace(/[,\s]+$/, "")
      .trim();
  }

  // 5. Owner / Khatedar Name(s) & Father/Husband Name
  let ownerName = matchFirst(normalized, [
    /(?:खातेदार(?:\s*का\s*नाम)?|मुख्य\s*खातेदार|भूमिधर\s*का\s*नाम|Khatedar(?:\s*Name)?|Owner(?:\s*Name)?)\s*[:\-–]?\s*([^\n]+)/i,
  ]);
  let fatherName = matchFirst(normalized, [
    /(?:पिता\s*\/\s*पति(?:\s*\/\s*संरक्षक)?\s*(?:का\s*नाम)?|पिता\s*का\s*नाम|पति\s*का\s*नाम|संरक्षक|Father(?:\s*\/\s*Husband)?(?:\s*Name)?|Husband(?:\s*Name)?)\s*[:\-–]?\s*([^\n]+)/i,
  ]);

  // Handle inline relation phrasing inside owner line (e.g. "राम प्रकाश यादव पुत्र श्री रामेश्वर यादव" or "X S/o Y" or "X / Y")
  if (ownerName && !fatherName) {
    const relSplit = ownerName.match(
      /^(.+?)\s*(?:पुत्र|आत्मज|पत्नी|पुत्री|निवासी|S\/o|W\/o|D\/o|C\/o|\/)\s+(.+)$/i
    );
    if (relSplit) {
      ownerName = cleanFieldValue(relSplit[1]);
      fatherName = cleanFieldValue(relSplit[2].split(/\s+(?:निवासी|ग्राम|R\/o)/i)[0]);
    }
  }

  // Clean trailing relation tokens if captured on ownerName line
  if (ownerName) {
    ownerName = cleanFieldValue(
      ownerName.split(/\s+(?:पिता|पति|Father|Husband|निवासी|खाता|क्षेत्रफल)\s*[:\-]/i)[0]
    );
  }
  if (fatherName) {
    fatherName = cleanFieldValue(
      fatherName.split(/\s+(?:निवासी|ग्राम|तहसील|जनपद|खाता|गाटा|क्षेत्रफल|Residence)\s*[:\-]/i)[0]
    );
  }

  // Fallback for compact UP Bhulekh line like "1 - रमेश कुमार / आत्मज रामलाल - ग्राम ..."
  if (!ownerName) {
    const bhulekhRow = normalized.match(
      /(?:^|\n)\s*(?:\d+\s*[-–.)]\s*)?([^\n0-9:]{3,45})\s+(?:पुत्र|आत्मज|पत्नी|S\/o|W\/o)\s+([^\n:]{3,45})/i
    );
    if (bhulekhRow) {
      ownerName = cleanFieldValue(bhulekhRow[1]);
      fatherName = fatherName || cleanFieldValue(bhulekhRow[2]);
    }
  }

  // Extra Co-Owners (सह-खातेदार)
  const sahKhatedars = matchFirst(normalized, [
    /(?:सह[-\s]*खातेदार|अन्य\s*खातेदार|Co[-\s]*Owners?)\s*[:\-–]?\s*([^\n]+)/i,
  ]);

  // 6. Area in Hectare (क्षेत्रफल हेक्टेयर)
  let hectareRaw = matchFirst(normalized, [
    /(?:कुल\s*क्षेत्रफल|योग\s*(?:क्षेत्रफल)?|क्षेत्रफल\s*\(?\s*हेक्टेयर\s*\)?|क्षेत्रफल|Area(?:\s*\(?\s*Hectares?\s*\)?)?|Total\s*Area)\s*[:\-–]?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:हेक्टेयर|हे\.|hectare|ha)?/i,
    /([0-9]+\.[0-9]{2,5})\s*(?:हेक्टेयर|हे\.|hectares?|ha)\b/i,
  ]);
  const areaMetrics = hectareToAreaMetrics(hectareRaw);

  // 7. Land Revenue / Lagaan (मालगुजारी / भू-राजस्व)
  let landRevenue = matchFirst(normalized, [
    /(?:मालगुजारी|भू[-\s]*राजस्व|लगान|Land\s*Revenue|Lagaan)\s*[:\-–]?\s*(?:₹|Rs\.?|INR)?\s*([^\n;]+)/i,
  ]);
  landRevenue = cleanFieldValue(landRevenue);

  // 8. Tenure Category & Year (भूमि श्रेणी / भौमिक अधिकार प्रारम्भ का वर्ष)
  let tenureCategory = matchFirst(normalized, [
    /(?:श्रेणी|भूमि\s*श्रेणी|भौमिक\s*अधिकार(?:\s*प्रारम्भ\s*का\s*वर्ष)?|Tenure(?:\s*Start)?|Category)\s*[:\-–]?\s*([^\n]+)/i,
  ]);
  tenureCategory = cleanFieldValue(tenureCategory);

  // 9. Bank Lien / Encumbrance (बंधक / ऋण)
  let bankLien = matchFirst(normalized, [
    /(?:^|\n)\s*(?:बैंक\s*बंधक|बंधक|भार|ऋण|Encumbrance|Bank\s*Lien|Loan)\s*[:\-–]\s*([^\n]+)/i,
  ]);
  bankLien = cleanFieldValue(bankLien);

  // 10. Litigation / Dispute Remarks (वाद / टिप्पणी)
  let litigation = matchFirst(normalized, [
    /(?:^|\n)\s*(?:न्यायालय\s*वाद|वाद\s*(?:स्थिति|विवरण)|विवाद(?:\s*स्थिति)?|टिप्पणी|Litigation|Dispute|Remarks?)\s*[:\-–]\s*([^\n]+)/i,
  ]);
  litigation = cleanFieldValue(litigation);

  // 11. Orders / Mutation Remarks (आदेश / नामांतरण)
  const orderMatches = lines.filter((line) =>
    /(?:आदेश|नामांतरण|दाखिल[-\s]*खारिज|धारा\s*3[345]|प\.?\s*क\.?\s*11|Order|Mutation)/i.test(line)
  );
  let mutationOrders = "";
  if (orderMatches.length > 0) {
    mutationOrders = cleanFieldValue(
      orderMatches
        .slice(0, 3)
        .join(" | ")
        .replace(/^(?:आदेश\s*\/?\s*नामांतरण|आदेश|नामांतरण|Mutation\s*Orders?|Orders?)\s*[:\-–]?\s*/i, "")
    );
  }

  // 12. Residence (निवास स्थान)
  let residence = matchFirst(normalized, [
    /(?:निवास\s*स्थान|पता|Residence|Address)\s*[:\-–]?\s*([^\n]+)/i,
  ]);
  residence = cleanFieldValue(residence);

  const fields = {
    fasliYear,
    bhag,
    khataNumber,
    khasraNumbers,
    ownerName,
    fatherName,
    sahKhatedars,
    hectare: areaMetrics.hectare,
    sqFt: areaMetrics.sqFt,
    sqMeters: areaMetrics.sqMeters,
    pakkaBigha: areaMetrics.pakkaBigha,
    biswa: areaMetrics.biswa,
    landRevenue,
    tenureCategory,
    bankLien,
    litigation,
    mutationOrders,
    residence,
  };

  const parsedFieldsCount = Object.values(fields).filter(
    (v) => v !== "" && v !== 0 && v !== null && v !== undefined
  ).length;

  return {
    success: parsedFieldsCount > 0,
    parsedFieldsCount,
    fields,
  };
}
