import React, { useState, useEffect, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  FileText,
  ExternalLink,
  Copy,
  Check,
  Sparkles,
  RotateCcw,
  Download,
  QrCode,
  BookmarkPlus,
  Edit3,
  Printer,
  ShieldCheck,
  MapPin,
  CheckCircle,
  Loader2,
  X,
} from "lucide-react";
import { parseUPBhulekhText, hectareToAreaMetrics } from "../utils/bhulekhParser";
import { generateForm45KhatauniPDF } from "../utils/pdfGenerator";
import { getApiUrl } from "../utils/apiConfig";
import { useWeb3 } from "../context/Web3Context";

function createInitialFormState(dossier, parcel, history, enteredKhasra) {
  const isTier1 = Boolean(parcel && parcel.isRegisteredRecord !== false);
  const hSqFt = parcel?.areaSqFt || history?.area?.sqFt || 0;
  const hHa = parcel?.areaHectare || history?.area?.hectare || (hSqFt ? (hSqFt / 107639.104).toFixed(4) : "");
  const areaMetrics = hHa ? hectareToAreaMetrics(hHa) : { hectare: "", sqFt: 0, pakkaBigha: 0, biswa: 0 };

  const distLabel = dossier?.districtHi || dossier?.district || "";
  const tehLabel = dossier?.tehsilHi || dossier?.tehsil || "";
  const blkLabel = dossier?.blockHi || dossier?.block || "";
  const vilLabel = dossier?.villageHi || dossier?.village || "";
  const pin = dossier?.pincode || parcel?.pincode || parcel?.pinCode || "—";

  const activeKhasra = enteredKhasra || parcel?.khasraNumber || dossier?.khasra || "";

  return {
    fasliYear: isTier1 ? parcel?.fasliYear || "1431-1436 फसली" : "",
    bhag: isTier1 ? "1 (क)" : "",
    khataNumber: isTier1 ? parcel?.khataNumber || history?.khataNumber || "" : "",
    khasraNumbers: activeKhasra,
    hectare: isTier1 ? String(hHa || "") : "",
    sqFt: isTier1 ? hSqFt || areaMetrics.sqFt : 0,
    pakkaBigha: isTier1 ? parcel?.areaPakkaBigha || areaMetrics.pakkaBigha : 0,
    biswa: isTier1 ? parcel?.areaBiswa || areaMetrics.biswa : 0,
    ownerName: isTier1 ? parcel?.ownerName || history?.currentOwner?.ownerName || "" : "",
    fatherName: isTier1 ? parcel?.fatherName || history?.currentOwner?.fatherName || "" : "",
    sahKhatedars: isTier1 ? parcel?.sahKhatedars || "" : "",
    residence: `${vilLabel}, ब्लॉक ${blkLabel}, तहसील ${tehLabel}, जनपद ${distLabel}${pin && pin !== "—" ? ` (पिन: ${pin})` : ""}`,
    tenureCategory: isTier1 ? parcel?.landCategory || "श्रेणी 1-क (संक्रमणीय भूमिधर)" : "",
    landRevenue: isTier1 ? parcel?.landRevenue || "" : "",
    bankLien: isTier1 ? parcel?.bankLienDetail || parcel?.bankLienStatus || "भार रहित (Nil Lien)" : "",
    litigation: isTier1 ? parcel?.disputeDetail || parcel?.disputeRegistry || "कोई वाद नहीं" : "",
    mutationOrders: isTier1 ? history?.currentOwner?.mutationOrderNumber || "" : "",
  };
}

