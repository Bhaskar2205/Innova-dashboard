import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { currentStaff, STAFF_COOKIE } from "./accounts";
import { ownerSession } from "./admins";
import { AUTH_COOKIE, passwordEnabled } from "./auth";
import { lockedPath, sheetAccessFor, sheetWhat, staffAreas, staffPageArea } from "./staff-access";
import { getDb } from "./db";
import type { StaffArea, StaffMember } from "./types";

/**
 * Who is looking at a dashboard page: the owner or an admin (full dashboard; `name` is
 * "Owner" for the main sign-in), or a staff member (name + PIN) who was given that page
 * on Staff access.
 */
export type Viewer = { role: "owner"; name: string; adminId?: string } | { role: "staff"; me: StaffMember; areas: StaffArea[] };

export const viewer = cache(async (): Promise<Viewer | null> => {
  const owner = await ownerSession((await cookies()).get(AUTH_COOKIE)?.value);
  if (owner && passwordEnabled()) return { role: "owner", ...owner };
  // With no dashboard password set (the office computer) everyone counts as the owner, except someone signed in as staff.
  const s = await currentStaff();
  if (s) return { role: "staff", me: s.me, areas: staffAreas(s.me) };
  return owner ? { role: "owner", ...owner } : null;
});

/** For pages only the owner and admins open (settings, staff, Super admin). */
export async function requireOwner() {
  const v = await viewer();
  if (v?.role !== "owner") redirect("/login");
  return v;
}

/**
 * For a dashboard page staff can be given: the owner, or a staff member with this
 * area. Staff without it see that it is locked and can ask for it; anyone else signs in.
 */
export async function requirePage(area: StaffArea): Promise<Viewer> {
  const v = await viewer();
  if (v?.role === "owner") return v;
  if (v?.role === "staff") {
    if (v.areas.includes(area)) return v;
    // Someone typing the main address goes to their home; a tab they don't have shows its lock.
    redirect(area === "overview" ? "/staff" : lockedPath(area));
  }
  // A staff sign-in that has ended (PIN changed, access removed) goes back to the staff sign-in.
  // The main address is the owner's door, so there it is the owner's.
  redirect(area !== "overview" && (await cookies()).has(STAFF_COOKIE) ? "/staff/login" : "/login");
}

/** Can this person open the page at this address? Used to leave out links that would only send staff back. */
export const opens = (v: Viewer, href: string) => v.role === "owner" || v.areas.includes(staffPageArea(href.split(/[?#]/)[0]) as StaffArea);

/** Money (payments, dues, order values) and job workers' phone numbers are for the owner only. */
export const seesMoney = (v: Viewer) => v.role === "owner";

/** For a sheet page: the owner, or a staff member given that sheet. Staff without it see that it is locked. */
export async function requireSheet(sheetId: string): Promise<Viewer> {
  const v = await viewer();
  if (v?.role === "owner") return v;
  if (v?.role === "staff") {
    if (v.me.sheets?.[sheetId]) return v;
    // Or the page this sheet belongs to (Job workers, Sampling).
    const source = (await getDb()).sources.find((s) => s.id === sheetId);
    if (source && sheetAccessFor(v.me, v.areas, source)) return v;
    redirect(lockedPath(sheetWhat(sheetId)));
  }
  redirect((await cookies()).has(STAFF_COOKIE) ? "/staff/login" : "/login");
}
