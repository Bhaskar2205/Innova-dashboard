import "server-only";
import { createSign } from "crypto";

/**
 * The dashboard's own Google account (a "service account"), so your sheets can be
 * private: you share each sheet with this account's email address as a Viewer, and
 * turn off "Anyone with the link".
 *
 * GOOGLE_SERVICE_ACCOUNT holds the whole key file (.json) from Google Cloud. Without
 * it, sheets are read the way they always were, which needs link sharing.
 */

type Key = { client_email: string; private_key: string };

function readKey(): Key | "missing" | "unreadable" {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT?.trim();
  if (!raw) return "missing";
  try {
    const k = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")) as Partial<Key>;
    if (!k.client_email || !k.private_key) return "unreadable";
    return { client_email: k.client_email, private_key: k.private_key.replace(/\\n/g, "\n") };
  } catch {
    return "unreadable";
  }
}

/** The address to share sheets with, or why there is none. */
export function googleAccount(): { email: string } | { problem: "missing" | "unreadable" } {
  const k = readKey();
  return typeof k === "string" ? { problem: k } : { email: k.client_email };
}

// Read-only: the dashboard can never change a sheet.
const SCOPES = "https://www.googleapis.com/auth/spreadsheets.readonly https://www.googleapis.com/auth/drive.readonly";
let held: { token: string; until: number } | null = null;
let asking: Promise<string> | null = null;

async function askToken(k: Key): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: k.client_email, scope: SCOPES, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const signature = createSign("RSA-SHA256").update(body).sign(k.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${signature}` }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !j.access_token) throw new Error(`Google did not accept the dashboard's key (${j.error ?? res.status}).`);
  held = { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 120) * 1000 };
  return j.access_token;
}

/** A short-lived pass for reading sheets, or null when no account is set up. */
async function googleToken(): Promise<string | null> {
  const k = readKey();
  if (typeof k === "string") return null;
  if (held && held.until > Date.now()) return held.token;
  asking ??= askToken(k).finally(() => (asking = null));
  return asking;
}

/** The header to add to a docs.google.com download; empty when there is no account or it isn't working. */
export async function googleHeaders(): Promise<Record<string, string>> {
  const token = await googleToken().catch(() => null);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export class GoogleAccessError extends Error {
  constructor(
    message: string,
    readonly reason: "key" | "api-off" | "not-shared" | "other",
  ) {
    super(message);
  }
}

async function sheetsApi<T>(path: string): Promise<T | null> {
  let token: string | null;
  try {
    token = await googleToken();
  } catch (e) {
    throw new GoogleAccessError(e instanceof Error ? e.message : String(e), "key");
  }
  if (!token) return null;
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (res.ok) return (await res.json()) as T;
  const err = ((await res.json().catch(() => ({}))) as { error?: { message?: string; details?: { reason?: string }[] } }).error;
  if (res.status === 403 && (err?.details?.some((d) => d.reason === "SERVICE_DISABLED") || /has not been used|is disabled/i.test(err?.message ?? ""))) {
    throw new GoogleAccessError("Turn on the Google Sheets API for the dashboard's Google project.", "api-off");
  }
  if (res.status === 403 || res.status === 404) throw new GoogleAccessError("This sheet is not shared with the dashboard's Google account yet.", "not-shared");
  throw new GoogleAccessError(`Google Sheets answered with an error (${res.status}).`, "other");
}

type Listing = { title: string; tabs: { gid: string; name: string }[] };

/** Title and tabs (hidden ones too), or null when no account is set up. */
export async function listTabs(spreadsheetId: string): Promise<Listing | null> {
  const r = await sheetsApi<{ properties?: { title?: string }; sheets?: { properties?: { sheetId?: number; title?: string; sheetType?: string } }[] }>(
    `${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,sheetType)`,
  );
  if (!r) return null;
  return {
    title: r.properties?.title ?? "",
    tabs: (r.sheets ?? []).flatMap((s) => (s.properties && (s.properties.sheetType ?? "GRID") === "GRID" ? [{ gid: String(s.properties.sheetId ?? 0), name: s.properties.title ?? "" }] : [])),
  };
}

/** One tab's rows as the sheet displays them (same shape as Google's CSV), or null when no account is set up. */
export async function readTab(spreadsheetId: string, gid: string): Promise<string[][] | null> {
  const list = await listTabs(spreadsheetId);
  if (!list) return null;
  const tab = list.tabs.find((t) => t.gid === gid);
  if (!tab) throw new GoogleAccessError("Sheet or tab not found.", "other");
  const range = encodeURIComponent(`'${tab.name.replace(/'/g, "''")}'`);
  const r = await sheetsApi<{ values?: unknown[][] }>(`${encodeURIComponent(spreadsheetId)}/values/${range}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`);
  const rows = (r?.values ?? []).map((row) => row.map((c) => String(c ?? "")));
  // Google leaves off empty cells at the end of a row; the CSV has them.
  const width = rows.reduce((w, row) => Math.max(w, row.length), 0);
  return rows.map((row) => (row.length < width ? [...row, ...Array<string>(width - row.length).fill("")] : row));
}
