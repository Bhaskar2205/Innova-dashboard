import "server-only";
import { createHash } from "crypto";
import { readDbNow, updateDb } from "./db";
import type { DB } from "./types";

/**
 * Google reCAPTCHA on the three sign-in pages: the "I'm not a robot" tick box. It stops
 * programs that try passwords and PINs by themselves; the try limits (lib/limits) and the
 * passwords still apply after it.
 *
 * Off until both RECAPTCHA_SITE_KEY and RECAPTCHA_SECRET_KEY are set (a "Challenge (v2)"
 * tick box key). The same two settings open the Content-Security-Policy for Google's tick
 * box in next.config.ts.
 *
 * Google answers a wrong secret key exactly like a bad tick, so one wrong paste would lock
 * everyone out. The check is therefore strict only once Google has confirmed a real tick
 * with these very keys; that is remembered in the store.
 */

const siteKey = () => (process.env.RECAPTCHA_SITE_KEY ?? "").trim();
const secretKey = () => (process.env.RECAPTCHA_SECRET_KEY ?? "").trim();

/** The public key the tick box needs, or "" while the check is off. */
export const robotCheckKey = () => (secretKey() ? siteKey() : "");

const fingerprint = () => createHash("sha256").update(`${siteKey()}|${secretKey()}`).digest("hex").slice(0, 24);

/** Ask Google about one answer: true, false, or null when Google could not be reached. */
async function confirmedByGoogle(answer: string): Promise<boolean | null> {
  try {
    const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: secretKey(), response: answer }),
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    });
    return res.ok ? ((await res.json()) as { success?: boolean }).success === true : null;
  } catch {
    return null;
  }
}

/** Null when the sign-in may go on, else what to tell the person. */
export async function robotProblem(fd: FormData): Promise<string | null> {
  if (!robotCheckKey()) return null;
  const answer = String(fd.get("g-recaptcha-response") ?? "");
  const proven = (await readDbNow()).meta.robotCheck === fingerprint();
  if (!answer) return proven ? "Please tick “I'm not a robot” first." : null;
  const ok = await confirmedByGoogle(answer);
  if (ok && !proven) {
    await updateDb((db) => {
      db.meta.robotCheck = fingerprint();
    });
  }
  // Google out of reach must not lock the owner out; the try limits and password remain.
  return ok === false && proven ? "The robot check has expired. Please tick it again." : null;
}

export type RobotCheckStatus = "off" | "half" | "waiting" | "on";

/** For Data & setup. */
export function robotCheckStatus(db: DB): RobotCheckStatus {
  if (!siteKey() && !secretKey()) return "off";
  if (!robotCheckKey()) return "half";
  return db.meta.robotCheck === fingerprint() ? "on" : "waiting";
}
