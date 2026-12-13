import "server-only";
import { updateDb, newId } from "./db";
import { todayIso } from "./format";
import { departmentsOf, readTables } from "./sheet-data";
import { rowTiming, STEP_COL, STEP_DATE_COL } from "./tracking";
import type { DB, Department } from "./types";

/**
 * The morning check: every SKU on its second last allowed day in a department (the call
 * day, see rowTiming) or past its last day ("late"). For each department with any, a call
 * task goes on Follow-up calls and, with Bolna set up, the department's person gets a
 * call at 10:00 with the list.
 */

export type AlertItem = { sku: string; sheet: string; tab: string; step: string; days: number; limit: number; state: "due" | "late" };
export type DepartmentAlert = { dep: Department; due: AlertItem[]; late: AlertItem[] };

export const bolnaReady = () => !!(process.env.BOLNA_API_KEY && process.env.BOLNA_AGENT_ID);

/** Calls go out at this time, India time. */
export const CALL_TIME = "10:00";

/** Now in India as HH:MM. */
export const istClock = (d = new Date()) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

/**
 * When to place today's calls: 10:00 India time if that's still ahead (Bolna holds the
 * call until then), otherwise straight away.
 */
export function callSlot(today: string, now = new Date()): string | undefined {
  return istClock(now) < CALL_TIME ? `${today}T${CALL_TIME}:00.000+05:30` : undefined;
}

/** 10-digit Indian mobile or +91… → +91XXXXXXXXXX (E.164), else null. */
export function e164(raw: string) {
  const d = raw.replace(/[^\d+]/g, "");
  if (/^\+\d{10,15}$/.test(d)) return d;
  const digits = d.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return null;
}

export async function collectAlerts(db: DB): Promise<DepartmentAlert[]> {
  const deps = departmentsOf(db);
  const today = todayIso();
  const byDep = new Map<string, DepartmentAlert>(deps.map((d) => [d.name, { dep: d, due: [], late: [] }]));
  for (const source of db.sources) {
    for (const { tab, rows, headerIdx, keys, skuCol: skuC } of await readTables(db, source, { now: true })) {
      const stepC = keys.indexOf(STEP_COL);
      const dateC = keys.indexOf(STEP_DATE_COL);
      if (stepC < 0 || dateC < 0) continue;
      rows.slice(headerIdx + 1).forEach((r) => {
        const t = rowTiming(deps, r[stepC] ?? "", r[dateC] ?? "", today);
        // Called about on the second last day, then every day it's late.
        if (!t || !(t.call || t.state === "late")) return;
        const entry = byDep.get(t.department);
        const item: AlertItem = { sku: (skuC >= 0 ? r[skuC] : "") || "(no SKU)", sheet: source.label, tab: tab.name.trim(), step: r[stepC] ?? "", days: t.days, limit: t.limit, state: t.state === "late" ? "late" : "due" };
        if (entry) (t.state === "late" ? entry.late : entry.due).push(item);
      });
    }
  }
  return [...byDep.values()].filter((a) => a.due.length || a.late.length);
}

const list = (items: AlertItem[]) => items.map((i) => `${i.sku} (${i.tab}, ${i.step}, ${i.days} days)`).join("; ");

async function callBolna(phone: string, data: Record<string, string>, at: string | undefined) {
  const res = await fetch("https://api.bolna.ai/call", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.BOLNA_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      agent_id: process.env.BOLNA_AGENT_ID,
      recipient_phone_number: phone,
      user_data: data,
      ...(at ? { scheduled_at: at } : {}),
      // A missed call is tried again after 30 and 60 minutes.
      retry_config: { enabled: true, max_retries: 2, retry_on_statuses: ["no-answer", "busy", "failed"], retry_intervals_minutes: [30, 60] },
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { message?: string; detail?: unknown; execution_id?: string };
  if (!res.ok) throw new Error(`Bolna refused the call (${res.status}): ${typeof body.detail === "string" ? body.detail : (body.message ?? res.statusText)}`);
  return body.execution_id ?? "";
}

/**
 * Run the check once: a call task per department and, with Bolna set up, a call. The
 * cron runs it each morning, once a day; the owner can run it from Data & setup.
 */
export async function runAlerts(db: DB, by: "morning check" | "owner"): Promise<{ text: string; calls: number; tasks: number; problems: string[] }> {
  const alerts = await collectAlerts(db);
  const today = todayIso();
  const at = callSlot(today);
  const problems: string[] = [];
  let calls = 0;
  const tasks: { dep: Department; phone: string; text: string; called: boolean }[] = [];
  for (const a of alerts) {
    const phone = e164(a.dep.phone);
    const who = a.dep.person || a.dep.name;
    const text = `${a.dep.name}: ${a.due.length} SKU${a.due.length === 1 ? "" : "s"} on the second last day (limit ${a.dep.days} days)${a.due.length ? `: ${list(a.due)}` : ""}. Late: ${a.late.length}${a.late.length ? `: ${list(a.late)}` : ""}.`;
    if (!phone) {
      problems.push(`${a.dep.name}: add the responsible person's mobile number on Data & setup.`);
      continue;
    }
    const task = { dep: a.dep, phone, text, called: false };
    tasks.push(task);
    if (bolnaReady()) {
      try {
        await callBolna(phone, {
          person_name: who,
          department: a.dep.name,
          day_limit: String(a.dep.days),
          due_count: String(a.due.length),
          late_count: String(a.late.length),
          due_skus: a.due.map((i) => `${i.sku} (${i.step})`).join(", ") || "none",
          late_skus: a.late.map((i) => `${i.sku} (${i.step}, ${i.days} days)`).join(", ") || "none",
        }, at);
        task.called = true;
        calls++;
      } catch (e) {
        problems.push(`${a.dep.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  const summary = alerts.length
    ? `${by === "owner" ? "Run by the owner" : "Morning check"}: ${alerts.map((a) => `${a.dep.name} ${a.due.length} due, ${a.late.length} late`).join("; ")}. ${tasks.length} call task${tasks.length === 1 ? "" : "s"}, ${calls} call${calls === 1 ? "" : "s"} ${at ? `booked for ${CALL_TIME}` : "placed"}.${problems.length ? ` ${problems.join(" ")}` : ""}`
    : `${by === "owner" ? "Run by the owner" : "Morning check"}: nothing due or late.`;
  await updateDb((d) => {
    for (const t of tasks) {
      d.tasks.unshift({ id: newId("t"), phone: t.phone, name: t.dep.person || t.dep.name, task: t.text.slice(0, 300), deadline: today, lastUpdate: "", status: t.called ? "Called" : "Pending", createdAt: today });
    }
    d.alerts = { lastRun: today, log: [{ at: new Date().toISOString(), text: summary }, ...(d.alerts?.log ?? [])].slice(0, 30) };
  });
  return { text: summary, calls, tasks: tasks.length, problems };
}
