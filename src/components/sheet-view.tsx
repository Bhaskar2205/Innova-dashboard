import type { DB, Source, SheetTab } from "@/lib/types";
import type { Viewer } from "@/lib/viewer";
import { departmentsOf, loadGrid } from "@/lib/sheet-data";
import { gridPhotos } from "@/lib/sheet-photos";
import { ErrorBox, Tabs } from "@/components/ui";
import { SheetGrid } from "@/components/sheet-grid";
import { LiveSheets } from "@/components/live-sheets";

/**
 * A linked Google Sheet's tab, shown and edited like the sheet itself, with a button per tab:
 * the body of a sheet page (/sheets/…) and of the Attendance page. `tabHref` gives each tab's
 * address. What a staff member may see and change comes from their access to this sheet.
 */
export async function SheetView({
  db,
  source,
  tab,
  v,
  q,
  tabHref,
  freezePhotos,
}: {
  db: DB;
  source: Source;
  tab: SheetTab;
  v: Viewer;
  q?: string;
  tabHref: (t: SheetTab, first: boolean) => string;
  /** Photos stay in view on the left while scrolling across (always for the job-work sheet). */
  freezePhotos?: boolean;
}) {
  const loaded = await loadGrid(db, source, tab, v);
  const photos = loaded.ok ? await gridPhotos(loaded.grid, source) : { rows: {}, cells: {} };
  return (
    <>
      {source.tabs.length > 1 && (
        <Tabs items={source.tabs.map((t) => ({ href: tabHref(t, t.gid === source.tabs[0].gid), label: t.name.trim(), active: t.gid === tab.gid }))} />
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
            key={`${source.id}-${tab.gid}`}
            sheetId={source.id}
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
            owner={v.role === "owner"}
            live={loaded.grid.live}
            rules={loaded.grid.rules}
            skuCol={loaded.grid.skuCol}
            timing={loaded.grid.timing}
            tracking={loaded.grid.tracking}
            today={loaded.grid.today}
            departments={departmentsOf(db).map((d) => ({ name: d.name, steps: d.steps }))}
            initialQuery={q ? q.slice(0, 100) : undefined}
            photos={photos.rows}
            cellPhotos={photos.cells}
            byBrand={loaded.grid.byBrand}
            freezePhotos={freezePhotos ?? source.kind === "jobwork"}
          />
        </>
      )}
      {/* When the tab itself is live, the other copies here only fill dropdown lists: checking them every 2 minutes cost reads for nothing. */}
      <LiveSheets minutes={loaded.ok && loaded.grid.live ? 10 : undefined} />
    </>
  );
}
