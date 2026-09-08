/**
 * Shared model for the official FUDMA / affiliated-college examination result
 * sheet.
 *
 * One row per student. Course columns come from the stored results themselves
 * (one sub-column per course taken that semester). Scores print exactly as
 * stored — nothing here rewrites, clamps or recomputes a score. Only the
 * credit / point aggregates (current, previous, cumulative) are derived.
 */

import type { ArchiveRow } from "@/lib/results-archive.functions";
import { resolveGradePoint, resolveUnits } from "@/lib/gpa-calc";

/** Column groups printed to the right of the course block, in sheet order. */
export const CURRENT_COLUMNS = ["TCR", "TCE", "TQP", "GPA"] as const;
export const PREVIOUS_COLUMNS = ["CCR", "CCE", "CGP", "CGPA"] as const;
export const CUMULATIVE_COLUMNS = ["CCR", "CCE", "CGP", "CGPA"] as const;
export const CREDIT_COLUMNS = ["MAX STD", "OPEN"] as const;

export type SheetCourse = { key: string; code: string; title: string; units: number };

export type CreditBlock = {
  /** Credits registered. */
  cr: number;
  /** Credits earned (graded above zero point). */
  ce: number;
  /** Quality points. */
  qp: number;
  /** Points ÷ credits registered. */
  gpa: number | null;
};

export type SheetStudent = {
  key: string;
  matric_number: string;
  student_name: string;
  /** Recorded academic standing, printed in the REMARK column. */
  remark: string;
  byCourse: Map<string, ArchiveRow>;
  current: CreditBlock;
  previous: CreditBlock;
  cumulative: CreditBlock;
};

export type OfficialSheet = {
  key: string;
  department_id: string;
  department_name: string;
  programme_name: string | null;
  level_id: string;
  level_name: string;
  level_order: number;
  session_name: string;
  semester_id: string;
  semester_label: string;
  courses: SheetCourse[];
  students: SheetStudent[];
};

/** The single value printed in a course cell: the stored score for that row. */
export function courseCellValue(row: ArchiveRow | undefined): string {
  if (!row) return "";
  const v = row.total_score ?? row.grade ?? "";
  if (v === null || v === undefined || v === "") return "";
  return String(v);
}

const emptyBlock = (): CreditBlock => ({ cr: 0, ce: 0, qp: 0, gpa: null });

const withGpa = (b: CreditBlock): CreditBlock => ({ ...b, gpa: b.cr > 0 ? b.qp / b.cr : null });

const addBlocks = (a: CreditBlock, b: CreditBlock): CreditBlock =>
  withGpa({ cr: a.cr + b.cr, ce: a.ce + b.ce, qp: a.qp + b.qp, gpa: null });

/** Chronological sort key for a semester, tolerant of "Contact 10" style labels. */
function semesterKey(row: { session_name: string; semester_label: string }): string {
  const label = (row.semester_label ?? "").replace(/\d+/g, (n) => n.padStart(4, "0"));
  return `${row.session_name ?? ""}|${label}`;
}

function accumulate(block: CreditBlock, row: ArchiveRow) {
  const cu = resolveUnits(row.credit_units) ?? 0;
  const gp = resolveGradePoint(row.grade_point, row.grade, row.total_score);
  block.cr += cu;
  if (gp !== null && cu > 0) {
    block.qp += gp * cu;
    if (gp > 0) block.ce += cu;
  }
}

/**
 * Group flat archive rows into one sheet per department + level + session +
 * semester.
 *
 * `historyRows` (all rows the caller can see, unfiltered) supplies the PREVIOUS
 * block; when omitted the visible rows are used.
 */
export function buildOfficialSheets(rows: ArchiveRow[], historyRows?: ArchiveRow[]): OfficialSheet[] {
  // Per student, per semester credit/point totals across their whole record.
  const history = new Map<string, Map<string, CreditBlock>>();
  for (const r of historyRows ?? rows) {
    const sKey = r.student_id || r.matric_number;
    let bySem = history.get(sKey);
    if (!bySem) history.set(sKey, (bySem = new Map()));
    const semKey = semesterKey(r);
    let block = bySem.get(semKey);
    if (!block) bySem.set(semKey, (block = emptyBlock()));
    accumulate(block, r);
  }

  const sheets = new Map<string, OfficialSheet>();
  for (const r of rows) {
    const key = [r.department_id || r.department_name, r.level_id || r.level_name, r.session_id, r.semester_id].join("|");
    let sheet = sheets.get(key);
    if (!sheet) {
      sheet = {
        key,
        department_id: r.department_id,
        department_name: r.department_name,
        programme_name: r.programme_name,
        level_id: r.level_id,
        level_name: r.level_name,
        level_order: r.level_order,
        session_name: r.session_name,
        semester_id: r.semester_id,
        semester_label: r.semester_label,
        courses: [],
        students: [],
      };
      sheets.set(key, sheet);
    }

    const cKey = r.course_id || r.course_code;
    if (!sheet.courses.some((c) => c.key === cKey)) {
      sheet.courses.push({ key: cKey, code: r.course_code, title: r.course_title, units: r.credit_units ?? 0 });
    }

    const sKey = r.student_id || r.matric_number;
    let stu = sheet.students.find((s) => s.key === sKey);
    if (!stu) {
      stu = {
        key: sKey,
        matric_number: r.matric_number,
        student_name: r.student_name,
        remark: (r.remark || r.standing || "").toUpperCase(),
        byCourse: new Map(),
        current: emptyBlock(),
        previous: emptyBlock(),
        cumulative: emptyBlock(),
      };
      sheet.students.push(stu);
    }
    stu.byCourse.set(cKey, r);
  }

  for (const sheet of sheets.values()) {
    sheet.courses.sort((a, b) => a.code.localeCompare(b.code));
    const currentKey = semesterKey(sheet);
    for (const s of sheet.students) {
      const current = emptyBlock();
      for (const r of s.byCourse.values()) accumulate(current, r);
      s.current = withGpa(current);

      const previous = emptyBlock();
      for (const [semKey, block] of history.get(s.key) ?? []) {
        if (semKey >= currentKey) continue;
        previous.cr += block.cr;
        previous.ce += block.ce;
        previous.qp += block.qp;
      }
      s.previous = withGpa(previous);
      s.cumulative = addBlocks(s.previous, s.current);
    }
    sheet.students.sort((a, b) => a.matric_number.localeCompare(b.matric_number));
  }

  return Array.from(sheets.values()).sort(
    (a, b) =>
      a.department_name.localeCompare(b.department_name) ||
      a.level_order - b.level_order ||
      a.session_name.localeCompare(b.session_name) ||
      a.semester_label.localeCompare(b.semester_label),
  );
}

