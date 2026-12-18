import "server-only";
import { toNumber } from "./csv";
import type { BatchRef } from "./live";
import { readPhotoIndex, skuKey } from "./photos";
import { batchHeaderRow, isWeightHeader } from "./sheets/batch";
import { fetchTabRows } from "./sheets/fetch";
import type { JobCard, JobCardStone } from "./types";

/**
 * A job card: one SKU of one batch tab, with its main photo and every part line (its rows in
 * the tab, in sheet order) with that line's own photo, quantities, stones and weights. What
 * the owner types on the card (design name, gross weight, rates, stones…) is kept separately,
 * by SKU, in the dashboard's data (DB.jobCards).
 *
 * The rows of an SKU are the rows naming it in BRAND SKU or INNOV CREATON SKU, plus part rows
 * that leave BRAND SKU empty but repeat an INNOV CREATON SKU of the SKU's rows.
 */

export type JobCardLine = {
  /** 1, 2, 3… in sheet order. */
  n: number;
  rowNum: number;
  part: string;
  perPc: string;
  order: number | null;
  waxQty: string;
  stone: string;
  shape: string;
  size: string;
  stoneQty: string;
  weights: { label: string; value: number }[];
  photo?: string;
};

export type JobCardData = {
  sku: string;
  innovSku: string;
  brand: string;
  collection: string;
  product: string;
  metal: string;
  dye: string;
  /** Pieces ordered: the largest ORDER on its lines. */
  pieces: number;
  photo?: string;
  lines: JobCardLine[];
  /** Weight columns from the sheet, summed over the lines (TOTAL SKU WT, ENAMEL WT…). */
  weights: { label: string; value: number }[];
  /** Stone lines from the sheet's STONE, SHAPE, SIZE and QTY columns, to start the card's stone list. */
  stones: JobCardStone[];
};

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();

