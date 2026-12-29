import "server-only";
import { jobKey, readPhotoIndex, rowsKey, skuKey, type PhotoIndex } from "./photos";

/** The photos of a sheet page: one per row for the IMAGE column, and pictures in other columns (PART…) by "row:col". */
export type GridPhotos = { rows: Record<number, string>; cells: Record<string, string> };
import type { GridData } from "./sheet-data";
import type { Source } from "./types";

/**
 * The saved photo for each row of a sheet page, by sheet row number. Google doesn't send
 * pictures pasted into cells, so these come from the photos the app saves from each sheet
 * (Product photos): job-work rows by their serial number in column A, every other sheet
 * by SKU (batch photos first, then sample photos).
 *
 * Every picture the sheet has shows in its own cell: the IMAGE column's on its row, a part's
 * picture in the PART column on the part's row. A row with no picture in IMAGE shows the
 * SKU's photo there only on the SKU's first line, as the sheet does. Rows are numbered as in
 * the sheet (1 = first row); "row:col" uses sheet columns (0 = A).
 */
export async function gridPhotos(grid: GridData, source: Source): Promise<GridPhotos> {
  const idx = await readPhotoIndex().catch(() => null);
  if (!idx) return { rows: {}, cells: {} };
  const out: Record<number, string> = {};
  const cells: Record<string, string> = {};
  const imageCol = grid.keys.findIndex((k) => k.startsWith("IMAGE"));
  // Each picture of this tab where it sits: in IMAGE (or column not known) → the row's photo; elsewhere → its cell.
  const onRow: Record<number, string> = {};
  for (const [at, url] of Object.entries(idx.rows?.[rowsKey(source.spreadsheetId, grid.tab.gid)] ?? {})) {
    const [r, c = "-1"] = at.split(":");
    const rowNum = Number(r) + 1;
    const col = Number(c);
    if (!url || !Number.isFinite(rowNum)) continue;
    if (col < 0 || col === imageCol || imageCol < 0) onRow[rowNum] ??= url;
    else cells[`${rowNum}:${col}`] = url;
  }
  const skuCols = [grid.skuCol, ...grid.keys.map((k, c) => (k.includes("SKU") ? c : -1))].filter((c, i, all) => c >= 0 && all.indexOf(c) === i);
  // A row naming no SKU with a photo can still be known by its dye number.
  const dyeCol = grid.keys.findIndex((k) => k === "DYE NO" || k === "DYE NUMBER" || k === "DIE NO");
  const byDye = dyeCol >= 0 ? dyePhotos(idx) : null;
  let prev = "";
  grid.rows.forEach((r, i) => {
    const rowNum = grid.rowNums[i];
    if (rowNum <= grid.headerRow) return;
    let key = "";
    let url: string | undefined;
    if (source.kind === "jobwork") {
      key = (r[0] ?? "").trim();
      url = key ? idx.jobwork[jobKey(grid.tab.gid === source.tabs[0]?.gid ? "" : grid.tab.gid, key)]?.url : undefined;
    } else {
      for (const c of skuCols) {
        const v = (r[c] ?? "").trim();
        if (!v) continue;
        const k = skuKey(v);
        key ||= k;
        const found = idx.skus[k]?.url || idx.samples[k]?.url;
        if (found) {
          key = k;
          url = found;
          break;
        }
      }
      if (!url && byDye) {
        const d = skuKey(r[dyeCol] ?? "");
        if (d && byDye.has(d)) {
          key ||= d;
          url = byDye.get(d);
        }
      }
    }
    const own = onRow[rowNum];
    if (own) out[rowNum] = own;
    else if (url && key && key !== prev) out[rowNum] = url;
    if (key) prev = key;
  });
  return { rows: out, cells };
}

/** Each dye number's photo (the first SKU with that dye number and a photo). */
function dyePhotos(idx: PhotoIndex): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of Object.values(idx.skus)) {
    const d = skuKey(p.dye ?? "");
    if (d && p.url && !out.has(d)) out.set(d, p.url);
  }
  return out;
}

/**
 * The photo for a code typed anywhere (an SKU, a brand SKU, a sample's SKU or a dye number),
 * for pages that list codes without a sheet's own pictures.
 */
export async function codePhotos(): Promise<(code: string) => string | undefined> {
  const idx = await readPhotoIndex().catch(() => null);
  if (!idx) return () => undefined;
  const dyes = dyePhotos(idx);
  return (code) => {
    const k = skuKey(code);
    if (!k) return undefined;
    return idx.skus[k]?.url || idx.samples[k]?.url || dyes.get(k);
  };
}
