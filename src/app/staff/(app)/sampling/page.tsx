import { redirect } from "next/navigation";
import Link from "next/link";
import { requireStaff } from "@/lib/accounts";
import { canWriteSheets } from "@/lib/google";
import { loadSamplingTracker } from "@/lib/live";
import { photoMaps, skuKey } from "@/lib/photos";
import { date, num, todayIso } from "@/lib/format";
import type { Sample, StageState } from "@/lib/sheets/sampling";
import { EntryForm } from "@/components/portal-forms";
import { StaffShell } from "@/components/portal-shell";
import { lockedPath, staffCan } from "@/lib/staff-access";
import { Thumb } from "@/components/photo-grid";
import { LiveSheets } from "@/components/live-sheets";
import { BrandCollectionSelects } from "@/components/brand-collection-picker";
import { staffSampleUpdate } from "../../actions";

/**
 * Sampling for staff the owner has given it (Staff & entries → What they can do).
 * Lists the samples from the sampling sheet's tracker tab and, once the Google key
 * is set up, lets them move a step on, mark a sample delivered or write a note.
 * Every save goes straight into the sheet and into the owner's activity feed.
 */

const SHOW = [
  { key: "open", label: "In progress", match: (s: Sample) => s.state === "in-progress" },
  { key: "ready", label: "Ready to ship", match: (s: Sample) => s.state === "ready" },
  { key: "delivered", label: "Delivered", match: (s: Sample) => s.state === "delivered" },
  { key: "all", label: "All", match: () => true },
] as const;

const PAGE = 30;

const CHIP: Record<StageState, string> = {
  done: "border-[rgba(10,172,35,0.3)] bg-[rgba(10,172,35,0.08)] text-good-ink",
  doing: "border-[#d8ae63] bg-[rgba(216,174,99,0.16)] text-[#7a5a1c]",
  todo: "border-border text-ink-3",
  skip: "border-dashed border-border text-ink-3 line-through",
  cancel: "border-border bg-surface-2 text-ink-3 line-through",
};
const MARK: Record<StageState, string> = { done: "✓", doing: "●", todo: "○", skip: "–", cancel: "✕" };

const STATE: Record<Sample["state"], { text: string; cls: string }> = {
  "in-progress": { text: "In progress", cls: "bg-[rgba(216,174,99,0.16)] text-[#7a5a1c]" },
  ready: { text: "Ready to ship", cls: "bg-[rgba(10,172,35,0.1)] text-good-ink" },
  delivered: { text: "Delivered", cls: "bg-surface-2 text-ink-2" },
  cancelled: { text: "Cancelled", cls: "bg-surface-2 text-ink-3" },
  ignored: { text: "Ignored", cls: "bg-surface-2 text-ink-3" },
  hidden: { text: "Hidden", cls: "bg-surface-2 text-ink-3" },
};

