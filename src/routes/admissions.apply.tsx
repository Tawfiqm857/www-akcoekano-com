import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, CircleCheck, Loader2, LogIn, Save, UserPlus } from "lucide-react";
import { SiteLayout } from "@/components/site/SiteLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { STATES } from "@/lib/admissions-frontend";
import { getMyApplication, listProgrammesForApply, upsertMyApplication } from "@/lib/admissions.functions";
import { DocumentUploader } from "@/components/portal/DocumentUploader";

const SITE_URL = "https://www.akcoekano.com";
const TITLE = "Apply for admission — Aminu Kano College of Education";
const DESC =
  "Complete the AKCOE online admission application: personal details, programme choice, academic qualifications, documents and declaration.";

export const Route = createFileRoute("/admissions/apply")({
  component: ApplyRoute,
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
    links: [{ rel: "canonical", href: SITE_URL + "/admissions/apply" }],
  }),
});

const STEPS = ["Personal", "Programme", "Qualifications", "Documents", "Review"] as const;

type Draft = {
  full_name: string;
  email: string;
  phone: string;
  date_of_birth: string;
  gender: string;
  state_of_origin: string;
  lga: string;
  address: string;
  programme_id: string;
  entry_session_id: string;
  previous_school: string;
  qualification: string;
  exam_type: string;
  exam_year: string;
  subjects: string;
  declaration: boolean;
};

const EMPTY: Draft = {
  full_name: "", email: "", phone: "", date_of_birth: "", gender: "",
  state_of_origin: "", lga: "", address: "",
  programme_id: "", entry_session_id: "",
  previous_school: "", qualification: "", exam_type: "WAEC/SSCE", exam_year: "",
  subjects: "", declaration: false,
};

function ApplyRoute() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSignedIn(!!data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(!!session));
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, []);

  return (
    <SiteLayout>
      <section className="bg-mesh -mt-16 pb-28 pt-32 sm:-mt-20 sm:pt-40">
        <div className="mx-auto max-w-3xl px-4 text-center">
          <span className="inline-flex rounded-full glass-dark px-4 py-1.5 text-[11px] uppercase tracking-[0.24em] text-white/80">
            Online application
          </span>
          <h1 className="mt-6 font-serif text-3xl font-bold text-white text-balance-tight sm:text-5xl">
            Application for admission
          </h1>
          <p className="mt-4 text-sm text-white/70">Aminu Kano College of Education · Admissions Office</p>
        </div>
      </section>

      <div className="mx-auto -mt-20 max-w-3xl px-4 pb-24">
        <div className="glass-panel rounded-3xl p-6 sm:p-10">
          {!ready ? (
            <div className="grid place-items-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          ) : signedIn ? (
            <Wizard />
          ) : (
            <AccountGate />
          )}
        </div>
      </div>
    </SiteLayout>
  );
}

/* ------------------------------ account first ----------------------------- */

