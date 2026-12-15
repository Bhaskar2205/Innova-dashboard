import "server-only";
import { readPhotoIndex, skuKey } from "./photos";
import type { GridData } from "./sheet-data";
import type { Source } from "./types";

/**
 * The saved photo for each row of a sheet page, by sheet row number. Google doesn't send
 * pictures pasted into cells, so these come from the photos the app saves from each sheet
 * (Product photos): job-work rows by their serial number in column A, every other sheet
 * by SKU (batch photos first, then sample photos).
 *
 * Rows of one SKU written over several lines (one per part) show the photo once, on the
 * first line, as the sheet does.
 */
export async function gridPhotos(grid: GridData, source: Source): Promise<Record<number, string>> {
  const idx = await readPhotoIndex().catch(() => null);
  if (!idx) return {};
  const out: Record<number, string> = {};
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
    if (url && key !== prev) out[rowNum] = url;
    prev = key;
  });
  return out;
}
