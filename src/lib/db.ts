import "server-only";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { cache } from "react";
import { connection } from "next/server";
import { createSeed, envSources } from "./seed";
import type { DB } from "./types";

/**
 * Where the dashboard keeps your entries:
 *
 * - "database":  an Upstash Redis database (Vercel → Storage → Upstash Redis sets
 *                KV_REST_API_URL / KV_REST_API_TOKEN). Needed online; also works on
 *                the office computer if you copy the same two values into .env.local,
 *                so both share one set of data.
 * - "file":      data/db.json on this computer (the default when running locally).
 * - "temporary": online without a database. Pages work, but changes can disappear
 *                whenever Vercel restarts the app.
 */
export type StorageMode = "database" | "file" | "temporary";

const KV_URL = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "";
const KV_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? "";
const KV_KEY = process.env.DB_KEY ?? "innov-dashboard:db";
/** Counts saves, so two people saving at once can't overwrite each other's change. */
const KV_VERSION_KEY = `${KV_KEY}:version`;

const LOCAL_DIR = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const TEMP_DIR = path.join(os.tmpdir(), "innov-dashboard-data");
let useTemp = !process.env.DATA_DIR && !!process.env.VERCEL;

export function storageMode(): StorageMode {
  if (KV_URL && KV_TOKEN) return "database";
  return useTemp ? "temporary" : "file";
}

/** Folder for local files (photos). Temporary online, data/ on the office computer. */
export function dataDir() {
  return useTemp ? TEMP_DIR : LOCAL_DIR;
}

/* ---------- Upstash Redis over its REST API (no extra package needed) ---------- */

/** Prefix for every key this app keeps in the database. */
export const KEY_PREFIX = KV_KEY.replace(/:db$/, "");

export async function redis(command: string[]): Promise<unknown> {
  const res = await fetch(KV_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${KV_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
  if (!res.ok || body.error) throw new Error(`Database error (${res.status}): ${body.error ?? res.statusText}`);
  return body.result;
}

/** Several commands in one request (Upstash's /pipeline endpoint). */
export async function redisPipeline(commands: string[][]): Promise<unknown[]> {
  if (!commands.length) return [];
  const res = await fetch(`${KV_URL.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KV_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as { result?: unknown; error?: string }[] | { error?: string } | null;
  if (!res.ok || !Array.isArray(body)) throw new Error(`Database error (${res.status}): ${(body && !Array.isArray(body) && body.error) || res.statusText}`);
  const failed = body.find((b) => b.error);
  if (failed) throw new Error(`Database error: ${failed.error}`);
  return body.map((b) => b.result);
}

/* ---------- File storage ---------- */

const dbFile = () => path.join(dataDir(), "db.json");

async function writeFile(db: DB) {
  try {
    await fs.mkdir(dataDir(), { recursive: true });
    const tmp = `${dbFile()}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(db, null, 1), "utf8");
    await fs.rename(tmp, dbFile());
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // Read-only disk (e.g. Vercel): keep going in the temporary folder.
    if (!useTemp && (code === "EROFS" || code === "EPERM" || code === "EACCES")) {
      useTemp = true;
      return writeFile(db);
    }
    throw err;
  }
}

/* ---------- Common ---------- */

let writeChain: Promise<unknown> = Promise.resolve();

/**
 * Sheets added to the environment after the data was first created (for example
 * SHEET_SAMPLING) are linked automatically, unless they were removed on Data & setup.
 */
function withNewSheets(db: DB): DB {
  // Lists added after the data was first created start empty.
  db.inventory ??= [];
  db.stockMoves ??= [];
  db.staff ??= [];
  db.clients ??= [];
  db.requests ??= [];
  db.activity ??= [];
  const removed = new Set(db.meta.removedSources ?? []);
  for (const src of envSources()) {
    if (removed.has(src.id) || db.sources.some((s) => s.id === src.id || (s.kind === src.kind && s.spreadsheetId === src.spreadsheetId))) continue;
    db.sources.push(src);
  }
  return db;
}

type Snapshot = { db: DB; version: string };

async function readRaw(): Promise<Snapshot> {
  if (storageMode() === "database") {
    const [value, version] = (await redisPipeline([
      ["GET", KV_KEY],
      ["GET", KV_VERSION_KEY],
    ])) as [string | null, string | null];
    if (typeof value === "string" && value) return { db: withNewSheets(JSON.parse(value) as DB), version: version ?? "0" };
  } else {
    try {
      return { db: withNewSheets(JSON.parse(await fs.readFile(dbFile(), "utf8")) as DB), version: "" };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }
  const fresh = createSeed();
  await writeRaw(fresh, "0");
  return readRaw();
}

/** Save only if nobody else saved since `version` was read (database). Returns false if they did. */
const SAVE_IF_UNCHANGED = `
local v = redis.call('GET', KEYS[2]) or '0'
if v ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('INCR', KEYS[2])
return 1`;

async function writeRaw(db: DB, version: string): Promise<boolean> {
  if (storageMode() === "database") {
    return Number(await redis(["EVAL", SAVE_IF_UNCHANGED, "2", KV_KEY, KV_VERSION_KEY, version, JSON.stringify(db)])) === 1;
  }
  await writeFile(db);
  return true;
}

/**
 * Read the whole store. Marks the page as rendered per request. While one page is being
 * made, its menu, sign-in check and contents share a single reading, so treat the result
 * as read-only: changes go through updateDb.
 */
export const getDb = cache(async (): Promise<DB> => {
  await connection();
  await writeChain;
  return (await readRaw()).db;
});

/** The store as it is now, not the copy shared while a page is made (the agent reads again after each change). */
export async function readDbNow(): Promise<DB> {
  await writeChain;
  return (await readRaw()).db;
}

/**
 * Apply a change to the store. On this server, changes run one at a time. Online,
 * where several servers (and staff on their phones) may save at once, a save that
 * finds someone else saved first re-reads and applies the change again.
 */
export function updateDb<T>(fn: (db: DB) => T | Promise<T>): Promise<T> {
  const run = writeChain.then(async () => {
    for (let attempt = 1; ; attempt++) {
      const { db, version } = await readRaw();
      const result = await fn(db);
      if (await writeRaw(db, version)) return result;
      if (attempt >= 8) throw new Error("Too many people saved at the same moment. Please try again.");
      await new Promise((r) => setTimeout(r, 40 * attempt + Math.random() * 80));
    }
  });
  writeChain = run.catch(() => undefined);
  return run;
}

export function newId(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