/** The delivery choices; any other word already in the cell is kept as its own choice. */
const DELIVERY = [
  { value: "", label: "Not delivered yet" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "CANCEL", label: "Cancelled" },
  { value: "HIDE", label: "Hide from the list" },
];
const deliveryValue = (raw: string) => DELIVERY.find((d) => d.value === raw.trim().toUpperCase())?.value ?? raw.trim();

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function StaffSampling({ searchParams }: PageProps<"/staff/sampling">) {
  const sp = await searchParams;
  const { db, me } = await requireStaff();

  if (!staffCan(me, "sampling")) redirect(lockedPath("sampling"));

  const loaded = await loadSamplingTracker(db);
  if (!loaded.ok) {
    return (
      <StaffShell title="Sampling" hint="सैंपलिंग">
        <p className="rounded-xl border border-[rgba(208,59,59,0.3)] bg-[rgba(208,59,59,0.06)] px-4 py-4 text-[14px] text-critical-ink">{loaded.error}</p>
      </StaffShell>
    );
  }

  const { data } = loaded.tracker;
  const canEdit = canWriteSheets();
  const today = todayIso();
  const maps = await photoMaps();
  // The sampling sheet's own picture first, else the same SKU's picture from a batch sheet.
  const photoFor = (sku: string): string | undefined => (sku ? (maps.samples[skuKey(sku)] ?? maps.skus[skuKey(sku)]) : undefined);

  const q = one(sp.q).trim();
  const brands = [...new Set(data.samples.map((s) => s.brand))].sort();
  const brand = brands.includes(one(sp.brand)) ? one(sp.brand) : "";
  // Each brand's collections, for the Collection dropdown that follows the brand chosen.
  const byBrand: Record<string, string[]> = {};
  for (const s of data.samples) {
    const c = s.collection.trim();
    const list = (byBrand[s.brand] ??= []);
    if (c && !list.some((x) => x.toUpperCase() === c.toUpperCase())) list.push(c);
  }
  for (const k of Object.keys(byBrand)) byBrand[k].sort((a, b) => a.localeCompare(b));
  const collection = one(sp.collection).trim();
  const product = one(sp.product).trim();
  const metal = one(sp.metal).trim();
  const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
  // Products and metals of the brand chosen (all when none is chosen).
  const listOf = (pick: (s: Sample) => string) =>
    [...new Map(data.samples.filter((s) => (!brand || s.brand === brand) && pick(s).trim() && pick(s) !== "–").map((s) => [pick(s).trim().toUpperCase(), pick(s).trim()])).values()].sort((a, b) => a.localeCompare(b));
  const products = listOf((s) => s.product);
  const metals = listOf((s) => s.metal);
  const show = SHOW.find((v) => v.key === one(sp.show)) ?? SHOW[0];
  const limit = Math.min(600, Math.max(PAGE, Number(one(sp.n)) || PAGE));
  const needle = q.toLowerCase();
  const inScope = data.samples.filter(
    (s) => (!brand || s.brand === brand) && (!collection || s.collection.trim().toUpperCase() === collection.toUpperCase()) && (!product || same(s.product, product)) && (!metal || same(s.metal, metal)) && (!needle || `${s.sku} ${s.vendorSku} ${s.brand} ${s.collection} ${s.product}`.toLowerCase().includes(needle)),
  );
  const shown = inScope.filter(show.match).sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.row - b.row);
  const link = (o: { show?: string; n?: number }) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (brand) p.set("brand", brand);
    if (collection) p.set("collection", collection);
    if (product) p.set("product", product);
    if (metal) p.set("metal", metal);
    const s = o.show ?? show.key;
    if (s !== "open") p.set("show", s);
    if (o.n) p.set("n", String(o.n));
    const qs = p.toString();
    return `/staff/sampling${qs ? `?${qs}` : ""}`;
  };

  return (
    <StaffShell
      title="Sampling"
      hint="सैंपलिंग · Find a sample, open Update, and save. Your change goes straight into the sampling sheet."
    >
      {canEdit && (
        <Link className="btn btn-primary mb-4" href="/sampling/new">
          + New sampling order · नया ऑर्डर
        </Link>
      )}
      {!canEdit && (
        <p className="mb-4 rounded-xl border border-[#d8ae63] bg-[rgba(216,174,99,0.12)] px-4 py-3 text-[13.5px]">
          You can see every sample. Saving changes from here switches on once the owner finishes the Google setup on Data &amp; setup.
        </p>
      )}

      <form action="/staff/sampling" className="mb-3 grid grid-cols-2 gap-2">
        <input className="input col-span-2" name="q" defaultValue={q} placeholder="Search SKU, brand or product" aria-label="Search" />
        <BrandCollectionSelects byBrand={byBrand} brand={brand} collection={collection} />
        <select className="input" name="product" defaultValue={product} aria-label="Product">
          <option value="">All products</option>
          {products.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select className="input" name="metal" defaultValue={metal} aria-label="Metal">
          <option value="">All metals</option>
          {metals.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select className="input col-span-2" name="show" defaultValue={show.key} aria-label="Show">
          {SHOW.map((v) => (
            <option key={v.key} value={v.key}>
              {v.label}
            </option>
          ))}
        </select>
        <button type="submit" className="btn col-span-2 justify-center">
          Show · दिखाएं
        </button>
      </form>

      <div className="mb-4 flex flex-wrap gap-1.5 text-[12.5px]">
        {SHOW.map((v) => (
          <Link
            key={v.key}
            href={link({ show: v.key })}
            className={`rounded-full border px-3 py-1 ${v.key === show.key ? "border-[#d8ae63] bg-[rgba(216,174,99,0.16)] font-medium" : "border-border text-ink-2"}`}
          >
            {v.label} <span className="tnum text-ink-3">{num(inScope.filter(v.match).length)}</span>
          </Link>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[14px] text-ink-2">No samples match.</p>
      ) : (
        <ul className="space-y-3">
          {shown.slice(0, limit).map((s) => {
            const next = s.stages.findIndex((st) => st.state === "todo" || st.state === "doing");
            const delivery = deliveryValue(s.delivery);
            return (
              <li key={`${s.row}-${s.key}`} className="rounded-2xl border border-border bg-surface p-4 shadow-card">
                <div className="flex gap-3">
                  <Thumb url={photoFor(s.sku)} alt={s.sku || "Sample"} size={64} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold">
                        {s.sku || "No SKU"}
                        {s.urgent && <span className="ml-1.5 rounded-full bg-[rgba(208,59,59,0.1)] px-1.5 py-0.5 text-[11px] font-medium text-critical-ink">Urgent</span>}
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] ${STATE[s.state].cls}`}>
                        {STATE[s.state].text}
                        {s.deliveredOn ? ` ${date(s.deliveredOn, true)}` : ""}
                      </span>
                    </div>
                    <div className="text-[13px] text-ink-2">{[s.brand, s.collection, s.product].filter(Boolean).join(" · ")}</div>
                    <div className="text-[12.5px] text-ink-3">{[s.metal, s.plating && `${s.plating} plating`, ...s.stones, s.enamel && `${s.enamel} enamel`].filter(Boolean).join(" · ")}</div>
                  </div>
                </div>

                <ol className="mt-3 flex flex-wrap gap-1.5" aria-label={`${s.done} of ${s.total} steps done`}>
                  {s.stages.map((st, k) => (
                    <li key={k} className={`rounded-full border px-2 py-0.5 text-[11.5px] ${CHIP[st.state]}`}>
                      {MARK[st.state]} {st.name}
                      {st.state === "doing" && st.note ? ` · ${st.note}` : ""}
                    </li>
                  ))}
                </ol>
                {s.updates && <p className="mt-2 text-[12.5px] text-ink-2">Note: {s.updates}</p>}

                {canEdit && s.sku && (
                  <details className="mt-3 border-t border-line pt-3">
                    <summary className="cursor-pointer text-[13.5px] font-medium text-accent">Update · अपडेट करें</summary>
                    <div className="mt-3">
                      <EntryForm action={staffSampleUpdate.bind(null, s.row, s.sku)} submitLabel="Save to sheet · सेव करें" onDone="keep">
                        <input type="hidden" name="deliveryWas" value={delivery} />
                        <input type="hidden" name="noteWas" value={s.updates} />
                        <div className="grid grid-cols-2 gap-3">
                          <label className="field">
                            Step · स्टेप
                            <select className="input" name="step" defaultValue={String(Math.max(0, next))}>
                              {s.stages.map((st, k) => (
                                <option key={k} value={k}>
                                  {st.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            Set it to
                            <select className="input" name="set" defaultValue="">
                              <option value="">No change</option>
                              <option value="done">Done (READY)</option>
                              <option value="doing">Being worked on by…</option>
                              <option value="skip">Not needed (NA)</option>
                              <option value="todo">Not started (empty)</option>
                            </select>
                          </label>
                        </div>
                        <label className="field">
                          Who is working on it (for &ldquo;Being worked on by…&rdquo;)
                          <input className="input" name="person" defaultValue={next >= 0 && s.stages[next].state === "doing" ? s.stages[next].note : ""} placeholder="e.g. Rampal" />
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="field">
                            Delivery
                            <select className="input" name="delivery" defaultValue={delivery}>
                              {DELIVERY.map((d) => (
                                <option key={d.value} value={d.value}>
                                  {d.label}
                                </option>
                              ))}
                              {!DELIVERY.some((d) => d.value === delivery) && <option value={delivery}>Keep “{delivery}”</option>}
                            </select>
                          </label>
                          <label className="field">
                            Delivered on
                            <input className="input" type="date" name="deliveredOn" defaultValue={today} max={today} />
                          </label>
                        </div>
                        <label className="field">
                          Note (UPDATES column)
                          <textarea className="input" name="note" rows={2} defaultValue={s.updates} />
                        </label>
                      </EntryForm>
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {shown.length > limit && (
        <Link href={link({ n: limit + PAGE })} className="btn mt-4 w-full justify-center">
          Show more ({num(shown.length - limit)} left)
        </Link>
      )}
      <p className="mt-6 text-center text-[11.5px] text-ink-3">Changes made in the Google Sheet show here within about 2 minutes.</p>
      <LiveSheets />
    </StaffShell>
  );
}
