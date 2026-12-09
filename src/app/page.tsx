import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadJobWork } from "@/lib/live";
import { isOpen, isOverdue, rejectionRate, stageLoad, stoneNeeds, weeklySorted } from "@/lib/derive";
import { date, inr, inrShort, num, pct, todayIso } from "@/lib/format";
import { BarList, Card, Meter, PageHeader, SourceBadge, StatTile, StatusPill } from "@/components/ui";
import { LineChart } from "@/components/line-chart";
import { ActionButton } from "@/components/client";
import { refreshSheets, toggleOpenItem } from "./actions";

export default async function Overview() {
  const db = await getDb();
  const jw = await loadJobWork(db);
  const today = todayIso();

  const open = db.orders.filter(isOpen);
  const late = open.filter((o) => o.status === "Late" || isOverdue(o, today));
  const atRisk = open.filter((o) => o.status === "At risk" && !late.includes(o));
  const bookValue = open.reduce((a, o) => a + o.value, 0);
  const load = stageLoad(db);
  const busiest = load.filter((l) => l.ratio !== null).sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0))[0];
  const weekly = weeklySorted(db);
  const lastWeek = weekly.at(-1);
  const short = stoneNeeds(db).filter((s) => s.shortfall > 0);
  const pendingCalls = db.tasks.filter((t) => t.status !== "Done");
  const openItems = db.openItems.filter((i) => !i.done);
  const anySample = Object.values(db.meta.sample).some(Boolean);

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={
          <>
            Innov Creation, Jaipur · {date(today)}.{" "}
            {anySample && "Orders, production, stones and quality still hold the demo's sample figures until you replace them."}
          </>
        }
        actions={<ActionButton action={refreshSheets}>Refresh sheets</ActionButton>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {jw.ok ? (
          <>
            <StatTile
              label="Pieces with job workers"
              value={num(jw.data.totals.pending)}
              note={`${jw.data.vendors.length} job workers · live`}
              href="/job-workers"
            />
            <StatTile
              label="Payment due to job workers"
              value={inr(jw.data.totals.due)}
              note={`incl. ${inr(jw.data.totals.oldBalance)} old balance`}
              href="/job-workers"
            />
          </>
        ) : (
          <div className="col-span-2 rounded-xl border border-border bg-surface px-4 py-3.5 text-sm">
            <StatusPill tone="critical">Job-work sheet could not be read</StatusPill>
            <p className="mt-1 text-ink-2">{jw.error}</p>
          </div>
        )}
        <StatTile
          label="Open orders"
          value={num(open.length)}
          note={`${num(open.reduce((a, o) => a + o.qty, 0))} pcs · ${inrShort(bookValue)}`}
          href="/orders"
        />
        <StatTile
          label="Late or at risk"
          value={`${late.length} late · ${atRisk.length} at risk`}
          note={late.length ? "needs attention" : "none late"}
          tone={late.length ? "critical" : "good"}
          href="/orders?status=attention"
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Busiest stage"
          value={busiest ? pct(busiest.ratio) : "–"}
          note={busiest ? `${busiest.stage.name} of weekly capacity` : "add capacities"}
          tone={busiest && (busiest.ratio ?? 0) > 1 ? "critical" : busiest && (busiest.ratio ?? 0) > 0.9 ? "warning" : undefined}
          href="/production"
        />
        <StatTile
          label="Dispatched last week"
          value={lastWeek ? num(lastWeek.dispatched) : "–"}
          note={lastWeek ? `week of ${date(lastWeek.weekStart, true)}` : "log weekly output"}
          href="/production"
        />
        <StatTile
          label="QC rejection, last 4 weeks"
          value={pct(rejectionRate(db), 1)}
          note={short.length ? `${short.length} stone${short.length > 1 ? "s" : ""} short for open orders` : "stone stock covers open orders"}
          tone={short.length ? "warning" : undefined}
          href={short.length ? "/stones" : "/quality"}
        />
        <StatTile
          label="Follow-up calls pending"
          value={num(pendingCalls.length)}
          note={`${openItems.length} open item${openItems.length === 1 ? "" : "s"} on setup`}
          href="/tasks"
        />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card
          title="Weekly output"
          subtitle="Pieces cast, passed QC and dispatched each week"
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
            <p className="text-sm text-ink-2">
              No weekly output yet. <Link href="/production" className="underline">Log a week</Link>.
            </p>
          )}
        </Card>

        <Card
          title="Pieces pending with each job worker"
          subtitle="Issued, not yet received back"
          actions={<SourceBadge kind="live" />}
        >
          {jw.ok ? (
            <BarList
              rows={jw.data.vendors
                .slice()
                .sort((a, b) => b.pending - a.pending)
                .map((v) => ({ label: v.name, value: v.pending, href: `/job-workers?vendor=${v.slug}`, note: `${inr(v.due)} payment due` }))}
            />
          ) : (
            <p className="text-sm text-ink-2">{jw.error}</p>
          )}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="Stage load this week" subtitle="Pieces at each stage against weekly capacity" actions={<Link className="btn btn-sm" href="/production">Open production</Link>}>
          <div className="space-y-2.5">
            {load.map((l) => (
              <div key={l.stage.no} className="grid grid-cols-[150px_1fr_112px] items-center gap-3 text-[13px]">
                <span className="truncate text-ink-2">
                  {l.stage.no}. {l.stage.name}
                </span>
                {l.stage.capacity ? <Meter value={l.pcs} max={l.stage.capacity} /> : <span className="text-xs text-ink-3">no capacity set</span>}
                <span className="tnum whitespace-nowrap text-right">
                  {num(l.pcs)}
                  {l.ratio !== null && <span className="text-ink-3"> · {pct(l.ratio)}</span>}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Late and at-risk orders" actions={<Link className="btn btn-sm" href="/orders">All orders</Link>} pad={false}>
          {late.length + atRisk.length ? (
            <div className="max-h-[360px] overflow-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Product</th>
                    <th className="num">Pcs</th>
                    <th>Due</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...late, ...atRisk].map((o) => (
                    <tr key={o.id}>
                      <td className="font-medium">{o.id}</td>
                      <td className="text-ink-2">
                        {o.product} · {o.metal}
                      </td>
                      <td className="num">{num(o.qty)}</td>
                      <td className="whitespace-nowrap">{date(o.dueDate, true)}</td>
                      <td>
                        <StatusPill tone={late.includes(o) ? "critical" : "warning"}>{late.includes(o) ? "Late" : "At risk"}</StatusPill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 pb-5 text-sm text-ink-2">Nothing late or at risk.</p>
          )}
        </Card>
      </div>

      {openItems.length > 0 && (
        <Card className="mt-5" title="Open items" subtitle="Decisions and files still waiting, from the chat history" actions={<Link className="btn btn-sm" href="/setup">Manage</Link>}>
          <ul className="space-y-2">
            {openItems.map((it) => (
              <li key={it.id} className="flex items-start gap-3 text-sm">
                <ActionButton action={toggleOpenItem.bind(null, it.id)} className="btn btn-sm" title="Mark done">
                  Done
                </ActionButton>
                <span className="pt-1">{it.text}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
