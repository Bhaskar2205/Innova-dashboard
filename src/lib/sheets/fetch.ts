import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { parseCsv } from "../csv";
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
 * Read one tab as rows of text, exactly as the sheet displays it.
 * Works for sheets shared as "Anyone with the link can view".
 * Cached for 5 minutes; the Refresh button clears the cache.
 */
export async function fetchTabRows(spreadsheetId: string, gid: string): Promise<string[][]> {
  "use cache";
  sheetCache();
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`;
  const res = await fetch(url);
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || type.includes("text/html")) {
    throw new SheetAccessError(
      res.status === 404
        ? "Sheet or tab not found."
        : "Google did not return the sheet. Make sure it is shared as \"Anyone with the link can view\".",
    );
  }
  return parseCsv(await res.text());
}

export class SheetAccessError extends Error {}

/**
 * List every tab of a spreadsheet (hidden ones too) with its gid and name.
 * Reads the public editor page; falls back to the lighter htmlview page.
 */
export async function discoverTabs(spreadsheetId: string): Promise<{ title: string; tabs: SheetTab[] }> {
  "use cache";
  sheetCache();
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
    throw new SheetAccessError(
      "Could not list the tabs. Make sure the sheet is shared as \"Anyone with the link can view\".",
    );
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
