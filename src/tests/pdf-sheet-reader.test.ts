import { describe, expect, it } from "vitest";
import { buildSheet, type PdfItem } from "@/lib/pdf-table";
import { looksLikeOfficialSheet, parseOfficialSheetTable } from "@/lib/sheet-import";

/**
 * Mirrors how a printed AKCOE / FUDMA result sheet actually lands in a PDF:
 * the heading is split over several lines ("ARA" above "231"), the information
 * block sits above it, and each student's name and matric number print on
 * separate lines from their marks.
 */
function item(text: string, x: number, y: number, w = text.length * 4): PdfItem {
  return { text, x, y, w };
}

function page(rowsFrom: number, count: number): PdfItem[] {
  const items: PdfItem[] = [];
  let y = rowsFrom;
  for (let i = 0; i < count; i++) {
    const n = i + 1;
    items.push(item(`STUDENT NUMBER ${n}`, 60, y + 4, 90));
    items.push(item(String(n), 20, y, 8));
    items.push(item("5", 120, y, 6));
    items.push(item("2", 150, y, 6));
    items.push(item("62", 240, y, 12));
    items.push(item("B", 254, y, 6));
    items.push(item("55", 300, y, 12));
    items.push(item("C", 314, y, 6));
    items.push(item("16", 400, y, 12));
    items.push(item("16", 440, y, 12));
    items.push(item("58", 480, y, 12));
    items.push(item("3.63", 520, y, 20));
    items.push(item("PASS", 580, y, 24));
    items.push(item(`FUDMA/AKCOE/22/ARA/000${n}`, 60, y - 5, 90));
    y -= 16;
  }
  return items;
}

const headerItems: PdfItem[] = [
  item("AMINU KANO COLLEGE OF EDUCATION, KANO STATE", 200, 620, 200),
  item("FACULTY", 20, 600, 40),
  item("EDUCATION", 120, 600, 50),
  item("SESSION:", 500, 600, 40),
  item("2022/2023", 580, 600, 40),
  item("DEPARTMENT", 20, 588, 55),
  item("ARABIC", 120, 588, 40),
  item("LEVEL", 500, 588, 30),
  item("200", 580, 588, 18),
  item("PROGRAMME OF STUDY", 20, 576, 90),
  item("B.A ARABIC", 120, 576, 50),
  item("SEMESTER", 500, 576, 45),
  item("2ND", 580, 576, 18),
  // credit-unit band
  item("CREDIT UNIT", 60, 560, 55),
  item("2", 240, 560, 6),
  item("2", 300, 560, 6),
  // course codes, split across two printed lines
  item("MAX.", 120, 548, 22),
  item("SEM.", 150, 548, 22),
  item("ARA", 240, 548, 18),
  item("ARA", 300, 548, 18),
  item("S/N", 20, 542, 14),
  item("CANDIDATES' NAME", 60, 542, 80),
  item("TCR", 400, 542, 16),
  item("TCE", 440, 542, 16),
  item("TGP", 480, 542, 16),
  item("GPA", 520, 542, 16),
  item("REMARK", 580, 542, 32),
  item("SEM.", 120, 536, 22),
  item("SPENT", 150, 536, 26),
  item("231", 240, 536, 16),
  item("241", 300, 536, 16),
];

describe("PDF result-sheet reader", () => {
  const sheet = buildSheet([[...headerItems, ...page(510, 3)], page(600, 2)], "sheet.pdf");
  const table = [[sheet.banner], ...sheet.table];

  it("fuses split course headings into one header row", () => {
    expect(sheet.table[0]).toContain("ARA231");
    expect(sheet.table[0]).toContain("ARA241");
  });

  it("keeps the credit-unit band as its own row", () => {
    expect(sheet.table[1].filter((c) => c === "2").length).toBe(2);
  });

  it("carries the first page's header over to continuation pages", () => {
    // 3 students on page one, 2 on page two, plus header and unit rows.
    expect(sheet.table.length).toBe(7);
  });

  it("reads the information block printed above the table", () => {
    const { info } = parseOfficialSheetTable(table, "sheet.pdf");
    expect(info.info.department).toBe("ARABIC");
    expect(info.info.session).toBe("2022/2023");
    expect(info.info.level).toBe("200");
    expect(info.contact).toBe(4); // 200 level, second semester
  });

  it("reads every student with marks exactly as printed", () => {
    expect(looksLikeOfficialSheet(table)).toBe(true);
    const { rows, info } = parseOfficialSheetTable(table, "sheet.pdf");
    expect(info.students).toBe(3); // page two repeats matric 0001 / 0002
    expect(rows.length).toBe(10);
    expect(rows[0].total).toBe(62);
    expect(rows[1].total).toBe(55);
    expect(rows[0].credit_units).toBe(2);
    expect(rows[0].matric_number).toBe("FUDMA/AKCOE/22/ARA/0001");
  });
});
