"use client";

import Link from "next/link";

import { useMemo, useState } from "react";
import { Thumb } from "./photo-grid";
import { GemChips, Metal } from "./jewel";

export type SampleRow = {
  key: string;
  sku: string;
  vendorSku: string;
  brand: string;
  collection: string;
  product: string;
  metal: string;
  size: string;
  plating: string;
  stones: string;
  /** one letter per step: d done, w being worked on, t to do, s skipped, c cancelled */
  track: string;
  done: number;
  total: number;
  next: string;
  state: "in-progress" | "ready" | "delivered" | "cancelled" | "ignored" | "hidden";
  deliveredOn: string;
  updates: string;
  photo?: string;
};

const VIEWS = [
  { key: "open", label: "In progress", match: (s: SampleRow) => s.state === "in-progress" },
  { key: "ready", label: "Ready to ship", match: (s: SampleRow) => s.state === "ready" },
  { key: "delivered", label: "Delivered", match: (s: SampleRow) => s.state === "delivered" },
  { key: "closed", label: "Cancelled or hidden", match: (s: SampleRow) => ["cancelled", "ignored", "hidden"].includes(s.state) },
  { key: "all", label: "All", match: () => true },
] as const;

const STEP_FILL: Record<string, string> = {
  d: "var(--series-1)",
  w: "color-mix(in srgb, var(--series-1) 45%, var(--surface))",
  t: "var(--series-1-track)",
  s: "transparent",
  c: "var(--axis)",
};

function Track({ row, steps }: { row: SampleRow; steps: string[] }) {
  const label = `${row.done} of ${row.total} steps done${row.next ? `, next: ${row.next}` : ""}`;
  return (
    <div className="flex items-center gap-2" title={steps.map((n, i) => `${n}: ${{ d: "done", w: "in work", t: "to do", s: "not needed", c: "cancelled" }[row.track[i]] ?? ""}`).join("\n")}>
      <div className="flex gap-[3px]" role="img" aria-label={label}>
        {row.track.split("").map((c, i) => (
          <span
            key={i}
            className="h-[7px] w-[9px] rounded-[2px]"
            style={{ background: STEP_FILL[c], outline: c === "s" ? "1px dashed var(--axis)" : undefined, outlineOffset: -1 }}
          />
        ))}
      </div>
      <span className="tnum text-[12px] text-ink-3">
        {row.done}/{row.total}
      </span>
    </div>
  );
}

function StateCell({ row }: { row: SampleRow }) {
  if (row.state === "in-progress")
    return (
      <span className="text-[13px]">
        <span className="text-ink-3">Next: </span>
        {row.next || "–"}
      </span>
    );
  if (row.state === "ready")
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px]">
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
          <circle cx="8" cy="8" r="7" fill="var(--good)" />
          <path d="M4.8 8.2l2.1 2.1 4.3-4.4" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Ready to ship
      </span>
    );
  if (row.state === "delivered")
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px]">
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
          <circle cx="8" cy="8" r="7" fill="var(--good)" />
          <path d="M4.8 8.2l2.1 2.1 4.3-4.4" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Delivered{row.deliveredOn ? ` ${row.deliveredOn}` : ""}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-2">
      <span className="h-2 w-2 rounded-full bg-axis" aria-hidden />
      {{ cancelled: "Cancelled", ignored: "Ignored", hidden: "Hidden in sheet" }[row.state]}
    </span>
  );
}

