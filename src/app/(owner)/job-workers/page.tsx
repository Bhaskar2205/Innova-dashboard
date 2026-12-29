import Link from "next/link";
import { requirePage, seesMoney } from "@/lib/viewer";
import { getDb } from "@/lib/db";
import { canWriteSheets } from "@/lib/google";
import { loadJobWork } from "@/lib/live";
import { photoMaps } from "@/lib/photos";
import { sheetAccessFor } from "@/lib/staff-access";
import { sheetUrl } from "@/lib/sheets/fetch";
import { inr, num, pct } from "@/lib/format";
import { BarList, Card, ErrorBox, PageHeader, SourceBadge, StatTile, StatusPill, Tabs } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { JobLinesTable, VendorLinesTable } from "@/components/tables";
import { LiveSheets } from "@/components/live-sheets";
import { SheetView } from "@/components/sheet-view";
import { refreshSheets } from "@/app/actions";

/**
 * Job workers: each picked tab of the job-work sheet (Data & setup → Choose tabs) with its
 * own tab button. Summary: the BRASS JOB-WORK layout read into pieces out and payments per
 * job worker. Sheet: the tab itself, changed as in Google (photos stay in view while
 * scrolling across); staff given Job workers change it too, without money or phone columns.
 */
export default async function JobWorkersPage({ searchParams }: PageProps<"/job-workers">) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 100) : "");
  const vendorSlug = one("vendor");
  const v = await requirePage("jobwork");
  const money = seesMoney(v);
  const db = await getDb();
  const source = db.sources.find((s) => s.kind === "jobwork");
  const tab = source?.tabs.find((t) => t.gid === one("tab")) ?? source?.tabs[0];
  const first = !!tab && tab.gid === source?.tabs[0]?.gid;
  const canEdit = v.role === "owner" || (!!source && !!sheetAccessFor(v.me, v.areas, source));
  const jw = await loadJobWork(db, tab?.gid);
  // A tab not in the job-work layout opens as the sheet.
  const view = one("view") === "sheet" || (!jw.ok && !!source && !!tab && !/no job-work sheet/i.test(jw.error)) ? "sheet" : "summary";
  const href = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ ...(tab && !first ? { tab: tab.gid } : {}), ...extra });
    return `/job-workers${p.size ? `?${p}` : ""}`;
  };

  const header = (
    <PageHeader
      eyebrow="Live from Google Sheets"
      title="Job workers"
      badge={view === "sheet" && canEdit && canWriteSheets() ? <StatusPill tone="good">Live editing</StatusPill> : <SourceBadge kind="live" />}
      subtitle={
        view === "sheet"
          ? `${tab?.name.trim() ?? "The job-work tab"}, as in Google Sheets. ${canEdit ? "Double-click a cell to change it; changes go straight into the sheet. " : ""}The photos stay in view on the left while you scroll across.`
          : `Outside job work from ${tab ? `the ${tab.name.trim()} tab` : "the job-work tab"}: pieces issued, received back, rejected and still out${money ? ", and what each job worker is owed" : ""}.`
      }
      actions={
        <>
          {source && v.role === "owner" && (
            <a className="btn btn-sm" href={sheetUrl(source.spreadsheetId, tab?.gid)} target="_blank" rel="noreferrer">
              Open sheet ↗
            </a>
          )}
          <ActionButton action={refreshSheets.bind(null, { kinds: ["jobwork"] })}>Refresh</ActionButton>
        </>
      }
    />
  );
  /** One button per picked tab, and Summary / Sheet for the chosen one. */
  const nav = source && tab && (
    <div className="mb-4 space-y-2">
      {source.tabs.length > 1 && (
        <Tabs
          items={source.tabs.map((t, i) => ({
            href: `/job-workers${i === 0 && view === "summary" ? "" : `?${new URLSearchParams({ ...(i ? { tab: t.gid } : {}), ...(view === "sheet" ? { view: "sheet" } : {}) })}`}`,
            label: t.name.trim(),
            active: t.gid === tab.gid,
          }))}
        />
      )}
      <div className="inline-flex gap-1 rounded-xl border border-border bg-surface-2 p-1 text-[13px]">
        {(
          [
            ["summary", "Summary", href({})],
            ["sheet", canEdit ? "Sheet · edit" : "Sheet", href({ view: "sheet" })],
          ] as const
        ).map(([k, label, to]) => (
          <Link key={k} href={to} aria-current={view === k ? "page" : undefined} className={`rounded-lg px-3 py-1.5 font-medium ${view === k ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"}`}>
            {label}
          </Link>
        ))}
      </div>
    </div>
  );

  if (view === "sheet" && source && tab) {
    return (
      <>
        {header}
        {nav}
        {/* The tab buttons above already choose the tab; the sheet's own row of tabs isn't needed. */}
        <SheetView db={db} source={{ ...source, tabs: [tab] }} tab={tab} v={v} q={one("q") || undefined} tabHref={() => href({ view: "sheet" })} freezePhotos />
      </>
    );
  }

  if (!jw.ok) {
    return (
      <>
        {header}
        {nav}
        <ErrorBox title="The job-work sheet could not be read" message={jw.error} />
      </>
    );
  }

  const { vendors, lines, totals } = jw.data;
  // This tab's photos by Sr (the first tab's lines go by Sr alone).
  const all = (await photoMaps()).jobwork;
  const prefix = first ? "" : `${tab!.gid}~`;
  const photos = first ? Object.fromEntries(Object.entries(all).filter(([k]) => !k.includes("~"))) : Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith(prefix)).map(([k, u]) => [k.slice(prefix.length), u]));
  const vendor = vendors.find((v) => v.slug === vendorSlug);

  return (
    <>
      {header}
      {nav}
      <Tabs
        items={[
          { href: href({}), label: `All job workers · ${num(totals.pending)} pcs`, active: !vendor },
          ...vendors.map((x) => ({ href: href({ vendor: x.slug }), label: `${x.name} · ${num(x.pending)}`, active: vendor?.slug === x.slug })),
        ]}
      />

      {!vendor ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Pieces issued" value={num(totals.issued)} note={`${num(totals.received)} received back`} />
            <StatTile
              label="Still with job workers"
              value={num(totals.pending)}
              note="net, as the sheet adds it up"
            />
            <StatTile label="Rejected" value={num(totals.rejected)} note={`${pct(totals.rejected / Math.max(1, totals.received + totals.rejected), 1)} of pieces back`} />
            {money ? (
              <StatTile label="Payment due" value={inr(totals.due)} note={`${inr(totals.paid)} paid of ${inr(totals.totalPayment)}`} />
            ) : (
              <StatTile label="Job workers" value={num(vendors.length)} note="with lines in the sheet" />
            )}
          </div>

          <div className={`mt-5 grid gap-5 ${money ? "lg:grid-cols-2" : ""}`}>
            {money && (
              <Card title="Payment due by job worker" subtitle="From the sheet's TOTAL row, old balances included">
                <BarList
                  rows={vendors
                    .slice()
                    .sort((a, b) => b.due - a.due)
                    .map((v) => ({ label: v.name, value: v.due, href: href({ vendor: v.slug }) }))}
                  format={(n) => inr(n)}
                />
              </Card>
            )}
            <Card title="Pieces still out by job worker" subtitle="Issued minus received and rejected">
              <BarList
                rows={vendors
                  .slice()
                  .sort((a, b) => b.pending - a.pending)
                  .map((v) => ({
                    label: v.name,
                    value: v.pending,
                    href: href({ vendor: v.slug }),
                    note: v.pending < 0 ? "More received than issued on some lines" : undefined,
                  }))}
              />
              {vendors.some((v) => v.pending < 0) && (
                <p className="mt-2 text-xs text-ink-2">A negative number means more pieces came back than the sheet shows as issued.</p>
              )}
            </Card>
          </div>

          <Card className="mt-5" title="Summary" pad={false}>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Job worker</th>
                    <th className="num">Issued</th>
                    <th className="num">Received</th>
                    <th className="num">Rejected</th>
                    <th className="num">Reject %</th>
                    <th className="num">Still out</th>
                    {money && (
                      <>
                        <th className="num">Total payment</th>
                        <th className="num">Paid</th>
                        <th className="num">Due</th>
                        <th className="num">Old balance</th>
                        <th />
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {vendors.map((v) => (
                    <tr key={v.slug}>
                      <td>
                        <Link className="font-medium hover:underline" href={href({ vendor: v.slug })}>
                          {v.name}
                        </Link>
                        {money && v.phone && <div className="text-xs text-ink-3">{v.phone}</div>}
                      </td>
                      <td className="num">{num(v.issued)}</td>
                      <td className="num">{num(v.received)}</td>
                      <td className="num">{num(v.rejected)}</td>
                      <td className="num">{pct(v.rejected / Math.max(1, v.received + v.rejected), 1)}</td>
                      <td className="num font-medium">{num(v.pending)}</td>
                      {money && (
                        <>
                          <td className="num">{inr(v.totalPayment)}</td>
                          <td className="num">{inr(v.paid)}</td>
                          <td className="num font-medium">{inr(v.due)}</td>
                          <td className="num">{v.oldBalance ? inr(v.oldBalance) : "–"}</td>
                          <td className="num">
                            <Link className="btn btn-sm" href={followUpHref(v.name, v.phone, v.pending, v.due)}>
                              Add call
                            </Link>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td className="px-2.5 py-2">All {vendors.length}</td>
                    <td className="num px-2.5">{num(totals.issued)}</td>
                    <td className="num px-2.5">{num(totals.received)}</td>
                    <td className="num px-2.5">{num(totals.rejected)}</td>
                    <td className="num px-2.5">{pct(totals.rejected / Math.max(1, totals.received + totals.rejected), 1)}</td>
                    <td className="num px-2.5">{num(totals.pending)}</td>
                    {money && (
                      <>
                        <td className="num px-2.5">{inr(totals.totalPayment)}</td>
                        <td className="num px-2.5">{inr(totals.paid)}</td>
                        <td className="num px-2.5">{inr(totals.due)}</td>
                        <td className="num px-2.5">{inr(totals.oldBalance)}</td>
                        <td />
                      </>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <Card className="mt-5" title="Every line of the sheet" subtitle="Casting and pieces per design" pad={false}>
            <JobLinesTable lines={lines} photos={photos} />
          </Card>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Pieces issued" value={num(vendor.issued)} note={`${num(vendor.received)} received back`} />
            <StatTile label="Still out" value={num(vendor.pending)} note={vendor.pending < 0 ? "more received than issued" : "to receive"} />
            <StatTile
              label="Rejected"
              value={num(vendor.rejected)}
              note={`${pct(vendor.rejected / Math.max(1, vendor.received + vendor.rejected), 1)} reject rate`}
              tone={vendor.rejected / Math.max(1, vendor.received + vendor.rejected) > 0.05 ? "warning" : undefined}
            />
            {money ? (
              <StatTile
                label="Payment due"
                value={inr(vendor.due)}
                note={vendor.oldBalance ? `incl. ${inr(vendor.oldBalance)} old balance` : `${inr(vendor.paid)} paid so far`}
              />
            ) : (
              <StatTile label="Lines" value={num(vendor.lines.length)} note="in the sheet" />
            )}
          </div>
          {money && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-ink-2">
              <span>
                Total payment {inr(vendor.totalPayment)} · paid {inr(vendor.paid)}
                {vendor.phone && ` · mobile ${vendor.phone}`}
              </span>
              <Link className="btn btn-sm" href={followUpHref(vendor.name, vendor.phone, vendor.pending, vendor.due)}>
                Add follow-up call
              </Link>
            </div>
          )}
          <Card className="mt-5" title={`${vendor.name}'s lines`} pad={false}>
            <VendorLinesTable lines={vendor.lines.slice().reverse()} photos={photos} money={money} />
          </Card>
        </>
      )}
      <LiveSheets />
    </>
  );
}

function followUpHref(name: string, phone: string, pending: number, due: number) {
  const p = new URLSearchParams({
    new: "1",
    name,
    phone,
    task: `Job work: ${pending > 0 ? `${pending} pieces still to come back` : "status of pieces"}. Payment due ${inr(due)}.`,
  });
  return `/tasks?${p}`;
}
