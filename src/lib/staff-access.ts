import { STAFF_AREAS, type DB, type RowLimit, type SheetAccess, type StaffArea, type StaffMember } from "./types";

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

const names = (raw: unknown, max: number) =>
  Array.isArray(raw) ? [...new Set(raw.filter((c): c is string => typeof c === "string").map((c) => c.replace(/\s+/g, " ").trim().slice(0, 120)).filter(Boolean))].slice(0, max) : [];

/** A row limit as sent by the browser, checked; undefined for none or anything else. */
export function cleanRowLimit(raw: unknown): RowLimit | undefined {
  const r = raw as { by?: unknown; col?: unknown; values?: unknown; ranges?: unknown } | null | undefined;
  if (!r) return undefined;
  if (r.by === "value") {
    const col = typeof r.col === "string" ? r.col.replace(/\s+/g, " ").trim().toUpperCase().slice(0, 120) : "";
    const values = names(r.values, 200);
    return col && values.length ? { by: "value", col, values } : undefined;
  }
  if (r.by === "numbers" && Array.isArray(r.ranges)) {
    const ranges = r.ranges
      .map((x: { from?: unknown; to?: unknown }) => ({ from: Number(x?.from), to: Number(x?.to) }))
      .filter((x) => Number.isInteger(x.from) && Number.isInteger(x.to) && x.from >= 1 && x.to >= x.from && x.to <= 5_000_000)
      .slice(0, 50);
    return ranges.length ? { by: "numbers", ranges } : undefined;
  }
  return undefined;
}

/** A sheet access as sent by the browser, checked; null for anything else (no access). */
export function cleanSheetAccess(raw: unknown): SheetAccess | null {
  const a = raw as { mode?: unknown; cols?: unknown; rows?: unknown; see?: unknown } | null | undefined;
  if (!a || (a.mode !== "all" && a.mode !== "some")) return null;
  const cols = names(a.cols, 300);
  const out: SheetAccess = { mode: a.mode, cols: a.mode === "all" ? [] : cols };
  const rows = cleanRowLimit(a.rows);
  if (rows) out.rows = rows;
  const see = names(a.see, 300);
  if (see.length) out.see = see;
  return out;
}

const normValue = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();

/**
 * May this person see (and, with edit access, change) this row? keys: the tab's column
 * names; cells: the row as the sheet has it; rowNum: its number in the sheet (1 = first row).
 * Without a row limit every row is theirs. A tab without the limit's column shows them no rows.
 */
export function rowAllowed(a: SheetAccess | undefined, keys: string[], cells: string[], rowNum: number) {
  const lim = a?.rows;
  if (!lim) return true;
  if (lim.by === "numbers") return lim.ranges.some((r) => rowNum >= r.from && rowNum <= r.to);
  const c = keys.indexOf(lim.col);
  if (c < 0) return false;
  const v = normValue(cells[c]);
  return !!v && lim.values.some((x) => normValue(x) === v);
}

/** Is this column shown to them? Every column (besides the owner-only ones) unless they were given a list. */
export const colSeen = (a: SheetAccess | undefined, key: string) => !a?.see?.length || a.see.includes(key);

/** Limited to some rows or some columns: such staff can't type formulas, which could read the rest. */
export const accessLimited = (a: SheetAccess | undefined) => !!a?.rows || !!a?.see?.length;

/** "rows where BRAND is SH or AMA", "rows 10–200 and 305". */
export function rowLimitLabel(lim: RowLimit) {
  if (lim.by === "value") return `rows where ${lim.col.toLowerCase()} is ${lim.values.join(" or ")}`;
  const r = lim.ranges.map((x) => (x.from === x.to ? `${x.from}` : `${x.from}–${x.to}`));
  return `row${r.length === 1 && lim.ranges[0].from === lim.ranges[0].to ? "" : "s"} ${r.length > 1 ? `${r.slice(0, -1).join(", ")} and ${r[r.length - 1]}` : r[0]}`;
}

/** Row numbers typed by the owner, "10-200, 305", as ranges; null if something can't be read. */
export function parseRowRanges(text: string): { from: number; to: number }[] | null {
  const parts = text
    .replace(/\s*(?:-|–|—|\bto\b)\s*/gi, "-")
    .split(/[,;\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const out: { from: number; to: number }[] = [];
  for (const p of parts) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(p);
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    if (from < 1 || to < from || to > 5_000_000) return null;
    out.push({ from, to });
  }
  return out.slice(0, 50);
}

/** One sheet's access in a few words: "whole table", "2 columns" or "see only", with any row or column limit. */
export const sheetAccessLabel = (a: SheetAccess) =>
  [
    a.mode === "all" ? "whole table" : !a.cols.length ? "see only" : a.cols.length === 1 ? "1 column" : `${a.cols.length} columns`,
    a.rows ? `only ${rowLimitLabel(a.rows)}` : "",
    a.see?.length ? `sees ${a.see.length} column${a.see.length === 1 ? "" : "s"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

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

/**
 * What a staff member may do in one linked sheet. Given on Staff access per sheet; without
 * that, staff given the page a sheet belongs to (Job workers, Sampling) change it as the
 * page's sheet: every column staff may see (money and phone columns stay hidden), every row.
 */
export function sheetAccessFor(me: StaffMember, areas: readonly StaffArea[], source: { id: string; kind: string }): SheetAccess | undefined {
  const own = me.sheets?.[source.id];
  if (own) return own;
  const area = PAGE_OF_SHEET[source.kind];
  return area && areas.includes(area) ? { mode: "all", cols: [] } : undefined;
}
const PAGE_OF_SHEET: Record<string, StaffArea | undefined> = { jobwork: "jobwork", sampling: "sampling" };
