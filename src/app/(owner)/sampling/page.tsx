import Link from "next/link";
import { requirePage } from "@/lib/viewer";
import { sheetAccessFor } from "@/lib/staff-access";
import { getDb } from "@/lib/db";
import { loadSampling, type SamplingTabResult } from "@/lib/live";
import { photoMaps, skuKey } from "@/lib/photos";
import { date, num, todayIso } from "@/lib/format";
import { sheetUrl } from "@/lib/sheets/fetch";
import { nice, summarise, type PlainTable, type SampleStones, type StoneNeed, type TrackerData } from "@/lib/sheets/sampling";
import { BarList, Card, Empty, ErrorBox, PageHeader, SourceBadge, StatTile, Tabs } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { ColumnChart } from "@/components/column-chart";
import { SampleTable, type SampleRow } from "@/components/sample-table";
import { StoneShape } from "@/components/jewel";
import { LiveSheets } from "@/components/live-sheets";
import { refreshSheets } from "@/app/actions";

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function SamplingPage({ searchParams }: PageProps<"/sampling">) {
  const v = await requirePage("sampling");
  const sp = await searchParams;
  const db = await getDb();
  const loaded = await loadSampling(db);

  if (!loaded) {
    return (
      <>
        <PageHeader eyebrow="Live from Google Sheets" title="Sampling" />
        <Empty>
          No sampling sheet is linked. Add <code>SHEET_SAMPLING</code> to the settings, or link it on <Link href="/setup" className="underline">Data &amp; setup</Link>.
        </Empty>
      </>
    );
  }

  const { source, tabs } = loaded;
  const ofKind = <K extends string>(k: K) => tabs.find((t) => t.ok && t.tab.kind === k);
  const tracker = ofKind("tracker");
  const summary = ofKind("stone-summary");
  const details = ofKind("stone-details");
  const others = tabs.filter((t) => !t.ok || t.tab.kind === "table");

  const views = [
    ...(tracker ? [{ key: "samples", label: "Samples", gid: tracker.gid }] : []),
    ...(summary || details ? [{ key: "stones", label: "Stones needed", gid: (summary ?? details)!.gid }] : []),
    ...others.map((t) => ({ key: t.gid, label: nice(t.name), gid: t.gid })),
  ];
  const active = views.find((v) => v.key === sp.tab) ?? views[0];
  const brand = typeof sp.brand === "string" ? sp.brand : "";

  return (
    <>
      <PageHeader
        eyebrow="Live from Google Sheets"
        title="Sampling"
        badge={<SourceBadge kind="live" />}
        subtitle="New designs being sampled for each brand: which step each sample is at, what is ready to ship, and what has been delivered."
        actions={
          <>
            {/* Changes are made here, in the dashboard's own copy of the sheet grid, which writes straight into Google. */}
            {(v.role === "owner" || sheetAccessFor(v.me, v.areas, source)) && (
              <Link className="btn btn-sm btn-primary" href="/sampling/new">
                + New order
              </Link>
            )}
            {(v.role === "owner" || sheetAccessFor(v.me, v.areas, source)) && (
              <Link className="btn btn-sm" href={`/sheets/${source.id}${active?.gid ? `?tab=${active.gid}` : ""}`}>
                {v.role === "owner" || sheetAccessFor(v.me, v.areas, source)?.mode === "all" || sheetAccessFor(v.me, v.areas, source)?.cols.length ? "Edit sheet" : "See sheet"}
              </Link>
            )}
            {v.role === "owner" && (
              <a className="btn btn-sm" href={sheetUrl(source.spreadsheetId, active?.gid)} target="_blank" rel="noreferrer">
                Open in Google ↗
              </a>
            )}
            <ActionButton action={refreshSheets.bind(null, { kinds: ["sampling"] })}>Refresh</ActionButton>
          </>
        }
      />
      {views.length > 1 && <Tabs items={views.map((v) => ({ href: v.key === views[0].key ? "/sampling" : `/sampling?tab=${v.key}`, label: v.label, active: v.key === active?.key }))} />}

      {!active ? (
        <Empty>No tabs are picked for the sampling sheet. Choose tabs on Data &amp; setup.</Empty>
      ) : active.key === "samples" && tracker?.ok && tracker.tab.kind === "tracker" ? (
        <SamplesView data={tracker.tab.data} brand={brand} owner={v.role === "owner"} />
      ) : active.key === "stones" ? (
        <StonesView
          summary={summary?.ok && summary.tab.kind === "stone-summary" ? summary.tab.data : []}
          details={details?.ok && details.tab.kind === "stone-details" ? details.tab.data : []}
          owner={v.role === "owner"}
        />
      ) : (
        <OtherTab tab={tabs.find((t) => t.gid === active.key)!} />
      )}
      <LiveSheets />
    </>
  );
}

