# Official Result Sheet Layout + Full Result Import + Tolerant Uploads + Editable Sheet Columns

Four pieces of work: finish importing the results that are still missing, adopt the official result-sheet layout everywhere, make uploads tolerant instead of failing, and let authorised staff restructure a sheet with every change passing through the approval chain.

## 0. No — the database is not fully loaded (checked just now)

- 1,638 student records exist; **1,307 of them have no result row at all**, and only 242 have a CGPA above zero.
- Results exist for two sessions only: 2022/2023 (7,743 rows, 201 students) and 2024/2025 (1,407 rows, 130 students).
- Departments with students and **zero** results: Educational Administration and Planning (469), Computer Science (259), Human Kinetics and Health Education (67), Business Management (39), Sociology (25). English Language has 15 rows, Arabic 99.
- 143 rows sit unpublished (draft/submitted) across 17 students, so they are invisible to those students.
- `gpa_records` holds only 122 rows, so semester GPA history is nearly empty college-wide.
- There is still no Educational Guidance and Counselling department — its 272 students sit under Educational Psychology.
- All 13 source workbooks are still available, so nothing needs re-uploading from your side.

## 1. Load every outstanding workbook — about 41,000 new results

I re-parsed all 15 workbooks directly (score matrices only, counting a result wherever a TOTAL cell is filled):

| Workbook | Score sheets | Students | Results |
| --- | --- | --- | --- |
| EGC complete 2024/2025 | 6 | 275 | 11,178 |
| Computer Science level 3, 1st + 2nd | 5 | 253 | 9,485 |
| Arabic complete 2024/2025 | 5 | 100 | 7,069 |
| Arabic level 400 2024/2025 (same counts — check for duplicate) | 5 | 100 | 7,069 |
| Arabic department 2022/2023 | 6 | 54 | 4,004 |
| English 2022/2023 | 5 | 60 | 3,351 |
| Arabic department 2024/2025 | 6 | 41 | 2,992 |
| EGC contact one 2025/2026 | 3 | 186 | 2,224 |
| BSM 2024/2025 (`_new` and `_new_1` are identical — import once) | 4 | 40 | 1,114 |
| Hausa DE 2022/2023 — already imported | 5 | 125 | 5,682 |
| Islamic Studies DE 2022/2023 — already imported | 5 | 62 | 2,419 |
| Sociology + BSM graduation lists | 0 | — | CGPA/class only |

- **57,701 result rows across 1,187 distinct matric numbers in total**; removing the already-imported Hausa and Islamic Studies files, the duplicate BSM copy and the suspected duplicate Arabic level-400 file leaves roughly **41,400 new results to load**, against the 9,150 rows currently in the database.
- English 2022/2023 needs a second look: its register is full but earlier inspection showed blank CA/EXAM cells with "-" totals, so its 3,351 count may be computed-sheet figures rather than raw scores. The dry-run will settle it before anything is written.
- Each file is imported one at a time: dry-run, review the validation report, commit, recalculate, spot check.


Rules for the whole import:

- **No score is touched.** CA and EXAM are stored exactly as written; where a sheet gives one figure only, it stays whole in CA with a blank exam. Nothing is split, scaled, clamped or rounded, and the sheet's TOTAL is checked against CA+EXAM and reported when they disagree rather than corrected silently.
- Missing student records are created from the sheet register (matric, name, programme, department, level) before their results load.
- Course codes are normalised against the catalogue (`GCE 102` / `GCE102` / `FUDMA-GCE104` are one course); unknown codes are listed in the report before commit.
- After each file: chunked semester-GPA and CGPA recalculation with a progress indicator, then a spot check of a few students against the workbook's own `CONT.nR` / `100LF` computed sheets. Any mismatch is reported, never quietly accepted.
- Create the Educational Guidance and Counselling department and move its 272 students, so EGC results land in the right place.
- Decide the 143 unpublished rows (publish or leave in the approval route) at the end.

## 2. GPA / CGPA correctness

`src/lib/gpa-calc.ts` stays the single calculator for the NCE 5-point scale (A 70–100 = 5, B 60–69 = 4, C 50–59 = 3, D 45–49 = 2, E 40–44 = 1, F below 40 = 0). GPA = Σ(credit unit × grade point) ÷ Σ(credit units) for the semester; CGPA the same across all published OK-status results. ABS/INC/WH score zero points and earn no credits. Grades are always recomputed from the stored total by the database trigger, so a grade can never drift from its score. Every result view, transcript and export reads these same figures — no second calculation anywhere.


## 3. Official result-sheet layout (everywhere)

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

## 4. Uploads never hard-fail

- A row missing its matric number (or course code) cannot be attached to any student, so it is reported in the validation report and skipped; everything else in the file still imports. The report lists each skipped row with its line number and whatever data it did carry, and is downloadable as CSV for correction.
- Any other missing column no longer blocks the import: blank scores land with status INC, missing credit units fall back to the course record, missing contact/semester defaults to contact 1 — each one surfaced as a warning.
- Rows that import with anything missing are written as **draft** rather than published, regardless of the "publish immediately" switch, so incomplete results are never visible to students. They appear in the Results Archive under a "Needs completion" filter.
- Completing a draft row (filling scores or units) hands it to the normal HOD → Dean → Registry approval route before it publishes.

## 5. Add and remove columns on the Results Archive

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

1. Migration for `sheet_layouts` + `sheet_change_requests`; create the EGC department.
2. Tolerant import + draft-on-incomplete + skipped-row CSV in the validation report.
3. Import the outstanding workbooks file by file (dry-run, review, commit, recalculate, spot check).
4. `OfficialResultSheet` component + shared column model; wire broadsheet, transcript, archive.
5. Match the PDF/DOCX exports to the same layout.
6. Column editor (courses + display columns) with the scoped approval chain and audit entries.
7. Verify against the uploaded Business Education 200L sheet: same headers, same groupings, same totals; and against each workbook's own computed result sheets.
