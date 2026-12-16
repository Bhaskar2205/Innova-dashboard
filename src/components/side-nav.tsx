import { accessStamp } from "@/lib/access-stamp";
import { passwordEnabled } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { lockedPath, sheetWhat, staffPages, waitingRequests } from "@/lib/staff-access";
import { viewer } from "@/lib/viewer";
import type { StaffMember, StaffArea, Source } from "@/lib/types";
import { AccessWatch } from "./access-watch";
import { Nav } from "./nav";

/** The linked sheets as menu links; for staff, the ones they don't have lead to their lock. */
const sheetLinks = (sources: Source[], s?: StaffMember) =>
  sources.map((x) => (!s || s.sheets?.[x.id] ? { href: `/sheets/${x.id}`, label: x.label } : { href: lockedPath(sheetWhat(x.id)), label: x.label, locked: true }));

/** A staff member's menu: their home, then every tab and sheet, locked until the owner opens it. */
export function StaffNav({ me, areas, sources }: { me: StaffMember; areas: StaffArea[]; sources: Source[] }) {
  return (
    <>
      <AccessWatch access={accessStamp(me, sources)} />
      <Nav signOut staff={{ name: me.name, hrefs: staffPages(areas).map((a) => a.href) }} sheets={sheetLinks(sources, me)} />
    </>
  );
}

/** The dashboard's menu for whoever is signed in: everything for the owner, their tabs and locks for staff. */
export async function SideNav() {
  const v = await viewer();
  const db = v ? await getDb() : null;
  const sources = db?.sources ?? [];
  if (v?.role === "staff") return <StaffNav me={v.me} areas={v.areas} sources={sources} />;
  return <Nav signOut={passwordEnabled()} sheets={sheetLinks(sources)} waiting={db ? waitingRequests(db).length : 0} admin={v?.role === "owner" ? { name: v.name } : undefined} />;
}
