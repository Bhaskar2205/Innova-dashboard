/**
 * Step tracking for the sheet pages: typed columns (one kind of value per cell), the
 * STEP / ASSIGNED TO / STEP DATE columns, departments with day limits, and the rule for
 * when an SKU is due or late.
 *
 * No server-only imports: the grid on the page uses these too.
 */

import type { ColumnRule, Department } from "./types";

/** The three columns every SKU row gets for tracking. */
export const STEP_COL = "STEP";
export const ASSIGNED_COL = "ASSIGNED TO";
export const STEP_DATE_COL = "STEP DATE";
export const ISSUED_COL = "ISSUED TO";

/** The owner's day limits, per department (whole group of steps). Editable on Data & setup. */
export const DEFAULT_DEPARTMENTS: Department[] = [
  { id: "cad", name: "CAD / CAM", steps: ["CAD", "CAM", "Wax pieces"], days: 3, person: "", phone: "" },
  { id: "wax", name: "Wax and casting", steps: ["Wax injection", "Tree cleaning", "Casting"], days: 5, person: "", phone: "" },
  { id: "production", name: "Production", steps: ["Handover 1", "Filing", "Polishing", "Plating", "Stone setting", "Enamel"], days: 7, person: "", phone: "" },
  { id: "qc", name: "QC", steps: ["QC"], days: 1, person: "", phone: "" },
  { id: "packing", name: "Packing", steps: ["Handover 2", "Barcode", "Packaging"], days: 2, person: "", phone: "" },
];
/** Steps after the last department: no limit. */
export const DONE_STEPS = ["Shipped", "Delivered"];

export const norm = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();

/** Every step, in order, for the STEP dropdown. */
export const allSteps = (deps: Department[]) => [...deps.flatMap((d) => d.steps), ...DONE_STEPS];

/** The department a step belongs to. */
export const departmentOf = (deps: Department[], step: string) => deps.find((d) => d.steps.some((s) => norm(s) === norm(step))) ?? null;

/* ---------- Dates ---------- */

const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/**
 * A date as the sheet shows it → YYYY-MM-DD, or null. Takes 12/12/2026 (day first, as in
 * India), 12-12-2026, 12.12.26, 2026-12-12, 12-Dec-2026 and 12 December 2026. A date
 * without a year is in this year.
 */
export function parseDate(text: string, todayIso: string): string | null {
  const t = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(t);
  if (m) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : +todayIso.slice(0, 4);
    return iso(y, +m[2], +m[1]);
  }
  m = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]*(\d{2,4})?$/.exec(t);
  if (m) {
    const mi = MON.indexOf(m[2].slice(0, 3).toUpperCase());
    if (mi < 0) return null;
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : +todayIso.slice(0, 4);
    return iso(y, mi + 1, +m[1]);
  }
  return null;
}

/** YYYY-MM-DD → 12-Dec-2026, which the sheet reads as a date. */
export const sheetDate = (isoDay: string) => `${+isoDay.slice(8, 10)}-${MON[+isoDay.slice(5, 7) - 1].charAt(0)}${MON[+isoDay.slice(5, 7) - 1].slice(1).toLowerCase()}-${isoDay.slice(0, 4)}`;

export function addDays(isoDay: string, n: number) {
  const t = new Date(`${isoDay}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/* ---------- One kind of value per cell ---------- */

const NUMBER = /^[-+]?(\d{1,3}(,\d{2,3})+|\d+)?(\.\d+)?$/;

/**
 * Why a value doesn't fit its column, or null if it does. Empty is fine unless the
 * column is required. A number column takes one number, a date column one date, a
 * dropdown or person column one of its choices: so no cell holds two things at once.
 */
export function cellProblem(rule: ColumnRule | undefined, value: string, todayIso: string): string | null {
  const v = value.trim();
  if (!rule) return null;
  if (!v) return rule.required ? "This column must be filled." : null;
  if (v.startsWith("=")) return null;
  switch (rule.type) {
    case "number":
      return NUMBER.test(v) && /\d/.test(v) ? null : "Only a number goes here (for example 12.5).";
    case "date":
      return parseDate(v, todayIso) ? null : "Only a date goes here (pick it from the calendar).";
    case "choice":
    case "person":
    case "brand":
    case "collection": {
      const options = rule.options ?? [];
      if (!options.length) return null;
      return options.some((o) => norm(o) === norm(v)) || (rule.fits ?? []).some((o) => norm(o) === norm(v)) ? null : `Choose one from the list: ${options.slice(0, 6).join(", ")}${options.length > 6 ? "…" : ""}.`;
    }
    default:
      return null;
  }
}

/**
 * "RAMPAL 10/12/2026" → name RAMPAL, date 2026-12-10. For splitting step cells that hold
 * a name and a date together into a BY column and a DATE column.
 */
export function splitNameDate(cell: string, todayIso: string): { name: string; date: string | null } {
  const t = cell.replace(/\s+/g, " ").trim();
  const whole = parseDate(t, todayIso);
  if (whole) return { name: "", date: whole };
  const m = /^(.*?)[\s,-]+(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{1,2}[\s-]+[A-Za-z]{3,9}(?:[\s,-]+\d{2,4})?)$/.exec(t);
  if (m) {
    const date = parseDate(m[2], todayIso);
    if (date) return { name: m[1].trim(), date };
  }
  // Date first: "10/12 RAMPAL".
  const f = /^(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)[\s,-]+(.+)$/.exec(t);
  if (f) {
    const date = parseDate(f[1], todayIso);
    if (date) return { name: f[2].trim(), date };
  }
  return { name: t, date: null };
}

/* ---------- Due and late ---------- */

export type RowTiming = {
  department: string;
  /** The day it entered its department (STEP DATE). */
  since: string;
  /** The last day it may stay; it is late from the next day. */
  deadline: string;
  /** The morning its department's person is called about it: the second last day. */
  callDay: string;
  days: number;
  limit: number;
  /** "due" from the call day to the last day (amber), "late" after it (red). */
  state: "ok" | "due" | "late";
  /** Today is the call day. */
  call: boolean;
};

/**
 * Where an SKU stands against its department's limit. STEP DATE is the day it entered
 * its current department; with a 5-day limit, an SKU that came in on the 1st may stay
 * until the 6th (deadline) and is late from the 7th. The call comes on the second last
 * day, the 5th. With a 1-day limit the second last day is the day it arrives, so the
 * call comes on its last day instead.
 */
export function rowTiming(deps: Department[], step: string, stepDate: string, todayIso: string): RowTiming | null {
  const dep = departmentOf(deps, step);
  const since = parseDate(stepDate, todayIso);
  if (!dep || !since || !dep.days) return null;
  const deadline = addDays(since, dep.days);
  const callDay = addDays(since, Math.max(dep.days - 1, 1));
  const state = todayIso > deadline ? "late" : todayIso >= callDay ? "due" : "ok";
  return { department: dep.name, since, deadline, callDay, days: daysBetween(since, todayIso), limit: dep.days, state, call: todayIso === callDay };
}
