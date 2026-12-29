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
  // Short forms stay in capitals: "BRAND SKU" → "Brand SKU", "QC" → "QC".
  return (t.charAt(0).toUpperCase() + t.slice(1)).replace(/\b(sku|qc|cad|cam|wt|npd)\b/gi, (m) => m.toUpperCase());
}

/** Letters → column number: A → 0, Z → 25, AA → 26. */
export function colIndex(letters: string) {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Why a staff member's formula can't be saved, or null if it can. A formula must not
 * read the owner-only columns (money, phone numbers) or reach them indirectly: no other
 * tabs, no INDIRECT/OFFSET/IMPORT…, no ranges or whole rows that cover a hidden column.
 */
export function formulaProblem(formula: string, hidden: Set<number>): string | null {
  if (!formula.startsWith("=")) return null;
  const body = formula.slice(1).replace(/"[^"]*"/g, '""');
  if (body.includes("!")) return "Formulas can only use cells on this tab.";
  if (/\b(INDIRECT|OFFSET|IMPORTRANGE|IMPORTDATA|IMPORTXML|IMPORTHTML|IMPORTFEED)\s*\(/i.test(body)) return "That function can't be used here.";
  if (!hidden.size) return null;
  if (namedRange(body)) return "Use cell references (like B5 or B2:B20) instead of named ranges.";
  const blocked = "A formula can't use columns that are hidden from staff.";
  for (const m of body.matchAll(/(?<![A-Z0-9_$])\$?([A-Z]{1,3})\$?(\d*)\s*:\s*\$?([A-Z]{1,3})\$?(\d*)/gi)) {
    const [a, b] = [colIndex(m[1]), colIndex(m[3])].sort((x, y) => x - y);
    for (const h of hidden) if (h >= a && h <= b) return blocked;
  }
  for (const m of body.matchAll(/(?<![A-Z0-9_$])\$?([A-Z]{1,3})\$?(\d+)(?![A-Z0-9_(])/gi)) {
    if (hidden.has(colIndex(m[1]))) return blocked;
  }
  // Whole rows (5:5) cover every column.
  if (/(?<![A-Z0-9_$])\$?\d+\s*:\s*\$?\d+/i.test(body)) return blocked;
  return null;
}

/** A name in a formula that is not a function, a cell or column, TRUE or FALSE: a named range. */
function namedRange(body: string) {
  for (const m of body.matchAll(/(?<![A-Z0-9_.$])[A-Z_][A-Z0-9_.]*/gi)) {
    const after = body.slice(m.index! + m[0].length);
    if (/^\s*\(/.test(after)) continue; // a function
    if (/^[A-Z]{1,3}\d*$/i.test(m[0]) || /^(TRUE|FALSE)$/i.test(m[0])) continue;
    return true;
  }
  return false;
}

/** The cells a formula reads, as rectangles (rows from 1, columns from 0; to = Infinity when open-ended). */
export function formulaRefs(formula: string): { c1: number; c2: number; r1: number; r2: number }[] {
  if (!formula.startsWith("=")) return [];
  const body = formula.slice(1).replace(/"[^"]*"/g, (q) => " ".repeat(q.length));
  const out: { c1: number; c2: number; r1: number; r2: number }[] = [];
  const taken: [number, number][] = [];
  // Ranges first (B2:C9, A:A, B2:B, 3:5), then single cells not inside one.
  for (const m of body.matchAll(/(?<![A-Z0-9_$.])\$?([A-Z]{1,3})?\$?(\d*)\s*:\s*\$?([A-Z]{1,3})?\$?(\d*)(?![A-Z0-9_(])/gi)) {
    if (!m[1] && !m[2]) continue;
    if (!m[3] && !m[4]) continue;
    if (!!m[1] !== !!m[3]) continue;
    const [c1, c2] = m[1] ? [colIndex(m[1]), colIndex(m[3])].sort((a, b) => a - b) : [0, Infinity];
    const ra = m[2] ? Number(m[2]) : 1;
    const rb = m[4] ? Number(m[4]) : Infinity;
    out.push({ c1, c2, r1: Math.min(ra, rb), r2: Math.max(ra, rb) });
    taken.push([m.index!, m.index! + m[0].length]);
  }
  for (const m of body.matchAll(/(?<![A-Z0-9_$.])\$?([A-Z]{1,3})\$?(\d+)(?![A-Z0-9_(])/gi)) {
    if (taken.some(([a, b]) => m.index! >= a && m.index! < b)) continue;
    const c = colIndex(m[1]);
    const r = Number(m[2]);
    out.push({ c1: c, c2: c, r1: r, r2: r });
  }
  return out;
}

/**
 * Why a formula typed by staff given only some rows can't be saved, or null if it can.
 * Rows given by number: every cell it reads must be in those rows. Rows given by a column's
 * value: only cells of its own row (=B5*C5), as which other rows are theirs can change.
 */
export function formulaRowsProblem(formula: string, limit: RowLimitLike | undefined, row: number): string | null {
  if (!limit || !formula.startsWith("=")) return null;
  const body = formula.slice(1).replace(/"[^"]*"/g, '""');
  if (namedRange(body)) return "Use cell references (like B5 or B2:B20) instead of named ranges.";
  const refs = formulaRefs(formula);
  if (limit.by === "value") {
    return refs.every((r) => r.r1 === row && r.r2 === row) ? null : `With some rows given to you, a formula can use only cells of its own row (for example =B${row}*C${row}).`;
  }
  const mine = (r: number) => limit.ranges.some((x) => r >= x.from && r <= x.to);
  for (const r of refs) {
    if (!Number.isFinite(r.r2) || r.r2 - r.r1 > 20_000) return "A formula can use only your rows: give the rows' numbers (like B5:B40), not a whole column.";
    for (let n = r.r1; n <= r.r2; n++) if (!mine(n)) return `Row ${n} isn't one of yours, so a formula can't use it.`;
  }
  return null;
}
type RowLimitLike = { by: "value" } | { by: "numbers"; ranges: { from: number; to: number }[] };

/** The photo a cell's =IMAGE() formula shows, when it was put in from the dashboard (lib/sheet-images): its file. */
export function sheetImageFile(formula: string | undefined): string | null {
  if (!formula) return null;
  return /^=\s*IMAGE\(\s*"https?:\/\/[^"]*\/sheet-images\/[A-Za-z0-9_-]{22}\/([a-f0-9]{16}\.webp)"/i.exec(formula.trim())?.[1] ?? null;
}

/**
 * A formula copied down `by` rows, as Google Sheets does when it is filled down: row numbers
 * move with it, unless fixed with $ (B5 → B6, $B$5 stays). Text in quotes is left alone.
 */
export function shiftFormula(formula: string, by: number): string {
  return moveFormula(formula, by, 0);
}

/**
 * A formula copied to a cell `rows` down and `cols` across, as Excel and Google Sheets paste
 * it: relative references move with it, $-fixed parts stay. Text in quotes is left alone.
 */
export function moveFormula(formula: string, rows: number, cols: number): string {
  if (!formula.startsWith("=") || (!rows && !cols)) return formula;
  return formula
    .split(/("[^"]*")/)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/(?<![A-Za-z0-9_$.])(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/g, (m, d1, col, d2, row) => {
            const c = d1 ? col : colLetter(Math.max(0, colIndex(col.toUpperCase()) + cols));
            const r = d2 ? row : String(Math.max(1, Number(row) + rows));
            return `${d1}${c}${d2}${r}`;
          }),
    )
    .join("");
}

/** The next code after the codes in a column: "INN-SMP-0412" → "INN-SMP-0413", using the prefix most used lately. */
export function nextCode(values: string[]): string {
  const recent = values.map((v) => v.trim()).filter(Boolean).slice(-40);
  const parts = recent.map((v) => /^(.*?)(\d+)$/.exec(v)).filter((m): m is RegExpExecArray => !!m);
  if (!parts.length) return "";
  const count = new Map<string, number>();
  for (const m of parts) count.set(m[1], (count.get(m[1]) ?? 0) + 1);
  const prefix = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const all = values.map((v) => /^(.*?)(\d+)$/.exec(v.trim())).filter((m): m is RegExpExecArray => !!m && m[1] === prefix);
  const width = Math.max(...all.map((m) => m[2].length));
  const max = Math.max(...all.map((m) => Number(m[2])));
  return `${prefix}${String(max + 1).padStart(width, "0")}`;
}
