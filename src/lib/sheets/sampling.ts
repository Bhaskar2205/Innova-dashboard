import { toNumber } from "../csv";

/**
 * The sampling sheet ("INNOV CREATON SAMPLING SHEET").
 *
 * - The tracker tab (INNOV SAMPLING) has one row per sample design: SKU, brand,
 *   product, stones, plating, then one column per making step (CAD … ENAMEL),
 *   then DELIVERY and DATE OF DELIVERY.
 * - STONE Summary lists the stones needed, by shape and size.
 * - STONE DETAILS lists the stones per sample; the SKU is written once per block.
 * - Other tabs are shown as plain tables.
 */

export type StageState = "done" | "doing" | "todo" | "skip" | "cancel";
export type SampleStage = { name: string; state: StageState; note: string };
export type SampleState = "in-progress" | "ready" | "delivered" | "cancelled" | "ignored" | "hidden";

export type Sample = {
  key: string;
  /** The sample's row in the sheet (1 = the sheet's first row). */
  row: number;
  sku: string;
  vendorSku: string;
  addedOn: string | null;
  collection: string;
  brand: string;
  product: string;
  metal: string;
  size: string;
  designer: string;
  sheetStatus: string;
  stones: string[];
  enamel: string;
  plating: string;
  weight: string;
  updates: string;
  stages: SampleStage[];
  done: number;
  total: number;
  waitingFor: SampleStage | null;
  state: SampleState;
  urgent: boolean;
  deliveredOn: string | null;
  /** The DELIVERY cell as written (DELIVERED, CANCEL, HIDE …), or empty. */
  delivery: string;
};

/** Where things are in the tracker tab (0 = column A; -1 = the tab has no such column). */
export type TrackerColumns = {
  sku: number;
  delivery: number;
  deliveredOn: number;
  updates: number;
  /** One per step, in the order of stageNames. */
  stages: number[];
  /** Columns in the header row. */
  width: number;
};

export type TrackerData = {
  stageNames: string[];
  samples: Sample[];
  cols: TrackerColumns;
};

export type StoneNeed = { shape: string; size: string; qty: number };
export type SampleStones = { sku: string; brand: string; product: string; order: number | null; stones: { name: string; shape: string; size: string; qty: number }[] };
export type PlainTable = { header: string[]; rows: string[][]; more: number };

export type SamplingTab =
  | { kind: "tracker"; data: TrackerData }
  | { kind: "stone-summary"; data: StoneNeed[] }
  | { kind: "stone-details"; data: SampleStones[] }
  | { kind: "table"; data: PlainTable };

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const EMPTY = new Set(["", "NA", "N/A", "-", "NNA", "0"]);

/** "FABINDIA" -> "Fabindia", "PENDANT SET" -> "Pendant set"; short codes stay upper case. */
export function nice(s: string) {
  const t = clean(s);
  if (!t) return "";
  if (t.length <= 3 && t === t.toUpperCase()) return t;
  if (t !== t.toUpperCase()) return t;
  return t.charAt(0) + t.slice(1).toLowerCase();
}

const PRODUCT_ALIASES: Record<string, string> = { EARRINGS: "EARRING", RINGS: "RING", PENDANTS: "PENDANT", BRACELETS: "BRACELET", NECKLACES: "NECKLACE", ANKLETS: "ANKLET" };

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "9-December", "15-Oct-2026", "21-09-2026" -> ISO date. Without a year, the latest one not after today. */
export function sheetDate(value: string, todayIso: string): string | null {
  const v = clean(value);
  if (!v) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  let m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})$/.exec(v);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const mo = Number(m[2]);
    const d = Number(m[1]);
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)?[-/. ]+([A-Za-z]{3,})\.?(?:[-/., ]+(\d{2,4}))?$/.exec(v) ?? null;
  let d: number, mon: number, year: number | null;
  if (m) {
    d = Number(m[1]);
    mon = MONTHS.indexOf(m[2].slice(0, 3).toUpperCase());
    year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null;
  } else {
    const m2 = /^([A-Za-z]{3,})\.?[-/. ]+(\d{1,2})(?:[-/., ]+(\d{2,4}))?$/.exec(v);
    if (!m2) return null;
    d = Number(m2[2]);
    mon = MONTHS.indexOf(m2[1].slice(0, 3).toUpperCase());
    year = m2[3] ? (m2[3].length === 2 ? 2000 + Number(m2[3]) : Number(m2[3])) : null;
  }
  if (mon < 0 || d < 1 || d > 31) return null;
  if (year === null) {
    const [ty, tm, td] = todayIso.split("-").map(Number);
    year = mon + 1 > tm || (mon + 1 === tm && d > td) ? ty - 1 : ty;
  }
  return `${year}-${pad(mon + 1)}-${pad(d)}`;
}

