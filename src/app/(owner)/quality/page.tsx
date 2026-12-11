import { getDb } from "@/lib/db";
import { requirePage } from "@/lib/viewer";
import { qcByDefect, rejectionRate, weeklySorted } from "@/lib/derive";
import { date, num, pct, todayIso } from "@/lib/format";
import { BarList, Card, Empty, PageHeader, SourceBadge, StatTile, DownloadLink } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { DataList, Field, Grid } from "@/components/fields";
import { deleteQc, saveQc } from "@/app/actions";
import type { DB, QcEntry } from "@/lib/types";

export default async function QualityPage() {
  const owner = (await requirePage("qc")).role === "owner";
  const db = await getDb();
  const today = todayIso();
  const byDefect = qcByDefect(db.qc, today);
  const total = byDefect.reduce((a, d) => a + d.pcs, 0);
  const weekly = weeklySorted(db).slice(-8);
  const log = db.qc.slice().sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <PageHeader
        eyebrow="Manage"
        title="Quality"
        badge={<SourceBadge kind={db.meta.sample.qc ? "sample" : "yours"} />}
        subtitle="Log QC rejects as they happen, with the cause and the stage that caused them. The chart adds up the last four weeks."
        actions={
          <>
            {owner && (
              <DownloadLink href="/export/qc">
                Export CSV
              </DownloadLink>
            )}
            <FormDialog trigger="+ Log rejects" triggerClassName="btn btn-primary" title="Log QC rejects" action={saveQc}>
              <QcFields db={db} />
            </FormDialog>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Rejection rate, last 4 weeks" value={pct(rejectionRate(db), 1)} note="from weekly output" />
        <StatTile label="Rejects logged, last 4 weeks" value={num(total)} note="pieces" />
        <StatTile label="Top cause" value={byDefect[0]?.defect ?? "–"} note={byDefect[0] ? `${num(byDefect[0].pcs)} pcs · at ${byDefect[0].stage}` : undefined} />
        <StatTile label="Top cause share" value={byDefect[0] ? pct(byDefect[0].pcs / Math.max(1, total)) : "–"} note="of logged rejects" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Rejects by cause" subtitle="Pieces, last 4 weeks">
          {byDefect.length ? (
            <BarList rows={byDefect.map((d) => ({ label: d.defect, value: d.pcs, note: `Caused at ${d.stage}` }))} />
          ) : (
            <Empty>No rejects logged in the last 4 weeks.</Empty>
          )}
        </Card>
        <Card title="Weekly rejection rate" subtitle="QC rejected ÷ (passed + rejected)" pad={false}>
          <table className="table">
            <thead>
              <tr>
                <th>Week of</th>
                <th className="num">Rejected</th>
                <th className="num">Rate</th>
              </tr>
            </thead>
            <tbody>
              {weekly
                .slice()
                .reverse()
                .map((w) => (
                  <tr key={w.id}>
                    <td>{date(w.weekStart, true)}</td>
                    <td className="num">{num(w.qcRejected)}</td>
                    <td className="num">{pct(w.qcRejected / Math.max(1, w.qcPassed + w.qcRejected), 1)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card className="mt-5" title="QC log" pad={false}>
        {log.length === 0 ? (
          <div className="px-5 pb-5">
            <Empty>Nothing logged yet.</Empty>
          </div>
        ) : (
          <div className="max-h-[480px] overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Defect</th>
                  <th>Caused at</th>
                  <th className="num">Pcs</th>
                  <th>Order</th>
                  <th>Note</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {log.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{date(e.date)}</td>
                    <td className="font-medium">{e.defect}</td>
                    <td className="text-ink-2">{e.stage}</td>
                    <td className="num">{num(e.pcs)}</td>
                    <td>{e.orderId}</td>
                    <td className="max-w-[260px] text-ink-2">{e.note}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <FormDialog trigger="Edit" triggerClassName="btn btn-sm" title="Edit QC entry" action={saveQc}>
                          <QcFields db={db} entry={e} />
                        </FormDialog>
                        {owner && (
                          <ActionButton action={deleteQc.bind(null, e.id)} confirmText="Delete this QC entry?" className="btn btn-sm btn-ghost btn-danger">
                            Delete
                          </ActionButton>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function QcFields({ db, entry }: { db: DB; entry?: QcEntry }) {
  return (
    <Grid>
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <DataList id="defects" values={db.qc.map((q) => q.defect)} />
      <DataList id="stage-names" values={db.stages.map((s) => s.name)} />
      <DataList id="order-ids" values={db.orders.map((o) => o.id)} />
      <Field label="Date" name="date" type="date" defaultValue={entry?.date ?? todayIso()} required />
      <Field label="Rejected pieces" name="pcs" type="number" defaultValue={entry?.pcs} required />
      <label className="field col-span-2">
        Defect
        <input className="input" name="defect" list="defects" defaultValue={entry?.defect} required placeholder="Loose stone, porosity, plating peel…" />
      </label>
      <label className="field">
        Caused at stage
        <input className="input" name="stage" list="stage-names" defaultValue={entry?.stage} />
      </label>
      <label className="field">
        Order (optional)
        <input className="input" name="orderId" list="order-ids" defaultValue={entry?.orderId} />
      </label>
      <Field label="Note" name="note" defaultValue={entry?.note} span2 />
    </Grid>
  );
}
