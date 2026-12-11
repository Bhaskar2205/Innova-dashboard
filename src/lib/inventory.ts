import { newId } from "./db";
import type { DB, InventoryItem, StockMove, StockMoveKind } from "./types";

/**
 * Inventory: a list of items (metal, stones, findings, packaging…) and a ledger
 * of every movement. Stock is never typed in directly; it is the sum of the
 * ledger, so every gram can be traced to who entered what and when.
 */

export function stockByItem(db: DB): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of db.stockMoves) out.set(m.itemId, round((out.get(m.itemId) ?? 0) + m.change));
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export type StockRow = { item: InventoryItem; stock: number; low: boolean; lastMove?: StockMove };

export function stockRows(db: DB): StockRow[] {
  const stock = stockByItem(db);
  const last = new Map<string, StockMove>();
  for (const m of db.stockMoves) last.set(m.itemId, m);
  return db.inventory
    .filter((i) => !i.archived)
    .map((item) => {
      const s = stock.get(item.id) ?? 0;
      const lastMove = last.get(item.id);
      // Nothing recorded yet means "not counted", not "out of stock".
      return { item, stock: s, low: !!lastMove && item.reorderLevel > 0 && s <= item.reorderLevel, lastMove };
    })
    .sort((a, b) => a.item.category.localeCompare(b.item.category) || a.item.name.localeCompare(b.item.name));
}

export function qty(n: number, unit: string) {
  return `${n.toLocaleString("en-IN", { maximumFractionDigits: 3 })} ${unit}`;
}

export const MOVE_LABEL: Record<StockMoveKind, string> = { in: "Received", out: "Issued / used", count: "Count corrected" };

/**
 * Record a movement. For "count", qty is what was counted and the change makes
 * stock match it. Taking out more than is in stock is refused, so a typo can't
 * push stock below zero (do a count instead if the books are wrong).
 */
export function applyStockMove(
  db: DB,
  m: { itemId: string; kind: StockMoveKind; qty: number; date: string; ref: string; note: string; by: string },
): { error: string } | { move: StockMove; item: InventoryItem; stock: number } {
  const item = db.inventory.find((i) => i.id === m.itemId && !i.archived);
  if (!item) return { error: "Pick an item." };
  if (!Number.isFinite(m.qty) || m.qty < 0 || (m.kind !== "count" && m.qty === 0)) return { error: "Enter a quantity above 0." };
  const current = stockByItem(db).get(item.id) ?? 0;
  const change = m.kind === "in" ? m.qty : m.kind === "out" ? -m.qty : round(m.qty - current);
  if (m.kind === "out" && m.qty > current + 1e-9) return { error: `Only ${qty(current, item.unit)} of ${item.name} in stock. If that's wrong, do a stock count first.` };
  const move: StockMove = { id: newId("m"), itemId: item.id, kind: m.kind, change, date: m.date, ref: m.ref, note: m.note, by: m.by, at: new Date().toISOString() };
  db.stockMoves.push(move);
  return { move, item, stock: round(current + change) };
}

export function describeMove(item: InventoryItem, move: StockMove, stockAfter: number) {
  const sign = move.change > 0 ? "+" : "";
  if (move.kind === "count") return `counted ${item.name}: ${qty(stockAfter, item.unit)} (${sign}${qty(move.change, item.unit)})`;
  return `${move.kind === "in" ? "received" : "issued"} ${qty(Math.abs(move.change), item.unit)} ${item.name}${move.ref ? ` (${move.ref})` : ""}`;
}

/** A starting list for a silver and brass jewellery workshop. Edit or remove freely. */
export const STARTER_ITEMS: { name: string; category: string; unit: string; reorderLevel: number }[] = [
  { name: "Silver 925 grain", category: "Metal", unit: "g", reorderLevel: 1000 },
  { name: "Silver scrap and returns", category: "Metal", unit: "g", reorderLevel: 0 },
  { name: "Brass sheet and wire", category: "Metal", unit: "kg", reorderLevel: 5 },
  { name: "CZ stones (assorted)", category: "Stones", unit: "pcs", reorderLevel: 2000 },
  { name: "Semi-precious stones", category: "Stones", unit: "pcs", reorderLevel: 0 },
  { name: "Pearls", category: "Stones", unit: "pcs", reorderLevel: 0 },
  { name: "Ear posts and backs", category: "Findings", unit: "pairs", reorderLevel: 500 },
  { name: "Lobster clasps", category: "Findings", unit: "pcs", reorderLevel: 200 },
  { name: "Jump rings", category: "Findings", unit: "pcs", reorderLevel: 500 },
  { name: "Chain (by the metre)", category: "Findings", unit: "m", reorderLevel: 20 },
  { name: "Jewellery boxes", category: "Packaging", unit: "pcs", reorderLevel: 200 },
  { name: "Zip pouches", category: "Packaging", unit: "pcs", reorderLevel: 500 },
  { name: "Tags and cards", category: "Packaging", unit: "pcs", reorderLevel: 300 },
  { name: "Rhodium plating solution", category: "Plating & chemicals", unit: "ml", reorderLevel: 100 },
  { name: "Gold plating solution", category: "Plating & chemicals", unit: "ml", reorderLevel: 100 },
  { name: "Casting wax", category: "Tools & consumables", unit: "kg", reorderLevel: 2 },
  { name: "Investment powder", category: "Tools & consumables", unit: "kg", reorderLevel: 10 },
];
