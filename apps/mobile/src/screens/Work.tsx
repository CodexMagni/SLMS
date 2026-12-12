import { useState } from 'react'
import { Pressable, View } from 'react-native'
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg'
import Check from 'lucide-react-native/icons/check'
import { useLocalSearchParams } from 'expo-router'
import { attendanceLabels, classRoster, currentTerm, dueLabel, formatDate, homeworkFor, isUrgent, percent, subjectResults, termAverage, termLabel, TODAY, type AppState, type AttendanceStatus } from '@slms/shared'
import { Badge, Button, Card, Choice, Empty, Muted, Row, Screen, Txt, type Tone } from '../components/ui'
import { client, useData } from '../lib/store'
import { font, useColors } from '../lib/theme'

type Family = 'parent' | 'learner'
const useLearners = (_role: Family) => useData().learners

export function Homework({ role }: { role: Family }) {
  const c = useColors(), state = useData(), learners = useLearners(role)
  return (
    <Screen title="Homework" note={role === 'learner' ? 'Tick each one when you finish it.' : 'Tick homework your child has finished.'}>
      {!learners.length ? <Empty>Homework appears once a school admits your child.</Empty> : null}
      {learners.map((l) => (
        <Card key={l.id}>
          {role === 'parent' ? <Txt size="heading" weight="semibold">{l.firstName}{l.className ? `, Class ${l.className}` : ''}</Txt> : null}
          {homeworkFor(state, l).length === 0 ? <Empty>No homework set.</Empty> : null}
          {homeworkFor(state, l).map((h, i) => {
            const done = h.doneBy.includes(l.id)
            return (
              <Pressable key={h.id} accessibilityRole="checkbox" accessibilityState={{ checked: done }} aria-checked={done} accessibilityLabel={`${h.title} done`} onPress={() => void client.run('toggleHomework', { homeworkId: h.id, learnerId: l.id })}>
                <Row first={i === 0}>
                  <View style={{ width: 28, height: 28, borderRadius: 9, borderWidth: 1, borderColor: done ? c.good : c.control, backgroundColor: done ? c.goodSoft : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{done ? <Check color={c.good} size={18} /> : null}</View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt weight="semibold" color={done ? c.muted : c.text} style={done ? { textDecorationLine: 'line-through' } : undefined}>{h.title}</Txt>
                    <Muted size="small">{h.subject}. {h.instructions}</Muted>
                    <View style={{ marginTop: 4 }}><Badge tone={done ? 'good' : isUrgent(h.due) ? 'ember' : 'plain'}>{done ? 'Done' : dueLabel(h.due)}</Badge></View>
                  </View>
                </Row>
              </Pressable>
            )
          })}
        </Card>
      ))}
    </Screen>
  )
}

function Trend({ points }: { points: { term: string; average: number }[] }) {
  const c = useColors(), W = 320, H = 130, L = 14, R = 44, T = 14, B = 26
  const values = points.map((p) => p.average), min = Math.floor(Math.min(...values) / 10) * 10 - 5, max = Math.ceil(Math.max(...values) / 10) * 10
  const x = (i: number) => L + (i * (W - L - R)) / (points.length - 1), y = (v: number) => T + ((max - v) * (H - T - B)) / (max - min)
  const last = points.length - 1
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Term averages: ${points.map((p) => `${p.term} ${percent(p.average, 0)}`).join(', ')}`} style={{ width: '100%', aspectRatio: W / H }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        <Line x1={0} x2={W} y1={H - B} y2={H - B} stroke={c.line} />
        <Polyline points={points.map((p, i) => `${x(i)},${y(p.average)}`).join(' ')} fill="none" stroke={c.jacaranda} strokeWidth={2} strokeLinejoin="round" />
        {points.map((p, i) => <Circle key={p.term} cx={x(i)} cy={y(p.average)} r={i === last ? 5 : 4} fill={c.jacaranda} stroke={c.surface} strokeWidth={2} />)}
        {points.map((p, i) => <SvgText key={p.term} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : 'middle'} dx={i === 0 ? -L : 0} fontSize={11} fontFamily={font.medium} fill={c.muted}>{p.term}</SvgText>)}
        <SvgText x={x(last) + 10} y={y(points[last]!.average) + 5} fontSize={14} fontFamily={font.semibold} fill={c.text}>{percent(points[last]!.average, 0)}</SvgText>
      </Svg>
    </View>
  )
}

export function Marks({ role }: { role: Family }) {
  const state = useData(), learners = useLearners(role)
  return (
    <Screen title="Marks" note={`${[...new Set(learners.map((l) => termLabel(currentTerm(state, l.schoolId))))].join('; ') || 'This term'}. Published marks only.`}>
      {!learners.length ? <Empty>Marks appear once a school admits your child.</Empty> : null}
      {learners.map((l) => {
        const results = subjectResults(state, l), average = termAverage(state, l), t = currentTerm(state, l.schoolId)
        const points = average === null || !t ? l.history : [...l.history, { term: `T${t.number} ${t.year}`, average }]
        return (
          <Card key={l.id}>
            <Txt size="heading" weight="semibold">{role === 'parent' ? `${l.firstName}${l.className ? `, Class ${l.className}` : ''}` : 'By subject'}</Txt>
            {results.length ? results.map((r, i) => (
              <Row key={r.subject} first={i === 0}>
                <View style={{ flex: 1 }}><Txt weight="semibold">{r.subject}</Txt>{r.items.map((m) => <Muted key={m.id} size="small">{m.name}: {m.obtained} / {m.maximum}, {formatDate(m.date)}</Muted>)}</View>
                <Txt size="heading" weight="semibold">{percent(r.mark)}</Txt>
              </Row>
            )) : <Empty>No marks published yet this term.</Empty>}
            {points.length > 1 ? <View style={{ marginTop: 12, gap: 8 }}><Txt weight="semibold">Term average over time</Txt><Trend points={points} /></View> : null}
          </Card>
        )
      })}
    </Screen>
  )
}

const tones: Record<AttendanceStatus, Tone> = { present: 'good', absent: 'bad', late: 'warn', excused: 'info' }
const className = (s: AppState, id: string) => s.classes.find((c) => c.id === id)?.name ?? 'Class'

/** The teacher's classes, and the one picked (from the home screen, or the first). */
function useClasses() {
  const state = useData(), params = useLocalSearchParams<{ classId?: string }>()
  const classes = [...new Set(state.assignments.map((a) => a.classId))]
  const [picked, setPicked] = useState(params.classId)
  const classId = classes.includes(picked ?? '') ? picked! : classes[0]
  return { state, classes, classId, setPicked }
}

export function Register() {
  const { state, classes, classId, setPicked } = useClasses()
  if (!classId) return <Screen title="Register"><Empty>Your school hasn't given you a class yet.</Empty></Screen>
  return <ClassRegister key={classId} state={state} classId={classId} picker={classes.length > 1 ? <Choice label="Class" value={classId} onChange={setPicked} options={classes.map((id) => ({ value: id, label: className(state, id) }))} /> : null} />
}

function ClassRegister({ state, classId, picker }: { state: AppState; classId: string; picker: React.ReactNode }) {
  const roster = classRoster(state, classId), saved0 = state.registers[classId]
  const [entries, setEntries] = useState<Record<string, AttendanceStatus>>(saved0 ?? {})
  const [saved, setSaved] = useState(!!saved0)
  const set = (next: Record<string, AttendanceStatus>) => { setEntries(next); setSaved(false) }
  const left = roster.filter((l) => !entries[l.id]).length
  return (
    <Screen title={`Register, ${className(state, classId)}`} note={formatDate(TODAY, true)}>
      {picker}
      {!roster.length ? <Empty>No learners in this class yet.</Empty> : <>
        <Button kind="secondary" label="Mark all present" onPress={() => set(Object.fromEntries(roster.map((l) => [l.id, 'present' as const])))} />
        <Card style={{ gap: 16 }}>
          {roster.map((l) => (
            <View key={l.id} style={{ gap: 8 }}>
              <Txt weight="semibold">{l.firstName} {l.surname}</Txt>
              <Choice fill label={`${l.firstName} ${l.surname}`} value={entries[l.id]} onChange={(s) => set({ ...entries, [l.id]: s })}
                options={(Object.keys(attendanceLabels) as AttendanceStatus[]).map((s) => ({ value: s, label: attendanceLabels[s], tone: tones[s] }))} />
            </View>
          ))}
        </Card>
        <Button label={saved ? 'Register saved' : left ? `${left} left to mark` : 'Save register'} disabled={saved || left > 0}
          onPress={async () => { if ((await client.run('saveRegister', { classId, date: TODAY, entries })) !== false) setSaved(true) }} />
      </>}
    </Screen>
  )
}

export function TeacherHomework() {
  const state = useData()
  const items = state.homework.filter((h) => state.assignments.some((a) => a.classId === h.classId && a.subjectId === h.subjectId)).sort((a, b) => a.due.localeCompare(b.due))
  return (
    <Screen title="Homework" note="Set new homework in the web portal.">
      {!items.length ? <Empty>No homework set.</Empty> : null}
      {items.map((h) => <Card key={h.id} style={{ gap: 6 }}><Txt size="heading" weight="semibold">{h.title}</Txt><Muted>{className(state, h.classId)}, {h.subject}. {h.instructions}</Muted><Badge>{dueLabel(h.due)}</Badge><Txt weight="semibold">{h.doneBy.length} of {classRoster(state, h.classId).length} done</Txt></Card>)}
    </Screen>
  )
}
