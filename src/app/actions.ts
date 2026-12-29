"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getDb, newId, updateDb } from "@/lib/db";
import { askPhotoRefresh, photosOnline, photoSyncAvailable, runPhotoSync } from "@/lib/photos";
import { cookies, headers } from "next/headers";
import { emailTest, hideEmail, notifyAddresses } from "@/lib/notify";
import { ownerSignedIn } from "@/lib/admins";
import { AUTH_COOKIE } from "@/lib/auth";
import { nextOrderId } from "@/lib/derive";
import { parseCsvObjects } from "@/lib/csv";
import { hideAmounts, num, todayIso } from "@/lib/format";
import { createSeed } from "@/lib/seed";
import { hashSecret, logActivity, sameName } from "@/lib/accounts";
import { runAlerts } from "@/lib/alerts";
import { accessTarget, areaLabels, areasFrom, cleanSheetAccess, hasAccess, sheetLabels, sheetsFrom, staffAreas, staffCan } from "@/lib/staff-access";
import { viewer } from "@/lib/viewer";
import { applyStockMove, describeMove, STARTER_ITEMS } from "@/lib/inventory";
import { clearTries } from "@/lib/limits";
import { forgetUnused, rereadSheets, spreadsheetIdFromUrl, tabListNow, warmSheets, type SheetScope } from "@/lib/sheets/fetch";
import {
  INVENTORY_CATEGORIES,
  INVENTORY_UNITS,
  ORDER_STATUSES,
  REQUEST_STATUSES,
  SAMPLE_COLLECTIONS,
  SHIPMENT_STATUSES,
  STAFF_AREAS,
  TASK_STATUSES,
  type RequestStatus,
  type StockMoveKind,
  type DB,
  type Department,
  type Order,
  type OrderStatus,
  type SampleCollection,
  type SourceKind,
  type SheetAccess,
  type ShipmentStatus,
  type StaffArea,
  type StaffMember,
  type Task,
  type TaskStatus,
} from "@/lib/types";

type Result = { error?: string; message?: string } | void;

const str = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);
const numOr = (fd: FormData, k: string, fallback = 0) => {
  const n = Number(String(fd.get(k) ?? "").replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) ? n : fallback;
};
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Every action checks the password cookie itself, not only the proxy in front of the pages. */
async function requireSignIn() {
  if (!(await ownerSignedIn((await cookies()).get(AUTH_COOKIE)?.value))) throw new Error("Please sign in again.");
}

function done() {
  revalidatePath("/", "layout");
}

type Editor = { by: string; role: "owner" | "staff" };

/**
 * The owner, or a staff member who was given one of these pages on Staff access.
 * Staff can add and edit on their pages, but never delete or change settings: those
 * actions keep requireSignIn, which only the owner passes.
 */
async function requireEditor(...areas: StaffArea[]): Promise<Editor> {
  const v = await viewer();
  if (v?.role === "owner") return { by: v.name, role: "owner" };
  if (v?.role === "staff" && areas.some((a) => v.areas.includes(a))) return { by: v.me.name, role: "staff" };
  throw new Error("Please sign in again.");
}

/** A staff member's or an admin's change goes into the owner's "who did what" feed. Call inside updateDb. */
function noteStaff(db: DB, who: Editor, text: string) {
  if (who.role === "staff" || who.by !== "Owner") logActivity(db, { by: who.by, role: who.role, text });
}

/* ---------------- Google Sheets ---------------- */

/** Read sheets from Google now: all of them, or the ones a page shows. */
export async function refreshSheets(scope?: SheetScope): Promise<Result> {
  await requireEditor("overview", "find", "sampling", "silver", "brass", "jobwork", "attendance");
  const problems = await rereadSheets(await getDb(), scope);
  done();
  if (!problems.length) return { message: "Up to date with Google Sheets." };
  return { error: `${problems[0]}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ""} The last copy is still shown.` };
}

