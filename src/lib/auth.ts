/**
 * Dashboard password, set with DASHBOARD_PASSWORD.
 * On the office computer it is optional. Online (Vercel) the dashboard stays locked
 * until a password is set, because the pages show job workers' phones and payments.
 * Signing in stores a cookie holding an HMAC of a fixed text keyed by the password,
 * so changing the password signs everyone out.
 */
export const AUTH_COOKIE = "innov_auth";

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

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function isSignedIn(cookieValue: string | undefined) {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return !lockedUntilPasswordSet();
  if (!cookieValue) return false;
  return sameText(cookieValue, await authToken(password));
}

export async function checkPassword(attempt: string) {
  const password = process.env.DASHBOARD_PASSWORD ?? "";
  return !!password && sameText(await authToken(attempt), await authToken(password));
}
