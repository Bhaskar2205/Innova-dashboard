/**
 * Help while typing a formula in a sheet page, as Google Sheets gives it: the functions
 * that start with the letters typed, and the one the caret is inside with what it takes.
 * The formula itself is worked out by Google once saved. No server-only imports.
 */

export type FormulaFn = { name: string; args: string; about: string };

/** The functions people use most in these sheets, A to Z by use. */
export const FUNCTIONS: FormulaFn[] = [
  { name: "SUM", args: "value1, [value2, …]", about: "Adds numbers or ranges: =SUM(D2:D40)" },
  { name: "AVERAGE", args: "value1, [value2, …]", about: "The average: =AVERAGE(E2:E20)" },
  { name: "COUNT", args: "value1, [value2, …]", about: "How many cells hold numbers" },
  { name: "COUNTA", args: "value1, [value2, …]", about: "How many cells are not empty" },
  { name: "COUNTBLANK", args: "range", about: "How many cells are empty" },
  { name: "COUNTIF", args: "range, criterion", about: 'How many cells match: =COUNTIF(F2:F90, "DONE")' },
  { name: "COUNTIFS", args: "range1, criterion1, [range2, criterion2, …]", about: "How many rows match every condition" },
  { name: "SUMIF", args: "range, criterion, [sum_range]", about: 'Adds the cells whose row matches: =SUMIF(B2:B90, "SH", G2:G90)' },
  { name: "SUMIFS", args: "sum_range, range1, criterion1, [range2, criterion2, …]", about: "Adds the cells whose row matches every condition" },
  { name: "AVERAGEIF", args: "range, criterion, [average_range]", about: "The average of the cells that match" },
  { name: "MIN", args: "value1, [value2, …]", about: "The smallest number" },
  { name: "MAX", args: "value1, [value2, …]", about: "The largest number" },
  { name: "ROUND", args: "value, [places]", about: "Rounds to so many decimal places: =ROUND(G5, 2)" },
  { name: "ROUNDUP", args: "value, [places]", about: "Rounds up" },
  { name: "ROUNDDOWN", args: "value, [places]", about: "Rounds down" },
  { name: "ABS", args: "value", about: "The number without its minus sign" },
  { name: "PRODUCT", args: "value1, [value2, …]", about: "Multiplies numbers together" },
  { name: "SUMPRODUCT", args: "array1, [array2, …]", about: "Multiplies ranges cell by cell and adds the results" },
  { name: "IF", args: "condition, value_if_true, [value_if_false]", about: 'One value or another: =IF(H5>10, "HEAVY", "OK")' },
  { name: "IFS", args: "condition1, value1, [condition2, value2, …]", about: "The value of the first condition that is true" },
  { name: "IFERROR", args: "value, [value_if_error]", about: "Shows something else instead of an error: =IFERROR(G5/F5, 0)" },
  { name: "AND", args: "condition1, [condition2, …]", about: "TRUE when every condition is true" },
  { name: "OR", args: "condition1, [condition2, …]", about: "TRUE when any condition is true" },
  { name: "NOT", args: "condition", about: "The opposite of TRUE or FALSE" },
  { name: "VLOOKUP", args: "search_key, range, index, [is_sorted]", about: "Finds a value in the first column of a range and gives one from its row" },
  { name: "HLOOKUP", args: "search_key, range, index, [is_sorted]", about: "As VLOOKUP, across a row" },
  { name: "XLOOKUP", args: "search_key, lookup_range, result_range, [missing_value]", about: "Finds a value and gives the one beside it" },
  { name: "INDEX", args: "range, row, [column]", about: "The cell at that row and column of a range" },
  { name: "MATCH", args: "search_key, range, [type]", about: "Where a value is in a range (1 = first)" },
  { name: "CONCATENATE", args: "text1, [text2, …]", about: "Joins text together" },
  { name: "TEXTJOIN", args: "separator, ignore_empty, text1, [text2, …]", about: 'Joins text with a separator: =TEXTJOIN(", ", TRUE, B2:B9)' },
  { name: "LEFT", args: "text, [count]", about: "The first characters of text" },
  { name: "RIGHT", args: "text, [count]", about: "The last characters of text" },
  { name: "MID", args: "text, start, length", about: "Characters from the middle of text" },
  { name: "LEN", args: "text", about: "How many characters" },
  { name: "TRIM", args: "text", about: "Text without extra spaces" },
  { name: "UPPER", args: "text", about: "Text in capitals" },
  { name: "LOWER", args: "text", about: "Text in small letters" },
  { name: "PROPER", args: "text", about: "Text With Capital First Letters" },
  { name: "SUBSTITUTE", args: "text, search_for, replace_with", about: "Replaces part of text" },
  { name: "TEXT", args: "number, format", about: 'A number or date written a set way: =TEXT(A5, "dd-mm-yyyy")' },
  { name: "VALUE", args: "text", about: "Text that holds a number, as a number" },
  { name: "TODAY", args: "", about: "Today's date" },
  { name: "NOW", args: "", about: "The date and time now" },
  { name: "DATE", args: "year, month, day", about: "A date from its parts" },
  { name: "DAY", args: "date", about: "The day of the month" },
  { name: "MONTH", args: "date", about: "The month (1–12)" },
  { name: "YEAR", args: "date", about: "The year" },
  { name: "DAYS", args: "end_date, start_date", about: "Days between two dates" },
  { name: "NETWORKDAYS", args: "start_date, end_date, [holidays]", about: "Working days between two dates" },
  { name: "EDATE", args: "date, months", about: "The date so many months later" },
  { name: "WEEKDAY", args: "date, [type]", about: "The day of the week (1 = Sunday)" },
  { name: "ISBLANK", args: "value", about: "TRUE when the cell is empty" },
  { name: "ISNUMBER", args: "value", about: "TRUE when it is a number" },
  { name: "UNIQUE", args: "range", about: "The range without repeats" },
  { name: "SORT", args: "range, [column, ascending]", about: "The range sorted" },
  { name: "FILTER", args: "range, condition1, [condition2, …]", about: "The rows of a range that match" },
  { name: "MOD", args: "dividend, divisor", about: "The remainder after dividing" },
  { name: "POWER", args: "base, exponent", about: "A number to a power" },
  { name: "SQRT", args: "value", about: "The square root" },
  { name: "PERCENTILE", args: "range, percentile", about: "The value at a percentile (0–1)" },
  { name: "MEDIAN", args: "value1, [value2, …]", about: "The middle value" },
  { name: "ROW", args: "[cell]", about: "The row number" },
  { name: "COLUMN", args: "[cell]", about: "The column number" },
];

