"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentStaff, endSession, hashSecret, lockedUntil, logActivity, noteFailure, sameName, startSession, verifySecret } from "@/lib/accounts";
import { getDb, newId, updateDb } from "@/lib/db";
import { stageName } from "@/lib/derive";
import { date, num, todayIso } from "@/lib/format";
import { applyStockMove, describeMove, qty } from "@/lib/inventory";
import { ORDER_STATUSES, type OrderStatus, type StockMoveKind } from "@/lib/types";

/**
 * Everything the staff portal can change. Each action checks the staff session
 * itself and records who did it in the activity feed the owner sees.
 */

type Result = { error?: string; message?: string } | void;

const str = (fd: FormData, k: string, max = 300) => String(fd.get(k) ?? "").trim().slice(0, max);
const count = (fd: FormData, k: string) => {
  const n = Math.round(Number(str(fd, k) || 0));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

async function me() {
  const s = await currentStaff();
  if (!s) throw new Error("Please sign in again.");
  return s.me;
}

function saved() {
  revalidatePath("/", "layout");
}

export async function staffLogin(_prev: { error?: string; name?: string } | undefined, fd: FormData): Promise<{ error?: string; name?: string }> {
  const name = str(fd, "name", 40);
  const pin = str(fd, "pin", 12).replace(/\s/g, "");
  if (!name || !/^\d{6}$/.test(pin)) return { error: "Enter your name and your 6-digit PIN.", name };
  const db = await getDb();
  const lockKey = `staff:${name.toLowerCase()}`;
  const until = lockedUntil(db, lockKey);
  if (until) return { error: `Too many wrong tries. Please try again after ${until}.`, name };
  const staff = db.staff.find((x) => x.active && sameName(x.name, name));
  const ok = staff ? await verifySecret(pin, staff.pinHash) : (await hashSecret(pin), false);
  if (!staff || !ok) {
    await noteFailure(lockKey);
    return { error: "Name or PIN is not right. Ask the owner if you have forgotten your PIN.", name };
  }
  await updateDb((d) => {
    const s = d.staff.find((x) => x.id === staff.id);
    if (s) s.lastSeenAt = new Date().toISOString();
    if (d.meta.loginFails) delete d.meta.loginFails[lockKey];
  });
  await startSession("staff", staff, db);
  redirect("/staff");
}

export async function staffLogout() {
  await endSession("staff");
  redirect("/staff/login");
}

export async function staffStock(fd: FormData): Promise<Result> {
  const who = await me();
  const kind = str(fd, "kind") as StockMoveKind;
  if (!["in", "out", "count"].includes(kind)) return { error: "Choose received, issued or stock count." };
  const d = str(fd, "date", 10);
  const res = await updateDb((db) => {
    const r = applyStockMove(db, {
      itemId: str(fd, "itemId", 40),
      kind,
      qty: Number(str(fd, "qty") || NaN),
      date: isDate(d) && d <= todayIso() ? d : todayIso(),
      ref: str(fd, "ref", 80),
      note: str(fd, "note", 200),
      by: who.name,
    });
    if ("error" in r) return r;
    const text = describeMove(r.item, r.move, r.stock);
    logActivity(db, { by: who.name, role: "staff", text });
    return { message: `Saved: ${text}. ${r.item.name} now ${qty(r.stock, r.item.unit)}.` };
  });
  saved();
  return res;
}

/** Monday of the week the date falls in (weeks on the Production page start on Monday). */
function weekStart(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export async function staffProduction(fd: FormData): Promise<Result> {
  const who = await me();
  const d = str(fd, "date", 10);
  const day = isDate(d) && d <= todayIso() ? d : todayIso();
  const add = { cast: count(fd, "cast"), set: count(fd, "set"), qcPassed: count(fd, "qcPassed"), qcRejected: count(fd, "qcRejected"), dispatched: count(fd, "dispatched") };
  if (!Object.values(add).some((n) => n > 0)) return { error: "Enter at least one number." };
  const ws = weekStart(day);
  const parts = [
    add.cast && `cast ${num(add.cast)}`,
    add.set && `set ${num(add.set)}`,
    add.qcPassed && `QC passed ${num(add.qcPassed)}`,
    add.qcRejected && `rejected ${num(add.qcRejected)}`,
    add.dispatched && `dispatched ${num(add.dispatched)}`,
  ].filter(Boolean);
  const week = await updateDb((db) => {
    let w = db.weekly.find((x) => x.weekStart === ws);
    if (!w) {
      w = { id: newId("w"), weekStart: ws, cast: 0, set: 0, qcPassed: 0, qcRejected: 0, dispatched: 0 };
      db.weekly.push(w);
    }
    w.cast += add.cast;
    w.set += add.set;
    w.qcPassed += add.qcPassed;
    w.qcRejected += add.qcRejected;
    w.dispatched += add.dispatched;
    logActivity(db, { by: who.name, role: "staff", text: `added production for ${date(day, true)}: ${parts.join(", ")}` });
    return { ...w };
  });
  saved();
  return {
    message: `Added ${parts.join(", ")} to the week of ${date(ws, true)}. Week so far: cast ${num(week.cast)}, set ${num(week.set)}, QC passed ${num(week.qcPassed)}, rejected ${num(week.qcRejected)}, dispatched ${num(week.dispatched)}.`,
  };
}

export async function staffQc(fd: FormData): Promise<Result> {
  const who = await me();
  const d = str(fd, "date", 10);
  const entry = {
    date: isDate(d) && d <= todayIso() ? d : todayIso(),
    defect: str(fd, "defect", 80),
    stage: str(fd, "stage", 60),
    pcs: count(fd, "pcs"),
    orderId: str(fd, "orderId", 20),
    note: str(fd, "note", 300),
  };
  if (!entry.defect) return { error: "Write what was wrong (the defect)." };
  if (!entry.pcs) return { error: "Enter how many pieces were rejected." };
  await updateDb((db) => {
    db.qc.unshift({ id: newId("q"), ...entry });
    logActivity(db, {
      by: who.name,
      role: "staff",
      text: `logged ${num(entry.pcs)} rejected pcs: ${entry.defect}${entry.stage ? ` at ${entry.stage}` : ""}${entry.orderId ? ` (${entry.orderId})` : ""}`,
    });
  });
  saved();
  return { message: `Saved: ${num(entry.pcs)} pcs rejected for ${entry.defect}.` };
}

export async function staffOrderStage(id: string, fd: FormData): Promise<Result> {
  const who = await me();
  const stageNo = Number(str(fd, "stageNo"));
  const status = str(fd, "status") as OrderStatus;
  const res = await updateDb((db) => {
    const o = db.orders.find((x) => x.id === id);
    if (!o) return { error: "That order was removed." };
    if (!db.stages.some((s) => s.no === stageNo)) return { error: "Choose a stage." };
    const newStatus = (ORDER_STATUSES as readonly string[]).includes(status) ? status : o.status;
    if (o.stageNo === stageNo && o.status === newStatus) return { message: "No change." };
    const from = stageName(db.stages, o.stageNo);
    o.stageNo = stageNo;
    o.status = newStatus;
    const to = stageName(db.stages, stageNo);
    logActivity(db, { by: who.name, role: "staff", text: `moved ${o.id} (${o.product}) from ${from} to ${to}${newStatus === "Dispatched" ? ", dispatched" : ""}` });
    return { message: `${o.id} is now at ${to}${newStatus !== "On track" ? ` · ${newStatus}` : ""}.` };
  });
  saved();
  return res;
}
