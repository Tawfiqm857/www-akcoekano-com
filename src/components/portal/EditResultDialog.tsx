import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { updateResultScores } from "@/lib/result-edit.functions";
import type { ArchiveRow } from "@/lib/results-archive.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Pencil } from "lucide-react";

type EditableRow = Pick<
  ArchiveRow,
  "id" | "ca_score" | "exam_score" | "status_code" | "matric_number" | "student_name" | "course_code" | "course_title"
>;

const STATUSES = [
  { value: "OK", label: "OK — scored" },
  { value: "ABS", label: "ABS — absent" },
  { value: "INC", label: "INC — incomplete" },
  { value: "WH", label: "WH — withheld" },
];

export function EditResultDialog({ row, onSaved }: { row: EditableRow; onSaved?: () => void }) {
  const save = useServerFn(updateResultScores);
  const [open, setOpen] = useState(false);
  const r = row as EditableRow & { ca1?: number | null; ca2?: number | null; ca3?: number | null; ca4?: number | null };
  const [ca1, setCa1] = useState(r.ca1?.toString() ?? "");
  const [ca2, setCa2] = useState(r.ca2?.toString() ?? "");
  const [ca3, setCa3] = useState(r.ca3?.toString() ?? "");
  const [ca4, setCa4] = useState(r.ca4?.toString() ?? "");
  const [ca, setCa] = useState(row.ca_score?.toString() ?? "");
  const [exam, setExam] = useState(row.exam_score?.toString() ?? "");
  const [statusCode, setStatusCode] = useState(row.status_code || "OK");
  const [note, setNote] = useState("");

  const num = (v: string) => {
    const s = v.trim();
    if (s === "") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };

  const parts = [num(ca1), num(ca2), num(ca3), num(ca4)];
  const hasParts = parts.some((p) => p !== null);
  const caTotal: number | null = hasParts
    ? parts.reduce<number>((sum, p) => sum + (p ?? 0), 0)
    : num(ca);

  const examNum = num(exam);

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          result_id: row.id,
          ca_score: caTotal,
          ca1: parts[0],
          ca2: parts[1],
          ca3: parts[2],
          ca4: parts[3],
          exam_score: examNum,
          status_code: statusCode as "OK" | "ABS" | "INC" | "WH",
          note: note.trim() || undefined,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Result updated — total ${res.total_score}`);
      setOpen(false);
      onSaved?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const outOfRange = [...parts, caTotal, examNum].some((v) => v !== null && (v < 0 || v > 100));
  const invalid = outOfRange || (caTotal ?? 0) + (examNum ?? 0) > 100;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Edit result">
          <Pencil className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-serif">Edit result</DialogTitle>
          <DialogDescription>
            {row.student_name} · {row.matric_number} — {row.course_code} {row.course_title}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-4">
          {([["CA1", ca1, setCa1], ["CA2", ca2, setCa2], ["CA3", ca3, setCa3], ["CA4", ca4, setCa4]] as const).map(
            ([label, value, setter]) => (
              <div key={label} className="space-y-2">
                <Label htmlFor={label}>{label}</Label>
                <Input
                  id={label}
                  inputMode="decimal"
                  value={value}
                  onChange={(e) => setter(e.target.value)}
                />
              </div>
            ),
          )}

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="ca">CA total</Label>
            <Input
              id="ca"
              inputMode="decimal"
              value={hasParts ? String(caTotal ?? "") : ca}
              disabled={hasParts}
              onChange={(e) => setCa(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {hasParts ? "Sum of CA1–CA4" : "Used as recorded when no components are entered"}
            </p>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="exam">Exam score</Label>
            <Input id="exam" inputMode="decimal" value={exam} onChange={(e) => setExam(e.target.value)} />
            <p className="text-xs text-muted-foreground">CA total + exam must not exceed 100</p>
          </div>
          <div className="space-y-2 sm:col-span-4">
            <Label>Status</Label>
            <Select value={statusCode} onValueChange={setStatusCode}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:col-span-4">
            <Label htmlFor="note">Reason for correction (optional)</Label>
            <Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>


        <p className="text-xs text-muted-foreground">
          Grade, grade point, semester GPA and CGPA are recomputed automatically, and the change is recorded
          in the audit trail.
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => mutation.mutate()} disabled={invalid || mutation.isPending}>
            {mutation.isPending ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
