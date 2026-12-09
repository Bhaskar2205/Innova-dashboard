"use client";

import { useMemo, useState } from "react";

export type GalleryItem = { key: string; url: string; title: string; sub: string; group: string; extra: string };

export function PhotoGrid({ items, groups }: { items: GalleryItem[]; groups: string[] }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [big, setBig] = useState<GalleryItem | null>(null);
  const collections = useMemo(() => [...new Set(items.filter((i) => !group || i.group === group).map((i) => i.sub).filter(Boolean))].sort(), [items, group]);
  const [coll, setColl] = useState("");
  const shown = items.filter(
    (i) =>
      (!group || i.group === group) &&
      (!coll || i.sub === coll) &&
      (!q || `${i.title} ${i.sub} ${i.extra}`.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input className="input max-w-[240px]" placeholder="Search SKU, design, collection" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input max-w-[200px]" value={group} onChange={(e) => (setGroup(e.target.value), setColl(""))}>
          <option value="">All sheets</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select className="input max-w-[200px]" value={coll} onChange={(e) => setColl(e.target.value)}>
          <option value="">All collections</option>
          {collections.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <span className="ml-auto text-xs text-ink-3">{shown.length} photos</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {shown.map((i) => (
          <button
            key={i.key}
            type="button"
            onClick={() => setBig(i)}
            className="group overflow-hidden rounded-xl border border-border bg-surface text-left hover:shadow-md"
          >
            <div className="aspect-square bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.url} alt={i.title} loading="lazy" className="h-full w-full object-contain p-2" />
            </div>
            <div className="border-t border-line px-3 py-2">
              <div className="truncate text-[13px] font-medium">{i.title}</div>
              <div className="truncate text-xs text-ink-2">{i.sub || "–"}</div>
              {i.extra && <div className="truncate text-xs text-ink-3">{i.extra}</div>}
            </div>
          </button>
        ))}
      </div>
      {big && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setBig(null)} role="dialog" aria-label={big.title}>
          <div className="max-h-full max-w-2xl overflow-hidden rounded-xl bg-surface" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={big.url} alt={big.title} className="max-h-[70vh] w-full bg-white object-contain" />
            <div className="flex items-start justify-between gap-4 px-4 py-3">
              <div>
                <div className="font-medium">{big.title}</div>
                <div className="text-sm text-ink-2">{[big.sub, big.extra].filter(Boolean).join(" · ")}</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setBig(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Small thumbnail for table rows; hover shows it larger. */
export function Thumb({ url, alt }: { url?: string; alt: string }) {
  if (!url) return <span className="inline-block h-9 w-9 rounded-md bg-surface-2" aria-hidden />;
  return (
    <span className="group relative inline-block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} loading="lazy" className="h-9 w-9 rounded-md border border-border bg-white object-contain" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        aria-hidden
        className="pointer-events-none absolute left-11 top-0 z-20 hidden h-44 w-44 rounded-lg border border-border bg-white object-contain p-1 shadow-xl group-hover:block"
      />
    </span>
  );
}
