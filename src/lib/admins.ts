import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { ADMIN_TOKEN, AUTH_COOKIE, isSignedIn, readAdminToken } from "./auth";
import { getDb } from "./db";

/**
 * Who is signed in to the owner's dashboard, and the Super admin lock.
 *
 * - Username "owner" with the dashboard password (DASHBOARD_PASSWORD) is the main sign-in.
 * - Admins are added on the Super admin page, each with a username and password.
 * - The Super admin page opens with SUPER_ADMIN_PASSWORD, set in Vercel (never in the
 *   code: the code is public). It stays open for 30 minutes in that browser, for that
 *   sign-in only.
 */

export const MAIN_USERNAME = "owner";
export const SUPER_COOKIE = "innov_super";
const SUPER_MINUTES = 30;

export type OwnerSession = { name: string; adminId?: string };

/** The owner or admin signed in with this cookie, checked against the database for admins; null if none. */
export async function ownerSession(cookieValue: string | undefined): Promise<OwnerSession | null> {
  if (!(await isSignedIn(cookieValue))) return null;
  const token = cookieValue?.startsWith(ADMIN_TOKEN) ? await readAdminToken(cookieValue) : null;
  if (!token) return { name: "Owner" };
  const me = ((await getDb()).admins ?? []).find((a) => a.id === token.id && a.active && a.v === token.v);
  return me ? { name: me.name, adminId: me.id } : null;
}

export const ownerSignedIn = async (cookieValue: string | undefined) => !!(await ownerSession(cookieValue));

/** Usernames: lower case, 3–30 of a-z 0-9 . _ - */
export function cleanUsername(raw: string): string | null {
  const u = raw.trim().toLowerCase();
  return /^[a-z0-9._-]{3,30}$/.test(u) ? u : null;
}

/* ---------- the Super admin lock ---------- */

export const superReady = () => !!process.env.SUPER_ADMIN_PASSWORD;

const superMac = (exp: number, signIn: string) =>
  createHmac("sha256", `super-admin|${process.env.SUPER_ADMIN_PASSWORD ?? ""}`).update(`${exp}|${signIn}`).digest("base64url");

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Is this the super admin password? Compared without giving away how much matched. */
export function isSuperPassword(attempt: string) {
  const want = process.env.SUPER_ADMIN_PASSWORD ?? "";
  const h = (s: string) => createHmac("sha256", "super-admin-check").update(s).digest("base64url");
  return !!want && same(h(attempt), h(want));
}

/** Has the Super admin page been opened in this browser, for this sign-in, in the last 30 minutes? */
export async function superUnlocked() {
  if (!superReady()) return false;
  const jar = await cookies();
  const [exp, mac] = (jar.get(SUPER_COOKIE)?.value ?? "").split(".");
  const signIn = jar.get(AUTH_COOKIE)?.value ?? "";
  const n = Number(exp);
  return !!mac && Number.isFinite(n) && n > Date.now() / 1000 && same(mac, superMac(n, signIn));
}

export async function openSuper() {
  const jar = await cookies();
  const exp = Math.floor(Date.now() / 1000) + SUPER_MINUTES * 60;
  jar.set(SUPER_COOKIE, `${exp}.${superMac(exp, jar.get(AUTH_COOKIE)?.value ?? "")}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SUPER_MINUTES * 60,
  });
}

export async function closeSuper() {
  (await cookies()).delete(SUPER_COOKIE);
}
