import { headers } from "next/headers";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { photoStatus, photoSyncAvailable, type SheetPhotoStatus } from "@/lib/photos";
import { SheetPhotoLine } from "@/components/photo-status";
import { SheetPrivacyCard } from "@/components/sheet-privacy";
import { RobotCheckCard } from "@/components/robot-check-card";
import { AgentNotifyCard } from "@/components/agent-notify-card";
import { agentReady } from "@/lib/agent/run";
import { emailStatus, hideEmail, notifyAddresses } from "@/lib/notify";
import { discoverTabs, sheetPrivacy, sheetUrl } from "@/lib/sheets/fetch";
import { num } from "@/lib/format";
import { canWriteSheets, googleAccount, serviceEmail } from "@/lib/google";
import { robotCheckStatus } from "@/lib/recaptcha";
import { staffCan } from "@/lib/staff-access";
import { bolnaReady } from "@/lib/alerts";
import { departmentsOf } from "@/lib/sheet-data";
import { SAMPLE_COLLECTIONS, type DB, type SampleCollection, type Source } from "@/lib/types";
import { Card, PageHeader, StatusPill, DownloadLink } from "@/components/ui";
import { ActionButton, CopyButton, FormDialog, UploadForm } from "@/components/client";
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
  runAlertsNow,
  saveDepartments,
  setSourceTabs,
  toggleOpenItem,
} from "@/app/actions";
import { EntryForm } from "@/components/portal-forms";
import { LiveSheets } from "@/components/live-sheets";
import { requireOwner } from "@/lib/viewer";

const KIND_LABEL = { jobwork: "Job workers page", silver: "Silver batches page", brass: "Brass batches page", sampling: "Sampling page", expenses: "Expenses (page removed)", attendance: "Attendance page" } as const;

const COLLECTION_INFO: Record<SampleCollection, { label: string; columns: string; page: string }> = {
  orders: {
    label: "Orders",
    page: "/orders",
    columns: "order_id, client, country, product, metal, stone, stones_per_pc, qty_pcs, order_value_inr, order_date, due_date, stage_no, status, notes",
  },
  weekly: { label: "Weekly output", page: "/production", columns: "week_start, cast_pcs, set_pcs, qc_passed_pcs, qc_rejected_pcs, dispatched_pcs" },
  stones: { label: "Stones", page: "/stones", columns: "stone, rough_carats_in, polished_carats_out, stock_pcs" },
  qc: { label: "QC log", page: "/quality", columns: "date, defect, stage, pcs, order_id, note" },
  tasks: { label: "Follow-up calls", page: "/tasks", columns: "contact_number, naam, kaam, deadline, pichla_update" },
};

