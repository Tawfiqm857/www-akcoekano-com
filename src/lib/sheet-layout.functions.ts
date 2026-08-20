/**
 * Saved column layouts for the official result sheet, one row per
 * department + level + semester. Reads and writes go through RLS as the
 * signed-in user, so only result staff (registry, ICT, super admin,
 * examination officer, dean, HOD) can persist a layout.
 */

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const keySchema = z.object({
  department_id: z.string().uuid(),
  level_id: z.string().uuid(),
  semester_id: z.string().uuid(),
});

const saveSchema = keySchema.extend({
  visible_columns: z.array(z.string()).max(200),
  course_order: z.array(z.string()).max(400),
});

export type SheetLayoutRow = {
  department_id: string;
  level_id: string;
  semester_id: string;
  visible_columns: string[] | null;
  course_order: string[] | null;
};

export const listSheetLayouts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ keys: z.array(keySchema).max(80) }).parse(d))
  .handler(async ({ data, context }): Promise<SheetLayoutRow[]> => {
    if (data.keys.length === 0) return [];
    const { data: rows, error } = await context.supabase
      .from("sheet_layouts")
      .select("department_id, level_id, semester_id, visible_columns, course_order")
      .in("department_id", Array.from(new Set(data.keys.map((k) => k.department_id))))
      .in("semester_id", Array.from(new Set(data.keys.map((k) => k.semester_id))));
    if (error) throw new Error(error.message);
    const wanted = new Set(data.keys.map((k) => `${k.department_id}|${k.level_id}|${k.semester_id}`));
    return ((rows ?? []) as SheetLayoutRow[]).filter((r) =>
      wanted.has(`${r.department_id}|${r.level_id}|${r.semester_id}`),
    );
  });

export const saveSheetLayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => saveSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("sheet_layouts").upsert(
      {
        department_id: data.department_id,
        level_id: data.level_id,
        semester_id: data.semester_id,
        visible_columns: data.visible_columns,
        course_order: data.course_order,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "department_id,level_id,semester_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const resetSheetLayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => keySchema.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("sheet_layouts")
      .delete()
      .eq("department_id", data.department_id)
      .eq("level_id", data.level_id)
      .eq("semester_id", data.semester_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
