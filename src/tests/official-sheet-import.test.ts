import { describe, it, expect } from "vitest";
import { looksLikeOfficialSheet, parseOfficialSheetTable } from "@/lib/sheet-import";

const sheet = [
  ["ARABIC DEPARTMENT — 200 LEVEL (SECOND SEM.)"],
  ["", "", "CREDIT", "", "SEMESTER COURSES", "", "", "CURRENT", "", "", "", "REMARK"],
  ["S/N", "NAME & MATRIC NUMBER", "MAX STD", "OPEN", "ARA231", "ARA241", "ISL212", "TCR", "TCE", "TQP", "GPA", ""],
  ["", "", "", "", "(2)", "(2)", "(2)", "", "", "", "", ""],
  ["1", "ALIYU MUSA FUDMA/AKCOE/22/ARA/0001", "5", "2", "62 B", "55 C", "", "6", "6", "18", "3.00", "PASS"],
];

describe("official sheet layout", () => {
  it("detects and reads one score per course", () => {
    expect(looksLikeOfficialSheet(sheet)).toBe(true);
    const { rows } = parseOfficialSheetTable(sheet);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      matric_number: "FUDMA/AKCOE/22/ARA/0001",
      course_code: "ARA231",
      credit_units: 2,
      contact_no: 4,
      total: 62,
      exam: null,
    });
    expect(rows[1].course_code).toBe("ARA241");
  });
});
