# FUDMA/AKCOE result sheet: exact layout from the attached PDF

Rebuild the official result sheet so its structure matches the uploaded sheet cell for cell, on screen and in the downloadable PDF.

## Header block above the table

Centred college crest and title lines ("FEDERAL UNIVERSITY DUTSIN-MA, P.M.B. 5001 KATSINA STATE" and "AFFILIATED COLLEGES OF EDUCATION EXAMINATION RESULT SHEET"), then labelled fields on the same lines as the reference: Institution, Department, Programme of Study, then Session / Level / Semester on one line. Every value comes from the records already stored for that sheet; a field with no stored value prints as a blank rule, exactly like the form.

## Table structure (3-row grouped header)

Row 1 — group names spanning their sub-columns: blank, blank, CREDIT (2), SEMESTER COURSES (one per course), CURRENT (4), PREVIOUS (4), CUMULATIVE (4), blank.
Row 2 — S/N and NAME & MATRIC NUMBER (each spanning all three header rows), MAX STD, OPEN, one column per course showing the course code, then TCR, TCE, TQP, GPA, CCR, CCE, CGP, CGPA, CCR, CCE, CGP, CGPA, and REMARK (spanning all three rows).
Row 3 — (CU) under each course column carrying that course's credit units; the credit and summary columns are blank on this row.

Course columns are dynamic: they are the courses actually present for that department, level and semester in the stored results, in the saved column order, not a fixed eight.

Each student is one numbered row: name and matric in one cell, the stored score for each course under its code, and the summary figures.

## Where each figure comes from

- MAX STD / OPEN: the maximum and open credit load for that level and semester as stored on the sheet layout; blank when not set.
- Course cell: the score already stored for that student and course, printed as stored. Nothing is recomputed or clamped.
- CURRENT: TCR = credits registered this semester, TCE = credits earned, TQP = quality points, GPA = the semester GPA already recorded.
- PREVIOUS: the carried-forward totals up to (but excluding) this semester — credits registered, earned, points, and CGPA — taken from the student's recorded semester history.
- CUMULATIVE: previous plus current, giving CCR, CCE, CGP and CGPA.
- REMARK: the standing already recorded for that semester (e.g. Pass, Probation, Withdraw), blank when none.

## Screen and print behaviour

- On small screens the sheet scrolls sideways inside its own frame; columns are never dropped, stacked or shrunk to fit.
- The PDF and Word downloads are generated from the same column model, so a printed sheet has the identical three-row grouped header, the same course columns in the same order, repeating headers on every page, page numbers, and the signature block (Exam Officer / HOD / Dean / Registrar / Provost) at the end.
- The existing column editor keeps working: it reorders and hides course columns, and the change shows in both the screen sheet and the downloads.

## Technical notes

- `src/lib/official-sheet.ts`: extend the sheet model with per-student previous / current / cumulative aggregates (from `gpa_records` and the rows in scope), `max_std` / `open` credit fields, and a remark field; replace the current component-per-course model with one value cell per course while keeping `ArchiveRow` field names untouched.
- `src/components/portal/OfficialResultSheet.tsx`: rewrite the table markup as the three-row `colSpan`/`rowSpan` header described above, wrapped in a horizontally scrolling container.
- `src/lib/official-export.ts`: rebuild the PDF and DOCX matrix builders from the same header model so exports match the screen exactly.
- `src/components/portal/ColumnEditor.tsx` and `sheet_layouts` continue to drive course order and visibility; the score-component toggles no longer apply to this layout and are removed from the editor.
- No schema change and no field renames; only reads.
