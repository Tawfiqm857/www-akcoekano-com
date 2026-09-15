# Examination officers, ID cards and exam cards

## 1. Examination Officer role — make it fully usable

What exists today: the role, the scope table (programme / department / faculty), a scope-assignment page at `/exam-officers`, a dedicated dashboard, and scoped results/timetable pages. Three gaps block real use:

- The role cannot be granted from **Users & Roles** — the role list on that page omits examination officer (and provost), so nobody can be given the role in the first place.
- The scope-assignment page is not linked anywhere in the sidebar, so an admin has to type the address.
- There is no **college-wide** scope, only programme, department and faculty.

Changes:
- Add examination officer and provost to the grantable role list.
- Link "Examination Officers" in the sidebar under Academics for registry, ICT admin and super admin.
- Add a fourth scope level, **College**, meaning every faculty, department and programme. A College Examination Officer sees all results, timetables and broadsheets across the college (read plus exam scheduling), without gaining result-approval powers.
- Staff account creation gets examination officer as a selectable role, and the assignment page lets an admin pick College with no target needed.
- Dashboard and scoped pages show "College-wide" instead of a blank scope.

## 2. Student ID cards and clearance

- New printable **ID card** for each student: college crest and name, passport photo, full name, matric number, programme, level, session validity, and a QR code that links to a public verification page.
- Students print their own card from a new "ID Card" page; registry can print any student's card from the student record, and print a whole level or department in one batch.
- A simple **clearance** record per student per session with a checklist (documents complete, registration approved, records verified) that registry ticks off. Fees are deliberately left out for now.
- Public verification page confirms only: valid/not valid, name, matric number, programme, level. No results, no contact details.

## 3. Exam card (no gating)

- Printable exam card listing the student's registered courses for the current semester, with photo, matric number, venue and date per paper when the timetable has them, plus signature boxes for invigilator and student.
- Available to any student with registered courses; registry and examination officers can print for a student or a whole offering.

## 4. Layout designer for result sheets and transcripts (super admin)

Today only column visibility, order and credit allowances can be changed, one sheet at a time. Add a proper design tool:

- New **Document Layouts** page, super admin only, with two tabs: Official Result Sheet and Student Transcript.
- Editable per template: heading lines (institution, department, programme, session, level, semester wording), which column groups appear (credit, current, previous, cumulative, remark), column labels and widths, page size and orientation, margins, font size, whether the crest shows, watermark text, and the signature blocks (label plus who signs, add or remove rows).
- Live preview beside the editor using real sheet data, so the change is visible before saving.
- Save as the college default, or save named variants (for example "Senate copy", "Departmental copy") that staff pick when exporting or printing.
- One-click restore to the current FUDMA/AKCOE default, and a version history so an earlier layout can be brought back.
- Screen view, PDF and DOCX exports all read the same saved layout, so printed output matches the preview.
- Existing per-sheet column edits keep working and override the template for that department/level/semester.

## 5. Also missing — recommended, not built in this round

Listed so we can sequence them:
- Teaching practice and SIWES records (needed for NCE graduation checks — the eligibility function already expects them).
- Lecture timetable and class attendance.
- Hostel/accommodation allocation.
- Fees, receipts and payment-based clearance (currently deferred at your request).
- Operational data still to be entered by staff: bank account, fee amounts, opening course registration, announcements.

Say if you want any of these folded into this round.

## Technical notes

- Migration: add `'college'` to `exam_scope_type`; allow `examination_officers.scope_id` to be null for college scope (or store a sentinel) with a uniqueness guard per user/scope; update `eo_covers_offering` and `resolveScopedOfferingIds` to short-circuit true for a college-scoped officer.
- New tables: `student_clearances` (student, session, checklist booleans, cleared_by, cleared_at, notes) with GRANTs and RLS — student reads own, registry/admin manage. ID cards and exam cards are rendered from existing data, no new table beyond an issuance log if we want serials.
- New server functions in `src/lib/idcards.functions.ts` for card data plus batch fetch; clearance functions alongside.
- New routes: `_authenticated.id-card.tsx`, `_authenticated.exam-card.tsx`, `_authenticated.clearance.tsx`, and a public `verify.$matric.tsx` reading through a narrow anon-safe server function.
- Print/PDF reuses the existing export helpers (`src/lib/download-pdf.ts`, `official-export.ts`) and the college logo asset.
- Layout designer: new `document_templates` table (kind `result_sheet` | `transcript`, name, is_default, config jsonb, version, created_by) plus `document_template_versions` for history; GRANTs, RLS read for authenticated staff and write for super admin only. `src/lib/official-sheet.ts` gains a config type and defaults; `OfficialResultSheet.tsx`, `TranscriptView.tsx` and `official-export.ts` read the resolved config instead of hardcoded structure. New route `_authenticated.document-layouts.tsx` with editor plus live preview; `ColumnEditor` keeps its per-sheet override role.
- Result approval chain, grading, score values and existing role permissions are untouched — only presentation changes.
