import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { connection } from "next/server";
import { createSeed } from "./seed";
import type { DB } from "./types";

/**
 * A small JSON-file store. Good for one office machine; swap this file for a
 * real database (SQLite, Postgres) before running the dashboard on a server
 * with several people editing at once.
 */
const DATA_DIR = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

let writeChain: Promise<unknown> = Promise.resolve();

async function readRaw(): Promise<DB> {
  try {
    const text = await fs.readFile(DB_FILE, "utf8");
    return JSON.parse(text) as DB;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    const fresh = createSeed();
    await writeRaw(fresh);
    return fresh;
  }
}

async function writeRaw(db: DB) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 1), "utf8");
  await fs.rename(tmp, DB_FILE);
}

/** Read the whole store. Marks the page as rendered per request. */
export async function getDb(): Promise<DB> {
  await connection();
  await writeChain;
  return readRaw();
}

/** Apply a change to the store. Changes run one at a time. */
export function updateDb<T>(fn: (db: DB) => T | Promise<T>): Promise<T> {
  const run = writeChain.then(async () => {
    const db = await readRaw();
    const result = await fn(db);
    await writeRaw(db);
    return result;
  });
  writeChain = run.catch(() => undefined);
  return run;
}

export function newId(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
