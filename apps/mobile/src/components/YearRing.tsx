import { View } from 'react-native'
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg'
import { TODAY, RING, ringArc, ringPoint, yearArcs, yearProgress } from '@slms/shared'
import { font, useColors } from '../lib/theme'
import { Muted, Txt } from './ui'

/** The school year as a clock face: January at the top, one arc per term, an ember marker for today. */
export function YearRing({ size = 220 }: { size?: number }) {
  const c = useColors(), p = yearProgress(TODAY)
  if (!p) return null
  const { at, terms } = yearArcs(p.year)
  const [tx, ty] = ringPoint(at(p.marker))
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`School day ${p.done} of ${p.total}`} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 240 240" style={{ position: 'absolute' }}>
        <Circle cx={RING.center} cy={RING.center} r={RING.radius} fill="none" stroke={c.line} strokeWidth={2} />
        {terms.map((t) => <Path key={t.number} d={ringArc(t.from, t.to)} fill="none" strokeLinecap="round" strokeWidth={t.number === p.term?.number ? 12 : 8} stroke={t.number === p.term?.number ? c.jacaranda : c.jacarandaSoft} />)}
        {terms.map((t) => {
          const [x, y] = ringPoint((t.from + t.to) / 2, RING.radius + 20)
          return <SvgText key={t.number} x={x} y={y + 4.5} textAnchor="middle" fontSize={13} fontFamily={font.semibold} fill={t.number === p.term?.number ? c.text : c.muted}>{t.number}</SvgText>
        })}
        <Circle cx={tx} cy={ty} r={9} fill={c.ember} stroke={c.surface} strokeWidth={3} />
      </Svg>
      <Txt weight="semibold" style={{ fontSize: size * 0.22, lineHeight: size * 0.26 }}>{p.done}</Txt>
      <Muted size="small">of {p.total} school days</Muted>
    </View>
  )
}
