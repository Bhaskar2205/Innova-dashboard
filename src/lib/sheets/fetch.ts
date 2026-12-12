import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { parseCsv } from "../csv";
import { GoogleAccessError, googleAccount, listTabs, readTab } from "../google";
import type { SheetTab } from "../types";

export const SHEETS_TAG = "google-sheets";

/** Sheets are re-read in the background after 5 minutes; Refresh (updateTag) re-reads at once. */
function sheetCache() {
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  cacheTag(SHEETS_TAG);
}

export function sheetUrl(spreadsheetId: string, gid?: string) {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit${gid ? `#gid=${gid}` : ""}`;
}

/** Pull the spreadsheet id out of a pasted Google Sheets link (or accept a bare id). */
export function spreadsheetIdFromUrl(input: string): string | null {
  const t = input.trim();
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(t);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(t) ? t : null;
}

/**
 * Read one tab as rows of text, exactly as the sheet displays it. Uses the dashboard's
 * own Google account when there is one (private sheets); otherwise, or if that account
 * can't open the sheet, tries the link sharing way ("Anyone with the link can view").
 * Cached for 5 minutes; the Refresh button clears the cache.
 */
export async function fetchTabRows(spreadsheetId: string, gid: string): Promise<string[][]> {
  "use cache";
  sheetCache();
  let refused: string | null = null;
  try {
    const rows = await readTab(spreadsheetId, gid);
    if (rows) return rows;
  } catch (e) {
    refused = noteRefusal(e);
  }
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`;
  const res = await fetch(url);
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || type.includes("text/html")) {
    throw new SheetAccessError(
      refused ?? (res.status === 404 ? "Sheet or tab not found." : `Google did not return the sheet. ${SHARE_HINT}`),
    );
  }
  return parseCsv(await res.text());
}

export class SheetAccessError extends Error {}

const SHARE_HINT = 'Make sure it is shared as "Anyone with the link can view", or set up private access on Data & setup.';

/** Why the dashboard's Google account couldn't read a sheet. Logged, and shown if link sharing is off too. */
function noteRefusal(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (!(e instanceof GoogleAccessError) || e.reason !== "not-shared") console.error("Private sheet access:", text);
  return text;
}

export type SheetPrivacy = {
  /** Anyone who has the link can open it. Null if Google couldn't be asked. */
  open: boolean | null;
  /** Can the dashboard's own Google account read it? "none" = no account set up. */
  account: "ok" | "none" | "key" | "api-off" | "not-shared" | "other";
};

/** Who can open this sheet: the public, and the dashboard's own account. */
export async function sheetPrivacy(spreadsheetId: string): Promise<SheetPrivacy> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  cacheTag(SHEETS_TAG);
  const [open, account] = await Promise.all([
    // Asked without any key: a private sheet sends strangers to Google's sign-in page.
    fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`, { redirect: "manual", signal: AbortSignal.timeout(15_000) })
      .then((r) => {
        void r.body?.cancel();
        return r.status === 200 ? true : r.status >= 500 || r.status === 429 ? null : false;
      })
      .catch(() => null),
    "problem" in googleAccount()
      ? (googleAccount() as { problem: string }).problem === "missing"
        ? ("none" as const)
        : ("key" as const)
      : listTabs(spreadsheetId)
          .then(() => "ok" as const)
          .catch((e) => (e instanceof GoogleAccessError ? e.reason : ("other" as const))),
  ]);
  return { open, account };
}

/**
 * List every tab of a spreadsheet (hidden ones too) with its gid and name.
 * Asks the Sheets API when the dashboard has its own Google account; otherwise reads the
 * public editor page, then the lighter htmlview page.
 */
export async function discoverTabs(spreadsheetId: string): Promise<{ title: string; tabs: SheetTab[] }> {
  "use cache";
  sheetCache();
  let refused: string | null = null;
  try {
    const list = await listTabs(spreadsheetId);
    if (list?.tabs.length) return list;
  } catch (e) {
    refused = noteRefusal(e);
  }
  const id = encodeURIComponent(spreadsheetId);
  const headers = { "User-Agent": "Mozilla/5.0 (dashboard)" };

  const editRes = await fetch(`https://docs.google.com/spreadsheets/d/${id}/edit`, { headers });
  const editHtml = editRes.ok ? await editRes.text() : "";
  const title = titleFrom(editHtml);
  const tabs: SheetTab[] = [];
  const seen = new Set<string>();
  const re = /\[\d+,0,\\"(\d+)\\",\[\{\\"1\\":\[\[0,0,\\"((?:[^"\\]|\\\\.)*)\\"\]/g;
  for (const m of editHtml.matchAll(re)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    tabs.push({ gid: m[1], name: decodeJsString(m[2]) });
  }
  if (tabs.length) return { title, tabs };

  const viewRes = await fetch(`https://docs.google.com/spreadsheets/d/${id}/htmlview`, { headers });
  const viewHtml = viewRes.ok ? await viewRes.text() : "";
  const re2 = /items\.push\(\{name: "((?:[^"\\]|\\.)*)", pageUrl: "[^"]*", gid: "(\d+)"/g;
  for (const m of viewHtml.matchAll(re2)) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    tabs.push({ gid: m[2], name: decodeJsString(m[1]) });
  }
  if (!tabs.length) {
    throw new SheetAccessError(refused ?? `Could not list the tabs. ${SHARE_HINT}`);
  }
  return { title: title || titleFrom(viewHtml), tabs };
}

function titleFrom(html: string) {
  const m = /<title>([^<]*)<\/title>/.exec(html);
  return m ? decodeHtml(m[1].replace(/\s*-\s*Google (Sheets|Drive)\s*$/, "").trim()) : "";
}

function decodeJsString(s: string) {
  return s
    .replace(/\\\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\\\(.)/g, "$1")
    .replace(/\\(.)/g, "$1");
}

function decodeHtml(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
