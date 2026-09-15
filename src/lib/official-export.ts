/**
 * PDF and DOCX exports that reproduce the official FUDMA / affiliated-college
 * examination result sheet exactly as it appears on screen: crest, awarding
 * body, labelled information block, the three-row grouped header (CREDIT,
 * SEMESTER COURSES, CURRENT, PREVIOUS, CUMULATIVE, REMARK) and the signature
 * footer.
 *
 * Both formats read the same column model as the screen table, so the
 * downloaded file and the on-screen sheet always match. No score is recomputed.
 */

import akceLogo from "@/assets/akce-logo.asset.json";
import {
  CURRENT_COLUMNS,
  CUMULATIVE_COLUMNS,
  PREVIOUS_COLUMNS,
  courseCellValue,
  orderedCourses,
  sheetScopeLabel,
  summaryValues,
  type OfficialSheet,
  type SheetLayout,
} from "@/lib/official-sheet";
import { downloadBlob, downloadZip, safeName } from "@/lib/bulk-export";

import { getResultSheetBranding } from "@/lib/doc-branding";

// Heading wording, signatories and page options come from the editable
// result-sheet layout so screen, PDF and Word stay identical.
const AWARDING_BODY = () => getResultSheetBranding().awarding_body;
const AWARDING_ADDRESS = () => getResultSheetBranding().awarding_address;
const SHEET_TITLE = () => getResultSheetBranding().sheet_title;
const INSTITUTION = () => getResultSheetBranding().institution;
const SIGNATORIES = () => getResultSheetBranding().signatories;
const SUMMARY_LABELS = [...CURRENT_COLUMNS, ...PREVIOUS_COLUMNS, ...CUMULATIVE_COLUMNS];

export type SheetLayoutResolver = (sheet: OfficialSheet) => SheetLayout;

type SheetGrid = {
  scope: string;
  institution: string;
  department: string;
  programme: string;
  session: string;
  level: string;
  semester: string;
  courseHeaders: { code: string; units: string }[];
  maxStd: string;
  open: string;
  body: string[][];
  studentCount: number;
};

const blank = (v: string | null | undefined) => (v && v !== "—" ? v : "");

