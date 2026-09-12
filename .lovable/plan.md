# Final stretch to go-live: code work only

Data-entry items (bank account, fee amounts, opening registration, announcements, second bursary account) are left to staff via the portal screens. This plan covers only the remaining code and verification work.

## 1. Notifications on the new flows

- In-app notification (reusing the existing `notifications` table) plus email where an address exists, triggered when:
  - a document is accepted or rejected (with the reviewer's reason),
  - an application is approved or rejected,
  - a payment proof is verified (with receipt number) or rejected.
- A bell/unread entry appears in the portal; emails reuse the existing branded email templates.

## 2. Fee-clearance rule for course registration

- Add a per-semester toggle (registry/admin controlled): whether an unpaid balance blocks course registration.
- Enforced server-side in `registration.functions.ts` — not just a UI warning.

## 3. Public-site content

- Replace generic programme, fee-schedule and admission-requirement wording on the public pages with a structure ready for the college's real figures (placeholders clearly marked where figures are still needed).

## 4. Final security pass

- Review and fix the 11 remaining SECURITY DEFINER linter warnings on older database functions (set `search_path`, confirm role checks).

## Technical notes

- No new tables for notifications (existing `notifications` table); the fee-clearance toggle adds one boolean column on `semesters`.
- Server functions involved: `documents.functions.ts`, `admissions.functions.ts`, `fees.functions.ts`, `registration.functions.ts`.
- Nothing here touches results, the approval chain, grading, or the official sheet layout.
