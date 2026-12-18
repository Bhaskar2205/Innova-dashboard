import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createSign } from "crypto";
import { KEY_PREFIX, redis, redisPipeline, storageMode } from "./db";

/**
 * The dashboard's own Google account (a "service account": a robot Google user with its
 * own email address, …@….iam.gserviceaccount.com). One key does two jobs:
 *
 * - Reading: sheets shared with that address can be private (no "Anyone with the link").
 *   Viewer is enough. Sheets not shared with it are still read through link sharing.
 * - Writing: sheets shared with it as Editor can be changed from the sheet pages and the
 *   staff portal. Without Editor, Google refuses every change.
 *
 * Set GOOGLE_SERVICE_ACCOUNT_KEY to the whole JSON key file Google gives you (or that
 * text in base64).
 *
 * No extra package: the sign-in is a JSON Web Token signed here with Node's crypto.
 */

type ServiceKey = { client_email: string; private_key: string };

function serviceKey(): ServiceKey | null {
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_KEY ?? "").trim();
  if (!raw) return null;
  try {
    const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const key = JSON.parse(text) as Partial<ServiceKey>;
    if (!key.client_email || !key.private_key) return null;
    // Keys pasted with literal "\n" instead of line breaks still work.
    return { client_email: key.client_email, private_key: key.private_key.replace(/\\n/g, "\n") };
  } catch {
    return null;
  }
}

/** True when a usable service account key is set. */
export const canWriteSheets = () => serviceKey() !== null;

/** The service account's email: the address to share the sheet with as Editor. */
export const serviceEmail = () => serviceKey()?.client_email ?? "";

/** True when GOOGLE_SERVICE_ACCOUNT_KEY is set but could not be read. */
export const serviceKeyBroken = () => !!(process.env.GOOGLE_SERVICE_ACCOUNT_KEY ?? "").trim() && !serviceKey();

/** The address to share sheets with, or why there is none. */
export function googleAccount(): { email: string } | { problem: "missing" | "unreadable" } {
  const email = serviceEmail();
  return email ? { email } : { problem: serviceKeyBroken() ? "unreadable" : "missing" };
}

export class GoogleAccessError extends Error {
  constructor(
    message: string,
    readonly reason: "key" | "api-off" | "not-shared" | "busy" | "other",
  ) {
    super(message);
  }
}

/* ---------- Staying under Google's read limit ---------- */

/**
 * Google lets the dashboard's account read sheets 60 times a minute, for everyone using the
 * dashboard together; past that it answers 429 and the sheet page turns read-only. So reads
 * are counted here (in the online database, shared by every server) and kept below that:
 * pages may use up to PAGE_READS a minute, and the background checks of kept copies stop at
 * BACKGROUND_READS, so a page someone is opening always has room. A read over the limit is
 * not sent; the caller shows the kept copy instead. If Google still says 429 (another app
 * using the same account), nothing is read for COOL_SECONDS.
 */
const PAGE_READS = 45;
const BACKGROUND_READS = 25;
const COOL_SECONDS = 20;
const BUSY_TEXT = "Google Sheets is busy for a moment (too many reads this minute). It frees up within a minute.";

const backgroundWork = new AsyncLocalStorage<boolean>();

/** Run work whose Google reads can wait (checking kept copies, photo sync): it gets the smaller share of reads. */
export const inBackground = <T>(work: () => Promise<T>): Promise<T> => backgroundWork.run(true, work);

const busyError = () => new GoogleAccessError(BUSY_TEXT, "busy");

/** True when Google refused or skipped a read because of the per-minute limit. */
export const isBusy = (e: unknown) => e instanceof GoogleAccessError && e.reason === "busy";

const coolKey = `${KEY_PREFIX}:gsheets:cool`;
const countKey = (minute: number) => `${KEY_PREFIX}:gsheets:reads:${minute}`;
let local = { minute: 0, n: 0, coolUntil: 0 };

