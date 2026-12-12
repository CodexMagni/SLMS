import { useState } from 'react'
import { Pressable, View } from 'react-native'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import { addDays, calendarYearFor, countSchoolDays, dayType, dayTypeLabels, TODAY, formatDate, holidayOn, isoDate, monthGrid, monthNames, schoolYears, termOn, upcomingItems, weekdayNames, type DayType } from '@slms/shared'
import { Badge, Card, Choice, IconButton, Muted, Row, Screen, Txt, useTone } from '../components/ui'
import { Upcoming } from '../components/Upcoming'
import { useData } from '../lib/store'
import { dayColors, font, useColors } from '../lib/theme'

const legend: DayType[] = ['school', 'break', 'public', 'special', 'admin']
const years = Object.keys(schoolYears).map(Number)

/** Today if the calendar covers it, else 1 January of the next year it does. */
const startDay = () => (calendarYearFor(TODAY) === Number(TODAY.slice(0, 4)) ? TODAY : isoDate(calendarYearFor(TODAY) ?? years[0]!, 0, 1))

export function Calendar() {
  const c = useColors(), { events } = useData()
  const [, warn] = useTone('warn')
  const [view, setView] = useState<'month' | 'year'>('month')
  const [selected, setSelected] = useState(startDay)
  const year = Number(selected.slice(0, 4)), month = Number(selected.slice(5, 7)) - 1, info = schoolYears[year]!
  const go = (d: string) => { if (schoolYears[Number(d.slice(0, 4))]) setSelected(d) }
  const eventsOn = (d: string) => events.filter((e) => e.date === d)
  const type = dayType(selected), holiday = holidayOn(selected), term = termOn(selected)

  return (
    <Screen title="School calendar" note={`${info.terms.reduce((n, t) => n + t.schoolDays, 0)} school days in ${year}`}>
      <Choice label="View" value={view} onChange={setView} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
      <Choice label="Year" value={year} onChange={(y) => go(y === Number(TODAY.slice(0, 4)) ? TODAY : isoDate(y, 0, 1))}
        options={years.map((y) => ({ value: y, label: schoolYears[y]!.status === 'proposed' ? `${y} (proposed)` : String(y) }))} />
      {info.status === 'proposed' ? <View style={{ backgroundColor: c.warnSoft, borderRadius: 14, padding: 14 }}><Txt color={warn}>These {year} dates come from the call for public comment. Check them against the final notice before planning around them.</Txt></View> : null}

      {view === 'month' ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
            <Txt size="heading" weight="semibold" style={{ flex: 1 }}>{monthNames[month]} {year}</Txt>
            <IconButton label="Previous month" onPress={() => go(isoDate(year, month - 1, 1))}><ChevronLeft color={c.text} size={24} /></IconButton>
            <IconButton label="Next month" onPress={() => go(isoDate(year, month + 1, 1))}><ChevronRight color={c.text} size={24} /></IconButton>
          </View>
          <View style={{ flexDirection: 'row' }}>{weekdayNames.map((w) => <Muted key={w} size="small" style={{ flex: 1, textAlign: 'center' }}>{w.slice(0, 3)}</Muted>)}</View>
          {monthGrid(year, month).map((week, i) => (
            <View key={i} style={{ flexDirection: 'row' }}>
              {week.map((d, j) => {
                if (!d) return <View key={j} style={{ flex: 1 }} />
                const look = dayColors(c, dayType(d)), on = d === selected
                return (
                  <Pressable key={d} onPress={() => setSelected(d)} accessibilityRole="button" accessibilityState={{ selected: on }}
                    accessibilityLabel={[formatDate(d, true), holidayOn(d)?.name ?? dayTypeLabels[dayType(d)], ...eventsOn(d).map((e) => e.title)].join(', ')}
                    style={{ flex: 1, height: 48, padding: 2 }}>
                    <View style={{ flex: 1, borderRadius: 12, borderWidth: on ? 2 : 1, borderStyle: look.border && !on ? 'dashed' : 'solid', borderColor: on ? c.text : look.border ?? 'transparent', backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center' }}>
                      <Txt weight={d === TODAY ? 'bold' : 'medium'} color={look.fg} style={d === TODAY ? { textDecorationLine: 'underline', textDecorationColor: c.ember } : undefined}>{Number(d.slice(8))}</Txt>
                      {eventsOn(d).length ? <View style={{ position: 'absolute', bottom: 4, width: 5, height: 5, borderRadius: 3, backgroundColor: c.good }} /> : null}
                    </View>
                  </Pressable>
                )
              })}
            </View>
          ))}
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }}>
          {monthNames.map((name, m) => (
            <Pressable key={name} accessibilityRole="button" accessibilityLabel={`Open ${name} ${year}`} onPress={() => { go(isoDate(year, m, 1)); setView('month') }}
              style={{ width: '48.5%', backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: 16, padding: 10 }}>
              <Txt weight="semibold" style={{ marginBottom: 6 }}>{name}</Txt>
              {monthGrid(year, m).map((week, i) => (
                <View key={i} style={{ flexDirection: 'row' }}>
                  {week.map((d, j) => {
                    const look = d ? dayColors(c, dayType(d)) : null
                    return (
                      <View key={j} style={{ flex: 1, aspectRatio: 1, padding: 0.5 }}>
                        {d && look ? (
                          <View style={{ flex: 1, borderRadius: 4, backgroundColor: look.bg, borderWidth: look.border || d === TODAY ? 1 : 0, borderColor: d === TODAY ? c.ember : look.border, alignItems: 'center', justifyContent: 'center' }}>
                            <Txt color={look.fg} style={{ fontSize: 10, lineHeight: 13, fontFamily: font.semibold }}>{Number(d.slice(8))}</Txt>
                          </View>
                        ) : null}
                      </View>
                    )
                  })}
                </View>
              ))}
            </Pressable>
          ))}
        </View>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 }}>
        {legend.map((t) => {
          const look = dayColors(c, t)
          return <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: look.bg, borderWidth: look.border ? 1 : 0, borderColor: look.border, borderStyle: 'dashed' }} /><Muted size="small">{dayTypeLabels[t]}</Muted></View>
        })}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.good }} /><Muted size="small">School event</Muted></View>
      </View>

      {view === 'month' ? (
        <Card style={{ gap: 8 }}>
          <Txt size="heading" weight="semibold">{formatDate(selected, true)}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Badge tone={holiday ? 'ember' : type === 'break' ? 'info' : 'plain'}>{holiday?.name ?? dayTypeLabels[type]}</Badge>
            {selected === TODAY ? <Badge tone="ember">Today</Badge> : null}
          </View>
          {term && type === 'school' ? <Muted>Day {countSchoolDays(term.start, selected)} of {term.schoolDays} in Term {term.number}</Muted> : null}
          {eventsOn(selected).map((e) => <View key={e.id}><Txt weight="semibold">{e.title}</Txt><Muted>{[e.audience, e.detail].filter(Boolean).join('. ')}</Muted></View>)}
          <Txt size="heading" weight="semibold" style={{ marginTop: 12 }}>After this day</Txt>
          <View><Upcoming items={upcomingItems(events, addDays(selected, 1), 4)} /></View>
        </Card>
      ) : (
        <Card>
          <Txt size="heading" weight="semibold">{year} terms</Txt>
          {info.terms.map((t) => (
            <Row key={t.number} first={t.number === 1}>
              <View style={{ flex: 1 }}><Txt weight="semibold">Term {t.number}</Txt><Muted>{formatDate(t.start)} to {formatDate(t.end)}</Muted></View>
              <Txt>{t.schoolDays} days</Txt>
            </Row>
          ))}
          <Muted size="small">Public school dates. Source: {info.source}.</Muted>
        </Card>
      )}
    </Screen>
  )
}
