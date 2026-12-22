import { FRESH_MS, toCheck } from "@/lib/sheets/copies";
import { publicName } from "@/lib/sheets/fetch";
import { SheetWatch } from "./sheet-watch";

/**
 * Put this last on a page that shows Google Sheets (after the page has read them). The
 * page shows the last copies at once; this has the old ones checked with Google while
 * the person is already reading, and brings in the new figures if anything changed.
 * While the page stays open, its sheets are checked again every few minutes the same way.
 *
 * minutes: how old a copy may be before it is checked (2 unless given). Longer for pages
 * that read every sheet but only need, say, the column names.
 */
export function LiveSheets({ minutes }: { minutes?: number }) {
  const limit = minutes ? minutes * 60_000 : FRESH_MS;
  const { old, all, since, first } = toCheck(limit);
  if (!all.length) return null;
  return (
    <SheetWatch
      items={all.map((c) => [publicName(c.name), c.v])}
      old={old.map((c) => publicName(c.name))}
      since={since}
      first={first}
      every={limit}
    />
  );
}
