// Reads tables out of a PDF in the browser, from where text is printed on the
// page rather than from lines of text.
//
// A printed result sheet carries no table structure inside the PDF — only
// positioned text runs. So we:
//   1. cluster every run's horizontal centre, across all pages, into columns;
//   2. group runs into printed lines;
//   3. fuse the two-to-four heading lines into one header row, so "ARA" printed
//      above "231" becomes the column ARA231;
//   4. merge each student's continuation lines (the name or matric number
//      printed just above or below their figures) into that student's row;
//   5. carry the header of the first page over to continuation pages, which
//      normally repeat no heading at all.

export type PdfItem = { text: string; x: number; y: number; w: number };

export type PdfSheet = {
  name: string;
  table: string[][];
  /** Text printed above the table (institution block, session, level, …). */
  banner: string;
  pages: number;
  lineCount: number;
  columnCount: number;
};

/** Vertical distance (in PDF points) within which runs count as the same line. */
const LINE_TOLERANCE = 3;
/** Horizontal distance within which run centres count as the same column. */
const COLUMN_TOLERANCE = 6;
/** How far a stray run may sit from a headed column and still belong to it. */
const SNAP_TOLERANCE = 12;

const centre = (i: PdfItem) => i.x + (i.w || 0) / 2;

const NUM_RE = /^-?\d+(\.\d+)?$/;
const COURSE_TOKEN_RE = /^[A-Z]{2,4}$/;
const COURSE_CODE_RE = /^[A-Z]{2,4}\s?\d{3}[A-Z]?$/;

/** Labels of the information block printed above the table. */
const INFO_LABEL_RE =
  /^(FACULTY|SCHOOL|DEPARTMENT|PROGRAMME|PROGRAM|COURSE OF STUDY|SESSION|LEVEL|SEMESTER|INSTITUTION|CLASS)\b/i;

type Row = { y: number; page: number; cells: string[] };

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = (worker as { default: string }).default;
  return pdfjs;
}

function columnCentres(items: PdfItem[]): number[] {
  const xs = items.map(centre).sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const x of xs) {
    const last = groups[groups.length - 1];
    if (last && x - last[last.length - 1] <= COLUMN_TOLERANCE) last.push(x);
    else groups.push([x]);
  }
  return groups.map((g) => g.reduce((s, v) => s + v, 0) / g.length);
}

function groupLines(items: PdfItem[]): PdfItem[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PdfItem[][] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last[0].y - it.y) <= LINE_TOLERANCE) last.push(it);
    else lines.push([it]);
  }
  return lines.map((l) => l.sort((a, b) => a.x - b.x));
}

function nearest(centres: number[], x: number): number {
  let best = 0;
  let dist = Infinity;
  centres.forEach((c, i) => {
    const d = Math.abs(c - x);
    if (d < dist) { dist = d; best = i; }
  });
  return best;
}

function toRows(lines: PdfItem[][], centres: number[], page: number): Row[] {
  return lines.map((line) => {
    const cells = new Array<string>(centres.length).fill("");
    for (const it of line) {
      const c = nearest(centres, centre(it));
      cells[c] = cells[c] ? `${cells[c]} ${it.text}` : it.text;
    }
    return { y: line[0].y, page, cells };
  });
}

function serialIndex(cells: string[]): number {
  for (let i = 0; i < Math.min(3, cells.length); i++) {
    if (/^\d{1,3}$/.test(cells[i].trim())) return i;
  }
  return -1;
}

/** A data row: a serial number near the left plus a handful of figures. */
export function isDataRow(cells: string[]): boolean {
  const figures = cells.filter((c) => /\d/.test(c)).length;
  return serialIndex(cells) >= 0 && figures >= 5;
}

/**
 * True when a heading row carries only small whole numbers — that is the
 * credit-unit band, kept as a row of its own so each course's units are read.
 */
function isUnitRow(cells: string[]): boolean {
  const nums = cells.filter((c) => NUM_RE.test(c.trim()));
  if (nums.length < 2) return false;
  return nums.every((c) => Number(c) > 0 && Number(c) <= 9);
}

function isInfoRow(cells: string[]): boolean {
  return cells.some((c) => INFO_LABEL_RE.test(c.trim()));
}

/** Joins heading fragments printed above each other: "ARA" + "231" -> "ARA231". */
function fuseHeaderCell(parts: string[]): string {
  const clean = parts.map((p) => p.trim()).filter(Boolean);
  if (clean.length === 0) return "";
  if (
    clean.length === 2 &&
    COURSE_TOKEN_RE.test(clean[0].toUpperCase()) &&
    /^\d{2,4}$/.test(clean[1])
  ) {
    return `${clean[0].toUpperCase()}${clean[1]}`;
  }
  return clean.join(" ");
}

function hasCourseHeading(cells: string[]): boolean {
  return cells.some((c) => COURSE_CODE_RE.test(c.trim().toUpperCase()));
}

/** Snaps stray runs onto the nearest column that carries a heading. */
function snapRow(row: Row, centres: number[], map: Map<number, number>): Row {
  const cells = new Array<string>(centres.length).fill("");
  row.cells.forEach((v, i) => {
    const t = v.trim();
    if (!t) return;
    const target = map.get(i) ?? i;
    cells[target] = cells[target] ? `${cells[target]} ${t}` : t;
  });
  return { ...row, cells };
}

