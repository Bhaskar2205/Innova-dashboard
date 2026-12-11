"use client";

import { useState } from "react";
import { STAFF_AREAS, type StaffArea } from "@/lib/types";

/**
 * "What can they do?" for a staff member: a dropdown of tick boxes, one per part of
 * the staff portal. Each ticked box is sent as an "access" value with the form.
 */
export function AccessPicker({ defaultValue = [], name = "access" }: { defaultValue?: StaffArea[]; name?: string }) {
  const [picked, setPicked] = useState<StaffArea[]>(defaultValue);
  const summary =
    picked.length === 0
      ? "Choose what they can do"
      : picked.length === STAFF_AREAS.length
        ? "Everything"
        : STAFF_AREAS.filter((a) => picked.includes(a.key))
            .map((a) => a.label)
            .join(", ");
  const toggle = (key: StaffArea, on: boolean) => setPicked((p) => (on ? [...p.filter((k) => k !== key), key] : p.filter((k) => k !== key)));

  return (
    <details className="group">
      <summary className="input flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className={`truncate ${picked.length ? "text-ink" : "text-ink-3"}`}>{summary}</span>
        <span className="shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden>
          ▾
        </span>
      </summary>
      <div className="mt-1.5 rounded-xl border border-border bg-surface p-1.5 shadow-card">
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
            Tick all
          </button>
          <button type="button" className="underline underline-offset-2" onClick={() => setPicked([])}>
            Clear
          </button>
        </div>
      </div>
    </details>
  );
}
