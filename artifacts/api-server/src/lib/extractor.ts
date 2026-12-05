import { createWorker } from "tesseract.js";
import { createRequire } from "module";
import zlib from "zlib";

const req = createRequire(import.meta.url);
let resolvedWorkerPath: string | undefined;
try {
  resolvedWorkerPath = req.resolve("tesseract.js/src/worker-script/node/index.js");
} catch {}

// Standardize any date string to DD-MM-YYYY format
export function normalizeDateToDMY(input?: string | null): string {
  if (!input) return "";
  let s = String(input)
    .trim()
    .replace(/\s*([-/.])\s*/g, "$1")
    .replace(/(\d+)(?:st|nd|rd|th)\b/gi, "$1");

  // Fix common OCR digit confusions inside numeric date tokens
  s = s.replace(/(?<=\d)[Oo](?=\d|\b|[-/.])|(?<=^|[-/.])[Oo](?=\d)/g, "0");

  // Already DD-MM-YYYY
  if (/^\d{2}-\d{2}-\d{4}$/.test(s)) return s;

  // YYYY-MM-DD -> DD-MM-YYYY
  const ymdMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymdMatch) {
    const y = ymdMatch[1];
    const m = ymdMatch[2].padStart(2, "0");
    const d = ymdMatch[3].padStart(2, "0");
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${d}-${m}-${y}`;
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, "0");
    const m = dmyMatch[2].padStart(2, "0");
    let y = dmyMatch[3];
    if (y.length === 2) y = `20${y}`;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${d}-${m}-${y}`;
    }
  }

  const months: Record<string, string> = {
    jan: "01", january: "01",
    feb: "02", february: "02",
    mar: "03", march: "03",
    apr: "04", april: "04",
    may: "05",
    jun: "06", june: "06",
    jul: "07", july: "07",
    aug: "08", august: "08",
    sep: "09", sept: "09", september: "09",
    oct: "10", october: "10",
    nov: "11", november: "11",
    dec: "12", december: "12",
  };

  // "07 August 2026" or "20 Aug, 2026"
  const monthMatch = s.match(/(\d{1,2})\s+([a-zA-Z]{3,9}),?\s+(\d{4})/);
  if (monthMatch) {
    const mKey = monthMatch[2].toLowerCase();
    const m = months[mKey] || months[mKey.slice(0, 3)];
    if (m) {
      return `${monthMatch[1].padStart(2, "0")}-${m}-${monthMatch[3]}`;
    }
  }

  // "August 20, 2026" or "Aug 20 2026"
  const monthFirstMatch = s.match(/([a-zA-Z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
  if (monthFirstMatch) {
    const mKey = monthFirstMatch[1].toLowerCase();
    const m = months[mKey] || months[mKey.slice(0, 3)];
    if (m) {
      return `${monthFirstMatch[2].padStart(2, "0")}-${m}-${monthFirstMatch[3]}`;
    }
  }

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const d = String(parsed.getDate()).padStart(2, "0");
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const y = parsed.getFullYear();
    return `${d}-${m}-${y}`;
  }

  return "";
}

// Format a date string or Date object to DD-MM-YYYY for display in UI
export function formatDisplayDateDMY(val?: string | Date | null): string {
  if (!val) return "Not specified";
  if (val instanceof Date) {
    const d = String(val.getDate()).padStart(2, "0");
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const y = val.getFullYear();
    return `${d}-${m}-${y}`;
  }
  return normalizeDateToDMY(String(val)) || String(val);
}

// Detect if a filename is raw / generic (WhatsApp Image, Camera, Scanner, etc.)
export function isGenericFilename(fileName: string): boolean {
  if (!fileName) return true;
  const clean = fileName.replace(/\.[^/.]+$/, "").trim();
  if (clean.length < 5) return true;
  if (/^(whatsapp\s*image|img[_-]?|image[_-]?|scan[_-]?|doc[_-]?|file[_-]?|screenshot|photo|poster|camera|untitled|download|pxl[_-]?|dsc[_-]?)/i.test(clean)) {
    return true;
  }
  if (/^\d+([_\s-]+\d+)*$/.test(clean)) return true;
  return false;
}

function mergeOcrLines(primaryText: string, secondaryText: string): string {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const raw of [...primaryText.split(/\r?\n/), ...secondaryText.split(/\r?\n/)]) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line || line.length < 2) continue;
    const key = line.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(line);
  }

  return merged.join("\n");
}

/**
 * Multi-pass Tesseract OCR supporting file paths or Buffers.
 * Runs Pass 1 (PSM AUTO) on enhanced/primary image, and Pass 2 (PSM SPARSE_TEXT)
 * on the complementary image so colored poster headers and dense tables are both captured.
 */