/** Download each linked sheet as Excel and save the product photos from its IMAGE column. */
export async function syncPhotosAction(): Promise<Result> {
  await requireEditor("photos");
  if (!photoSyncAvailable()) {
    return { error: "Photos need the online database. On Vercel, open Storage, connect Upstash Redis to this project, then redeploy." };
  }
  const db = await getDb();
  if (photosOnline()) {
    // Too slow for one request online (about a minute per sheet): mark all sheets due and fetch in the background.
    await askPhotoRefresh();
    after(() => runPhotoSync(db).catch((e) => console.error("Photo sync failed:", e)));
    return { message: "Fetching photos from your linked sheets in the background, about a minute per sheet. Open this page again in a few minutes." };
  }
  try {
    const r = await runPhotoSync(db, { all: true });
    if (r.busy) return { error: "Photos are already being fetched. Try again in a few minutes." };
    done();
    const problems = r.fetched.filter((f) => f.error || f.note).map((f) => `${f.label}: ${f.error ?? f.note}.`);
    return { message: [`Photos ready for ${r.skus} SKUs, ${r.samples} samples and ${r.lines} job-work lines.`, ...problems].join(" ") };
  } catch (e) {
    return { error: `Photo sync failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/* ---------------- Orders ---------------- */

export async function saveOrder(fd: FormData): Promise<Result> {
  const who = await requireEditor("orders");
  const id = str(fd, "id", 40);
  const status = str(fd, "status") as OrderStatus;
  const order: Omit<Order, "id"> = {
    client: str(fd, "client", 80),
    country: str(fd, "country", 60),
    product: str(fd, "product", 60),
    metal: str(fd, "metal", 40),
    stone: str(fd, "stone", 60),
    stonesPerPc: numOr(fd, "stonesPerPc"),
    qty: numOr(fd, "qty"),
    value: numOr(fd, "value"),
    orderDate: str(fd, "orderDate", 10),
    dueDate: str(fd, "dueDate", 10),
    stageNo: numOr(fd, "stageNo", 1),
    // Units (factory locations) are no longer shown; an edited order keeps the one it had.
    unit: "",
    status: ORDER_STATUSES.includes(status) ? status : "On track",
    notes: str(fd, "notes", 1000),
  };
  if (!order.client) return { error: "Client is required." };
  if (order.qty <= 0) return { error: "Quantity must be more than 0." };
  if (!isDate(order.dueDate)) return { error: "Pick a due date." };
  if (order.orderDate && !isDate(order.orderDate)) return { error: "Order date is not valid." };
  await updateDb((db) => {
    if (id) {
      const i = db.orders.findIndex((o) => o.id === id);
      // Staff don't see the order value, so an edit by staff keeps it as it was.
      if (i >= 0) db.orders[i] = { ...db.orders[i], ...order, unit: db.orders[i].unit, value: who.role === "staff" ? db.orders[i].value : order.value };
      noteStaff(db, who, `edited order ${id}`);
    } else {
      const orderId = nextOrderId(db.orders);
      db.orders.unshift({ id: orderId, ...order, value: who.role === "staff" ? 0 : order.value, orderDate: order.orderDate || todayIso() });
      noteStaff(db, who, `added order ${orderId} (${order.client}, ${num(order.qty)} pcs)`);
    }
  });
  done();
}

export async function deleteOrder(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.orders = db.orders.filter((o) => o.id !== id);
  });
  done();
}

/** Move an order to its next production stage; past the last stage it becomes Dispatched. */
export async function advanceOrder(id: string): Promise<Result> {
  const who = await requireEditor("orders");
  await updateDb((db) => {
    const o = db.orders.find((x) => x.id === id);
    if (!o || o.status === "Dispatched") return;
    const nos = db.stages.map((s) => s.no).sort((a, b) => a - b);
    const next = nos.find((n) => n > o.stageNo);
    if (next === undefined) o.status = "Dispatched";
    else o.stageNo = next;
    noteStaff(db, who, next === undefined ? `marked ${o.id} dispatched` : `moved ${o.id} to stage ${next}`);
  });
  done();
}

/* ---------------- Stages & weekly output ---------------- */

export async function saveStage(fd: FormData): Promise<Result> {
  const who = await requireEditor("production");
  const no = numOr(fd, "no", -1);
  const cap = str(fd, "capacity");
  await updateDb((db) => {
    const s = db.stages.find((x) => x.no === no);
    if (!s) return;
    s.name = str(fd, "name", 60) || s.name;
    s.what = str(fd, "what", 200);
    s.mode = str(fd, "mode", 40);
    s.capacity = cap === "" ? null : numOr(fd, "capacity");
    s.avgDays = numOr(fd, "avgDays");
    noteStaff(db, who, `edited stage ${s.no} (${s.name})`);
  });
  done();
}

export async function saveWeekly(fd: FormData): Promise<Result> {
  const who = await requireEditor("production");
  const id = str(fd, "id", 40);
  const weekStart = str(fd, "weekStart", 10);
  if (!isDate(weekStart)) return { error: "Pick the week's start date." };
  const entry = {
    weekStart,
    cast: numOr(fd, "cast"),
    set: numOr(fd, "set"),
    qcPassed: numOr(fd, "qcPassed"),
    qcRejected: numOr(fd, "qcRejected"),
    dispatched: numOr(fd, "dispatched"),
  };
  await updateDb((db) => {
    const existing = db.weekly.find((w) => (id ? w.id === id : w.weekStart === weekStart));
    if (existing) Object.assign(existing, entry);
    else db.weekly.push({ id: newId("w"), ...entry });
    noteStaff(db, who, `saved weekly output for the week of ${weekStart}`);
  });
  done();
}

export async function deleteWeekly(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.weekly = db.weekly.filter((w) => w.id !== id);
  });
  done();
}

/* ---------------- Stones ---------------- */

export async function saveStone(fd: FormData): Promise<Result> {
  const who = await requireEditor("stones");
  const id = str(fd, "id", 40);
  const name = str(fd, "name", 60);
  if (!name) return { error: "Stone name is required." };
  const data = { name, roughIn: numOr(fd, "roughIn"), polishedOut: numOr(fd, "polishedOut"), stock: numOr(fd, "stock") };
  const result = await updateDb((db) => {
    if (!id && db.stones.some((s) => s.name.toLowerCase() === name.toLowerCase())) return "exists";
    if (id) {
      const s = db.stones.find((x) => x.id === id);
      if (s) Object.assign(s, data);
    } else db.stones.push({ id: newId("s"), ...data });
    noteStaff(db, who, `${id ? "edited" : "added"} stone ${name}`);
  });
  if (result === "exists") return { error: `${name} is already in the list.` };
  done();
}

export async function moveStone(fd: FormData): Promise<Result> {
  const who = await requireEditor("stones");
  const stoneId = str(fd, "stoneId", 40);
  const kind = str(fd, "kind");
  const pcs = Math.abs(numOr(fd, "pcs"));
  if (!pcs) return { error: "Enter how many pieces." };
  const change = kind === "out" ? -pcs : pcs;
  await updateDb((db) => {
    const s = db.stones.find((x) => x.id === stoneId);
    if (!s) return;
    s.stock += change;
    if (kind === "in") {
      s.roughIn += numOr(fd, "roughCt");
      s.polishedOut += numOr(fd, "polishedCt");
    }
    db.stoneMoves.unshift({
      id: newId("m"),
      date: isDate(str(fd, "date", 10)) ? str(fd, "date", 10) : todayIso(),
      stoneId,
      change,
      note: str(fd, "note", 200),
    });
    noteStaff(db, who, `recorded ${change > 0 ? `${num(change)} received` : `${num(-change)} issued`} for ${s.name}`);
  });
  done();
}

export async function deleteStone(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.stones = db.stones.filter((s) => s.id !== id);
    db.stoneMoves = db.stoneMoves.filter((m) => m.stoneId !== id);
  });
  done();
}

/* ---------------- Quality ---------------- */

export async function saveQc(fd: FormData): Promise<Result> {
  const who = await requireEditor("qc");
  const id = str(fd, "id", 40);
  const entry = {
    date: str(fd, "date", 10),
    defect: str(fd, "defect", 80),
    stage: str(fd, "stage", 60),
    pcs: numOr(fd, "pcs"),
    orderId: str(fd, "orderId", 20),
    note: str(fd, "note", 300),
  };
  if (!isDate(entry.date)) return { error: "Pick a date." };
  if (!entry.defect) return { error: "Describe the defect." };
  if (entry.pcs <= 0) return { error: "Enter the rejected pieces." };
  await updateDb((db) => {
    if (id) {
      const e = db.qc.find((x) => x.id === id);
      if (e) Object.assign(e, entry);
    } else db.qc.unshift({ id: newId("q"), ...entry });
    noteStaff(db, who, `${id ? "edited" : "logged"} ${num(entry.pcs)} rejected pcs: ${entry.defect}`);
  });
  done();
}

export async function deleteQc(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.qc = db.qc.filter((q) => q.id !== id);
  });
  done();
}

/* ---------------- Departments, day limits and the morning check ---------------- */

/** Save the departments (owner): name, steps, day limit, responsible person and mobile. */
export async function saveDepartments(fd: FormData): Promise<Result> {
  await requireSignIn();
  const deps: Department[] = [];
  for (let i = 0; i < 20; i++) {
    const name = str(fd, `dep-${i}-name`, 60);
    if (!name) continue;
    const steps = [...new Set(str(fd, `dep-${i}-steps`, 400).split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 30);
    const days = Math.max(0, Math.min(365, Math.round(numOr(fd, `dep-${i}-days`))));
    const rawPhone = str(fd, `dep-${i}-phone`, 20);
    const phone = rawPhone ? cleanPhone(rawPhone) : "";
    if (rawPhone && !phone) return { error: `${name}: enter a 10-digit mobile number (or one starting with +91).` };
    if (!steps.length) return { error: `${name}: list its steps, separated by commas.` };
    deps.push({ id: str(fd, `dep-${i}-id`, 40) || newId("d"), name, steps, days, person: str(fd, `dep-${i}-person`, 60), phone: phone ?? "" });
  }
  if (!deps.length) return { error: "Keep at least one department." };
  await updateDb((db) => {
    db.departments = deps;
  });
  done();
  return { message: "Departments saved." };
}

/** Run the morning check now (owner): call tasks for due and late SKUs, and Bolna calls if set up. */
/** Data & setup: send one "task done" style email, to check the email settings. */
export async function sendTestEmail(): Promise<Result> {
  await requireSignIn();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  const r = await emailTest(host ? `${proto}://${host}/` : "");
  return r.ok ? { message: `Sent to ${notifyAddresses().map(hideEmail).join(", ")}. Check the inbox (and Spam).` } : { error: r.error };
}

export async function runAlertsNow(): Promise<Result> {
  await requireSignIn();
  const r = await runAlerts(await getDb(), "owner");
  done();
  return { message: r.text };
}

/* ---------------- Follow-up calls (Bolna task list) ---------------- */

function cleanPhone(raw: string) {
  const digits = raw.replace(/[^\d+]/g, "");
  if (/^\+\d{11,14}$/.test(digits)) return digits;
  const d = digits.replace(/\D/g, "");
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith("91")) return `+${d}`;
  return null;
}

export async function saveTask(fd: FormData): Promise<Result> {
  const who = await requireEditor("tasks");
  const id = str(fd, "id", 40);
  const keepPhone = who.role === "staff" && !!id;
  const typed = keepPhone ? null : cleanPhone(str(fd, "phone", 20));
  if (!keepPhone && !typed) return { error: "Enter a 10-digit mobile number (or one starting with +91)." };
  const phone = typed ?? "";
  const status = str(fd, "status") as TaskStatus;
  const data = {
    phone,
    name: str(fd, "name", 60),
    task: str(fd, "task", 300),
    deadline: str(fd, "deadline", 40),
    lastUpdate: str(fd, "lastUpdate", 500),
    status: TASK_STATUSES.includes(status) ? status : "Pending",
  };
  if (!data.name || !data.task) return { error: "Name and task are required." };
  await updateDb((db) => {
    if (id) {
      const t = db.tasks.find((x) => x.id === id);
      // Staff see amounts and the number hidden; what they left as shown stays as it was.
      if (t && keepPhone) {
        Object.assign(t, {
          ...data,
          phone: t.phone,
          task: data.task === hideAmounts(t.task) ? t.task : data.task,
          lastUpdate: data.lastUpdate === hideAmounts(t.lastUpdate) ? t.lastUpdate : data.lastUpdate,
        });
      } else if (t) Object.assign(t, data);
    } else db.tasks.unshift({ id: newId("t"), ...data, createdAt: todayIso() });
    noteStaff(db, who, `${id ? "edited" : "added"} the follow-up call to ${data.name}`);
  });
  done();
}

export async function setTaskStatus(id: string, status: TaskStatus): Promise<Result> {
  const who = await requireEditor("tasks");
  await updateDb((db) => {
    const t = db.tasks.find((x) => x.id === id);
    if (t && TASK_STATUSES.includes(status)) {
      t.status = status;
      noteStaff(db, who, `marked the call to ${t.name} ${status}`);
    }
  });
  done();
}

export async function deleteTask(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.tasks = db.tasks.filter((t) => t.id !== id);
  });
  done();
}

