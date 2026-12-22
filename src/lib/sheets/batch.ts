import { toNumber } from "../csv";

/**
 * Parser for an order-batch tab (Silver and Brass sheets).
 * Tabs come in two layouts (header on row 4 with BRAND SKU..., or on row 6 with SKU...),
 * so every column is found by its header name, never by position.
 */

export const BATCH_STEPS = [
  "Wax injection",
  "Tree cleaning",
  "Casting",
  "Handover 1",
  "Filing",
  "Polishing",
  "Plating",
  "Stone setting",
  "QC",
  "Handover 2",
  "Barcode",
  "Packaging",
  "Shipped",
] as const;

export type BatchSku = {
  key: string;
  sku: string;
  innovSku: string;
  collection: string;
  product: string;
  metal: string;
  dye: string;
  parts: number;
  pieces: number;
  /** index into BATCH_STEPS, -1 = not started */
  furthest: number;
  lastEntry: string;
  done: boolean[];
  castWt: number;
  shippedWt: number;
  shippedQty: number;
  /**
   * The SKU's own weight columns from the tab (TOTAL SKU WT, STONE WT., ENAMEL WT,
   * TOTAL SILVER WT, …), named as the sheet names them, in the sheet's order. Each is the
   * sum over the SKU's ordered lines; columns left empty for this SKU are left out.
   */
  attrWeights: { label: string; value: number }[];
};

/** Metal now at one step: the casting weight of the SKUs whose furthest step it is. */
export type StepMetal = {
  name: string;
  skus: number;
  pieces: number;
  /** Grams: casting weight of these SKUs (shipped weight for the last step). */
  weight: number;
  /** SKUs at this step with no casting weight entered, so not in `weight`. */
  noWeight: number;
};

export type Finding = { name: string; qty: number | null; weight: number | null };

export type BatchData = {
  steps: { name: string; tracked: boolean; skusReached: number; piecesReached: number; skusHere: number }[];
  skus: BatchSku[];
  lines: number;
  pieces: number;
  notStarted: number;
  shippedSkus: number;
  refErrors: number;
  excludedOtherMetal: number;
  weights: { cast: number; shipped: number; runner: number; dust: number; loss: number };
  /** The tab's column each weight was read from, or null when the tab has no such column. */
  weightColumns: { cast: string | null; shipped: string | null; runner: string | null; dust: string | null; loss: string | null };
  findings: Finding[];
  /** Metal at each of the 13 steps right now (see StepMetal). */
  metalAt: StepMetal[];
  /** SKUs marked BRASS in a silver tab: counted as ordered, but not in the silver weights. */
  metalAtLeftOut: number;
};

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const EMPTY = new Set(["", "0", "-", "--", "FALSE", "N/A", "NA"]);
/** A real entry at a step: not blank, not a sheet error, and not a formula's 0 / 0.00. */
const isEntry = (v: string | undefined) => {
  const t = (v ?? "").trim();
  return !EMPTY.has(t.toUpperCase()) && !t.startsWith("#") && toNumber(t) !== 0;
};

/**
 * The header row: one of the first 15 rows naming ORDER, a WAX or INJECTING step and DYE NO.
 * Some tabs keep an older header row above the real one (SH 30 NOV has SKU… on row 4 and
 * BRAND SKU… on row 5), so the last such row counts: it sits right above the data.
 */
export function batchHeaderRow(rows: string[][]) {
  let hi = -1;
  rows.slice(0, 15).forEach((r, i) => {
    const has = (pred: (h: string) => boolean) => r.some((c) => pred(norm(c)));
    if (has((h) => h === "ORDER") && has((h) => h.includes("WAX") || h.includes("INJECT")) && has((h) => h.includes("DYE"))) hi = i;
  });
  return hi;
}

/**
 * Where the production steps start. Older tabs name the first step "WAX - INJECTING"; newer
 * ones (SH 7TH JULY) call it "TOTAL INJECTING". When neither is there, the steps still come
 * after ORDER, so ORDER is the anchor. Returns the wax step's column (-1 when none) and the anchor.
 */
export function stepStart(H: string[]) {
  const order = H.indexOf("ORDER");
  const from = Math.max(order, 0);
  let wax = H.findIndex((h, i) => i >= from && (h.startsWith("WAX - INJECT") || h.startsWith("WAX INJECT") || h === "WAX-INJECTING"));
  if (wax < 0) wax = H.findIndex((h, i) => i >= from && h.includes("INJECT") && !h.includes("QTY"));
  return { wax, anchor: wax >= 0 ? wax : order };
}

