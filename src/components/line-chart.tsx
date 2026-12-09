"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { date } from "@/lib/format";

type Series = { key: string; label: string; color: string };

/**
 * Line chart, one shared y-axis. 2px lines, hairline grid, crosshair + one tooltip
 * listing every series, legend above, end labels, and a table view.
 */
export function LineChart({
  data,
  xKey,
  series,
  height = 260,
}: {
  /** x values are ISO dates (YYYY-MM-DD) */
  data: Record<string, number | string>[];
  xKey: string;
  series: Series[];
  height?: number;
}) {
  const xFormat = (x: string) => date(x, true);
  const yFormat = (n: number) => n.toLocaleString("en-IN");
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  // End labels only when every line ends well apart; otherwise the legend + tooltip carry identity.
  const lastRow = data[data.length - 1];
  const yMaxRaw = Math.max(1, ...data.flatMap((d) => series.map((sr) => Number(d[sr.key]) || 0)));
  const ihGuess = height - 40;
  const endYs = series.map((sr) => ihGuess - ((Number(lastRow?.[sr.key]) || 0) / yMaxRaw) * ihGuess).sort((a, b) => a - b);
  const showEnds = endYs.every((y, i) => i === 0 || y - endYs[i - 1] >= 16);
  const m = { top: 12, right: showEnds ? 110 : 16, bottom: 28, left: 52 };
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;

  const { ticks, yMax } = useMemo(() => {
    const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
    const step = niceStep(max / 4);
    const top = Math.ceil(max / step) * step;
    return { yMax: top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
  }, [data, series]);

  const x = (i: number) => (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => ih - (v / yMax) * ih;
  const last = data.length - 1;

  // End labels: nudge apart only if they'd overlap; drop to legend if they collide badly.
  const ends = showEnds ? series.map((s) => ({ s, y: y(Number(data[last]?.[s.key]) || 0) })) : [];

  const xTickEvery = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(iw / 70))));

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-4 text-[13px] text-ink-2">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-[2px] w-4 rounded" style={{ background: s.color }} aria-hidden />
              {s.label}
            </span>
          ))}
        </div>
        <button type="button" className="btn btn-sm btn-ghost text-ink-2" onClick={() => setShowTable((v) => !v)}>
          {showTable ? "Show chart" : "Show table"}
        </button>
      </div>

      {showTable ? (
        <div className="max-h-[320px] overflow-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Week of</th>
                {series.map((s) => (
                  <th key={s.key} className="num">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d, i) => (
                <tr key={i}>
                  <td>{xFormat(String(d[xKey]))}</td>
                  {series.map((s) => (
                    <td key={s.key} className="num">
                      {yFormat(Number(d[s.key]) || 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrap} className="relative">
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`Line chart: ${series.map((s) => s.label).join(", ")}`}
            onPointerMove={(e) => {
              const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
              const px = e.clientX - r.left - m.left;
              const i = Math.round((px / iw) * (data.length - 1));
              setHover(i >= 0 && i < data.length ? i : null);
            }}
            onPointerLeave={() => setHover(null)}
          >
            <g transform={`translate(${m.left},${m.top})`}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={0} x2={iw} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--axis)" : "var(--line)"} strokeWidth={1} />
                  <text x={-8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--ink-2)" className="tnum">
                    {compactTick(t)}
                  </text>
                </g>
              ))}
              {data.map((d, i) =>
                i === last || (i % xTickEvery === 0 && x(last) - x(i) > 56) ? (
                  <text
                    key={i}
                    x={x(i)}
                    y={ih + 18}
                    textAnchor={i === last && !ends.length ? "end" : i === 0 ? "start" : "middle"}
                    fontSize={11}
                    fill="var(--ink-2)"
                  >
                    {xFormat(String(d[xKey]))}
                  </text>
                ) : null,
              )}
              {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={ih} stroke="var(--axis)" strokeWidth={1} />}
              {series.map((s) => (
                <path
                  key={s.key}
                  d={data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(Number(d[s.key]) || 0)}`).join("")}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}
              {series.map((s) => {
                const i = hover ?? last;
                return (
                  <circle key={s.key} cx={x(i)} cy={y(Number(data[i]?.[s.key]) || 0)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
                );
              })}
              {ends.map(({ s, y: ly }) => (
                <text key={s.key} x={iw + 10} y={ly} dy="0.32em" fontSize={12} fill="var(--ink)">
                  {s.label.split(" ")[0]} <tspan fill="var(--ink-2)">{compactTick(Number(data[last]?.[s.key]) || 0)}</tspan>
                </text>
              ))}
            </g>
          </svg>
          {hover !== null && data[hover] && (
            <div
              className="pointer-events-none absolute z-10 min-w-[160px] rounded-lg border border-border bg-surface px-3 py-2 text-[13px] shadow-lg"
              style={{ left: Math.min(width - 180, m.left + x(hover) + 12), top: 8 }}
            >
              <div className="mb-1 text-ink-2">Week of {xFormat(String(data[hover][xKey]))}</div>
              {series.map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5 text-ink-2">
                    <span className="inline-block h-[2px] w-3" style={{ background: s.color }} />
                    {s.label}
                  </span>
                  <strong className="tnum font-semibold">{yFormat(Number(data[hover][s.key]) || 0)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

function compactTick(n: number) {
  if (n >= 10000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K`;
  return n.toLocaleString("en-IN");
}
