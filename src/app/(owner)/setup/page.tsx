import { getDb } from "@/lib/db";
import { photoStatus, photoSyncAvailable, type SheetPhotoStatus } from "@/lib/photos";
import { SheetPhotoLine } from "@/components/photo-status";
import { SheetPrivacyCard } from "@/components/sheet-privacy";
import { googleAccount } from "@/lib/google";
import { discoverTabs, sheetPrivacy, sheetUrl } from "@/lib/sheets/fetch";
import { num } from "@/lib/format";
import { SAMPLE_COLLECTIONS, type SampleCollection, type Source } from "@/lib/types";
import { Card, PageHeader, StatusPill, DownloadLink } from "@/components/ui";
import { ActionButton, FormDialog, UploadForm } from "@/components/client";
import { Field, Grid, SelectField } from "@/components/fields";
import {
  addOpenItem,
  addSource,
  clearSample,
  deleteOpenItem,
  deleteSource,
  importCsv,
  refreshSheets,
  restoreDemo,
  setSourceTabs,
  toggleOpenItem,
} from "@/app/actions";

const KIND_LABEL = { jobwork: "Job workers page", silver: "Silver batches page", brass: "Brass batches page", sampling: "Sampling page" } as const;

const COLLECTION_INFO: Record<SampleCollection, { label: string; columns: string; page: string }> = {
  orders: {
    label: "Orders",
    page: "/orders",
    columns: "order_id, client, country, product, metal, stone, stones_per_pc, qty_pcs, order_value_inr, order_date, due_date, stage_no, unit, status, notes",
  },
  weekly: { label: "Weekly output", page: "/production", columns: "week_start, cast_pcs, set_pcs, qc_passed_pcs, qc_rejected_pcs, dispatched_pcs" },
  stones: { label: "Stones", page: "/stones", columns: "stone, rough_carats_in, polished_carats_out, stock_pcs" },
  qc: { label: "QC log", page: "/quality", columns: "date, defect, stage, pcs, order_id, note" },
  tasks: { label: "Follow-up calls", page: "/tasks", columns: "contact_number, naam, kaam, deadline, pichla_update" },
};

