import { getDb } from "@/lib/db";
import { canWriteSheets } from "@/lib/google";
import { sheetUrl } from "@/lib/sheets/fetch";
import { requirePage } from "@/lib/viewer";
import { Card, Empty, ErrorBox, PageHeader, SourceBadge, StatusPill, Tabs } from "@/components/ui";
import { FormDialog } from "@/components/client";
import { Field, Grid } from "@/components/fields";
import { SheetView } from "@/components/sheet-view";
import { addSource } from "@/app/actions";

/**
 * Attendance: the attendance Google Sheet (linked here or on Data & setup "for Attendance"),
 * tab by tab, as the sheet has it, with search and a filter on every column. The owner and
 * admins change it like the sheet; staff given Attendance see it, and change it where the
 * owner gave them the sheet on Staff access.
 */
export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  const v = await requirePage("attendance");
  const owner = v.role === "owner";
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 100) : "");
  const db = await getDb();
  const sources = db.sources.filter((s) => s.kind === "attendance");
  const source = sources.find((s) => s.id === one("sheet")) ?? sources[0];
  const tab = source?.tabs.find((t) => t.gid === one("tab")) ?? source?.tabs[0];
  const editsHere = owner || (v.role === "staff" && !!source && !!v.me.sheets?.[source.id]);

  const linkForm = (
    <FormDialog trigger={sources.length ? "+ Link another sheet" : "+ Link the attendance sheet"} triggerClassName={sources.length ? "btn btn-sm" : "btn btn-primary"} title="Link the attendance sheet" action={addSource}>
      <Grid>
        <Field label="Sheet link" name="url" required placeholder="https://docs.google.com/spreadsheets/d/…" span2 />
        <Field label="Name to show (optional)" name="label" placeholder="Attendance" span2 />
        <input type="hidden" name="kind" value="attendance" />
      </Grid>
    </FormDialog>
  );

  const header = (
    <PageHeader
      eyebrow="Live from Google Sheets"
      title="Attendance"
      badge={source ? (canWriteSheets() && editsHere ? <StatusPill tone="good">Live editing</StatusPill> : <SourceBadge kind="live" />) : undefined}
      subtitle={
        source
          ? owner
            ? "The attendance sheet, tab by tab. Changes here go straight into Google, and Google's show here. Use the filter on any column heading to see one person, day or month."
            : editsHere
              ? "The attendance sheet. You can change the columns the owner gave you; changes go straight into the sheet. Use the filter on any column heading to find what you need."
              : "The attendance sheet, to look at. Use the filter on any column heading to see one person, day or month."
          : "Link the Google Sheet where attendance is kept, and it shows here, live."
      }
      actions={
        owner ? (
          <>
            {source && (
              <a className="btn btn-sm" href={sheetUrl(source.spreadsheetId, tab?.gid)} target="_blank" rel="noreferrer">
                Open in Google ↗
              </a>
            )}
            {source && linkForm}
          </>
        ) : undefined
      }
    />
  );

  if (!source) {
    return (
      <>
        {header}
        <Card title="Link your attendance sheet" subtitle="Any layout works: the page shows the sheet as it is, every tab, with search and filters.">
          {owner ? (
            <div className="space-y-3 text-[13.5px] text-ink-2">
              <p>
                Share the sheet with the dashboard&apos;s Google account (as on Data &amp; setup), then paste its link. Every tab is shown; untick any you don&apos;t need on Data &amp;
                setup. To let staff change it, give them the sheet on Staff access.
              </p>
              {linkForm}
            </div>
          ) : (
            <Empty>The owner hasn&apos;t linked the attendance sheet yet.</Empty>
          )}
        </Card>
      </>
    );
  }

  const base = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ ...(sources.length > 1 ? { sheet: source.id } : {}), ...extra });
    return `/attendance${p.size ? `?${p}` : ""}`;
  };
  return (
    <>
      {header}
      {sources.length > 1 && (
        <div className="mb-3">
          <Tabs items={sources.map((s) => ({ href: `/attendance?sheet=${encodeURIComponent(s.id)}`, label: s.label, active: s.id === source.id }))} />
        </div>
      )}
      {!tab ? (
        <ErrorBox title="No tabs picked" message="Choose this sheet's tabs on Data & setup." />
      ) : (
        <SheetView db={db} source={source} tab={tab} v={v} q={one("q") || undefined} tabHref={(t, first) => base(first ? {} : { tab: t.gid })} />
      )}
    </>
  );
}