/** Read a Bolna batch report and copy each person's answer into "last update". */
export async function importCallResults(fd: FormData): Promise<Result> {
  const who = await requireEditor("tasks");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the CSV from Bolna's Reports page." };
  if (file.size > 5_000_000) return { error: "That file is too big (over 5 MB)." };
  const rows = parseCsvObjects(await file.text());
  if (!rows.length) return { error: "The file has no rows." };
  const phoneKey = ["contact_number", "recipient_phone_number", "to_number", "phone", "phone_number"].find((k) => k in rows[0]);
  if (!phoneKey) return { error: "No phone number column found (expected contact_number)." };
  const textKeys = ["pichla_update", "summary", "call_summary", "extracted_data", "transcript"].filter((k) => k in rows[0]);
  if (!textKeys.length) return { error: "No summary column found (expected summary, extracted_data or transcript)." };
  const updated = await updateDb((db) => {
    let n = 0;
    for (const r of rows) {
      const phone = cleanPhone(r[phoneKey] ?? "");
      const text = textKeys.map((k) => r[k]).find((v) => v && v.trim());
      if (!phone || !text) continue;
      const t = db.tasks.find((x) => x.phone === phone && x.status !== "Done");
      if (!t) continue;
      t.lastUpdate = text.slice(0, 500);
      t.status = "Called";
      n++;
    }
    noteStaff(db, who, `uploaded a Bolna report (${n} calls updated)`);
    return n;
  });
  done();
  return { message: `Updated ${updated} task${updated === 1 ? "" : "s"} from the report.` };
}