/* ------------------------------- layout ------------------------------- */

export type SheetLayout = {
  /** Maximum standard credit load for this level/semester; blank when unset. */
  maxStd: number | null;
  /** Open (elective/carry-over) credit allowance; blank when unset. */
  open: number | null;
  /** Course codes explicitly hidden from the sheet. */
  hiddenCourses: string[];
  /** Course codes in display order; anything not listed keeps code order. */
  courseOrder: string[];
};

export const DEFAULT_LAYOUT: SheetLayout = {
  maxStd: null,
  open: null,
  hiddenCourses: [],
  courseOrder: [],
};

const COURSE_PREFIX = "course:";
const HIDDEN_PREFIX = "hide-course:";
const MAX_STD_PREFIX = "max-std:";
const OPEN_PREFIX = "open:";

/** Encode a layout into the `sheet_layouts` text[] columns. */
export function encodeLayout(layout: SheetLayout): { visible_columns: string[]; course_order: string[] } {
  const visible: string[] = [];
  if (layout.maxStd !== null && Number.isFinite(layout.maxStd)) visible.push(`${MAX_STD_PREFIX}${layout.maxStd}`);
  if (layout.open !== null && Number.isFinite(layout.open)) visible.push(`${OPEN_PREFIX}${layout.open}`);
  visible.push(...layout.hiddenCourses.map((c) => `${HIDDEN_PREFIX}${c}`));
  return { visible_columns: visible, course_order: layout.courseOrder.map((c) => `${COURSE_PREFIX}${c}`) };
}

function readNumber(values: string[], prefix: string): number | null {
  const hit = values.find((v) => v.startsWith(prefix));
  if (!hit) return null;
  const n = Number(hit.slice(prefix.length));
  return Number.isFinite(n) ? n : null;
}

/** Decode `sheet_layouts` columns back into a layout, tolerating older rows. */
export function decodeLayout(row: { visible_columns: string[] | null; course_order: string[] | null }): SheetLayout {
  const visible = row.visible_columns ?? [];
  return {
    maxStd: readNumber(visible, MAX_STD_PREFIX),
    open: readNumber(visible, OPEN_PREFIX),
    hiddenCourses: visible.filter((v) => v.startsWith(HIDDEN_PREFIX)).map((v) => v.slice(HIDDEN_PREFIX.length)),
    courseOrder: (row.course_order ?? []).map((v) =>
      v.startsWith(COURSE_PREFIX) ? v.slice(COURSE_PREFIX.length) : v,
    ),
  };
}

/** Courses of a sheet in saved order, with hidden ones removed. */
export function orderedCourses(sheet: OfficialSheet, layout: SheetLayout): SheetCourse[] {
  const rank = new Map(layout.courseOrder.map((code, i) => [code, i]));
  return sheet.courses
    .filter((c) => !layout.hiddenCourses.includes(c.code))
    .slice()
    .sort((a, b) => {
      const ra = rank.get(a.code);
      const rb = rank.get(b.code);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return a.code.localeCompare(b.code);
    });
}

/** The twelve summary figures printed after the course block, in sheet order. */
export function summaryValues(student: SheetStudent): string[] {
  const num = (n: number) => (n ? String(Math.round(n * 100) / 100) : "");
  const gpa = (b: CreditBlock) => (b.gpa === null ? "" : b.gpa.toFixed(2));
  return [
    num(student.current.cr), num(student.current.ce), num(student.current.qp), gpa(student.current),
    num(student.previous.cr), num(student.previous.ce), num(student.previous.qp), gpa(student.previous),
    num(student.cumulative.cr), num(student.cumulative.ce), num(student.cumulative.qp), gpa(student.cumulative),
  ];
}

/** Human sentence describing the sheet scope, used in headers and filenames. */
export function sheetScopeLabel(sheet: OfficialSheet): string {
  return [sheet.department_name, sheet.level_name, sheet.session_name, sheet.semester_label]
    .filter(Boolean)
    .join(" · ");
}
