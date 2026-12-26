// Hand-rolled SVG charts for the admin console (no charting dependency).
// Rendered at the container's real pixel width (ResizeObserver) so text never
// scales. 2px lines, hairline recessive grid, a crosshair + tooltip on hover.
// Colour = identity only; text stays in ink.
import { useLayoutEffect, useRef, useState } from 'react';
import { compact, dayLabel, fmt, xTickIdx } from './format';

const SURFACE = '#241630'; // --adm-deck: what charts stand on
const GRID = '#3b2a4a';
const HAIR = '#8d7a99';

function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, number, number] {
  const ref = useRef<T>(null);
  const [[w, h], set] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => set((had) => (had[0] === el.clientWidth && had[1] === el.clientHeight ? had : [el.clientWidth, el.clientHeight]));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w, h];
}

// 0-based "nice" ticks: 0, step, 2·step … ≥ max (≈4 ticks). Every series here
// is a count, so steps are whole numbers (no 0.5 / 2.5 that would print as
// duplicate labels), and ticks are de-duplicated after formatting.
function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const mults = mag >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10];
  const step = Math.max(1, Math.round(mults.map((m) => m * mag).find((s) => s >= raw) ?? raw));
  const out: number[] = [];
  const seen = new Set<string>();
  for (let v = 0; v < max + step * 0.999; v += step) {
    const label = compact(v);
    if (seen.has(label)) continue;
    seen.add(label);
    out.push(v);
  }
  return out;
}

// A point that isn't known is a gap in the line. `soft`: what it is compared with.
// `thin`: a part of the main one.
export type Series = { key: string; label: string; color: string; points: (number | null)[]; soft?: boolean; thin?: boolean };

type TipRow = { label: string; color: string; value: string; line?: boolean };
function Tip({ x, width, title, rows, total }: { x: number; width: number; title: string; rows: TipRow[]; total?: string }) {
  const left = Math.min(Math.max(0, x + 14), Math.max(0, width - 170));
  return (
    <div className='adm-tip' style={{ left, top: 4 }} role='status'>
      <div className='mb-1 text-[14px] text-[var(--adm-ink-2)]'>{title}</div>
      {rows.map((r) => (
        <div key={r.label} className='adm-tip-row'>
          <span className={`adm-key ${r.line ? 'line' : ''}`} style={{ background: r.color }} />
          <span className='text-[var(--adm-ink-2)]'>{r.label}</span>
          <span className='v'>{r.value}</span>
        </div>
      ))}
      {total && (
        <div className='adm-tip-row mt-1 border-t border-[var(--adm-line-2)] pt-1'>
          <span className='text-[var(--adm-ink-2)]'>Total</span>
          <span className='v'>{total}</span>
        </div>
      )}
    </div>
  );
}

const PAD = { l: 44, r: 12, t: 10, b: 24 };
// The stretches of a line that are known, as places in it.
function known(points: (number | null)[]): number[][] {
  const out: number[][] = [];
  points.forEach((p, i) => {
    if (p === null) return;
    if (i > 0 && points[i - 1] !== null) out[out.length - 1].push(i);
    else out.push([i]);
  });
  return out;
}

// Multi-series line chart on ONE y-axis (same unit only — never dual-axis).
export function LineChart({
  labels,
  series,
  height: wanted = 220,
  format = fmt,
  area = true,
  xLabel = dayLabel,
  what = 'by day',
  mark,
}: {
  labels: string[];
  series: Series[];
  height?: number | 'fill'; // 'fill': as high as the box leaves it
  format?: (n: number) => string;
  area?: boolean;
  xLabel?: (s: string) => string;
  what?: string; // for those who can't see it
  mark?: { at: number; word: string }; // from here on something is different
}) {
  const [ref, W, H] = useSize<HTMLDivElement>();
  const height = wanted === 'fill' ? Math.max(80, H) : wanted;
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const max = Math.max(0, ...series.flatMap((s) => s.points.map((p) => p ?? 0)));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const iw = Math.max(1, W - PAD.l - PAD.r);
  const ih = height - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => PAD.t + (1 - v / top) * ih;
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    setHover(n <= 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round((px / r.width) * (n - 1)))));
  };
  return (
    <div ref={ref} className='adm-chart' style={wanted === 'fill' ? { flex: '1 1 0', minHeight: 0, overflow: 'hidden' } : { height }}>
      {W > 0 && (
        <svg width={W} height={height} role='img' aria-label={`${series.map((s) => s.label).join(', ')} ${what}`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text className='axis' x={PAD.l - 8} y={y(t) + 4} textAnchor='end'>
                {compact(t)}
              </text>
            </g>
          ))}
          {xTickIdx(n, iw).map((i) => (
            <text key={i} className='axis' x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
              {labels[i] ? xLabel(labels[i]) : ''}
            </text>
          ))}
          {mark && (
            <g>
              <line x1={x(mark.at)} x2={x(mark.at)} y1={PAD.t} y2={PAD.t + ih} stroke={HAIR} strokeWidth={1} strokeDasharray='3 4' />
              <text className='axis' x={x(mark.at) + (mark.at > n / 2 ? -7 : 7)} y={PAD.t + 10} textAnchor={mark.at > n / 2 ? 'end' : 'start'}>{mark.word}</text>
            </g>
          )}
          {series.map((s) => {
            const runs = known(s.points);
            const end = runs.at(-1)?.at(-1);
            return (
              <g key={s.key}>
                {runs.map((run) => {
                  const d = run.map((i, j) => `${j ? 'L' : 'M'}${x(i).toFixed(1)},${y(s.points[i] ?? 0).toFixed(1)}`).join('');
                  return (
                    <g key={run[0]}>
                      {area && !s.soft && !s.thin && run.length > 1 && <path d={`${d}L${x(run[run.length - 1]).toFixed(1)},${y(0)}L${x(run[0]).toFixed(1)},${y(0)}Z`} fill={s.color} opacity={0.1} />}
                      <path d={d} fill='none' stroke={s.color} strokeWidth={s.thin ? 1.4 : 2} strokeLinejoin='round' strokeLinecap='round' />
                    </g>
                  );
                })}
                {end !== undefined && !s.soft && !s.thin && <circle cx={x(end)} cy={y(s.points[end] ?? 0)} r={4} fill={s.color} stroke={SURFACE} strokeWidth={2} />}
              </g>
            );
          })}
          {hover != null && (
            <g pointerEvents='none'>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + ih} stroke={HAIR} strokeWidth={1} />
              {series.map((s) => s.points[hover] !== null && s.points[hover] !== undefined && (
                <circle key={s.key} cx={x(hover)} cy={y(s.points[hover])} r={4.5} fill={s.color} stroke={SURFACE} strokeWidth={2} />
              ))}
            </g>
          )}
          <rect x={PAD.l} y={0} width={iw} height={height} fill='transparent' onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
      )}
      {hover != null && W > 0 && (
        <Tip
          x={x(hover)}
          width={W}
          title={labels[hover] ? xLabel(labels[hover]) : ''}
          rows={series.map((s) => ({ label: s.label, color: s.color, value: s.points[hover] === null ? '–' : format(s.points[hover] ?? 0), line: true }))}
        />
      )}
    </div>
  );
}

