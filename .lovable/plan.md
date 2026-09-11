# Read any result sheet automatically, whatever its layout

## Where the current problem is (confirmed from your file)

I read `ARABIC_SECOND_SMT_200_LEVEL_22-23.pdf` (4 pages) with the same reader the upload
page uses. The file is fine — it holds real, readable text. The reader is what fails:

1. **Course codes are printed across two lines.** One line holds
   `ARA ARA ARA ARA ARA ISL GST GST`, the next holds `231 241 251 212 222 212 212 232`.
   The heading is spread over four lines in all, and the reader insists on finding one
   single line that carries both a course code and the summary labels.
2. **A student is not one line of text.** Name, matric number, marks, letter grades and
   summary figures come out on two or three separate lines and not in left-to-right
   order, so no complete student row is ever seen.

Hence "No usable rows in the file" instead of a preview.

## Will the layout-agnostic idea work?

Yes, with one honest limit. Finding rows and columns automatically is the right fix, and
it is what this plan now does: the reader works from where things are printed on the page,
not from lines of text, so any column order, any number of courses, extra columns and
multi-line headings all read correctly. What no reader can do reliably is *guess* meaning
when a sheet is genuinely ambiguous — e.g. two unlabelled number columns where one is a
mark and one is a credit unit. So the plan pairs automatic detection with a one-screen
confirmation: the portal shows the columns it found and what it thinks each one is, and
you correct anything it got wrong before previewing. In practice sheets like yours need
no correction; unusual ones stay importable instead of failing outright.

## What gets built

1. **Position-based page reading.** Rebuild the reader to cluster printed text into rows
   and columns by position, so a heading split over several lines stacks into one column
   name (`ARA` over `231` becomes `ARA231`, with the credit unit above it) and each
   student's continuation line joins their own row.
2. **Automatic column recognition.** Classify every detected column by its heading and
   its contents: S/N, name, matric number, course score, credit unit, letter grade,
   TCR / TCE / TGP / GPA, CCR / CCE / CGP / CGPA, Max Sem, Sem Spent, remark. Anything
   that looks like a course code becomes a course column whatever position it sits in.
3. **Automatic sheet information.** Read Session, Faculty, Level, Department, Programme
   of Study and Semester from the labelled block at the top, and use level plus semester
   to set the contact/semester number rather than guessing.
4. **A confirm-mapping screen.** Before the preview, show the detected columns with the
   first few rows underneath, and let you change any column's meaning or mark it as
   ignored. Confirmed mappings are remembered per department and level, so the same
   sheet shape imports without questions next time.
5. **Publish through the official layout.** Imported rows feed the existing official
   sheet used on screen and in the PDF and Word exports, so the portal shows the result
   in the standard layout no matter how the uploaded file was arranged.
6. **Scores stay verbatim.** Marks are stored exactly as printed, letter grades are read
   only as a cross-check, and any mismatch between a printed grade and the stored grading
   scale is reported rather than corrected silently.
7. **Never fail silently.** Instead of the dead-end message, show what was read: pages,
   columns, students, and each row that could not be read and why. (Your sheet's first
   student has no matric number printed — that row will be listed for attention.)
8. **Scans still need a text copy.** A PDF that is only a picture of the sheet says so
   plainly and asks for the Excel or Word version.
9. **Verified against your file.** Confirm 4 pages, 8 courses (ARA231, ARA241, ARA251,
   ARA212, ARA222, ISL212, GST212, GST232, 2 units each) and every student's marks match
   the paper, then keep that as an automated test so it cannot regress.

## What this does not touch

- No stored result, grade, GPA/CGPA, transcript or approval record is altered — all the
  work is in how an uploaded file is read, before anything is written.
- No database changes beyond remembering confirmed column mappings.
- Records already in the archive stay exactly as they are, including the Arabic 200 Level
  second semester results loaded earlier.
- Excel, Word and CSV uploads keep working, and the older CA / EXAM / TOTAL sheets are
  still recognised.
- Nothing is saved until you press commit; the preview shows exactly what would be
  written first.

## Technical notes

- `src/lib/pdf-table.ts` — position clustering into row bands and column bands, multi-line
  header fusion, per-page diagnostics, information-block key/value extraction.
- New `src/lib/sheet-detect.ts` — column classifier (heading text plus content shape)
  producing a `ColumnMap`, shared by PDF, Excel, Word and CSV input.
- `src/lib/sheet-import.ts` — parse rows from a `ColumnMap` instead of fixed layouts;
  keep `parseMatrixTable` as a fallback; return diagnostics.
- `src/routes/_authenticated.bulk-results.tsx` — mapping confirmation step before the dry
  run, plus the diagnostics panel replacing the "No usable rows" toast.
- `sheet_layouts` — store the confirmed mapping per department/level for reuse.
- `src/tests/sheet-import.test.ts` — fixtures from this Arabic sheet and a reordered
  variant to prove layout independence.
