import "server-only";
import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { cache } from "react";
import { after } from "next/server";
import { strFromU8, unzipSync } from "fflate";
import { KEY_PREFIX, dataDir, getDb, redis, redisPipeline, storageMode } from "./db";
import { googleHeaders, inBackground } from "./google";
import { tabRowsNow } from "./sheets/fetch";
import { PHOTO_SIZES, type PhotoSize } from "./photo-url";
import type { DB, Source } from "./types";

/**
 * Product photos.
 *
 * Google does not put pictures pasted into cells in its CSV export, but its Excel
 * export keeps every picture anchored to its cell. Sync downloads each linked sheet
 * as .xlsx, takes the picture in each row's IMAGE column and files it under that
 * row's SKU (batch tabs) or Sr number (job-work tab). Pictures are shrunk to web
 * size (WebP, at most 1000 px) and stored once, named by a hash of the original.
 *
 * Pictures put *in* a cell (Insert → Image → Image in cell) are not in the Excel export
 * at all. For a tab whose export has no pictures, the tab's web view is read instead, as for
 * the sampling sheet below: it lists each in-cell picture as a link on its row.
 *
 * The sampling sheet is read differently: its Excel export is over 500 MB, but
 * Google's per-tab web view (htmlview/sheet) lists each in-cell picture as a link
 * on its row, so those pictures are downloaded one by one. The links change over
 * time, so a daily run only downloads samples that have no picture yet; all are
 * downloaded again once a week, or when someone presses Fetch photos now.
 *
 * Where they live: data/photos/ on the office computer, or the Upstash database
 * online. Each spreadsheet is fetched on its own (an Excel export is 50–140 MB and
 * takes about a minute), so online the work is spread over several requests:
 * pages showing photos start a background fetch of sheets that are due, and
 * Vercel Cron calls /api/photo-sync once a day.
 */

export const photoDir = () => path.join(dataDir(), "photos");
const indexFile = () => path.join(dataDir(), "photos.json");
const INDEX_KEY = `${KEY_PREFIX}:photos`;
const LOCK_KEY = `${KEY_PREFIX}:photos:lock`;
const ASKED_KEY = `${KEY_PREFIX}:photos:asked`;
const photoKey = (file: string) => `${KEY_PREFIX}:photo:${file}`;

/** Photos need somewhere lasting: this computer's disk or the online database (not Vercel's temporary folder). */
export const photoSyncAvailable = () => storageMode() !== "temporary";
/** True when photos are kept in the online database and fetched in the background. */
export const photosOnline = () => storageMode() === "database";

/** A sheet is fetched again after this long (when a page showing photos is opened), or after an hour if it failed. */
const REFRESH_MS = 4 * 3600_000;
const RETRY_MS = 3600_000;
const FULL_MS = 7 * 24 * 3600_000;

export type SkuPhoto = { url: string; sku: string; collection: string; product: string; dye: string; metal: string; tabs: string[] };
export type JobPhoto = { url: string; design: string; collection: string };
export type SamplePhoto = { url: string; sku: string; tab: string };
/**
 * The pictures on an SKU's part lines (its rows in a batch tab, in sheet order), from the
 * first tab where it has any: urls[0] is the first line's picture, "" where a line has none.
 * Also kept for each tab, under partsKey(sku, tab), as the same SKU's rows differ between tabs.
 */
export type PartPhotos = { tab: string; urls: string[] };
export type PhotoIndex = {
  updatedAt: string;
  skus: Record<string, SkuPhoto>;
  jobwork: Record<string, JobPhoto>;
  samples: Record<string, SamplePhoto>;
  /** By SKU (skuKey), and by SKU and tab (partsKey). */
  parts: Record<string, PartPhotos>;
  /** Every picture where it sits in the sheet: rowsKey(spreadsheet, tab) → cellKey(row, col) → url. */
  rows: Record<string, Record<string, string>>;
};

/** Where one tab's pictures by row are kept in PhotoIndex.rows. */
export const rowsKey = (spreadsheetId: string, gid: string) => `${spreadsheetId}:${gid}`;
/** A picture's place in a tab in PhotoIndex.rows: "row:col" (0-based; col -1 when not known). */
export const cellKey = (row: number, col: number) => `${row}:${col}`;

/** Where an SKU's part pictures in one tab are kept in PhotoIndex.parts. */
export const partsKey = (sku: string, tab: string) => `${skuKey(sku)}@${norm(tab)}`;

/** What one spreadsheet gave. Kept per sheet so sheets can be fetched one at a time. */
type SheetPhotos = {
  label: string;
  /** Which way of reading pictures fetched these (PHOTO_SYNC_VERSION). An older one is fetched again. */
  v?: number;
  updatedAt?: string;
  triedAt: string;
  error?: string;
  note?: string;
  /** Some pictures were left for the next run (out of time); try again within the hour. */
  partial?: boolean;
  skus: Record<string, SkuPhoto>;
  jobwork: Record<string, JobPhoto>;
  samples?: Record<string, SamplePhoto>;
  parts?: Record<string, PartPhotos>;
  rows?: Record<string, Record<string, string>>;
  /** Sampling sheet: when every picture was last downloaded afresh. */
  fullAt?: string;
};
type PhotoStore = { sheets: Record<string, SheetPhotos> };
/** The single index written before photos were kept per sheet. */
const LEGACY = "earlier-sync";

/** 2: pictures in cells are read too. 3: part pictures kept per tab. 4: in-cell pictures also in tabs that have some over cells. 5: every picture by its sheet row. 6: by row and column (PART pictures). 7: a picture over cells goes to the cell it covers most (not the one its top-left corner is in), web-view columns follow the column letters (hidden columns), pictures are taken in sheet order. Sheets last fetched by an earlier version are fetched again. */
const PHOTO_SYNC_VERSION = 7;

export const skuKey = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();
const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const time = (iso?: string) => (iso ? Date.parse(iso) || 0 : 0);

/* ---------- Reading and writing the store ---------- */

async function readStore(strict = false): Promise<PhotoStore> {
  let raw: unknown = null;
  try {
    if (photosOnline()) {
      const v = await redis(["GET", INDEX_KEY]);
      raw = typeof v === "string" && v ? JSON.parse(v) : null;
    } else {
      raw = JSON.parse(await fs.readFile(indexFile(), "utf8"));
    }
  } catch (e) {
    const missing = (e as NodeJS.ErrnoException).code === "ENOENT";
    if (strict && !missing) throw e;
  }
  if (!raw || typeof raw !== "object") return { sheets: {} };
  if ("sheets" in raw) return raw as PhotoStore;
  const old = raw as PhotoIndex;
  return { sheets: { [LEGACY]: { label: "Earlier sync", updatedAt: old.updatedAt, triedAt: old.updatedAt, skus: old.skus ?? {}, jobwork: old.jobwork ?? {}, samples: {} } } };
}

