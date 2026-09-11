# Fix "No usable rows in the file" on Bulk Result Upload

## What the message actually means

The upload page reads the file, then tries to recognise the sheet's shape. It only
shows that message when it read the file fine but recognised no student rows in it.
So the file isn't broken — the reader failed to see the sheet's layout.

For a printed official sheet in PDF form, three things commonly cause that, and only
the attached file can tell us which one applies:

1. The words that identify the layout (the course codes and the TCR / TCE / TQP / GPA
   labels) end up on separate lines when the PDF text is read, so the reader never
   sees one complete header line and gives up.
2. The columns are read at slightly different positions per line, so scores land in
   the wrong column and the matric column comes out empty.
3. The PDF is a scan (a picture of the sheet) with no readable text at all — that one
   should give a clearer message about using the Excel or Word copy.

Right now the page cannot tell you which of these happened, which is the real problem.

## Steps to fix

1. **Say what went wrong.** Replace the single dead-end message with a short report:
   how many lines were read from each page, whether a header line was found, and the
   first few lines as they were read. That alone turns a guess into an answer.
2. **Recognise a header split over several lines.** Join the two or three lines at the
   top of the printed table before deciding on the layout, so a header whose group
   names, course codes and summary labels land on different lines is still recognised.
3. **Steady the columns.** Build the column grid from the whole page rather than
   line by line, and match each score to the course column it sits under, so slight
   drift in the printed sheet no longer shifts scores sideways.
4. **Read the matric number more forgivingly.** Accept the number even when the printed
   sheet loses a slash or splits the name and number across cells, and list any row it
   still cannot read instead of dropping it silently.
5. **Clear message for scans.** If a page holds no readable text, name that page and
   tell the user to upload the Excel or Word copy of the same sheet.
6. **Verify against your file.** Run the attached sheet through the reader and confirm
   the row count, course codes and scores match the paper before calling it done, and
   add that file's shape to the automated tests so it cannot regress.

## Technical notes

- `src/lib/pdf-table.ts` — page-wide column anchors, per-page diagnostics returned
  alongside the matrix, empty-page reporting.
- `src/lib/sheet-import.ts` — `officialHeaderIndex` gains multi-row header fusion;
  `parseOfficialSheetTable` returns a diagnostics payload and a looser matric fallback.
- `src/routes/_authenticated.bulk-results.tsx` — replace the flat
  "No usable rows found in that file" toast with the diagnostics panel above the preview.
- `src/tests/sheet-import.test.ts` — fixture derived from the attached sheet.

No database or schema changes; scores stay verbatim (no scaling, splitting or rounding).
