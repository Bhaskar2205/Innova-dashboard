import Link from "next/link";
import { requirePage } from "@/lib/viewer";
import { getDb } from "@/lib/db";
import { MOVE_LABEL, qty, stockByItem, stockRows } from "@/lib/inventory";
import { date, daysAgoIso, num, todayIso } from "@/lib/format";
import { Card, DownloadLink, Empty, PageHeader, StatTile, StatusPill, Tabs } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { Icon } from "@/components/icons";
import { ItemFields, MoveFields } from "@/components/inventory-fields";
import { addStarterItems, ownerStockMove, removeItem, saveItem } from "@/app/actions";

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const { cat: catParam } = await searchParams;
  const owner = (await requirePage("stock")).role === "owner";
  const db = await getDb();
  const rows = stockRows(db);
  const stock = stockByItem(db);
  const items = rows.map((r) => r.item);
  const cats = [...new Set(items.map((i) => i.category))];
  const cat = typeof catParam === "string" && cats.includes(catParam) ? catParam : "";
  const shown = cat ? rows.filter((r) => r.item.category === cat) : rows;
  const low = rows.filter((r) => r.low);
  const uncounted = rows.filter((r) => !r.lastMove);
  const nameOf = new Map(db.inventory.map((i) => [i.id, i]));
  const weekAgo = daysAgoIso(7);
  const recent = db.stockMoves.slice(-150).reverse();
  const thisWeek = db.stockMoves.filter((m) => m.date >= weekAgo);
  const byStaff = thisWeek.filter((m) => m.by !== "Owner").length;
  const last = db.stockMoves.at(-1);
  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });

  return (
    <>
      <PageHeader
        eyebrow="Manage"
        title="Inventory"
        subtitle="Metal, stones, findings, packaging and supplies. Stock is the total of every movement: received, issued or counted, by you here or by staff from the staff portal."
        actions={
          <>
            {owner && (
              <>
                <DownloadLink href="/export/inventory">Export stock</DownloadLink>
                <DownloadLink href="/export/stock-moves">Export history</DownloadLink>
              </>
            )}
            {items.length > 0 && (
              <FormDialog trigger="Record stock in / out" triggerClassName="btn" title="Record a stock movement" action={ownerStockMove}>
                <MoveFields items={items} stock={stock} />
              </FormDialog>
            )}
            <FormDialog trigger="+ Add item" triggerClassName="btn btn-primary" title="Add an inventory item" action={saveItem}>
              <ItemFields />
            </FormDialog>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Items tracked" value={num(items.length)} icon="box" note={`${cats.length} categories`} />
        <StatTile
          label="Running low"
          value={num(low.length)}
          icon="alert"
          tone={low.length ? "warning" : "good"}
          note={low.length ? low.slice(0, 3).map((r) => r.item.name).join(", ") + (low.length > 3 ? "…" : "") : "all above their warning level"}
        />
        <StatTile label="Movements this week" value={num(thisWeek.length)} icon="clock" note={`${num(byStaff)} entered by staff`} />
        <StatTile label="Last entry" value={last ? date(last.date, true) : "–"} icon="pen" note={last ? `${last.by}, ${MOVE_LABEL[last.kind].toLowerCase()}` : "nothing recorded yet"} />
      </div>

      {items.length === 0 ? (
        <Card className="mt-5" title="Start your inventory">
          <Empty>
            Add the things you keep in stock. Start from a ready list for a silver and brass workshop (metal, CZ, findings, packaging, plating
            solutions…) and change it to suit, or add items one by one.
          </Empty>
          <div className="mt-4 flex flex-wrap gap-2">
            <ActionButton action={addStarterItems} className="btn btn-primary">
              Add the starter list
            </ActionButton>
            <FormDialog trigger="Add an item myself" triggerClassName="btn" title="Add an inventory item" action={saveItem}>
              <ItemFields />
            </FormDialog>
          </div>
        </Card>
      ) : (
        <>
          {uncounted.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-[rgba(216,174,99,0.45)] bg-[rgba(216,174,99,0.08)] px-5 py-3.5 text-[13.5px]">
              <Icon name="alert" size={16} className="text-accent" />
              <span>
                <strong>{num(uncounted.length)}</strong> item{uncounted.length === 1 ? " has" : "s have"} not been counted yet. Press <strong>Record</strong> on each row and
                choose <strong>Stock count</strong>, or ask staff to count from the staff portal (Stock in / out → गिनती). Running-low warnings start after the first count.
              </span>
            </div>
          )}
          {low.length > 0 && (
            <Card className="mt-5" title="Running low" subtitle="At or below the warning level you set. Time to reorder." pad={false}>
              <ul className="divide-y divide-line">
                {low.map((r) => (
                  <li key={r.item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                    <StatusPill tone={r.stock <= 0 ? "critical" : "warning"}>{r.stock <= 0 ? "Out of stock" : "Low"}</StatusPill>
                    <span className="font-medium">{r.item.name}</span>
                    <span className="tnum text-ink-2">
                      {qty(r.stock, r.item.unit)} left · warn at {qty(r.item.reorderLevel, r.item.unit)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card
            className="mt-5"
            title="Stock"
            subtitle="Record, edit or remove from each row. Removing an item with history hides it but keeps its history."
            pad={false}
          >
            {cats.length > 1 && (
              <div className="px-5 pb-3">
                <Tabs items={[{ href: "/inventory", label: "All", active: !cat }, ...cats.map((c) => ({ href: `/inventory?cat=${encodeURIComponent(c)}`, label: c, active: cat === c }))]} />
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Category</th>
                    <th className="num">In stock</th>
                    <th className="num">Warn at</th>
                    <th>Status</th>
                    <th>Kept at</th>
                    <th>Last movement</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.item.id}>
                      <td className="font-medium">
                        {r.item.name}
                        {r.item.note && <div className="text-xs font-normal text-ink-3">{r.item.note}</div>}
                      </td>
                      <td className="text-ink-2">{r.item.category}</td>
                      <td className="num font-medium">{qty(r.stock, r.item.unit)}</td>
                      <td className="num text-ink-2">{r.item.reorderLevel ? qty(r.item.reorderLevel, r.item.unit) : "–"}</td>
                      <td>
                        {!r.lastMove ? (
                          <span className="text-[12.5px] text-ink-3">Not counted yet</span>
                        ) : r.low ? (
                          <StatusPill tone={r.stock <= 0 ? "critical" : "warning"}>{r.stock <= 0 ? "Out" : "Low"}</StatusPill>
                        ) : (
                          <StatusPill tone="good">OK</StatusPill>
                        )}
                      </td>
                      <td className="text-ink-2">{r.item.location || "–"}</td>
                      <td className="whitespace-nowrap text-[13px] text-ink-2">
                        {r.lastMove ? (
                          <>
                            {date(r.lastMove.date, true)} · {r.lastMove.by}
                          </>
                        ) : (
                          <span className="text-ink-3">none yet</span>
                        )}
                      </td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <FormDialog trigger="Record" triggerClassName="btn btn-sm" title={`${r.item.name}: record a movement`} action={ownerStockMove}>
                            <MoveFields items={items} stock={stock} itemId={r.item.id} />
                          </FormDialog>
                          <FormDialog trigger="Edit" triggerClassName="btn btn-sm" title={`Edit ${r.item.name}`} action={saveItem}>
                            <ItemFields item={r.item} />
                          </FormDialog>
                          {owner && (
                            <ActionButton action={removeItem.bind(null, r.item.id)} confirmText={`Remove ${r.item.name} from the list?`} className="btn btn-sm btn-ghost btn-danger">
                              Remove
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
      )}

      <Card className="mt-5" title="History" subtitle="Every movement, newest first: who entered it and when." actions={<Link href="/team" className="btn btn-sm">Staff entries</Link>} pad={false}>
        {recent.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-ink-2">Nothing recorded yet.</p>
        ) : (
          <div className="max-h-[480px] overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Item</th>
                  <th>Movement</th>
                  <th className="num">Change</th>
                  <th>Order / supplier</th>
                  <th>Note</th>
                  <th>By</th>
                  <th>Entered</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((m) => {
                  const item = nameOf.get(m.itemId);
                  return (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{date(m.date, true)}</td>
                      <td className="font-medium">{item?.name ?? "Removed item"}</td>
                      <td className="whitespace-nowrap text-ink-2">{MOVE_LABEL[m.kind]}</td>
                      <td className={`num font-medium ${m.change < 0 ? "text-critical-ink" : "text-good-ink"}`}>
                        {m.change > 0 ? "+" : m.change < 0 ? "−" : ""}
                        {qty(Math.abs(m.change), item?.unit ?? "")}
                      </td>
                      <td className="text-ink-2">{m.ref || "–"}</td>
                      <td className="max-w-[220px] truncate text-ink-2" title={m.note}>
                        {m.note || "–"}
                      </td>
                      <td className="whitespace-nowrap">
                        {m.by}
                        {m.by !== "Owner" && <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10.5px] text-ink-2">staff</span>}
                      </td>
                      <td className="whitespace-nowrap text-[12.5px] text-ink-3">{when(m.at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-ink-3">Today is {date(todayIso())}. Dates are when the stock moved; “Entered” is when it was typed in.</p>
    </>
  );
}
