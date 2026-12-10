# Innov Creaton · Production dashboard

A Next.js dashboard for Innov Creaton (jewellery manufacturing, Jaipur), built from the
"Innov Creation chat history" (3 to 9 Dec 2026). It brings the Google Sheets you already
keep into one place and lets you manage orders, production, stones, quality checks and
follow-up calls.

## Run it

```bash
npm install                  # first time only
cp .env.example .env.local   # first time only: paste your Google Sheet links in .env.local
npm run dev                  # then open http://localhost:3000
```

The sheet links live only in `.env.local`, which is never committed, so the sheets stay
private even though this code is public. After the first run you can add, change or
remove sheets on **Data & setup**.

For everyday use on the office computer, `npm run build && npm start` is faster.

## Pages

| Page | Data | What you can do |
| --- | --- | --- |
| Overview | Mixed | Headline figures, weekly output, job workers, stage load, late orders, open items |
| Sampling | Live: Google Sheets | Samples in progress per brand and step, ready to ship, delivered each month, stones needed, and the sheet's other tabs |
| Silver batches | Live: Google Sheets | Pick a batch tab: progress through the 13 steps, weights and loss, findings needed, SKU list with photos |
| Brass batches | Live: Google Sheets | The same, counting only rows marked BRASS |
| Job workers | Live: Google Sheets | Totals, one tab per job worker, payment due incl. old balance, every line with photos, "Add call" |
| Product photos | Live: Google Sheets | Photo gallery of every SKU; **Sync photos from sheets** to refresh |
| Orders | Your data | Add, edit, delete, move to the next stage, filter, export |
| Production | Your data | 10 stages with capacity and load; log weekly output |
| Stones | Your data | Stock vs what open orders still need; stock in/out log |
| Quality | Your data | Log QC rejects; rejects by cause; weekly rejection rate |
| Follow-up calls | Your data | Task list for the Bolna AI calling agent: download for Bolna, upload Bolna's report |
| Data & setup | Settings | Link sheets and pick tabs, import/export CSV, clear sample data, open items |

Orders, weekly output, stones, QC and calls start with the demo's **sample data**. On
**Data & setup** you can import your own CSV (export first to get the right columns) or
clear the samples.

## Where the data lives

- Everything you enter in the dashboard is kept in one of two places:
  - **On the office computer:** `data/db.json`. Back this file up.
  - **Online, with a database connected:** an Upstash Redis database (see
    [Put it online](#put-it-online)). Copy the same `KV_REST_API_URL` and
    `KV_REST_API_TOKEN` into `.env.local` and the office computer uses that database
    too, so both show the same entries.
- `data/photos/` and `data/photos.json`: product photos saved by "Sync photos". This only
  works on the office computer for now.
- Google Sheets are read live and never written to. They must be shared as
  **"Anyone with the link can view"**. Figures refresh every 5 minutes, or straight away
  with **Refresh**.

## How the live pages count

- Silver vs brass is decided by file. New batch tabs (December onwards) show up under
  Data & setup → Choose tabs as soon as they're added to the sheet.
- A line counts as ordered when its ORDER cell is above 0. Rows with `#REF!` are skipped.
- A SKU's furthest step is the last of the 13 step columns with anything written in it.
- Payment due is the sheet's own TOTAL row, so it includes each job worker's old balance.
- "Still with job workers" is the net of the sheet's *Pending To Receive* column.
- Photos come from Google's Excel export, which keeps pictures pasted into cells. Each
  photo is matched to its row's SKU (batch tabs) or Sr number (job-work tab). The
  sampling sheet is skipped: its Excel export is over 500 MB.
- Sampling: a sample is *delivered* when DELIVERY says DELIVERED; *cancelled*, *ignored* or
  *hidden* for CANCEL, IGNORE or HIDE; otherwise it is *ready to ship* when every step
  column (CAD … ENAMEL) says READY or NA, and *in progress* until then. A name in a step
  column (a designer or vendor) means that step is being worked on. Delivery dates
  without a year are taken as the latest such date up to today.

## Put it online

These steps are for Vercel.

1. **Import the project from GitHub.** Under **Settings → Environment Variables**, add the
   five `SHEET_` links from your `.env.local` (job work, two silver sheets, brass, sampling).
2. **Set a password.** Add `DASHBOARD_PASSWORD` with a password of your choice.
   Everyone then signs in once per device, for 30 days. Changing the password signs
   everyone out. Online, the dashboard stays locked until this is set, because its pages
   show job workers' phone numbers and payments.
3. **Connect a database.** Go to **Storage → Create → Upstash (Redis)**, choose the free
   plan, and connect it to this project. This adds `KV_REST_API_URL` and
   `KV_REST_API_TOKEN`. Without a database, pages still load, but they show a warning
   that changes are not being kept.
4. **Redeploy.** Go to **Deployments → ⋯ → Redeploy**. Environment variables only take
   effect on a new deployment.
5. **Optional: turn off Vercel's own login.** Under **Settings → Deployment Protection**,
   turn off **Vercel Authentication** so staff without a Vercel account can open the site.
   The dashboard password above still protects it.

Photo sync downloads more than 100 MB per sheet and stores the pictures on disk, so it
stays on the office computer. The online site shows every other page live.
