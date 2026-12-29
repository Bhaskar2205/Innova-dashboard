import Link from "next/link";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/format";
import { departmentOf, DONE_STEPS, norm, rowTiming, STEP_COL, STEP_DATE_COL, type RowTiming } from "@/lib/tracking";
import { departmentsOf, isMetalKey, isProductKey, readTables, settingsFor, type TabTable } from "@/lib/sheet-data";
import { keyLabel, ownerOnlyKeys } from "@/lib/sheet-grid";
import { colSeen, rowAllowed } from "@/lib/staff-access";
import { requirePage } from "@/lib/viewer";
import { codePhotos } from "@/lib/sheet-photos";
import { smallPhoto } from "@/lib/photo-url";
import { Card, Empty, PageHeader, StatusPill } from "@/components/ui";
import { LiveSheets } from "@/components/live-sheets";
import { BrandCollectionPicker } from "@/components/brand-collection-picker";
import type { DB, SheetAccess, Source } from "@/lib/types";

/**
 * Find: one SKU, brand or collection across every linked sheet and tab, with
 * where each row is, its step, who has it and whether it's late. Each row links to its tab.
 * Staff search only the sheets they were given, never the owner-only columns.
 */

type By = "all" | "sku" | "brand" | "collection";
const BY: { value: By; label: string }[] = [
  { value: "all", label: "Anything" },
  { value: "sku", label: "SKU / dye no" },
  { value: "brand", label: "Brand" },
  { value: "collection", label: "Collection" },
];
const SHOW = /^(SKU|BRAND SKU|DYE NO|BRAND|COLLECTION|PRODUCT|METAL|STEP|ASSIGNED TO|STEP DATE|STATUS|ORDER|QTY|DATE)$/;
const MAX_ROWS = 100;

const isSkuKey = (k: string) => k.includes("SKU") || k === "DYE NO";
const isBrandKey = (k: string) => k.includes("BRAND") && !k.includes("SKU");
const isCollectionKey = (k: string) => k.includes("COLLECTION");
/** A row with something typed in it (two or more cells besides the first, often a serial number). */
const hasData = (r: string[]) => r.slice(1).filter((c) => c.trim() && c !== "0" && c !== "-").length >= 2;

type Hit = { rowNum: number; cells: string[]; timing: RowTiming | null; step: string; link: string; photo?: string };
type TabHits = { source: Source; t: TabTable; cols: number[]; hits: Hit[]; total: number };

/**
 * A tab as staff may see it: owner-only columns (and columns they weren't given) emptied and
 * unnamed, and rows they weren't given emptied, so they are neither searched nor shown.
 */
function asStaffSees(db: DB, source: Source, t: TabTable, access: SheetAccess | undefined): TabTable {
  const hidden = ownerOnlyKeys(t.keys, settingsFor(db, source.id).ownerOnly);
  const out = t.keys.map((k) => hidden.has(k) || !colSeen(access, k));
  return {
    ...t,
    keys: t.keys.map((k, c) => (out[c] ? "" : k)),
    rows: t.rows.map((r, i) => (i > t.headerIdx && !rowAllowed(access, t.keys, r, i + 1) ? [] : r.map((cell, c) => (out[c] ? "" : cell)))),
  };
}

