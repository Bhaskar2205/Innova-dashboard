import Link from "next/link";
import { requireStaff } from "@/lib/accounts";
import { hideAmounts, todayIso } from "@/lib/format";
import { Icon } from "@/components/icons";
import { StaffShell } from "@/components/portal-shell";
import { lockedPath, sheetAccessLabel, sheetWhat, staffAreas, staffCan, staffPages } from "@/lib/staff-access";
import { STAFF_AREAS, type StaffArea } from "@/lib/types";

/** One tile per part of the portal; each person sees only the ones the owner gave them. */
const TILES: { area: StaffArea; href: string; icon: string; title: string; hi: string; text: string }[] = [
  { area: "sampling", href: "/staff/sampling", icon: "sampling", title: "Sampling", hi: "सैंपलिंग", text: "Move a sample to its next step" },
  { area: "stock", href: "/staff/stock", icon: "box", title: "Stock in / out", hi: "स्टॉक आया / गया", text: "Metal, stones, findings, packaging" },
  { area: "production", href: "/staff/production", icon: "production", title: "Production", hi: "आज का उत्पादन", text: "Cast, set, QC, dispatched" },
  { area: "qc", href: "/staff/qc", icon: "quality", title: "Rejection", hi: "रिजेक्शन / QC", text: "Rejected pieces and why" },
  { area: "orders", href: "/staff/orders", icon: "orders", title: "Order stage", hi: "ऑर्डर स्टेज", text: "Move an order forward" },
];

export default async function StaffHome() {
  const { db, me } = await requireStaff();
  const tiles = TILES.filter((t) => staffCan(me, t.area));
  const pages = staffPages(staffAreas(me));
  const sheets = db.sources.filter((src) => me.sheets?.[src.id]);
  const asked = new Set(db.accessRequests?.filter((r) => r.staffId === me.id && !r.declined).map((r) => r.what));
  const locked = [
    ...STAFF_AREAS.filter((a) => !staffCan(me, a.key)).map((a) => ({ what: a.key as string, label: a.label })),
    ...db.sources.filter((src) => !me.sheets?.[src.id]).map((src) => ({ what: sheetWhat(src.id), label: src.label })),
  ];
  const today = todayIso();
  const longDate = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(new Date(`${today}T12:00:00+05:30`));
  const mine = db.activity
    .filter((a) => a.role === "staff" && a.by === me.name && new Date(a.at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === today)
    .reverse();
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

  return (
    <StaffShell back={false}>
      <section className="onyx-panel relative mb-5 overflow-hidden rounded-3xl px-5 py-6 shadow-lift">
        <div
          className="jaali pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{ maskImage: "linear-gradient(110deg, transparent 30%, black 85%)", WebkitMaskImage: "linear-gradient(110deg, transparent 30%, black 85%)" }}
          aria-hidden
        />
        <div className="relative">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.22em] text-gold-2">{longDate}</p>
          <h1 className="font-display mt-2 text-[34px] font-semibold leading-tight text-[#fbf3e2]">Namaste, {me.name}</h1>
          <p className="mt-1 text-[14px] text-onyx-ink-2">{tiles.length ? "What would you like to enter? · क्या दर्ज करना है?" : "Your tabs are in the menu and below. · आपके टैब"}</p>
        </div>
      </section>
      {!tiles.length && !pages.length && !sheets.length && (
        <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-[14px] text-ink-2">
          All tabs are locked for now. Tap one below to ask the owner for it.
          <br />
          अभी सभी टैब लॉक हैं। नीचे किसी टैब पर टैप करके मालिक से एक्सेस मांगें।
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="group flex min-h-[148px] flex-col rounded-2xl border border-border bg-surface p-4 shadow-card transition-[border-color,box-shadow] hover:border-[#d8ae63] hover:shadow-lift active:scale-[0.99]"
          >
            <span className="bg-gold-leaf grid h-11 w-11 place-items-center rounded-full text-onyx">
              <Icon name={t.icon} size={20} />
            </span>
            <span className="mt-3 text-[16px] font-semibold leading-tight">{t.title}</span>
            <span className="text-[13px] text-accent">{t.hi}</span>
            <span className="mt-auto pt-1 text-[12px] text-ink-3">{t.text}</span>
          </Link>
        ))}
      </div>

      {pages.length > 0 && (
        <>
          <h2 className="mt-8 text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-3">Your tabs · आपके टैब</h2>
          <p className="mt-1 text-[12.5px] text-ink-3">The dashboard pages opened for you.</p>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-border bg-surface">
            {pages.map((p) => (
              <li key={p.key}>
                <Link href={p.href} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px] hover:bg-surface-2">
                  <span>
                    {p.label} <span className="text-[12.5px] text-accent">· {p.hi}</span>
                  </span>
                  <span className="text-ink-3" aria-hidden>
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {sheets.length > 0 && (
        <>
          <h2 className="mt-8 text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-3">Sheets · शीट</h2>
          <p className="mt-1 text-[12.5px] text-ink-3">Open the sheet itself. White cells are the ones you can change.</p>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-border bg-surface">
            {sheets.map((src) => (
              <li key={src.id}>
                <Link href={`/sheets/${src.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px] hover:bg-surface-2">
                  <span className="min-w-0 truncate">{src.label}</span>
                  <span className="shrink-0 text-[12px] text-ink-3">{sheetAccessLabel(me.sheets![src.id])} →</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {locked.length > 0 && (
        <>
          <h2 className="mt-8 text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-3">Locked · लॉक</h2>
          <p className="mt-1 text-[12.5px] text-ink-3">Tap one to ask the owner for access. · एक्सेस मांगने के लिए टैप करें।</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {locked.map((l) => (
              <Link
                key={l.what}
                href={lockedPath(l.what)}
                className="flex max-w-full items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 text-[13px] text-ink-2 hover:border-gold/60 hover:text-ink"
              >
                <Icon name="lock" size={14} className="shrink-0 text-ink-3" />
                <span className="truncate">{l.label}</span>
                {asked.has(l.what) && <span className="shrink-0 text-[11.5px] text-accent">asked</span>}
              </Link>
            ))}
          </div>
        </>
      )}

      <h2 className="mt-8 text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-3">Your entries today · आज की एंट्री</h2>
      {mine.length === 0 ? (
        <p className="mt-2 rounded-xl border border-dashed border-border px-4 py-5 text-center text-[13.5px] text-ink-3">Nothing entered yet today.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line rounded-2xl border border-border bg-surface">
          {mine.map((a) => (
            <li key={a.id} className="flex gap-3 px-4 py-3 text-[13.5px]">
              <span className="tnum w-[62px] shrink-0 text-ink-3">{time(a.at)}</span>
              <span>{hideAmounts(a.text)}</span>
            </li>
          ))}
        </ul>
      )}
    </StaffShell>
  );
}
