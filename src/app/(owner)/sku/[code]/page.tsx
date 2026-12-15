import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { BATCH_STEPS } from "@/lib/sheets/batch";
import { skuStatus, type SkuRow } from "@/lib/sku-status";
import { smallPhoto } from "@/lib/photo-url";
import { keyLabel } from "@/lib/sheet-grid";
import { num } from "@/lib/format";
import { viewer } from "@/lib/viewer";
import { Card, Empty, PageHeader, StatusPill } from "@/components/ui";

/**
 * One SKU's complete status (owner only): where it is now and for how long, its progress
 * through every batch it's in, its sample's steps, every sheet row it appears in, and who
 * changed what. SKU codes across the dashboard link here.
 */

// The columns worth showing from a sheet row, in this order, when the tab has them.
const SHOW = ["SKU", "BRAND SKU", "INNOV CREATON SKU", "DYE NO", "BRAND", "COLLECTION", "PRODUCT", "METAL", "ORDER", "QTY", "STATUS", "STEP", "ASSIGNED TO", "STEP DATE"];

const SAMPLE_STATE: Record<string, { label: string; tone: "good" | "warning" | "neutral" | "critical" }> = {
  "in-progress": { label: "In progress", tone: "warning" },
  ready: { label: "Ready to ship", tone: "good" },
  delivered: { label: "Delivered", tone: "good" },
  cancelled: { label: "Cancelled", tone: "critical" },
  ignored: { label: "Not tracked", tone: "neutral" },
  hidden: { label: "Hidden", tone: "neutral" },
};