function AccountGate() {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/admissions/apply`,
            data: { full_name: fullName.trim() },
          },
        });
        if (error) throw error;
        if (!data.session) { setCheckEmail(true); return; }
        toast.success("Account created");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (checkEmail) {
    return (
      <div className="py-8 text-center">
        <CircleCheck className="mx-auto h-10 w-10 text-gold" />
        <h2 className="mt-4 font-serif text-2xl font-bold text-primary">Confirm your email</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          We sent a confirmation link to <strong>{email}</strong>. Open it, then come back to this page to continue your
          application.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-4">
      <h2 className="font-serif text-2xl font-bold text-primary">
        {mode === "signup" ? "Create your applicant account" : "Sign in to continue"}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Your application is saved to your account, so you can return to it at any time and follow its progress.
      </p>

      <form className="mt-6 space-y-4" onSubmit={submit}>
        {mode === "signup" ? (
          <Field label="Full name" required>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Musa Abdullahi Sani" required />
          </Field>
        ) : null}
        <Field label="Email address" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password" required>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
        </Field>
        <Button type="submit" className="shine w-full rounded-full" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "signup"
            ? <><UserPlus className="mr-2 h-4 w-4" />Create account & apply</>
            : <><LogIn className="mr-2 h-4 w-4" />Sign in</>}
        </Button>
      </form>

      <button
        type="button"
        className="mt-4 text-sm text-primary underline-offset-4 hover:underline"
        onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
      >
        {mode === "signup" ? "I already have an account" : "I need to create an account"}
      </button>
    </div>
  );
}

/* --------------------------------- wizard --------------------------------- */

function Wizard() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const getMine = useServerFn(getMyApplication);
  const getOpts = useServerFn(listProgrammesForApply);
  const save = useServerFn(upsertMyApplication);

  const { data: mine, isLoading } = useQuery({ queryKey: ["my-application"], queryFn: () => getMine() });
  const { data: opts } = useQuery({ queryKey: ["apply-options"], queryFn: () => getOpts() });

  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [loadedFrom, setLoadedFrom] = useState<string | null>(null);

  useEffect(() => {
    if (!mine || loadedFrom === mine.id) return;
    const sg = (mine.subjects_grades ?? {}) as { exam_type?: string; exam_year?: string; raw?: string };
    setDraft({
      full_name: mine.full_name ?? "", email: mine.email ?? "", phone: mine.phone ?? "",
      date_of_birth: mine.date_of_birth ?? "", gender: mine.gender ?? "",
      state_of_origin: mine.state_of_origin ?? "", lga: mine.lga ?? "", address: mine.address ?? "",
      programme_id: mine.programme_id ?? "", entry_session_id: mine.entry_session_id ?? "",
      previous_school: mine.previous_school ?? "", qualification: mine.qualification ?? "",
      exam_type: sg.exam_type ?? "WAEC/SSCE", exam_year: sg.exam_year ?? "", subjects: sg.raw ?? "",
      declaration: true,
    });
    setLoadedFrom(mine.id);
  }, [mine, loadedFrom]);

  useEffect(() => {
    if (draft.email) return;
    supabase.auth.getUser().then(({ data }) => {
      const u = data.user;
      if (!u) return;
      setDraft((d) => d.email ? d : {
        ...d,
        email: u.email ?? "",
        full_name: d.full_name || ((u.user_metadata?.full_name as string | undefined) ?? ""),
      });
    });
  }, [draft.email]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const payload = () => ({
    full_name: draft.full_name.trim(),
    email: draft.email.trim(),
    phone: draft.phone || null,
    date_of_birth: draft.date_of_birth || null,
    gender: (draft.gender || null) as "male" | "female" | null,
    state_of_origin: draft.state_of_origin || null,
    lga: draft.lga || null,
    address: draft.address || null,
    previous_school: draft.previous_school || null,
    qualification: draft.qualification || null,
    subjects_grades: { exam_type: draft.exam_type, exam_year: draft.exam_year, raw: draft.subjects },
    programme_id: draft.programme_id,
    entry_session_id: draft.entry_session_id || null,
  });

  const saveMut = useMutation({
    mutationFn: () => save({ data: payload() }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-application"] }),
  });

  const submitMut = useMutation({
    mutationFn: () => save({ data: payload() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-application"] });
      toast.success("Application submitted");
      navigate({ to: "/admissions/status" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="grid place-items-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  const locked = !!mine && ["approved", "rejected", "matriculated"].includes(mine.status);
  if (locked) {
    return (
      <div className="py-8 text-center">
        <CircleCheck className="mx-auto h-10 w-10 text-gold" />
        <h2 className="mt-4 font-serif text-2xl font-bold text-primary">Your application is with the college</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          It can no longer be edited. Follow its progress on your status page.
        </p>
        <Link to="/admissions/status"><Button className="mt-6 rounded-full">View my status</Button></Link>
      </div>
    );
  }

  const programme = opts?.programmes.find((p) => p.id === draft.programme_id);

  const stepValid = () => {
    if (step === 0) return !!(draft.full_name && draft.email && draft.phone);
    if (step === 1) return !!draft.programme_id;
    if (step === 2) return !!(draft.qualification && draft.exam_year);
    if (step === 3) return true;
    return draft.declaration;
  };

  const next = async () => {
    if (!stepValid()) { toast.error("Please complete the required fields on this step"); return; }
    if (step === 0 && draft.programme_id === "") {
      // nothing to save yet — programme is required by the record
    } else if (draft.programme_id) {
      try { await saveMut.mutateAsync(); } catch { /* keep the user moving; submit will report */ }
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      <div className="grid grid-cols-5 gap-2">
        {STEPS.map((s, i) => (
          <div key={s}>
            <div className="flex items-center gap-2">
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors ${
                i < step ? "bg-gold text-gold-foreground" : i === step ? "bg-primary text-primary-foreground animate-pulse-ring" : "bg-muted text-muted-foreground"
              }`}>
                {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="hidden truncate text-xs font-medium sm:block">{s}</span>
            </div>
            <div className={`mt-3 h-1 rounded-full ${i <= step ? "bg-gold" : "bg-muted"}`} />
          </div>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="mt-10 space-y-5"
        >
          {step === 0 ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Full name" required>
                  <Input value={draft.full_name} onChange={(e) => set("full_name", e.target.value)} placeholder="Musa Abdullahi Sani" />
                </Field>
                <Field label="Email address" required>
                  <Input type="email" value={draft.email} onChange={(e) => set("email", e.target.value)} />
                </Field>
                <Field label="Phone number" required>
                  <Input value={draft.phone} onChange={(e) => set("phone", e.target.value)} placeholder="080…" />
                </Field>
                <Field label="Date of birth">
                  <Input type="date" value={draft.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} />
                </Field>
                <Field label="Gender">
                  <Picker value={draft.gender} onChange={(v) => set("gender", v)} options={[{ value: "male", label: "Male" }, { value: "female", label: "Female" }]} placeholder="Select gender" />
                </Field>
                <Field label="State of origin">
                  <Picker value={draft.state_of_origin} onChange={(v) => set("state_of_origin", v)} options={STATES} placeholder="Select state" />
                </Field>
                <Field label="Local government area">
                  <Input value={draft.lga} onChange={(e) => set("lga", e.target.value)} />
                </Field>
              </div>
              <Field label="Contact address">
                <Textarea rows={3} value={draft.address} onChange={(e) => set("address", e.target.value)} />
              </Field>
            </>
          ) : null}

          {step === 1 ? (
            <div className="space-y-5">
              <Field label="Programme of choice" required>
                <Picker
                  value={draft.programme_id}
                  onChange={(v) => set("programme_id", v)}
                  options={(opts?.programmes ?? []).map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }))}
                  placeholder="Select a programme"
                />
              </Field>
              {programme ? (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border bg-card p-5 text-sm">
                  <div className="font-serif text-base font-bold text-primary">{programme.name}</div>
                  <div className="mt-1 text-muted-foreground">
                    {(programme.department as unknown as { name?: string } | null)?.name ?? ""}
                  </div>
                </motion.div>
              ) : null}
              <Field label="Preferred entry session">
                <Picker
                  value={draft.entry_session_id}
                  onChange={(v) => set("entry_session_id", v)}
                  options={(opts?.sessions ?? []).map((s) => ({ value: s.id, label: s.name + (s.status === "active" ? " (current)" : "") }))}
                  placeholder="Select session"
                />
              </Field>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Highest qualification" required>
                <Picker
                  value={draft.qualification}
                  onChange={(v) => set("qualification", v)}
                  options={["SSCE / WAEC", "NECO", "NABTEB", "NCE", "OND / HND", "First degree"]}
                  placeholder="Select qualification"
                />
              </Field>
              <Field label="Examination body">
                <Picker value={draft.exam_type} onChange={(v) => set("exam_type", v)} options={["WAEC/SSCE", "NECO", "NABTEB", "Other"]} placeholder="Select body" />
              </Field>
              <Field label="Year of examination" required>
                <Input inputMode="numeric" value={draft.exam_year} onChange={(e) => set("exam_year", e.target.value)} placeholder="2024" />
              </Field>
              <Field label="Previous school">
                <Input value={draft.previous_school} onChange={(e) => set("previous_school", e.target.value)} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Subjects and grades">
                  <Textarea
                    rows={5} value={draft.subjects} onChange={(e) => set("subjects", e.target.value)}
                    placeholder={"English Language — C5\nMathematics — B3\nIslamic Studies — A1"}
                  />
                </Field>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <DocumentUploader
              title="Upload your credentials"
              description="Clear scans or photographs, each under 10 MB. You can replace a file until the Admissions Office accepts it."
            />
          ) : null}

          {step === 4 ? (
            <div className="space-y-5">
              <div className="divide-y rounded-2xl border bg-card">
                <Row label="Full name" value={draft.full_name} />
                <Row label="Email" value={draft.email} />
                <Row label="Phone" value={draft.phone} />
                <Row label="Date of birth" value={draft.date_of_birth} />
                <Row label="Gender" value={draft.gender} />
                <Row label="State of origin" value={[draft.state_of_origin, draft.lga].filter(Boolean).join(" · ")} />
                <Row label="Programme" value={programme ? `${programme.code} — ${programme.name}` : ""} />
                <Row label="Qualification" value={[draft.qualification, draft.exam_type, draft.exam_year].filter(Boolean).join(" · ")} />
              </div>
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border p-5">
                <Checkbox checked={draft.declaration} onCheckedChange={(v) => set("declaration", v === true)} className="mt-0.5" />
                <span className="text-sm text-muted-foreground">
                  I declare that the information provided is true and correct. I understand that any false declaration
                  may lead to the withdrawal of my admission.
                </span>
              </label>
            </div>
          ) : null}
        </motion.div>
      </AnimatePresence>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t pt-6">
        <div className="flex gap-2">
          {step > 0 ? (
            <Button variant="outline" className="rounded-full" onClick={() => setStep((s) => Math.max(0, s - 1))}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Back
            </Button>
          ) : (
            <Link to="/admissions">
              <Button variant="ghost" className="rounded-full"><ArrowLeft className="mr-2 h-4 w-4" /> Admissions</Button>
            </Link>
          )}
          <Button
            variant="ghost" className="rounded-full"
            disabled={!draft.programme_id || saveMut.isPending}
            onClick={() => saveMut.mutate(undefined, {
              onSuccess: () => toast.success("Saved — you can finish this later"),
              onError: (e: Error) => toast.error(e.message),
            })}
          >
            {saveMut.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save
          </Button>
        </div>
        {step < STEPS.length - 1 ? (
          <Button className="shine rounded-full px-7" onClick={next}>
            Continue <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        ) : (
          <Button
            className="shine rounded-full bg-gold px-7 text-gold-foreground hover:bg-gold/90"
            disabled={submitMut.isPending || !draft.declaration}
            onClick={() => submitMut.mutate()}
          >
            {submitMut.isPending
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Submitting…</>
              : <><CircleCheck className="mr-2 h-4 w-4" /> Submit application</>}
          </Button>
        )}
      </div>
    </>
  );
}

/* --------------------------------- fields --------------------------------- */

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
        {label} {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 px-5 py-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="truncate text-right font-medium">{value || "—"}</span>
    </div>
  );
}

function Picker({
  value, onChange, options, placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
  placeholder: string;
}) {
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger className="w-full"><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((o) => {
          const v = typeof o === "string" ? o : o.value;
          const l = typeof o === "string" ? o : o.label;
          return <SelectItem key={v} value={v}>{l}</SelectItem>;
        })}
      </SelectContent>
    </Select>
  );
}
