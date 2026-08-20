/**
 * PDF and DOCX exports that reproduce the official AKCOE / FUDMA result sheet
 * exactly as it appears on screen: college crest, header block, course-code
 * column groups with credit units, the chosen score components per course,
 * the TCR / TCE / TGP / GPA / CGPA summary and the signature footer.
 *
 * Both formats read the same column model, so the downloaded file and the
 * on-screen sheet always match. No score is recomputed here.
 */

import akceLogo from "@/assets/akce-logo.asset.json";
import {
  COMPONENT_LABELS,
  SUMMARY_COLUMNS,
  cellValue,
  orderedCourses,
  sheetScopeLabel,
  type OfficialSheet,
  type SheetLayout,
} from "@/lib/official-sheet";
import { downloadBlob, downloadZip, safeName } from "@/lib/bulk-export";

const COLLEGE = "AMINU KANO COLLEGE OF EDUCATION";
const AFFILIATION = "In affiliation with Federal University Dutsin-Ma — Office of the Examinations Officer";
const SIGNATORIES = ["Examination Officer", "Head of Department", "Dean / Provost", "Registrar"];

export type SheetLayoutResolver = (sheet: OfficialSheet) => SheetLayout;

type SheetGrid = {
  scope: string;
  courseHeaders: { code: string; units: number; span: number }[];
  componentLabels: string[];
  body: string[][];
  studentCount: number;
};

/** Flatten one sheet into the exact grid printed by both exporters. */
function buildGrid(sheet: OfficialSheet, layout: SheetLayout): SheetGrid {
  const courses = orderedCourses(sheet, layout);
  const components = layout.components;

  const body = sheet.students.map((s, i) => {
    const cgpa = sheet.cgpa.get(s.key);
    const scores = courses.flatMap((c) => {
      const row = s.byCourse.get(c.key);
      return components.map((k) => (row ? cellValue(row, k) : ""));
    });
    return [
      String(i + 1),
      s.matric_number,
      s.student_name.toUpperCase(),
      ...scores,
      s.tcr ? String(s.tcr) : "",
      s.tce ? String(s.tce) : "",
      s.tgp ? s.tgp.toFixed(1) : "",
      s.gpa === null ? "" : s.gpa.toFixed(2),
      cgpa === null || cgpa === undefined ? "" : cgpa.toFixed(2),
    ];
  });

  return {
    scope: sheetScopeLabel(sheet),
    courseHeaders: courses.map((c) => ({ code: c.code, units: c.units, span: components.length })),
    componentLabels: courses.flatMap(() => components.map((k) => COMPONENT_LABELS[k])),
    body,
    studentCount: sheet.students.length,
  };
}

/* ------------------------------ crest ------------------------------- */

let logoCache: { dataUrl: string; bytes: ArrayBuffer } | null = null;

async function loadLogo(): Promise<{ dataUrl: string; bytes: ArrayBuffer } | null> {
  if (logoCache) return logoCache;
  try {
    const res = await fetch(akceLogo.url);
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("logo read failed"));
      reader.readAsDataURL(new Blob([bytes], { type: akceLogo.content_type }));
    });
    logoCache = { dataUrl, bytes };
    return logoCache;
  } catch {
    return null;
  }
}

/* -------------------------------- PDF -------------------------------- */

