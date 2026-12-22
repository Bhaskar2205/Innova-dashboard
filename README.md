# Innov Creaton · Production dashboard

A Next.js dashboard for Innov Creaton (jewellery manufacturing, Jaipur), built from the
"Innov Creation chat history" (3 to 9 Dec 2026). It brings the Google Sheets you already
keep into one place and lets you manage orders, production, stones, inventory, quality
checks and follow-up calls.

It has **three doors into one system**:

| Door | Address | Who | Signs in with |
| --- | --- | --- | --- |
| Owner dashboard | `/` (the main address) | You | The dashboard password |
| Staff portal | `/staff`, or its own domain | Workshop staff, on their phones | Their name + a 6-digit PIN |
| Client portal | `/portal`, or its own domain | Your clients (brands) | A login ID + password |

All three share one database: what staff enter and what clients send shows up in your
dashboard straight away, and your replies show up in the client portal. The
**How portals work** page in the dashboard explains it with your real addresses.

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
| Silver batches | Live: Google Sheets | Pick a batch tab: progress through the 13 steps, weights and loss, findings needed, SKU list with photos. Click SKUs ordered, Pieces ordered, Not started, Pending (not shipped yet) or Shipped for those SKUs one by one; **Silver in each department** shows the grams at each step, for the batch or all batches |
| Brass batches | Live: Google Sheets | The same, counting only rows marked BRASS |
| Job workers | Live: Google Sheets | Totals, one tab per job worker, payment due incl. old balance, every line with photos, "Add call" |
| Product photos | Live: Google Sheets | Photo gallery of every SKU; click a photo for its SKU code and weights (read live from the batch sheets); **Sync photos from sheets** to refresh |
| Job cards | Live: Google Sheets + your data | Pick a batch, an order date and an SKU: a card for one A4 page with only that date's lines (landscape; portrait when it is too long for landscape, shrunk to fit if needed). Above the parts: the SKU's photo, SKU number, order date, brand, collection, dye no, total silver, metal finding and components (stone + enamel) weights, order qty, delivery and issue dates. Each part: photo, qty, order, wax qty, casting weight, casting qty, date and an empty column to write the step it is at. Then stone details. The owner types what the sheets don't hold and saves; staff given Job cards see and print it without rates, amounts or values |
| Expenses | Live: Google Sheets | Every row of the expense sheet (linked "for Expenses" on Data & setup): date, purpose, price, type, department, name and any other columns, filtered by month, type, department, name or a search; totals by type, department, month and payee; salaries; job-work payments owed and paid from the job-work sheet |
| Orders | Your data | Add, edit, delete, move to the next stage, filter, export |
| Production | Your data | 10 stages with capacity and load; log weekly output |
| Stones | Your data | Stock vs what open orders still need; stock in/out log |
| Quality | Your data | Log QC rejects; rejects by cause; weekly rejection rate |
| Inventory | Your data | Workshop stock (metal, stones, findings, plating, packaging, tools): received, issued, counted; running-low list; full history |
| Clients & requests | Portals | Requests from clients (reply, turn into an order); give clients a login and choose which orders and samples they see |
| Staff access | Portals | Per person: switch dashboard tabs on or off, and choose their Google Sheets (no access, see only, chosen columns, everything) |
| Staff & entries | Portals | Give staff a PIN; see who entered what, and when |
| How portals work | Guide | The three doors, your addresses, step-by-step setup, who can see what |
| Follow-up calls | Your data | Task list for the Bolna AI calling agent: download for Bolna, upload Bolna's report |
| Shipments | Your data | Parcels sent with Trackon: AWB number, date, who it went to, what was in it; **Track** opens its latest scans; mark picked up, delivered or returned |
| Data & setup | Settings | Link sheets and pick tabs, import/export CSV, clear sample data, open items |

Orders, weekly output, stones, QC and calls start with the demo's **sample data**. On
**Data & setup** you can import your own CSV (export first to get the right columns) or
clear the samples.

## Job cards

