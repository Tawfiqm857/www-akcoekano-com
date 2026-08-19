# Official FUDMA/AKCOE Result Sheet Layout + Tolerant Uploads + Editable Sheet Columns

Three pieces of work, in order: adopt the official result-sheet layout everywhere, make uploads tolerant instead of failing, and let authorised staff restructure a sheet with every change passing through the approval chain.

## 1. Official result-sheet layout (everywhere)

The layout from the uploaded Business Education 200L sheet becomes the single result presentation used by the on-screen results archive, broadsheets, transcripts and the PDF/DOCX exports.

Structure:

```text
        AMINU KANO COLLEGE OF EDUCATION  ·  EXAMINATIONS RESULT SHEET
FACULTY: ...      DEPARTMENT: ...      PROGRAMME: ...
SESSION: ...      SEMESTER: ...        LEVEL: ...

                 |  SEMESTER COURSES        | CARRY OVER  |  CURRENT      | PREVIOUS      | CUMULATIVE
S/N | NAME       | BED211 BED212 GSE201 ... | EDU301 ...  | TCR TCE TGP GPA | TCR TCE TGP GPA | TCR TCE TGP CGPA | REMARKS
    | MATRIC NO  |   2      2      2        |    2        |
    |            | 56 C   44 D   61 B       | 48 D        | 12  12  38  3.17 | ...
```

- The course-code columns are the real codes for that department/level/semester, read from the sheet being viewed — exactly as they appear on the uploaded official sheet. `BED211 BED212 GSE201 …` above is only an illustration of the position; no sample or placeholder codes are ever rendered.
- Course codes always across the top with the credit unit under each code; a course column stays visible even when a cell is blank (ABS/INC/WH shown in place of the score), and the column order follows the official sheet order (semester courses in catalogue order, then carry-overs).
- Score cell shows the total and its grade; CA1–CA4 and Exam are shown in the expanded per-student view and in the detailed export, so no data is lost.
- Courses split into "Semester courses" and "Carry over" groups (a carry-over is a course whose level/semester precedes the sheet's own).
- Current / Previous / Cumulative blocks each carry TCR, TCE, TGP and GPA (CGPA for cumulative), plus a Remarks column (PASS / PROBATION / WITHDRAWN / REFERRED).
- Footer signature lines: Examination Officer, H.O.D., Dean, Registrar, with date fields.
- All figures come from the shared calculator in `src/lib/gpa-calc.ts` — no separate maths in the view or the export.

## 2. Uploads never hard-fail

- A row missing its matric number (or course code) cannot be attached to any student, so it is reported in the validation report and skipped; everything else in the file still imports. The report lists each skipped row with its line number and whatever data it did carry, and is downloadable as CSV for correction.
- Any other missing column no longer blocks the import: blank scores land with status INC, missing credit units fall back to the course record, missing contact/semester defaults to contact 1 — each one surfaced as a warning.
- Rows that import with anything missing are written as **draft** rather than published, regardless of the "publish immediately" switch, so incomplete results are never visible to students. They appear in the Results Archive under a "Needs completion" filter.
- Completing a draft row (filling scores or units) hands it to the normal HOD → Dean → Registry approval route before it publishes.

## 3. Add and remove columns on the Results Archive

Two separate controls on a department/level/semester sheet:

- **Courses (real data).** Add a course column to the sheet — creates the offering plus registrations and blank draft result rows for the listed students — or remove one, which soft-removes the rows for approval rather than deleting outright.
- **Display columns.** Toggle which columns are shown and printed (CA1, CA2, CA3, CA4, CA total, Exam, Total, Grade, Point, GPA blocks, Remarks) and save the choice as the sheet's saved layout so exports match the screen.

Access and approval chain: any signed-in staff member may open the editor for sheets in their own scope (lecturer → own courses, HOD → own department, Dean → own faculty, Examination Officer → own scope, Registry/ICT/Super Admin → college-wide). Every structural change and every score edit is recorded as a **pending change** that must be approved up the chain — Examination Officer/HOD, then Dean, then Registry — before it takes effect on a published sheet. Draft sheets apply changes immediately, since nothing is public yet. All of it is written to the audit log with actor, before/after values and reason.

## Technical notes

- Migration: `sheet_layouts` (scope: department + level + semester, JSON of visible columns and course order) and `sheet_change_requests` (kind: add_course / remove_course / edit_score / remove_result, payload, requested_by, stage, hod/dean/registry approver + timestamps, applied_at) with GRANTs and scoped RLS via `has_any_role` / `eo_covers_offering`.
- Bulk importer (`admin_bulk_import_results`) gains an "incomplete row" path that forces `status = 'draft'` and returns skipped rows in its report; no score is ever altered, scaled or clamped.
- New `src/components/OfficialResultSheet.tsx` renders the layout above; `BroadsheetView`, `TranscriptView` and the archive per-student view render through it, and `src/lib/bulk-export.ts` mirrors the same column model in the jsPDF and docx builders so screen and file output cannot drift.
- New `src/lib/sheet-columns.functions.ts` for layout read/write and change-request submit/approve/apply, all behind `requireSupabaseAuth`.
- Carry-over detection and the Previous/Cumulative blocks are computed from all published results before the sheet's semester, reusing `gpa-calc`.

## Order of work

1. Migration for `sheet_layouts` + `sheet_change_requests`.
2. `OfficialResultSheet` component + shared column model; wire broadsheet, transcript, archive.
3. Match the PDF/DOCX exports to the same layout.
4. Tolerant import + draft-on-incomplete + skipped-row CSV in the validation report.
5. Column editor (courses + display columns) with the scoped approval chain and audit entries.
6. Verify against the uploaded Business Education 200L sheet: same headers, same groupings, same totals.
