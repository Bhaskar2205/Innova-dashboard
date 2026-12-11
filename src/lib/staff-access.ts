import { STAFF_AREAS, type StaffArea, type StaffMember } from "./types";

/**
 * What each staff member may do in the staff portal. The owner chooses it on
 * Staff & entries. Every staff page and every staff save checks it.
 */

const ALL: StaffArea[] = STAFF_AREAS.map((a) => a.key);

/** Staff added before access could be chosen keep the four original areas, plus sampling if it was switched on. */
export function staffAreas(s: Pick<StaffMember, "access" | "sampling">): StaffArea[] {
  if (s.access) return ALL.filter((k) => s.access!.includes(k));
  return ALL.filter((k) => k !== "sampling" || s.sampling);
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
