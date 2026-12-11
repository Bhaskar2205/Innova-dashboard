import { STAFF_AREAS, type StaffArea, type StaffMember } from "./types";

/**
 * What each staff member may do. The owner chooses it on Staff & entries. Each area
 * opens one dashboard page for them, plus its quick-entry screen in the staff portal
 * where there is one. Every page and every save checks it, and staff never see money
 * (payments, dues, order values) or job workers' phone numbers.
 *
 * No server-only imports: proxy.ts and client components use this too.
 */

/** The staff sign-in cookie (set in lib/accounts). */
export const STAFF_COOKIE_NAME = "innov_staff";

/** The area a dashboard page belongs to, if staff can be given it. */
export function staffPageArea(path: string): StaffArea | null {
  const hit = STAFF_AREAS.find((a) => path === a.href || path.startsWith(`${a.href}/`));
  return hit ? hit.key : null;
}

/** The dashboard pages a staff member has, as menu links. */
export const staffPages = (areas: StaffArea[]) => STAFF_AREAS.filter((a) => areas.includes(a.key));

const ALL: StaffArea[] = STAFF_AREAS.map((a) => a.key);

/** What staff added before access could be chosen could do: the four quick-entry screens of the time. */
const OLDER_STAFF: StaffArea[] = ["stock", "production", "qc", "orders"];

/** Staff added before access could be chosen keep those four, plus sampling if it was switched on. */
export function staffAreas(s: Pick<StaffMember, "access" | "sampling">): StaffArea[] {
  const have: StaffArea[] = s.access ?? [...OLDER_STAFF, ...(s.sampling ? (["sampling"] as const) : [])];
  return ALL.filter((k) => have.includes(k));
}

export const staffCan = (s: Pick<StaffMember, "access" | "sampling">, area: StaffArea) => staffAreas(s).includes(area);

/** The areas ticked in a form's "access" checkboxes, in the usual order. */
export function areasFrom(fd: FormData): StaffArea[] {
  const got = new Set(fd.getAll("access").map(String));
  return ALL.filter((k) => got.has(k));
}

/** "Everything", or "Stock in / out, Sampling". */
export function areaLabels(areas: StaffArea[]) {
  if (areas.length === ALL.length) return "Everything";
  return STAFF_AREAS.filter((a) => areas.includes(a.key)).map((a) => a.label).join(", ") || "Nothing";
}