/** May one more read be sent to Google this minute? Counts it if so. */
async function takeRead(): Promise<boolean> {
  const limit = backgroundWork.getStore() ? BACKGROUND_READS : PAGE_READS;
  const minute = Math.floor(Date.now() / 60_000);
  if (storageMode() !== "database") {
    if (Date.now() < local.coolUntil) return false;
    if (local.minute !== minute) local = { ...local, minute, n: 0 };
    if (local.n >= limit) return false;
    local.n++;
    return true;
  }
  try {
    const [cool, n] = await redisPipeline([["GET", coolKey], ["INCR", countKey(minute)], ["EXPIRE", countKey(minute), "120"]]);
    if (cool || Number(n) > limit) {
      // Not sent, so not counted.
      await redis(["DECR", countKey(minute)]).catch(() => undefined);
      return false;
    }
    return true;
  } catch {
    // The database can't be asked: read anyway rather than stop the page.
    return true;
  }
}

/** Google said 429: send no reads for a few seconds. */
async function coolDown() {
  local.coolUntil = Date.now() + COOL_SECONDS * 1000;
  if (storageMode() === "database") await redis(["SET", coolKey, "1", "EX", String(COOL_SECONDS)]).catch(() => undefined);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Google still lets the account open only the sheets shared with it, as Viewer or Editor.
// The second one is for the Excel download that product photos come from.
const SCOPES = "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.readonly";

let token: { value: string; until: number; email: string } | null = null;
let asking: Promise<string> | null = null;

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

async function accessToken(): Promise<string> {
  const key = serviceKey();
  if (!key) throw new GoogleAccessError("The Google key is not set up. The owner can do this on Data & setup.", "key");
  if (token && token.email === key.client_email && token.until > Date.now() + 60_000) return token.value;
  // Several sheets are read at once; they share one sign-in.
  asking ??= askToken(key).finally(() => (asking = null));
  return asking;
}

async function askToken(key: ServiceKey): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: key.client_email,
      scope: SCOPES,
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  let signature: string;
  try {
    signature = createSign("RSA-SHA256").update(`${head}.${claims}`).sign(key.private_key, "base64url");
  } catch {
    throw new GoogleAccessError("The Google key could not be used. Paste the whole JSON key file into GOOGLE_SERVICE_ACCOUNT_KEY again.", "key");
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claims}.${signature}` }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !body.access_token) {
    throw new GoogleAccessError(`Google did not accept the key (${body.error_description ?? res.status}). Make a new JSON key for the service account and paste it again.`, "key");
  }
  token = { value: body.access_token, until: Date.now() + (body.expires_in ?? 3600) * 1000, email: key.client_email };
  return token.value;
}

async function sheetsApi(path: string, init?: RequestInit): Promise<unknown> {
  const isRead = !init?.method || init.method === "GET";
  let res: Response;
  let body: { error?: { message?: string } };
  // A change is tried again after a short wait if Google says it is busy (its write limit is separate);
  // a read is not: the page shows the kept copy instead of waiting.
  for (let attempt = 1; ; attempt++) {
    if (isRead && !(await takeRead())) throw busyError();
    res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    if (res.status !== 429) break;
    if (isRead) {
      await coolDown();
      throw busyError();
    }
    if (attempt >= 4) throw new GoogleAccessError("Google Sheets is busy (too many changes this minute). Wait a moment and try again.", "busy");
    await wait(1500 * 2 ** (attempt - 1) + Math.random() * 500);
  }
  if (res.ok) return body;
  const message = body.error?.message ?? "";
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(message)) {
    throw new GoogleAccessError("The Google Sheets API is not turned on for the service account's project. Enable it in Google Cloud (APIs & Services → Library → Google Sheets API).", "api-off");
  }
  if (res.status === 403) {
    const as = init?.method === "POST" ? " as Editor" : "";
    throw new GoogleAccessError(`Google refused: the sheet is not shared with ${serviceEmail()}${as}. Open the sheet, press Share and add that address${as}.`, "not-shared");
  }
  if (res.status === 404) throw new GoogleAccessError("Google could not find the sheet. Check its link on Data & setup.", "not-shared");
  if (res.status === 400 && /Unable to parse range/i.test(message)) {
    throw new GoogleAccessError("The tab was renamed or removed. Choose the sheet's tabs again on Data & setup.", "other");
  }
  throw new GoogleAccessError(`Google Sheets error (${res.status}): ${body.error?.message ?? res.statusText}`, "other");
}

/** The header to add to a docs.google.com download; empty when there is no key or it isn't working. */
export async function googleHeaders(): Promise<Record<string, string>> {
  if (!canWriteSheets()) return {};
  const value = await accessToken().catch(() => null);
  return value ? { Authorization: `Bearer ${value}` } : {};
}

type Listing = { title: string; tabs: { gid: string; name: string }[] };

/**
 * Each spreadsheet's tab list, kept for a few minutes: reading a tab needs its name, and
 * asking Google for the list every time doubled the reads.
 */
const LISTING_MS = 10 * 60_000;
const listings = new Map<string, { at: number; listing: Listing }>();

/** Title and tabs (hidden ones too), or null when no key is set. `fresh`: ask Google now, not the kept list. */
export async function listTabs(spreadsheetId: string, { fresh = false } = {}): Promise<Listing | null> {
  if ("problem" in googleAccount()) return null;
  const kept = listings.get(spreadsheetId);
  if (!fresh && kept && Date.now() - kept.at < LISTING_MS) return kept.listing;
  const r = (await sheetsApi(`${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,sheetType)`)) as {
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string; sheetType?: string } }[];
  };
  const listing = {
    title: r.properties?.title ?? "",
    tabs: (r.sheets ?? []).flatMap((s) => (s.properties && (s.properties.sheetType ?? "GRID") === "GRID" ? [{ gid: String(s.properties.sheetId ?? 0), name: s.properties.title ?? "" }] : [])),
  };
  listings.set(spreadsheetId, { at: Date.now(), listing });
  return listing;
}

/** One tab's rows as the sheet displays them (same shape as Google's CSV), or null when no key is set. */
export async function readTab(spreadsheetId: string, gid: string): Promise<string[][] | null> {
  let list = await listTabs(spreadsheetId);
  if (!list) return null;
  let tab = list.tabs.find((t) => t.gid === gid);
  // A tab added or renamed since the list was kept.
  if (!tab && listings.has(spreadsheetId)) {
    list = await listTabs(spreadsheetId, { fresh: true });
    tab = list?.tabs.find((t) => t.gid === gid);
  }
  if (!tab) throw new GoogleAccessError("Sheet or tab not found.", "other");
  let rows: string[][];
  try {
    rows = await readRange(spreadsheetId, a1Tab(tab.name));
  } catch (e) {
    // Renamed in Google since the list was kept: forget the list, so the next reading finds the new name.
    if (e instanceof GoogleAccessError && /renamed or removed/.test(e.message)) listings.delete(spreadsheetId);
    throw e;
  }
  // Google leaves off empty cells at the end of a row; the CSV has them.
  const width = rows.reduce((w, row) => Math.max(w, row.length), 0);
  return rows.map((row) => (row.length < width ? [...row, ...Array<string>(width - row.length).fill("")] : row));
}

/** Column number (0 = A) as letters: 0 → A, 25 → Z, 26 → AA. */
export function a1Col(index: number) {
  let s = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** A tab name as it must be written in a range: 'INNOV SAMPLING'. */
export const a1Tab = (name: string) => `'${name.replace(/'/g, "''")}'`;

