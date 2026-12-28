import { Fragment } from "react";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { batchList, loadBatch } from "@/lib/live";
import { photoMaps, skuKey } from "@/lib/photos";
import { sheetUrl } from "@/lib/sheets/fetch";
import { BATCH_STEPS, type StepMetal } from "@/lib/sheets/batch";
import { num, pct } from "@/lib/format";
import { Card, Empty, ErrorBox, PageHeader, SourceBadge } from "./ui";
import { BatchStatCards, MetalByStep } from "./batch-stats";
import { LiveSheets } from "./live-sheets";
import { ActionButton } from "./client";
import { SkuTable } from "./tables";
import { BatchPicker } from "./batch-picker";
import { refreshSheets } from "@/app/actions";

/** owner: SKU codes link to their full status page, and Open tab opens the Google Sheet. Staff get neither. */
export async function BatchView({ kind, batchId, owner = false }: { kind: "silver" | "brass"; batchId?: string; owner?: boolean }) {
  const db = await getDb();
  const list = batchList(db, kind);
  const title = kind === "silver" ? "Silver batches" : "Brass batches";
  const ref = list.find((b) => b.id === batchId) ?? list[0];

  const header = (
    <PageHeader
      eyebrow="Live from Google Sheets"
      title={title}
      badge={<SourceBadge kind="live" />}
      subtitle={
        kind === "silver"
          ? "One order batch at a time from the Master Attribute and Silver Order sheets: how far each SKU has got through the 13 steps, weights and loss, and findings needed."
          : "One order batch at a time from the Brass sheet. Only rows marked BRASS in the METAL column are counted."
      }
      actions={
        <>
          {/* The Google Sheet itself is the owner's (and admins'): staff work from the dashboard only. */}
          {ref && owner && (
            <a className="btn btn-sm" href={sheetUrl(ref.source.spreadsheetId, ref.gid)} target="_blank" rel="noreferrer">
              Open tab ↗
            </a>
          )}
          <ActionButton action={refreshSheets.bind(null, ref ? { source: ref.source.id, gid: ref.gid } : { kinds: [kind] })}>Refresh</ActionButton>
        </>
      }
    />
  );

  if (!ref) {
    return (
      <>
        {header}
        <Empty>
          No {kind} batch tabs are picked yet. <Link className="underline" href="/setup">Choose tabs on Data & setup</Link>.
        </Empty>
      </>
    );
  }

  // This batch, and every batch of this metal for the "all batches" view of metal by department.
  const [res, others] = await Promise.all([loadBatch(ref), Promise.all(list.filter((b) => b.id !== ref.id).map(async (b) => ({ b, r: await loadBatch(b) })))]);
  const picker = (
    <BatchPicker
      basePath={`/${kind}`}
      value={ref.id}
      options={list.map((b) => ({ id: b.id, label: b.name, group: b.source.label }))}
    />
  );

  if (!res.ok) {
    return (
      <>
        {header}
        <div className="mb-4">{picker}</div>
        <ErrorBox title={`Could not read ${ref.name}`} message={res.error} />
      </>
    );
  }

  const d = res.data;
  const photoMap = (await photoMaps()).skus;
  const skuPhotos: Record<string, string> = {};
  for (const s of d.skus) {
    const url = photoMap[skuKey(s.sku)] ?? (s.innovSku ? photoMap[skuKey(s.innovSku)] : undefined);
    if (url) skuPhotos[s.key] = url;
  }
  const maxReached = Math.max(1, ...d.steps.map((s) => s.skusReached));
  const allSteps: StepMetal[] = d.metalAt.map((m) => ({ ...m }));
  const unread: string[] = [];
  let allLeftOut = d.metalAtLeftOut;
  for (const { b, r } of others) {
    if (!r.ok) {
      unread.push(b.name);
      continue;
    }
    allLeftOut += r.data.metalAtLeftOut;
    r.data.metalAt.forEach((m, i) => {
      allSteps[i].skus += m.skus;
      allSteps[i].pieces += m.pieces;
      allSteps[i].weight += m.weight;
      allSteps[i].noWeight += m.noWeight;
    });
  }
  const lossPct = d.weights.cast > 0 ? d.weights.loss / d.weights.cast : null;

  return (
    <>
      {header}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        {picker}
        <span className="text-sm text-ink-2">
          {ref.source.label}
          {kind === "brass" && d.excludedOtherMetal > 0 && ` · ${num(d.excludedOtherMetal)} non-brass lines left out`}
          {d.refErrors > 0 && ` · ${d.refErrors} rows skipped (#REF! in ORDER)`}
        </span>
      </div>

      {d.skus.length === 0 ? (
        <Empty>No ordered lines (ORDER above 0) were found in this tab.</Empty>
      ) : (
        <>
          <BatchStatCards skus={d.skus} steps={[...BATCH_STEPS]} photos={skuPhotos} lines={d.lines} batch={ref.name} linkSkus={owner} />

          <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <Card title="Step-by-step progress" subtitle="SKUs that have reached each step (anything written in that step's column)">
              <div className="space-y-1">
                {d.steps.map((s, i) => (
                  <div key={s.name} className="grid grid-cols-[130px_1fr_150px] items-center gap-3 py-0.5 text-[13px]">
                    <span className={s.tracked ? "text-ink-2" : "text-ink-3"}>
                      {i + 1}. {s.name}
                    </span>
                    {s.tracked ? (
                      <div className="flex items-center">
                        <div
                          className="h-[14px] rounded-r-[4px]"
                          style={{ width: `${(s.skusReached / maxReached) * 100}%`, minWidth: s.skusReached ? 2 : 0, background: "var(--series-1)" }}
                          title={`${s.skusReached} SKUs, ${num(s.piecesReached)} pcs reached ${s.name}; ${s.skusHere} are here now`}
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-ink-3">not in this tab</span>
                    )}
                    <span className="tnum text-right">
                      {s.tracked ? (
                        <>
                          {num(s.skusReached)} SKUs <span className="text-ink-3">· {num(s.piecesReached)} pcs</span>
                        </>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <div className="space-y-5">
              <Card title="Weights" subtitle="Grams, summed over ordered lines">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                  {(
                    [
                      ["cast", "Casting weight"],
                      ["shipped", "Shipped weight"],
                      ["runner", "Runner"],
                      ["dust", "Dust"],
                      ["loss", "Loss"],
                    ] as const
                  ).map(([k, name]) => {
                    const strong = k === "loss";
                    const found = d.weightColumns[k];
                    return (
                      <Fragment key={k}>
                        <dt className={strong ? "font-medium" : "text-ink-2"} title={found ? `Read from the ${found} column` : undefined}>
                          {name}
                        </dt>
                        <dd className={`tnum text-right ${strong ? "font-medium" : ""}`}>
                          {found ? (
                            <>
                              {num(d.weights[k], 2)} g
                              {strong && lossPct !== null && <span className="text-ink-2"> · {pct(lossPct, 1)}</span>}
                            </>
                          ) : (
                            <span className="text-xs font-normal text-ink-3">not in this tab</span>
                          )}
                        </dd>
                      </Fragment>
                    );
                  })}
                </dl>
                {d.weightColumns.cast && d.weights.cast === 0 && <p className="mt-3 text-xs text-ink-3">No casting weights entered in this tab yet.</p>}
                {Object.values(d.weightColumns).some((c) => c) && (
                  <p className="mt-3 text-xs text-ink-3">
                    Read from:{" "}
                    {Object.values(d.weightColumns)
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </Card>

              <Card title="Findings needed" subtitle="From the totals row at the top of the tab" pad={false}>
                {d.findings.length ? (
                  <div className="max-h-[300px] overflow-auto">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Finding</th>
                          <th className="num">Qty</th>
                          <th className="num">Weight (g)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {d.findings.map((f) => (
                          <tr key={f.name}>
                            <td>{f.name}</td>
                            <td className="num">{f.qty !== null ? num(f.qty) : "–"}</td>
                            <td className="num">{f.weight !== null ? num(f.weight, 2) : "–"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="px-5 pb-5 text-sm text-ink-2">This tab has no findings totals.</p>
                )}
              </Card>
            </div>
          </div>

          <Card
            className="mt-5"
            title={`${kind === "silver" ? "Silver" : "Brass"} in each department`}
            subtitle="Grams of metal at each step right now: the casting weight of the SKUs whose furthest step it is"
            pad={false}
          >
            <MetalByStep
              metal={kind === "silver" ? "Silver" : "Brass"}
              batch={{ name: ref.name, steps: d.metalAt, leftOut: d.metalAtLeftOut }}
              all={list.length > 1 ? { batches: list.length - unread.length, steps: allSteps, unread, leftOut: allLeftOut } : null}
            />
          </Card>

          <Card className="mt-5" title="SKU list" subtitle={
              Object.keys(skuPhotos).length ? (
                "Each SKU's furthest step and the last entry written there (a name, date or quantity)"
              ) : (
                <>
                  Each SKU&apos;s furthest step and last entry. No photos yet: <Link className="underline" href="/product-photos">sync photos</Link>.
                </>
              )
            } pad={false}>
            <SkuTable skus={d.skus} steps={[...BATCH_STEPS]} photos={skuPhotos} linkSkus={owner} />
          </Card>
        </>
      )}
      <LiveSheets />
    </>
  );
}