/** One reading shared by everything on a page. */
const storeForPage = cache(() => readStore());

async function writeStore(store: PhotoStore) {
  const json = JSON.stringify(store);
  if (photosOnline()) {
    await redis(["SET", INDEX_KEY, json]);
  } else {
    await fs.mkdir(dataDir(), { recursive: true });
    await fs.writeFile(indexFile(), json, "utf8");
  }
}

const fileOf = (url: string) => url.slice(url.lastIndexOf("/") + 1);

function referencedFiles(store: PhotoStore) {
  const out = new Set<string>();
  for (const part of Object.values(store.sheets)) {
    for (const p of Object.values(part.skus)) out.add(fileOf(p.url));
    for (const p of Object.values(part.jobwork)) out.add(fileOf(p.url));
    for (const p of Object.values(part.samples ?? {})) out.add(fileOf(p.url));
    for (const p of Object.values(part.parts ?? {})) for (const u of p.urls) if (u) out.add(fileOf(u));
    for (const t of Object.values(part.rows ?? {})) for (const u of Object.values(t)) if (u) out.add(fileOf(u));
  }
  return out;
}

async function savePhotos(files: [string, Uint8Array][]) {
  if (!files.length) return;
  if (photosOnline()) {
    // Upstash takes up to 10 MB per request; send about 2 MB at a time.
    let batch: string[][] = [];
    let size = 0;
    for (const [name, data] of files) {
      const b64 = Buffer.from(data).toString("base64");
      if (batch.length && size + b64.length > 2_000_000) {
        await redisPipeline(batch);
        batch = [];
        size = 0;
      }
      batch.push(["SET", photoKey(name), b64]);
      size += b64.length;
    }
    await redisPipeline(batch);
  } else {
    await fs.mkdir(photoDir(), { recursive: true });
    for (const [name, data] of files) await fs.writeFile(path.join(photoDir(), name), data);
  }
}

async function removePhotos(files: string[]) {
  if (!files.length) return;
  const all = files.flatMap((f) => [f, ...PHOTO_SIZES.map((size) => smallName(f, size))]);
  if (photosOnline()) {
    for (let i = 0; i < all.length; i += 200) await redis(["DEL", ...all.slice(i, i + 200).map(photoKey)]);
  } else {
    await Promise.all(all.map((f) => fs.rm(path.join(photoDir(), f), { force: true })));
  }
}

async function readStored(name: string): Promise<Uint8Array | null> {
  if (photosOnline()) {
    const v = await redis(["GET", photoKey(name)]);
    return typeof v === "string" && v ? new Uint8Array(Buffer.from(v, "base64")) : null;
  }
  try {
    return new Uint8Array(await fs.readFile(path.join(photoDir(), name)));
  } catch {
    return null;
  }
}

/** The small version's name: 0123456789abcdef.s160.webp */
const smallName = (file: string, size: PhotoSize) => `${file.slice(0, file.indexOf("."))}.s${size}.webp`;

/**
 * One photo's bytes, for the /photos/[file] route. A small version (for tables and grids)
 * is made the first time it is asked for and kept, so lists of photos load quickly.
 */
export async function readPhoto(file: string, size?: PhotoSize): Promise<{ bytes: Uint8Array; type: string } | null> {
  const type = file.endsWith(".webp") ? "image/webp" : file.endsWith(".png") ? "image/png" : file.endsWith(".gif") ? "image/gif" : "image/jpeg";
  if (!size) {
    const bytes = await readStored(file);
    return bytes && { bytes, type };
  }
  const name = smallName(file, size);
  const kept = await readStored(name);
  if (kept) return { bytes: kept, type: "image/webp" };
  const full = await readStored(file);
  if (!full) return null;
  const small = await webImage(full, size, 80);
  if (!small) return { bytes: full, type };
  after(() => savePhotos([[name, small]]).catch((e) => console.error("Small photo could not be kept:", e instanceof Error ? e.message : e)));
  return { bytes: small, type: "image/webp" };
}

/* ---------- Which sheets, and which are due ---------- */

type SheetGroup = { id: string; label: string; sources: Source[] };

/** Linked spreadsheets that can hold photos. */
function photoSheets(db: DB): SheetGroup[] {
  const bySheet = new Map<string, Source[]>();
  for (const s of db.sources) {
    // Expense sheets hold no product pictures.
    if (!s.tabs.length || s.kind === "expenses" || s.kind === "attendance") continue;
    bySheet.set(s.spreadsheetId, [...(bySheet.get(s.spreadsheetId) ?? []), s]);
  }
  return [...bySheet].map(([id, sources]) => ({ id, label: sources[0].label, sources }));
}

function dueSheets(groups: SheetGroup[], store: PhotoStore, now: number, askedAt: number) {
  return groups
    .filter((g) => {
      const p = store.sheets[g.id];
      if (!p || (!p.error && (p.v ?? 1) < PHOTO_SYNC_VERSION)) return true;
      const tried = time(p.triedAt);
      return tried < askedAt || now - tried > (p.error || p.partial ? RETRY_MS : REFRESH_MS);
    })
    .sort((a, b) => time(store.sheets[a.id]?.triedAt) - time(store.sheets[b.id]?.triedAt));
}

async function askedAt() {
  if (!photosOnline()) return 0;
  return Number(await redis(["GET", ASKED_KEY]).catch(() => 0)) || 0;
}

/** Mark every sheet as due, so the next background runs fetch them all again. */
export async function askPhotoRefresh() {
  if (photosOnline()) await redis(["SET", ASKED_KEY, String(Date.now())]);
}

/* ---------- What pages read ---------- */

function flatten(store: PhotoStore, order: string[]): PhotoIndex {
  const ids = [...order.filter((id) => store.sheets[id]), ...Object.keys(store.sheets).filter((id) => !order.includes(id))];
  const index: PhotoIndex = { updatedAt: "", skus: {}, jobwork: {}, samples: {}, parts: {}, rows: {} };
  for (const id of ids) {
    const part = store.sheets[id];
    if (part.updatedAt && part.updatedAt > index.updatedAt) index.updatedAt = part.updatedAt;
    for (const [k, v] of Object.entries(part.skus)) {
      const have = index.skus[k];
      if (!have) {
        index.skus[k] = { ...v, tabs: [...v.tabs] };
        continue;
      }
      for (const t of v.tabs) if (!have.tabs.includes(t)) have.tabs.push(t);
      if (v.metal === "BRASS") have.metal = "BRASS";
    }
    for (const [k, v] of Object.entries(part.jobwork)) index.jobwork[k] ??= v;
    for (const [k, v] of Object.entries(part.samples ?? {})) index.samples[k] ??= v;
    for (const [k, v] of Object.entries(part.parts ?? {})) index.parts[k] ??= v;
    for (const [k, v] of Object.entries(part.rows ?? {})) index.rows[k] ??= v;
  }
  return index;
}