function snapMap(centres: number[], named: Set<number>): Map<number, number> {
  const map = new Map<number, number>();
  const list = [...named].sort((a, b) => a - b);
  centres.forEach((c, i) => {
    if (named.has(i) || list.length === 0) { map.set(i, i); return; }
    let best = i;
    let dist = Infinity;
    for (const n of list) {
      const d = Math.abs(centres[n] - c);
      if (d < dist) { dist = d; best = n; }
    }
    map.set(i, dist <= SNAP_TOLERANCE ? best : i);
  });
  return map;
}

/**
 * Rebuilds every page into one spreadsheet-like matrix: a fused header row, the
 * credit-unit row when the sheet prints one, then one row per student.
 */
export function buildSheet(
  pages: PdfItem[][],
  name = "Result sheet",
): PdfSheet {
  const allItems = pages.flat();
  const centres = columnCentres(allItems);
  const pageLines = pages.map((items) => groupLines(items));
  let rawRows: Row[] = [];
  pageLines.forEach((lines, p) => {
    rawRows = rawRows.concat(toRows(lines, centres, p + 1));
  });

  // Heading block: every row above the first student that spans several columns.
  // Single-cell lines above the table are the institution banner, and a name or
  // matric number printed on its own line is skipped the same way.
  const firstData = rawRows.findIndex((r) => isDataRow(r.cells));
  const headRows =
    firstData > 0
      ? rawRows
          .slice(0, firstData)
          .filter((r) => r.cells.filter((c) => c.trim()).length >= 3)
      : [];

  const infoRows = headRows.filter((r) => isInfoRow(r.cells));
  const labelRows = headRows.filter(
    (r) => !isInfoRow(r.cells) && !isUnitRow(r.cells),
  );
  const unitRows = headRows.filter((r) => isUnitRow(r.cells));

  const named = new Set<number>();
  for (const r of [...labelRows, ...unitRows]) {
    r.cells.forEach((c, i) => { if (c.trim()) named.add(i); });
  }

  const header = centres.map((_, c) =>
    fuseHeaderCell(labelRows.map((r) => r.cells[c] ?? "")),
  );
  const map = snapMap(centres, named);
  const rows = rawRows.map((r) => snapRow(r, centres, map));

  const bannerLines = rawRows
    .slice(0, firstData > 0 ? firstData : 0)
    .filter((r) => !labelRows.includes(r) && !unitRows.includes(r));
  const banner = bannerLines
    .map((r) => r.cells.filter(Boolean).join(" | "))
    .join(" | ");
  void infoRows;

  const table: string[][] = [header];
  if (unitRows.length) {
    const unit = snapRow(unitRows[unitRows.length - 1], centres, map);
    table.push(unit.cells);
  }

  // Students, page by page: each serial-numbered row absorbs the neighbouring
  // rows that carry no serial number of their own.
  for (let p = 1; p <= pages.length; p++) {
    const pageRows = rows.filter((r) => r.page === p);
    const anchors = pageRows.filter((r) => isDataRow(r.cells));
    if (anchors.length === 0) continue;
    const spacing =
      anchors.length > 1 ? Math.abs(anchors[0].y - anchors[1].y) : 16;
    const reach = Math.max(4, spacing * 0.55);
    for (const anchor of anchors) {
      const cells = [...anchor.cells];
      for (const r of pageRows) {
        if (r === anchor || isDataRow(r.cells)) continue;
        if (Math.abs(r.y - anchor.y) > reach) continue;
        r.cells.forEach((v, i) => {
          const t = v.trim();
          if (!t) return;
          cells[i] = cells[i] ? `${cells[i]} ${t}` : t;
        });
      }
      table.push(cells);
    }
  }

  return {
    name,
    table,
    banner,
    pages: pages.length,
    lineCount: pageLines.reduce((s, l) => s + l.length, 0),
    columnCount: header.filter(Boolean).length,
  };
}

export function extractItems(content: {
  items: unknown[];
}): PdfItem[] {
  const items: PdfItem[] = [];
  for (const raw of content.items as {
    str?: string;
    width?: number;
    transform?: number[];
  }[]) {
    const text = (raw.str ?? "").trim();
    if (!text) continue;
    const t = raw.transform ?? [];
    items.push({ text, x: t[4] ?? 0, y: t[5] ?? 0, w: raw.width ?? 0 });
  }
  return items;
}

/** Reads a PDF into a single matrix covering every page. */
export async function readPdfSheet(
  file: File,
): Promise<{ sheet: PdfSheet | null; emptyPages: number[]; pageCount: number }> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: PdfItem[][] = [];
  const emptyPages: number[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const items = extractItems(await page.getTextContent());
    if (items.length === 0) emptyPages.push(p);
    pages.push(items);
  }
  await doc.cleanup();
  const filled = pages.filter((p) => p.length > 0);
  if (filled.length === 0) {
    return { sheet: null, emptyPages, pageCount: doc.numPages };
  }
  return {
    sheet: buildSheet(pages, file.name),
    emptyPages,
    pageCount: doc.numPages,
  };
}

export type PdfTable = { name: string; table: string[][] };

/** Backwards-compatible shape used by the sheet importer. */
export async function readPdfTables(file: File): Promise<PdfTable[]> {
  const { sheet, emptyPages, pageCount } = await readPdfSheet(file);
  if (!sheet) {
    throw new Error(
      `That PDF has no readable text (${pageCount} page${pageCount === 1 ? "" : "s"} appear to be scanned images). Please upload the Excel, Word or CSV version of the sheet instead.`,
    );
  }
  void emptyPages;
  return [
    {
      name: sheet.name,
      // The banner rides along as the first row so the parser can read the
      // session / level / semester printed above the table.
      table: sheet.banner ? [[sheet.banner], ...sheet.table] : sheet.table,
    },
  ];
}
