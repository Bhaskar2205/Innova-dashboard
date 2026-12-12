import { requireStaff } from "@/lib/accounts";
import { isOpen, stageName } from "@/lib/derive";
import { date, num, todayIso } from "@/lib/format";
import { ORDER_STATUSES } from "@/lib/types";
import { EntryForm } from "@/components/portal-forms";
import { NoAccess, StaffShell } from "@/components/portal-shell";
import { staffCan } from "@/lib/staff-access";
import { staffLogout, staffOrderStage } from "../../actions";

export default async function StaffOrders() {
  const { db, me } = await requireStaff();
  if (!staffCan(me, "orders")) {
    return (
      <StaffShell name={me.name} title="Order stage" signOut={staffLogout}>
        <NoAccess what="order stages" />
      </StaffShell>
    );
  }
  const today = todayIso();
  const open = db.orders.filter(isOpen).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const last = Math.max(...db.stages.map((s) => s.no));
  return (
    <StaffShell name={me.name} title="Order stage" hint="ऑर्डर स्टेज · Choose the stage an order has reached, then Update. Soonest due first." signOut={staffLogout}>
      {open.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[14px] text-ink-2">No open orders.</p>
      ) : (
        <ul className="space-y-3">
          {open.map((o) => (
            <li key={o.id} className="rounded-2xl border border-border bg-surface p-4 shadow-card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold">
                    {o.id} · {o.product}
                  </div>
                  <div className="text-[13px] text-ink-2">
                    {o.client} · {num(o.qty)} pcs · due {date(o.dueDate, true)}
                    {o.dueDate < today && <span className="font-medium text-critical-ink"> · late</span>}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11.5px] text-ink-2">
                  {o.stageNo}/{last}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[rgba(216,174,99,0.18)]">
                <div className="h-full rounded-full bg-[#d8ae63]" style={{ width: `${(o.stageNo / last) * 100}%` }} />
              </div>
              <div className="mt-1 text-[12.5px] text-ink-3">Now at: {stageName(db.stages, o.stageNo)}</div>
              <div className="mt-3">
                <EntryForm action={staffOrderStage.bind(null, o.id)} submitLabel="Update" compact onDone="keep">
                  <select className="input min-w-0 flex-1 py-1.5 text-[13.5px]" name="stageNo" defaultValue={o.stageNo} aria-label="Stage">
                    {db.stages.map((s) => (
                      <option key={s.no} value={s.no}>
                        {s.no}. {s.name}
                      </option>
                    ))}
                  </select>
                  <select className="input w-[128px] py-1.5 text-[13.5px]" name="status" defaultValue={o.status} aria-label="Status">
                    {ORDER_STATUSES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </EntryForm>
              </div>
            </li>
          ))}
        </ul>
      )}
    </StaffShell>
  );
}
