import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  deleteDocumentRequirement, listDocumentRequirements, upsertDocumentRequirement,
} from "@/lib/documents.functions";

type Audience = "applicant" | "student";

export function DocumentRequirementsCard() {
  const listFn = useServerFn(listDocumentRequirements);
  const saveFn = useServerFn(upsertDocumentRequirement);
  const removeFn = useServerFn(deleteDocumentRequirement);
  const qc = useQueryClient();

  const { data: rows, isLoading } = useQuery({
    queryKey: ["document-requirements", "all"],
    queryFn: () => listFn({ data: { include_inactive: true } }),
  });

  const [audience, setAudience] = useState<Audience>("applicant");
  const [docType, setDocType] = useState("");
  const [label, setLabel] = useState("");
  const [required, setRequired] = useState(true);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["document-requirements"] });

  const save = useMutation({
    mutationFn: (input: Parameters<typeof saveFn>[0]["data"]) => saveFn({ data: input }),
    onSuccess: () => { invalidate(); toast.success("Document list updated"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeFn({ data: { id } }),
    onSuccess: () => { invalidate(); toast.success("Removed"); },
    onError: (e: Error) => toast.error(e.message),
  });

  function add() {
    const key = docType.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (key.length < 2 || label.trim().length < 2) {
      toast.error("Give the document a short key and a name");
      return;
    }
    const next = (rows ?? []).filter((r) => r.audience === audience).length + 1;
    save.mutate({ audience, doc_type: key, label: label.trim(), is_required: required, order_index: next });
    setDocType(""); setLabel(""); setRequired(true);
  }

  const groups: Audience[] = ["applicant", "student"];

  return (
    <Card className="rounded-2xl">
      <CardHeader>
        <CardTitle className="font-serif text-lg">Required documents</CardTitle>
        <p className="text-sm text-muted-foreground">
          What applicants and students are asked to upload. Changes appear on their documents page immediately.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          groups.map((g) => (
            <div key={g} className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                {g === "applicant" ? "Applicants" : "Students"}
              </div>
              <ul className="divide-y rounded-xl border">
                {(rows ?? []).filter((r) => r.audience === g).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
                    <Input
                      className="h-9 max-w-xs flex-1"
                      defaultValue={r.label}
                      onBlur={(e) => {
                        const value = e.target.value.trim();
                        if (value && value !== r.label) {
                          save.mutate({ id: r.id, audience: r.audience, doc_type: r.doc_type, label: value, is_required: r.is_required, order_index: r.order_index, is_active: r.is_active });
                        }
                      }}
                    />
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Switch
                        checked={r.is_required}
                        onCheckedChange={(v) => save.mutate({ id: r.id, audience: r.audience, doc_type: r.doc_type, label: r.label, is_required: v, order_index: r.order_index, is_active: r.is_active })}
                      />
                      Required
                    </label>
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Switch
                        checked={r.is_active}
                        onCheckedChange={(v) => save.mutate({ id: r.id, audience: r.audience, doc_type: r.doc_type, label: r.label, is_required: r.is_required, order_index: r.order_index, is_active: v })}
                      />
                      Shown
                    </label>
                    <Button
                      size="icon" variant="ghost" className="ml-auto text-destructive"
                      aria-label={`Remove ${r.label}`}
                      onClick={() => remove.mutate(r.id)} disabled={remove.isPending}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
                {(rows ?? []).filter((r) => r.audience === g).length === 0 ? (
                  <li className="p-3 text-sm text-muted-foreground">Nothing requested yet.</li>
                ) : null}
              </ul>
            </div>
          ))
        )}

        <div className="grid gap-3 rounded-xl border bg-muted/30 p-4 sm:grid-cols-[10rem_10rem_1fr_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label className="text-xs">Who</Label>
            <Select value={audience} onValueChange={(v) => setAudience(v as Audience)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="applicant">Applicants</SelectItem>
                <SelectItem value="student">Students</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Short key</Label>
            <Input value={docType} onChange={(e) => setDocType(e.target.value)} placeholder="jamb_result" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name shown to them</Label>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="JAMB result slip" />
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={required} onCheckedChange={setRequired} /> Required
            </label>
            <Button className="rounded-full" onClick={add} disabled={save.isPending}>
              <Plus className="mr-1.5 h-4 w-4" /> Add
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
