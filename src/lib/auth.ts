/**
 * Signing in to the owner's dashboard.
 *
 * - The main sign-in is username "owner" with DASHBOARD_PASSWORD. On the office
 *   computer the password is optional. Online (Vercel) the dashboard stays locked until
 *   it is set, because the pages show job workers' phones and payments. Its cookie holds
 *   an HMAC of a fixed text keyed by the password, so changing the password signs
 *   everyone out.
 * - Admins added on the Super admin page sign in with their own username and password.
 *   Their cookie ("a.…") holds their id and version, signed with a key made from
 *   DASHBOARD_PASSWORD, so it can be checked here without the database. Pages and
 *   actions also check that the admin is still active (lib/admins).
 */
export const AUTH_COOKIE = "innov_auth";
/** Admin sign-ins start with this; the main one is plain hex. */
export const ADMIN_TOKEN = "a.";
const ADMIN_DAYS = 30;

export function passwordEnabled() {
  return !!process.env.DASHBOARD_PASSWORD;
}

/** Online without a password: nothing is shown until one is set. */
export function lockedUntilPasswordSet() {
  return !process.env.DASHBOARD_PASSWORD && !!process.env.VERCEL;
}

export async function authToken(password: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("innov-dashboard-session-v1"));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function adminMac(body: string, password: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(`admin-sign-in|${password}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(body))));
}

/** The cookie for an admin's sign-in (30 days). */
export async function adminToken(id: string, v: number) {
  const body = b64(new TextEncoder().encode(JSON.stringify({ id, v, exp: Math.floor(Date.now() / 1000) + ADMIN_DAYS * 86400 })));
  return `${ADMIN_TOKEN}${body}.${await adminMac(body, process.env.DASHBOARD_PASSWORD ?? "")}`;
}

/** The admin an admin cookie names, if its signature is right and it hasn't run out. Doesn't check the admin is still active. */
export async function readAdminToken(value: string | undefined): Promise<{ id: string; v: number } | null> {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password || !value?.startsWith(ADMIN_TOKEN)) return null;
  const [body, mac] = value.slice(ADMIN_TOKEN.length).split(".");
  if (!body || !mac || !sameText(mac, await adminMac(body, password))) return null;
  try {
    const s = JSON.parse(new TextDecoder().decode(unb64(body))) as { id?: unknown; v?: unknown; exp?: unknown };
    return typeof s.id === "string" && typeof s.v === "number" && typeof s.exp === "number" && s.exp > Date.now() / 1000 ? { id: s.id, v: s.v } : null;
  } catch {
    return null;
  }
}

export const ADMIN_MAX_AGE = ADMIN_DAYS * 86400;

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * A quick check of the cookie for the gate in front of every page (proxy): the main
 * sign-in, or an admin's signed sign-in. Pages and actions use lib/admins instead,
 * which also checks the admin is still active.
 */
export async function isSignedIn(cookieValue: string | undefined) {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return !lockedUntilPasswordSet();
  if (!cookieValue) return false;
  if (cookieValue.startsWith(ADMIN_TOKEN)) return !!(await readAdminToken(cookieValue));
  return sameText(cookieValue, await authToken(password));
}

export async function checkPassword(attempt: string) {
  const password = process.env.DASHBOARD_PASSWORD ?? "";
  return !!password && sameText(await authToken(attempt), await authToken(password));
}
