"use client";

import Link from "next/link";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { smallPhoto } from "@/lib/photo-url";
import { Metal } from "./jewel";
import { SkuWeightsPanel } from "./sku-weights";

/**
 * href: where "See SKU status" goes in the large view (SKU photos, owner only).
 * sku: the large view also shows this SKU's weights from the batch sheets.
 */
export type GalleryItem = { key: string; url: string; title: string; sub: string; group: string; extra: string; href?: string; sku?: string };

export function PhotoGrid({ items, groups }: { items: GalleryItem[]; groups: string[] }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [big, setBig] = useState<number | null>(null);
  const collections = useMemo(() => [...new Set(items.filter((i) => !group || i.group === group).map((i) => i.sub).filter(Boolean))].sort(), [items, group]);
  const [coll, setColl] = useState("");
  const [limit, setLimit] = useState(96);
  const [printMenu, setPrintMenu] = useState(false);
  const [printing, setPrinting] = useState<{ items: PrintItem[]; perRow: PerRow; title: string } | null>(null);
  const shown = items.filter(
    (i) =>
      (!group || i.group === group) &&
      (!coll || i.sub === coll) &&
      (!q || `${i.title} ${i.sub} ${i.extra}`.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface-2 p-1">
          {["", ...groups].map((g) => (
            <button
              key={g || "all"}
              type="button"
              aria-pressed={group === g}
              onClick={() => (setGroup(g), setColl(""), setLimit(96))}
              className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${group === g ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"}`}
            >
              {g ? <Metal name={g === "Job work" ? "brass" : g === "Samples" ? "gold" : g}>{g}</Metal> : "All designs"}
            </button>
          ))}
        </div>
        <select className="input max-w-[200px]" value={coll} onChange={(e) => (setColl(e.target.value), setLimit(96))} aria-label="Collection">
          <option value="">All collections</option>
          {collections.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input className="input max-w-[240px]" placeholder="Search SKU, design, collection" value={q} onChange={(e) => (setQ(e.target.value), setLimit(96))} aria-label="Search photos" />
        <span className="ml-auto text-[12.5px] text-ink-3">{shown.length.toLocaleString("en-IN")} designs</span>
        <div className="relative">
          <button type="button" className="btn btn-sm" disabled={!shown.length} onClick={() => setPrintMenu((o) => !o)} aria-expanded={printMenu}>
            Print
          </button>
          {printMenu && (
            <PrintMenu
              count={shown.length}
              onClose={() => setPrintMenu(false)}
              onPrint={(perRow) => {
                setPrintMenu(false);
                const pages = Math.ceil(shown.length / PER_PAGE[perRow]);
                if (pages > 40 && !window.confirm(`That is ${shown.length.toLocaleString("en-IN")} designs on about ${pages} pages. Print them all? (Choose a collection or search first to print fewer.)`)) return;
                setPrinting({
                  items: shown.map((i) => ({ url: i.url, title: i.title, lines: [i.group, i.sub, i.extra] })),
                  perRow,
                  title: [group || "All designs", coll, q && `“${q}”`].filter(Boolean).join(" · "),
                });
              }}
            />
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {shown.slice(0, limit).map((i) => (
          <button
            key={i.key}
            type="button"
            onClick={() => setBig(shown.indexOf(i))}
            className="group overflow-hidden rounded-2xl border border-border bg-surface text-left shadow-card transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-gold/50 hover:shadow-lift"
          >
            <div className="relative aspect-square overflow-hidden bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={smallPhoto(i.url, 480)} alt={i.title} loading="lazy" decoding="async" className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-[1.05]" />
              <span className="absolute left-2 top-2 rounded-full border border-border bg-surface/90 px-2 py-0.5 text-[10.5px] font-medium text-ink-2 backdrop-blur">
                <Metal name={i.group === "Job work" ? "brass" : i.group === "Samples" ? "gold" : i.group}>{i.group}</Metal>
              </span>
            </div>
            <div className="border-t border-line px-3 py-2.5">
              <div className="truncate text-[13px] font-semibold">{i.title}</div>
              <div className="truncate text-[12px] text-ink-2">{i.sub || "–"}</div>
              {i.extra && <div className="truncate text-[11.5px] text-ink-3">{i.extra}</div>}
            </div>
          </button>
        ))}
      </div>
      {shown.length > limit && (
        <div className="mt-5 text-center">
          <button type="button" className="btn btn-sm" onClick={() => setLimit((l) => l + 144)}>
            Show more ({(shown.length - limit).toLocaleString("en-IN")} left)
          </button>
        </div>
      )}
      {printing && <PhotoPrint {...printing} onDone={() => setPrinting(null)} />}
      {big !== null && (
        <Lightbox
          items={shown.map((i) => ({ url: i.url, title: i.title, lines: [i.group, i.sub, i.extra], href: i.href, sku: i.sku }))}
          index={big}
          onIndex={setBig}
          onClose={() => setBig(null)}
        />
      )}
    </div>
  );
}

/** sku: show this SKU's code and weights (from the batch sheets) beside the photo. */
export type LightboxItem = { url: string; title: string; lines?: string[]; href?: string; sku?: string };

/**
 * Full-screen photo viewer. Esc or a click outside closes it; arrow keys and the
 * side buttons step through the list when there is more than one photo.
 */
export function Lightbox({ items, index, onClose, onIndex }: { items: LightboxItem[]; index: number; onClose: () => void; onIndex?: (i: number) => void }) {
  const item = items[index];
  const [printOne, setPrintOne] = useState(false);
  const many = items.length > 1 && !!onIndex;
  const go = useCallback((d: number) => onIndex?.((index + d + items.length) % items.length), [index, items.length, onIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (many && e.key === "ArrowRight") go(1);
      else if (many && e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, go, many]);

  if (!item) return null;
  const arrow = "absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-[rgba(216,174,99,0.45)] bg-[rgba(22,18,14,0.7)] text-[#f7e8c4] backdrop-blur transition-colors hover:bg-[rgba(216,174,99,0.25)]";

  return createPortal(
    <div className="fixed inset-0 z-[100] grid place-items-center bg-[rgba(22,18,14,0.86)] p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label={item.title}>
      {many && (
        <>
          <button type="button" className={`${arrow} left-3 md:left-8`} onClick={(e) => (e.stopPropagation(), go(-1))} aria-label="Previous photo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button type="button" className={`${arrow} right-3 md:right-8`} onClick={(e) => (e.stopPropagation(), go(1))} aria-label="Next photo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </>
      )}
      <figure
        className={`relative w-full overflow-hidden rounded-2xl border border-[rgba(216,174,99,0.4)] bg-surface shadow-lift ${item.sku ? "max-w-5xl" : "max-w-3xl"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={item.sku ? "grid md:grid-cols-[1fr_340px]" : ""}>
          <div className="bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={item.url} src={item.url} alt={item.title} className={`mx-auto w-full object-contain p-4 ${item.sku ? "max-h-[42vh] md:max-h-[68vh]" : "max-h-[72vh]"}`} />
          </div>
          {item.sku && (
            <div className="max-h-[34vh] overflow-y-auto border-t border-border px-5 py-4 md:max-h-[68vh] md:border-l md:border-t-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">SKU code</div>
              <div className="mb-3 font-display text-[22px] font-semibold leading-tight">{item.sku}</div>
              <SkuWeightsPanel sku={item.sku} />
            </div>
          )}
        </div>
        <figcaption className="flex items-start justify-between gap-4 border-t border-border px-5 py-3.5">
          <div className="min-w-0">
            <div className="font-display text-[24px] font-semibold leading-tight">{item.title}</div>
            {item.lines && item.lines.filter(Boolean).length > 0 && <div className="mt-0.5 text-[13px] text-ink-2">{item.lines.filter(Boolean).join(" · ")}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {item.href && (
              <Link className="btn btn-sm btn-primary" href={item.href} onClick={(e) => e.stopPropagation()}>
                See SKU status
              </Link>
            )}
            <button type="button" className="btn btn-sm" onClick={() => setPrintOne(true)} title="Print this photo on its own page">
              Print
            </button>
            {many && (
              <span className="tnum text-[12.5px] text-ink-3">
                {index + 1} of {items.length}
              </span>
            )}
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Close
            </button>
          </div>
        </figcaption>
      {printOne && <PhotoPrint items={[{ url: item.url, title: item.title, lines: item.sku && item.sku !== item.title ? [item.sku, ...(item.lines ?? [])] : item.lines }]} perRow={1} title={item.title} onDone={() => setPrintOne(false)} />}
      </figure>
    </div>,
    document.body,
  );
}

/* ---------- printing ---------- */

type PrintItem = { url: string; title: string; lines?: string[] };
/** Photos across the page: 1 is one large photo a page. */
type PerRow = 1 | 2 | 3 | 4;
/** How many fit on a page of A4 portrait at each size. */
const PER_PAGE: Record<PerRow, number> = { 1: 1, 2: 6, 3: 12, 4: 20 };
const SIZES: { perRow: PerRow; label: string }[] = [
  { perRow: 4, label: "Small · 20 a page" },
  { perRow: 3, label: "Medium · 12 a page" },
  { perRow: 2, label: "Large · 6 a page" },
  { perRow: 1, label: "One a page" },
];

function PrintMenu({ count, onPrint, onClose }: { count: number; onPrint: (perRow: PerRow) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return (
    <div ref={box} className="absolute right-0 top-full z-40 mt-1 w-[250px] overflow-hidden rounded-xl border border-border bg-surface text-[13px] shadow-lift">
      <div className="border-b border-line px-3 py-2 text-ink-2">
        Print the {count.toLocaleString("en-IN")} design{count === 1 ? "" : "s"} shown, with SKU and collection under each photo:
      </div>
      {SIZES.map((sz) => (
        <button key={sz.perRow} type="button" className="block w-full px-3 py-2 text-left hover:bg-surface-2" onClick={() => onPrint(sz.perRow)}>
          {sz.label}
          <span className="float-right text-ink-3">{Math.ceil(count / PER_PAGE[sz.perRow]).toLocaleString("en-IN")} pg</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Prints photos on A4 portrait, the page alone: a heading, then each photo with its SKU (or
 * design), collection and details under it. Waits for the photos to load, opens the print
 * dialog, and goes away once it closes.
 */
function PhotoPrint({ items, perRow, title, onDone }: { items: PrintItem[]; perRow: PerRow; title: string; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    document.body.classList.add("printing-photos");
    let gone = false;
    const imgs = [...el.querySelectorAll("img")];
    const waitAll = Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((ok) => {
            const finish = () => (setLoaded((n) => n + 1), ok());
            if (img.complete) finish();
            else {
              img.addEventListener("load", finish, { once: true });
              img.addEventListener("error", finish, { once: true });
            }
          }),
      ),
    );
    const after = () => {
      if (gone) return;
      gone = true;
      done.current();
    };
    window.addEventListener("afterprint", after);
    // Photos that take too long print as they are.
    Promise.race([waitAll, new Promise((r) => setTimeout(r, 25_000))]).then(() => {
      if (gone) return;
      requestAnimationFrame(() => {
        window.print();
        // Browsers that don't send afterprint: print() returns once the dialog closes.
        setTimeout(after, 500);
      });
    });
    return () => {
      gone = true;
      window.removeEventListener("afterprint", after);
      document.body.classList.remove("printing-photos");
    };
  }, []);

  const when = new Date().toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return createPortal(
    <>
      <div className="photo-print-wait" role="status">
        Getting {items.length === 1 ? "the photo" : `${items.length.toLocaleString("en-IN")} photos`} ready to print… {items.length > 1 ? `${loaded} of ${items.length}` : ""}
        <button type="button" className="btn btn-sm ml-3" onClick={onDone}>
          Cancel
        </button>
      </div>
      <div ref={root} className={`photo-print per-${perRow}`}>
        <style>{"@page { size: A4 portrait; margin: 10mm; }"}</style>
        <header className="photo-print-head">
          <b>Innov Creaton · Product photos</b>
          <span>
            {title} · {items.length.toLocaleString("en-IN")} design{items.length === 1 ? "" : "s"} · printed {when}
          </span>
        </header>
        <div className="photo-print-grid">
          {items.map((i, k) => (
            <figure key={k} className="photo-print-item">
              <div className="photo-print-img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={perRow <= 2 ? i.url : smallPhoto(i.url, 480)} alt={i.title} />
              </div>
              <figcaption>
                <b>{i.title}</b>
                {i.lines?.filter(Boolean).map((l, n) => <span key={n}>{l}</span>)}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </>,
    document.body,
  );
}

/**
 * Small photo for table rows. Click (or Enter) opens it large. Pass onOpen to let
 * the table open its own viewer that steps through every photo in the list.
 */
export function Thumb({ url, alt, lines, onOpen, size = 40 }: { url?: string; alt: string; lines?: string[]; onOpen?: () => void; size?: number }) {
  const [open, setOpen] = useState(false);
  if (!url) return <span className="inline-block rounded-lg bg-surface-2" style={{ width: size, height: size }} aria-hidden />;
  return (
    <>
      <button
        type="button"
        onClick={() => (onOpen ? onOpen() : setOpen(true))}
        className="group relative block cursor-zoom-in overflow-hidden rounded-lg border border-border bg-white transition-[box-shadow,border-color] hover:border-gold hover:shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        style={{ width: size, height: size }}
        aria-label={`Enlarge photo of ${alt}`}
        title="Click to enlarge"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={smallPhoto(url, 160)} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-contain p-0.5 transition-transform duration-200 group-hover:scale-110" />
      </button>
      {open && <Lightbox items={[{ url, title: alt, lines }]} index={0} onClose={() => setOpen(false)} />}
    </>
  );
}
