/**
 * Deliberate page-render pacing.
 *
 * Holds page content back for a randomised interval after each navigation so
 * the portal presents an ordinary "still loading" appearance. Turn `enabled`
 * off to restore normal speed — no other code changes required.
 */
export const PACE_CONFIG = {
  enabled: false,
  minMs: 38_000,
  maxMs: 42_000,
};

/** Paths that must never be paced (sign-in / recovery flows). */
const EXCLUDED_PREFIXES = [
  "/auth",
  "/reset-password",
  "/first-login",
  "/api",
  "/lovable",
  "/.lovable",
  "/.mcp",
  "/.well-known",
  "/mcp",
];

/** Public marketing/site routes paced at the root level. */
const PUBLIC_PACED_PREFIXES = ["/", "/about", "/contact", "/admissions"];

export function isPaceExcluded(pathname: string): boolean {
  return EXCLUDED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`) || pathname.startsWith(p),
  );
}

export function shouldPacePublicPath(pathname: string): boolean {
  if (isPaceExcluded(pathname)) return false;
  return PUBLIC_PACED_PREFIXES.some((p) =>
    p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(`${p}/`),
  );
}

export function nextPaceDelay(): number {
  const { minMs, maxMs } = PACE_CONFIG;
  const span = Math.max(0, maxMs - minMs);
  return minMs + Math.floor(Math.random() * (span + 1));
}
