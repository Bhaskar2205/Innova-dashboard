import { cookies } from "next/headers";
import { ownerSignedIn } from "@/lib/admins";
import { AUTH_COOKIE } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { todayIso } from "@/lib/format";
import { stockByItem } from "@/lib/inventory";

/** CSV downloads, for the owner only (checked here as well as in the proxy in front). Column names match the import templates, so a file can go out and back in. */
export async function GET(_req: Request, ctx: RouteContext<"/export/[collection]">) {
  if (!(await ownerSignedIn((await cookies()).get(AUTH_COOKIE)?.value))) return new Response("Please sign in.", { status: 401 });
  const { collection } = await ctx.params;
  const db = await getDb();
  let header: string[];
  let rows: unknown[][];
  let name = collection;

  switch (collection) {
    case "orders":
      header = ["order_id", "client", "country", "product", "metal", "stone", "stones_per_pc", "qty_pcs", "order_value_inr", "order_date", "due_date", "stage_no", "status", "notes"];
      rows = db.orders.map((o) => [o.id, o.client, o.country, o.product, o.metal, o.stone, o.stonesPerPc, o.qty, o.value, o.orderDate, o.dueDate, o.stageNo, o.status, o.notes]);
      break;
    case "weekly":
      header = ["week_start", "cast_pcs", "set_pcs", "qc_passed_pcs", "qc_rejected_pcs", "dispatched_pcs"];
      rows = db.weekly.map((w) => [w.weekStart, w.cast, w.set, w.qcPassed, w.qcRejected, w.dispatched]);
      break;
    case "stones":
      header = ["stone", "rough_carats_in", "polished_carats_out", "stock_pcs"];
      rows = db.stones.map((s) => [s.name, s.roughIn, s.polishedOut, s.stock]);
      break;
    case "qc":
      header = ["date", "defect", "stage", "pcs", "order_id", "note"];
      rows = db.qc.map((q) => [q.date, q.defect, q.stage, q.pcs, q.orderId, q.note]);
      break;
    case "tasks":
      header = ["contact_number", "naam", "kaam", "deadline", "pichla_update", "status"];
      rows = db.tasks.map((t) => [t.phone, t.name, t.task, t.deadline, t.lastUpdate, t.status]);
      break;
    case "bolna":
      // Bolna batch upload: contact_number first, other columns become {variables} in the prompt.
      header = ["contact_number", "naam", "kaam", "deadline", "pichla_update"];
      rows = db.tasks.filter((t) => t.status === "Pending").map((t) => [t.phone, t.name, t.task, t.deadline, t.lastUpdate || "Abhi tak koi update nahi"]);
      name = "task-list-bolna";
      break;
    case "inventory": {
      const stock = stockByItem(db);
      header = ["item", "category", "unit", "in_stock", "warn_at", "kept_at", "note"];
      rows = db.inventory.filter((i) => !i.archived).map((i) => [i.name, i.category, i.unit, stock.get(i.id) ?? 0, i.reorderLevel, i.location, i.note]);
      break;
    }
    case "stock-moves": {
      const items = new Map(db.inventory.map((i) => [i.id, i]));
      header = ["date", "item", "unit", "movement", "change", "order_or_supplier", "note", "entered_by", "entered_at"];
      rows = db.stockMoves.map((m) => [m.date, items.get(m.itemId)?.name ?? "", items.get(m.itemId)?.unit ?? "", m.kind, m.change, m.ref, m.note, m.by, m.at]);
      name = "stock-history";
      break;
    }
    default:
      return new Response("Unknown export", { status: 404 });
  }

  return new Response("﻿" + toCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-${todayIso()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