const WT = /\b(WT|WEIGHT|WGT|GM|GMS|GRAM|GRAMS|G)\b/;
const QTY = /\b(QTY|PCS|PIECES|QUANTITY|NOS)\b/;
const PCT = /%|PERCENT|PER CENT/;

/** A number of grams (or pieces) as typed: "12.5", "12.5 g", "12.5gm", "1,204.30 GMS". */
function grams(v: string): number {
  return toNumber(v.replace(/\s*(g|gm|gms|gram|grams|gr|pcs|pc|nos)\.?\s*$/i, "")) ?? 0;
}

/**
 * Each column's heading, made plain for matching (upper case, punctuation as spaces).
 * Where a heading is merged over two or more columns, the sheet names only the first
 * cell; the others get that name plus the unit written under them (CASTING | "" over
 * QTY | WT reads CASTING QTY, CASTING WT).
 */
function columnLabels(rows: string[][], hi: number): string[] {
  const plain = (c: string | undefined) => norm(c).replace(/[^A-Z0-9%]+/g, " ").trim();
  const under = (rows[hi + 1] ?? []).map(plain);
  const isUnit = (u: string) => /^(WT|WEIGHT|WGT|GM|GMS|GRAM|GRAMS|QTY|PCS|PIECES)$/.test(u);
  let group = "";
  return rows[hi].map(plain).map((h, i) => {
    const u = under[i] ?? "";
    if (h) {
      group = h;
      return isUnit(u) && !h.includes(u) ? `${h} ${u}` : h;
    }
    return group && isUnit(u) ? `${group} ${u}` : "";
  });
}

/** A weight column of the SKU's own details (before ORDER): its header names WT or WEIGHT, not QTY. */
export const isWeightHeader = (h: string) => /\bWT\b|WEIGHT/.test(h) && !h.includes("QTY");