const asRows = (values: unknown[][] | undefined) => (values ?? []).map((r) => r.map((v) => (v == null ? "" : String(v))));

/**
 * Read a range as text, exactly as the sheet shows it (or, with "FORMULA", each cell's
 * formula where it has one). Row 1 of the result is the range's first row.
 */
export async function readRange(spreadsheetId: string, range: string, render: "FORMATTED_VALUE" | "FORMULA" = "FORMATTED_VALUE"): Promise<string[][]> {
  const body = (await sheetsApi(`${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=${render}&majorDimension=ROWS`)) as {
    values?: unknown[][];
  };
  return asRows(body.values);
}

/** Google's own limit on columns in a tab (column ZZZ). */
export const MAX_COLUMNS = 18278;

/** Google refused a range past the tab's last row or column. */
export const pastGridEdge = (e: unknown) => /exceeds grid limits/i.test(e instanceof Error ? e.message : String(e));

/**
 * Make a tab at least this big (rows and columns count from 1), adding empty rows and
 * columns at its end. A sheet page can type past the tab's current edge, as in Excel;
 * Google needs the room first. Adds a few spare rows so the next new rows fit too.
 */
export async function growTab(spreadsheetId: string, tabId: number, rows: number, cols: number, spareRows = 50) {
  const meta = (await sheetsApi(`${encodeURIComponent(spreadsheetId)}?fields=${encodeURIComponent("sheets.properties(sheetId,gridProperties(rowCount,columnCount))")}`)) as {
    sheets?: { properties?: { sheetId?: number; gridProperties?: { rowCount?: number; columnCount?: number } } }[];
  };
  const grid = meta.sheets?.find((t) => t.properties?.sheetId === tabId)?.properties?.gridProperties;
  if (!grid) throw new GoogleAccessError("The tab was renamed or removed. Choose the sheet's tabs again on Data & setup.", "other");
  const requests: unknown[] = [];
  const haveRows = grid.rowCount ?? 0;
  const haveCols = grid.columnCount ?? 0;
  if (rows > haveRows) requests.push({ appendDimension: { sheetId: tabId, dimension: "ROWS", length: rows - haveRows + spareRows } });
  if (cols > haveCols) requests.push({ appendDimension: { sheetId: tabId, dimension: "COLUMNS", length: Math.min(MAX_COLUMNS, cols) - haveCols } });
  if (requests.length) await sheetsApi(`${encodeURIComponent(spreadsheetId)}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests }) });
  return requests.length > 0;
}

/** Several ranges in one request, as the sheet shows them. */
export async function readRanges(spreadsheetId: string, ranges: string[], render: "FORMATTED_VALUE" | "FORMULA" = "FORMATTED_VALUE"): Promise<string[][][]> {
  const q = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
  const body = (await sheetsApi(`${encodeURIComponent(spreadsheetId)}/values:batchGet?${q}&valueRenderOption=${render}&majorDimension=ROWS`)) as {
    valueRanges?: { values?: unknown[][] }[];
  };
  return ranges.map((_, i) => asRows(body.valueRanges?.[i]?.values));
}

/**
 * Change a sheet's layout: add or delete rows and columns. tabId is the tab's gid.
 * Rows and columns count from 0 here, as Google's API does.
 */
export async function changeLayout(
  spreadsheetId: string,
  change: { insert: "ROWS" | "COLUMNS"; tabId: number; at: number; count?: number } | { remove: "ROWS" | "COLUMNS"; tabId: number; at: number },
  more: { insert: "COLUMNS"; tabId: number; at: number }[] = [],
) {
  const one = (c: typeof change) =>
    "insert" in c
      ? { insertDimension: { range: { sheetId: c.tabId, dimension: c.insert, startIndex: c.at, endIndex: c.at + (c.count ?? 1) }, inheritFromBefore: c.at > 0 } }
      : { deleteDimension: { range: { sheetId: c.tabId, dimension: c.remove, startIndex: c.at, endIndex: c.at + 1 } } };
  // Several column inserts go in one request, applied in order.
  await sheetsApi(`${encodeURIComponent(spreadsheetId)}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests: [change, ...more].map(one) }) });
}