/**
 * All photos, merged across sheets. Online, also starts a background fetch when a
 * linked sheet is due, so photos appear (and stay current) without anyone syncing.
 */
export const readPhotoIndex = cache(async (): Promise<PhotoIndex | null> => {
  const [db, store, asked] = await Promise.all([getDb(), storeForPage(), askedAt()]);
  const groups = photoSheets(db);
  if (photosOnline() && dueSheets(groups, store, Date.now(), asked).length) {
    after(() => runPhotoSync(db).catch((e) => console.error("Photo sync failed:", e)));
  }
  const index = flatten(store, groups.map((g) => g.id));
  return index.updatedAt ? index : null;
});

/** Just the lookups the tables need: SKU -> url, Sr -> url. */
export async function photoMaps() {
  const idx = await readPhotoIndex();
  return {
    skus: Object.fromEntries(Object.entries(idx?.skus ?? {}).map(([k, v]) => [k, v.url])),
    jobwork: Object.fromEntries(Object.entries(idx?.jobwork ?? {}).map(([k, v]) => [k, v.url])),
    samples: Object.fromEntries(Object.entries(idx?.samples ?? {}).map(([k, v]) => [k, v.url])),
  };
}

export type SheetPhotoStatus = {
  label: string;
  fetchedAt?: string;
  triedAt?: string;
  error?: string;
  note?: string;
  skus: number;
  lines: number;
  samples: number;
  /** Not fetched on its own yet, but covered by the earlier all-sheets sync of this date. */
  earlierSync?: string;
};

/** Per linked sheet: when its photos were last fetched and how many it gave. Keyed by spreadsheet id. */
export async function photoStatus(db: DB): Promise<Record<string, SheetPhotoStatus>> {
  const store = await storeForPage();
  const earlier = store.sheets[LEGACY]?.updatedAt;
  return Object.fromEntries(
    photoSheets(db).map((g) => {
      const p = store.sheets[g.id];
      return [
        g.id,
        {
          label: g.label,
          fetchedAt: p?.updatedAt,
          triedAt: p?.triedAt,
          error: p?.error,
          note: p?.note,
          skus: Object.keys(p?.skus ?? {}).length,
          lines: Object.keys(p?.jobwork ?? {}).length,
          samples: Object.keys(p?.samples ?? {}).length,
          earlierSync: p || g.sources[0].kind === "sampling" ? undefined : earlier,
        },
      ];
    }),
  );
}

/* ---------- Fetching ---------- */

/** web: from the web view, whose column is checked against the header before it is trusted. */
type Anchor = { row: number; col: number; media: string; web?: boolean };

function attr(xml: string, re: RegExp) {
  return [...xml.matchAll(re)];
}

