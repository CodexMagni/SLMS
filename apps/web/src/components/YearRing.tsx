import { TODAY, formatDate, RING, ringArc, ringPoint, yearArcs, yearProgress } from '@slms/shared'

const { center: C, radius: R } = RING

/** The school year as a clock face: January at the top, one arc per term, an ember marker for today. */
export function YearRing({ today = TODAY, className = '' }: { today?: string; className?: string }) {
  const p = yearProgress(today)
  if (!p) return null
  const { at, terms } = yearArcs(p.year)
  const [tx, ty] = ringPoint(at(p.marker))
  return (
    <svg viewBox="0 0 240 240" role="img" className={className}
      aria-label={`School day ${p.done} of ${p.total}. ${p.term ? `Term ${p.term.number} ends ${formatDate(p.term.end, true)}.` : p.nextTerm ? `Term ${p.nextTerm.number} starts ${formatDate(p.nextTerm.start, true)}.` : ''}`}>
      <circle cx={C} cy={C} r={R} fill="none" stroke="var(--line)" strokeWidth="2" />
      {terms.map((t) => {
        const current = t.number === p.term?.number
        const [lx, ly] = ringPoint((t.from + t.to) / 2, R + 20)
        return (
          <g key={t.number}>
            <path className="ring-arc" d={ringArc(t.from, t.to)} fill="none" strokeLinecap="round" strokeWidth={current ? 12 : 8} stroke={current ? 'var(--jacaranda)' : 'var(--jacarandaSoft)'} />
            <text x={lx} y={ly} textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="600" fill={current ? 'var(--text)' : 'var(--muted)'}>{t.number}</text>
          </g>
        )
      })}
      <circle cx={tx} cy={ty} r="9" fill="var(--ember)" stroke="var(--surface)" strokeWidth="3" />
      <text x={C} y={C - 4} textAnchor="middle" fontSize="54" fontWeight="600" fill="var(--text)" letterSpacing="-1">{p.done}</text>
      <text x={C} y={C + 22} textAnchor="middle" fontSize="15" fontWeight="500" fill="var(--muted)">of {p.total} school days</text>
    </svg>
  )
}
