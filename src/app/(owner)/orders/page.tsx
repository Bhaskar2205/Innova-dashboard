import Link from "next/link";
import { requirePage, seesMoney } from "@/lib/viewer";
import { getDb } from "@/lib/db";
import { isOpen, isOverdue, orderStatusLabel, orderTone, stageName } from "@/lib/derive";
import { date, daysBetween, inr, inrShort, num, todayIso } from "@/lib/format";
import { ORDER_STATUSES, type DB, type Order } from "@/lib/types";
import { Card, Empty, PageHeader, SourceBadge, StatTile, StatusPill, Tabs, DownloadLink } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { Field, Grid, SelectField, TextArea } from "@/components/fields";
import { advanceOrder, deleteOrder, saveOrder } from "@/app/actions";

const FILTERS = [
  { key: "open", label: "Open" },
  { key: "attention", label: "Late or at risk" },
  { key: "dispatched", label: "Dispatched" },
  { key: "all", label: "All" },
] as const;

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const sp = await searchParams;
  const status = (typeof sp.status === "string" ? sp.status : "open") as (typeof FILTERS)[number]["key"];
  const metal = typeof sp.metal === "string" ? sp.metal : "";
  const stage = typeof sp.stage === "string" ? sp.stage : "";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const money = seesMoney(await requirePage("orders"));

  const db = await getDb();
  const today = todayIso();
  const attention = (o: Order) => isOpen(o) && (o.status === "Late" || o.status === "At risk" || isOverdue(o, today));

  const shown = db.orders
    .filter((o) =>
      status === "open" ? isOpen(o) : status === "attention" ? attention(o) : status === "dispatched" ? o.status === "Dispatched" : true,
    )
    .filter((o) => !metal || o.metal === metal)
    .filter((o) => !stage || String(o.stageNo) === stage)
    .filter((o) => !q || `${o.id} ${o.client} ${o.product} ${o.stone} ${o.country} ${o.notes}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const open = db.orders.filter(isOpen);
  const metals = [...new Set(db.orders.map((o) => o.metal))].sort();
  const qs = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ status, metal, stage, q, ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/orders?${p}`;
  };

  return (
    <>
      <PageHeader
        eyebrow="Manage"
        title="Orders"
        badge={<SourceBadge kind={db.meta.sample.orders ? "sample" : "yours"} />}
        subtitle="Every client order with its current production stage. Use “Next stage” as work moves along; it feeds the stage load on Production and the stone needs on Stones."
        actions={
          <>
            {money && (
              <DownloadLink href="/export/orders">
                Export CSV
              </DownloadLink>
            )}
            <FormDialog trigger="+ New order" triggerClassName="btn btn-primary" title="New order" action={saveOrder} wide>
              <OrderFields db={db} money={money} />
            </FormDialog>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open orders" value={num(open.length)} note={`${num(open.reduce((a, o) => a + o.qty, 0))} pcs`} />
        {money ? (
          <StatTile label="Order book" value={inrShort(open.reduce((a, o) => a + o.value, 0))} note="value of open orders" />
        ) : (
          <StatTile label="At risk" value={num(open.filter((o) => o.status === "At risk").length)} note="open orders marked at risk" />
        )}
        <StatTile
          label="Late"
          value={num(open.filter((o) => o.status === "Late" || isOverdue(o, today)).length)}
          tone={open.some((o) => o.status === "Late" || isOverdue(o, today)) ? "critical" : "good"}
          note="past due or marked late"
        />
        <StatTile label="Due in next 14 days" value={num(open.filter((o) => o.dueDate >= today && daysBetween(today, o.dueDate) <= 14).length)} />
      </div>

      <div className="mt-5">
        <Tabs items={FILTERS.map((f) => ({ href: qs({ status: f.key }), label: f.label, active: status === f.key }))} />
      </div>

      <Card pad={false}>
        <form className="flex flex-wrap items-center gap-2 px-5 pb-3" action="/orders">
          <input type="hidden" name="status" value={status} />
          <input className="input max-w-[220px]" name="q" defaultValue={q} placeholder="Search order, client, product" />
          <select className="input max-w-[160px]" name="metal" defaultValue={metal}>
            <option value="">All metals</option>
            {metals.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <select className="input max-w-[200px]" name="stage" defaultValue={stage}>
            <option value="">All stages</option>
            {db.stages.map((s) => (
              <option key={s.no} value={s.no}>
                {s.no}. {s.name}
              </option>
            ))}
          </select>
          <button className="btn btn-sm" type="submit">
            Filter
          </button>
          {(q || metal || stage) && (
            <Link className="btn btn-sm btn-ghost" href={qs({ q: "", metal: "", stage: "" })}>
              Clear
            </Link>
          )}
          <span className="ml-auto text-xs text-ink-3">{shown.length} orders</span>
        </form>
        {shown.length === 0 ? (
          <div className="px-5 pb-5">
            <Empty>No orders match.</Empty>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Client</th>
                  <th>Product</th>
                  <th className="num">Pcs</th>
                  {money && <th className="num">Value</th>}
                  <th>Due</th>
                  <th>Stage</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((o) => {
                  const days = daysBetween(today, o.dueDate);
                  return (
                    <tr key={o.id}>
                      <td className="whitespace-nowrap font-medium">{o.id}</td>
                      <td>
                        {o.client}
                        <div className="text-xs text-ink-3">{o.country}</div>
                      </td>
                      <td>
                        {o.product} · {o.metal}
                        <div className="text-xs text-ink-3">
                          {o.stone}
                          {o.stonesPerPc ? ` × ${o.stonesPerPc}/pc` : ""}
                        </div>
                      </td>
                      <td className="num">{num(o.qty)}</td>
                      {money && <td className="num">{inr(o.value)}</td>}
                      <td className="whitespace-nowrap">
                        {date(o.dueDate, true)}
                        {isOpen(o) && (
                          <div className={`text-xs ${days < 0 ? "text-critical-ink" : "text-ink-3"}`}>
                            {days < 0 ? `${-days} days late` : days === 0 ? "today" : `in ${days} days`}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        {o.status === "Dispatched" ? (
                          <span className="text-ink-3">Done</span>
                        ) : (
                          <>
                            {o.stageNo}. {stageName(db.stages, o.stageNo)}
                            <div className="text-xs text-ink-3">{o.unit}</div>
                          </>
                        )}
                      </td>
                      <td>
                        <StatusPill tone={orderTone(o, today)}>{orderStatusLabel(o, today)}</StatusPill>
                        {o.notes && <div className="mt-0.5 max-w-[200px] text-xs text-ink-3">{o.notes}</div>}
                      </td>
                      <td>
                        <div className="flex justify-end gap-1">
                          {o.status !== "Dispatched" && (
                            <ActionButton action={advanceOrder.bind(null, o.id)} title="Move to the next stage">
                              Next stage →
                            </ActionButton>
                          )}
                          <FormDialog trigger="Edit" triggerClassName="btn btn-sm" title={`Edit ${o.id}`} action={saveOrder} wide>
                            <OrderFields db={db} order={o} money={money} />
                          </FormDialog>
                          {money && (
                            <ActionButton
                              action={deleteOrder.bind(null, o.id)}
                              confirmText={`Delete order ${o.id}? This cannot be undone.`}
                              className="btn btn-sm btn-ghost btn-danger"
                            >
                              Delete
                            </ActionButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/** money: false for staff, who don't see or change the order value (the server keeps it as it was). */
function OrderFields({ db, order, money = true }: { db: DB; order?: Order; money?: boolean }) {
  const units = [...new Set(db.stages.map((s) => s.unit).concat(db.orders.map((o) => o.unit)))].filter(Boolean);
  return (
    <Grid>
      {order && <input type="hidden" name="id" value={order.id} />}
      <Field label="Client" name="client" defaultValue={order?.client} required placeholder="Client name or code" />
      <Field label="Country" name="country" defaultValue={order?.country} />
      <Field label="Product" name="product" defaultValue={order?.product} placeholder="Ring, Earrings, Pendant…" />
      <SelectField
        label="Metal"
        name="metal"
        defaultValue={order?.metal ?? "925 Silver"}
        options={[...new Set(["925 Silver", "Brass", "14K Gold", ...db.orders.map((o) => o.metal)])]}
      />
      <Field label="Stone" name="stone" defaultValue={order?.stone ?? "No stone"} hint="Match a name on the Stones page to track stock" />
      <Field label="Stones per piece" name="stonesPerPc" type="number" defaultValue={order?.stonesPerPc ?? 0} />
      <Field label="Quantity (pcs)" name="qty" type="number" defaultValue={order?.qty} required />
      {money && <Field label="Order value (₹)" name="value" type="number" defaultValue={order?.value} />}
      <Field label="Order date" name="orderDate" type="date" defaultValue={order?.orderDate} />
      <Field label="Due date" name="dueDate" type="date" defaultValue={order?.dueDate} required />
      <SelectField
        label="Current stage"
        name="stageNo"
        defaultValue={order?.stageNo ?? 1}
        options={db.stages.map((s) => ({ value: s.no, label: `${s.no}. ${s.name}` }))}
      />
      <SelectField label="Unit" name="unit" defaultValue={order?.unit ?? units[0]} options={units} />
      <SelectField label="Status" name="status" defaultValue={order?.status ?? "On track"} options={[...ORDER_STATUSES]} span2 />
      <TextArea label="Notes" name="notes" defaultValue={order?.notes} rows={2} />
    </Grid>
  );
}
