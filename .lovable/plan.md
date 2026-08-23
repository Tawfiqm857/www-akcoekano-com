# Result Integrity Phase — Budget-Capped Scope

Goal: land the highest-value items in one tight pass, leave the app fully working, then stop and check in before anything expensive.

## What I'll build in this pass (Batch 1 — essentials only)

1. **Import log + publish guard**
   - New `import_logs` table (batch id, file name, row counts, rejection reason, actor, timestamp).
   - Server-side validation on publish: any row with CA > 40, exam > 60, or total > 100 is blocked, kept as draft, and the reason recorded in `import_logs`.

2. **Admin result review screen** (`/result-review`)
   - Lists drafted, corrected, and cap-violating rows grouped by department → level → course.
   - Shows CA1–CA4, exam, total, matric, and the flag reason side by side.
   - Inline edit + "Publish selected" (which runs through the publish guard) and "Keep as draft".
   - Restricted to Registry, Examination Officer, ICT Admin, Super Admin.

3. **Student profile backfill**
   - Any matric number referenced by imported results without a profile gets one created/completed and linked, so no result is orphaned.

That's the stopping point. The app stays fully functional at the end of this batch — nothing half-wired.

## Deferred until you say go (Batch 2)

- Full re-import of the 13 workbooks with a fixed-vs-drafted-vs-rejected audit summary
- PDF discrepancy report (missing headers, misaligned matric, parallel zeros)
- Project status report as PDF/DOCX
- Automated screenshots → slide deck / walkthrough video

## Technical notes

- One migration: `import_logs` table with RLS + GRANTs, plus an update to the existing `validate_result_scores` trigger so a publish attempt on an out-of-range row raises and logs instead of silently passing.
- New route `src/routes/_authenticated.result-review.tsx`, backed by a new `src/lib/result-review.functions.ts` (server functions for listing flagged rows, editing, and guarded publish).
- Profile backfill runs as an admin-only server function, not on page load, and is idempotent so re-running it is safe.
- No changes to GPA math, existing archive/export code, or the importer parser in this pass.

## Stop condition

When Batch 1 is done I'll report what landed and pause for your decision on Batch 2, rather than rolling straight into the reports and video.
