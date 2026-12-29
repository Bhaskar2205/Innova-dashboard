"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { addSheetRow } from "@/app/sheet-actions";
import { shrinkPhoto } from "@/lib/shrink-photo";

/**
 * One field of a new row, one per column of the sheet, in the sheet's order.
 * - brand: the client/brand dropdown (with + New for one not listed yet).
 * - collection: narrowed to the chosen brand's collections.
 * - select: a dropdown list set on the column (or the values the column already holds).
 * - formula: worked out by the sheet (the row above's formula, moved down), shown only.
 */
export type NewField = {
  col: number;
  letter: string;
  key: string;
  label: string;
  kind: "text" | "number" | "date" | "select" | "brand" | "collection" | "image" | "formula";
  options?: string[];
  /** Values the column already has, offered as you type. */
  suggest?: string[];
  value?: string;
  placeholder?: string;
  required?: boolean;
  note?: string;
};

export function NewRowForm({
  sheetId,
  gid,
  tabName,
  fields,
  byBrand,
  sheetHref,
}: {
  sheetId: string;
  gid: string;
  tabName: string;
  fields: NewField[];
  /** Brand → its collections, for the collection list. */
  byBrand: Record<string, string[]>;
  sheetHref: string;
}) {
  const router = useRouter();
  const start = () => Object.fromEntries(fields.map((f) => [f.col, f.value ?? ""]));
  const [vals, setVals] = useState<Record<number, string>>(start);
  const [photos, setPhotos] = useState<Record<number, { file: File; preview: string }>>({});
  const [newBrand, setNewBrand] = useState<Record<number, boolean>>({});
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, go] = useTransition();
  const brandField = fields.find((f) => f.kind === "brand");
  const brand = brandField ? (vals[brandField.col] ?? "").trim().toUpperCase() : "";
  const collections = useMemo(() => {
    if (!brand) return [...new Set(Object.values(byBrand).flat())].sort();
    const hit = Object.entries(byBrand).find(([b]) => b.trim().toUpperCase() === brand);
    return hit ? hit[1] : [];
  }, [byBrand, brand]);

  const set = (col: number, v: string) => setVals((x) => ({ ...x, [col]: v }));
  const missing = fields.filter((f) => f.required && f.kind !== "formula" && !(f.kind === "image" ? photos[f.col] : (vals[f.col] ?? "").trim()));

  function submit() {
    if (missing.length) {
      setStatus({ ok: false, text: `Fill in ${missing.map((f) => f.label).join(", ")}.` });
      return;
    }
    go(async () => {
      try {
        const fd = new FormData();
        for (const f of fields) {
          if (f.kind === "formula") continue;
          if (f.kind === "image") {
            const p = photos[f.col];
            if (p) {
              const small = await shrinkPhoto(p.file);
              fd.set(`img${f.col}`, small, "photo.jpg");
            }
          } else if ((vals[f.col] ?? "").trim()) fd.set(`c${f.col}`, vals[f.col].trim());
        }
        let size = 0;
        for (const [, x] of fd.entries()) size += typeof x === "string" ? x.length : x.size;
        if (size > 3_900_000) return setStatus({ ok: false, text: "The photos are too big to send together (over 4 MB). Use fewer or smaller photos." });
        const r = await addSheetRow(sheetId, gid, fd);
        if (r?.error) return setStatus({ ok: false, text: r.error });
        setStatus({ ok: true, text: r?.message ?? "Added." });
        Object.values(photos).forEach((p) => URL.revokeObjectURL(p.preview));
        setPhotos({});
        // Fresh numbers (the next SKU, serial number) for the next order.
        router.refresh();
      } catch (e) {
        setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) });
      }
    });
  }

  const input = "input w-full";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-5"
    >
      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((f) => {
          // A photo field holds its own buttons, so it isn't one label.
          const Wrap = f.kind === "image" ? "div" : "label";
          return (
          <Wrap key={f.col} className={`block ${f.kind === "image" ? "sm:row-span-2" : ""}`}>
            <span className="mb-1 flex items-baseline gap-1.5 text-[12.5px] font-medium text-ink-2">
              <span className="tnum rounded bg-surface-2 px-1 text-[10.5px] text-ink-3">{f.letter}</span>
              {f.label}
              {f.required && <span className="text-[#b8650f]">*</span>}
            </span>
            {f.kind === "formula" ? (
              <div className="input w-full truncate bg-surface-2 italic text-ink-3" title={f.value}>
                Worked out by the sheet
              </div>
            ) : f.kind === "image" ? (
              <ImageField
                photo={photos[f.col]}
                onPick={(file) =>
                  setPhotos((x) => {
                    if (x[f.col]) URL.revokeObjectURL(x[f.col].preview);
                    return { ...x, [f.col]: { file, preview: URL.createObjectURL(file) } };
                  })
                }
                onClear={() =>
                  setPhotos((x) => {
                    const n = { ...x };
                    if (n[f.col]) URL.revokeObjectURL(n[f.col].preview);
                    delete n[f.col];
                    return n;
                  })
                }
              />
            ) : f.kind === "brand" && !newBrand[f.col] ? (
              <select
                className={input}
                value={vals[f.col] ?? ""}
                onChange={(e) => (e.target.value === "__new" ? (setNewBrand((x) => ({ ...x, [f.col]: true })), set(f.col, "")) : set(f.col, e.target.value))}
              >
                <option value="">Choose…</option>
                {(f.options ?? []).map((o) => (
                  <option key={o}>{o}</option>
                ))}
                <option value="__new">+ New one…</option>
              </select>
            ) : f.kind === "select" ? (
              <select className={input} value={vals[f.col] ?? ""} onChange={(e) => set(f.col, e.target.value)}>
                <option value="">—</option>
                {(f.options ?? []).map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : (
              <>
                <input
                  className={input}
                  type={f.kind === "date" ? "date" : "text"}
                  inputMode={f.kind === "number" ? "decimal" : undefined}
                  value={vals[f.col] ?? ""}
                  placeholder={f.kind === "brand" ? "Type the new name" : f.placeholder}
                  list={f.kind === "collection" ? `nf-coll-${f.col}` : f.suggest?.length ? `nf-${f.col}` : undefined}
                  onChange={(e) => set(f.col, e.target.value)}
                  autoFocus={f.kind === "brand" && newBrand[f.col]}
                />
                {f.kind === "collection" && (
                  <datalist id={`nf-coll-${f.col}`}>
                    {collections.map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                )}
                {f.kind !== "collection" && !!f.suggest?.length && (
                  <datalist id={`nf-${f.col}`}>
                    {f.suggest.map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                )}
              </>
            )}
            {f.note && <span className="mt-1 block text-[11.5px] text-ink-3">{f.note}</span>}
          </Wrap>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Adding…" : `Add to ${tabName}`}
        </button>
        <button
          type="button"
          className="btn"
          disabled={pending}
          onClick={() => {
            setVals(start());
            setPhotos({});
            setStatus(null);
          }}
        >
          Clear
        </button>
        {status && (
          <span role="status" className={`text-[13.5px] ${status.ok ? "text-good-ink" : "text-critical-ink"}`}>
            {status.ok ? "✓ " : ""}
            {status.text}{" "}
            {status.ok && (
              <Link className="underline" href={sheetHref}>
                See it in the sheet
              </Link>
            )}
          </span>
        )}
      </div>
    </form>
  );
}

function ImageField({ photo, onPick, onClear }: { photo?: { file: File; preview: string }; onPick: (f: File) => void; onClear: () => void }) {
  return (
    <div
      className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-surface-2 p-2"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
        if (f) onPick(f);
      }}
      onPaste={(e) => {
        const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
        if (f) onPick(f);
      }}
    >
      <span className="grid h-[84px] w-[84px] shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-white">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo.preview} alt="Chosen photo" className="h-full w-full object-contain" />
        ) : (
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-ink-3" aria-hidden>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <circle cx="9" cy="10" r="1.6" />
            <path d="M21 16l-5-5-8 8" />
          </svg>
        )}
      </span>
      <span className="min-w-0 space-y-1.5 text-[12px] text-ink-3">
        <span className="btn btn-sm relative cursor-pointer">
          {photo ? "Change photo" : "Choose photo"}
          <input
            type="file"
            accept="image/*"
            className="absolute inset-0 cursor-pointer opacity-0"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onPick(f);
            }}
          />
        </span>
        {photo ? (
          <button type="button" className="block underline" onClick={onClear}>
            Remove
          </button>
        ) : (
          <span className="block">or drop / paste one here</span>
        )}
      </span>
    </div>
  );
}