export default function Form45KhatauniSection({
  activeDossier,
  activeParcel,
  activeKhasraHistory,
  khasraInput,
  onSavedToRegistry,
}) {
  const { account } = useWeb3();
  const printableRef = useRef(null);

  const [pasteText, setPasteText] = useState("");
  const [importStatus, setImportStatus] = useState("unverified"); // 'tier1' | 'imported' | 'unverified'
  const [parseFeedback, setParseFeedback] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [copiedMeta, setCopiedMeta] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingRegistry, setSavingRegistry] = useState(false);
  const [saveMessage, setSaveMessage] = useState(null);
  const [showQR, setShowQR] = useState(false);

  const [formCols, setFormCols] = useState(() =>
    createInitialFormState(activeDossier, activeParcel, activeKhasraHistory, khasraInput)
  );

  // Sync automatically whenever selected location, searched Khasra, or Tier-1 record changes
  useEffect(() => {
    const isTier1 = Boolean(activeParcel && activeParcel.isRegisteredRecord !== false);
    setFormCols(createInitialFormState(activeDossier, activeParcel, activeKhasraHistory, khasraInput));
    setImportStatus(isTier1 ? "tier1" : "unverified");
    setPasteText("");
    setParseFeedback(null);
    setSaveMessage(null);
    setIsEditMode(false);
  }, [
    activeDossier?.district,
    activeDossier?.tehsil,
    activeDossier?.block,
    activeDossier?.village,
    activeDossier?.pincode,
    activeParcel?.khasraNumber,
    activeParcel?.isRegisteredRecord,
    activeParcel?.ownerName,
    activeKhasraHistory?.khataNumber,
    khasraInput,
  ]);

  if (!activeDossier) return null;

  const liveLat = Number(activeDossier.lat || 0).toFixed(5);
  const liveLng = Number(activeDossier.lng || 0).toFixed(5);
  const livePin = activeDossier.pincode || activeParcel?.pincode || activeParcel?.pinCode || "—";
  const livePO = activeDossier.postOfficeName || activeParcel?.postOfficeName || "";
  const effectiveKhasra = formCols.khasraNumbers || khasraInput || activeParcel?.khasraNumber || "—";

  const handleCopyLocationParams = async () => {
    const payload = [
      `District: ${activeDossier.district || "—"}`,
      `Tehsil: ${activeDossier.tehsil || "—"}`,
      `Block: ${activeDossier.block || "—"}`,
      `Village: ${activeDossier.village || "—"}`,
      `Khasra/Gata No.: ${effectiveKhasra}`,
      `PIN: ${livePin}`,
    ].join(" | ");
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedMeta(true);
      setTimeout(() => setCopiedMeta(false), 2500);
    } catch (e) {
      console.warn("[Clipboard] Failed to copy UP Bhulekh query parameters:", e.message);
    }
  };

  const handleParseText = () => {
    if (!pasteText.trim()) {
      setParseFeedback({
        type: "warning",
        msg: "कृपया पहले UP Bhulekh (upbhulekh.gov.in) से कॉपी की गई खतौनी टेक्स्ट ऊपर बॉक्स में पेस्ट करें।",
      });
      return;
    }

    const parsed = parseUPBhulekhText(pasteText);
    if (!parsed.success || parsed.parsedFieldsCount === 0) {
      setParseFeedback({
        type: "warning",
        msg: "पेस्ट किए गए टेक्स्ट से स्वचालित फ़ील्ड नहीं पहचाने जा सके। आप 'Edit Columns Inline' से सीधे भर सकते हैं।",
      });
      setIsEditMode(true);
      return;
    }

    const f = parsed.fields;
    setFormCols((prev) => ({
      ...prev,
      fasliYear: f.fasliYear || prev.fasliYear,
      bhag: f.bhag || prev.bhag,
      khataNumber: f.khataNumber || prev.khataNumber,
      khasraNumbers: f.khasraNumbers || prev.khasraNumbers,
      hectare: f.hectare || prev.hectare,
      sqFt: f.sqFt || prev.sqFt,
      pakkaBigha: f.pakkaBigha || prev.pakkaBigha,
      biswa: f.biswa || prev.biswa,
      ownerName: f.ownerName || prev.ownerName,
      fatherName: f.fatherName || prev.fatherName,
      sahKhatedars: f.sahKhatedars || prev.sahKhatedars,
      residence: f.residence || prev.residence,
      tenureCategory: f.tenureCategory || prev.tenureCategory,
      landRevenue: f.landRevenue || prev.landRevenue,
      bankLien: f.bankLien || prev.bankLien,
      litigation: f.litigation || prev.litigation,
      mutationOrders: f.mutationOrders || prev.mutationOrders,
    }));

    setImportStatus("imported");
    setParseFeedback({
      type: "success",
      msg: `✓ ${parsed.parsedFieldsCount} प्रमुख खतौनी फ़ील्ड सफलतापूर्वक पढ़कर 13-कॉलम तालिका में भरे गए। यदि कोई हिंदी शब्द ठीक करना हो तो 'Edit Columns Inline' चुनें।`,
    });
  };

  const handleResetImport = () => {
    const isTier1 = Boolean(activeParcel && activeParcel.isRegisteredRecord !== false);
    setPasteText("");
    setParseFeedback(null);
    setSaveMessage(null);
    setFormCols(createInitialFormState(activeDossier, activeParcel, activeKhasraHistory, khasraInput));
    setImportStatus(isTier1 ? "tier1" : "unverified");
  };

  const handleHectareEdit = (val) => {
    const metrics = hectareToAreaMetrics(val);
    setFormCols((prev) => ({
      ...prev,
      hectare: val,
      sqFt: metrics.sqFt,
      pakkaBigha: metrics.pakkaBigha,
      biswa: metrics.biswa,
    }));
  };

  const handleDownloadPDF = async () => {
    setExportingPdf(true);
    try {
      await generateForm45KhatauniPDF(printableRef.current, {
        khasraNumber: effectiveKhasra,
        khataNumber: formCols.khataNumber,
        village: activeDossier.village,
        tehsil: activeDossier.tehsil,
        district: activeDossier.district,
        ownerName: formCols.ownerName || "Pending Official UP Bhulekh Verification",
        areaSqFt: formCols.sqFt || 2400,
      });
    } catch (e) {
      console.error("PDF Export failed:", e);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSaveToBhumiChain = async () => {
    if (!formCols.ownerName && !formCols.khasraNumbers) {
      setSaveMessage({
        type: "error",
        msg: "सेव करने से पहले कम से कम गाटा संख्या व खातेदार नाम भरें या पेस्ट करें।",
      });
      return;
    }

    setSavingRegistry(true);
    setSaveMessage(null);
    try {
      const cleanKhasraSingle = String(effectiveKhasra).split(",")[0].trim() || "104";
      const res = await fetch(getApiUrl("properties/register"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          district: activeDossier.district,
          tehsil: activeDossier.tehsil,
          block: activeDossier.block,
          village: activeDossier.village,
          pincode: livePin !== "—" ? livePin : "",
          postOfficeName: livePO,
          khasraNumber: cleanKhasraSingle,
          khataNumber: formCols.khataNumber || `00${cleanKhasraSingle}`,
          fasliYear: formCols.fasliYear || "1431-1436 फसली",
          ownerName: formCols.ownerName || "Imported UP Bhulekh Holder",
          fatherName: formCols.fatherName || "",
          sahKhatedars: formCols.sahKhatedars || "",
          areaSqFt: Number(formCols.sqFt) || 2400,
          areaHectare: formCols.hectare || "0.0223",
          areaPakkaBigha: formCols.pakkaBigha || 0.088,
          areaBiswa: formCols.biswa || 1.76,
          landRevenue: formCols.landRevenue || "",
          landCategory: formCols.tenureCategory || "",
          bankLienDetail: formCols.bankLien || "",
          disputeDetail: formCols.litigation || "",
          mutationOrderNumber: formCols.mutationOrders || "",
          ownerWallet: account || "0x94B73E12D3F5C24A0991823aA1175628bC38431E",
          lat: activeDossier.lat,
          lng: activeDossier.lng,
          sourceTag: importStatus === "imported" ? "UP_BHULEKH_USER_IMPORTED" : "BHUMICHAIN_CITIZEN_SAVED",
        }),
      });
      const data = await res.json();
      if (data.success && data.property) {
        setSaveMessage({
          type: "success",
          msg: `✓ गाटा #${cleanKhasraSingle} (${activeDossier.village}) स्थानीय BhumiChain होल्डिंग्स में सेव हो गया! अगली बार खोजने पर यह तुरंत दिखेगा।`,
        });
        onSavedToRegistry?.(data.property);
      } else {
        throw new Error(data.error || "Save failed");
      }
    } catch (e) {
      setSaveMessage({
        type: "error",
        msg: `रजिस्ट्री सेव त्रुटि: ${e.message}`,
      });
    } finally {
      setSavingRegistry(false);
    }
  };

  const qrPayload = JSON.stringify({
    portal: "BhumiChain UP Sovereign GIS",
    certType: "Form 45 Khatauni",
    status:
      importStatus === "imported"
        ? "Imported from Official UP Bhulekh (User-Provided) + Live GIS Verified"
        : importStatus === "tier1"
          ? "BhumiChain Verified Record + Live GIS Verified"
          : "Live GIS Verified Only",
    district: activeDossier.district,
    tehsil: activeDossier.tehsil,
    block: activeDossier.block,
    village: activeDossier.village,
    pincode: livePin,
    postOffice: livePO,
    khasra: effectiveKhasra,
    khata: formCols.khataNumber || "—",
    owner: formCols.ownerName || "Requires UP Bhulekh Verification",
    hectare: formCols.hectare || "—",
    gps: `${liveLat},${liveLng}`,
    verifyUrl: `https://abhishek-portfolio-uir4.onrender.com/land-registry/index.html`,
  });

  const renderEditableCell = (fieldKey, placeholder = "—", multiline = false) => {
    if (!isEditMode) {
      return (
        <span className={formCols[fieldKey] ? "text-gray-900 font-semibold" : "text-gray-400 italic"}>
          {formCols[fieldKey] || placeholder}
        </span>
      );
    }
    if (multiline) {
      return (
        <textarea
          rows={2}
          value={formCols[fieldKey] || ""}
          onChange={(e) => setFormCols((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
          placeholder={placeholder}
          className="w-full min-w-[120px] rounded border border-emerald-400 bg-white px-1.5 py-1 text-[11px] font-medium text-gray-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
        />
      );
    }
    return (
      <input
        type="text"
        value={formCols[fieldKey] || ""}
        onChange={(e) => setFormCols((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
        placeholder={placeholder}
        className="w-full min-w-[90px] rounded border border-emerald-400 bg-white px-1.5 py-1 text-[11px] font-medium text-gray-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
      />
    );
  };

  return (
    <section className="w-full bg-slate-50 border-t-2 border-emerald-700/20 px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-[1440px] mx-auto space-y-4">
        {/* SECTION HEADER + HONEST STATUS BADGE */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FileText className="w-5 h-5 text-emerald-700" />
              <h2 className="text-base sm:text-lg font-black text-gray-900">
                उत्तर प्रदेश भूलेख — प्रपत्र संख्या 45 खतौनी (13-Column Form 45 Khatauni)
              </h2>
              {importStatus === "imported" ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-400 text-xs font-extrabold">
                  ✓ Imported from Official UP Bhulekh (User-Provided) + Live GIS Verified
                </span>
              ) : importStatus === "tier1" ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-400 text-xs font-extrabold">
                  ✓ BhumiChain Verified Record + Live GIS Verified
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold">
                  Live GIS Verified — Official Ownership Import Ready
                </span>
              )}
            </div>
            <p className="text-xs text-gray-600">
              लाइव GIS व डाक विवरण स्वतः भरे गए हैं। यदि आधिकारिक स्वामित्व BhumiChain में नहीं है, तो नीचे UP Bhulekh से कॉपी करके 1-क्लिक में 13-कॉलम तालिका भरें।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditMode((p) => !p)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-colors ${
                isEditMode
                  ? "bg-emerald-700 text-white border-emerald-800"
                  : "bg-white hover:bg-gray-50 text-gray-800 border-gray-300"
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isEditMode ? "Done Editing" : "Edit Columns Inline"}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* OFFICIAL UP BHULEKH PASTE IMPORTER BOX */}
        <div className="bg-white border border-emerald-300 rounded-2xl p-4 shadow-xs space-y-3">
          {/* Step 1: Open Portal + Copy Params */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
            <div className="flex items-center space-x-2 text-xs font-bold text-gray-800">
              <span className="w-5 h-5 rounded-full bg-emerald-700 text-white flex items-center justify-center text-[11px] font-black">
                1
              </span>
              <span>
                Step 1: सरकारी UP Bhulekh पोर्टल खोलें, विवरण चुनें और खतौनी का टेक्स्ट कॉपी करें:
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="https://upbhulekh.gov.in"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#065f46] hover:bg-[#047857] text-white font-bold text-xs flex items-center space-x-1.5 shadow-2xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open UP Bhulekh (upbhulekh.gov.in)</span>
              </a>
              <button
                type="button"
                onClick={handleCopyLocationParams}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
              >
                {copiedMeta ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="text-emerald-800">✓ Copied (District/Tehsil/Village/Khasra)</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy District / Tehsil / Village / Khasra</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Step 2: Paste Textarea + Parse Button */}
          <div className="space-y-2">
            <label className="flex items-center space-x-2 text-xs font-bold text-gray-800">
              <span className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] font-black">
                2
              </span>
              <span>Paste Copied Khatauni Text from UP Bhulekh</span>
            </label>
            <textarea
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`यहाँ UP Bhulekh से कॉपी की गई खतौनी पेस्ट करें (हिंदी या अंग्रेजी)...\nउदाहरण:\nफसली वर्ष: 1431-1436 | खाता संख्या: 00412 | गाटा संख्या: ${effectiveKhasra}\nखातेदार का नाम: श्री राम कुमार यादव पुत्र स्व. श्री श्याम लाल यादव\nक्षेत्रफल: 0.6320 हेक्टेयर | मालगुजारी: ₹ 32.50\nआदेश: तहसीलदार वाद सं. 112/2022 धारा 34 नामांतरण स्वीकृत`}
              className="w-full rounded-xl border border-gray-300 bg-slate-50 px-3.5 py-2.5 text-xs text-gray-900 font-medium focus:outline-none focus:border-emerald-600 focus:bg-white transition-colors"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleParseText}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center space-x-1.5 shadow-xs cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>Parse &amp; Fill Official Khatauni</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetImport}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear / Reset</span>
                </button>
              </div>
              <span className="text-[11px] text-gray-500 font-medium">
                100% ब्राउज़र-आधारित पार्सर — डेटा आपके ब्राउज़र से बाहर नहीं जाता
              </span>
            </div>
            {parseFeedback && (
              <div
                className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                  parseFeedback.type === "success"
                    ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                    : "bg-amber-50 text-amber-900 border-amber-200"
                }`}
              >
                {parseFeedback.msg}
              </div>
            )}
          </div>
        </div>

        {/* FULL-WIDTH PRINTABLE 13-COLUMN FORM 45 KHATAUNI PARCHMENT CARD */}
        <div
          ref={printableRef}
          className="bg-[#fffefb] border-2 border-amber-600/40 rounded-2xl shadow-md p-4 sm:p-6 space-y-4 text-slate-900"
        >
          {/* Official Header & Status Ribbon */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-stone-300 pb-3">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                राजस्व परिषद उत्तर प्रदेश • उ.प्र. भूलेख नियमावली प्रपत्र संख्या-45 (नियम 141 व 142)
              </div>
              <h3 className="text-lg font-black text-stone-900 mt-0.5">
                अधिकार अभिलेख (खतौनी उद्धरण) — ग्राम {activeDossier.villageHi || activeDossier.village}
              </h3>
            </div>
            <div className="text-right text-xs">
              <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>
                  {importStatus === "imported"
                    ? "Imported from Official UP Bhulekh (User-Provided) + Live GIS Verified"
                    : importStatus === "tier1"
                      ? "BhumiChain Verified Record + Live GIS Verified"
                      : "Live GIS & Postal Verified"}
                </span>
              </div>
            </div>
          </div>

          {/* Auto-Filled Live Verified GIS & Postal Location Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 bg-stone-100/90 border border-stone-200 rounded-xl p-3 text-xs">
            <div>
              <span className="text-[10px] font-bold text-stone-500 uppercase block">जनपद (District)</span>
              <span className="font-extrabold text-stone-900">
                {activeDossier.districtHi || activeDossier.district}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-stone-500 uppercase block">तहसील (Tehsil)</span>
              <span className="font-extrabold text-stone-900">
                {activeDossier.tehsilHi || activeDossier.tehsil}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-stone-500 uppercase block">विकास खंड (Block)</span>
              <span className="font-extrabold text-stone-900">{activeDossier.block}</span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-stone-500 uppercase block">ग्राम (Village)</span>
              <span className="font-extrabold text-stone-900">
                {activeDossier.liveVillageName || activeDossier.village}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-stone-500 uppercase block">डाकघर व पिन (India Post)</span>
              <span className="font-extrabold text-emerald-900 font-mono">
                {livePO ? `${livePO} • ` : ""}
                {livePin}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-stone-500 uppercase block">GPS निर्देशांक (Lat, Lon)</span>
              <span className="font-extrabold text-sky-900 font-mono flex items-center space-x-1">
                <MapPin className="w-3 h-3 text-sky-700 flex-shrink-0" />
                <span>
                  {liveLat}, {liveLng}
                </span>
              </span>
            </div>
            {(activeDossier.farmlandPolygonCount > 0 || (activeDossier.overpassElements || []).length > 0 || activeDossier.fetchedAt) && (
              <div className="col-span-2 sm:col-span-3 lg:col-span-6 pt-2 mt-0.5 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-stone-700 font-semibold">
                  <strong>Overpass GIS Landuse:</strong>{" "}
                  {activeDossier.farmlandPolygonCount || 0} polygon(s)
                  {Array.isArray(activeDossier.overpassElements) && activeDossier.overpassElements.length > 0
                    ? ` • ${activeDossier.overpassElements
                        .slice(0, 3)
                        .map((el) => `${el.name} [${el.landuse}]`)
                        .join(", ")}`
                    : ""}
                </span>
                {activeDossier.fetchedAt && (
                  <span className="font-mono text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    Live Synced: {new Date(activeDossier.fetchedAt).toLocaleTimeString("en-IN", { hour12: true })}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 13-COLUMN OFFICIAL TABLE */}
          <div className="overflow-x-auto border border-stone-300 rounded-xl bg-white">
            <table className="w-full min-w-[1180px] border-collapse text-[11px] text-left">
              <thead>
                <tr className="bg-stone-900 text-amber-100 text-[10.5px]">
                  <th className="border border-stone-700 px-2 py-2 font-bold">1. फसली वर्ष</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">2. भाग</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">3. खाता सं.</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">4. खसरा / गाटा सं.</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">5. क्षेत्रफल (हे. / बीघा / बिस्वा / वर्ग फीट)</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">6. खातेदार व पिता/पति</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">7. सह-खातेदार / अंश</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">8. निवास स्थान</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">9. भूमि श्रेणी व वर्ष</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">10. मालगुजारी (लगान)</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">11. बैंक बंधक / भार</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">12. वाद / विवाद स्थिति</th>
                  <th className="border border-stone-700 px-2 py-2 font-bold">13. आदेश / नामांतरण व टिप्पणी</th>
                </tr>
              </thead>
              <tbody>
                <tr className="align-top bg-white hover:bg-amber-50/30">
                  <td className="border border-stone-300 px-2 py-2.5">
                    {renderEditableCell("fasliYear", "1431-1436")}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5">
                    {renderEditableCell("bhag", "1 (क)")}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5 font-mono">
                    {renderEditableCell("khataNumber", "UP Bhulekh से")}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5 font-mono font-bold text-emerald-900">
                    {renderEditableCell("khasraNumbers", effectiveKhasra)}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5">
                    {isEditMode ? (
                      <div className="space-y-1">
                        <input
                          type="text"
                          value={formCols.hectare || ""}
                          onChange={(e) => handleHectareEdit(e.target.value)}
                          placeholder="0.0000 हे."
                          className="w-24 rounded border border-emerald-400 px-1.5 py-1 text-[11px] font-mono"
                        />
                        <div className="text-[10px] text-gray-600 font-mono">
                          {formCols.pakkaBigha} बीघा • {formCols.biswa} बिस्वा • {formCols.sqFt.toLocaleString("en-IN")} sq.ft
                        </div>
                      </div>
                    ) : formCols.hectare ? (
                      <div className="space-y-0.5 font-mono">
                        <div className="font-black text-stone-900">{formCols.hectare} हेक्टेयर</div>
                        <div className="text-[10px] text-emerald-800 font-semibold">
                          {formCols.pakkaBigha} पक्का बीघा • {formCols.biswa} बिस्वा
                        </div>
                        <div className="text-[10px] text-stone-600">
                          {Number(formCols.sqFt || 0).toLocaleString("en-IN")} वर्ग फीट
                        </div>
                      </div>
                    ) : (
                      <span className="text-gray-400 italic">पेस्ट या एडिट करें</span>
                    )}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5 min-w-[155px]">
                    {isEditMode ? (
                      <div className="space-y-1">
                        <input
                          type="text"
                          value={formCols.ownerName || ""}
                          onChange={(e) => setFormCols((p) => ({ ...p, ownerName: e.target.value }))}
                          placeholder="खातेदार का नाम"
                          className="w-full rounded border border-emerald-400 px-1.5 py-1 text-[11px]"
                        />
                        <input
                          type="text"
                          value={formCols.fatherName || ""}
                          onChange={(e) => setFormCols((p) => ({ ...p, fatherName: e.target.value }))}
                          placeholder="पिता / पति का नाम"
                          className="w-full rounded border border-emerald-400 px-1.5 py-1 text-[11px]"
                        />
                      </div>
                    ) : formCols.ownerName ? (
                      <div className="space-y-0.5">
                        <div className="font-black text-stone-900">{formCols.ownerName}</div>
                        {formCols.fatherName && (
                          <div className="text-[10.5px] text-stone-700">पिता/पति: {formCols.fatherName}</div>
                        )}
                      </div>
                    ) : (
                      <span className="text-amber-800 font-semibold">
                        Pending Official UP Bhulekh Verification
                      </span>
                    )}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5">
                    {renderEditableCell("sahKhatedars", "कोई नहीं / 100%", true)}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5 min-w-[150px]">
                    {renderEditableCell("residence", activeDossier.village, true)}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5">
                    {renderEditableCell("tenureCategory", "श्रेणी / भूमिधर")}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5 font-mono">
                    {renderEditableCell("landRevenue", "₹ —")}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5">
                    {renderEditableCell("bankLien", "UP Bhulekh देखें")}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5">
                    {renderEditableCell("litigation", "UP Bhulekh देखें")}
                  </td>
                  <td className="border border-stone-300 px-2 py-2.5 min-w-[170px]">
                    {renderEditableCell("mutationOrders", "नामांतरण / आदेश विवरण", true)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* EXPORT, QR VERIFY & SAVE ACTIONS */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={exportingPdf}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center space-x-2 shadow-xs cursor-pointer disabled:opacity-60"
            >
              {exportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-emerald-400" />}
              <span>Download Certified PDF Dossier</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQR(true)}
              className="px-4 py-2 rounded-xl bg-white hover:bg-gray-50 text-gray-900 border border-gray-300 font-bold text-xs flex items-center space-x-2 shadow-2xs cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-emerald-700" />
              <span>QR Verification Certificate</span>
            </button>

            <button
              type="button"
              onClick={handleSaveToBhumiChain}
              disabled={savingRegistry}
              className="px-4 py-2 rounded-xl bg-[#065f46] hover:bg-[#047857] text-white font-bold text-xs flex items-center space-x-2 shadow-xs cursor-pointer disabled:opacity-60"
            >
              {savingRegistry ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookmarkPlus className="w-4 h-4 text-emerald-200" />}
              <span>Save to BhumiChain Registry / Local Holdings</span>
            </button>
          </div>

          {saveMessage && (
            <div
              className={`text-xs font-bold px-3 py-1.5 rounded-lg border flex items-center space-x-1.5 ${
                saveMessage.type === "success"
                  ? "bg-emerald-50 text-emerald-900 border-emerald-300"
                  : "bg-red-50 text-red-800 border-red-300"
              }`}
            >
              {saveMessage.type === "success" && <CheckCircle className="w-4 h-4 text-emerald-700 flex-shrink-0" />}
              <span>{saveMessage.msg}</span>
            </div>
          )}
        </div>
      </div>

      {/* QR VERIFICATION CERTIFICATE MODAL */}
      {showQR && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl space-y-4 border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
              <div className="flex items-center space-x-2">
                <QrCode className="w-4 h-4 text-emerald-700" />
                <span className="text-xs font-black text-gray-900">
                  BhumiChain Form 45 QR Verification Certificate
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowQR(false)}
                className="text-gray-400 hover:text-gray-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex justify-center">
              <QRCodeSVG value={qrPayload} size={180} level="M" />
            </div>

            <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 text-xs space-y-1">
              <div className="font-extrabold text-emerald-950">
                {importStatus === "imported"
                  ? "Imported from Official UP Bhulekh (User-Provided) + Live GIS Verified"
                  : importStatus === "tier1"
                    ? "BhumiChain Verified Record + Live GIS Verified"
                    : "Live GIS Verified (UP Bhulekh Ownership Pending)"}
              </div>
              <div className="text-gray-700">
                <strong>जनपद / तहसील / ब्लॉक / ग्राम:</strong> {activeDossier.district} / {activeDossier.tehsil} / {activeDossier.block} / {activeDossier.village}
              </div>
              <div className="text-gray-700 font-mono">
                <strong>गाटा सं:</strong> #{effectiveKhasra} • <strong>खाता सं:</strong> {formCols.khataNumber || "—"} • <strong>पिन:</strong> {livePin}
              </div>
              <div className="text-gray-900 font-bold">
                <strong>खातेदार:</strong> {formCols.ownerName || "Pending Official UP Bhulekh Verification"}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
