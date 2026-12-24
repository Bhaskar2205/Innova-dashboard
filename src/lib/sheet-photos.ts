import "server-only";
import { readPhotoIndex, rowsKey, skuKey } from "./photos";
import type { GridData } from "./sheet-data";
import type { Source } from "./types";

/**
 * The saved photo for each row of a sheet page, by sheet row number. Google doesn't send
 * pictures pasted into cells, so these come from the photos the app saves from each sheet
 * (Product photos): job-work rows by their serial number in column A, every other sheet
 * by SKU (batch photos first, then sample photos).
 *
 * A picture the sheet has on a row (a part's own picture too) shows on that row. A row
 * without one shows the SKU's photo only on the SKU's first line, as the sheet does.
 */
export async function gridPhotos(grid: GridData, source: Source): Promise<Record<number, string>> {
  const idx = await readPhotoIndex().catch(() => null);
  if (!idx) return {};
  const out: Record<number, string> = {};
  const onRow = idx.rows?.[rowsKey(source.spreadsheetId, grid.tab.gid)] ?? {};
  const skuCols = [grid.skuCol, ...grid.keys.map((k, c) => (k.includes("SKU") ? c : -1))].filter((c, i, all) => c >= 0 && all.indexOf(c) === i);
  let prev = "";
  grid.rows.forEach((r, i) => {
    const rowNum = grid.rowNums[i];
    if (rowNum <= grid.headerRow) return;
    let key = "";
    let url: string | undefined;
    if (source.kind === "jobwork") {
      key = (r[0] ?? "").trim();
      url = key ? idx.jobwork[key]?.url : undefined;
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
    const own = onRow[rowNum - 1];
    if (own) out[rowNum] = own;
    else if (url && key && key !== prev) out[rowNum] = url;
    if (key) prev = key;
  });
  return out;
}
