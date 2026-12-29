/**
 * Small helpers for the sheet's Excel keys: copy and paste in the clipboard format Excel and
 * Google Sheets use (tab between cells, a new line between rows, a cell with a tab, a new line
 * or a quote in "quotes"), and Ctrl+Arrow's jump to the edge of the data.
 */

/** Cells as Excel puts them on the clipboard. */
export function toTsv(rows: string[][]): string {
  const cell = (v: string) => (/[\t\n\r"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(cell).join("\t")).join("\n");
}

/** Clipboard text as cells: rows of tab-separated values, quoted cells kept whole. */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = 0;
  const s = text.replace(/\r\n?/g, "\n");
  while (i < s.length) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i += 2;
        continue;
      }
      if (ch === '"') {
        quoted = false;
        i++;
        continue;
      }
      cell += ch;
      i++;
      continue;
    }
    if (ch === '"' && cell === "") {
      quoted = true;
      i++;
      continue;
    }
    if (ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
    i++;
  }
  row.push(cell);
  rows.push(row);
  // The new line copied after the last row is not another row.
  if (rows.length > 1 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") rows.pop();
  return rows;
}

/**
 * Where Ctrl+Arrow goes from `start` (0 … len-1) in direction `dir` (+1 or -1), as in Excel:
 * from a filled cell with a filled neighbour, to the last filled cell before a gap; otherwise
 * to the next filled cell; with none, to the end.
 */
export function edgeJump(len: number, start: number, dir: 1 | -1, filled: (pos: number) => boolean): number {
  const inside = (p: number) => p >= 0 && p < len;
  let next = start + dir;
  if (!inside(next)) return start;
  if (filled(start) && filled(next)) {
    while (inside(next + dir) && filled(next + dir)) next += dir;
    return next;
  }
  while (inside(next) && !filled(next)) next += dir;
  return inside(next) ? next : dir > 0 ? len - 1 : 0;
}

/** A number as a cell shows it (1,25,000 · ₹ 450 · 12.5% · (300)), or null. */
export function cellNumber(v: string): number | null {
  let t = v.trim();
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) {
    neg = true;
    t = t.slice(1, -1);
  }
  t = t.replace(/^[₹$€£]\s?|\s?(rs\.?|inr)$/i, "").replace(/,/g, "").replace(/%$/, "");
  if (!/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}
