import Link from "next/link";
import { getDb } from "@/lib/db";
import { cleanJobCard, loadJobCard, withoutMoney } from "@/lib/job-card";
import { batchList, loadBatch } from "@/lib/live";
import { skuKey } from "@/lib/photos";
import { requirePage } from "@/lib/viewer";
import { Empty, ErrorBox, PageHeader, SourceBadge } from "@/components/ui";
import { JobCardPicker, JobCardSheet } from "@/components/job-card";
import { LiveSheets } from "@/components/live-sheets";

/**
 * Job cards: pick a batch and an SKU for a printable card (A4 landscape) with its photo,
 * design details, weights, every part with its own photo and a STEP column to fill in by
 * hand, and the stone details. The owner types what the sheets don't hold; staff given
 * Job cards see and print it without rates, amounts or values.
 */
export default async function JobCardPage({ searchParams }: PageProps<"/job-card">) {
  const v = await requirePage("jobcard");
  const owner = v.role === "owner";
  const sp = await searchParams;
  const db = await getDb();
  const list = [...batchList(db, "silver"), ...batchList(db, "brass")];
  const ref = list.find((b) => b.id === sp.batch) ?? list[0];
  const sku = typeof sp.sku === "string" ? sp.sku.trim().slice(0, 80) : "";

  const header = (
    <div className="print:hidden">
      <PageHeader
        eyebrow="Live from Google Sheets"
        title="Job cards"
        badge={<SourceBadge kind="live" />}
        subtitle={
          owner
            ? "Pick a batch and an SKU. The card prints on one A4 landscape page with the SKU's photo, each part with its own photo and a column to write the step it is at. Type the design name, weights, rates and stones the sheets don't hold, then save."
            : "Pick a batch and an SKU, then print its card (A4 landscape). Write the step each part is at in its column."
        }
      />
    </div>
  );

  if (!ref) {
    return (
      <>
        {header}
        <Empty>
          No silver or brass batch tabs are picked yet. <Link className="underline" href="/setup">Choose tabs on Data & setup</Link>.
        </Empty>
      </>
    );
  }

  const batch = await loadBatch(ref);
  const skus = batch.ok
    ? batch.data.skus.map((s) => ({ code: s.sku || s.innovSku, label: [s.sku || s.innovSku, s.collection, s.product].filter(Boolean).join(" · ") })).filter((s) => s.code)
    : [];
  const picker = <JobCardPicker batches={list.map((b) => ({ id: b.id, label: b.name, group: b.source.label }))} batch={ref.id} skus={skus} sku={sku} />;

  if (!batch.ok) {
    return (
      <>
        {header}
        {picker}
        <ErrorBox title={`Could not read ${ref.name}`} message={batch.error} />
      </>
    );
  }
  if (!sku) {
    return (
      <>
        {header}
        {picker}
        <Empty>Choose an SKU above to see its job card. {skus.length} SKUs are ordered in {ref.name}.</Empty>
        <LiveSheets />
      </>
    );
  }

  const res = await loadJobCard(ref, sku);
  if (!res.ok) {
    return (
      <>
        {header}
        {picker}
        <ErrorBox title="No job card" message={res.error} />
      </>
    );
  }
  const saved = cleanJobCard(db.jobCards?.[skuKey(res.data.sku)] ?? db.jobCards?.[skuKey(sku)] ?? {});
  const meta = db.jobCards?.[skuKey(res.data.sku)] ?? db.jobCards?.[skuKey(sku)];
  return (
    <>
      {header}
      {picker}
      <JobCardSheet
        key={`${ref.id}:${res.data.sku}`}
        data={res.data}
        saved={{ ...(owner ? saved : withoutMoney(saved)), updatedAt: meta?.updatedAt, by: meta?.by }}
        batch={ref.name}
        source={ref.source.label}
        canEdit={owner}
        money={owner}
      />
      <LiveSheets />
    </>
  );
}
