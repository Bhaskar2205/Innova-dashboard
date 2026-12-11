import { requireStaff } from "@/lib/accounts";
import { todayIso } from "@/lib/format";
import { EntryForm } from "@/components/portal-forms";
import { NoAccess, StaffShell } from "@/components/portal-shell";
import { staffCan } from "@/lib/staff-access";
import { staffLogout, staffProduction } from "../../actions";

const FIELDS = [
  { name: "cast", label: "Cast", hi: "कास्टिंग" },
  { name: "set", label: "Stone set", hi: "स्टोन सेटिंग" },
  { name: "qcPassed", label: "QC passed", hi: "QC पास" },
  { name: "qcRejected", label: "QC rejected", hi: "QC रिजेक्ट" },
  { name: "dispatched", label: "Dispatched", hi: "डिस्पैच" },
];

export default async function StaffProduction() {
  const { me } = await requireStaff();
  if (!staffCan(me, "production")) {
    return (
      <StaffShell name={me.name} title="Production" signOut={staffLogout}>
        <NoAccess what="production" />
      </StaffShell>
    );
  }
  return (
    <StaffShell name={me.name} title="Production" hint="आज का उत्पादन · Pieces done today. Fill only what you did; it adds to this week's totals." signOut={staffLogout}>
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-card">
        <EntryForm action={staffProduction} submitLabel="Save · सेव करें">
          <label className="field">
            Date
            <input className="input" type="date" name="date" defaultValue={todayIso()} max={todayIso()} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            {FIELDS.map((f) => (
              <label key={f.name} className="field">
                <span>
                  {f.label} <span className="text-ink-3">· {f.hi}</span>
                </span>
                <input className="input h-12 text-[18px]" type="number" name={f.name} min="0" step="1" inputMode="numeric" placeholder="0" />
              </label>
            ))}
          </div>
        </EntryForm>
      </div>
    </StaffShell>
  );
}
