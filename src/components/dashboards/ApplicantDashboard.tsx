import type { PortalUser } from "@/lib/portal.functions";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Circle, FileText, Loader2, Wallet } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DashboardHero } from "@/components/dashboards/widgets/DashboardHero";
import { getMyApplication } from "@/lib/admissions.functions";
import { APPLICANT_DOCUMENTS, listMyDocuments } from "@/lib/documents.functions";

export function ApplicantDashboard({ user }: { user: PortalUser }) {
  const getApp = useServerFn(getMyApplication);
  const listDocs = useServerFn(listMyDocuments);

  const { data: app, isLoading } = useQuery({ queryKey: ["my-application"], queryFn: () => getApp() });
  const { data: docs } = useQuery({ queryKey: ["my-documents"], queryFn: () => listDocs() });

  const required = (APPLICANT_DOCUMENTS as unknown as { type: string; label: string; required: boolean }[])
    .filter((d) => d.required);
  const uploaded = new Set((docs ?? []).map((d) => d.doc_type));
  const missing = required.filter((d) => !uploaded.has(d.type));

  const steps = [
    { done: !!app, label: "Application form completed", to: "/apply", cta: app ? "Open form" : "Start now" },
    { done: missing.length === 0, label: `Documents uploaded${missing.length ? ` — ${missing.length} still needed` : ""}`, to: "/documents", cta: "Upload" },
    { done: !!app?.submitted_at, label: "Application submitted for review", to: "/apply", cta: "Submit" },
    { done: app?.status === "approved" || app?.status === "matriculated", label: "Offer of provisional admission", to: "/apply", cta: "Awaiting decision" },
  ];

  return (
    <div className="space-y-6">
      <DashboardHero
        eyebrow="Admissions"
        title={`Hello, ${user.full_name ?? user.email}`}
        subtitle="Complete each step below. The Admissions Office reviews your file once your documents are in."
      />

      <Card className="rounded-2xl">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="font-serif">Your admission checklist</CardTitle>
            <CardDescription>Track exactly what is left to do.</CardDescription>
          </div>
          {app ? <Badge variant="secondary" className="capitalize">{app.status.replace("_", " ")}</Badge> : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : steps.map((s) => (
            <div key={s.label} className="flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm">
              {s.done ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Circle className="h-5 w-5 text-muted-foreground" />}
              <span className={`min-w-0 flex-1 ${s.done ? "" : "font-medium"}`}>{s.label}</span>
              {!s.done ? (
                <Link to={s.to}><Button size="sm" variant="outline" className="rounded-full">{s.cta}</Button></Link>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="font-serif flex items-center gap-2"><FileText className="h-5 w-5 text-primary" />Documents</CardTitle>
            <CardDescription>Passport, O'Level result and supporting credentials.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/documents"><Button variant="outline" className="rounded-full">Manage documents</Button></Link>
          </CardContent>
        </Card>
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="font-serif flex items-center gap-2"><Wallet className="h-5 w-5 text-primary" />Fees & payments</CardTitle>
            <CardDescription>Bank transfer details and proof of payment.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/fees"><Button variant="outline" className="rounded-full">Open fees</Button></Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
