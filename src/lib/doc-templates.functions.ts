import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * CRUD for the editable layouts of the official result sheet and transcript.
 * Reading is open to any signed-in staff member (the documents themselves need
 * the values); writing is limited to super admins / ICT admins, matching RLS.
 */

const KIND = z.enum(["result_sheet", "transcript"]);
const WRITE_ROLES = ["super_admin", "ict_admin"];

async function assertWriter(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  const roles = (data ?? []).map((r: any) => r.role as string);
  if (!roles.some((r: string) => WRITE_ROLES.includes(r))) {
    throw new Error("Only a super admin can change document layouts");
  }
}

export const listDocumentTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("document_templates")
      .select("id, kind, name, is_default, config, version, updated_at")
      .order("kind")
      .order("name");
    if (error) throw error;
    return data ?? [];
  });

/** The default layout for each kind — used by every document render. */
export const getDefaultTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("document_templates")
      .select("kind, config")
      .eq("is_default", true);
    const out: { result_sheet?: any; transcript?: any } = {};
    for (const r of data ?? []) (out as any)[r.kind] = r.config;
    return out;
  });

export const saveDocumentTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid().optional(),
      kind: KIND,
      name: z.string().min(2).max(80),
      config: z.record(z.string(), z.any()),
      make_default: z.boolean().optional().default(false),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertWriter(supabase, userId);

    let id = data.id ?? null;
    let version = 1;

    if (id) {
      const { data: existing, error: readErr } = await supabase
        .from("document_templates").select("version").eq("id", id).maybeSingle();
      if (readErr) throw readErr;
      version = (existing?.version ?? 1) + 1;
      const { error } = await supabase
        .from("document_templates")
        .update({ name: data.name, config: data.config, version })
        .eq("id", id);
      if (error) throw error;
    } else {
      const { data: created, error } = await supabase
        .from("document_templates")
        .insert({ kind: data.kind, name: data.name, config: data.config, created_by: userId })
        .select("id, version")
        .single();
      if (error) throw error;
      id = created.id;
      version = created.version;
    }

    await supabase.from("document_template_versions")
      .insert({ template_id: id, version, config: data.config, changed_by: userId });

    if (data.make_default) {
      await supabase.from("document_templates").update({ is_default: false }).eq("kind", data.kind).eq("is_default", true);
      const { error } = await supabase.from("document_templates").update({ is_default: true }).eq("id", id);
      if (error) throw error;
    }

    return { id, version };
  });

export const setDefaultTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), kind: KIND }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertWriter(supabase, userId);
    await supabase.from("document_templates").update({ is_default: false }).eq("kind", data.kind).eq("is_default", true);
    const { error } = await supabase.from("document_templates").update({ is_default: true }).eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

export const deleteDocumentTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertWriter(supabase, userId);
    const { error } = await supabase.from("document_templates").delete().eq("id", data.id).eq("is_default", false);
    if (error) throw error;
    return { ok: true };
  });

export const listTemplateVersions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ template_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("document_template_versions")
      .select("id, version, config, created_at")
      .eq("template_id", data.template_id)
      .order("version", { ascending: false })
      .limit(30);
    if (error) throw error;
    return rows ?? [];
  });
