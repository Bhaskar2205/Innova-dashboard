import "server-only";
import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { after } from "next/server";
import { strFromU8, unzipSync } from "fflate";
import { KEY_PREFIX, dataDir, getDb, redis, redisPipeline, storageMode } from "./db";
import { fetchTabRows } from "./sheets/fetch";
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

/** A sheet is fetched again after this long, or after an hour if it failed. */
const REFRESH_MS = 20 * 3600_000;
const RETRY_MS = 3600_000;

export type SkuPhoto = { url: string; sku: string; collection: string; product: string; dye: string; metal: string; tabs: string[] };
export type JobPhoto = { url: string; design: string; collection: string };
export type PhotoIndex = {
  updatedAt: string;
  skus: Record<string, SkuPhoto>;
  jobwork: Record<string, JobPhoto>;
};

/** What one spreadsheet gave. Kept per sheet so sheets can be fetched one at a time. */
type SheetPhotos = {
  label: string;
  updatedAt?: string;
  triedAt: string;
  error?: string;
  note?: string;
  skus: Record<string, SkuPhoto>;
  jobwork: Record<string, JobPhoto>;
};
type PhotoStore = { sheets: Record<string, SheetPhotos> };
/** The single index written before photos were kept per sheet. */
const LEGACY = "earlier-sync";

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
  return { sheets: { [LEGACY]: { label: "Earlier sync", updatedAt: old.updatedAt, triedAt: old.updatedAt, skus: old.skus ?? {}, jobwork: old.jobwork ?? {} } } };
}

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
  if (photosOnline()) {
    for (let i = 0; i < files.length; i += 200) await redis(["DEL", ...files.slice(i, i + 200).map(photoKey)]);
  } else {
    await Promise.all(files.map((f) => fs.rm(path.join(photoDir(), f), { force: true })));
  }
}

/** One photo's bytes, for the /photos/[file] route. */
export async function readPhoto(file: string): Promise<Uint8Array | null> {
  if (photosOnline()) {
    const v = await redis(["GET", photoKey(file)]);
    return typeof v === "string" && v ? new Uint8Array(Buffer.from(v, "base64")) : null;
  }
  try {
    return new Uint8Array(await fs.readFile(path.join(photoDir(), file)));
  } catch {
    return null;
  }
}

/* ---------- Which sheets, and which are due ---------- */

type SheetGroup = { id: string; label: string; sources: Source[] };

/** Linked spreadsheets that can hold photos. The sampling sheet's export is over 500 MB, too big to download. */
function photoSheets(db: DB): SheetGroup[] {
  const bySheet = new Map<string, Source[]>();
  for (const s of db.sources) {
    if (s.kind === "sampling" || !s.tabs.length) continue;
    bySheet.set(s.spreadsheetId, [...(bySheet.get(s.spreadsheetId) ?? []), s]);
  }
  return [...bySheet].map(([id, sources]) => ({ id, label: sources[0].label, sources }));
}

function dueSheets(groups: SheetGroup[], store: PhotoStore, now: number, askedAt: number) {
  return groups
    .filter((g) => {
      const p = store.sheets[g.id];
      if (!p) return true;
      const tried = time(p.triedAt);
      return tried < askedAt || now - tried > (p.error ? RETRY_MS : REFRESH_MS);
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
  const index: PhotoIndex = { updatedAt: "", skus: {}, jobwork: {} };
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
  }
  return index;
}

/**
 * All photos, merged across sheets. Online, also starts a background fetch when a
 * linked sheet is due, so photos appear (and stay current) without anyone syncing.
 */
export async function readPhotoIndex(): Promise<PhotoIndex | null> {
  const db = await getDb();
  const store = await readStore();
  const groups = photoSheets(db);
  if (photosOnline() && dueSheets(groups, store, Date.now(), await askedAt()).length) {
    after(() => runPhotoSync(db).catch((e) => console.error("Photo sync failed:", e)));
  }
  const index = flatten(store, groups.map((g) => g.id));
  return index.updatedAt ? index : null;
}

/** Just the lookups the tables need: SKU -> url, Sr -> url. */
export async function photoMaps() {
  const idx = await readPhotoIndex();
  return {
    skus: Object.fromEntries(Object.entries(idx?.skus ?? {}).map(([k, v]) => [k, v.url])),
    jobwork: Object.fromEntries(Object.entries(idx?.jobwork ?? {}).map(([k, v]) => [k, v.url])),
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
  /** Not fetched on its own yet, but covered by the earlier all-sheets sync of this date. */
  earlierSync?: string;
};

/** Per linked sheet: when its photos were last fetched and how many it gave. Keyed by spreadsheet id. */
export async function photoStatus(db: DB): Promise<Record<string, SheetPhotoStatus>> {
  const store = await readStore();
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
          earlierSync: p ? undefined : earlier,
        },
      ];
    }),
  );
}

