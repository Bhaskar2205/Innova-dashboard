"use client";

import { useState } from "react";
import { STAFF_AREAS, type SheetAccess, type StaffArea } from "@/lib/types";

export type SheetChoice = { id: string; label: string; cols: { key: string; label: string }[] };

/**
 * "What can they do?" for a staff member: a dropdown of tick boxes, one per page of the
 * menu, then one per linked sheet. A ticked sheet gets its own dropdown: Whole table
 * access, or Selected access with the columns they may change.
 *
 * Pages go with the form as "access" values; sheets as one "sheets" field (JSON).
 */
export function AccessPicker({
  defaultValue = [],
  defaultSheets = {},
  sheets = [],
  name = "access",
}: {
  defaultValue?: StaffArea[];
  defaultSheets?: Record<string, SheetAccess>;
  sheets?: SheetChoice[];
  name?: string;
}) {
  const [picked, setPicked] = useState<StaffArea[]>(defaultValue);
  const [sheetAccess, setSheetAccess] = useState<Record<string, SheetAccess>>(defaultSheets);
  const nPages = picked.length;
  const nSheets = Object.keys(sheetAccess).filter((id) => sheets.some((s) => s.id === id)).length;
  const summary =
    nPages === 0 && nSheets === 0
      ? "Choose what they can do"
      : [
          nPages === STAFF_AREAS.length
            ? "Every page"
            : STAFF_AREAS.filter((a) => picked.includes(a.key))
                .map((a) => a.label)
                .join(", "),
          nSheets ? `${nSheets} sheet${nSheets === 1 ? "" : "s"}` : "",
        ]
          .filter(Boolean)
          .join(" · ");
  const toggle = (key: StaffArea, on: boolean) => setPicked((p) => (on ? [...p.filter((k) => k !== key), key] : p.filter((k) => k !== key)));
  const setSheet = (id: string, a: SheetAccess | null) =>
    setSheetAccess((cur) => {
      const next = { ...cur };
      if (a) next[id] = a;
      else delete next[id];
      return next;
    });

  return (
    <details className="group">
      <summary className="input flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className={`truncate ${nPages || nSheets ? "text-ink" : "text-ink-3"}`}>{summary}</span>
        <span className="shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden>
          ▾
        </span>
      </summary>
      <input type="hidden" name="sheets" value={JSON.stringify(sheetAccess)} />
      <div className="mt-1.5 rounded-xl border border-border bg-surface p-1.5 shadow-card">
        <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Pages</div>
        {STAFF_AREAS.map((a) => (
          <label key={a.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] text-ink hover:bg-surface-2">
            <input type="checkbox" name={name} value={a.key} checked={picked.includes(a.key)} onChange={(e) => toggle(a.key, e.target.checked)} />
            <span>
              {a.label} <span className="text-ink-3">· {a.hi}</span>
            </span>
          </label>
        ))}
        <div className="mt-1 flex gap-3 border-t border-line px-2.5 pb-1 pt-2 text-[12.5px] text-ink-2">
          <button type="button" className="underline underline-offset-2" onClick={() => setPicked(STAFF_AREAS.map((a) => a.key))}>
            Tick all pages
          </button>
          <button type="button" className="underline underline-offset-2" onClick={() => setPicked([])}>
            Clear pages
          </button>
        </div>

        {sheets.length > 0 && (
          <>
            <div className="mt-2 border-t border-line px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Sheets (edit in the sheet)</div>
            {sheets.map((s) => {
              const a = sheetAccess[s.id];
              return (
                <div key={s.id} className="rounded-lg px-2.5 py-2 hover:bg-surface-2">
                  <div className="flex flex-wrap items-center gap-2.5 text-[14px] text-ink">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input type="checkbox" checked={!!a} onChange={(e) => setSheet(s.id, e.target.checked ? { mode: "all", cols: [] } : null)} />
                      <span className="truncate">{s.label}</span>
                    </label>
                    {a && (
                      <select
                        className="input w-auto py-1 text-[13px]"
                        value={a.mode}
                        onChange={(e) => setSheet(s.id, { mode: e.target.value === "some" ? "some" : "all", cols: a.cols })}
                        aria-label={`Access to ${s.label}`}
                      >
                        <option value="all">Whole table access</option>
                        <option value="some">Selected access</option>
                      </select>
                    )}
                  </div>
                  {a?.mode === "some" && (
                    <div className="mt-2 rounded-lg border border-border bg-surface p-2">
                      <p className="px-1 pb-1.5 text-[12px] text-ink-3">
                        Tick the columns they can change. They still see the other columns (not owner-only ones) but can&apos;t change them.
                      </p>
                      {s.cols.length === 0 ? (
                        <p className="px-1 text-[12.5px] text-ink-3">No columns found. Check the sheet&apos;s tabs on Data &amp; setup.</p>
                      ) : (
                        <div className="grid max-h-56 grid-cols-1 gap-x-3 overflow-y-auto sm:grid-cols-2">
                          {s.cols.map((c) => (
                            <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-[13px] text-ink hover:bg-surface-2">
                              <input
                                type="checkbox"
                                checked={a.cols.includes(c.key)}
                                onChange={(e) => setSheet(s.id, { mode: "some", cols: e.target.checked ? [...a.cols, c.key] : a.cols.filter((k) => k !== c.key) })}
                              />
                              <span className="truncate" title={c.label}>
                                {c.label}
                              </span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </details>
  );
}
