import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentStaff, STAFF_COOKIE } from "./accounts";
import { AUTH_COOKIE, isSignedIn } from "./auth";
import { staffAreas } from "./staff-access";
import type { StaffArea, StaffMember } from "./types";

/**
 * Who is looking at a dashboard page: the owner (dashboard password), or a staff
 * member (name + PIN) who was given that page on Staff & entries.
 */
export type Viewer = { role: "owner" } | { role: "staff"; me: StaffMember; areas: StaffArea[] };

export async function viewer(): Promise<Viewer | null> {
  if (await isSignedIn((await cookies()).get(AUTH_COOKIE)?.value)) return { role: "owner" };
  const s = await currentStaff();
  return s ? { role: "staff", me: s.me, areas: staffAreas(s.me) } : null;
}

/**
 * For a dashboard page staff can be given: the owner, or a staff member with this
 * area. Staff without it go back to their portal; anyone else to sign in.
 */
export async function requirePage(area: StaffArea): Promise<Viewer> {
  const v = await viewer();
  if (v?.role === "owner") return v;
  if (v?.role === "staff") {
    if (v.areas.includes(area)) return v;
    redirect("/staff");
  }
  // A staff sign-in that has ended (PIN changed, access removed) goes back to the staff sign-in.
  redirect((await cookies()).has(STAFF_COOKIE) ? "/staff/login" : "/login");
}

/** Money (payments, dues, order values) and job workers' phone numbers are for the owner only. */
export const seesMoney = (v: Viewer) => v.role === "owner";

/** For a sheet page: the owner, or a staff member given that sheet. Staff without it go back to their portal. */
export async function requireSheet(sheetId: string): Promise<Viewer> {
  const v = await viewer();
  if (v?.role === "owner") return v;
  if (v?.role === "staff") {
    if (v.me.sheets?.[sheetId]) return v;
    redirect("/staff");
  }
  redirect((await cookies()).has(STAFF_COOKIE) ? "/staff/login" : "/login");
}
