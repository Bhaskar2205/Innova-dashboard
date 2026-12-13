import { getDb } from "@/lib/db";
import { newPassword } from "@/lib/accounts";
import { allSamples, clientOrders, clientSamples, currentAddresses, knownClientNames } from "@/lib/client-data";
import { date, hideAmounts, num } from "@/lib/format";
import { REQUEST_STATUSES, type ClientRequest, type RequestStatus } from "@/lib/types";
import { Card, Empty, PageHeader, StatTile, StatusPill, Tabs } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { CredentialDialog } from "@/components/portal-forms";
import { DataList } from "@/components/fields";
import { LiveSheets } from "@/components/live-sheets";
import { requirePage } from "@/lib/viewer";
import {
  addClient,
  answerRequest,
  deleteClient,
  markRequestSeen,
  requestToOrder,
  resetClientPassword,
  setClientActive,
  updateClient,
} from "@/app/actions";

const TONE: Record<RequestStatus, "critical" | "warning" | "good" | "serious" | "neutral"> = {
  New: "serious",
  Seen: "warning",
  Accepted: "good",
  Done: "neutral",
  Declined: "neutral",
};
const OPEN: RequestStatus[] = ["New", "Seen", "Accepted"];

/**
 * Client requests and logins. Staff who were given this tab see and answer the requests
 * (amounts hidden); client logins and contacts are the owner's only.
 */
