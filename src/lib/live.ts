import "server-only";
import { fetchTabRows } from "./sheets/fetch";
import { parseJobWork, type JobWorkData } from "./sheets/jobwork";
import { parseBatch, type BatchData } from "./sheets/batch";
import { parseSamplingTab, parseTracker, type SamplingTab, type TrackerData } from "./sheets/sampling";
import { a1Tab, canWriteSheets, readRange } from "./google";
import { todayIso } from "./format";
import type { DB, Source, SourceKind } from "./types";

type Result<T> = { ok: true; data: T; source: Source } | { ok: false; error: string; source?: Source };

export async function loadJobWork(db: DB): Promise<Result<JobWorkData>> {
  const source = db.sources.find((s) => s.kind === "jobwork");
  if (!source || !source.tabs[0]) return { ok: false, error: "No job-work sheet is linked. Add one on the Data & setup page." };
  try {
    const rows = await fetchTabRows(source.spreadsheetId, source.tabs[0].gid);
    return { ok: true, data: parseJobWork(rows), source };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), source };
  }
}

export type BatchRef = { id: string; name: string; source: Source; gid: string };

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** Rough sort key from a tab name like "SH 24 NOV CZ" (newest first). Unknown dates sort last. */
function dateKey(name: string) {
  const m = /(\d{1,2})\s*(?:ST|ND|RD|TH)?\s+([A-Z]{3})/i.exec(name);
  if (!m) return -1;
  const mon = MONTHS.indexOf(m[2].toUpperCase());
  return mon < 0 ? -1 : mon * 100 + Number(m[1]);
}

export function batchList(db: DB, kind: SourceKind): BatchRef[] {
  return db.sources
    .filter((s) => s.kind === kind)
    .flatMap((s) => s.tabs.map((t) => ({ id: `${s.id}~${t.gid}`, name: t.name.replace(/\s+/g, " ").trim(), source: s, gid: t.gid })))
    .sort((a, b) => dateKey(b.name) - dateKey(a.name));
}

export async function loadBatch(ref: BatchRef): Promise<Result<BatchData>> {
  try {
    const rows = await fetchTabRows(ref.source.spreadsheetId, ref.gid);
    return { ok: true, data: parseBatch(rows, { metalFilter: ref.source.metalFilter }), source: ref.source };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), source: ref.source };
  }
}

export type SamplingTabResult = { gid: string; name: string } & ({ ok: true; tab: SamplingTab } | { ok: false; error: string });

/** Every picked tab of the sampling sheet, read in parallel. */
export async function loadSampling(db: DB): Promise<{ source: Source; tabs: SamplingTabResult[] } | null> {
  const source = db.sources.find((s) => s.kind === "sampling");
  if (!source) return null;
  const today = todayIso();
  const tabs = await Promise.all(
    source.tabs.map(async (t): Promise<SamplingTabResult> => {
      const name = t.name.replace(/\s+/g, " ").trim();
      try {
        return { gid: t.gid, name, ok: true, tab: parseSamplingTab(await fetchTabRows(source.spreadsheetId, t.gid), today) };
      } catch (e) {
        return { gid: t.gid, name, ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  return { source, tabs };
}

export type SamplingTracker = {
  source: Source;
  gid: string;
  /** The tab's name exactly as in the sheet (for writing to it). */
  tabName: string;
  data: TrackerData;
  /** Read straight from Google just now, rather than the copy kept for up to 5 minutes. */
  fresh: boolean;
  warning?: string;
};

/**
 * The sampling tracker tab (INNOV SAMPLING) for the staff Sampling page.
 * With the Google key set it is read straight from Google, so staff see their own
 * changes at once; otherwise it is the same copy the owner's pages use.
 */
export async function loadSamplingTracker(db: DB): Promise<{ ok: true; tracker: SamplingTracker } | { ok: false; error: string }> {
  const loaded = await loadSampling(db);
  if (!loaded) return { ok: false, error: "No sampling sheet is linked yet. The owner can link it on Data & setup." };
  const t = loaded.tabs.find((x) => x.ok && x.tab.kind === "tracker");
  const data = t?.ok && t.tab.kind === "tracker" ? t.tab.data : null;
  if (!t || !data) {
    const failed = loaded.tabs.find((x) => !x.ok);
    return { ok: false, error: failed && !failed.ok ? failed.error : "The sampling sheet has no tab with SKU, BRAND and DELIVERY columns." };
  }
  const tabName = loaded.source.tabs.find((x) => x.gid === t.gid)?.name ?? t.name;
  const base = { source: loaded.source, gid: t.gid, tabName };
  if (!canWriteSheets()) return { ok: true, tracker: { ...base, data, fresh: false } };
  try {
    const rows = await readRange(loaded.source.spreadsheetId, `${a1Tab(tabName)}!A1:ZZ`);
    return { ok: true, tracker: { ...base, data: parseTracker(rows, todayIso()), fresh: true } };
  } catch (e) {
    return { ok: true, tracker: { ...base, data, fresh: false, warning: e instanceof Error ? e.message : String(e) } };
  }
}
