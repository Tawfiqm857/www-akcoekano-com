// Reads tables out of a PDF in the browser.
//
// PDFs carry no table structure, only positioned text runs. We group runs into
// lines by their vertical position, then cluster their horizontal positions
// into shared columns so every line lands in the same column grid. The result
// is a plain string matrix the sheet parsers can read like a spreadsheet.

export type PdfTable = { name: string; table: string[][] };

type Item = { text: string; x: number; y: number; w: number };

/** Vertical distance (in PDF points) within which runs count as the same line. */
const LINE_TOLERANCE = 3;
/** Horizontal distance within which runs count as the same column. */
const COLUMN_TOLERANCE = 14;

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = (worker as { default: string }).default;
  return pdfjs;
}

function groupLines(items: Item[]): Item[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Item[][] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last[0].y - it.y) <= LINE_TOLERANCE) last.push(it);
    else lines.push([it]);
  }
  return lines.map((l) => l.sort((a, b) => a.x - b.x));
}

/** Column anchors shared by every line on the page. */
function columnAnchors(items: Item[]): number[] {
  const xs = items.map((i) => i.x).sort((a, b) => a - b);
  const anchors: number[] = [];
  for (const x of xs) {
    const last = anchors[anchors.length - 1];
    if (last === undefined || x - last > COLUMN_TOLERANCE) anchors.push(x);
  }
  return anchors;
}

function nearest(anchors: number[], x: number): number {
  let best = 0;
  let dist = Infinity;
  anchors.forEach((a, i) => {
    const d = Math.abs(a - x);
    if (d < dist) { dist = d; best = i; }
  });
  return best;
}

function toMatrix(items: Item[]): string[][] {
  const anchors = columnAnchors(items);
  return groupLines(items).map((line) => {
    const row = new Array<string>(anchors.length).fill("");
    for (const it of line) {
      const c = nearest(anchors, it.x);
      row[c] = row[c] ? `${row[c]} ${it.text}` : it.text;
    }
    return row;
  });
}

/**
 * Returns one table per PDF page. Pages with no text (pure scans) come back
 * empty — those need a text-based export instead.
 */
export async function readPdfTables(file: File): Promise<PdfTable[]> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const out: PdfTable[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: Item[] = [];
    for (const raw of content.items as unknown as {
      str?: string;
      width?: number;
      transform?: number[];
    }[]) {
      const text = (raw.str ?? "").trim();
      if (!text) continue;
      const t = raw.transform ?? [];
      items.push({ text, x: t[4] ?? 0, y: t[5] ?? 0, w: raw.width ?? 0 });
    }
    if (items.length === 0) continue;
    const table = toMatrix(items).filter((r) => r.some((c) => c !== ""));
    if (table.length > 1) out.push({ name: `Page ${p}`, table });
  }
  await doc.destroy();
  return out;
}