/* ---------------- Open items ---------------- */

export async function addOpenItem(fd: FormData): Promise<Result> {
  await requireSignIn();
  const text = str(fd, "text", 400);
  if (!text) return { error: "Write the item first." };
  await updateDb((db) => {
    db.openItems.push({ id: newId("o"), text, done: false, createdAt: todayIso() });
  });
  done();
}

export async function toggleOpenItem(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    const it = db.openItems.find((x) => x.id === id);
    if (it) it.done = !it.done;
  });
  done();
}

export async function deleteOpenItem(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.openItems = db.openItems.filter((x) => x.id !== id);
  });
  done();
}

/* ---------------- Sources ---------------- */

export async function addSource(fd: FormData): Promise<Result> {
  await requireSignIn();
  const spreadsheetId = spreadsheetIdFromUrl(str(fd, "url", 300));
  const kind = str(fd, "kind") as SourceKind;
  if (!spreadsheetId) return { error: "Paste a Google Sheets link (https://docs.google.com/spreadsheets/d/...)." };
  if (!["silver", "brass", "jobwork", "sampling", "attendance"].includes(kind)) return { error: "Choose what the sheet is for." };
  let title = "";
  let found: { gid: string; name: string }[] = [];
  try {
    ({ title, tabs: found } = await tabListNow(spreadsheetId));
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const exists = await updateDb((db) => {
    if (db.sources.some((s) => s.spreadsheetId === spreadsheetId && s.kind === kind)) return true;
    const id = newId("src");
    if (kind === "jobwork" || kind === "sampling") {
      const replaced = db.sources.filter((s) => s.kind === kind).map((s) => s.id);
      db.sources = db.sources.filter((s) => s.kind !== kind);
      db.meta.removedSources = [...new Set([...(db.meta.removedSources ?? []), ...replaced])];
      // Staff keep what they had on the sheet this one replaces.
      for (const st of db.staff) {
        const had = replaced.map((r) => st.sheets?.[r]).find(Boolean);
        if (had) st.sheets = { ...st.sheets, [id]: had };
      }
    }
    db.sources.push({
      id,
      label: str(fd, "label", 100) || title || "Google Sheet",
      kind,
      spreadsheetId,
      tabs: kind === "jobwork" ? (found.length ? found.slice(0, 1) : [{ gid: "0", name: "First tab" }]) : kind === "sampling" || kind === "expenses" || kind === "attendance" ? found : [],
      metalFilter: kind === "brass" ? "BRASS" : undefined,
    });
    // Staff who handle sampling change the new sampling sheet from the dashboard.
    if (kind === "sampling") for (const st of db.staff) if (st.active && staffCan(st, "sampling")) giveSamplingSheet(db, st);
    return false;
  });
  if (exists) return { error: "That sheet is already linked for this purpose." };
  await readNewTabs();
  done();
  const next = {
    jobwork: "The first tab is shown on Job workers; tick more on Data & setup → Choose tabs.",
    sampling: "Every tab is shown on Sampling; untick any you don't need.",
    silver: "Now tick the batch tabs to show.",
    brass: "Now tick the batch tabs to show.",
    expenses: "",
    attendance: "Every tab is shown on the Attendance page; untick any you don't need.",
  }[kind];
  return { message: `Linked. ${next}` };
}

export async function setSourceTabs(sourceId: string, fd: FormData): Promise<Result> {
  await requireSignIn();
  const picked = fd.getAll("tab").map(String);
  const names = Object.fromEntries(picked.map((gid) => [gid, String(fd.get(`name-${gid}`) ?? gid)]));
  await updateDb((db) => {
    const s = db.sources.find((x) => x.id === sourceId);
    if (!s) return;
    const tabs = picked.map((gid) => ({ gid, name: names[gid] }));
    s.tabs = tabs;
    const brassOnly = fd.get("brassOnly");
    if (s.kind === "brass") s.metalFilter = brassOnly ? "BRASS" : undefined;
  });
  await readNewTabs();
  done();
}

/** Once the answer is sent, read newly linked tabs, so their pages open at once. */
async function readNewTabs() {
  const db = await getDb();
  after(() => warmSheets(db).catch((e) => console.error("Reading new tabs:", e)));
}

export async function deleteSource(id: string): Promise<Result> {
  await requireSignIn();
  const before = (await getDb()).sources;
  await updateDb((db) => {
    db.sources = db.sources.filter((s) => s.id !== id);
    // Built-in links would otherwise come back from the environment on the next read.
    db.meta.removedSources = [...new Set([...(db.meta.removedSources ?? []), id])];
  });
  await forgetUnused(before, await getDb()).catch((e) => console.error("Sheet copies:", e));
  done();
}

/* ---------------- Sample data, import ---------------- */

export async function clearSample(collection: SampleCollection): Promise<Result> {
  await requireSignIn();
  if (!SAMPLE_COLLECTIONS.includes(collection)) return { error: "Unknown list." };
  await updateDb((db) => {
    (db[collection] as unknown[]) = [];
    if (collection === "stones") db.stoneMoves = [];
    db.meta.sample[collection] = false;
  });
  done();
}

export async function restoreDemo(): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    const seed = createSeed();
    const keep = { sources: db.sources, openItems: db.openItems };
    Object.assign(db, seed, keep);
  });
  done();
  return { message: "Sample data restored." };
}

