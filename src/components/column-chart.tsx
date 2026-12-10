"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Columns for one series over a few periods. Thin columns (≤ 24px) with a rounded
 * data end on the baseline, hairline grid, value on top of each column, hover
 * tooltip, and a table view.
 */
export function ColumnChart({
  data,
  label,
  height = 220,
  color = "var(--series-1)",
  note,
}: {
  data: { key: string; label: string; value: number; detail?: string }[];
  label: string;
  height?: number;
  color?: string;
  note?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(420);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const m = { top: 22, right: 8, bottom: 26, left: 36 };
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = niceStep(max / 3);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const band = iw / Math.max(1, data.length);
  const bw = Math.min(24, band * 0.5);
  const y = (v: number) => ih - (v / top) * ih;
  const fmt = (n: number) => n.toLocaleString("en-IN");

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[12.5px] text-ink-3">{note}</span>
        <button type="button" className="btn btn-sm btn-ghost text-ink-2" onClick={() => setShowTable((v) => !v)}>
          {showTable ? "Show chart" : "Show table"}
        </button>
      </div>
      {showTable ? (
        <table className="table">
          <thead>
            <tr>
              <th>Month</th>
              <th className="num">{label}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key}>
                <td>{d.label}</td>
                <td className="num">{fmt(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div ref={wrap} className="relative" onMouseLeave={() => setHover(null)}>
          <svg width={width} height={height} role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`}>
            <g transform={`translate(${m.left},${m.top})`}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={0} x2={iw} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--axis)" : "var(--line)"} strokeWidth={1} />
                  <text x={-8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--ink-3)" className="tnum">
                    {fmt(t)}
                  </text>
                </g>
              ))}
              {data.map((d, i) => {
                const cx = band * i + band / 2;
                const h = ih - y(d.value);
                const r = Math.min(4, h);
                const x0 = cx - bw / 2;
                return (
                  <g key={d.key} onMouseEnter={() => setHover(i)}>
                    <rect x={band * i} y={0} width={band} height={ih} fill={hover === i ? "var(--surface-2)" : "transparent"} />
                    {d.value > 0 && (
                      <path
                        d={`M${x0},${ih} V${ih - h + r} Q${x0},${ih - h} ${x0 + r},${ih - h} H${x0 + bw - r} Q${x0 + bw},${ih - h} ${x0 + bw},${ih - h + r} V${ih} Z`}
                        fill={color}
                        opacity={hover === null || hover === i ? 1 : 0.55}
                      />
                    )}
                    <text x={cx} y={ih - h - 6} textAnchor="middle" fontSize={11.5} fill="var(--ink)" className="tnum" fontWeight={500}>
                      {fmt(d.value)}
                    </text>
                    <text x={cx} y={ih + 17} textAnchor="middle" fontSize={11} fill="var(--ink-3)">
                      {d.label}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
          {hover !== null && data[hover] && (
            <div
              className="pointer-events-none absolute z-10 rounded-lg border border-border bg-surface px-3 py-2 text-[12.5px] shadow-lift"
              style={{ left: Math.min(width - 170, Math.max(0, m.left + band * hover + band / 2 - 80)), top: 0 }}
            >
              <div className="font-medium">{data[hover].label}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-ink-2">
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} aria-hidden />
                {label}: <span className="tnum font-medium text-ink">{fmt(data[hover].value)}</span>
              </div>
              {data[hover].detail && <div className="mt-0.5 text-ink-3">{data[hover].detail}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
