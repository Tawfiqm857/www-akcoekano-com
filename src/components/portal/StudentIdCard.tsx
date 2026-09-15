import { useEffect, useState } from "react";
import akceLogo from "@/assets/akce-logo.asset.json";
import type { IdCardData } from "@/lib/idcards.functions";

/**
 * Printable student ID card, ~86 x 54 mm at print scale. The QR code points at
 * the public verification page for the matric number on the card.
 */
export function StudentIdCard({ card }: { card: IdCardData }) {
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const url = `${window.location.origin}${card.verify_path}`;
    import("qrcode")
      .then((m) => m.toDataURL(url, { margin: 0, width: 160 }))
      .then((d) => { if (alive) setQr(d); })
      .catch(() => { if (alive) setQr(null); });
    return () => { alive = false; };
  }, [card.verify_path]);

  const initials = (card.full_name || "?").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  return (
    <div className="avoid-break w-[340px] overflow-hidden rounded-xl border-2 border-primary bg-card shadow-sm">
      <div className="flex items-center gap-2 bg-primary px-3 py-2 text-primary-foreground">
        <img src={akceLogo.url} alt="" className="size-9 rounded bg-white object-contain p-0.5" />
        <div className="min-w-0 leading-tight">
          <div className="truncate font-serif text-[11px] font-bold uppercase tracking-wide">
            Aminu Kano College of Education
          </div>
          <div className="text-[9px] uppercase tracking-[0.2em] opacity-90">Student Identity Card</div>
        </div>
      </div>

      <div className="flex gap-3 p-3">
        <div className="size-[86px] shrink-0 overflow-hidden rounded border bg-muted">
          {card.photo_url ? (
            <img src={card.photo_url} alt={card.full_name} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center font-serif text-2xl text-muted-foreground">
              {initials}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1 text-[11px] leading-tight">
          <div className="truncate font-semibold uppercase">{card.full_name}</div>
          <div className="font-mono text-[12px]">{card.matric_number}</div>
          <div className="truncate text-muted-foreground">{card.programme ?? "—"}</div>
          <div className="truncate text-muted-foreground">
            {card.department ?? "—"}{card.level ? ` · ${card.level}` : ""}
          </div>
          <div className="text-muted-foreground">
            Valid for {card.session_name ?? "current session"}
          </div>
        </div>
        <div className="shrink-0 self-end">
          {qr ? <img src={qr} alt="Verification QR code" className="size-16" /> : <div className="size-16 rounded bg-muted" />}
        </div>
      </div>

      <div className="flex items-center justify-between border-t px-3 py-1.5 text-[9px] text-muted-foreground">
        <span>{card.is_active ? "Active student" : "Not active"}</span>
        <span>Scan to verify · akcoekano.com</span>
      </div>
    </div>
  );
}