const IMPORTERS: Record<SampleCollection, (r: Record<string, string>, db: DB) => boolean> = {
  orders: (r, db) => {
    const n = (k: string) => Number((r[k] ?? "").replace(/[,₹\s]/g, "")) || 0;
    const due = r.due_date ?? r.duedate ?? "";
    if (!(r.client ?? "") || !isDate(due)) return false;
    const st = (r.status ?? "On track") as OrderStatus;
    db.orders.push({
      id: r.order_id || nextOrderId(db.orders),
      client: r.client,
      country: r.country ?? "",
      product: r.product ?? "",
      metal: r.metal ?? "",
      stone: r.stone ?? "",
      stonesPerPc: n("stones_per_pc"),
      qty: n("qty_pcs") || n("qty"),
      value: n("order_value_inr") || n("value"),
      orderDate: isDate(r.order_date ?? "") ? r.order_date : todayIso(),
      dueDate: due,
      stageNo: n("stage_no") || 1,
      unit: r.unit ?? "",
      status: ORDER_STATUSES.includes(st) ? st : "On track",
      notes: r.notes ?? "",
    });
    return true;
  },
  weekly: (r, db) => {
    const n = (k: string) => Number((r[k] ?? "").replace(/[,\s]/g, "")) || 0;
    if (!isDate(r.week_start ?? "")) return false;
    db.weekly = db.weekly.filter((w) => w.weekStart !== r.week_start);
    db.weekly.push({
      id: newId("w"),
      weekStart: r.week_start,
      cast: n("cast_pcs"),
      set: n("set_pcs"),
      qcPassed: n("qc_passed_pcs"),
      qcRejected: n("qc_rejected_pcs"),
      dispatched: n("dispatched_pcs"),
    });
    return true;
  },
  stones: (r, db) => {
    const n = (k: string) => Number((r[k] ?? "").replace(/[,\s]/g, "")) || 0;
    const name = r.stone ?? r.name ?? "";
    if (!name) return false;
    db.stones = db.stones.filter((s) => s.name.toLowerCase() !== name.toLowerCase());
    db.stones.push({ id: newId("s"), name, roughIn: n("rough_carats_in"), polishedOut: n("polished_carats_out"), stock: n("stock_pcs") });
    return true;
  },
  qc: (r, db) => {
    const pcs = Number((r.pcs ?? r.pcs_last_4_weeks ?? "").replace(/[,\s]/g, "")) || 0;
    if (!r.defect || !pcs) return false;
    db.qc.push({
      id: newId("q"),
      date: isDate(r.date ?? "") ? r.date : todayIso(),
      defect: r.defect,
      stage: r.stage ?? r.caused_at ?? "",
      pcs,
      orderId: r.order_id ?? "",
      note: r.note ?? "",
    });
    return true;
  },
  tasks: (r, db) => {
    const phone = cleanPhone(r.contact_number ?? r.phone ?? "");
    if (!phone || !(r.naam ?? r.name)) return false;
    const t: Task = {
      id: newId("t"),
      phone,
      name: r.naam ?? r.name ?? "",
      task: r.kaam ?? r.task ?? "",
      deadline: r.deadline ?? "",
      lastUpdate: r.pichla_update ?? r.last_update ?? "",
      status: "Pending",
      createdAt: todayIso(),
    };
    db.tasks.push(t);
    return true;
  },
};

export async function importCsv(collection: SampleCollection, fd: FormData): Promise<Result> {
  await requireSignIn();
  if (!SAMPLE_COLLECTIONS.includes(collection)) return { error: "Unknown list." };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
  if (file.size > 5_000_000) return { error: "That file is too big (over 5 MB)." };
  const replace = fd.get("mode") === "replace";
  const rows = parseCsvObjects(await file.text());
  if (!rows.length) return { error: "The file has no rows." };
  const { added, skipped } = await updateDb((db) => {
    if (replace) {
      (db[collection] as unknown[]) = [];
      if (collection === "stones") db.stoneMoves = [];
    }
    let added = 0;
    let skipped = 0;
    for (const r of rows) {
      if (IMPORTERS[collection](r, db)) added++;
      else skipped++;
    }
    if (added) db.meta.sample[collection] = false;
    return { added, skipped };
  });
  done();
  if (!added) return { error: `No rows could be read. Check the column names match the template (${skipped} skipped).` };
  return { message: `Imported ${added} row${added === 1 ? "" : "s"}${skipped ? `, skipped ${skipped}` : ""}.` };
}

/* ---------------- Inventory ---------------- */

export async function saveItem(fd: FormData): Promise<Result> {
  const who = await requireEditor("stock");
  const id = str(fd, "id", 40);
  const name = str(fd, "name", 80);
  if (!name) return { error: "Give the item a name." };
  const category = str(fd, "category", 40);
  const unit = str(fd, "unit", 12);
  const fields = {
    name,
    category: (INVENTORY_CATEGORIES as readonly string[]).includes(category) ? category : "Other",
    unit: (INVENTORY_UNITS as readonly string[]).includes(unit) ? unit : "pcs",
    reorderLevel: Math.max(0, numOr(fd, "reorderLevel")),
    location: str(fd, "location", 60),
    note: str(fd, "note", 200),
  };
  const opening = numOr(fd, "opening");
  const err = await updateDb((db) => {
    if (db.inventory.some((i) => !i.archived && i.id !== id && sameName(i.name, name))) return `${name} is already in the list.`;
    if (id) {
      const item = db.inventory.find((i) => i.id === id);
      if (!item) return "That item was removed.";
      Object.assign(item, fields);
      noteStaff(db, who, `edited inventory item ${name}`);
      return null;
    }
    const item = { id: newId("i"), ...fields, createdAt: new Date().toISOString() };
    db.inventory.push(item);
    if (opening > 0) applyStockMove(db, { itemId: item.id, kind: "count", qty: opening, date: todayIso(), ref: "", note: "Opening stock", by: who.by });
    noteStaff(db, who, `added inventory item ${name}`);
    return null;
  });
  if (err) return { error: err };
  done();
}

