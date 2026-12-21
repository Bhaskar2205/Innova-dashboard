"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { BatchSku, StepMetal } from "@/lib/sheets/batch";
import { num, pct } from "@/lib/format";
import { StatusIcon } from "./ui";
import { Lightbox, Thumb } from "./photo-grid";

/**
 * The four figures at the top of a batch page (SKUs ordered, pieces ordered, not started,
 * shipped). Each opens the SKUs behind its number, one row per SKU.
 */

type Which = "ordered" | "pieces" | "notStarted" | "pending" | "shipped";

const tileCls =
  "relative block w-full overflow-hidden rounded-2xl border border-border bg-surface px-4 pb-4 pt-4 text-left shadow-card transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-gold/50 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:px-5";

function Tile({ label, value, note, tone, onClick }: { label: string; value: string; note?: string; tone?: "warning" | "good"; onClick: () => void }) {
  return (
    <button type="button" className={tileCls} onClick={onClick} aria-haspopup="dialog" title={`See ${label.toLowerCase()} SKU by SKU`}>
      <span className="hairline-gold absolute inset-x-5 top-0 h-px opacity-60" aria-hidden />
      <div className="flex min-h-8 items-center justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase leading-[1.3] tracking-[0.07em] text-ink-3">{label}</div>
        <span className="text-[11.5px] font-medium text-accent">SKU-wise →</span>
      </div>
      <div className="num-display mt-1 text-[30px] leading-tight sm:text-[38px]">{value}</div>
      {note && (
        <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-ink-2">
          {tone && <StatusIcon tone={tone} />}
          <span>{note}</span>
        </div>
      )}
    </button>
  );
}

