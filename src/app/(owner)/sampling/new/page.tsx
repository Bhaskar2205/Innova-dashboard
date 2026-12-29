import Link from "next/link";
import { getDb } from "@/lib/db";
import { canWriteSheets } from "@/lib/google";
import { loadSamplingTracker } from "@/lib/live";
import { loadGrid } from "@/lib/sheet-data";
import { colLetter, keyLabel, nextCode, sheetImageFile } from "@/lib/sheet-grid";
import { sheetAccessFor } from "@/lib/staff-access";
import { todayIso } from "@/lib/format";
import { requirePage } from "@/lib/viewer";
import { Card, Empty, ErrorBox, PageHeader, StatusPill, Tabs } from "@/components/ui";
import { NewRowForm, type NewField } from "@/components/new-row-form";

/**
 * A new sampling order: a form with a field for every column of the sampling sheet's tab
 * (the tracker tab unless another is chosen), in the sheet's order, so it is the sheet
 * itself, one row: client/brand and collection dropdowns, the next SKU number filled in,
 * dye numbers and other values the column already has offered as you type, dates with a
 * calendar, a photo for the IMAGE column, and the sheet's own formulas carried down.
 * Saved as a new row at the end of the tab.
 */
export default async function NewSamplePage({ searchParams }: PageProps<"/sampling/new">) {
  const v = await requirePage("sampling");
  const sp = await searchParams;
  const db = await getDb();
  const source = db.sources.find((s) => s.kind === "sampling");
  const header = (
    <PageHeader
      eyebrow="Sampling"
      title="New sampling order"
      badge={canWriteSheets() ? <StatusPill tone="good">Saves into the sheet</StatusPill> : undefined}
      subtitle="Every column of the sampling sheet, in its order. Fill in what you know; the sheet's own formulas fill themselves in. It is added as a new row at the end of the tab."
      actions={
        <Link className="btn btn-sm" href="/sampling">
          ← Sampling
        </Link>
      }
    />
  );
  if (!source || !source.tabs.length) {
    return (
      <>
        {header}
        <Empty>No sampling sheet is linked yet. The owner links it on Data &amp; setup.</Empty>
      </>
    );
  }
  const access = v.role === "staff" ? sheetAccessFor(v.me, v.areas, source) : undefined;
  if (v.role === "staff" && (!access || (access.mode === "some" && !access.cols.length) || access.rows?.by === "numbers")) {
    return (
      <>
        {header}
        <Empty>You can look at the sampling sheet but not add to it. Ask the owner to let you change it (Staff access).</Empty>
      </>
    );
  }
  if (!canWriteSheets()) {
    return (
      <>
        {header}
        <ErrorBox title="Not set up for changes yet" message="The dashboard needs its Google account to write into the sheet (Data & setup → Google)." />
      </>
    );
  }

  // The tracker tab (SKU, BRAND, DELIVERY…) unless another tab is chosen.
  const tracker = await loadSamplingTracker(db);
  const tabParam = typeof sp.tab === "string" ? sp.tab : "";
  const tab = source.tabs.find((t) => t.gid === tabParam) ?? source.tabs.find((t) => tracker.ok && t.gid === tracker.tracker.gid) ?? source.tabs[0];
  const loaded = await loadGrid(db, source, tab, v);
  const tabs = source.tabs.length > 1 && (
    <div className="mb-3">
      <Tabs items={source.tabs.map((t) => ({ href: `/sampling/new?tab=${t.gid}`, label: t.name.trim(), active: t.gid === tab.gid }))} />
    </div>
  );
  if (!loaded.ok) {
    return (
      <>
        {header}
        {tabs}
        <ErrorBox title="This tab could not be read" message={loaded.error} />
      </>
    );
  }
  const g = loaded.grid;
  const owner = v.role === "owner";
  const editable = new Set(g.editable);
  const body = g.rows.map((r, i) => ({ r, n: g.rowNums[i] })).filter((x) => x.n > g.headerRow && x.r.some((c) => c.trim()));
  const lastRow = body.length ? body[body.length - 1].n : 0;
  const today = todayIso();
  let dated = false;

  const fields: NewField[] = [];
  for (const c of g.cols) {
    const key = g.keys[c] ?? "";
    const values = body.map((x) => (x.r[c] ?? "").trim()).filter(Boolean);
    if (!key || (key.startsWith("COLUMN ") && !values.length)) continue;
    const label = keyLabel(key.startsWith("COLUMN ") ? `Column ${colLetter(c)}` : key);
    const base = { col: c, letter: colLetter(c), key, label, required: !!g.rules[c]?.required };
    const above = lastRow ? g.formulas[`${lastRow}:${c}`] : undefined;
    const isImage = /IMAGE|PHOTO|PIC/.test(key) || !!sheetImageFile(above) || /^=\s*IMAGE\(/i.test(above ?? "");
    if (above && !isImage) {
      fields.push({ ...base, kind: "formula", value: above });
      continue;
    }
    if (!owner && !editable.has(c)) continue;
    const rule = g.rules[c];
    const distinct = [...new Set(values)];
    const listLike = distinct.length > 0 && distinct.length <= 300 && distinct.length < values.length * 0.8;
    const last = values[values.length - 1];
    if (isImage) fields.push({ ...base, kind: "image", note: "Shown in the sheet's cell, as in Insert → Image in cell." });
    else if (rule?.type === "brand" || (!rule?.type && /BRAND|CLIENT|CUSTOMER|PARTY/.test(key))) {
      const opts = [...new Set([...Object.keys(g.byBrand), ...(rule?.options ?? []), ...distinct])].filter(Boolean).sort();
      fields.push({ ...base, kind: "brand", options: opts });
    } else if (rule?.type === "collection" || (!rule?.type && key.includes("COLLECTION"))) fields.push({ ...base, kind: "collection", placeholder: last ? `e.g. ${last}` : undefined });
    else if ((rule?.type === "choice" || rule?.type === "person") && rule.options?.length) fields.push({ ...base, kind: "select", options: rule.options });
    else if (rule?.type === "date" || (!rule?.type && (/DATE/.test(key) || /\bON$/.test(key)))) {
      // The first date that isn't the delivery date starts as today (the day the order is added).
      const start = !dated && !/DELIVER|SHIP|DUE|TARGET/.test(key) ? ((dated = true), today) : "";
      fields.push({ ...base, kind: "date", value: start });
    } else if (/^(SR|S|SL)\.? ?(NO|NUMBER)?\.?$|SERIAL/.test(key) && values.length && values.every((x) => /^\d+$/.test(x))) {
      fields.push({ ...base, kind: "number", value: String(Math.max(...values.map(Number)) + 1), note: "The next number after the last row." });
    } else if (key.includes("SKU")) {
      const next = nextCode(values);
      fields.push({ ...base, kind: "text", value: next, placeholder: last ? `e.g. ${last}` : undefined, note: next ? "The next number after the last SKU; change it if needed." : undefined });
    } else if (rule?.type === "number") fields.push({ ...base, kind: "number", placeholder: last ? `e.g. ${last}` : undefined });
    else fields.push({ ...base, kind: "text", suggest: listLike || /DYE|DESIGN|PRODUCT|METAL|PLATING|STONE|SIZE|DESIGNER|STATUS/.test(key) ? distinct.slice(0, 300) : undefined, placeholder: last ? `e.g. ${last}` : undefined });
  }

  return (
    <>
      {header}
      {tabs}
      <Card title={`New row in ${tab.name.trim()}`} subtitle={`Goes in after the last row · ${fields.length} columns, as in the sheet`}>
        <NewRowForm sheetId={source.id} gid={tab.gid} tabName={tab.name.trim()} fields={fields} byBrand={g.byBrand} sheetHref={`/sheets/${source.id}?tab=${tab.gid}`} />
      </Card>
    </>
  );
}
