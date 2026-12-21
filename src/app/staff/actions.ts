"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentStaff, endSession, hashSecret, logActivity, sameName, startSession, verifySecret } from "@/lib/accounts";
import { AUTH_COOKIE } from "@/lib/auth";
import { getDb, newId, updateDb } from "@/lib/db";
import { stageName } from "@/lib/derive";
import { date, num, todayIso } from "@/lib/format";
import { a1Col, a1Tab, asText, canWriteSheets, readRange, writeCells } from "@/lib/google";
import { applyStockMove, describeMove, qty } from "@/lib/inventory";
import { clearTries, takeTry } from "@/lib/limits";
import { loadSamplingTracker } from "@/lib/live";
import { robotProblem } from "@/lib/recaptcha";
import { markEdited } from "@/lib/sheets/copies";
import { tabRowsNow } from "@/lib/sheets/fetch";
import { accessTarget, hasAccess, staffCan } from "@/lib/staff-access";
import { ORDER_STATUSES, STAFF_AREAS, type OrderStatus, type StaffArea, type StockMoveKind } from "@/lib/types";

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

/** Shown when someone saves on a page the owner has not given them. */
const NO_ACCESS = (area: StaffArea) => ({
  error: `You don't have access to ${STAFF_AREAS.find((a) => a.key === area)?.label ?? area}. Ask the owner if you need it.`,
});

function saved() {
  revalidatePath("/", "layout");
}

export async function staffLogin(_prev: { error?: string; name?: string } | undefined, fd: FormData): Promise<{ error?: string; name?: string }> {
  const name = str(fd, "name", 40);
  const pin = str(fd, "pin", 12).replace(/\s/g, "");
  if (!name || !/^\d{6}$/.test(pin)) return { error: "Enter your name and your 6-digit PIN.", name };
  const robot = await robotProblem(fd);
  if (robot) return { error: robot, name };
  const lockKey = `staff:${name.toLowerCase()}`;
  const until = await takeTry(lockKey);
  if (until) return { error: `Too many wrong tries. Please try again after ${until}.`, name };
  const db = await getDb();
  const staff = db.staff.find((x) => x.active && sameName(x.name, name));
  const ok = staff ? await verifySecret(pin, staff.pinHash) : (await hashSecret(pin), false);
  if (!staff || !ok) {
    return { error: "Name or PIN is not right. Ask the owner if you have forgotten your PIN.", name };
  }
  await updateDb((d) => {
    const s = d.staff.find((x) => x.id === staff.id);
    if (s) s.lastSeenAt = new Date().toISOString();
  });
  await clearTries(lockKey);
  await startSession("staff", staff, db);
  // If the owner was signed in on this browser, staff would go on seeing the owner's pages.
  (await cookies()).delete(AUTH_COOKIE);
  redirect("/staff");
}

export async function staffLogout() {
  await endSession("staff");
  redirect("/staff/login");
}

/** Ask the owner for a locked tab or sheet. It shows on their Staff access page until they answer. */
export async function requestAccess(what: string): Promise<Result> {
  const who = await me();
  const err = await updateDb((db) => {
    const s = db.staff.find((x) => x.id === who.id);
    const t = accessTarget(db, String(what));
    if (!s || !t) return "That tab is no longer there.";
    if (hasAccess(s, t)) return null;
    db.accessRequests ??= [];
    const open = db.accessRequests.find((r) => r.staffId === s.id && r.what === what);
    if (open && !open.declined) return null;
    db.accessRequests = db.accessRequests.filter((r) => r !== open);
    db.accessRequests.push({ id: newId("ar"), staffId: s.id, what, at: new Date().toISOString() });
    logActivity(db, { by: s.name, role: "staff", text: `asked for access to ${t.label}` });
    return null;
  });
  if (err) return { error: err };
  saved();
}

