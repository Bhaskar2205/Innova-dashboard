import { connection } from "next/server";
import { bolnaReady, runAlerts } from "@/lib/alerts";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/format";

/**
 * The morning check of due and late SKUs (lib/alerts). Vercel Cron calls it once a day
 * (see vercel.json). It is open without signing in so the cron can reach it, which is
 * safe: with CRON_SECRET set only Vercel's cron can run it, it runs at most once a day,
 * and it answers with counts only.
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (!secret && bolnaReady()) return Response.json({ error: "Add CRON_SECRET in Vercel before the morning check can place calls." }, { status: 503 });
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Not allowed." }, { status: 401 });
  const db = await getDb();
  if (db.alerts?.lastRun === todayIso()) return Response.json({ skipped: "Already ran today." }, { headers: { "Cache-Control": "no-store" } });
  const r = await runAlerts(db, "morning check");
  return Response.json({ calls: r.calls, tasks: r.tasks, problems: r.problems.length }, { headers: { "Cache-Control": "no-store" } });
}
