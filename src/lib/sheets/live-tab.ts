import "server-only";
import { a1Tab, isBusy, readRange } from "../google";
import type { SheetTab } from "../types";
import { addPatches, readLiveCopy, readNow, type Patch } from "./copies";

/**
 * A sheet page's tab, values and formulas, for editing.
 *
 * It used to be read from Google every time the page opened or a cell was saved: two reads
 * each time, for every person, which went past Google's limit of 60 reads a minute when
 * several staff worked at once. Now one reading is kept and shared by everyone for
 * LIVE_MS; cells saved from the dashboard are written into it straight away (as Google
 * shows them after the save), so a save never needs the tab read again.
 *
 * If Google is busy, the kept copy stays editable for STILL_EDITABLE_MS: each save still
 * checks the cell in Google first, so nothing changed meanwhile is overwritten.
 */
export type LiveTabData = { values: string[][]; formulas: string[][] };

const LIVE_MS = 30_000;
const STILL_EDITABLE_MS = 10 * 60_000;

const liveName = (spreadsheetId: string, gid: string) => `live:${spreadsheetId}:${gid}`;

export async function readLiveTab(spreadsheetId: string, tab: SheetTab): Promise<{ data: LiveTabData; editable: boolean; warning?: string }> {
  const name = liveName(spreadsheetId, tab.gid);
  const kept = await readLiveCopy<LiveTabData>(name, spreadsheetId);
  const usable = kept && !kept.layoutChanged ? kept : null;
  if (usable && Date.now() - usable.at < LIVE_MS) return { data: withPatches(usable.value, usable.patches, usable.at), editable: true };
  try {
    const now = await readNow(name, async (): Promise<LiveTabData> => {
      const range = a1Tab(tab.name);
      const [values, formulas] = await Promise.all([readRange(spreadsheetId, range), readRange(spreadsheetId, range, "FORMULA")]);
      return { values, formulas };
    });
    // A cell saved while this was being read is newer than the reading.
    return { data: withPatches(now.value, kept?.patches ?? {}, now.at), editable: true };
  } catch (e) {
    if (!usable) throw e;
    const editable = isBusy(e) && Date.now() - usable.at < STILL_EDITABLE_MS;
    return { data: withPatches(usable.value, usable.patches, usable.at), editable, warning: editable ? undefined : e instanceof Error ? e.message : String(e) };
  }
}

/** The formula in one cell of the kept copy ("" if none), or null when there is no copy to tell. */
export async function keptFormula(spreadsheetId: string, gid: string, row: number, col: number): Promise<string | null> {
  return (await keptFormulas(spreadsheetId, gid))(row, col);
}

/** keptFormula for many cells with one reading of the kept copy. */
export async function keptFormulas(spreadsheetId: string, gid: string): Promise<(row: number, col: number) => string | null> {
  const kept = await readLiveCopy<LiveTabData>(liveName(spreadsheetId, gid), spreadsheetId);
  if (!kept || kept.layoutChanged) return () => null;
  return (row, col) => {
    const p = kept.patches[`${row}:${col}`];
    if (p && p.at > kept.at) return p.f;
    const f = kept.value.formulas[row - 1]?.[col] ?? "";
    return f.startsWith("=") ? f : "";
  };
}

/** After a save: the cells as Google now shows them, for the next page that opens this tab. */
export async function keepSavedCells(spreadsheetId: string, gid: string, cells: { row: number; col: number; v: string; f: string }[]) {
  await addPatches(liveName(spreadsheetId, gid), cells).catch((e) => console.error("Sheet copy:", e instanceof Error ? e.message : e));
}

function withPatches(data: LiveTabData, patches: Record<string, Patch>, at: number): LiveTabData {
  const newer = Object.entries(patches).filter(([, p]) => p.at > at);
  if (!newer.length) return data;
  const values = data.values.map((r) => [...r]);
  const formulas = data.formulas.map((r) => [...r]);
  for (const [cell, p] of newer) {
    const [row, col] = cell.split(":").map(Number);
    if (!(row >= 1) || !(col >= 0)) continue;
    while (values.length < row) values.push([]);
    while (formulas.length < row) formulas.push([]);
    values[row - 1][col] = p.v;
    formulas[row - 1][col] = p.f || p.v;
    // Cells skipped over when a row gets longer are empty, not missing.
    for (const r of [values[row - 1], formulas[row - 1]]) for (let c = 0; c < col; c++) r[c] ??= "";
  }
  return { values, formulas };
}
