import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const FEE_CATEGORIES = [
  "application",
  "acceptance",
  "school_fees",
  "registration",
  "examination",
  "other",
] as const;

export type FeeItem = {
  id: string;
  session_id: string;
  audience: "applicant" | "student";
  category: string;
  title: string;
  amount: number;
  level_id: string | null;
  programme_id: string | null;
  is_active: boolean;
  notes: string | null;
  session?: { name: string } | null;
  level?: { code: string; name: string } | null;
};

export type PaymentProof = {
  id: string;
  user_id: string;
  purpose: string;
  amount: number;
  bank_name: string | null;
  teller_number: string | null;
  paid_on: string | null;
  status: "pending" | "verified" | "rejected";
  review_notes: string | null;
  receipt_serial: string | null;
  verified_at: string | null;
  created_at: string;
  document_id: string | null;
  fee_item_id: string | null;
  student_id: string | null;
};

/* ---------------------------------- fees ---------------------------------- */

export const listFeeItems = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id?: string; audience?: "applicant" | "student" } | undefined) => d ?? {})
  .handler(async ({ data, context }) => {
    let q = context.supabase
      .from("fee_items")
      .select("id,session_id,audience,category,title,amount,level_id,programme_id,is_active,notes,session:academic_sessions(name),level:levels(code,name)")
      .order("created_at", { ascending: false });
    if (data.session_id) q = q.eq("session_id", data.session_id);
    if (data.audience) q = q.eq("audience", data.audience);
    const { data: rows, error } = await q;
    if (error) throw error;
    return (rows ?? []) as unknown as FeeItem[];
  });

const feeInput = z.object({
  id: z.string().uuid().optional(),
  session_id: z.string().uuid(),
  audience: z.enum(["applicant", "student"]),
  category: z.string().trim().min(2).max(40),
  title: z.string().trim().min(2).max(160),
  amount: z.number().nonnegative(),
  level_id: z.string().uuid().nullable().optional(),
  programme_id: z.string().uuid().nullable().optional(),
  is_active: z.boolean().optional(),
  notes: z.string().max(500).nullable().optional(),
});

export const upsertFeeItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof feeInput>) => feeInput.parse(d))
  .handler(async ({ data, context }) => {
    const row = {
      session_id: data.session_id,
      audience: data.audience,
      category: data.category,
      title: data.title,
      amount: data.amount,
      level_id: data.level_id ?? null,
      programme_id: data.programme_id ?? null,
      is_active: data.is_active ?? true,
      notes: data.notes ?? null,
    };
    const q = data.id
      ? context.supabase.from("fee_items").update(row).eq("id", data.id).select("id").single()
      : context.supabase.from("fee_items").insert(row).select("id").single();
    const { data: saved, error } = await q;
    if (error) throw error;
    return saved;
  });

export const deleteFeeItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("fee_items").delete().eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

/* ------------------------------ bank accounts ----------------------------- */

export const listBankAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("bank_accounts")
      .select("id,bank_name,account_name,account_number,instructions,is_active")
      .order("created_at", { ascending: true });
    if (error) throw error;
    return data ?? [];
  });

const bankInput = z.object({
  id: z.string().uuid().optional(),
  bank_name: z.string().trim().min(2).max(120),
  account_name: z.string().trim().min(2).max(160),
  account_number: z.string().trim().min(5).max(30),
  instructions: z.string().max(500).nullable().optional(),
  is_active: z.boolean().optional(),
});

export const upsertBankAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof bankInput>) => bankInput.parse(d))
  .handler(async ({ data, context }) => {
    const row = {
      bank_name: data.bank_name,
      account_name: data.account_name,
      account_number: data.account_number,
      instructions: data.instructions ?? null,
      is_active: data.is_active ?? true,
    };
    const q = data.id
      ? context.supabase.from("bank_accounts").update(row).eq("id", data.id).select("id").single()
      : context.supabase.from("bank_accounts").insert(row).select("id").single();
    const { data: saved, error } = await q;
    if (error) throw error;
    return saved;
  });

export const deleteBankAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("bank_accounts").delete().eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

/* ------------------------------ my fee wallet ----------------------------- */

/** What the signed-in applicant or student owes, and what they have declared. */
export const getMyFees = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const [{ data: student }, { data: application }, { data: banks }] = await Promise.all([
      supabase.from("students").select("id,matric_number,current_level_id,programme_id,entry_session_id").eq("auth_user_id", userId).maybeSingle(),
      supabase.from("applications").select("id,status,programme_id,entry_session_id").eq("user_id", userId).maybeSingle(),
      supabase.from("bank_accounts").select("id,bank_name,account_name,account_number,instructions").eq("is_active", true),
    ]);

    const { data: sessions } = await supabase
      .from("academic_sessions")
      .select("id,name,status")
      .in("status", ["active", "upcoming"])
      .order("start_date", { ascending: false });
    const sessionIds = (sessions ?? []).map((s) => s.id);

    let items: FeeItem[] = [];
    if (sessionIds.length > 0) {
      let q = supabase
        .from("fee_items")
        .select("id,session_id,audience,category,title,amount,level_id,programme_id,is_active,notes,session:academic_sessions(name),level:levels(code,name)")
        .eq("is_active", true)
        .in("session_id", sessionIds);
      q = q.eq("audience", student ? "student" : "applicant");
      const { data: rows } = await q;
      items = ((rows ?? []) as unknown as FeeItem[]).filter((it) => {
        if (student) {
          if (it.level_id && it.level_id !== student.current_level_id) return false;
          if (it.programme_id && it.programme_id !== student.programme_id) return false;
        } else if (application) {
          if (it.programme_id && it.programme_id !== application.programme_id) return false;
        }
        return true;
      });
    }

    const { data: proofs } = await supabase
      .from("payment_proofs")
      .select("id,user_id,purpose,amount,bank_name,teller_number,paid_on,status,review_notes,receipt_serial,verified_at,created_at,document_id,fee_item_id,student_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    const list = (proofs ?? []) as PaymentProof[];
    const verified = list.filter((p) => p.status === "verified").reduce((s, p) => s + Number(p.amount), 0);
    const expected = items.reduce((s, i) => s + Number(i.amount), 0);

    return {
      role: student ? ("student" as const) : ("applicant" as const),
      student: student ?? null,
      application: application ?? null,
      banks: banks ?? [],
      items,
      proofs: list,
      totals: { expected, verified, outstanding: Math.max(0, expected - verified) },
    };
  });

const proofInput = z.object({
  fee_item_id: z.string().uuid().nullable().optional(),
  purpose: z.string().trim().min(2).max(160),
  amount: z.number().positive(),
  bank_name: z.string().trim().max(120).nullable().optional(),
  teller_number: z.string().trim().max(80).nullable().optional(),
  paid_on: z.string().trim().max(20).nullable().optional(),
  document_id: z.string().uuid().nullable().optional(),
});

export const submitPaymentProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof proofInput>) => proofInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: student }, { data: application }] = await Promise.all([
      supabase.from("students").select("id").eq("auth_user_id", userId).maybeSingle(),
      supabase.from("applications").select("id").eq("user_id", userId).maybeSingle(),
    ]);

    let sessionId: string | null = null;
    if (data.fee_item_id) {
      const { data: item } = await supabase.from("fee_items").select("session_id").eq("id", data.fee_item_id).maybeSingle();
      sessionId = item?.session_id ?? null;
    }
    if (!sessionId) {
      // Fall back to the person's entry session, then the current active session.
      const { data: student2 } = student
        ? await supabase.from("students").select("entry_session_id").eq("id", student.id).maybeSingle()
        : { data: null as { entry_session_id: string | null } | null };
      sessionId = student2?.entry_session_id ?? null;
      if (!sessionId && application) {
        const { data: app2 } = await supabase
          .from("applications").select("entry_session_id").eq("id", application.id).maybeSingle();
        sessionId = app2?.entry_session_id ?? null;
      }
      if (!sessionId) {
        const { data: active } = await supabase
          .from("academic_sessions").select("id").eq("status", "active")
          .order("start_date", { ascending: false }).limit(1).maybeSingle();
        sessionId = active?.id ?? null;
      }
    }


    const { data: saved, error } = await supabase
      .from("payment_proofs")
      .insert({
        user_id: userId,
        student_id: student?.id ?? null,
        application_id: application?.id ?? null,
        fee_item_id: data.fee_item_id ?? null,
        session_id: sessionId,
        purpose: data.purpose,
        amount: data.amount,
        bank_name: data.bank_name ?? null,
        teller_number: data.teller_number ?? null,
        paid_on: data.paid_on || null,
        document_id: data.document_id ?? null,
      })
      .select("id")
      .single();
    if (error) throw error;
    return saved;
  });