export async function runOcrOnInputs(options: {
  primaryInput: string | Buffer;
  enhancedInput?: string | Buffer | null;
}): Promise<string> {
  const { primaryInput, enhancedInput } = options;
  let worker: any = null;

  try {
    const workerPromise = (async () => {
      const workerOpts = resolvedWorkerPath ? { workerPath: resolvedWorkerPath } : {};
      worker = await createWorker("eng", 1, workerOpts);

      const firstTarget = enhancedInput || primaryInput;
      const ret1 = await worker.recognize(firstTarget);
      const text1: string = ret1?.data?.text || "";

      // Run a second sparse-text pass on original image (or primary with PSM 11)
      // to catch white-on-colored-banner headers and multi-column callout boxes
      let text2 = "";
      try {
        await worker.setParameters({ tessedit_pageseg_mode: "11" as any });
        const secondTarget = enhancedInput ? primaryInput : primaryInput;
        const ret2 = await worker.recognize(secondTarget);
        text2 = ret2?.data?.text || "";
      } catch (pass2Err) {
        console.warn("[OCR] Pass 2 note:", (pass2Err as Error).message);
      }

      return mergeOcrLines(text1, text2);
    })();

    const timeoutPromise = new Promise<string>((_, reject) =>
      setTimeout(() => reject(new Error("OCR timeout after 30s")), 30000)
    );

    return await Promise.race([workerPromise, timeoutPromise]);
  } catch (err) {
    console.warn("OCR recognition note:", (err as Error).message);
    return "";
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {}
    }
  }
}

// Backwards-compatible single-path helper
export async function runOcrOnImage(filePath: string): Promise<string> {
  return runOcrOnInputs({ primaryInput: filePath });
}

/**
 * Zero-dependency PDF text extraction for digital circular PDFs.
 * Decompresses FlateDecode streams via built-in zlib and extracts Tj/TJ text operators.
 */
export function extractTextFromPdfBuffer(buffer: Buffer): string {
  try {
    const raw = buffer.toString("latin1");
    const chunks: string[] = [];

    const readPdfStringsWithLines = (block: string): string => {
      const linesOut: string[] = [];
      let currentTokens: string[] = [];
      let i = 0;

      const flushLine = () => {
        if (currentTokens.length > 0) {
          linesOut.push(currentTokens.join(" ").replace(/\s+/g, " ").trim());
          currentTokens = [];
        }
      };

      while (i < block.length) {
        const ch = block[i];
        if (ch === "(") {
          let depth = 1;
          i++;
          let rawStr = "";
          while (i < block.length && depth > 0) {
            const c = block[i];
            if (c === "\\" && i + 1 < block.length) {
              rawStr += c + block[i + 1];
              i += 2;
              continue;
            }
            if (c === "(") depth++;
            else if (c === ")") {
              depth--;
              if (depth === 0) {
                i++;
                break;
              }
            }
            rawStr += c;
            i++;
          }
          const decoded = rawStr
            .replace(/\\n/g, " ")
            .replace(/\\r/g, " ")
            .replace(/\\t/g, " ")
            .replace(/\\([()\\])/g, "$1")
            .replace(/[^\x20-\x7E\u00A0-\u024F₹]/g, " ")
            .trim();
          if (decoded) currentTokens.push(decoded);
          continue;
        }

        // Line-positioning operators in PDF content streams trigger a newline between rows
        if (block.startsWith("Td", i) || block.startsWith("TD", i) || block.startsWith("T*", i) || block.startsWith("Tm", i)) {
          flushLine();
          i += 2;
          continue;
        }
        i++;
      }
      flushLine();
      return linesOut.filter(Boolean).join("\n");
    };

    const extractOps = (content: string) => {
      const btMatches = content.match(/BT[\s\S]*?ET/g) || [content];
      for (const block of btMatches) {
        const parsed = readPdfStringsWithLines(block);
        if (parsed) chunks.push(parsed);
      }
    };

    // Inspect compressed & uncompressed PDF streams
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let streamMatch: RegExpExecArray | null;
    while ((streamMatch = streamRegex.exec(raw)) !== null) {
      const streamData = Buffer.from(streamMatch[1], "latin1");
      try {
        const inflated = zlib.inflateSync(streamData).toString("latin1");
        if (/\bBT\b/.test(inflated) || /\bTj\b|\bTJ\b/.test(inflated)) {
          extractOps(inflated);
        }
      } catch {
        // Not FlateDecode or corrupted stream; check raw text operators
        const plain = streamMatch[1];
        if (/\bBT\b/.test(plain) && /\bTj\b|\bTJ\b/.test(plain)) {
          extractOps(plain);
        }
      }
    }

    return chunks.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  } catch (err) {
    console.warn("[PDF Extractor] Failed to parse PDF text:", (err as Error).message);
    return "";
  }
}

export interface ExtractedNotification {
  title: string;
  organization: string;
  category: string;
  vacancies: string;
  qualification: string;
  ageLimit: string;
  startDate: string;
  lastDate: string;
  applicationFee: string;
  description: string;
  applyUrl: string;
}

