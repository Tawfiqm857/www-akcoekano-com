import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Banknote, Check, Loader2, Plus, Printer, Receipt, Trash2, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/portal/PageHeader";
import { getPortalUser } from "@/lib/portal.functions";
import {
  FEE_CATEGORIES, deleteFeeItem, deleteMyPaymentProof, getFeeEditorOptions, getMyFees,
  listBankAccounts, listFeeItems, listPaymentProofs, reviewPaymentProof, submitPaymentProof,
  upsertBankAccount, upsertFeeItem,
} from "@/lib/fees.functions";
import { getDocumentUrl } from "@/lib/documents.functions";

export const Route = createFileRoute("/_authenticated/fees")({
  component: FeesPage,
});

const naira = (n: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(n);

function FeesPage() {
  const getUser = useServerFn(getPortalUser);
  const { data: user } = useQuery({ queryKey: ["portal", "user"], queryFn: () => getUser() });
  const roles = user?.roles ?? [];
  const isStaff = roles.some((r) => ["bursary", "registry", "super_admin", "ict_admin"].includes(r));
  const isPayer = !!user && (roles.includes("student") || roles.includes("applicant") || !!user.student);

  return (
    <div className="space-y-6">
      <PageHeader title="Fees & Payments" description="Fee schedule, bank transfer details and payment receipts." />
      {isStaff ? (
        <Tabs defaultValue="verify">
          <TabsList>
            <TabsTrigger value="verify">Verify payments</TabsTrigger>
            <TabsTrigger value="schedule">Fee schedule</TabsTrigger>
            <TabsTrigger value="bank">Bank details</TabsTrigger>
            {isPayer ? <TabsTrigger value="mine">My fees</TabsTrigger> : null}
          </TabsList>
          <TabsContent value="verify" className="mt-6"><VerifyPanel /></TabsContent>
          <TabsContent value="schedule" className="mt-6"><SchedulePanel /></TabsContent>
          <TabsContent value="bank" className="mt-6"><BankPanel /></TabsContent>
          {isPayer ? <TabsContent value="mine" className="mt-6"><MyFeesPanel /></TabsContent> : null}
        </Tabs>
      ) : (
        <MyFeesPanel />
      )}
    </div>
  );
}

/* --------------------------------- payer ---------------------------------- */

function MyFeesPanel() {
  const load = useServerFn(getMyFees);
  const submit = useServerFn(submitPaymentProof);
  const del = useServerFn(deleteMyPaymentProof);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["my-fees"], queryFn: () => load() });

  const [feeItemId, setFeeItemId] = useState("");
  const [amount, setAmount] = useState("");
  const [bank, setBank] = useState("");
  const [teller, setTeller] = useState("");
  const [paidOn, setPaidOn] = useState("");

  const mut = useMutation({
    mutationFn: () => {
      const item = data?.items.find((i) => i.id === feeItemId);
      return submit({
        data: {
          fee_item_id: feeItemId || null,
          purpose: item?.title ?? "Payment",
          amount: Number(amount),
          bank_name: bank || null,
          teller_number: teller || null,
          paid_on: paidOn || null,
        },
      });
    },
    onSuccess: () => {
      toast.success("Payment submitted for verification");
      setAmount(""); setTeller(""); setBank(""); setPaidOn(""); setFeeItemId("");
      qc.invalidateQueries({ queryKey: ["my-fees"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => { toast.success("Removed"); qc.invalidateQueries({ queryKey: ["my-fees"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Total billed" value={naira(data.totals.expected)} />
        <Stat label="Verified payments" value={naira(data.totals.verified)} />
        <Stat label="Outstanding" value={naira(data.totals.outstanding)} highlight />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="font-serif">What you owe</CardTitle>
            <CardDescription>Fees for the current session.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No fees have been published for you yet.</p>
            ) : (
              <ul className="divide-y">
                {data.items.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <div className="font-medium">{i.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {i.session?.name ?? ""}{i.level ? ` · ${i.level.name}` : ""} · {i.category.replace("_", " ")}
                      </div>
                    </div>
                    <span className="font-semibold">{naira(Number(i.amount))}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="font-serif flex items-center gap-2"><Banknote className="h-5 w-5 text-primary" />Pay by bank transfer</CardTitle>
            <CardDescription>Transfer to the college account, then declare the payment below and upload the teller in My Documents.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.banks.length === 0 ? (
              <p className="text-sm text-muted-foreground">Bank details have not been published yet. Please check back.</p>
            ) : (
              data.banks.map((b) => (
                <div key={b.id} className="rounded-2xl border bg-muted/40 p-4 text-sm">
                  <div className="font-semibold">{b.bank_name}</div>
                  <div>{b.account_name}</div>
                  <div className="font-mono text-base tracking-wider">{b.account_number}</div>
                  {b.instructions ? <div className="mt-1 text-xs text-muted-foreground">{b.instructions}</div> : null}
                </div>
              ))
            )}

            <form
              className="space-y-3"
              onSubmit={(e) => { e.preventDefault(); if (!amount) { toast.error("Enter the amount you paid"); return; } mut.mutate(); }}
            >
              <div className="space-y-2">
                <Label>Fee paid</Label>
                <Select value={feeItemId} onValueChange={(v) => {
                  setFeeItemId(v);
                  const it = data.items.find((i) => i.id === v);
                  if (it) setAmount(String(Number(it.amount)));
                }}>
                  <SelectTrigger><SelectValue placeholder="Select a fee" /></SelectTrigger>
                  <SelectContent>
                    {data.items.map((i) => <SelectItem key={i.id} value={i.id}>{i.title}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2"><Label>Amount paid</Label><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
                <div className="space-y-2"><Label>Date paid</Label><Input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></div>
                <div className="space-y-2"><Label>Bank used</Label><Input value={bank} onChange={(e) => setBank(e.target.value)} /></div>
                <div className="space-y-2"><Label>Teller / reference</Label><Input value={teller} onChange={(e) => setTeller(e.target.value)} /></div>
              </div>
              <Button type="submit" className="rounded-full" disabled={mut.isPending}>
                {mut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit payment"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="font-serif">Payment history</CardTitle></CardHeader>
        <CardContent>
          {data.proofs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments declared yet.</p>
          ) : (
            <Table>
              <TableHeader><TableRow>
                <TableHead>Purpose</TableHead><TableHead>Amount</TableHead><TableHead>Paid on</TableHead>
                <TableHead>Status</TableHead><TableHead>Receipt</TableHead><TableHead />
              </TableRow></TableHeader>
              <TableBody>
                {data.proofs.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{p.purpose}</TableCell>
                    <TableCell>{naira(Number(p.amount))}</TableCell>
                    <TableCell>{p.paid_on ?? "—"}</TableCell>
                    <TableCell><ProofStatus status={p.status} /> {p.review_notes ? <span className="block text-xs text-muted-foreground">{p.review_notes}</span> : null}</TableCell>
                    <TableCell className="font-mono text-xs">{p.receipt_serial ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      {p.status === "verified" ? (
                        <Button size="sm" variant="outline" className="rounded-full" onClick={() => window.print()}>
                          <Printer className="mr-1.5 h-3.5 w-3.5" />Receipt
                        </Button>
                      ) : p.status === "pending" ? (
                        <Button size="sm" variant="ghost" className="rounded-full text-destructive" onClick={() => delMut.mutate(p.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* -------------------------------- bursary --------------------------------- */

function VerifyPanel() {
  const list = useServerFn(listPaymentProofs);
  const review = useServerFn(reviewPaymentProof);
  const urlFor = useServerFn(getDocumentUrl);
  const qc = useQueryClient();
  const [status, setStatus] = useState<"pending" | "verified" | "rejected">("pending");
  const { data: rows, isLoading } = useQuery({ queryKey: ["payment-proofs", status], queryFn: () => list({ data: { status } }) });

  const mut = useMutation({
    mutationFn: (v: { id: string; status: "verified" | "rejected"; notes?: string }) => review({ data: v }),
    onSuccess: (r) => {
      toast.success(r.receipt_serial ? `Verified — receipt ${r.receipt_serial}` : "Payment rejected");
      qc.invalidateQueries({ queryKey: ["payment-proofs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card className="rounded-2xl">
      <CardHeader className="flex-row items-center justify-between gap-4">
        <div>
          <CardTitle className="font-serif flex items-center gap-2"><Receipt className="h-5 w-5 text-primary" />Declared payments</CardTitle>
          <CardDescription>Confirm each transfer against the bank statement before verifying.</CardDescription>
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="verified">Verified</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : (rows ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing here.</p>
        ) : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Payer</TableHead><TableHead>Purpose</TableHead><TableHead>Amount</TableHead>
              <TableHead>Teller</TableHead><TableHead>Paid on</TableHead><TableHead>Receipt</TableHead><TableHead />
            </TableRow></TableHeader>
            <TableBody>
              {(rows ?? []).map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium">{p.student?.full_name ?? p.payer?.full_name ?? p.payer?.email ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">{p.student?.matric_number ?? p.payer?.email ?? ""}</div>
                  </TableCell>
                  <TableCell>{p.purpose}</TableCell>
                  <TableCell>{naira(Number(p.amount))}</TableCell>
                  <TableCell className="text-xs">{p.teller_number ?? "—"}<div className="text-muted-foreground">{p.bank_name ?? ""}</div></TableCell>
                  <TableCell>{p.paid_on ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{p.receipt_serial ?? "—"}</TableCell>
                  <TableCell className="text-right space-x-2 whitespace-nowrap">
                    {p.document_id ? (
                      <Button size="sm" variant="outline" className="rounded-full" onClick={async () => {
                        try { const { url } = await urlFor({ data: { id: p.document_id as string } }); window.open(url, "_blank", "noopener,noreferrer"); }
                        catch (e) { toast.error(e instanceof Error ? e.message : "Could not open"); }
                      }}>Teller</Button>
                    ) : null}
                    {p.status === "pending" ? (
                      <>
                        <Button size="sm" className="rounded-full bg-emerald-600 hover:bg-emerald-600/90" onClick={() => mut.mutate({ id: p.id, status: "verified" })}>
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="destructive" className="rounded-full" onClick={() => {
                          const notes = window.prompt("Reason for rejection") ?? undefined;
                          mut.mutate({ id: p.id, status: "rejected", notes });
                        }}>
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    ) : <ProofStatus status={p.status} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function SchedulePanel() {
  const list = useServerFn(listFeeItems);
  const opts = useServerFn(getFeeEditorOptions);
  const save = useServerFn(upsertFeeItem);
  const del = useServerFn(deleteFeeItem);
  const qc = useQueryClient();

  const { data: options } = useQuery({ queryKey: ["fee-options"], queryFn: () => opts() });
  const { data: items, isLoading } = useQuery({ queryKey: ["fee-items"], queryFn: () => list({ data: {} }) });

  const [form, setForm] = useState({
    session_id: "", audience: "student" as "student" | "applicant", category: "school_fees",
    title: "", amount: "", level_id: "", programme_id: "",
  });

  const activeSession = useMemo(
    () => options?.sessions.find((s) => s.status === "active")?.id ?? options?.sessions[0]?.id ?? "",
    [options],
  );

  const mut = useMutation({
    mutationFn: () => save({
      data: {
        session_id: form.session_id || activeSession,
        audience: form.audience,
        category: form.category,
        title: form.title,
        amount: Number(form.amount),
        level_id: form.level_id || null,
        programme_id: form.programme_id || null,
      },
    }),
    onSuccess: () => {
      toast.success("Fee saved");
      setForm({ ...form, title: "", amount: "" });
      qc.invalidateQueries({ queryKey: ["fee-items"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => { toast.success("Removed"); qc.invalidateQueries({ queryKey: ["fee-items"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="font-serif">Published fees</CardTitle></CardHeader>
        <CardContent>
          {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : (items ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No fees yet.</p>
          ) : (
            <Table>
              <TableHeader><TableRow>
                <TableHead>Title</TableHead><TableHead>For</TableHead><TableHead>Session</TableHead>
                <TableHead>Level</TableHead><TableHead>Amount</TableHead><TableHead />
              </TableRow></TableHeader>
              <TableBody>
                {(items ?? []).map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>{i.title}<div className="text-xs text-muted-foreground">{i.category.replace("_", " ")}</div></TableCell>
                    <TableCell className="capitalize">{i.audience}</TableCell>
                    <TableCell>{i.session?.name ?? "—"}</TableCell>
                    <TableCell>{i.level?.code ?? "All"}</TableCell>
                    <TableCell>{naira(Number(i.amount))}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" className="rounded-full text-destructive" onClick={() => delMut.mutate(i.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl h-fit">
        <CardHeader><CardTitle className="font-serif flex items-center gap-2"><Plus className="h-4 w-4" />Add a fee</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2"><Label>Title</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="School fees — NCE 100" /></div>
          <div className="space-y-2"><Label>Amount (₦)</Label><Input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div className="space-y-2">
            <Label>Session</Label>
            <Select value={form.session_id || activeSession} onValueChange={(v) => setForm({ ...form, session_id: v })}>
              <SelectTrigger><SelectValue placeholder="Session" /></SelectTrigger>
              <SelectContent>{options?.sessions.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Applies to</Label>
            <Select value={form.audience} onValueChange={(v) => setForm({ ...form, audience: v as "student" | "applicant" })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="student">Students</SelectItem><SelectItem value="applicant">Applicants</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Category</Label>
            <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{FEE_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c.replace("_", " ")}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Level (optional)</Label>
            <Select value={form.level_id} onValueChange={(v) => setForm({ ...form, level_id: v })}>
              <SelectTrigger><SelectValue placeholder="All levels" /></SelectTrigger>
              <SelectContent>{options?.levels.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button className="w-full rounded-full" disabled={mut.isPending || !form.title || !form.amount} onClick={() => mut.mutate()}>
            {mut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save fee"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function BankPanel() {
  const list = useServerFn(listBankAccounts);
  const save = useServerFn(upsertBankAccount);
  const qc = useQueryClient();
  const { data: banks, isLoading } = useQuery({ queryKey: ["bank-accounts"], queryFn: () => list() });
  const [form, setForm] = useState({ bank_name: "", account_name: "", account_number: "", instructions: "" });

  const mut = useMutation({
    mutationFn: () => save({ data: { ...form, instructions: form.instructions || null } }),
    onSuccess: () => {
      toast.success("Bank details saved");
      setForm({ bank_name: "", account_name: "", account_number: "", instructions: "" });
      qc.invalidateQueries({ queryKey: ["bank-accounts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="font-serif">College accounts</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : (banks ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No account added yet.</p>
          ) : (banks ?? []).map((b) => (
            <div key={b.id} className="rounded-2xl border p-4 text-sm">
              <div className="font-semibold">{b.bank_name}</div>
              <div>{b.account_name}</div>
              <div className="font-mono tracking-wider">{b.account_number}</div>
              {b.instructions ? <div className="mt-1 text-xs text-muted-foreground">{b.instructions}</div> : null}
              {!b.is_active ? <Badge variant="secondary" className="mt-2">Hidden</Badge> : null}
            </div>
          ))}
        </CardContent>
      </Card>
      <Card className="rounded-2xl h-fit">
        <CardHeader><CardTitle className="font-serif">Add an account</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2"><Label>Bank</Label><Input value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} /></div>
          <div className="space-y-2"><Label>Account name</Label><Input value={form.account_name} onChange={(e) => setForm({ ...form, account_name: e.target.value })} /></div>
          <div className="space-y-2"><Label>Account number</Label><Input value={form.account_number} onChange={(e) => setForm({ ...form, account_number: e.target.value })} /></div>
          <div className="space-y-2"><Label>Instructions</Label><Textarea rows={3} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="Quote your matric number as the transfer narration." /></div>
          <Button className="w-full rounded-full" disabled={mut.isPending || !form.bank_name || !form.account_number} onClick={() => mut.mutate()}>
            {mut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/* --------------------------------- shared --------------------------------- */

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl border p-5 ${highlight ? "bg-primary/5" : "bg-card"}`}>
      <div className="text-xs uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
      <div className="mt-2 font-serif text-2xl font-bold text-primary">{value}</div>
    </div>
  );
}

function ProofStatus({ status }: { status: "pending" | "verified" | "rejected" }) {
  if (status === "verified") return <Badge className="bg-emerald-600 text-white">Verified</Badge>;
  if (status === "rejected") return <Badge variant="destructive">Rejected</Badge>;
  return <Badge variant="secondary">Pending</Badge>;
}
