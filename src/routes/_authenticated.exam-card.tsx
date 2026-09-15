import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Download, Printer, ScrollText, Search } from "lucide-react";
import { toast } from "sonner";
import { ExamCard } from "@/components/portal/ExamCard";
import { getMyExamCard, getStudentExamCard, getIdCardBatch, type ExamCardData } from "@/lib/idcards.functions";
import { downloadElementAsPdf } from "@/lib/download-pdf";
import { getPortalUser } from "@/lib/portal.functions";

export const Route = createFileRoute("/_authenticated/exam-card")({
  component: ExamCardPage,
  head: () => ({
    meta: [
      { title: "Examination Card | AKCOE Portal" },
      { name: "description", content: "Print your AKCOE examination card listing every paper you sit this semester with dates and venues." },
      { property: "og:title", content: "Examination Card | AKCOE Portal" },
      { property: "og:description", content: "Print your AKCOE examination card with paper dates and venues." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function ExamCardPage() {
  const mineFn = useServerFn(getMyExamCard);
  const oneFn = useServerFn(getStudentExamCard);
  const batchFn = useServerFn(getIdCardBatch);
  const userFn = useServerFn(getPortalUser);
  const printRef = useRef<HTMLDivElement>(null);

  const user = useQuery({ queryKey: ["portal-user"], queryFn: () => userFn() });
  const isStudent = !!user.data?.student;
  const isStaff = !!user.data?.roles.some((r) =>
    ["registry", "super_admin", "ict_admin", "examination_officer", "provost", "dean", "hod"].includes(r));

  const myCard = useQuery({ queryKey: ["my-exam-card"], queryFn: () => mineFn(), enabled: isStudent });

  const [search, setSearch] = useState("");
  const [staffCard, setStaffCard] = useState<ExamCardData | null>(null);

  const lookup = useMutation({
    mutationFn: async () => {
      const term = search.trim().toLowerCase();
      if (!term) throw new Error("Enter a matric number or name");
      const list = await batchFn({ data: { limit: 400 } });
      const hit = list.find((c) =>
        c.matric_number.toLowerCase() === term ||
        c.matric_number.toLowerCase().includes(term) ||
        (c.full_name ?? "").toLowerCase().includes(term));
      if (!hit) throw new Error("No matching active student");
      return oneFn({ data: { student_id: hit.student_id } });
    },
    onSuccess: (d) => setStaffCard(d),
    onError: (e: any) => toast.error(e?.message ?? "Could not load the exam card"),
  });

  const data = isStudent ? myCard.data ?? null : staffCard;

  async function exportPdf() {
    if (!printRef.current || !data) return;
    try {
      await downloadElementAsPdf(printRef.current, `exam-card-${data.card.matric_number}.pdf`);
    } catch {
      toast.error("Could not build the PDF");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold flex items-center gap-2">
            <ScrollText className="h-6 w-6 text-primary" /> Examination Card
          </h1>
          <p className="text-sm text-muted-foreground">
            Lists every paper for the current semester with its date, time and venue where the timetable is published.
          </p>
        </div>
        {data && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
            <Button onClick={exportPdf}><Download className="mr-2 h-4 w-4" /> Download PDF</Button>
          </div>
        )}
      </div>

      {isStaff && !isStudent && (
        <Card>
          <CardHeader><CardTitle className="text-base">Print a card for a student</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Input
              placeholder="Matric number or name"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-sm"
            />
            <Button onClick={() => lookup.mutate()} disabled={lookup.isPending}>
              <Search className="mr-2 h-4 w-4" /> {lookup.isPending ? "Loading…" : "Find student"}
            </Button>
          </CardContent>
        </Card>
      )}

      {isStudent && myCard.isLoading && <Skeleton className="h-96 w-full" />}

      <div ref={printRef}>
        {data ? <ExamCard data={data} /> : null}
      </div>

      {!data && !myCard.isLoading && (
        <p className="text-sm text-muted-foreground">
          {isStudent
            ? "No card yet — register your courses for the current semester first."
            : "Search for a student above to print their examination card."}
        </p>
      )}
    </div>
  );
}
