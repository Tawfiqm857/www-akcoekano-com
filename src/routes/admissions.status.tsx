import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Circle, Download, FileText, Loader2, Printer, RefreshCw, XCircle } from "lucide-react";
import { SiteLayout } from "@/components/site/SiteLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { TIMELINE } from "@/lib/admissions-frontend";
import { getMyApplication } from "@/lib/admissions.functions";
import akceLogo from "@/assets/akce-logo.asset.json";

const SITE_URL = "https://www.akcoekano.com";
const TITLE = "Admission status — Aminu Kano College of Education";
const DESC =
  "Track your AKCOE admission application: screening, departmental review, offer of provisional admission and matriculation.";

export const Route = createFileRoute("/admissions/status")({
  component: StatusPage,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: SITE_URL + "/admissions/status" }],
  }),
});

const STAGE: Record<string, number> = {
  pending: 0,
  under_review: 2,
  approved: 3,
  rejected: 1,
  matriculated: 4,
};

function StatusPage() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSignedIn(!!data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSignedIn(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const getMine = useServerFn(getMyApplication);
  const { data: app, isLoading } = useQuery({
    queryKey: ["my-application"],
    queryFn: () => getMine(),
    enabled: signedIn,
  });

  return (
    <SiteLayout>
      <section className="bg-mesh -mt-16 pb-28 pt-32 sm:-mt-20 sm:pt-40">
        <div className="mx-auto max-w-4xl px-4">
          <span className="inline-flex rounded-full glass-dark px-4 py-1.5 text-[11px] uppercase tracking-[0.24em] text-white/80">
            Application tracker
          </span>
          <h1 className="mt-6 font-serif text-3xl font-bold text-white text-balance-tight sm:text-5xl">
            Your admission status
          </h1>
        </div>
      </section>

      <div className="mx-auto -mt-20 max-w-4xl px-4 pb-24">
        {!ready || (signedIn && isLoading) ? (
          <div className="glass-panel grid place-items-center rounded-3xl py-20">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : !signedIn ? (
          <Notice
            title="Sign in to see your status"
            body="Your application lives in your applicant account. Sign in on the application page to view its progress."
            cta="Sign in"
          />
        ) : !app ? (
          <Notice
            title="No application found"
            body="You have not started an application yet. Begin one and its progress will appear here."
            cta="Start an application"
          />
        ) : (
          <Detail app={app} />
        )}
      </div>
    </SiteLayout>
  );
}

function Notice({ title, body, cta }: { title: string; body: string; cta: string }) {
  return (
    <div className="glass-panel rounded-3xl p-10 text-center">
      <FileText className="mx-auto h-8 w-8 text-gold" />
      <h2 className="mt-5 font-serif text-2xl font-bold text-primary">{title}</h2>
      <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">{body}</p>
      <Link to="/admissions/apply"><Button className="mt-7 rounded-full">{cta}</Button></Link>
    </div>
  );
}

type App = Awaited<ReturnType<typeof getMyApplication>>;

function Detail({ app }: { app: NonNullable<App> }) {
  const stage = STAGE[app.status] ?? 0;
  const rejected = app.status === "rejected";
  const offered = app.status === "approved" || app.status === "matriculated";
  const programme = (app.programme as unknown as { code: string; name: string } | null);
  const session = (app.session as unknown as { name: string } | null)?.name ?? "—";
  const reference = `AKCOE/APP/${new Date(app.created_at).getFullYear()}/${app.id.slice(0, 6).toUpperCase()}`;

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-3xl p-6 sm:p-8">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 sm:flex sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Reference</div>
            <div className="mt-1 truncate font-mono text-lg font-bold text-primary">{reference}</div>
          </div>
          <Badge className={`shrink-0 capitalize ${rejected ? "bg-destructive text-destructive-foreground" : offered ? "bg-gold text-gold-foreground hover:bg-gold" : ""}`}
            variant={rejected || offered ? "default" : "secondary"}>
            {app.status.replace("_", " ")}
          </Badge>
        </div>
        <div className="mt-6 grid gap-4 border-t pt-6 text-sm sm:grid-cols-2">
          <Info label="Applicant" value={app.full_name} />
          <Info label="Programme" value={programme ? `${programme.code} — ${programme.name}` : "—"} />
          <Info label="Session" value={session} />
          <Info label="Email" value={app.email} />
          <Info label="Submitted" value={app.submitted_at ? new Date(app.submitted_at).toLocaleString() : "Not yet submitted"} />
          <Info label="Matriculation number" value={app.matric_number ?? "—"} />
        </div>
        {app.review_notes ? (
          <div className="mt-6 rounded-2xl border bg-card p-4 text-sm">
            <div className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Note from the Admissions Office</div>
            <p className="mt-2">{app.review_notes}</p>
          </div>
        ) : null}
      </div>

      <div className="rounded-3xl border bg-card p-6 sm:p-8">
        <h2 className="font-serif text-xl font-bold text-primary">Progress</h2>
        <div className="relative mt-8 pl-10">
          <div className="absolute left-[13px] top-2 h-[calc(100%-1.5rem)] w-px bg-border" />
          <motion.div
            className={`absolute left-[13px] top-2 w-px ${rejected ? "bg-destructive" : "bg-gold"}`}
            initial={{ height: 0 }}
            animate={{ height: `${(stage / (TIMELINE.length - 1)) * 100}%` }}
            transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
          />
          <ul className="space-y-8">
            {TIMELINE.map((t, i) => {
              const done = i <= stage;
              const failed = rejected && i === stage;
              return (
                <motion.li
                  key={t.key}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.12 * i, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  className="relative"
                >
                  <span className="absolute -left-10 grid h-7 w-7 place-items-center rounded-full bg-card">
                    {failed ? <XCircle className="h-6 w-6 text-destructive" />
                      : done ? <CheckCircle2 className="h-6 w-6 text-gold" />
                      : <Circle className="h-5 w-5 text-muted-foreground" />}
                  </span>
                  <div className={`font-semibold ${done ? "text-primary" : "text-muted-foreground"}`}>{t.label}</div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {failed ? "Your application was not successful at this stage." : t.desc}
                  </p>
                </motion.li>
              );
            })}
          </ul>
        </div>
      </div>

      {offered ? (
        <div className="print-sheet rounded-3xl border bg-card p-6 sm:p-8">
          <div className="no-print grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
            <h2 className="min-w-0 font-serif text-xl font-bold text-primary">Provisional admission letter</h2>
            <Button variant="outline" className="shrink-0 rounded-full" onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
          </div>

          <div className="mt-6 rounded-2xl border p-6 sm:p-10">
            <div className="flex items-center gap-4 border-b pb-6">
              <img src={akceLogo.url} alt="" aria-hidden className="h-14 w-14 rounded-lg bg-white object-cover p-0.5" />
              <div className="min-w-0">
                <div className="font-serif text-lg font-bold text-primary">Aminu Kano College of Education</div>
                <div className="text-xs text-muted-foreground">
                  Airport Road, Kano, Kano State, Nigeria · Office of the Registrar
                </div>
              </div>
            </div>
            <div className="mt-6 space-y-4 text-sm leading-relaxed">
              <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                <span>Ref: {reference}</span>
                <span>{app.reviewed_at ? new Date(app.reviewed_at).toLocaleDateString() : new Date().toLocaleDateString()}</span>
              </div>
              <p className="font-semibold">Dear {app.full_name},</p>
              <p className="font-serif text-base font-bold text-primary">
                OFFER OF PROVISIONAL ADMISSION — {session} SESSION
              </p>
              <p>
                I am pleased to inform you that, following the consideration of your application, you have been offered
                provisional admission into <strong>{programme?.name ?? "your selected programme"}</strong> at Aminu Kano
                College of Education for the {session} academic session.
              </p>
              <p>
                This offer is provisional and subject to the verification of your original credentials, payment of the
                prescribed acceptance and school fees, and completion of registration within the period stipulated by the
                Registry.
              </p>
              {app.matric_number ? (
                <p>Your matriculation number is <strong className="font-mono">{app.matric_number}</strong>.</p>
              ) : null}
              <p>Please accept my congratulations.</p>
              <div className="pt-6">
                <div className="h-10 w-40 border-b border-dashed" />
                <div className="mt-2 text-sm font-semibold">Registrar</div>
                <div className="text-xs text-muted-foreground">Aminu Kano College of Education</div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="no-print flex flex-wrap gap-3">
        <Link to="/admissions/apply">
          <Button variant="outline" className="rounded-full"><RefreshCw className="mr-2 h-4 w-4" /> Open my application</Button>
        </Link>
        {offered ? (
          <Button variant="ghost" className="rounded-full" onClick={() => window.print()}>
            <Download className="mr-2 h-4 w-4" /> Save as PDF
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
      <div className="mt-1 truncate font-medium">{value || "—"}</div>
    </div>
  );
}
