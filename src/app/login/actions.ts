"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, authToken, checkPassword } from "@/lib/auth";
import { clearTries, takeTry, visitorAddress } from "@/lib/limits";
import { STAFF_COOKIE_NAME } from "@/lib/staff-access";

/**
 * Wrong tries allowed in 15 minutes: 8 from one internet connection, and 60 from
 * everywhere together. The second is high so that a stranger guessing from one place
 * locks out only themselves, not the owner.
 */
const PER_VISITOR = 8;
const ALL_VISITORS = 60;

export async function login(_prev: { error?: string } | undefined, fd: FormData): Promise<{ error?: string }> {
  const attempt = String(fd.get("password") ?? "");
  const from = String(fd.get("from") ?? "/");
  const visitor = `owner:${await visitorAddress()}`;
  const until = (await takeTry(visitor, PER_VISITOR)) ?? (await takeTry("owner:all", ALL_VISITORS));
  if (until) return { error: `Too many wrong tries. Please try again after ${until}.` };
  if (!(await checkPassword(attempt))) return { error: "That password is not right." };
  await clearTries(visitor);
  (await cookies()).set(AUTH_COOKIE, await authToken(attempt), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  // One person per browser: the owner signing in ends a staff sign-in left open here.
  (await cookies()).delete(STAFF_COOKIE_NAME);
  // Only ever go to a page of this site ("//" and "/\\" would lead to another one).
  redirect(/^\/(?![/\\])/.test(from) ? from : "/");
}

export async function logout() {
  (await cookies()).delete(AUTH_COOKIE);
  redirect("/login");
}
