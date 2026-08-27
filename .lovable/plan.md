# Result import integrity: correction re-imports, pre-publish checks, and an audit trail

Measured against the live database before writing this plan.

## Where results stand today

- 54,504 result rows in total: **45,174 published**, **8,844 parked as draft**, 99 submitted.
- Published rows are within the rules: highest CA total 40, highest exam 60, highest total 99. No published row breaches the 40/60/100 caps.
- Of the published rows, 30,100 are total-only records (one figure from the sheet, no CA/exam split) and 15,074 carry a CA/exam split. 7,386 of the split rows have a CA1 value; no row anywhere has CA2, CA3 or CA4, because no source sheet supplied them.
- The 8,844 drafts cover **457 students**: 7,457 are total-only rows flagged INC (placeholder zeros with no real score), 1,321 are split rows flagged INC, and 66 are rows whose exam or CA figure breached the caps (highest exam 71, highest CA 59) and were parked instead of published.
- `import_logs` exists and is immutable and staff-read-only, but holds **0 rows** — no import has run since the guard was added, so nothing has been logged yet.
- The upload screen already has a dry run and a validation report (matched/unmatched matrics, unknown matrics, duplicates, missing fields, breakdown by department/programme/level/course). It does **not** show score distributions, and there is no way to review or re-publish the parked drafts.

## What I will build

**1. Distribution and score check across every result.**
A one-off verification pass that confirms each published row sits under the right student, course, contact and semester, and that the score shown matches the sheet figure. Anything that does not line up — a row whose student and course belong to different departments, a duplicate of the same student/course/contact, or a score that cannot be reconciled — is listed for you and parked as a draft rather than silently altered. You get the list before anything moves.

**2. Correction re-import that only touches parked drafts.**
A "correct and re-publish drafts" mode on the upload screen: you upload the fixed file, the system matches its rows to rows currently in draft only, and publishes just those. Published rows are never overwritten by this mode, so a corrected file can be re-uploaded safely as many times as needed. Rows in the file with no matching draft are reported as "nothing to correct" instead of creating new records.

**3. Pre-publish validation summary with mark distributions.**
Before you press publish, the report gains a distribution panel for the uploaded file: CA1, CA2, CA3, CA4, CA total, exam and overall total each shown with count supplied, blank count, minimum, maximum, average and a band breakdown (0-9, 10-19, ... 90-100), plus a count of any figure that would breach its cap (CA component over 10, CA total over 40, exam over 60, total over 100) and a pass/fail line telling you whether the file is safe to publish.

**4. Immutable audit trail per uploaded file.**
Every import — including dry runs, marked as such — records the file name, the person who uploaded it, the exact time, the session, row counts read/published/parked/rejected, and the per-row outcome with the reason for anything not published. The trail cannot be edited or deleted by anyone through the app, and each entry links back to the specific result rows it created or changed.

**5. Admin page to review the audit trail.**
A new "Import logs" page for Registry, ICT Admin and Super Admin: a list of every import run with uploader, time, file and outcome counts; open one to see the rejection reasons grouped per student and per course; and drill into any offending row to see the exact CA1-CA4, exam and total figures the file supplied, with a link straight to that student's record. Filters by session, uploader, file and outcome, and a CSV export of the reasons.

## Technical details

- Migration: `import_logs` gains per-row detail (`row_no`, `matric_number`, `course_code`, `contact_no`, supplied `ca1..ca4`/`exam`/`total`, `outcome`, `reason`) written alongside the existing batch summary row, sharing `batch_id`; keep the existing deny-all INSERT/UPDATE/DELETE policies and staff-only SELECT, with writes done through `supabaseAdmin` inside handlers.
- Migration: new `admin_correct_draft_results(_payload jsonb, _dry_run boolean)` security-definer routine matching payload rows to `results` where `status = 'draft'` on `(student, offering)`, applying scores through the existing `validate_result_scores` guard so cap breaches stay parked, then `recompute_semester_gpa`/`recompute_student_cgpa` for affected students. Published rows are excluded by the WHERE clause.
- `src/lib/bulk-results.functions.ts`: extend `validateImportRows` to return a `distributions` block computed in the handler (no DB round-trip); add `runDraftCorrection` wrapping the new RPC; make `runBulkResultImport` write the batch row plus per-row detail with a client-generated `batch_id`.
- `src/routes/_authenticated.bulk-results.tsx`: distribution panel in the report, plus a mode switch for "publish new rows" vs "correct parked drafts".
- New `src/routes/_authenticated.import-logs.tsx` with a batch list, expandable reason groups, a row-level drill-down dialog, and CSV export via the existing `src/lib/csv.ts` helper; add it to `PortalShell` navigation for the three allowed roles.
- New `src/lib/import-audit.functions.ts` for the log reads (role-gated the same way as the importer).
- The verification pass in item 1 runs as a scripted audit against the database, producing a CSV list for review before any status change is applied.