export default async function FindPage({ searchParams }: PageProps<"/find">) {
  const v = await requirePage("find");
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 100);
  const by: By = BY.some((b) => b.value === sp.by) ? (sp.by as By) : "all";

  const db = await getDb();
  const deps = departmentsOf(db);
  const today = todayIso();
  const sources = v.role === "owner" ? db.sources : db.sources.filter((s) => v.me.sheets?.[s.id]);
  const photoOf = await codePhotos();
  const sheets = await Promise.all(sources.map(async (source) => ({ source, tables: (await readTables(db, source).catch(() => [] as TabTable[])).map((t) => (v.role === "owner" ? t : asStaffSees(db, source, t, v.me.sheets?.[source.id]))) })));

  // The brand and collection picked in the dropdowns (a collection keeps its brand).
  const pickedBrand = by === "brand" ? q : typeof sp.brand === "string" ? sp.brand.trim().slice(0, 100) : "";
  const pickedCollection = by === "collection" ? q : "";
  // Product and metal narrow whatever else is chosen (or show all rows of that product or metal).
  const param = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim().slice(0, 100) : "");
  const product = param("product");
  const metal = param("metal");
  const brandOf = (t: TabTable, r: string[]) => {
    const b = t.keys.findIndex(isBrandKey);
    return b >= 0 ? (r[b] ?? "").trim() : null;
  };

  // Brands and collections found in the sheets, most rows first, for the dropdowns. With a
  // brand picked, only that brand's collections.
  const tally = (pick: (k: string) => boolean, ofBrand = "") => {
    const m = new Map<string, [string, number]>();
    for (const { tables } of sheets)
      for (const t of tables)
        t.keys.forEach((k, c) => {
          if (!pick(k)) return;
          for (const r of t.rows.slice(t.headerIdx + 1)) {
            if (ofBrand && norm(brandOf(t, r) ?? "") !== norm(ofBrand)) continue;
            const val = (r[c] ?? "").trim();
            if (!val || val.length > 40 || /^\d+([.,]\d+)?$/.test(val)) continue;
            const e = m.get(norm(val));
            if (e) e[1]++;
            else m.set(norm(val), [val, 1]);
          }
        });
    return [...m.values()].sort((a, b) => b[1] - a[1]);
  };
  const brands = tally(isBrandKey);
  const collections = tally(isCollectionKey, pickedBrand);
  const products = tally(isProductKey, pickedBrand);
  const metals = tally(isMetalKey, pickedBrand);
  const what = [q, product, metal].filter(Boolean).join(" · ");

  // Matching rows, tab by tab.
  const results: TabHits[] = [];
  if (q || product || metal) {
    const needle = q.toLowerCase();
    for (const { source, tables } of sheets) {
      for (const t of tables) {
        const matchCols = t.keys.map((k, c) => [k, c] as const).filter(([k]) => (by === "sku" ? isSkuKey(k) : by === "brand" ? isBrandKey(k) : by === "collection" ? isCollectionKey(k) : true)).map(([, c]) => c);
        if (q && !matchCols.length) continue;
        const productC = t.keys.findIndex(isProductKey);
        const metalC = t.keys.findIndex(isMetalKey);
        if ((product && productC < 0) || (metal && metalC < 0)) continue;
        const stepC = t.keys.indexOf(STEP_COL);
        const dateC = t.keys.indexOf(STEP_DATE_COL);
        const hits: Hit[] = [];
        let total = 0;
        t.rows.forEach((r, i) => {
          if (i <= t.headerIdx || !hasData(r)) return;
          const ok =
            (!product || norm(r[productC] ?? "") === norm(product)) &&
            (!metal || norm(r[metalC] ?? "") === norm(metal)) &&
            (!q ||
              matchCols.some((c) => {
              const cell = (r[c] ?? "").trim();
                return by === "brand" || by === "collection" ? norm(cell) === norm(q) : cell.toLowerCase().includes(needle);
              })) &&
            // A collection picked under a brand: only that brand's rows.
            !(by === "collection" && pickedBrand && norm(brandOf(t, r) ?? "") !== norm(pickedBrand));
          if (!ok) return;
          total++;
          if (hits.length >= MAX_ROWS) return;
          const step = stepC >= 0 ? (r[stepC] ?? "") : "";
          const sku = t.skuCol >= 0 ? (r[t.skuCol] ?? "").trim() : "";
          // The row's photo: by its SKU, else any SKU or dye number column it fills.
          let photo = sku ? photoOf(sku) : undefined;
          for (let c = 0; !photo && c < t.keys.length; c++) if (isSkuKey(t.keys[c]) && (r[c] ?? "").trim()) photo = photoOf(r[c]);
          hits.push({
            photo,
            rowNum: i + 1,
            cells: r,
            step,
            timing: stepC >= 0 && dateC >= 0 ? rowTiming(deps, step, r[dateC] ?? "", today) : null,
            link: `/sheets/${source.id}?tab=${encodeURIComponent(t.tab.gid)}&q=${encodeURIComponent(sku || q)}`,
          });
        });
        if (!total) continue;
        // Columns to show: the useful ones this tab has, else its first filled columns.
        let cols = t.keys.map((k, c) => [k, c] as const).filter(([k]) => SHOW.test(k)).map(([, c]) => c);
        if (cols.length < 4) cols = [...new Set([...cols, ...t.keys.map((_, c) => c).filter((c) => hits.some((h) => (h.cells[c] ?? "").trim()))])].slice(0, 8);
        results.push({ source, t, cols: cols.slice(0, 10), hits, total });
      }
    }
  }

  // Summary of what was found.
  const all = results.flatMap((r) => r.hits);
  const totalRows = results.reduce((n, r) => n + r.total, 0);
  const late = all.filter((h) => h.timing?.state === "late").length;
  const near = all.filter((h) => h.timing?.state === "due").length;
  const byDept = new Map<string, number>();
  for (const h of all) {
    if (!h.step.trim()) continue;
    const d = DONE_STEPS.some((s) => norm(s) === norm(h.step)) ? "Finished" : (departmentOf(deps, h.step)?.name ?? "Other step");
    byDept.set(d, (byDept.get(d) ?? 0) + 1);
  }

  return (
    <>
      <PageHeader eyebrow={v.role === "owner" ? "Owner" : "Search"} title="Find an SKU, brand or collection" subtitle={v.role === "owner" ? "Searches every tab of every linked sheet at once. Click a row to open it in its sheet." : sources.length ? `Searches the sheets you were given: ${sources.map((s) => s.label).join(", ")}.` : "There is nothing to search yet: ask the owner to open a Google Sheet for you."} />

      <form action="/find" className="mb-5 flex flex-wrap items-center gap-2">
        <input className="input" style={{ width: 300, maxWidth: "100%" }} name="q" defaultValue={q} placeholder="SKU, dye no, brand, collection…" aria-label="Search for" autoFocus={!q} />
        <select className="input" style={{ width: "auto" }} name="by" defaultValue={by} aria-label="Search in">
          {BY.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-primary">
          Find
        </button>
        {q && (
          <Link href="/find" className="text-[13px] text-ink-2 underline">
            Clear
          </Link>
        )}
      </form>

      {(brands.length > 0 || collections.length > 0 || products.length > 0 || metals.length > 0) && (
        <BrandCollectionPicker
          brands={brands}
          collections={collections}
          products={products}
          metals={metals}
          brand={pickedBrand}
          collection={pickedCollection}
          product={product}
          metal={metal}
          typed={by === "all" || by === "sku" ? { q, by } : null}
        />
      )}

      {!what ? (
        <Empty>Type an SKU or dye number, or choose a brand, collection, product or metal above.</Empty>
      ) : results.length === 0 ? (
        <Empty>Nothing found for “{what}”{!q || by === "all" ? "" : ` in ${BY.find((b) => b.value === by)?.label.toLowerCase()} columns`}.</Empty>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[13.5px]">
            <b>
              {totalRows.toLocaleString("en-IN")} row{totalRows === 1 ? "" : "s"}
            </b>
            <span className="text-ink-2">
              in {results.length} tab{results.length === 1 ? "" : "s"}
            </span>
            {late > 0 && <StatusPill tone="critical">{late} late</StatusPill>}
            {near > 0 && <StatusPill tone="warning">{near} near limit</StatusPill>}
            {[...byDept].map(([d, n]) => (
              <span key={d} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-ink-2">
                {d}: {n}
              </span>
            ))}
          </div>
          <div className="space-y-5">
            {results.map(({ source, t, cols, hits, total }) => (
              <Card
                key={`${source.id}-${t.tab.gid}`}
                title={`${source.label} · ${t.tab.name.trim()}`}
                subtitle={`${total} row${total === 1 ? "" : "s"}${total > hits.length ? `, showing the first ${hits.length}` : ""}`}
                actions={
                  <Link className="btn btn-sm" href={`/sheets/${source.id}?tab=${encodeURIComponent(t.tab.gid)}&q=${encodeURIComponent(q)}`}>
                    Open tab
                  </Link>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-[13px]">
                    <thead>
                      <tr className="text-left text-[12px] text-ink-3">
                        <th className="py-1.5 pr-3 font-medium">Row</th>
                        {hits.some((h) => h.photo) && <th className="py-1.5 pr-3 font-medium">Photo</th>}
                        {cols.map((c) => (
                          <th key={c} className="py-1.5 pr-3 font-medium">
                            {keyLabel(t.keys[c])}
                          </th>
                        ))}
                        <th className="py-1.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hits.map((h) => (
                        <tr key={h.rowNum} className="border-t border-line align-top">
                          <td className="py-1.5 pr-3">
                            <Link href={h.link} className="text-accent underline">
                              {h.rowNum}
                            </Link>
                          </td>
                          {hits.some((x) => x.photo) && (
                            <td className="py-1 pr-3">
                              {h.photo ? (
                                <Link href={h.link} className="block h-10 w-10 overflow-hidden rounded-md border border-border bg-white" title="Open the row in its sheet">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={smallPhoto(h.photo, 160)} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain p-0.5" />
                                </Link>
                              ) : null}
                            </td>
                          )}
                          {cols.map((c) => (
                            <td key={c} className={`max-w-[220px] truncate py-1.5 pr-3 ${c === t.skuCol ? "font-medium" : ""}`} title={h.cells[c] ?? ""}>
                              {c === t.skuCol && v.role === "owner" && (h.cells[c] ?? "").trim() ? (
                                <Link href={`/sku/${encodeURIComponent((h.cells[c] ?? "").trim())}`} className="text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid">
                                  {h.cells[c]}
                                </Link>
                              ) : (
                                (h.cells[c] ?? "")
                              )}
                            </td>
                          ))}
                          <td className="whitespace-nowrap py-1.5">
                            {h.timing?.state === "late" ? (
                              <StatusPill tone="critical">
                                Late · day {h.timing.days} of {h.timing.limit}
                              </StatusPill>
                            ) : h.timing?.state === "due" ? (
                              <StatusPill tone="warning">
                                Near limit · day {h.timing.days} of {h.timing.limit}
                              </StatusPill>
                            ) : h.timing ? (
                              <span className="text-ink-3">
                                Day {h.timing.days} of {h.timing.limit}
                              </span>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
      <LiveSheets minutes={10} />
    </>
  );
}
