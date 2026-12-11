/**
 * The sheet pages: each linked Google Sheet shown and edited like the sheet itself,
 * tab by tab, with column letters, row numbers and its header row.
 *
 * No server-only imports: the grid on the page uses these too.
 */

/** Column number (0 = A) as letters: 0 → A, 25 → Z, 26 → AA. */
export function colLetter(index: number) {
  let s = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export const cleanCell = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
const isNumberLike = (v: string) => /^[-+]?[\d,]*\.?\d+%?$/.test(v);

/**
 * The header row (0-based): of the first 15 rows, the one with the most labels (cells
 * with words, not numbers). Title rows above it and totals rows score lower.
 */
export function detectHeaderRow(rows: string[][]): number {
  let best = 0;
  let bestScore = -1;
  for (let r = 0; r < Math.min(15, rows.length); r++) {
    const score = (rows[r] ?? []).map(cleanCell).filter((v) => v && v !== "-" && !isNumberLike(v)).length;
    if (score > bestScore) [best, bestScore] = [r, score];
  }
  return best;
}

/**
 * A name for every column, from the header row: "CASTING WEIGHT", and "REJECT (2)" for
 * the second column with the same header. Staff access and owner-only columns are kept
 * by these names, so they stay right when columns are added or moved.
 */
export function columnKeys(header: string[], width: number): string[] {
  const seen = new Map<string, number>();
  return Array.from({ length: width }, (_, i) => {
    const base = cleanCell(header[i]).toUpperCase() || `COLUMN ${colLetter(i)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
}

/** Columns hidden from staff unless the owner says otherwise: money and phone numbers. */
const MONEY = /\b(PAYMENT|PAYMENTS|RATE|PAID|DUE|BALANCE|AMOUNT|PRICE|COST|VALUE|RUPEES|INR|₹|MOB|MOBILE|PHONE|CONTACT)\b/;
export const moneyColumn = (key: string) => MONEY.test(key);

/** Owner-only columns of a sheet: the owner's own list once they have changed it, else the money and phone columns. */
export function ownerOnlyKeys(keys: string[], saved: string[] | undefined) {
  return new Set(saved ?? keys.filter(moneyColumn));
}

/** "CASTING WEIGHT" → "Casting weight", for lists people read. */
export function keyLabel(key: string) {
  const t = key.toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
