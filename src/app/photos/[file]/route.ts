import { cookies } from "next/headers";
import { currentClient, currentStaff } from "@/lib/accounts";
import { AUTH_COOKIE, isSignedIn } from "@/lib/auth";
import { readPhoto } from "@/lib/photos";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

/**
 * Serves product photos from data/photos, or from the database online. Files are
 * named by content hash, so they never change and browsers can keep them.
 * Open to the owner, signed-in staff and signed-in clients.
 */
export async function GET(_req: Request, ctx: RouteContext<"/photos/[file]">) {
  const { file } = await ctx.params;
  const m = /^([a-f0-9]{16})\.(png|jpe?g|gif|webp)$/.exec(file);
  if (!m) return new Response("Not found", { status: 404 });
  const owner = await isSignedIn((await cookies()).get(AUTH_COOKIE)?.value);
  if (!owner && !(await currentStaff()) && !(await currentClient())) return new Response("Please sign in.", { status: 401 });
  const bytes = await readPhoto(file).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": TYPES[m[2]], "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
