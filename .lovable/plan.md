# Portal status report, re-import audit, and draft review tooling

Verified against the live database just now: 54,117 result rows (45,174 published/OK, 8,777 draft/INC, 99 submitted, 67 draft/OK), 23 rows still breaching CA/exam/total caps, 2,435 student records of which 1,230 have no results attached, 14 with no name. All 13 source workbooks are still available, and there is no import-log table yet.

## 1. Status report document (PDF + DOCX)

A single report covering every module built so far, with a scored progress table against the original brief:

- Auth and roles, matric-number student login, password resets
- Admissions wizard through matriculation
- Results engine: import, GPA/CGPA, 40/60 caps, draft lifecycle
- Official result sheet layout, column editor, PDF/DOCX/zip exports
- Dashboards per role, notifications, profiles
- Approvals and result cycles, audit logs, branded email
- Data completeness by department, and what is still missing (EAP, Human Kinetics, graduation-list-only files)
- Gaps and remaining work, each with an effort estimate

Delivered as `AKCOE_Portal_Status_Report.pdf` and `.docx`, both visually QA'd page by page before handing over.

## 2. Screenshot and walkthrough capture

Automated capture, no manual clicking: a script signs into the portal once per role (student, lecturer, HOD, dean, registry, exam officer, admin), visits every route that role can see, and saves a full-resolution screenshot per page into a folder tree by role. From those images I produce:

- A role-by-role slide deck (PPTX) with one slide per screen and a short caption of what the user does there
- An optional narrated-style MP4 built from the same slides with timed transitions (silent; voice-over can be added later)

Both land in your documents folder for download.

## 3. Re-run the import with an audit summary

Re-run all 13 workbooks through the current (tolerant, capped) importer in dry-run first, then for real, and produce an audit summary showing per file and per department:

- Rows read, rows matched to a student, rows created vs updated
- Rows fixed (total moved out of the CA column, grade recomputed)
- Rows drafted (missing scores, placeholder zeros, unlabelled headers)
- Rows rejected, with the reason: CA > 40, exam > 60, total > 100, unreadable matric, unknown course
- Header assumptions made per sheet

Summary shown on screen after the run and saved as a downloadable file.

## 4. Admin review screen for drafted and corrected rows

New page `/result-review` for Registry / ICT / Super Admin:

- Filter by department, level, session, semester, reason (cap breach, missing score, placeholder zero, header issue)
- Table showing matric, name, course code, CA1–CA4, CA total, exam, total, grade, status and the flag reason
- Inline editing of CA1–CA4 and exam with live cap validation and recomputed total/grade
- Row-level and bulk "approve and publish" plus "reject with reason", every action audit-logged
- A side panel per row showing the original sheet values it was imported from, so you can compare before publishing

## 5. PDF discrepancy report

A generated PDF listing, grouped by department and level:

- Sheets where a header was missing or inferred, and what was assumed
- Students whose matric number was misaligned or shared a cell with the name
- Parallel-zero blocks (whole columns or rows of zeros) with the course and contact number
- Students still without a linked profile or without a name

## 6. Auto-create and complete student profiles from the sheets

For every matric number appearing in the workbooks: create the student record if absent, and fill in name, department, programme, level and entry session inferred from the sheet and matric pattern. Existing records are only filled in where a field is blank — nothing already recorded is overwritten. The 14 nameless students and any newly discovered matrics are resolved in this pass, then GPA/CGPA is recomputed for everyone touched.

## 7. Publish-time server-side validation with an import log

A new `import_logs` table records every import and every publish decision. On publish (single row, bulk, or lifecycle transition) the server re-checks each row: CA1–CA4 each ≤ 10, CA total ≤ 40, exam ≤ 60, total ≤ 100, and required fields present. Any failing row is blocked, kept as a draft, and written to the log with the exact reason and the offending values. The review screen reads the log so the failure reason is visible where you fix it.

## Technical details

- Migration: `import_logs` (run id, source, department, level, session, matric, course code, action, reason, before/after values, actor) with GRANTs and RLS limited to registry/ICT/super_admin; a `publish_guard` check inside `result-cycle` and `result-edit` server functions plus a database trigger that rejects any transition to `published` violating the caps.
- Re-import driven by a script over `/mnt/user-uploads/*.xlsx` calling `admin_bulk_import_results` per sheet with dry-run then commit, aggregating the per-sheet reports.
- Student backfill via an extended `admin_ensure_students` payload built from the same parsed sheets.
- New route `src/routes/_authenticated.result-review.tsx` plus `src/lib/result-review.functions.ts`; reuses `EditResultDialog` validation and `has_any_role` gating.
- Screenshot capture with Playwright per role using minted preview sessions; deck built with `python-pptx`, video with `ffmpeg`.
- Reports generated with `reportlab`/`docx` using the existing crest and brand colours.
