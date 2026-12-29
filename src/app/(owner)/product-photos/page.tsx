import { getDb } from "@/lib/db";
import { requirePage } from "@/lib/viewer";
import { photosOnline, photoStatus, photoSyncAvailable, readPhotoIndex } from "@/lib/photos";
import { Card, Empty, PageHeader, SourceBadge } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { PhotoGrid, type GalleryItem } from "@/components/photo-grid";
import { SheetPhotoLine } from "@/components/photo-status";
import { syncPhotosAction } from "@/app/actions";

export default async function ProductPhotosPage() {
  const v = await requirePage("photos");
  const owner = v.role === "owner";
  const db = await getDb();
  const [idx, status] = await Promise.all([readPhotoIndex(), photoStatus(db)]);
  const online = photosOnline();
  const sheets = Object.values(status);
  const jobTabs = new Map(db.sources.filter((s) => s.kind === "jobwork").flatMap((s) => s.tabs.map((t) => [t.gid, t.name.trim()] as const)));

  const items: GalleryItem[] = [
    ...Object.entries(idx?.skus ?? {}).map(([k, p]) => ({
      key: `sku-${k}`,
      url: p.url,
      title: p.sku,
      sub: p.collection,
      group: p.metal === "BRASS" ? "Brass" : "Silver",
      href: owner ? `/sku/${encodeURIComponent(p.sku)}` : undefined,
      sku: p.sku,
      extra: [p.product, p.tabs.join(", ")].filter(Boolean).join(" · "),
    })),
    ...Object.entries(idx?.jobwork ?? {}).map(([k, p]) => {
      // "gid~Sr" for a line in another tab of the job-work sheet.
      const sr = k.includes("~") ? k.slice(k.indexOf("~") + 1) : k;
      const tab = k.includes("~") ? jobTabs.get(k.slice(0, k.indexOf("~"))) : undefined;
      return {
        key: `job-${k}`,
        url: p.url,
        title: p.design || `Sr ${sr}`,
        sub: p.collection,
        group: "Job work",
        extra: `Job-work sheet${tab ? ` · ${tab}` : ""}, Sr ${sr}`,
      };
    }),
    ...Object.entries(idx?.samples ?? {}).map(([k, p]) => ({
      key: `sample-${k}`,
      url: p.url,
      title: p.sku,
      sub: p.tab,
      group: "Samples",
      href: owner ? `/sku/${encodeURIComponent(p.sku)}` : undefined,
      sku: p.sku,
      extra: `Sampling sheet, ${p.tab}`,
    })),
  ];
  const groups = [...new Set(items.map((i) => i.group))];

  return (
    <>
      <PageHeader
        eyebrow="Live from Google Sheets"
        title="Product photos"
        badge={<SourceBadge kind="live" />}
        subtitle={
          online
            ? "Photos from the IMAGE column of your linked sheets, matched to each SKU and job-work line. Click a photo for its SKU code and weights, read live from the batch sheets. Photos are fetched once a day; new SKUs appear after the next fetch."
            : "Photos from the IMAGE column of your linked sheets, matched to each SKU and job-work line. Click a photo for its SKU code and weights, read live from the batch sheets. Sync again after adding new SKUs."
        }
        actions={
          photoSyncAvailable() && (
            <ActionButton
              action={syncPhotosAction}
              className="btn btn-primary"
              confirmText={
                online
                  ? "Fetch the photos again from all linked sheets? It runs in the background and takes a few minutes."
                  : "Download the linked sheets as Excel and save their photos? This can take a few minutes."
              }
            >
              {online ? "Fetch photos now" : "Sync photos from sheets"}
            </ActionButton>
          )
        }
      />
      {sheets.length > 0 && photoSyncAvailable() && (
        <ul className="-mt-3 mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-3">
          {sheets.map((s) => (
            <li key={s.label}>
              <span className="text-ink-2">{s.label}</span>: <SheetPhotoLine s={s} />
            </li>
          ))}
        </ul>
      )}
      {items.length ? (
        <Card>
          <PhotoGrid items={items} groups={groups} />
        </Card>
      ) : !photoSyncAvailable() ? (
        <Empty>
          Photos need the online database. On Vercel, open Storage, connect Upstash Redis to this project, then redeploy. Every other page here reads your sheets live.
        </Empty>
      ) : online ? (
        <Empty>
          Photos are being fetched from your linked sheets, about a minute per sheet. Open this page again in a few minutes.
        </Empty>
      ) : (
        <Empty>
          No photos yet. Click <strong>Sync photos from sheets</strong>. The dashboard downloads each linked sheet as Excel (which keeps pictures pasted in
          cells) and saves the picture from each row&apos;s IMAGE column.
        </Empty>
      )}
    </>
  );
}
