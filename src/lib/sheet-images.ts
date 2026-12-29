import "server-only";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { headers } from "next/headers";
import { sessionKey } from "./accounts";
import { getDb } from "./db";
import { savePhotos, webImage } from "./photos";

/**
 * Photos put into a sheet cell from the dashboard. Google's API can't place a picture in a
 * cell, so the cell gets =IMAGE("link"), and Google shows the picture from that link. The
 * link must open without signing in, so each one carries its own key (made with the
 * dashboard's secret): only photos put into sheets this way open there, nothing else.
 *
 * They are kept with the product photos, under names of their own, so the daily photo
 * fetch never removes them.
 */

const MAX_BYTES = 8 * 1024 * 1024;

/** Keep an uploaded picture (shrunk to web size); its file name. */
export async function storeSheetImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't a picture.");
  if (file.size > MAX_BYTES) throw new Error("That picture is too big (over 8 MB).");
  const raw = new Uint8Array(await file.arrayBuffer());
  const small = await webImage(raw, 1400, 88);
  if (!small) throw new Error("That picture couldn't be read. Try a JPG or PNG.");
  // Named apart from the fetched photos (whose names are their content's hash).
  const name = `${createHash("sha1").update("sheet-image:").update(small).digest("hex").slice(0, 16)}.webp`;
  await savePhotos([[name, small]]);
  return name;
}

export async function imageKey(file: string) {
  return createHmac("sha256", await sessionKey(await getDb()))
    .update(`sheet-image:${file}`)
    .digest("base64url")
    .slice(0, 22);
}

export async function imageKeyOk(file: string, key: string) {
  const want = Buffer.from(await imageKey(file));
  const got = Buffer.from(key);
  return want.length === got.length && timingSafeEqual(want, got);
}

/**
 * The address Google loads the picture from: the site's own public address (on Vercel its
 * production domain), never this computer's, which Google can't reach.
 */
export async function publicImageUrl(file: string): Promise<string> {
  const h = await headers();
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const host = prod || h.get("x-forwarded-host") || h.get("host") || "";
  if (!host || /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(host)) {
    throw new Error("Photos can be put into sheets from the live site only: Google can't load pictures from this computer.");
  }
  return `https://${host}/sheet-images/${await imageKey(file)}/${file}`;
}