export default async function SetupPage() {
  await requireOwner();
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

  // Every address people sign in on, as reCAPTCHA wants them (no https://, no port).
  const addresses = [...new Set([(await headers()).get("host")?.split(":")[0], process.env.STAFF_DOMAIN, process.env.CLIENT_DOMAIN].flatMap((a) => a?.trim() || []))];

  return (
    <>
      <PageHeader
        eyebrow="Setup"
        title="Data & setup"
        subtitle="Which Google Sheets feed the live pages, your own records (import, export, clear the samples), and the open items from the chat history."
        actions={<ActionButton action={refreshSheets.bind(null, undefined)}>Refresh sheets</ActionButton>}
      />

      <Card
        title="Linked Google Sheets"
        subtitle="Pages open at once with the last figures and check Google in the background, so a change in a sheet shows within about 2 minutes, or straight away with Refresh. A sheet only changes when you or staff you allow edit it here."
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
                  { value: "attendance", label: "Attendance (every tab shown on the Attendance page)" },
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

      <RobotCheckCard status={robotCheckStatus(db)} addresses={addresses} />

      <AgentNotifyCard claude={agentReady()} email={emailStatus()} sendingTo={notifyAddresses().map(hideEmail)} />

      <SamplingUpdatesCard db={db} />

      <DepartmentsCard db={db} />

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
      <LiveSheets />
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
              {s.tabs.length === 1 ? "Tab: " : `${s.tabs.length} tabs: `}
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
                ? "Tick every tab to show on the Job workers page, each with its own tab button. Tabs in the BRASS JOB-WORK layout get the job worker summary; every tab can be seen and changed as a sheet there."
                : s.kind === "sampling"
                  ? "Tick the tabs to show on the Sampling page. The INNOV SAMPLING tracker and the stone tabs get their own views; others show as tables."
                  : s.kind === "attendance"
                    ? "Tick the tabs to show on the Attendance page, one tab at a time with its own tab button."
                  : s.kind === "expenses"
                    ? "This sheet was linked for the Expenses page, which is now Attendance. Remove it, or link the attendance sheet."
                  : "Tick each order batch tab to list in the batch dropdown. New tabs appear here as soon as they are added to the sheet."
            }
            action={setSourceTabs.bind(null, s.id)}
          >
            <div className="space-y-1.5">
              {found.tabs.map((t) => (
                <label key={t.gid} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="tab" value={t.gid} defaultChecked={picked.has(t.gid)} />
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

/**
 * Staff updates to the sampling sheet need a Google service account (lib/google).
 * Shows whether it is set up, and the steps when it isn't.
 */
function SamplingUpdatesCard({ db }: { db: DB }) {
  const on = canWriteSheets();
  const email = serviceEmail();
  const sheet = db.sources.find((s) => s.kind === "sampling");
  const allowed = db.staff.filter((s) => s.active && staffCan(s, "sampling")).map((s) => s.name);
  return (
    <Card
      id="sampling-updates"
      className="mt-5"
      title="Staff updates to the sampling sheet"
      subtitle="Staff you give Sampling to on Staff access can move samples to the next step, mark them delivered and write notes from the staff portal. Each save goes straight into the sampling sheet."
      actions={on ? <StatusPill tone="good">Switched on</StatusPill> : <StatusPill tone="warning">Not set up yet</StatusPill>}
    >
      {on ? (
        <div className="space-y-3 text-[13.5px]">
          <div className="flex flex-wrap items-center gap-2">
            <span>The app saves to Google as</span>
            <code className="rounded-md bg-surface-2 px-2 py-0.5 text-[12.5px]">{email}</code>
            <CopyButton text={email} />
          </div>
          <p>
            This address must be an <b>Editor</b> of the sampling sheet
            {sheet && (
              <>
                {" "}
                (
                <a className="underline" href={sheetUrl(sheet.spreadsheetId)} target="_blank" rel="noreferrer">
                  open the sheet ↗
                </a>
                , press Share and add it)
              </>
            )}
            . If it isn&apos;t, staff see &ldquo;Google refused&rdquo; when they save.
          </p>
          <p>
            Allowed to update: <b>{allowed.length ? allowed.join(", ") : "nobody yet"}</b>. Give it to a person on{" "}
            <Link className="underline" href="/access">
              Staff access
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="text-[13.5px]">
          <p>
            Do the steps under{" "}
            <a className="underline" href="#privacy">
              Keep your sheets private
            </a>{" "}
            once (about 10 minutes). They give the dashboard its own Google address. Then share the sampling sheet with that address as <b>Editor</b>.
          </p>
          <p className="mt-3 text-ink-2">Until then, staff with sampling access can see every sample but can&apos;t save changes.</p>
        </div>
      )}
    </Card>
  );
}

/** The Bolna agent for department calls. Bolna fills each {{word}} from the call. */
const DEPT_AGENT_PROMPT = `आप Innov Creation की AI असिस्टेंट हैं। आप {{department}} विभाग के {{person_name}} जी को उन SKU के बारे में कॉल कर रही हैं जो इस विभाग में अपनी समय-सीमा ({{day_limit}} दिन) के पास हैं या उससे ज़्यादा समय से रुके हुए हैं।

समय-सीमा के पास वाले SKU ({{due_count}}): {{due_skus}}
समय-सीमा से ज़्यादा रुके हुए SKU ({{late_count}}): {{late_skus}}

कॉल ऐसे करें:
1. बताएँ कि आप Innov Creation की AI असिस्टेंट हैं और {{department}} के SKU के बारे में कॉल किया है।
2. पहले रुके हुए SKU एक-एक करके बताएँ (अगर हैं), फिर समय-सीमा के पास वाले।
3. हर SKU के लिए पूछें कि वह कब तक अगले स्टेप में चला जाएगा और कोई दिक्कत तो नहीं।
4. उनके जवाब छोटे में दोहराकर पक्का करें।
5. धन्यवाद बोलकर कॉल खत्म करें।

नियम:
- हिंदी में, छोटे वाक्यों में और विनम्रता से बात करें। सामने वाला अंग्रेज़ी मिलाकर बोले, तो आप भी वैसे ही बोलें।
- अगर कोई सूची "none" है, तो उसके बारे में कुछ न बोलें।
- पैसे, नए वादे या किसी फ़ैसले की बात खुद न करें। ऐसा कुछ पूछा जाए तो कहें कि आप मालिक को बता देंगी।
- कॉल 3–4 मिनट से लंबी न करें। व्यक्ति व्यस्त हो तो पूछें कि दोबारा कब कॉल करें।`;

const DEPT_WELCOME = "नमस्ते {{person_name}} जी, मैं Innov Creation की AI असिस्टेंट बोल रही हूँ, {{department}} के कुछ SKU के बारे में। क्या दो मिनट बात हो सकती है?";

/**
 * Departments: which steps belong to each, how many days an SKU may stay, and who is
 * called. The morning check runs each day; on an SKU's second last allowed day and every
 * day it's late, that person gets a call task and, with Bolna set up, a call at 10:00
 * listing the SKUs.
 */
function DepartmentsCard({ db }: { db: DB }) {
  const deps = departmentsOf(db);
  const rows = [...deps, { id: "", name: "", steps: [], days: 0, person: "", phone: "" }];
  const last = db.alerts?.log?.[0];
  return (
    <Card
      id="departments"
      className="mt-5"
      title="Departments, day limits and morning calls"
      subtitle="An SKU's clock starts on its STEP DATE, the day it entered its department. At 10:00 on its second last allowed day, and every day it's late, the department's person gets a call with the list of SKUs, and a task goes on Follow-up calls. With a 1-day limit, the call comes on the last day."
      actions={bolnaReady() ? <StatusPill tone="good">Bolna calls on</StatusPill> : <StatusPill tone="warning">Calls: tasks only</StatusPill>}
    >
      <EntryForm action={saveDepartments} submitLabel="Save departments" onDone="keep">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[13.5px]">
            <thead>
              <tr className="text-left text-[12px] text-ink-3">
                <th className="py-1.5 pr-2 font-medium">Department</th>
                <th className="py-1.5 pr-2 font-medium">Steps (comma separated, as in the STEP dropdown)</th>
                <th className="py-1.5 pr-2 font-medium">Max days</th>
                <th className="py-1.5 pr-2 font-medium">Responsible person</th>
                <th className="py-1.5 font-medium">Mobile</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d, i) => (
                <tr key={d.id || `new-${i}`} className="align-top">
                  <td className="py-1 pr-2">
                    <input type="hidden" name={`dep-${i}-id`} value={d.id} />
                    <input className="input" name={`dep-${i}-name`} defaultValue={d.name} placeholder={d.id ? "" : "Add a department"} />
                  </td>
                  <td className="py-1 pr-2">
                    <input className="input" name={`dep-${i}-steps`} defaultValue={d.steps.join(", ")} />
                  </td>
                  <td className="w-[90px] py-1 pr-2">
                    <input className="input" type="number" min={0} name={`dep-${i}-days`} defaultValue={d.days || ""} />
                  </td>
                  <td className="py-1 pr-2">
                    <input className="input" name={`dep-${i}-person`} defaultValue={d.person} placeholder="Name" />
                  </td>
                  <td className="py-1">
                    <input className="input" name={`dep-${i}-phone`} defaultValue={d.phone} placeholder="98xxxxxxxx" inputMode="tel" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[12.5px] text-ink-3">To remove a department, clear its name. Steps after the last department (Shipped, Delivered) have no limit.</p>
      </EntryForm>

      <div className="mt-5 border-t border-line pt-4 text-[13.5px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-ink-2">{last ? `Last check: ${last.text}` : "The morning check hasn't run yet. It runs each morning, and the calls go out at 10:00."}</span>
          <ActionButton action={runAlertsNow} className="btn btn-sm" confirmText="Run the check now? Each department with SKUs on their second last day or late gets a call task, and a call if Bolna is set up (at 10:00 if it's earlier than that, otherwise straight away).">
            Run the check now
          </ActionButton>
        </div>
        {!bolnaReady() && (
          <details className="mt-3">
            <summary className="cursor-pointer text-accent">Switch on automatic calls (Bolna)</summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-ink-2">
              <li>
                In Bolna, make a new agent for these calls (keep your follow-up agent as it is). Paste this prompt and welcome message; the app fills in each {"{{word}}"} for every call.
                <div className="mt-2 flex flex-wrap gap-2">
                  <CopyButton text={DEPT_AGENT_PROMPT} label="Copy prompt" />
                  <CopyButton text={DEPT_WELCOME} label="Copy welcome message" />
                </div>
                <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-[12.5px] leading-relaxed">{DEPT_AGENT_PROMPT}</pre>
              </li>
              <li>Copy the agent&apos;s ID and, under Developers, create an API key.</li>
              <li>
                In Vercel → this project → Settings → Environment Variables, add <code>BOLNA_API_KEY</code> and <code>BOLNA_AGENT_ID</code>. Optionally add <code>CRON_SECRET</code> (any long random
                text) so only Vercel can start the morning check. Then Deployments → Redeploy.
              </li>
            </ol>
          </details>
        )}
      </div>
    </Card>
  );
}
