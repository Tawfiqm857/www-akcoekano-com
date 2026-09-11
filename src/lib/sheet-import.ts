// Read a tabular score sheet from CSV, Excel (.xlsx/.xls) or Word (.docx).
// Everything runs in the browser and returns a plain string matrix.

import { parseCsv } from "./csv";

export type SheetTable = { name: string; table: string[][] };

function clean(table: string[][]): string[][] {
  return table
    .map((r) => r.map((c) => (c ?? "").toString().trim()))
    .filter((r) => r.some((c) => c !== ""));
}

async function readText(file: File): Promise<string> {
  return await file.text();
}

async function readExcel(file: File): Promise<SheetTable[]> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  return wb.SheetNames.map((name) => {
    const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[name]!, {
      header: 1,
      raw: false,
      defval: "",
      blankrows: false,
    });
    return { name, table: clean(rows as unknown as string[][]) };
  }).filter((s) => s.table.length > 0);
}

async function readDocx(file: File): Promise<SheetTable[]> {
  const mammoth = await import("mammoth");
  const buf = await file.arrayBuffer();
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: buf });
  const doc = new DOMParser().parseFromString(html, "text/html");
  const tables = Array.from(doc.querySelectorAll("table"));
  const out: SheetTable[] = [];
  tables.forEach((t, i) => {
    const table = Array.from(t.querySelectorAll("tr")).map((tr) =>
      Array.from(tr.querySelectorAll("th,td")).map((td) => td.textContent ?? ""),
    );
    const cleaned = clean(table);
    if (cleaned.length > 1) out.push({ name: `Table ${i + 1}`, table: cleaned });
  });
  return out;
}

async function readPdf(file: File): Promise<SheetTable[]> {
  const { readPdfTables } = await import("./pdf-table");
  const tables = await readPdfTables(file);
  if (tables.length === 0) {
    throw new Error(
      "No readable text found in that PDF — it looks like a scan. Upload the Excel, Word or CSV version instead.",
    );
  }
  return tables.map((t) => ({ name: t.name, table: clean(t.table) })).filter((t) => t.table.length > 1);
}

/** Detects the file type by extension and returns every usable table it holds. */
export async function readTabularFile(file: File): Promise<SheetTable[]> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "xlsx" || ext === "xls" || ext === "xlsm") return readExcel(file);
  if (ext === "docx") return readDocx(file);
  if (ext === "pdf") return readPdf(file);
  if (ext === "csv" || ext === "txt") {
    const table = clean(parseCsv(await readText(file)));
    return table.length ? [{ name: "CSV", table }] : [];
  }
  throw new Error("Unsupported file type — upload a .pdf, .csv, .xlsx or .docx file");
}

/* ------------------------------------------------------------------ *
 * Wide "matrix" score sheets (FUDMA / AKCOE official layout)
 * ------------------------------------------------------------------ *
 * One row per student, one CA / EXAM / TOTAL triplet per course:
 *
 *   row A  CONTACT 1 (100 LEVEL)     <- contact number + level
 *   row B  COURSE     ...  GCE101 | | | GCE102 | |      <- course codes
 *   row C  C/UNIT     ...  2      | | | 2      | |      <- credit units
 *   row D  STATUS     ...  C      | | | C      | |      <- course status
 *   row E  MAX. CONT. | CONT. SPEN | CA | EXAM | TOTAL | CA | EXAM | TOTAL
 *   rows   1 | NAME ____ MATRIC | 8 | 1 | 24 | 26 | 50 | ...
 *
 * Scores are read verbatim: CA stays CA, EXAM stays EXAM, nothing is
 * scaled, split or clamped.
 */

export type MatrixRow = {
  matric_number: string;
  student_name: string | null;
  course_code: string;
  credit_units: number | null;
  contact_no: number | null;
  ca: number | null;
  ca1: number | null;
  ca2: number | null;
  ca3: number | null;
  ca4: number | null;
  exam: number | null;
  total: number | null;
  status_code: string | null;
};

