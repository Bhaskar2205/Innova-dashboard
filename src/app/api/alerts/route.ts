import { connection } from "next/server";
import { CALL_TIME, istClock, runAlerts } from "@/lib/alerts";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/format";

/**
 * The morning check of SKUs nearing their limit or late (lib/alerts). Vercel Cron calls it
 * once a day at 8:30 India time (vercel.json; on Vercel's free plan it may run up to an
 * hour later, so between 8:30 and 9:30), and the calls are booked with Bolna for 10:00.
 *
 * It is open without signing in so the cron can reach it, which is safe: it runs at most
 * once a day and answers with counts only. With CRON_SECRET set, only Vercel's cron can
 * run it; without it, it only runs between 8:30 and 10:00, when the cron would, so nobody
 * can set off calls at another hour.
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Not allowed." }, { status: 401 });
  } else {
    const now = istClock();
    if (now < "08:30" || now >= CALL_TIME) return Response.json({ error: "The morning check runs between 8:30 and 10:00." }, { status: 403 });
  }
  const db = await getDb();
  if (db.alerts?.lastRun === todayIso()) return Response.json({ skipped: "Already ran today." }, { headers: { "Cache-Control": "no-store" } });
  const r = await runAlerts(db, "morning check");
  return Response.json({ calls: r.calls, tasks: r.tasks, problems: r.problems.length }, { headers: { "Cache-Control": "no-store" } });
}