export async function buildOfficialSheetPdf(
  sheets: OfficialSheet[],
  resolve: SheetLayoutResolver,
): Promise<Blob> {
  const [{ jsPDF }, autoTableMod, logo] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadLogo(),
  ]);
  const autoTable = (autoTableMod as unknown as { default: (pdf: unknown, opts: unknown) => void }).default;

  const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 24;

  sheets.forEach((sheet, index) => {
    if (index > 0) pdf.addPage();
    const grid = buildGrid(sheet, resolve(sheet));
    let y = margin;

    if (logo) {
      try {
        pdf.addImage(logo.dataUrl, "JPEG", pageWidth / 2 - 18, y, 36, 36);
        y += 40;
      } catch {
        /* crest is decorative — never block the export */
      }
    }

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text(COLLEGE, pageWidth / 2, y, { align: "center" });
    y += 13;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(AFFILIATION, pageWidth / 2, y, { align: "center" });
    y += 12;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9.5);
    pdf.text("OFFICIAL SEMESTER RESULT SHEET", pageWidth / 2, y, { align: "center" });
    y += 12;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.text(
      `${grid.scope}${sheet.programme_name ? ` · ${sheet.programme_name}` : ""} · ${grid.studentCount} student(s)`,
      pageWidth / 2,
      y,
      { align: "center" },
    );
    y += 10;

    const head = [
      [
        { content: "S/N", rowSpan: 3, styles: { valign: "middle" as const } },
        { content: "Matric number", rowSpan: 3, styles: { valign: "middle" as const } },
        { content: "Name of student", rowSpan: 3, styles: { valign: "middle" as const } },
        ...grid.courseHeaders.map((c) => ({ content: c.code, colSpan: c.span })),
        { content: "Summary", colSpan: SUMMARY_COLUMNS.length },
      ],
      [
        ...grid.courseHeaders.map((c) => ({
          content: `${c.units} CU`,
          colSpan: c.span,
          styles: { fontStyle: "normal" as const, fontSize: 6 },
        })),
        ...SUMMARY_COLUMNS.map((c) => ({ content: c, rowSpan: 2, styles: { valign: "middle" as const } })),
      ],
      grid.componentLabels.map((l) => ({ content: l })),
    ];

    autoTable(pdf, {
      startY: y + 4,
      margin: { left: margin, right: margin, bottom: 54 },
      head,
      body: grid.body,
      theme: "grid",
      showHead: "everyPage",
      styles: { fontSize: 6.2, cellPadding: 1.6, overflow: "linebreak", lineColor: [130, 130, 130], lineWidth: 0.4 },
      headStyles: { fillColor: [238, 241, 245], textColor: 20, halign: "center", fontSize: 6.4 },
      bodyStyles: { textColor: 20 },
      columnStyles: {
        0: { halign: "right", cellWidth: 18 },
        1: { cellWidth: 74, font: "courier", fontSize: 5.8 },
        2: { cellWidth: 92 },
      },
      didParseCell: (data: { section: string; column: { index: number }; cell: { styles: Record<string, unknown> } }) => {
        if (data.section === "body" && data.column.index > 2) data.cell.styles.halign = "center";
      },
      didDrawPage: () => {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(6.5);
        pdf.text(
          `${grid.scope} — page ${pdf.getNumberOfPages()}`,
          pageWidth - margin,
          pageHeight - 12,
          { align: "right" },
        );
      },
    });

    // Signature strip under the last table page of this sheet.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let signY = ((pdf as any).lastAutoTable?.finalY ?? y) + 26;
    if (signY > pageHeight - 44) {
      pdf.addPage();
      signY = margin + 30;
    }
    const slotWidth = (pageWidth - margin * 2) / SIGNATORIES.length;
    pdf.setFontSize(7.5);
    SIGNATORIES.forEach((role, i) => {
      const x = margin + slotWidth * i;
      pdf.setLineWidth(0.5);
      pdf.line(x, signY, x + slotWidth - 20, signY);
      pdf.text(`${role} — sign & date`, x, signY + 10);
    });
  });

  return pdf.output("blob");
}

/* ------------------------------- DOCX -------------------------------- */

