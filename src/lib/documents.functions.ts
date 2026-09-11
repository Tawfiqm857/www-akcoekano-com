import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const DOCUMENT_BUCKET = "documents";

/** The document set applicants are asked for. Editable in one place. */
export const APPLICANT_DOCUMENTS = [
  { type: "passport", label: "Passport photograph", required: true },
  { type: "olevel", label: "O'Level result (WAEC / NECO / NABTEB)", required: true },
  { type: "birth_certificate", label: "Birth certificate or age declaration", required: true },
  { type: "indigene", label: "Indigene / state of origin letter", required: true },
  { type: "previous_certificate", label: "Previous certificate or transcript", required: false },
  { type: "payment_proof", label: "Payment receipt or teller", required: false },
] as const;

export type DocumentRow = {
  id: string;
  owner_id: string;
  doc_type: string;
  file_name: string;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  status: "pending" | "accepted" | "rejected";
  review_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
};

const recordInput = z.object({
  doc_type: z.string().trim().min(2).max(60),
  file_name: z.string().trim().min(1).max(255),
  storage_path: z.string().trim().min(3).max(500),
  mime_type: z.string().trim().max(120).optional().nullable(),
  size_bytes: z.number().int().nonnegative().optional().nullable(),
});

export const listMyDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("documents")
      .select("id,owner_id,doc_type,file_name,storage_path,mime_type,size_bytes,status,review_notes,reviewed_at,created_at")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as DocumentRow[];
  });

/** Called after the browser has uploaded the file into the caller's own folder. */
export const recordDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof recordInput>) => recordInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!data.storage_path.startsWith(`${userId}/`)) {
      throw new Error("Files must be uploaded to your own folder");
    }

    const [{ data: application }, { data: student }] = await Promise.all([
      supabase.from("applications").select("id").eq("user_id", userId).maybeSingle(),
      supabase.from("students").select("id").eq("auth_user_id", userId).maybeSingle(),
    ]);

    // One live file per document type: replace an earlier upload of the same kind.
    const { data: existing } = await supabase
      .from("documents")
      .select("id,storage_path,status")
      .eq("owner_id", userId)
      .eq("doc_type", data.doc_type);
    for (const row of existing ?? []) {
      if (row.status === "accepted") continue;
      await supabase.storage.from(DOCUMENT_BUCKET).remove([row.storage_path]);
      await supabase.from("documents").delete().eq("id", row.id);
    }

    const { data: saved, error } = await supabase
      .from("documents")
      .insert({
        owner_id: userId,
        application_id: application?.id ?? null,
        student_id: student?.id ?? null,
        doc_type: data.doc_type,
        file_name: data.file_name,
        storage_path: data.storage_path,
        mime_type: data.mime_type ?? null,
        size_bytes: data.size_bytes ?? null,
      })
      .select("id,owner_id,doc_type,file_name,storage_path,mime_type,size_bytes,status,review_notes,reviewed_at,created_at")
      .single();
    if (error) throw error;
    return saved as DocumentRow;
  });

export const deleteMyDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error: rErr } = await supabase
      .from("documents")
      .select("id,storage_path,status")
      .eq("id", data.id)
      .eq("owner_id", userId)
      .maybeSingle();
    if (rErr) throw rErr;
    if (!row) throw new Error("Document not found");
    if (row.status === "accepted") throw new Error("An accepted document cannot be removed");
    await supabase.storage.from(DOCUMENT_BUCKET).remove([row.storage_path]);
    const { error } = await supabase.from("documents").delete().eq("id", row.id);
    if (error) throw error;
    return { ok: true };
  });

/** Short-lived link for viewing a document (owner, or reviewing staff). */
export const getDocumentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: row, error } = await supabase
      .from("documents")
      .select("storage_path,file_name")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw error;
    if (!row) throw new Error("Document not found");
    const { data: signed, error: sErr } = await supabase
      .storage.from(DOCUMENT_BUCKET)
      .createSignedUrl(row.storage_path, 300, { download: false });
    if (sErr) throw sErr;
    return { url: signed.signedUrl, file_name: row.file_name };
  });

/** Staff: documents attached to one applicant or student. */
export const listDocumentsForOwner = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { owner_id: string }) => z.object({ owner_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("documents")
      .select("id,owner_id,doc_type,file_name,storage_path,mime_type,size_bytes,status,review_notes,reviewed_at,created_at")
      .eq("owner_id", data.owner_id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (rows ?? []) as DocumentRow[];
  });

export const reviewDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: "accepted" | "rejected" | "pending"; notes?: string }) =>
    z.object({
      id: z.string().uuid(),
      status: z.enum(["accepted", "rejected", "pending"]),
      notes: z.string().max(500).optional(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("documents")
      .update({
        status: data.status,
        review_notes: data.notes ?? null,
        reviewed_by: userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });
