import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Student ID cards, exam cards, session clearance and the public verification
 * lookup. Nothing here touches results, scores or the approval chain — these
 * are presentation-only reads plus the clearance checklist.
 */

const STAFF_ROLES = ["registry", "super_admin", "ict_admin", "provost", "dean", "hod", "examination_officer", "bursary"] as const;
const CLEARANCE_ROLES = ["registry", "super_admin", "ict_admin"] as const;

async function roles(supabase: any, userId: string): Promise<string[]> {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).map((r: any) => r.role as string);
}

async function assertAny(supabase: any, userId: string, allowed: readonly string[]) {
  const mine = await roles(supabase, userId);
  if (!mine.some((r) => allowed.includes(r))) throw new Error(`Forbidden: requires one of ${allowed.join(", ")}`);
}

const STUDENT_SELECT = `
  id, matric_number, full_name, entry_year, current_level_id, is_active,
  programme:programmes(name, code, duration_years),
  department:departments(name, code, faculty:faculties(name)),
  current_level:levels(name, code),
  auth_user_id
`;

export interface IdCardData {
  student_id: string;
  matric_number: string;
  full_name: string;
  programme: string | null;
  department: string | null;
  faculty: string | null;
  level: string | null;
  entry_year: number | null;
  is_active: boolean;
  photo_url: string | null;
  session_name: string | null;
  session_end: string | null;
  verify_path: string;
}

async function buildCard(supabase: any, studentId: string): Promise<IdCardData> {
  const { data: s, error } = await supabase.from("students").select(STUDENT_SELECT).eq("id", studentId).maybeSingle();
  if (error) throw error;
  if (!s) throw new Error("Student not found");

  let photo_url: string | null = null;
  let name = s.full_name as string | null;
  if (s.auth_user_id) {
    const { data: prof } = await supabase
      .from("profiles").select("full_name, avatar_url").eq("id", s.auth_user_id).maybeSingle();
    photo_url = prof?.avatar_url ?? null;
    name = name || prof?.full_name || null;
  }

  const { data: session } = await supabase
    .from("academic_sessions").select("name, end_date").eq("status", "active").maybeSingle();

  return {
    student_id: s.id,
    matric_number: s.matric_number,
    full_name: name ?? "—",
    programme: s.programme?.name ?? null,
    department: s.department?.name ?? null,
    faculty: s.department?.faculty?.name ?? null,
    level: s.current_level?.name ?? null,
    entry_year: s.entry_year ?? null,
    is_active: !!s.is_active,
    photo_url,
    session_name: session?.name ?? null,
    session_end: session?.end_date ?? null,
    verify_path: `/verify/${encodeURIComponent(s.matric_number)}`,
  };
}

async function myStudentId(supabase: any, userId: string): Promise<string | null> {
  const { data } = await supabase.from("students").select("id").eq("auth_user_id", userId).maybeSingle();
  return data?.id ?? null;
}

export const getMyIdCard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<IdCardData | null> => {
    const { supabase, userId } = context;
    const id = await myStudentId(supabase, userId);
    if (!id) return null;
    return buildCard(supabase, id);
  });

export const getStudentIdCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ student_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<IdCardData> => {
    const { supabase, userId } = context;
    await assertAny(supabase, userId, STAFF_ROLES);
    return buildCard(supabase, data.student_id);
  });

/** Batch card data for printing a whole level / department at once. */
export const getIdCardBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      department_id: z.string().uuid().optional(),
      level_id: z.string().uuid().optional(),
      limit: z.number().int().min(1).max(400).optional().default(120),
    }).parse(d ?? {})
  )
  .handler(async ({ data, context }): Promise<IdCardData[]> => {
    const { supabase, userId } = context;
    await assertAny(supabase, userId, STAFF_ROLES);
    let q = supabase.from("students").select("id").eq("is_active", true).order("matric_number").limit(data.limit);
    if (data.department_id) q = q.eq("department_id", data.department_id);
    if (data.level_id) q = q.eq("current_level_id", data.level_id);
    const { data: rows, error } = await q;
    if (error) throw error;
    const out: IdCardData[] = [];
    for (const r of rows ?? []) out.push(await buildCard(supabase, r.id));
    return out;
  });

/* ------------------------------ exam card ------------------------------ */

export interface ExamCardPaper {
  code: string;
  title: string;
  units: number;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  venue: string | null;
}

export interface ExamCardData {
  card: IdCardData;
  semester_label: string | null;
  session_name: string | null;
  papers: ExamCardPaper[];
}

async function buildExamCard(supabase: any, studentId: string): Promise<ExamCardData> {
  const card = await buildCard(supabase, studentId);
  const { data: sem } = await supabase
    .from("semesters").select("id, type, label, session:academic_sessions(name)").eq("is_current", true).maybeSingle();
  if (!sem?.id) return { card, semester_label: null, session_name: null, papers: [] };

  const { data: regs } = await supabase
    .from("course_registrations")
    .select(`
      status,
      offering:course_offerings!inner(
        id, semester_id,
        course:courses!inner(code, title, credit_units)
      )
    `)
    .eq("student_id", studentId)
    .in("status", ["pending", "approved"]);

  const mine = (regs ?? []).filter((r: any) => r.offering?.semester_id === sem.id);
  const offeringIds = mine.map((r: any) => r.offering.id);
  const scheduleByOffering = new Map<string, any>();
  if (offeringIds.length) {
    const { data: sched } = await supabase
      .from("exam_schedules")
      .select("offering_id, exam_date, start_time, end_time, venue")
      .in("offering_id", offeringIds);
    for (const s of sched ?? []) scheduleByOffering.set(s.offering_id, s);
  }

  const papers: ExamCardPaper[] = mine.map((r: any) => {
    const s = scheduleByOffering.get(r.offering.id);
    return {
      code: r.offering.course.code,
      title: r.offering.course.title,
      units: r.offering.course.credit_units ?? 0,
      exam_date: s?.exam_date ?? null,
      start_time: s?.start_time ?? null,
      end_time: s?.end_time ?? null,
      venue: s?.venue ?? null,
    };
  }).sort((a: ExamCardPaper, b: ExamCardPaper) =>
    (a.exam_date ?? "9999").localeCompare(b.exam_date ?? "9999") || a.code.localeCompare(b.code));

  const label = sem.label || `${sem.type === "first" ? "First" : "Second"} Semester`;
  return { card, semester_label: label, session_name: sem.session?.name ?? null, papers };
}

