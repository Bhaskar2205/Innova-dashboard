import Link from "next/link";
import { requirePage } from "@/lib/viewer";
import { getDb } from "@/lib/db";
import { date, num, todayIso } from "@/lib/format";
import { SHIPMENT_STATUSES, type Shipment, type ShipmentStatus } from "@/lib/types";
import { Card, Empty, PageHeader, StatTile, StatusPill, Tabs } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { DataList, Field, Grid, SelectField, TextArea } from "@/components/fields";
import { addShipment, deleteShipment, setShipmentStatus } from "@/app/actions";

const TONE: Record<ShipmentStatus, "warning" | "serious" | "good" | "critical"> = { Booked: "warning", "In transit": "serious", Delivered: "good", Returned: "critical" };
const NEXT: Partial<Record<ShipmentStatus, ShipmentStatus>> = { Booked: "In transit", "In transit": "Delivered" };

/**
 * Where a parcel's tracking opens: for Trackon, a tracking page (TrackingMore) with the AWB
 * already filled in, which shows Trackon's own scans (Trackon's site has no link that takes the
 * number). Other couriers: a search for the number.
 */
function trackingUrl(s: Pick<Shipment, "courier" | "awb">) {
  const awb = encodeURIComponent(s.awb);
  return /TRACKON/i.test(s.courier) ? `https://www.trackingmore.com/trackon-tracking/en.html?number=${awb}` : `https://www.google.com/search?q=${encodeURIComponent(`${s.courier} tracking ${s.awb}`)}`;
}

/**
 * Shipments: parcels sent with Trackon (or another courier), each with its AWB number, who it
 * went to and what was in it. Track opens the parcel's tracking; staff mark it in transit,
 * delivered or returned.
 */
