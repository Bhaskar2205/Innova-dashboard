import "server-only";
import { createHash } from "crypto";
import { staffAreas } from "./staff-access";
import type { Source, StaffMember } from "./types";

/** A short code for what a staff member may open. It changes when the owner changes their tabs, their sheets or their login. */
export function accessStamp(me: StaffMember, sources: Source[]) {
  const what = [me.id, me.v, [...staffAreas(me)].sort(), Object.entries(me.sheets ?? {}).sort(([a], [b]) => a.localeCompare(b)), sources.map((s) => s.id)];
  return createHash("sha256").update(JSON.stringify(what)).digest("hex").slice(0, 12);
}
