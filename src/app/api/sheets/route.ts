import { cookies } from "next/headers";
import { after, connection } from "next/server";
import { currentClient, currentStaff } from "@/lib/accounts";
import { ownerSignedIn } from "@/lib/admins";
import { AUTH_COOKIE } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { FRESH_MS } from "@/lib/sheets/copies";
import { checkShown, warmSheets } from "@/lib/sheets/fetch";

/**
 * An open page asks here whether the sheet copies it shows are still right
 * (components/sheet-watch). Only for people who are signed in. It answers yes or no,
 * never with sheet contents, and only checks sheets that are linked.
 */
export async function POST(request: Request) {
  await connection();
  const owner = await ownerSignedIn((await cookies()).get(AUTH_COOKIE)?.value);
  if (!owner && !(await currentStaff()) && !(await currentClient())) return Response.json({ error: "Please sign in." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { items?: unknown; first?: unknown; every?: unknown } | null;
  const items = (Array.isArray(body?.items) ? body.items : [])
    .filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string")
    .slice(0, 100);
  const db = await getDb();
  // An open page checking again (every): a copy read from Google within that time is new enough.
  const every = typeof body?.every === "number" && Number.isFinite(body.every) ? Math.min(Math.max(body.every, FRESH_MS), 3600_000) : undefined;
  const { changed, problems } = await checkShown(db, items, every);
  // Someone just waited for a tab that had no copy: read the others now, so nobody waits for those.
  if (body?.first) after(() => warmSheets(db).catch((e) => console.error("Reading sheets:", e)));
  // The reason can name a sheet or the Google account, so it is for the owner only.
  const problem = problems.length ? (owner ? problems[0] : "") : undefined;
  return Response.json({ changed, problem }, { headers: { "Cache-Control": "no-store" } });
}
