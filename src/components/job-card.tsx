"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { recordJobCardPrint, saveJobCard } from "@/app/job-card-actions";
import type { JobCardData } from "@/lib/job-card";
import { smallPhoto } from "@/lib/photo-url";
import type { JobCard, JobCardPrint, JobCardStone } from "@/lib/types";

/**
 * The job card: one SKU of a batch, for one order date, on one A4 landscape page. Above the
 * parts: its photo, SKU number, order date, brand, collection, dye no, total silver, metal
 * finding and components (stone + enamel) weights, order qty, delivery and issue dates, then
 * the design details. Then every part line ordered that day with its own photo, qty, order,
 * wax qty, casting weight and qty, date and an empty column staff fill in by hand with the
 * step it is at; then the stone details and (for the owner) rates and amounts. The owner
 * types the fields the sheets don't hold.
 */

const n = (s: string | undefined) => {
  const v = parseFloat((s ?? "").replace(/,/g, ""));
  return Number.isFinite(v) ? v : null;
};
const g3 = (v: number | null) => (v === null ? "" : v.toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
const inr = (v: number | null) => (v === null ? "" : `₹${Math.round(v).toLocaleString("en-IN")}`);
const isDiamond = (s: JobCardStone) => /DIA|CZ|MOISS/i.test(s.item);
const EMPTY_STONE: JobCardStone = { item: "", size: "", remark: "", sizeWt: "", pc: "", wt: "", rate: "", unit: "" };

/* ---------- prints of this design ---------- */

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Every time this SKU's job card was printed, newest first; this card's batch and date marked. */
function PrintDetails({ prints, sku, batch, orderDate }: { prints: JobCardPrint[]; sku: string; batch: string; orderDate: string }) {
  const thisCard = (p: JobCardPrint) => p.batch === batch && p.orderDate === orderDate;
  const here = prints.filter(thisCard).length;
  return (
    <section className="lux-card mb-4 min-w-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-card print:hidden" aria-label={`Print details of ${sku}`}>
      <div className="px-5 pt-4 pb-3">
        <h2 className="font-display text-lg">Print details · {sku}</h2>
        <p className="text-[13px] text-ink-2">
          {prints.length
            ? `Printed ${prints.length} ${prints.length === 1 ? "time" : "times"} in all; ${here} of them this card (${batch}${orderDate ? `, ${orderDate}` : ""}), marked.`
            : "This design's job card hasn't been printed yet. Each print is noted here: who printed it and when."}
        </p>
      </div>
      {prints.length > 0 && (
        <div className="max-h-[320px] overflow-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Printed</th>
                <th>By</th>
                <th>Batch</th>
                <th>Order date</th>
                <th>INV no</th>
                <th className="num">Order qty</th>
                <th>Page</th>
              </tr>
            </thead>
            <tbody>
              {prints.map((p, i) => (
                <tr key={`${p.at}-${i}`} className={thisCard(p) ? "bg-surface-2" : undefined}>
                  <td className="tnum whitespace-nowrap">{when(p.at)}</td>
                  <td>
                    {p.by}
                    {p.role === "staff" && <span className="text-ink-3"> · staff</span>}
                  </td>
                  <td>{p.batch || "–"}</td>
                  <td>{p.orderDate || "All dates"}</td>
                  <td>{p.invNo || "–"}</td>
                  <td className="num">{p.pieces ? p.pieces.toLocaleString("en-IN") : "–"}</td>
                  <td className="text-ink-2">{p.layout || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------- picking a batch and an SKU ---------- */

export function JobCardPicker({
  batches,
  batch,
  dates,
  date,
  skus,
  sku,
}: {
  batches: { id: string; label: string; group: string }[];
  batch: string;
  /** The batch's order dates, newest first (empty when its tab has no order date column). */
  dates: { key: string; label: string; skus: number }[];
  date: string;
  skus: SkuChoice[];
  sku: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const groups = [...new Set(batches.map((b) => b.group))];
  const go = (b: string, d: string, s: string) =>
    start(() => router.push(`/job-card?batch=${encodeURIComponent(b)}${d ? `&date=${encodeURIComponent(d)}` : ""}${s ? `&sku=${encodeURIComponent(s)}` : ""}`, { scroll: false }));
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 print:hidden">
      <label className="flex items-center gap-2 text-sm">
        <span className="text-ink-2">Batch</span>
        <select className="input min-w-[220px] font-medium" value={batch} onChange={(e) => go(e.target.value, "", "")}>
          {groups.map((grp) => (
            <optgroup key={grp} label={grp}>
              {batches
                .filter((b) => b.group === grp)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <span className="text-ink-2">Order date</span>
        <select className="input min-w-[190px] font-medium" value={date} onChange={(e) => go(batch, e.target.value, sku)} aria-label="Order date" disabled={!dates.length}>
          <option value="">{dates.length ? "All dates" : "No order dates in this tab"}</option>
          {dates.map((d) => (
            <option key={d.key} value={d.key}>
              {d.label} · {d.skus} SKU{d.skus === 1 ? "" : "s"}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-center gap-2 text-sm">
        <span className="text-ink-2">SKU</span>
        <SkuPicker skus={skus} sku={sku} onPick={(code) => go(batch, date, code)} />
      </div>
      {pending && <span className="text-xs text-ink-3">Loading…</span>}
    </div>
  );
}

/** One SKU in the picker: its code, what the list shows, and its photo (Product photos). */
export type SkuChoice = { code: string; label: string; photo?: string };

/**
 * The SKU list of the job card picker: each SKU with a small photo of the design beside its
 * number, a search box at the top (SKU, collection or product), and the arrow keys, Enter and
 * Esc as in a dropdown.
 */
function SkuPicker({ skus, sku, onPick }: { skus: SkuChoice[]; sku: string; onPick: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? skus.filter((s) => words.every((w) => s.label.toLowerCase().includes(w))) : skus;
  }, [skus, q]);
  const current = skus.find((s) => s.code.toUpperCase() === sku.toUpperCase());
  const limit = 300;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-at="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at, open]);

  const choose = (code: string) => {
    setOpen(false);
    setQ("");
    if (code && code !== sku) onPick(code);
  };
  const keys = (e: React.KeyboardEvent) => {
    const max = Math.min(shown.length, limit) - 1;
    if (e.key === "ArrowDown") setAt((k) => Math.min(max, k + 1));
    else if (e.key === "ArrowUp") setAt((k) => Math.max(0, k - 1));
    else if (e.key === "Enter" && shown[at]) choose(shown[at].code);
    else if (e.key === "Escape") setOpen(false);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className="input flex min-w-[300px] max-w-[420px] items-center gap-2 py-1 text-left font-medium"
        onClick={() => (setOpen((o) => !o), setAt(Math.max(0, shown.findIndex((s) => s.code === sku))))}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
            e.preventDefault();
            setOpen(true);
          } else if (open) keys(e);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="SKU"
      >
        <SkuThumb url={current?.photo} alt={current?.code ?? ""} size={30} />
        <span className="min-w-0 flex-1 truncate">{current ? current.label : skus.length ? `Choose an SKU (${skus.length})` : "No SKUs"}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-ink-3" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-[min(460px,90vw)] overflow-hidden rounded-xl border border-border bg-surface shadow-lift">
          <div className="border-b border-line p-2">
            <input
              autoFocus
              className="input w-full"
              placeholder="Search SKU, collection, product"
              value={q}
              onChange={(e) => (setQ(e.target.value), setAt(0))}
              onKeyDown={keys}
              aria-label="Search SKUs"
            />
          </div>
          <ul ref={list} role="listbox" aria-label="SKUs" className="max-h-[min(440px,60vh)] overflow-y-auto py-1">
            {shown.slice(0, limit).map((s, k) => {
              const [code, ...rest] = s.label.split(" · ");
              return (
                <li key={s.code} data-at={k}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={s.code === sku}
                    className={`flex w-full items-center gap-3 px-3 py-1.5 text-left ${k === at ? "bg-[rgba(216,174,99,0.2)]" : "hover:bg-surface-2"} ${s.code === sku ? "font-semibold" : ""}`}
                    onMouseEnter={() => setAt(k)}
                    onClick={() => choose(s.code)}
                  >
                    <SkuThumb url={s.photo} alt={s.code} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-ink">{code}</span>
                      {rest.length > 0 && <span className="block truncate text-[12px] text-ink-2">{rest.join(" · ")}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
            {!shown.length && <li className="px-3 py-3 text-[13px] text-ink-3">No SKU matches “{q}”.</li>}
            {shown.length > limit && (
              <li className="px-3 py-2 text-[12px] text-ink-3">
                {(shown.length - limit).toLocaleString("en-IN")} more: type to narrow the list.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A design's small photo in the SKU list, or an empty square when it has none yet. */
function SkuThumb({ url, alt, size }: { url?: string; alt: string; size: number }) {
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-white" style={{ width: size, height: size }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={smallPhoto(url, 160)} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-contain p-0.5" />
      ) : (
        <svg width={size * 0.45} height={size * 0.45} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-ink-3/60" aria-hidden>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="9" cy="10" r="1.6" />
          <path d="M21 16l-5-5-8 8" />
        </svg>
      )}
    </span>
  );
}

/* ---------- the card ---------- */

/** Inside the 8 mm print margins of A4 (a little kept spare): landscape 281 × 194 mm, portrait 194 × 281 mm. */
const MM = 96 / 25.4;
const LANDSCAPE_H = 191;
const PORTRAIT_H = 278;
type PageFit = { portrait: boolean; zoom: number };

/**
 * One page, always: a card too long for A4 landscape prints portrait (narrower, so taller); one
 * too long even for that is shrunk to fit. Worked out from the card as it is on screen, again
 * whenever it changes and just before printing.
 */
function usePageFit(card: RefObject<HTMLElement | null>, deps: unknown[]) {
  const [fit, setFit] = useState<PageFit>({ portrait: false, zoom: 1 });
  const measure = useCallback(() => {
    const el = card.current;
    if (!el) return;
    const cls = el.className;
    const style = { width: el.style.width, maxWidth: el.style.maxWidth, minWidth: el.style.minWidth, zoom: el.style.zoom };
    const heightAt = (portrait: boolean) => {
      el.classList.toggle("jc-portrait", portrait);
      Object.assign(el.style, { width: portrait ? "194mm" : "281mm", maxWidth: "none", minWidth: "0", zoom: "1" });
      return el.scrollHeight / MM;
    };
    let next: PageFit = { portrait: false, zoom: 1 };
    if (heightAt(false) > LANDSCAPE_H) {
      const h = heightAt(true);
      next = { portrait: true, zoom: h > PORTRAIT_H ? Math.max(0.55, Math.floor((PORTRAIT_H / h) * 100) / 100) : 1 };
    }
    el.className = cls;
    Object.assign(el.style, style);
    setFit((f) => (f.portrait === next.portrait && f.zoom === next.zoom ? f : next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(measure, deps);
  useEffect(() => {
    // Ctrl+P too: decide just before the page is laid out for printing.
    const before = () => flushSync(measure);
    window.addEventListener("beforeprint", before);
    return () => window.removeEventListener("beforeprint", before);
  }, [measure]);
  return fit;
}

export function JobCardSheet({
  data,
  dateKey,
  saved,
  batch,
  source,
  canEdit,
  money,
  prints: printsAtStart,
}: {
  data: JobCardData;
  /** The order date the card is for ("" for all dates): what the owner types is kept for that date. */
  dateKey: string;
  saved: JobCard;
  batch: string;
  source: string;
  /** The owner: may type and save. */
  canEdit: boolean;
  /** Rates, amounts and values: the owner's only. */
  money: boolean;
  /** Every printing of this SKU's card, in any batch or for any date, newest first. */
  prints: JobCardPrint[];
}) {
  const [prints, setPrints] = useState(printsAtStart);
  const [showPrints, setShowPrints] = useState(false);
  const [card, setCard] = useState<JobCard>(() => ({ ...saved, stones: saved.stones?.length ? saved.stones : data.stones }));
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, start] = useTransition();
  const set = (k: keyof JobCard, v: string) => {
    setCard((c) => ({ ...c, [k]: v }));
    setDirty(true);
  };
  const stones = useMemo(() => card.stones ?? [], [card.stones]);
  const setStone = (i: number, k: keyof JobCardStone, v: string) => {
    setCard((c) => ({ ...c, stones: (c.stones ?? []).map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));
    setDirty(true);
  };

  // Worked out from what is typed.
  const gross = n(card.grossWt);
  const net = gross === null ? null : gross - (n(card.beadsWt) ?? 0) - (n(card.lessWt) ?? 0);
  const metalAmt = net !== null && n(card.metalRate) !== null ? net * (1 + (n(card.wastagePct) ?? 0) / 100) * n(card.metalRate)! : null;
  const labourAmt = net !== null && n(card.labPerGm) !== null ? net * n(card.labPerGm)! : null;
  const t = useMemo(() => {
    const sum = (list: JobCardStone[], f: (s: JobCardStone) => number | null) => list.reduce((a, s) => a + (f(s) ?? 0), 0);
    const dia = stones.filter(isDiamond);
    const other = stones.filter((s) => !isDiamond(s));
    const value = (s: JobCardStone) => (n(s.wt) !== null && n(s.rate) !== null ? n(s.wt)! * n(s.rate)! : null);
    return {
      diaWt: sum(dia, (s) => n(s.wt)),
      stoneWt: sum(other, (s) => n(s.wt)),
      diaPc: sum(dia, (s) => n(s.pc)),
      stonePc: sum(other, (s) => n(s.pc)),
      diaVal: sum(dia, value),
      stoneVal: sum(other, value),
      value,
    };
  }, [stones]);
  const estValue = metalAmt !== null || labourAmt !== null || t.diaVal + t.stoneVal > 0 ? (metalAmt ?? 0) + (labourAmt ?? 0) + t.diaVal + t.stoneVal : null;

  const save = () =>
    start(async () => {
      const res: { error?: string; message?: string } = await saveJobCard(data.sku, card, dateKey).catch(() => ({ error: "Could not save. Check the internet and try again." }));
      setStatus(res.error ? { ok: false, text: res.error } : { ok: true, text: res.message ?? "Saved." });
      if (!res.error) setDirty(false);
    });

  const field = (k: keyof JobCard, opts: { w?: string; right?: boolean; ph?: string } = {}) =>
    canEdit ? (
      <input
        className={`jc-in ${opts.right ? "text-right" : ""}`}
        style={opts.w ? { width: opts.w } : undefined}
        value={(card[k] as string | undefined) ?? ""}
        placeholder={opts.ph}
        onChange={(e) => set(k, e.target.value)}
        aria-label={String(k)}
      />
    ) : (
      <span className={`jc-val ${opts.right ? "text-right" : ""}`}>{(card[k] as string | undefined) || ""}</span>
    );

  const cardRef = useRef<HTMLElement>(null);
  const fit = usePageFit(cardRef, [data, card]);
  const pageCss =
    `@page { size: A4 ${fit.portrait ? "portrait" : "landscape"}; margin: 8mm; }` +
    (fit.portrait ? `@media print { .jobcard.jc-portrait { width: ${(194 / fit.zoom).toFixed(1)}mm; max-width: none; zoom: ${fit.zoom}; } }` : "");

  // Every print is noted (the Print button and Ctrl+P alike): who, when, and what was on the card.
  const printInfo = useRef({ data, batch, fit });
  useEffect(() => {
    printInfo.current = { data, batch, fit };
  });
  useEffect(() => {
    let last = 0;
    const onBefore = () => {
      const now = Date.now();
      if (now - last < 5000) return; // one print, even if the browser asks twice
      last = now;
      const { data: d, batch: b, fit: f } = printInfo.current;
      recordJobCardPrint({
        sku: d.sku,
        innovSku: d.innovSku,
        batch: b,
        orderDate: d.orderDate,
        invNo: d.invNo ?? "",
        pieces: d.pieces,
        layout: f.portrait ? (f.zoom < 1 ? `portrait ${Math.round(f.zoom * 100)}%` : "portrait") : "landscape",
      })
        .then((r) => r.print && setPrints((list) => [r.print!, ...list]))
        .catch(() => undefined);
    };
    window.addEventListener("beforeprint", onBefore);
    return () => window.removeEventListener("beforeprint", onBefore);
  }, []);

  const grams = (v: number | null) => (v === null ? "–" : `${g3(v)} g`);
  /** From the sheet when it has the column; otherwise typed on the card (or written by hand). */
  const sheetOr = (fromSheet: string | null, k: keyof JobCard) => (fromSheet !== null ? <span className="jc-val">{fromSheet || "–"}</span> : field(k, { ph: "dd-mm-yyyy" }));

  return (
    <div>
      {/* A4 landscape, or portrait when the card is too long for it (usePageFit); small margins; the print time goes in the bottom margin (components/print-stamp). */}
      <style>{pageCss}</style>
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        {canEdit && (
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : dirty ? "Save job card" : "Saved"}
          </button>
        )}
        <button type="button" className="btn" onClick={() => window.print()}>
          Print (A4 {fit.portrait ? "portrait" : "landscape"})
        </button>
        <button type="button" className="btn" onClick={() => setShowPrints((v) => !v)} aria-expanded={showPrints}>
          Print details ({prints.length})
        </button>
        {fit.portrait && (
          <span className="text-[12.5px] text-ink-3">
            {fit.zoom < 1 ? `Too long for one page: prints portrait, shrunk to ${Math.round(fit.zoom * 100)}%.` : "Too long for one landscape page: prints portrait."}
          </span>
        )}
        {status && <span className={`text-[13px] ${status.ok ? "text-good-ink" : "text-critical-ink"}`}>{status.text}</span>}
        {canEdit && dirty && <span className="text-[12.5px] text-ink-3">Unsaved changes print as shown; save to keep them.</span>}
        {saved.updatedAt && !dirty && (
          <span className="text-[12px] text-ink-3">
            Last saved {new Date(saved.updatedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            {saved.by ? ` by ${saved.by}` : ""}
          </span>
        )}
      </div>

      {showPrints && <PrintDetails prints={prints} sku={data.sku} batch={batch} orderDate={data.orderDate} />}

      <div className="overflow-x-auto print:overflow-visible">
        <article ref={cardRef} className={`jobcard ${fit.portrait ? "jc-portrait" : ""}`}>
          <header className="jc-head">
            <div className="jc-title">Job card</div>
            <div className="jc-brand">Innov Creaton · Fine jewellery · Jaipur</div>
            <div className="jc-headmeta">
              <span>
                Batch: <b>{batch}</b>
              </span>
              <span className="jc-muted">{source}</span>
            </div>
          </header>

          <section className="jc-top">
            <div className="jc-photo">
              {data.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={data.photo} alt={data.sku} />
              ) : (
                <span className="jc-muted">No photo yet</span>
              )}
              <div className="jc-sku">{data.sku}</div>
              {data.innovSku && data.innovSku !== data.sku && <div className="jc-muted">{data.innovSku}</div>}
            </div>

            <div className="jc-fields">
              <Row label="SKU number">
                <span className="jc-val font-semibold">{data.sku || "–"}</span>
              </Row>
              <Row label="Order date">
                <span className="jc-val font-semibold">{data.orderDate || "–"}</span>
              </Row>
              <Row label="INV no">
                <span className="jc-val font-semibold">{data.invNo || "–"}</span>
              </Row>
              <Row label="Brand">
                <span className="jc-val">{data.brand || "–"}</span>
              </Row>
              <Row label="Collection">
                <span className="jc-val">{data.collection || "–"}</span>
              </Row>
              <Row label="Dye no">
                <span className="jc-val">{data.dye || "–"}</span>
              </Row>
              <Row label="Order qty">
                <span className="jc-val">{data.pieces ? data.pieces.toLocaleString("en-IN") : "–"}</span>
              </Row>
              <Row label="Total silver wt">
                <span className="jc-val">{grams(data.silverWt)}</span>
              </Row>
              <Row label="Total metal finding wt">
                <span className="jc-val">{grams(data.findingWt)}</span>
              </Row>
              <Row label="Components wt (stone + enamel)">
                <span className="jc-val">{grams(data.componentsWt)}</span>
              </Row>
              <Row label="Delivery date">{sheetOr(data.deliveryDate, "deliveryDate")}</Row>
              <Row label="Issue date">{sheetOr(data.issueDate, "issueDate")}</Row>
              <Row label="Product">
                <span className="jc-val">{data.product || "–"}</span>
              </Row>
              <Row label="Metal">
                <span className="jc-val">{data.metal || "–"}</span>
              </Row>
              <Row label="Design name">{field("designName")}</Row>
              <Row label="Stamp">{field("stamp")}</Row>
              <Row label="Size">{field("size")}</Row>
              <Row label="Reference">{field("reference")}</Row>
            </div>

            <div className="jc-weights">
              <Row label="Gross wt" unit="g">
                {field("grossWt", { right: true, ph: data.silverWt ? g3(data.silverWt) : "" })}
              </Row>
              <Row label="Beads wt" unit="g">
                {field("beadsWt", { right: true })}
              </Row>
              <Row label="Less wt" unit="g">
                {field("lessWt", { right: true })}
              </Row>
              <Row label="Net wt" unit="g" strong>
                <span className="jc-val text-right">{g3(net)}</span>
              </Row>
              <Row label="Others wt" unit="g">
                {field("otherWt", { right: true })}
              </Row>
              <Row label="Others pc">{field("otherPc", { right: true })}</Row>
              <Row label="Wax wt" unit="g">
                {field("waxWt", { right: true })}
              </Row>
              <Row label="Wstg %">{field("wastagePct", { right: true })}</Row>
            </div>
          </section>

          <section className="jc-block">
            <h3>Parts · write the step each part is at</h3>
            <table className="jc-table jc-parts">
              <thead>
                <tr>
                  <th className="jc-w-n">#</th>
                  <th className="jc-w-photo">Photo</th>
                  <th>Part</th>
                  <th className="jc-w-qty">Qty</th>
                  <th className="jc-w-order">Order</th>
                  <th className="jc-w-wax">Wax qty</th>
                  <th className="jc-w-castwt">Casting wt (g)</th>
                  <th className="jc-w-castqty">Casting qty</th>
                  <th className="jc-w-date">Date</th>
                  <th className="jc-w-step">Step it is at (write)</th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map((l) => (
                  <tr key={l.rowNum}>
                    <td className="jc-c">{l.n}</td>
                    <td className="jc-c">
                      <div className="jc-thumb">
                        {l.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={smallPhoto(l.photo, 160)} alt={`Part ${l.n}`} />
                        ) : null}
                      </div>
                    </td>
                    <td>
                      {l.part || `Part ${l.n}`}
                      <div className="jc-muted">Row {l.rowNum}</div>
                    </td>
                    <td className="jc-r">{l.perPc}</td>
                    <td className="jc-r">{l.order ?? ""}</td>
                    <td className="jc-r">{l.waxQty}</td>
                    <td className="jc-r">{l.castWt}</td>
                    <td className="jc-r">{l.castQty}</td>
                    <td>{l.date}</td>
                    <td className="jc-write" />
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="jc-bottom">
            <div className="jc-block">
              <h3>Stone details</h3>
              <table className="jc-table">
                <thead>
                  <tr>
                    <th>Item name</th>
                    <th style={{ width: "16mm" }}>Size</th>
                    <th>Remark</th>
                    <th style={{ width: "15mm" }}>Size wt</th>
                    <th style={{ width: "12mm" }}>Pc</th>
                    <th style={{ width: "15mm" }}>Wt</th>
                    {money && <th style={{ width: "16mm" }}>Rate</th>}
                    {money && <th style={{ width: "18mm" }}>Total</th>}
                    <th style={{ width: "13mm" }}>Unit</th>
                    {canEdit && <th className="print:hidden" style={{ width: "7mm" }} aria-label="Remove" />}
                  </tr>
                </thead>
                <tbody>
                  {stones.map((s, i) => (
                    <tr key={i}>
                      {(["item", "size", "remark", "sizeWt", "pc", "wt", ...(money ? (["rate"] as const) : []), "unit"] as (keyof JobCardStone)[]).flatMap((k) => {
                        const cellEl = (
                          <td key={k} className={["sizeWt", "pc", "wt", "rate"].includes(k) ? "jc-r" : ""}>
                            {canEdit ? <input className={`jc-in ${["sizeWt", "pc", "wt", "rate"].includes(k) ? "text-right" : ""}`} value={s[k]} onChange={(e) => setStone(i, k, e.target.value)} aria-label={k} /> : s[k]}
                          </td>
                        );
                        return k === "unit" && money ? [<td key="total" className="jc-r">{inr(t.value(s))}</td>, cellEl] : [cellEl];
                      })}
                      {canEdit && (
                        <td className="jc-c print:hidden">
                          <button type="button" className="text-ink-3 hover:text-critical" onClick={() => (setCard((c) => ({ ...c, stones: (c.stones ?? []).filter((_, j) => j !== i) })), setDirty(true))} aria-label="Remove this line">
                            ×
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {!stones.length && (
                    <tr>
                      <td colSpan={money ? 9 : 7} className="jc-muted">
                        {canEdit ? "No stones yet." : ""}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="jc-notes">
                <span className="jc-label">Notes</span>
                {canEdit ? <input className="jc-in" value={card.notes ?? ""} onChange={(e) => set("notes", e.target.value)} aria-label="Notes" /> : <span className="jc-val">{card.notes}</span>}
              </div>
              {canEdit && (
                <div className="mt-1.5 print:hidden">
                  <button type="button" className="btn btn-sm" onClick={() => (setCard((c) => ({ ...c, stones: [...(c.stones ?? []), { ...EMPTY_STONE, unit: "CTS" }] })), setDirty(true))}>
                    + Add stone line
                  </button>
                </div>
              )}
            </div>
            <div className={`jc-totals ${money ? "jc-totals-2" : ""}`}>
              <Row label="Dia wt" unit="ct">
                <span className="jc-val text-right">{t.diaWt ? g3(t.diaWt) : "–"}</span>
              </Row>
              <Row label="Stone wt" unit="ct">
                <span className="jc-val text-right">{t.stoneWt ? g3(t.stoneWt) : "–"}</span>
              </Row>
              <Row label="Diamond pc">
                <span className="jc-val text-right">{t.diaPc || "–"}</span>
              </Row>
              <Row label="Stone pc">
                <span className="jc-val text-right">{t.stonePc || "–"}</span>
              </Row>
              {money && (
                <>
                  <Row label="Diamond val">
                    <span className="jc-val text-right">{t.diaVal ? inr(t.diaVal) : "–"}</span>
                  </Row>
                  <Row label="Stone val">
                    <span className="jc-val text-right">{t.stoneVal ? inr(t.stoneVal) : "–"}</span>
                  </Row>
                  <Row label="Lab / gm" unit="₹">
                    {field("labPerGm", { right: true })}
                  </Row>
                  <Row label="Metal rate" unit="₹/g">
                    {field("metalRate", { right: true })}
                  </Row>
                  <Row label="Labour amt">
                    <span className="jc-val text-right">{inr(labourAmt)}</span>
                  </Row>
                  <Row label="Metal amt">
                    <span className="jc-val text-right">{inr(metalAmt)}</span>
                  </Row>
                  <Row label="Est value" strong>
                    <span className="jc-val text-right">{inr(estValue)}</span>
                  </Row>
                </>
              )}
            </div>
          </section>

        </article>
      </div>
      {money && (
        <p className="mt-2 text-[12px] text-ink-3 print:hidden">
          Net wt = gross − beads − less. Metal amt = net wt × (1 + wastage %) × metal rate. Labour amt = net wt × lab / gm. Est value = metal + labour + stone values (wt × rate).
          Staff see and print this card without rates, amounts or values.
        </p>
      )}
    </div>
  );
}

function Row({ label, unit, strong = false, children }: { label: string; unit?: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`jc-row ${strong ? "jc-strong" : ""}`}>
      <span className="jc-label">{label}</span>
      <span className="jc-box">{children}</span>
      {unit !== undefined && <span className="jc-unit">{unit}</span>}
    </div>
  );
}