export function BatchStatCards({
  skus,
  steps,
  photos,
  lines,
  batch,
  linkSkus,
}: {
  skus: BatchSku[];
  steps: string[];
  photos: Record<string, string>;
  /** Ordered lines, parts included. */
  lines: number;
  batch: string;
  linkSkus: boolean;
}) {
  const [open, setOpen] = useState<Which | null>(null);
  const last = steps.length - 1;
  const pieces = skus.reduce((a, s) => a + s.pieces, 0);
  const notStarted = skus.filter((s) => s.furthest < 0);
  const shipped = skus.filter((s) => s.furthest === last);
  // Pending: not shipped yet, whether started or not.
  const pending = skus.filter((s) => s.furthest !== last);
  const pendingPcs = pending.reduce((a, s) => a + s.pieces, 0);

  const lists: Record<Which, { title: string; skus: BatchSku[] }> = {
    ordered: { title: "SKUs ordered", skus },
    pieces: { title: "Pieces ordered", skus: [...skus].sort((a, b) => b.pieces - a.pieces) },
    notStarted: { title: "Not started", skus: notStarted },
    pending: { title: "Pending", skus: pending },
    shipped: { title: "Shipped", skus: shipped },
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Tile label="SKUs ordered" value={num(skus.length)} note={`${num(lines)} lines incl. parts`} onClick={() => setOpen("ordered")} />
        <Tile label="Pieces ordered" value={num(pieces)} note="Pieces per SKU" onClick={() => setOpen("pieces")} />
        <Tile
          label="Not started"
          value={num(notStarted.length)}
          note={`${pct(skus.length ? notStarted.length / skus.length : 0)} of SKUs have no step filled`}
          tone={skus.length && notStarted.length / skus.length > 0.5 ? "warning" : undefined}
          onClick={() => setOpen("notStarted")}
        />
        <Tile
          label="Pending"
          value={num(pending.length)}
          note={`${num(pendingPcs)} pcs not shipped yet`}
          tone={pending.length === 0 && skus.length > 0 ? "good" : undefined}
          onClick={() => setOpen("pending")}
        />
        <Tile
          label="Shipped"
          value={num(shipped.length)}
          note={`${pct(skus.length ? shipped.length / skus.length : 0)} of SKUs`}
          tone={skus.length > 0 && shipped.length === skus.length ? "good" : undefined}
          onClick={() => setOpen("shipped")}
        />
      </div>
      {open && (
        <SkuListDialog
          which={open}
          title={lists[open].title}
          batch={batch}
          skus={lists[open].skus}
          steps={steps}
          photos={photos}
          linkSkus={linkSkus}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function SkuListDialog({
  which,
  title,
  batch,
  skus,
  steps,
  photos,
  linkSkus,
  onClose,
}: {
  which: Which;
  title: string;
  batch: string;
  skus: BatchSku[];
  steps: string[];
  photos: Record<string, string>;
  linkSkus: boolean;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [viewing, setViewing] = useState<number | null>(null);
  const shown = useMemo(
    () => skus.filter((s) => !q || `${s.sku} ${s.innovSku} ${s.collection} ${s.product} ${s.dye}`.toLowerCase().includes(q.toLowerCase())),
    [skus, q],
  );
  const withPhoto = shown.filter((s) => photos[s.key]);
  const shippedCols = which === "shipped";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc closes the photo first, if one is open.
      if (e.key === "Escape" && viewing === null) onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, viewing]);

  const totalPcs = shown.reduce((a, s) => a + s.pieces, 0);
  const totalShippedQty = shown.reduce((a, s) => a + s.shippedQty, 0);
  const totalShippedWt = shown.reduce((a, s) => a + s.shippedWt, 0);

  return createPortal(
    <div className="fixed inset-0 z-[90] grid place-items-center bg-[rgba(22,18,14,0.6)] p-3 backdrop-blur-sm sm:p-6" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${title}, SKU-wise`}>
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-lift" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">{batch}</div>
            <h2 className="font-display text-[26px] font-semibold leading-tight">
              {title} <span className="text-ink-3">· {num(skus.length)} SKUs</span>
            </h2>
            <p className="text-[12.5px] text-ink-2">
              {which === "pieces"
                ? "Pieces ordered for each SKU, most first."
                : which === "notStarted"
                  ? "SKUs with nothing written in any step column yet."
                  : which === "pending"
                    ? "SKUs not shipped yet (nothing in SHIPPED), with the step each has reached."
                  : which === "shipped"
                    ? "SKUs with an entry in SHIPPED, with the quantity and weight shipped."
                    : "Every ordered SKU, in the sheet's order."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input className="input max-w-[220px]" placeholder="Search SKU, collection" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search these SKUs" autoFocus />
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {shown.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13.5px] text-ink-2">{skus.length ? "No SKU matches the search." : "No SKUs here."}</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Photo</th>
                  <th>SKU</th>
                  <th>Collection</th>
                  <th>Product</th>
                  <th className="num">Pcs ordered</th>
                  <th>Step now</th>
                  {shippedCols && (
                    <>
                      <th className="num">Shipped qty</th>
                      <th className="num">Shipped wt (g)</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.key}>
                    <td className="py-1.5">
                      <Thumb url={photos[s.key]} alt={s.sku} size={44} onOpen={() => setViewing(withPhoto.indexOf(s))} />
                    </td>
                    <td className="whitespace-nowrap font-medium">
                      {linkSkus && (s.sku || s.innovSku) ? (
                        <Link href={`/sku/${encodeURIComponent(s.sku || s.innovSku)}`} className="text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid">
                          {s.sku || s.innovSku}
                        </Link>
                      ) : (
                        s.sku
                      )}
                      {s.innovSku && s.innovSku !== s.sku && <div className="text-xs font-normal text-ink-3">{s.innovSku}</div>}
                    </td>
                    <td className="max-w-[200px] text-ink-2">{s.collection}</td>
                    <td className="text-ink-2">{s.product}</td>
                    <td className="num font-medium">{num(s.pieces)}</td>
                    <td className="whitespace-nowrap">{s.furthest >= 0 ? steps[s.furthest] : <span className="text-ink-3">Not started</span>}</td>
                    {shippedCols && (
                      <>
                        <td className="num">{s.shippedQty ? num(s.shippedQty) : "–"}</td>
                        <td className="num">{s.shippedWt ? num(s.shippedWt, 2) : "–"}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-medium">
                  <td colSpan={4}>
                    Total{q ? " (search)" : ""} · {num(shown.length)} SKUs
                  </td>
                  <td className="num">{num(totalPcs)}</td>
                  <td />
                  {shippedCols && (
                    <>
                      <td className="num">{num(totalShippedQty)}</td>
                      <td className="num">{num(totalShippedWt, 2)}</td>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
      {viewing !== null && viewing >= 0 && (
        <Lightbox
          items={withPhoto.map((s) => ({
            url: photos[s.key],
            title: s.sku,
            lines: [s.collection, s.product, s.furthest >= 0 ? `At: ${steps[s.furthest]}` : "Not started", `${num(s.pieces)} pcs`],
            sku: s.sku || s.innovSku || undefined,
          }))}
          index={viewing}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
        />
      )}
    </div>,
    document.body,
  );
}

/**
 * Metal now in each department: the casting weight of the SKUs whose furthest step is that
 * step, for the batch on screen or every batch of this metal together.
 */
export function MetalByStep({
  metal,
  batch,
  all,
}: {
  metal: "Silver" | "Brass";
  batch: { name: string; steps: StepMetal[]; leftOut: number };
  all: { batches: number; steps: StepMetal[]; unread: string[]; leftOut: number } | null;
}) {
  const [scope, setScope] = useState<"batch" | "all">("batch");
  const view = scope === "all" && all ? all.steps : batch.steps;
  const leftOut = scope === "all" && all ? all.leftOut : batch.leftOut;
  const lastI = view.length - 1;
  // Wax injection and tree cleaning hold wax; metal starts at casting.
  const firstMetal = 2;
  const inWorkshop = view.slice(firstMetal, lastI);
  const total = inWorkshop.reduce((a, s) => a + s.weight, 0);
  const max = Math.max(1, ...inWorkshop.map((s) => s.weight));
  const missing = inWorkshop.reduce((a, s) => a + s.noWeight, 0);
  const shipped = view[lastI];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        {all && (
          <div className="flex gap-1 rounded-xl border border-border bg-surface-2 p-1" role="radiogroup" aria-label="Which batches">
            {(
              [
                ["batch", "This batch"],
                ["all", `All ${all.batches} ${metal.toLowerCase()} batches`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={scope === k}
                onClick={() => setScope(k)}
                className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${scope === k ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <span className="ml-auto text-[13px]">
          In the workshop now: <span className="tnum font-semibold">{num(total, 2)} g</span>
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Department (step)</th>
              <th className="num">SKUs</th>
              <th className="num">Pcs</th>
              <th className="num">{metal} (g)</th>
              <th className="w-[30%]" aria-label="Share" />
            </tr>
          </thead>
          <tbody>
            {view.slice(0, lastI).map((s, i) => (
              <tr key={s.name}>
                <td className="whitespace-nowrap">{s.name}</td>
                <td className="num">{s.skus ? num(s.skus) : "–"}</td>
                <td className="num">{s.pieces ? num(s.pieces) : "–"}</td>
                <td className="num font-medium">
                  {i < firstMetal ? (
                    <span className="text-[12px] font-normal text-ink-3">wax, no metal yet</span>
                  ) : s.weight ? (
                    num(s.weight, 2)
                  ) : (
                    "–"
                  )}
                  {i >= firstMetal && s.noWeight > 0 && <div className="text-[11.5px] font-normal text-warning-ink">+{s.noWeight} SKUs without casting weight</div>}
                </td>
                <td>
                  {i >= firstMetal && s.weight > 0 && (
                    <div className="h-[10px] rounded-r-[4px]" style={{ width: `${(s.weight / max) * 100}%`, minWidth: 2, background: "var(--series-1)" }} title={`${num(s.weight, 2)} g at ${s.name}`} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-medium">
              <td>In the workshop (casting to packaging)</td>
              <td className="num">{num(inWorkshop.reduce((a, s) => a + s.skus, 0))}</td>
              <td className="num">{num(inWorkshop.reduce((a, s) => a + s.pieces, 0))}</td>
              <td className="num">{num(total, 2)}</td>
              <td />
            </tr>
            {shipped && (
              <tr className="text-ink-2">
                <td>Shipped (left the workshop)</td>
                <td className="num">{num(shipped.skus)}</td>
                <td className="num">{num(shipped.pieces)}</td>
                <td className="num">{num(shipped.weight, 2)}</td>
                <td />
              </tr>
            )}
          </tfoot>
        </table>
      </div>
      <p className="px-5 pb-4 pt-3 text-[12px] text-ink-3">
        Each SKU counts at its furthest step, with its casting weight (shipped weight once shipped).
        {missing > 0 && ` ${missing} SKUs past casting have no casting weight in the sheet yet, so they are not in the grams.`}
        {metal === "Silver" && leftOut > 0 && ` ${leftOut} SKUs marked BRASS in these tabs are left out of the silver.`}
        {scope === "all" && all && all.unread.length > 0 && ` Not read just now: ${all.unread.join(", ")}.`}
      </p>
    </div>
  );
}
