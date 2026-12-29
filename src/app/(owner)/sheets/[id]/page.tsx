import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { canWriteSheets } from "@/lib/google";
import { sheetUrl } from "@/lib/sheets/fetch";
import { requireSheet } from "@/lib/viewer";
import { sheetAccessFor } from "@/lib/staff-access";
import { ErrorBox, PageHeader, StatusPill } from "@/components/ui";
import { SheetView } from "@/components/sheet-view";

/**
 * A linked Google Sheet, tab by tab, shown and edited like the sheet itself. While it is
 * synced, every change goes straight into Google and Google's changes show here.
 */
export default async function SheetPage({ params, searchParams }: PageProps<"/sheets/[id]">) {
  const { id } = await params;
  const { tab: tabParam, q } = await searchParams;
  const v = await requireSheet(id);
  const db = await getDb();
  const source = db.sources.find((s) => s.id === id);
  if (!source) notFound();
  const owner = v.role === "owner";
  const tab = source.tabs.find((t) => t.gid === tabParam) ?? source.tabs[0];
  const access = v.role === "staff" ? sheetAccessFor(v.me, v.areas, source) : undefined;

  const header = (
    <PageHeader
      eyebrow="Sheet · synced with Google"
      title={source.label}
      badge={!owner && access?.mode === "some" && !access.cols.length ? <StatusPill tone="neutral">See only</StatusPill> : canWriteSheets() ? <StatusPill tone="good">Live editing</StatusPill> : <StatusPill tone="warning">Read-only until Google setup</StatusPill>}
      subtitle={
        owner
          ? "Every tab and column of the Google Sheet. Changes here go straight into Google; changes in Google show here. Click a column letter or row number for its tools."
          : access?.mode === "all"
            ? `You can change every column shown here${access.rows || access.see?.length ? "" : ", type formulas"}, add rows${access.see?.length ? "" : " and columns"}, and delete rows (click a row number). Changes go straight into the sheet.`
            : access?.cols.length
              ? `You can change only your columns (white cells)${access.rows || access.see?.length ? "" : ", values or formulas"}, and add rows with + Add rows. Changes go straight into the sheet.`
              : "You can look at this sheet but not change it."
      }
      actions={
        owner ? (
          <a className="btn btn-sm" href={sheetUrl(source.spreadsheetId, tab?.gid)} target="_blank" rel="noreferrer">
            Open in Google ↗
          </a>
        ) : undefined
      }
    />
  );

  if (!tab) {
    return (
      <>
        {header}
        <ErrorBox title="No tabs picked" message="Choose this sheet's tabs on Data & setup." />
      </>
    );
  }

  return (
    <>
      {header}
      <SheetView db={db} source={source} tab={tab} v={v} q={typeof q === "string" ? q : undefined} tabHref={(t, first) => `/sheets/${id}${first ? "" : `?tab=${t.gid}`}`} />
    </>
  );
}
