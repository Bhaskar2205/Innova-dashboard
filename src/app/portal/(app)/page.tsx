import Link from "next/link";
import { requireClient } from "@/lib/accounts";
import { allSamples, clientOrders, clientSamples } from "@/lib/client-data";
import { stageName } from "@/lib/derive";
import { date, num, todayIso } from "@/lib/format";
import { photoMaps, skuKey } from "@/lib/photos";
import type { Order, RequestStatus } from "@/lib/types";
import { Card, StatTile } from "@/components/ui";
import { Lozenge } from "@/components/jewel";
import { ClientShell } from "@/components/portal-shell";
import { LiveSheets } from "@/components/live-sheets";
import { PortalSamples, type PortalSample } from "@/components/portal-samples";
import { clientLogout } from "../actions";

/** Order status as the client sees it: internal risk flags stay in the owner's dashboard. */
function orderLabel(o: Order, today: string) {
  if (o.status === "Dispatched") return { text: "Dispatched", cls: "bg-[rgba(10,172,35,0.1)] text-good-ink" };
  if (o.status === "On hold") return { text: "On hold", cls: "bg-surface-2 text-ink-2" };
  if (o.status === "Late" || o.dueDate < today) return { text: "Running late", cls: "bg-[rgba(208,59,59,0.08)] text-critical-ink" };
  return { text: "In production", cls: "bg-[rgba(216,174,99,0.16)] text-[#7a5a1c]" };
}

const REQ_CLS: Record<RequestStatus, string> = {
  New: "bg-[rgba(216,174,99,0.16)] text-[#7a5a1c]",
  Seen: "bg-surface-2 text-ink-2",
  Accepted: "bg-[rgba(10,172,35,0.1)] text-good-ink",
  Done: "bg-[rgba(10,172,35,0.1)] text-good-ink",
  Declined: "bg-[rgba(208,59,59,0.08)] text-critical-ink",
};
const REQ_TEXT: Record<RequestStatus, string> = { New: "Sent", Seen: "Seen by us", Accepted: "Accepted", Done: "Done", Declined: "Declined" };