/** linkSkus: each SKU code opens its full status page (owner only). */
export function SampleTable({ rows, steps, brands, initialBrand = "", linkSkus = false }: { rows: SampleRow[]; steps: string[]; brands: string[]; initialBrand?: string; linkSkus?: boolean }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("open");
  const [brand, setBrand] = useState(brands.includes(initialBrand) ? initialBrand : "");
  const [collection, setCollection] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(60);
  const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
  // The chosen brand's collections (all collections when no brand is chosen).
  const collections = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) if (r.collection.trim() && (!brand || r.brand === brand)) m.set(r.collection.trim().toUpperCase(), m.get(r.collection.trim().toUpperCase()) ?? r.collection.trim());
    return [...m.values()].sort((a, b) => a.localeCompare(b));
  }, [rows, brand]);
  const [product, setProduct] = useState("");
  const [metal, setMetal] = useState("");
  // Products and metals of the chosen brand (all when no brand is chosen).
  const listOf = (pick: (r: SampleRow) => string) => {
    const m = new Map<string, string>();
    for (const r of rows) if (pick(r).trim() && pick(r) !== "–" && (!brand || r.brand === brand)) m.set(pick(r).trim().toUpperCase(), m.get(pick(r).trim().toUpperCase()) ?? pick(r).trim());
    return [...m.values()].sort((a, b) => a.localeCompare(b));
  };
  const products = useMemo(() => listOf((r) => r.product), [rows, brand]); // eslint-disable-line react-hooks/exhaustive-deps
  const metals = useMemo(() => listOf((r) => r.metal), [rows, brand]); // eslint-disable-line react-hooks/exhaustive-deps
  const inPick = (r: SampleRow) =>
    (!brand || r.brand === brand) && (!collection || same(r.collection, collection)) && (!product || same(r.product, product)) && (!metal || same(r.metal, metal));

  const counts = useMemo(
    () => Object.fromEntries(VIEWS.map((v) => [v.key, rows.filter((r) => inPick(r) && v.match(r)).length])),
    [rows, brand, collection, product, metal], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const anyPhoto = rows.some((r) => r.photo);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      VIEWS.find((v) => v.key === view)!.match(r) &&
      inPick(r) &&
      (!needle || `${r.sku} ${r.vendorSku} ${r.collection} ${r.product} ${r.stones} ${r.updates}`.toLowerCase().includes(needle)),
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-4 md:px-6">
        <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface-2 p-1">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              onClick={() => {
                setView(v.key);
                setLimit(60);
              }}
              aria-pressed={view === v.key}
              className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                view === v.key ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
              }`}
            >
              {v.label} <span className="tnum text-ink-3">{counts[v.key]}</span>
            </button>
          ))}
        </div>
        <select
          className="input max-w-[180px]"
          value={brand}
          onChange={(e) => {
            setBrand(e.target.value);
            setCollection("");
          }}
          aria-label="Brand"
        >
          <option value="">All brands</option>
          {brands.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
        <select className="input max-w-[220px]" value={collection} onChange={(e) => setCollection(e.target.value)} aria-label="Collection" disabled={!collections.length}>
          <option value="">{brand ? `All ${brand} collections` : "All collections"}</option>
          {collections.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select className="input max-w-[170px]" value={product} onChange={(e) => setProduct(e.target.value)} aria-label="Product" disabled={!products.length}>
          <option value="">All products</option>
          {products.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select className="input max-w-[150px]" value={metal} onChange={(e) => setMetal(e.target.value)} aria-label="Metal" disabled={!metals.length}>
          <option value="">All metals</option>
          {metals.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input className="input max-w-[240px]" placeholder="Search SKU, stone, note…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search samples" />
      </div>

      {shown.length ? (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                {anyPhoto && <th className="w-12" aria-label="Photo" />}
                <th>Sample</th>
                <th>Brand</th>
                <th>Product</th>
                <th>Stones</th>
                <th>Progress</th>
                <th>Status</th>
                <th>Changes asked</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map((r) => (
                <tr key={r.key}>
                  {anyPhoto && (
                    <td>
                      <Thumb url={r.photo} alt={r.sku} />
                    </td>
                  )}
                  <td className="whitespace-nowrap">
                    <div className="font-medium">
                      {linkSkus && r.sku ? (
                        <Link href={`/sku/${encodeURIComponent(r.sku)}`} className="text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid" title="See this SKU's full status">
                          {r.sku}
                        </Link>
                      ) : (
                        r.sku || "–"
                      )}
                    </div>
                    {r.vendorSku && <div className="text-[12px] text-ink-3">{r.vendorSku}</div>}
                  </td>
                  <td className="whitespace-nowrap">
                    <div>{r.brand}</div>
                    {r.collection && <div className="text-[12px] text-ink-3">{r.collection}</div>}
                  </td>
                  <td className="min-w-[150px] max-w-[260px]">
                    <div>{r.product}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-ink-2">
                      {r.metal && <Metal name={r.metal} />}
                      {r.plating && <Metal name={r.plating}>{r.plating} plating</Metal>}
                    </div>
                    {r.size && (
                      <div className="line-clamp-2 text-[12px] text-ink-3" title={r.size}>
                        {r.size}
                      </div>
                    )}
                  </td>
                  <td className="min-w-[160px] max-w-[260px]">
                    <GemChips text={r.stones} />
                  </td>
                  <td>
                    <Track row={r} steps={steps} />
                  </td>
                  <td className="whitespace-nowrap">
                    <StateCell row={r} />
                  </td>
                  <td className="min-w-[140px] max-w-[240px] text-[13px] text-ink-2">
                    <div className="line-clamp-3" title={r.updates || undefined}>
                      {r.updates}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-6 pb-6 text-sm text-ink-2">No samples match.</p>
      )}
      {shown.length > limit && (
        <div className="border-t border-line px-6 py-3 text-center">
          <button type="button" className="btn btn-sm" onClick={() => setLimit((l) => l + 120)}>
            Show more ({shown.length - limit} left)
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4 border-t border-line px-6 py-3 text-[12px] text-ink-3">
        <span>Steps: {steps.join(" → ")}</span>
        {[
          ["d", "Done"],
          ["w", "Being worked on"],
          ["t", "To do"],
          ["s", "Not needed"],
        ].map(([c, l]) => (
          <span key={c} className="inline-flex items-center gap-1.5">
            <span className="h-[7px] w-[9px] rounded-[2px]" style={{ background: STEP_FILL[c], outline: c === "s" ? "1px dashed var(--axis)" : undefined, outlineOffset: -1 }} />
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}
