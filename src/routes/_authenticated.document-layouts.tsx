import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { LayoutTemplate, RotateCcw, Save, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import akceLogo from "@/assets/akce-logo.asset.json";
import {
  DEFAULT_RESULT_SHEET_BRANDING, DEFAULT_TRANSCRIPT_BRANDING, mergeBranding,
  setResultSheetBranding, setTranscriptBranding,
  type ResultSheetBranding, type TranscriptBranding, type TemplateKind,
} from "@/lib/doc-branding";
import {
  deleteDocumentTemplate, listDocumentTemplates, listTemplateVersions,
  saveDocumentTemplate, setDefaultTemplate,
} from "@/lib/doc-templates.functions";

export const Route = createFileRoute("/_authenticated/document-layouts")({
  component: DocumentLayoutsPage,
  head: () => ({
    meta: [
      { title: "Document Layouts | AKCOE Portal" },
      { name: "description", content: "Redesign the wording, signatories and print options of official result sheets and student transcripts." },
      { property: "og:title", content: "Document Layouts | AKCOE Portal" },
      { property: "og:description", content: "Redesign official result sheets and student transcripts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Template = { id: string; kind: TemplateKind; name: string; is_default: boolean; config: any; version: number };

function DocumentLayoutsPage() {
  const [kind, setKind] = useState<TemplateKind>("result_sheet");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold flex items-center gap-2">
          <LayoutTemplate className="h-6 w-6 text-primary" /> Document Layouts
        </h1>
        <p className="text-sm text-muted-foreground">
          Change the headings, signature lines and print options used by the official result sheet and student
          transcripts. The default layout applies everywhere — on screen, in PDF, in Word and when printing. Per-sheet
          column choices still override the course columns.
        </p>
      </div>

      <Tabs value={kind} onValueChange={(v) => setKind(v as TemplateKind)}>
        <TabsList>
          <TabsTrigger value="result_sheet">Result sheet</TabsTrigger>
          <TabsTrigger value="transcript">Transcript</TabsTrigger>
        </TabsList>
        <TabsContent value="result_sheet" className="mt-4"><Editor kind="result_sheet" /></TabsContent>
        <TabsContent value="transcript" className="mt-4"><Editor kind="transcript" /></TabsContent>
      </Tabs>
    </div>
  );
}

function Editor({ kind }: { kind: TemplateKind }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listDocumentTemplates);
  const saveFn = useServerFn(saveDocumentTemplate);
  const defFn = useServerFn(setDefaultTemplate);
  const delFn = useServerFn(deleteDocumentTemplate);
  const versionsFn = useServerFn(listTemplateVersions);

  const templates = useQuery({ queryKey: ["doc-templates"], queryFn: () => listFn() });
  const mine = useMemo<Template[]>(
    () => ((templates.data ?? []) as any[]).filter((t) => t.kind === kind),
    [templates.data, kind]);

  const [selected, setSelected] = useState<string>("new");
  const [name, setName] = useState("College default");
  const [config, setConfig] = useState<any>(
    kind === "result_sheet" ? { ...DEFAULT_RESULT_SHEET_BRANDING } : { ...DEFAULT_TRANSCRIPT_BRANDING });

  useEffect(() => {
    const t = mine.find((x) => x.id === selected) ?? mine.find((x) => x.is_default);
    if (t) {
      setSelected(t.id);
      setName(t.name);
      setConfig(kind === "result_sheet"
        ? mergeBranding(DEFAULT_RESULT_SHEET_BRANDING, t.config)
        : mergeBranding(DEFAULT_TRANSCRIPT_BRANDING, t.config));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine.length]);

  const versions = useQuery({
    queryKey: ["doc-template-versions", selected],
    queryFn: () => versionsFn({ data: { template_id: selected } }),
    enabled: selected !== "new",
  });

  const applyLive = (cfg: any) => {
    if (kind === "result_sheet") setResultSheetBranding(cfg); else setTranscriptBranding(cfg);
  };

  const save = useMutation({
    mutationFn: (makeDefault: boolean) => saveFn({
      data: { id: selected === "new" ? undefined : selected, kind, name, config, make_default: makeDefault },
    }),
    onSuccess: (r) => {
      setSelected(r.id!);
      applyLive(config);
      toast.success("Layout saved");
      qc.invalidateQueries({ queryKey: ["doc-templates"] });
      qc.invalidateQueries({ queryKey: ["doc-template-defaults"] });
      qc.invalidateQueries({ queryKey: ["doc-template-versions"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save"),
  });

  const makeDefault = useMutation({
    mutationFn: () => defFn({ data: { id: selected, kind } }),
    onSuccess: () => {
      applyLive(config);
      toast.success("Set as the college default");
      qc.invalidateQueries({ queryKey: ["doc-templates"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not change the default"),
  });

  const remove = useMutation({
    mutationFn: () => delFn({ data: { id: selected } }),
    onSuccess: () => {
      setSelected("new");
      toast.success("Layout deleted");
      qc.invalidateQueries({ queryKey: ["doc-templates"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "The default layout cannot be deleted"),
  });

  function restoreDefaults() {
    const base = kind === "result_sheet" ? { ...DEFAULT_RESULT_SHEET_BRANDING } : { ...DEFAULT_TRANSCRIPT_BRANDING };
    setConfig(base);
    toast.info("Built-in wording restored — save to keep it");
  }

  const set = (key: string, value: any) => setConfig((c: any) => ({ ...c, [key]: value }));
  const current = mine.find((t) => t.id === selected);

  if (templates.isLoading) return <Skeleton className="h-72 w-full" />;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Layout</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Saved layouts</Label>
                <Select value={selected} onValueChange={(v) => {
                  setSelected(v);
                  const t = mine.find((x) => x.id === v);
                  if (t) {
                    setName(t.name);
                    setConfig(kind === "result_sheet"
                      ? mergeBranding(DEFAULT_RESULT_SHEET_BRANDING, t.config)
                      : mergeBranding(DEFAULT_TRANSCRIPT_BRANDING, t.config));
                  } else {
                    setName("New layout");
                    restoreDefaults();
                  }
                }}>
                  <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {mine.map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.name}{t.is_default ? " (default)" : ""}</SelectItem>
                    ))}
                    <SelectItem value="new">+ New layout</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="w-56" />
              </div>
              {current?.is_default && <Badge variant="secondary">College default</Badge>}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button onClick={() => save.mutate(false)} disabled={save.isPending}>
                <Save className="mr-2 h-4 w-4" /> Save
              </Button>
              <Button variant="outline" onClick={() => save.mutate(true)} disabled={save.isPending}>
                <Star className="mr-2 h-4 w-4" /> Save &amp; make default
              </Button>
              {selected !== "new" && !current?.is_default && (
                <>
                  <Button variant="outline" onClick={() => makeDefault.mutate()}>Make default</Button>
                  <Button variant="ghost" className="text-destructive" onClick={() => remove.mutate()}>
                    <Trash2 className="mr-2 h-4 w-4" /> Delete
                  </Button>
                </>
              )}
              <Button variant="ghost" onClick={restoreDefaults}>
                <RotateCcw className="mr-2 h-4 w-4" /> Restore built-in wording
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Wording &amp; print options</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {kind === "result_sheet" ? (
              <>
                <Text label="Awarding body" value={config.awarding_body} onChange={(v) => set("awarding_body", v)} />
                <Text label="Awarding body address" value={config.awarding_address} onChange={(v) => set("awarding_address", v)} />
                <Text label="Sheet title" value={config.sheet_title} onChange={(v) => set("sheet_title", v)} />
                <Text label="Institution line" value={config.institution} onChange={(v) => set("institution", v)} />
                <Signatories value={config.signatories} onChange={(v) => set("signatories", v)} />
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Page orientation (PDF)</Label>
                    <Select value={config.orientation} onValueChange={(v) => set("orientation", v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="landscape">Landscape</SelectItem>
                        <SelectItem value="portrait">Portrait</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Page margin (points)</Label>
                    <Input type="number" min={8} max={72} value={config.margin}
                      onChange={(e) => set("margin", Number(e.target.value) || 24)} />
                  </div>
                </div>
                <Toggle label="Show the college crest" checked={!!config.show_crest} onChange={(v) => set("show_crest", v)} />
              </>
            ) : (
              <>
                <Text label="Institution name" value={config.institution} onChange={(v) => set("institution", v)} />
                <Text label="Office line" value={config.office_line} onChange={(v) => set("office_line", v)} />
                <Text label="Official title" value={config.official_title} onChange={(v) => set("official_title", v)} />
                <Text label="Unofficial title" value={config.unofficial_title} onChange={(v) => set("unofficial_title", v)} />
                <Text label="Watermark on student copies" value={config.watermark_text} onChange={(v) => set("watermark_text", v)} />
                <Signatories value={config.signatories} onChange={(v) => set("signatories", v)} />
                <div className="space-y-1">
                  <Label className="text-xs">Footer note on student copies</Label>
                  <Textarea rows={3} value={config.footer_note} onChange={(e) => set("footer_note", e.target.value)} />
                </div>
                <Toggle label="Show the college crest" checked={!!config.show_crest} onChange={(v) => set("show_crest", v)} />
              </>
            )}
          </CardContent>
        </Card>

        {selected !== "new" && (
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Version history</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {(versions.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">No earlier versions yet.</p>}
              {(versions.data ?? []).map((v: any) => (
                <div key={v.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>Version {v.version} · {new Date(v.created_at).toLocaleString()}</span>
                  <Button size="sm" variant="ghost" onClick={() => {
                    setConfig(kind === "result_sheet"
                      ? mergeBranding(DEFAULT_RESULT_SHEET_BRANDING, v.config)
                      : mergeBranding(DEFAULT_TRANSCRIPT_BRANDING, v.config));
                    toast.info(`Loaded version ${v.version} — save to keep it`);
                  }}>Load</Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      <Card className="lg:sticky lg:top-4 h-fit">
        <CardHeader className="pb-3"><CardTitle className="text-base">Live preview</CardTitle></CardHeader>
        <CardContent>
          {kind === "result_sheet"
            ? <ResultPreview c={config as ResultSheetBranding} />
            : <TranscriptPreview c={config as TranscriptBranding} />}
        </CardContent>
      </Card>
    </div>
  );
}

function Text({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-md border px-3 py-2">
      <Label className="text-sm">{label}</Label>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function Signatories({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">Signature lines (one per line)</Label>
      <Textarea
        rows={4}
        value={(value ?? []).join("\n")}
        onChange={(e) => onChange(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))}
      />
    </div>
  );
}

function ResultPreview({ c }: { c: ResultSheetBranding }) {
  return (
    <div className="rounded-md border bg-card p-4 text-center">
      {c.show_crest && <img src={akceLogo.url} alt="" className="mx-auto h-12 w-12 object-contain" />}
      <div className="font-serif text-sm font-bold uppercase text-primary">{c.awarding_body}</div>
      <div className="text-[11px] text-muted-foreground">{c.awarding_address}</div>
      <div className="mt-1 text-[11px] font-semibold uppercase tracking-widest">{c.sheet_title}</div>
      <div className="mt-3 text-left text-xs">
        <div><b>INSTITUTION:</b> <u>{c.institution}</u></div>
        <div><b>DEPARTMENT:</b> <u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u></div>
        <div><b>PROGRAMME OF STUDY:</b> <u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u></div>
      </div>
      <table className="mt-3 w-full border-collapse text-[10px]">
        <thead>
          <tr>
            <th className="border p-1">S/N</th>
            <th className="border p-1">NAME &amp; MATRIC NUMBER</th>
            <th className="border p-1">COURSES</th>
            <th className="border p-1">CURRENT</th>
            <th className="border p-1">REMARK</th>
          </tr>
        </thead>
        <tbody>
          <tr><td className="border p-1">1</td><td className="border p-1 text-left">SPECIMEN STUDENT<br />ABC/2024/0001</td><td className="border p-1">55</td><td className="border p-1">3.20</td><td className="border p-1">PASS</td></tr>
        </tbody>
      </table>
      <div className="mt-4 flex justify-between gap-2 text-[9px]">
        {c.signatories.map((s) => (
          <div key={s} className="flex-1 border-t border-foreground pt-0.5">{s}</div>
        ))}
      </div>
      <p className="mt-2 text-[9px] text-muted-foreground">
        PDF: {c.orientation}, {c.margin}pt margin
      </p>
    </div>
  );
}

function TranscriptPreview({ c }: { c: TranscriptBranding }) {
  return (
    <div className="relative overflow-hidden rounded-md border bg-card p-4">
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="rotate-[-30deg] whitespace-nowrap font-serif text-2xl font-bold text-foreground/5">
          {c.watermark_text}
        </span>
      </div>
      <div className="relative">
        <div className="flex items-center justify-center gap-2 border-b-2 border-foreground pb-2 text-center">
          {c.show_crest && <img src={akceLogo.url} alt="" className="h-12 w-12 object-contain" />}
          <div>
            <div className="font-serif text-sm font-bold">{c.institution}</div>
            <div className="text-[10px] uppercase tracking-widest">{c.office_line}</div>
            <div className="text-[10px]">{c.official_title}</div>
            <div className="text-[10px] italic text-muted-foreground">student copy: {c.unofficial_title}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-1 text-[11px]">
          <div><b>Full name:</b> SPECIMEN STUDENT</div>
          <div><b>Matric No.:</b> ABC/2024/0001</div>
          <div><b>Programme:</b> NCE Primary Education</div>
          <div><b>CGPA:</b> 3.42</div>
        </div>
        <div className="mt-6 flex gap-6 text-[10px]">
          {c.signatories.map((s) => (
            <div key={s} className="flex-1 border-t border-foreground pt-0.5">{s}</div>
          ))}
        </div>
        <p className="mt-3 text-[9px] italic text-muted-foreground">{c.footer_note}</p>
      </div>
    </div>
  );
}
