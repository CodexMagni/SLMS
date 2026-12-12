import { View } from 'react-native'
import { formatDate, relativeDay, type UpcomingItem } from '@slms/shared'
import { useColors } from '../lib/theme'
import { Muted, Row, Txt } from './ui'

export function Upcoming({ items }: { items: UpcomingItem[] }) {
  const c = useColors()
  const dot = { public: c.ember, special: c.ember, term: c.jacaranda, event: c.good }
  return items.map((i, n) => (
    <Row key={i.date + i.title} first={n === 0}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot[i.kind] }} />
      <View style={{ flex: 1 }}><Txt weight="semibold">{i.title}</Txt><Muted size="small">{formatDate(i.date)}{i.detail ? `. ${i.detail}` : ''}</Muted></View>
      <Muted size="small">{relativeDay(i.date)}</Muted>
    </Row>
  ))
}
