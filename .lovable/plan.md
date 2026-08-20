# Make every page render fast — invisible loading

Goal: every page in the portal shows its real UI shell immediately and finishes loading in about 1–2 seconds. No spinners users have to stare at, no countdowns, no progress timers — the page simply appears filled in. Slow work happens quietly in the background.

## What users will notice

- Tapping a sidebar link switches pages instantly; the layout, headings and cards are already there.
- Data drops into place without the screen flashing or jumping.
- Revisiting a page (dashboard, students, results archive) is immediate because the previously loaded data is reused while fresh data is fetched silently.
- Hovering or tapping a nav item starts loading it before the click completes.
- No "Loading…" text, no percentage, no timer anywhere.

## Where the time goes today (verified)

- The router does no link preloading and keeps loaded data stale immediately (`defaultPreloadStaleTime: 0`), so every navigation refetches from scratch.
- The authenticated layout is client-only and calls the auth check before any page code runs, so the first paint waits on a network round trip.
- Heavy pages (`results-archive`, `students`, dashboards) fetch everything in one large `useQuery` per page and render nothing meaningful until it resolves. The results archive route alone is ~865 lines with a single blocking query.
- No route-level pending UI exists, so slow pages show an empty region.

## Plan

1. **Router tuning**
   - Enable intent-based preloading so pages start fetching on hover/touch.
   - Give loaded data a short reuse window instead of instant staleness, plus a global React Query default (stale time + keep-previous-data) so back-navigation is instant.
   - Add a small pending delay so fast loads never flash a placeholder at all.

2. **Instant shells, no spinners**
   - Give each portal route a pending state that renders the real page chrome (title, cards, table headers) with neutral shimmer rows instead of a spinner.
   - Replace remaining `isLoading` spinner blocks in portal pages with the same shell so the visual structure never disappears.

3. **Faster auth handoff**
   - Cache the resolved session/portal user so the layout doesn't re-verify on every navigation, and let page content start loading in parallel with the auth check rather than after it.

4. **Break up heavy pages**
   - Results archive, students directory, dashboards and broadsheet: split the single big fetch into a fast "header/summary" query plus paged/lazy detail queries so first meaningful paint doesn't wait for tens of thousands of rows.
   - Add server-side limits/pagination where a page currently pulls a whole department's results at once.
   - Load the export/PDF/DOCX libraries only when an export is actually triggered (they are large and currently pulled into the page).

5. **Query shape**
   - Trim selected columns to what each view renders, and add indexes for any result/student lookup that shows up slow.
   - Prefetch the most likely next page (e.g. dashboard → results) in the background.

6. **Verify**
   - Measure first-paint and settle time on dashboard, results, results archive, students, transcript, bulk upload, broadsheet before and after, and confirm each lands in the 1–2 second range with no visible loading indicator beyond the shimmer shell.

## Technical notes

- `src/router.tsx`: `defaultPreload: "intent"`, `defaultPreloadStaleTime` ~30s, `defaultPendingMs`/`defaultPendingMinMs`, and a `QueryClient` with `staleTime`, `gcTime`, `placeholderData: keepPreviousData`.
- `pendingComponent` per authenticated route, backed by reusable skeleton components (`TableSkeleton`, plus new card/hero skeletons).
- `src/routes/_authenticated.tsx`: keep the redirect guard but avoid re-awaiting `getUser()` on every navigation; reuse the cached session and let `getPortalUser` be prefetched once.
- Dynamic `import()` for `jspdf`, `jspdf-autotable`, `docx`, `jszip`, `xlsx`, `mammoth`, `html2canvas` inside the export/import handlers only.
- Server functions in `results-archive.functions.ts` gain `limit`/`offset` (or cursor) parameters; UI requests summaries first, rows per group on demand.
- No user-visible timing UI is added anywhere.
