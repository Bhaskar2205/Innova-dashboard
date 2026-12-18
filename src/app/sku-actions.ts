"use server";

import { getDb } from "@/lib/db";
import { batchList, loadBatch } from "@/lib/live";
import { skuKey } from "@/lib/photos";
import { BATCH_STEPS } from "@/lib/sheets/batch";
import { viewer } from "@/lib/viewer";

/**
 * One SKU's weights, for the large view of a product photo: from every silver and brass
 * batch tab the SKU is ordered in, newest batch first. The weights are the sheet's own
 * columns (TOTAL SKU WT, STONE WT., ENAMEL WT, TOTAL SILVER WT, …) as each tab names them,
 * plus the casting and shipped weights written during production.
 */

export type SkuWeights = {
  batch: string;
  kind: "silver" | "brass";
  metal: string;
  product: string;
  collection: string;
  pieces: number;
  step: string;
  /** The SKU's own weight columns (grams). */
  own: { label: string; value: number }[];
  /** Grams for all pieces of the SKU in this batch, as written during production. */
  castWt: number;
  shippedWt: number;
  shippedQty: number;
};

export async function skuWeights(code: string): Promise<{ batches?: SkuWeights[]; unread?: string[]; error?: string }> {
  const v = await viewer();
  if (!v) return { error: "Please sign in again." };
  if (v.role === "staff" && !v.areas.includes("photos") && !v.areas.includes("silver") && !v.areas.includes("brass")) {
    return { error: "You don't have access to product details." };
  }
  const K = skuKey(String(code ?? "").slice(0, 80));
  if (!K) return { batches: [] };

  const db = await getDb();
  const refs = [...batchList(db, "silver").map((ref) => ({ ref, kind: "silver" as const })), ...batchList(db, "brass").map((ref) => ({ ref, kind: "brass" as const }))];
  const results = await Promise.all(refs.map(async ({ ref, kind }) => ({ ref, kind, res: await loadBatch(ref) })));

  const batches: SkuWeights[] = [];
  const unread: string[] = [];
  for (const { ref, kind, res } of results) {
    if (!res.ok) {
      unread.push(ref.name);
      continue;
    }
    for (const s of res.data.skus) {
      if (skuKey(s.sku) !== K && !(s.innovSku && skuKey(s.innovSku) === K)) continue;
      batches.push({
        batch: ref.name,
        kind,
        metal: s.metal,
        product: s.product,
        collection: s.collection,
        pieces: s.pieces,
        step: s.furthest >= 0 ? BATCH_STEPS[s.furthest] : "Not started",
        own: s.attrWeights,
        castWt: s.castWt,
        shippedWt: s.shippedWt,
        shippedQty: s.shippedQty,
      });
    }
  }
  return { batches, unread };
}
