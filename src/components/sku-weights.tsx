"use client";

import { useEffect, useState } from "react";
import { skuWeights, type SkuWeights } from "@/app/sku-actions";
import { num } from "@/lib/format";

/**
 * The weights beside a product photo in its large view, read from the batch sheets when the
 * photo opens. Remembered while the page is open, so stepping back and forth doesn't ask again.
 */

type Got = { batches: SkuWeights[]; unread: string[] } | { error: string };
const seen = new Map<string, Got>();

const g = (n: number) => `${num(n, 2)} g`;

export function SkuWeightsPanel({ sku }: { sku: string }) {
  // Answers by SKU, so stepping to another photo shows "reading…" until its own answer comes.
  const [answers, setAnswers] = useState<Record<string, Got>>({});
  const got = answers[sku] ?? seen.get(sku) ?? null;

  useEffect(() => {
    if (seen.has(sku)) return;
    let live = true;
    skuWeights(sku)
      .then((r): Got => (r.error ? { error: r.error } : { batches: r.batches ?? [], unread: r.unread ?? [] }))
      .catch((): Got => ({ error: "Could not read the weights just now. Try again in a moment." }))
      .then((r) => {
        if (!("error" in r)) seen.set(sku, r);
        if (live) setAnswers((a) => ({ ...a, [sku]: r }));
      });
    return () => {
      live = false;
    };
  }, [sku]);

  if (!got) return <p className="text-[13px] text-ink-3">Reading weights from the batch sheets…</p>;
  if ("error" in got) return <p className="text-[13px] text-critical-ink">{got.error}</p>;
  if (!got.batches.length) {
    return (
      <p className="text-[13px] text-ink-2">
        No silver or brass batch has this SKU ordered, so there are no weights to show.
        {got.unread.length > 0 && <span className="text-ink-3"> Not read just now: {got.unread.join(", ")}.</span>}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {got.batches.map((b, i) => {
        const perPiece = b.shippedQty > 0 && b.shippedWt > 0 ? b.shippedWt / b.shippedQty : null;
        return (
          <section key={`${b.batch}-${i}`} className={i ? "border-t border-line pt-3" : ""}>
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-3">
              {b.kind === "silver" ? "Silver" : "Brass"} batch · {b.batch}
            </div>
            <div className="mt-0.5 text-[12.5px] text-ink-2">
              {[b.metal, b.product, b.collection, `${num(b.pieces)} pcs`, `At: ${b.step}`].filter(Boolean).join(" · ")}
            </div>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[13px]">
              {b.own.length === 0 && (
                <>
                  <dt className="text-ink-3">SKU weights</dt>
                  <dd className="text-right text-ink-3">not filled in the sheet</dd>
                </>
              )}
              {b.own.map((w) => (
                <Row key={w.label} label={w.label} value={g(w.value)} />
              ))}
              {b.castWt > 0 && <Row label="Casting weight (all pcs)" value={g(b.castWt)} />}
              {b.shippedWt > 0 && <Row label={`Shipped weight (${num(b.shippedQty)} pcs)`} value={g(b.shippedWt)} />}
              {perPiece !== null && <Row label="Shipped weight per piece" value={g(perPiece)} strong />}
            </dl>
          </section>
        );
      })}
      {got.unread.length > 0 && <p className="text-[12px] text-ink-3">Not read just now: {got.unread.join(", ")}.</p>}
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <>
      <dt className={strong ? "font-medium" : "text-ink-2"}>{label}</dt>
      <dd className={`tnum text-right ${strong ? "font-semibold" : ""}`}>{value}</dd>
    </>
  );
}
