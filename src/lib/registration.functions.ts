import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const MAX_CREDIT_UNITS = 24;

export type RegistrationCourse = {
  offering_id: string;
  course_id: string;
  code: string;
  title: string;
  credit_units: number;
  category: string;
  registration_id: string | null;
  registration_status: "pending" | "approved" | "rejected" | null;
};

/** Everything the student registration screen needs in one call. */
export const getMyRegistrationContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const { data: student } = await supabase
      .from("students")
      .select("id,matric_number,full_name,programme_id,department_id,current_level_id,programme:programmes(code,name),level:levels(code,name),department:departments(code,name)")
      .eq("auth_user_id", userId)
      .maybeSingle();

    if (!student) {
      return { student: null, semester: null, courses: [] as RegistrationCourse[], registered_units: 0, max_units: MAX_CREDIT_UNITS, outstanding: 0 };
    }

    const { data: semester } = await supabase
      .from("semesters")
      .select("id,type,label,registration_open,registration_start,registration_end,session:academic_sessions(id,name)")
      .eq("is_current", true)
      .maybeSingle();

    let courses: RegistrationCourse[] = [];
    if (semester?.id) {
      const { data: offerings, error } = await supabase
        .from("course_offerings")
        .select("id,course:courses(id,code,title,credit_units,category,level_id,department_id,is_active)")
        .eq("semester_id", semester.id);
      if (error) throw error;

      const { data: regs } = await supabase
        .from("course_registrations")
        .select("id,offering_id,status")
        .eq("student_id", student.id);
      const regByOffering = new Map((regs ?? []).map((r) => [r.offering_id, r]));

      courses = (offerings ?? [])
        .filter((o) => {
          // Courses offered this semester at the student's level: their own department's
          // courses plus shared ones such as general studies.
          const c = o.course as unknown as { level_id: string; is_active: boolean } | null;
          return !!c && c.is_active && c.level_id === student.current_level_id;
        })
        .map((o) => {
          const c = o.course as unknown as { id: string; code: string; title: string; credit_units: number; category: string };
          const reg = regByOffering.get(o.id);
          return {
            offering_id: o.id,
            course_id: c.id,
            code: c.code,
            title: c.title,
            credit_units: c.credit_units,
            category: c.category,
            registration_id: reg?.id ?? null,
            registration_status: (reg?.status ?? null) as RegistrationCourse["registration_status"],
          };
        })
        .sort((a, b) => a.code.localeCompare(b.code));
    }

    const registered_units = courses
      .filter((c) => c.registration_status && c.registration_status !== "rejected")
      .reduce((s, c) => s + c.credit_units, 0);

    // Outstanding fees for the current session (informational — registration is not blocked here).
    let outstanding = 0;
    const sessionId = (semester?.session as unknown as { id: string } | null)?.id ?? null;
    if (sessionId) {
      const [{ data: items }, { data: proofs }] = await Promise.all([
        supabase.from("fee_items").select("amount,level_id,programme_id").eq("is_active", true).eq("audience", "student").eq("session_id", sessionId),
        supabase.from("payment_proofs").select("amount,status").eq("user_id", userId).eq("status", "verified"),
      ]);
      const expected = (items ?? [])
        .filter((i) => (!i.level_id || i.level_id === student.current_level_id) && (!i.programme_id || i.programme_id === student.programme_id))
        .reduce((s, i) => s + Number(i.amount), 0);
      const paid = (proofs ?? []).reduce((s, p) => s + Number(p.amount), 0);
      outstanding = Math.max(0, expected - paid);
    }

    return { student, semester, courses, registered_units, max_units: MAX_CREDIT_UNITS, outstanding };
  });

export const registerCourses = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { offering_ids: string[] }) =>
    z.object({ offering_ids: z.array(z.string().uuid()).min(1).max(30) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: student } = await supabase
      .from("students").select("id").eq("auth_user_id", userId).maybeSingle();
    if (!student) throw new Error("Only students can register courses");

    const { data: existing } = await supabase
      .from("course_registrations").select("offering_id").eq("student_id", student.id);
    const already = new Set((existing ?? []).map((r) => r.offering_id));
    const toAdd = data.offering_ids.filter((id) => !already.has(id));
    if (toAdd.length === 0) return { added: 0 };

    const { error } = await supabase
      .from("course_registrations")
      .insert(toAdd.map((offering_id) => ({ student_id: student.id, offering_id })));
    if (error) throw error;
    return { added: toAdd.length };
  });

export const dropRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { registration_id: string }) => z.object({ registration_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: student } = await supabase
      .from("students").select("id").eq("auth_user_id", userId).maybeSingle();
    if (!student) throw new Error("Only students can drop courses");
    const { error } = await supabase
      .from("course_registrations")
      .delete()
      .eq("id", data.registration_id)
      .eq("student_id", student.id)
      .eq("status", "pending");
    if (error) throw error;
    return { ok: true };
  });
