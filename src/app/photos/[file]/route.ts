import { cookies } from "next/headers";
import { currentClient, currentStaff, STAFF_COOKIE, CLIENT_COOKIE } from "@/lib/accounts";
import { ownerSignedIn } from "@/lib/admins";
import { ADMIN_TOKEN, AUTH_COOKIE, isSignedIn } from "@/lib/auth";
import { readPhoto } from "@/lib/photos";
import { PHOTO_SIZES } from "@/lib/photo-url";

/**
 * A page can show 50 photos at once. Checking an admin, staff or client sign-in reads
 * the database, so one that was right is trusted for a minute, for photos only.
 */
const checked = new Map<string, number>();
const TRUST_MS = 60_000;

async function maySeePhotos() {
  const jar = await cookies();
  const owner = jar.get(AUTH_COOKIE)?.value;
  // The main sign-in is checked without the database.
  if (!owner?.startsWith(ADMIN_TOKEN) && (await isSignedIn(owner))) return true;
  const pass = `${owner?.startsWith(ADMIN_TOKEN) ? owner : ""}|${jar.get(STAFF_COOKIE)?.value ?? ""}|${jar.get(CLIENT_COOKIE)?.value ?? ""}`;
  if (pass === "||") return false;
  if ((checked.get(pass) ?? 0) > Date.now()) return true;
  if (!(await ownerSignedIn(owner)) && !(await currentStaff()) && !(await currentClient())) return false;
  if (checked.size > 500) checked.clear();
  checked.set(pass, Date.now() + TRUST_MS);
  return true;
}

/**
 * Serves product photos from data/photos, or from the database online. Files are
 * named by content hash, so they never change and browsers can keep them.
 * ?s=160 or ?s=480 gives a small version. Open to the owner, signed-in staff and
 * signed-in clients.
 */
export async function GET(request: Request, ctx: RouteContext<"/photos/[file]">) {
  const { file } = await ctx.params;
  if (!/^[a-f0-9]{16}\.(png|jpe?g|gif|webp)$/.test(file)) return new Response("Not found", { status: 404 });
  if (!(await maySeePhotos())) return new Response("Please sign in.", { status: 401 });
  const asked = new URL(request.url).searchParams.get("s");
  const photo = await readPhoto(file, PHOTO_SIZES.find((s) => String(s) === asked)).catch(() => null);
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(photo.bytes), {
    headers: { "Content-Type": photo.type, "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
