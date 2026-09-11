import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Printer, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/portal/PageHeader";
import { EmptyState } from "@/components/portal/EmptyState";
import {
  dropRegistration, getMyRegistrationContext, registerCourses,
} from "@/lib/registration.functions";

export const Route = createFileRoute("/_authenticated/registration")({
  component: RegistrationPage,
});

const naira = (n: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(n);

function RegistrationPage() {
  const load = useServerFn(getMyRegistrationContext);
  const register = useServerFn(registerCourses);
  const drop = useServerFn(dropRegistration);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({ queryKey: ["registration-context"], queryFn: () => load() });
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => { setPicked([]); }, [data?.semester?.id]);

  const regMut = useMutation({
    mutationFn: () => register({ data: { offering_ids: picked } }),
    onSuccess: (r) => {
      toast.success(`${r.added} course${r.added === 1 ? "" : "s"} submitted for registration`);
      setPicked([]);
      qc.invalidateQueries({ queryKey: ["registration-context"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dropMut = useMutation({
    mutationFn: (registration_id: string) => drop({ data: { registration_id } }),
    onSuccess: () => { toast.success("Course removed"); qc.invalidateQueries({ queryKey: ["registration-context"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (!data?.student) {
    return (
      <div className="space-y-6">
        <PageHeader title="Course Registration" />
        <EmptyState title="No student record" description="Course registration is only available to matriculated students." />
      </div>
    );
  }

  const semester = data.semester;
  const open = !!semester?.registration_open;
  const pickedUnits = data.courses.filter((c) => picked.includes(c.offering_id)).reduce((s, c) => s + c.credit_units, 0);
  const totalUnits = data.registered_units + pickedUnits;
  const overLimit = totalUnits > data.max_units;

  const student = data.student as unknown as {
    matric_number: string; full_name: string | null;
    programme?: { code: string; name: string } | null;
    level?: { code: string; name: string } | null;
    department?: { code: string; name: string } | null;
  };
  const session = (semester?.session as unknown as { name: string } | null)?.name ?? "";

  return (
    <div className="space-y-6 print:space-y-3">
      <PageHeader
        title="Course Registration"
        description={semester ? `${session} · ${semester.type === "first" ? "First" : "Second"} semester` : "No current semester has been set."}
        actions={<Button variant="outline" className="rounded-full print:hidden" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" />Course form</Button>}
      />

      <Card className="rounded-2xl">
        <CardContent className="grid gap-3 p-5 text-sm sm:grid-cols-4">
          <Info label="Name" value={student.full_name ?? "—"} />
          <Info label="Matric number" value={student.matric_number} />
          <Info label="Programme" value={student.programme?.name ?? "—"} />
          <Info label="Level" value={student.level?.name ?? "—"} />
        </CardContent>
      </Card>

      {!open ? (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" />
          <div>
            <div className="font-medium">Registration is currently closed</div>
            <div className="text-muted-foreground">You can see your registered courses below. The registry opens registration at the start of each semester.</div>
          </div>
        </div>
      ) : null}

      {data.outstanding > 0 ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          You have an outstanding fee balance of <strong>{naira(data.outstanding)}</strong>. Clear it on the Fees page to avoid your registration being rejected.
        </div>
      ) : null}

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="font-serif">Courses for this semester</CardTitle>
          <CardDescription>
            {data.registered_units + pickedUnits} of {data.max_units} credit units
            {overLimit ? <span className="ml-2 text-destructive">over the limit</span> : null}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.courses.length === 0 ? (
            <EmptyState title="No courses offered yet" description="Courses for your level have not been set up for this semester." />
          ) : (
            <Table>
              <TableHeader><TableRow>
                <TableHead className="w-10 print:hidden" />
                <TableHead>Code</TableHead><TableHead>Title</TableHead>
                <TableHead className="text-center">Units</TableHead>
                <TableHead>Status</TableHead><TableHead className="print:hidden" />
              </TableRow></TableHeader>
              <TableBody>
                {data.courses.map((c) => {
                  const registered = !!c.registration_status;
                  return (
                    <TableRow key={c.offering_id}>
                      <TableCell className="print:hidden">
                        <Checkbox
                          checked={registered || picked.includes(c.offering_id)}
                          disabled={registered || !open}
                          onCheckedChange={(v) =>
                            setPicked((p) => (v === true ? [...p, c.offering_id] : p.filter((x) => x !== c.offering_id)))
                          }
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs">{c.code}</TableCell>
                      <TableCell>{c.title}<div className="text-xs text-muted-foreground capitalize">{c.category}</div></TableCell>
                      <TableCell className="text-center">{c.credit_units}</TableCell>
                      <TableCell>
                        {c.registration_status === "approved" ? <Badge className="bg-emerald-600 text-white">Approved</Badge>
                          : c.registration_status === "pending" ? <Badge variant="secondary">Pending</Badge>
                          : c.registration_status === "rejected" ? <Badge variant="destructive">Rejected</Badge>
                          : <span className="text-xs text-muted-foreground">Not registered</span>}
                      </TableCell>
                      <TableCell className="text-right print:hidden">
                        {c.registration_status === "pending" && c.registration_id ? (
                          <Button size="sm" variant="ghost" className="rounded-full text-destructive" onClick={() => dropMut.mutate(c.registration_id as string)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          {open && data.courses.length > 0 ? (
            <div className="mt-5 flex justify-end print:hidden">
              <Button
                className="rounded-full"
                disabled={picked.length === 0 || overLimit || regMut.isPending}
                onClick={() => regMut.mutate()}
              >
                {regMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : `Register ${picked.length || ""} course${picked.length === 1 ? "" : "s"}`}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-1 font-medium">{value}</div>
    </div>
  );
}
