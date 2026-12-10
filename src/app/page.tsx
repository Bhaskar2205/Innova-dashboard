import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadJobWork, loadSampling } from "@/lib/live";
import { summarise } from "@/lib/sheets/sampling";
import { isOpen, isOverdue, rejectionRate, stageLoad, stoneNeeds, weeklySorted } from "@/lib/derive";
import { date, inr, inrShort, num, pct, todayIso } from "@/lib/format";
import { BarList, Card, Meter, SectionTitle, SourceBadge, StatTile, StatusPill } from "@/components/ui";
import { Icon } from "@/components/icons";
import { LineChart } from "@/components/line-chart";
import { ActionButton } from "@/components/client";
import { refreshSheets, toggleOpenItem } from "./actions";

export default async function Overview() {
  const db = await getDb();
  const [jw, sampling] = await Promise.all([loadJobWork(db), loadSampling(db)]);
  const today = todayIso();
  const trackerTab = sampling?.tabs.find((t) => t.ok && t.tab.kind === "tracker");
  const samples = trackerTab?.ok && trackerTab.tab.kind === "tracker" ? summarise(trackerTab.tab.data, today) : null;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const longDate = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(now);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

  const chips = [
    samples && { href: "/sampling", icon: "sampling", text: `${num(samples.inProgress)} samples in progress` },
    jw.ok && { href: "/job-workers", icon: "workers", text: `${num(jw.data.totals.pending)} pieces with job workers` },
    { href: "/tasks", icon: "calls", text: `${pendingCalls.length} follow-up call${pendingCalls.length === 1 ? "" : "s"} pending` },
    openItems.length > 0 && { href: "#open-items", icon: "check", text: `${openItems.length} open item${openItems.length === 1 ? "" : "s"}` },
  ].filter(Boolean) as { href: string; icon: string; text: string }[];

  return (
    <>
      <section className="hero relative mb-2 overflow-hidden rounded-3xl border border-border px-6 py-7 shadow-card md:px-9 md:py-9">
        <svg className="pointer-events-none absolute -bottom-24 right-40 hidden h-[240px] w-[240px] text-gold opacity-[0.2] lg:block" viewBox="0 0 100 100" aria-hidden>
          <path d="M28 22h44l14 19L50 86 14 41z" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M14 41h72M39 22l-6 19 17 45 17-45-6-19M33 41L50 22l17 19" fill="none" stroke="currentColor" strokeWidth="0.8" strokeLinejoin="round" />
        </svg>
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">{longDate} · Jaipur</div>
            <h1 className="font-display mt-2 text-[32px] font-semibold leading-tight md:text-[40px]">{greeting}</h1>
            <p className="mt-1.5 max-w-xl text-[14.5px] text-ink-2">Here is where production, sampling and job work stand today.</p>
          </div>
          <ActionButton action={refreshSheets}>Refresh sheets</ActionButton>
        </div>
        <div className="relative mt-6 flex flex-wrap gap-2">
          {chips.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/80 px-3.5 py-1.5 text-[13px] font-medium backdrop-blur transition-colors hover:bg-surface"
            >
              <Icon name={c.icon} size={15} className="text-accent" />
              {c.text}
            </Link>
          ))}
        </div>
      </section>

      <SectionTitle>Live from your sheets</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {samples ? (
          <>
            <StatTile icon="sampling" label="Samples in progress" value={num(samples.inProgress)} note={`${num(samples.ready)} ready to ship`} href="/sampling" />
            <StatTile
              icon="truck"
              label={`Samples delivered in ${MONTHS[Number(today.slice(5, 7)) - 1]}`}
              value={num(samples.thisMonth)}
              note={`${num(samples.delivered)} delivered in all`}
              href="/sampling"
            />
          </>
        ) : (
          <div className="col-span-2 rounded-2xl border border-border bg-surface px-5 py-4 text-sm shadow-card">
            <StatusPill tone="warning">Sampling sheet not linked</StatusPill>
            <p className="mt-1 text-ink-2">Add SHEET_SAMPLING to the settings or link it on Data &amp; setup.</p>
          </div>
        )}
        {jw.ok ? (
          <>
            <StatTile icon="workers" label="Pieces with job workers" value={num(jw.data.totals.pending)} note={`${jw.data.vendors.length} job workers`} href="/job-workers" />
            <StatTile icon="rupee" label="Payment due to job workers" value={inr(jw.data.totals.due)} note={`incl. ${inr(jw.data.totals.oldBalance)} old balance`} href="/job-workers" />
          </>
        ) : (
          <div className="col-span-2 rounded-2xl border border-border bg-surface px-5 py-4 text-sm shadow-card">
            <StatusPill tone="critical">Job-work sheet could not be read</StatusPill>
            <p className="mt-1 text-ink-2">{jw.error}</p>
          </div>
        )}
      </div>

      <SectionTitle aside={anySample ? <SourceBadge kind="sample" /> : <SourceBadge kind="yours" />}>Orders and production</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon="orders" label="Open orders" value={num(open.length)} note={`${num(open.reduce((a, o) => a + o.qty, 0))} pcs · ${inrShort(bookValue)}`} href="/orders" />
        <StatTile
          icon="alert"
          label="Late or at risk"
          value={`${late.length} late · ${atRisk.length} at risk`}
          note={late.length ? "needs attention" : "none late"}
          tone={late.length ? "critical" : "good"}
          href="/orders?status=attention"
        />
        <StatTile
          icon="gauge"
          label="Busiest stage"
          value={busiest ? pct(busiest.ratio) : "–"}
          note={busiest ? `${busiest.stage.name} of weekly capacity` : "add capacities"}
          tone={busiest && (busiest.ratio ?? 0) > 1 ? "critical" : busiest && (busiest.ratio ?? 0) > 0.9 ? "warning" : undefined}
          href="/production"
        />
        <StatTile
          icon="quality"
          label="QC rejection, last 4 weeks"
          value={pct(rejectionRate(db), 1)}
          note={short.length ? `${short.length} stone${short.length > 1 ? "s" : ""} short for open orders` : "stone stock covers open orders"}
          tone={short.length ? "warning" : undefined}
          href={short.length ? "/stones" : "/quality"}
        />
      </div>
      {anySample && <p className="mt-2 text-[12.5px] text-ink-3">Orders, production, stones and quality still hold the demo&apos;s sample figures until you replace them on Data &amp; setup.</p>}

      <div className="mt-8 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card
          title="Weekly output"
          subtitle={
            lastWeek
              ? `Pieces cast, passed QC and dispatched each week · ${num(lastWeek.dispatched)} dispatched in the week of ${date(lastWeek.weekStart, true)}`
              : "Pieces cast, passed QC and dispatched each week"
          }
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

        <Card title="Where samples are waiting" subtitle="Samples in progress, at their next step" actions={<Link className="btn btn-sm" href="/sampling">Open sampling</Link>}>
          {samples ? (
            <BarList rows={samples.waiting.filter((w) => w.count > 0).map((w) => ({ label: w.name, value: w.count, href: "/sampling" }))} />
          ) : (
            <p className="text-sm text-ink-2">Link the sampling sheet to see this.</p>
          )}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <Card title="Pieces pending with each job worker" subtitle="Issued, not yet received back" actions={<SourceBadge kind="live" />}>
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

        {openItems.length > 0 && (
          <Card className="scroll-mt-6" id="open-items" title="Open items" subtitle="Decisions and files still waiting, from the chat history" actions={<Link className="btn btn-sm" href="/setup">Manage</Link>}>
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
      </div>
    </>
  );
}
