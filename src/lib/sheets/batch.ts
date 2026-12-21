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
const isEntry = (v: string | undefined) => {
  const t = (v ?? "").trim();
  return !EMPTY.has(t.toUpperCase()) && !t.startsWith("#");
};

/**
 * The header row: one of the first 15 rows naming ORDER, a WAX step and DYE NO. Some tabs
 * keep an older header row above the real one (SH 30 NOV has SKU… on row 4 and BRAND SKU…
 * on row 5), so the last such row counts: it sits right above the data.
 */
export function batchHeaderRow(rows: string[][]) {
  let hi = -1;
  rows.slice(0, 15).forEach((r, i) => {
    if (r.some((c) => norm(c) === "ORDER") && r.some((c) => norm(c).includes("WAX")) && r.some((c) => norm(c).includes("DYE"))) hi = i;
  });
  return hi;
}

/** A weight column of the SKU's own details (before ORDER): its header names WT or WEIGHT, not QTY. */
export const isWeightHeader = (h: string) => /\bWT\b|WEIGHT/.test(h) && !h.includes("QTY");

export function parseBatch(rows: string[][], opts: { metalFilter?: string } = {}): BatchData {
  const hi = batchHeaderRow(rows);
  if (hi < 0) throw new Error("Could not find the header row (ORDER, DYE NO, WAX - INJECTING) in this tab.");
  const H = rows[hi].map(norm);
  const find = (pred: (h: string) => boolean, from = 0) => H.findIndex((h, i) => i >= from && pred(h));

  const col = {
    sku: find((h) => h === "BRAND SKU" || h === "SKU"),
    innovSku: find((h) => h.startsWith("INNOV CREAT")),
    collection: find((h) => h === "COLLECTION"),
    product: find((h) => h === "PRODUCT"),
    metal: find((h) => h === "METAL"),
    dye: find((h) => h === "DYE NO"),
    order: find((h) => h === "ORDER"),
  };
  /*
   * The step and weight columns, right of ORDER. Tabs spell them many ways (WAX-INJECTION,
   * CASTING WT, CAST WEIGHT (GM), SHIPPED WEIGHT, LOSS GMS...), and some put a merged
   * heading (CASTING) over a second row of QTY | WT: so headers are matched loosely, and an
   * empty heading cell takes the heading to its left plus its own unit from the row below.
   */
  const L = columnLabels(rows, hi);
  const start = col.order >= 0 ? col.order + 1 : 0;
  const findL = (re: RegExp, not?: RegExp, from = start) => L.findIndex((h, i) => i >= from && re.test(h) && !(not && not.test(h)));
  const WT = /\b(WT|WEIGHT|WGT|WEIGHTS|GM|GMS|GRAM|GRAMS|G)\b/;
  const QTY = /\b(QTY|PCS|PIECES|QUANTITY|NOS)\b/;
  const PCT = /%|PERCENT|PER CENT/;

  const wax = findL(/\bWAX/);
  const castingHdr = findL(/^CAST(ING)?$/);
  const castLike = /\bCAST(ING)?\b/;
  let castQty = L.findIndex((h, i) => i >= start && castLike.test(h) && QTY.test(h));
  let castWt = L.findIndex((h, i) => i >= start && castLike.test(h) && WT.test(h) && !PCT.test(h));
  // CASTING | QTY | WEIGHT written side by side in one row: the unit columns right after it.
  if (castingHdr >= 0 && castQty < 0) castQty = [1, 2, 3].map((d) => castingHdr + d).find((i) => /^(QTY|PCS)$/.test(L[i] ?? "")) ?? -1;
  if (castingHdr >= 0 && castWt < 0) castWt = [1, 2, 3].map((d) => castingHdr + d).find((i) => /^(WT|WEIGHT|GM|GMS)$/.test(L[i] ?? "")) ?? -1;
  const castDate = L.findIndex((h, i) => i >= start && (castLike.test(h) || h === "DATE") && /\bDATE\b/.test(h));
  const shipLike = /SHIP|DISPATCH|DELIVER/;
  const shippedWt = L.findIndex((h, i) => i >= start && shipLike.test(h) && WT.test(h) && !PCT.test(h));
  const shippedQty = L.findIndex((h, i) => i >= start && shipLike.test(h) && QTY.test(h));
  const shippedHdr = findL(/^(SHIPPED|SHIPPING|DISPATCHED|DISPATCH)$/);

  const runner = findL(/RUNNER/, PCT);
  const dust = findL(/\bDUST\b/, PCT);
  const loss = findL(/\bLOSS\b/, PCT);
  const weightCol = new Set([runner, dust, loss]);
  const stepFrom = wax >= 0 ? wax : start;
  const stepOf = (re: RegExp) => L.findIndex((h, i) => i >= stepFrom && !weightCol.has(i) && re.test(h));

  const stepCols: number[][] = [
    [wax],
    [stepOf(/CLEAN|\bTREE\b/)],
    [castQty, castWt, castingHdr, castDate],
    [stepOf(/HAND ?OVER ?(1|I)\b|^H ?1$/)],
    [stepOf(/FIL+ING|^FILE$/)],
    [stepOf(/POLISH/)],
    [stepOf(/PLATING|^PLATE$/)],
    [stepOf(/\bSTONE|SETTING/)],
    [stepOf(/^QC\b|\bQC$|QUALITY/)],
    [stepOf(/HAND ?OVER ?(2|II)\b|^H ?2$/)],
    [stepOf(/BAR ?CODE/)],
    [stepOf(/PACK/)],
    [shippedQty, shippedWt, shippedHdr],
  ].map((cols) => [...new Set(cols.filter((c) => c >= 0))]);

  // The SKU's own weights: weight columns before ORDER (casting and shipped weights come later).
  const attrCols = H.map((h, i) => i).filter((i) => i !== col.dye && i < (col.order >= 0 ? col.order : wax >= 0 ? wax : H.length) && isWeightHeader(H[i]));
  const attrLabel = (i: number) => (rows[hi][i] ?? "").replace(/\s+/g, " ").trim();
  const shown = (i: number) => (i >= 0 ? L[i] : null);
  const weightColumns = { cast: shown(castWt), shipped: shown(shippedWt), runner: shown(runner), dust: shown(dust), loss: shown(loss) };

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
    findings: parseFindings(rows, hi, H, Math.max(loss, shippedQty, shippedWt, shippedHdr, dust, runner)),
  };
}

