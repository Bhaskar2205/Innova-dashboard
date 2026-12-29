import Link from "next/link";
import { getDb } from "@/lib/db";
import { cleanJobCard, jobCardDates, jobCardKey, loadJobCard, withoutMoney } from "@/lib/job-card";
import { batchList, loadBatch } from "@/lib/live";
import { readPhotoIndex, skuKey } from "@/lib/photos";
import { requirePage } from "@/lib/viewer";
import { Empty, ErrorBox, PageHeader, SourceBadge } from "@/components/ui";
import { JobCardPicker, JobCardSheet } from "@/components/job-card";
import { LiveSheets } from "@/components/live-sheets";

/**
 * Job cards: pick a batch, an order date and an SKU for a printable card (A4 landscape) with
 * its photo, the SKU's details and weights, every part ordered that day with its own photo,
 * wax and casting figures and a column to write the step it is at by hand, and the stone
 * details. Only the chosen date's lines are on the card. The owner types what the sheets
 * don't hold; staff given Job cards see and print it without rates, amounts or values.
 * Every print is noted (who, when, batch, order date, INV NO); Print details on the card
 * lists them for that SKU.
 */
export default async function JobCardPage({ searchParams }: PageProps<"/job-card">) {
  const v = await requirePage("jobcard");
  const owner = v.role === "owner";
  const sp = await searchParams;
  const db = await getDb();
  const list = [...batchList(db, "silver"), ...batchList(db, "brass")];
  const ref = list.find((b) => b.id === sp.batch) ?? list[0];
  let sku = typeof sp.sku === "string" ? sp.sku.trim().slice(0, 80) : "";
  const dateKey = typeof sp.date === "string" ? sp.date.trim().slice(0, 60) : "";

  const header = (
    <div className="print:hidden">
      <PageHeader
        eyebrow="Live from Google Sheets"
        title="Job cards"
        badge={<SourceBadge kind="live" />}
        subtitle={
          owner
            ? "Pick a batch, an order date and an SKU: the card shows only that date's lines, and prints on one A4 landscape page with the SKU's photo, each part with its own photo and a column to write the step it is at. Type what the sheets don't hold (delivery and issue dates, design name, weights, rates, stones), then save."
            : "Pick a batch, an order date and an SKU, then print its card (A4 landscape): only that date's lines are on it. Write the step each part is at in its column."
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

  const [batch, dated, idx] = await Promise.all([loadBatch(ref), jobCardDates(ref), readPhotoIndex().catch(() => null)]);
  // Each SKU's photo for the list, as on Product photos: batch photos first, then samples.
  const photoOf = (...codes: (string | undefined)[]) => {
    for (const c of codes) {
      if (!c) continue;
      const k = skuKey(c);
      const url = idx?.skus[k]?.url || idx?.samples[k]?.url;
      if (url) return url;
    }
    return undefined;
  };
  // With an order date chosen, only the SKUs with lines on that date.
  const date = dated.dates.find((d) => d.key === dateKey);
  const onDate = date ? new Set(dated.skusOn[date.key]) : null;
  const skus = batch.ok
    ? batch.data.skus
        .filter((s) => !onDate || onDate.has(skuKey(s.sku)) || (!!s.innovSku && onDate.has(skuKey(s.innovSku))))
        .map((s) => ({
          code: s.sku || s.innovSku,
          label: [s.sku || s.innovSku, s.collection, s.product].filter(Boolean).join(" · "),
          photo: photoOf(s.sku, s.innovSku),
        }))
        .filter((s) => s.code)
    : [];
  // An SKU picked before the date that wasn't ordered that day: choose again from that day's list.
  const skuMissed = !!date && !!sku && !skus.some((s) => skuKey(s.code) === skuKey(sku)) ? sku : "";
  if (skuMissed) sku = "";
  const picker = (
    <JobCardPicker
      batches={list.map((b) => ({ id: b.id, label: b.name, group: b.source.label }))}
      batch={ref.id}
      dates={dated.dates}
      date={date?.key ?? ""}
      skus={skus}
      sku={sku}
    />
  );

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
        <Empty>
          {skuMissed ? `${skuMissed} has no order dated ${date!.label}. ` : ""}
          Choose an SKU above to see its job card. {skus.length} SKUs are ordered in {ref.name}
          {date ? ` on ${date.label}` : ""}.
        </Empty>
        <LiveSheets />
      </>
    );
  }

  const res = await loadJobCard(ref, sku, date?.key ?? "");
  if (!res.ok) {
    return (
      <>
        {header}
        {picker}
        <ErrorBox title="No job card" message={res.error} />
      </>
    );
  }
  // A card for one date keeps its own typed details; until it is saved, it starts from the SKU's card.
  const dk = date?.key ?? "";
  const meta =
    (dk ? (db.jobCards?.[jobCardKey(res.data.sku, dk)] ?? db.jobCards?.[jobCardKey(sku, dk)]) : undefined) ??
    db.jobCards?.[jobCardKey(res.data.sku)] ??
    db.jobCards?.[jobCardKey(sku)];
  const saved = cleanJobCard(meta ?? {});
  // Every printing of this design's card, in any batch or for any date: newest first.
  const same = new Set([skuKey(res.data.sku), skuKey(sku), ...(res.data.innovSku ? [skuKey(res.data.innovSku)] : [])]);
  const prints = (db.jobCardPrints ?? []).filter((p) => same.has(skuKey(p.sku)) || (!!p.innovSku && same.has(skuKey(p.innovSku)))).reverse();
  return (
    <>
      {header}
      {picker}
      <JobCardSheet
        key={`${ref.id}:${res.data.sku}:${dk}`}
        data={res.data}
        dateKey={dk}
        saved={{ ...(owner ? saved : withoutMoney(saved)), updatedAt: meta?.updatedAt, by: meta?.by }}
        batch={ref.name}
        source={ref.source.label}
        canEdit={owner}
        money={owner}
        prints={prints}
      />
      <LiveSheets />
    </>
  );
}
