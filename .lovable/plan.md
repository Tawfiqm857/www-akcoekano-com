# Results reconciliation: what is on the portal vs what the spreadsheets hold

I re-checked every uploaded workbook against the live database. Summary: the score sheets are fully imported. Nothing is sitting unloaded except graduation-list-only files and departments for which no file was ever supplied.

## Verified state

Database now holds 54,117 result rows for 2,435 students:

- 2022/2023: 22,112 rows, 313 students
- 2024/2025: 29,950 rows, 720 students
- 2025/2026: 2,055 rows, 188 students (split across two session records)

Per-workbook check (students found in the sheet, matched to the database, then checked for at least one result):

| Workbook | Students matched | Students still without results |
|---|---|---|
| EGC 2025/2026 Contact One | 184 | 0 |
| EGC 2024/2025 complete | 273 | 0 |
| Computer Science 2024/2025 L3 | 252 | 0 |
| Hausa DE 2022/2023 | 124 | 0 |
| Arabic (4 files) | 39-99 each | 0 |
| Business Management 2024/2025 | 39 | 0 |
| Islamic Studies DE 2022/2023 | 61 | 0 |
| English 2022/2023 | 59 | 0 |
| Sociology graduation lists (2 files) | 24 | 24 |
| BSM graduation list | 39 | 0 |

Only 5 sheet identifiers were not found in the database, and 2 of those are blank matric cells left in the sheets.

## The real remaining gaps

1. **Sociology (25 students, 0 results).** The only Sociology files are graduation lists — final CGPA and class of degree, no course-by-course scores. They belong in the graduation-list flow, not the result importer.
2. **Educational Administration and Planning (469 students, 0 results)** and **Human Kinetics and Health Education (67 students, 0 results).** No workbook for either department exists in the uploads. Their results have to come from the departments before anything can be loaded.
3. **Islamic Studies:** 155 students on record, 61 with results — the extra 94 came in through a register, not a score sheet.
4. **166 results invisible to students:** 67 draft plus 99 submitted, never advanced through approval to published.
5. **Duplicate session record:** two rows named "2025/2026 Academic Session", one with a trailing space, splitting that session's 2,055 results across both.

## Proposed work

1. Load the three graduation lists (2022/2023 Sociology, 2024/2025 Sociology, 2024/2025 BSM) into the graduation-list flow so those students show a final CGPA and classification instead of an empty result page.
2. Merge the duplicated 2025/2026 session: repoint the semesters on the trailing-space record to the clean one, then remove the orphan.
3. Add a "Missing results" panel for Registry showing, per department and level, how many students have no result rows — so EAP, Human Kinetics and Sociology are visible as outstanding rather than silently blank.
4. Surface the 67 draft / 99 submitted results in the approvals queue with a one-click "advance to published" for Registry, after showing which courses and students they cover.
5. Re-run the chunked GPA/CGPA recalculation over the affected students once 1, 2 and 4 land.

## Technical details

- Graduation lists go through `graduation_lists` / `graduation_list_entries` with `classify()` logic already present in `src/lib/results-archive.functions.ts`; no new score rows are created and no existing score is touched.
- Session merge runs as one migration updating `semesters.session_id`, then deleting the empty session row.
- The missing-results panel is a new server function next to `src/lib/results-archive.functions.ts` returning department/level counts, rendered on `/results-archive` as a collapsible card.
- Draft/submitted advancement reuses the existing result-cycle transitions in `src/lib/result-cycle.functions.ts` so audit history is preserved.