function findHeader(rows: string[][], want: (h: string[]) => boolean) {
  return rows.findIndex((r, i) => i < 15 && want(r.map(norm)));
}

function stageState(raw: string): { state: StageState; note: string } {
  const v = norm(raw);
  if (!v) return { state: "todo", note: "" };
  if (v === "NA" || v === "N/A" || v === "NNA" || v === "-") return { state: "skip", note: "" };
  if (v.startsWith("CANCEL")) return { state: "cancel", note: "" };
  if (v.includes("READY") || v === "DONE" || v === "OK" || v === "SENT" || toNumber(v) !== null) return { state: "done", note: "" };
  // A name (designer or vendor) means the step is being worked on.
  return { state: "doing", note: nice(raw) };
}

export function parseTracker(rows: string[][], todayIso: string): TrackerData {
  const hi = findHeader(rows, (h) => h.includes("SKU") && h.includes("DELIVERY"));
  if (hi < 0) throw new Error("Could not find the header row (SKU … DELIVERY) in the sampling tab.");
  const H = rows[hi].map(norm);
  const col = (name: string, from = 0) => H.indexOf(name, from);
  const cDelivery = col("DELIVERY");
  const cUpdates = H.findIndex((h) => h.startsWith("UPDATES"));
  const cWeight = col("WEIGHT");
  const stageStart = (cUpdates >= 0 ? cUpdates : cWeight) + 1;
  const stageCols: number[] = [];
  for (let i = stageStart; i > 0 && i < cDelivery; i++) if (H[i]) stageCols.push(i);
  const stageNames = stageCols.map((i) => nice(H[i]));

  const c = {
    sno: H.findIndex((h) => h.startsWith("S. NO") || h === "S.NO" || h === "SR"),
    sku: col("SKU"),
    vendorSku: H.findIndex((h) => h.startsWith("VENDOR SKU")),
    date: col("DATE"),
    collection: col("COLLECTION"),
    brand: col("BRAND"),
    product: col("PRODUCT"),
    metal: col("METAL"),
    size: col("SIZE"),
    designer: col("CAD DESIGNER"),
    status: col("STATUS"),
    stone1: col("STONE 1"),
    stone2: col("STONE 2"),
    pearl: col("PEARL"),
    enamel: col("ENAMEL"),
    plating: col("PLATING TYPE"),
    weight: cWeight,
    delivered: H.findIndex((h, i) => i > cDelivery && h.startsWith("DATE OF DELIVERY")),
  };
  const cell = (r: string[], i: number) => (i >= 0 ? clean(r[i]) : "");

  const samples: Sample[] = [];
  for (let ri = hi + 1; ri < rows.length; ri++) {
    const r = rows[ri];
    const sku = cell(r, c.sku);
    const brand = cell(r, c.brand);
    const product = cell(r, c.product);
    if (!sku && !brand && !product) continue;

    const stages: SampleStage[] = stageCols.map((ci, k) => ({ name: stageNames[k], ...stageState(r[ci] ?? "") }));
    const counted = stages.filter((s) => s.state !== "skip");
    const done = counted.filter((s) => s.state === "done").length;
    const waitingFor = stages.find((s) => s.state === "todo" || s.state === "doing") ?? null;
    const status = cell(r, c.status);
    const delivery = norm(r[cDelivery]);

    let state: SampleState;
    if (delivery.startsWith("DELIVER")) state = "delivered";
    else if (delivery.startsWith("CANCEL") || stages.some((s) => s.state === "cancel")) state = "cancelled";
    else if (delivery.startsWith("IGNORE")) state = "ignored";
    else if (delivery.startsWith("HIDE")) state = "hidden";
    else if ((done > 0 && !waitingFor) || /^READY/.test(norm(status))) state = "ready";
    else state = "in-progress";

    const productKey = norm(product);
    samples.push({
      key: sku || `row-${ri + 1}`,
      row: ri + 1,
      sku,
      vendorSku: cell(r, c.vendorSku),
      addedOn: sheetDate(cell(r, c.date), todayIso),
      collection: nice(cell(r, c.collection)),
      brand: nice(brand) || "No brand",
      product: nice(PRODUCT_ALIASES[productKey] ?? productKey) || "–",
      metal: EMPTY.has(norm(r[c.metal])) ? "" : nice(cell(r, c.metal)),
      size: cell(r, c.size),
      designer: EMPTY.has(norm(r[c.designer])) || norm(r[c.designer]) === "READY" ? "" : nice(cell(r, c.designer)),
      sheetStatus: status,
      stones: [c.stone1, c.stone2, c.pearl].map((i) => cell(r, i)).filter((v) => v && !EMPTY.has(norm(v))),
      enamel: EMPTY.has(norm(r[c.enamel])) ? "" : cell(r, c.enamel),
      plating: EMPTY.has(norm(r[c.plating])) ? "" : nice(cell(r, c.plating)),
      weight: cell(r, c.weight),
      updates: EMPTY.has(norm(r[cUpdates])) || norm(r[cUpdates]) === "OK" ? "" : cell(r, cUpdates),
      stages,
      done,
      total: counted.length,
      waitingFor: state === "in-progress" ? waitingFor : null,
      state,
      urgent: norm(status).includes("URGENT"),
      deliveredOn: state === "delivered" ? sheetDate(cell(r, c.delivered), todayIso) : null,
      delivery: cell(r, cDelivery),
    });
  }
  return {
    stageNames,
    samples,
    cols: { sku: c.sku, delivery: cDelivery, deliveredOn: c.delivered, updates: cUpdates, stages: stageCols, width: H.length },
  };
}

