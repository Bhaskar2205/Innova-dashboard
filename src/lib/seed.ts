import seed from "./seed-data.json";
import type { DB, OpenItem, Order, Source } from "./types";

/**
 * Starting data, taken from the Innov Creation chat (3 to 9 Dec 2026):
 * the demo's sample files, the Bolna task list template, the four linked
 * Google Sheets and the open items from the history record.
 */

/**
 * The Google Sheet links come from .env.local (never committed), so the sheets
 * stay private even if this code is public. See .env.example.
 */
function sheetId(envValue: string | undefined) {
  const v = (envValue ?? "").trim();
  return /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(v)?.[1] ?? (/^[a-zA-Z0-9_-]{20,}$/.test(v) ? v : "");
}

const SHEETS = {
  jobwork: sheetId(process.env.SHEET_JOBWORK),
  attribute: sheetId(process.env.SHEET_SILVER_ATTRIBUTE),
  silverOrder: sheetId(process.env.SHEET_SILVER_ORDER),
  brass: sheetId(process.env.SHEET_BRASS),
  sampling: sheetId(process.env.SHEET_SAMPLING),
};

const defaultSources: Source[] = [
  {
    id: "jobwork",
    label: "Outside orders status (job work)",
    kind: "jobwork",
    spreadsheetId: SHEETS.jobwork,
    tabs: [{ gid: "0", name: "BRASS JOB-WORK" }],
  },
  {
    id: "attribute",
    label: "Innov Creaton master attribute sheet",
    kind: "silver",
    spreadsheetId: SHEETS.attribute,
    tabs: [
      { gid: "1787063639", name: "SH 30 NOV" },
      { gid: "2103255222", name: "SH 20 NOV CZ" },
      { gid: "722287130", name: "FNB 20 NOV " },
    ],
  },
  {
    id: "silver-order",
    label: "Silver order sheet",
    kind: "silver",
    spreadsheetId: SHEETS.silverOrder,
    tabs: [
      { gid: "923884943", name: "GEMTO 25 NOV" },
      { gid: "2049932009", name: "SH 24 NOV CZ" },
      { gid: "1066102719", name: "ZAV 20 NOV" },
      { gid: "1641067336", name: "UNNI 20 NOV" },
      { gid: "81435897", name: "SH 14 NOV  2.0" },
      { gid: "723719187", name: "JPR 12 NOV" },
    ],
  },
  {
    id: "brass",
    label: "Innov Creaton master attribute brass sheet",
    kind: "brass",
    spreadsheetId: SHEETS.brass,
    metalFilter: "BRASS",
    tabs: [
      { gid: "1122201297", name: "AMA" },
      { gid: "998022459", name: "JPR" },
      { gid: "815130224", name: "FNB" },
    ],
  },
  {
    id: "sampling",
    label: "Innov Creaton sampling sheet",
    kind: "sampling",
    spreadsheetId: SHEETS.sampling,
    tabs: [
      { gid: "0", name: "INNOV SAMPLING" },
      { gid: "1958387927", name: "STONE Summary" },
      { gid: "768503335", name: "STONE DETAILS" },
      { gid: "1870795986", name: "LUCRUM SAMPLING" },
      { gid: "328337732", name: "SHAYA NEW SAMPLING (DAINTY JEWELLERY)" },
      { gid: "502924097", name: "SAMPLING PRINT" },
      { gid: "961270514", name: "AT STONES WITH ZODIACS" },
    ],
  },
];

/** Built-in sheets whose link is set in the environment (.env.local or Vercel). */
export function envSources(): Source[] {
  return defaultSources.filter((src) => src.spreadsheetId).map((src) => structuredClone(src));
}

const openItemTexts = [
  "Confirm the outside-orders link: the linked sheet is a copy (\"Copy of NEW MASTER Outside orders Status\"). If the team works in the original, link that one on the Data & setup page",
  "Replace the sample data (orders, weekly output, stones, QC) with real records: import CSVs or clear the samples and add your own",
  "Add new batch tabs (December onwards) to the Silver and Brass lists as they are created",
  "Decide whether the STONE WORKER, STONE and PAYMENT HISAB tabs of the outside-orders sheet should be added",
  "Calling agent: create the Bolna account, paste the prompt, fill the task list and run a test call to your own number",
];

export function createSeed(): DB {
  const now = new Date().toISOString();
  const openItems: OpenItem[] = openItemTexts.map((text, i) => ({
    id: `o${i + 1}`,
    text,
    done: false,
    createdAt: "2026-12-09",
  }));
  return {
    orders: seed.orders as Order[],
    stages: seed.stages,
    weekly: seed.weekly,
    stones: seed.stones,
    stoneMoves: [],
    inventory: [],
    stockMoves: [],
    staff: [],
    clients: [],
    requests: [],
    activity: [],
    qc: seed.qc,
    tasks: seed.tasks.map((t) => ({ ...t, status: "Pending" as const })),
    openItems,
    sources: envSources(),
    meta: {
      createdAt: now,
      sample: { orders: true, weekly: true, stones: true, qc: true, tasks: true },
    },
  };
}
