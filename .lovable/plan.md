# Final stretch to go-live: code work only

Data-entry items are left to staff, and everything payment-related (payment notifications, the fee-clearance rule) is explicitly out of scope for now.

## 1. Notifications on admissions and documents

- In-app notification (reusing the existing `notifications` table) plus email where an address exists, triggered when:
  - a document is accepted or rejected (with the reviewer's reason),
  - an application is approved or rejected.
- A bell/unread entry appears in the portal; emails reuse the existing branded email templates.

## 2. Public-site content

- Replace generic programme, fee-schedule and admission-requirement wording on the public pages with a structure ready for the college's real figures (placeholders clearly marked where figures are still needed).

## 3. Final security pass

- Review and fix the 11 remaining SECURITY DEFINER linter warnings on older database functions (set `search_path`, confirm role checks).

## Technical notes

- No new tables (existing `notifications` table is reused).
- Server functions involved: `documents.functions.ts`, `admissions.functions.ts`.
- Nothing here touches results, the approval chain, grading, the official sheet layout, or any payment/fee logic.
