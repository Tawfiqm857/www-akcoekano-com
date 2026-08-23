# Result Integrity — Item 1 Only

Scope: the import log and the publish guard. Nothing else. Estimated cost: roughly **2–4 credits**.

## What I'll build

1. **`import_logs` table**
   - Records: batch id, file name, actor, timestamp, rows read, rows imported, rows drafted, rows rejected, and a per-row rejection reason list.
   - Readable by Registry, Examination Officer, ICT Admin, Super Admin only.

2. **Publish guard**
   - Server-side validation on any attempt to publish a result row: CA > 40, exam > 60, or total > 100 is blocked.
   - The row stays as `draft` instead of publishing, and the reason is written into `import_logs`.
   - Applies to both the bulk importer and single-row edits, so there is no bypass path.

## Explicitly out of scope for this pass

- Admin result review screen (`/result-review`)
- Student profile backfill
- Re-import of the 13 workbooks and its audit summary
- PDF discrepancy report
- Project status report (PDF/DOCX)
- Screenshots / slide deck / walkthrough video

## Technical notes

- One migration: create `public.import_logs` with GRANTs + RLS policies, and update the existing `validate_result_scores` trigger so an out-of-range row cannot reach `published` — it is forced back to `draft` and the reason recorded.
- Small edit to `src/lib/bulk-results.functions.ts` so import runs write a log row with the counts they already compute.
- No changes to GPA math, the importer parser, archive/export code, or any UI route.

## Stop condition

When the migration and the log wiring are in, I stop and report the counts. Nothing else gets started without your go-ahead.