function relsMap(xml: string | undefined, base: string): Record<string, string> {
  if (!xml) return {};
  const out: Record<string, string> = {};
  for (const m of attr(xml, /<Relationship\b[^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g)) out[m[1]] = path.posix.normalize(path.posix.join(base, m[2]));
  // Target can come before Id
  for (const m of attr(xml, /<Relationship\b[^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"/g)) out[m[2]] ??= path.posix.normalize(path.posix.join(base, m[1]));
  return out;
}

function decodeXml(s: string) {
  return s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** EMU (the unit of drawings): 12 700 to a point, 9 525 to a pixel. */
const EMU_PT = 12_700;
const EMU_PX = 9_525;
/** A tab's row heights and column widths (EMU), from its sheet XML. Rows and columns 0-based. */
export type SheetLayout = { rowH: (r: number) => number; colW: (c: number) => number };

export function sheetLayout(xml: string): SheetLayout {
  const fmt = /<sheetFormatPr\b[^>]*>/.exec(xml)?.[0] ?? "";
  const num = (tag: string, name: string) => {
    const v = Number(new RegExp(`\\b${name}="([\\d.]+)"`).exec(tag)?.[1]);
    return Number.isFinite(v) && v > 0 ? v : undefined;
  };
  // Column width in characters → pixels, as Excel draws it.
  const px = (chars: number) => Math.trunc(((256 * chars + Math.trunc(128 / 7)) / 256) * 7);
  const defRow = (num(fmt, "defaultRowHeight") ?? 15) * EMU_PT;
  const defCol = px(num(fmt, "defaultColWidth") ?? (num(fmt, "baseColWidth") ?? 8) + 0.43) * EMU_PX;
  const rows = new Map<number, number>();
  for (const m of xml.matchAll(/<row\b[^>]*>/g)) {
    const r = num(m[0], "r");
    const ht = num(m[0], "ht");
    const hidden = /\bhidden="(1|true)"/.test(m[0]);
    if (r) rows.set(r - 1, hidden ? 0 : (ht ?? defRow / EMU_PT) * EMU_PT);
  }
  const cols: { min: number; max: number; w: number }[] = [];
  for (const m of xml.matchAll(/<col\b[^>]*>/g)) {
    const min = num(m[0], "min");
    const max = num(m[0], "max");
    const w = num(m[0], "width");
    if (!min || !max) continue;
    cols.push({ min: min - 1, max: max - 1, w: /\bhidden="(1|true)"/.test(m[0]) ? 0 : w !== undefined ? px(w) * EMU_PX : defCol });
  }
  return {
    rowH: (r) => rows.get(r) ?? defRow,
    colW: (c) => cols.find((x) => c >= x.min && c <= x.max)?.w ?? defCol,
  };
}

/**
 * The cell a picture over cells belongs to: the one it covers most. Its top-left corner is
 * often a little into the row (or column) before, when the picture was placed by hand, so
 * that corner alone would give the row above.
 */
export function anchorCell(block: string, layout: SheetLayout): { row: number; col: number } | null {
  const point = (tag: string) => {
    const m = new RegExp(`<xdr:${tag}>([\\s\\S]*?)</xdr:${tag}>`).exec(block)?.[1];
    if (!m) return null;
    const get = (k: string) => Number(new RegExp(`<xdr:${k}>(-?\\d+)</xdr:${k}>`).exec(m)?.[1] ?? NaN);
    const p = { col: get("col"), colOff: get("colOff") || 0, row: get("row"), rowOff: get("rowOff") || 0 };
    return Number.isFinite(p.col) && Number.isFinite(p.row) ? p : null;
  };
  const from = point("from");
  if (!from) return null;
  const to = point("to");
  const ext = /<xdr:ext\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(block);
  /** Distance (EMU) from the start of cell `start` to offset `off` into cell `at`. */
  const span = (size: (i: number) => number, start: number, at: number, off: number) => {
    let d = off;
    for (let i = start; i < at && i - start < 500; i++) d += size(i);
    return d;
  };
  let w: number;
  let h: number;
  if (to) {
    w = span(layout.colW, from.col, to.col, to.colOff) - from.colOff;
    h = span(layout.rowH, from.row, to.row, to.rowOff) - from.rowOff;
  } else if (ext) {
    w = Number(ext[1]);
    h = Number(ext[2]);
  } else return { row: from.row, col: from.col };
  /** The cell (from `start`) that the stretch [off, off + len) covers most; the first on a tie. */
  const most = (size: (i: number) => number, start: number, off: number, len: number) => {
    if (!(len > 0)) return start;
    let best = start;
    let bestCover = -1;
    let pos = 0;
    for (let i = start; i - start < 500; i++) {
      const s = size(i);
      const cover = Math.min(pos + s, off + len) - Math.max(pos, off);
      if (cover > bestCover) {
        best = i;
        bestCover = cover;
      }
      pos += s;
      if (pos >= off + len) break;
    }
    return best;
  };
  return { row: most(layout.rowH, from.row, from.rowOff, h), col: most(layout.colW, from.col, from.colOff, w) };
}

/** Sheet name -> anchors (row, col, media path) for every picture on that sheet. */
function readAnchors(files: Record<string, Uint8Array>): Map<string, Anchor[]> {
  const text = (p: string) => (files[p] ? strFromU8(files[p]) : undefined);
  const wb = text("xl/workbook.xml") ?? "";
  const wbRels = relsMap(text("xl/_rels/workbook.xml.rels"), "xl");
  const out = new Map<string, Anchor[]>();
  for (const m of attr(wb, /<sheet\b[^>]*?name="([^"]*)"[^>]*?r:id="([^"]+)"/g)) {
    const name = decodeXml(m[1]);
    const sheetPath = wbRels[m[2]];
    if (!sheetPath) continue;
    const dir = path.posix.dirname(sheetPath);
    const sheetRels = relsMap(text(`${dir}/_rels/${path.posix.basename(sheetPath)}.rels`), dir);
    const drawingPath = Object.values(sheetRels).find((t) => t.includes("/drawings/") && t.endsWith(".xml"));
    if (!drawingPath) continue;
    const ddir = path.posix.dirname(drawingPath);
    const drawingRels = relsMap(text(`${ddir}/_rels/${path.posix.basename(drawingPath)}.rels`), ddir);
    const drawing = text(drawingPath) ?? "";
    const layout = sheetLayout(text(sheetPath) ?? "");
    const anchors: Anchor[] = [];
    for (const a of attr(drawing, /<xdr:(oneCellAnchor|twoCellAnchor)\b[\s\S]*?<\/xdr:\1>/g)) {
      const embed = /r:embed="([^"]+)"/.exec(a[0]);
      const at = anchorCell(a[0], layout);
      if (!at || !embed || !drawingRels[embed[1]]) continue;
      anchors.push({ ...at, media: drawingRels[embed[1]] });
    }
    out.set(name, anchors);
  }
  return out;
}

function errText(e: unknown) {
  if (!(e instanceof Error)) return String(e);
  const cause = (e as Error & { cause?: { code?: string; message?: string } }).cause;
  return cause ? `${e.message}: ${cause.code ?? cause.message ?? ""}` : e.message;
}

/** Fetch with a hard time limit that holds even if the body keeps trickling in. */
async function fetchBytes(url: string, timeoutMs: number, opts: { html?: boolean } = {}): Promise<Uint8Array> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Google took longer than ${Math.round(timeoutMs / 1000)} s`);
      ctrl.abort(err);
      reject(err);
    }, timeoutMs);
  });
  const work = (async () => {
    // With the dashboard's own Google account, private sheets' photos can be downloaded too.
    const res = await fetch(url, { cache: "no-store", signal: ctrl.signal, headers: await googleHeaders() });
    if (!res.ok || (!opts.html && (res.headers.get("content-type") ?? "").includes("text/html"))) throw new Error(`HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  })();
  work.catch(() => undefined); // if the timer wins, the download's own rejection is not needed
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Google builds the .xlsx on request (50–140 MB with photos), so allow time and retry while time is left. */
async function downloadXlsx(spreadsheetId: string, deadline: number): Promise<Uint8Array> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=xlsx`;
  let last: unknown = new Error("not enough time left in this run; it will be tried again shortly");
  for (let attempt = 1; attempt <= 3; attempt++) {
    const timeout = Math.min(240_000, deadline - Date.now() - 15_000);
    if (timeout < 20_000) break;
    try {
      return await fetchBytes(url, timeout);
    } catch (e) {
      last = e;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw last;
}

type Sharp = typeof import("sharp").default;
let sharpLib: Promise<Sharp | null> | undefined;
const loadSharp = () => (sharpLib ??= import("sharp").then((m) => m.default).catch(() => null));

/** Shrink to web size. Falls back to the original picture if it can't be converted. */
async function webImage(bytes: Uint8Array, max = 1000, quality = 90): Promise<Uint8Array | null> {
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    const out = await sharp(bytes).rotate().resize({ width: max, height: max, fit: "inside", withoutEnlargement: true }).webp({ quality, smartSubsample: true }).toBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

function findHeader(rows: string[][], want: (h: string[]) => boolean) {
  return rows.findIndex((r, i) => i < 15 && want(r.map(norm)));
}

/** The last of the first 15 rows that looks like the header. */
function findLastHeader(rows: string[][], want: (h: string[]) => boolean) {
  let hi = -1;
  rows.slice(0, 15).forEach((r, i) => {
    if (want(r.map(norm))) hi = i;
  });
  return hi;
}

/** Download one spreadsheet and file the picture in each row's IMAGE column. Throws if it can't be downloaded. */
async function syncSheet(group: SheetGroup, known: Set<string>, deadline: number, prev: SheetPhotos | undefined, full: boolean) {
  if (group.sources[0].kind === "sampling") return syncSamplingSheet(group, known, deadline, prev, full);
  const skus: Record<string, SkuPhoto> = {};
  const jobwork: Record<string, JobPhoto> = {};
  const parts: Record<string, PartPhotos> = {};
  const byRow: Record<string, Record<string, string>> = {};
  // Pictures over cells come in the Excel download; if it fails, the web view can still give the in-cell ones.
  let buf: Uint8Array | null = null;
  let xlsxError: unknown = null;
  try {
    buf = await downloadXlsx(group.id, deadline);
  } catch (e) {
    xlsxError = e;
  }
  const anchorsBySheet = buf ? readAnchors(unzipSync(buf, { filter: (f) => f.name.endsWith(".xml") || f.name.endsWith(".rels") })) : new Map<string, Anchor[]>();
  let matched = 0;
  let webViews = 0;
  /** Part of the sheet could not be read this time (download failed, a tab unreadable): earlier pictures stay. */
  let incomplete = !!xlsxError;
  /** Pictures (or whole tabs) left for the next run, which then comes within the hour. */
  let left = 0;

  // media path -> where it goes
  type Want =
    | { kind: "sku"; key: string }
    | { kind: "job"; key: string; design: string; collection: string }
    | { kind: "part"; key: string; n: number }
    | { kind: "row"; key: string; row: string };
  const wanted = new Map<string, Want[]>();
  const want = (media: string, item: Want) => wanted.set(media, [...(wanted.get(media) ?? []), item]);

  for (const source of group.sources) {
    for (const tab of source.tabs) {
      // Pictures over cells come from the Excel download. Pictures in cells are only in the
      // tab's web view (col -1: in the row, column not known). One tab often has both (a few
      // pasted over cells, the rest in cells), so the web view is always read too, and gives
      // each row that has no picture over its cells.
      const over = anchorsBySheet.get(tab.name) ?? [...anchorsBySheet.entries()].find(([n]) => n.trim() === tab.name.trim())?.[1] ?? [];
      const anchors: Anchor[] = [...over];
      let view: WebView | null = null;
      if (Date.now() < deadline - 60_000) {
        view = await tabPictures(group.id, tab.gid).catch(() => null);
        if (!view) incomplete = true;
      } else left++;
      if (view) {
        webViews++;
        const overCell = new Set(over.map((a) => `${a.row}:${a.col}`));
        for (const p of view.pictures) if (!overCell.has(`${p.row}:${p.col}`)) anchors.push({ row: p.row, col: p.col, media: p.src, web: true });
      }
      /** Once the header row is known: web-view columns that don't line up with it are not trusted (column unknown). */
      const checkColumns = (header: string[], hi: number) => {
        if (!view || columnsMatch(view, header, hi)) return;
        // Unknown columns: as before, one picture per row (its first), with no column.
        const seenRow = new Set<number>();
        const keep = anchors.filter((a) => {
          if (!a.web) return true;
          if (seenRow.has(a.row)) return false;
          seenRow.add(a.row);
          a.col = -1;
          return true;
        });
        anchors.splice(0, anchors.length, ...keep);
      };
      if (!anchors.length) continue;
      // In sheet order (top to bottom, left to right): an SKU's photo is the one on its own
      // line, not a part's picture lower down that happens to come first in the download.
      anchors.sort((a, b) => a.row - b.row || (a.col < 0 ? 1e6 : a.col) - (b.col < 0 ? 1e6 : b.col));
      const rows = await tabRowsNow(group.id, tab.gid).catch(() => null);
      if (!rows) {
        incomplete = true;
        continue;
      }
      // Every picture by the cell it sits in (row:col, col -1 when not known), so the sheet
      // page shows each one where the sheet does: part rows and the PART column too.
      const tabRows = rowsKey(group.id, tab.gid);
      const keepCell = (a: Anchor) => {
        const t = (byRow[tabRows] ??= {});
        const at = cellKey(a.row, a.col);
        if (t[at] !== undefined) return;
        t[at] = "";
        want(a.media, { kind: "row", key: tabRows, row: at });
      };

      if (source.kind === "jobwork") {
        const hi = findHeader(rows, (h) => h.includes("COLLECTION") && h.includes("RATE"));
        if (hi < 0) continue;
        const H = rows[hi].map(norm);
        const imageCol = H.findIndex((h) => h === "IMAGE");
        const cColl = H.indexOf("COLLECTION");
        const cDesign = H.indexOf("DYE NO");
        checkColumns(rows[hi], hi);
        for (const a of anchors) {
          if (a.row <= hi) continue;
          keepCell(a);
          if (imageCol >= 0 && a.col >= 0 && a.col !== imageCol) continue;
          const r = rows[a.row];
          const sr = (r?.[0] ?? "").trim();
          if (!sr) continue;
          matched++;
          if (jobwork[sr]) continue;
          want(a.media, { kind: "job", key: sr, design: (r[cDesign] ?? "").trim(), collection: (r[cColl] ?? "").trim() });
          jobwork[sr] = { url: "", design: "", collection: "" };
        }
      } else {
        // The last such row: some tabs keep an older header row above the real one.
        const hi = findLastHeader(rows, (h) => h.includes("ORDER") && h.some((x) => x.includes("DYE")));
        if (hi < 0) continue;
        const H = rows[hi].map(norm);
        const imageCol = H.findIndex((h) => h === "IMAGE");
        const c = {
          sku: H.findIndex((h) => h === "BRAND SKU" || h === "SKU"),
          innov: H.findIndex((h) => h.startsWith("INNOV CREAT")),
          coll: H.indexOf("COLLECTION"),
          product: H.indexOf("PRODUCT"),
          dye: H.indexOf("DYE NO"),
          metal: H.indexOf("METAL"),
        };
        const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
        checkColumns(rows[hi], hi);
        // Parts have their own pictures in a PART column in some tabs (7th July): a part line's
        // picture is the one there; without one, the picture in IMAGE as before.
        const partCol = H.findIndex((h) => h === "PART" || h === "PARTS" || h === "PART IMAGE" || h === "PART PHOTO");
        const partPicRows = new Set(anchors.filter((a) => partCol >= 0 && a.col === partCol).map((a) => a.row));
        // Each row's place among its SKU's rows in this tab (its part line), for part pictures.
        const partOf = new Map<number, number>();
        const seen = new Map<string, number>();
        // A part row often leaves the SKU columns empty: it belongs to the SKU above it
        // (until an empty row). Only rows naming the SKU are counted as its part lines, as job cards count them.
        const ownerOf = new Map<number, string>();
        let above = "";
        rows.forEach((r, i) => {
          if (i <= hi) return;
          const named = cell(r, c.sku) || cell(r, c.innov);
          if (!r.some((v) => v.trim())) above = "";
          else if (named) above = named;
          if (above) ownerOf.set(i, above);
          if (!named) return;
          const n = seen.get(skuKey(named)) ?? 0;
          seen.set(skuKey(named), n + 1);
          partOf.set(i, n);
        });
        // SKUs whose part pictures already came from an earlier tab.
        const partsDone = new Set(Object.entries(parts).filter(([, v]) => v.tab !== tab.name.trim()).map(([k]) => k));
        for (const a of anchors) {
          if (a.row <= hi) continue;
          keepCell(a);
          const inImage = !(imageCol >= 0 && a.col >= 0 && a.col !== imageCol);
          const inPart = partCol >= 0 && a.col === partCol;
          if (!inImage && !inPart) continue;
          const r = rows[a.row];
          if (!r) continue;
          const sku = ownerOf.get(a.row);
          if (!sku) continue;
          const key = skuKey(sku);
          const n = partOf.get(a.row);
          if (n !== undefined && (inPart || !partPicRows.has(a.row))) {
            // This tab's own part pictures (a job card of this tab uses these), and the first tab's for every other use.
            for (const k of [partsKey(sku, tab.name), ...(partsDone.has(key) ? [] : [key])]) {
              const pp = (parts[k] ??= { tab: tab.name.trim(), urls: [] });
              if (pp.urls[n] === undefined) {
                pp.urls[n] = "";
                want(a.media, { kind: "part", key: k, n });
              }
            }
          }
          if (!inImage) continue; // a part's picture is not the SKU's photo
          const metal = norm(cell(r, c.metal)) || (source.kind === "brass" ? "BRASS" : "SILVER");
          matched++;
          const existing = skus[key];
          if (existing) {
            if (!existing.tabs.includes(tab.name.trim())) existing.tabs.push(tab.name.trim());
            if (metal === "BRASS") existing.metal = "BRASS";
            continue;
          }
          skus[key] = { url: "", sku, collection: cell(r, c.coll), product: cell(r, c.product), dye: cell(r, c.dye), metal, tabs: [tab.name.trim()] };
          want(a.media, { kind: "sku", key });
        }
      }
    }
  }

  // Nothing could be read at all: report the download's problem, as before.
  if (xlsxError && !webViews && !wanted.size) throw xlsxError;

  const toSave: [string, Uint8Array][] = [];
  const named = new Set<string>();
  const assign = (items: Want[], url: string) => {
    for (const it of items) {
      if (it.kind === "sku") skus[it.key].url = url;
      else if (it.kind === "part") parts[it.key].urls[it.n] = url;
      else if (it.kind === "row") byRow[it.key][it.row] = url;
      else jobwork[it.key] = { url, design: it.design, collection: it.collection };
    }
  };
  /** Shrink a picture to web size, keep it once (named by its content) and give it to its rows. */
  const place = async (from: string, items: Want[], bytes: Uint8Array) => {
    const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 16);
    let file = `${hash}.webp`;
    if (!known.has(file) && !named.has(file)) {
      // A picture used only as a part picture is kept smaller (job cards show it small).
      const small = await webImage(bytes, items.every((it) => it.kind === "part") ? 600 : 1000, items.every((it) => it.kind === "part") ? 82 : 90);
      if (small) {
        toSave.push([file, small]);
      } else {
        const ext = isLink(from) ? "png" : (path.posix.extname(from).slice(1) || "png").toLowerCase();
        file = `${hash}.${ext === "jpeg" ? "jpg" : ext}`;
        if (!known.has(file) && !named.has(file)) toSave.push([file, bytes]);
      }
      named.add(file);
    }
    assign(items, `/photos/${file}`);
  };
  /** The picture these rows had after the last fetch, if it is still kept. */
  const earlier = (items: Want[]) => {
    for (const it of items) {
      const url =
        it.kind === "sku"
          ? prev?.skus[it.key]?.url
          : it.kind === "part"
            ? prev?.parts?.[it.key]?.urls[it.n]
            : it.kind === "row"
              ? prev?.rows?.[it.key]?.[it.row]
              : prev?.jobwork[it.key]?.url;
      if (url && known.has(fileOf(url))) return url;
    }
    return undefined;
  };

  // Pictures over cells, from the Excel download.
  const inZip = [...wanted.keys()].filter((m) => !isLink(m));
  if (buf && inZip.length) {
    const media = unzipSync(buf, { filter: (f) => wanted.has(f.name) });
    for (const mediaPath of inZip) {
      const bytes = media[mediaPath];
      if (bytes) await place(mediaPath, wanted.get(mediaPath)!, bytes);
    }
  }
  // Pictures in cells, one download each. Their links change over time, so a picture already
  // kept is downloaded again only once a week (or with Fetch photos now).
  await eachLimit(
    [...wanted.keys()].filter(isLink),
    8,
    async (src) => {
      const items = wanted.get(src)!;
      const old = earlier(items);
      if (old && !full) return assign(items, old);
      const bytes = Date.now() < deadline - 25_000 ? await fetchBytes(src, 30_000).catch(() => null) : null;
      if (bytes) await place(src, items, bytes);
      else if (old) assign(items, old);
      else left++;
    },
  );
  await savePhotos(toSave);

  // Drop placeholders that never got a picture.
  for (const [k, v] of Object.entries(skus)) if (!v.url) delete skus[k];
  for (const [k, v] of Object.entries(jobwork)) if (!v.url) delete jobwork[k];
  for (const [k, v] of Object.entries(parts)) {
    v.urls = Array.from({ length: v.urls.length }, (_, i) => v.urls[i] ?? "");
    if (!v.urls.some(Boolean)) delete parts[k];
  }
  for (const [k, t] of Object.entries(byRow)) {
    for (const [row, url] of Object.entries(t)) if (!url) delete t[row];
    if (!Object.keys(t).length) delete byRow[k];
  }

  // A run that couldn't read everything must not wipe pictures it never got to see: keep
  // every earlier one this run didn't replace, and try again within the hour.
  if (incomplete || left) keepEarlier(prev, known, { skus, jobwork, parts, rows: byRow });

  const note = xlsxError
    ? `the Excel download failed (${errText(xlsxError)}); earlier pictures kept, trying again within the hour`
    : incomplete
      ? "some tabs could not be read; earlier pictures kept, trying again within the hour"
      : left
        ? "some pictures were left for the next run, within the hour"
        : !wanted.size && !matched
          ? "no pictures found in the IMAGE column of the picked tabs"
          : undefined;
  const fullAt = full && !left && !incomplete ? new Date().toISOString() : prev?.fullAt;
  return { skus, jobwork, samples: {}, parts, rows: byRow, fullAt, partial: left > 0 || incomplete, saved: toSave.length, note };
}

const isLink = (media: string) => /^https?:\/\//.test(media);

/** Put back each earlier picture this run didn't give again, if its file is still kept. */
function keepEarlier(
  prev: SheetPhotos | undefined,
  known: Set<string>,
  now: {
    skus?: Record<string, SkuPhoto>;
    jobwork?: Record<string, JobPhoto>;
    parts?: Record<string, PartPhotos>;
    samples?: Record<string, SamplePhoto>;
    rows?: Record<string, Record<string, string>>;
  },
) {
  if (!prev) return;
  const kept = (url: string | undefined) => !!url && known.has(fileOf(url));
  const carry = <T extends { url: string }>(from: Record<string, T> | undefined, to: Record<string, T> | undefined) => {
    if (!from || !to) return;
    for (const [k, v] of Object.entries(from)) if (!to[k] && kept(v.url)) to[k] = v;
  };
  carry(prev.skus, now.skus);
  carry(prev.jobwork, now.jobwork);
  carry(prev.samples, now.samples);
  if (now.parts) for (const [k, v] of Object.entries(prev.parts ?? {})) if (!now.parts[k] && v.urls.some(kept)) now.parts[k] = v;
  if (now.rows) {
    for (const [k, t] of Object.entries(prev.rows ?? {})) {
      for (const [row, url] of Object.entries(t)) {
        if (!kept(url)) continue;
        const into = (now.rows[k] ??= {});
        into[row] ??= url;
      }
    }
  }
}

type WebView = { pictures: WebPicture[]; texts: Map<number, Map<number, string>> };

/** A tab's in-cell pictures, each with its row and column, from its web view. */
async function tabPictures(spreadsheetId: string, gid: string): Promise<WebView> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/htmlview/sheet?headers=true&gid=${encodeURIComponent(gid)}`;
  return cellPictures(new TextDecoder().decode(await fetchBytes(url, 90_000, { html: true })));
}

