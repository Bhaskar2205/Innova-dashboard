import "server-only";
import { getHistory } from "./history";
import { batchList, loadBatch, loadSampling, type BatchRef } from "./live";
import { readPhotoIndex, skuKey } from "./photos";
import { departmentsOf, readTables, type TabTable } from "./sheet-data";
import type { BatchSku } from "./sheets/batch";
import type { Sample } from "./sheets/sampling";
import { ASSIGNED_COL, rowTiming, STEP_COL, STEP_DATE_COL, type RowTiming } from "./tracking";
import { todayIso } from "./format";
import type { DB, HistoryEvent, SheetTab, Source } from "./types";

/**
 * Everything the dashboard knows about one SKU: its photo, how far it has got in each
 * silver or brass batch, its sample's steps, its current STEP with the day count, every
 * row of every linked sheet it appears in, and the changes made to it in the app.
 *
 * An SKU matches a cell when they are the same ignoring case and extra spaces, in any SKU,
 * BRAND SKU, INNOV CREATON SKU or DYE NO column.
 */

export type SkuRow = {
  source: Source;
  tab: SheetTab;
  /** The row's number in the sheet (1 = first row). */
  rowNum: number;
  keys: string[];
  cells: string[];
  step: string;
  assigned: string;
  stepDate: string;
  timing: RowTiming | null;
};

export type SkuStatus = {
  code: string;
  photo: { url: string; product: string; collection: string; metal: string } | null;
  batches: { ref: BatchRef; kind: "silver" | "brass"; sku: BatchSku }[];
  samples: { sample: Sample; tab: string }[];
  rows: SkuRow[];
  history: (HistoryEvent & { sheet: string })[];
  /** The row with the most recent STEP DATE, if any row has STEP and STEP DATE. */
  current: SkuRow | null;
  /** Tabs that could not be read just now. */
  problems: string[];
};

/** Columns that hold an SKU code. */
export const isSkuColumn = (key: string) => key.includes("SKU") || key === "DYE NO";

export async function skuStatus(db: DB, code: string): Promise<SkuStatus> {
  const K = skuKey(code);
  const same = (v: string | undefined) => !!v && skuKey(v) === K;
  const today = todayIso();
  const deps = departmentsOf(db);
  const problems: string[] = [];

  const refs = [...batchList(db, "silver").map((ref) => ({ ref, kind: "silver" as const })), ...batchList(db, "brass").map((ref) => ({ ref, kind: "brass" as const }))];
  const [photoIndex, batchResults, sampling, tables, histories] = await Promise.all([
    readPhotoIndex(),
    Promise.all(refs.map(async ({ ref, kind }) => ({ ref, kind, res: await loadBatch(ref) }))),
    loadSampling(db),
    Promise.all(db.sources.map(async (source): Promise<{ source: Source; tables: TabTable[] }> => ({ source, tables: await readTables(db, source).catch((): TabTable[] => []) }))),
    Promise.all(db.sources.map(async (source): Promise<{ source: Source; events: HistoryEvent[] }> => ({ source, events: await getHistory(source.id, code).catch((): HistoryEvent[] => []) }))),
  ]);

  // Photo: from a batch sheet first, else from the sampling sheet.
  const p = photoIndex?.skus[K];
  const s = photoIndex?.samples[K];
  const photo = p?.url ? { url: p.url, product: p.product, collection: p.collection, metal: p.metal } : s?.url ? { url: s.url, product: "", collection: "", metal: "" } : null;

  const batches: SkuStatus["batches"] = [];
  for (const { ref, kind, res } of batchResults) {
    if (!res.ok) {
      problems.push(`${ref.name}: ${res.error}`);
      continue;
    }
    for (const b of res.data.skus) if (same(b.sku) || same(b.innovSku) || same(b.dye)) batches.push({ ref, kind, sku: b });
  }

  const samples: SkuStatus["samples"] = [];
  for (const t of sampling?.tabs ?? []) {
    if (!t.ok || t.tab.kind !== "tracker") continue;
    for (const sample of t.tab.data.samples) if (same(sample.sku) || same(sample.vendorSku)) samples.push({ sample, tab: t.name });
  }

  const rows: SkuRow[] = [];
  for (const { source, tables: tabs } of tables) {
    for (const t of tabs) {
      const skuCols = t.keys.map((k, c) => [k, c] as const).filter(([k]) => isSkuColumn(k)).map(([, c]) => c);
      if (!skuCols.length) continue;
      const stepC = t.keys.indexOf(STEP_COL);
      const dateC = t.keys.indexOf(STEP_DATE_COL);
      const whoC = t.keys.indexOf(ASSIGNED_COL);
      t.rows.forEach((r, i) => {
        if (i <= t.headerIdx || !skuCols.some((c) => same(r[c]))) return;
        const step = stepC >= 0 ? (r[stepC] ?? "").trim() : "";
        const stepDate = dateC >= 0 ? (r[dateC] ?? "").trim() : "";
        rows.push({
          source,
          tab: t.tab,
          rowNum: i + 1,
          keys: t.keys,
          cells: r,
          step,
          assigned: whoC >= 0 ? (r[whoC] ?? "").trim() : "",
          stepDate,
          timing: step ? rowTiming(deps, step, stepDate, today) : null,
        });
      });
    }
  }

  // The current step: the tracked row that moved most recently.
  const tracked = rows.filter((r) => r.step);
  const current = tracked.sort((a, b) => (b.timing?.since ?? "").localeCompare(a.timing?.since ?? ""))[0] ?? null;

  const history = histories
    .flatMap(({ source, events }) => events.map((e) => ({ ...e, sheet: source.label })))
    .sort((a, b) => b.at.localeCompare(a.at));

  // Show the code as the sheets write it, not as it was typed in the address.
  const firstCell = rows.map((r) => r.cells.find((c) => same(c))).find(Boolean);
  const shown = batches[0]?.sku.sku || samples[0]?.sample.sku || firstCell || code.trim();
  return { code: same(shown) ? shown.trim() : code.trim(), photo, batches, samples, rows, history, current, problems };
}
