import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Download, IdCard as IdCardIcon, Printer, Search } from "lucide-react";
import { toast } from "sonner";
import { StudentIdCard } from "@/components/portal/StudentIdCard";
import { getMyIdCard, getIdCardBatch, type IdCardData } from "@/lib/idcards.functions";
import { downloadElementAsPdf } from "@/lib/download-pdf";
import { getPortalUser } from "@/lib/portal.functions";

export const Route = createFileRoute("/_authenticated/id-card")({
  component: IdCardPage,
  head: () => ({
    meta: [
      { title: "Student ID Card | AKCOE Portal" },
      { name: "description", content: "Print your Aminu Kano College of Education student identity card with a verification QR code." },
      { property: "og:title", content: "Student ID Card | AKCOE Portal" },
      { property: "og:description", content: "Print your AKCOE student identity card with a verification QR code." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function IdCardPage() {
  const mine = useServerFn(getMyIdCard);
  
  const batchFn = useServerFn(getIdCardBatch);
  const userFn = useServerFn(getPortalUser);
  const printRef = useRef<HTMLDivElement>(null);

  const user = useQuery({ queryKey: ["portal-user"], queryFn: () => userFn() });
  const isStaff = !!user.data?.roles.some((r) =>
    ["registry", "super_admin", "ict_admin", "provost", "examination_officer", "dean", "hod"].includes(r));
  const isStudent = !!user.data?.student;

  const myCard = useQuery({ queryKey: ["my-id-card"], queryFn: () => mine(), enabled: isStudent });

  const [search, setSearch] = useState("");
  const [staffCards, setStaffCards] = useState<IdCardData[]>([]);

  const lookup = useMutation({
    mutationFn: async () => {
      const list = await batchFn({ data: { limit: 400 } });
      const term = search.trim().toLowerCase();
      return list.filter((c) =>
        !term || c.matric_number.toLowerCase().includes(term) || (c.full_name ?? "").toLowerCase().includes(term));
    },
    onSuccess: (rows) => {
      setStaffCards(rows);
      if (rows.length === 0) toast.info("No matching active students");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not load cards"),
  });

  const cards = isStudent && myCard.data ? [myCard.data] : staffCards;

  async function exportPdf() {
    if (!printRef.current) return;
    try {
      await downloadElementAsPdf(printRef.current, cards.length === 1 ? `id-card-${cards[0].matric_number}.pdf` : "id-cards.pdf");
    } catch {
      toast.error("Could not build the PDF");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold flex items-center gap-2">
            <IdCardIcon className="h-6 w-6 text-primary" /> Student ID Cards
          </h1>
          <p className="text-sm text-muted-foreground">
            Each card carries a QR code that opens a public page confirming the matric number is genuine.
          </p>
        </div>
        {cards.length > 0 && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
            <Button onClick={exportPdf}>
              <Download className="mr-2 h-4 w-4" /> Download PDF
            </Button>
          </div>
        )}
      </div>

      {isStaff && !isStudent && (
        <Card>
          <CardHeader><CardTitle className="text-base">Print cards for students</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Input
              placeholder="Matric number or name (leave blank for all active students)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-sm"
            />
            <Button onClick={() => lookup.mutate()} disabled={lookup.isPending}>
              <Search className="mr-2 h-4 w-4" /> {lookup.isPending ? "Loading…" : "Load cards"}
            </Button>
          </CardContent>
        </Card>
      )}

      {isStudent && myCard.isLoading && <Skeleton className="h-48 w-[340px]" />}

      <div ref={printRef} className="flex flex-wrap gap-4 bg-background p-2">
        {cards.map((c) => <StudentIdCard key={c.student_id} card={c} />)}
      </div>

      {cards.length === 0 && !myCard.isLoading && (
        <p className="text-sm text-muted-foreground">
          {isStudent ? "No card available yet — your student record is still being set up." : "Load students above to print their cards."}
        </p>
      )}
    </div>
  );
}
