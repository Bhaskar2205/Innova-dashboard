const inNum = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inNum1 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const inNum2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** 438043 -> "4,38,043" */
export function num(n: number | null | undefined, digits = 0) {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  if (digits === 1) return inNum1.format(n);
  if (digits === 2) return inNum2.format(n);
  return inNum.format(n);
}

/** 438043 -> "₹4,38,043" */
export function inr(n: number | null | undefined) {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return `${n < 0 ? "-" : ""}₹${inNum.format(Math.abs(n))}`;
}

/** 82000000 -> "₹8.2 Cr", 438043 -> "₹4.38 L" */
export function inrShort(n: number) {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1e7) return `${sign}₹${inNum2.format(a / 1e7)} Cr`;
  if (a >= 1e5) return `${sign}₹${inNum2.format(a / 1e5)} L`;
  return inr(n);
}

/** 12900 -> "12.9K" for axis ticks */
export function compact(n: number) {
  const a = Math.abs(n);
  if (a >= 1e7) return `${inNum1.format(n / 1e7)} Cr`;
  if (a >= 1e5) return `${inNum1.format(n / 1e5)} L`;
  if (a >= 1e4) return `${inNum1.format(n / 1e3)}K`;
  return inNum.format(n);
}

export function pct(n: number | null | undefined, digits = 0) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return `${(n * 100).toFixed(digits)}%`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-08" -> "8 Dec 2026" (or "8 Dec" with short) */
export function date(iso: string | null | undefined, short = false) {
  if (!iso) return "–";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
  return short ? d : `${d} ${m[1]}`;
}

/** "Payment due ₹1,48,666." -> "Payment due ₹ •••." Staff never see amounts written into text. */
export const hideAmounts = (text: string) => text.replace(/₹\s?[\d,]+(?:\.\d+)?/g, "₹ •••");

/** Today in India, as YYYY-MM-DD. */
export function todayIso() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

/** The date n days before today (India time), as YYYY-MM-DD. */
export function daysAgoIso(n: number) {
  const d = new Date(`${todayIso()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string) {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}
