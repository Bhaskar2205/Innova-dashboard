import Link from "next/link";
import { requirePage } from "@/lib/viewer";
import { getDb } from "@/lib/db";
import { expenseSources, groupName, loadExpenses, type Expense } from "@/lib/expenses";
import { loadJobWork } from "@/lib/live";
import { sheetUrl } from "@/lib/sheets/fetch";
import { date, inr, num } from "@/lib/format";
import { BarList, Card, Empty, PageHeader, SourceBadge, StatTile } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/client";
import { Field, Grid } from "@/components/fields";
import { LiveSheets } from "@/components/live-sheets";
import { addSource, refreshSheets } from "@/app/actions";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (ym: string) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
const SHOW_ROWS = 400;

/**
 * Expenses: every expense, salary, vendor and job-work payment in the expense sheets (linked
 * on Data & setup "for Expenses"), as a table like the sheet's own, with filters by month,
 * type, department and name, and totals. Job-work payments owed and paid come from the
 * job-work sheet. Read live from Google Sheets, like the other live pages.
 */
export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim().slice(0, 80) : "");
  const f = { month: one("month"), type: one("type"), dept: one("dept"), name: one("name"), q: one("q") };
  const v = await requirePage("expenses");
  const owner = v.role === "owner";
  const db = await getDb();
  const sources = expenseSources(db);

  const header = (
    <PageHeader
      eyebrow="Live from Google Sheets"
      title="Expenses"
      badge={<SourceBadge kind="live" />}
      subtitle="Every expense, salary, vendor and job-work payment in your expense sheet, as a table you can filter, with totals by type, department and month."
      actions={
        sources.length ? (
          <>
            {sources.map((s) => (
              <a key={s.id} className="btn btn-sm" href={sheetUrl(s.spreadsheetId, s.tabs[0]?.gid)} target="_blank" rel="noreferrer">
                Open {sources.length > 1 ? s.label : "sheet"} ↗
              </a>
            ))}
            <ActionButton action={refreshSheets.bind(null, { kinds: ["expenses"] })}>Refresh</ActionButton>
          </>
        ) : undefined
      }
    />
  );

  if (!sources.length) {
    return (
      <>
        {header}
        <Card title="Link your expense sheet" subtitle="The page reads the Google Sheet where you write expenses: DATE, PURPOSE, PRICE, TYPE, DEPARTMENT, NAME (other columns, such as vendor details, are shown too).">
          {owner ? (
            <div className="space-y-3 text-[13.5px] text-ink-2">
              <p>Share the sheet with the dashboard&apos;s Google account (as on Data &amp; setup), then paste its link. Every tab is read; untick any that aren&apos;t expenses on Data &amp; setup.</p>
              <FormDialog trigger="+ Link the expense sheet" triggerClassName="btn btn-primary" title="Link the expense sheet" action={addSource}>
                <Grid>
                  <Field label="Sheet link" name="url" required placeholder="https://docs.google.com/spreadsheets/d/…" span2 />
                  <Field label="Name to show (optional)" name="label" placeholder="Expenses" span2 />
                  <input type="hidden" name="kind" value="expenses" />
                </Grid>
              </FormDialog>
            </div>
          ) : (
            <Empty>The owner hasn&apos;t linked the expense sheet yet.</Empty>
          )}
        </Card>
      </>
    );
  }

  const [data, jw] = await Promise.all([loadExpenses(db), loadJobWork(db)]);
  const all = data.expenses;
  const months = [...new Set(all.filter((e) => e.date).map((e) => e.date.slice(0, 7)))].sort().reverse();
  const values = (get: (e: Expense) => string) => {
    const m = new Map<string, number>();
    for (const e of all) {
      const g = groupName(get(e));
      if (g) m.set(g, (m.get(g) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  };
  const types = values((e) => e.type);
  const depts = values((e) => e.department);
  const names = values((e) => e.name);

  const q = f.q.toUpperCase();
  const shown = all.filter(
    (e) =>
      (!f.month || e.date.startsWith(f.month)) &&
      (!f.type || (f.type === "-" ? !e.type : groupName(e.type) === f.type)) &&
      (!f.dept || (f.dept === "-" ? !e.department : groupName(e.department) === f.dept)) &&
      (!f.name || groupName(e.name) === f.name) &&
      (!q || [e.purpose, e.name, e.type, e.department, ...Object.values(e.other)].some((x) => x.toUpperCase().includes(q))),
  );
  const total = shown.reduce((a, e) => a + e.amount, 0);
  const sumBy = (get: (e: Expense) => string, blank: string) => {
    const m = new Map<string, number>();
    for (const e of shown) m.set(groupName(get(e)) || blank, (m.get(groupName(get(e)) || blank) ?? 0) + e.amount);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const byType = sumBy((e) => e.type, "No type");
  const byDept = sumBy((e) => e.department, "No department");
  const byName = sumBy((e) => e.name || e.purpose, "—").slice(0, 12);
  const byMonth = months
    .slice(0, 12)
    .map((m) => [m, shown.filter((e) => e.date.startsWith(m)).reduce((a, e) => a + e.amount, 0)] as const)
    .filter(([, t]) => t > 0);
  const salaries = shown.filter((e) => /SALARY|SALARIES|WAGE/i.test(e.type)).reduce((a, e) => a + e.amount, 0);
  const thisMonth = months[0];
  const filterLink = (k: keyof typeof f, val: string) => {
    const p = new URLSearchParams(Object.entries({ ...f, [k]: val }).filter(([, x]) => x));
    return `/expenses${p.size ? `?${p}` : ""}`;
  };
  const filtered = Object.values(f).some(Boolean);
  const otherCols = data.otherColumns.filter((c) => shown.some((e) => e.other[c]));
  const skipped = data.tabs.filter((t) => "skipped" in t);

  return (
    <>
      {header}

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3 print:hidden">
        <label className="field">
          Month
          <select className="input min-w-[140px]" name="month" defaultValue={f.month}>
            <option value="">All months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Type
          <select className="input min-w-[140px]" name="type" defaultValue={f.type}>
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            <option value="-">No type</option>
          </select>
        </label>
        <label className="field">
          Department
          <select className="input min-w-[140px]" name="dept" defaultValue={f.dept}>
            <option value="">All departments</option>
            {depts.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            <option value="-">No department</option>
          </select>
        </label>
        <label className="field">
          Name / vendor
          <select className="input min-w-[170px]" name="name" defaultValue={f.name}>
            <option value="">Everyone</option>
            {names.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Search
          <input className="input w-[180px]" name="q" defaultValue={f.q} placeholder="Petrol, Shareef…" />
        </label>
        <button type="submit" className="btn btn-primary">
          Show
        </button>
        {filtered && (
          <Link href="/expenses" className="text-[13px] text-ink-2 underline">
            Clear
          </Link>
        )}
      </form>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={filtered ? "Total shown" : "Total"} value={inr(total)} note={`${num(shown.length)} entries`} icon="expenses" />
        <StatTile label="Salaries" value={inr(salaries)} note="Type SALARY" href={types.find((t) => /SALAR/i.test(t)) ? filterLink("type", types.find((t) => /SALAR/i.test(t))!) : undefined} />
        <StatTile
          label={thisMonth ? `In ${monthLabel(thisMonth)}` : "This month"}
          value={inr(thisMonth ? shown.filter((e) => e.date.startsWith(thisMonth)).reduce((a, e) => a + e.amount, 0) : 0)}
          note="Latest month in the sheet"
          href={thisMonth ? filterLink("month", thisMonth) : undefined}
        />
        <StatTile
          label="Job workers due"
          value={jw.ok ? inr(jw.data.totals.due) : "–"}
          note={jw.ok ? `Paid ${inr(jw.data.totals.paid)} so far` : "Job-work sheet not read"}
          href="/job-workers"
        />
      </div>

      <div className="mb-6 grid gap-5 lg:grid-cols-3">
        <Card title="By type" subtitle="Click one to see only those.">
          {byType.length ? <BarList rows={byType.map(([label, value]) => ({ label, value, href: filterLink("type", label === "No type" ? "-" : label) }))} format={inr} /> : <Empty>Nothing yet.</Empty>}
        </Card>
        <Card title="By department">
          {byDept.length ? <BarList rows={byDept.map(([label, value]) => ({ label, value, href: filterLink("dept", label === "No department" ? "-" : label) }))} format={inr} /> : <Empty>Nothing yet.</Empty>}
        </Card>
        <Card title="By month">
          {byMonth.length ? <BarList rows={byMonth.map(([m, value]) => ({ label: monthLabel(m), value, href: filterLink("month", m) }))} format={inr} /> : <Empty>No dates the dashboard can read.</Empty>}
        </Card>
      </div>

      <Card title={`Expenses${filtered ? " shown" : ""}`} subtitle={`${num(shown.length)} entries · ${inr(total)}${shown.length > SHOW_ROWS ? ` · the newest ${SHOW_ROWS} are listed; filter to see the rest` : ""}`} pad={false}>
        {shown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-ink-3">
                  <th className="px-4 py-2 font-semibold">Date</th>
                  <th className="px-3 py-2 font-semibold">Purpose</th>
                  <th className="px-3 py-2 text-right font-semibold">Price</th>
                  <th className="px-3 py-2 font-semibold">Type</th>
                  <th className="px-3 py-2 font-semibold">Department</th>
                  <th className="px-3 py-2 font-semibold">Name</th>
                  {otherCols.map((c) => (
                    <th key={c} className="px-3 py-2 font-semibold">
                      {c}
                    </th>
                  ))}
                  <th className="px-4 py-2 font-semibold">Tab</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, SHOW_ROWS).map((e) => (
                  <tr key={`${e.sheet}:${e.tab}:${e.row}`} className="border-b border-line last:border-0 hover:bg-surface-2">
                    <td className="whitespace-nowrap px-4 py-2 tnum">{e.date ? date(e.date) : e.dateText || "–"}</td>
                    <td className="px-3 py-2">{e.purpose || "–"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tnum font-medium">{inr(e.amount)}</td>
                    <td className="px-3 py-2">
                      {e.type ? (
                        <Link className="hover:underline" href={filterLink("type", groupName(e.type))}>
                          {e.type}
                        </Link>
                      ) : (
                        ""
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {e.department ? (
                        <Link className="hover:underline" href={filterLink("dept", groupName(e.department))}>
                          {e.department}
                        </Link>
                      ) : (
                        ""
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {e.name ? (
                        <Link className="hover:underline" href={filterLink("name", groupName(e.name))}>
                          {e.name}
                        </Link>
                      ) : (
                        ""
                      )}
                    </td>
                    {otherCols.map((c) => (
                      <td key={c} className="px-3 py-2 text-ink-2">
                        {e.other[c] ?? ""}
                      </td>
                    ))}
                    <td className="whitespace-nowrap px-4 py-2 text-[12px] text-ink-3">
                      {e.tab} · row {e.row}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line font-semibold">
                  <td className="px-4 py-2" colSpan={2}>
                    Total
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tnum">{inr(total)}</td>
                  <td colSpan={4 + otherCols.length} />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="p-5">
            <Empty>{all.length ? "No expenses match these filters." : "No rows with a PRICE or AMOUNT were found in the ticked tabs."}</Empty>
          </div>
        )}
      </Card>

      {byName.length > 0 && (
        <Card className="mt-5" title="Paid to most" subtitle="Vendors, staff and others, by total paid (for the filters above).">
          <BarList rows={byName.map(([label, value]) => ({ label, value, href: label !== "—" && names.includes(label) ? filterLink("name", label) : undefined }))} format={inr} />
        </Card>
      )}

      {jw.ok && jw.data.vendors.length > 0 && (
        <Card className="mt-5" title="Job-work payments" subtitle="From the job-work sheet: what each job worker has earned, been paid and is still owed (old balance included)." pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-ink-3">
                  <th className="px-4 py-2 font-semibold">Job worker</th>
                  <th className="px-3 py-2 text-right font-semibold">Total payment</th>
                  <th className="px-3 py-2 text-right font-semibold">Paid</th>
                  <th className="px-3 py-2 text-right font-semibold">Old balance</th>
                  <th className="px-4 py-2 text-right font-semibold">Due</th>
                </tr>
              </thead>
              <tbody>
                {jw.data.vendors.map((w) => (
                  <tr key={w.slug} className="border-b border-line last:border-0 hover:bg-surface-2">
                    <td className="px-4 py-2">
                      <Link className="hover:underline" href={`/job-workers?vendor=${w.slug}`}>
                        {w.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right tnum">{inr(w.totalPayment)}</td>
                    <td className="px-3 py-2 text-right tnum">{inr(w.paid)}</td>
                    <td className="px-3 py-2 text-right tnum">{inr(w.oldBalance)}</td>
                    <td className="px-4 py-2 text-right tnum font-medium">{inr(w.due)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {(skipped.length > 0 || data.tabs.length === 0) && (
        <p className="mt-4 text-[12.5px] text-ink-3">
          {data.tabs.length === 0
            ? "No tabs are ticked for the expense sheet: tick them on Data & setup."
            : `Not read as expenses: ${skipped.map((t) => `${t.tab} (${"skipped" in t ? t.skipped : ""})`).join("; ")}.`}
        </p>
      )}
      <LiveSheets />
    </>
  );
}
