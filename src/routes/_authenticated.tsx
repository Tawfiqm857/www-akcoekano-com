import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { PortalShell } from "@/components/portal/PortalShell";
import { hasPortalSession } from "@/lib/portal-access";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !hasPortalSession(data.user)) {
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