export default async function ShipmentsPage({ searchParams }: PageProps<"/shipments">) {
  const { view, q: rawQ } = await searchParams;
  const v = await requirePage("shipments");
  const owner = v.role === "owner";
  const db = await getDb();
  const all = db.shipments ?? [];
  const q = typeof rawQ === "string" ? rawQ.trim().toUpperCase().slice(0, 60) : "";
  const open = (s: Shipment) => s.status === "Booked" || s.status === "In transit";
  const showAll = view === "all";
  const shown = all.filter((s) => (showAll || open(s)) && (!q || [s.awb, s.to, s.city, s.contents, s.note].some((x) => x.toUpperCase().includes(q))));
  const month = todayIso().slice(0, 7);
  const names = [...new Set([...db.clients.map((c) => c.name), ...(db.lists?.brands ?? []), ...all.map((s) => s.to)].filter(Boolean))];

  return (
    <>
      <PageHeader
        eyebrow="Manage"
        title="Shipments"
        subtitle="Parcels sent with Trackon: the AWB number from the receipt, who it went to and what was in it. Track opens the parcel's latest status."
        actions={
          <FormDialog trigger="+ Add shipment" triggerClassName="btn btn-primary btn-sm" title="Add a shipment" action={addShipment}>
            <Grid>
              <Field label="AWB / tracking number" name="awb" required placeholder="From the Trackon receipt" />
              <Field label="Booked on" name="date" type="date" defaultValue={todayIso()} />
              <label className="field">
                Sent to
                <input className="input" name="to" list="shipment-to" placeholder="Client, brand or job worker" />
              </label>
              <Field label="City" name="city" />
              <Field label="What is in it" name="contents" placeholder="SKUs, samples…" span2 />
              <Field label="Pieces" name="pcs" />
              <SelectField label="Courier" name="courier" options={["Trackon", "Other"]} />
              <SelectField label="Status" name="status" options={[...SHIPMENT_STATUSES]} />
              <TextArea label="Note" name="note" rows={2} />
            </Grid>
            <DataList id="shipment-to" values={names} />
          </FormDialog>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Booked" value={num(all.filter((s) => s.status === "Booked").length)} note="Not picked up yet" icon="shipments" />
        <StatTile label="In transit" value={num(all.filter((s) => s.status === "In transit").length)} note="On the way" />
        <StatTile label="Delivered this month" value={num(all.filter((s) => s.status === "Delivered" && (s.updatedAt ?? s.date).slice(0, 7) === month).length)} tone="good" note="Marked delivered" />
        <StatTile label="Returned" value={num(all.filter((s) => s.status === "Returned").length)} tone={all.some((s) => s.status === "Returned") ? "warning" : undefined} note="Came back" />
      </div>

      <Tabs
        items={[
          { href: "/shipments", label: `On the way · ${num(all.filter(open).length)}`, active: !showAll },
          { href: "/shipments?view=all", label: `All · ${num(all.length)}`, active: showAll },
        ]}
      />

      <form method="get" className="mb-4 flex items-end gap-2 print:hidden">
        {showAll && <input type="hidden" name="view" value="all" />}
        <label className="field">
          Find
          <input className="input w-[240px]" name="q" defaultValue={q} placeholder="AWB, client, city…" />
        </label>
        <button className="btn" type="submit">
          Find
        </button>
        {q && (
          <Link className="text-[13px] text-ink-2 underline" href={showAll ? "/shipments?view=all" : "/shipments"}>
            Clear
          </Link>
        )}
      </form>

      <Card pad={false}>
        {shown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-ink-3">
                  <th className="px-4 py-2 font-semibold">Booked</th>
                  <th className="px-3 py-2 font-semibold">AWB</th>
                  <th className="px-3 py-2 font-semibold">Sent to</th>
                  <th className="px-3 py-2 font-semibold">What</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-4 py-2 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const next = NEXT[s.status];
                  return (
                    <tr key={s.id} className="border-b border-line align-top last:border-0 hover:bg-surface-2">
                      <td className="whitespace-nowrap px-4 py-2.5">{date(s.date)}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium tnum">{s.awb}</div>
                        <div className="text-[12px] text-ink-3">{s.courier}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {s.to || "–"}
                        {s.city && <div className="text-[12px] text-ink-3">{s.city}</div>}
                      </td>
                      <td className="px-3 py-2.5">
                        {s.contents || "–"}
                        {s.pcs && <span className="text-ink-3"> · {s.pcs} pcs</span>}
                        {s.note && <div className="text-[12px] text-ink-3">{s.note}</div>}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusPill tone={TONE[s.status]}>{s.status}</StatusPill>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <a className="btn btn-sm" href={trackingUrl(s)} target="_blank" rel="noreferrer">
                            Track ↗
                          </a>
                          {next && <ActionButton action={setShipmentStatus.bind(null, s.id, next)}>{next === "Delivered" ? "Delivered" : "Picked up"}</ActionButton>}
                          {s.status !== "Returned" && s.status !== "Delivered" && (
                            <ActionButton action={setShipmentStatus.bind(null, s.id, "Returned")} confirmText={`Mark ${s.awb} as returned?`}>
                              Returned
                            </ActionButton>
                          )}
                          {owner && (
                            <ActionButton className="btn btn-sm btn-ghost" action={deleteShipment.bind(null, s.id)} confirmText={`Remove ${s.awb} from the list?`}>
                              Remove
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
        ) : (
          <div className="p-5">
            <Empty>{all.length ? (q ? "No shipment matches that." : "Nothing on the way. See All for delivered ones.") : "No shipments yet. Add one with its AWB number from the Trackon receipt."}</Empty>
          </div>
        )}
      </Card>

      <p className="mt-4 text-[12.5px] text-ink-3">
        Track opens the parcel&apos;s latest Trackon scans. To see each status here without clicking, Trackon (or a tracking service such as TrackingMore) gives an API key to
        business customers; once you have one, it can be added so statuses update by themselves.
      </p>
    </>
  );
}
