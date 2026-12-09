import "server-only";
import { fetchTabRows } from "./sheets/fetch";
import { parseJobWork, type JobWorkData } from "./sheets/jobwork";
import { parseBatch, type BatchData } from "./sheets/batch";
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
