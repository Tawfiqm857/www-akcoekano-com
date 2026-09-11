import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, ExternalLink, Loader2, X } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { APPLICANT_DOCUMENTS, getDocumentUrl, listDocumentsForOwner, reviewDocument } from "@/lib/documents.functions";
import { updateApplicationStatus } from "@/lib/admissions.functions";

type Target = { id: string; user_id: string; full_name: string; email: string; status: string };

export function ApplicationReviewDialog({
  target, onClose,
}: {
  target: Target | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const listDocs = useServerFn(listDocumentsForOwner);
  const review = useServerFn(reviewDocument);
  const urlFor = useServerFn(getDocumentUrl);
  const decide = useServerFn(updateApplicationStatus);
  const [notes, setNotes] = useState("");

  const { data: docs, isLoading } = useQuery({
    queryKey: ["owner-documents", target?.user_id],
    queryFn: () => listDocs({ data: { owner_id: target!.user_id } }),
    enabled: !!target,
  });

  const reviewMut = useMutation({
    mutationFn: (v: { id: string; status: "accepted" | "rejected" }) => review({ data: v }),
    onSuccess: () => { toast.success("Document reviewed"); qc.invalidateQueries({ queryKey: ["owner-documents"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const decideMut = useMutation({
    mutationFn: (status: "under_review" | "approved" | "rejected") =>
      decide({ data: { id: target!.id, status, notes: notes.trim() || undefined } }),
    onSuccess: () => {
      toast.success("Decision saved");
      qc.invalidateQueries({ queryKey: ["applications"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function open(id: string) {
    try {
      const { url } = await urlFor({ data: { id } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open that file");
    }
  }

  const labelFor = (t: string) =>
    (APPLICANT_DOCUMENTS as unknown as { type: string; label: string }[]).find((d) => d.type === t)?.label ?? t;

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif">{target?.full_name}</DialogTitle>
          <DialogDescription>{target?.email} · uploaded credentials and decision</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (docs ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
              This applicant has not uploaded any documents yet.
            </p>
          ) : (
            (docs ?? []).map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{labelFor(d.doc_type)}</div>
                  <div className="truncate text-xs text-muted-foreground">{d.file_name}</div>
                </div>
                <Badge variant={d.status === "accepted" ? "default" : d.status === "rejected" ? "destructive" : "secondary"} className="capitalize">
                  {d.status}
                </Badge>
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => open(d.id)}>
                  <ExternalLink className="mr-1 h-3.5 w-3.5" />View
                </Button>
                <Button size="sm" variant="ghost" className="rounded-full text-emerald-600" onClick={() => reviewMut.mutate({ id: d.id, status: "accepted" })}>
                  <Check className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="ghost" className="rounded-full text-destructive" onClick={() => reviewMut.mutate({ id: d.id, status: "rejected" })}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))
          )}

          <div className="space-y-2 pt-2">
            <Label>Note to the applicant (optional)</Label>
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Please re-upload a clearer copy of your O'Level result." />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="outline" className="rounded-full" disabled={decideMut.isPending} onClick={() => decideMut.mutate("under_review")}>
              Mark under review
            </Button>
            <Button variant="outline" className="rounded-full text-destructive" disabled={decideMut.isPending} onClick={() => decideMut.mutate("rejected")}>
              Reject
            </Button>
            <Button className="rounded-full" disabled={decideMut.isPending} onClick={() => decideMut.mutate("approved")}>
              {decideMut.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Approve
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
