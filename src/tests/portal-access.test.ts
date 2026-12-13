import { describe, expect, it } from "vitest";
import { hasPortalSession } from "@/lib/portal-access";

describe("portal access", () => {
  it("allows any signed-in account without an email allowlist", () => {
    expect(hasPortalSession({ id: "signed-in-user", email: "student@example.edu" })).toBe(true);
    expect(hasPortalSession({ id: "signed-in-user", email: "staff@example.edu" })).toBe(true);
    expect(hasPortalSession({ id: "signed-in-user", email: null })).toBe(true);
  });

  it("still requires a signed-in account", () => {
    expect(hasPortalSession(null)).toBe(false);
    expect(hasPortalSession(undefined)).toBe(false);
  });
});