const KNOWN_ORGS: Array<{ pattern: RegExp; name: string; defaultUrl?: string }> = [
  { pattern: /\b(kpsc|karnataka\s*public\s*service)\b/i, name: "Karnataka Public Service Commission (KPSC)", defaultUrl: "https://kpsc.kar.nic.in" },
  { pattern: /\b(kea|karnataka\s*examination\s*authority)\b/i, name: "Karnataka Examination Authority (KEA)", defaultUrl: "https://cetonline.karnataka.gov.in/kea/" },
  { pattern: /\b(ksp|karnataka\s*state\s*police)\b/i, name: "Karnataka State Police (KSP)", defaultUrl: "https://ksp.karnataka.gov.in" },
  { pattern: /\brevenue\s*department\b/i, name: "Karnataka Revenue Department", defaultUrl: "https://landrecords.karnataka.gov.in" },
  { pattern: /\bschool\s*education\s*department\b/i, name: "Karnataka School Education Department", defaultUrl: "https://schooleducation.karnataka.gov.in" },
  { pattern: /\b(kseab|karnataka\s*school\s*examination)\b/i, name: "Karnataka School Examination and Assessment Board (KSEAB)", defaultUrl: "https://kseab.karnataka.gov.in" },
  { pattern: /\b(rdpr|rural\s*development\s*and\s*panchayat)\b/i, name: "Rural Development & Panchayat Raj (RDPR Karnataka)" },
  { pattern: /\b(wcd|anganwadi|women\s*and\s*child)\b/i, name: "Department of Women & Child Development (WCD)" },
  { pattern: /\b(ssp|state\s*scholarship\s*portal)\b/i, name: "State Scholarship Portal (SSP Karnataka)", defaultUrl: "https://ssp.postmatric.karnataka.gov.in" },
  { pattern: /\b(nsp|national\s*scholarship\s*portal)\b/i, name: "National Scholarship Portal (NSP)", defaultUrl: "https://scholarships.gov.in" },
  { pattern: /\b(seva\s*sindhu|sevasindhu)\b/i, name: "Seva Sindhu (Government of Karnataka)", defaultUrl: "https://sevasindhuservices.karnataka.gov.in" },
  { pattern: /\b(ssc|staff\s*selection\s*commission)\b/i, name: "Staff Selection Commission (SSC)", defaultUrl: "https://ssc.gov.in" },
  { pattern: /\b(upsc|union\s*public\s*service)\b/i, name: "Union Public Service Commission (UPSC)", defaultUrl: "https://upsc.gov.in" },
  { pattern: /\b(rrb|railway\s*recruitment|indian\s*railways?)\b/i, name: "Railway Recruitment Board (RRB)", defaultUrl: "https://www.rrbcdg.gov.in" },
  { pattern: /\b(ibps|institute\s*of\s*banking)\b/i, name: "Institute of Banking Personnel Selection (IBPS)", defaultUrl: "https://www.ibps.in" },
  { pattern: /\b(sbi|state\s*bank\s*of\s*india)\b/i, name: "State Bank of India (SBI)", defaultUrl: "https://sbi.co.in/careers" },
  { pattern: /\b(rbi|reserve\s*bank\s*of\s*india)\b/i, name: "Reserve Bank of India (RBI)", defaultUrl: "https://opportunities.rbi.org.in" },
  { pattern: /\b(india\s*post|postal\s*department|gramin\s*dak\s*sevak|\bgds\b)\b/i, name: "India Post / Department of Posts", defaultUrl: "https://indiapostgdsonline.gov.in" },
  { pattern: /\b(nta|national\s*testing\s*agency)\b/i, name: "National Testing Agency (NTA)", defaultUrl: "https://www.nta.ac.in" },
  { pattern: /\b(vtu|visvesvaraya\s*technological)\b/i, name: "Visvesvaraya Technological University (VTU)", defaultUrl: "https://vtu.ac.in" },
  { pattern: /\b(drdo|defence\s*research)\b/i, name: "Defence Research & Development Organisation (DRDO)", defaultUrl: "https://www.drdo.gov.in" },
  { pattern: /\b(isro|indian\s*space\s*research)\b/i, name: "Indian Space Research Organisation (ISRO)", defaultUrl: "https://www.isro.gov.in" },
  { pattern: /\b(hal|hindustan\s*aeronautics)\b/i, name: "Hindustan Aeronautics Limited (HAL)" },
  { pattern: /\b(bel|bharat\s*electronics)\b/i, name: "Bharat Electronics Limited (BEL)" },
  { pattern: /\b(ksrtc|bmtc|nwkrtc|kkrts|kkrtc)\b/i, name: "Karnataka State Road Transport (KSRTC)", defaultUrl: "https://ksrtc.karnataka.gov.in" },
  { pattern: /\b(bescom|hescom|mescom|gescom|cesc|kptcl|kpcl)\b/i, name: "Karnataka Power Transmission / ESCOM (KPTCL)" },
  { pattern: /\b(indian\s*army|agniveer|join\s*indian\s*army)\b/i, name: "Indian Army", defaultUrl: "https://joinindianarmy.nic.in" },
  { pattern: /\b(indian\s*navy|join\s*indian\s*navy)\b/i, name: "Indian Navy" },
  { pattern: /\b(indian\s*air\s*force|\biaf\b|agnipath)\b/i, name: "Indian Air Force" },
  { pattern: /\b(crpf|bsf|cisf|itbp|ssb|paramilitary)\b/i, name: "Central Armed Police Forces (CAPF)" },
  { pattern: /\b(high\s*court|district\s*court|judiciary)\b/i, name: "High Court / Judicial Department" },
  { pattern: /\b(kvs|kendriya\s*vidyalaya|nvs|navodaya)\b/i, name: "Kendriya / Navodaya Vidyalaya Samiti" },
  { pattern: /\b(social\s*welfare|samaja\s*kalyana|minority\s*welfare|backward\s*classes)\b/i, name: "Social / Backward Classes Welfare Department" },
  { pattern: /\bhealth\s*(?:and|&)\s*family\s*welfare\b/i, name: "Department of Health & Family Welfare" },
];

