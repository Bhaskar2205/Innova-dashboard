import "server-only";
import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { promisify } from "util";
import { gunzip, gzip } from "zlib";
import { cache } from "react";
import { KEY_PREFIX, dataDir, redis, storageMode } from "../db";

/**
 * The last copy of everything read from Google Sheets, so no page waits for Google.
 *
 * Google takes 2–5 seconds to hand over one tab. Pages show the copy kept here at once;
 * if it is more than a couple of minutes old, the open page then asks for a check in the
 * background (components/sheet-watch → /api/sheets) and shows the new figures if
 * anything changed. Only a tab that was never read before has to be waited for.
 *
 * Copies live in the online database next to your entries (squeezed to about a tenth of
 * their size), or in data/sheets/ on the office computer. Unused ones go after 30 days.
 */
export type Copy<T> = {
  /** When the reading from Google began. */
  at: number;
  /** Changes when the content does. */
  v: string;
  value: T;
};

/** A copy older than this is checked with Google when someone opens a page that shows it. */
const FRESH_MS = 2 * 60_000;
const KEEP_SECONDS = 30 * 24 * 3600;

const zip = promisify(gzip);
const unzip = promisify(gunzip);

const copyKey = (name: string) => `${KEY_PREFIX}:sheet:${name}`;
const editedKey = (spreadsheetId: string) => `${KEY_PREFIX}:sheet-edited:${spreadsheetId}`;
const fileOf = (key: string) => path.join(dataDir(), "sheets", `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`);

async function getTexts(keys: string[]): Promise<(string | null)[]> {
  if (storageMode() === "database") return (await redis(["MGET", ...keys])) as (string | null)[];
  return Promise.all(keys.map((k) => fs.readFile(fileOf(k), "utf8").catch(() => null)));
}

async function putText(key: string, text: string, seconds = KEEP_SECONDS) {
  if (storageMode() === "database") {
    await redis(["SET", key, text, "EX", String(seconds)]);
    return;
  }
  const file = fileOf(key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, text, "utf8");
  await fs.rename(tmp, file);
}

/** The copy kept under this name, or null. `edited`: the dashboard itself changed that spreadsheet since. */
export async function readCopy<T>(name: string, spreadsheetId: string): Promise<(Copy<T> & { edited: boolean }) | null> {
  try {
    const [text, edited] = await getTexts([copyKey(name), editedKey(spreadsheetId)]);
    if (!text) return null;
    const { at, v, z } = JSON.parse(text) as { at: number; v: string; z: string };
    const value = JSON.parse((await unzip(Buffer.from(z, "base64"))).toString("utf8")) as T;
    return { at, v, value, edited: Number(edited ?? 0) >= at };
  } catch (e) {
    // An unreadable copy is the same as none: Google is asked instead.
    console.error("Sheet copy:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** A sheet that could not be read and has no copy: pages say so at once for a minute, rather than each waiting again. */
const FAILED_SECONDS = 60;
const failedKey = (name: string) => `${KEY_PREFIX}:sheet-failed:${name}`;

async function recentFailure(name: string): Promise<string | null> {
  const [text] = await getTexts([failedKey(name)]).catch(() => [null]);
  if (!text) return null;
  const { at, why } = JSON.parse(text) as { at: number; why: string };
  return Date.now() - at < FAILED_SECONDS * 1000 ? why : null;
}

const reading = new Map<string, Promise<Copy<unknown>>>();

/** Read from Google now and keep the result. People asking for the same thing at the same moment share one reading. */
export function readNow<T>(name: string, load: () => Promise<T>): Promise<Copy<T>> {
  const busy = reading.get(name);
  if (busy) return busy as Promise<Copy<T>>;
  const run = (async () => {
    const at = Date.now();
    const value = await load();
    const json = JSON.stringify(value);
    const v = createHash("sha256").update(json).digest("hex").slice(0, 12);
    try {
      await putText(copyKey(name), JSON.stringify({ at, v, z: (await zip(json)).toString("base64") }));
    } catch (e) {
      console.error("Sheet copy could not be kept:", e instanceof Error ? e.message : e);
    }
    return { at, v, value };
  })().finally(() => reading.delete(name));
  reading.set(name, run);
  return run;
}

/** Copies the page being made now is showing, for LiveSheets to have them checked. */
const shownHere = cache(() => new Map<string, { at: number; v: string; edited: boolean; first: boolean }>());

/** The kept copy at once, or Google's answer the very first time. */
export async function fromCopy<T>(name: string, spreadsheetId: string, load: () => Promise<T>): Promise<T> {
  const kept = await readCopy<T>(name, spreadsheetId);
  let copy: Copy<T>;
  if (kept) copy = kept;
  else {
    const why = await recentFailure(name);
    if (why) throw new Error(why);
    try {
      copy = await readNow(name, load);
    } catch (e) {
      await putText(failedKey(name), JSON.stringify({ at: Date.now(), why: e instanceof Error ? e.message : String(e) }), FAILED_SECONDS).catch(() => undefined);
      throw e;
    }
  }
  shownHere().set(name, { at: copy.at, v: copy.v, edited: !!kept?.edited, first: !kept });
  return copy.value;
}

/**
 * Which copies on this page should be checked with Google: older than the limit, or from
 * a spreadsheet the dashboard changed since. `first`: something had no copy and was waited for.
 */
export function toCheck(limitMs = FRESH_MS) {
  const now = Date.now();
  const shown = [...shownHere()];
  const old = shown.filter(([, c]) => !c.first && (c.edited || now - c.at > limitMs)).map(([name, c]) => ({ name, v: c.v, at: c.at }));
  return { old, since: Math.min(now, ...old.map((c) => c.at)), first: shown.some(([, c]) => c.first) };
}

/** After the dashboard writes to a spreadsheet: its copies count as old, so the next page has them checked. */
export async function markEdited(spreadsheetId: string) {
  await putText(editedKey(spreadsheetId), String(Date.now())).catch((e) => console.error("Sheet copy:", e instanceof Error ? e.message : e));
}

/** Forget copies, for example when a sheet is unlinked. */
export async function dropCopies(names: string[]) {
  if (!names.length) return;
  const keys = names.map(copyKey);
  if (storageMode() === "database") await redis(["DEL", ...keys]);
  else await Promise.all(keys.map((k) => fs.rm(fileOf(k), { force: true })));
}

/** Which of these have no copy yet. */
export async function missingCopies(names: string[]): Promise<string[]> {
  if (!names.length) return [];
  if (storageMode() === "database") {
    const there = await Promise.all(names.map((n) => redis(["EXISTS", copyKey(n)])));
    return names.filter((_, i) => !Number(there[i]));
  }
  const there = await Promise.all(names.map((n) => fs.access(fileOf(copyKey(n))).then(() => true, () => false)));
  return names.filter((_, i) => !there[i]);
}