export async function loadJobCard(ref: BatchRef, code: string): Promise<{ ok: true; data: JobCardData } | { ok: false; error: string }> {
  let rows: string[][];
  try {
    rows = await fetchTabRows(ref.source.spreadsheetId, ref.gid);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  const hi = batchHeaderRow(rows);
  if (hi < 0) return { ok: false, error: "Could not find the header row (ORDER, DYE NO, WAX - INJECTING) in this tab." };
  const H = rows[hi].map(norm);
  const find = (pred: (h: string) => boolean, from = 0, to = H.length) => H.findIndex((h, i) => i >= from && i < to && pred(h));
  const order = find((h) => h === "ORDER");
  const wax = find((h) => h.startsWith("WAX - INJECT") || h.startsWith("WAX INJECT") || h === "WAX-INJECTING");
  const c = {
    sku: find((h) => h === "BRAND SKU" || h === "SKU"),
    innov: find((h) => h.startsWith("INNOV CREAT")),
    brand: find((h) => h === "BRAND"),
    collection: find((h) => h === "COLLECTION"),
    product: find((h) => h === "PRODUCT"),
    metal: find((h) => h === "METAL"),
    dye: find((h) => h === "DYE NO"),
    part: find((h) => h === "PART" || h === "PARTS"),
    perPc: find((h) => h.startsWith("1PCS QTY") || h === "1 PCS QTY"),
    order,
    waxQty: find((h) => h.startsWith("ACTUAL WAX QTY")),
    // Stone details sit between ORDER and the first step.
    stone: find((h) => h === "STONE", order >= 0 ? order : 0, wax >= 0 ? wax : H.length),
    shape: find((h) => h === "SHAPE", order >= 0 ? order : 0, wax >= 0 ? wax : H.length),
    size: find((h) => h === "SIZE", order >= 0 ? order : 0, wax >= 0 ? wax : H.length),
    stoneQty: find((h) => h === "QTY", order >= 0 ? order : 0, wax >= 0 ? wax : H.length),
  };
  const weightCols = H.map((_, i) => i).filter((i) => i !== c.dye && i < (order >= 0 ? order : wax >= 0 ? wax : H.length) && isWeightHeader(H[i]));
  const label = (i: number) => (rows[hi][i] ?? "").replace(/\s+/g, " ").trim();
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");

  const K = skuKey(code);
  const skus = new Set([K]);
  const innovs = new Set([K]);
  // Each row's place among the rows naming the same SKU in this tab: its part picture.
  const seen = new Map<string, number>();
  const picked: { r: string[]; i: number; photoKey: string; n: number }[] = [];
  rows.forEach((r, i) => {
    if (i <= hi) return;
    const sku = cell(r, c.sku);
    const innov = cell(r, c.innov);
    const own = sku || innov;
    if (!own) return;
    const photoKey = skuKey(own);
    const n = seen.get(photoKey) ?? 0;
    seen.set(photoKey, n + 1);
    const mine = (sku && skus.has(skuKey(sku))) || (innov && innovs.has(skuKey(innov)) && (!sku || skuKey(innov) === K));
    if (!mine) return;
    if (sku) skus.add(skuKey(sku));
    if (innov) innovs.add(skuKey(innov));
    picked.push({ r, i, photoKey, n });
  });
  if (!picked.length) return { ok: false, error: `${code} isn't in ${ref.name}.` };

  const idx = await readPhotoIndex().catch(() => null);
  const first = picked[0].r;
  const lines: JobCardLine[] = picked.map(({ r, i, photoKey, n }, k) => ({
    n: k + 1,
    rowNum: i + 1,
    part: cell(r, c.part),
    perPc: cell(r, c.perPc),
    order: toNumber(cell(r, c.order)),
    waxQty: cell(r, c.waxQty),
    stone: cell(r, c.stone),
    shape: cell(r, c.shape),
    size: cell(r, c.size),
    stoneQty: cell(r, c.stoneQty),
    weights: weightCols.flatMap((col) => {
      const v = toNumber(cell(r, col));
      return v ? [{ label: label(col), value: v }] : [];
    }),
    photo: idx?.parts[photoKey]?.urls[n] || undefined,
  }));

  const weights: JobCardData["weights"] = [];
  for (const l of lines) {
    for (const w of l.weights) {
      const have = weights.find((x) => x.label === w.label);
      if (have) have.value += w.value;
      else weights.push({ ...w });
    }
  }
  const stones: JobCardStone[] = lines
    .filter((l) => l.stone || l.shape || l.size || l.stoneQty)
    .map((l) => ({ item: [l.stone, l.shape].filter(Boolean).join(" "), size: l.size, remark: "", sizeWt: "", pc: l.stoneQty, wt: "", rate: "", unit: "" }));

  const sku = cell(first, c.sku) || cell(first, c.innov);
  const keyOf = skuKey(sku);
  return {
    ok: true,
    data: {
      sku,
      innovSku: cell(first, c.innov),
      brand: picked.map((p) => cell(p.r, c.brand)).find(Boolean) ?? "",
      collection: picked.map((p) => cell(p.r, c.collection)).find(Boolean) ?? "",
      product: picked.map((p) => cell(p.r, c.product)).find(Boolean) ?? "",
      metal: picked.map((p) => cell(p.r, c.metal)).find(Boolean) ?? (ref.source.kind === "brass" ? "BRASS" : "SILVER"),
      dye: picked.map((p) => cell(p.r, c.dye)).find(Boolean) ?? "",
      pieces: Math.max(0, ...lines.map((l) => l.order ?? 0)),
      photo: idx?.skus[keyOf]?.url || idx?.skus[K]?.url || idx?.samples[keyOf]?.url || lines.find((l) => l.photo)?.photo,
      lines,
      weights,
      stones,
    },
  };
}

/** Money on a job card: the owner's only. Staff get the card without it. */
export function withoutMoney(card: JobCard): JobCard {
  const out: JobCard = { ...card, stones: card.stones?.map((s) => ({ ...s, rate: "" })) };
  delete out.labPerGm;
  delete out.metalRate;
  return out;
}

const text = (v: unknown, max = 120) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const FIELDS = ["designName", "stamp", "reference", "size", "date", "grossWt", "beadsWt", "lessWt", "otherWt", "otherPc", "waxWt", "labPerGm", "wastagePct", "metalRate"] as const;

/** A job card as sent by the browser, checked: text fields only, of sensible length. */
export function cleanJobCard(raw: unknown): JobCard {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: JobCard = {};
  for (const f of FIELDS) {
    const v = text(r[f], 60);
    if (v) out[f] = v;
  }
  const notes = text(r.notes, 1000);
  if (notes) out.notes = notes;
  if (Array.isArray(r.stones)) {
    const stones = (r.stones as Record<string, unknown>[])
      .slice(0, 40)
      .map((s) => ({ item: text(s?.item, 60), size: text(s?.size, 30), remark: text(s?.remark, 80), sizeWt: text(s?.sizeWt, 20), pc: text(s?.pc, 20), wt: text(s?.wt, 20), rate: text(s?.rate, 20), unit: text(s?.unit, 12) }))
      .filter((s) => Object.values(s).some(Boolean));
    if (stones.length) out.stones = stones;
  }
  return out;
}
