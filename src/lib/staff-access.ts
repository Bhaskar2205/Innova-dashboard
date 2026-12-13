import { STAFF_AREAS, type DB, type SheetAccess, type StaffArea, type StaffMember } from "./types";

/**
 * What each staff member may do. The owner chooses it on Staff access. Each area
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
    const a = cleanSheetAccess((raw as Record<string, unknown>)[id]);
    if (a) out[id] = a;
  }
  return out;
}

/** A sheet access as sent by the browser, checked; null for anything else (no access). */
export function cleanSheetAccess(raw: unknown): SheetAccess | null {
  const a = raw as { mode?: unknown; cols?: unknown } | null | undefined;
  if (!a || (a.mode !== "all" && a.mode !== "some")) return null;
  const cols = Array.isArray(a.cols) ? [...new Set(a.cols.filter((c): c is string => typeof c === "string").map((c) => c.slice(0, 120)))].slice(0, 300) : [];
  return { mode: a.mode, cols: a.mode === "all" ? [] : cols };
}

/** One sheet's access in a word or two: "whole table", "2 columns" or "see only". */
export const sheetAccessLabel = (a: SheetAccess) => (a.mode === "all" ? "whole table" : !a.cols.length ? "see only" : a.cols.length === 1 ? "1 column" : `${a.cols.length} columns`);

/** "Sampling sheet (whole table)", "Silver order sheet (2 columns)". */
export function sheetLabels(access: Record<string, SheetAccess> | undefined, names: Record<string, string>) {
  return Object.entries(access ?? {})
    .filter(([id]) => names[id])
    .map(([id, a]) => `${names[id]} (${sheetAccessLabel(a)})`)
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

/* ---------- Locked tabs and asking for them ---------- */

/** How a sheet is named in an access request and in its locked page's address. */
export const sheetWhat = (sheetId: string) => `sheet-${sheetId}`;

/** The page shown instead of a tab or sheet someone doesn't have, where they can ask for it. */
export const lockedPath = (what: string) => `/staff/locked/${encodeURIComponent(what)}`;

/** The tab or sheet a request is about: its name, its page and its sheet id. Null if there is no such tab or sheet. */
export function accessTarget(db: Pick<DB, "sources">, what: string): { label: string; href: string; area?: StaffArea; sheetId?: string } | null {
  const area = STAFF_AREAS.find((a) => a.key === what);
  if (area) return { label: area.label, href: area.href, area: area.key };
  const sheet = db.sources.find((s) => sheetWhat(s.id) === what);
  return sheet ? { label: sheet.label, href: `/sheets/${sheet.id}`, sheetId: sheet.id } : null;
}

/** Does this person already have the tab or sheet? */
export const hasAccess = (s: StaffMember, t: { area?: StaffArea; sheetId?: string }) => (t.area ? staffCan(s, t.area) : !!t.sheetId && !!s.sheets?.[t.sheetId]);

/** Requests waiting for the owner, oldest first, with who asked and for what. Skips people and sheets since removed. */
export function waitingRequests(db: DB) {
  return (db.accessRequests ?? []).flatMap((r) => {
    const person = db.staff.find((s) => s.id === r.staffId && s.active);
    const target = accessTarget(db, r.what);
    return !r.declined && person && target && !hasAccess(person, target) ? [{ ...r, person, target }] : [];
  });
}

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
