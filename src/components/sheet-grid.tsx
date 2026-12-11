"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { colLetter } from "@/lib/sheet-grid";
import { deleteSheetColumn, deleteSheetRow, insertSheetColumn, insertSheetRow, saveSheetCell, setSheetHeaderRow, setSheetOwnerOnly } from "@/app/sheet-actions";

/**
 * One tab of a sheet, laid out like Google Sheets: column letters, row numbers, the rows
 * up to the header kept at the top while scrolling. Only the rows in view are drawn, so
 * tabs with thousands of rows stay quick.
 *
 * Click a cell to select it; double-click, Enter or start typing to change it (a value or
 * a formula). Enter saves and moves down, Tab saves and moves right, Esc cancels. Arrow
 * keys move. Clicking a row number gives row tools (owner and Whole table access);
 * clicking a column letter gives column tools (owner only).
 */

export type SheetGridProps = {
  sheetId: string;
  gid: string;
  rows: string[][];
  rowNums: number[];
  cols: number[];
  keys: string[];
  headerRow: number;
  headerFound: "auto" | "chosen";
  formulas: Record<string, string>;
  editable: number[];
  /** May add and delete rows and choose the header row. */
  rowTools: boolean;
  ownerOnly: string[];
  owner: boolean;
  live: boolean;
};

const ROW_H = 30;
const COL_W = 136;
const NUM_W = 54;
const OVERSCAN = 12;

type Res = { error?: string; message?: string } | void;

