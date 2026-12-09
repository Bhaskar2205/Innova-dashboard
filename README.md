# Innov Creation · Production dashboard

A Next.js dashboard for Innov Creation (jewellery manufacturing, Jaipur), built from the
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

- `data/db.json`: everything you enter in the dashboard. Back this file up.
- `data/photos/` and `data/photos.json`: product photos saved by "Sync photos".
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
  photo is matched to its row's SKU (batch tabs) or Sr number (job-work tab).

## Before putting it online

This version is made for one office computer. Before hosting it for several people:

1. Add a login. Anyone who can open the address can change the data.
2. Move `data/db.json` to a real database (the file store is in `src/lib/db.ts`).
   Hosts like Vercel don't keep files between requests.
