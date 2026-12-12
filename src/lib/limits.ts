import "server-only";
import { createHash } from "crypto";
import { headers } from "next/headers";
import { KEY_PREFIX, redis, storageMode } from "./db";

/**
 * Stops password and PIN guessing on all three sign-in screens.
 *
 * Every try is counted before the password is checked, in one step, so sending many
 * tries at the same instant doesn't get around the limit. Counts are kept apart from
 * the dashboard's own data and clear themselves after 15 minutes.
 */

const WINDOW_MS = 15 * 60_000;

/** Add one to a counter that expires; returns the count and the milliseconds left. */
const COUNT_TRY = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { n, redis.call('PTTL', KEYS[1]) }`;

const local = new Map<string, { count: number; until: number }>();

// Hashed, so names, login IDs and internet addresses are never stored as they are.
const keyFor = (name: string) => `${KEY_PREFIX}:tries:${createHash("sha256").update(name).digest("hex").slice(0, 32)}`;

async function count(key: string): Promise<{ n: number; left: number }> {
  if (storageMode() === "database") {
    const [n, left] = (await redis(["EVAL", COUNT_TRY, "1", key, String(WINDOW_MS)])) as [number, number];
    return { n: Number(n), left: Number(left) };
  }
  const now = Date.now();
  for (const [k, t] of local) if (t.until < now) local.delete(k);
  const t = local.get(key) ?? { count: 0, until: now + WINDOW_MS };
  t.count++;
  local.set(key, t);
  return { n: t.count, left: t.until - now };
}

/** Count one sign-in try. Returns null if it may go ahead, or the time (India) to try again after. */
export async function takeTry(name: string, max = 8): Promise<string | null> {
  const { n, left } = await count(keyFor(name));
  if (n <= max) return null;
  return new Date(Date.now() + Math.max(left, 0)).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** Forget the tries after a correct sign-in. */
export async function clearTries(name: string) {
  const key = keyFor(name);
  if (storageMode() === "database") await redis(["DEL", key]);
  else local.delete(key);
}

/** The visitor's internet address. Vercel sets these headers itself, so they can't be faked online. */
export async function visitorAddress() {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
}