A job card is one SKU of one batch tab, for one order date. Its parts are the SKU's rows in
that tab, in sheet order (rows naming it in BRAND SKU or INNOV CREATON SKU, plus part rows that
leave BRAND SKU empty but repeat its INNOV CREATON SKU), ordered on the chosen date; *All dates*
puts every line on one card. The order date is the tab's ORDER DATE column, or the DATE column
before ORDER (the DATE after the wax step is the casting date). The sheet writes it on an SKU's
first row; its part rows below take that date. A row with no order date takes the date in the
batch tab's name (SH 30 NOV → 30 Nov). Delivery and issue dates come from a DELIVERY or ISSUE
DATE column when the tab has one, else the owner types them on the card. Each part's photo is
the picture in that row's IMAGE column, kept by the photo fetch (a part without its own picture
shows the SKU's picture: the sheets put one picture on an SKU's first row). What the owner types
is kept by SKU and order date; a date's card starts from the SKU's card until it is saved.

A card prints on one A4 page: landscape, or portrait (the weights under the details) when it is
too long for landscape, shrunk to fit (down to 55%) when it is too long even for portrait. The
Print button says which; Ctrl+P decides the same way. Worked out on the card:
net wt = gross − beads − less; metal amt = net wt × (1 + wastage %) × metal rate; labour amt =
net wt × lab / gm; est value = metal + labour + stone values (wt × rate). Lines whose item names
DIA, CZ or MOISS count as diamonds.

## Printing

Any page prints on its own, without the menu or buttons, with the date and time of printing in
small type at the bottom: `18-12-2026, TIME: 15-37-05`. Chrome and Edge put it in the bottom
margin of every page; other browsers print it once, after the last line.

## Where the data lives

