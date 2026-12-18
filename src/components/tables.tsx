"use client";

import Link from "next/link";

import { useMemo, useState } from "react";
import type { JobLine, VendorLine } from "@/lib/sheets/jobwork";
import type { BatchSku } from "@/lib/sheets/batch";
import { Lightbox, Thumb } from "./photo-grid";

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "" : n.toLocaleString("en-IN", { maximumFractionDigits: 2 }));
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function JobLinesTable({ lines, photos = {} }: { lines: JobLine[]; photos?: Record<string, string> }) {
  const [collection, setCollection] = useState("");
  const [onlyOut, setOnlyOut] = useState(false);
  const [q, setQ] = useState("");
  const collections = useMemo(() => [...new Set(lines.map((l) => l.collection).filter(Boolean))].sort(), [lines]);
  const shown = lines.filter(
    (l) =>
      (!collection || l.collection === collection) &&
      (!onlyOut || l.withVendors > 0) &&
      (!q || `${l.design} ${l.collection} ${l.sr}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <input className="input max-w-[220px]" placeholder="Search design or Sr" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input max-w-[180px]" value={collection} onChange={(e) => setCollection(e.target.value)}>
          <option value="">All collections</option>
          {collections.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-ink-2">
          <input type="checkbox" checked={onlyOut} onChange={(e) => setOnlyOut(e.target.checked)} /> Only lines with pieces out
        </label>
        <span className="ml-auto text-xs text-ink-3">{shown.length} lines</span>
      </div>
      <div className="max-h-[560px] overflow-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Sr</th>
              <th>Photo</th>
              <th>Date</th>
              <th>Collection</th>
              <th>Design / dye</th>
              <th className="num">Order</th>
              <th className="num">Cast received</th>
              <th className="num">Casting in hand</th>
              <th className="num">With job workers</th>
              <th className="num">Shipped</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((l, i) => (
              <tr key={`${l.sr}-${i}`}>
                <td className="tnum text-ink-3">{l.sr}</td>
                <td className="py-1">
                  <Thumb url={photos[l.sr]} alt={l.design || l.collection} />
                </td>
                <td className="whitespace-nowrap text-ink-2">{l.date}</td>
                <td>{l.collection}</td>
                <td className="max-w-[260px]">
                  {l.design || <span className="text-ink-3">–</span>}
                  {l.note && <div className="text-xs text-ink-3">{l.note}</div>}
                </td>
                <td className="num">{fmt(l.order)}</td>
                <td className="num">{fmt(l.castingReceived)}</td>
                <td className="num">{fmt(l.castingInHand)}</td>
                <td className="num font-medium">{l.withVendors ? fmt(l.withVendors) : ""}</td>
                <td className="num">{fmt(l.shipped)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** money: false for staff, who don't see rates, payments or dues. */
export function VendorLinesTable({ lines, photos = {}, money = true }: { lines: VendorLine[]; photos?: Record<string, string>; money?: boolean }) {
  const [onlyDue, setOnlyDue] = useState(false);
  const shown = lines.filter((l) => !onlyDue || (money && l.due !== 0) || l.pending !== 0);
  return (
    <div>
      <div className="flex items-center gap-2 px-5 pb-3">
        <label className="flex items-center gap-1.5 text-sm text-ink-2">
          <input type="checkbox" checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} /> {money ? "Only lines with pieces out or payment due" : "Only lines with pieces out"}
        </label>
        <span className="ml-auto text-xs text-ink-3">{shown.length} lines, newest first</span>
      </div>
      <div className="max-h-[560px] overflow-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Sr</th>
              <th>Photo</th>
              <th>Date</th>
              <th>Collection</th>
              <th>Design / dye</th>
              <th className="num">Issued</th>
              <th className="num">Received</th>
              <th className="num">Reject</th>
              <th className="num">Pending</th>
              {money && (
                <>
                  <th className="num">Rate</th>
                  <th className="num">Payment</th>
                  <th className="num">Paid</th>
                  <th className="num">Due</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((l, i) => (
              <tr key={`${l.sr}-${i}`}>
                <td className="tnum text-ink-3">{l.sr}</td>
                <td className="py-1">
                  <Thumb url={photos[l.sr]} alt={l.design || l.collection} />
                </td>
                <td className="whitespace-nowrap text-ink-2">{l.date}</td>
                <td>{l.collection}</td>
                <td className="max-w-[240px]">{l.design || <span className="text-ink-3">–</span>}</td>
                <td className="num">{fmt(l.issued)}</td>
                <td className="num">{fmt(l.received)}</td>
                <td className="num">{l.rejected ? fmt(l.rejected) : ""}</td>
                <td className="num font-medium">{l.pending ? fmt(l.pending) : ""}</td>
                {money && (
                  <>
                    <td className="num">{l.rate !== null ? `₹${fmt(l.rate)}` : ""}</td>
                    <td className="num">{l.payment ? inr(l.payment) : ""}</td>
                    <td className="num">{l.paid ? inr(l.paid) : ""}</td>
                    <td className="num font-medium">{l.due ? inr(l.due) : ""}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** linkSkus: each SKU code opens its full status page (owner only). */
export function SkuTable({ skus, steps, photos = {}, linkSkus = false }: { skus: BatchSku[]; steps: string[]; photos?: Record<string, string>; linkSkus?: boolean }) {
  const [step, setStep] = useState<string>("");
  const [notShipped, setNotShipped] = useState(false);
  const [q, setQ] = useState("");
  const [viewing, setViewing] = useState<number | null>(null);
  const last = steps.length - 1;
  const shown = skus.filter(
    (s) =>
      (step === "" || String(s.furthest) === step) &&
      (!notShipped || s.furthest < last) &&
      (!q || `${s.sku} ${s.innovSku} ${s.collection} ${s.product} ${s.dye}`.toLowerCase().includes(q.toLowerCase())),
  );
  // Photos of the SKUs in the list as filtered, in table order, for the viewer.
  const withPhoto = shown.filter((s) => photos[s.key]);
  const viewerItems = withPhoto.map((s) => ({
    url: photos[s.key],
    title: s.sku,
    lines: [s.collection, s.product, s.furthest >= 0 ? `At: ${steps[s.furthest]}` : "Not started", `${fmt(s.pieces)} pcs`],
    sku: s.sku || s.innovSku || undefined,
  }));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <input className="input max-w-[220px]" placeholder="Search SKU, collection" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input max-w-[200px]" value={step} onChange={(e) => setStep(e.target.value)}>
          <option value="">Any step</option>
          <option value="-1">Not started</option>
          {steps.map((s, i) => (
            <option key={s} value={i}>
              At: {s}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-ink-2">
          <input type="checkbox" checked={notShipped} onChange={(e) => setNotShipped(e.target.checked)} /> Not shipped yet
        </label>
        <span className="ml-auto text-xs text-ink-3">
          {shown.length} of {skus.length} SKUs
        </span>
      </div>
      <div className="max-h-[620px] overflow-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Photo</th>
              <th>SKU</th>
              <th>Collection</th>
              <th>Product</th>
              <th className="num">Parts</th>
              <th className="num">Pcs</th>
              <th>Progress</th>
              <th>Furthest step</th>
              <th>Last entry</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.key}>
                <td className="py-1.5">
                  <Thumb url={photos[s.key]} alt={s.sku} size={48} onOpen={() => setViewing(withPhoto.indexOf(s))} />
                </td>
                <td className="whitespace-nowrap font-medium">
                  {linkSkus && (s.sku || s.innovSku) ? (
                    <Link href={`/sku/${encodeURIComponent(s.sku || s.innovSku)}`} className="text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid" title="See this SKU's full status">
                      {s.sku || s.innovSku}
                    </Link>
                  ) : (
                    s.sku
                  )}
                  {s.innovSku && s.innovSku !== s.sku && <div className="text-xs font-normal text-ink-3">{s.innovSku}</div>}
                </td>
                <td className="max-w-[180px] text-ink-2">{s.collection}</td>
                <td className="text-ink-2">{s.product}</td>
                <td className="num">{s.parts}</td>
                <td className="num">{fmt(s.pieces)}</td>
                <td>
                  <div className="flex gap-[2px]" aria-label={`${s.done.filter(Boolean).length} of ${steps.length} steps have entries`}>
                    {s.done.map((d, i) => (
                      <span
                        key={i}
                        title={`${steps[i]}: ${d ? "has an entry" : "empty"}`}
                        className="inline-block h-3 w-[7px] rounded-[2px]"
                        style={{ background: d ? "var(--series-1)" : "var(--series-1-track)" }}
                      />
                    ))}
                  </div>
                </td>
                <td className="whitespace-nowrap">{s.furthest >= 0 ? steps[s.furthest] : <span className="text-ink-3">Not started</span>}</td>
                <td className="max-w-[160px] truncate text-ink-2" title={s.lastEntry}>
                  {s.lastEntry}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {viewing !== null && viewing >= 0 && <Lightbox items={viewerItems} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