export async function addStarterItems(): Promise<Result> {
  const who = await requireEditor("stock");
  const added = await updateDb((db) => {
    let n = 0;
    for (const s of STARTER_ITEMS) {
      if (db.inventory.some((i) => !i.archived && sameName(i.name, s.name))) continue;
      db.inventory.push({ id: newId("i"), ...s, location: "", note: "", createdAt: new Date().toISOString() });
      n++;
    }
    noteStaff(db, who, `added ${n} starter inventory items`);
    return n;
  });
  done();
  return { message: `Added ${added} items. Edit or remove any you don't use, then record opening stock.` };
}

/** Items with no movements are deleted; items with history are hidden but kept, so the ledger stays complete. */
export async function removeItem(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    const used = db.stockMoves.some((m) => m.itemId === id);
    if (used) {
      const item = db.inventory.find((i) => i.id === id);
      if (item) item.archived = true;
    } else db.inventory = db.inventory.filter((i) => i.id !== id);
  });
  done();
}

export async function ownerStockMove(fd: FormData): Promise<Result> {
  const who = await requireEditor("stock");
  const kind = str(fd, "kind") as StockMoveKind;
  if (!["in", "out", "count"].includes(kind)) return { error: "Pick received, issued or count." };
  const dateIn = str(fd, "date");
  const res = await updateDb((db) => {
    const r = applyStockMove(db, {
      itemId: str(fd, "itemId", 40),
      kind,
      qty: numOr(fd, "qty", NaN),
      date: isDate(dateIn) ? dateIn : todayIso(),
      ref: str(fd, "ref", 80),
      note: str(fd, "note", 200),
      by: who.by,
    });
    if ("error" in r) return r;
    logActivity(db, { by: who.by, role: who.role, text: describeMove(r.item, r.move, r.stock) });
    return null;
  });
  if (res) return res;
  done();
}

/* ---------------- Staff accounts ---------------- */

const pinOk = (pin: string) => /^\d{6}$/.test(pin);

export async function addStaff(fd: FormData): Promise<Result & { share?: string }> {
  await requireSignIn();
  const name = str(fd, "name", 40);
  const pin = str(fd, "pin", 6);
  const access = areasFrom(fd);
  if (!name) return { error: "Enter the staff member's name." };
  if (!pinOk(pin)) return { error: "The PIN must be 6 digits." };
  const pinHash = await hashSecret(pin);
  let canUse = "";
  const err = await updateDb((db) => {
    const sheets = sheetsFrom(fd, db.sources.map((s) => s.id));
    if (!access.length && !Object.keys(sheets).length) return "Choose at least one page or sheet they can use.";
    if (db.staff.some((x) => sameName(x.name, name))) return `There is already a staff member called ${name}. Add a surname or number.`;
    db.staff.push({ id: newId("st"), name, pinHash, active: true, createdAt: new Date().toISOString(), v: 1, access, sheets });
    canUse = whatTheyUse(db, access, sheets);
    logActivity(db, { by: "Owner", role: "owner", text: `gave ${name} access to the staff portal: ${canUse}` });
    return null;
  });
  if (err) return { error: err };
  done();
  return { message: "Added.", share: `${str(fd, "address", 200)}\nName: ${name}\nPIN: ${pin}\nYou can use: ${canUse}` };
}

export async function resetStaffPin(id: string, fd: FormData): Promise<Result & { share?: string }> {
  await requireSignIn();
  const pin = str(fd, "pin", 6);
  if (!pinOk(pin)) return { error: "The PIN must be 6 digits." };
  const pinHash = await hashSecret(pin);
  const name = await updateDb((db) => {
    const s = db.staff.find((x) => x.id === id);
    if (!s) return null;
    s.pinHash = pinHash;
    s.v++;
    return s.name;
  });
  if (!name) return { error: "That staff member was removed." };
  await clearTries(`staff:${name.toLowerCase()}`);
  done();
  return { message: "PIN changed.", share: `${str(fd, "address", 200)}\nName: ${name}\nPIN: ${pin}` };
}

export async function setStaffActive(id: string, active: boolean): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    const s = db.staff.find((x) => x.id === id);
    if (!s) return;
    s.active = active;
    s.v++;
    logActivity(db, { by: "Owner", role: "owner", text: `${active ? "restored" : "removed"} ${s.name}'s staff portal access` });
  });
  done();
}

/** "Orders, Inventory · Sampling sheet (whole table)": what a staff member can use, for the feed and WhatsApp. */
function whatTheyUse(db: DB, access: StaffArea[], sheets: Record<string, { mode: "all" | "some"; cols: string[] }>) {
  const names = Object.fromEntries(db.sources.map((s) => [s.id, s.label]));
  return [access.length ? areaLabels(access) : "", sheetLabels(sheets, names)].filter(Boolean).join(" · ");
}

/** Requests for tabs and sheets they now have are answered. */
function dropAnsweredRequests(db: DB, s: StaffMember) {
  db.accessRequests = (db.accessRequests ?? []).filter((r) => {
    const t = accessTarget(db, r.what);
    return r.staffId !== s.id || (!!t && !hasAccess(s, t));
  });
}

/**
 * Change one person's access (Staff access page), from their next tap; they stay signed
 * in. Switches are saved one by one, so several in a row make one line in the feed.
 */
