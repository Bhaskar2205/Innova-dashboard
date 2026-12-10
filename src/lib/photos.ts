import "server-only";
import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { strFromU8, unzipSync } from "fflate";
import { dataDir } from "./db";
import { fetchTabRows } from "./sheets/fetch";
import type { DB, Source } from "./types";

/**
 * Product photos.
 *
 * Google does not put pictures pasted into cells in its CSV export, but its Excel
 * export keeps every picture anchored to its cell. Sync downloads each linked sheet
 * as .xlsx, takes the picture in each row's IMAGE column and files it under that
 * row's SKU (batch tabs) or Sr number (job-work tab). Pictures are stored once,
 * named by a hash of their bytes, in data/photos/.
 */

export const photoDir = () => path.join(dataDir(), "photos");
const indexFile = () => path.join(dataDir(), "photos.json");

/** Online (Vercel) there is no lasting disk for 80 MB of pictures, so sync runs on the office computer. */
export const photoSyncAvailable = () => !process.env.VERCEL;

export type SkuPhoto = { url: string; sku: string; collection: string; product: string; dye: string; metal: string; tabs: string[] };
export type PhotoIndex = {
  updatedAt: string;
  skus: Record<string, SkuPhoto>;
  jobwork: Record<string, { url: string; design: string; collection: string }>;
};

export const skuKey = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();
const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();

export async function readPhotoIndex(): Promise<PhotoIndex | null> {
  try {
    return JSON.parse(await fs.readFile(indexFile(), "utf8")) as PhotoIndex;
  } catch {
    return null;
  }
}

/** Just the lookups the tables need: SKU -> url, Sr -> url. */
export async function photoMaps() {
  const idx = await readPhotoIndex();
  return {
    skus: Object.fromEntries(Object.entries(idx?.skus ?? {}).map(([k, v]) => [k, v.url])),
    jobwork: Object.fromEntries(Object.entries(idx?.jobwork ?? {}).map(([k, v]) => [k, v.url])),
  };
}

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

/** Google builds the .xlsx on request (100+ MB with photos), so allow time and retry. */
async function downloadXlsx(spreadsheetId: string): Promise<Uint8Array> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=xlsx`;
  let last: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(240_000) });
      if (!res.ok || (res.headers.get("content-type") ?? "").includes("text/html")) throw new Error(`HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw last;
}

function findHeader(rows: string[][], want: (h: string[]) => boolean) {
  return rows.findIndex((r, i) => i < 15 && want(r.map(norm)));
}

export async function syncPhotos(db: DB): Promise<{ photos: number; skus: number; lines: number; notes: string[] }> {
  await fs.mkdir(photoDir(), { recursive: true });
  const index: PhotoIndex = { updatedAt: new Date().toISOString(), skus: {}, jobwork: {} };
  const notes: string[] = [];
  const written = new Set<string>();

  const bySheet = new Map<string, Source[]>();
  // The sampling sheet's Excel export is over 500 MB, too big to download for pictures.
  for (const s of db.sources.filter((x) => x.kind !== "sampling")) bySheet.set(s.spreadsheetId, [...(bySheet.get(s.spreadsheetId) ?? []), s]);

  for (const [spreadsheetId, sources] of bySheet) {
    const label = sources[0].label;
    let buf: Uint8Array;
    try {
      buf = await downloadXlsx(spreadsheetId);
    } catch (e) {
      notes.push(`${label}: could not download (${errText(e)}). Try Sync again.`);
      continue;
    }

    const xml = unzipSync(buf, { filter: (f) => f.name.endsWith(".xml") || f.name.endsWith(".rels") });
    const anchorsBySheet = readAnchors(xml);
    let matched = 0;

    // media path -> where it goes
    type Want = { kind: "sku"; key: string } | { kind: "job"; key: string; design: string; collection: string };
    const wanted = new Map<string, Want[]>();
    const want = (media: string, item: Want) => wanted.set(media, [...(wanted.get(media) ?? []), item]);

    for (const source of sources) {
      for (const tab of source.tabs) {
        const anchors = anchorsBySheet.get(tab.name) ?? [...anchorsBySheet.entries()].find(([n]) => n.trim() === tab.name.trim())?.[1];
        if (!anchors?.length) continue;
        const rows = await fetchTabRows(spreadsheetId, tab.gid).catch(() => null);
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
            if (index.jobwork[sr]) continue;
            want(a.media, { kind: "job", key: sr, design: (r[cDesign] ?? "").trim(), collection: (r[cColl] ?? "").trim() });
            index.jobwork[sr] = { url: "", design: "", collection: "" };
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
            const existing = index.skus[key];
            if (existing) {
              if (!existing.tabs.includes(tab.name.trim())) existing.tabs.push(tab.name.trim());
              if (metal === "BRASS") existing.metal = "BRASS";
              continue;
            }
            const meta = { sku, collection: cell(r, c.coll), product: cell(r, c.product), dye: cell(r, c.dye), metal };
            index.skus[key] = { url: "", ...meta, tabs: [tab.name.trim()] };
            want(a.media, { kind: "sku", key });
          }
        }
      }
    }

    if (!wanted.size) {
      if (!matched) notes.push(`${label}: no pictures found in the IMAGE column of the picked tabs.`);
      continue;
    }

    const media = unzipSync(buf, { filter: (f) => wanted.has(f.name) });
    for (const [mediaPath, items] of wanted) {
      const bytes = media[mediaPath];
      if (!bytes) continue;
      const ext = (path.posix.extname(mediaPath).slice(1) || "png").toLowerCase();
      const file = `${createHash("sha1").update(bytes).digest("hex").slice(0, 16)}.${ext === "jpeg" ? "jpg" : ext}`;
      if (!written.has(file)) {
        await fs.writeFile(path.join(photoDir(), file), bytes);
        written.add(file);
      }
      const url = `/photos/${file}`;
      for (const it of items) {
        if (it.kind === "sku") index.skus[it.key].url = url;
        else index.jobwork[it.key] = { url, design: it.design, collection: it.collection };
      }
    }
  }

  // Drop placeholders that never got a picture.
  for (const [k, v] of Object.entries(index.skus)) if (!v.url) delete index.skus[k];
  for (const [k, v] of Object.entries(index.jobwork)) if (!v.url) delete index.jobwork[k];

  await fs.writeFile(indexFile(), JSON.stringify(index), "utf8");
  return { photos: written.size, skus: Object.keys(index.skus).length, lines: Object.keys(index.jobwork).length, notes };
}
