import "server-only";
import { createHash } from "crypto";
import { cache } from "react";
import { parseCsv } from "../csv";
import { GoogleAccessError, googleAccount, googleHeaders, inBackground, isBusy, listTabs, readTab } from "../google";
import type { DB, SheetTab, Source, SourceKind } from "../types";
import { dropCopies, fromCopy, missingCopies, readCopy, readNow, type Copy } from "./copies";

/** Google usually answers in 2 to 5 seconds. Without a limit, a request it never answers would hang. */
const GOOGLE_LIMIT_MS = 30_000;

async function askGoogle(url: string, init?: RequestInit) {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(GOOGLE_LIMIT_MS) });
  } catch (e) {
    throw new SheetAccessError(e instanceof Error && e.name === "TimeoutError" ? "Google took too long to answer." : "Google could not be reached.");
  }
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

const tabName = (spreadsheetId: string, gid: string) => `tab:${spreadsheetId}:${gid}`;
const listName = (spreadsheetId: string) => `tabs:${spreadsheetId}`;
const privacyName = (spreadsheetId: string) => `open:${spreadsheetId}`;

/**
 * One tab as rows of text, exactly as the sheet displays it: the kept copy at once
 * (see copies.ts). Pages that use this end with <LiveSheets />, which has an old copy
 * checked with Google in the background.
 */
export const fetchTabRows = cache((spreadsheetId: string, gid: string): Promise<string[][]> => fromCopy(tabName(spreadsheetId, gid), spreadsheetId, () => tabFromGoogle(spreadsheetId, gid)));

/** The same, read from Google now. For work that must match the sheet at this moment. */
export const tabRowsNow = async (spreadsheetId: string, gid: string) => (await readNow(tabName(spreadsheetId, gid), () => tabFromGoogle(spreadsheetId, gid))).value;

/**
 * Uses the dashboard's own Google account when there is one (private sheets); otherwise,
 * or if that account can't open the sheet, the link sharing way ("Anyone with the link
 * can view"). The CSV download also carries the account's sign-in, so when the Sheets API
 * is busy (its 60 reads a minute used up) a private sheet is still read this way: downloads
 * don't count against that limit.
 */
async function tabFromGoogle(spreadsheetId: string, gid: string): Promise<string[][]> {
  let refused: string | null = null;
  try {
    const rows = await readTab(spreadsheetId, gid);
    if (rows) return rows;
  } catch (e) {
    refused = noteRefusal(e);
  }
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`;
  const res = await askGoogle(url, { headers: await googleHeaders() });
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
  if (!(e instanceof GoogleAccessError) || (e.reason !== "not-shared" && e.reason !== "busy")) console.error("Private sheet access:", text);
  return text;
}

export type SheetPrivacy = {
  /** Anyone who has the link can open it. Null if Google couldn't be asked. */
  open: boolean | null;
  /** Can the dashboard's own Google account read it? "none" = no account set up. */
  account: "ok" | "none" | "key" | "api-off" | "not-shared" | "other";
};

/** Who can open this sheet: the public, and the dashboard's own account. */
export const sheetPrivacy = cache((spreadsheetId: string): Promise<SheetPrivacy> => fromCopy(privacyName(spreadsheetId), spreadsheetId, () => privacyFromGoogle(spreadsheetId)));

async function privacyFromGoogle(spreadsheetId: string): Promise<SheetPrivacy> {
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
          .catch((e) => {
            // Busy says nothing about access: keep the last answer (the check is tried again later).
            if (isBusy(e)) throw e;
            return e instanceof GoogleAccessError && e.reason !== "busy" ? e.reason : ("other" as const);
          }),
  ]);
  return { open, account };
}

type TabList = { title: string; tabs: SheetTab[] };

/** Every tab of a spreadsheet (hidden ones too) with its gid and name: the kept list at once. */
export const discoverTabs = cache((spreadsheetId: string): Promise<TabList> => fromCopy(listName(spreadsheetId), spreadsheetId, () => tabsFromGoogle(spreadsheetId)));

/** The same, asked from Google now (when a sheet is being linked). */
export const tabListNow = async (spreadsheetId: string) => (await readNow(listName(spreadsheetId), () => tabsFromGoogle(spreadsheetId, true))).value;

/**
 * Asks the Sheets API when the dashboard has its own Google account; otherwise reads the
 * public editor page, then the lighter htmlview page.
 */
async function tabsFromGoogle(spreadsheetId: string, fresh = false): Promise<TabList> {
  let refused: string | null = null;
  try {
    const list = await listTabs(spreadsheetId, { fresh });
    if (list?.tabs.length) return list;
  } catch (e) {
    refused = noteRefusal(e);
  }
  const id = encodeURIComponent(spreadsheetId);
  const headers = { "User-Agent": "Mozilla/5.0 (dashboard)" };

  const editRes = await askGoogle(`https://docs.google.com/spreadsheets/d/${id}/edit`, { headers });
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

  const viewRes = await askGoogle(`https://docs.google.com/spreadsheets/d/${id}/htmlview`, { headers });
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

/* ---------- Keeping the copies current ---------- */

/** One thing read from Google and kept, with how to read it again. */
type Kept = { name: string; spreadsheetId: string; label: string; load: () => Promise<unknown> };

const tabsKept = (s: Source): Kept[] =>
  s.tabs.map((t) => ({ name: tabName(s.spreadsheetId, t.gid), spreadsheetId: s.spreadsheetId, label: `${s.label}, ${t.name.trim()}`, load: () => tabFromGoogle(s.spreadsheetId, t.gid) }));

const aboutKept = (s: Source): Kept[] => [
  { name: listName(s.spreadsheetId), spreadsheetId: s.spreadsheetId, label: s.label, load: () => tabsFromGoogle(s.spreadsheetId) },
  { name: privacyName(s.spreadsheetId), spreadsheetId: s.spreadsheetId, label: s.label, load: () => privacyFromGoogle(s.spreadsheetId) },
];

/** Once each, even when a spreadsheet is linked for two pages. */
const once = (list: Kept[]) => [...new Map(list.map((k) => [k.name, k])).values()];

/** What a browser calls a copy. It never sees the spreadsheet's own id this way (staff and clients use this too). */
export const publicName = (name: string) => createHash("sha256").update(name).digest("hex").slice(0, 20);

/** Run over a list, a few at a time, so Google isn't asked for everything at once. */
async function fewAtATime<T, R>(list: T[], max: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(max, list.length) }, async () => {
      while (next < list.length) {
        const i = next++;
        out[i] = await run(list[i]);
      }
    }),
  );
  return out;
}