/** One in-cell picture: sheet row and column (0-based; col -1 when the column isn't known). */
export type WebPicture = { row: number; col: number; src: string };

const PICTURE_RE = /<img\b[^>]*\bsrc="(https:\/\/docs\.google\.com\/sheets-images-rt\/[^"]+)"/g;

/**
 * Every in-cell picture of a tab's web view, with the cell it is in. Columns are counted
 * cell by cell along each row (merged cells take their width, cells covered by a merge from
 * the row above are skipped, the frozen-pane divider is not a column). The text of the first
 * rows comes back too, so the caller can check these columns against the sheet's own header.
 */
export function cellPictures(html: string): WebView {
  const pictures: WebPicture[] = [];
  const texts = new Map<number, Map<number, string>>();
  /** Columns still covered by a merged cell from a row above: column → rows left. */
  const covered = new Map<number, number>();
  // The column letters over the cells (A, B, D… when C is hidden): the n-th cell of a row is
  // in the column of the n-th letter. Without them, cells are counted from A.
  const letters: number[] = [];
  const head = /<tr\b[^>]*>((?:(?!<\/tr>)[\s\S])*?column-headers-background[\s\S]*?)<\/tr>/.exec(html)?.[1] ?? "";
  for (const th of head.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)) {
    if (!/column-headers-background/.test(th[1])) continue;
    const letter = decodeXml(th[2].replace(/<[^>]+>/g, "")).trim().toUpperCase();
    const byLetter = /^[A-Z]{1,3}$/.test(letter) ? [...letter].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : NaN;
    const byId = Number(/\bid="\d+C(\d+)"/.exec(th[1])?.[1] ?? NaN);
    letters.push(Number.isFinite(byLetter) ? byLetter : Number.isFinite(byId) ? byId : letters.length ? letters[letters.length - 1] + 1 : 0);
  }
  const real = (n: number) => letters[n] ?? (letters.length ? letters[letters.length - 1] + n - letters.length + 1 : n);
  for (const m of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const rowM = /<th\b[^>]*\bid="\d+R(\d+)"/.exec(m[1]);
    if (!rowM) continue;
    const row = Number(rowM[1]);
    let col = 0;
    const skipCovered = () => {
      while ((covered.get(col) ?? 0) > 0) {
        covered.set(col, covered.get(col)! - 1);
        col++;
      }
    };
    for (const td of m[1].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/g)) {
      const attrs = td[1];
      if (/class="[^"]*freezebar/.test(attrs)) continue;
      skipCovered();
      const span = Number(/\bcolspan="(\d+)"/.exec(attrs)?.[1] ?? 1) || 1;
      const down = Number(/\browspan="(\d+)"/.exec(attrs)?.[1] ?? 1) || 1;
      if (down > 1) for (let k = 0; k < span; k++) covered.set(col + k, down - 1);
      for (const img of td[2].matchAll(PICTURE_RE)) pictures.push({ row, col: real(col), src: decodeXml(img[1]) });
      if (row < 20) {
        const text = decodeXml(td[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
        if (text) (texts.get(row) ?? texts.set(row, new Map()).get(row)!).set(real(col), text);
      }
      col += span;
    }
    skipCovered();
  }
  // A row with pictures whose cells couldn't be counted (no <td>) still gives them, column unknown.
  if (!pictures.length) for (const p of rowPictures(html)) pictures.push({ row: p[0], col: -1, src: p[1] });
  return { pictures, texts };
}

