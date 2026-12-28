import "server-only";
import { toNumber } from "./csv";
import { date as showDate, todayIso } from "./format";
import type { BatchRef } from "./live";
import { partsKey, readPhotoIndex, skuKey } from "./photos";
import { batchHeaderRow, isWeightHeader, stepStart } from "./sheets/batch";
import { fetchTabRows } from "./sheets/fetch";
import { parseDate } from "./tracking";
import type { JobCard, JobCardStone } from "./types";

/**
 * A job card: one SKU of one batch tab, for one order date, with its main photo and every
 * part line (its rows in the tab, in sheet order) with that line's own photo, quantities and
 * casting figures. What the owner types on the card (design name, delivery and issue dates
 * when the sheet has none, gross weight, rates, stones…) is kept separately in the
 * dashboard's data (DB.jobCards), by SKU and order date.
 *
 * The rows of an SKU are the rows naming it in BRAND SKU or INNOV CREATON SKU, plus part rows
 * that leave BRAND SKU empty but repeat an INNOV CREATON SKU of the SKU's rows.
 *
 * Order date: the tab's ORDER DATE column, or the DATE column among the SKU's details (before
 * ORDER; the DATE after the wax step is the casting date). The sheet writes it on an SKU's
 * first row only, so its part rows below take that date. Rows with no order date take the
 * date in the batch tab's name ("SH 30 NOV" → 30 Nov). The same SKU ordered on two dates
 * makes two job cards.
 */

export type JobCardLine = {
  /** 1, 2, 3… in sheet order. */
  n: number;
  rowNum: number;
  part: string;
  perPc: string;
  order: number | null;
  waxQty: string;
  castWt: string;
  castQty: string;
  /** The line's own date in the sheet (after casting), as written. */
  date: string;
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
  /** The order date(s) of the lines on the card, for showing. */
  orderDate: string;
  /** Pieces ordered: the largest ORDER on its lines. */
  pieces: number;
  /** Grams, summed over the card's lines; null when the tab has no such column or it is empty. */
  silverWt: number | null;
  findingWt: number | null;
  /** Stone + enamel: the COMPONENT WEIGHT column, or STONE WT + ENAMEL WT. */
  componentsWt: number | null;
  /** INV NO from the sheet (several when the lines differ, comma separated); null when the tab has no such column. */
  invNo: string | null;
  /** From the sheet, as written; null when the tab has no such column (then the owner types it on the card). */
  deliveryDate: string | null;
  issueDate: string | null;
  photo?: string;
  lines: JobCardLine[];
  /** Weight columns from the sheet, summed over the lines (TOTAL SKU WT, ENAMEL WT…). */
  weights: { label: string; value: number }[];
  /** Stone lines from the sheet's STONE, SHAPE, SIZE and QTY columns, to start the card's stone list. */
  stones: JobCardStone[];
};

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");

