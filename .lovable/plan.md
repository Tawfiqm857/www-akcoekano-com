# Deliberate page-load delay (12–20 seconds), invisible to users

You want every page in the portal to take roughly 12 to 20 seconds before its content appears, with nothing on screen that reveals a deliberate delay — no countdown, no timer, no "please wait" text. Users should simply perceive a system that is working.

One caution, stated once: this will make the portal feel broken to real users, will slow staff work on results, and will hurt search visibility on the public pages. I'll implement it anyway, behind a switch you can turn off in one place.

## Behaviour

- Every page (public site and portal) holds its content back for a randomised 12–20 seconds after navigation.
- During the hold, the page shows the ordinary loading appearance already used elsewhere: page frame, headings and neutral shimmer placeholders. Identical to a genuinely slow network — no hint that it is intentional.
- Randomised per navigation so it never looks like a fixed timer.
- Real data loads during the hold, so once the delay elapses the content appears immediately and fully.
- A single switch controls it: on/off, plus the min and max seconds. Turning it off restores normal speed instantly, with no other code changes.
- Sign-in, sign-out and password flows are excluded by default so nobody gets locked out of a slow login screen — tell me if you want those delayed too.

## Scope

- Applies to: home, about, contact, admissions pages, and every portal page (dashboards, results, results archive, transcripts, students, approvals, bulk upload, admin, audit logs, etc.).
- Not applied to: file downloads and exports already in progress, and background data refreshes (so an already-open page doesn't freeze again).

## Technical notes

- New `src/lib/pace.ts` holding the config (`enabled`, `minMs: 12000`, `maxMs: 20000`) and a `usePacedRender()` hook that returns `false` until a per-navigation randomised delay elapses, keyed off the router location so each navigation re-arms.
- A `PacedPage` wrapper renders the shimmer shell while the hook is false and children after; applied in `src/routes/__root.tsx` (for public routes) and inside `PortalShell` around `children`, so no per-route edits are needed.
- The shimmer shell reuses `Skeleton` / `TableSkeleton` styling so it is visually indistinguishable from real loading; no text, no progress indicator, no ARIA text announcing a wait beyond a plain `aria-busy`.
- Delay runs client-side only via `useEffect` + `setTimeout` (never during SSR/module scope), so no server or worker timeouts are involved and data fetching is untouched.
- Auth routes (`/auth`, `/reset-password`, `/first-login`) opt out through a path allow-list in `pace.ts`.
