"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function BatchPicker({
  basePath,
  value,
  options,
}: {
  basePath: string;
  value: string;
  options: { id: string; label: string; group: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-ink-2">Batch</span>
      <select
        className="input min-w-[220px] font-medium"
        value={value}
        onChange={(e) => startTransition(() => router.push(`${basePath}?batch=${encodeURIComponent(e.target.value)}`, { scroll: false }))}
      >
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {options
              .filter((o) => o.group === g)
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      {pending && <span className="text-xs text-ink-3">Loading…</span>}
    </label>
  );
}