export default async function SetupPage() {
  const db = await getDb();
  const discovered = await Promise.all(
    db.sources.map(async (s) => {
      try {
        return { id: s.id, ...(await discoverTabs(s.spreadsheetId)), error: null as string | null };
      } catch (e) {
        return { id: s.id, title: "", tabs: [], error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  const disc = Object.fromEntries(discovered.map((d) => [d.id, d]));
  const photos = photoSyncAvailable() ? await photoStatus(db) : {};
  // One line per spreadsheet, even when it is linked for two pages.
  const distinct = [...new Map(db.sources.map((s) => [s.spreadsheetId, s])).values()];
  const privacy = await Promise.all(distinct.map(async (source) => ({ source, privacy: await sheetPrivacy(source.spreadsheetId) })));

  return (
    <>
      <PageHeader
        eyebrow="Setup"
        title="Data & setup"
        subtitle="Which Google Sheets feed the live pages, your own records (import, export, clear the samples), and the open items from the chat history."
        actions={<ActionButton action={refreshSheets}>Refresh sheets</ActionButton>}
      />

      <Card
        title="Linked Google Sheets"
        subtitle="Read live (refreshed every 5 minutes, or with Refresh). The dashboard only reads them; it never changes a sheet."
        actions={
          <FormDialog trigger="+ Link a sheet" triggerClassName="btn btn-primary btn-sm" title="Link a Google Sheet" action={addSource}>
            <Grid>
              <Field label="Sheet link" name="url" required placeholder="https://docs.google.com/spreadsheets/d/…" span2 />
              <SelectField
                label="Use it for"
                name="kind"
                span2
                options={[
                  { value: "silver", label: "Silver batches (order batch tabs)" },
                  { value: "brass", label: "Brass batches (order batch tabs)" },
                  { value: "jobwork", label: "Job workers (replaces the current job-work sheet)" },
                  { value: "sampling", label: "Sampling (replaces the current sampling sheet)" },
                ]}
              />
              <Field label="Name to show (optional)" name="label" span2 />
            </Grid>
          </FormDialog>
        }
        pad={false}
      >
        <div className="divide-y divide-line">
          {db.sources.map((s) => (
            <SourceRow key={s.id} source={s} found={disc[s.id]} photos={photos[s.spreadsheetId]} />
          ))}
        </div>
      </Card>

      <SheetPrivacyCard sheets={privacy} account={googleAccount()} />

      <Card className="mt-5" title="Your records" subtitle="These started as the demo's sample data. Import your own CSV (export first to get the right columns), or clear the samples and add entries by hand." pad={false}>
        <div className="divide-y divide-line">
          {SAMPLE_COLLECTIONS.map((c) => {
            const info = COLLECTION_INFO[c];
            const count = (db[c] as unknown[]).length;
            return (
              <div key={c} className="grid gap-3 px-5 py-4 lg:grid-cols-[220px_1fr]">
                <div>
                  <a href={info.page} className="font-medium hover:underline">
                    {info.label}
                  </a>
                  <div className="mt-1 text-[13px] text-ink-2">
                    {num(count)} rows · {db.meta.sample[c] ? <StatusPill tone="warning">Sample data</StatusPill> : <StatusPill tone="good">Your data</StatusPill>}
                  </div>
                </div>
                <div className="space-y-2">
                  <UploadForm
                    action={importCsv.bind(null, c)}
                    label="Import CSV"
                    hint={
                      <>
                        Columns: <code className="text-[11px]">{info.columns}</code>
                      </>
                    }
                  >
                    <select name="mode" className="input max-w-[200px] py-1 text-sm" defaultValue="append">
                      <option value="append">Add to the list</option>
                      <option value="replace">Replace the whole list</option>
                    </select>
                  </UploadForm>
                  <div className="flex flex-wrap gap-2">
                    <DownloadLink href={`/export/${c}`}>
                      Export CSV
                    </DownloadLink>
                    {db.meta.sample[c] && (
                      <ActionButton
                        action={clearSample.bind(null, c)}
                        confirmText={`Remove all ${count} sample rows from ${info.label}?`}
                        className="btn btn-sm btn-danger"
                      >
                        Clear sample data
                      </ActionButton>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Open items" subtitle="Waiting on a decision or a file">
          <ul className="space-y-2">
            {db.openItems.map((it) => (
              <li key={it.id} className="flex items-start gap-2 text-sm">
                <ActionButton action={toggleOpenItem.bind(null, it.id)} className="btn btn-sm" title={it.done ? "Mark not done" : "Mark done"}>
                  {it.done ? "✓" : "○"}
                </ActionButton>
                <span className={`flex-1 pt-1 ${it.done ? "text-ink-3 line-through" : ""}`}>{it.text}</span>
                <ActionButton action={deleteOpenItem.bind(null, it.id)} className="btn btn-sm btn-ghost btn-danger" confirmText="Delete this item?">
                  ✕
                </ActionButton>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <FormDialog trigger="+ Add item" triggerClassName="btn btn-sm" title="Add an open item" action={addOpenItem}>
              <Field label="Item" name="text" required span2 />
            </FormDialog>
          </div>
        </Card>

        <Card title="How the live pages count" subtitle="Choices agreed in the chat; each can be changed">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2">
            <li>Silver vs brass is decided by file: the Brass sheet feeds Brass; the other two feed Silver.</li>
            <li>Brass counts only rows marked BRASS in METAL (the tabs carry ~1,100 leftover silver template rows). Untick “Brass rows only” to count all.</li>
            <li>A line is ordered when its ORDER cell is above 0. Rows with #REF! in ORDER are skipped and counted on the page.</li>
            <li>A SKU&apos;s furthest step is the last of the 13 step columns with anything written in it, for any part.</li>
            <li>Payment due is the sheet&apos;s own TOTAL row, so it includes each job worker&apos;s old balance.</li>
            <li>Findings needed come from the totals row at the top of each batch tab.</li>
            <li>SKU photos come from each sheet&apos;s Excel download (the only export that keeps pictures pasted into cells), once a day.</li>
          </ul>
          <div className="mt-4 border-t border-line pt-4">
            <ActionButton
              action={restoreDemo}
              confirmText="Put back all the demo's sample orders, weekly output, stones, QC entries and calls? Your current entries in those lists will be replaced."
              className="btn btn-sm btn-danger"
            >
              Restore demo sample data
            </ActionButton>
          </div>
        </Card>
      </div>
    </>
  );
}

function SourceRow({
  source: s,
  found,
  photos,
}: {
  source: Source;
  found?: { title: string; tabs: { gid: string; name: string }[]; error: string | null };
  photos?: SheetPhotoStatus;
}) {
  const picked = new Set(s.tabs.map((t) => t.gid));
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <a className="font-medium hover:underline" href={sheetUrl(s.spreadsheetId)} target="_blank" rel="noreferrer">
            {s.label} ↗
          </a>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-2">{KIND_LABEL[s.kind]}</span>
          {s.kind === "brass" && s.metalFilter && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-2">BRASS rows only</span>}
        </div>
        {found?.title && found.title !== s.label && <div className="text-xs text-ink-3">Google title: {found.title}</div>}
        <div className="mt-1.5 text-[13px] text-ink-2">
          {s.tabs.length ? (
            <>
              {s.kind === "jobwork" ? "Tab: " : `${s.tabs.length} tabs: `}
              {s.tabs.map((t) => t.name.trim()).join(" · ")}
            </>
          ) : (
            <StatusPill tone="warning">No tabs picked yet</StatusPill>
          )}
        </div>
        {photos && (
          <div className="mt-1 text-[12.5px] text-ink-3">
            Photos: <SheetPhotoLine s={photos} />
          </div>
        )}
        {found?.error && (
          <div className="mt-1.5">
            <StatusPill tone="critical">{found.error}</StatusPill>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        {found && found.tabs.length > 0 && (
          <FormDialog
            trigger="Choose tabs"
            triggerClassName="btn btn-sm"
            title={`Tabs to show from ${s.label}`}
            description={
              s.kind === "jobwork"
                ? "Pick the one job-work tab (BRASS JOB-WORK layout)."
                : s.kind === "sampling"
                  ? "Tick the tabs to show on the Sampling page. The INNOV SAMPLING tracker and the stone tabs get their own views; others show as tables."
                  : "Tick each order batch tab to list in the batch dropdown. New tabs appear here as soon as they are added to the sheet."
            }
            action={setSourceTabs.bind(null, s.id)}
          >
            <div className="space-y-1.5">
              {found.tabs.map((t) => (
                <label key={t.gid} className="flex items-center gap-2 text-sm">
                  <input type={s.kind === "jobwork" ? "radio" : "checkbox"} name="tab" value={t.gid} defaultChecked={picked.has(t.gid)} />
                  <input type="hidden" name={`name-${t.gid}`} value={t.name} />
                  {t.name.trim() || "(unnamed)"}
                </label>
              ))}
              {s.kind === "brass" && (
                <label className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-sm">
                  <input type="checkbox" name="brassOnly" defaultChecked={!!s.metalFilter} /> Brass rows only (METAL = BRASS)
                </label>
              )}
            </div>
          </FormDialog>
        )}
        <ActionButton action={deleteSource.bind(null, s.id)} confirmText={`Unlink ${s.label}? The sheet itself is not touched.`} className="btn btn-sm btn-ghost btn-danger">
          Unlink
        </ActionButton>
      </div>
    </div>
  );
}
