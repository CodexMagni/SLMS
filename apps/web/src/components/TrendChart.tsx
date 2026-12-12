import { useState } from 'react'
import { percent } from '@slms/shared'

const W = 560, H = 220, L = 40, R = 60, T = 16, B = 32

/** One learner's term averages. A single series, so the heading names it and no legend is needed. */
export function TrendChart({ points, label }: { points: { term: string; average: number }[]; label: string }) {
  const [active, setActive] = useState<number | null>(null)
  if (points.length < 2) return null
  const values = points.map((p) => p.average)
  const min = Math.max(0, Math.floor(Math.min(...values) / 10) * 10 - 10), max = Math.min(100, Math.ceil(Math.max(...values) / 10) * 10)
  const x = (i: number) => L + (i * (W - L - R)) / (points.length - 1)
  const y = (v: number) => T + ((max - v) * (H - T - B)) / (max - min)
  const ticks = Array.from({ length: (max - min) / 10 + 1 }, (_, i) => min + i * 10)
  const last = points.length - 1
  const a = active === null ? null : points[active]!
  return (
    <figure className="relative" onMouseLeave={() => setActive(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={L - 8} y={y(t)} textAnchor="end" dominantBaseline="central" fontSize="12" fill="var(--muted)">{t}%</text>
          </g>
        ))}
        {active !== null && <line x1={x(active)} x2={x(active)} y1={T} y2={H - B} stroke="var(--control)" />}
        <polyline points={points.map((p, i) => `${x(i)},${y(p.average)}`).join(' ')} fill="none" stroke="var(--jacaranda)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={p.term}>
            <circle cx={x(i)} cy={y(p.average)} r={active === i || i === last ? 5 : 4} fill="var(--jacaranda)" stroke="var(--surface)" strokeWidth="2" />
            <text x={x(i)} y={H - 10} textAnchor="middle" fontSize="12" fill="var(--muted)">{p.term}</text>
            <rect x={x(i) - (W - L - R) / last / 2} y={0} width={(W - L - R) / last} height={H} fill="transparent" onMouseEnter={() => setActive(i)} />
          </g>
        ))}
        <text x={x(last) + 12} y={y(points[last]!.average)} dominantBaseline="central" fontSize="15" fontWeight="600" fill="var(--text)">{percent(points[last]!.average, 0)}</text>
      </svg>
      {a && active !== null && (
        <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-raised px-3 py-1.5 text-sm whitespace-nowrap"
          style={{ left: `${(x(active) / W) * 100}%`, top: `${(y(a.average) / H) * 100 - 5}%` }}>
          <span className="text-muted">{a.term}</span> <strong>{percent(a.average)}</strong>
        </div>
      )}
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>{points.map((p) => <tr key={p.term}><th scope="row">{p.term}</th><td>{percent(p.average)}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}
