import Link from "next/link";
import { requireClient } from "@/lib/accounts";
import { todayIso } from "@/lib/format";
import { REQUEST_KINDS, type RequestKind } from "@/lib/types";
import { EntryForm } from "@/components/portal-forms";
import { ClientShell } from "@/components/portal-shell";
import { clientLogout, clientRequest } from "../../actions";

const KIND_HELP: Record<RequestKind, string> = {
  "New order": "Pieces you want made",
  "New sample": "A new design to sample",
  "Sample feedback": "Changes or approval for a sample",
  Question: "Anything else",
};
const SHORT: Record<string, RequestKind> = { order: "New order", sample: "New sample", feedback: "Sample feedback", question: "Question" };

export default async function NewRequest({ searchParams }: PageProps<"/portal/new">) {
  const { me } = await requireClient();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const kind = SHORT[one(sp.kind)] ?? "New order";
  const sku = one(sp.sku).slice(0, 60);

  return (
    <ClientShell name={me.name} signOut={clientLogout}>
      <div className="mx-auto max-w-2xl">
        <Link href="/portal" className="text-[13px] font-medium text-accent">
          ← Back to overview
        </Link>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">New request</h1>
        <p className="mb-5 mt-1 text-[14px] text-ink-2">Tell us what you need. We see it straight away and reply on your Overview page.</p>
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card md:p-6">
          <EntryForm action={clientRequest} submitLabel="Send request">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="What is it about">
              {REQUEST_KINDS.map((k) => (
                <label
                  key={k}
                  className="cursor-pointer rounded-xl border border-border bg-surface px-3 py-2.5 text-[13.5px] font-medium transition-colors has-[:checked]:border-[#d8ae63] has-[:checked]:bg-[rgba(216,174,99,0.14)]"
                >
                  <input type="radio" name="kind" value={k} defaultChecked={k === kind} className="sr-only" />
                  {k}
                  <span className="block text-[11.5px] font-normal text-ink-3">{KIND_HELP[k]}</span>
                </label>
              ))}
            </div>
            <label className="field">
              Title
              <input className="input" name="title" required maxLength={120} placeholder="e.g. 200 pcs of the Lotus ring in rose gold" />
            </label>
            <label className="field">
              Details
              <textarea className="input min-h-[120px]" name="details" maxLength={2000} placeholder="Sizes, metal, plating, stones, packing, changes you want…" />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="field">
                SKU or design (if any)
                <input className="input" name="sku" defaultValue={sku} maxLength={60} />
              </label>
              <label className="field">
                Quantity
                <input className="input" type="number" name="qty" min="0" step="1" inputMode="numeric" />
              </label>
              <label className="field">
                Needed by
                <input className="input" type="date" name="targetDate" min={todayIso()} />
              </label>
            </div>
          </EntryForm>
        </div>
      </div>
    </ClientShell>
  );
}