// Stacked columns (one series = plain columns). `rows[i][key]` = value.
export function Columns({
  labels,
  series,
  rows,
  height = 200,
  format = fmt,
  xLabel = dayLabel,
}: {
  labels: string[];
  series: { key: string; label: string; color: string }[];
  rows: Record<string, number>[];
  height?: number;
  format?: (n: number) => string;
  xLabel?: (s: string) => string;
}) {
  const [ref, W] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const totals = rows.map((r) => series.reduce((s, k) => s + (r[k.key] ?? 0), 0));
  const ticks = niceTicks(Math.max(0, ...totals));
  const top = ticks[ticks.length - 1] || 1;
  const iw = Math.max(1, W - PAD.l - PAD.r);
  const ih = height - PAD.t - PAD.b;
  const band = iw / Math.max(1, n);
  const bw = Math.max(2, Math.min(24, band * 0.68));
  const y = (v: number) => PAD.t + (1 - v / top) * ih;
  const cx = (i: number) => PAD.l + band * i + band / 2;
  return (
    <div ref={ref} className='adm-chart' style={{ height }}>
      {W > 0 && (
        <svg width={W} height={height} role='img' aria-label={`${series.map((s) => s.label).join(', ')} per day`} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text className='axis' x={PAD.l - 8} y={y(t) + 4} textAnchor='end'>
                {compact(t)}
              </text>
            </g>
          ))}
          {xTickIdx(n, iw).map((i) => (
            <text key={i} className='axis' x={cx(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
              {labels[i] ? xLabel(labels[i]) : ''}
            </text>
          ))}
          {rows.map((r, i) => {
            let acc = 0;
            const segs = series
              .map((s) => ({ s, v: r[s.key] ?? 0 }))
              .filter((z) => z.v > 0);
            return (
              <g key={i} opacity={hover == null || hover === i ? 1 : 0.55}>
                {segs.map(({ s, v }, j) => {
                  const y0 = y(acc);
                  acc += v;
                  const y1 = y(acc);
                  const last = j === segs.length - 1;
                  const h = Math.max(0, y0 - y1 - (j > 0 ? 2 : 0)); // 2px surface gap between segments
                  const x0 = cx(i) - bw / 2;
                  const rad = last ? Math.min(4, h, bw / 2) : 0;
                  const d = `M${x0},${y1 + h}V${y1 + rad}Q${x0},${y1} ${x0 + rad},${y1}H${x0 + bw - rad}Q${x0 + bw},${y1} ${x0 + bw},${y1 + rad}V${y1 + h}Z`;
                  return h > 0 ? <path key={s.key} d={d} fill={s.color} /> : null;
                })}
              </g>
            );
          })}
          {Array.from({ length: n }, (_, i) => (
            <rect key={i} x={PAD.l + band * i} y={0} width={band} height={height - PAD.b} fill='transparent' onPointerEnter={() => setHover(i)} />
          ))}
        </svg>
      )}
      {hover != null && W > 0 && (
        <Tip
          x={cx(hover)}
          width={W}
          title={labels[hover] ? xLabel(labels[hover]) : ''}
          rows={series
            .filter((s) => (rows[hover]?.[s.key] ?? 0) > 0 || series.length === 1)
            .map((s) => ({ label: s.label, color: s.color, value: format(rows[hover]?.[s.key] ?? 0) }))}
          total={series.length > 1 ? format(totals[hover] ?? 0) : undefined}
        />
      )}
    </div>
  );
}
