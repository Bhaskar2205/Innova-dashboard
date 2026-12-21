import "server-only";
import { newId, updateDb } from "@/lib/db";
import type { AgentWork } from "@/lib/types";

/**
 * "Task done" emails from the owner's agent, sent with Resend (resend.com, free up to
 * 100 a day). On when RESEND_API_KEY and NOTIFY_EMAIL are set in Vercel. Without a
 * domain of your own, Resend only delivers to the email address the Resend account was
 * made with, so make the account with the address that should get the emails.
 */

const FROM_DEFAULT = "Innov Creaton Agent <onboarding@resend.dev>";
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/** The addresses in NOTIFY_EMAIL (one, or several split by commas). */
export function notifyAddresses(): string[] {
  return (process.env.NOTIFY_EMAIL ?? "")
    .split(/[,;\s]+/)
    .map((a) => a.trim())
    .filter((a) => EMAIL.test(a))
    .slice(0, 10);
}

export type EmailStatus = "on" | "off" | "half";
export function emailStatus(): EmailStatus {
  const key = !!process.env.RESEND_API_KEY?.trim();
  const to = notifyAddresses().length > 0;
  return key && to ? "on" : key || to ? "half" : "off";
}

/** "ow***@example.com": shown on screen so the owner knows where it went, without the whole address. */
export const hideEmail = (a: string) => a.replace(/^(.{1,2})[^@]*(@.*)$/, "$1***$2");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const plain = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "").trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Send one email. Never throws: returns what went wrong in plain words. */
async function send(subject: string, text: string, html: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = process.env.RESEND_API_KEY?.trim();
  const to = notifyAddresses();
  if (!key || !to.length) return { ok: false, error: "Emails are off: add RESEND_API_KEY and NOTIFY_EMAIL in Vercel, then redeploy." };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.NOTIFY_FROM?.trim() || FROM_DEFAULT, to, subject, text, html }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { message?: string; name?: string } | null;
    console.error("Notify: Resend said", res.status, body?.name, body?.message);
    if (res.status === 401) return { ok: false, error: "Resend did not accept the key. Check RESEND_API_KEY in Vercel." };
    if (res.status === 403)
      return { ok: false, error: "Resend can only email the address the Resend account was made with. Put that address in NOTIFY_EMAIL, or add your own domain in Resend." };
    if (res.status === 429) return { ok: false, error: "Today's free emails are used up (100 a day). They start again tomorrow." };
    return { ok: false, error: `Resend could not send it (${body?.message ?? res.status}).` };
  } catch {
    return { ok: false, error: "Couldn't reach Resend to send the email." };
  }
}

function page(title: string, rows: string, link: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f1e7;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#2b241b">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="background:#16130f;color:#f7e8c4;border-radius:14px 14px 0 0;padding:16px 20px;font-size:15px;font-weight:600">Innov Creaton Agent</div>
<div style="background:#fff;border:1px solid #e8dcc6;border-top:0;border-radius:0 0 14px 14px;padding:20px">
<h1 style="margin:0 0 14px;font-size:19px;line-height:1.3">${esc(title)}</h1>
${rows}
${link ? `<p style="margin:20px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#b8894a;color:#fff;text-decoration:none;padding:10px 16px;border-radius:9px;font-weight:600;font-size:14px">Open the dashboard</a></p>` : ""}
</div>
<p style="margin:12px 4px 0;font-size:12px;color:#8a7c66">Sent by your dashboard's agent when it finishes a task.</p>
</div></body></html>`;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Email the owner what the agent just did. */
export async function emailTaskDone(w: AgentWork, reply: string, link: string) {
  const answer = cut(plain(reply), 2000);
  const subject = `Task done: ${cut(w.ask.replace(/\s+/g, " "), 70)}`;
  const text = [
    `${w.by} asked (${when(w.at)} IST): ${w.ask}`,
    "",
    "Done:",
    ...w.did.map((d) => `- ${d}`),
    ...(answer ? ["", `Agent: ${answer}`] : []),
    ...(link ? ["", `Open the dashboard: ${link}`] : []),
  ].join("\n");
  const html = page(
    "Task done",
    `<p style="margin:0 0 6px;font-size:13px;color:#8a7c66">${esc(w.by)} asked · ${esc(when(w.at))} IST</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.5">“${esc(w.ask)}”</p>
<div style="border:1px solid #cfe5d2;background:#f2faf3;border-radius:10px;padding:12px 14px">
<div style="font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#2e7d43;margin-bottom:6px">Done</div>
${w.did.map((d) => `<div style="font-size:14px;line-height:1.5;margin:3px 0">✓ ${esc(d)}</div>`).join("")}
</div>
${answer ? `<p style="margin:16px 0 0;font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(answer)}</p>` : ""}`,
    link,
  );
  return send(subject, text, html);
}

/** The test button on Data & setup. */
export async function emailTest(link: string) {
  return send(
    "Test: task-done emails are working",
    `This is a test from your dashboard. From now on, when the agent finishes a task, it emails you what it did.${link ? `\n\n${link}` : ""}`,
    page("Task-done emails are working", `<p style="margin:0;font-size:15px;line-height:1.6">From now on, when the agent finishes a task, it emails you what it did.</p>`, link),
  );
}

/** Keep a task in the agent's work log (the agent reads it back for "what did you do today?"). */
export async function logAgentWork(by: string, ask: string, did: string[]): Promise<AgentWork> {
  const w: AgentWork = { id: newId("w"), at: new Date().toISOString(), by, ask: cut(ask.trim(), 500) || "Confirmed on screen", did: did.map((d) => cut(d, 300)).slice(0, 40) };
  await updateDb((db) => {
    db.agentLog = [...(db.agentLog ?? []), w].slice(-300);
  });
  return w;
}
