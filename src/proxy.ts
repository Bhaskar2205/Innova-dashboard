import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, isSignedIn } from "./lib/auth";

/** With a password set (and always online), every page needs signing in first. */
export async function proxy(request: NextRequest) {
  if (await isSignedIn(request.cookies.get(AUTH_COOKIE)?.value)) return NextResponse.next();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse("Please sign in again.", { status: 401 });
  }
  const url = new URL("/login", request.url);
  const from = request.nextUrl.pathname + request.nextUrl.search;
  if (from !== "/") url.searchParams.set("from", from);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!login|api/photo-sync|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
