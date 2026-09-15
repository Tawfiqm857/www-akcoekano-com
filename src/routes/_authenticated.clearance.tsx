import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle2, ClipboardCheck, Search } from "lucide-react";
import { toast } from "sonner";
import { getMyClearance, listClearances, setClearance } from "@/lib/idcards.functions";
import { getPortalUser } from "@/lib/portal.functions";

export const Route = createFileRoute("/_authenticated/clearance")({
  component: ClearancePage,
  head: () => ({
    meta: [
      { title: "Session Clearance | AKCOE Portal" },
      { name: "description", content: "Track document, registration and record checks that clear a student for the current academic session." },
      { property: "og:title", content: "Session Clearance | AKCOE Portal" },
      { property: "og:description", content: "Track the checks that clear a student for the current academic session." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function ClearancePage() {
  const userFn = useServerFn(getPortalUser);
  const mineFn = useServerFn(getMyClearance);
  const listFn = useServerFn(listClearances);
  const saveFn = useServerFn(setClearance);
  const qc = useQueryClient();

  const user = useQuery({ queryKey: ["portal-user"], queryFn: () => userFn() });
  const isStudent = !!user.data?.student;
  const canEdit = !!user.data?.roles.some((r) => ["registry", "super_admin", "ict_admin"].includes(r));
  const isStaff = canEdit || !!user.data?.roles.some((r) => ["provost", "dean", "hod", "examination_officer", "bursary"].includes(r));

  const mine = useQuery({ queryKey: ["my-clearance"], queryFn: () => mineFn(), enabled: isStudent });

  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const staff = useQuery({
    queryKey: ["clearances", applied],
    queryFn: () => listFn({ data: { search: applied, limit: 60 } }),
    enabled: isStaff && !isStudent,
  });

  const save = useMutation({
    mutationFn: (vars: {
      student_id: string; session_id: string;
      documents_complete: boolean; registration_approved: boolean; records_verified: boolean;
    }) => saveFn({ data: vars }),
    onSuccess: (r) => {
      toast.success(r.cleared ? "Student cleared for the session" : "Clearance checklist saved");
      qc.invalidateQueries({ queryKey: ["clearances"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save"),
  });

  if (isStudent) {
    const c = mine.data?.clearance;
    const items = [
      { label: "Documents complete", done: !!c?.documents_complete },
      { label: "Course registration approved", done: !!c?.registration_approved },
      { label: "Academic records verified", done: !!c?.records_verified },
    ];
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-serif text-2xl font-bold flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-primary" /> Session Clearance
          </h1>
          <p className="text-sm text-muted-foreground">
            Your standing for {mine.data?.session_name ?? "the current session"}, as recorded by the Registry.
          </p>
        </div>
        {mine.isLoading ? <Skeleton className="h-40 w-full" /> : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {c?.cleared_at ? <span className="text-emerald-600">Cleared</span> : "Not yet cleared"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {items.map((i) => (
                <div key={i.label} className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className={i.done ? "h-4 w-4 text-emerald-600" : "h-4 w-4 text-muted-foreground/40"} />
                  {i.label}
                </div>
              ))}
              {c?.notes && <p className="pt-2 text-sm text-muted-foreground">{c.notes}</p>}
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  const sessionId = staff.data?.session_id ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold flex items-center gap-2">
          <ClipboardCheck className="h-6 w-6 text-primary" /> Session Clearance
        </h1>
        <p className="text-sm text-muted-foreground">
          Tick the checks a student has met for the active session. All three ticks record the student as cleared.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-wrap gap-2 pt-6">
          <Input
            placeholder="Matric number or name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
          />
          <Button variant="outline" onClick={() => setApplied(search.trim())}>
            <Search className="mr-2 h-4 w-4" /> Search
          </Button>
        </CardContent>
      </Card>

      {staff.isLoading ? <Skeleton className="h-64 w-full" /> : !sessionId ? (
        <p className="text-sm text-muted-foreground">No active session — set one under Administration first.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Matric No.</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Department</TableHead>
                <TableHead className="text-center">Documents</TableHead>
                <TableHead className="text-center">Registration</TableHead>
                <TableHead className="text-center">Records</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(staff.data?.rows ?? []).map((r: any) => {
                const c = r.clearance;
                const toggle = (field: string, value: boolean) =>
                  save.mutate({
                    student_id: r.student_id,
                    session_id: sessionId,
                    documents_complete: field === "documents_complete" ? value : !!c?.documents_complete,
                    registration_approved: field === "registration_approved" ? value : !!c?.registration_approved,
                    records_verified: field === "records_verified" ? value : !!c?.records_verified,
                  });
                return (
                  <TableRow key={r.student_id}>
                    <TableCell className="font-mono text-xs">{r.matric_number}</TableCell>
                    <TableCell className="text-sm">{r.full_name ?? "—"}</TableCell>
                    <TableCell className="text-sm">{r.department ?? "—"}</TableCell>
                    {(["documents_complete", "registration_approved", "records_verified"] as const).map((f) => (
                      <TableCell key={f} className="text-center">
                        <Checkbox
                          checked={!!c?.[f]}
                          disabled={!canEdit || save.isPending}
                          onCheckedChange={(v) => toggle(f, !!v)}
                        />
                      </TableCell>
                    ))}
                    <TableCell>
                      {c?.cleared_at
                        ? <Badge className="bg-emerald-600 hover:bg-emerald-600">Cleared</Badge>
                        : <Badge variant="outline">Pending</Badge>}
                    </TableCell>
                  </TableRow>
                );
              })}
              {(staff.data?.rows ?? []).length === 0 && (
                <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">No students found.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