async function SamplesView({ data, brand, owner }: { data: TrackerData; brand: string; owner: boolean }) {
  const today = todayIso();
  const s = summarise(data, today);
  const maps = await photoMaps();
  // The sampling sheet's own picture first, else the same SKU's picture from a batch sheet.
  const photoFor = (sku: string) => maps.samples[skuKey(sku)] ?? maps.skus[skuKey(sku)];
  const queue = [...s.waiting].sort((a, b) => b.count - a.count)[0];
  const activeBrands = s.brands.filter((b) => b.inProgress + b.ready > 0);

  const rows: SampleRow[] = data.samples.map((x) => ({
    key: x.key,
    sku: x.sku,
    vendorSku: x.vendorSku,
    brand: x.brand,
    collection: x.collection,
    product: x.product,
    metal: x.metal,
    size: x.size,
    plating: x.plating,
    stones: [...x.stones, x.enamel && `${x.enamel} enamel`].filter(Boolean).join(", "),
    track: x.stages.map((st) => ({ done: "d", doing: "w", todo: "t", skip: "s", cancel: "c" })[st.state]).join(""),
    done: x.done,
    total: x.total,
    next: x.waitingFor ? `${x.waitingFor.name}${x.waitingFor.note ? ` (${x.waitingFor.note})` : ""}` : "",
    state: x.state,
    deliveredOn: x.deliveredOn ? date(x.deliveredOn, true) : "",
    updates: x.updates,
    photo: x.sku ? photoFor(x.sku) : undefined,
  }));
  // In progress first (furthest along first), then ready, delivered (newest first), then the rest.
  const order = { ready: 0, "in-progress": 1, delivered: 2, cancelled: 3, ignored: 4, hidden: 5 };
  rows.sort((a, b) => order[a.state] - order[b.state] || (a.state === "delivered" ? b.deliveredOn.localeCompare(a.deliveredOn) : b.done - a.done));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon="sampling" label="Samples in progress" value={num(s.inProgress)} note={`across ${activeBrands.length} brands`} />
        <StatTile icon="check" label="Ready to ship" value={num(s.ready)} note="every step done" tone={s.ready ? "good" : undefined} />
        <StatTile icon="clock" label={queue?.count ? `Waiting for ${queue.name}` : "Biggest queue"} value={num(queue?.count ?? 0)} note="the biggest queue right now" />
        <StatTile icon="truck" label={`Delivered in ${MONTH[Number(today.slice(5, 7)) - 1]}`} value={num(s.thisMonth)} note={`${num(s.delivered)} delivered in all`} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Card title="Where samples are waiting" subtitle="Samples in progress, counted at their next step">
          <BarList rows={s.waiting.map((w) => ({ label: w.name, value: w.count }))} />
        </Card>
        <Card title="Delivered each month" subtitle="Samples marked DELIVERED, by delivery date">
          <ColumnChart
            label="Delivered"
            data={s.perMonth.map((m) => ({ key: m.month, label: MONTH[Number(m.month.slice(5)) - 1], value: m.count, detail: m.month.slice(0, 4) }))}
            note={s.undated ? `${num(s.undated)} delivered without a date` : undefined}
          />
        </Card>
        <Card title="Open samples by brand" subtitle="In progress or ready to ship. Click a brand to list its samples." className="lg:col-span-2 xl:col-span-1">
          <BarList
            rows={activeBrands.map((b) => ({
              label: b.brand,
              value: b.inProgress + b.ready,
              note: `${b.inProgress} in progress · ${b.ready} ready · ${b.delivered} delivered`,
              href: `/sampling?brand=${encodeURIComponent(b.brand)}#samples`,
            }))}
          />
        </Card>
      </div>

      <section id="samples" className="mt-5 scroll-mt-6">
        <Card title="Samples" subtitle={`${num(s.total)} rows in the tracker. Steps come from the sheet's columns; a name in a step means someone is working on it.`} pad={false}>
          <SampleTable rows={rows} steps={data.stageNames} brands={s.brands.map((b) => b.brand)} initialBrand={brand} linkSkus={owner} />
        </Card>
      </section>
    </>
  );
}