/** Where each column is, by its header name (tabs differ in order and spelling). */
function findColumns(H: string[]) {
  const find = (pred: (h: string) => boolean, from = 0, to = H.length) => H.findIndex((h, i) => i >= from && i < to && pred(h));
  const pick = (...cols: number[]) => cols.find((c) => c >= 0) ?? -1;
  const order = find((h) => h === "ORDER");
  const { wax, anchor } = stepStart(H);
  // The SKU's own details come before ORDER; the steps after the wax column.
  const details = order >= 0 ? order : wax >= 0 ? wax : H.length;
  const after = (pred: (h: string) => boolean) => (anchor >= 0 ? find(pred, anchor) : -1);
  const castingHdr = after((h) => h === "CASTING");
  return {
    sku: find((h) => h === "BRAND SKU" || h === "SKU"),
    innov: find((h) => h.startsWith("INNOV CREAT")),
    brand: find((h) => h === "BRAND"),
    collection: find((h) => h === "COLLECTION" || h === "COLLETION"),
    product: find((h) => h === "PRODUCT"),
    metal: find((h) => h === "METAL"),
    dye: find((h) => h === "DYE NO"),
    part: find((h) => h === "PART" || h === "PARTS"),
    perPc: find((h) => h.startsWith("1PCS QTY") || h === "1 PCS QTY"),
    order,
    wax,
    details,
    waxQty: find((h) => h.startsWith("ACTUAL WAX QTY")),
    waxQty2: find((h) => h === "WAX QTY"),
    // Stone details sit between ORDER and the first step.
    stone: find((h) => h === "STONE", order >= 0 ? order : 0, wax >= 0 ? wax : H.length),
    shape: find((h) => h === "SHAPE", order >= 0 ? order : 0, wax >= 0 ? wax : H.length),
    size: find((h) => h === "SIZE", order >= 0 ? order : 0, wax >= 0 ? wax : H.length),
    stoneQty: find((h) => h === "QTY", order >= 0 ? order : 0, wax >= 0 ? wax : H.length),
    orderDate: pick(find((h) => h === "ORDER DATE" || h === "DATE OF ORDER" || h === "ORDER DT"), find((h) => h === "DATE", 0, details)),
    // INV NO, INV. NO., INVOICE NO, INVOICE NUMBER…
    invNo: find((h) => /^(INV|INVOICE)\.?\s*(NO|NUMBER|NUM|#)\.?$/.test(h)),
    delivery: find((h) => h.includes("DELIVERY") && !h.includes("QTY")),
    issue: find((h) => h.includes("ISSUE") && h.includes("DATE")),
    silverWt: find((h) => /^TOTAL (SILVER|SKU) (WT|WEIGHT)/.test(h), 0, details),
    findingWt: pick(find((h) => h.includes("FINDING") && !h.includes("COMPONENT"), 0, details), find((h) => h.startsWith("EXTRA METAL"), 0, details)),
    componentsWt: find((h) => h.includes("COMPONENT") && !h.includes("FINDING"), 0, details),
    stoneWt: find((h) => /^STONE (WT|WEIGHT)/.test(h), 0, details),
    enamelWt: find((h) => /^ENAMEL (WT|WEIGHT)/.test(h), 0, details),
    castWt: pick(after((h) => h === "CASTING WEIGHT" || h === "CASTING WT"), castingHdr >= 0 ? find((h) => h === "WEIGHT", castingHdr) : -1),
    castQty: pick(after((h) => h === "CASTING QTY"), castingHdr >= 0 ? find((h) => h === "QTY", castingHdr) : -1),
    lineDate: after((h) => h === "DATE"),
  };
}
type Cols = ReturnType<typeof findColumns>;

/** An order date as a key: YYYY-MM-DD, or "~" and the text when it isn't a date the dashboard can read. */
function dateKeyOf(text: string, today: string) {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return "";
  return parseDate(t, today) ?? `~${norm(t)}`;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/**
 * The date in a batch tab's name ("SH 24 NOV CZ" → 24 Nov) as a date key, or "". Tabs are
 * named by the day the order came, so the year is this year, or last year when that would put
 * the date more than two months ahead (in January, a DEC tab is last month's).
 */
function tabDateKey(tabName: string, today: string) {
  const m = /(?:^|\D)(\d{1,2})\s*(?:ST|ND|RD|TH)?[\s-]+([A-Z]{3})[A-Z]*(?:\b|$)/i.exec(tabName);
  if (!m) return "";
  const mon = MONTHS.indexOf(m[2].toUpperCase());
  if (mon < 0) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  let year = +today.slice(0, 4);
  const key = (y: number) => `${y}-${pad(mon + 1)}-${pad(+m[1])}`;
  if (Date.parse(key(year)) - Date.parse(today) > 61 * 86_400_000) year--;
  return parseDate(key(year), today) ?? "";
}

/** "2026-12-08" → "8 Dec 2026"; text kept as written. */
export const dateLabel = (key: string) => (key.startsWith("~") ? key.slice(1) : showDate(key));

/** Where a job card is kept: by SKU, and by order date when the card is for one date. */
export const jobCardKey = (sku: string, dateKey = "") => (dateKey ? `${skuKey(sku)}@${norm(dateKey).slice(0, 60)}` : skuKey(sku));

/**
 * Every data row naming an SKU, with its order date (part rows take the date of the SKU's row
 * above; rows with none take `fallback`, the date in the tab's name).
 */
function datedRows(rows: string[][], hi: number, c: Cols, fallback = "") {
  const today = todayIso();
  const out: { r: string[]; i: number; own: string; date: string }[] = [];
  let prevKey = "";
  let prevInnov = "";
  let prevDate = "";
  rows.forEach((r, i) => {
    if (i <= hi) return;
    const sku = cell(r, c.sku);
    const innov = cell(r, c.innov);
    const own = sku || innov;
    if (!own) return;
    const key = skuKey(own);
    const sameSku = key === prevKey || (!sku && !!innov && innov === prevInnov);
    if (!sameSku) prevDate = "";
    const d = c.orderDate >= 0 ? dateKeyOf(cell(r, c.orderDate), today) : "";
    if (d) prevDate = d;
    prevKey = key;
    prevInnov = innov;
    out.push({ r, i, own, date: prevDate || fallback });
  });
  return out;
}

export type JobCardDates = {
  /** Newest first. */
  dates: { key: string; label: string; skus: number }[];
  /** Date key → the SKUs (skuKey) with lines on that date. */
  skusOn: Record<string, string[]>;
};

/** The order dates in a batch tab, for choosing a job card by date. Empty when the tab has no order date column. */
export async function jobCardDates(ref: BatchRef): Promise<JobCardDates> {
  const empty: JobCardDates = { dates: [], skusOn: {} };
  const rows = await fetchTabRows(ref.source.spreadsheetId, ref.gid).catch(() => null);
  if (!rows) return empty;
  const hi = batchHeaderRow(rows);
  if (hi < 0) return empty;
  const c = findColumns(rows[hi].map(norm));
  const fallback = tabDateKey(ref.name, todayIso());
  if (c.orderDate < 0 && !fallback) return empty;
  const on = new Map<string, Set<string>>();
  for (const { own, date } of datedRows(rows, hi, c, fallback)) {
    if (!date) continue;
    let set = on.get(date);
    if (!set) on.set(date, (set = new Set()));
    set.add(skuKey(own));
  }
  const keys = [...on.keys()].sort((a, b) => (a.startsWith("~") === b.startsWith("~") ? b.localeCompare(a) : a.startsWith("~") ? 1 : -1));
  return {
    dates: keys.map((key) => ({ key, label: dateLabel(key), skus: on.get(key)!.size })),
    skusOn: Object.fromEntries(keys.map((key) => [key, [...on.get(key)!]])),
  };
}

export async function loadJobCard(ref: BatchRef, code: string, dateKey = ""): Promise<{ ok: true; data: JobCardData } | { ok: false; error: string }> {
  let rows: string[][];
  try {
    rows = await fetchTabRows(ref.source.spreadsheetId, ref.gid);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  const hi = batchHeaderRow(rows);
  if (hi < 0) return { ok: false, error: "Could not find the header row (ORDER, DYE NO, WAX - INJECTING or TOTAL INJECTING) in this tab." };
  const H = rows[hi].map(norm);
  const c = findColumns(H);
  const weightCols = H.map((_, i) => i).filter((i) => i !== c.dye && i < c.details && isWeightHeader(H[i]));
  const label = (i: number) => (rows[hi][i] ?? "").replace(/\s+/g, " ").trim();

  const K = skuKey(code);
  const skus = new Set([K]);
  const innovs = new Set([K]);
  // Each row's place among the rows naming the same SKU in this tab: its part picture.
  const seen = new Map<string, number>();
  let picked: { r: string[]; i: number; photoKey: string; n: number; date: string }[] = [];
  for (const { r, i, own, date } of datedRows(rows, hi, c, tabDateKey(ref.name, todayIso()))) {
    const sku = cell(r, c.sku);
    const innov = cell(r, c.innov);
    const photoKey = skuKey(own);
    const n = seen.get(photoKey) ?? 0;
    seen.set(photoKey, n + 1);
    const mine = (sku && skus.has(skuKey(sku))) || (innov && innovs.has(skuKey(innov)) && (!sku || skuKey(innov) === K));
    if (!mine) continue;
    if (sku) skus.add(skuKey(sku));
    if (innov) innovs.add(skuKey(innov));
    picked.push({ r, i, photoKey, n, date });
  }
  if (!picked.length) return { ok: false, error: `${code} isn't in ${ref.name}.` };
  if (dateKey) {
    picked = picked.filter((p) => p.date === dateKey);
    if (!picked.length) return { ok: false, error: `${code} has no order dated ${dateLabel(dateKey)} in ${ref.name}. Choose another date, or All dates.` };
  }

  const idx = await readPhotoIndex().catch(() => null);
  const first = picked[0].r;
  const skuPhoto = (photoKey: string) => idx?.skus[photoKey]?.url || idx?.samples[photoKey]?.url || "";
  const firstSku = skuKey(cell(first, c.sku) || cell(first, c.innov));
  const mainPhoto = skuPhoto(firstSku) || skuPhoto(K);
  /**
   * A part line's picture: its own row's picture in this tab; else (the sheet puts one picture
   * on an SKU's first row) the SKU's picture, so every line shows what it belongs to.
   */
  const partPhoto = (photoKey: string, n: number) => {
    const own = idx?.parts[partsKey(photoKey, ref.name)]?.urls[n];
    const firstTab = idx?.parts[photoKey];
    return own || (firstTab && norm(firstTab.tab) === norm(ref.name) ? firstTab.urls[n] : "") || skuPhoto(photoKey) || mainPhoto || undefined;
  };
  const lines: JobCardLine[] = picked.map(({ r, i, photoKey, n }, k) => ({
    n: k + 1,
    rowNum: i + 1,
    part: cell(r, c.part),
    perPc: cell(r, c.perPc),
    order: toNumber(cell(r, c.order)),
    waxQty: cell(r, c.waxQty) || cell(r, c.waxQty2),
    castWt: cell(r, c.castWt),
    castQty: cell(r, c.castQty),
    date: cell(r, c.lineDate),
    stone: cell(r, c.stone),
    shape: cell(r, c.shape),
    size: cell(r, c.size),
    stoneQty: cell(r, c.stoneQty),
    weights: weightCols.flatMap((col) => {
      const v = toNumber(cell(r, col));
      return v ? [{ label: label(col), value: v }] : [];
    }),
    photo: partPhoto(photoKey, n),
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

  /** A weight column summed over the card's lines; null when there is no such column or nothing in it. */
  const total = (...cols: number[]) => {
    const vals = cols.filter((col) => col >= 0).flatMap((col) => picked.map((p) => toNumber(cell(p.r, col))).filter((v): v is number => v !== null));
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const firstOf = (col: number) => (col >= 0 ? (picked.map((p) => cell(p.r, col)).find(Boolean) ?? "") : null);
  const orderDates = [...new Set(picked.map((p) => p.date).filter(Boolean))];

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
      orderDate: orderDates.map(dateLabel).join(", "),
      pieces: Math.max(0, ...lines.map((l) => l.order ?? 0)),
      silverWt: total(c.silverWt),
      findingWt: total(c.findingWt),
      componentsWt: c.componentsWt >= 0 ? total(c.componentsWt) : total(c.stoneWt, c.enamelWt),
      invNo: c.invNo >= 0 ? [...new Set(picked.map((p) => cell(p.r, c.invNo)).filter(Boolean))].join(", ") : null,
      deliveryDate: firstOf(c.delivery),
      issueDate: firstOf(c.issue),
      photo: mainPhoto || idx?.skus[keyOf]?.url || idx?.samples[keyOf]?.url || lines.find((l) => l.photo)?.photo,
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
const FIELDS = ["designName", "stamp", "reference", "size", "date", "deliveryDate", "issueDate", "grossWt", "beadsWt", "lessWt", "otherWt", "otherPc", "waxWt", "labPerGm", "wastagePct", "metalRate"] as const;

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
