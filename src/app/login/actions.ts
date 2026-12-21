"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySecret } from "@/lib/accounts";
import { MAIN_USERNAME, SUPER_COOKIE } from "@/lib/admins";
import { ADMIN_MAX_AGE, AUTH_COOKIE, adminToken, authToken, checkPassword } from "@/lib/auth";
import { readDbNow, updateDb } from "@/lib/db";
import { clearTries, takeTry, visitorAddress } from "@/lib/limits";
import { robotProblem } from "@/lib/recaptcha";
import { STAFF_COOKIE_NAME } from "@/lib/staff-access";

/**
 * Wrong tries allowed in 15 minutes: 8 from one internet connection, and 60 from
 * everywhere together. The second is high so that a stranger guessing from one place
 * locks out only themselves, not the owner.
 */
const PER_VISITOR = 8;
const ALL_VISITORS = 60;

/** Username "owner" with the dashboard password, or an admin's own username and password (added on Super admin). */
/** `username` comes back with an error so the form keeps what was typed. */
export async function login(_prev: { error?: string; username?: string } | undefined, fd: FormData): Promise<{ error?: string; username?: string }> {
  const typed = String(fd.get("username") ?? "").trim();
  const username = typed.toLowerCase();
  const attempt = String(fd.get("password") ?? "");
  const from = String(fd.get("from") ?? "/");
  // First, so programs can't use up the tries below and lock people out.
  const robot = await robotProblem(fd);
  if (robot) return { error: robot, username: typed };
  const visitor = `owner:${await visitorAddress()}`;
  const until = (await takeTry(visitor, PER_VISITOR)) ?? (await takeTry("owner:all", ALL_VISITORS));
  if (until) return { error: `Too many wrong tries. Please try again after ${until}.`, username: typed };
  const wrong = { error: "That username or password is not right.", username: typed };

  let token: string;
  if (username === MAIN_USERNAME) {
    if (!(await checkPassword(attempt))) return wrong;
    token = await authToken(attempt);
  } else {
    const admin = ((await readDbNow()).admins ?? []).find((a) => a.username === username && a.active);
    if (!admin || !process.env.DASHBOARD_PASSWORD || !(await verifySecret(attempt, admin.passHash))) return wrong;
    token = await adminToken(admin.id, admin.v);
    await updateDb((db) => {
      const a = db.admins?.find((x) => x.id === admin.id);
      if (a) a.lastSeenAt = new Date().toISOString();
    });
  }
  await clearTries(visitor);
  const jar = await cookies();
  jar.set(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_MAX_AGE,
  });
  jar.delete(SUPER_COOKIE);
  // One person per browser: the owner signing in ends a staff sign-in left open here.
  (await cookies()).delete(STAFF_COOKIE_NAME);
  // Only ever go to a page of this site ("//" and "/\\" would lead to another one).
  redirect(/^\/(?![/\\])/.test(from) ? from : "/");
}

export async function logout() {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
  jar.delete(SUPER_COOKIE);
  redirect("/login");
}