export function parseStoneSummary(rows: string[][]): StoneNeed[] {
  const hi = findHeader(rows, (h) => h.includes("SHAPE") && h.includes("SIZE") && h.some((x) => x.includes("QTY")));
  if (hi < 0) return [];
  const H = rows[hi].map(norm);
  const cShape = H.indexOf("SHAPE");
  const cSize = H.indexOf("SIZE");
  const cQty = H.findIndex((h) => h.includes("QTY"));
  const out: StoneNeed[] = [];
  for (const r of rows.slice(hi + 1)) {
    const shape = nice(clean(r[cShape]));
    const qty = toNumber(r[cQty]);
    if (!shape || qty === null) continue;
    out.push({ shape, size: clean(r[cSize]).replace(/\s*[xX]\s*/, " × "), qty });
  }
  return out;
}

export function parseStoneDetails(rows: string[][]): SampleStones[] {
  const hi = findHeader(rows, (h) => h.includes("SKU") && h.includes("SHAPE") && h.some((x) => x === "QTY"));
  if (hi < 0) return [];
  const H = rows[hi].map(norm);
  const c = {
    sku: H.indexOf("SKU"),
    brand: H.indexOf("BRAND"),
    product: H.indexOf("PRODUCT"),
    order: H.indexOf("ORDER"),
    name: H.findIndex((h) => h.startsWith("STONE")),
    shape: H.indexOf("SHAPE"),
    size: H.indexOf("SIZE"),
    qty: H.indexOf("QTY"),
  };
  const cell = (r: string[], i: number) => (i >= 0 ? clean(r[i]) : "");
  const out: SampleStones[] = [];
  let cur: SampleStones | null = null;
  for (const r of rows.slice(hi + 1)) {
    const sku = cell(r, c.sku);
    if (sku) {
      cur = { sku, brand: nice(cell(r, c.brand)), product: nice(cell(r, c.product)), order: toNumber(r[c.order]), stones: [] };
      out.push(cur);
    }
    const qty = toNumber(r[c.qty]);
    const shape = cell(r, c.shape);
    if (!cur || (!shape && !cell(r, c.name)) || qty === null) continue;
    cur.stones.push({ name: cell(r, c.name), shape: nice(shape.toUpperCase()), size: cell(r, c.size).replace(/\s*[xX]\s*/, " × "), qty });
  }
  return out.filter((s) => s.stones.length);
}

