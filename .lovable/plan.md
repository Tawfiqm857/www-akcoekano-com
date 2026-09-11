# Student life cycle upgrade for the AKCOE portal

Existing academic records, the multi-stage result approval chain and role permissions stay exactly as they are. This adds the missing pieces around them: a real public admissions journey, document uploads, fees with bank-transfer proof, and course registration.

## What exists today (verified)

- Public admissions pages (`/admissions`, `/admissions/apply`, `/admissions/status`) are display-only: the form is saved in the visitor's browser and the tracker shows a fixed demo stage. Nothing reaches the college.
- A real application form already exists inside the portal for signed-in users, and staff can review and matriculate applications.
- Tables for payments and fee structures exist, but no page uses them; Fees and Course Registration are switched off behind feature flags.
- No file storage exists yet, so no documents can be uploaded anywhere.

## 1. Public admissions becomes real

- Applicants create an account from the public admissions page (email + password), then complete the wizard. Their submission is stored for the college, not the browser.
- The wizard keeps its current steps and look, gains a document step, and saves progress so an applicant can return later.
- `/admissions/status` shows the applicant's true stage (submitted → screening → review → offer → matriculation) with the reviewer's notes, plus a printable admission letter once an offer is issued.
- The staff Admissions page gains: document viewing, a decision panel with notes, and an admission-letter download. Matriculation continues to use the existing routine.
- The applicant dashboard changes from "wait for a role" to a real checklist: application, documents, application fee, decision.

## 2. Document uploads

Private storage with per-person access; staff reviewers and registry can view. Default document set (adjustable later): passport photograph, O'Level result, birth certificate/age declaration, indigene/state-of-origin letter, previous certificate or transcript, plus payment proof. Each has a status (pending, accepted, rejected with reason) so applicants know what to re-upload.

Uploads appear both on the applicant's own page and on the staff review screen.

## 3. Fees and receipts (bank transfer + proof)

- Bursary/registry manage fee structures per session, level and programme (application fee, acceptance fee, school fees).
- Students and applicants see what they owe, the college bank details, and upload a teller/transfer receipt with the amount, date and reference.
- Bursary verifies or rejects each payment; verified payments produce a printable receipt with a serial number and update the student's outstanding balance.
- Payment history per student is visible to the student, bursary and registry.
- Turns on the Fees page (currently hidden).

## 4. Course registration

- Turns on the Course Registration page.
- Students see the courses offered for their programme, level and current semester, pick them within the credit-unit limits, and submit; the existing rules on prerequisites and limits still apply.
- Registration is only open during the window set for the semester, and can be made conditional on fee clearance.
- HOD/lecturer view of a student's registered courses, and a printable course form.
- Results continue to attach to registrations exactly as they do now, so the approval chain is untouched.

## Technical notes

- New tables: `application_documents`, `student_documents` (or one polymorphic `documents` table keyed by owner), `payment_receipts` fields added to `payments` (proof path, teller number, paid_at), and a `receipt_serial`. All in `public` with GRANTs and RLS: owner-scoped read/write, plus bursary/registry/admin policies via `has_role`.
- Private storage bucket `documents`; `storage.objects` policies scoped by `auth.uid()` folder prefix, with staff read via `has_any_role`.
- Server functions in `src/lib/documents.functions.ts`, `src/lib/fees.functions.ts`, `src/lib/registration.functions.ts`, all under `requireSupabaseAuth`; public applicant signup uses the existing `/auth` flow with `applicant` role default (already the case).
- Public routes keep SSR and public-safe reads; applicant status reads run client-side through authenticated functions.
- `FEATURE_FLAGS.registration` and `.fees` flip to `true` once their pages are complete.
- No changes to `results`, `result_history`, approval stages, grading or the official sheet layout.

## Out of scope this round

Online card/transfer checkout, graduation and clearance workflow, hostel and ID cards.
