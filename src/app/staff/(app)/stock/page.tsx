import { requireStaff } from "@/lib/accounts";
import { stockByItem } from "@/lib/inventory";
import { MoveFields } from "@/components/inventory-fields";
import { EntryForm } from "@/components/portal-forms";
import { NoAccess, StaffShell } from "@/components/portal-shell";
import { staffCan } from "@/lib/staff-access";
import { staffLogout, staffStock } from "../../actions";

export default async function StaffStock() {
  const { db, me } = await requireStaff();
  if (!staffCan(me, "stock")) {
    return (
      <StaffShell name={me.name} title="Stock in / out" signOut={staffLogout}>
        <NoAccess what="stock" />
      </StaffShell>
    );
  }
  const items = db.inventory.filter((i) => !i.archived).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  return (
    <StaffShell name={me.name} title="Stock in / out" hint="स्टॉक आया, गया या गिनती · Pick the item, then what happened." signOut={staffLogout}>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[14px] text-ink-2">No inventory items yet. Ask the owner to add them on the Inventory page.</p>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-4 shadow-card">
          <EntryForm action={staffStock} submitLabel="Save · सेव करें">
            <MoveFields items={items} stock={stockByItem(db)} />
          </EntryForm>
        </div>
      )}
    </StaffShell>
  );
}