export function parsePlainTable(rows: string[][], limit = 400): PlainTable {
  const hi = Math.max(0, rows.findIndex((r, i) => i < 10 && r.filter((x) => clean(x)).length >= 2));
  const body = rows.slice(hi + 1).filter((r) => r.some((x) => clean(x)));
  const width = Math.max(0, ...rows.map((r) => r.length));
  const keep: number[] = [];
  // Columns with nothing under them (such as IMAGE, whose pictures don't come through) are left out.
  for (let i = 0; i < width; i++) if (body.some((r) => clean(r[i]))) keep.push(i);
  return {
    header: keep.map((i) => clean(rows[hi]?.[i])),
    rows: body.slice(0, limit).map((r) => keep.map((i) => clean(r[i]))),
    more: Math.max(0, body.length - limit),
  };
}

/** Decide what a tab holds from its header row. */
export function parseSamplingTab(rows: string[][], todayIso: string): SamplingTab {
  const head = rows.slice(0, 15).map((r) => r.map(norm));
  const has = (pred: (h: string[]) => boolean) => head.some(pred);
  if (has((h) => h.includes("SKU") && h.includes("DELIVERY") && h.includes("BRAND"))) return { kind: "tracker", data: parseTracker(rows, todayIso) };
  if (has((h) => h.includes("SKU") && h.includes("SHAPE") && h.includes("QTY"))) return { kind: "stone-details", data: parseStoneDetails(rows) };
  if (has((h) => h.includes("SHAPE") && h.includes("SIZE") && h.some((x) => x.includes("QTY")))) return { kind: "stone-summary", data: parseStoneSummary(rows) };
  return { kind: "table", data: parsePlainTable(rows) };
}

/* ---------- Summaries ---------- */

export function summarise(t: TrackerData, todayIso: string) {
  const by = (s: SampleState) => t.samples.filter((x) => x.state === s);
  const inProgress = by("in-progress");
  const ready = by("ready");
  const delivered = by("delivered");

  const waiting = t.stageNames.map((name) => ({ name, count: inProgress.filter((s) => s.waitingFor?.name === name).length }));
  const notStarted = inProgress.filter((s) => !s.waitingFor).length;

  const brands = new Map<string, { brand: string; inProgress: number; ready: number; delivered: number; total: number }>();
  for (const s of t.samples) {
    const b = brands.get(s.brand) ?? { brand: s.brand, inProgress: 0, ready: 0, delivered: 0, total: 0 };
    b.total++;
    if (s.state === "in-progress") b.inProgress++;
    if (s.state === "ready") b.ready++;
    if (s.state === "delivered") b.delivered++;
    brands.set(s.brand, b);
  }

  // Delivered per month: from the first month with a delivery (at most 12 months back) to this one.
  const [ty, tm] = todayIso.split("-").map(Number);
  const thisKey = ty * 12 + (tm - 1);
  const firstKey = Math.min(
    thisKey - 2,
    ...delivered.filter((s) => s.deliveredOn).map((s) => Number(s.deliveredOn!.slice(0, 4)) * 12 + Number(s.deliveredOn!.slice(5, 7)) - 1),
  );
  const span = Math.min(12, thisKey - Math.max(firstKey, thisKey - 11) + 1);
  const months = Array.from({ length: span }, (_, k) => {
    const key = thisKey - (span - 1 - k);
    return `${Math.floor(key / 12)}-${String((key % 12) + 1).padStart(2, "0")}`;
  });
  const perMonth = months.map((m) => ({ month: m, count: delivered.filter((s) => s.deliveredOn?.startsWith(m)).length }));
  const thisMonth = perMonth.at(-1)?.count ?? 0;
  const undated = delivered.filter((s) => !s.deliveredOn).length;

  return {
    total: t.samples.length,
    inProgress: inProgress.length,
    ready: ready.length,
    delivered: delivered.length,
    urgent: [...inProgress, ...ready].filter((s) => s.urgent).length,
    closed: by("cancelled").length + by("ignored").length + by("hidden").length,
    waiting,
    notStarted,
    brands: [...brands.values()].sort((a, b) => b.inProgress + b.ready - (a.inProgress + a.ready) || b.total - a.total),
    perMonth,
    thisMonth,
    undated,
  };
}
export type SamplingSummary = ReturnType<typeof summarise>;