async function changeAccess(id: string, change: (db: DB, s: StaffMember) => void): Promise<Result> {
  await requireSignIn();
  const err = await updateDb((db) => {
    const s = db.staff.find((x) => x.id === id);
    if (!s) return "That staff member was removed.";
    s.access = staffAreas(s);
    delete s.sampling;
    change(db, s);
    dropAnsweredRequests(db, s);
    const start = `set what ${s.name} can see:`;
    const last = db.activity.at(-1);
    if (last?.role === "owner" && last.text.startsWith(start) && Date.now() - Date.parse(last.at) < 10 * 60_000) db.activity.pop();
    logActivity(db, { by: "Owner", role: "owner", text: `${start} ${whatTheyUse(db, s.access, s.sheets ?? {}) || "nothing"}` });
    return null;
  });
  if (err) return { error: err };
  done();
}

/** Turn dashboard tabs on or off for a staff member. */
export async function setStaffTabs(id: string, keys: StaffArea[], on: boolean): Promise<Result> {
  const wanted = new Set<string>(Array.isArray(keys) ? keys : []);
  return changeAccess(id, (db, s) => {
    const have = new Set<string>(s.access);
    for (const k of wanted) {
      if (on) have.add(k);
      else have.delete(k);
    }
    s.access = STAFF_AREAS.map((a) => a.key).filter((k) => have.has(k));
    // Sampling comes with changing the whole sampling sheet here, unless already set for that sheet.
    if (on && wanted.has("sampling")) giveSamplingSheet(db, s);
  });
}

/**
 * Staff who handle sampling change the sampling sheet from the dashboard: they get Edit
 * everything on it, unless the owner already chose something for them on that sheet.
 */
function giveSamplingSheet(db: DB, s: StaffMember) {
  for (const src of db.sources.filter((x) => x.kind === "sampling")) {
    if (!s.sheets?.[src.id]) s.sheets = { ...s.sheets, [src.id]: { mode: "all", cols: [] } };
  }
}

/** Set what a staff member can do with one linked sheet; null = they can't open it. */
export async function setStaffSheet(id: string, sheetId: string, access: SheetAccess | null): Promise<Result> {
  const a = cleanSheetAccess(access);
  return changeAccess(id, (db, s) => {
    const sheets = { ...s.sheets };
    if (a && db.sources.some((x) => x.id === sheetId)) sheets[sheetId] = a;
    else delete sheets[sheetId];
    s.sheets = sheets;
  });
}

/** Answer a staff member's request for a locked tab or sheet: open it ("edit" = a sheet they may change), or not now. */
export async function answerAccessRequest(id: string, answer: "see" | "edit" | "no"): Promise<Result> {
  await requireSignIn();
  const r = (await getDb()).accessRequests?.find((x) => x.id === id);
  if (!r) return { error: "That request was already answered." };
  if (answer === "no") {
    await updateDb((db) => {
      const x = db.accessRequests?.find((y) => y.id === id);
      const who = db.staff.find((y) => y.id === r.staffId);
      if (!x || !who) return;
      x.declined = true;
      logActivity(db, { by: "Owner", role: "owner", text: `said not now to ${who.name}'s request for ${accessTarget(db, r.what)?.label ?? "a tab"}` });
    });
    done();
    return;
  }
  return changeAccess(r.staffId, (db, s) => {
    const t = accessTarget(db, r.what);
    if (t?.area) s.access = STAFF_AREAS.map((a) => a.key).filter((k) => k === t.area || s.access?.includes(k));
    if (t?.sheetId) s.sheets = { ...s.sheets, [t.sheetId]: { mode: answer === "edit" ? "all" : "some", cols: [] } };
  });
}

export async function deleteStaff(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.staff = db.staff.filter((x) => x.id !== id);
    db.accessRequests = db.accessRequests?.filter((r) => r.staffId !== id);
  });
  done();
}

/* ---------------- Client accounts ---------------- */

const splitNames = (s: string) => [...new Set(s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))].slice(0, 12);

export async function addClient(fd: FormData): Promise<Result & { share?: string }> {
  await requireSignIn();
  const name = str(fd, "name", 60);
  const loginId = str(fd, "loginId", 30).toLowerCase();
  const password = str(fd, "password", 60);
  if (!name) return { error: "Enter the client's name." };
  if (!/^[a-z0-9._-]{3,30}$/.test(loginId)) return { error: "Login ID: 3 to 30 letters or digits, no spaces." };
  if (password.length < 8) return { error: "The password needs at least 8 characters." };
  const passHash = await hashSecret(password);
  const matches = splitNames(str(fd, "matches", 400));
  const err = await updateDb((db) => {
    if (db.clients.some((c) => c.loginId === loginId)) return `The login ID ${loginId} is taken.`;
    db.clients.push({
      id: newId("cl"),
      name,
      loginId,
      passHash,
      matches: matches.length ? matches : [name],
      contact: str(fd, "contact", 120),
      active: true,
      createdAt: new Date().toISOString(),
      v: 1,
    });
    logActivity(db, { by: "Owner", role: "owner", text: `gave ${name} access to the client portal` });
    return null;
  });
  if (err) return { error: err };
  done();
  return { message: "Added.", share: `${str(fd, "address", 200)}\nLogin ID: ${loginId}\nPassword: ${password}` };
}

export async function updateClient(id: string, fd: FormData): Promise<Result> {
  await requireSignIn();
  const name = str(fd, "name", 60);
  if (!name) return { error: "Enter the client's name." };
  const matches = splitNames(str(fd, "matches", 400));
  await updateDb((db) => {
    const c = db.clients.find((x) => x.id === id);
    if (!c) return;
    c.name = name;
    c.matches = matches.length ? matches : [name];
    c.contact = str(fd, "contact", 120);
  });
  done();
}

