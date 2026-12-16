import Link from "next/link";
import { getDb } from "@/lib/db";
import { sheetChoices } from "@/lib/sheet-data";
import { sheetAccessLabel, staffAreas, staffPages, waitingRequests } from "@/lib/staff-access";
import { STAFF_AREAS } from "@/lib/types";
import { Card, Empty, PageHeader, Tabs } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { MenuPreview, SheetLevels, TabSwitches } from "@/components/access-control";
import { LiveSheets } from "@/components/live-sheets";
import { answerAccessRequest } from "@/app/actions";
import { requireOwner } from "@/lib/viewer";

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** Staff access (owner only): pick a person, then choose their dashboard tabs and their Google Sheets. */
export default async function AccessPage({ searchParams }: PageProps<"/access">) {
  await requireOwner();
  const sp = await searchParams;
  const db = await getDb();
  const people = db.staff.filter((s) => s.active);
  const person = people.find((s) => s.id === sp.who) ?? people[0];
  const onSheets = sp.show === "sheets";
  const header = (
    <PageHeader
      eyebrow="Portals"
      title="Staff access"
      subtitle="Choose what each staff member can see. Pick a person, then switch their dashboard tabs on or off, and choose their Google Sheets. Everything else is locked for them. Changes save by themselves and work from their next tap."
      actions={
        <Link className="btn" href="/team">
          Staff logins &amp; PINs
        </Link>
      }
    />
  );
  if (!person) {
    return (
      <>
        {header}
        <Empty>
          No staff have a login yet. Add one on{" "}
          <Link className="font-medium text-accent underline" href="/team">
            Staff &amp; entries
          </Link>
          , then choose here what they can see.
        </Empty>
      </>
    );
  }

  const areas = staffAreas(person);
  const access = Object.fromEntries(Object.entries(person.sheets ?? {}).filter(([id]) => db.sources.some((s) => s.id === id)));
  const waiting = waitingRequests(db);
  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
  const link = (id: string, sheets: boolean) => `/access?who=${encodeURIComponent(id)}${sheets ? "&show=sheets" : ""}`;

  return (
    <>
      {header}
      {waiting.length > 0 && (
        <Card
          className="mb-6 border-gold/60"
          title={`${waiting.length} request${waiting.length === 1 ? "" : "s"} for access`}
          subtitle="Staff tapped a locked tab and asked for it. It stays locked until you allow it."
          pad={false}
        >
          <ul className="divide-y divide-line border-t border-line">
            {waiting.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <span className="bg-gold-leaf grid h-9 w-9 place-items-center rounded-full text-onyx">
                  <Icon name="lock" size={16} />
                </span>
                <span className="min-w-[200px] flex-1 text-[14px]">
                  <strong className="font-medium">{r.person.name}</strong> asks for <strong className="font-medium">{r.target.label}</strong>
                  {r.target.sheetId && " (Google Sheet)"}
                  <span className="block text-[12.5px] text-ink-3">{when(r.at)}</span>
                </span>
                <span className="flex flex-wrap gap-1.5">
                  <ActionButton action={answerAccessRequest.bind(null, r.id, "see")} className="btn btn-sm btn-primary">
                    {r.target.sheetId ? "Allow: see only" : "Allow"}
                  </ActionButton>
                  {r.target.sheetId && (
                    <ActionButton action={answerAccessRequest.bind(null, r.id, "edit")} className="btn btn-sm">
                      Allow: edit everything
                    </ActionButton>
                  )}
                  <ActionButton action={answerAccessRequest.bind(null, r.id, "no")} className="btn btn-sm btn-ghost">
                    Not now
                  </ActionButton>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Staff member">
        {people.map((s) => {
          const on = s.id === person.id;
          return (
            <Link
              key={s.id}
              href={link(s.id, onSheets)}
              scroll={false}
              aria-current={on ? "true" : undefined}
              className={`flex items-center gap-2.5 rounded-2xl border py-2 pl-2 pr-4 shadow-card transition-colors ${on ? "border-gold bg-surface" : "border-border bg-surface text-ink-2 hover:border-gold/60"}`}
            >
              <span className={`grid h-9 w-9 place-items-center rounded-full text-[14px] font-semibold uppercase ${on ? "bg-gold-leaf text-onyx" : "bg-surface-2 text-ink-3"}`} aria-hidden>
                {s.name.slice(0, 1)}
              </span>
              <span className="leading-tight">
                <span className="block text-[14px] font-medium">{s.name}</span>
                <span className="block text-[11.5px] text-ink-3">
                  {count(staffAreas(s).length, "tab")} · {count(db.sources.filter((x) => s.sheets?.[x.id]).length, "sheet")}
                </span>
              </span>
            </Link>
          );
        })}
      </div>

      <Tabs
        items={[
          { href: link(person.id, false), label: `Dashboard tabs (${areas.length} of ${STAFF_AREAS.length})`, active: !onSheets },
          { href: link(person.id, true), label: `Google Sheets (${Object.keys(access).length} of ${db.sources.length})`, active: onSheets },
        ]}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_250px]">
        {onSheets ? (
          <Card title={`Google Sheets for ${person.name}`} subtitle="Opening the sheet itself from the dashboard. Money and phone number columns are always hidden from staff." pad={false}>
            {db.sources.length ? (
              <SheetLevels key={person.id} id={person.id} name={person.name} sheets={await sheetChoices(db)} access={access} />
            ) : (
              <p className="px-5 pb-5 text-sm text-ink-2">No Google Sheets are linked yet. Link one on Data &amp; setup.</p>
            )}
          </Card>
        ) : (
          <Card title={`Dashboard tabs for ${person.name}`} subtitle="Green means open. Grey stays in their menu with a lock, and they can ask you for it." pad={false}>
            <TabSwitches key={person.id} id={person.id} name={person.name} areas={areas} />
          </Card>
        )}
        <MenuPreview
          name={person.name}
          tabs={staffPages(areas).map((a) => ({ label: a.label, key: a.key }))}
          sheets={db.sources.filter((s) => access[s.id]).map((s) => `${s.label} (${sheetAccessLabel(access[s.id])})`)}
        />
      </div>
      <LiveSheets minutes={30} />
    </>
  );
}