const MATRIC_RE = /([A-Z]{3,}\s*\/[A-Z0-9]{2,}[A-Z0-9/\s.-]*\/\s*\d{2,})/i;
/** Looser fallback for sheets whose matric cells lost their slashes, e.g. "AKCOE2022ISS001". */
const MATRIC_LOOSE_RE = /\b([A-Z]{2,}[A-Z0-9./-]*\d{2,}[A-Z0-9./-]*)\b/i;

function toNum(v: unknown): number | null {
  let s = (v ?? "").toString().trim();
  if (s === "" || /^[-_]+$/.test(s)) return null;
  // Sheets often format numbers in an accounting style, e.g. "(2)" for 2.
  const paren = s.match(/^\((.+)\)$/);
  if (paren) s = paren[1];
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function rowText(row: string[] | undefined): string {
  return (row ?? []).join(" ").toUpperCase();
}

type ScoreKey = "ca" | "ca1" | "ca2" | "ca3" | "ca4" | "exam" | "total";

/**
 * Maps a score-column header to a component key, tolerating the many spellings
 * real sheets use ("C.A", "CAT 1", "EXAMS", "TOT.", "GRAND TOTAL", …).
 */
function scoreKey(cell: unknown): ScoreKey | null {
  const s = (cell ?? "").toString().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!s) return null;
  const numbered = s.match(/^CA?T?([1-4])$/) ?? s.match(/^CA([1-4])$/) ?? s.match(/^TEST([1-4])$/);
  if (numbered) return `ca${numbered[1]}` as ScoreKey;
  if (["CA", "CAT", "CAS", "CASCORE", "CATOTAL", "TESTS", "TEST", "CONTINUOUSASSESSMENT", "CONTASSESSMENT"].includes(s)) return "ca";
  if (s.startsWith("EXAM") || s === "EXM" || s === "THEORY") return "exam";
  if (["TOTAL", "TOT", "TOTALSCORE", "GRANDTOTAL", "AGG", "AGGREGATE", "SCORE"].includes(s)) return "total";
  return null;
}

function headerRowIndex(table: string[][]): number {
  return table.findIndex((r) => {
    const keys = new Set((r ?? []).map(scoreKey).filter(Boolean) as ScoreKey[]);
    const hasCa = [...keys].some((k) => k.startsWith("ca"));
    return hasCa && (keys.has("exam") || keys.has("total"));
  });
}

/** True when the table looks like the wide matrix layout rather than a flat list. */
export function looksLikeMatrix(table: string[][]): boolean {
  return headerRowIndex(table) >= 0;
}

type Group = { start: number; cols: Partial<Record<ScoreKey, number>> };

/** Splits the score header row into one column group per course. */
function buildGroups(header: string[]): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  for (let c = 0; c < header.length; c++) {
    const key = scoreKey(header[c]);
    if (!key) continue;
    const startsNewCourse =
      key.startsWith("ca") &&
      current !== null &&
      (current.cols.exam !== undefined || current.cols.total !== undefined);
    if (!current || current.cols[key] !== undefined || startsNewCourse) {
      current = { start: c, cols: {} };
      groups.push(current);
    }
    current.cols[key] = c;
  }
  return groups;
}

/**
 * Parses one wide matrix table into flat per-course rows.
 * Returns warnings for anything that could not be read (missing credit units,
 * missing course code, unreadable matric number, …) — never silently drops data.
 */
