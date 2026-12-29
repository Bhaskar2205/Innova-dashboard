import { readPhoto } from "@/lib/photos";
import { imageKeyOk } from "@/lib/sheet-images";

/**
 * A photo put into a sheet cell from the dashboard (lib/sheet-images), for Google to show
 * with =IMAGE(). Open without signing in, but only with the key made for that photo.
 */
export async function GET(_request: Request, ctx: RouteContext<"/sheet-images/[key]/[file]">) {
  const { key, file } = await ctx.params;
  if (!/^[a-f0-9]{16}\.webp$/.test(file) || !/^[A-Za-z0-9_-]{22}$/.test(key) || !(await imageKeyOk(file, key))) {
    return new Response("Not found", { status: 404 });
  }
  const photo = await readPhoto(file).catch(() => null);
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(photo.bytes), {
    headers: { "Content-Type": photo.type, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
