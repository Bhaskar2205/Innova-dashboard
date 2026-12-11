import { requireStaff } from "@/lib/accounts";
import { isOpen } from "@/lib/derive";
import { todayIso } from "@/lib/format";
import { DataList } from "@/components/fields";
import { EntryForm } from "@/components/portal-forms";
import { NoAccess, StaffShell } from "@/components/portal-shell";
import { staffCan } from "@/lib/staff-access";
import { staffLogout, staffQc } from "../../actions";

const COMMON = ["Loose or missing stone", "Casting porosity", "Plating peel or patch", "Wrong size", "Scratches or dents", "Broken part", "Polish not good"];

export default async function StaffQc() {
  const { db, me } = await requireStaff();
  if (!staffCan(me, "qc")) {
    return (
      <StaffShell name={me.name} title="Rejection" signOut={staffLogout}>
        <NoAccess what="rejections" />
      </StaffShell>
    );
  }
  const open = db.orders.filter(isOpen);
  return (
    <StaffShell name={me.name} title="Rejection" hint="रिजेक्शन · Pieces rejected at QC or any stage, and what was wrong." signOut={staffLogout}>
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-card">
        <EntryForm action={staffQc} submitLabel="Save · सेव करें">
          <div className="grid grid-cols-2 gap-3">
            <label className="field">
              Pieces rejected · पीस
              <input className="input h-12 text-[18px]" type="number" name="pcs" min="1" step="1" inputMode="numeric" required />
            </label>
            <label className="field">
              Date
              <input className="input h-12" type="date" name="date" defaultValue={todayIso()} max={todayIso()} />
            </label>
          </div>
          <label className="field">
            What was wrong · कमी
            <input className="input" name="defect" list="defects" required placeholder="e.g. Loose or missing stone" />
          </label>
          <DataList id="defects" values={[...COMMON, ...db.qc.map((q) => q.defect)]} />
          <label className="field">
            Stage · स्टेज
            <select className="input" name="stage" defaultValue="Quality check">
              {db.stages.map((s) => (
                <option key={s.no}>{s.name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Order (if known)
            <select className="input" name="orderId" defaultValue="">
              <option value="">Not for one order</option>
              {open.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} · {o.product} · {o.client}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Note
            <input className="input" name="note" />
          </label>
        </EntryForm>
      </div>
    </StaffShell>
  );
}
