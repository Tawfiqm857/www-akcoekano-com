# Load the Arabic 200 Level Second Semester sheet (2022/2023)

Take the 99 students on the attached official sheet and store their figures so the result sheet in the portal shows exactly what the paper shows. The layout itself is not touched — only data is loaded into it.

## What the file contains

- Institution: Aminu Kano College of Education, Kano — Department: Arabic — Programme: B.A. Arabic — Session 2022/2023, Level 200, Second Semester.
- Eight courses, 2 credit units each: ARA 231, ARA 241, ARA 251, ARA 212, ARA 222, ISL 212, GST 212, GST 232.
- Max Sem 5, Sem Spent 2 for every student.
- One row per student: name, matric number, a score and letter grade per course, Current (TCR, TCE, TGP, GPA), Previous (TCR, TCE, TGP, CGPA), Cumulative, and a Remark (PASS, or a carry-over note such as "CO: ARA241").

## How it will be loaded

- Each student is matched by matric number (form FUDMA/AKCOE/22/ARA/nnnn). Any student on the sheet who is not yet on record is created under Arabic / B.A. Arabic / Level 200 with the name from the sheet, so no row is dropped.
- Each course score is stored as the student's total for that course together with the letter grade printed on the sheet, exactly as written — nothing is recomputed, rescaled or split into CA and exam.
- Where a score is already stored for the same student and course in this semester, the sheet's figure replaces it, since the sheet is the official record.
- The per-student Current, Previous and Cumulative figures and the GPA/CGPA are stored as the recorded semester figures for that student, so the sheet's own totals appear rather than derived ones.
- The Remark is stored verbatim from the sheet, including carry-over notes.
- Max Sem 5 / Sem Spent 2 are saved as the sheet's Max Std / Open values for Arabic, Level 200, Second Semester.

## After loading

- A short summary in chat: students matched, students created, scores inserted vs replaced, and anything on the sheet that could not be read.
- The sheet is then viewable at Results Archive filtered to Arabic / 200 / Second Semester, and the PDF and Word downloads reproduce the same page.

## Technical notes

- Extract the four page tables from the parsed PDF into a checked CSV (matric, name, course code, score, grade, TCR/TCE/TGP/GPA per block, remark) and verify 99 students x 8 courses = 792 score cells before writing anything.
- Data writes only, no schema change: `students` (insert missing), `course_registrations` + `results` (upsert by student + offering, `total_score`, `raw_total`, `grade`, `grade_point`, `status_code = 'OK'`, published), `gpa_records` (semester GPA, credit units, grade points, CGPA), `sheet_layouts` (max std / open) for this department-level-semester.
- Semester scope: the 2022/2023 session's second-semester (contact 4) row, which already carries existing rows for these eight courses; offerings are created only where missing.
- Remark text needs a place to live: the current sheet reads REMARK from the student `standing` enum, which cannot hold "CO: ARA241". Add a nullable text remark column on `gpa_records` and have the sheet read it, falling back to standing when empty — the only structural change, and it renames nothing.
