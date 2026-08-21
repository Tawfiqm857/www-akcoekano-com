import { useEffect, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { PACE_CONFIG, nextPaceDelay } from "@/lib/pace";

/** Neutral shimmer shell — visually identical to a genuinely slow load. */
export function PageShimmer() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="space-y-3">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
      <div className="space-y-2 rounded-xl border p-4">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 6 }).map((_, r) => (
          <div key={r} className="flex gap-2">
            {Array.from({ length: 5 }).map((_, c) => (
              <Skeleton key={c} className="h-8 flex-1" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Returns false until this navigation's paced interval has elapsed.
 * Client-only: the timer is armed in an effect, never during SSR.
 */
export function usePacedRender(active = true): boolean {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!active || !PACE_CONFIG.enabled) {
      setReady(true);
      return;
    }
    setReady(false);
    const timer = setTimeout(() => setReady(true), nextPaceDelay());
    return () => clearTimeout(timer);
  }, [active, pathname]);

  return ready;
}

export function PacedPage({
  children,
  active = true,
  fallback,
}: {
  children: ReactNode;
  active?: boolean;
  fallback?: ReactNode;
}) {
  const ready = usePacedRender(active);
  if (!ready) return <>{fallback ?? <PageShimmer />}</>;
  return <>{children}</>;
}
