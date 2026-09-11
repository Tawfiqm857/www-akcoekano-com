import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, Clock, FileText, Loader2, Trash2, Upload, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  APPLICANT_DOCUMENTS, DOCUMENT_BUCKET, deleteMyDocument, getDocumentUrl,
  listDocumentRequirements, listMyDocuments, recordDocument, type DocumentRow,
} from "@/lib/documents.functions";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx";
const MAX_BYTES = 10 * 1024 * 1024;

export type DocSpec = { type: string; label: string; required: boolean };

export function DocumentUploader({
  specs,
  audience = "applicant",
  title = "Documents",
  description = "Upload clear scans or photographs. Each file must be under 10 MB.",
}: {
  specs?: DocSpec[];
  audience?: "applicant" | "student";
  title?: string;
  description?: string;
}) {
  const list = useServerFn(listMyDocuments);
  const record = useServerFn(recordDocument);
  const remove = useServerFn(deleteMyDocument);
  const urlFor = useServerFn(getDocumentUrl);
  const requirements = useServerFn(listDocumentRequirements);
  const qc = useQueryClient();

  const { data: docs, isLoading } = useQuery({ queryKey: ["my-documents"], queryFn: () => list() });
  const { data: reqs } = useQuery({
    queryKey: ["document-requirements", audience],
    queryFn: () => requirements({ data: { audience } }),
    enabled: !specs,
    staleTime: 300_000,
  });
  const [busy, setBusy] = useState<string | null>(null);

  const resolvedSpecs: DocSpec[] =
    specs
    ?? (reqs && reqs.length > 0
      ? reqs.map((r) => ({ type: r.doc_type, label: r.label, required: r.is_required }))
      : (APPLICANT_DOCUMENTS as unknown as DocSpec[]));


  const del = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => { toast.success("Document removed"); qc.invalidateQueries({ queryKey: ["my-documents"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  async function upload(spec: DocSpec, file: File) {
    if (file.size > MAX_BYTES) { toast.error("That file is larger than 10 MB"); return; }
    setBusy(spec.type);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error("Please sign in again");
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "dat";
      const path = `${uid}/${spec.type}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(DOCUMENT_BUCKET).upload(path, file, { upsert: false });
      if (error) throw error;
      await record({
        data: {
          doc_type: spec.type,
          file_name: file.name,
          storage_path: path,
          mime_type: file.type || null,
          size_bytes: file.size,
        },
      });
      toast.success(`${spec.label} uploaded`);
      qc.invalidateQueries({ queryKey: ["my-documents"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(null);
    }
  }

  async function view(id: string) {
    try {
      const { url } = await urlFor({ data: { id } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open the file");
    }
  }

  const byType = new Map<string, DocumentRow>();
  for (const d of docs ?? []) if (!byType.has(d.doc_type)) byType.set(d.doc_type, d);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-serif text-lg font-bold text-primary">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>

      {isLoading ? (
        <div className="p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>
      ) : (
        <ul className="space-y-3">
          {resolvedSpecs.map((spec) => {
            const doc = byType.get(spec.type);
            return (
              <li key={spec.type} className="rounded-2xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="truncate">{spec.label}</span>
                      {spec.required ? <span className="text-xs text-destructive">required</span> : null}
                    </div>
                    {doc ? (
                      <div className="mt-1 truncate text-xs text-muted-foreground">{doc.file_name}</div>
                    ) : (
                      <div className="mt-1 text-xs text-muted-foreground">Not uploaded yet</div>
                    )}
                    {doc?.review_notes ? (
                      <div className="mt-1 text-xs text-destructive">{doc.review_notes}</div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    {doc ? <StatusChip status={doc.status} /> : null}
                    {doc ? (
                      <>
                        <Button size="sm" variant="outline" className="rounded-full" onClick={() => view(doc.id)}>View</Button>
                        {doc.status !== "accepted" ? (
                          <Button
                            size="sm" variant="ghost" className="rounded-full text-destructive"
                            onClick={() => del.mutate(doc.id)} disabled={del.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </>
                    ) : null}
                    <PickFile
                      accept={ACCEPT}
                      busy={busy === spec.type}
                      label={doc ? "Replace" : "Upload"}
                      onPick={(file) => upload(spec, file)}
                      disabled={doc?.status === "accepted"}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function StatusChip({ status }: { status: DocumentRow["status"] }) {
  if (status === "accepted") return <Badge className="bg-emerald-600 text-white"><CheckCircle2 className="mr-1 h-3 w-3" />Accepted</Badge>;
  if (status === "rejected") return <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" />Rejected</Badge>;
  return <Badge variant="secondary"><Clock className="mr-1 h-3 w-3" />Pending</Badge>;
}

function PickFile({
  accept, onPick, busy, label, disabled,
}: { accept: string; onPick: (f: File) => void; busy: boolean; label: string; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref} type="file" accept={accept} className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }}
      />
      <Button
        size="sm" className="rounded-full" disabled={busy || disabled}
        onClick={() => ref.current?.click()}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Upload className="mr-1.5 h-3.5 w-3.5" />{label}</>}
      </Button>
    </>
  );
}