const BY_NAME = new Map(FUNCTIONS.map((f) => [f.name, f]));

/** Characters after which a function name or a cell reference can start. */
const OPENS = /[=+\-*/^(,:;<>&\s]$/;

/** The function name being typed just before the caret (letters only), with where it starts; null if none. */
export function typedName(formula: string, caret: number): { start: number; text: string } | null {
  if (!formula.trimStart().startsWith("=")) return null;
  const before = formula.slice(0, caret);
  if (inString(before)) return null;
  const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(before);
  if (!m || /\d/.test(m[1])) return null;
  const start = caret - m[1].length;
  if (!OPENS.test(formula.slice(0, start))) return null;
  return { start, text: m[1].toUpperCase() };
}

/** Functions starting with what is typed, the most used first. */
export function suggest(formula: string, caret: number): FormulaFn[] {
  const t = typedName(formula, caret);
  if (!t) return [];
  return FUNCTIONS.filter((f) => f.name.startsWith(t.text) && f.name !== t.text).slice(0, 8);
}

/** The function the caret is inside, and which of its values (0 = first) is being typed. */
export function inside(formula: string, caret: number): { fn: FormulaFn; arg: number } | null {
  if (!formula.trimStart().startsWith("=")) return null;
  const stack: { name: string; arg: number }[] = [];
  let quoted = false;
  const s = formula.slice(0, caret);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') quoted = !quoted;
    if (quoted) continue;
    if (ch === "(") {
      const name = /([A-Za-z][A-Za-z0-9.]*)\s*$/.exec(s.slice(0, i))?.[1]?.toUpperCase() ?? "";
      stack.push({ name, arg: 0 });
    } else if (ch === ")") stack.pop();
    else if ((ch === "," || ch === ";") && stack.length) stack[stack.length - 1].arg++;
  }
  for (let k = stack.length - 1; k >= 0; k--) {
    const fn = BY_NAME.get(stack[k].name);
    if (fn) return { fn, arg: stack[k].arg };
  }
  return null;
}

/** Can a clicked cell's reference go in at the caret (after =, an operator, a comma or an open bracket)? */
export function refFits(formula: string, caret: number) {
  if (!formula.trimStart().startsWith("=")) return false;
  const before = formula.slice(0, caret);
  return !inString(before) && OPENS.test(before);
}

function inString(before: string) {
  return (before.match(/"/g)?.length ?? 0) % 2 === 1;
}
