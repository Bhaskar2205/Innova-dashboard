import { getDb } from "@/lib/db";
import { requirePage } from "@/lib/viewer";
import { stoneNeeds } from "@/lib/derive";
import { date, num, pct, todayIso } from "@/lib/format";
import { Card, Empty, PageHeader, SourceBadge, StatTile, StatusPill, DownloadLink } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { Field, Grid, SelectField } from "@/components/fields";
import { deleteStone, moveStone, saveStone } from "@/app/actions";
import type { Stone } from "@/lib/types";

export default async function StonesPage() {
  const owner = (await requirePage("stones")).role === "owner";
  const db = await getDb();
  const rows = stoneNeeds(db);
  const short = rows.filter((r) => r.shortfall > 0);
  const totalRough = db.stones.reduce((a, s) => a + s.roughIn, 0);
  const totalPolished = db.stones.reduce((a, s) => a + s.polishedOut, 0);
  const nameOf = Object.fromEntries(db.stones.map((s) => [s.id, s.name]));

  return (
    <>
      <PageHeader
        eyebrow="Manage"
        title="Stones"
        badge={<SourceBadge kind={db.meta.sample.stones ? "sample" : "yours"} />}
        subtitle="Stone stock against what open orders still need. “Needed” counts orders that haven't passed stone setting: pieces × stones per piece."
        actions={
          <>
            {owner && (
              <DownloadLink href="/export/stones">
                Export CSV
              </DownloadLink>
            )}
            <FormDialog trigger="+ Add stone" triggerClassName="btn btn-primary" title="Add a stone type" action={saveStone}>
              <StoneFields />
            </FormDialog>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Stones short" value={num(short.length)} tone={short.length ? "warning" : "good"} note={short.length ? short.map((s) => s.stone.name).join(", ") : "stock covers open orders"} />
        <StatTile label="Pieces short" value={num(short.reduce((a, s) => a + s.shortfall, 0))} />
        <StatTile label="Stock on hand" value={num(db.stones.reduce((a, s) => a + s.stock, 0))} note="pieces, all stones" />
        <StatTile label="Cutting yield" value={pct(totalRough ? totalPolished / totalRough : null, 1)} note={`${num(totalPolished)} ct polished from ${num(totalRough)} ct rough`} />
      </div>

      <Card className="mt-5" title="Stock against open orders" pad={false}>
        {rows.length === 0 ? (
          <div className="px-5 pb-5">
            <Empty>No stones yet. Add the stone types you stock.</Empty>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Stone</th>
                  <th className="num">In stock</th>
                  <th className="num">Needed</th>
                  <th className="min-w-[150px]">Cover</th>
                  <th>Status</th>
                  <th className="num">Rough in (ct)</th>
                  <th className="num">Polished (ct)</th>
                  <th className="num">Yield</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.stone.id}>
                    <td className="font-medium">
                      {r.stone.name}
                      <div className="text-xs font-normal text-ink-3">{r.orders} open orders</div>
                    </td>
                    <td className="num">{num(r.stone.stock)}</td>
                    <td className="num">{num(r.needed)}</td>
                    <td>
                      {r.cover !== null ? (
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-series-1-track">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.min(100, r.cover * 100)}%`, background: r.cover < 1 ? "var(--warning)" : "var(--series-1)" }}
                            />
                          </div>
                          <span className="tnum w-12 text-right text-[13px]">{pct(r.cover)}</span>
                        </div>
                      ) : (
                        <span className="text-xs text-ink-3">not needed now</span>
                      )}
                    </td>
                    <td>{r.shortfall > 0 ? <StatusPill tone="warning">Short {num(r.shortfall)}</StatusPill> : <StatusPill tone="good">Enough</StatusPill>}</td>
                    <td className="num">{num(r.stone.roughIn)}</td>
                    <td className="num">{num(r.stone.polishedOut)}</td>
                    <td className="num">{pct(r.yieldPct, 1)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <FormDialog trigger="Stock in / out" triggerClassName="btn btn-sm" title={`${r.stone.name}: stock in or out`} action={moveStone}>
                          <input type="hidden" name="stoneId" value={r.stone.id} />
                          <Grid>
                            <SelectField
                              label="Movement"
                              name="kind"
                              options={[
                                { value: "in", label: "Received (adds to stock)" },
                                { value: "out", label: "Issued / used (takes from stock)" },
                              ]}
                              span2
                            />
                            <Field label="Pieces" name="pcs" type="number" required />
                            <Field label="Date" name="date" type="date" defaultValue={todayIso()} />
                            <Field label="Rough carats in (if received)" name="roughCt" type="number" />
                            <Field label="Polished carats out (if received)" name="polishedCt" type="number" />
                            <Field label="Note" name="note" placeholder="Supplier, order, setter…" span2 />
                          </Grid>
                        </FormDialog>
                        <FormDialog trigger="Edit" triggerClassName="btn btn-sm" title={`Edit ${r.stone.name}`} action={saveStone}>
                          <StoneFields stone={r.stone} />
                        </FormDialog>
                        {owner && (
                          <ActionButton
                            action={deleteStone.bind(null, r.stone.id)}
                            confirmText={`Remove ${r.stone.name} and its stock history?`}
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
        )}
      </Card>

      <Card className="mt-5" title="Recent stock movements" pad={false}>
        {db.stoneMoves.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-ink-2">No movements logged yet. Use “Stock in / out” on a stone.</p>
        ) : (
          <div className="max-h-[360px] overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Stone</th>
                  <th className="num">Change (pcs)</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {db.stoneMoves.slice(0, 100).map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap">{date(m.date)}</td>
                    <td>{nameOf[m.stoneId] ?? "–"}</td>
                    <td className="num">{m.change > 0 ? `+${num(m.change)}` : num(m.change)}</td>
                    <td className="text-ink-2">{m.note}</td>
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

function StoneFields({ stone }: { stone?: Stone }) {
  return (
    <Grid>
      {stone && <input type="hidden" name="id" value={stone.id} />}
      <Field label="Stone name" name="name" defaultValue={stone?.name} required span2 hint="Use the same name as on orders, e.g. “Emerald”, “CZ (white)”" />
      <Field label="Stock (pcs)" name="stock" type="number" defaultValue={stone?.stock ?? 0} span2 />
      <Field label="Rough carats in" name="roughIn" type="number" defaultValue={stone?.roughIn ?? 0} />
      <Field label="Polished carats out" name="polishedOut" type="number" defaultValue={stone?.polishedOut ?? 0} />
    </Grid>
  );
}
