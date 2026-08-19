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

/** Detects the file type by extension and returns every usable table it holds. */
export async function readTabularFile(file: File): Promise<SheetTable[]> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "xlsx" || ext === "xls" || ext === "xlsm") return readExcel(file);
  if (ext === "docx") return readDocx(file);
  if (ext === "csv" || ext === "txt") {
    const table = clean(parseCsv(await readText(file)));
    return table.length ? [{ name: "CSV", table }] : [];
  }
  throw new Error("Unsupported file type — upload a .csv, .xlsx or .docx file");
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
  exam: number | null;
  status_code: string | null;
};

const MATRIC_RE = /([A-Z]{3,}\s*\/[A-Z0-9]{2,}[A-Z0-9/\s.-]*\/\s*\d{2,})/i;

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

/** True when the table looks like the wide matrix layout rather than a flat list. */
export function looksLikeMatrix(table: string[][]): boolean {
  return table.some(
    (r) => r.some((c) => (c ?? "").trim().toUpperCase() === "CA") &&
      r.some((c) => (c ?? "").trim().toUpperCase() === "EXAM"),
  );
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

  const headerIdx = table.findIndex(
    (r) => r.some((c) => up(c) === "CA") && r.some((c) => up(c) === "EXAM"),
  );
  if (headerIdx < 0) return { rows: [], warnings: ["No CA / EXAM header row found"] };
  const header = table[headerIdx];

  // Column groups: every column labelled CA starts a triplet.
  const groups: { ca: number; exam: number | null; total: number | null }[] = [];
  for (let c = 0; c < header.length; c++) {
    if (up(header[c]) !== "CA") continue;
    const exam = up(header[c + 1]) === "EXAM" ? c + 1 : null;
    const total = up(header[c + 2]) === "TOTAL" ? c + 2 : null;
    groups.push({ ca: c, exam, total });
  }
  if (groups.length === 0) return { rows: [], warnings: ["No CA columns found"] };

  // Rows above the header carry the course code / credit unit / status bands.
  const above = table.slice(0, headerIdx);
  const findBand = (...labels: string[]) => {
    for (let i = above.length - 1; i >= 0; i--) {
      if ((above[i] ?? []).some((c) => labels.includes(up(c)))) return i;
    }
    return -1;
  };

  const unitRow = findBand("C/UNIT", "CREDIT UNIT", "C/UNITS", "CU");
  const statusRow = findBand("STATUS", "COURSE STATUS");
  // Course-code band: the last row above the header that has a value in the
  // first CA column and is not the unit or status band.
  let codeRow = -1;
  for (let i = above.length - 1; i >= 0; i--) {
    if (i === unitRow || i === statusRow) continue;
    if ((above[i]?.[groups[0].ca] ?? "").toString().trim() !== "") { codeRow = i; break; }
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
    code: (table[codeRow]?.[g.ca] ?? "").toString().replace(/\s+/g, "").toUpperCase(),
    units: unitRow >= 0 ? toNum(table[unitRow]?.[g.ca]) : null,
    status: statusRow >= 0 ? up(table[statusRow]?.[g.ca]) || null : null,
  })).filter((c) => {
    // Blank template columns carry "0" or nothing instead of a real course code.
    if (!c.code || !/[A-Z]/.test(c.code)) return false;
    return true;
  });

  const rows: MatrixRow[] = [];
  let unreadable = 0;
  let blankScores = 0;

  for (let i = headerIdx + 1; i < table.length; i++) {
    const r = table[i];
    // Identity columns only: anything to the left of the first CA column that
    // still reads like text (the S/N, MAX. CONT. and CONT. SPEN cells are numeric).
    const joined = r
      .slice(0, groups[0].ca)
      .filter((c) => /[A-Za-z]/.test(c ?? ""))
      .join(" ");
    const m = joined.match(MATRIC_RE);
    if (!m) {
      if (r.slice(groups[0].ca).some((c) => toNum(c) !== null)) unreadable++;
      continue;
    }
    const matric = m[1].replace(/\s+/g, "").toUpperCase();
    const name = joined
      .replace(MATRIC_RE, "")
      .replace(/_+/g, " ")
      .replace(/^\s*\d+\s*/, "")
      .replace(/\s+\d+(\s+\d+)*\s*$/, "")
      .replace(/\s+/g, " ")
      .trim() || null;

    for (const c of courses) {
      const ca = toNum(r[c.ca]);
      const exam = c.exam !== null ? toNum(r[c.exam]) : null;
      if (ca === null && exam === null) continue; // course not taken by this student
      if (exam === null) blankScores++;
      rows.push({
        matric_number: matric,
        student_name: name,
        course_code: c.code,
        credit_units: c.units,
        contact_no: contact ?? 1,
        ca,
        exam,
        status_code: ca === null && exam === null ? "INC" : "OK",
      });
    }
  }

  if (unreadable) warnings.push(`${unreadable} scored row(s) had no readable matric number and were skipped`);
  if (blankScores) warnings.push(`${blankScores} entr(y/ies) have a CA score but no exam score — imported exactly as written`);
  if (unitRow < 0) warnings.push("No C/UNIT band found — credit units fall back to the existing course record");

  return { rows, warnings };
}