export function parseMatrixTable(
  table: string[][],
  hint?: string,
): { rows: MatrixRow[]; warnings: string[] } {
  const warnings: string[] = [];
  const up = (v: unknown) => (v ?? "").toString().trim().toUpperCase();

  const headerIdx = headerRowIndex(table);
  if (headerIdx < 0) return { rows: [], warnings: ["No CA / EXAM header row found"] };
  const header = table[headerIdx];

  const groups = buildGroups(header);
  if (groups.length === 0) return { rows: [], warnings: ["No CA columns found"] };
  const firstScoreCol = groups[0].start;

  // Rows above the header carry the course code / credit unit / status bands.
  const above = table.slice(0, headerIdx);
  const findBand = (...labels: string[]) => {
    for (let i = above.length - 1; i >= 0; i--) {
      if ((above[i] ?? []).some((c) => labels.includes(up(c)))) return i;
    }
    return -1;
  };

  const unitRow = findBand("C/UNIT", "CREDIT UNIT", "C/UNITS", "CU", "UNIT", "UNITS");
  const statusRow = findBand("STATUS", "COURSE STATUS");
  // Course-code band: the last row above the header that has a value in the
  // first score column and is not the unit or status band.
  let codeRow = -1;
  for (let i = above.length - 1; i >= 0; i--) {
    if (i === unitRow || i === statusRow) continue;
    if ((above[i]?.[firstScoreCol] ?? "").toString().trim() !== "") { codeRow = i; break; }
  }
  if (codeRow < 0) return { rows: [], warnings: ["Could not find the course-code header row"] };

  // Contact number, e.g. "CONTACT 1 (100 LEVEL)".
  let contact: number | null = null;
  const banner = above.map(rowText).join(" | ") + " | " + (hint ?? "").toUpperCase();
  const direct = banner.match(/CONTACT\s*[.:]?\s*(\d+)/);
  if (direct) contact = Number(direct[1]);
  if (contact === null) {
    // Level + semester titled sheets, e.g. "300 LEVEL (FIRST SEM.)":
    // contact = 2 x level - 1 for first semester, 2 x level for second.
    const lvl = banner.match(/(\d)00\s*(?:LEVEL|L\b)/);
    if (lvl) {
      const level = Number(lvl[1]);
      if (/SECOND\s*SEM/.test(banner)) contact = level * 2;
      else if (/FIRST\s*SEM/.test(banner)) contact = level * 2 - 1;
      else {
        contact = level * 2 - 1;
        warnings.push(`Sheet names level ${level} but no semester — treated as contact ${contact}`);
      }
    }
  }
  if (/CARRYOVER/.test(banner)) {
    warnings.push("Carry-over course columns are recorded only where they carry a CA / EXAM pair");
  }
  if (contact === null) warnings.push("No contact or level label found — rows default to contact 1");

  const courses = groups.map((g) => ({
    ...g,
    code: (table[codeRow]?.[g.start] ?? "").toString().replace(/\s+/g, "").toUpperCase(),
    units: unitRow >= 0 ? toNum(table[unitRow]?.[g.start]) : null,
    status: statusRow >= 0 ? up(table[statusRow]?.[g.start]) || null : null,
  })).filter((c) => {
    // Blank template columns carry "0" or nothing instead of a real course code.
    if (!c.code || !/[A-Z]/.test(c.code)) return false;
    return true;
  });
  if (courses.length === 0) return { rows: [], warnings: ["No course codes found above the score columns"] };

  const rows: MatrixRow[] = [];
  let unreadable = 0;
  let loose = 0;
  let blankScores = 0;

  for (let i = headerIdx + 1; i < table.length; i++) {
    const r = table[i];
    // Identity columns only: anything to the left of the first score column that
    // still reads like text (the S/N, MAX. CONT. and CONT. SPEN cells are numeric).
    const identity = r.slice(0, firstScoreCol);
    const joined = identity.filter((c) => /[A-Za-z]/.test(c ?? "")).join(" ");
    let m = joined.match(MATRIC_RE);
    if (!m) {
      // Header-less or slash-less matric cells: accept a token carrying both
      // letters and at least two digits before giving up on the row.
      const looseHit = joined.match(MATRIC_LOOSE_RE);
      const hasScores = r.slice(firstScoreCol).some((c) => toNum(c) !== null);
      if (looseHit && hasScores) { m = looseHit; loose++; }
      else {
        if (hasScores) unreadable++;
        continue;
      }
    }
    const matric = m[1].replace(/\s+/g, "").toUpperCase();
    const name = joined
      .replace(MATRIC_RE, "")
      .replace(MATRIC_LOOSE_RE, "")
      .replace(/_+/g, " ")
      .replace(/^\s*\d+\s*/, "")
      .replace(/\s+\d+(\s+\d+)*\s*$/, "")
      .replace(/\s+/g, " ")
      .trim() || null;

    for (const c of courses) {
      const at = (k: ScoreKey) => (c.cols[k] !== undefined ? toNum(r[c.cols[k]!]) : null);
      const ca1 = at("ca1"), ca2 = at("ca2"), ca3 = at("ca3"), ca4 = at("ca4");
      const caCombined = at("ca");
      const exam = at("exam");
      const total = at("total");
      const parts = [ca1, ca2, ca3, ca4];
      const ca: number | null = parts.some((p) => p !== null)
        ? parts.reduce((s: number, p) => s + (p ?? 0), 0)
        : caCombined;
      if (ca === null && exam === null && total === null) continue; // course not taken
      if (exam === null && ca !== null) blankScores++;
      rows.push({
        matric_number: matric,
        student_name: name,
        course_code: c.code,
        credit_units: c.units,
        contact_no: contact ?? 1,
        ca,
        ca1: parts.some((p) => p !== null) ? ca1 : caCombined,
        ca2, ca3, ca4,
        exam,
        total,
        status_code: "OK",
      });
    }
  }

  // Blank template columns: a course where every single student scores nothing
  // is an empty column on the source sheet, not a college-wide zero. Those rows
  // import as incomplete drafts instead of counting as failures.
  const byCourse = new Map<string, MatrixRow[]>();
  for (const r of rows) {
    const list = byCourse.get(r.course_code) ?? [];
    list.push(r);
    byCourse.set(r.course_code, list);
  }
  for (const [code, list] of byCourse) {
    const allZero = list.every(
      (r) => (r.ca ?? 0) === 0 && (r.exam ?? 0) === 0 && (r.total ?? 0) === 0,
    );
    if (!allZero) continue;
    for (const r of list) {
      r.ca = null; r.ca1 = null; r.ca2 = null; r.ca3 = null; r.ca4 = null;
      r.exam = null; r.total = null;
      r.status_code = "INC";
    }
    warnings.push(`${code}: every score in that column was blank or zero — ${list.length} entr${list.length === 1 ? "y" : "ies"} imported as incomplete drafts, not as failures`);
  }

  if (loose) warnings.push(`${loose} row(s) had an unlabelled or slash-less matric number — read from the identity column, please verify`);
  if (unreadable) warnings.push(`${unreadable} scored row(s) had no readable matric number and were skipped`);
  if (blankScores) warnings.push(`${blankScores} entr(y/ies) have a CA score but no exam score — imported exactly as written`);
  if (unitRow < 0) warnings.push("No C/UNIT band found — credit units fall back to the existing course record");

  return { rows, warnings };
}

