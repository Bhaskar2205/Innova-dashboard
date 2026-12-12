import { STAFF_AREAS, type SheetAccess, type StaffArea, type StaffMember } from "./types";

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

/** Sheet pages live under /sheets/<sheet id>; each checks the person's sheet access itself. */
export const isSheetPath = (path: string) => path.startsWith("/sheets/");

/**
 * The sheets ticked in a form's "sheets" field: JSON of { sheetId: { mode, cols } },
 * kept only for sheets that exist, with "all" (whole table) or "some" (selected columns).
 */
export function sheetsFrom(fd: FormData, sheetIds: string[]): Record<string, SheetAccess> {
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("sheets") ?? "{}"));
  } catch {
    return {};
  }
  const out: Record<string, SheetAccess> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const id of sheetIds) {
    const a = (raw as Record<string, { mode?: unknown; cols?: unknown }>)[id];
    if (!a || (a.mode !== "all" && a.mode !== "some")) continue;
    const cols = Array.isArray(a.cols) ? [...new Set(a.cols.filter((c): c is string => typeof c === "string").map((c) => c.slice(0, 120)))].slice(0, 300) : [];
    out[id] = { mode: a.mode, cols: a.mode === "all" ? [] : cols };
  }
  return out;
}

/** "Sampling sheet (whole table)", "Silver order sheet (2 columns)". */
export function sheetLabels(access: Record<string, SheetAccess> | undefined, names: Record<string, string>) {
  return Object.entries(access ?? {})
    .filter(([id]) => names[id])
    .map(([id, a]) => `${names[id]} (${a.mode === "all" ? "whole table" : a.cols.length === 1 ? "1 column" : `${a.cols.length} columns`})`)
    .join(", ");
}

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
