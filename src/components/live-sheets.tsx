import { toCheck } from "@/lib/sheets/copies";
import { publicName } from "@/lib/sheets/fetch";
import { SheetWatch } from "./sheet-watch";

/**
 * Put this last on a page that shows Google Sheets (after the page has read them). The
 * page shows the last copies at once; this has the old ones checked with Google while
 * the person is already reading, and brings in the new figures if anything changed.
 *
 * minutes: how old a copy may be before it is checked (2 unless given). Longer for pages
 * that read every sheet but only need, say, the column names.
 */
export function LiveSheets({ minutes }: { minutes?: number }) {
  const { old, since, first } = toCheck(minutes ? minutes * 60_000 : undefined);
  if (!old.length && !first) return null;
  return <SheetWatch items={old.map((c) => [publicName(c.name), c.v])} since={since} first={first} />;
}
