/**
 * Editable wording and print options for the two official documents:
 * the examination result sheet and the academic transcript.
 *
 * Super admins edit these on the Document Layouts page; the values are stored
 * in `document_templates.config`. Screen, PDF, Word and print all read the same
 * resolved values through `getResultSheetBranding()` / `getTranscriptBranding()`,
 * so one edit changes every output. Per-sheet column edits (ColumnEditor) still
 * override the course/column arrangement on top of this.
 */

export type ResultSheetBranding = {
  awarding_body: string;
  awarding_address: string;
  sheet_title: string;
  institution: string;
  show_crest: boolean;
  orientation: "portrait" | "landscape";
  margin: number;
  signatories: string[];
  footer_note: string;
};

export type TranscriptBranding = {
  institution: string;
  office_line: string;
  official_title: string;
  unofficial_title: string;
  watermark_text: string;
  show_crest: boolean;
  signatories: string[];
  footer_note: string;
};

export const DEFAULT_RESULT_SHEET_BRANDING: ResultSheetBranding = {
  awarding_body: "FEDERAL UNIVERSITY DUTSIN-MA",
  awarding_address: "P.M.B. 5001 KATSINA STATE",
  sheet_title: "AFFILIATED COLLEGES OF EDUCATION EXAMINATION RESULT SHEET",
  institution: "Aminu Kano College of Education, Kano",
  show_crest: true,
  orientation: "landscape",
  margin: 24,
  signatories: ["Examination Officer", "Head of Department", "Dean of School", "Registrar", "Provost"],
  footer_note: "",
};

export const DEFAULT_TRANSCRIPT_BRANDING: TranscriptBranding = {
  institution: "AMINU KANO COLLEGE OF EDUCATION",
  office_line: "Office of the Registrar",
  official_title: "Official Academic Transcript",
  unofficial_title: "Academic Transcript (Unofficial)",
  watermark_text: "UNOFFICIAL · STUDENT COPY",
  show_crest: true,
  signatories: ["Registrar", "Provost"],
  footer_note:
    "This is an unofficial student copy. Official transcripts bear the Registrar's signature and a serial number issued by the Office of the Registrar.",
};

export type TemplateKind = "result_sheet" | "transcript";

/** Merge a stored config over the built-in defaults, ignoring unknown keys. */
export function mergeBranding<T extends object>(defaults: T, config: unknown): T {
  if (!config || typeof config !== "object") return { ...defaults };
  const out: any = { ...defaults };
  for (const [k, v] of Object.entries(config as Record<string, unknown>)) {
    if (!(k in out) || v === null || v === undefined) continue;
    if (Array.isArray(out[k])) {
      if (Array.isArray(v)) out[k] = v.map((x) => String(x)).filter(Boolean);
    } else if (typeof out[k] === typeof v) {
      out[k] = v;
    }
  }
  return out as T;
}

/* --------------------- process-wide resolved values --------------------- */

let resultSheet: ResultSheetBranding = { ...DEFAULT_RESULT_SHEET_BRANDING };
let transcript: TranscriptBranding = { ...DEFAULT_TRANSCRIPT_BRANDING };
const listeners = new Set<() => void>();

export const getResultSheetBranding = () => resultSheet;
export const getTranscriptBranding = () => transcript;

export function setResultSheetBranding(config: unknown) {
  resultSheet = mergeBranding(DEFAULT_RESULT_SHEET_BRANDING, config);
  listeners.forEach((l) => l());
}

export function setTranscriptBranding(config: unknown) {
  transcript = mergeBranding(DEFAULT_TRANSCRIPT_BRANDING, config);
  listeners.forEach((l) => l());
}

export function subscribeBranding(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