export async function resetClientPassword(id: string, fd: FormData): Promise<Result & { share?: string }> {
  await requireSignIn();
  const password = str(fd, "password", 60);
  if (password.length < 8) return { error: "The password needs at least 8 characters." };
  const passHash = await hashSecret(password);
  const loginId = await updateDb((db) => {
    const c = db.clients.find((x) => x.id === id);
    if (!c) return null;
    c.passHash = passHash;
    c.v++;
    return c.loginId;
  });
  if (!loginId) return { error: "That client was removed." };
  await clearTries(`client:${loginId}`);
  done();
  return { message: "Password changed.", share: `${str(fd, "address", 200)}\nLogin ID: ${loginId}\nPassword: ${password}` };
}

export async function setClientActive(id: string, active: boolean): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    const c = db.clients.find((x) => x.id === id);
    if (!c) return;
    c.active = active;
    c.v++;
    logActivity(db, { by: "Owner", role: "owner", text: `${active ? "restored" : "removed"} ${c.name}'s client portal access` });
  });
  done();
}

export async function deleteClient(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.clients = db.clients.filter((x) => x.id !== id);
  });
  done();
}

/* ---------------- Client requests ---------------- */

export async function answerRequest(id: string, fd: FormData): Promise<Result> {
  const who = await requireEditor("clients");
  const status = str(fd, "status") as RequestStatus;
  if (!(REQUEST_STATUSES as readonly string[]).includes(status)) return { error: "Pick a status." };
  const typed = str(fd, "reply", 1000);
  await updateDb((db) => {
    const r = db.requests.find((x) => x.id === id);
    if (!r) return;
    // Staff see amounts hidden; a reply they left as shown stays as it was.
    const reply = who.role === "staff" && typed === hideAmounts(r.reply) ? r.reply : typed;
    const changed = r.status !== status || r.reply !== reply;
    r.status = status;
    r.reply = reply;
    r.updatedAt = new Date().toISOString();
    if (changed) logActivity(db, { by: who.by, role: who.role, text: `answered ${r.clientName}'s request “${r.title}”: ${status}` });
  });
  done();
}

export async function markRequestSeen(id: string): Promise<Result> {
  await requireEditor("clients");
  await updateDb((db) => {
    const r = db.requests.find((x) => x.id === id);
    if (r && r.status === "New") {
      r.status = "Seen";
      r.updatedAt = new Date().toISOString();
    }
  });
  done();
}

/** Turn a client's order request into an order on the Orders page. */
export async function requestToOrder(id: string): Promise<Result> {
  const who = await requireEditor("clients");
  const res = await updateDb((db) => {
    const r = db.requests.find((x) => x.id === id);
    if (!r) return { error: "That request was removed." };
    if (r.orderId) return { error: `Already order ${r.orderId}.` };
    const client = db.clients.find((c) => c.id === r.clientId);
    const today = todayIso();
    const due = /^\d{4}-\d{2}-\d{2}$/.test(r.targetDate) ? r.targetDate : new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    const order: Order = {
      id: nextOrderId(db.orders),
      client: client?.matches[0] ?? r.clientName,
      country: "",
      product: r.title,
      metal: "",
      stone: "",
      stonesPerPc: 0,
      qty: r.qty,
      value: 0,
      orderDate: today,
      dueDate: due,
      stageNo: 1,
      unit: "",
      status: "On track",
      notes: [r.sku && `SKU ${r.sku}`, r.details, `From client portal request`].filter(Boolean).join(" · "),
    };
    db.orders.push(order);
    r.orderId = order.id;
    r.status = "Accepted";
    r.updatedAt = new Date().toISOString();
    logActivity(db, { by: who.by, role: who.role, text: `accepted ${r.clientName}'s request “${r.title}” as order ${order.id}` });
    return { message: `Created order ${order.id}. Fill in metal, value and the rest on the Orders page.` };
  });
  done();
  return res;
}

/* ---------------- Shipments (Trackon) ---------------- */

/** A parcel booked with the courier: staff given Shipments may add one. */
export async function addShipment(fd: FormData): Promise<Result> {
  const who = await requireEditor("shipments");
  const awb = str(fd, "awb", 40).replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9-]{4,40}$/.test(awb)) return { error: "Type the AWB (tracking) number from the Trackon receipt." };
  const day = str(fd, "date", 10) || todayIso();
  if (!isDate(day)) return { error: "Choose the date it was booked." };
  const status = str(fd, "status", 20) as ShipmentStatus;
  const dup = await updateDb((db) => {
    db.shipments ??= [];
    if (db.shipments.some((x) => x.awb === awb)) return true;
    db.shipments.unshift({
      id: newId("shp"),
      date: day,
      courier: str(fd, "courier", 40) || "Trackon",
      awb,
      to: str(fd, "to", 100),
      city: str(fd, "city", 60),
      contents: str(fd, "contents", 300),
      pcs: str(fd, "pcs", 20),
      status: SHIPMENT_STATUSES.includes(status) ? status : "Booked",
      note: str(fd, "note", 300),
      by: who.by,
      createdAt: new Date().toISOString(),
    });
    noteStaff(db, who, `added shipment ${awb}${str(fd, "to", 100) ? ` to ${str(fd, "to", 100)}` : ""}`);
    return false;
  });
  if (dup) return { error: `${awb} is already in the list.` };
  done();
  return { message: `Added ${awb}.` };
}

export async function setShipmentStatus(id: string, status: ShipmentStatus): Promise<Result> {
  const who = await requireEditor("shipments");
  if (!SHIPMENT_STATUSES.includes(status)) return { error: "Unknown status." };
  await updateDb((db) => {
    const x = db.shipments?.find((s) => s.id === id);
    if (!x) return;
    x.status = status;
    x.updatedAt = new Date().toISOString();
    noteStaff(db, who, `marked shipment ${x.awb} ${status.toLowerCase()}`);
  });
  done();
}

/** Removing one is the owner's only, as with other records. */
export async function deleteShipment(id: string): Promise<Result> {
  await requireSignIn();
  await updateDb((db) => {
    db.shipments = (db.shipments ?? []).filter((s) => s.id !== id);
  });
  done();
}
