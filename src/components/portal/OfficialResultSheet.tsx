import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Printer, SlidersHorizontal } from "lucide-react";
import type { ArchiveRow } from "@/lib/results-archive.functions";
import { resolveGradePoint, resolveUnits } from "@/lib/gpa-calc";

/**
 * Official AKCOE / FUDMA affiliated result sheet.
 *
 * One row per student; course codes read straight from the sheet being viewed
 * become grouped column headers, each with the score components chosen below.
 * Summary block on the right: TCR, TCE, TGP, GPA and CGPA.
 *
 * Nothing here recomputes or rewrites a score: CA components, exam and total
 * are printed exactly as stored. Only TCR/TCE/TGP/GPA/CGPA are derived.
 */

export type ComponentKey = "ca1" | "ca2" | "ca3" | "ca4" | "ca" | "exam" | "total" | "grade";

const COMPONENT_LABELS: Record<ComponentKey, string> = {
  ca1: "CA1",
  ca2: "CA2",
  ca3: "CA3",
  ca4: "CA4",
  ca: "CA",
  exam: "EXAM",
  total: "TOTAL",
  grade: "GRADE",
};

const DEFAULT_COMPONENTS: ComponentKey[] = ["ca", "exam", "total", "grade"];
const ALL_COMPONENTS: ComponentKey[] = ["ca1", "ca2", "ca3", "ca4", "ca", "exam", "total", "grade"];

function cellValue(row: ArchiveRow, key: ComponentKey): string {
  const v =
    key === "ca" ? row.ca_score
      : key === "exam" ? row.exam_score
      : key === "total" ? row.total_score
      : key === "grade" ? row.grade
      : row[key];
  if (v === null || v === undefined || v === "") return "";
  return String(v);
}

type SheetCourse = { key: string; code: string; title: string; units: number };
type SheetStudent = {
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
  department_name: string;
  programme_name: string | null;
  level_name: string;
  level_order: number;
  session_name: string;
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
        department_name: r.department_name,
        programme_name: r.programme_name,
        level_name: r.level_name,
        level_order: r.level_order,
        session_name: r.session_name,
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

const STORE_KEY = "akcoe.official-sheet.layout.v1";

function loadLayout(): { components: ComponentKey[]; hiddenCourses: string[] } {
  if (typeof window === "undefined") return { components: DEFAULT_COMPONENTS, hiddenCourses: [] };
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return { components: DEFAULT_COMPONENTS, hiddenCourses: [] };
    const parsed = JSON.parse(raw);
    const components = (parsed.components ?? DEFAULT_COMPONENTS).filter((c: string) =>
      (ALL_COMPONENTS as string[]).includes(c),
    ) as ComponentKey[];
    return {
      components: components.length ? components : DEFAULT_COMPONENTS,
      hiddenCourses: Array.isArray(parsed.hiddenCourses) ? parsed.hiddenCourses : [],
    };
  } catch {
    return { components: DEFAULT_COMPONENTS, hiddenCourses: [] };
  }
}

