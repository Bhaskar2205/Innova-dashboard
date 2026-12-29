import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, isSignedIn } from "./lib/auth";
import { clientDomain, hostOnly, staffDomain } from "./lib/portals";
import { isSheetPath, STAFF_COOKIE_NAME, staffPageArea } from "./lib/staff-access";

/**
 * Decides which dashboard a request belongs to.
 *
 * - On the staff portal's own address (STAFF_DOMAIN), everything goes to /staff.
 * - On the client portal's own address (CLIENT_DOMAIN), everything goes to /portal.
 * - /staff and /portal check their own sign-in (name + PIN, login ID + password).
 * - Every other page is the owner's dashboard and needs the owner's password. Pages the
 *   owner can give to staff (Sampling, Orders …) also open for a signed-in staff member;
 *   the page itself then checks they were given it (lib/viewer requirePage).
 * - /photos, /api/sheets and /api/access check sign-in themselves, because staff and
 *   clients use them too.
 */
const portalPrefix = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** The same address the visitor used (portal domain included), at another path. */
function onSameHost(request: NextRequest, path: string) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  return host ? new URL(path, `${proto}://${host}`) : new URL(path, request.url);
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const host = hostOnly(request.headers.get("host") ?? "");
  // /sheet-images: photos put into sheet cells, for Google to load (each link checks its own key).
  const shared = path.startsWith("/photos/") || path.startsWith("/sheet-images/") || path === "/api/sheets" || path === "/api/access";
  const staffPage = (!!staffPageArea(path) || isSheetPath(path)) && request.cookies.has(STAFF_COOKIE_NAME);

  for (const [domain, prefix] of [
    [staffDomain(), "/staff"],
    [clientDomain(), "/portal"],
  ] as const) {
    if (!domain || host !== domain) continue;
    if (portalPrefix(path, prefix) || shared || (prefix === "/staff" && staffPage)) return NextResponse.next();
    return NextResponse.redirect(onSameHost(request, prefix));
  }

  if (portalPrefix(path, "/staff") || portalPrefix(path, "/portal") || shared || path === "/login") return NextResponse.next();

  if (await isSignedIn(request.cookies.get(AUTH_COOKIE)?.value)) return NextResponse.next();
  if (staffPage) return NextResponse.next();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse("Please sign in again.", { status: 401 });
  }
  const url = new URL("/login", request.url);
  const from = request.nextUrl.pathname + request.nextUrl.search;
  if (from !== "/") url.searchParams.set("from", from);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api/photo-sync|api/alerts|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
