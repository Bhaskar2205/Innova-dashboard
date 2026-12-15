import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadJobWork, loadSampling } from "@/lib/live";
import { summarise } from "@/lib/sheets/sampling";
import { isOpen, isOverdue, rejectionRate, stageLoad, stoneNeeds, weeklySorted } from "@/lib/derive";
import { date, inr, inrShort, num, pct, todayIso } from "@/lib/format";
import { BarList, Card, Meter, SectionTitle, SourceBadge, StatTile, StatusPill } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Lozenge } from "@/components/jewel";
import { readPhotoIndex } from "@/lib/photos";
import { smallPhoto } from "@/lib/photo-url";
import { stockRows } from "@/lib/inventory";
import { LineChart } from "@/components/line-chart";
import { ActionButton } from "@/components/client";
import { LiveSheets } from "@/components/live-sheets";
import { refreshSheets, toggleOpenItem } from "@/app/actions";
import { waitingRequests } from "@/lib/staff-access";
import { opens, requirePage } from "@/lib/viewer";

/**
 * The overview. Staff who were given it see the same summary without money, and links only
 * to the tabs they have.
 */
export default async function Overview() {
  const v = await requirePage("overview");
  const owner = v.role === "owner";
  const to = (href: string) => (opens(v, href) ? href : undefined);
  const db = await getDb();
  const [jw, sampling, photoIndex] = await Promise.all([loadJobWork(db), loadSampling(db), readPhotoIndex()]);
  // A spread of designs from the photo library (only where photos have been synced).
  const allPhotos = Object.values(photoIndex?.skus ?? {}).filter((p) => p.url);
  const step = Math.max(1, Math.floor(allPhotos.length / 6));
  const showcase = allPhotos.filter((_, i) => i % step === 0).slice(0, 6);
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
  // What came in through the staff and client portals.
  const newRequests = db.requests.filter((r) => r.status === "New");
  const stock = stockRows(db);
  const lowStock = stock.filter((r) => r.low);
  const uncounted = stock.filter((r) => !r.lastMove).length;
  const istDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const staffToday = db.activity.filter((a) => a.role === "staff" && istDay(a.at) === today);
  const staffNames = new Set(staffToday.map((a) => a.by));

  const askingStaff = owner ? waitingRequests(db).length : 0;

  const chips = [
    askingStaff > 0 && { href: "/access", icon: "lock", text: `${askingStaff} staff access request${askingStaff === 1 ? "" : "s"}` },
    newRequests.length > 0 && { href: "/clients", icon: "inbox", text: `${newRequests.length} new client request${newRequests.length === 1 ? "" : "s"}` },
    samples && { href: "/sampling", icon: "sampling", text: `${num(samples.inProgress)} samples in progress` },
    jw.ok && { href: "/job-workers", icon: "workers", text: `${num(jw.data.totals.pending)} pieces with job workers` },
    { href: "/tasks", icon: "calls", text: `${pendingCalls.length} follow-up call${pendingCalls.length === 1 ? "" : "s"} pending` },
    owner && openItems.length > 0 && { href: "#open-items", icon: "check", text: `${openItems.length} open item${openItems.length === 1 ? "" : "s"}` },
  ].filter((c) => c && (c.href.startsWith("#") || opens(v, c.href))) as { href: string; icon: string; text: string }[];

  return (
    <>
      <section className="onyx-panel relative mb-2 overflow-hidden rounded-3xl px-6 py-8 shadow-lift md:px-10 md:py-10">
        <div
          className="jaali pointer-events-none absolute inset-0 opacity-[0.13]"
          style={{ maskImage: "linear-gradient(100deg, transparent 30%, black 75%)", WebkitMaskImage: "linear-gradient(100deg, transparent 30%, black 75%)" }}
          aria-hidden
        />
        <svg className="pointer-events-none absolute right-10 top-1/2 hidden h-[230px] w-[230px] -translate-y-1/2 lg:block xl:right-20" viewBox="0 0 120 120" aria-hidden>
          <defs>
            <linearGradient id="hero-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f7e8c4" />
              <stop offset="0.5" stopColor="#d8ae63" />
              <stop offset="1" stopColor="#a3762a" />
            </linearGradient>
            <linearGradient id="hero-facet" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#d8ae63" stopOpacity="0.32" />
              <stop offset="1" stopColor="#d8ae63" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <g fill="none" stroke="url(#hero-gold)" strokeLinejoin="round">
            <path d="M34 34h52l18 24-44 50-44-50z" strokeWidth="1.6" fill="url(#hero-facet)" />
            <path d="M16 58h88" strokeWidth="1.2" />
            <path d="M47 34l-8 24 21 50 21-50-8-24M39 58L60 34l21 24M34 34l5 24M86 34l-5 24" strokeWidth="0.9" />
          </g>
          <g fill="#f7e8c4">
            <path d="M100 18l1.6 4.4L106 24l-4.4 1.6L100 30l-1.6-4.4L94 24l4.4-1.6z" />
            <path d="M22 86l1 2.8 2.8 1-2.8 1-1 2.8-1-2.8-2.8-1 2.8-1z" opacity="0.8" />
            <path d="M108 80l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" opacity="0.7" />
          </g>
        </svg>
        <div className="relative max-w-2xl">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-2">
            <Lozenge size={6} />
            {longDate} · Jaipur
          </div>
          <h1 className="font-display mt-3 text-[40px] font-semibold leading-[1.05] text-onyx-ink md:text-[54px]">
            {greeting}<span className="text-gold-leaf">.</span>
          </h1>
          <p className="mt-2 max-w-xl text-[14.5px] leading-relaxed text-onyx-ink-2">Here is where sampling, production and job work stand at Innov Creaton today.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            {chips.map((c) => (
              <Link
                key={c.href}
                href={c.href}
                className="inline-flex items-center gap-2 rounded-full border border-[rgba(216,174,99,0.35)] bg-[rgba(255,255,255,0.04)] px-3.5 py-1.5 text-[13px] font-medium text-onyx-ink transition-colors hover:border-gold-2 hover:bg-[rgba(216,174,99,0.12)]"
              >
                <Icon name={c.icon} size={15} className="text-gold-2" />
                {c.text}
              </Link>
            ))}
          </div>
        </div>
        <div className="relative mt-6 md:absolute md:right-8 md:top-8 md:mt-0">
          <ActionButton action={refreshSheets.bind(null, { kinds: ["jobwork", "sampling"] })} className="btn btn-gold btn-sm">
            Refresh sheets
          </ActionButton>
        </div>
      </section>

      <SectionTitle>Live from your sheets</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {samples ? (
          <>
            <StatTile icon="sampling" label="Samples in progress" value={num(samples.inProgress)} note={`${num(samples.ready)} ready to ship`} href={to("/sampling")} />
            <StatTile
              icon="truck"
              label={`Samples delivered in ${MONTHS[Number(today.slice(5, 7)) - 1]}`}
              value={num(samples.thisMonth)}
              note={`${num(samples.delivered)} delivered in all`}
              href={to("/sampling")}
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
            <StatTile icon="workers" label="Pieces with job workers" value={num(jw.data.totals.pending)} note={`${jw.data.vendors.length} job workers`} href={to("/job-workers")} />
            {owner && <StatTile icon="rupee" label="Payment due to job workers" value={inr(jw.data.totals.due)} note={`incl. ${inr(jw.data.totals.oldBalance)} old balance`} href="/job-workers" />}
          </>
        ) : (
          <div className="col-span-2 rounded-2xl border border-border bg-surface px-5 py-4 text-sm shadow-card">
            <StatusPill tone="critical">Job-work sheet could not be read</StatusPill>
            <p className="mt-1 text-ink-2">{jw.error}</p>
          </div>
        )}
      </div>

      <SectionTitle aside={owner && <Link href="/portals" className="text-[13px] font-medium text-accent hover:underline">How portals work →</Link>}>{owner ? "From your portals" : "Requests and stock"}</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon="inbox"
          label="New client requests"
          value={num(newRequests.length)}
          note={newRequests.length ? (to("/clients") ? `latest from ${newRequests.at(-1)!.clientName}` : "waiting for a reply") : "nothing waiting"}
          tone={newRequests.length ? "warning" : undefined}
          href={to("/clients")}
        />
        <StatTile
          icon="box"
          label="Stock running low"
          value={num(lowStock.length)}
          note={
            lowStock.length
              ? lowStock.slice(0, 2).map((r) => r.item.name).join(", ") + (lowStock.length > 2 ? "…" : "")
              : !db.inventory.length
                ? "add items on Inventory"
                : uncounted
                  ? `${num(uncounted)} items not counted yet`
                  : "all above reorder level"
          }
          tone={lowStock.length ? "critical" : undefined}
          href={to("/inventory")}
        />
        {owner && (
          <>
            <StatTile icon="pen" label="Staff entries today" value={num(staffToday.length)} note={staffNames.size ? `by ${[...staffNames].slice(0, 3).join(", ")}` : "none yet today"} href="/team" />
            <StatTile
              icon="portal"
              label="People with access"
              value={num(db.staff.filter((x) => x.active).length + db.clients.filter((c) => c.active).length)}
              note={`${num(db.staff.filter((x) => x.active).length)} staff · ${num(db.clients.filter((c) => c.active).length)} client${db.clients.filter((c) => c.active).length === 1 ? "" : "s"}`}
              href="/portals"
            />
          </>
        )}
      </div>

      {showcase.length > 0 && to("/product-photos") && (
        <>
          <SectionTitle aside={<Link href="/product-photos" className="text-[13px] font-medium text-accent hover:underline">View all {num(allPhotos.length)} designs →</Link>}>
            From the design library
          </SectionTitle>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {showcase.map((p) => (
              <Link
                key={p.sku}
                href={owner ? `/sku/${encodeURIComponent(p.sku)}` : "/product-photos"}
                title={owner ? `${p.sku}: see its full status` : undefined}
                className="group overflow-hidden rounded-2xl border border-border bg-surface shadow-card transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="aspect-square bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={smallPhoto(p.url, 480)} alt={p.sku} loading="lazy" decoding="async" className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.04]" />
                </div>
                <div className="border-t border-line px-3 py-2">
                  <div className={`truncate text-[12.5px] font-medium ${owner ? "text-accent" : ""}`}>{p.sku}</div>
                  <div className="truncate text-[11.5px] text-ink-3">{p.collection || p.product || (p.metal === "BRASS" ? "Brass" : "Silver")}</div>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      <SectionTitle aside={anySample ? <SourceBadge kind="sample" /> : <SourceBadge kind="yours" />}>Orders and production</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon="orders" label="Open orders" value={num(open.length)} note={`${num(open.reduce((a, o) => a + o.qty, 0))} pcs${owner ? ` · ${inrShort(bookValue)}` : ""}`} href={to("/orders")} />
        <StatTile
          icon="alert"
          label="Late or at risk"
          value={`${late.length} late`}
          note={`${atRisk.length} more at risk${late.length ? " · needs attention" : ""}`}
          tone={late.length ? "critical" : "good"}
          href={to("/orders?status=attention")}
        />
        <StatTile
          icon="gauge"
          label="Busiest stage"
          value={busiest ? pct(busiest.ratio) : "–"}
          note={busiest ? `${busiest.stage.name} of weekly capacity` : "add capacities"}
          tone={busiest && (busiest.ratio ?? 0) > 1 ? "critical" : busiest && (busiest.ratio ?? 0) > 0.9 ? "warning" : undefined}
          href={to("/production")}
        />
        <StatTile
          icon="quality"
          label="QC rejection, 4 weeks"
          value={pct(rejectionRate(db), 1)}
          note={short.length ? `${short.length} stone${short.length > 1 ? "s" : ""} short for open orders` : "stone stock covers open orders"}
          tone={short.length ? "warning" : undefined}
          href={to(short.length ? "/stones" : "/quality")}
        />
      </div>
      {owner && anySample && <p className="mt-2 text-[12.5px] text-ink-3">Orders, production, stones and quality still hold the demo&apos;s sample figures until you replace them on Data &amp; setup.</p>}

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
              No weekly output yet.{" "}
              {to("/production") && (
                <Link href="/production" className="underline">
                  Log a week
                </Link>
              )}
            </p>
          )}
        </Card>

        <Card title="Where samples are waiting" subtitle="Samples in progress, at their next step" actions={to("/sampling") && <Link className="btn btn-sm" href="/sampling">Open sampling</Link>}>
          {samples ? (
            <BarList rows={samples.waiting.filter((w) => w.count > 0).map((w) => ({ label: w.name, value: w.count, href: to("/sampling") }))} />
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
                .map((w) => ({ label: w.name, value: w.pending, href: to(`/job-workers?vendor=${w.slug}`), note: owner ? `${inr(w.due)} payment due` : undefined }))}
            />
          ) : (
            <p className="text-sm text-ink-2">{jw.error}</p>
          )}
        </Card>
        <Card title="Late and at-risk orders" actions={to("/orders") && <Link className="btn btn-sm" href="/orders">All orders</Link>} pad={false}>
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
        <Card title="Stage load this week" subtitle="Pieces at each stage against weekly capacity" actions={to("/production") && <Link className="btn btn-sm" href="/production">Open production</Link>}>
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

        {owner && openItems.length > 0 && (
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
      <LiveSheets />
    </>
  );
}
