import "server-only";
import { createSign } from "crypto";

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
    readonly reason: "key" | "api-off" | "not-shared" | "other",
  ) {
    super(message);
  }
}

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
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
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

/** Title and tabs (hidden ones too), or null when no key is set. */
export async function listTabs(spreadsheetId: string): Promise<Listing | null> {
  if ("problem" in googleAccount()) return null;
  const r = (await sheetsApi(`${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,sheetType)`)) as {
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string; sheetType?: string } }[];
  };
  return {
    title: r.properties?.title ?? "",
    tabs: (r.sheets ?? []).flatMap((s) => (s.properties && (s.properties.sheetType ?? "GRID") === "GRID" ? [{ gid: String(s.properties.sheetId ?? 0), name: s.properties.title ?? "" }] : [])),
  };
}

/** One tab's rows as the sheet displays them (same shape as Google's CSV), or null when no key is set. */
export async function readTab(spreadsheetId: string, gid: string): Promise<string[][] | null> {
  const list = await listTabs(spreadsheetId);
  if (!list) return null;
  const tab = list.tabs.find((t) => t.gid === gid);
  if (!tab) throw new GoogleAccessError("Sheet or tab not found.", "other");
  const rows = await readRange(spreadsheetId, a1Tab(tab.name));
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
export async function writeCells(spreadsheetId: string, cells: { range: string; value: string }[]) {
  if (!cells.length) return;
  await sheetsApi(`${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "USER_ENTERED",
      data: cells.map((c) => ({ range: c.range, majorDimension: "ROWS", values: [[c.value]] })),
    }),
  });
}

/** Text that the sheet keeps as written (no formulas, numbers or dates read into it). Empty stays empty. */
export const asText = (s: string) => (s ? `'${s}` : "");
