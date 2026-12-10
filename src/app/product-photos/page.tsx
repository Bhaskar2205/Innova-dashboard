import { getDb } from "@/lib/db";
import { photoSyncAvailable, readPhotoIndex } from "@/lib/photos";
import { date } from "@/lib/format";
import { Card, Empty, PageHeader, SourceBadge } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { PhotoGrid, type GalleryItem } from "@/components/photo-grid";
import { syncPhotosAction } from "../actions";

export default async function ProductPhotosPage() {
  await getDb();
  const idx = await readPhotoIndex();

  const items: GalleryItem[] = [
    ...Object.entries(idx?.skus ?? {}).map(([k, p]) => ({
      key: `sku-${k}`,
      url: p.url,
      title: p.sku,
      sub: p.collection,
      group: p.metal === "BRASS" ? "Brass" : "Silver",
      extra: [p.product, p.tabs.join(", ")].filter(Boolean).join(" · "),
    })),
    ...Object.entries(idx?.jobwork ?? {}).map(([sr, p]) => ({
      key: `job-${sr}`,
      url: p.url,
      title: p.design || `Sr ${sr}`,
      sub: p.collection,
      group: "Job work",
      extra: `Job-work sheet, Sr ${sr}`,
    })),
  ];
  const groups = [...new Set(items.map((i) => i.group))];

  return (
    <>
      <PageHeader
        eyebrow="Live from Google Sheets"
        title="Product photos"
        badge={<SourceBadge kind="live" />}
        subtitle="Photos from the IMAGE column of your linked sheets, matched to each SKU and job-work line. Sync again after adding new SKUs."
        actions={
          photoSyncAvailable() && (
            <ActionButton action={syncPhotosAction} className="btn btn-primary" confirmText="Download the linked sheets as Excel and save their photos? This can take a minute or two.">
              Sync photos from sheets
            </ActionButton>
          )
        }
      />
      {idx && <p className="-mt-3 mb-4 text-xs text-ink-3">Last synced {date(idx.updatedAt.slice(0, 10))} at {idx.updatedAt.slice(11, 16)} UTC</p>}
      {items.length ? (
        <Card>
          <PhotoGrid items={items} groups={groups} />
        </Card>
      ) : !photoSyncAvailable() ? (
        <Empty>
          Photos are synced on the office computer and are not available on the online dashboard yet. Every other page here reads your sheets live.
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