export function parseBatch(rows: string[][], opts: { metalFilter?: string } = {}): BatchData {
  const hi = batchHeaderRow(rows);
  if (hi < 0) throw new Error("Could not find the header row (ORDER, DYE NO, WAX - INJECTING or TOTAL INJECTING) in this tab.");
  const H = rows[hi].map(norm);
  const find = (pred: (h: string) => boolean, from = 0) => H.findIndex((h, i) => i >= from && pred(h));
  const { wax, anchor } = stepStart(H);

  const col = {
    sku: find((h) => h === "BRAND SKU" || h === "SKU"),
    innovSku: find((h) => h.startsWith("INNOV CREAT")),
    collection: find((h) => h === "COLLECTION"),
    product: find((h) => h === "PRODUCT"),
    metal: find((h) => h === "METAL"),
    dye: find((h) => h === "DYE NO"),
    order: find((h) => h === "ORDER"),
  };
  const after = (pred: (h: string) => boolean) => (anchor >= 0 ? find(pred, anchor) : -1);

  const castingHdr = after((h) => h === "CASTING");
  const castQty = after((h) => h === "CASTING QTY") >= 0 ? after((h) => h === "CASTING QTY") : castingHdr >= 0 ? find((h) => h === "QTY", castingHdr) : -1;
  /*
   * Weight columns are spelled many ways (CASTING WT., CAST WEIGHT (GM), SHIPPED WEIGHT,
   * DISPATCH WT, LOSS GMS...), and some tabs put a merged heading (CASTING) over a second
   * row of QTY | WT. The usual spelling is looked for first, then a looser match (see looseCol).
   */
  const L = columnLabels(rows, hi);
  const loose = (re: RegExp, also?: RegExp) => (anchor >= 0 ? L.findIndex((h, i) => i >= anchor && re.test(h) && (!also || also.test(h)) && !PCT.test(h)) : -1);
  const pick = (...cols: number[]) => cols.find((c) => c >= 0) ?? -1;
  const castWt = pick(
    after((h) => h === "CASTING WEIGHT"),
    castingHdr >= 0 ? find((h) => h === "WEIGHT", castingHdr) : -1,
    loose(/\bCAST(ING)?\b/, WT),
  );
  const castDate = after((h) => h === "DATE");
  const shippedWt = pick(after((h) => h === "SHIPPED WT" || h === "SHIPPED GM"), loose(/SHIP|DISPATCH/, WT));
  const shippedQty = pick(after((h) => h === "SHIPPED QTY" || h === "SHIPPED PCS"), loose(/SHIP|DISPATCH/, QTY));

  const stepCols: number[][] = [
    [wax],
    [after((h) => h.includes("CLEANING")), after((h) => h.includes("TREE"))],
    [castQty, castWt, castingHdr, castDate],
    [after((h) => h.includes("HANDOVER 1") || h === "H1")],
    [after((h) => h.includes("FILLING") || h.includes("FILING"))],
    [after((h) => h === "POLISHING")],
    [after((h) => h === "PLATING")],
    [after((h) => h === "STONE")],
    [after((h) => h === "QC")],
    [after((h) => h.startsWith("HANDOVER 2") || h === "H2")],
    [after((h) => h === "BARCODE")],
    [after((h) => h === "PACKAGING")],
    [shippedQty, shippedWt],
  ].map((cols) => cols.filter((c) => c >= 0));

  // The SKU's own weights: weight columns before ORDER (casting and shipped weights come later).
  const attrCols = H.map((h, i) => i).filter((i) => i !== col.dye && i < (col.order >= 0 ? col.order : wax >= 0 ? wax : H.length) && isWeightHeader(H[i]));
  const attrLabel = (i: number) => (rows[hi][i] ?? "").replace(/\s+/g, " ").trim();

  const runner = pick(after((h) => h === "RUNNER"), loose(/RUNNER/));
  const dust = pick(after((h) => h === "DUST"), loose(/\bDUST\b/));
  const loss = pick(after((h) => h === "LOSS"), loose(/^LOSS\b/), loose(/\bLOSS\b/));
  const shown = (i: number) => (i >= 0 ? L[i] : null);
  const weightColumns = { cast: shown(castWt), shipped: shown(shippedWt), runner: shown(runner), dust: shown(dust), loss: shown(loss) };
  // Newer tabs add summary columns after LOSS (CASTING PENDING, TOTAL METAL WT. RECEIVED,
  // METAL LOSS, LOSS %): they are not findings, so the findings start after the last of them.
  const stepsEnd = Math.max(
    loss,
    shippedQty,
    shippedWt,
    dust,
    after((h) => h.startsWith("CASTING PENDING")),
    after((h) => h.startsWith("TOTAL METAL WT") || h.startsWith("TOTAL METAL WEIGHT")),
    after((h) => h === "METAL LOSS"),
    after((h) => h.startsWith("LOSS %") || h === "LOSS%"),
  );

  const skus = new Map<string, BatchSku>();
  let lines = 0;
  let refErrors = 0;
  let excludedOtherMetal = 0;
  let prevKey = "";
  let prevMetal = "";
  let prevInnov = "";
  const weights = { cast: 0, shipped: 0, runner: 0, dust: 0, loss: 0 };
  const cell = (r: string[], c: number) => (c >= 0 ? (r[c] ?? "").trim() : "");

  for (const r of rows.slice(hi + 1)) {
    const orderRaw = cell(r, col.order);
    const sku = cell(r, col.sku);
    const innovSku = cell(r, col.innovSku);
    const dye = cell(r, col.dye);
    // A part line often leaves BRAND SKU empty but repeats the INNOV CREATON SKU: it stays with the SKU above.
    const ownKey = sku || (innovSku && innovSku === prevInnov && prevKey ? prevKey : innovSku);
    const key = ownKey || (dye && !prevKey ? `dye:${dye}` : prevKey);
    if (!key) continue;
    const metalCell = norm(cell(r, col.metal));
    const metal = metalCell || (key === prevKey ? prevMetal : "");
    prevKey = key;
    prevMetal = metal;
    prevInnov = innovSku;

    if (orderRaw.startsWith("#")) {
      refErrors++;
      continue;
    }
    const order = toNumber(orderRaw);
    if (!order || order <= 0) continue;
    if (opts.metalFilter && col.metal >= 0 && metal !== opts.metalFilter) {
      excludedOtherMetal++;
      continue;
    }
    lines++;

    let s = skus.get(key);
    if (!s) {
      s = {
        key,
        sku: sku || innovSku || dye,
        innovSku,
        collection: cell(r, col.collection),
        product: cell(r, col.product),
        metal,
        dye,
        parts: 0,
        pieces: 0,
        furthest: -1,
        lastEntry: "",
        done: BATCH_STEPS.map(() => false),
        castWt: 0,
        shippedWt: 0,
        shippedQty: 0,
        attrWeights: [],
      };
      skus.set(key, s);
    }
    for (const c of attrCols) {
      const w = toNumber(cell(r, c));
      if (!w) continue;
      const label = attrLabel(c);
      const have = s.attrWeights.find((a) => a.label === label);
      if (have) have.value += w;
      else s.attrWeights.push({ label, value: w });
    }
    s.parts++;
    s.pieces = Math.max(s.pieces, order);
    if (!s.collection) s.collection = cell(r, col.collection);
    if (!s.product) s.product = cell(r, col.product);
    if (!s.dye) s.dye = dye;

    stepCols.forEach((cols, step) => {
      for (const c of cols) {
        const v = cell(r, c);
        if (isEntry(v)) {
          s.done[step] = true;
          if (step >= s.furthest) {
            s.furthest = step;
            s.lastEntry = v;
          }
          break;
        }
      }
    });

    const cw = grams(cell(r, castWt));
    const sw = grams(cell(r, shippedWt));
    s.castWt += cw;
    s.shippedWt += sw;
    s.shippedQty += grams(cell(r, shippedQty));
    weights.cast += cw;
    weights.shipped += sw;
    weights.runner += grams(cell(r, runner));
    weights.dust += grams(cell(r, dust));
    weights.loss += grams(cell(r, loss));
  }

  const list = [...skus.values()];
  const steps = BATCH_STEPS.map((name, i) => {
    const reached = list.filter((s) => s.furthest >= i);
    return {
      name,
      tracked: stepCols[i].length > 0,
      skusReached: reached.length,
      piecesReached: reached.reduce((a, s) => a + s.pieces, 0),
      skusHere: list.filter((s) => s.furthest === i).length,
    };
  });

  const last = BATCH_STEPS.length - 1;
  // A silver tab can hold a few brass lines (METAL says BRASS): their grams aren't silver.
  const otherMetal = (s: BatchSku) => !opts.metalFilter && s.metal.includes("BRASS");
  const metalAt: StepMetal[] = BATCH_STEPS.map((name, i) => {
    const here = list.filter((s) => s.furthest === i && !otherMetal(s));
    const wt = (s: BatchSku) => (i === last ? s.shippedWt || s.castWt : s.castWt);
    return {
      name,
      skus: here.length,
      pieces: here.reduce((a, s) => a + s.pieces, 0),
      weight: here.reduce((a, s) => a + wt(s), 0),
      noWeight: here.filter((s) => !wt(s)).length,
    };
  });

  return {
    steps,
    metalAt,
    metalAtLeftOut: list.filter(otherMetal).length,
    skus: list,
    lines,
    pieces: list.reduce((a, s) => a + s.pieces, 0),
    notStarted: list.filter((s) => s.furthest < 0).length,
    shippedSkus: list.filter((s) => s.furthest === BATCH_STEPS.length - 1).length,
    refErrors,
    excludedOtherMetal,
    weights,
    weightColumns,
    findings: parseFindings(rows, hi, H, stepsEnd),
  };
}

