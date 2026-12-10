import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { photosOnline, runPhotoSync } from "@/lib/photos";

/**
 * Fetches product photos from the linked sheets into the online database.
 *
 * Vercel Cron calls it once a day (see vercel.json). It is open without signing in
 * so the cron can reach it, which is safe: it only fetches sheets that are due
 * (not fetched in the last 20 hours), one run at a time, and it answers with
 * counts only, never sheet contents.
 */
export async function GET() {
  await connection();
  if (!photosOnline()) return Response.json({ error: "Photos are fetched here only when the online database is connected." }, { status: 503 });
  const r = await runPhotoSync(await getDb());
  return Response.json(
    { busy: !!r.busy, fetched: r.fetched, waiting: r.waiting, skus: r.skus, lines: r.lines, samples: r.samples },
    { headers: { "Cache-Control": "no-store" } },
  );
}
