# Make PDF uploads of the official sheet work

## Where the problem is (confirmed from your file)

I read your sheet (`ARABIC_SECOND_SMT_200_LEVEL_22-23.pdf`, 4 pages) with the same
reader the upload page uses. The file is fine — it has real, readable text. The reader
is what fails, for two concrete reasons:

1. **The course codes are printed on two separate lines.** In the PDF text, one line
   holds `ARA ARA ARA ARA ARA ISL GST GST` and the line below holds
   `231 241 251 212 222 212 212 232`. The heading labels are spread over four lines in
   all (`CREDIT UNIT` row, the group names, `S/N … TCR TCE TGP GPA …`, then the numbers).
   The reader looks for one single line containing both a course code and the summary
   labels, finds none, and concludes there is no table.
2. **A student is not one line of text.** Each student's name, matric number, grades,
   scores and summary figures come out on two or three separate lines, and not in
   left-to-right order. Even if the header were found, the reader would not see a
   complete student row, so it would report no usable rows.

That is exactly why you get "No usable rows in the file" instead of a preview.

## How we make the portal accept this layout

Rebuild the PDF reader so it works from the printed positions on the page instead of
from lines of text:

1. **Rebuild the header from position.** Stack the heading lines on top of each other
   by their horizontal position, so `ARA` above `231` becomes the column `ARA231`, and
   the credit-unit figure printed above each code is picked up as that course's unit.
   The same stacking recovers `TCR TCE TGP GPA`, `CCR CCE CGP CGPA`, `MAX. SEM.`,
   `SEM. SPENT` and `REMARK` as separate columns.
2. **Read the information block.** Session, Faculty, Level, Department, Programme of
   Study and Semester are printed as labelled pairs at the top — read them and use the
   level and semester to set the contact/semester number instead of guessing.
3. **Group each student by band, not by line.** Use the S/N number and the vertical
   band it sits in to collect everything belonging to that student, including a name or
   matric number printed on the line below, then assign each value to the column whose
   printed position it falls under.
4. **Take the score, not the letter.** Each course cell carries a mark and its letter
   grade; keep the mark exactly as printed, ignore the letter, and never rescale, split
   or round it.
5. **Report instead of going silent.** Replace the dead-end message with a short
   report: pages read, columns found, students found, and any row it could not read
   (your sheet's first student has no matric number printed, so that row will be listed
   as needing attention rather than dropped quietly).
6. **Keep a clear message for scans.** A PDF that is only a picture of the sheet still
   gets told plainly to upload the Excel or Word copy.
7. **Verify against this file.** Confirm the reader gets 4 pages, 8 courses
   (ARA231, ARA241, ARA251, ARA212, ARA222, ISL212, GST212, GST232 at 2 units each) and
   every student row with matching marks, then lock that in as an automated test.

## What this does not touch

- No stored result, grade, GPA/CGPA, transcript or approval record is altered — the
  work is entirely in how an uploaded file is read, before anything is written.
- No database changes: no new tables, columns or access rules.
- Sheets already in the archive stay exactly as they are, including the Arabic 200 Level
  second semester records loaded earlier.
- Excel, Word and CSV uploads keep working as they do now; the older CA / EXAM / TOTAL
  sheet layout is still recognised too.
- Nothing is saved from any upload until you press commit, and the preview shows exactly
  what would be written first. Uploading the same sheet twice only replaces the same
  student-and-course scores with the identical figures printed on it.

## Technical notes

- `src/lib/pdf-table.ts` — replace line-joining with page-wide column bands from the
  header geometry; return per-page diagnostics and an information-block key/value map.
- `src/lib/sheet-import.ts` — official-layout detector works on a fused multi-line
  header; row assembly keyed on S/N band with a name/matric continuation line; parser
  returns diagnostics.
- `src/routes/_authenticated.bulk-results.tsx` — show the diagnostics report instead of
  the single "No usable rows" toast.
- `src/tests/sheet-import.test.ts` — fixture taken from this Arabic sheet.

No database or schema changes.