/** A number of grams (or pieces) as typed: "12.5", "12.5 g", "12.5gm", "1,204.30 GMS". */
function grams(v: string): number {
  const t = v.replace(/\s*(g|gm|gms|gram|grams|gr|pcs|pc|nos)\.?\s*$/i, "");
  return toNumber(t) ?? 0;
}

/**
 * Each column's heading, made plain for matching (upper case, punctuation as spaces).
 * Where a heading is merged over two or more columns, the sheet gives only the first cell
 * a name; the others get that name plus the unit written under them (CASTING | "" over
 * QTY | WT reads CASTING QTY, CASTING WT).
 */
function columnLabels(rows: string[][], hi: number): string[] {
  const plain = (c: string | undefined) => norm(c).replace(/[^A-Z0-9%]+/g, " ").trim();
  const top = rows[hi].map(plain);
  const under = (rows[hi + 1] ?? []).map(plain);
  const isUnit = (u: string) => /^(WT|WEIGHT|WGT|GM|GMS|GRAM|GRAMS|QTY|PCS|PIECES|DATE|NAME|KARIGAR)( [A-Z]+)?$/.test(u);
  let group = "";
  return top.map((h, i) => {
    const u = under[i] ?? "";
    if (h) {
      group = h;
      return isUnit(u) && !h.includes(u) ? `${h} ${u}` : h;
    }
    return group && isUnit(u) ? `${group} ${u}` : "";
  });
}

/** Findings (locks, push backs, chains, balls...) needed, from the totals row at the top of the tab. */
function parseFindings(rows: string[][], hi: number, H: string[], lastStepCol: number): Finding[] {
  if (lastStepCol < 0) return [];
  const unitRow = (rows[hi + 1] ?? []).map(norm);
  const totals = rows.slice(0, hi).find((r) => r.slice(lastStepCol + 1).some((c) => toNumber(c) !== null)) ?? [];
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
    const weight = toNumber(totals[wCol]);
    const qty = qCol >= 0 ? toNumber(totals[qCol]) : null;
    if (!weight && !qty) continue;
    out.push({ name: titleCase(name), qty, weight });
  }
  return out;
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Mm)\b/g, "mm");
}
