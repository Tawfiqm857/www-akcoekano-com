# Screenshot walkthrough deck of the whole portal

Produce a downloadable file that shows a picture of every page in the portal, with a short caption explaining what each page is for and who uses it. Real live data is shown as it currently appears.

## What you get

- A PowerPoint file (`akcoe-portal-walkthrough.pptx`) saved to your documents, plus a PDF version of the same deck for easy viewing and printing.
- One slide per screen: a full picture of the page, its name, who it is for, and 2-3 lines on what can be done there.
- A spoken script on every slide: a short read-aloud paragraph explaining the screen, who uses it and what they do there. It lives in the slide's notes area (presenter view, printable as notes pages) so the deck doubles as a training script; the PDF version prints the script under each picture.
- Section dividers so the deck reads as a tour: Public site → Applicant → Student → Lecturer → Examination Officer → Registry / Admin → Bursary → Shared pages.

## Pages captured

Public: home, about, contact, admissions overview, application form, application status, sign in, password reset.

Applicant: dashboard, my application (each of the five steps), documents, fees.

Student: dashboard, results, transcript, academic standing, course registration, fees, documents, profile, announcements, exam schedule.

Lecturer: dashboard, teaching, upload results, broadsheet, scoped results.

Examination Officer: dashboard, approvals, result cycle, results archive (official sheet layout), bulk results upload, exam officers.

Registry / Admin: dashboard, applications review, students list, one student record, courses, departments, allocations, users and roles, administration (including the editable document requirements), audit logs, reports, graduation, announcements, imports.

Bursary: dashboard, fees management (fee items, bank accounts, payment proofs).

Where a page has an important second state (a dialog such as application review, an expanded official result sheet, an empty page with no data yet), an extra slide captures it.

## How it will be done (technical)

- A Playwright script drives the running app at `localhost:8080`, signs in per role by minting a session for a real account holding that role, visits each route, waits for content to settle, and saves a 1600x1000 desktop screenshot per page. Pages with no data yet (fees, announcements) are captured as-is and labelled.
- Role accounts are picked from existing users in the database by their assigned role; no new accounts or data are created, and nothing in the portal is modified. Actions inside captured screens are limited to opening read-only dialogs.
- A Python script (python-pptx) builds the deck from the images plus a caption table, then the deck is converted to PDF; every slide is rendered to an image and visually checked for clipped or missing content before delivery.
- Output goes to `/mnt/documents` and appears as an attachment in chat.

## Notes

- Screenshots contain real student names, matric numbers and results, so the file is not suitable for public sharing. Say the word if you would prefer a version with names blurred.
- Any page that fails to load will still get a slide, marked with what went wrong, rather than being silently dropped.