export default async function PortalHome() {
  const { db, me } = await requireClient();
  const today = todayIso();
  const last = Math.max(...db.stages.map((s) => s.no));
  const orders = clientOrders(db, me).sort((a, b) => Number(a.status === "Dispatched") - Number(b.status === "Dispatched") || a.dueDate.localeCompare(b.dueDate));
  const open = orders.filter((o) => o.status !== "Dispatched");
  const [all, maps] = await Promise.all([allSamples(db), photoMaps()]);
  const samples: PortalSample[] = clientSamples(all, me)
    .filter((s) => s.state !== "ignored" && s.state !== "hidden")
    .map((s) => ({
      key: s.key,
      sku: s.sku,
      product: s.product,
      collection: s.collection,
      metal: s.metal,
      state: s.state as PortalSample["state"],
      done: s.done,
      total: s.total,
      next: s.waitingFor?.name ?? "",
      deliveredOn: s.deliveredOn ? date(s.deliveredOn, true) : "",
      photo: s.sku ? (maps.samples[skuKey(s.sku)] ?? maps.skus[skuKey(s.sku)]) : undefined,
    }))
    .sort((a, b) => (b.deliveredOn || "").localeCompare(a.deliveredOn || "") || b.done / (b.total || 1) - a.done / (a.total || 1));
  const requests = db.requests.filter((r) => r.clientId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const waiting = requests.filter((r) => r.status === "New" || r.status === "Seen").length;
  const nothing = orders.length === 0 && samples.length === 0;

  return (
    <ClientShell name={me.name} signOut={clientLogout}>
      <section className="onyx-panel relative overflow-hidden rounded-3xl px-6 py-8 shadow-lift md:px-10 md:py-10">
        <div
          className="jaali pointer-events-none absolute inset-0 opacity-[0.13]"
          style={{ maskImage: "linear-gradient(100deg, transparent 35%, black 80%)", WebkitMaskImage: "linear-gradient(100deg, transparent 35%, black 80%)" }}
          aria-hidden
        />
        <div className="relative">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-gold-2">
            <Lozenge size={6} />
            Welcome to your atelier view
          </p>
          <h1 className="font-display mt-3 text-[38px] font-semibold leading-[1.05] text-[#fbf3e2] md:text-[52px]">{me.name}</h1>
          <p className="mt-2 max-w-xl text-[14.5px] text-onyx-ink-2">Where your orders and samples stand in our Jaipur workshop today, and our replies to your requests.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/portal/new" className="btn btn-gold">
              New request
            </Link>
            {samples.length > 0 && (
              <a href="#samples" className="inline-flex items-center rounded-[10px] border border-[rgba(216,174,99,0.45)] px-[13px] py-[7px] text-[14px] font-medium text-[#f7e8c4] transition-colors hover:bg-[rgba(216,174,99,0.12)]">
                See your samples
              </a>
            )}
          </div>
        </div>
      </section>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon="orders" label="Orders in production" value={num(open.length)} note={`${num(open.reduce((n, o) => n + o.qty, 0))} pieces`} />
        <StatTile icon="sampling" label="Samples in progress" value={num(samples.filter((s) => s.state === "in-progress").length)} note="being made now" />
        <StatTile icon="check" label="Samples ready to ship" value={num(samples.filter((s) => s.state === "ready").length)} note="every step done" />
        <StatTile icon="inbox" label="Requests awaiting reply" value={num(waiting)} note={`${num(requests.length)} sent in all`} />
      </div>

      {nothing && (
        <div className="mt-5 rounded-2xl border border-dashed border-border bg-surface px-5 py-6 text-[14px] text-ink-2">
          Nothing is linked to your account yet. We are setting it up; meanwhile you can{" "}
          <Link href="/portal/new" className="font-medium text-accent hover:underline">
            send us a request
          </Link>
          .
        </div>
      )}

      {orders.length > 0 && (
        <Card className="mt-5" title="Your orders" subtitle="Soonest due first. The bar shows how far each order has come through our workshop.">
          <ul className="grid gap-3 md:grid-cols-2">
            {orders.map((o) => {
              const l = orderLabel(o, today);
              const pct = o.status === "Dispatched" ? 100 : (o.stageNo / last) * 100;
              return (
                <li key={o.id} className="rounded-xl border border-line p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold">{o.product}</div>
                      <div className="text-[12.5px] text-ink-2">
                        {o.id} · {num(o.qty)} pcs{o.metal && ` · ${o.metal}`}
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${l.cls}`}>{l.text}</span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[rgba(216,174,99,0.18)]" aria-hidden>
                    <div className="h-full rounded-full bg-[#d8ae63]" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[12px] text-ink-3">
                    <span>{o.status === "Dispatched" ? "Dispatched" : `Step ${o.stageNo} of ${last}: ${stageName(db.stages, o.stageNo)}`}</span>
                    <span>Due {date(o.dueDate)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {samples.length > 0 && (
        <Card id="samples" className="mt-5 scroll-mt-24" title="Your samples" subtitle="Click a photo to see it large. Use Give feedback to tell us about a sample.">
          <PortalSamples samples={samples} />
        </Card>
      )}

      <Card
        className="mt-5"
        title="Your requests"
        subtitle="New orders, samples, feedback and questions you have sent, with our replies."
        actions={
          <Link href="/portal/new" className="btn btn-gold btn-sm">
            New request
          </Link>
        }
      >
        {requests.length === 0 ? (
          <p className="text-[13.5px] text-ink-3">No requests yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {requests.map((r) => (
              <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">{r.kind}</span>
                  <span className="font-medium">{r.title}</span>
                  <span className={`ml-auto rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${REQ_CLS[r.status]}`}>{REQ_TEXT[r.status]}</span>
                </div>
                <div className="mt-0.5 text-[12px] text-ink-3">
                  Sent {date(r.createdAt.slice(0, 10))}
                  {r.sku && ` · ${r.sku}`}
                  {r.qty > 0 && ` · ${num(r.qty)} pcs`}
                  {r.targetDate && ` · needed by ${date(r.targetDate)}`}
                  {r.orderId && ` · order ${r.orderId} started`}
                </div>
                {r.details && <p className="mt-1 whitespace-pre-line text-[13px] text-ink-2">{r.details}</p>}
                {r.reply && (
                  <div className="mt-2 rounded-xl border-l-2 border-[#d8ae63] bg-[rgba(216,174,99,0.08)] px-3 py-2 text-[13px]">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">Our reply</span>
                    <p className="whitespace-pre-line">{r.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <LiveSheets />
    </ClientShell>
  );
}
