import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getImportContext,
  runBulkResultImport,
  validateImportRows,
  resolveStudentsForRecompute,
  recomputeGpaBatch,
  type ImportReport,
  type ImportRow,
  type ValidationReport,
} from "@/lib/bulk-results.functions";
import { PageHeader } from "@/components/portal/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toCsv, downloadCsv } from "@/lib/csv";
import {
  readTabularFile,
  looksLikeMatrix,
  parseMatrixTable,
  looksLikeOfficialSheet,
  parseOfficialSheetTable,
  type MatrixRow,
} from "@/lib/sheet-import";

import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Info, Loader2, Play, RefreshCw, Upload } from "lucide-react";

export const Route = createFileRoute("/_authenticated/bulk-results")({
  head: () => ({
    meta: [
      { title: "Bulk Result Upload — AKCOE Portal" },
      { name: "description", content: "Import a department score sheet into the results archive in bulk." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BulkResultsPage,
});

const TEMPLATE_HEADER = [
  "matric_number", "course_code", "course_title", "credit_units",
  "category", "contact_no", "score", "ca", "ca1", "ca2", "ca3", "ca4", "exam", "status_code",
];

/**
 * Turns one parsed sheet cell set into an import row. A sheet giving only a
 * total keeps that figure whole — it is never split into a CA that would
 * breach the 40-mark cap.
 */
function toImportRow(r: MatrixRow): ImportRow {
  const base = {
    matric_number: r.matric_number,
    course_code: r.course_code,
    credit_units: r.credit_units,
    contact_no: r.contact_no,
    status_code: r.status_code,
  };
  if (r.ca === null && r.exam === null && r.total !== null) return { ...base, score: r.total };
  return { ...base, ca: r.ca, ca1: r.ca1, ca2: r.ca2, ca3: r.ca3, ca4: r.ca4, exam: r.exam };
}

/** One detected course column, as shown on the confirm-mapping panel. */
type CourseMapping = {
  detected: string;
  code: string;
  units: number | null;
  include: boolean;
};

/** What the reader found in the uploaded file. */
type SheetSummary = {
  layout: string;
  students: number;
  courses: number;
  contact: number | null;
  info: Record<string, string>;
  skipped: number;
};

function BulkResultsPage() {
  const ctxFn = useServerFn(getImportContext);
  const runFn = useServerFn(runBulkResultImport);
  const validateFn = useServerFn(validateImportRows);
  const resolveFn = useServerFn(resolveStudentsForRecompute);
  const recomputeFn = useServerFn(recomputeGpaBatch);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: ctx } = useQuery({ queryKey: ["bulk-import", "context"], queryFn: () => ctxFn() });

  const [sessionName, setSessionName] = useState("");
  const [publish, setPublish] = useState(true);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportReport | null>(null);
  const [committed, setCommitted] = useState<ImportReport | null>(null);
  const [validation, setValidation] = useState<ValidationReport | null>(null);
  const [recompute, setRecompute] = useState<{ done: number; total: number; running: boolean } | null>(null);
  const [sourceRows, setSourceRows] = useState<MatrixRow[]>([]);
  const [mapping, setMapping] = useState<CourseMapping[]>([]);
  const [sheetSummary, setSheetSummary] = useState<SheetSummary | null>(null);
  const [readNotes, setReadNotes] = useState<string[]>([]);


  const dryRun = useMutation({
    mutationFn: () => runFn({ data: { session_name: sessionName, publish, dry_run: true, rows } }),
    onSuccess: (r) => { setPreview(r); setCommitted(null); toast.success("Preview complete — nothing saved yet"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const commit = useMutation({
    mutationFn: () =>
      runFn({ data: { session_name: sessionName, publish, dry_run: false, file_name: fileName, rows } }),
    onSuccess: (r) => {
      setCommitted(r);
      toast.success(`Imported ${r.results_created + r.results_updated} results`);
      void runRecompute();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const validate = useMutation({
    mutationFn: () => validateFn({ data: { rows } }),
    onSuccess: (r) => { setValidation(r); toast.success("Validation report ready"); },
    onError: (e: Error) => toast.error(e.message),
  });

  /** Chunked GPA/CGPA recalculation for every student touched by the upload. */
  async function runRecompute() {
    try {
      const matrics = Array.from(new Set(rows.map((r) => r.matric_number)));
      const { ids } = await resolveFn({ data: { matric_numbers: matrics } });
      if (ids.length === 0) return;
      setRecompute({ done: 0, total: ids.length, running: true });
      for (let i = 0; i < ids.length; i += 40) {
        const batch = ids.slice(i, i + 40);
        await recomputeFn({ data: { student_ids: batch } });
        setRecompute({ done: Math.min(i + batch.length, ids.length), total: ids.length, running: true });
      }
      setRecompute((s) => (s ? { ...s, running: false } : s));
      toast.success(`GPA and CGPA recalculated for ${ids.length.toLocaleString()} students`);
    } catch (e) {
      setRecompute((s) => (s ? { ...s, running: false } : s));
      toast.error((e as Error).message);
    }
  }

  const ready = sessionName.trim().length > 0 && rows.length > 0;

  /** Re-applies the confirmed course mapping to the rows read from the sheet. */
  function applyMapping(source: MatrixRow[], map: CourseMapping[]) {
    const by = new Map(map.map((m) => [m.detected, m]));
    const out: ImportRow[] = [];
    for (const r of source) {
      const m = by.get(r.course_code);
      if (m && !m.include) continue;
      out.push(
        toImportRow({
          ...r,
          course_code: (m?.code ?? r.course_code).trim().toUpperCase(),
          credit_units: m?.units ?? r.credit_units,
        }),
      );
    }
    setRows(out);
  }

  function updateMapping(detected: string, patch: Partial<CourseMapping>) {
    const next = mapping.map((m) => (m.detected === detected ? { ...m, ...patch } : m));
    setMapping(next);
    applyMapping(sourceRows, next);
  }

  async function handleFile(file: File) {
    setFileName(file.name);
    setReadNotes(["Reading the file…"]);
    try {
      const tables = await readTabularFile(file);

      if (tables.length === 0) {
        toast.error("No table found in that file");
        return;
      }
      const all: ImportRow[] = [];
      const source: MatrixRow[] = [];
      const errs: string[] = [];
      const warns: string[] = [];
      const notes: string[] = [];
      let map: CourseMapping[] = [];
      let sheet: SheetSummary | null = null;

      for (const t of tables) {
        const tag = (m: string) => (tables.length > 1 ? `${t.name}: ${m}` : m);
        notes.push(
          tag(`${t.table.length} row${t.table.length === 1 ? "" : "s"} of text read from the file`),
        );

        // Official result-sheet layout: one score cell per course, with a
        // credit-unit row and the current / previous / cumulative blocks. The
        // reader finds the columns wherever they sit on the sheet.
        if (looksLikeOfficialSheet(t.table)) {
          const { rows: parsed, warnings, info } = parseOfficialSheetTable(t.table, t.name);
          warns.push(...warnings.map(tag));
          if (parsed.length === 0) continue;
          source.push(...parsed);
          map = info.courses.map((c) => ({
            detected: c.code, code: c.code, units: c.units, include: true,
          }));
          sheet = {
            layout: "Official grouped result sheet",
            students: info.students,
            courses: info.courses.length,
            contact: info.contact,
            info: info.info,
            skipped: info.skipped.length,
          };
          continue;
        }

        if (looksLikeMatrix(t.table)) {
          // Wide CA / EXAM / TOTAL layout: course codes across the top, one
          // triplet per course. Scores kept verbatim.
          const { rows: parsed, warnings } = parseMatrixTable(t.table, t.name);
          if (parsed.length === 0) continue;
          source.push(...parsed);
          warns.push(...warnings.map(tag));
          sheet = sheet ?? {
            layout: "CA / EXAM / TOTAL sheet",
            students: new Set(parsed.map((p) => p.matric_number)).size,
            courses: new Set(parsed.map((p) => p.course_code)).size,
            contact: parsed[0]?.contact_no ?? null,
            info: {},
            skipped: 0,
          };
          continue;
        }

        const { rows: parsed, errors, warnings } = parseSheet(t.table);
        if (parsed.length === 0 && tables.length > 1) continue; // skip non-score sheets
        all.push(...parsed);
        errs.push(...errors.map(tag));
        warns.push(...warnings.map(tag));
      }

      if (source.length) {
        if (map.length === 0) {
          const codes = new Map<string, number | null>();
          for (const r of source) if (!codes.has(r.course_code)) codes.set(r.course_code, r.credit_units);
          map = [...codes].map(([code, units]) => ({ detected: code, code, units, include: true }));
        }
        for (const r of source) all.push(toImportRow(r));
      }

      setSourceRows(source);
      setMapping(map);
      setSheetSummary(sheet);
      setReadNotes(notes);
      setRows(all);
      setParseErrors(errs);
      setParseWarnings(warns);
      setFileName(file.name);
      setPreview(null);
      setCommitted(null);
      setValidation(null);
      setRecompute(null);

      if (!sessionName.trim() && sheet?.info.session) {
        const found = (ctx?.sessions ?? []).find((s) => s.startsWith(sheet!.info.session!));
        setSessionName(found ?? `${sheet.info.session} Academic Session`);
      }

      if (all.length) {
        toast.success(`${all.length} rows read from ${file.name}`);
        if (warns.length) {
          toast.warning(
            `${warns.length} thing${warns.length === 1 ? "" : "s"} need${warns.length === 1 ? "s" : ""} your attention — see the notice below`,
          );
        }
      } else {
        toast.error(
          "Nothing could be read from that file — see the report below for what was found",
        );
      }
    } catch (e) {
      setReadNotes([(e as Error).message]);
      toast.error((e as Error).message);
    }
  }



  function downloadTemplate() {
    downloadCsv(
      "akcoe-result-upload-template.csv",
      toCsv([
        TEMPLATE_HEADER,
        ["FUDMA/AKCOE/22/SOC/0211", "SOC211", "Introduction to Sociology", 2, "subject_major", 1, 62, "", "", "", "", "", "", "OK"],
        ["FUDMA/AKCOE/22/SOC/0232", "SOC211", "Introduction to Sociology", 2, "subject_major", 1, "", "", 10, 10, 5, 5, 45, "OK"],
      ])
    );
  }


  const sample = useMemo(() => rows.slice(0, 12), [rows]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk Result Upload"
        description="Import a department score sheet in the official sheet layout (PDF, Excel, Word or CSV) for any programme. Always preview first — nothing is written until you commit."
        actions={
          <Button variant="outline" onClick={downloadTemplate}>
            <Download className="mr-2 size-4" /> CSV template
          </Button>
        }
      />

      <Alert>
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>How matching works</AlertTitle>
        <AlertDescription className="text-sm">
          Students are matched by <strong>matric number</strong> — the student record must already exist.
          Courses are matched by <strong>course code</strong> within that student's department and created
          automatically if new. Sheets in the official layout (course codes across the top with a (CU) row
          and one score per course) and older CA / EXAM / TOTAL sheets are both read directly, from a PDF,
          Excel, Word or CSV copy, and every score is stored exactly as written —
          nothing is scaled, split or rounded. You may also supply <code>ca1</code>–<code>ca4</code>
          components, a single <code>ca</code> total, an <code>exam</code> score, <code>contact_no</code>
          for the contact/semester and <code>status_code</code> for OK / ABS / INC / WH.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif">1 · Session and file</CardTitle>
          <CardDescription>
            {ctx ? `${ctx.studentCount.toLocaleString()} student records available for matching` : "Loading…"}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="session">Academic session</Label>
            <Input
              id="session"
              list="known-sessions"
              placeholder="e.g. 2024/2025 Academic Session"
              value={sessionName}
              onChange={(e) => setSessionName(e.target.value)}
            />
            <datalist id="known-sessions">
              {(ctx?.sessions ?? []).map((s) => <option key={s} value={s} />)}
            </datalist>
            <p className="text-xs text-muted-foreground">
              Existing sessions are reused; a new name creates an archived session.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Score sheet (PDF, Excel, Word or CSV)</Label>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.csv,.xlsx,.xls,.xlsm,.docx,application/pdf,text/csv"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.target.value = ""; }}
            />
            <Button variant="outline" className="w-full" onClick={() => fileRef.current?.click()}>
              <Upload className="mr-2 size-4" />
              {fileName ?? "Choose .pdf, .xlsx, .docx or .csv file"}
            </Button>
            <p className="text-xs text-muted-foreground">
              PDFs are read page by page from the printed sheet (a scanned sheet has no readable text —
              use the Excel or Word version). Excel workbooks: every sheet that looks like a score sheet is
              read. Word files: data is read from the document's tables.
            </p>

            {rows.length > 0 ? (
              <p className="text-xs text-muted-foreground">{rows.length.toLocaleString()} rows ready</p>
            ) : null}
          </div>

          <div className="flex items-center justify-between rounded-md border p-3 sm:col-span-2">
            <div>
              <div className="text-sm font-medium">Publish immediately</div>
              <p className="text-xs text-muted-foreground">
                On: historical records go straight to Published and recompute CGPA. Off: rows land as Draft
                and follow the normal HOD → Dean → Registry approval route.
              </p>
            </div>
            <Switch checked={publish} onCheckedChange={setPublish} />
          </div>
        </CardContent>
      </Card>

      {fileName && (sheetSummary || readNotes.length > 0) ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-serif">What was read from {fileName}</CardTitle>
            <CardDescription>
              {sheetSummary
                ? `${sheetSummary.layout} · ${sheetSummary.students.toLocaleString()} students · ${sheetSummary.courses} course columns${sheetSummary.contact ? ` · contact/semester ${sheetSummary.contact}` : ""}`
                : "The reader could not recognise a result table in this file."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {sheetSummary && Object.keys(sheetSummary.info).length > 0 ? (
              <div className="grid gap-2 text-sm sm:grid-cols-3">
                {Object.entries(sheetSummary.info).map(([k, v]) => (
                  <div key={k} className="rounded-md border p-2">
                    <div className="text-xs uppercase text-muted-foreground">{k}</div>
                    <div className="font-medium">{v}</div>
                  </div>
                ))}
              </div>
            ) : null}

            {mapping.length > 0 ? (
              <div className="space-y-2">
                <div className="text-sm font-medium">
                  Confirm the course columns before previewing
                </div>
                <p className="text-xs text-muted-foreground">
                  Correct a course code or its credit units here, or untick a column to leave it out.
                  Marks are imported exactly as printed.
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {mapping.map((m) => (
                    <div key={m.detected} className="flex items-center gap-2 rounded-md border p-2">
                      <Switch
                        checked={m.include}
                        onCheckedChange={(v) => updateMapping(m.detected, { include: v })}
                      />
                      <Input
                        className="h-8"
                        value={m.code}
                        onChange={(e) => updateMapping(m.detected, { code: e.target.value })}
                      />
                      <Input
                        className="h-8 w-16"
                        inputMode="numeric"
                        placeholder="CU"
                        value={m.units ?? ""}
                        onChange={(e) =>
                          updateMapping(m.detected, {
                            units: e.target.value === "" ? null : Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {readNotes.length > 0 ? (
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                {readNotes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      ) : null}


      {parseErrors.length > 0 ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{parseErrors.length} rows skipped while reading the file</AlertTitle>
          <AlertDescription className="max-h-40 overflow-y-auto text-xs">
            {parseErrors.slice(0, 25).map((e, i) => <div key={i}>{e}</div>)}
          </AlertDescription>
        </Alert>
      ) : null}

      {parseWarnings.length > 0 ? (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Missing information — rows will still be imported</AlertTitle>
          <AlertDescription className="space-y-1 text-xs">
            <ul className="list-disc space-y-1 pl-4">
              {parseWarnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
            <p className="pt-1 text-muted-foreground">
              Anything left blank can be corrected later from the Results Archive without re-uploading.
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      {sample.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Preview of file contents</CardTitle>
            <CardDescription>First {sample.length} of {rows.length.toLocaleString()} rows</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Matric no</TableHead>
                  <TableHead>Course</TableHead>
                  <TableHead className="text-right">CU</TableHead>
                  <TableHead className="text-right">Contact</TableHead>
                  <TableHead className="text-right">Score</TableHead>
                  <TableHead className="text-right">CA</TableHead>
                  <TableHead className="text-right">Exam</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sample.map((r, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-mono text-xs">{r.matric_number}</TableCell>
                    <TableCell>{r.course_code}</TableCell>
                    <TableCell className="text-right">{r.credit_units ?? "—"}</TableCell>
                    <TableCell className="text-right">{r.contact_no ?? 1}</TableCell>
                    <TableCell className="text-right">{r.score ?? "—"}</TableCell>
                    <TableCell className="text-right">{r.ca ?? "—"}</TableCell>
                    <TableCell className="text-right">{r.exam ?? "—"}</TableCell>
                    <TableCell>{r.status_code ?? "OK"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="font-serif">2 · Validate, preview, then commit</CardTitle>
          <CardDescription>
            The validation report shows mapping issues, missing fields, duplicates and row counts by
            department, programme and level. Nothing is saved until you commit.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => validate.mutate()} disabled={rows.length === 0 || validate.isPending}>
            {validate.isPending ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Info className="mr-2 size-4" />}
            Validation report
          </Button>
          <Button onClick={() => dryRun.mutate()} disabled={!ready || dryRun.isPending}>
            {dryRun.isPending ? <Loader2 className="mr-2 size-4 animate-spin" /> : <FileSpreadsheet className="mr-2 size-4" />}
            Preview import
          </Button>
          <Button
            variant="default"
            onClick={() => commit.mutate()}
            disabled={!ready || !preview || commit.isPending}
          >
            {commit.isPending ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Play className="mr-2 size-4" />}
            Commit import
          </Button>
          <Button
            variant="ghost"
            onClick={() => void runRecompute()}
            disabled={rows.length === 0 || Boolean(recompute?.running)}
          >
            <RefreshCw className={`mr-2 size-4 ${recompute?.running ? "animate-spin" : ""}`} />
            Recalculate GPA / CGPA
          </Button>
        </CardContent>
      </Card>

      {recompute ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {recompute.running ? "Recalculating GPA and CGPA…" : "GPA and CGPA up to date"}
            </CardTitle>
            <CardDescription>
              {recompute.done.toLocaleString()} of {recompute.total.toLocaleString()} students processed
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Progress value={recompute.total ? (recompute.done / recompute.total) * 100 : 0} />
          </CardContent>
        </Card>
      ) : null}

      {validation ? <ValidationCard report={validation} /> : null}
      {preview && !committed ? <Report title="Preview (nothing saved)" report={preview} /> : null}
      {committed ? <Report title="Import complete" report={committed} done /> : null}
    </div>
  );
}

function ValidationCard({ report }: { report: ValidationReport }) {
  const group = (title: string, rows: { name: string; students: number; rows: number }[]) => (
    <div className="space-y-2">
      <div className="text-sm font-medium">{title}</div>
      <div className="overflow-hidden rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{title}</TableHead>
              <TableHead className="text-right">Students</TableHead>
              <TableHead className="text-right">Rows</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, 25).map((r) => (
              <TableRow key={r.name}>
                <TableCell>{r.name}</TableCell>
                <TableCell className="text-right">{r.students.toLocaleString()}</TableCell>
                <TableCell className="text-right">{r.rows.toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Info className="size-4" /> Import validation report
        </CardTitle>
        <CardDescription>Review this before committing — nothing here changes any record.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{report.total_rows.toLocaleString()} rows</Badge>
          <Badge variant="outline">{report.matched_rows.toLocaleString()} matched to a student</Badge>
          <Badge variant={report.unmatched_rows ? "destructive" : "outline"}>
            {report.unmatched_rows.toLocaleString()} unmatched
          </Badge>
          <Badge variant="outline">{report.students_matched.toLocaleString()} distinct students</Badge>
          <Badge variant={report.duplicate_rows.length ? "destructive" : "outline"}>
            {report.duplicate_rows.length} duplicate entries
          </Badge>
        </div>

        {report.missing_fields.length ? (
          <div className="flex flex-wrap gap-2">
            {report.missing_fields.map((f) => (
              <Badge key={f.field} variant="secondary">
                {f.field.replace(/_/g, " ")}: {f.rows.toLocaleString()} rows blank
              </Badge>
            ))}
          </div>
        ) : null}

        {report.unknown_matrics.length ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>{report.unknown_matrics.length} matric numbers have no student record</AlertTitle>
            <AlertDescription className="max-h-32 overflow-y-auto font-mono text-xs">
              {report.unknown_matrics.join(", ")}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-3">
          {group("Department", report.by_department)}
          {group("Programme", report.by_programme)}
          {group("Level", report.by_level)}
        </div>

        {report.courses.some((c) => !c.known) ? (
          <Alert>
            <Info className="h-4 w-4" />
            <AlertTitle>New courses will be created</AlertTitle>
            <AlertDescription className="text-xs">
              {report.courses.filter((c) => !c.known).map((c) => `${c.code} (${c.rows})`).join(", ")}
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}


function Report({ title, report, done }: { title: string; report: ImportReport; done?: boolean }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          {done ? <CheckCircle2 className="size-4 text-primary" /> : <FileSpreadsheet className="size-4" />}
          {title}
        </CardTitle>
        <CardDescription>{report.session_name}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{report.rows_read.toLocaleString()} rows read</Badge>
          <Badge variant="outline">{report.results_created.toLocaleString()} results {done ? "created" : "to create"}</Badge>
          <Badge variant="outline">{report.results_updated.toLocaleString()} updated</Badge>
          <Badge variant="outline">{report.courses_created} courses</Badge>
          <Badge variant="outline">{report.offerings_created} offerings</Badge>
          <Badge variant="outline">{report.registrations_created} enrolments</Badge>
          <Badge variant={report.errors.length ? "destructive" : "outline"}>
            {report.errors.length} problem rows
          </Badge>
        </div>

        {report.errors.length > 0 ? (
          <div className="max-h-72 overflow-y-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">Row</TableHead>
                  <TableHead>Matric no</TableHead>
                  <TableHead>Problem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.errors.map((e, i) => (
                  <TableRow key={i}>
                    <TableCell>{e.row}</TableCell>
                    <TableCell className="font-mono text-xs">{e.matric_number ?? "—"}</TableCell>
                    <TableCell className="text-sm">{e.reason}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ---------- sheet parsing (CSV / Excel / Word tables) ---------- */

/**
 * Tolerant score-sheet parser.
 *
 * Only matric number and course code are strictly required — every other
 * column is optional. Anything missing is reported back as a *warning* so the
 * operator is notified, but the rows still import (missing scores land as INC
 * so nothing is silently graded zero).
 */
export function parseSheet(input: string[][]): {
  rows: ImportRow[];
  errors: string[];
  warnings: string[];
} {
  const table = input.filter((r) => r.some((c) => (c ?? "").trim() !== ""));
  if (table.length < 2) return { rows: [], errors: ["File has no data rows"], warnings: [] };

  const header = table[0].map((h) => (h ?? "").trim().toLowerCase().replace(/\s+/g, "_"));

  const idx = (...names: string[]) => {
    for (const n of names) { const i = header.indexOf(n); if (i >= 0) return i; }
    return -1;
  };
  const cols = {
    matric: idx("matric_number", "matric_no", "matric", "matricno"),
    code: idx("course_code", "course", "code"),
    title: idx("course_title", "title"),
    units: idx("credit_units", "credit_unit", "cu", "units"),
    category: idx("category"),
    contact: idx("contact_no", "contact", "semester", "semester_no"),
    score: idx("score", "total", "total_score"),
    ca: idx("ca", "ca_score"),
    exam: idx("exam", "exam_score"),
    status: idx("status_code", "status", "remark"),
  };

  const errors: string[] = [];
  const warnings: string[] = [];
  if (cols.matric < 0) errors.push("Missing a matric_number column — rows cannot be matched to students");
  if (cols.code < 0) errors.push("Missing a course_code column — rows cannot be matched to courses");
  if (errors.length) return { rows: [], errors, warnings };

  if (cols.title < 0) warnings.push("No course_title column — existing course titles are kept, new courses use the code as title");
  if (cols.units < 0) warnings.push("No credit_units column — new courses default to 2 credit units");
  if (cols.category < 0) warnings.push("No category column — courses default to the general category");
  if (cols.contact < 0) warnings.push("No contact_no / semester column — every row is treated as contact 1");
  if (cols.score < 0 && (cols.ca < 0 || cols.exam < 0)) {
    warnings.push("No score column and no ca/exam pair — rows without scores import as INC (incomplete)");
  }
  if (cols.status < 0) warnings.push("No status_code column — scored rows default to OK");

  const num = (v: string | undefined) => {
    const s = (v ?? "").trim();
    if (s === "") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };

  const rows: ImportRow[] = [];
  let missingScores = 0;
  let missingUnits = 0;
  for (let i = 1; i < table.length; i++) {
    const r = table[i];
    const matric = (r[cols.matric] ?? "").trim();
    const code = (r[cols.code] ?? "").trim();
    if (!matric && !code) continue;
    if (!matric || !code) { errors.push(`Line ${i + 1}: matric number and course code are both required`); continue; }

    const score = cols.score >= 0 ? num(r[cols.score]) : null;
    const ca = cols.ca >= 0 ? num(r[cols.ca]) : null;
    const exam = cols.exam >= 0 ? num(r[cols.exam]) : null;
    const units = cols.units >= 0 ? num(r[cols.units]) : null;
    let status = cols.status >= 0 ? (r[cols.status] ?? "").trim().toUpperCase() || null : null;

    const hasScore = score !== null || ca !== null || exam !== null;
    if (!hasScore) {
      missingScores++;
      if (!status) status = "INC";
    }
    if (units === null) missingUnits++;

    rows.push({
      matric_number: matric,
      course_code: code,
      course_title: cols.title >= 0 ? (r[cols.title] ?? "").trim() || null : null,
      credit_units: units,
      category: cols.category >= 0 ? (r[cols.category] ?? "").trim() || null : null,
      contact_no: cols.contact >= 0 ? num(r[cols.contact]) : null,
      score,
      ca,
      exam,
      status_code: status,
    });
  }

  if (missingScores) {
    warnings.push(`${missingScores} row${missingScores === 1 ? "" : "s"} have no CA, exam or total score — imported as INC (incomplete) and can be edited later in the Results Archive`);
  }
  if (missingUnits && cols.units >= 0) {
    warnings.push(`${missingUnits} row${missingUnits === 1 ? "" : "s"} have a blank credit_units cell — the existing course value (or 2) is used`);
  }

  return { rows, errors, warnings };
}
