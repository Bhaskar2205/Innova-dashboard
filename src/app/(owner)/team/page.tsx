import Link from "next/link";
import { getDb } from "@/lib/db";
import { newPin } from "@/lib/accounts";
import { currentAddresses } from "@/lib/client-data";
import { daysAgoIso, num, todayIso } from "@/lib/format";
import { Card, Empty, PageHeader, StatTile, StatusPill, Tabs } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { CredentialDialog } from "@/components/portal-forms";
import { AccessPicker } from "@/components/access-picker";
import { areaLabels, sheetLabels, staffAreas } from "@/lib/staff-access";
import { sheetChoices } from "@/lib/sheet-data";
import { addStaff, deleteStaff, resetStaffPin, setStaffAccess, setStaffActive } from "@/app/actions";
import type { Activity } from "@/lib/types";

const ROLE_LABEL: Record<Activity["role"], string> = { owner: "You", staff: "Staff", client: "Client" };

export default async function TeamPage({ searchParams }: PageProps<"/team">) {
  const { who } = await searchParams;
  const filter = who === "staff" || who === "client" || who === "owner" ? who : "";
  const db = await getDb();
  const [addr, sheets] = await Promise.all([currentAddresses(), sheetChoices(db)]);
  const sheetNames = Object.fromEntries(db.sources.map((s) => [s.id, s.label]));
  const today = todayIso();
  const weekAgo = daysAgoIso(7);
  const istDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const staffEntries = db.activity.filter((a) => a.role === "staff");
  const todayCount = staffEntries.filter((a) => istDay(a.at) === today).length;
  const weekCount = staffEntries.filter((a) => istDay(a.at) >= weekAgo).length;
  const last = staffEntries.at(-1);
  const feed = [...db.activity].reverse().filter((a) => !filter || a.role === filter).slice(0, 200);
  const when = (iso?: string) =>
    iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "never";
  const shareLine = `Innov Creaton staff portal: ${addr.staff}`;

  return (
    <>
      <PageHeader
        eyebrow="Portals"
        title="Staff & entries"
        subtitle="Staff sign in to the staff portal on their phones with their name and a 6-digit PIN. For each person you choose which pages they get, from the same list as your menu. They can see those pages, add and edit there, but can't delete anything or change settings, and they never see money or job workers' phone numbers. Everything they enter shows here."
        actions={
          <CredentialDialog
            trigger="+ Give a staff member access"
            triggerClassName="btn btn-primary"
            title="Give a staff member access to the staff portal"
            description="They sign in with this name and PIN. Staff never see money, payments, phone numbers or client logins, and can't delete anything."
            action={addStaff}
            submitLabel="Give access"
            shareTo="the staff member"
          >
            <input type="hidden" name="address" value={shareLine} />
            <div className="grid grid-cols-2 gap-3">
              <label className="field">
                Name
                <input className="input" name="name" required placeholder="e.g. Ramesh" />
              </label>
              <label className="field">
                6-digit PIN
                <input className="input font-mono tracking-[0.2em]" name="pin" required pattern="\d{6}" inputMode="numeric" maxLength={6} defaultValue={newPin()} />
                <span className="text-xs text-ink-3">Suggested; change it if you like.</span>
              </label>
            </div>
            <div className="field mt-4">
              What can they do?
              <AccessPicker sheets={sheets} />
              <span className="text-xs text-ink-3">
                They get only the pages and sheets you tick, and can add and edit there but not delete. For a sheet, choose Whole table access or Selected access. You can
                change it later.
              </span>
            </div>
          </CredentialDialog>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Staff with access" value={num(db.staff.filter((s) => s.active).length)} icon="team" note={addr.staff.replace(/^https?:\/\//, "")} />
        <StatTile label="Staff entries today" value={num(todayCount)} icon="pen" />
        <StatTile label="Staff entries, 7 days" value={num(weekCount)} icon="clock" />
        <StatTile label="Last staff entry" value={last ? last.by : "–"} icon="check" note={last ? when(last.at) : "nothing yet"} />
      </div>

      <Card className="mt-5" title="Staff logins" subtitle={`Staff portal address: ${addr.staff}`} pad={false}>
        {db.staff.length === 0 ? (
          <div className="px-5 pb-5">
            <Empty>No staff have access yet. Use “Give a staff member access” above, then send them the details on WhatsApp.</Empty>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Access</th>
                  <th>What they can do</th>
                  <th className="num">Entries, 7 days</th>
                  <th>Last signed in</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {db.staff.map((s) => (
                  <tr key={s.id} className={s.active ? "" : "opacity-60"}>
                    <td className="font-medium">{s.name}</td>
                    <td>{s.active ? <StatusPill tone="good">Active</StatusPill> : <StatusPill tone="neutral">Removed</StatusPill>}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="max-w-[320px] text-[13px]">
                          {[staffAreas(s).length ? areaLabels(staffAreas(s)) : "", sheetLabels(s.sheets, sheetNames)].filter(Boolean).join(" · ") || "Nothing"}
                        </span>
                        {s.active && (
                          <FormDialog
                            trigger="Change"
                            triggerClassName="btn btn-sm btn-ghost"
                            title={`What can ${s.name} do?`}
                            description="They get only the pages you tick, from their next tap. They stay signed in."
                            action={setStaffAccess.bind(null, s.id)}
                          >
                            <AccessPicker defaultValue={staffAreas(s)} defaultSheets={s.sheets} sheets={sheets} />
                          </FormDialog>
                        )}
                      </div>
                    </td>
                    <td className="num">{num(staffEntries.filter((a) => a.by === s.name && istDay(a.at) >= weekAgo).length)}</td>
                    <td className="whitespace-nowrap text-[13px] text-ink-2">{when(s.lastSeenAt)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <CredentialDialog
                          trigger="New PIN"
                          triggerClassName="btn btn-sm"
                          title={`New PIN for ${s.name}`}
                          description="The old PIN stops working and they are signed out."
                          action={resetStaffPin.bind(null, s.id)}
                          submitLabel="Change PIN"
                          shareTo={s.name}
                        >
                          <input type="hidden" name="address" value={shareLine} />
                          <label className="field">
                            New 6-digit PIN
                            <input className="input font-mono tracking-[0.2em]" name="pin" required pattern="\d{6}" inputMode="numeric" maxLength={6} defaultValue={newPin()} />
                          </label>
                        </CredentialDialog>
                        {s.active ? (
                          <ActionButton action={setStaffActive.bind(null, s.id, false)} confirmText={`Remove ${s.name}'s access? They are signed out at once.`} className="btn btn-sm btn-ghost btn-danger">
                            Remove access
                          </ActionButton>
                        ) : (
                          <>
                            <ActionButton action={setStaffActive.bind(null, s.id, true)} className="btn btn-sm">
                              Restore
                            </ActionButton>
                            <ActionButton action={deleteStaff.bind(null, s.id)} confirmText={`Delete ${s.name}? Their past entries stay.`} className="btn btn-sm btn-ghost btn-danger">
                              Delete
                            </ActionButton>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-5" title="Who did what" subtitle="Entries from staff, requests from clients and your own changes, newest first." pad={false}>
        <div className="px-5 pb-3">
          <Tabs
            items={[
              { href: "/team", label: "Everyone", active: !filter },
              { href: "/team?who=staff", label: "Staff", active: filter === "staff" },
              { href: "/team?who=client", label: "Clients", active: filter === "client" },
              { href: "/team?who=owner", label: "You", active: filter === "owner" },
            ]}
          />
        </div>
        {feed.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-ink-2">Nothing yet.</p>
        ) : (
          <ul className="max-h-[560px] divide-y divide-line overflow-auto">
            {feed.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-5 py-2.5 text-[13.5px]">
                <span className="tnum w-[104px] shrink-0 pt-0.5 text-[12.5px] text-ink-3">{when(a.at)}</span>
                <span className="w-[54px] shrink-0">
                  <span className={`rounded-full px-1.5 py-0.5 text-[10.5px] ${a.role === "client" ? "bg-[rgba(216,174,99,0.18)] text-accent" : "bg-surface-2 text-ink-2"}`}>{ROLE_LABEL[a.role]}</span>
                </span>
                <span>
                  <span className="font-medium">{a.role === "owner" ? "You" : a.by}</span> {a.text}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-xs text-ink-3">
        Stock entries are on <Link className="underline" href="/inventory">Inventory</Link>, production on <Link className="underline" href="/production">Production</Link>, rejections on{" "}
        <Link className="underline" href="/quality">Quality</Link> and stage changes on <Link className="underline" href="/orders">Orders</Link>.
      </p>
    </>
  );
}
