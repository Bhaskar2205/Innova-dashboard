import { promises as fs } from "fs";
import path from "path";
import { PHOTO_DIR } from "@/lib/photos";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

/** Serves synced product photos from data/photos (files are named by content hash, so they never change). */
export async function GET(_req: Request, ctx: RouteContext<"/photos/[file]">) {
  const { file } = await ctx.params;
  const m = /^([a-f0-9]{16})\.(png|jpe?g|gif|webp)$/.exec(file);
  if (!m) return new Response("Not found", { status: 404 });
  try {
    const bytes = await fs.readFile(path.join(PHOTO_DIR, file));
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": TYPES[m[2]], "Cache-Control": "public, max-age=31536000, immutable" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
