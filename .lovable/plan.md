# Official Result Sheets: Branding, Column Editor, Exact Exports, Upload Validation

All four remaining items, in build order.

## 1. Logo on official sheets and transcripts

- Add the college logo (the same `@/assets/n.asset.json` crest used in the portal header) to the top of `OfficialResultSheet`, centred above the college name, session, department and level block, sized to print cleanly on A4.
- Same treatment for `TranscriptView` and `BroadsheetView`: crest at the top, then the document title.
- Print styles so the crest and header repeat on each printed page and are never clipped.

## 2. On-screen column editor (per department / level / semester)

Uses the existing `sheet_layouts` table (`visible_columns`, `course_order`), currently unused by the app.

- New `ColumnEditor` panel opened from the official sheet toolbar. It lists:
  - **Course columns** — every course present in the loaded sheet, in current order, each with move up/down and a visibility toggle. Course codes always come from the loaded results, never from a hard-coded sample.
  - **Score columns** — CA1, CA2, CA3, CA4, CA total, Exam, Total, Grade, Grade point, Remark; each toggleable.
- Save persists one row per department + level + semester; Reset restores the default order (course code) and all columns visible.
- The sheet, the by-student view and both exports all read the saved layout, so on-screen and downloaded sheets stay identical.
- Editing is limited to Registry, ICT, Super Admin, Examination Officer and the department's own HOD; others get a read-only sheet.

## 3. PDF and DOCX exports that match the sheet exactly

- Extend the export layer with a matrix builder that mirrors the on-screen sheet: crest and college header, session/department/level/semester line, course-code column headers with credit units beneath, one row per student (S/N, matric, name, then the scores per course), and the summary columns (units, points, GPA, CGPA, remark).
- Landscape A4 with repeating header rows, page numbers, and a signature footer (Exam Officer / HOD / Dean / Registrar) on the last page.
- DOCX built with real tables (fixed column widths) so it opens correctly in Word and Google Docs; PDF built from the same column model so the two are visually identical.
- Wired into both existing bulk-export menus (results archive and broadsheet), including the zipped per-student option.

## 4. Upload validation and status messaging

On `/bulk-results`, after a parse or import:

- **Summary strip** — rows read, published, draft/incomplete, skipped, students created, results created vs updated.
- **Findings list** grouped by reason, each with sheet name and row number: missing matric, unknown course, missing scores (loaded as draft, flagged INC), CA over 40, exam over 60, total over 100, single-figure sheets stored as total-only.
- Clear pre-import notice that rows with gaps still upload as drafts and stay unpublished until the missing figures are supplied — no row is silently dropped and no score is ever adjusted.
- Downloadable CSV of the findings, and a link that opens the affected rows in the archive for correction.
- After import, the existing CGPA/semester-GPA recalculation runs and its progress and result count are shown in the same panel.

## Technical notes

- Files touched: `src/components/portal/OfficialResultSheet.tsx`, `src/components/TranscriptView.tsx`, `src/components/BroadsheetView.tsx`, `src/lib/bulk-export.ts` (new matrix builders), a new `src/components/portal/ColumnEditor.tsx`, a new `src/lib/sheet-layout.functions.ts` (load/save layout via authenticated server functions), `src/routes/_authenticated.results-archive.tsx`, `src/routes/_authenticated.broadsheet.$offeringId.tsx`, `src/routes/_authenticated.bulk-results.tsx`.
- No schema migration needed: `sheet_layouts` already exists with the right shape; layout reads/writes go through RLS as the signed-in user.
- Scores are never recomputed or clamped by this work — the editor only changes which columns show and in what order.