- Everything you enter in the dashboard is kept in one of two places:
  - **On the office computer:** `data/db.json`. Back this file up.
  - **Online, with a database connected:** an Upstash Redis database (see
    [Put it online](#put-it-online)). Copy the same `KV_REST_API_URL` and
    `KV_REST_API_TOKEN` into `.env.local` and the office computer uses that database
    too, so both show the same entries.
- Product photos are downloaded from the sheets and kept with the data (in `data/photos/`
  on the office computer, or in the database online). Online they refresh every night, and
  during the day whenever a page with photos is opened and a sheet's photos are over 4 hours old.
- Google lets the dashboard's Google account read sheets 60 times a minute, for everyone
  together; past that, sheet pages used to turn read-only. Reads are now counted and kept
  under it: sheet pages share one reading of a tab for 30 seconds, a cell save reads only the
  header and its row (once) and puts Google's answer into that shared copy, and background
  checks of kept copies stop at 25 reads a minute so pages being opened always have room
  (beyond that, copies are read through the CSV download, which isn't counted). If Google is
  still busy, a sheet page stays editable from a copy up to 10 minutes old: each save checks
  the cell in Google first, so nothing changed meanwhile is overwritten.
- Google Sheets are read live. Pages open at once from the last copy of each sheet, kept
  with your data (in the online database, or in `data/sheets/` on the office computer). If
  that copy is more than 2 minutes old, the open page checks Google in the background and
  shows the new figures by itself. A page left open checks again every 2 minutes while it is
  on screen (never while someone is typing in a box). **Refresh** checks straight away. Only a sheet that was
  never opened before has to be waited for. Sheets change only when someone edits them here: on the
  [sheet pages](#sheet-pages-synced-with-google), or staff you allow updating the sampling
  sheet (see [Staff updates to the sampling sheet](#staff-updates-to-the-sampling-sheet)).
  A sheet can be read in one of two ways:
  - **Private (recommended):** the dashboard has its own Google account (a service
    account). Put its whole JSON key in `GOOGLE_SERVICE_ACCOUNT_KEY`, share each sheet with
    its email (Viewer to read, Editor to change it from here), then set the sheet to
    Restricted. **Data & setup → Keep your sheets private** has the steps and shows each
    sheet's status.
  - **Link sharing:** without that key, sheets must be shared as "Anyone with the link can
    view", which means anyone who gets the link can open them.

## How the live pages count

- Silver vs brass is decided by file. New batch tabs (December onwards) show up under
  Data & setup → Choose tabs as soon as they're added to the sheet.
- A line counts as ordered when its ORDER cell is above 0. Rows with `#REF!` are skipped.
- A SKU's furthest step is the last of the 13 step columns with anything written in it.
- The header row of a batch tab is the last of its first 15 rows naming ORDER, a WAX step and
  DYE NO (some tabs keep an older header row above the real one). H1 and H2 count as
  Handover 1 and 2. A part line with BRAND SKU empty but the same INNOV CREATON SKU as the
  line above belongs to the SKU above.
- **Metal in each department** is the casting weight of the SKUs whose furthest step is that
  step (shipped weight for Shipped). Wax injection and tree cleaning hold wax, not metal. SKUs
  past casting with no casting weight are counted and named, not guessed. On Silver, lines
  marked BRASS in a silver tab are left out of the grams.
- **SKU weights** (product photo large view) are the tab's own weight columns before ORDER
  (TOTAL SKU WT, STONE WT., ENAMEL WT, TOTAL SILVER WT, …) as each tab names them, summed over
  the SKU's lines, plus its casting and shipped weights. Columns left empty in the sheet aren't shown.
- Payment due is the sheet's own TOTAL row, so it includes each job worker's old balance.
- "Still with job workers" is the net of the sheet's *Pending To Receive* column.
- Photos placed over cells come from Google's Excel export, which keeps them anchored to
  their cell. Pictures put *in* a cell (Insert → Image → Image in cell) are not in that export,
  so for a tab whose export has none, they come from the tab's web view, one link per row.
  Each photo is matched to its row's SKU (batch tabs) or Sr number (job-work tab). The
  sampling sheet is too big for the export (over 500 MB), so its photos always come from each
  tab's web view.
- Sampling: a sample is *delivered* when DELIVERY says DELIVERED; *cancelled*, *ignored* or
  *hidden* for CANCEL, IGNORE or HIDE; otherwise it is *ready to ship* when every step
  column (CAD … ENAMEL) says READY or NA, and *in progress* until then. A name in a step
  column (a designer or vendor) means that step is being worked on. Delivery dates
  without a year are taken as the latest such date up to today.

## Put it online

These steps are for Vercel.

1. **Import the project from GitHub.** Under **Settings → Environment Variables**, add the
   five `SHEET_` links from your `.env.local` (job work, two silver sheets, brass, sampling).
2. **Set a password.** Add `DASHBOARD_PASSWORD` with a password of your choice. On the
   sign-in page, the username **owner** with this password is the main sign-in.
   Everyone then signs in once per device, for 30 days. Changing the password signs
   everyone out (admins too). Online, the dashboard stays locked until this is set,
   because its pages show job workers' phone numbers and payments.
   Also add `SUPER_ADMIN_PASSWORD` (a different password only you know) to use
   **Super admin** (see below).
3. **Connect a database.** Go to **Storage → Create → Upstash (Redis)**, choose the free
   plan, and connect it to this project. This adds `KV_REST_API_URL` and
   `KV_REST_API_TOKEN`. Without a database, pages still load, but they show a warning
   that changes are not being kept.
4. **Redeploy.** Go to **Deployments → ⋯ → Redeploy**. Environment variables only take
   effect on a new deployment.
5. **Optional: turn off Vercel's own login.** Under **Settings → Deployment Protection**,
   turn off **Vercel Authentication** so staff without a Vercel account can open the site.
   The dashboard password above still protects it.

## Sheet pages (synced with Google)

Every linked Google Sheet has its own page under **Sheets** in the menu, laid out like the
sheet: its tabs, every column with its letter, row numbers, and the rows up to the header
kept at the top while scrolling. Only the rows in view are drawn, so big tabs stay quick.

- **Syncing.** While a sheet is synced, Google is the master. Every change made here is
  written straight into the Google Sheet (after reading the cell again, so a change someone
  just made in Google isn't overwritten), and changes made in Google show here. This needs
  the Google key (`GOOGLE_SERVICE_ACCOUNT_KEY`, see Data & setup) and the sheet shared with
  its address as Editor; without it the pages are read-only.
- **Editing.** Double-click a cell, press Enter or start typing. Enter saves and moves down,
  Tab moves right, Esc cancels.
- **Columns (owner only).** Click a column letter to rename it, add a column left or right,
  delete it, or hide it from staff (money and phone columns are hidden by default).
- **+ Add rows / + Add column** above the grid. Rows: anyone who can change cells (the owner
  and Whole table staff choose where; others add them after the last row). Columns: the owner
  and Whole table staff who see every column, with a name, after the column they choose.
- **Rows (owner and Whole table access).** Click a row number to add a row above or below,
  delete it, or use it as the header row (found automatically otherwise). Staff can only
  work below the header and can only move the header down.
- **Staff.** On **Staff access → Google Sheets**, choose for each person: no access, see
  only, edit chosen columns (e.g. one department's step) or edit everything (every column
  they can see, plus the row tools; also called whole table access). Under that, choose
  **which rows** they get (every row, rows where a column has one of the values you tick,
  such as BRAND is SH, or rows by number) and **which columns** they see (every column, or
  only the ones you tick). They see and change only those; rows they add or type in below the
  sheet get their value, so the rows stay theirs. With such limits they can't type formulas. Staff can type values or
  formulas in their columns; a formula can't use other tabs, INDIRECT/OFFSET/IMPORT…, or
  any column hidden from staff. They never see owner-only columns or the rows above the
  header. Their changes show in "Who did what".
- **Stopping the sync** (later): the sheet is copied into the app once and the app becomes
  the master.

### One value per cell, required columns

- **What a column holds (owner).** Click a column letter → *What it holds*: text, number,
  date (opens a calendar), dropdown (a list you type in) or person (names of staff and
  department persons). A cell that doesn't fit shows red and isn't saved.
- **Required.** *Required* on a column, or *Require every column* above the grid. Empty
  required cells in SKU rows show orange, and can't be emptied.
- **Split names and dates.** Older step columns hold "RAMPAL 10/12/2026" in one cell. *Split
  names and dates…* finds those columns, shows them, and on your OK turns each into a
  `… BY` column (the name, a person dropdown) and a new `… DATE` column (the date, a calendar).

### SKU tracking: step, assigned to, step date

- *Add to this tab* / *Add to every tab* (owner, shown while a tab doesn't have them) inserts
  three columns after the SKU column: **STEP** (a dropdown of every step), **ASSIGNED TO**
  (a person dropdown) and **STEP DATE** (a calendar). All three are required.
- Changing STEP to a step in another department fills STEP DATE with today.
- **Day limits** per department (whole group) are on Data & setup: CAD / CAM (CAD, CAM, Wax pieces) 3 days, Wax and
  casting 5, Production 7, QC 1, Packing 2. From an SKU's second last allowed day (its call day)
  to its last day the row is amber; after that, red.
- **History.** Click any cell in a row, then *History of …*: every change made in the app to
  that SKU, with who made it and when (Google's own edit history covers changes made in Google).

### Filters and Find

- **Filters on every sheet page:** the *Filters* button (funnel) opens a panel with SKU,
  department, status (late, near limit, within limit, finished, no step), and dropdowns for
  columns like brand, collection, product, metal, step and assigned to, each value with its row
  count. *+ Add a filter* covers any other column. Filters in use show as chips with an ×, and
  the *late* / *near limit* counts filter with a click.
- **Find SKU, brand…** (owner menu): one SKU or dye number, brand or collection across every
  tab of every linked sheet, with step, who has it and whether it's late. Each row opens its tab.

### Photos on sheet pages

Google doesn't send pictures pasted into cells, so the sheet pages show the photos the app
saves from each sheet (Product photos, refreshed every night) in each row's IMAGE column:
job-work rows by their serial number in column A, other sheets by SKU. Click a photo to
open it large. A new row's photo shows after the next photo fetch.

### SKU status page

`/sku/<code>` (owner only) shows one SKU's complete status: its photo, the step it is in now
with who has it and for how many days (late or near the limit), its progress through each
silver or brass batch, its sample's steps, every sheet row it appears in, and the changes made
to it in the app. SKU codes link here from the Overview's design library, Silver and Brass
batches, Sampling, Product photos (large view), Find and the sheet pages.

### Endless rows and columns

Sheet pages work like Excel: after the last filled row come empty rows, and after the last
filled column empty columns (at least to Z), and more keep appearing while scrolling down or
right. Type in any of them and it is saved into the Google Sheet, which first grows to fit
if the cell is past the tab's last row or column. Click an empty column's letter to name it.
Empty rows show for anyone who can change cells; empty columns only for the owner and staff
with whole-table access. "Only rows with data" hides the empty rows, and the row count counts
only rows of the sheet. Tabs are read whole (no longer only to column ZZ).

### Brand, collection and issued-to dropdowns

- **BRAND** cells on every sheet page are a dropdown of every brand found in the linked sheets. **COLLECTION** cells offer only the collections of that row's brand (a part row with no brand of its own takes the brand of its SKU's rows above), even when that brand has none yet: then only **+ Add collection**. All collections show only in a row with no brand at all.
- **ISSUED TO** cells (the job-work sheet's column after PENDING QTY) are a dropdown of the job workers named in the sheet.
- Each of these dropdowns has a **+** button (and a "+ Add brand", "+ Add collection"… choice): type a new brand, collection (saved under the row's brand) or person, and it is put in the cell and offered from then on. Added names are kept in the app (`lists` in the database), so they stay even before any row uses them.
- On the sheet page's Filters panel, Brand comes first and the Collection filter lists only the chosen brand's collections. Find and both Sampling lists have a Brand dropdown and a Collection dropdown that follows it.
- **PRODUCT**, **METAL**, **STATUS** and **PLATING TYPE** columns are dropdowns of the values the sheets hold, with the same **+** button. A STATUS list offers only that sheet's own statuses. EXTRA METAL WT. and the PLATING step column stay plain.
- Find has Product and Metal dropdowns too, and both Sampling lists have Product and Metal filters.
- The owner can still change what any column holds from its column menu; a saved choice there wins.

### Morning check and calls

Every morning the app reads the tabs with STEP and STEP DATE. For each department with SKUs
on their **second last allowed day** or **already late**, it adds a call task to Follow-up
calls and, with Bolna set up, books a call for **10:00** (India time) to the department's
responsible person with the full list. A missed call is tried again after 30 and 60 minutes.
With a 1-day limit (QC) the second last day is the day the SKU arrives, so its call comes on
its last day. Set the persons and mobile numbers on Data & setup; *Run the check now* runs it
at once (calls at 10:00 if it's earlier, otherwise straight away).

Vercel's free plan runs the daily job at some minute between 8:30 and 9:30, so the app books
the calls with Bolna for 10:00 instead of calling when the job runs.

To turn on the calls, add to Vercel's environment variables and redeploy:

- `BOLNA_API_KEY`: from Bolna's dashboard (Developers → API keys).
- `BOLNA_AGENT_ID`: the department-call agent's id. Data & setup has a ready Hindi prompt using
  `{{person_name}}`, `{{department}}`, `{{day_limit}}`, `{{due_count}}`, `{{due_skus}}`,
  `{{late_count}}` and `{{late_skus}}`.
- `CRON_SECRET` (optional): any long random text; Vercel sends it with the morning check so
  nobody else can start it. Without it, the check only runs between 8:30 and 10:00, once a day.

Without Bolna, the call tasks still go on Follow-up calls.

## Admins and Super admin

More people can use the full dashboard, each with their own username and password:

- Press **⋮** at the top right (on a phone: next to Sign out) and choose **Super admin**.
  It asks for the super admin password (`SUPER_ADMIN_PASSWORD` in Vercel, never in the
  code). It stays open for 30 minutes in that browser; **Lock** closes it sooner.
- **+ Add admin**: their name, a username and a password. Send them the details shown
  (Copy or WhatsApp): the password is stored scrambled and can't be shown again.
- They sign in on the normal sign-in page with that username and password and can use the
  whole dashboard and the chat button, but Super admin still needs its own password.
- **New password** signs them out and gives them a new one. **Turn off** signs them out at
  once; **Turn on** lets them sign in again. Each of these goes in the "who did what"
  feed on Staff & entries, with any wrong super admin password typed.

## Google check on sign-in

Google reCAPTCHA puts an "I'm not a robot" tick box on the owner, staff and client sign-in
pages, so programs can't guess passwords and PINs. It is off until `RECAPTCHA_SITE_KEY` and
`RECAPTCHA_SECRET_KEY` (a *Challenge (v2)* tick box key) are set in Vercel and the site is
redeployed; **Data & setup → Google check on sign-in** has the steps. Google doesn't say when
a key is wrong, so the check only becomes strict after Google has confirmed one real tick with
those keys; until then nobody is locked out. The try limits stay on. If Google can't be
reached, sign-in goes on with the password and try limits alone. To turn the check off,
delete both keys and redeploy.

If the box says **"ERROR for site owner: Invalid key type"**, the keys are the score type
(v3), which Google's form picks unless you change it. A key's type can't be changed: make a
new key with **Challenge (v2) → "I'm not a robot" Checkbox**, replace both keys in Vercel and
redeploy. "Invalid domain for site key" means the site's address is missing from the key's
domain list in Google's reCAPTCHA admin.

## Innov Creaton Agent (the chat button)

The gold button at the bottom right of the owner's dashboard (never shown to staff or
clients) is a chat with Claude that can do anything the dashboard does: answer questions
from your figures and Google Sheets, add and change orders, assign follow-up calls, record
stock, give staff access, add clients, answer requests, change sheet cells and more. Tell it
a task in English, Hindi or Hinglish and it does it straight away, then shows a green ✓ line
saying what it did. Deleting something, removing someone's access, unlinking a sheet and
the morning check (it phones people) wait for one tap on **Yes, do it**. New PINs and
passwords appear only on your screen, never in what is sent to Claude.

To turn it on, create an API key in the Claude Console (console.anthropic.com → API keys),
add it to Vercel's environment variables as `ANTHROPIC_API_KEY` and redeploy. Without it
the button says the Claude connection is not linked. It uses Claude Opus 5.5, billed per
message by Anthropic (roughly ₹2–6 a question); what it reads for an answer is sent to
Claude. If Claude declines a request, it is retried on another Claude model automatically.

It covers every page: orders, stock, stones, quality, production, follow-up calls,
shipments, job cards, clients and requests, staff and their access, linked sheets (cells,
rows, columns, column rules, columns hidden from staff, which tabs are read), departments,
the morning check, demo data, and admins while Super admin is open. Only uploading a file,
looking at photos, printing, downloading a backup and typing the super admin password need
the page itself.

**Talking to it.** In Chrome or Safari, tap **Talk**: it greets you, listens, does the
task, says what it did, and listens again (say "stop", "bas" or "thank you" to end, or tap
**End talk**). The microphone next to Send speaks a single message. **EN / हिं** sets the
language it listens in; Hindi replies are read in a Hindi voice. **Speak** turns reading
replies aloud on or off, and **Alerts** shows a Mac notification when a task finishes while
the tab is in the background (a green dot on the button says so too). "Brief me" tells you
what is waiting (follow-up calls, late orders, requests, staff asking for access) and what
was done today, by the agent and by staff. Changes that delete or remove something still
need a tap on **Yes, do it**, also in Talk. The browser turns speech into text (Chrome uses
Google, Safari uses Apple); nothing else is needed.

**Task-done emails.** After each task the agent finishes, it can email what was asked and
what was done (never PINs or passwords). Sign up at resend.com with the address that should
get the emails, create an API key (API Keys → Create API Key → Sending access), and add
`RESEND_API_KEY` and `NOTIFY_EMAIL` in Vercel, then redeploy. Data & setup → **Agent** shows
whether it is on and has **Send a test email**. Without your own domain added in Resend, it
can only email the address the Resend account was made with; free up to 100 emails a day.
The agent also keeps its own work log, so you can ask "what did you do yesterday?".

## Staff and client portals

**Giving access**

- **Staff:** Staff & entries → **Give a staff member access**. Under **What can they do?**
  tick the pages that person needs, from the same list as the menu: Overview, Find,
  Sampling, Silver and Brass batches, Job workers, Product photos, Orders, Inventory,
  Production, Stones, Quality, Follow-up calls, Client requests. Copy the name, PIN and address it shows, or press **Send on
  WhatsApp**. Staff open the address on their phone and can add it to the home screen.
  - After signing in they get the dashboard menu. Tabs and sheets they don't have show a
    lock: tapping one says they don't have access and lets them **request** it. The
    request appears on your **Staff access** page (with a number in the menu and on
    Overview). It stays locked until you press **Allow**; then it opens for them by itself.
    Their home page also has quick-entry tiles for the parts that have one (Sampling, Order
    stage, Stock in / out, Production, Rejection).
  - Staff & entries, Staff access, How portals work and Data & setup are always the
    owner's only. On Client requests staff answer requests but don't see client logins.
    Find searches only the sheets they were given, without the columns hidden from staff.
  - They can add and edit there, but can't delete anything, export CSV files or change
    settings. They never see money (payments, dues, order values) or job workers' phone
    numbers; an edit by staff keeps the order value and the call's number as they were.
  - **Staff access** changes what they see from their next tap, without signing them out.
    What they enter shows in "Who did what".
  - A browser holds one sign-in at a time: staff signing in ends the owner's sign-in
    there, and the other way round. To try a staff login, use another browser or a
    private window.
  - Staff added before pages could be chosen keep stock, production, rejections and order
    stages until you change it.
- **Clients:** Clients & requests → **Give a client access**. Under *Show orders and
  samples for*, pick the names they appear under (the client on your orders, the BRAND in
  the sampling sheet). They see only those orders and samples, with photos, and can send
  you requests: a new order, a new sample, feedback on a sample, or a question.
- **New PIN / New password** signs that person out everywhere. **Remove access** stops them
  signing in, but keeps their history.
- Eight wrong tries pauses that name or login ID for up to 15 minutes. The owner's password
  has the same limit per internet connection (and 60 tries from everywhere together).

**Staff updates to the sampling sheet**

Whoever handles sampling can update the sampling sheet from the staff portal: move a
sample's step on (done, being worked on by someone, not needed), mark it delivered,
cancelled or hidden, and write the note in the UPDATES column.

- Give it per person: switch **Sampling** on under Staff access. They then see a
  **Sampling** tile, and **Edit sheet** on the Sampling page: the whole sampling sheet as a
  sheet page, where they change any cell and add or delete rows (Edit everything on that
  sheet, given with Sampling unless you already chose something else for them there; change
  it under Staff access → Google Sheets). Staff don't get the Google link, so every change
  is made in the dashboard and shows in "Who did what". Linking a sampling sheet on Data &
  setup gives it to everyone who already has Sampling.
- Each save writes only the cells that changed, straight into the tracker tab, and shows
  in the activity feed with their name. Before writing, the row is read again and must
  still hold the same SKU, so a row added or moved meanwhile is never overwritten.
- Writing needs the dashboard's own Google account, once. Data & setup → *Keep your sheets
  private* has the steps: they end with `GOOGLE_SERVICE_ACCOUNT_KEY` in Vercel. Share the
  sampling sheet with that account's email as **Editor**. Until then, staff with sampling
  access can see the samples but not save.

**Giving a portal its own address (optional)**

The portals work straight away at `/staff` and `/portal` on your main address. To give
them their own, for example `staff.yourbrand.com` and `clients.yourbrand.com`:

1. In Vercel, open the project → **Settings → Domains** and add both addresses. Follow
   the DNS steps Vercel shows (usually one CNAME record per address at your domain seller).
2. Under **Settings → Environment Variables**, add `STAFF_DOMAIN=staff.yourbrand.com` and
   `CLIENT_DOMAIN=clients.yourbrand.com` (the address only, without `https://`).
3. **Redeploy.** On those addresses, every other page leads back to that portal, so staff
   and clients can never open your dashboard pages.

Optional: `SESSION_SECRET` (any long random text) signs portal logins. Without it, a
random secret is created and kept in the database. Changing it signs every staff member
and client out.
