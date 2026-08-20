# Column editor, official-layout exports, upload status clarity, portal-wide UX pass

## Where the data actually stands (checked just now)

- 45,596 result rows across 1,163 students. By department: Hausa 11,090 · EGC 10,193 · Computer Science 9,294 · Arabic 7,027 · Islamic Studies 4,366 · English 2,640 · Business Management 975.
- Departments still with students and **zero** results: Educational Administration and Planning (469 students), Human Kinetics and Health Education (67), Sociology (25). No workbook was supplied for these three, so nothing is missing from the import — they need their sheets from the departments.
- 2,393 student records now exist; 1,230 have no result row, almost all of them in those three departments plus unregistered new intakes.
- 143 rows are not published (draft/submitted), so they are invisible to those students until decided.
- `gpa_records` holds only 122 rows: student CGPA is correct (1,161 students carry a CGPA), but the per-semester GPA history table was never backfilled during the bulk load.
- 461 EGC rows still could not be attached because the matric number is split across cells in the source workbook.
- `sheet_layouts` and `sheet_change_requests` exist and are empty — the tables are ready, the UI is not built yet.

## 1. On-screen column editor (`sheet_layouts`)

On each official sheet (department + level + semester) in the Results Archive:

- **Course order** — drag to reorder the course-code columns, or reset to catalogue order. Saved per department/level/semester.
- **Visible columns** — toggle CA1, CA2, CA3, CA4, CA total, Exam, Total, Grade, Point, and the Current/Previous/Cumulative blocks and Remarks.
- Saved layout loads for everyone viewing that sheet and drives the exports, so screen and file output cannot drift. Personal `localStorage` toggles become the fallback when no saved layout exists.
- Who may save: Registry, ICT Admin, Super Admin college-wide; HOD for their own department; Dean for their faculty; Examination Officer for their scope. Everyone else sees the layout read-only.
- Layout changes are display-only, so they apply immediately (no approval chain) and are written to the audit log with actor and before/after.

## 2. PDF and DOCX exports matching the official sheet

- Both exports render the same header block (college name, EXAMINATIONS RESULT SHEET, faculty/department/programme, session/semester/level), the same grouped course columns with credit unit under each code, the same Current/Previous/Cumulative TCR-TCE-TGP-GPA blocks, Remarks, and the signature footer (Examination Officer, H.O.D., Dean, Registrar with date lines).
- Driven by one shared column model exported from the sheet component, so PDF, DOCX, print and screen read the identical columns in the identical order, honouring the saved layout.
- PDF: A4 landscape, repeating header row across pages, auto-scaled column widths for wide sheets. DOCX: real Word table with DXA widths so it opens correctly in Word and Google Docs.
- Available per sheet and in bulk (many sheets zipped), reusing the existing bulk-export entry points.

## 3. Upload status and validation messaging

On the upload page and archive:

- After a parse, a summary panel: rows read, rows ready to publish, rows that will land as **draft/incomplete**, rows skipped, and counts by department and level.
- Per-row reasons in plain words ("no matric number — skipped", "no exam score — saved as draft", "credit unit taken from the course record"), with a downloadable CSV of every flagged row and its line number.
- The confirm step states clearly how many rows will publish versus save as draft, and that draft rows are not visible to students.
- In the archive: a "Needs completion" filter, a draft/incomplete badge on the cell and the student row, and a per-sheet banner ("12 of 340 entries incomplete") linking to the filtered view.
- Completing a draft row routes through the existing HOD → Dean → Registry approval path before it publishes.

## 4. Backfill semester GPA history

Run a chunked recompute of `recompute_semester_gpa` for every student/semester pair that has published results, with a progress indicator, so the Semester GPA history table and the Previous/Cumulative blocks on the official sheet are populated from stored records rather than recomputed on every view.

## 5. Portal-wide UI/UX pass

- **Navigation** — group the sidebar into Academics / Results / People / Administration with clear section labels; keep the collapse behaviour; add a command palette (Ctrl/Cmd-K) for jumping to any page, student or course.
- **Findability** — a global search box in the header (students by matric or name, courses by code, pages), and breadcrumbs on nested pages.
- **Dense tables** — sticky headers and first column on wide sheets, horizontal scroll shadows, consistent empty and loading states, and a consistent filter bar (session / semester / department / level / status) across archive, results, students and approvals.
- **Mobile** — the wide sheet becomes a per-student card stack below `md`; action bars become a bottom sheet; touch targets raised to 44px.
- **Feedback** — one consistent toast/inline-error pattern, explicit success confirmations after imports, edits and approvals, and skeletons instead of spinners.
- **Accessibility** — visible focus rings, labelled controls, keyboard-operable menus and dialogs, and contrast checked in both themes.

## 6. What I suggest next (after the above)

1. **Course registration per semester** — currently hidden behind a flag; without it, new results have no registration to attach to and future imports keep creating them implicitly.
2. **Result entry by lecturers on screen** — score sheet per offering with save-as-draft and submit, so future semesters do not depend on spreadsheets at all.
3. **Transcript issuing workflow** — serial numbers already exist; add the request → approve → issue trail with a verifiable public check page.
4. **Student email capture** — needed before students can receive their own credentials and result notifications.
5. **Session rollover** — promote students a level, open a new session and semester, and carry over failed courses in one guided action.
6. **Reports pack** — pass/fail rate by course, department performance, probation and withdrawal lists, exportable in the same PDF/DOCX style.

## Technical notes

- New `src/lib/sheet-layout.functions.ts`: `getSheetLayout` / `saveSheetLayout` behind `requireSupabaseAuth`, scope check via `has_any_role` and `eo_covers_offering`, audit row on every save.
- `src/components/portal/OfficialResultSheet.tsx` exports its column model and sheet-building helpers; `src/lib/bulk-export.ts` consumes that model for jsPDF (`autoTable`) and `docx` instead of its own column list.
- Upload messaging is presentation over the existing `validateImportRows` report in `src/lib/bulk-results.functions.ts`; the tolerant draft-on-incomplete rule already lives in the database routine.
- GPA backfill runs through the existing `recomputeGpaBatch` chunked helper.
- UX work stays in `PortalShell`, shared table/filter components and route pages — no change to result maths, which remains solely in `src/lib/gpa-calc.ts`.

## Order of work

1. Layout functions + column editor on the official sheet.
2. Shared column model → PDF and DOCX exports.
3. Upload status, badges, "Needs completion" filter, flagged-row CSV.
4. Semester GPA backfill.
5. UI/UX pass (navigation, search, tables, mobile, accessibility).
