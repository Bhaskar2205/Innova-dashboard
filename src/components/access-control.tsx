"use client";

import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import { setStaffSheet, setStaffTabs } from "@/app/actions";
import { parseRowRanges, rowLimitLabel, sheetAccessLabel } from "@/lib/staff-access";
import { STAFF_AREAS, type RowLimit, type SheetAccess, type StaffArea } from "@/lib/types";
import { Icon } from "./icons";
import { StatusPill } from "./ui";

/**
 * Staff access (owner): switches for one person's dashboard tabs, and what they can do
 * with each Google Sheet. Every change is saved at once and works from their next tap.
 */

type Row = { key: StaffArea; icon: string; what: string };
const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: "Home",
    rows: [
      { key: "overview", icon: "overview", what: "Today's summary from every page, without money" },
      { key: "find", icon: "search", what: "Search the Google Sheets you give them" },
    ],
  },
  {
    title: "Live from Google Sheets",
    rows: [
      { key: "sampling", icon: "sampling", what: "See samples and move them to the next step" },
      { key: "silver", icon: "silver", what: "See silver batches" },
      { key: "brass", icon: "brass", what: "See brass batches" },
      { key: "jobwork", icon: "workers", what: "See job work, without payments or phone numbers" },
      { key: "photos", icon: "photos", what: "See product photos" },
      { key: "jobcard", icon: "jobcard", what: "See and print job cards, without rates or amounts" },
      { key: "attendance", icon: "attendance", what: "See the attendance sheet (change it only where given the sheet)" },
    ],
  },
  {
    title: "Manage",
    rows: [
      { key: "orders", icon: "orders", what: "See, add and update orders, without order value" },
      { key: "stock", icon: "box", what: "See stock, enter stock in and out" },
      { key: "production", icon: "production", what: "See and enter daily production" },
      { key: "stones", icon: "stones", what: "See and update stones" },
      { key: "qc", icon: "quality", what: "See and enter rejections" },
      { key: "tasks", icon: "calls", what: "See and update calls, without phone numbers" },
      { key: "shipments", icon: "shipments", what: "See, add and update Trackon shipments" },
    ],
  },
  { title: "Portals", rows: [{ key: "clients", icon: "clients", what: "See and answer client requests; client logins stay with you" }] },
];
const OWNER_ONLY = ["Staff & entries", "Staff access", "How portals work", "Data & setup"];
const area = (key: StaffArea) => STAFF_AREAS.find((a) => a.key === key)!;

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors ${on ? "border-[#0a8c20] bg-[#0aac23]" : "border-border bg-surface-2"}`}
    >
      <span className={`absolute left-0.5 top-0.5 h-[22px] w-[22px] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.3)] transition-transform ${on ? "translate-x-5" : ""}`} aria-hidden />
    </button>
  );
}

/** "Saving…", "Saved", or what went wrong. */
function SaveNote({ pending, error, saved, name }: { pending: boolean; error: string; saved: boolean; name: string }) {
  return (
    <span className="text-[12.5px]" role="status">
      {error ? <StatusPill tone="critical">{error}</StatusPill> : pending ? <span className="text-ink-3">Saving…</span> : saved ? <StatusPill tone="good">Saved. {name} sees it on their next tap.</StatusPill> : null}
    </span>
  );
}

function useSave() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const save = (optimistic: () => void, action: () => Promise<{ error?: string } | void>) =>
    start(async () => {
      optimistic();
      const res = await action().catch(() => ({ error: "Could not save. Check the internet and try again." }));
      setError(res?.error ?? "");
      setSaved(!res?.error);
    });
  return { pending, error, saved, save };
}

export function TabSwitches({ id, name, areas }: { id: string; name: string; areas: StaffArea[] }) {
  const { pending, error, saved, save } = useSave();
  const [shown, change] = useOptimistic(areas, (cur: StaffArea[], c: { keys: StaffArea[]; on: boolean }) => (c.on ? [...new Set([...cur, ...c.keys])] : cur.filter((k) => !c.keys.includes(k))));
  const set = (keys: StaffArea[], on: boolean) => save(() => change({ keys, on }), () => setStaffTabs(id, keys, on));
  const all = STAFF_AREAS.map((a) => a.key);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <span className="text-[13.5px] font-medium">
          {shown.length} of {all.length} tabs on
        </span>
        <SaveNote pending={pending} error={error} saved={saved} name={name} />
        <span className="ml-auto flex gap-1.5">
          <button type="button" className="btn btn-sm" onClick={() => set(all, true)}>
            Turn all on
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => set(all, false)}>
            Turn all off
          </button>
        </span>
      </div>
      {GROUPS.map((g) => (
        <section key={g.title} className="border-t border-line">
          <h3 className="px-5 pb-1 pt-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">{g.title}</h3>
          <ul>
            {g.rows.map((r) => {
              const a = area(r.key);
              const on = shown.includes(r.key);
              return (
                <li key={r.key} className="flex items-center gap-3.5 px-5 py-2.5">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${on ? "bg-gold-leaf text-onyx" : "bg-surface-2 text-ink-3"}`}>
                    <Icon name={r.icon} size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[14.5px] font-medium ${on ? "" : "text-ink-2"}`}>
                      {a.label} <span className="font-normal text-ink-3">· {a.hi}</span>
                    </span>
                    <span className="block text-[12.5px] text-ink-3">{r.what}</span>
                  </span>
                  <Switch on={on} label={`${a.label} for ${name}`} onChange={(v) => set([r.key], v)} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="border-t border-line px-5 py-3.5 text-[12.5px] text-ink-3">
        Always yours only: {OWNER_ONLY.join(", ")}. Staff can never delete entries, download CSV files, or see money and phone numbers.
      </p>
    </div>
  );
}

/** values: each column's different values (columns with a short list only), for "rows where … is". */
export type SheetForAccess = { id: string; label: string; cols: { key: string; label: string }[]; hidden: string[]; values?: Record<string, string[]> };
type Level = "none" | "see" | "some" | "all";
const LEVELS: { value: Level; label: string; what: string }[] = [
  { value: "none", label: "No access", what: "They can't open this sheet." },
  { value: "see", label: "See only", what: "They can open it and look, but not change anything." },
  { value: "some", label: "Edit chosen columns", what: "They see the sheet, and can change only the columns you tick." },
  { value: "all", label: "Edit everything", what: "They can change every column they see, and add or delete rows." },
];

export function SheetLevels({ id, name, sheets, access }: { id: string; name: string; sheets: SheetForAccess[]; access: Record<string, SheetAccess> }) {
  const { pending, error, saved, save } = useSave();
  const [shown, change] = useOptimistic(access, (cur: Record<string, SheetAccess>, c: { sheet: string; a: SheetAccess | null }) => {
    const next = { ...cur };
    if (c.a) next[c.sheet] = c.a;
    else delete next[c.sheet];
    return next;
  });
  // "Edit chosen columns" with nothing ticked yet is kept as see only, so remember it was picked.
  const [choosing, setChoosing] = useState<Record<string, boolean>>({});
  const set = (sheet: string, a: SheetAccess | null) => save(() => change({ sheet, a }), () => setStaffSheet(id, sheet, a));
  const level = (s: SheetForAccess): Level => {
    const a = shown[s.id];
    return !a ? "none" : a.mode === "all" ? "all" : a.cols.length || choosing[s.id] ? "some" : "see";
  };
  const pick = (s: SheetForAccess, to: Level) => {
    setChoosing((c) => ({ ...c, [s.id]: to === "some" }));
    // Changing the level keeps any row or column limit.
    const keepLimits = { ...(shown[s.id]?.rows ? { rows: shown[s.id].rows } : {}), ...(shown[s.id]?.see?.length ? { see: shown[s.id].see } : {}) };
    set(s.id, to === "none" ? null : { mode: to === "all" ? "all" : "some", cols: to === "some" ? (shown[s.id]?.cols ?? []) : [], ...keepLimits });
  };
  const on = sheets.filter((s) => shown[s.id]).length;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <span className="text-[13.5px] font-medium">
          {on} of {sheets.length} sheets open to {name}
        </span>
        <SaveNote pending={pending} error={error} saved={saved} name={name} />
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {sheets.map((s) => {
          const now = level(s);
          const cols = shown[s.id]?.cols ?? [];
          return (
            <li key={s.id} className="px-5 py-4">
              <div className="flex items-center gap-3">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${now === "none" ? "bg-surface-2 text-ink-3" : "bg-gold-leaf text-onyx"}`}>
                  <Icon name="grid" size={17} />
                </span>
                <span className="text-[14.5px] font-medium">{s.label}</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-1.5 lg:grid-cols-4" role="radiogroup" aria-label={`${s.label} for ${name}`}>
                {LEVELS.map((l) => (
                  <button
                    key={l.value}
                    type="button"
                    role="radio"
                    aria-checked={now === l.value}
                    onClick={() => now !== l.value && pick(s, l.value)}
                    className={`rounded-xl border px-3 py-2 text-[13px] font-medium transition-colors ${
                      now === l.value ? (l.value === "none" ? "border-ink-3 bg-surface-2 text-ink" : "border-onyx bg-onyx text-gold-1") : "border-border bg-surface text-ink-2 hover:border-gold/60 hover:text-ink"
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[12.5px] text-ink-3">
                {LEVELS.find((l) => l.value === now)!.what}
                {now !== "none" && s.hidden.length > 0 && (
                  <>
                    {" "}
                    Always hidden from them: <span className="text-ink-2">{s.hidden.join(", ")}</span>.
                  </>
                )}
              </p>
              {now === "some" && (
                <div className="mt-2.5 rounded-xl border border-border bg-surface p-3">
                  {s.cols.length === 0 ? (
                    <p className="text-[12.5px] text-ink-3">No columns found. Check this sheet&apos;s tabs on Data &amp; setup.</p>
                  ) : (
                    <>
                      <p className="pb-2 text-[12.5px] text-ink-2">
                        Tick the columns {name} can change: {sheetAccessLabel({ mode: "some", cols })}
                      </p>
                      <div className="grid max-h-64 grid-cols-1 gap-x-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                        {s.cols.map((c) => (
                          <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 text-[13px] hover:bg-surface-2">
                            <input
                              type="checkbox"
                              checked={cols.includes(c.key)}
                              onChange={(e) => set(s.id, { ...shown[s.id], mode: "some", cols: e.target.checked ? [...cols, c.key] : cols.filter((k) => k !== c.key) })}
                            />
                            <span className="truncate" title={c.label}>
                              {c.label}
                            </span>
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
              {now !== "none" && shown[s.id] && <SheetLimits sheet={s} name={name} access={shown[s.id]} onChange={(a) => set(s.id, a)} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type RowsKind = "all" | "value" | "numbers";

/**
 * Which rows and which columns of a sheet one person gets: every row, rows where a column
 * has one of the chosen values (BRAND is SH), or rows by number (10–200); every column, or
 * only the ticked ones. Saved as soon as something complete is chosen.
 */
function SheetLimits({ sheet, name, access, onChange }: { sheet: SheetForAccess; name: string; access: SheetAccess; onChange: (a: SheetAccess) => void }) {
  const lim = access.rows;
  const [kind, setKind] = useState<RowsKind>(lim?.by ?? "all");
  const [col, setCol] = useState(lim?.by === "value" ? lim.col : "");
  const [typed, setTyped] = useState("");
  const [numbers, setNumbers] = useState(lim?.by === "numbers" ? lim.ranges.map((r) => (r.from === r.to ? `${r.from}` : `${r.from}-${r.to}`)).join(", ") : "");
  const [numErr, setNumErr] = useState("");
  const [someCols, setSomeCols] = useState(!!access.see?.length);
  const values = lim?.by === "value" && lim.col === col ? lim.values : [];
  const listed = col ? (sheet.values?.[col] ?? []) : [];
  const see = access.see ?? [];

  const save = (rows: RowLimit | undefined, seeCols: string[] = see) => {
    const next: SheetAccess = { mode: access.mode, cols: access.cols };
    if (rows) next.rows = rows;
    if (seeCols.length) next.see = seeCols;
    onChange(next);
  };
  const setValues = (vals: string[]) => save(vals.length && col ? { by: "value", col, values: vals } : undefined);
  const pickKind = (k: RowsKind) => {
    setKind(k);
    // Back to every row at once; the other two are saved once they are filled in.
    if (k === "all" && lim) save(undefined);
  };

  const radio = (k: RowsKind, label: string) => (
    <label className="flex cursor-pointer items-center gap-1.5 text-[13px]">
      <input type="radio" name={`rows-${sheet.id}`} checked={kind === k} onChange={() => pickKind(k)} /> {label}
    </label>
  );

  return (
    <div className="mt-2.5 space-y-3 rounded-xl border border-border bg-surface p-3">
      <div>
        <p className="pb-1.5 text-[12.5px] font-medium text-ink-2">Rows {name} gets</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {radio("all", "Every row")}
          {radio("value", "Rows where a column is…")}
          {radio("numbers", "Rows by number")}
        </div>
        <p className="mt-1 text-[12px] text-ink-3">Saved now: {lim ? rowLimitLabel(lim) : "every row"}.</p>

        {kind === "value" && (
          <div className="mt-2.5 space-y-2">
            <select
              className="input max-w-[280px] py-1.5 text-[13px]"
              value={col}
              onChange={(e) => {
                setCol(e.target.value);
                if (lim?.by === "value") save(undefined);
              }}
              aria-label="Column that picks the rows"
            >
              <option value="">Choose a column (e.g. Brand, Assigned to)</option>
              {sheet.cols.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            {col && (
              <>
                {listed.length > 0 && (
                  <div className="grid max-h-48 grid-cols-1 gap-x-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                    {listed.map((v) => (
                      <label key={v} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-[13px] hover:bg-surface-2">
                        <input
                          type="checkbox"
                          checked={values.some((x) => x.toUpperCase() === v.toUpperCase())}
                          onChange={(e) => setValues(e.target.checked ? [...values, v] : values.filter((x) => x.toUpperCase() !== v.toUpperCase()))}
                        />
                        <span className="truncate" title={v}>
                          {v}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = typed.replace(/\s+/g, " ").trim();
                    if (v && !values.some((x) => x.toUpperCase() === v.toUpperCase())) setValues([...values, v]);
                    setTyped("");
                  }}
                >
                  <input className="input max-w-[220px] py-1.5 text-[13px]" placeholder={listed.length ? "Or type another value" : "Type a value, e.g. SH"} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Value" />
                  <button type="submit" className="btn btn-sm">
                    Add value
                  </button>
                </form>
                {values.length > 0 && (
                  <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-2">
                    {name} gets {rowLimitLabel({ by: "value", col, values })}.
                    {values
                      .filter((v) => !listed.some((x) => x.toUpperCase() === v.toUpperCase()))
                      .map((v) => (
                        <button key={v} type="button" className="rounded-full border border-border px-2 py-0.5 text-[12px] hover:border-critical" onClick={() => setValues(values.filter((x) => x !== v))} title="Remove">
                          {v} ×
                        </button>
                      ))}
                  </p>
                )}
                {!values.length && <p className="text-[12.5px] text-ink-3">Tick or type at least one value. Until then {name} keeps every row.</p>}
                <p className="text-[12px] text-ink-3">Rows {name} adds, or types in below the sheet, get the first value, so they stay theirs. A tab without this column shows them no rows.</p>
              </>
            )}
          </div>
        )}

        {kind === "numbers" && (
          <form
            className="mt-2.5 space-y-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const ranges = parseRowRanges(numbers);
              if (!ranges) return setNumErr("Type row numbers like 10-200, 305.");
              setNumErr("");
              save({ by: "numbers", ranges });
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <input className="input max-w-[240px] py-1.5 text-[13px]" placeholder="e.g. 10-200, 305" value={numbers} onChange={(e) => setNumbers(e.target.value)} aria-label="Row numbers" />
              <button type="submit" className="btn btn-sm">
                Save rows
              </button>
              {lim?.by === "numbers" && <span className="text-[12.5px] text-ink-2">Now: {rowLimitLabel(lim)}</span>}
            </div>
            {numErr && <p className="text-[12.5px] text-critical-ink">{numErr}</p>}
            <p className="text-[12px] text-ink-3">
              The same row numbers on every tab, plus the header row. Row numbers don&apos;t move when rows are added above them, and {name} can&apos;t add rows; a column&apos;s value
              (above) keeps up better.
            </p>
          </form>
        )}
      </div>

      <div className="border-t border-line pt-3">
        <p className="pb-1.5 text-[12.5px] font-medium text-ink-2">Columns {name} sees</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-[13px]">
            <input
              type="radio"
              name={`see-${sheet.id}`}
              checked={!someCols}
              onChange={() => {
                setSomeCols(false);
                if (see.length) save(lim, []);
              }}
            />{" "}
            Every column
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-[13px]">
            <input type="radio" name={`see-${sheet.id}`} checked={someCols} onChange={() => setSomeCols(true)} /> Only the columns I tick
          </label>
        </div>
        {someCols && (
          <>
            <div className="mt-2 grid max-h-56 grid-cols-1 gap-x-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {sheet.cols.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-[13px] hover:bg-surface-2">
                  <input type="checkbox" checked={see.includes(c.key)} onChange={(e) => save(lim, e.target.checked ? [...see, c.key] : see.filter((k) => k !== c.key))} />
                  <span className="truncate" title={c.label}>
                    {c.label}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-ink-3">
              {see.length ? `${name} sees ${see.length} column${see.length === 1 ? "" : "s"}; they can change only columns they see.` : `Tick at least one column. Until then ${name} sees every column.`} With only some rows or
              columns, formulas can&apos;t be typed.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function Line({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 py-1.5 text-[13px] text-onyx-ink-2">
      <Icon name={icon} size={15} className="shrink-0 text-gold-2" />
      <span className="truncate">{children}</span>
    </li>
  );
}

/** What is open for this person right now; the rest of their menu has locks. */
export function MenuPreview({ name, tabs, sheets }: { name: string; tabs: { label: string; key: StaffArea }[]; sheets: string[] }) {
  return (
    <div className="onyx-panel rounded-2xl px-5 py-5 shadow-card">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-gold-2">Open for {name}</p>
      <ul className="mt-2">
        <Line icon="pen">Home</Line>
        {tabs.map((t) => (
          <Line key={t.key} icon={tabIcon(t.key)}>
            {t.label}
          </Line>
        ))}
      </ul>
      {sheets.length > 0 && (
        <>
          <p className="mt-3 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-gold-2">Sheets</p>
          <ul className="mt-1">
            {sheets.map((s) => (
              <Line key={s} icon="grid">
                {s}
              </Line>
            ))}
          </ul>
        </>
      )}
      {!tabs.length && !sheets.length && <p className="mt-2 text-[12.5px] text-onyx-ink-2">Nothing yet: every tab is locked.</p>}
    </div>
  );
}

const tabIcon = (key: StaffArea) => GROUPS.flatMap((g) => g.rows).find((r) => r.key === key)?.icon ?? "grid";
