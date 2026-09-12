# Final stretch to go-live: the remaining 15%

The portal's code is essentially complete (~85%). This plan lists what remains to reach 100%, split into what needs your data and what needs a little more code.

## Part 1 — Data you (or staff) enter, no code needed

1. Add at least one college bank account (bank, account name, number) so the Fees page has somewhere to send money.
2. Add fee items: application fee, acceptance fee, school fees per programme/level/session.
3. Open the course-registration window for 2025/2026 First Semester (set open/close dates).
4. Publish a first announcement or two.
5. Create a second bursary account so payment verification never stalls.

## Part 2 — Code changes I make

1. **Notifications on the new flows** — in-app notice (and email where an address exists) when a document is accepted/rejected, an application is decided, and a payment is verified or rejected.
2. **Fee-clearance rule** — after you decide whether unpaid fees block course registration, enforce it (currently it is a warning only).
3. **Public-site content** — replace generic programme/fee/requirement text with the college's real figures and wording (needs your real figures).

## Part 3 — Verification before announcing

1. End-to-end trial with 3-5 real applicants on phones: apply, upload documents, pay, get decided, matriculate, register courses.
2. Final pass on the 11 remaining security-linter warnings on older database functions.

## Technical notes

- Notifications reuse the existing `notifications` table and email-template system; no new tables.
- Fee-clearance enforcement goes into `registration.functions.ts` as a server-side check, with a per-semester toggle so registry controls it.
- Nothing here touches results, the approval chain, grading, or the official sheet layout.
