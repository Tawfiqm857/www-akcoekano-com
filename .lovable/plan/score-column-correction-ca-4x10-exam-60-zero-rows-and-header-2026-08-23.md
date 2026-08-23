# Score-column correction: CA 4x10 / Exam 60, zero rows, and header tolerance

Everything below is measured against the live database (54,117 result rows) and the source workbooks.

## What I found

**1. The CA column is holding the whole total for most rows.**
37,557 of 54,117 rows were imported as `total_only`: the sheet gave one figure and no exam mark, so the importer put that whole figure in `ca_score` and left the exam blank. That is exactly why you see 60, 70, 80 and 90-something in a CA column that can only go to 40. 24,469 rows currently show a CA above 40 (7,917 in the 50s, 7,855 in the 60s, 5,837 in the 70s, 2,293 in the 80s, 496 in the 90s, 71 at 100).

**2. Exam is nearly clean.** Only 2 rows exceed 60 (highest 71). Those are genuine sheet values needing correction.

**3. CA1-CA4 are effectively empty.** 7,409 rows carry a `ca1` value; not a single row has `ca2`, `ca3` or `ca4`, because every source sheet gives one combined CA figure per course.

**4. 10,349 rows are 0/0 and graded F.** They came from cells the sheets fill with a literal `0` as a template placeholder, not from a real zero score. Spot-check of the Arabic workbook: the `100LF` sheet holds 663 zeros out of 765 numeric cells. Those Fs are dragging 1,254 students down to CGPA 0. Worst affected: Educational Psychology contacts 1/3/4 (3,254 rows), Arabic contacts 2-5 (2,781), Computer Science contact 4 (511), English contacts 1 and 6 (826).

**5. Headers.** 14 students have no name recorded. The matric-and-name-in-one-cell case is already handled by the matrix parser, but there is no fallback when the matric column carries no header at all, or when a header is spelled differently ("REG. NO", "ADM NO", "NAME/MATRIC").

## What I will do

**A. Stop the total from sitting in the CA column.**
- Make `total_score` the authoritative figure for `total_only` rows, and blank their `ca_score` so no CA cell can ever read above 40. Grades and totals stay bit-for-bit identical — nothing is recomputed from a changed input.
- Result sheets and exports show a single "TOTAL" figure for those rows with CA1-CA4 and EXAM shown as "-", clearly marked as a total-only record.

**B. Enforce the 40/60 caps as real rules.**
- Each of CA1-CA4 capped at 10, CA total capped at 40, EXAM capped at 60, TOTAL capped at 100 — enforced by a database check and by the upload validator.
- The 2 exam rows above 60 are flagged as drafts for correction rather than silently clipped; no score is rewritten without your say-so.

**C. Clear the false zeros.**
- Re-read every 0/0 row against its source sheet. Where the source cell is a template placeholder, the row becomes a draft flagged INC with no score, so it stops counting as an F.
- Where the sheet really shows a scored 0, it stays a published 0/F.
- You get a report listing every row changed, by department and contact, before it is applied.
- GPA and CGPA are then recomputed for the affected students — the 1,254 students at CGPA 0 should mostly resolve.

**D. CA1-CA4 handling.**
- Sheets that give one CA figure keep it in CA1 with CA2-CA4 blank; the CA total equals the sheet figure. Nothing is divided into four.
- The result sheet, edit dialog, transcripts and PDF/DOCX exports show CA1, CA2, CA3, CA4, CA TOTAL, EXAM, TOTAL, GRADE with course codes across the top.
- Staff can type CA2-CA4 by hand; the CA total then recalculates from the four components and the 10/40 caps apply.

**E. Header tolerance on upload.**
- Accept matric under any of: MATRIC, MATRIC NO, MATRIC NUMBER, REG NO, REG. NUMBER, ADM NO, or an unlabelled column whose values match the matric pattern.
- Accept name split out or combined with matric in one cell, in either order.
- When no header is found at all, columns are detected by content and the upload panel shows exactly what it assumed per column, with the rows loaded as drafts until confirmed.

## Technical details

- Migration 1: `results` gains a check constraint on `ca1..ca4 <= 10`, `ca_score <= 40`, `exam_score <= 60`; `sync_ca_total` and `validate_result_scores` updated so `total_score` is preserved verbatim for `score_source = 'total_only'` and `ca_score` is nulled for those rows.
- Migration 2: a one-time pass converting confirmed placeholder 0/0 rows to `status = 'draft'`, `status_code = 'INC'`, scores null, then `recompute_student_cgpa` / `recompute_semester_gpa` in chunks.
- `admin_bulk_import_results` updated: placeholder zeros load as INC drafts instead of published Fs; out-of-cap values load as drafts flagged for correction.
- `src/lib/sheet-import.ts`: header-synonym table plus content-based column inference in `parseMatrixTable`, with per-column assumptions returned as warnings.
- `src/components/portal/OfficialResultSheet.tsx` and `src/lib/official-export.ts`: CA1-CA4 columns and the total-only presentation.