export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  const { view } = await searchParams;
  const owner = (await requirePage("clients")).role === "owner";
  const showAll = view === "all";
  const db = await getDb();
  const [samples, addr] = await Promise.all([owner ? allSamples(db) : [], currentAddresses()]);
  const names = knownClientNames(db, samples);
  const requests = db.requests.map((r) => (owner ? r : { ...r, title: hideAmounts(r.title), details: hideAmounts(r.details), reply: hideAmounts(r.reply) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const open = requests.filter((r) => OPEN.includes(r.status));
  const fresh = requests.filter((r) => r.status === "New");
  const shown = showAll ? requests : open;
  const active = db.clients.filter((c) => c.active);
  const lastVisit = db.clients.map((c) => c.lastSeenAt ?? "").sort().at(-1);
  const when = (iso?: string) =>
    iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "never";
  const shareLine = `Innov Creaton client portal: ${addr.client}`;

  return (
    <>
      <PageHeader
        eyebrow="Portals"
        title={owner ? "Clients & requests" : "Client requests"}
        subtitle={!owner ? "Orders, samples, feedback and questions clients send from their portal. Your reply shows in their portal." : "Clients sign in to the client portal to follow their orders and samples and to send you requests. Their requests arrive here; your replies show in their portal."}
        actions={
          owner && (
            <CredentialDialog
              trigger="+ Give a client access"
              triggerClassName="btn btn-primary"
              title="Give a client access to the client portal"
              description="They will see only orders and samples whose client or brand matches the names below."
              action={addClient}
              submitLabel="Give access"
              shareTo="the client"
            >
              <ClientFields names={names} />
              <input type="hidden" name="address" value={shareLine} />
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="field">
                  Login ID
                  <input className="input" name="loginId" required pattern="[a-zA-Z0-9._\-]{3,30}" placeholder="e.g. lucrum" />
                </label>
                <label className="field">
                  Password
                  <input className="input font-mono" name="password" required minLength={8} defaultValue={newPassword()} />
                  <span className="text-xs text-ink-3">Suggested; change it if you like.</span>
                </label>
              </div>
            </CredentialDialog>
          )
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="New requests" value={num(fresh.length)} icon="inbox" tone={fresh.length ? "warning" : "good"} note={fresh.length ? "waiting for your reply" : "nothing new"} />
        <StatTile label="Open requests" value={num(open.length)} icon="clock" note="new, seen or accepted" />
        {owner && (
          <>
            <StatTile label="Clients with access" value={num(active.length)} icon="clients" note={`${num(db.clients.length - active.length)} removed`} />
            <StatTile label="Last client visit" value={lastVisit ? when(lastVisit).split(",")[0] : "–"} icon="portal" note={addr.client.replace(/^https?:\/\//, "")} />
          </>
        )}
      </div>

      <Card
        className="mt-5"
        title="Requests from clients"
        subtitle="Orders, samples, feedback and questions sent from the client portal."
        pad={false}
      >
        <div className="px-5 pb-3">
          <Tabs
            items={[
              { href: "/clients", label: `Open (${open.length})`, active: !showAll },
              { href: "/clients?view=all", label: `All (${requests.length})`, active: showAll },
            ]}
          />
        </div>
        {shown.length === 0 ? (
          <div className="px-5 pb-5">
            <Empty>{requests.length ? "No open requests." : "No requests yet. When a client sends one from their portal it appears here."}</Empty>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((r) => (
              <RequestRow key={r.id} r={r} when={when(r.createdAt)} owner={owner} />
            ))}
          </ul>
        )}
      </Card>

      {owner && (
        <Card className="mt-5" title="Client logins" subtitle={`Portal address: ${addr.client}`} pad={false}>
          {db.clients.length === 0 ? (
            <div className="px-5 pb-5">
              <Empty>No clients have access yet. Use “Give a client access” above.</Empty>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Login ID</th>
                    <th>Shows orders and samples for</th>
                    <th className="num">Orders</th>
                    <th className="num">Samples</th>
                    <th>Last visit</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {db.clients.map((c) => (
                    <tr key={c.id} className={c.active ? "" : "opacity-60"}>
                      <td className="font-medium">
                        {c.name}
                        {!c.active && <span className="ml-2"><StatusPill tone="neutral">Access removed</StatusPill></span>}
                        {c.contact && <div className="text-xs font-normal text-ink-3">{c.contact}</div>}
                      </td>
                      <td className="font-mono text-[13px]">{c.loginId}</td>
                      <td className="max-w-[260px] text-ink-2">{c.matches.join(", ")}</td>
                      <td className="num">{num(clientOrders(db, c).length)}</td>
                      <td className="num">{num(clientSamples(samples, c).filter((s) => s.state !== "ignored" && s.state !== "hidden").length)}</td>
                      <td className="whitespace-nowrap text-[13px] text-ink-2">{when(c.lastSeenAt)}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <FormDialog trigger="Edit" triggerClassName="btn btn-sm" title={`Edit ${c.name}`} action={updateClient.bind(null, c.id)}>
                            <ClientFields names={names} client={c} />
                          </FormDialog>
                          <CredentialDialog
                            trigger="New password"
                            triggerClassName="btn btn-sm"
                            title={`New password for ${c.name}`}
                            description="Their current sessions end and the old password stops working."
                            action={resetClientPassword.bind(null, c.id)}
                            submitLabel="Change password"
                            shareTo={c.name}
                          >
                            <input type="hidden" name="address" value={shareLine} />
                            <label className="field">
                              New password
                              <input className="input font-mono" name="password" required minLength={8} defaultValue={newPassword()} />
                            </label>
                          </CredentialDialog>
                          {c.active ? (
                            <ActionButton action={setClientActive.bind(null, c.id, false)} confirmText={`Remove ${c.name}'s access? They are signed out at once.`} className="btn btn-sm btn-ghost btn-danger">
                              Remove access
                            </ActionButton>
                          ) : (
                            <>
                              <ActionButton action={setClientActive.bind(null, c.id, true)} className="btn btn-sm">
                                Restore
                              </ActionButton>
                              <ActionButton action={deleteClient.bind(null, c.id)} confirmText={`Delete ${c.name}'s login? Their requests stay.`} className="btn btn-sm btn-ghost btn-danger">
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
      )}
      <LiveSheets minutes={30} />
    </>
  );
}

function ClientFields({ names, client }: { names: string[]; client?: { name: string; matches: string[]; contact: string } }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="field col-span-2">
        Client name
        <input className="input" name="name" required defaultValue={client?.name} placeholder="e.g. Lucrum Jewels" />
      </label>
      <label className="field col-span-2">
        Show orders and samples for
        <input className="input" name="matches" list="client-names" defaultValue={client?.matches.join(", ")} placeholder="e.g. LUCRUM, Lucrum Jewels" />
        <span className="text-xs text-ink-3">
          The client name on orders and the BRAND in the sampling sheet, separated by commas. Leave empty to use the client name.
        </span>
      </label>
      <DataList id="client-names" values={names} />
      <label className="field col-span-2">
        Contact (only you see this)
        <input className="input" name="contact" defaultValue={client?.contact} placeholder="Name, phone or email" />
      </label>
    </div>
  );
}

function RequestRow({ r, when, owner }: { r: ClientRequest; when: string; owner: boolean }) {
  return (
    <li className="grid gap-3 px-5 py-4 lg:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={TONE[r.status]}>{r.status}</StatusPill>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-2">{r.kind}</span>
          <span className="font-medium">{r.title}</span>
        </div>
        <div className="mt-1 text-[13px] text-ink-2">
          {r.clientName} · sent {when}
          {r.qty > 0 && ` · ${num(r.qty)} pcs`}
          {r.targetDate && ` · wanted by ${date(r.targetDate, true)}`}
          {r.sku && ` · SKU ${r.sku}`}
          {r.orderId && ` · order ${r.orderId}`}
        </div>
        {r.details && <p className="mt-2 whitespace-pre-line text-[13.5px]">{r.details}</p>}
        {r.reply && (
          <p className="mt-2 rounded-lg border-l-2 border-[#d8ae63] bg-surface-2 px-3 py-2 text-[13px] text-ink-2">
            <span className="font-medium text-ink">{owner ? "Your reply:" : "Reply:"}</span> {r.reply}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-1 lg:justify-end">
        {r.status === "New" && (
          <ActionButton action={markRequestSeen.bind(null, r.id)} className="btn btn-sm">
            Mark seen
          </ActionButton>
        )}
        {r.kind === "New order" && !r.orderId && r.status !== "Declined" && (
          <ActionButton action={requestToOrder.bind(null, r.id)} confirmText={`Create an order from “${r.title}”?`} className="btn btn-sm">
            Make it an order
          </ActionButton>
        )}
        <FormDialog trigger="Reply" triggerClassName="btn btn-sm btn-primary" title={`Reply to ${r.clientName}`} description={r.title} action={answerRequest.bind(null, r.id)}>
          <div className="space-y-3">
            <label className="field">
              Status
              <select className="input" name="status" defaultValue={r.status === "New" ? "Seen" : r.status}>
                {REQUEST_STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Reply (the client sees this)
              <textarea className="input" name="reply" rows={4} defaultValue={r.reply} />
            </label>
          </div>
        </FormDialog>
      </div>
    </li>
  );
}
