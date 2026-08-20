/**
 * Shared model for the official AKCOE / FUDMA result sheet.
 *
 * One row per student; the course codes read straight from the uploaded sheet
 * become grouped column headers, each with the score components chosen by the
 * examination officer. Nothing here recomputes or rewrites a score: CA
 * components, exam and total print exactly as stored. Only TCR / TCE / TGP /
 * GPA / CGPA are derived.
 */

import type { ArchiveRow } from "@/lib/results-archive.functions";
import { resolveGradePoint, resolveUnits } from "@/lib/gpa-calc";

export type ComponentKey = "ca1" | "ca2" | "ca3" | "ca4" | "ca" | "exam" | "total" | "grade";

export const COMPONENT_LABELS: Record<ComponentKey, string> = {
  ca1: "CA1",
  ca2: "CA2",
  ca3: "CA3",
  ca4: "CA4",
  ca: "CA",
  exam: "EXAM",
  total: "TOTAL",
  grade: "GRADE",
};

export const DEFAULT_COMPONENTS: ComponentKey[] = ["ca", "exam", "total", "grade"];
export const ALL_COMPONENTS: ComponentKey[] = [
  "ca1", "ca2", "ca3", "ca4", "ca", "exam", "total", "grade",
];

export const SUMMARY_COLUMNS = ["TCR", "TCE", "TGP", "GPA", "CGPA"] as const;

export function cellValue(row: ArchiveRow, key: ComponentKey): string {
  const v =
    key === "ca" ? row.ca_score
      : key === "exam" ? row.exam_score
      : key === "total" ? row.total_score
      : key === "grade" ? row.grade
      : row[key];
  if (v === null || v === undefined || v === "") return "";
  return String(v);
}

export type SheetCourse = { key: string; code: string; title: string; units: number };

export type SheetStudent = {
  key: string;
  matric_number: string;
  student_name: string;
  byCourse: Map<string, ArchiveRow>;
  tcr: number;
  tce: number;
  tgp: number;
  gpa: number | null;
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
  /** Career CGPA per student id, computed from every row in scope. */
  cgpa: Map<string, number | null>;
};

/** Group flat archive rows into one sheet per department + level + session + semester. */
export function buildOfficialSheets(rows: ArchiveRow[]): OfficialSheet[] {
  // Career totals per student across everything currently in view.
  const career = new Map<string, { units: number; points: number }>();
  for (const r of rows) {
    const gp = resolveGradePoint(r.grade_point, r.grade, r.total_score);
    const cu = resolveUnits(r.credit_units);
    if (gp === null || cu === null || cu === 0) continue;
    const c = career.get(r.student_id) ?? { units: 0, points: 0 };
    c.units += cu;
    c.points += gp * cu;
    career.set(r.student_id, c);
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
        cgpa: new Map(),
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
        byCourse: new Map(),
        tcr: 0,
        tce: 0,
        tgp: 0,
        gpa: null,
      };
      sheet.students.push(stu);
    }
    stu.byCourse.set(cKey, r);
  }

  for (const sheet of sheets.values()) {
    sheet.courses.sort((a, b) => a.code.localeCompare(b.code));
    for (const s of sheet.students) {
      for (const r of s.byCourse.values()) {
        const cu = resolveUnits(r.credit_units) ?? 0;
        const gp = resolveGradePoint(r.grade_point, r.grade, r.total_score);
        s.tcr += cu;
        if (gp !== null && cu > 0) {
          s.tgp += gp * cu;
          if (gp > 0) s.tce += cu;
        }
      }
      s.gpa = s.tcr > 0 ? s.tgp / s.tcr : null;
      const c = career.get(s.key);
      sheet.cgpa.set(s.key, c && c.units > 0 ? c.points / c.units : null);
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
  /** Score components shown under every course code, in printing order. */
  components: ComponentKey[];
  /** Course codes explicitly hidden from the sheet. */
  hiddenCourses: string[];
  /** Course codes in display order; anything not listed keeps code order. */
  courseOrder: string[];
};

export const DEFAULT_LAYOUT: SheetLayout = {
  components: DEFAULT_COMPONENTS,
  hiddenCourses: [],
  courseOrder: [],
};

const COURSE_PREFIX = "course:";
const HIDDEN_PREFIX = "hide-course:";

/** Encode a layout into the `sheet_layouts` text[] columns. */
export function encodeLayout(layout: SheetLayout): { visible_columns: string[]; course_order: string[] } {
  return {
    visible_columns: [
      ...layout.components,
      ...layout.hiddenCourses.map((c) => `${HIDDEN_PREFIX}${c}`),
    ],
    course_order: layout.courseOrder.map((c) => `${COURSE_PREFIX}${c}`),
  };
}

/** Decode `sheet_layouts` columns back into a layout, tolerating older rows. */
export function decodeLayout(row: { visible_columns: string[] | null; course_order: string[] | null }): SheetLayout {
  const visible = row.visible_columns ?? [];
  const components = visible.filter((v): v is ComponentKey =>
    (ALL_COMPONENTS as string[]).includes(v),
  );
  return {
    components: components.length ? components : DEFAULT_COMPONENTS,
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

/** Human sentence describing the sheet scope, used in headers and filenames. */
export function sheetScopeLabel(sheet: OfficialSheet): string {
  return [sheet.department_name, sheet.level_name, sheet.session_name, sheet.semester_label]
    .filter(Boolean)
    .join(" · ");
}
