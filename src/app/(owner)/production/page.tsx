import { getDb } from "@/lib/db";
import { requirePage } from "@/lib/viewer";
import { stageLoad, weeklySorted } from "@/lib/derive";
import { date, num, pct, todayIso } from "@/lib/format";
import { Card, Meter, PageHeader, SourceBadge, StatusPill, DownloadLink } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { Field, Grid } from "@/components/fields";
import { LineChart } from "@/components/line-chart";
import { deleteWeekly, saveStage, saveWeekly } from "@/app/actions";
import type { WeeklyOutput } from "@/lib/types";

export default async function ProductionPage() {
  const owner = (await requirePage("production")).role === "owner";
  const db = await getDb();
  const load = stageLoad(db);
  const weekly = weeklySorted(db);

  return (
    <>
      <PageHeader
        eyebrow="Manage"
        title="Production"
        badge={<SourceBadge kind={db.meta.sample.orders ? "sample" : "yours"} />}
        subtitle="The 10 manufacturing stages, from design to dispatch. Pieces here now come from open orders at each stage; set each stage's weekly capacity to see where work is piling up."
      />

      <Card title="Stages" subtitle="Load = pieces at the stage now ÷ weekly capacity" pad={false}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Stage</th>
                <th>Done in-house or job work</th>
                <th>Unit</th>
                <th className="num">Orders</th>
                <th className="num">Pcs here</th>
                <th className="num">Capacity / week</th>
                <th className="min-w-[160px]">Load</th>
                <th className="num">Avg days</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {load.map(({ stage: s, pcs, orders, ratio }) => (
                <tr key={s.no}>
                  <td className="tnum text-ink-3">{s.no}</td>
                  <td>
                    <div className="font-medium">{s.name}</div>
                    <div className="max-w-[280px] text-xs text-ink-3">{s.what}</div>
                  </td>
                  <td className="text-ink-2">{s.mode}</td>
                  <td className="text-ink-2">{s.unit}</td>
                  <td className="num">{orders}</td>
                  <td className="num font-medium">{num(pcs)}</td>
                  <td className="num">{s.capacity ? num(s.capacity) : "–"}</td>
                  <td>
                    {ratio !== null ? (
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <Meter value={pcs} max={s.capacity ?? 1} />
                        </div>
                        <span className="tnum w-12 text-right text-[13px]">{pct(ratio)}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-ink-3">no capacity set</span>
                    )}
                    {ratio !== null && ratio > 1 && (
                      <div className="mt-1">
                        <StatusPill tone="critical">Over capacity</StatusPill>
                      </div>
                    )}
                  </td>
                  <td className="num">{s.avgDays}</td>
                  <td>
                    <FormDialog trigger="Edit" triggerClassName="btn btn-sm" title={`Edit stage ${s.no}`} action={saveStage}>
                      <input type="hidden" name="no" value={s.no} />
                      <Grid>
                        <Field label="Stage name" name="name" defaultValue={s.name} span2 />
                        <Field label="What happens" name="what" defaultValue={s.what} span2 />
                        <Field label="In-house / job work" name="mode" defaultValue={s.mode} />
                        <Field label="Unit" name="unit" defaultValue={s.unit} />
                        <Field label="Capacity (pcs / week)" name="capacity" type="number" defaultValue={s.capacity} hint="Leave empty if not limited" />
                        <Field label="Average days" name="avgDays" type="number" defaultValue={s.avgDays} />
                      </Grid>
                    </FormDialog>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card
          title="Weekly output"
          subtitle="Pieces cast, passed QC and dispatched"
          actions={db.meta.sample.weekly ? <SourceBadge kind="sample" /> : <SourceBadge kind="yours" />}
        >
          {weekly.length ? (
            <LineChart
              data={weekly.map((w) => ({ week: w.weekStart, cast: w.cast, qc: w.qcPassed, dispatched: w.dispatched }))}
              xKey="week"
              series={[
                { key: "cast", label: "Cast", color: "var(--series-1)" },
                { key: "qc", label: "QC passed", color: "var(--series-2)" },
                { key: "dispatched", label: "Dispatched", color: "var(--series-3)" },
              ]}
            />
          ) : (
            <p className="text-sm text-ink-2">No weeks logged yet.</p>
          )}
        </Card>

        <Card
          title="Log a week"
          subtitle="Enter totals for the week; logging the same week again updates it"
          actions={
            owner ? (
              <DownloadLink href="/export/weekly">
                Export CSV
              </DownloadLink>
            ) : undefined
          }
        >
          <WeeklyForm />
        </Card>
      </div>

      <Card className="mt-5" title="Weeks logged" pad={false}>
        <div className="max-h-[420px] overflow-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Week of</th>
                <th className="num">Cast</th>
                <th className="num">Set</th>
                <th className="num">QC passed</th>
                <th className="num">QC rejected</th>
                <th className="num">Reject %</th>
                <th className="num">Dispatched</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {weekly
                .slice()
                .reverse()
                .map((w) => (
                  <tr key={w.id}>
                    <td>{date(w.weekStart)}</td>
                    <td className="num">{num(w.cast)}</td>
                    <td className="num">{num(w.set)}</td>
                    <td className="num">{num(w.qcPassed)}</td>
                    <td className="num">{num(w.qcRejected)}</td>
                    <td className="num">{pct(w.qcRejected / Math.max(1, w.qcPassed + w.qcRejected), 1)}</td>
                    <td className="num">{num(w.dispatched)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <FormDialog trigger="Edit" triggerClassName="btn btn-sm" title={`Week of ${date(w.weekStart)}`} action={saveWeekly}>
                          <WeeklyFields w={w} />
                        </FormDialog>
                        {owner && (
                          <ActionButton
                            action={deleteWeekly.bind(null, w.id)}
                            confirmText={`Delete the week of ${date(w.weekStart)}?`}
                            className="btn btn-sm btn-ghost btn-danger"
                          >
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
      </Card>
    </>
  );
}

function WeeklyFields({ w }: { w?: WeeklyOutput }) {
  return (
    <Grid>
      {w && <input type="hidden" name="id" value={w.id} />}
      <Field label="Week starting (Monday)" name="weekStart" type="date" defaultValue={w?.weekStart ?? mondayOf(todayIso())} required span2 />
      <Field label="Pieces cast" name="cast" type="number" defaultValue={w?.cast} />
      <Field label="Pieces set" name="set" type="number" defaultValue={w?.set} />
      <Field label="QC passed" name="qcPassed" type="number" defaultValue={w?.qcPassed} />
      <Field label="QC rejected" name="qcRejected" type="number" defaultValue={w?.qcRejected} />
      <Field label="Dispatched" name="dispatched" type="number" defaultValue={w?.dispatched} span2 />
    </Grid>
  );
}

function WeeklyForm() {
  return (
    <FormDialog trigger="+ Log weekly output" triggerClassName="btn btn-primary" title="Log weekly output" action={saveWeekly}>
      <WeeklyFields />
    </FormDialog>
  );
}

function mondayOf(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}
