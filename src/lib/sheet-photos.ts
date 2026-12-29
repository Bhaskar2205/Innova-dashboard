import "server-only";
import { jobKey, readPhotoIndex, rowsKey, skuKey } from "./photos";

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
    }
    const own = onRow[rowNum];
    if (own) out[rowNum] = own;
    else if (url && key && key !== prev) out[rowNum] = url;
    if (key) prev = key;
  });
  return { rows: out, cells };
}
