import akceLogo from "@/assets/akce-logo.asset.json";
import type { ExamCardData } from "@/lib/idcards.functions";

/** Printable examination card: photo, identity block and the papers to sit. */
export function ExamCard({ data }: { data: ExamCardData }) {
  const { card, papers, semester_label, session_name } = data;
  const initials = (card.full_name || "?").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  return (
    <div className="print-sheet mx-auto max-w-3xl bg-card p-6">
      <header className="mb-4 border-b-2 border-foreground pb-3 text-center">
        <div className="flex items-center justify-center gap-3">
          <img src={akceLogo.url} alt="" className="h-14 w-14 object-contain" />
          <div>
            <h2 className="font-serif text-lg font-bold uppercase tracking-wide">Aminu Kano College of Education</h2>
            <div className="text-[11px] uppercase tracking-widest">Examination Card</div>
            <div className="text-[11px]">
              {session_name ?? "—"}{semester_label ? ` — ${semester_label}` : ""}
            </div>
          </div>
        </div>
      </header>

      <section className="mb-4 flex gap-4">
        <div className="size-24 shrink-0 overflow-hidden rounded border bg-muted">
          {card.photo_url ? (
            <img src={card.photo_url} alt={card.full_name} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center font-serif text-2xl text-muted-foreground">{initials}</div>
          )}
        </div>
        <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-1 text-xs">
          <div><b>Name:</b> <span className="uppercase">{card.full_name}</span></div>
          <div><b>Matric No.:</b> <span className="font-mono">{card.matric_number}</span></div>
          <div><b>Programme:</b> {card.programme ?? "—"}</div>
          <div><b>Department:</b> {card.department ?? "—"}</div>
          <div><b>Level:</b> {card.level ?? "—"}</div>
          <div><b>School:</b> {card.faculty ?? "—"}</div>
        </div>
      </section>

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="border border-foreground p-1 text-left w-10">S/N</th>
            <th className="border border-foreground p-1 text-left w-24">Code</th>
            <th className="border border-foreground p-1 text-left">Course Title</th>
            <th className="border border-foreground p-1 text-center w-12">CU</th>
            <th className="border border-foreground p-1 text-center w-28">Date</th>
            <th className="border border-foreground p-1 text-center w-24">Time</th>
            <th className="border border-foreground p-1 text-left w-32">Venue</th>
            <th className="border border-foreground p-1 text-center w-24">Signature</th>
          </tr>
        </thead>
        <tbody>
          {papers.length === 0 ? (
            <tr>
              <td colSpan={8} className="border border-foreground p-6 text-center italic">
                No registered courses for the current semester.
              </td>
            </tr>
          ) : papers.map((p, i) => (
            <tr key={`${p.code}-${i}`}>
              <td className="border border-foreground p-1 text-center">{i + 1}</td>
              <td className="border border-foreground p-1 font-mono">{p.code}</td>
              <td className="border border-foreground p-1">{p.title}</td>
              <td className="border border-foreground p-1 text-center">{p.units}</td>
              <td className="border border-foreground p-1 text-center">{p.exam_date ?? "—"}</td>
              <td className="border border-foreground p-1 text-center">
                {p.start_time ? `${p.start_time}${p.end_time ? `–${p.end_time}` : ""}` : "—"}
              </td>
              <td className="border border-foreground p-1">{p.venue ?? "—"}</td>
              <td className="border border-foreground p-1"></td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-8 grid grid-cols-2 gap-10 text-xs">
        <div className="border-t border-foreground pt-1 text-center">Student's signature</div>
        <div className="border-t border-foreground pt-1 text-center">Examination Officer</div>
      </div>
      <p className="mt-4 text-[10px] italic text-muted-foreground">
        This card must be presented at every examination venue together with a valid student ID card.
      </p>
    </div>
  );
}
