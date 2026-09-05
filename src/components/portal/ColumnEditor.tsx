import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowDown, ArrowUp, Loader2, RotateCcw, Save } from "lucide-react";
import {
  DEFAULT_LAYOUT,
  orderedCourses,
  sheetScopeLabel,
  type OfficialSheet,
  type SheetLayout,
} from "@/lib/official-sheet";

/**
 * On-screen column editor for one official sheet (department + level +
 * semester). Course codes come from the loaded sheet itself — never from a
 * template — and only the credit allowances, visibility and order can change
 * here; no score is touched.
 */

export function ColumnEditor({
  sheet,
  layout,
  open,
  onOpenChange,
  onSave,
  onReset,
  saving,
}: {
  sheet: OfficialSheet;
  layout: SheetLayout;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (layout: SheetLayout) => void;
  onReset: () => void;
  saving: boolean;
}) {
  const [draft, setDraft] = useState<SheetLayout>(layout);

  // Re-seed the draft whenever the dialog opens or the saved layout changes.
  useEffect(() => {
    if (open) {
      setDraft({
        components: layout.components,
        hiddenCourses: layout.hiddenCourses,
        courseOrder: orderedCourses(sheet, { ...layout, hiddenCourses: [] }).map((c) => c.code),
      });
    }
  }, [open, layout, sheet]);

  const move = (code: string, delta: number) => {
    setDraft((d) => {
      const order = [...d.courseOrder];
      const i = order.indexOf(code);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= order.length) return d;
      [order[i], order[j]] = [order[j], order[i]];
      return { ...d, courseOrder: order };
    });
  };

  const toggleCourse = (code: string) => {
    setDraft((d) => ({
      ...d,
      hiddenCourses: d.hiddenCourses.includes(code)
        ? d.hiddenCourses.filter((c) => c !== code)
        : [...d.hiddenCourses, code],
    }));
  };

  const toggleComponent = (key: ComponentKey) => {
    setDraft((d) => {
      const has = d.components.includes(key);
      const components = has
        ? d.components.filter((c) => c !== key)
        : ALL_COMPONENTS.filter((c) => c === key || d.components.includes(c));
      if (components.length === 0) return d; // at least one score column must stay
      return { ...d, components };
    });
  };

  const visibleCount = draft.courseOrder.filter((c) => !draft.hiddenCourses.includes(c)).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif">Sheet columns</DialogTitle>
          <DialogDescription>
            {sheetScopeLabel(sheet)} — saved for this department, level and semester, and used by the
            printed sheet and both downloads.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Score columns</h3>
              <Badge variant="secondary">{draft.components.length} shown per course</Badge>
            </div>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
              {ALL_COMPONENTS.map((key) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <Checkbox
                    checked={draft.components.includes(key)}
                    onCheckedChange={() => toggleComponent(key)}
                  />
                  {COMPONENT_LABELS[key]}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              TCR, TCE, TGP, GPA and CGPA always print in the summary block on the right.
            </p>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Course columns</h3>
              <Badge variant="secondary">
                {visibleCount} of {draft.courseOrder.length} shown
              </Badge>
            </div>
            <div className="divide-y rounded-md border">
              {draft.courseOrder.map((code, i) => {
                const course = sheet.courses.find((c) => c.code === code);
                const hidden = draft.hiddenCourses.includes(code);
                return (
                  <div key={code} className="flex items-center gap-2 px-2 py-1.5">
                    <Checkbox checked={!hidden} onCheckedChange={() => toggleCourse(code)} />
                    <div className="min-w-0 flex-1">
                      <div className={`font-mono text-sm ${hidden ? "text-muted-foreground line-through" : ""}`}>
                        {code}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {course?.title ?? ""} {course?.units ? `· ${course.units} CU` : ""}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={i === 0}
                      onClick={() => move(code, -1)}
                      aria-label={`Move ${code} earlier`}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={i === draft.courseOrder.length - 1}
                      onClick={() => move(code, 1)}
                      aria-label={`Move ${code} later`}
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="ghost"
            onClick={() => {
              setDraft({ ...DEFAULT_LAYOUT, courseOrder: sheet.courses.map((c) => c.code).sort() });
              onReset();
            }}
            disabled={saving}
          >
            <RotateCcw className="mr-2 size-4" /> Reset to default
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => onSave(draft)} disabled={saving}>
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}
              Save layout
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
