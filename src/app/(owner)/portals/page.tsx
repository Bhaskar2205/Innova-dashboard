import Link from "next/link";
import { getDb } from "@/lib/db";
import { currentAddresses } from "@/lib/client-data";
import { num } from "@/lib/format";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { CopyButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { requireOwner } from "@/lib/viewer";

const CAN: { what: string; owner: boolean; staff: boolean | "allowed"; client: boolean | "own" }[] = [
  { what: "See all orders, money and payments", owner: true, staff: false, client: false },
  { what: "See job workers' phone numbers and dues", owner: true, staff: false, client: false },
  { what: "Open a dashboard tab (Overview, Find, Sampling, Silver, Brass, Job workers, Photos, Orders, Inventory, Production, Stones, Quality, Calls, Client requests)", owner: true, staff: "allowed", client: false },
  { what: "Add and edit on those tabs (orders, stock, production, stones, rejections, calls, replies to clients)", owner: true, staff: "allowed", client: false },
  { what: "Update samples in the sampling sheet (step, delivery, note)", owner: true, staff: "allowed", client: false },
  { what: "Open a Google Sheet here: see only, change chosen columns, or change everything", owner: true, staff: "allowed", client: false },
  { what: "Add or delete rows in a sheet, choose its header row (Whole table access)", owner: true, staff: "allowed", client: false },
  { what: "Add, delete or rename columns, hide columns from staff", owner: true, staff: false, client: false },
  { what: "Delete entries, export CSV files", owner: true, staff: false, client: false },
  { what: "See their own orders and samples, with photos", owner: true, staff: false, client: "own" },
  { what: "Send a request: new order, new sample, feedback, question", owner: false, staff: false, client: true },
  { what: "Add or remove staff and clients, choose their pages", owner: true, staff: false, client: false },
  { what: "Change Google Sheet links and settings", owner: true, staff: false, client: false },
];

export default async function PortalsPage() {
  await requireOwner();
  const db = await getDb();
  const addr = await currentAddresses();
  const doors = [
    {
      icon: "overview",
      name: "Owner dashboard",
      who: "You",
      address: addr.owner,
      signIn: "Your dashboard password",
      does: "Everything: live sheets, orders, inventory, staff, clients and settings.",
      count: null as string | null,
      manage: null as { href: string; label: string } | null,
    },
    {
      icon: "team",
      name: "Staff portal",
      who: "Your staff, on their phones",
      address: addr.staff,
      signIn: "Their name + a 6-digit PIN",
      does: "Quick entry on their phones, plus the dashboard pages you give them, without money or phone numbers.",
      count: `${num(db.staff.filter((s) => s.active).length)} staff with access`,
      manage: { href: "/team", label: "Manage staff" },
    },
    {
      icon: "clients",
      name: "Client portal",
      who: "Your clients (brands)",
      address: addr.client,
      signIn: "A login ID + password you give them",
      does: "Their own orders and samples with photos; send you requests.",
      count: `${num(db.clients.filter((c) => c.active).length)} clients with access`,
      manage: { href: "/clients", label: "Manage clients" },
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Portals"
        title="How the portals work"
        subtitle="One system with three doors. All three share one database, so whatever staff or clients enter shows up in your dashboard straight away, and your replies show up in theirs."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {doors.map((d) => (
          <div key={d.name} className="flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center gap-3">
              <span className="bg-gold-leaf grid h-10 w-10 place-items-center rounded-full text-onyx">
                <Icon name={d.icon} size={18} />
              </span>
              <div>
                <div className="font-display text-[22px] font-semibold leading-tight">{d.name}</div>
                <div className="text-[12.5px] text-ink-3">{d.who}</div>
              </div>
            </div>
            <p className="mt-3 text-[13.5px] text-ink-2">{d.does}</p>
            <dl className="mt-4 space-y-2 text-[13px]">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Address</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                  <a className="break-all font-medium text-accent hover:underline" href={d.address} target="_blank" rel="noreferrer">
                    {d.address.replace(/^https?:\/\//, "")}
                  </a>
                  <CopyButton text={d.address} />
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Sign in with</dt>
                <dd className="mt-0.5">{d.signIn}</dd>
              </div>
            </dl>
            <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-[12.5px] text-ink-3">
              <span>{d.count}</span>
              {d.manage && (
                <Link href={d.manage.href} className="btn btn-sm">
                  {d.manage.label}
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* The shared database the three doors open onto. */}
      <div className="relative mx-auto mt-0 hidden h-10 max-w-[80%] lg:block" aria-hidden>
        <div className="absolute left-[16.6%] top-0 h-6 w-px bg-[#d8ae63]" />
        <div className="absolute left-1/2 top-0 h-6 w-px bg-[#d8ae63]" />
        <div className="absolute right-[16.6%] top-0 h-6 w-px bg-[#d8ae63]" />
        <div className="absolute left-[16.6%] right-[16.6%] top-6 h-px bg-[#d8ae63]" />
        <div className="absolute left-1/2 top-6 h-4 w-px bg-[#d8ae63]" />
      </div>
      <div className="onyx-panel mt-4 rounded-2xl px-6 py-4 text-center lg:mt-0">
        <div className="font-display text-gold-leaf text-[20px] font-semibold">One shared database</div>
        <p className="mt-1 text-[13px] text-onyx-ink-2">
          Orders, inventory, production, rejections, client requests and the activity log live here. Google Sheets stay where they are and are read live.
        </p>
      </div>

      <SectionTitle>Giving someone access</SectionTitle>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="A staff member">
          <ol className="list-decimal space-y-2 pl-5 text-[14px]">
            <li>
              Open <Link className="font-medium text-accent hover:underline" href="/team">Staff &amp; entries</Link> and press <strong>Give a staff member access</strong>.
            </li>
            <li>Type their name. A 6-digit PIN is suggested; keep it or type your own.</li>
            <li>Under What can they do?, tick only the pages they need. They can add and edit there, but not delete, and never see money or phone numbers.</li>
            <li>
              To change it later, open <Link className="font-medium text-accent hover:underline" href="/access">Staff access</Link>: switch their dashboard tabs on or off, and choose their Google Sheets. Locked tabs show a lock in their menu, and they can ask you for them there.
            </li>
            <li>
              Press <strong>Send on WhatsApp</strong>. They get the staff portal address, their name and PIN.
            </li>
            <li>They open the address on their phone and sign in. Tip: “Add to Home screen” makes it feel like an app.</li>
            <li>
              If a phone is lost or someone leaves, press <strong>New PIN</strong> or <strong>Remove access</strong>. They are signed out at once.
            </li>
          </ol>
        </Card>
        <Card title="A client">
          <ol className="list-decimal space-y-2 pl-5 text-[14px]">
            <li>
              Open <Link className="font-medium text-accent hover:underline" href="/clients">Clients &amp; requests</Link> and press <strong>Give a client access</strong>.
            </li>
            <li>
              Under <strong>Show orders and samples for</strong>, pick the names they appear under: the client name on your orders and the BRAND in the sampling sheet (e.g.
              LUCRUM). The Orders and Samples counts in the list confirm it matched.
            </li>
            <li>Choose a login ID. A password is suggested.</li>
            <li>
              Press <strong>Send on WhatsApp</strong> (or copy it into an email).
            </li>
            <li>
              Their requests appear on Clients &amp; requests and on your Overview. Reply there; a new-order request can become an order with one click.
            </li>
          </ol>
        </Card>
      </div>

      <SectionTitle>Who can see and do what</SectionTitle>
      <Card pad={false}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th />
                <th className="text-center">You</th>
                <th className="text-center">Staff</th>
                <th className="text-center">Clients</th>
              </tr>
            </thead>
            <tbody>
              {CAN.map((c) => (
                <tr key={c.what}>
                  <td>{c.what}</td>
                  {[c.owner, c.staff, c.client].map((v, i) => (
                    <td key={i} className="text-center">
                      {v === "own" ? (
                        <span className="text-[12.5px] font-medium text-good-ink">only their own</span>
                      ) : v === "allowed" ? (
                        <span className="text-[12.5px] font-medium text-good-ink">those you allow</span>
                      ) : v ? (
                        <span className="font-medium text-good-ink" aria-label="yes">✓</span>
                      ) : (
                        <span className="text-ink-3" aria-label="no">–</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <SectionTitle>Giving each portal its own web address</SectionTitle>
      <Card>
        <p className="text-[14px] text-ink-2">
          Right now the portals open at{" "}
          <span className="font-medium text-ink">{addr.staffOwnDomain ? addr.staff : `${addr.owner.replace(/^https?:\/\//, "")}/staff`}</span> and{" "}
          <span className="font-medium text-ink">{addr.clientOwnDomain ? addr.client : `${addr.owner.replace(/^https?:\/\//, "")}/portal`}</span>. They work as they are. To give
          each its own address (for example <span className="font-medium text-ink">staff.yourbrand.com</span> and <span className="font-medium text-ink">clients.yourbrand.com</span>):
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px]">
          <li>
            In Vercel, open this project → <strong>Settings → Domains</strong> and add both addresses. If you own a domain, Vercel shows the one DNS record to add at your domain
            provider. Without one, you can add free addresses ending in <strong>.vercel.app</strong> (for example innov-staff.vercel.app) if the name is free.
          </li>
          <li>
            In <strong>Settings → Environment Variables</strong>, add <code className="rounded bg-surface-2 px-1">STAFF_DOMAIN</code> and{" "}
            <code className="rounded bg-surface-2 px-1">CLIENT_DOMAIN</code> with those addresses (without https://).
          </li>
          <li>
            Open <strong>Deployments</strong>, and on the latest one choose <strong>Redeploy</strong>.
          </li>
        </ol>
        <p className="mt-3 text-[13px] text-ink-3">
          On a portal&apos;s own address, every other page leads back to that portal, so staff and clients can never open your dashboard pages.
        </p>
      </Card>

      <SectionTitle>Keeping it safe</SectionTitle>
      <Card>
        <ul className="list-disc space-y-1.5 pl-5 text-[14px] text-ink-2">
          <li>PINs and passwords are stored scrambled. Nobody, including you, can read them back; you can only set new ones.</li>
          <li>After 8 wrong tries, sign-in is paused for up to 15 minutes. This covers your own password too. A new PIN or password from you ends the pause at once.</li>
          <li>Other websites can&apos;t show these pages inside theirs, and search engines are told not to list them.</li>
          <li>Removing access, or setting a new PIN or password, signs that person out on every device at once.</li>
          <li>Clients see only the orders and samples that match their names. They never see other clients, prices you haven&apos;t shared, or job workers.</li>
          <li>Every entry is recorded with who made it and when, on Staff &amp; entries and in each page&apos;s history.</li>
        </ul>
      </Card>
    </>
  );
}