/**
 * Findings (locks, push backs, chains, balls...) needed, from the totals row at the top of the
 * tab. A tab with no totals row gets each column summed over its lines instead.
 */
function parseFindings(rows: string[][], hi: number, H: string[], lastStepCol: number): Finding[] {
  if (lastStepCol < 0) return [];
  const unitRow = (rows[hi + 1] ?? []).map(norm);
  const hasTotals = (r: string[]) => r.slice(lastStepCol + 1).some((c) => toNumber(c) !== null);
  let totals: (string | number)[] = rows.slice(0, hi).find(hasTotals) ?? [];
  if (!totals.length) {
    const sums: number[] = [];
    for (const r of rows.slice(hi + 1)) {
      for (let i = lastStepCol + 1; i < H.length; i++) {
        const n = toNumber(r[i]);
        if (n) sums[i] = (sums[i] ?? 0) + n;
      }
    }
    totals = sums;
  }
  const total = (i: number) => {
    const v = totals[i];
    return typeof v === "number" ? Math.round(v * 1000) / 1000 : toNumber(v);
  };
  const out: Finding[] = [];
  const isWt = (i: number) => (H[i].includes("WT") && !H[i].includes("QTY")) || unitRow[i] === "WT";
  for (let i = lastStepCol + 1; i < H.length; i++) {
    if (!H[i]) continue;
    const j = i + 1;
    const pairable = j < H.length && H[j] && (H[j] === H[i] || H[j].includes("QTY") || H[i].includes("WT"));
    let wCol = i;
    let qCol = -1;
    if (pairable) {
      qCol = j;
      if (isWt(j) && !isWt(i)) [wCol, qCol] = [j, i];
      i = j;
    }
    const name = (H[wCol].includes("WT") ? H[wCol] : H[qCol >= 0 ? qCol : wCol])
      .replace(/\s*\b(WT|QTY)\b\.?\s*$/i, "")
      .trim();
    const weight = total(wCol);
    const qty = qCol >= 0 ? total(qCol) : null;
    if (!weight && !qty) continue;
    out.push({ name: titleCase(name), qty, weight });
  }
  return out;
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Mm)\b/g, "mm");
}
