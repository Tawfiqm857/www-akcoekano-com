export type PortalAuthUser = {
  id: string;
  email?: string | null;
} | null | undefined;

/** Portal entry depends only on a valid signed-in session, not an email allowlist. */
export function hasPortalSession(user: PortalAuthUser): boolean {
  return Boolean(user?.id);
}