export function OfficialResultSheetGroup({
  rows,
  canManageColumns,
}: {
  rows: ArchiveRow[];
  canManageColumns: boolean;
}) {
  const sheets = useMemo(() => buildOfficialSheets(rows), [rows]);
  const [layout, setLayout] = useState(loadLayout);

  function persist(next: { components: ComponentKey[]; hiddenCourses: string[] }) {
    setLayout(next);
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
    } catch {
      /* layout persistence is best-effort */
    }
  }

  function toggleComponent(key: ComponentKey) {
    const has = layout.components.includes(key);
    const components = has
      ? layout.components.filter((c) => c !== key)
      : ALL_COMPONENTS.filter((c) => c === key || layout.components.includes(c));
    if (components.length === 0) return;
    persist({ ...layout, components });
  }

  function toggleCourse(courseKey: string) {
    const hiddenCourses = layout.hiddenCourses.includes(courseKey)
      ? layout.hiddenCourses.filter((c) => c !== courseKey)
      : [...layout.hiddenCourses, courseKey];
    persist({ ...layout, hiddenCourses });
  }

  const courseOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of sheets) for (const c of s.courses) m.set(c.key, c.code);
    return Array.from(m, ([key, code]) => ({ key, code })).sort((a, b) => a.code.localeCompare(b.code));
  }, [sheets]);

  if (sheets.length === 0) {
    return (
      <Card>
        <CardContent className="p-10 text-center text-sm text-muted-foreground">
          No result records match these filters.
        </CardContent>
      </Card>
    );
  }

  const visible = (c: SheetCourse) => !layout.hiddenCourses.includes(c.key);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Official college sheet layout — {sheets.length} sheet{sheets.length === 1 ? "" : "s"} in view. Course
          columns come from the uploaded sheet itself; scores are shown exactly as recorded.
        </p>
        <div className="flex gap-2">
          {canManageColumns ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <SlidersHorizontal className="mr-2 size-4" /> Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-96 w-64 overflow-y-auto">
                <DropdownMenuLabel>Score components</DropdownMenuLabel>
                {ALL_COMPONENTS.map((key) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent"
                  >
                    <Checkbox
                      checked={layout.components.includes(key)}
                      onCheckedChange={() => toggleComponent(key)}
                    />
                    {COMPONENT_LABELS[key]}
                  </label>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Courses shown</DropdownMenuLabel>
                {courseOptions.map((c) => (
                  <label
                    key={c.key}
                    className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent"
                  >
                    <Checkbox
                      checked={!layout.hiddenCourses.includes(c.key)}
                      onCheckedChange={() => toggleCourse(c.key)}
                    />
                    <span className="truncate">{c.code}</span>
                  </label>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <Button size="sm" onClick={() => printOfficialSheets(sheets, layout)}>
            <Printer className="mr-2 size-4" /> Print official sheet
          </Button>
        </div>
      </div>

      {sheets.map((sheet) => {
        const courses = sheet.courses.filter(visible);
        return (
          <Card key={sheet.key} className="overflow-hidden">
            <div className="border-b bg-muted/40 px-4 py-3">
              <div className="text-center font-serif text-sm font-bold uppercase tracking-wide text-primary">
                Aminu Kano College of Education
              </div>
              <div className="text-center text-xs text-muted-foreground">
                In affiliation with Federal University Dutsin-Ma · Office of the Examinations Officer
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                <Badge variant="outline">Department: {sheet.department_name}</Badge>
                {sheet.programme_name ? <Badge variant="outline">{sheet.programme_name}</Badge> : null}
                <Badge variant="outline">{sheet.level_name}</Badge>
                <Badge variant="outline">{sheet.session_name}</Badge>
                <Badge variant="outline">{sheet.semester_label}</Badge>
                <Badge variant="secondary">{sheet.students.length} students</Badge>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-muted/60">
                    <th rowSpan={3} className="border px-2 py-1 text-left align-bottom">S/N</th>
                    <th rowSpan={3} className="border px-2 py-1 text-left align-bottom">Matric number</th>
                    <th rowSpan={3} className="border px-2 py-1 text-left align-bottom">Name of student</th>
                    {courses.map((c) => (
                      <th
                        key={c.key}
                        colSpan={layout.components.length}
                        className="border px-2 py-1 text-center font-semibold"
                        title={c.title}
                      >
                        {c.code}
                      </th>
                    ))}
                    <th colSpan={5} className="border px-2 py-1 text-center">Summary</th>
                  </tr>
                  <tr className="bg-muted/40">
                    {courses.map((c) => (
                      <th
                        key={`${c.key}-cu`}
                        colSpan={layout.components.length}
                        className="border px-2 py-0.5 text-center text-[10px] font-normal text-muted-foreground"
                      >
                        {c.units} CU
                      </th>
                    ))}
                    <th rowSpan={2} className="border px-2 py-1 text-center align-bottom">TCR</th>
                    <th rowSpan={2} className="border px-2 py-1 text-center align-bottom">TCE</th>
                    <th rowSpan={2} className="border px-2 py-1 text-center align-bottom">TGP</th>
                    <th rowSpan={2} className="border px-2 py-1 text-center align-bottom">GPA</th>
                    <th rowSpan={2} className="border px-2 py-1 text-center align-bottom">CGPA</th>
                  </tr>
                  <tr className="bg-muted/20">
                    {courses.flatMap((c) =>
                      layout.components.map((k) => (
                        <th key={`${c.key}-${k}`} className="border px-1.5 py-0.5 text-center text-[10px] font-medium">
                          {COMPONENT_LABELS[k]}
                        </th>
                      )),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {sheet.students.map((s, i) => {
                    const cgpa = sheet.cgpa.get(s.key);
                    return (
                      <tr key={s.key} className="odd:bg-background even:bg-muted/10">
                        <td className="border px-2 py-1">{i + 1}</td>
                        <td className="border px-2 py-1 font-mono whitespace-nowrap">{s.matric_number}</td>
                        <td className="border px-2 py-1 whitespace-nowrap">{s.student_name}</td>
                        {courses.flatMap((c) => {
                          const row = s.byCourse.get(c.key);
                          return layout.components.map((k) => (
                            <td key={`${c.key}-${k}`} className="border px-1.5 py-1 text-center">
                              {row ? cellValue(row, k) : ""}
                            </td>
                          ));
                        })}
                        <td className="border px-2 py-1 text-center">{s.tcr || ""}</td>
                        <td className="border px-2 py-1 text-center">{s.tce || ""}</td>
                        <td className="border px-2 py-1 text-center">{s.tgp ? s.tgp.toFixed(1) : ""}</td>
                        <td className="border px-2 py-1 text-center font-semibold">
                          {s.gpa === null ? "" : s.gpa.toFixed(2)}
                        </td>
                        <td className="border px-2 py-1 text-center font-semibold">
                          {cgpa === null || cgpa === undefined ? "" : cgpa.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 border-t px-4 py-4 text-xs text-muted-foreground sm:grid-cols-3">
              {["Examination Officer", "Head of Department", "Dean / Provost"].map((role) => (
                <div key={role}>
                  <div className="h-8 border-b border-dashed" />
                  <div className="mt-1">{role} — sign &amp; date</div>
                </div>
              ))}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

/* ---------- printable / A4 landscape version of the same sheet ---------- */

function esc(v: unknown) {
  return String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c] as string));
}

export function printOfficialSheets(
  sheets: OfficialSheet[],
  layout: { components: ComponentKey[]; hiddenCourses: string[] },
) {
  const win = window.open("", "_blank", "width=1200,height=800");
  if (!win) return;

  const body = sheets
    .map((sheet) => {
      const courses = sheet.courses.filter((c) => !layout.hiddenCourses.includes(c.key));
      const span = layout.components.length;
      return `
      <section>
        <h1>Aminu Kano College of Education</h1>
        <div class="sub">In affiliation with Federal University Dutsin-Ma — Office of the Examinations Officer</div>
        <div class="meta">
          <span><b>Department:</b> ${esc(sheet.department_name)}</span>
          ${sheet.programme_name ? `<span><b>Programme:</b> ${esc(sheet.programme_name)}</span>` : ""}
          <span><b>Level:</b> ${esc(sheet.level_name)}</span>
          <span><b>Session:</b> ${esc(sheet.session_name)}</span>
          <span><b>Semester:</b> ${esc(sheet.semester_label)}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th rowspan="3">S/N</th><th rowspan="3">Matric number</th><th rowspan="3">Name of student</th>
              ${courses.map((c) => `<th colspan="${span}">${esc(c.code)}</th>`).join("")}
              <th colspan="5">Summary</th>
            </tr>
            <tr>
              ${courses.map((c) => `<th colspan="${span}" class="cu">${esc(c.units)} CU</th>`).join("")}
              <th rowspan="2">TCR</th><th rowspan="2">TCE</th><th rowspan="2">TGP</th>
              <th rowspan="2">GPA</th><th rowspan="2">CGPA</th>
            </tr>
            <tr>
              ${courses
                .map((c) => layout.components.map((k) => `<th class="c">${esc(COMPONENT_LABELS[k])}</th>`).join(""))
                .join("")}
            </tr>
          </thead>
          <tbody>
            ${sheet.students
              .map((s, i) => {
                const cgpa = sheet.cgpa.get(s.key);
                return `<tr>
                  <td>${i + 1}</td><td class="mono">${esc(s.matric_number)}</td><td>${esc(s.student_name)}</td>
                  ${courses
                    .map((c) => {
                      const row = s.byCourse.get(c.key);
                      return layout.components
                        .map((k) => `<td class="c">${row ? esc(cellValue(row, k)) : ""}</td>`)
                        .join("");
                    })
                    .join("")}
                  <td class="c">${s.tcr || ""}</td>
                  <td class="c">${s.tce || ""}</td>
                  <td class="c">${s.tgp ? s.tgp.toFixed(1) : ""}</td>
                  <td class="c b">${s.gpa === null ? "" : s.gpa.toFixed(2)}</td>
                  <td class="c b">${cgpa === null || cgpa === undefined ? "" : cgpa.toFixed(2)}</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
        <div class="signs">
          <div><span></span>Examination Officer</div>
          <div><span></span>Head of Department</div>
          <div><span></span>Dean / Provost</div>
        </div>
      </section>`;
    })
    .join("");

  win.document.write(`<!doctype html><html><head><meta charset="utf-8">
  <title>AKCOE — Official Result Sheet</title>
  <style>
    @page{size:A4 landscape;margin:8mm;}
    body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:10px;}
    section{page-break-after:always;}
    section:last-child{page-break-after:auto;}
    h1{font-family:Georgia,serif;font-size:15px;text-align:center;margin:0;text-transform:uppercase;}
    .sub{text-align:center;font-size:10px;color:#555;margin-bottom:6px;}
    .meta{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;font-size:10px;margin-bottom:6px;}
    table{border-collapse:collapse;width:100%;font-size:9px;}
    th,td{border:1px solid #999;padding:2px 3px;}
    th{background:#eef1f5;text-align:center;}
    td{text-align:left;}
    td.c,th.c{text-align:center;}
    .cu{font-weight:normal;color:#555;}
    .mono{font-family:'Courier New',monospace;white-space:nowrap;}
    .b{font-weight:bold;}
    .signs{display:flex;gap:24px;margin-top:22px;font-size:10px;}
    .signs div{flex:1;}
    .signs span{display:block;border-bottom:1px dashed #333;height:22px;margin-bottom:3px;}
  </style></head><body>${body}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 400);
}
