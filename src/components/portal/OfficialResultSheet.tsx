import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Download, FileText, Loader2, Printer, SlidersHorizontal } from "lucide-react";
import akceLogo from "@/assets/akce-logo.asset.json";
import type { ArchiveRow } from "@/lib/results-archive.functions";
import {
  COMPONENT_LABELS,
  DEFAULT_LAYOUT,
  buildOfficialSheets,
  cellValue,
  decodeLayout,
  encodeLayout,
  orderedCourses,
  sheetScopeLabel,
  type OfficialSheet,
  type SheetCourse,
  type SheetLayout,
} from "@/lib/official-sheet";
import { listSheetLayouts, resetSheetLayout, saveSheetLayout } from "@/lib/sheet-layout.functions";
import { downloadOfficialSheets } from "@/lib/official-export";
import { ColumnEditor } from "@/components/portal/ColumnEditor";

export { buildOfficialSheets };
export type { OfficialSheet };

const layoutKey = (sheet: OfficialSheet) =>
  `${sheet.department_id}|${sheet.level_id}|${sheet.semester_id}`;

export function OfficialResultSheetGroup({
  rows,
  canManageColumns,
}: {
  rows: ArchiveRow[];
  canManageColumns: boolean;
}) {
  const sheets = useMemo(() => buildOfficialSheets(rows), [rows]);
  const queryClient = useQueryClient();
  const listFn = useServerFn(listSheetLayouts);
  const saveFn = useServerFn(saveSheetLayout);
  const resetFn = useServerFn(resetSheetLayout);

  const [editing, setEditing] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);

  const keys = useMemo(
    () =>
      sheets
        .filter((s) => s.department_id && s.level_id && s.semester_id)
        .slice(0, 80)
        .map((s) => ({ department_id: s.department_id, level_id: s.level_id, semester_id: s.semester_id })),
    [sheets],
  );

  const layoutsQuery = useQuery({
    queryKey: ["sheet-layouts", keys],
    queryFn: () => listFn({ data: { keys } }),
    enabled: keys.length > 0,
    staleTime: 60_000,
  });

  const saved = useMemo(() => {
    const m = new Map<string, SheetLayout>();
    for (const row of layoutsQuery.data ?? []) {
      m.set(`${row.department_id}|${row.level_id}|${row.semester_id}`, decodeLayout(row));
    }
    return m;
  }, [layoutsQuery.data]);

  const resolveLayout = (sheet: OfficialSheet): SheetLayout => saved.get(layoutKey(sheet)) ?? DEFAULT_LAYOUT;

  const save = useMutation({
    mutationFn: async ({ sheet, layout }: { sheet: OfficialSheet; layout: SheetLayout }) =>
      saveFn({
        data: {
          department_id: sheet.department_id,
          level_id: sheet.level_id,
          semester_id: sheet.semester_id,
          ...encodeLayout(layout),
        },
      }),
    onSuccess: () => {
      toast.success("Column layout saved for this department, level and semester");
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ["sheet-layouts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reset = useMutation({
    mutationFn: async (sheet: OfficialSheet) =>
      resetFn({
        data: {
          department_id: sheet.department_id,
          level_id: sheet.level_id,
          semester_id: sheet.semester_id,
        },
      }),
    onSuccess: () => {
      toast.success("Layout reset to the default column order");
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ["sheet-layouts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function download(format: "pdf" | "docx") {
    setExporting(format);
    try {
      const count = await downloadOfficialSheets(sheets, resolveLayout, format);
      toast.success(
        count === 1
          ? `Official sheet downloaded as ${format.toUpperCase()}`
          : `${count} official sheets downloaded as a zip of ${format.toUpperCase()} files`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(null);
    }
  }

  if (sheets.length === 0) {
    return (
      <Card>
        <CardContent className="p-10 text-center text-sm text-muted-foreground">
          No result records match these filters.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Official college sheet layout — {sheets.length} sheet{sheets.length === 1 ? "" : "s"} in view. Course
          columns come from the uploaded sheet itself; scores are shown exactly as recorded.
        </p>
        <div className="flex flex-wrap gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" disabled={exporting !== null}>
                {exporting ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <Download className="mr-2 size-4" />
                )}
                Download sheet
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Official layout</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => void download("pdf")}>
                <FileText className="mr-2 size-4" /> PDF (A4 landscape)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void download("docx")}>
                <FileText className="mr-2 size-4" /> Word .docx
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="sm" onClick={() => printOfficialSheets(sheets, resolveLayout)}>
            <Printer className="mr-2 size-4" /> Print official sheet
          </Button>
        </div>
      </div>

      {sheets.map((sheet) => {
        const layout = resolveLayout(sheet);
        const courses = orderedCourses(sheet, layout);
        const editable = canManageColumns && Boolean(sheet.department_id && sheet.level_id && sheet.semester_id);
        return (
          <Card key={sheet.key} className="overflow-hidden">
            <div className="border-b bg-muted/40 px-4 py-3">
              <div className="flex flex-col items-center gap-1">
                <img src={akceLogo.url} alt="Aminu Kano College of Education crest" className="h-14 w-14 object-contain" />
                <div className="text-center font-serif text-sm font-bold uppercase tracking-wide text-primary">
                  Aminu Kano College of Education
                </div>
                <div className="text-center text-xs text-muted-foreground">
                  In affiliation with Federal University Dutsin-Ma · Office of the Examinations Officer
                </div>
                <div className="text-center text-[11px] font-semibold uppercase tracking-widest">
                  Official Semester Result Sheet
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                <Badge variant="outline">Department: {sheet.department_name}</Badge>
                {sheet.programme_name ? <Badge variant="outline">{sheet.programme_name}</Badge> : null}
                <Badge variant="outline">{sheet.level_name}</Badge>
                <Badge variant="outline">{sheet.session_name}</Badge>
                <Badge variant="outline">{sheet.semester_label}</Badge>
                <Badge variant="secondary">{sheet.students.length} students</Badge>
                {saved.has(layoutKey(sheet)) ? <Badge variant="secondary">Custom columns</Badge> : null}
                {editable ? (
                  <Button variant="outline" size="sm" className="h-6 px-2 text-xs" onClick={() => setEditing(sheet.key)}>
                    <SlidersHorizontal className="mr-1.5 size-3" /> Columns
                  </Button>
                ) : null}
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

            <div className="grid gap-4 border-t px-4 py-4 text-xs text-muted-foreground sm:grid-cols-4">
              {["Examination Officer", "Head of Department", "Dean / Provost", "Registrar"].map((role) => (
                <div key={role}>
                  <div className="h-8 border-b border-dashed" />
                  <div className="mt-1">{role} — sign &amp; date</div>
                </div>
              ))}
            </div>

            {editable ? (
              <ColumnEditor
                sheet={sheet}
                layout={layout}
                open={editing === sheet.key}
                onOpenChange={(open) => setEditing(open ? sheet.key : null)}
                onSave={(next) => save.mutate({ sheet, layout: next })}
                onReset={() => reset.mutate(sheet)}
                saving={save.isPending || reset.isPending}
              />
            ) : null}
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
  resolveLayout: (sheet: OfficialSheet) => SheetLayout,
) {
  const win = window.open("", "_blank", "width=1200,height=800");
  if (!win) return;

  const logoSrc = akceLogo.url.startsWith("http")
    ? akceLogo.url
    : `${window.location.origin}${akceLogo.url}`;

  const body = sheets
    .map((sheet) => {
      const layout = resolveLayout(sheet);
      const courses: SheetCourse[] = orderedCourses(sheet, layout);
      const span = layout.components.length;
      return `
      <section>
        <div class="crest"><img src="${esc(logoSrc)}" alt="AKCOE"></div>
        <h1>Aminu Kano College of Education</h1>
        <div class="sub">In affiliation with Federal University Dutsin-Ma — Office of the Examinations Officer</div>
        <div class="doc">Official Semester Result Sheet</div>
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
          <div><span></span>Registrar</div>
        </div>
      </section>`;
    })
    .join("");

  win.document.write(`<!doctype html><html><head><meta charset="utf-8">
  <title>AKCOE — Official Result Sheet (${sheets.map((s) => esc(sheetScopeLabel(s))).join("; ")})</title>
  <style>
    @page{size:A4 landscape;margin:8mm;}
    body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:10px;}
    section{page-break-after:always;}
    section:last-child{page-break-after:auto;}
    .crest{text-align:center;margin-bottom:2px;}
    .crest img{height:46px;width:46px;object-fit:contain;}
    h1{font-family:Georgia,serif;font-size:15px;text-align:center;margin:0;text-transform:uppercase;}
    .sub{text-align:center;font-size:10px;color:#555;}
    .doc{text-align:center;font-size:10px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;margin:3px 0 5px;}
    .meta{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;font-size:10px;margin-bottom:6px;}
    table{border-collapse:collapse;width:100%;font-size:9px;}
    thead{display:table-header-group;}
    tr{page-break-inside:avoid;}
    th,td{border:1px solid #999;padding:2px 3px;}
    th{background:#eef1f5;text-align:center;}
    td{text-align:left;}
    td.c,th.c{text-align:center;}
    .cu{font-weight:normal;color:#555;}
    .mono{font-family:'Courier New',monospace;white-space:nowrap;}
    .b{font-weight:bold;}
    .signs{display:flex;gap:18px;margin-top:22px;font-size:10px;}
    .signs div{flex:1;}
    .signs span{display:block;border-bottom:1px dashed #333;height:22px;margin-bottom:3px;}
  </style></head><body>${body}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 600);
}