function timingPill(r: SkuRow) {
  const t = r.timing;
  if (!t) return null;
  if (t.state === "late") return <StatusPill tone="critical">Late · day {t.days} of {t.limit}</StatusPill>;
  if (t.state === "due") return <StatusPill tone="warning">{t.call ? "Near limit · call today" : "Last day"} · day {t.days} of {t.limit}</StatusPill>;
  return <StatusPill tone="good">On time · day {t.days} of {t.limit}</StatusPill>;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function SkuPage({ params }: PageProps<"/sku/[code]">) {
  const v = await viewer();
  if (v?.role !== "owner") redirect("/staff");
  const code = decodeURIComponent((await params).code).trim().slice(0, 80);
  const db = await getDb();
  const st = await skuStatus(db, code);

  const first = st.batches[0]?.sku;
  const sample = st.samples[0]?.sample;
  const info = [
    first?.product || sample?.product || st.photo?.product,
    first?.collection || sample?.collection || st.photo?.collection,
    sample?.brand,
    first?.metal || sample?.metal || st.photo?.metal,
  ].filter(Boolean);
  const found = st.batches.length + st.samples.length + st.rows.length > 0;
  const cur = st.current;

  return (
    <>
      <PageHeader eyebrow="SKU status" title={st.code} subtitle={info.length ? info.join(" · ") : undefined} actions={<Link className="btn btn-sm" href={`/find?by=sku&q=${encodeURIComponent(st.code)}`}>Search all sheets</Link>} />

      {!found ? (
        <Empty>
          “{st.code}” isn&apos;t in any linked sheet right now. Check the spelling, or <Link className="text-accent underline" href={`/find?q=${encodeURIComponent(st.code)}`}>search for it</Link>.
        </Empty>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-[280px_1fr]">
            <div className="overflow-hidden rounded-2xl border border-border bg-white shadow-card">
              {st.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={smallPhoto(st.photo.url, 480)} alt={st.code} className="aspect-square w-full object-contain p-4" />
              ) : (
                <div className="flex aspect-square items-center justify-center text-[13px] text-ink-3">No photo yet</div>
              )}
            </div>

            <Card title="Where it is now">
              <dl className="grid gap-x-6 gap-y-3 text-[14px] sm:grid-cols-2">
                {cur ? (
                  <>
                    <div>
                      <dt className="text-[12px] text-ink-3">Step</dt>
                      <dd className="font-medium">
                        {cur.step}
                        {cur.timing && <span className="font-normal text-ink-2"> · {cur.timing.department}</span>}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-ink-3">Assigned to</dt>
                      <dd className="font-medium">{cur.assigned || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-ink-3">In this step since</dt>
                      <dd>{cur.stepDate || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-ink-3">Time</dt>
                      <dd>{timingPill(cur) ?? <span className="text-ink-3">No day limit for this step</span>}</dd>
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2 text-ink-2">No STEP filled for this SKU yet. Add the STEP, ASSIGNED TO and STEP DATE columns on its sheet page to track it day by day.</div>
                )}
                {st.batches.map(({ ref, sku }) => (
                  <div key={ref.id} className="sm:col-span-2">
                    <dt className="text-[12px] text-ink-3">Batch {ref.name}</dt>
                    <dd>
                      <span className="font-medium">{sku.furthest < 0 ? "Not started" : BATCH_STEPS[sku.furthest]}</span>
                      <span className="text-ink-2">
                        {" "}
                        · {num(sku.pieces)} pcs
                        {sku.shippedQty ? ` · ${num(sku.shippedQty)} shipped` : ""}
                      </span>
                    </dd>
                  </div>
                ))}
                {st.samples.map(({ sample: s }) => (
                  <div key={s.key} className="sm:col-span-2">
                    <dt className="text-[12px] text-ink-3">Sample</dt>
                    <dd className="flex flex-wrap items-center gap-2">
                      <StatusPill tone={SAMPLE_STATE[s.state]?.tone ?? "neutral"}>{SAMPLE_STATE[s.state]?.label ?? s.state}</StatusPill>
                      {s.waitingFor && <span className="text-ink-2">waiting at {s.waitingFor.name}</span>}
                      {s.deliveredOn && <span className="text-ink-2">delivered {s.deliveredOn}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>

          {st.batches.map(({ ref, kind, sku }) => (
            <Card
              key={ref.id}
              title={`Production steps · ${ref.name}`}
              subtitle={`${kind === "brass" ? "Brass" : "Silver"} batch · ${num(sku.pieces)} pcs${sku.parts > 1 ? ` in ${sku.parts} parts` : ""}${sku.castWt ? ` · cast ${sku.castWt} g` : ""}`}
              actions={
                <Link className="btn btn-sm" href={`/${kind}?batch=${encodeURIComponent(ref.id)}`}>
                  Open batch
                </Link>
              }
            >
              <ol className="flex flex-wrap gap-1.5">
                {BATCH_STEPS.map((name, i) => {
                  const done = sku.done[i];
                  const here = i === sku.furthest;
                  return (
                    <li
                      key={name}
                      className={`rounded-full border px-2.5 py-1 text-[12.5px] ${here ? "border-[var(--gold-2)] bg-[rgba(216,174,99,0.22)] font-medium text-ink" : done ? "border-[rgba(46,125,50,0.35)] bg-[rgba(46,125,50,0.08)] text-ink" : "border-line text-ink-3"}`}
                    >
                      {done ? "✓ " : ""}
                      {name}
                    </li>
                  );
                })}
              </ol>
              {sku.lastEntry && <p className="mt-3 text-[12.5px] text-ink-3">Last entry: {sku.lastEntry}</p>}
            </Card>
          ))}

          {st.samples.map(({ sample: s, tab }) => (
            <Card key={s.key} title={`Sample steps · ${tab}`} subtitle={[s.brand, s.designer && `Designer ${s.designer}`, s.addedOn && `Added ${s.addedOn}`].filter(Boolean).join(" · ")}>
              <ol className="flex flex-wrap gap-1.5">
                {s.stages
                  .filter((g) => g.state !== "skip")
                  .map((g) => (
                    <li
                      key={g.name}
                      title={g.note}
                      className={`rounded-full border px-2.5 py-1 text-[12.5px] ${g.state === "doing" ? "border-[var(--gold-2)] bg-[rgba(216,174,99,0.22)] font-medium" : g.state === "done" ? "border-[rgba(46,125,50,0.35)] bg-[rgba(46,125,50,0.08)]" : g.state === "cancel" ? "border-[rgba(208,59,59,0.4)] text-critical-ink" : "border-line text-ink-3"}`}
                    >
                      {g.state === "done" ? "✓ " : ""}
                      {g.name}
                      {g.note && g.state === "doing" ? ` · ${g.note}` : ""}
                    </li>
                  ))}
              </ol>
              {s.updates && <p className="mt-3 text-[13px] text-ink-2">Updates: {s.updates}</p>}
            </Card>
          ))}

          <Card title="In your sheets" subtitle={`${st.rows.length} row${st.rows.length === 1 ? "" : "s"} with this SKU`} pad={false}>
            {st.rows.length === 0 ? (
              <p className="px-5 pb-5 text-[13px] text-ink-3 md:px-6">No sheet row names this SKU exactly.</p>
            ) : (
              <div className="divide-y divide-line">
                {st.rows.map((r) => {
                  const cols = SHOW.map((k) => r.keys.indexOf(k)).filter((c) => c >= 0 && (r.cells[c] ?? "").trim());
                  return (
                    <div key={`${r.source.id}-${r.tab.gid}-${r.rowNum}`} className="px-5 py-3 md:px-6">
                      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[13px]">
                        <b>{r.source.label}</b>
                        <span className="text-ink-3">
                          · {r.tab.name.trim()} · row {r.rowNum}
                        </span>
                        {timingPill(r)}
                        <Link className="ml-auto text-[12.5px] text-accent underline" href={`/sheets/${r.source.id}?tab=${encodeURIComponent(r.tab.gid)}&q=${encodeURIComponent(st.code)}`}>
                          Open in sheet
                        </Link>
                      </div>
                      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
                        {cols.map((c) => (
                          <div key={c}>
                            <dt className="inline text-ink-3">{keyLabel(r.keys[c])}: </dt>
                            <dd className="inline">{r.cells[c]}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card title="History" subtitle="Changes made in this app, newest first (edits typed straight into Google show in Google's own version history)" pad={false}>
            {st.history.length === 0 ? (
              <p className="px-5 pb-5 text-[13px] text-ink-3 md:px-6">No changes recorded in the app yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {st.history.slice(0, 100).map((e, n) => (
                  <li key={n} className="flex flex-wrap gap-x-2 px-5 py-2 text-[13px] md:px-6">
                    <span className="tnum text-ink-3">{when(e.at)}</span>
                    <b>{e.by}</b>
                    <span>
                      {keyLabel(e.col)}: {e.from || "empty"} → <b>{e.to || "empty"}</b>
                    </span>
                    <span className="text-ink-3">
                      ({e.sheet}, {e.tab}, row {e.row})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {st.problems.length > 0 && <p className="text-[12.5px] text-ink-3">Couldn&apos;t read just now: {st.problems.join("; ")}</p>}
        </div>
      )}
    </>
  );
}
