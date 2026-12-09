import type { DB, Order, QcEntry, Stage, Stone } from "./types";

export const isOpen = (o: Order) => o.status !== "Dispatched";
export const isOverdue = (o: Order, today: string) => isOpen(o) && o.dueDate < today;

export function orderTone(o: Order, today: string): "critical" | "warning" | "good" | "neutral" {
  if (o.status === "Dispatched") return "neutral";
  if (o.status === "Late" || isOverdue(o, today)) return "critical";
  if (o.status === "At risk" || o.status === "On hold") return "warning";
  return "good";
}

export function orderStatusLabel(o: Order, today: string) {
  if (o.status !== "Dispatched" && o.status !== "Late" && isOverdue(o, today)) return "Late (past due)";
  return o.status;
}

export function stageName(stages: Stage[], no: number) {
  return stages.find((s) => s.no === no)?.name ?? `Stage ${no}`;
}

/** Pieces sitting at each stage right now, from open orders. */
export function stageLoad(db: DB) {
  return db.stages
    .slice()
    .sort((a, b) => a.no - b.no)
    .map((s) => {
      const orders = db.orders.filter((o) => isOpen(o) && o.stageNo === s.no);
      const pcs = orders.reduce((a, o) => a + o.qty, 0);
      return { stage: s, pcs, orders: orders.length, ratio: s.capacity ? pcs / s.capacity : null };
    });
}

function stoneSettingStageNo(stages: Stage[]) {
  return stages.find((s) => /stone setting/i.test(s.name))?.no ?? 7;
}

/** Stones still to be set: open orders that have not passed stone setting. */
export function stoneNeeds(db: DB) {
  const setting = stoneSettingStageNo(db.stages);
  return db.stones.map((st: Stone) => {
    const orders = db.orders.filter(
      (o) => isOpen(o) && o.stageNo <= setting && o.stone.trim().toLowerCase() === st.name.trim().toLowerCase(),
    );
    const needed = orders.reduce((a, o) => a + o.qty * (o.stonesPerPc || 0), 0);
    return {
      stone: st,
      needed,
      orders: orders.length,
      shortfall: Math.max(0, needed - st.stock),
      cover: needed > 0 ? st.stock / needed : null,
      yieldPct: st.roughIn > 0 ? st.polishedOut / st.roughIn : null,
    };
  });
}

export function qcByDefect(qc: QcEntry[], today: string, days = 28) {
  const from = new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
  const map = new Map<string, { defect: string; stage: string; pcs: number }>();
  for (const e of qc) {
    if (e.date < from || e.date > today) continue;
    const k = e.defect.trim().toLowerCase();
    const cur = map.get(k) ?? { defect: e.defect, stage: e.stage, pcs: 0 };
    cur.pcs += e.pcs;
    map.set(k, cur);
  }
  return [...map.values()].sort((a, b) => b.pcs - a.pcs);
}

export function weeklySorted(db: DB) {
  return db.weekly.slice().sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

export function rejectionRate(db: DB, weeks = 4) {
  const w = weeklySorted(db).slice(-weeks);
  const rej = w.reduce((a, x) => a + x.qcRejected, 0);
  const tot = w.reduce((a, x) => a + x.qcRejected + x.qcPassed, 0);
  return tot ? rej / tot : null;
}

export function nextOrderId(orders: Order[]) {
  const nums = orders.map((o) => Number(/(\d+)$/.exec(o.id)?.[1] ?? 0));
  return `IC-${Math.max(2100, ...nums) + 1}`;
}
