# Column editor, official-layout exports with the college logo, score validation, upload clarity, portal-wide UX pass

## Where the data actually stands (checked just now)

- 45,596 result rows across 1,163 students. By department: Hausa 11,090 · EGC 10,193 · Computer Science 9,294 · Arabic 7,027 · Islamic Studies 4,366 · English 2,640 · Business Management 975.
- Departments with students but **zero** results: Educational Administration and Planning (469 students), Human Kinetics and Health Education (67), Sociology (25). No workbook was supplied for these three — their sheets are still to come from the departments.
- 2,393 student records exist; 1,230 have no result row, nearly all in those three departments plus new intakes.
- 143 rows are not published (draft/submitted), so they are invisible to those students until decided.
- `gpa_records` holds only 122 rows: student CGPA is right, but the per-semester GPA history table was never backfilled during the bulk load.
- 461 EGC rows could not be attached because the matric number is split across cells in the source workbook.
- `sheet_layouts` and `sheet_change_requests` exist and are empty — the tables are ready, the UI is not built.

## 1. Score shape: CA over 40, exam over 60 — one thing needs your decision

Checked the stored rows against the rule you gave (CA1–CA4 total not above 40, exam not above 60, 100 together):

- 0 rows exceed 100 in total, and only 2 rows have an exam above 60.
- **24,054 rows carry a CA above 40** — every one of them is a sheet that gave a single figure only (a TOTAL with no CA/exam split), which the importer kept whole in CA1 to avoid inventing numbers. 29,083 rows in total are single-figure like this.

Splitting those 24,054 totals into a CA part and an exam part would mean making up numbers that are not on the sheet, so the plan does **not** do that. Instead:

- Add `total_score` as the stored figure for single-figure rows and clear `ca1`/`ca_score` for them, with a `score_source` marker of `total_only`. The mark, the grade, the point, GPA and CGPA are all unchanged — only the claim "this was a CA" goes away.
- Rows that do carry a real split keep CA1–CA4 and exam exactly as written.
- On screen and in exports, a `total_only` row shows its total and grade, and the CA/exam columns show a dash rather than a fabricated number.
- New validation, applied on import and on manual edit: each CA component 0–40, CA1+CA2+CA3+CA4 not above 40, exam 0–60, total not above 100. A breach is reported per row and the row lands as draft/incomplete instead of being silently accepted or clamped.
- The 2 rows with an exam above 60 are listed for you with their sheet values before anything is touched.

Say the word if you would rather the split be inferred (for example 40/60 proportional) and I will do that instead — but it would change what the record says each student scored in CA, which is why the default is to leave the total whole.

## 2. Every result gets a student, every student gets a profile

- Any result row whose matric number has no student record creates the student first, from the sheet register (matric, name, department from the matric segment, programme, level), then the result is attached — no row is discarded for a missing student.
- The 461 unattached EGC rows are recovered by rejoining the split matric cells in the two EGC workbooks, then imported the same way.
- Every student record with an auth account but no `profiles` row gets one created (name, matric-derived email where present) so name display, avatars and notifications work everywhere.
- Students created from a sheet stay login-less until an account is generated for them — the record and results exist and are visible to staff immediately.
- A reconciliation report after each run: students created, results attached, rows still unattachable and why, downloadable as CSV.

## 3. Official layout everywhere, with the college logo

- The AKCOE logo sits at the top centre of every official document — result sheet, broadsheet, student transcript and official Registry transcript — above the college name and the document title, in the on-screen view, the print view, the PDF and the DOCX.
- The official transcript keeps its Registry serial and signature block; the student copy stays marked unofficial. Same logo and header on both.

## 4. On-screen column editor (`sheet_layouts`)

On each official sheet (department + level + semester) in the Results Archive:

- **Course order** — drag to reorder the course-code columns, or reset to catalogue order. Saved per department/level/semester.
- **Visible columns** — toggle CA1, CA2, CA3, CA4, CA total, Exam, Total, Grade, Point, the Current/Previous/Cumulative blocks and Remarks.
- The saved layout loads for everyone viewing that sheet and drives the exports, so screen and file output cannot drift. Personal toggles remain the fallback when no layout is saved.
- Who may save: Registry, ICT Admin, Super Admin college-wide; HOD for their department; Dean for their faculty; Examination Officer for their scope. Everyone else sees it read-only.
- Layout changes are display-only, so they apply at once (no approval chain) and are written to the audit log with actor and before/after.

## 5. PDF and DOCX exports matching the official sheet

