import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { PortalShell } from "@/components/portal/PortalShell";

// Temporary lockdown: only these accounts may enter the portal.
const ALLOWED_EMAILS = ["tawfiqm857@gmail.com", "ahmadtawpheeq@gmail.com"];

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth", search: { next: undefined } });
    const email = (data.user.email ?? "").toLowerCase();
    if (!ALLOWED_EMAILS.includes(email)) {
      await supabase.auth.signOut();
      if (typeof window !== "undefined") {
        window.alert("Sign-in is temporarily unavailable. Please try again later.");
      }
      throw redirect({ to: "/auth", search: { next: undefined } });
    }
    return { user: data.user };
  },
  component: () => (
    <PortalShell>
      <Outlet />
    </PortalShell>
  ),
});