/** Write blocks of cells (each range a rectangle, values row by row), as if typed. */
export async function writeRanges(spreadsheetId: string, blocks: { range: string; values: string[][] }[]) {
  if (!blocks.length) return;
  await sheetsApi(`${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: blocks.map((b) => ({ range: b.range, majorDimension: "ROWS", values: b.values })) }),
  });
}

/**
 * Write single cells, all in one request. Values are entered as if typed into the
 * sheet, so dates become dates. Pass text with a leading apostrophe (asText) to keep
 * it exactly as written.
 */
export async function writeCells(spreadsheetId: string, cells: { range: string; value: string }[]): Promise<string[]> {
  if (!cells.length) return [];
  // Google sends back how each cell now shows (a typed date as the sheet formats it), at no
  // extra read: the sheet page keeps its copy up to date with this instead of reading the tab again.
  const r = (await sheetsApi(`${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "USER_ENTERED",
      includeValuesInResponse: true,
      responseValueRenderOption: "FORMATTED_VALUE",
      data: cells.map((c) => ({ range: c.range, majorDimension: "ROWS", values: [[c.value]] })),
    }),
  })) as { responses?: { updatedData?: { values?: unknown[][] } }[] };
  return cells.map((c, i) => {
    const v = r.responses?.[i]?.updatedData?.values?.[0]?.[0];
    return v == null ? "" : String(v);
  });
}

/** Text that the sheet keeps as written (no formulas, numbers or dates read into it). Empty stays empty. */
export const asText = (s: string) => (s ? `'${s}` : "");
