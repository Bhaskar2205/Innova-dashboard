import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { dataDir, KEY_PREFIX, redis, redisPipeline, storageMode } from "./db";
import { norm } from "./tracking";
import type { HistoryEvent } from "./types";

/**
 * Each SKU's history: every change made to its row in a sheet page, with who and when.
 * Kept apart from the main records (one list per SKU) so it can grow without slowing
 * the rest of the app. The newest 300 changes per SKU are kept.
 *
 * Changes typed straight into Google, rather than here, aren't in it.
 */

const MAX = 300;
const listKey = (sheetId: string, sku: string) => `${KEY_PREFIX}:hist:${sheetId}:${encodeURIComponent(norm(sku))}`;
const file = () => path.join(dataDir(), "history.json");

async function readFile(): Promise<Record<string, HistoryEvent[]>> {
  try {
    return JSON.parse(await fs.readFile(file(), "utf8"));
  } catch {
    return {};
  }
}

export async function addHistory(sheetId: string, sku: string, events: HistoryEvent[]) {
  if (!sku.trim() || !events.length) return;
  const key = listKey(sheetId, sku);
  if (storageMode() === "database") {
    await redisPipeline([["LPUSH", key, ...events.map((e) => JSON.stringify(e))], ["LTRIM", key, "0", String(MAX - 1)]]);
    return;
  }
  const all = await readFile();
  all[key] = [...events.slice().reverse(), ...(all[key] ?? [])].slice(0, MAX);
  await fs.mkdir(path.dirname(file()), { recursive: true });
  await fs.writeFile(file(), JSON.stringify(all));
}

/** Newest first. */
export async function getHistory(sheetId: string, sku: string): Promise<HistoryEvent[]> {
  const key = listKey(sheetId, sku);
  if (storageMode() === "database") {
    const items = ((await redis(["LRANGE", key, "0", String(MAX - 1)])) as string[] | null) ?? [];
    return items.flatMap((s) => {
      try {
        return [JSON.parse(s) as HistoryEvent];
      } catch {
        return [];
      }
    });
  }
  return (await readFile())[key] ?? [];
}
