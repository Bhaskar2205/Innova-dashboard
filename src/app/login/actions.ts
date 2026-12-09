"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, authToken, checkPassword } from "@/lib/auth";

export async function login(_prev: { error?: string } | undefined, fd: FormData): Promise<{ error?: string }> {
  const attempt = String(fd.get("password") ?? "");
  const from = String(fd.get("from") ?? "/");
  if (!(await checkPassword(attempt))) return { error: "That password is not right." };
  (await cookies()).set(AUTH_COOKIE, await authToken(attempt), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect(from.startsWith("/") && !from.startsWith("//") ? from : "/");
}

export async function logout() {
  (await cookies()).delete(AUTH_COOKIE);
  redirect("/login");
}
