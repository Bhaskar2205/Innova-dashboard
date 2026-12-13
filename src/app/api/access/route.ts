import { connection } from "next/server";
import { currentStaff } from "@/lib/accounts";
import { accessStamp } from "@/lib/access-stamp";

/** The signed-in staff member's access, as a short code that changes when the owner changes it. Empty when signed out. */
export async function GET() {
  await connection();
  const s = await currentStaff();
  return Response.json({ access: s ? accessStamp(s.me, s.db.sources) : "" }, { headers: { "Cache-Control": "no-store" } });
}