export async function buildOfficialSheetDocx(
  sheets: OfficialSheet[],
  resolve: SheetLayoutResolver,
): Promise<Blob> {
  const [docxMod, logo] = await Promise.all([import("docx"), loadLogo()]);
  const {
    Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun,
    AlignmentType, WidthType, ShadingType, BorderStyle, PageOrientation, VerticalAlign,
  } = docxMod;

  const border = { style: BorderStyle.SINGLE, size: 2, color: "808080" };
  const borders = { top: border, bottom: border, left: border, right: border };
  // A4 landscape with 12mm margins: 16838 - 1360 = 15478 DXA of content.
  const CONTENT_WIDTH = 15478;

  const sectionsOut: object[] = [];

  sheets.forEach((sheet, index) => {
    const layout = resolve(sheet);
    const grid = buildGrid(sheet, layout);
    const scoreCols = grid.componentLabels.length;
    const fixed = [520, 1750, 2400];
    const summaryWidth = 560;
    const remaining = CONTENT_WIDTH - fixed.reduce((a, b) => a + b, 0) - summaryWidth * SUMMARY_COLUMNS.length;
    const scoreWidth = scoreCols > 0 ? Math.max(300, Math.floor(remaining / scoreCols)) : 0;
    const widths = [
      ...fixed,
      ...Array.from({ length: scoreCols }, () => scoreWidth),
      ...SUMMARY_COLUMNS.map(() => summaryWidth),
    ];
    const tableWidth = widths.reduce((a, b) => a + b, 0);

    const mk = (
      text: string,
      width: number,
      opts: { head?: boolean; colSpan?: number; rowSpan?: number; align?: "left" | "center"; small?: boolean } = {},
    ) =>
      new TableCell({
        borders,
        width: { size: width, type: WidthType.DXA },
        columnSpan: opts.colSpan,
        rowSpan: opts.rowSpan,
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 20, bottom: 20, left: 40, right: 40 },
        shading: opts.head ? { fill: "EEF1F5", type: ShadingType.CLEAR, color: "auto" } : undefined,
        children: [
          new Paragraph({
            alignment: opts.align === "left" ? AlignmentType.LEFT : AlignmentType.CENTER,
            children: [new TextRun({ text, bold: opts.head, size: opts.small ? 11 : 13 })],
          }),
        ],
      });

    let cursor = 3;
    const courseHeadCells = grid.courseHeaders.map((c) => {
      const width = widths.slice(cursor, cursor + c.span).reduce((a, b) => a + b, 0);
      cursor += c.span;
      return { c, width };
    });
    const summaryStart = 3 + scoreCols;

    const headRow1 = new TableRow({
      tableHeader: true,
      children: [
        mk("S/N", widths[0], { head: true, rowSpan: 3 }),
        mk("Matric number", widths[1], { head: true, rowSpan: 3 }),
        mk("Name of student", widths[2], { head: true, rowSpan: 3 }),
        ...courseHeadCells.map(({ c, width }) => mk(c.code, width, { head: true, colSpan: c.span })),
        mk("Summary", summaryWidth * SUMMARY_COLUMNS.length, {
          head: true,
          colSpan: SUMMARY_COLUMNS.length,
        }),
      ],
    });

    const headRow2 = new TableRow({
      tableHeader: true,
      children: [
        ...courseHeadCells.map(({ c, width }) => mk(`${c.units} CU`, width, { head: true, colSpan: c.span, small: true })),
        ...SUMMARY_COLUMNS.map((label, i) =>
          mk(label, widths[summaryStart + i], { head: true, rowSpan: 2 }),
        ),
      ],
    });

    const headRow3 = new TableRow({
      tableHeader: true,
      children: grid.componentLabels.map((label, i) => mk(label, widths[3 + i], { head: true, small: true })),
    });

    const bodyRows = grid.body.map(
      (r) =>
        new TableRow({
          children: r.map((v, i) =>
            mk(v, widths[i], { align: i === 1 || i === 2 ? "left" : "center", small: true }),
          ),
        }),
    );

    const children: object[] = [];
    if (logo) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new ImageRun({
              type: "jpg",
              data: logo.bytes,
              transformation: { width: 52, height: 52 },
              altText: { title: "AKCOE", description: "College crest", name: "AKCOE crest" },
            }),
          ],
        }),
      );
    }
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: COLLEGE, bold: true, size: 26 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: AFFILIATION, size: 16 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60 },
        children: [new TextRun({ text: "OFFICIAL SEMESTER RESULT SHEET", bold: true, size: 20 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: `${grid.scope}${sheet.programme_name ? ` · ${sheet.programme_name}` : ""} · ${grid.studentCount} student(s)`,
            size: 16,
          }),
        ],
      }),
      new Table({
        width: { size: tableWidth, type: WidthType.DXA },
        columnWidths: widths,
        rows: [headRow1, headRow2, headRow3, ...bodyRows],
      }),
      new Paragraph({ spacing: { before: 320 }, children: [] }),
    );

    const signWidth = Math.floor(tableWidth / SIGNATORIES.length);
    const signWidths = SIGNATORIES.map((_, i) =>
      i === SIGNATORIES.length - 1 ? tableWidth - signWidth * (SIGNATORIES.length - 1) : signWidth,
    );
    children.push(
      new Table({
        width: { size: tableWidth, type: WidthType.DXA },
        columnWidths: signWidths,
        rows: [
          new TableRow({
            children: SIGNATORIES.map(
              (role, i) =>
                new TableCell({
                  borders: {
                    top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                    left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                    right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: "333333" },
                  },
                  width: { size: signWidths[i], type: WidthType.DXA },
                  margins: { top: 360, bottom: 20, left: 60, right: 160 },
                  children: [new Paragraph({ children: [] })],
                }),
            ),
          }),
          new TableRow({
            children: SIGNATORIES.map(
              (role, i) =>
                new TableCell({
                  borders: {
                    top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                    left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                    right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                    bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                  },
                  width: { size: signWidths[i], type: WidthType.DXA },
                  margins: { top: 40, bottom: 40, left: 60, right: 160 },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: `${role} — sign & date`, size: 14 })] }),
                  ],
                }),
            ),
          }),
        ],
      }),
    );

    sectionsOut.push({
      properties: {
        page: {
          size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE },
          margin: { top: 680, right: 680, bottom: 680, left: 680 },
        },
        ...(index > 0 ? {} : {}),
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      children: children as any,
    });
  });

  const document = new Document({
    styles: { default: { document: { run: { font: "Arial", size: 16 } } } },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sections: sectionsOut as any,
  });

  return Packer.toBlob(document);
}

/* ----------------------------- delivery ------------------------------ */

export async function downloadOfficialSheets(
  sheets: OfficialSheet[],
  resolve: SheetLayoutResolver,
  format: "pdf" | "docx",
): Promise<number> {
  if (sheets.length === 0) return 0;
  const stamp = new Date().toISOString().slice(0, 10);

  if (sheets.length === 1) {
    const blob =
      format === "pdf"
        ? await buildOfficialSheetPdf(sheets, resolve)
        : await buildOfficialSheetDocx(sheets, resolve);
    downloadBlob(blob, `${safeName(sheetScopeLabel(sheets[0]))}-official-sheet.${format}`);
    return 1;
  }

  // One file per sheet keeps each department/level printable on its own.
  const files: { name: string; blob: Blob }[] = [];
  for (const sheet of sheets) {
    const blob =
      format === "pdf"
        ? await buildOfficialSheetPdf([sheet], resolve)
        : await buildOfficialSheetDocx([sheet], resolve);
    files.push({ name: `${safeName(sheetScopeLabel(sheet))}-official-sheet.${format}`, blob });
  }
  await downloadZip(files, `akcoe-official-sheets-${format}-${stamp}.zip`);
  return files.length;
}