/** Someone else's check this recent is good enough. */
const JUST_NOW_MS = 30_000;

/**
 * Check copies a page is showing with Google. `shown` is what the browser has: each
 * copy's public name and version. Says whether anything is different now.
 * `freshMs`: a copy read from Google this recently is taken as it is (an open page checking
 * again every few minutes: however many pages are open, Google is asked once in that time).
 */
export function checkShown(db: DB, shown: [string, string][], freshMs = JUST_NOW_MS): Promise<{ changed: boolean; problems: string[] }> {
  // Can wait: pages being opened get Google's reads first.
  return inBackground(() => checkShownNow(db, shown, freshMs));
}

async function checkShownNow(db: DB, shown: [string, string][], freshMs: number): Promise<{ changed: boolean; problems: string[] }> {
  const all = new Map(once(db.sources.flatMap((s) => [...tabsKept(s), ...aboutKept(s)])).map((k) => [publicName(k.name), k]));
  const results = await fewAtATime(shown, 8, async ([pub, v]): Promise<{ changed: boolean; problem?: string }> => {
    const kept = all.get(pub);
    if (!kept) return { changed: false };
    const have = await readCopy(kept.name, kept.spreadsheetId);
    if (have && !have.edited && Date.now() - have.at < freshMs) return { changed: have.v !== v };
    try {
      const now: Copy<unknown> = await readNow(kept.name, kept.load);
      return { changed: now.v !== v };
    } catch (e) {
      // Google busy: the copy stays, and is checked again on the next page. Not worth a message.
      if (isBusy(e)) return { changed: !!have && have.v !== v };
      return { changed: !!have && have.v !== v, problem: `${kept.label}: ${e instanceof Error ? e.message : String(e)}` };
    }
  });
  return { changed: results.some((r) => r.changed), problems: results.flatMap((r) => (r.problem ? [r.problem] : [])) };
}

/** Which sheets a Refresh button reads again: some kinds, or one tab. Everything when left out. */
export type SheetScope = { kinds?: SourceKind[]; source?: string; gid?: string };

/** The Refresh button: read from Google now. Returns what could not be read. */
export async function rereadSheets(db: DB, scope?: SheetScope): Promise<string[]> {
  const list = db.sources
    .filter((s) => (!scope?.kinds || scope.kinds.includes(s.kind)) && (!scope?.source || s.id === scope.source))
    .flatMap((s) => [...tabsKept(s).filter((k) => !scope?.gid || k.name === tabName(s.spreadsheetId, scope.gid)), ...(scope ? [] : aboutKept(s))]);
  const problems = await fewAtATime(once(list), 10, (k) => readNow(k.name, k.load).then(() => "", (e) => `${k.label}: ${e instanceof Error ? e.message : String(e)}`));
  return problems.filter(Boolean);
}

let warming = false;

/** Read every linked tab that has no copy yet, so the first person to open its page doesn't wait. */
export async function warmSheets(db: DB) {
  if (warming) return;
  warming = true;
  try {
    const list = once(db.sources.flatMap((s) => [...tabsKept(s), ...aboutKept(s)]));
    const missing = new Set(await missingCopies(list.map((k) => k.name)));
    await inBackground(() => fewAtATime(list.filter((k) => missing.has(k.name)), 5, (k) => readNow(k.name, k.load).catch(() => undefined)));
  } finally {
    warming = false;
  }
}

/** When a sheet is unlinked, or tabs are unpicked: forget copies no linked page uses any more. */
export async function forgetUnused(before: Source[], db: DB) {
  const names = (list: Source[]) => list.flatMap((s) => [...tabsKept(s), ...aboutKept(s)].map((k) => k.name));
  const used = new Set(names(db.sources));
  await dropCopies([...new Set(names(before))].filter((n) => !used.has(n)));
}