export const deleteMyPaymentProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("payment_proofs")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("status", "pending");
    if (error) throw error;
    return { ok: true };
  });

/* -------------------------------- bursary --------------------------------- */

export const listPaymentProofs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { status?: "pending" | "verified" | "rejected" } | undefined) => d ?? {})
  .handler(async ({ data, context }) => {
    let q = context.supabase
      .from("payment_proofs")
      .select("id,user_id,purpose,amount,bank_name,teller_number,paid_on,status,review_notes,receipt_serial,verified_at,created_at,document_id,fee_item_id,student_id,student:students(matric_number,full_name),fee_item:fee_items(title,category)")
      .order("created_at", { ascending: false })
      .limit(300);
    if (data.status) q = q.eq("status", data.status);
    const { data: rows, error } = await q;
    if (error) throw error;

    // profiles has no foreign key from payment_proofs, so resolve payers separately.
    const ids = Array.from(new Set((rows ?? []).map((r) => r.user_id)));
    const payers = new Map<string, { full_name: string | null; email: string }>();
    if (ids.length > 0) {
      const { data: profs } = await context.supabase
        .from("profiles").select("id,full_name,email").in("id", ids);
      for (const p of profs ?? []) payers.set(p.id, { full_name: p.full_name, email: p.email });
    }
    return (rows ?? []).map((r) => ({ ...r, payer: payers.get(r.user_id) ?? null }));
  });

export const reviewPaymentProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: "verified" | "rejected"; notes?: string }) =>
    z.object({
      id: z.string().uuid(),
      status: z.enum(["verified", "rejected"]),
      notes: z.string().max(500).optional(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    let receipt_serial: string | null = null;
    if (data.status === "verified") {
      const { data: existing } = await supabase
        .from("payment_proofs").select("receipt_serial").eq("id", data.id).maybeSingle();
      receipt_serial = existing?.receipt_serial ?? null;
      if (!receipt_serial) {
        const { data: serial, error: sErr } = await supabase
          .rpc("next_receipt_serial", { _year: new Date().getFullYear() });
        if (sErr) throw sErr;
        receipt_serial = serial as unknown as string;
      }
    }

    const { data: updated, error } = await supabase
      .from("payment_proofs")
      .update({
        status: data.status,
        review_notes: data.notes ?? null,
        verified_by: userId,
        verified_at: new Date().toISOString(),
        ...(receipt_serial ? { receipt_serial } : {}),
      })
      .eq("id", data.id)
      .select("id,user_id,purpose,amount")
      .maybeSingle();
    if (error) throw error;

    if (updated) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const naira = `₦${Number(updated.amount).toLocaleString("en-NG")}`;
      await supabaseAdmin.from("notifications").insert({
        user_id: updated.user_id,
        title: data.status === "verified" ? "Payment confirmed" : "Payment could not be confirmed",
        body: data.status === "verified"
          ? `${naira} for ${updated.purpose} has been confirmed. Receipt ${receipt_serial ?? ""}.`.trim()
          : data.notes || `${naira} for ${updated.purpose} was not confirmed. Please check the details and upload again.`,
        link: "/fees",
        category: "fees",
      });
    }
    return { ok: true, receipt_serial };
  });


/** Sessions + levels + programmes for the bursary fee editor. */
export const getFeeEditorOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ data: sessions }, { data: levels }, { data: programmes }] = await Promise.all([
      context.supabase.from("academic_sessions").select("id,name,status").order("start_date", { ascending: false }),
      context.supabase.from("levels").select("id,code,name").order("order_index"),
      context.supabase.from("programmes").select("id,code,name").order("code"),
    ]);
    return { sessions: sessions ?? [], levels: levels ?? [], programmes: programmes ?? [] };
  });
