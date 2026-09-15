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
  CURRENT_COLUMNS,
  CUMULATIVE_COLUMNS,
  DEFAULT_LAYOUT,
  PREVIOUS_COLUMNS,
  buildOfficialSheets,
  courseCellValue,
  decodeLayout,
  encodeLayout,
  orderedCourses,
  sheetScopeLabel,
  summaryValues,
  type OfficialSheet,
  type SheetCourse,
  type SheetLayout,
} from "@/lib/official-sheet";
import { listSheetLayouts, resetSheetLayout, saveSheetLayout } from "@/lib/sheet-layout.functions";
import { downloadOfficialSheets } from "@/lib/official-export";
import { ColumnEditor } from "@/components/portal/ColumnEditor";
import { getResultSheetBranding } from "@/lib/doc-branding";

export { buildOfficialSheets };
export type { OfficialSheet };

/**
 * Heading wording comes from the editable result-sheet layout (Document
 * Layouts page); these fall back to the college defaults.
 */
const heading = () => getResultSheetBranding();

const layoutKey = (sheet: OfficialSheet) =>
  `${sheet.department_id}|${sheet.level_id}|${sheet.semester_id}`;

const blankRule = (value: string | null | undefined) => (value && value !== "—" ? value : "");

export function OfficialResultSheetGroup({
  rows,
  historyRows,
  canManageColumns,
}: {
  rows: ArchiveRow[];
  /** Every row the viewer can see, used for the PREVIOUS block. */
  historyRows?: ArchiveRow[];
  canManageColumns: boolean;
}) {
  const sheets = useMemo(() => buildOfficialSheets(rows, historyRows), [rows, historyRows]);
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
          Official examination result sheet — {sheets.length} sheet{sheets.length === 1 ? "" : "s"} in view. Course
          columns come from the stored results themselves; scores print exactly as recorded.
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
                {heading().show_crest ? (
                  <img src={akceLogo.url} alt="College crest" className="h-14 w-14 object-contain" />
                ) : null}
                <div className="text-center font-serif text-sm font-bold uppercase tracking-wide text-primary">
                  {heading().awarding_body}
                </div>
                <div className="text-center text-[11px] text-muted-foreground">{heading().awarding_address}</div>
                <div className="text-center text-[11px] font-semibold uppercase tracking-widest">
                  {heading().sheet_title}
                </div>
              </div>

              <dl className="mx-auto mt-3 max-w-4xl space-y-1 text-xs">
                <Field label="Institution" value={heading().institution} />
                <Field label="Department" value={blankRule(sheet.department_name)} />
                <Field label="Programme of Study" value={blankRule(sheet.programme_name)} />
                <div className="grid gap-1 sm:grid-cols-3">
                  <Field label="Session" value={blankRule(sheet.session_name)} />
                  <Field label="Level" value={blankRule(sheet.level_name)} />
                  <Field label="Semester" value={blankRule(sheet.semester_label)} />
                </div>
              </dl>

              <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                <Badge variant="secondary">{sheet.students.length} students</Badge>
                <Badge variant="outline">{courses.length} courses</Badge>
                {saved.has(layoutKey(sheet)) ? <Badge variant="secondary">Custom columns</Badge> : null}
                {editable ? (
                  <Button variant="outline" size="sm" className="h-6 px-2 text-xs" onClick={() => setEditing(sheet.key)}>
                    <SlidersHorizontal className="mr-1.5 size-3" /> Columns
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-max min-w-full border-collapse text-xs">
                <thead>
                  {/* Row 1 — group names above their sub-columns */}
                  <tr className="bg-muted/60">
                    <th rowSpan={3} className="border px-2 py-1 text-center align-middle">S/N</th>
                    <th rowSpan={3} className="border px-2 py-1 text-left align-middle">
                      NAME &amp; MATRIC NUMBER
                    </th>
                    <th colSpan={2} className="border px-2 py-1 text-center">CREDIT</th>
                    <th colSpan={Math.max(1, courses.length)} className="border px-2 py-1 text-center">
                      SEMESTER COURSES
                    </th>
                    <th colSpan={4} className="border px-2 py-1 text-center">CURRENT</th>
                    <th colSpan={4} className="border px-2 py-1 text-center">PREVIOUS</th>
                    <th colSpan={4} className="border px-2 py-1 text-center">CUMULATIVE</th>
                    <th rowSpan={3} className="border px-2 py-1 text-center align-middle">REMARK</th>
                  </tr>
                  {/* Row 2 — sub-column names / course codes */}
                  <tr className="bg-muted/40">
                    <th className="border px-2 py-1 text-center">MAX STD</th>
                    <th className="border px-2 py-1 text-center">OPEN</th>
                    {courses.length === 0 ? (
                      <th className="border px-2 py-1 text-center">—</th>
                    ) : (
                      courses.map((c) => (
                        <th key={c.key} className="border px-2 py-1 text-center whitespace-nowrap" title={c.title}>
                          {c.code}
                        </th>
                      ))
                    )}
                    {CURRENT_COLUMNS.map((c) => (
                      <th key={`cur-${c}`} className="border px-2 py-1 text-center">{c}</th>
                    ))}
                    {PREVIOUS_COLUMNS.map((c) => (
                      <th key={`prev-${c}`} className="border px-2 py-1 text-center">{c}</th>
                    ))}
                    {CUMULATIVE_COLUMNS.map((c) => (
                      <th key={`cum-${c}`} className="border px-2 py-1 text-center">{c}</th>
                    ))}
                  </tr>
                  {/* Row 3 — (CU) credit units under each course */}
                  <tr className="bg-muted/20">
                    <th className="border px-2 py-0.5 text-center text-[10px] font-normal text-muted-foreground">
                      {layout.maxStd ?? ""}
                    </th>
                    <th className="border px-2 py-0.5 text-center text-[10px] font-normal text-muted-foreground">
                      {layout.open ?? ""}
                    </th>
                    {courses.length === 0 ? (
                      <th className="border px-2 py-0.5" />
                    ) : (
                      courses.map((c) => (
                        <th
                          key={`${c.key}-cu`}
                          className="border px-2 py-0.5 text-center text-[10px] font-normal text-muted-foreground"
                        >
                          ({c.units || "CU"})
                        </th>
                      ))
                    )}
                    {Array.from({ length: 12 }, (_, i) => (
                      <th key={`blank-${i}`} className="border px-2 py-0.5" />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sheet.students.map((s, i) => (
                    <tr key={s.key} className="odd:bg-background even:bg-muted/10">
                      <td className="border px-2 py-1 text-center tabular-nums">{i + 1}</td>
                      <td className="border px-2 py-1 whitespace-nowrap">
                        <div className="uppercase">{s.student_name}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{s.matric_number}</div>
                      </td>
                      <td className="border px-2 py-1 text-center">{layout.maxStd ?? ""}</td>
                      <td className="border px-2 py-1 text-center">{layout.open ?? ""}</td>
                      {courses.length === 0 ? (
                        <td className="border px-2 py-1" />
                      ) : (
                        courses.map((c) => (
                          <td key={c.key} className="border px-2 py-1 text-center tabular-nums">
                            {courseCellValue(s.byCourse.get(c.key))}
                          </td>
                        ))
                      )}
                      {summaryValues(s).map((v, k) => (
                        <td
                          key={`sum-${k}`}
                          className={`border px-2 py-1 text-center tabular-nums ${(k + 1) % 4 === 0 ? "font-semibold" : ""}`}
                        >
                          {v}
                        </td>
                      ))}
                      <td className="border px-2 py-1 text-center whitespace-nowrap">{s.remark}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 border-t px-4 py-4 text-xs text-muted-foreground sm:grid-cols-5">
              {["Examination Officer", "Head of Department", "Dean of School", "Registrar", "Provost"].map((role) => (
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

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-baseline gap-2">
      <dt className="whitespace-nowrap font-semibold uppercase">{label}:</dt>
      <dd className="min-w-0 flex-1 truncate border-b border-dotted border-foreground/40">{value}</dd>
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
      const courseSpan = Math.max(1, courses.length);
      const maxStd = layout.maxStd ?? "";
      const open = layout.open ?? "";
      return `
      <section>
        ${heading().show_crest ? `<div class="crest"><img src="${esc(logoSrc)}" alt="crest"></div>` : ""}
        <h1>${esc(heading().awarding_body)}</h1>
        <div class="sub">${esc(heading().awarding_address)}</div>
        <div class="doc">${esc(heading().sheet_title)}</div>
        <div class="fields">
          <div><b>INSTITUTION:</b> <u>${esc(heading().institution)}</u></div>
          <div><b>DEPARTMENT:</b> <u>${esc(blankRule(sheet.department_name))}</u></div>
          <div><b>PROGRAMME OF STUDY:</b> <u>${esc(blankRule(sheet.programme_name))}</u></div>
          <div class="triple">
            <span><b>SESSION:</b> <u>${esc(blankRule(sheet.session_name))}</u></span>
            <span><b>LEVEL:</b> <u>${esc(blankRule(sheet.level_name))}</u></span>
            <span><b>SEMESTER:</b> <u>${esc(blankRule(sheet.semester_label))}</u></span>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th rowspan="3">S/N</th>
              <th rowspan="3">NAME &amp; MATRIC NUMBER</th>
              <th colspan="2">CREDIT</th>
              <th colspan="${courseSpan}">SEMESTER COURSES</th>
              <th colspan="4">CURRENT</th>
              <th colspan="4">PREVIOUS</th>
              <th colspan="4">CUMULATIVE</th>
              <th rowspan="3">REMARK</th>
            </tr>
            <tr>
              <th>MAX STD</th><th>OPEN</th>
              ${courses.length ? courses.map((c) => `<th>${esc(c.code)}</th>`).join("") : "<th>&mdash;</th>"}
              ${CURRENT_COLUMNS.map((c) => `<th>${c}</th>`).join("")}
              ${PREVIOUS_COLUMNS.map((c) => `<th>${c}</th>`).join("")}
              ${CUMULATIVE_COLUMNS.map((c) => `<th>${c}</th>`).join("")}
            </tr>
            <tr>
              <th class="cu">${esc(maxStd)}</th><th class="cu">${esc(open)}</th>
              ${courses.length ? courses.map((c) => `<th class="cu">(${esc(c.units || "CU")})</th>`).join("") : "<th></th>"}
              ${Array.from({ length: 12 }, () => "<th></th>").join("")}
            </tr>
          </thead>
          <tbody>
            ${sheet.students
              .map(
                (s, i) => `<tr>
                  <td class="c">${i + 1}</td>
                  <td><div class="nm">${esc(s.student_name)}</div><div class="mono">${esc(s.matric_number)}</div></td>
                  <td class="c">${esc(maxStd)}</td><td class="c">${esc(open)}</td>
                  ${
                    courses.length
                      ? courses.map((c) => `<td class="c">${esc(courseCellValue(s.byCourse.get(c.key)))}</td>`).join("")
                      : "<td></td>"
                  }
                  ${summaryValues(s).map((v) => `<td class="c">${esc(v)}</td>`).join("")}
                  <td class="c">${esc(s.remark)}</td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>
        <div class="signs">
          <div><span></span>Examination Officer</div>
          <div><span></span>Head of Department</div>
          <div><span></span>Dean of School</div>
          <div><span></span>Registrar</div>
          <div><span></span>Provost</div>
        </div>
      </section>`;
    })
    .join("");

  win.document.write(`<!doctype html><html><head><meta charset="utf-8">
  <title>Examination Result Sheet (${sheets.map((s) => esc(sheetScopeLabel(s))).join("; ")})</title>
  <style>
    @page{size:A4 landscape;margin:8mm;}
    body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:10px;}
    section{page-break-after:always;}
    section:last-child{page-break-after:auto;}
    .crest{text-align:center;margin-bottom:2px;}
    .crest img{height:46px;width:46px;object-fit:contain;}
    h1{font-family:Georgia,serif;font-size:15px;text-align:center;margin:0;text-transform:uppercase;}
    .sub{text-align:center;font-size:10px;color:#555;}
    .doc{text-align:center;font-size:10px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;margin:3px 0 6px;}
    .fields{font-size:10px;margin-bottom:6px;}
    .fields div{margin-bottom:2px;}
    .fields u{text-decoration:none;border-bottom:1px dotted #333;padding:0 40px 0 2px;}
    .triple{display:flex;gap:24px;}
    table{border-collapse:collapse;width:100%;font-size:9px;table-layout:auto;}
    thead{display:table-header-group;}
    tr{page-break-inside:avoid;}
    th,td{border:1px solid #333;padding:2px 3px;}
    th{background:#eef1f5;text-align:center;}
    td{text-align:left;}
    td.c,th.c{text-align:center;}
    .cu{font-weight:normal;color:#555;}
    .nm{text-transform:uppercase;}
    .mono{font-family:'Courier New',monospace;font-size:8px;color:#444;white-space:nowrap;}
    .signs{display:flex;gap:14px;margin-top:22px;font-size:10px;}
    .signs div{flex:1;}
    .signs span{display:block;border-bottom:1px dashed #333;height:22px;margin-bottom:3px;}
  </style></head><body>${body}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 600);
}