/* ------------------------------------------------------------------ *
 * Official result-sheet layout (the portal's own on-screen / PDF sheet)
 * ------------------------------------------------------------------ *
 *   row A  ... CREDIT | SEMESTER COURSES ... | CURRENT | PREVIOUS | ...
 *   row B  S/N | NAME & MATRIC NUMBER | MAX STD | OPEN | ARA231 | ARA241 |
 *          ... | TCR | TCE | TQP | GPA | CCR | ... | REMARK
 *   row C  (CU) values under each course code
 *   rows   1 | NAME  FUDMA/AKCOE/22/ARA/0001 | 5 | 2 | 62 B | 55 C | ...
 *
 * One score cell per course — read verbatim as the student's total.
 */

const COURSE_CODE_RE = /^([A-Z]{2,4})[\s-]?(\d{3})$/;

function normUp(v: unknown): string {
  return (v ?? "").toString().trim().toUpperCase();
}

function summaryColumn(cell: unknown): boolean {
  const s = normUp(cell).replace(/[^A-Z]/g, "");
  return ["TCR", "TCE", "TQP", "GPA", "CCR", "CCE", "CGP", "CGPA", "TGP"].includes(s);
}

function officialHeaderIndex(table: string[][]): number {
  return table.findIndex((r) => {
    const cells = (r ?? []).map((c) => normUp(c).replace(/[^A-Z]/g, ""));
    return cells.includes("TCR") && (cells.includes("TQP") || cells.includes("TGP") || cells.includes("GPA")) &&
      (r ?? []).some((c) => COURSE_CODE_RE.test(normUp(c).replace(/\s+/g, " ")));
  });
}