/* ---------- Fetching ---------- */

type Anchor = { row: number; col: number; media: string };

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
    const anchors: Anchor[] = [];
    for (const a of attr(drawing, /<xdr:(oneCellAnchor|twoCellAnchor)\b[\s\S]*?<\/xdr:\1>/g)) {
      const block = a[0];
      const from = /<xdr:from>\s*<xdr:col>(\d+)<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/.exec(block);
      const embed = /r:embed="([^"]+)"/.exec(block);
      if (!from || !embed || !drawingRels[embed[1]]) continue;
      anchors.push({ col: Number(from[1]), row: Number(from[2]), media: drawingRels[embed[1]] });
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
async function fetchBytes(url: string, timeoutMs: number): Promise<Uint8Array> {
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
    const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
    if (!res.ok || (res.headers.get("content-type") ?? "").includes("text/html")) throw new Error(`HTTP ${res.status}`);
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
async function webImage(bytes: Uint8Array): Promise<Uint8Array | null> {
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    const out = await sharp(bytes).rotate().resize({ width: 1000, height: 1000, fit: "inside", withoutEnlargement: true }).webp({ quality: 90, smartSubsample: true }).toBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

function findHeader(rows: string[][], want: (h: string[]) => boolean) {
  return rows.findIndex((r, i) => i < 15 && want(r.map(norm)));
}

/** Download one spreadsheet and file the picture in each row's IMAGE column. Throws if it can't be downloaded. */
async function syncSheet(group: SheetGroup, known: Set<string>, deadline: number) {
  const skus: Record<string, SkuPhoto> = {};
  const jobwork: Record<string, JobPhoto> = {};
  const buf = await downloadXlsx(group.id, deadline);

  const xml = unzipSync(buf, { filter: (f) => f.name.endsWith(".xml") || f.name.endsWith(".rels") });
  const anchorsBySheet = readAnchors(xml);
  let matched = 0;

  // media path -> where it goes
  type Want = { kind: "sku"; key: string } | { kind: "job"; key: string; design: string; collection: string };
  const wanted = new Map<string, Want[]>();
  const want = (media: string, item: Want) => wanted.set(media, [...(wanted.get(media) ?? []), item]);

  for (const source of group.sources) {
    for (const tab of source.tabs) {
      const anchors = anchorsBySheet.get(tab.name) ?? [...anchorsBySheet.entries()].find(([n]) => n.trim() === tab.name.trim())?.[1];
      if (!anchors?.length) continue;
      const rows = await fetchTabRows(group.id, tab.gid).catch(() => null);
      if (!rows) continue;

      if (source.kind === "jobwork") {
        const hi = findHeader(rows, (h) => h.includes("COLLECTION") && h.includes("RATE"));
        if (hi < 0) continue;
        const H = rows[hi].map(norm);
        const imageCol = H.findIndex((h) => h === "IMAGE");
        const cColl = H.indexOf("COLLECTION");
        const cDesign = H.indexOf("DYE NO");
        for (const a of anchors) {
          if (a.row <= hi || (imageCol >= 0 && a.col !== imageCol)) continue;
          const r = rows[a.row];
          const sr = (r?.[0] ?? "").trim();
          if (!sr) continue;
          matched++;
          if (jobwork[sr]) continue;
          want(a.media, { kind: "job", key: sr, design: (r[cDesign] ?? "").trim(), collection: (r[cColl] ?? "").trim() });
          jobwork[sr] = { url: "", design: "", collection: "" };
        }
      } else {
        const hi = findHeader(rows, (h) => h.includes("ORDER") && h.some((x) => x.includes("DYE")));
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
        for (const a of anchors) {
          if (a.row <= hi || (imageCol >= 0 && a.col !== imageCol)) continue;
          const r = rows[a.row];
          if (!r) continue;
          const sku = cell(r, c.sku) || cell(r, c.innov);
          if (!sku) continue;
          const key = skuKey(sku);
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

  const toSave: [string, Uint8Array][] = [];
  if (wanted.size) {
    const media = unzipSync(buf, { filter: (f) => wanted.has(f.name) });
    const named = new Set<string>();
    for (const [mediaPath, items] of wanted) {
      const bytes = media[mediaPath];
      if (!bytes) continue;
      const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 16);
      let file = `${hash}.webp`;
      if (!known.has(file) && !named.has(file)) {
        const small = await webImage(bytes);
        if (small) {
          toSave.push([file, small]);
        } else {
          const ext = (path.posix.extname(mediaPath).slice(1) || "png").toLowerCase();
          file = `${hash}.${ext === "jpeg" ? "jpg" : ext}`;
          if (!known.has(file) && !named.has(file)) toSave.push([file, bytes]);
        }
        named.add(file);
      }
      const url = `/photos/${file}`;
      for (const it of items) {
        if (it.kind === "sku") skus[it.key].url = url;
        else jobwork[it.key] = { url, design: it.design, collection: it.collection };
      }
    }
  }
  await savePhotos(toSave);

  // Drop placeholders that never got a picture.
  for (const [k, v] of Object.entries(skus)) if (!v.url) delete skus[k];
  for (const [k, v] of Object.entries(jobwork)) if (!v.url) delete jobwork[k];

  const note = !wanted.size && !matched ? "no pictures found in the IMAGE column of the picked tabs" : undefined;
  return { skus, jobwork, saved: toSave.length, note };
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
  fetched: { label: string; saved: number; skus: number; lines: number; error?: string; note?: string }[];
  waiting: number;
  skus: number;
  lines: number;
};

/**
 * Fetch photos for the sheets that are due (or all, with `all`). Online, it stops
 * starting new sheets after `budgetMs` so the request ends before Vercel's 5-minute
 * limit; the rest wait for the next run. Only one run at a time.
 */
export async function runPhotoSync(db: DB, opts: { all?: boolean; budgetMs?: number } = {}): Promise<PhotoSyncReport> {
  const started = Date.now();
  const online = photosOnline();
  const budget = opts.budgetMs ?? (online ? 120_000 : Infinity);
  const deadline = online ? started + 280_000 : Infinity;
  const groups = photoSheets(db);

  if (!(await takeLock())) return { busy: true, fetched: [], waiting: 0, skus: 0, lines: 0 };
  try {
    const store = await readStore(true);
    const before = referencedFiles(store);
    const due = opts.all ? groups : dueSheets(groups, store, started, await askedAt());
    const fetched: PhotoSyncReport["fetched"] = [];
    let n = 0;
    for (; n < due.length; n++) {
      if (Date.now() - started > budget) break;
      const g = due[n];
      const now = () => new Date().toISOString();
      try {
        const r = await syncSheet(g, referencedFiles(store), deadline);
        store.sheets[g.id] = { label: g.label, updatedAt: now(), triedAt: now(), note: r.note, skus: r.skus, jobwork: r.jobwork };
        fetched.push({ label: g.label, saved: r.saved, skus: Object.keys(r.skus).length, lines: Object.keys(r.jobwork).length, note: r.note });
      } catch (e) {
        const prev = store.sheets[g.id];
        store.sheets[g.id] = { ...(prev ?? { skus: {}, jobwork: {} }), label: g.label, triedAt: now(), error: `could not download (${errText(e)})` };
        fetched.push({ label: g.label, saved: 0, skus: 0, lines: 0, error: store.sheets[g.id].error });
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
    return { fetched, waiting: due.length - n, skus: Object.keys(index.skus).length, lines: Object.keys(index.jobwork).length };
  } finally {
    await releaseLock();
  }
}