function StonesView({ summary, details, owner }: { summary: StoneNeed[]; details: SampleStones[]; owner: boolean }) {
  const total = summary.reduce((a, x) => a + x.qty, 0);
  const byShape = new Map<string, number>();
  for (const x of summary) byShape.set(x.shape.toUpperCase(), (byShape.get(x.shape.toUpperCase()) ?? 0) + x.qty);
  const shapes = [...byShape.entries()].sort((a, b) => b[1] - a[1]);
  const biggest = [...summary].sort((a, b) => b.qty - a.qty)[0];
  const detailStones = details.reduce((a, d) => a + d.stones.reduce((x, y) => x + y.qty, 0), 0);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon="stones" label="Stones needed" value={num(total)} note={`${summary.length} shape and size lines`} />
        <StatTile icon="gauge" label="Shapes" value={num(shapes.length)} note={shapes[0] ? `most: ${nice(shapes[0][0])}` : undefined} />
        <StatTile icon="box" label="Biggest single need" value={biggest ? num(biggest.qty) : "–"} note={biggest ? `${biggest.shape} ${biggest.size}` : undefined} />
        <StatTile icon="sampling" label="Samples with stone lists" value={num(details.length)} note={`${num(detailStones)} stones listed`} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.2fr]">
        <Card title="Stones needed by shape" subtitle="All sizes added together, from STONE Summary">
          {shapes.length ? (
            <BarList
              rows={shapes.map(([shape, qty]) => ({
                label: (
                  <span className="inline-flex items-center gap-2">
                    <StoneShape shape={shape} className="text-ink-3" />
                    {nice(shape)}
                  </span>
                ),
                value: qty,
              }))}
            />
          ) : (
            <p className="text-sm text-ink-2">No STONE Summary tab picked.</p>
          )}
        </Card>
        <Card title="By shape and size" pad={false}>
          <div className="max-h-[440px] overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Shape</th>
                  <th>Size (mm)</th>
                  <th className="num">Qty</th>
                </tr>
              </thead>
              <tbody>
                {[...summary]
                  .sort((a, b) => a.shape.localeCompare(b.shape) || b.qty - a.qty)
                  .map((x, i) => (
                    <tr key={i}>
                      <td>
                        <span className="inline-flex items-center gap-2">
                          <StoneShape shape={x.shape} className="text-ink-3" />
                          {x.shape}
                        </span>
                      </td>
                      <td className="tnum text-ink-2">{x.size}</td>
                      <td className="num">{num(x.qty)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {details.length > 0 && (
        <Card className="mt-5" title="Stones for each sample" subtitle="From STONE DETAILS" pad={false}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Sample</th>
                  <th>Brand</th>
                  <th className="num">Order</th>
                  <th>Stones (shape, size in mm, quantity)</th>
                </tr>
              </thead>
              <tbody>
                {details.map((d) => (
                  <tr key={d.sku}>
                    <td className="whitespace-nowrap font-medium">
                      {owner ? (
                        <Link href={`/sku/${encodeURIComponent(d.sku)}`} className="text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid">
                          {d.sku}
                        </Link>
                      ) : (
                        d.sku
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      {d.brand}
                      <div className="text-[12px] text-ink-3">{d.product}</div>
                    </td>
                    <td className="num">{d.order === null ? "–" : num(d.order)}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {d.stones.map((st, i) => (
                          <span key={i} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[12px]">
                            <StoneShape shape={`${st.shape} ${st.name}`} size={13} className="text-ink-3" />
                            {st.name && <span>{st.name}</span>}
                            <span className="text-ink-2">
                              {st.shape} {st.size}
                            </span>
                            <span className="tnum font-medium">×{st.qty}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

function OtherTab({ tab }: { tab: SamplingTabResult }) {
  if (!tab.ok) return <ErrorBox title={`Could not read ${tab.name}`} message={tab.error} />;
  if (tab.tab.kind !== "table") return null;
  const t: PlainTable = tab.tab.data;
  return (
    <Card title={nice(tab.name)} subtitle={`${num(t.rows.length + t.more)} rows, as written in the sheet`} pad={false}>
      {t.rows.length ? (
        <div className="max-h-[70vh] overflow-auto">
          <table className="table">
            <thead>
              <tr>
                {t.header.map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} className={/^-?[\d,.]+$/.test(c) ? "num" : c.length > 28 ? "min-w-[220px]" : "whitespace-nowrap"}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-6 pb-6 text-sm text-ink-2">This tab is empty.</p>
      )}
      {t.more > 0 && <p className="border-t border-line px-6 py-3 text-[12.5px] text-ink-3">{num(t.more)} more rows are in the sheet. Open the sheet to see them.</p>}
    </Card>
  );
}