export function SheetGrid(p: SheetGridProps) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  useEffect(() => setEdits({}), [p.rows]);
  const [sel, setSel] = useState<{ i: number; c: number } | null>(null);
  const [draft, setDraftState] = useState<string | null>(null);
  // Enter, Tab and leaving the cell can all finish the same edit; only the first one saves.
  const editing = useRef(false);
  const setDraft = (v: string | null) => {
    editing.current = v !== null;
    setDraftState(v);
  };
  const [tool, setTool] = useState<{ kind: "col"; c: number } | { kind: "row"; idx: number } | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [q, setQ] = useState("");
  const [onlyData, setOnlyData] = useState(false);
  const [, start] = useTransition();
  const [saving, setSaving] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(600);

  const editableCols = useMemo(() => new Set(p.editable), [p.editable]);
  const hidden = useMemo(() => new Set(p.ownerOnly), [p.ownerOnly]);
  const headerIdx = Math.max(0, p.rowNums.indexOf(p.headerRow));
  const frozen = useMemo(() => p.rows.slice(0, headerIdx + 1).map((_, i) => i), [p.rows, headerIdx]);

  // Body rows (below the header), after the search and "only rows with data".
  const body = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out: number[] = [];
    for (let i = headerIdx + 1; i < p.rows.length; i++) {
      const vals = p.cols.map((c) => p.rows[i][c] ?? "");
      if (onlyData && !vals.some(Boolean)) continue;
      if (needle && !vals.join(" ").toLowerCase().includes(needle)) continue;
      out.push(i);
    }
    return out;
  }, [p.rows, p.cols, q, onlyData, headerIdx]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const headH = (frozen.length + 1) * ROW_H;
  // Body row i sits at headH + i × ROW_H; the frozen rows cover the top of the view.
  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const last = Math.min(body.length, Math.ceil((scrollTop + viewH - headH) / ROW_H) + OVERSCAN);

  const cellKey = (idx: number, col: number) => `${p.rowNums[idx]}:${col}`;
  const valueOf = (idx: number, col: number) => edits[cellKey(idx, col)] ?? p.rows[idx]?.[col] ?? "";
  const formulaOf = (idx: number, col: number) => p.formulas[cellKey(idx, col)];
  const canEdit = (idx: number, col: number) => p.live && editableCols.has(col) && (p.owner || idx > headerIdx);

  const run = useCallback(
    (work: () => Promise<Res>, onError?: () => void) => {
      setSaving((n) => n + 1);
      start(async () => {
        try {
          const res = await work();
          if (res?.error) {
            onError?.();
            setStatus({ ok: false, text: res.error });
          } else setStatus({ ok: true, text: res?.message ?? "Saved." });
        } catch (e) {
          onError?.();
          setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) });
        } finally {
          setSaving((n) => n - 1);
        }
      });
    },
    [start],
  );

  function commit(idx: number, col: number, text: string) {
    const key = cellKey(idx, col);
    const was = valueOf(idx, col);
    const formula = formulaOf(idx, col);
    if (text === (formula ?? was)) return;
    setEdits((e) => ({ ...e, [key]: text }));
    run(
      () => saveSheetCell(p.sheetId, p.gid, p.rowNums[idx], col, text, was),
      () =>
        setEdits((e) => {
          const n = { ...e };
          delete n[key];
          return n;
        }),
    );
  }

  /** Selection lives in body coordinates: i = position in the body list, c = position in p.cols. */
  const selIdx = sel ? body[sel.i] : undefined;
  const selCol = sel ? p.cols[sel.c] : undefined;

  function move(di: number, dc: number) {
    if (!sel) return;
    const i = Math.min(body.length - 1, Math.max(0, sel.i + di));
    const c = Math.min(p.cols.length - 1, Math.max(0, sel.c + dc));
    setSel({ i, c });
    const el = scroller.current;
    if (el) {
      const top = headH + i * ROW_H;
      if (top < el.scrollTop + headH) el.scrollTop = top - headH;
      else if (top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H - el.clientHeight;
    }
  }

  function startEdit(initial?: string) {
    if (selIdx === undefined || selCol === undefined || !canEdit(selIdx, selCol)) {
      if (selIdx !== undefined && selCol !== undefined && p.live) setStatus({ ok: false, text: "You can't change this column." });
      return;
    }
    setDraft(initial ?? formulaOf(selIdx, selCol) ?? valueOf(selIdx, selCol));
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (draft !== null || !sel) return;
    if (e.key === "ArrowDown") move(1, 0);
    else if (e.key === "ArrowUp") move(-1, 0);
    else if (e.key === "ArrowRight" || e.key === "Tab") move(0, e.shiftKey && e.key === "Tab" ? -1 : 1);
    else if (e.key === "ArrowLeft") move(0, -1);
    else if (e.key === "Enter" || e.key === "F2") startEdit();
    else if ((e.key === "Delete" || e.key === "Backspace") && selIdx !== undefined && selCol !== undefined && canEdit(selIdx, selCol)) commit(selIdx, selCol, "");
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) startEdit(e.key);
    else return;
    e.preventDefault();
  }

  function finish(save: boolean, then?: [number, number]) {
    if (!editing.current) return;
    editing.current = false;
    if (save && draft !== null && selIdx !== undefined && selCol !== undefined) commit(selIdx, selCol, draft);
    setDraft(null);
    if (then) move(then[0], then[1]);
    scroller.current?.focus();
  }

  // Owner tools for a column or a row.
  const toolCol = tool?.kind === "col" ? p.cols[tool.c] : undefined;
  const toolIdx = tool?.kind === "row" ? tool.idx : undefined;

  const td = "border-b border-r border-line px-2 text-[13px] leading-[30px] whitespace-nowrap overflow-hidden text-ellipsis";

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input className="input max-w-[260px] py-1.5 text-[13px]" placeholder="Search this tab" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search this tab" />
        <label className="flex items-center gap-1.5 text-[13px] text-ink-2">
          <input type="checkbox" checked={onlyData} onChange={(e) => setOnlyData(e.target.checked)} /> Only rows with data
        </label>
        <span className="text-[12.5px] text-ink-3">{body.length.toLocaleString("en-IN")} rows</span>
        <span className="ml-auto text-[12.5px]" role="status">
          {saving > 0 ? (
            <span className="text-ink-2">Saving…</span>
          ) : status ? (
            <span className={status.ok ? "text-good-ink" : "text-critical-ink"}>{status.text}</span>
          ) : p.live ? (
            <span className="text-ink-3">{p.editable.length ? "Double-click a cell to change it. Saves straight to Google." : "You can look but not change anything here."}</span>
          ) : null}
        </span>
      </div>

      {(p.owner || p.rowTools) && tool && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-[13px]">
          {toolCol !== undefined ? (
            <>
              <span className="font-medium">
                Column {colLetter(toolCol)} · {p.keys[toolCol]?.toLowerCase()}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!p.live}
                onClick={() => {
                  const name = window.prompt("New name for this column", p.rows[headerIdx]?.[toolCol] ?? "");
                  if (name !== null) run(() => saveSheetCell(p.sheetId, p.gid, p.headerRow, toolCol, name, p.rows[headerIdx]?.[toolCol] ?? ""));
                }}
              >
                Rename
              </button>
              {(["left", "right"] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  className="btn btn-sm"
                  disabled={!p.live}
                  onClick={() => {
                    const name = window.prompt(`Name of the new column (${side} of ${colLetter(toolCol)})`, "");
                    if (name !== null) run(() => insertSheetColumn(p.sheetId, p.gid, side === "left" ? toolCol : toolCol + 1, name));
                  }}
                >
                  Add column {side}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => run(() => setSheetOwnerOnly(p.sheetId, p.keys[toolCol], !hidden.has(p.keys[toolCol]), p.ownerOnly))}
              >
                {hidden.has(p.keys[toolCol]) ? "Show to staff" : "Hide from staff"}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost btn-danger"
                disabled={!p.live}
                onClick={() => {
                  if (window.confirm(`Delete column ${colLetter(toolCol)} (${p.keys[toolCol]?.toLowerCase()}) from the Google Sheet, with everything in it? This can't be undone here.`)) {
                    run(() => deleteSheetColumn(p.sheetId, p.gid, toolCol, p.keys[toolCol]));
                    setTool(null);
                  }
                }}
              >
                Delete column
              </button>
            </>
          ) : toolIdx !== undefined ? (
            <>
              <span className="font-medium">Row {p.rowNums[toolIdx]}</span>
              {(p.owner || toolIdx > headerIdx) && (
                <button type="button" className="btn btn-sm" disabled={!p.live} onClick={() => run(() => insertSheetRow(p.sheetId, p.gid, p.rowNums[toolIdx]))}>
                  Add row above
                </button>
              )}
              <button type="button" className="btn btn-sm" disabled={!p.live} onClick={() => run(() => insertSheetRow(p.sheetId, p.gid, p.rowNums[toolIdx] + 1))}>
                Add row below
              </button>
              {p.rowNums[toolIdx] !== p.headerRow && (
                <button type="button" className="btn btn-sm" onClick={() => run(() => setSheetHeaderRow(p.sheetId, p.gid, p.rowNums[toolIdx]))}>
                  Use as header row
                </button>
              )}
              {p.headerFound === "chosen" && p.rowNums[toolIdx] === p.headerRow && (
                <button type="button" className="btn btn-sm" onClick={() => run(() => setSheetHeaderRow(p.sheetId, p.gid, 0))}>
                  Find header row automatically
                </button>
              )}
              {(p.owner || toolIdx > headerIdx) && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost btn-danger"
                  disabled={!p.live}
                  onClick={() => {
                    if (window.confirm(`Delete row ${p.rowNums[toolIdx]} from the Google Sheet? This can't be undone here.`)) {
                      run(() => deleteSheetRow(p.sheetId, p.gid, p.rowNums[toolIdx], (p.rows[toolIdx] ?? []).join("|")));
                      setTool(null);
                    }
                  }}
                >
                  Delete row
                </button>
              )}
            </>
          ) : null}
          <button type="button" className="ml-auto text-[12.5px] text-ink-2 underline" onClick={() => setTool(null)}>
            Close
          </button>
        </div>
      )}

      <div
        ref={scroller}
        tabIndex={0}
        onKeyDown={onKey}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="relative max-h-[72vh] min-h-[320px] overflow-auto rounded-xl border border-border bg-surface outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold-2)]"
        aria-label="Sheet"
      >
        <table className="border-separate border-spacing-0" style={{ tableLayout: "fixed", width: NUM_W + p.cols.length * COL_W }}>
          <colgroup>
            <col style={{ width: NUM_W }} />
            {p.cols.map((c) => (
              <col key={c} style={{ width: COL_W }} />
            ))}
          </colgroup>
          <thead>
            <tr style={{ height: ROW_H }}>
              <th className="sticky left-0 top-0 z-30 border-b border-r border-line bg-surface-2" />
              {p.cols.map((c, ci) => (
                <th
                  key={c}
                  className={`sticky top-0 z-20 border-b border-r border-line bg-surface-2 text-center text-[11.5px] font-medium text-ink-3 ${p.owner ? "cursor-pointer hover:text-ink" : ""} ${selCol === c ? "text-ink" : ""}`}
                  onClick={p.owner ? () => setTool({ kind: "col", c: ci }) : undefined}
                  title={p.owner ? `Column ${colLetter(c)}: rename, add, delete, hide from staff` : undefined}
                >
                  {colLetter(c)}
                  {p.owner && hidden.has(p.keys[c]) && (
                    <span className="ml-1" title="Hidden from staff">
                      🔒
                    </span>
                  )}
                </th>
              ))}
            </tr>
            {frozen.map((idx, k) => {
              const isHeader = idx === headerIdx;
              return (
                <tr key={idx} style={{ height: ROW_H }}>
                  <th
                    className={`sticky left-0 z-30 border-b border-r border-line bg-surface-2 text-[11.5px] font-medium text-ink-3 ${p.owner || p.rowTools ? "cursor-pointer hover:text-ink" : ""}`}
                    style={{ top: (k + 1) * ROW_H }}
                    onClick={p.owner || p.rowTools ? () => setTool({ kind: "row", idx }) : undefined}
                  >
                    {p.rowNums[idx]}
                  </th>
                  {p.cols.map((c) => (
                    <th
                      key={c}
                      className={`${td} sticky z-10 text-left ${isHeader ? "font-semibold text-ink" : "font-normal text-ink-2"}`}
                      style={{ top: (k + 1) * ROW_H, background: isHeader ? "color-mix(in srgb, var(--gold-2) 14%, var(--surface))" : "var(--surface)" }}
                      title={valueOf(idx, c)}
                    >
                      {valueOf(idx, c)}
                    </th>
                  ))}
                </tr>
              );
            })}
          </thead>
          <tbody>
            {first > 0 && (
              <tr aria-hidden>
                <td colSpan={p.cols.length + 1} style={{ height: first * ROW_H, padding: 0, border: 0 }} />
              </tr>
            )}
            {body.slice(first, last).map((idx, k) => {
              const i = first + k;
              return (
                <tr key={idx} style={{ height: ROW_H }}>
                  <th
                    className={`sticky left-0 z-10 border-b border-r border-line bg-surface-2 text-[11.5px] font-medium text-ink-3 ${p.owner || p.rowTools ? "cursor-pointer hover:text-ink" : ""} ${sel?.i === i ? "text-ink" : ""}`}
                    onClick={p.owner || p.rowTools ? () => setTool({ kind: "row", idx }) : undefined}
                  >
                    {p.rowNums[idx]}
                  </th>
                  {p.cols.map((c, ci) => {
                    const selected = sel?.i === i && sel?.c === ci;
                    const formula = formulaOf(idx, c);
                    const editableHere = canEdit(idx, c);
                    const value = valueOf(idx, c);
                    const pending = edits[cellKey(idx, c)] !== undefined;
                    return (
                      <td
                        key={c}
                        className={`${td} relative ${formula ? "italic text-ink-2" : ""} ${pending ? "text-accent" : ""} ${selected ? "outline outline-2 -outline-offset-2 outline-[var(--gold-2)]" : ""}`}
                        style={{ background: editableHere ? "var(--surface)" : "color-mix(in srgb, var(--surface-2) 90%, var(--surface))" }}
                        onClick={() => setSel({ i, c: ci })}
                        onDoubleClick={() => {
                          setSel({ i, c: ci });
                          if (editableHere) setDraft(formula ?? value);
                        }}
                        title={formula ?? value}
                      >
                        {selected && draft !== null ? (
                          <input
                            autoFocus
                            className="absolute inset-0 w-full border-0 bg-surface px-2 text-[13px] outline outline-2 -outline-offset-2 outline-[var(--gold-2)]"
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={() => finish(true)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                finish(true, [1, 0]);
                              } else if (e.key === "Tab") {
                                e.preventDefault();
                                finish(true, [0, e.shiftKey ? -1 : 1]);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                finish(false);
                              }
                            }}
                          />
                        ) : (
                          value
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {last < body.length && (
              <tr aria-hidden>
                <td colSpan={p.cols.length + 1} style={{ height: (body.length - last) * ROW_H, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-ink-3">
        {p.live ? "Changes are saved straight into the Google Sheet. " : ""}
        Grey cells can&apos;t be changed by you{p.owner ? "" : " (other departments' columns)"}. Italic cells are worked out by a formula; type = to enter one.
        {p.owner ? " Click a column letter or row number for its tools." : p.rowTools ? " Click a row number to add or delete rows." : ""}
      </p>
    </div>
  );
}