const RECOGNIZED_POST_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /village\s*administrative\s*officer|\bvao\b/i, label: "Village Administrative Officer (VAO)" },
  { pattern: /land\s*surveyors?|\bsurveyor\b/i, label: "Land Surveyor" },
  { pattern: /graduate\s*primary\s*teacher|\bgpstr\b|\bgpt\b/i, label: "Graduate Primary Teacher (GPSTR)" },
  { pattern: /computer\s*science\s*teacher|\bcst\b/i, label: "Computer Science Teacher (CST)" },
  { pattern: /first\s*division\s*assistant|\bfda\b/i, label: "First Division Assistant (FDA)" },
  { pattern: /second\s*division\s*assistant|\bsda\b/i, label: "Second Division Assistant (SDA)" },
  { pattern: /commercial\s*tax\s*inspector|\bcti\b/i, label: "Commercial Tax Inspector (CTI)" },
  { pattern: /civil\s*police\s*constable|\bcpc\b|\bconstable\b/i, label: "Police Constable" },
  { pattern: /sub\s*inspector|\bpsi\b/i, label: "Sub Inspector (PSI)" },
  { pattern: /panchayat\s*development\s*officer|\bpdo\b/i, label: "Panchayat Development Officer (PDO)" },
  { pattern: /village\s*accountant/i, label: "Village Accountant" },
  { pattern: /gramin\s*dak\s*sevak|\bgds\b/i, label: "Gramin Dak Sevak (GDS)" },
  { pattern: /anganwadi\s*(?:worker|helper)/i, label: "Anganwadi Worker / Helper" },
  { pattern: /assistant\s*engineer|\bjunior\s*engineer|\bae\b|\bje\b/i, label: "Assistant / Junior Engineer" },
  { pattern: /staff\s*nurse|\bnursing\s*officer|\bgnm\b|\banm\b/i, label: "Staff Nurse / Nursing Officer" },
  { pattern: /probationary\s*officer|\bpo\b/i, label: "Probationary Officer (PO)" },
  { pattern: /\bclerk\b|\bldc\b|\budc\b|\bjunior\s*assistant\b/i, label: "Clerk / LDC / Junior Assistant" },
  { pattern: /\bmultitasking\b|\bmts\b/i, label: "Multi Tasking Staff (MTS)" },
  { pattern: /\bcgl\b|combined\s*graduate\s*level/i, label: "Combined Graduate Level (CGL)" },
  { pattern: /\bchsl\b|combined\s*higher\s*secondary/i, label: "Combined Higher Secondary Level (CHSL)" },
  { pattern: /\bntpc\b|non[\s-]*technical\s*popular/i, label: "RRB NTPC" },
  { pattern: /\bapprentice\b/i, label: "Apprentice" },
  { pattern: /\bagniveer\b/i, label: "Agniveer" },
  { pattern: /\bdriver\b|\bconductor\b/i, label: "Driver / Conductor" },
  { pattern: /\bgroup\s*[abcd]\b|\bgroup\s*c\b/i, label: "Group B / C Posts" },
];