/** Flatten one sheet into the exact grid printed by both exporters. */
function buildGrid(sheet: OfficialSheet, layout: SheetLayout): SheetGrid {
  const courses = orderedCourses(sheet, layout);
  const maxStd = layout.maxStd === null ? "" : String(layout.maxStd);
  const open = layout.open === null ? "" : String(layout.open);

  const body = sheet.students.map((s, i) => [
    String(i + 1),
    `${s.student_name.toUpperCase()}\n${s.matric_number}`,
    maxStd,
    open,
    ...(courses.length ? courses.map((c) => courseCellValue(s.byCourse.get(c.key))) : [""]),
    ...summaryValues(s),
    s.remark,
  ]);

  return {
    scope: sheetScopeLabel(sheet),
    institution: INSTITUTION(),
    department: blank(sheet.department_name),
    programme: blank(sheet.programme_name),
    session: blank(sheet.session_name),
    level: blank(sheet.level_name),
    semester: blank(sheet.semester_label),
    courseHeaders: courses.length
      ? courses.map((c) => ({ code: c.code, units: `(${c.units || "CU"})` }))
      : [{ code: "—", units: "" }],
    maxStd,
    open,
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

  const branding = getResultSheetBranding();
  const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: branding.orientation });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = branding.margin;

  sheets.forEach((sheet, index) => {
    if (index > 0) pdf.addPage();
    const grid = buildGrid(sheet, resolve(sheet));
    let y = margin;

    if (logo) {
      try {
        pdf.addImage(logo.dataUrl, "JPEG", pageWidth / 2 - 16, y, 32, 32);
        y += 36;
      } catch {
        /* crest is decorative — never block the export */
      }
    }

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text(AWARDING_BODY(), pageWidth / 2, y, { align: "center" });
    y += 12;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(AWARDING_ADDRESS(), pageWidth / 2, y, { align: "center" });
    y += 12;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9.5);
    pdf.text(SHEET_TITLE(), pageWidth / 2, y, { align: "center" });
    y += 14;

    pdf.setFontSize(8);
    const field = (label: string, value: string, x: number, width: number) => {
      pdf.setFont("helvetica", "bold");
      pdf.text(`${label}:`, x, y);
      const labelWidth = pdf.getTextWidth(`${label}: `);
      pdf.setFont("helvetica", "normal");
      pdf.text(value, x + labelWidth, y);
      pdf.setLineWidth(0.4);
      pdf.line(x + labelWidth, y + 2, x + width, y + 2);
    };

    field("INSTITUTION", grid.institution, margin, pageWidth - margin);
    y += 13;
    field("DEPARTMENT", grid.department, margin, pageWidth - margin);
    y += 13;
    field("PROGRAMME OF STUDY", grid.programme, margin, pageWidth - margin);
    y += 13;
    const third = (pageWidth - margin * 2) / 3;
    field("SESSION", grid.session, margin, margin + third - 12);
    field("LEVEL", grid.level, margin + third, margin + third * 2 - 12);
    field("SEMESTER", grid.semester, margin + third * 2, pageWidth - margin);
    y += 8;

    const courseSpan = grid.courseHeaders.length;
    const head = [
      [
        { content: "S/N", rowSpan: 3, styles: { valign: "middle" as const } },
        { content: "NAME & MATRIC NUMBER", rowSpan: 3, styles: { valign: "middle" as const } },
        { content: "CREDIT", colSpan: 2 },
        { content: "SEMESTER COURSES", colSpan: courseSpan },
        { content: "CURRENT", colSpan: 4 },
        { content: "PREVIOUS", colSpan: 4 },
        { content: "CUMULATIVE", colSpan: 4 },
        { content: "REMARK", rowSpan: 3, styles: { valign: "middle" as const } },
      ],
      [
        { content: "MAX STD" },
        { content: "OPEN" },
        ...grid.courseHeaders.map((c) => ({ content: c.code })),
        ...SUMMARY_LABELS.map((c) => ({ content: c })),
      ],
      [
        { content: grid.maxStd, styles: { fontStyle: "normal" as const, fontSize: 6 } },
        { content: grid.open, styles: { fontStyle: "normal" as const, fontSize: 6 } },
        ...grid.courseHeaders.map((c) => ({
          content: c.units,
          styles: { fontStyle: "normal" as const, fontSize: 6 },
        })),
        ...SUMMARY_LABELS.map(() => ({ content: "" })),
      ],
    ];

    autoTable(pdf, {
      startY: y + 6,
      margin: { left: margin, right: margin, bottom: 54 },
      head,
      body: grid.body,
      theme: "grid",
      showHead: "everyPage",
      styles: { fontSize: 6.2, cellPadding: 1.6, overflow: "linebreak", lineColor: [60, 60, 60], lineWidth: 0.4 },
      headStyles: { fillColor: [238, 241, 245], textColor: 20, halign: "center", fontSize: 6.4 },
      bodyStyles: { textColor: 20 },
      columnStyles: {
        0: { halign: "center", cellWidth: 18 },
        1: { cellWidth: 118 },
      },
      didParseCell: (data: { section: string; column: { index: number }; cell: { styles: Record<string, unknown> } }) => {
        if (data.section === "body" && data.column.index > 1) data.cell.styles.halign = "center";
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
    const slotWidth = (pageWidth - margin * 2) / SIGNATORIES().length;
    pdf.setFontSize(7.5);
    SIGNATORIES().forEach((role, i) => {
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

  const border = { style: BorderStyle.SINGLE, size: 2, color: "555555" };
  const borders = { top: border, bottom: border, left: border, right: border };
  // A4 landscape with 12mm margins: 16838 - 1360 = 15478 DXA of content.
  const CONTENT_WIDTH = 15478;

  const sectionsOut: object[] = [];

  sheets.forEach((sheet, index) => {
    const layout = resolve(sheet);
    const grid = buildGrid(sheet, layout);
    const courseCols = grid.courseHeaders.length;

    const snWidth = 420;
    const nameWidth = 2600;
    const creditWidth = 620;
    const summaryWidth = 520;
    const remarkWidth = 900;
    const remaining =
      CONTENT_WIDTH - snWidth - nameWidth - creditWidth * 2 - summaryWidth * 12 - remarkWidth;
    const courseWidth = Math.max(300, Math.floor(remaining / Math.max(1, courseCols)));
    const widths = [
      snWidth,
      nameWidth,
      creditWidth,
      creditWidth,
      ...Array.from({ length: courseCols }, () => courseWidth),
      ...Array.from({ length: 12 }, () => summaryWidth),
      remarkWidth,
    ];
    const tableWidth = widths.reduce((a, b) => a + b, 0);
    const sum = (from: number, count: number) => widths.slice(from, from + count).reduce((a, b) => a + b, 0);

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
        children: text.split("\n").map(
          (line) =>
            new Paragraph({
              alignment: opts.align === "left" ? AlignmentType.LEFT : AlignmentType.CENTER,
              children: [new TextRun({ text: line, bold: opts.head, size: opts.small ? 11 : 13 })],
            }),
        ),
      });

    const courseStart = 4;
    const summaryStart = courseStart + courseCols;
    const remarkIndex = summaryStart + 12;

    const headRow1 = new TableRow({
      tableHeader: true,
      children: [
        mk("S/N", widths[0], { head: true, rowSpan: 3 }),
        mk("NAME & MATRIC NUMBER", widths[1], { head: true, rowSpan: 3 }),
        mk("CREDIT", sum(2, 2), { head: true, colSpan: 2 }),
        mk("SEMESTER COURSES", sum(courseStart, courseCols), { head: true, colSpan: courseCols }),
        mk("CURRENT", sum(summaryStart, 4), { head: true, colSpan: 4 }),
        mk("PREVIOUS", sum(summaryStart + 4, 4), { head: true, colSpan: 4 }),
        mk("CUMULATIVE", sum(summaryStart + 8, 4), { head: true, colSpan: 4 }),
        mk("REMARK", widths[remarkIndex], { head: true, rowSpan: 3 }),
      ],
    });

    const headRow2 = new TableRow({
      tableHeader: true,
      children: [
        mk("MAX STD", widths[2], { head: true, small: true }),
        mk("OPEN", widths[3], { head: true, small: true }),
        ...grid.courseHeaders.map((c, i) => mk(c.code, widths[courseStart + i], { head: true, small: true })),
        ...SUMMARY_LABELS.map((label, i) => mk(label, widths[summaryStart + i], { head: true, small: true })),
      ],
    });

    const headRow3 = new TableRow({
      tableHeader: true,
      children: [
        mk(grid.maxStd, widths[2], { head: true, small: true }),
        mk(grid.open, widths[3], { head: true, small: true }),
        ...grid.courseHeaders.map((c, i) => mk(c.units, widths[courseStart + i], { head: true, small: true })),
        ...SUMMARY_LABELS.map((_, i) => mk("", widths[summaryStart + i], { head: true, small: true })),
      ],
    });

    const bodyRows = grid.body.map(
      (r) =>
        new TableRow({
          children: r.map((v, i) => mk(v, widths[i], { align: i === 1 ? "left" : "center", small: true })),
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
              transformation: { width: 46, height: 46 },
              altText: { title: "Crest", description: "College crest", name: "crest" },
            }),
          ],
        }),
      );
    }
    const fieldLine = (label: string, value: string) =>
      new Paragraph({
        spacing: { after: 40 },
        children: [
          new TextRun({ text: `${label}: `, bold: true, size: 16 }),
          new TextRun({ text: value || "____________________", size: 16 }),
        ],
      });

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: AWARDING_BODY(), bold: true, size: 26 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: AWARDING_ADDRESS(), size: 16 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 120 },
        children: [new TextRun({ text: SHEET_TITLE(), bold: true, size: 20 })],
      }),
      fieldLine("INSTITUTION", grid.institution),
      fieldLine("DEPARTMENT", grid.department),
      fieldLine("PROGRAMME OF STUDY", grid.programme),
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({ text: "SESSION: ", bold: true, size: 16 }),
          new TextRun({ text: `${grid.session || "__________"}    `, size: 16 }),
          new TextRun({ text: "LEVEL: ", bold: true, size: 16 }),
          new TextRun({ text: `${grid.level || "__________"}    `, size: 16 }),
          new TextRun({ text: "SEMESTER: ", bold: true, size: 16 }),
          new TextRun({ text: grid.semester || "__________", size: 16 }),
        ],
      }),
      new Table({
        width: { size: tableWidth, type: WidthType.DXA },
        columnWidths: widths,
        rows: [headRow1, headRow2, headRow3, ...bodyRows],
      }),
      new Paragraph({ spacing: { before: 320 }, children: [] }),
    );

    const signWidth = Math.floor(tableWidth / SIGNATORIES().length);
    const signWidths = SIGNATORIES().map((_, i) =>
      i === SIGNATORIES().length - 1 ? tableWidth - signWidth * (SIGNATORIES().length - 1) : signWidth,
    );
    children.push(
      new Table({
        width: { size: tableWidth, type: WidthType.DXA },
        columnWidths: signWidths,
        rows: [
          new TableRow({
            children: SIGNATORIES().map(
              (_role, i) =>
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
            children: SIGNATORIES().map(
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