/** Whether the web view's columns line up with the sheet: most named header cells match. */
function columnsMatch(view: WebView, header: string[], hi: number) {
  const seen = view.texts.get(hi);
  if (!seen) return false;
  let named = 0;
  let same = 0;
  header.forEach((h, c) => {
    const want = norm(h);
    if (!want) return;
    named++;
    if (norm(seen.get(c)) === want) same++;
  });
  return named > 0 && same / named >= 0.8;
}

/** Sheet row (0-based, as in the CSV) -> first picture link on that row, from the tab's web view. */
function rowPictures(html: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const m of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = /<th\b[^>]*\bid="\d+R(\d+)"/.exec(m[1]);
    const img = /<img\b[^>]*\bsrc="(https:\/\/docs\.google\.com\/sheets-images-rt\/[^"]+)"/.exec(m[1]);
    if (row && img && !out.has(Number(row[1]))) out.set(Number(row[1]), decodeXml(img[1]));
  }
  return out;
}

async function eachLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

/**
 * Pictures in the sampling sheet's IMAGE columns, filed under each row's SKU.
 * Unless `full`, a SKU that already has a stored picture keeps it without downloading.
 */
async function syncSamplingSheet(group: SheetGroup, known: Set<string>, deadline: number, prev: SheetPhotos | undefined, full: boolean) {
  const samples: Record<string, SamplePhoto> = {};
  const wanted = new Map<string, string[]>(); // picture link -> SKU keys
  let pages = 0;
  let incomplete = false;

  for (const source of group.sources) {
    for (const tab of source.tabs) {
      const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(group.id)}/htmlview/sheet?headers=true&gid=${encodeURIComponent(tab.gid)}`;
      const html = new TextDecoder().decode(await fetchBytes(url, 60_000, { html: true }));
      pages++;
      const pics = rowPictures(html);
      if (!pics.size) continue;
      const rows = await tabRowsNow(group.id, tab.gid).catch(() => null);
      if (!rows) {
        incomplete = true;
        continue;
      }
      const hi = findHeader(rows, (h) => h.includes("SKU"));
      if (hi < 0) continue;
      const cSku = rows[hi].map(norm).indexOf("SKU");
      for (const [r, src] of pics) {
        if (r <= hi) continue;
        const sku = (rows[r]?.[cSku] ?? "").trim();
        if (!sku) continue;
        const key = skuKey(sku);
        if (samples[key]) continue;
        samples[key] = { url: "", sku, tab: tab.name.trim() };
        wanted.set(src, [...(wanted.get(src) ?? []), key]);
      }
    }
  }
  if (!pages) throw new Error("no tabs could be read");

  const toSave: [string, Uint8Array][] = [];
  const named = new Set<string>();
  let left = 0;
  await eachLimit([...wanted.keys()], 8, async (src) => {
    const keys = wanted.get(src)!;
    const old = keys.map((k) => prev?.samples?.[k]?.url).find((u) => u && known.has(fileOf(u)));
    const assign = (url: string) => keys.forEach((k) => (samples[k].url = url));
    if (old && !full) return assign(old);
    const bytes = Date.now() < deadline - 25_000 ? await fetchBytes(src, 30_000).catch(() => null) : null;
    if (!bytes) {
      if (old) assign(old); // keep the earlier picture
      else left++;
      return;
    }
    const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 16);
    let file = `${hash}.webp`;
    if (!known.has(file) && !named.has(file)) {
      const small = await webImage(bytes);
      if (small) toSave.push([file, small]);
      else toSave.push([(file = `${hash}.png`), bytes]);
      named.add(file);
    }
    assign(`/photos/${file}`);
  });
  await savePhotos(toSave);
  for (const [k, v] of Object.entries(samples)) if (!v.url) delete samples[k];
  if (incomplete || left) keepEarlier(prev, known, { samples });

  const note = incomplete
    ? "some tabs could not be read; earlier pictures kept, trying again within the hour"
    : !wanted.size
      ? "no pictures found next to a SKU"
      : left
        ? `${left} pictures left for the next run`
        : undefined;
  const fullAt = full && !left && !incomplete ? new Date().toISOString() : prev?.fullAt;
  return { skus: {}, jobwork: {}, samples, fullAt, partial: left > 0 || incomplete, saved: toSave.length, note };
}

let localLock = false;
async function takeLock() {
  if (!photosOnline()) {
    if (localLock) return false;
    localLock = true;
    return true;
  }
  return (await redis(["SET", LOCK_KEY, String(Date.now()), "NX", "EX", "300"])) === "OK";
}
async function releaseLock() {
  if (!photosOnline()) localLock = false;
  else await redis(["DEL", LOCK_KEY]).catch(() => undefined);
}

export type PhotoSyncReport = {
  busy?: boolean;
  fetched: { label: string; saved: number; skus: number; lines: number; samples: number; error?: string; note?: string }[];
  waiting: number;
  skus: number;
  lines: number;
  samples: number;
};

/**
 * Fetch photos for the sheets that are due (or all, with `all`). Online, it stops
 * starting new sheets after `budgetMs` so the request ends before Vercel's 5-minute
 * limit; the rest wait for the next run. Only one run at a time.
 */
export function runPhotoSync(db: DB, opts: { all?: boolean; budgetMs?: number } = {}): Promise<PhotoSyncReport> {
  // Its sheet readings can wait: pages being opened get Google's reads first.
  return inBackground(() => runPhotoSyncNow(db, opts));
}

async function runPhotoSyncNow(db: DB, opts: { all?: boolean; budgetMs?: number }): Promise<PhotoSyncReport> {
  const started = Date.now();
  const online = photosOnline();
  const budget = opts.budgetMs ?? (online ? 120_000 : Infinity);
  const deadline = online ? started + 280_000 : Infinity;
  const groups = photoSheets(db);

  if (!(await takeLock())) return { busy: true, fetched: [], waiting: 0, skus: 0, lines: 0, samples: 0 };
  try {
    const store = await readStore(true);
    const before = referencedFiles(store);
    const asked = await askedAt();
    const due = opts.all ? groups : dueSheets(groups, store, started, asked);
    const fetched: PhotoSyncReport["fetched"] = [];
    let n = 0;
    for (; n < due.length; n++) {
      if (Date.now() - started > budget) break;
      const g = due[n];
      const now = () => new Date().toISOString();
      try {
        const prev = store.sheets[g.id];
        const lastFull = time(prev?.fullAt);
        const full = !!opts.all || !lastFull || started - lastFull > FULL_MS || asked > lastFull;
        const r = await syncSheet(g, referencedFiles(store), deadline, prev, full);
        store.sheets[g.id] = {
          label: g.label,
          v: PHOTO_SYNC_VERSION,
          updatedAt: now(),
          triedAt: now(),
          note: r.note,
          partial: r.partial || undefined,
          skus: r.skus,
          jobwork: r.jobwork,
          samples: r.samples,
          parts: "parts" in r ? r.parts : undefined,
          rows: "rows" in r ? r.rows : undefined,
          fullAt: r.fullAt,
        };
        fetched.push({
          label: g.label,
          saved: r.saved,
          skus: Object.keys(r.skus).length,
          lines: Object.keys(r.jobwork).length,
          samples: Object.keys(r.samples).length,
          note: r.note,
        });
      } catch (e) {
        const prev = store.sheets[g.id];
        store.sheets[g.id] = { ...(prev ?? { skus: {}, jobwork: {} }), label: g.label, triedAt: now(), error: `could not download (${errText(e)})` };
        fetched.push({ label: g.label, saved: 0, skus: 0, lines: 0, samples: 0, error: store.sheets[g.id].error });
      }
      await writeStore(store); // keep progress even if this run is stopped later
    }

    // Forget sheets that were unlinked. The earlier single index goes once every linked sheet has been fetched.
    const linked = new Set(groups.map((g) => g.id));
    const allFetched = groups.every((g) => store.sheets[g.id]?.updatedAt);
    for (const id of Object.keys(store.sheets)) if (!linked.has(id) && (id !== LEGACY || allFetched)) delete store.sheets[id];
    await writeStore(store);
    const still = referencedFiles(store);
    await removePhotos([...before].filter((f) => !still.has(f)));

    const index = flatten(store, groups.map((g) => g.id));
    return {
      fetched,
      waiting: due.length - n,
      skus: Object.keys(index.skus).length,
      lines: Object.keys(index.jobwork).length,
      samples: Object.keys(index.samples).length,
    };
  } finally {
    await releaseLock();
  }
}