- Same logo and header block (college name, EXAMINATIONS RESULT SHEET, faculty/department/programme, session/semester/level), same grouped course columns with the credit unit under each code, same Current/Previous/Cumulative TCR-TCE-TGP-GPA blocks, Remarks, and the signature footer (Examination Officer, H.O.D., Dean, Registrar with date lines).
- Driven by one shared column model exported from the sheet component, honouring the saved layout, so PDF, DOCX, print and screen show identical columns in identical order.
- PDF: A4 landscape, repeating header row across pages, auto-scaled widths for wide sheets. DOCX: real Word table with DXA widths so it opens correctly in Word and Google Docs.
- Available per sheet and in bulk (many sheets zipped), through the existing bulk-export entry points.

## 6. Upload status and validation messaging

- After a parse: rows read, rows ready to publish, rows landing as **draft/incomplete**, rows skipped, and counts by department and level.
- Per-row reasons in plain words ("no matric number — student created from register", "no exam score — saved as draft", "CA total 55 exceeds 40 — saved as draft for review", "credit unit taken from the course record"), with a downloadable CSV of every flagged row and its line number.
- The confirm step states how many rows will publish versus save as draft, and that drafts are not visible to students.
- In the archive: a "Needs completion" filter, a draft/incomplete badge on the cell and the student row, and a per-sheet banner ("12 of 340 entries incomplete") linking to the filtered view.
- Completing a draft row routes through the existing HOD → Dean → Registry approval path before it publishes.

## 7. Backfill semester GPA history

Chunked recompute of `recompute_semester_gpa` for every student/semester pair with published results, with a progress indicator, so Semester GPA history and the Previous/Cumulative blocks read from stored records.

## 8. Portal-wide UI/UX pass

- **Navigation** — sidebar grouped into Academics / Results / People / Administration with section labels, keeping the collapse behaviour, plus a command palette (Ctrl/Cmd-K) to jump to any page, student or course.
- **Findability** — global search in the header (student by matric or name, course by code, pages) and breadcrumbs on nested pages.
- **Dense tables** — sticky header and first column on wide sheets, scroll shadows, consistent empty/loading states, and one shared filter bar (session / semester / department / level / status) across archive, results, students and approvals.
- **Mobile** — wide sheets become a per-student card stack below `md`, action bars become bottom sheets, touch targets at 44px.
- **Feedback** — one toast/inline-error pattern, explicit success confirmations after imports, edits and approvals, skeletons instead of spinners.
- **Accessibility** — visible focus rings, labelled controls, keyboard-operable menus and dialogs, contrast checked in both themes.

## 9. What I suggest next (after the above)

1. **Course registration per semester** — currently hidden behind a flag; without it, new results have no registration to attach to.
2. **On-screen result entry for lecturers** — score sheet per offering with save-as-draft and submit, so future semesters need no spreadsheets.
3. **Transcript issuing workflow** — serials already exist; add request → approve → issue with a public verification page.
4. **Student email capture** — needed before students can receive their own credentials and result notifications.
5. **Session rollover** — promote levels, open the next session/semester, carry over failed courses in one guided action.
6. **Reports pack** — pass/fail by course, department performance, probation and withdrawal lists, in the same PDF/DOCX style.

## Technical notes

- Migration: `results.score_source` (`split` | `total_only`), a trigger extension so `total_score` is authoritative for `total_only` rows, and a validation trigger enforcing CA components ≤ 40 each, CA sum ≤ 40, exam ≤ 60, total ≤ 100 — rejecting into draft rather than clamping. A one-off data pass converts the 24,054 single-figure rows to `total_only` without changing any mark.
- `admin_bulk_import_results` gains student auto-creation (calling the existing `admin_ensure_students` logic inline), the new score validation, and a richer per-row report.
- New `src/lib/sheet-layout.functions.ts`: `getSheetLayout` / `saveSheetLayout` behind `requireSupabaseAuth`, scope check via `has_any_role` and `eo_covers_offering`, audit row on every save.
- `src/components/portal/OfficialResultSheet.tsx` exports its column model plus a shared `DocumentHeader` (logo from `src/assets/akce-logo.asset.json`); `src/lib/bulk-export.ts`, `TranscriptView` and `BroadsheetView` consume both.
- GPA backfill runs through the existing `recomputeGpaBatch` chunked helper. Result maths stays solely in `src/lib/gpa-calc.ts`.

## Order of work

1. Score-shape migration + validation, and the `total_only` conversion (no mark changes).
2. Student/profile auto-creation and recovery of the 461 EGC rows.
3. Layout functions + column editor.
4. Shared header with logo → PDF and DOCX exports, transcripts and broadsheets.
5. Upload status, badges, "Needs completion" filter, flagged-row CSV.
6. Semester GPA backfill.
7. UI/UX pass.