export async function staffStock(fd: FormData): Promise<Result> {
  const who = await me();
  if (!staffCan(who, "stock")) return NO_ACCESS("stock");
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
  if (!staffCan(who, "production")) return NO_ACCESS("production");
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
  if (!staffCan(who, "qc")) return NO_ACCESS("qc");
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
  if (!staffCan(who, "orders")) return NO_ACCESS("orders");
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

/* ---------- Sampling: written straight into the sampling sheet ---------- */

/** What the DELIVERY column can be set to from the portal, and how it reads in the feed. */
const DELIVERY_MARKS: Record<string, string> = { "": "not delivered yet", DELIVERED: "delivered", CANCEL: "cancelled", HIDE: "hidden" };
const STEP_SET: Record<string, { value: string; text: string }> = {
  done: { value: "READY", text: "done" },
  skip: { value: "NA", text: "not needed" },
  todo: { value: "", text: "not started" },
};
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const sheetDay = (iso: string) => `${Number(iso.slice(8, 10))}-${MON[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}`;
const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toUpperCase() === b.replace(/\s+/g, " ").trim().toUpperCase();

/**
 * Update one sample in the tracker tab: one step, the delivery mark, or the note.
 * Only what the staff member changed is written. The row is read again first and
 * must still hold the same SKU, so a row added or moved in the sheet meanwhile
 * can never be overwritten by mistake.
 */
export async function staffSampleUpdate(row: number, sku: string, fd: FormData): Promise<Result> {
  const who = await me();
  if (!staffCan(who, "sampling")) return NO_ACCESS("sampling");
  if (!canWriteSheets()) return { error: "Saving to the sampling sheet isn't switched on yet. The owner can set it up on Data & setup." };
  if (!Number.isInteger(row) || row < 2 || !sku) return { error: "This sample can't be updated from here. Update it in the sheet." };

  const loaded = await loadSamplingTracker(await getDb(), { now: true });
  if (!loaded.ok) return { error: loaded.error };
  const { source, gid, tabName, data } = loaded.tracker;
  const { cols } = data;
  const tab = a1Tab(tabName);

  let current: string[];
  try {
    current = (await readRange(source.spreadsheetId, `${tab}!A${row}:${a1Col(Math.max(cols.width, 1) - 1)}${row}`))[0] ?? [];
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const at = (i: number) => (i >= 0 ? String(current[i] ?? "").replace(/\s+/g, " ").trim() : "");
  if (!same(at(cols.sku), sku)) return { error: "This sample has moved in the sheet since the page opened. Open Sampling again and retry." };

  const writes: { col: number; value: string }[] = [];
  const said: string[] = [];

  // One step: done, being worked on by someone, not needed, or not started.
  const set = str(fd, "set", 10);
  if (set) {
    const k = Number(str(fd, "step", 3));
    const col = cols.stages[k];
    const name = data.stageNames[k];
    if (!Number.isInteger(k) || col === undefined || !name) return { error: "Choose a step." };
    const person = str(fd, "person", 40);
    if (set === "doing" && !person) return { error: `Write who is working on ${name}.` };
    const change = set === "doing" ? { value: person.toUpperCase(), text: `with ${person}` } : Object.hasOwn(STEP_SET, set) ? STEP_SET[set] : null;
    if (!change) return { error: "Choose what to set the step to." };
    if (!same(at(col), change.value)) {
      writes.push({ col, value: asText(change.value) });
      said.push(`${name} ${change.text}`);
    }
  }

  // Delivery: only when it was changed on the page, so a mark someone else just set isn't undone.
  const mark = str(fd, "delivery", 60);
  const markWas = str(fd, "deliveryWas", 60);
  if (cols.delivery >= 0 && mark !== markWas) {
    if (!Object.hasOwn(DELIVERY_MARKS, mark)) return { error: "Choose a delivery status." };
    let text = same(at(cols.delivery), mark) ? "" : DELIVERY_MARKS[mark];
    if (text) writes.push({ col: cols.delivery, value: asText(mark) });
    if (mark === "DELIVERED" && cols.deliveredOn >= 0) {
      const d = str(fd, "deliveredOn", 10);
      const day = isDate(d) && d <= todayIso() ? d : todayIso();
      writes.push({ col: cols.deliveredOn, value: sheetDay(day) });
      text = `delivered on ${date(day, true)}`;
    }
    if (text) said.push(text);
  }

  // Note, in the UPDATES column.
  const note = str(fd, "note", 1000);
  if (cols.updates >= 0 && note !== str(fd, "noteWas", 1000) && note !== at(cols.updates)) {
    writes.push({ col: cols.updates, value: asText(note) });
    said.push(note ? `note: “${note.length > 60 ? `${note.slice(0, 60)}…` : note}”` : "note cleared");
  }

  if (!writes.length) return { message: "Nothing changed." };
  try {
    await writeCells(
      source.spreadsheetId,
      writes.map((w) => ({ range: `${tab}!${a1Col(w.col)}${row}`, value: w.value })),
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const text = `updated sample ${sku}: ${said.join(", ")}`;
  await updateDb((db) => logActivity(db, { by: who.name, role: "staff", text }));
  // Read the tab again before answering, so the page comes back showing this change.
  await markEdited(source.spreadsheetId);
  await tabRowsNow(source.spreadsheetId, gid).catch(() => undefined);
  saved();
  return { message: `Saved in the sheet: ${sku}, ${said.join(", ")}.` };
}
