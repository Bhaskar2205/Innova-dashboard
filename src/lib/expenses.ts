import "server-only";
import { toNumber } from "./csv";
import { todayIso } from "./format";
import { keyLabel } from "./sheet-grid";
import { readTables } from "./sheet-data";
import { parseDate } from "./tracking";
import type { DB, Source } from "./types";

/**
 * The Expenses page: every row of the expense tabs (sheets linked "for Expenses" on Data &
 * setup), as the sheet has them: DATE, PURPOSE, PRICE, TYPE (salary, personal, job work…),
 * DEPARTMENT, NAME and any other columns (vendor details, mode of payment…). The columns are
 * found by their names, so tabs may differ in order and spelling.
 *
 * A row counts when it has an amount; TOTAL rows are left out (the page adds up itself).
 */

export type Expense = {
  /** YYYY-MM-DD, or "" when the date can't be read (then `dateText` as written). */
  date: string;
  dateText: string;
  purpose: string;
  amount: number;
  type: string;
  department: string;
  name: string;
  /** The tab's other columns with something in them, by column name. */
  other: Record<string, string>;
  sheet: string;
  tab: string;
  row: number;
};

export type ExpenseTab = { sheet: string; tab: string; rows: number; columns: string[] } | { sheet: string; tab: string; skipped: string };

export type ExpenseData = { expenses: Expense[]; tabs: ExpenseTab[]; otherColumns: string[] };

const pick = (keys: string[], ...tests: ((k: string) => boolean)[]) => {
  for (const t of tests) {
    const i = keys.findIndex(t);
    if (i >= 0) return i;
  }
  return -1;
};
const word = (k: string, ...w: string[]) => w.some((x) => k === x || k.startsWith(`${x} `) || k.endsWith(` ${x}`) || k.includes(` ${x} `));

export function expenseSources(db: DB): Source[] {
  return db.sources.filter((s) => s.kind === "expenses");
}

export async function loadExpenses(db: DB): Promise<ExpenseData> {
  const today = todayIso();
  const expenses: Expense[] = [];
  const tabs: ExpenseTab[] = [];
  const others = new Set<string>();
  for (const source of expenseSources(db)) {
    for (const t of await readTables(db, source).catch(() => [])) {
      const k = t.keys;
      const c = {
        date: pick(k, (x) => x === "DATE", (x) => word(x, "DATE")),
        purpose: pick(k, (x) => word(x, "PURPOSE", "PARTICULARS", "PARTICULAR", "DESCRIPTION", "DETAILS", "NARRATION", "ITEM", "REMARK", "REMARKS")),
        // In this order: a PRICE column wins over a PAID one, and "PAID TO" is a name, not an amount.
        amount: pick(
          k,
          (x) => word(x, "PRICE", "AMOUNT", "AMT"),
          (x) => word(x, "RS", "RUPEES", "INR", "DEBIT", "COST", "EXPENSE"),
          (x) => word(x, "PAID") && !/PAID (TO|BY)/.test(x),
        ),
        type: pick(k, (x) => x === "TYPE", (x) => word(x, "TYPE", "CATEGORY", "HEAD")),
        department: pick(k, (x) => word(x, "DEPARTMENT", "DEPT")),
        name: pick(k, (x) => x === "NAME", (x) => word(x, "VENDOR", "PARTY", "PAYEE") || /PAID TO/.test(x), (x) => word(x, "NAME")),
      };
      if (c.amount < 0 || (c.purpose < 0 && c.name < 0)) {
        tabs.push({ sheet: source.label, tab: t.tab.name.trim(), skipped: "no PRICE/AMOUNT column next to a PURPOSE or NAME column" });
        continue;
      }
      const used = new Set(Object.values(c).filter((i) => i >= 0));
      const rest = k.map((_, i) => i).filter((i) => !used.has(i) && !k[i].startsWith("COLUMN "));
      let count = 0;
      t.rows.forEach((r, i) => {
        if (i <= t.headerIdx) return;
        const cell = (j: number) => (j >= 0 ? (r[j] ?? "").trim() : "");
        const amount = toNumber(cell(c.amount));
        if (amount === null || amount === 0) return;
        const purpose = cell(c.purpose);
        const name = cell(c.name);
        if (/^(GRAND )?TOTAL\b/i.test(purpose) || /^(GRAND )?TOTAL\b/i.test(name) || /^(GRAND )?TOTAL\b/i.test(cell(c.date))) return;
        const other: Record<string, string> = {};
        for (const j of rest) {
          const v = cell(j);
          if (v) {
            const label = keyLabel(k[j]);
            other[label] = v;
            others.add(label);
          }
        }
        expenses.push({
          date: parseDate(cell(c.date), today) ?? "",
          dateText: cell(c.date),
          purpose,
          amount,
          type: cell(c.type),
          department: cell(c.department),
          name,
          other,
          sheet: source.label,
          tab: t.tab.name.trim(),
          row: i + 1,
        });
        count++;
      });
      tabs.push({ sheet: source.label, tab: t.tab.name.trim(), rows: count, columns: [c.date, c.purpose, c.amount, c.type, c.department, c.name].filter((j) => j >= 0).map((j) => keyLabel(k[j])) });
    }
  }
  // Newest first; rows without a readable date after them, in sheet order.
  expenses.sort((a, b) => (a.date && b.date ? b.date.localeCompare(a.date) : a.date ? -1 : b.date ? 1 : 0));
  return { expenses, tabs, otherColumns: [...others] };
}

/** "SALARY", "salary " → "Salary": one spelling for grouping. */
export const groupName = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "";
};