/** True when the table uses the official result-sheet layout (one cell per course). */
export function looksLikeOfficialSheet(table: string[][]): boolean {
  return officialHeaderIndex(table) >= 0;
}

/** Reads the contact/semester number from the text printed above the table. */
function detectContact(banner: string): { contact: number | null; warning: string | null } {
  const direct = banner.match(/CONTACT\s*[.:]?\s*(\d+)/);
  if (direct) return { contact: Number(direct[1]), warning: null };
  // "300 LEVEL", "LEVEL 300", "LEVEL: 300"
  const lvl =
    banner.match(/(\d)00\s*(?:LEVEL|L\b)/) ??
    banner.match(/LEVEL\s*[:|]?\s*(\d)00/);
  if (lvl) {
    const level = Number(lvl[1]);
    const second = /SECOND\s*SEM/.test(banner) || /SEMESTER\s*[:|]?\s*2(ND)?\b/.test(banner);
    const first = /FIRST\s*SEM/.test(banner) || /SEMESTER\s*[:|]?\s*1(ST)?\b/.test(banner);
    if (second) return { contact: level * 2, warning: null };
    if (first) return { contact: level * 2 - 1, warning: null };
    return {
      contact: level * 2 - 1,
      warning: `Sheet names level ${level} but no semester — treated as first semester`,
    };
  }
  return { contact: null, warning: "No contact, level or semester label found — rows default to contact 1" };
}

/** Pulls the mark out of a course cell, whatever order it prints in ("50 C", "C 50"). */
export function cellScore(cell: unknown): { total: number | null; grade: string | null } {
  const s = (cell ?? "").toString().trim();
  if (!s) return { total: null, grade: null };
  const num = s.match(/-?\d+(\.\d+)?/);
  const letter = s.match(/\b([A-F])\b/i);
  return {
    total: num ? Number(num[0]) : null,
    grade: letter ? letter[1].toUpperCase() : null,
  };
}

export type OfficialSheetInfo = {
  courses: { code: string; units: number | null }[];
  contact: number | null;
  students: number;
  skipped: { serial: string; name: string | null; reason: string }[];
  info: Record<string, string>;
};

/** Reads the labelled information block ("DEPARTMENT | ARABIC") above the table. */
export function readInfoBlock(banner: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = banner.split("|").map((p) => p.trim()).filter(Boolean);
  const labels: Record<string, RegExp> = {
    faculty: /^(FACULTY|SCHOOL)\b/i,
    department: /^DEPARTMENT\b/i,
    programme: /^(PROGRAMME|PROGRAM)(\s+OF\s+STUDY)?\b/i,
    session: /^SESSION\b/i,
    level: /^LEVEL\b/i,
    semester: /^SEMESTER\b/i,
  };
  parts.forEach((p, i) => {
    for (const [key, re] of Object.entries(labels)) {
      if (!re.test(p) || out[key]) continue;
      const inline = p.replace(re, "").replace(/^[\s:.-]+/, "").trim();
      out[key] = inline || (parts[i + 1] ?? "");
    }
  });
  return out;
}

/**
 * Parses one official-layout table into flat per-course rows. The score in each
 * course cell is kept exactly as printed (the letter grade is read only as a
 * cross-check, the number is never rescaled), and anything unreadable is
 * reported instead of being dropped silently.
 */
