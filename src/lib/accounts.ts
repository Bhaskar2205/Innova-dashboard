import "server-only";
import { createHmac, randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, newId, updateDb } from "./db";
import { STAFF_COOKIE_NAME } from "./staff-access";
import type { Activity, ClientAccount, DB, StaffMember } from "./types";

/**
 * Sign-in for the staff portal (name + 6-digit PIN) and the client portal
 * (login ID + password). The owner's dashboard keeps its own password (lib/auth).
 *
 * - PINs and passwords are stored only as scrypt hashes.
 * - A session is a cookie signed with SESSION_SECRET (or a random secret kept in
 *   the database), holding the account id and its version number. Resetting a
 *   PIN/password or removing access raises the version, which ends old sessions.
 * - After 8 wrong tries in 15 minutes an account is locked for 15 minutes.
 */

const scrypt = promisify(scryptCallback) as (secret: string, salt: Buffer, length: number) => Promise<Buffer>;

export type Role = "staff" | "client";
export const STAFF_COOKIE = STAFF_COOKIE_NAME;
export const CLIENT_COOKIE = "innov_client";
const cookieName = (role: Role) => (role === "staff" ? STAFF_COOKIE : CLIENT_COOKIE);
const SESSION_DAYS = 30;

/* ---------- PINs and passwords ---------- */

export async function hashSecret(secret: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(secret, salt, 32);
  return `s1$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export async function verifySecret(secret: string, stored: string) {
  const [tag, salt, hash] = stored.split("$");
  if (tag !== "s1" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = await scrypt(secret, Buffer.from(salt, "base64url"), want.length);
  return got.length === want.length && timingSafeEqual(got, want);
}

export const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** 10 letters and digits in two groups, without look-alikes (0/o, 1/l/i). */
export function newPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < 10; i++) s += abc[randomInt(abc.length)];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

export function loginIdFor(name: string, taken: string[]) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 16) || "client";
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}${n}`;
  return id;
}

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/* ---------- Sessions ---------- */

type Session = { r: Role; id: string; v: number; exp: number };

async function sessionKey(db: DB): Promise<string> {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (db.meta.secret) return db.meta.secret;
  return updateDb((d) => (d.meta.secret ??= randomBytes(32).toString("base64url")));
}

function sign(s: Session, key: string) {
  const body = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`;
}

function verify(token: string, key: string): Session | null {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = createHmac("sha256", key).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Session;
    return s.exp > Date.now() / 1000 ? s : null;
  } catch {
    return null;
  }
}

export async function startSession(role: Role, account: { id: string; v: number }, db: DB) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  (await cookies()).set(cookieName(role), sign({ r: role, id: account.id, v: account.v, exp }, await sessionKey(db)), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function endSession(role: Role) {
  (await cookies()).delete(cookieName(role));
}

/** The signed-in account for a role (and the data it was checked against), or null. Reads the data only if a cookie is present. */
async function signedIn<T extends { id: string; active: boolean; v: number }>(role: Role, list: (db: DB) => T[]): Promise<{ db: DB; me: T } | null> {
  const token = (await cookies()).get(cookieName(role))?.value;
  if (!token) return null;
  const db = await getDb();
  const s = verify(token, await sessionKey(db));
  const me = s && s.r === role ? list(db).find((x) => x.id === s.id && x.active && x.v === s.v) : undefined;
  return me ? { db, me } : null;
}

/** The signed-in staff member, or null. */
export const currentStaff = (): Promise<{ db: DB; me: StaffMember } | null> => signedIn("staff", (db) => db.staff);

/** The signed-in client, or null. */
export const currentClient = (): Promise<{ db: DB; me: ClientAccount } | null> => signedIn("client", (db) => db.clients);

/** For portal pages: the signed-in account, or off to that portal's sign-in page. */
export async function requireStaff() {
  const s = await currentStaff();
  if (!s) redirect("/staff/login");
  return s;
}

export async function requireClient() {
  const s = await currentClient();
  if (!s) redirect("/portal/login");
  return s;
}

/* ---------- Slowing down guessing ---------- */

const MAX_FAILS = 8;
const WINDOW_MS = 15 * 60_000;

/** When the account is locked, the time it opens again (India time), else null. */
export function lockedUntil(db: DB, key: string): string | null {
  const f = db.meta.loginFails?.[key];
  if (!f || f.count < MAX_FAILS || Date.parse(f.until) < Date.now()) return null;
  return new Date(f.until).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export async function noteFailure(key: string) {
  await updateDb((d) => {
    const fails = (d.meta.loginFails ??= {});
    const now = Date.now();
    for (const [k, f] of Object.entries(fails)) if (Date.parse(f.until) < now) delete fails[k];
    const f = fails[key];
    if (!f) fails[key] = { count: 1, until: new Date(now + WINDOW_MS).toISOString() };
    else if (++f.count >= MAX_FAILS) f.until = new Date(now + WINDOW_MS).toISOString();
  });
}

/* ---------- Activity feed ---------- */

/** Add a line to the "who did what" feed (keeps the latest 1,000). Call inside updateDb. */
export function logActivity(db: DB, a: Omit<Activity, "id" | "at">) {
  db.activity.push({ id: newId("a"), at: new Date().toISOString(), ...a });
  if (db.activity.length > 1000) db.activity.splice(0, db.activity.length - 1000);
}
