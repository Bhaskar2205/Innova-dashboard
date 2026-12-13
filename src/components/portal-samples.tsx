"use client";

import Link from "next/link";
import { useState } from "react";
import { smallPhoto } from "@/lib/photo-url";
import { Lightbox } from "./photo-grid";

export type PortalSample = {
  key: string;
  sku: string;
  product: string;
  collection: string;
  metal: string;
  state: "in-progress" | "ready" | "delivered" | "cancelled";
  done: number;
  total: number;
  next: string;
  deliveredOn: string;
  photo?: string;
};

const TABS = [
  { v: "in-progress", label: "In progress" },
  { v: "ready", label: "Ready to ship" },
  { v: "delivered", label: "Delivered" },
  { v: "", label: "All" },
] as const;

const BADGE: Record<PortalSample["state"], { text: string; cls: string }> = {
  "in-progress": { text: "In progress", cls: "bg-[rgba(216,174,99,0.16)] text-[#7a5a1c]" },
  ready: { text: "Ready to ship", cls: "bg-[rgba(10,172,35,0.1)] text-good-ink" },
  delivered: { text: "Delivered", cls: "bg-surface-2 text-ink-2" },
  cancelled: { text: "Cancelled", cls: "bg-surface-2 text-ink-3" },
};

/** The client's samples as photo cards, with a filter, search and a large photo view. */
export function PortalSamples({ samples }: { samples: PortalSample[] }) {
  const first = samples.some((s) => s.state === "in-progress") ? "in-progress" : "";
  const [tab, setTab] = useState<string>(first);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(48);
  const [big, setBig] = useState<number | null>(null);
  const shown = samples.filter((s) => (!tab || s.state === tab) && (!q || `${s.sku} ${s.product} ${s.collection} ${s.metal}`.toLowerCase().includes(q.toLowerCase())));
  const withPhoto = shown.slice(0, limit).filter((s) => s.photo);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {TABS.map((t) => {
            const n = t.v ? samples.filter((s) => s.state === t.v).length : samples.length;
            return (
              <button
                key={t.v}
                type="button"
                role="tab"
                aria-selected={tab === t.v}
                onClick={() => {
                  setTab(t.v);
                  setLimit(48);
                }}
                className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${tab === t.v ? "border-[#d8ae63] bg-[rgba(216,174,99,0.16)] font-medium" : "border-border bg-surface text-ink-2 hover:text-ink"}`}
              >
                {t.label} <span className="text-ink-3">{n}</span>
              </button>
            );
          })}
        </div>
        <input className="input ml-auto w-full py-1.5 text-[13.5px] sm:w-56" type="search" placeholder="Search SKU or product" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search samples" />
      </div>

      {shown.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-8 text-center text-[13.5px] text-ink-3">No samples here.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.slice(0, limit).map((s) => (
            <li key={s.key} className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
              {s.photo ? (
                <button type="button" onClick={() => setBig(withPhoto.indexOf(s))} className="group block aspect-square cursor-zoom-in bg-white" aria-label={`Enlarge photo of ${s.sku}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={smallPhoto(s.photo, 480)} alt={s.sku} loading="lazy" decoding="async" className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-105" />
                </button>
              ) : (
                <div className="grid aspect-square place-items-center bg-surface-2 text-[12px] text-ink-3">No photo yet</div>
              )}
              <div className="flex flex-1 flex-col p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate text-[13.5px] font-semibold">{s.sku || "No SKU"}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${BADGE[s.state].cls}`}>{BADGE[s.state].text}</span>
                </div>
                <div className="truncate text-[12.5px] text-ink-2">{[s.product, s.metal].filter(Boolean).join(" · ") || s.collection}</div>
                {s.state === "in-progress" && (
                  <>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-[rgba(216,174,99,0.18)]" aria-hidden>
                      <div className="h-full rounded-full bg-[#d8ae63]" style={{ width: `${s.total ? (s.done / s.total) * 100 : 0}%` }} />
                    </div>
                    <div className="mt-1 text-[11.5px] text-ink-3">
                      {s.done} of {s.total} steps{s.next && ` · next: ${s.next}`}
                    </div>
                  </>
                )}
                {s.state === "delivered" && s.deliveredOn && <div className="mt-1 text-[11.5px] text-ink-3">Delivered {s.deliveredOn}</div>}
                <Link href={`/portal/new?kind=feedback&sku=${encodeURIComponent(s.sku)}`} className="mt-auto pt-2 text-[12.5px] font-medium text-accent hover:underline">
                  Give feedback →
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {shown.length > limit && (
        <div className="mt-4 text-center">
          <button type="button" className="btn btn-sm" onClick={() => setLimit((l) => l + 48)}>
            Show more ({shown.length - limit} left)
          </button>
        </div>
      )}
      {big !== null && withPhoto[big] && (
        <Lightbox
          items={withPhoto.map((s) => ({ url: s.photo!, title: s.sku, lines: [s.product, s.metal, BADGE[s.state].text].filter(Boolean) }))}
          index={big}
          onClose={() => setBig(null)}
          onIndex={setBig}
        />
      )}
    </div>
  );
}
