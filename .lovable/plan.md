# AKCOE portal: where it stands and what's left before go-live

## What the portal does today

**Public website** — Home, About, Contact, Admissions, plus an application form and an application-status tracker.

**Admissions (new this round)** — A visitor creates an account on the application page, fills the form in five steps (personal details, programme, qualifications, documents, review), saves and returns later, then submits. The status page shows their real stage with the reviewer's note, and a printable provisional admission letter once approved. Staff open each application, view and accept or reject each uploaded file, write a note the applicant sees, and matriculate approved candidates into a matric number.

**Documents (new)** — Applicants and students upload passport, O'Level result, birth/age declaration, indigene letter and certificates. Files are private; only the owner and reviewing staff can see them. Each file carries pending / accepted / rejected with a reason.

**Fees (new)** — Each person sees what they owe, the college bank details, and uploads a transfer or teller receipt. The bursary verifies or rejects it; a verified payment produces a numbered printable receipt and reduces the balance. Bursary and registry manage the fee list and bank accounts.

**Course registration (new, now switched on)** — Students see courses for their programme, level and current semester, register within a 24 credit-unit limit, drop a course that is still pending, and print a course form.

**Academics (already working, untouched)** — 2,435 student records, 521 courses, 932 course offerings, 54,901 results, the lecturer → HOD → dean → registry → publish approval chain, the official FUDMA/AKCOE result sheet on screen and in PDF/Word exports, bulk result upload from PDF, Word, Excel and CSV, transcripts, GPA/CGPA and academic standing, graduation lists, exam timetable, announcements, audit log, users and roles, staff onboarding with login emails, matric-number student login and first-login password change.

## What is not usable yet (needs your data, not code)

1. **No bank account is saved** — the Fees page has nowhere to send money until you add at least one account (bank, account name, number).
2. **No fee amounts are saved** — no application fee, acceptance fee or school fees exist, so everyone's balance reads zero.
3. **Course registration is closed** — the current semester (2025/2026, First Semester) has registration switched off with no open/close dates, so students see nothing to register.
4. **No announcements published** — the news area on the public site and the portal is empty.
5. **Only one bursary account exists** — payment verification stops if that person is away.

## What needs fixing or finishing in the app

1. **Receipt numbering can collide** — two receipts verified at the same instant can be given the same serial. Needs a proper counter.
2. **Applications and payments are not linked to a session by default** — an applicant's fee should attach to the entry session automatically instead of being chosen manually.
3. **The required document list is hardcoded** — you cannot change it without a code change; it should be editable by registry.
4. **No notifications on the new flows** — applicants aren't emailed or notified when a document is rejected, an application is decided, or a payment is verified.
5. **Registration is not tied to fee clearance** — the balance is shown as a warning only; whether it should block registration is your call.
6. **Public site content** — programme pages, fee schedule and admission requirements are still generic text rather than your real figures and wording.
7. **Untested at scale on live devices** — the new pages have been checked in a browser here, but not by a real applicant on a phone with a slow connection.

## Suggested order of work

1. Enter bank account, fee items, and open the registration window (data entry, no code).
2. Fix receipt numbering and auto-link session on applications/payments.
3. Add notifications/emails for document review, admission decision, payment verification.
4. Make the required-document list editable by registry.
5. Decide and implement whether unpaid fees block course registration.
6. Replace public-site placeholder content with real programme, fee and requirement details.
7. End-to-end trial with 3-5 real applicants before announcing.

## Technical notes

- New tables: `documents`, `fee_items`, `bank_accounts`, `payment_proofs` (private `documents` storage bucket, owner-scoped RLS plus staff read via `has_any_role`).
- New server functions: `documents.functions.ts`, `fees.functions.ts`, `registration.functions.ts`, all under `requireSupabaseAuth`.
- Receipt serial currently `COUNT(*) + 1` inside `next_receipt_serial`; replace with a sequence or a serial table keyed by year, taken inside the verifying transaction.
- 12 pre-existing SECURITY DEFINER linter warnings remain on older functions; unrelated to this round but worth a pass before launch.
- `results`, `result_history`, approval stages, grading and the official sheet layout were not modified.