export const getMyExamCard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ExamCardData | null> => {
    const { supabase, userId } = context;
    const id = await myStudentId(supabase, userId);
    if (!id) return null;
    return buildExamCard(supabase, id);
  });

export const getStudentExamCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ student_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ExamCardData> => {
    const { supabase, userId } = context;
    await assertAny(supabase, userId, STAFF_ROLES);
    return buildExamCard(supabase, data.student_id);
  });

/* ------------------------------ clearance ------------------------------ */

export const listClearances = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      session_id: z.string().uuid().optional(),
      department_id: z.string().uuid().optional(),
      level_id: z.string().uuid().optional(),
      search: z.string().max(120).optional().default(""),
      limit: z.number().int().min(1).max(200).optional().default(60),
    }).parse(d ?? {})
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAny(supabase, userId, STAFF_ROLES);

    let sessionId = data.session_id;
    if (!sessionId) {
      const { data: s } = await supabase.from("academic_sessions").select("id").eq("status", "active").maybeSingle();
      sessionId = s?.id;
    }

    let q = supabase
      .from("students")
      .select("id, matric_number, full_name, department:departments(name), current_level:levels(name)")
      .eq("is_active", true)
      .order("matric_number")
      .limit(data.limit);
    if (data.department_id) q = q.eq("department_id", data.department_id);
    if (data.level_id) q = q.eq("current_level_id", data.level_id);
    if (data.search) q = q.or(`matric_number.ilike.%${data.search}%,full_name.ilike.%${data.search}%`);
    const { data: students, error } = await q;
    if (error) throw error;

    const ids = (students ?? []).map((s: any) => s.id);
    const byStudent = new Map<string, any>();
    if (sessionId && ids.length) {
      const { data: rows } = await supabase
        .from("student_clearances").select("*").eq("session_id", sessionId).in("student_id", ids);
      for (const r of rows ?? []) byStudent.set(r.student_id, r);
    }

    return {
      session_id: sessionId ?? null,
      rows: (students ?? []).map((s: any) => ({
        student_id: s.id,
        matric_number: s.matric_number,
        full_name: s.full_name,
        department: s.department?.name ?? null,
        level: s.current_level?.name ?? null,
        clearance: byStudent.get(s.id) ?? null,
      })),
    };
  });

export const setClearance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      student_id: z.string().uuid(),
      session_id: z.string().uuid(),
      documents_complete: z.boolean(),
      registration_approved: z.boolean(),
      records_verified: z.boolean(),
      notes: z.string().max(500).optional().nullable(),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAny(supabase, userId, CLEARANCE_ROLES);
    const complete = data.documents_complete && data.registration_approved && data.records_verified;
    const { error } = await supabase.from("student_clearances").upsert({
      ...data,
      notes: data.notes ?? null,
      cleared_by: complete ? userId : null,
      cleared_at: complete ? new Date().toISOString() : null,
    }, { onConflict: "student_id,session_id" });
    if (error) throw error;
    return { ok: true, cleared: complete };
  });

export const getMyClearance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const id = await myStudentId(supabase, userId);
    if (!id) return null;
    const { data: session } = await supabase
      .from("academic_sessions").select("id, name").eq("status", "active").maybeSingle();
    if (!session?.id) return null;
    const { data } = await supabase
      .from("student_clearances").select("*").eq("student_id", id).eq("session_id", session.id).maybeSingle();
    return { session_name: session.name, clearance: data ?? null };
  });

/* --------------------------- public verification --------------------------- */

export interface VerifyResult {
  valid: boolean;
  matric_number: string;
  full_name: string | null;
  programme: string | null;
  level: string | null;
}

/** Confirms a card is genuine. Deliberately returns nothing beyond these fields. */
export const verifyStudentCard = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ matric: z.string().min(3).max(40) }).parse(d))
  .handler(async ({ data }): Promise<VerifyResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: s } = await supabaseAdmin
      .from("students")
      .select("matric_number, full_name, is_active, auth_user_id, programme:programmes(name), current_level:levels(name)")
      .ilike("matric_number", data.matric.trim())
      .maybeSingle();

    if (!s) {
      return { valid: false, matric_number: data.matric.trim(), full_name: null, programme: null, level: null };
    }
    let name = s.full_name as string | null;
    if (!name && s.auth_user_id) {
      const { data: p } = await supabaseAdmin.from("profiles").select("full_name").eq("id", s.auth_user_id).maybeSingle();
      name = p?.full_name ?? null;
    }
    return {
      valid: !!s.is_active,
      matric_number: s.matric_number,
      full_name: name ?? null,
      programme: (s as any).programme?.name ?? null,
      level: (s as any).current_level?.name ?? null,
    };
  });
