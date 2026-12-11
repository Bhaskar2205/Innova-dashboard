import { INVENTORY_CATEGORIES, INVENTORY_UNITS, type InventoryItem } from "@/lib/types";
import { qty } from "@/lib/inventory";
import { todayIso } from "@/lib/format";

/** Item picker grouped by category, showing current stock. */
export function ItemSelect({ items, stock, defaultValue, name = "itemId" }: { items: InventoryItem[]; stock: Map<string, number>; defaultValue?: string; name?: string }) {
  const cats = [...new Set(items.map((i) => i.category))];
  return (
    <select className="input" name={name} required defaultValue={defaultValue ?? ""}>
      <option value="" disabled>
        Choose an item…
      </option>
      {cats.map((c) => (
        <optgroup key={c} label={c}>
          {items
            .filter((i) => i.category === c)
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · {qty(stock.get(i.id) ?? 0, i.unit)} in stock
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

/** Received / issued / count, as three large choices. */
export function MoveKindChoice({ defaultValue = "in" }: { defaultValue?: "in" | "out" | "count" }) {
  const opts = [
    { v: "in", t: "Received", h: "आया" },
    { v: "out", t: "Issued / used", h: "गया" },
    { v: "count", t: "Stock count", h: "गिनती" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Movement">
      {opts.map((o) => (
        <label
          key={o.v}
          className="cursor-pointer rounded-xl border border-border bg-surface px-2 py-2.5 text-center text-[13px] font-medium transition-colors has-[:checked]:border-[#d8ae63] has-[:checked]:bg-[rgba(216,174,99,0.14)]"
        >
          <input type="radio" name="kind" value={o.v} defaultChecked={o.v === defaultValue} className="sr-only" />
          {o.t}
          <span className="block text-[11.5px] font-normal text-ink-3">{o.h}</span>
        </label>
      ))}
    </div>
  );
}

export function MoveFields({ items, stock, itemId }: { items: InventoryItem[]; stock: Map<string, number>; itemId?: string }) {
  return (
    <div className="space-y-3">
      <label className="field">
        Item
        <ItemSelect items={items} stock={stock} defaultValue={itemId} />
      </label>
      <MoveKindChoice />
      <div className="grid grid-cols-2 gap-3">
        <label className="field">
          Quantity
          <input className="input" name="qty" type="number" step="any" min="0" inputMode="decimal" required />
          <span className="text-xs text-ink-3">For a stock count, enter what you counted.</span>
        </label>
        <label className="field">
          Date
          <input className="input" name="date" type="date" defaultValue={todayIso()} />
        </label>
      </div>
      <label className="field">
        Order, supplier or karigar
        <input className="input" name="ref" placeholder="e.g. ORD-1042, Rajesh Metals, Kishan (karigar)" />
      </label>
      <label className="field">
        Note
        <input className="input" name="note" />
      </label>
    </div>
  );
}

export function ItemFields({ item }: { item?: InventoryItem }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {item && <input type="hidden" name="id" value={item.id} />}
      <label className="field col-span-2">
        Item name
        <input className="input" name="name" required defaultValue={item?.name} placeholder="e.g. Silver 925 grain" />
      </label>
      <label className="field">
        Category
        <select className="input" name="category" defaultValue={item?.category ?? "Metal"}>
          {INVENTORY_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Unit
        <select className="input" name="unit" defaultValue={item?.unit ?? "pcs"}>
          {INVENTORY_UNITS.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Warn when stock is at or below
        <input className="input" name="reorderLevel" type="number" step="any" min="0" defaultValue={item?.reorderLevel ?? 0} />
        <span className="text-xs text-ink-3">0 = no warning</span>
      </label>
      <label className="field">
        Where it is kept
        <input className="input" name="location" defaultValue={item?.location} placeholder="e.g. Locker 2" />
      </label>
      {!item && (
        <label className="field">
          Opening stock (optional)
          <input className="input" name="opening" type="number" step="any" min="0" />
        </label>
      )}
      <label className={`field ${item ? "col-span-2" : ""}`}>
        Note
        <input className="input" name="note" defaultValue={item?.note} />
      </label>
    </div>
  );
}