export function extractNotificationDetails(
  fileName: string,
  ocrText: string = "",
  hintCategory?: string
): ExtractedNotification {
  const cleanOcr = (ocrText || "")
    .replace(/\r/g, "")
    .replace(/[|¦]/g, " | ")
    .replace(/\u20B9|\b(?:Rs\.?|INR)\s*/gi, "₹")
    .trim();

  const lines = cleanOcr
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length >= 2);

  const fileNameClean = (fileName || "")
    .replace(/\.[^/.]+$/, "")
    .replace(/[_.-]+/g, " ")
    .trim();

  // Keep dots/hyphens intact in `fullText` so URLs and dates remain intact!
  const fullText = `${cleanOcr}\n${fileNameClean}`.trim();
  const lower = fullText.toLowerCase();

  // 1. Detect Category via weighted scoring
  const scores: Record<string, number> = {
    "Govt Jobs": 0,
    Scholarships: 0,
    Exams: 0,
    Admissions: 0,
    "Public Schemes": 0,
  };
  const topText = lines.slice(0, 6).join(" ").toLowerCase();

  const addScore = (cat: string, regex: RegExp, weight: number) => {
    const m = lower.match(regex);
    if (m) scores[cat] += weight * m.length;
    if (topText && regex.test(topText)) scores[cat] += weight * 2;
  };

  addScore("Scholarships", /\b(scholarship|scholarships|vidyasiri|nsp|ssp|epass|stipend|fellowship|post[\s-]*matric|pre[\s-]*matric)\b/gi, 4);
  addScore("Govt Jobs", /\b(recruitment|vacancy|vacancies|posts?|job|jobs|hiring|apply\s*online|kpsc|ksp|ssc|upsc|ibps|constable|officer|engineer|clerk|apprentice|agniveer|surveyor|vao|pdo|fda|sda|gpstr)\b/gi, 3);
  addScore("Exams", /\b(exam|exams|examination|hall\s*ticket|admit\s*card|kcet|ugcet|neet|jee|cet|timetable|time\s*table|date\s*sheet|results?|sslc\s*exam|puc\s*exam|entrance\s*test)\b/gi, 3);
  addScore("Admissions", /\b(admission|admissions|counseling|counselling|seat\s*allotment|iti\s*admission|polytechnic|diploma\s*admission|ug\s*admission|pg\s*admission|enrol?lment\s*open)\b/gi, 4);
  addScore("Public Schemes", /\b(scheme|schemes|yojana|ration\s*card|gruha\s*lakshmi|gruha\s*jyothi|yuvanidhi|annabhagya|shakti|kisan|pension|subsidy|pm[\s-]*kisan|ayushman)\b/gi, 4);

  let category = hintCategory && hintCategory !== "All" ? hintCategory : "Govt Jobs";
  let bestScore = 0;
  for (const [cat, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      category = cat;
    }
  }

  // 2. Detect Department / Organization + fallback default URL
  let organization = "";
  let orgDefaultUrl = "";
  for (const org of KNOWN_ORGS) {
    if (org.pattern.test(fullText)) {
      organization = org.name;
      orgDefaultUrl = org.defaultUrl || "";
      break;
    }
  }

  if (!organization) {
    for (const line of lines.slice(0, 12)) {
      if (
        /\b(department\s+of|ministry\s+of|government\s+of|directorate\s+of|office\s+of\s+the|commission|board|authority|university|corporation|samiti|municipal|panchayat|railways|bank)\b/i.test(line) &&
        line.length >= 6 &&
        line.length <= 100
      ) {
        organization = line.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9)]+$/g, "").trim();
        break;
      }
    }
  }

  if (!organization && lines.length > 0 && /karnataka/i.test(lower)) {
    organization = "Government of Karnataka";
  }

  // 3. Detect Specific Post Names / Roles
  const recognizedPosts: string[] = [];
  for (const post of RECOGNIZED_POST_PATTERNS) {
    if (post.pattern.test(fullText)) {
      recognizedPosts.push(post.label);
    }
  }

  // 4. Construct Accurate Notification Title from Poster Headline / OCR Text
  let postTitle = "";

  // Check explicit labeled Title / Post / Notification Name lines first
  for (const line of lines.slice(0, 20)) {
    const labeled = line.match(
      /^(?:notification(?:\s*title)?|post\s*name|name\s*of\s*(?:the\s*)?post|recruitment\s*for|subject|scheme\s*name|scholarship\s*name|exam\s*name)[:\-\s]+(.{5,120})$/i
    );
    if (labeled) {
      postTitle = labeled[1].trim();
      break;
    }
  }

  if (!postTitle) {
    // Score lines across OCR output to find the true poster headline, skipping metadata key-value rows
    const noiseLine = /^(https?:\/\/|www\.|tel:|phone|call|helpline|whatsapp|apply\s*(?:now|at|online)?$|visit|airnet|date|last\s*date|start(?:ing)?\s*date|age\s*limit|fee|qualification|page\s*\d|\d{2}[-/.]\d{2}[-/.]\d{4}$)/i;
    const metadataKvLine = /^(?:total\s*(?:vacancies|posts?|seats?)|vacancies|no\.?\s*of\s*(?:vacancies|posts?|seats?)|organization|department|qualification|min(?:imum)?\.?\s*qualification|eligibility|age\s*limit|application\s*fee|exam(?:ination)?\s*fee|fees?|start(?:ing)?\s*date|opening\s*date|last\s*date|closing\s*date|important\s*dates?|official\s*(?:website|portal)|website|apply\s*online|how\s*to\s*apply|note)\s*[:\-–=]/i;
    const headlineRegex = /\b(recruitment|notification|invites?\s*applications?|scholarship|admission|examination|exam|hall\s*ticket|admit\s*card|timetable|apprentice|yojana|scheme|counseling|counselling|allotment|hiring|officer|constable|inspector|assistant|engineer|teacher|surveyor|clerk|nurse)\b/i;

    let bestLine = "";
    let bestLineScore = -1;
    for (let idx = 0; idx < Math.min(lines.length, 30); idx++) {
      const l = lines[idx];
      if (l.length < 8 || l.length > 130 || noiseLine.test(l) || metadataKvLine.test(l)) continue;
      if (/^[\d\s\-./,:₹]+$/.test(l)) continue;

      let s = 0;
      if (headlineRegex.test(l)) s += 10;
      if (RECOGNIZED_POST_PATTERNS.some((p) => p.pattern.test(l))) s += 6;
      if (idx <= 4) s += 5 - idx;
      if (/\b20\d{2}\b/.test(l)) s += 3;
      if (organization && l.toLowerCase() === organization.toLowerCase()) s -= 4;
      if (/[a-zA-Z]{4,}/.test(l)) s += 2;

      if (s > bestLineScore) {
        bestLineScore = s;
        bestLine = l;
      }
    }

    if (bestLine && bestLineScore >= 5) {
      postTitle = bestLine.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9)]+$/g, "").trim();
    } else if (recognizedPosts.length > 0) {
      const orgPrefix = organization ? `${organization} - ` : "";
      postTitle = `${orgPrefix}${recognizedPosts.slice(0, 3).join(" & ")} Recruitment ${new Date().getFullYear()}`;
    } else if (bestLine) {
      postTitle = bestLine;
    }
  }

  if (!postTitle) {
    if (!isGenericFilename(fileName)) {
      postTitle = fileNameClean.replace(/\b\w/g, (c) => c.toUpperCase());
    } else if (organization) {
      postTitle = `${organization} - ${category} Notification ${new Date().getFullYear()}`;
    } else {
      postTitle = "";
    }
  }

  // 5. Total Vacancies Extraction
  let vacancies = "";
  const vacLabelMatch =
    cleanOcr.match(/(?:total\s*(?:vacancies|posts?|seats?)|no\.?\s*of\s*(?:vacancies|posts?|seats?)|number\s*of\s*(?:vacancies|posts?)|vacancies|total\s*intake)\s*[:\-–=]\s*([^\n]{1,50})/i) ||
    fullText.match(/\b(\d[\d,]*\+?)\s*(?:vacancies|posts?|positions|seats?|openings?)\b/i);

  if (vacLabelMatch) {
    const rawVac = vacLabelMatch[1].trim();
    const numMatch = rawVac.match(/(\d[\d,]*\+?)/);
    if (numMatch) {
      const suffix = /\b(seats?|openings?)\b/i.test(vacLabelMatch[0]) ? "Seats" : "Posts";
      vacancies = `${numMatch[1]} ${suffix}`;
    } else if (rawVac.length >= 3 && rawVac.length <= 45) {
      vacancies = rawVac;
    }
  }

  // 6. Important Dates Extraction (Always DD-MM-YYYY)
  const dateTokenPattern =
    "(\\d{1,2}\\s*[-/.]\\s*\\d{1,2}\\s*[-/.]\\s*\\d{2,4}|\\d{4}\\s*[-/.]\\s*\\d{1,2}\\s*[-/.]\\s*\\d{1,2}|\\d{1,2}(?:st|nd|rd|th)?\\s+[a-zA-Z]{3,9},?\\s+\\d{4}|[a-zA-Z]{3,9}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4})";

  let startDate = "";
  let lastDate = "";

  // Range on a single line e.g. "01-08-2026 to 31-08-2026"
  const rangeMatch = cleanOcr.match(
    new RegExp(`${dateTokenPattern}\\s*(?:to|till|[-–—])\\s*${dateTokenPattern}`, "i")
  );
  if (rangeMatch) {
    const d1 = normalizeDateToDMY(rangeMatch[1]);
    const d2 = normalizeDateToDMY(rangeMatch[2]);
    if (d1) startDate = d1;
    if (d2) lastDate = d2;
  }

  const startLabelMatch = cleanOcr.match(
    new RegExp(
      `(?:application\\s*starts?|start\\s*date|opening\\s*date|commencement\\s*(?:date|of)?|apply\\s*from|registration\\s*starts?|from\\s*date|date\\s*of\\s*(?:issue|notification))[^\\n\\d]{0,35}${dateTokenPattern}`,
      "i"
    )
  );
  if (startLabelMatch) {
    const parsed = normalizeDateToDMY(startLabelMatch[1]);
    if (parsed) startDate = parsed;
  }

  const lastLabelMatch = cleanOcr.match(
    new RegExp(
      `(?:last\\s*date(?:\\s*(?:to|for)\\s*(?:apply|submission|online))?|closing\\s*date|end\\s*date|deadline|due\\s*date|apply\\s*(?:before|till|upto)|on\\s*or\\s*before|valid\\s*upto)[^\\n\\d]{0,40}${dateTokenPattern}`,
      "i"
    )
  );
  if (lastLabelMatch) {
    const parsed = normalizeDateToDMY(lastLabelMatch[1]);
    if (parsed) lastDate = parsed;
  }

  // Fallback: collect all valid dates found in OCR text if labeled match missed
  if (!startDate || !lastDate) {
    const allDateMatches = cleanOcr.match(new RegExp(dateTokenPattern, "gi")) || [];
    const normalizedDates = Array.from(
      new Set(allDateMatches.map((d) => normalizeDateToDMY(d)).filter((d) => /^\d{2}-\d{2}-\d{4}$/.test(d)))
    );
    if (normalizedDates.length >= 2) {
      if (!startDate) startDate = normalizedDates[0];
      if (!lastDate) lastDate = normalizedDates[normalizedDates.length - 1];
    } else if (normalizedDates.length === 1 && !lastDate) {
      lastDate = normalizedDates[0];
    }
  }

  // 7. Qualifications Extraction
  let qualification = "";
  const qualLineMatch = cleanOcr.match(
    /(?:educational\s*qualification|min(?:imum)?\.?\s*qualification|essential\s*qualification|qualification|eligibility(?:\s*criteria)?|who\s*can\s*apply)\s*[:\-–]\s*([^\n]{3,120})/i
  );
  if (qualLineMatch) {
    qualification = qualLineMatch[1].trim().replace(/\s+/g, " ");
  }

  if (!qualification) {
    const detectedQuals: string[] = [];
    if (/\b(?:7th|8th|5th)\s*(?:pass|std|class)?\b/i.test(lower)) detectedQuals.push("8th / 7th Pass");
    if (/\b(?:10th|sslc|matric(?:ulation)?)\b/i.test(lower)) detectedQuals.push("10th / SSLC");
    if (/\b(?:12th|puc|ii\s*puc|intermediate|hsc|plus\s*two|\+2)\b/i.test(lower)) detectedQuals.push("PUC / 12th");
    if (/\biti\b/i.test(lower)) detectedQuals.push("ITI");
    if (/\bdiploma\b/i.test(lower)) detectedQuals.push("Diploma");
    if (/\b(?:d\.?\s*el\.?\s*ed|b\.?\s*ed)\b/i.test(lower)) detectedQuals.push("D.El.Ed / B.Ed");
    if (/\b(?:gnm|anm|b\.?\s*sc\s*nursing|mbbs|bams|bhms|b\.?\s*pharm|d\.?\s*pharm)\b/i.test(lower)) detectedQuals.push("Medical / Nursing / Pharmacy");
    if (/\b(?:b\.?\s*e|b\.?\s*tech|bca|b\.?\s*sc|b\.?\s*com|b\.?\s*a|bba|llb)\b/i.test(lower)) {
      const degMatches = Array.from(new Set(fullText.match(/\b(?:B\.?E|B\.?Tech|BCA|B\.?Sc|B\.?Com|B\.?A|BBA|LLB)\b/gi) || []));
      detectedQuals.push(degMatches.join(" / "));
    } else if (/\b(?:any\s*degree|bachelor'?s\s*degree|graduat(?:e|ion))\b/i.test(lower)) {
      detectedQuals.push("Any Degree / Graduation");
    }
    if (/\b(?:post\s*graduat(?:e|ion)|master'?s|m\.?\s*sc|m\.?\s*a|m\.?\s*com|mca|mba|m\.?\s*tech)\b/i.test(lower)) {
      detectedQuals.push("Post Graduate / Master's Degree");
    }
    if (detectedQuals.length > 0) {
      qualification = Array.from(new Set(detectedQuals)).join(", ");
    }
  }

  // 8. Age Limit Extraction
  let ageLimit = "";
  const ageMinMaxMatch = cleanOcr.match(/min(?:imum)?\.?(?:\s*age)?\s*[:\-]?\s*(\d{2})\s*(?:years?|yrs?)?\s*[|,;/&\s]+max(?:imum)?\.?(?:\s*age)?\s*[:\-]?\s*(\d{2})\s*(?:years?|yrs?)?/i);
  const ageRangeMatch = cleanOcr.match(/(?:age\s*(?:limit|criteria|range)?)\s*[:\-]?\s*(\d{2})\s*(?:to|[-–—])\s*(\d{2})\s*(?:years?|yrs?)?/i);
  const ageLineMatch = cleanOcr.match(/(?:age\s*(?:limit|criteria)|upper\s*age)\s*[:\-]\s*([^\n]{3,70})/i);

  if (ageMinMaxMatch) {
    ageLimit = `${ageMinMaxMatch[1]} - ${ageMinMaxMatch[2]} Years`;
  } else if (ageRangeMatch) {
    ageLimit = `${ageRangeMatch[1]} - ${ageRangeMatch[2]} Years`;
  } else if (ageLineMatch) {
    ageLimit = ageLineMatch[1].trim();
  } else {
    const simpleRange = cleanOcr.match(/\b(\d{2})\s*(?:to|-)\s*(\d{2})\s*(?:years|yrs)\b/i);
    if (simpleRange) {
      ageLimit = `${simpleRange[1]} - ${simpleRange[2]} Years`;
    }
  }
  if (ageLimit && /relaxation/i.test(lower) && !/relaxation/i.test(ageLimit)) {
    ageLimit += " (Relaxation as per rules)";
  }

  // 9. Application Fee Extraction
  let applicationFee = "";
  const feeLineMatch = cleanOcr.match(
    /(?:application\s*fee|exam(?:ination)?\s*fee|registration\s*fee|fees?)\s*[:\-–]\s*([^\n]{2,110})/i
  );
  if (feeLineMatch) {
    applicationFee = feeLineMatch[1].trim().replace(/\s+/g, " ");
  } else {
    const catFees: string[] = [];
    const genFee = cleanOcr.match(/(?:general|gen|ur|obc|2a|2b|3a|3b)[^₹\n]{0,20}(₹\s*\d[\d,]*)/i);
    const scFee = cleanOcr.match(/(?:sc\s*\/?\s*st|cat[\s-]*1|pwd|women|female)[^₹\n]{0,20}(₹\s*\d[\d,]*|free|nil|exempted)/i);
    if (genFee) catFees.push(`General/OBC: ${genFee[1].replace(/\s+/g, "")}`);
    if (scFee) catFees.push(`SC/ST: ${scFee[1].replace(/\s+/g, "")}`);
    if (catFees.length > 0) {
      applicationFee = catFees.join(", ");
    } else if (/\b(no\s*application\s*fee|free\s*application|fee\s*exempted|nil\s*fee)\b/i.test(lower)) {
      applicationFee = "Free (No Application Fee)";
    } else {
      const anyRupeeFee = cleanOcr.match(/(?:₹|INR\s*)(\d{2,5})\b/i);
      if (anyRupeeFee) {
        applicationFee = `₹${anyRupeeFee[1]}`;
      } else if (category === "Scholarships" || category === "Public Schemes") {
        applicationFee = "Free / As per scheme";
      }
    }
  }

  // 10. Official Website / Apply URL Extraction
  let applyUrl = "";
  const urlMatch = cleanOcr.match(
    /(?:https?:\/\/|www\.)[a-zA-Z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+/i
  ) || cleanOcr.match(
    /\b[a-z0-9\-]+(?:\.[a-z0-9\-]+)*\.(?:gov\.in|nic\.in|karnataka\.gov\.in|edu\.in|ac\.in|org\.in|in)\b(?:\/[^\s,)]*)?/i
  );

  if (urlMatch) {
    let rawUrl = urlMatch[0].replace(/[.,;:)\]]+$/, "");
    if (!/^https?:\/\//i.test(rawUrl)) {
      rawUrl = `https://${rawUrl}`;
    }
    applyUrl = rawUrl;
  } else if (orgDefaultUrl) {
    applyUrl = orgDefaultUrl;
  }

  // 11. Structured Description combining extracted facts & poster OCR highlights
  const summaryLines: string[] = [];
  if (postTitle) summaryLines.push(postTitle);
  if (organization) summaryLines.push(`• Department / Organization: ${organization}`);
  if (vacancies) summaryLines.push(`• Total Vacancies: ${vacancies}`);
  if (qualification) summaryLines.push(`• Minimum Qualification: ${qualification}`);
  if (ageLimit) summaryLines.push(`• Age Limit: ${ageLimit}`);
  if (applicationFee) summaryLines.push(`• Application Fee: ${applicationFee}`);
  if (startDate || lastDate) {
    summaryLines.push(`• Important Dates: ${startDate || "Open"} to ${lastDate || "Check notice"}`);
  }
  if (applyUrl) summaryLines.push(`• Official Website: ${applyUrl}`);

  const meaningfulOcrExcerpt = lines
    .filter((l) => l.length >= 12 && l !== postTitle && l !== organization)
    .slice(0, 6)
    .join("\n");

  const description = [
    summaryLines.join("\n"),
    meaningfulOcrExcerpt ? `\nPoster Highlights:\n${meaningfulOcrExcerpt}` : "",
    `\nApply online with complete document verification and assistance at Airnet Computers.`,
  ]
    .filter(Boolean)
    .join("\n")
    .trim();

  return {
    title: postTitle,
    organization: organization || "Government / Official Authority",
    category,
    vacancies,
    qualification,
    ageLimit,
    startDate,
    lastDate,
    applicationFee,
    description,
    applyUrl,
  };
}
