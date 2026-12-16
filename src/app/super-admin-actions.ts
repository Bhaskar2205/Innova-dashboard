"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hashSecret, logActivity } from "@/lib/accounts";
import { cleanUsername, closeSuper, isSuperPassword, MAIN_USERNAME, openSuper, superReady, superUnlocked } from "@/lib/admins";
import { newId, updateDb } from "@/lib/db";
import { clearTries, takeTry, visitorAddress } from "@/lib/limits";
import { viewer } from "@/lib/viewer";

/**
 * The Super admin page: open it with SUPER_ADMIN_PASSWORD, then add and manage admins
 * (people who sign in to the full dashboard with their own username and password).
 * Every action checks both the sign-in and that Super admin is open.
 */

type Result = { error?: string; message?: string; share?: string } | void;

async function requireSuper() {
  const v = await viewer();
  if (v?.role !== "owner") throw new Error("Please sign in again.");
  if (!(await superUnlocked())) throw new Error("Super admin has locked itself. Open it again with the super admin password.");
  return v;
}

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);

function passwordProblem(p: string) {
  if (p.length < 8) return "The password needs at least 8 characters.";
  if (p.length > 200) return "That password is too long.";
  return null;
}

/** Open the Super admin page for 30 minutes. Wrong tries: 5 per internet connection and 30 in all, per 15 minutes. */
export async function unlockSuper(_prev: { error?: string } | undefined, fd: FormData): Promise<{ error?: string }> {
  const v = await viewer();
  if (v?.role !== "owner") return { error: "Please sign in again." };
  if (!superReady()) return { error: "The super admin password isn't set yet." };
  const visitor = `super:${await visitorAddress()}`;
  const until = (await takeTry(visitor, 5)) ?? (await takeTry("super:all", 30));
  if (until) return { error: `Too many wrong tries. Please try again after ${until}.` };
  if (!isSuperPassword(String(fd.get("password") ?? ""))) {
    await updateDb((db) => logActivity(db, { by: v.name, role: "owner", text: "typed a wrong super admin password" }));
    return { error: "That is not the super admin password." };
  }
  await clearTries(visitor);
  await openSuper();
  await updateDb((db) => logActivity(db, { by: v.name, role: "owner", text: "opened Super admin" }));
  redirect("/super-admin");
}

export async function lockSuper() {
  await closeSuper();
  redirect("/");
}

export async function addAdmin(fd: FormData): Promise<Result> {
  const v = await requireSuper();
  const name = text(fd, "name", 60);
  const username = cleanUsername(text(fd, "username", 60));
  const password = String(fd.get("password") ?? "");
  if (!name) return { error: "Type their name." };
  if (!username) return { error: "The username needs 3–30 small letters or digits (dots, dashes and _ are fine too), no spaces." };
  if (username === MAIN_USERNAME) return { error: `"${MAIN_USERNAME}" is the main sign-in. Choose another username.` };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  const passHash = await hashSecret(password);
  const taken = await updateDb((db) => {
    db.admins ??= [];
    if (db.admins.some((a) => a.username === username)) return true;
    db.admins.push({ id: newId("ad"), name, username, passHash, active: true, v: 1, createdAt: new Date().toISOString() });
    logActivity(db, { by: v.name, role: "owner", text: `added admin ${name} (${username})` });
    return false;
  });
  if (taken) return { error: `The username "${username}" is already taken.` };
  revalidatePath("/super-admin");
  return { message: "Added.", share: `${text(fd, "address", 200)}\nUsername: ${username}\nPassword: ${password}` };
}

export async function resetAdminPassword(id: string, fd: FormData): Promise<Result> {
  const v = await requireSuper();
  const password = String(fd.get("password") ?? "");
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  const passHash = await hashSecret(password);
  const who = await updateDb((db) => {
    const a = db.admins?.find((x) => x.id === id);
    if (!a) return null;
    a.passHash = passHash;
    a.v++;
    logActivity(db, { by: v.name, role: "owner", text: `gave admin ${a.name} a new password` });
    return { name: a.name, username: a.username };
  });
  if (!who) return { error: "That admin is no longer there." };
  revalidatePath("/super-admin");
  return { message: "Password changed.", share: `${text(fd, "address", 200)}\nUsername: ${who.username}\nPassword: ${password}` };
}

export async function setAdminActive(id: string, active: boolean): Promise<Result> {
  const v = await requireSuper();
  const ok = await updateDb((db) => {
    const a = db.admins?.find((x) => x.id === id);
    if (!a) return false;
    a.active = active;
    a.v++;
    logActivity(db, { by: v.name, role: "owner", text: `${active ? "turned on" : "turned off"} admin ${a.name}` });
    return true;
  });
  if (!ok) return { error: "That admin is no longer there." };
  revalidatePath("/super-admin");
  return { message: active ? "Turned on." : "Turned off. They are signed out." };
}

export async function deleteAdmin(id: string): Promise<Result> {
  const v = await requireSuper();
  await updateDb((db) => {
    const a = db.admins?.find((x) => x.id === id);
    if (!a) return;
    db.admins = db.admins!.filter((x) => x.id !== id);
    logActivity(db, { by: v.name, role: "owner", text: `deleted admin ${a.name}` });
  });
  revalidatePath("/super-admin");
}