export function parseOfficialSheetTable(
  table: string[][],
  hint?: string,
): { rows: MatrixRow[]; warnings: string[]; info: OfficialSheetInfo } {
  const warnings: string[] = [];
  const empty: OfficialSheetInfo = {
    courses: [], contact: null, students: 0, skipped: [], info: {},
  };
  const headerIdx = officialHeaderIndex(table);
  if (headerIdx < 0) return { rows: [], warnings: ["No official-layout header row found"], info: empty };
  const header = table[headerIdx] ?? [];

  const firstSummary = header.findIndex((c) => summaryColumn(c));
  const courses: { col: number; code: string; units: number | null }[] = [];
  header.forEach((cell, col) => {
    if (firstSummary >= 0 && col >= firstSummary) return;
    const m = normUp(cell).replace(/\s+/g, " ").match(COURSE_CODE_RE);
    if (m) courses.push({ col, code: `${m[1]}${m[2]}`, units: null });
  });
  if (courses.length === 0) return { rows: [], warnings: ["No course codes found in the header row"], info: empty };
  const firstCourseCol = courses[0].col;

  // Credit-unit band: the row under the header carrying "(2)" style values.
  let unitRow = -1;
  for (let i = headerIdx + 1; i <= headerIdx + 2 && i < table.length; i++) {
    const hits = courses.filter((c) => toNum(table[i]?.[c.col]) !== null).length;
    const hasMatric = MATRIC_RE.test((table[i] ?? []).join(" "));
    if (!hasMatric && hits >= Math.max(1, Math.floor(courses.length / 2))) { unitRow = i; break; }
  }
  if (unitRow >= 0) for (const c of courses) c.units = toNum(table[unitRow]?.[c.col]);
  else warnings.push("No (CU) credit-unit row found — credit units fall back to the existing course record");

  const banner =
    table.slice(0, headerIdx).map(rowText).join(" | ") + " | " + (hint ?? "").toUpperCase();
  const { contact, warning } = detectContact(banner);
  if (warning) warnings.push(warning);

  const rows: MatrixRow[] = [];
  const skipped: OfficialSheetInfo["skipped"] = [];
  const students = new Set<string>();
  let blanks = 0;
  let gradeMismatch = 0;

  for (let i = Math.max(headerIdx + 1, unitRow + 1); i < table.length; i++) {
    const r = table[i] ?? [];
    const identity = r.slice(0, firstCourseCol).filter((c) => /[A-Za-z]/.test(c ?? "")).join(" ");
    const m = identity.match(MATRIC_RE) ?? r.join(" ").match(MATRIC_RE);
    const nameOnly = identity
      .replace(MATRIC_RE, "")
      .replace(/_+/g, " ")
      .replace(/^\s*\d+\s*/, "")
      .replace(/\s+/g, " ")
      .trim() || null;
    if (!m) {
      if (courses.some((c) => cellScore(r[c.col]).total !== null)) {
        skipped.push({
          serial: (r[0] ?? "").toString().trim(),
          name: nameOnly,
          reason: "no matric number printed on that row",
        });
      }
      continue;
    }
    const matric = m[1].replace(/\s+/g, "").toUpperCase();
    students.add(matric);

    for (const c of courses) {
      const { total, grade } = cellScore(r[c.col]);
      if (total === null) { blanks++; continue; }
      if (grade && total >= 0 && total <= 100) {
        const expected =
          total >= 70 ? "A" : total >= 60 ? "B" : total >= 50 ? "C" : total >= 45 ? "D" : total >= 40 ? "E" : "F";
        if (grade !== expected) gradeMismatch++;
      }
      rows.push({
        matric_number: matric,
        student_name: nameOnly,
        course_code: c.code,
        credit_units: c.units,
        contact_no: contact ?? 1,
        ca: null, ca1: null, ca2: null, ca3: null, ca4: null,
        exam: null,
        total,
        status_code: "OK",
      });
    }
  }

  for (const s of skipped) {
    warnings.push(
      `Row ${s.serial || "?"}${s.name ? ` (${s.name})` : ""} skipped — ${s.reason}`,
    );
  }
  if (blanks) warnings.push(`${blanks} course cell(s) were blank — those courses are treated as not taken`);
  if (gradeMismatch) {
    warnings.push(
      `${gradeMismatch} cell(s) print a letter grade that differs from the college grading scale — the printed mark is imported unchanged, please check those`,
    );
  }
  return {
    rows,
    warnings,
    info: {
      courses: courses.map((c) => ({ code: c.code, units: c.units })),
      contact,
      students: students.size,
      skipped,
      info: readInfoBlock(banner),
    },
  };
}

