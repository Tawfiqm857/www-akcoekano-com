import { describe, expect, it } from "vitest";
import { looksLikeMatrix, parseMatrixTable } from "@/lib/sheet-import";

const header = ["S/N", "NAME", "CA1", "CA2", "CA3", "CA4", "EXAM", "TOTAL", "C.A", "EXAMS", "TOT."];

describe("parseMatrixTable", () => {
  const table: string[][] = [
    ["CONTACT 1 (100 LEVEL)"],
    ["COURSE", "", "GCE101", "", "", "", "", "", "GCE102", "", ""],
    ["C/UNIT", "", "2", "", "", "", "", "", "3", "", ""],
    header,
    ["1", "MUSA A. ___ AKCOE/2022/ISS/001", "10", "10", "5", "5", "50", "80", "0", "0", "0"],
    ["2", "SANI B. ___ AKCOE/2022/ISS/002", "8", "8", "4", "4", "40", "64", "0", "0", "0"],
  ];

  it("detects the matrix layout with varied header spellings", () => {
    expect(looksLikeMatrix(table)).toBe(true);
  });

  it("sums CA1-CA4 without rescaling and keeps the exam mark", () => {
    const { rows } = parseMatrixTable(table);
    const first = rows.find((r) => r.course_code === "GCE101" && r.matric_number === "AKCOE/2022/ISS/001");
    expect(first?.ca).toBe(30);
    expect(first?.ca1).toBe(10);
    expect(first?.exam).toBe(50);
    expect(first?.credit_units).toBe(2);
    expect(first?.contact_no).toBe(1);
    expect(first?.status_code).toBe("OK");
  });

  it("treats an all-zero course column as blank, not as failures", () => {
    const { rows, warnings } = parseMatrixTable(table);
    const blanks = rows.filter((r) => r.course_code === "GCE102");
    expect(blanks).toHaveLength(2);
    expect(blanks.every((r) => r.status_code === "INC" && r.ca === null && r.exam === null)).toBe(true);
    expect(warnings.some((w) => w.startsWith("GCE102:"))).toBe(true);
  });

  it("keeps a total-only sheet whole instead of splitting it into CA", () => {
    const totalOnly: string[][] = [
      ["300 LEVEL (SECOND SEM.)"],
      ["COURSE", "", "ARA301"],
      ["C/UNIT", "", "2"],
      ["S/N", "NAME", "SCORE"],
      ["1", "ALIYU K. ___ AKCOE/2022/ARB/010", "72"],
    ];
    const { rows } = parseMatrixTable(totalOnly);
    expect(rows).toHaveLength(0); // no CA/EXAM pair: not a matrix sheet
  });
});
