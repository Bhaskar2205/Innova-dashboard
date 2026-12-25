import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { canWriteSheets } from "@/lib/google";
import { departmentsOf, loadGrid } from "@/lib/sheet-data";
import { gridPhotos } from "@/lib/sheet-photos";
import { sheetUrl } from "@/lib/sheets/fetch";
import { requireSheet } from "@/lib/viewer";
import { ErrorBox, PageHeader, StatusPill, Tabs } from "@/components/ui";
import { SheetGrid } from "@/components/sheet-grid";
import { LiveSheets } from "@/components/live-sheets";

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
  const access = v.role === "staff" ? v.me.sheets?.[id] : undefined;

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

  const loaded = await loadGrid(db, source, tab, v);
  const photos = loaded.ok ? await gridPhotos(loaded.grid, source) : { rows: {}, cells: {} };
  return (
    <>
      {header}
      {source.tabs.length > 1 && (
        <Tabs items={source.tabs.map((t) => ({ href: `/sheets/${id}${t.gid === source.tabs[0].gid ? "" : `?tab=${t.gid}`}`, label: t.name.trim(), active: t.gid === tab.gid }))} />
      )}
      {!loaded.ok ? (
        <ErrorBox title="This tab could not be read" message={loaded.error} />
      ) : (
        <>
          {loaded.grid.warning && (
            <p className="mb-3 rounded-xl border border-[rgba(208,59,59,0.3)] bg-[rgba(208,59,59,0.06)] px-4 py-3 text-[13px] text-critical-ink">
              Showing the last copy, read-only: {loaded.grid.warning}
            </p>
          )}
          <SheetGrid
            key={`${id}-${tab.gid}`}
            sheetId={id}
            gid={tab.gid}
            rows={loaded.grid.rows}
            rowNums={loaded.grid.rowNums}
            cols={loaded.grid.cols}
            keys={loaded.grid.keys}
            headerRow={loaded.grid.headerRow}
            headerFound={loaded.grid.headerFound}
            formulas={loaded.grid.formulas}
            editable={loaded.grid.editable}
            rowTools={loaded.grid.rowTools}
            addRows={loaded.grid.addRows}
            addCols={loaded.grid.addCols}
            lastRow={loaded.grid.lastRow}
            rowLimit={loaded.grid.rowLimit}
            ownerOnly={loaded.grid.ownerOnly}
            owner={owner}
            live={loaded.grid.live}
            rules={loaded.grid.rules}
            skuCol={loaded.grid.skuCol}
            timing={loaded.grid.timing}
            tracking={loaded.grid.tracking}
            today={loaded.grid.today}
            departments={departmentsOf(db).map((d) => ({ name: d.name, steps: d.steps }))}
            initialQuery={typeof q === "string" ? q.slice(0, 100) : undefined}
            photos={photos.rows}
            cellPhotos={photos.cells}
            byBrand={loaded.grid.byBrand}
          />
        </>
      )}
      {/* When the tab itself is live, the other copies here only fill dropdown lists: checking them every 2 minutes cost reads for nothing. */}
      <LiveSheets minutes={loaded.ok && loaded.grid.live ? 10 : undefined} />
    </>
  );
}
