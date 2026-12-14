import type { ReactNode } from 'react'
import { View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import LayoutGrid from 'lucide-react-native/icons/layout-grid'
import LogOut from 'lucide-react-native/icons/log-out'
import Moon from 'lucide-react-native/icons/moon'
import RefreshCw from 'lucide-react-native/icons/refresh-cw'
import Sun from 'lucide-react-native/icons/sun'
import { attendanceLabels, classRoster, dueLabel, formatDate, greeting, homeworkDue, isOpen, isUrgent, percent, supportCases, termAverage, TODAY, upcomingItems, yearProgress, type Learner } from '@slms/shared'
import { Badge, Button, Card, Empty, IconButton, Muted, Row, Screen, StatusBadge, Txt } from '../components/ui'
import { Upcoming } from '../components/Upcoming'
import { YearRing } from '../components/YearRing'
import { client, useClient, useData } from '../lib/store'
import { useColors, useMode } from '../lib/theme'

function HomeScreen({ children }: { children: ReactNode }) {
  const c = useColors(), { mode, toggle } = useMode(), { me } = useClient(), { events } = useData()
  const p = yearProgress(TODAY)
  return (
    <Screen title={`${greeting()}, ${me?.firstName || me?.name || ''}`} note={formatDate(TODAY, true)} actions={<>
      <IconButton label="Refresh" onPress={() => void client.refresh()}><RefreshCw color={c.muted} size={22} /></IconButton>
      <IconButton label={`Switch to ${mode === 'dark' ? 'light' : 'dark'} theme`} onPress={toggle}>{mode === 'dark' ? <Sun color={c.muted} size={22} /> : <Moon color={c.muted} size={22} />}</IconButton>
      <IconButton label="Switch portal" onPress={() => router.replace('/')}><LayoutGrid color={c.muted} size={22} /></IconButton>
      <IconButton label="Sign out" onPress={() => void client.signOut()}><LogOut color={c.muted} size={22} /></IconButton>
    </>}>
      <Card style={{ overflow: 'hidden', alignItems: 'center' }}>
        <LinearGradient colors={[c.glow, c.surface]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 220 }} />
        <YearRing />
        {p?.term ? <Txt style={{ marginTop: 4 }}><Txt weight="bold">{p.daysLeftInTerm} school days left</Txt> in Term {p.term.number}</Txt>
          : p?.nextTerm ? <Txt style={{ marginTop: 4 }}>Term {p.nextTerm.number} starts <Txt weight="bold">{formatDate(p.nextTerm.start, true)}</Txt></Txt> : null}
      </Card>
      {children}
      <Card><Txt size="heading" weight="semibold">Coming up</Txt><Upcoming items={upcomingItems(events, TODAY, 4)} /></Card>
    </Screen>
  )
}

/** School news from the last 60 days. */
function Announcements() {
  const { announcements } = useData()
  if (!announcements.length) return null
  return (
    <Card>
      <Txt size="heading" weight="semibold">Announcements</Txt>
      {announcements.slice(0, 5).map((a, i) => (
        <Row key={a.id} first={i === 0}><View style={{ flex: 1 }}><Txt weight="semibold">{a.title}</Txt><Muted size="small">{formatDate(a.date)}</Muted><Txt>{a.body}</Txt></View></Row>
      ))}
    </Card>
  )
}

/** Days a child was away or late in the last 60 days. */
function DaysAway({ learners }: { learners: Learner[] }) {
  const { absences } = useData()
  if (!absences.length) return null
  return (
    <Card>
      <Txt size="heading" weight="semibold">Days away or late</Txt>
      {absences.slice(0, 10).map((a, i) => (
        <Row key={a.learnerId + a.date} first={i === 0}>
          <View style={{ flex: 1 }}><Txt weight="semibold">{formatDate(a.date, true)}</Txt>{learners.length > 1 ? <Muted size="small">{learners.find((l) => l.id === a.learnerId)?.firstName}</Muted> : null}</View>
          <Badge tone={a.status === 'absent' ? 'bad' : a.status === 'late' ? 'warn' : 'info'}>{attendanceLabels[a.status]}</Badge>
        </Row>
      ))}
    </Card>
  )
}

/** Who needs help now. Notes and follow-ups are written in the web system. */
function Support() {
  const now = supportCases(useData()).filter((c) => c.level === 'now')
  if (!now.length) return null
  return (
    <Card>
      <Txt size="heading" weight="semibold">Early Support</Txt>
      <Muted>{`${now.length} ${now.length === 1 ? 'learner needs' : 'learners need'} support now. Write notes in the web system.`}</Muted>
      {now.slice(0, 5).map((x) => (
        <Row key={x.learner.id}><View style={{ flex: 1 }}><Txt weight="semibold">{x.learner.firstName} {x.learner.surname}{x.learner.className ? `, ${x.learner.className}` : ''}</Txt><Muted size="small">{x.reasons.map((r) => r.text).join('. ')}</Muted></View></Row>
      ))}
    </Card>
  )
}

function LearnerCard({ learner }: { learner: Learner }) {
  const c = useColors(), state = useData()
  const stats = [['Average', percent(termAverage(state, learner), 0)], ['Attendance', learner.attendance === null ? '–' : `${learner.attendance}%`], ['Homework', String(homeworkDue(state, learner).length)]]
  return (
    <Card>
      <Txt size="heading" weight="semibold">{learner.firstName} {learner.surname}</Txt>
      <Muted>{learner.className ? `Class ${learner.className}` : 'No class yet'}{learner.scn ? `. ${learner.scn}` : ''}</Muted>
      <View style={{ flexDirection: 'row', marginTop: 14 }}>
        {stats.map(([k, v], i) => <View key={k} style={{ flex: 1, paddingLeft: i ? 14 : 0, borderLeftWidth: i ? 1 : 0, borderColor: c.line }}><Muted size="small">{k}</Muted><Txt size="figure" weight="semibold">{v}</Txt></View>)}
      </View>
    </Card>
  )
}

export function FamilyHome({ role }: { role: 'parent' | 'learner' }) {
  const state = useData()
  const learners = state.learners
  const applications = role === 'parent' ? state.applications.filter((a) => isOpen(a.status)) : []
  const due = learners.flatMap((l) => homeworkDue(state, l).map((h) => ({ ...h, who: l.firstName }))).sort((a, b) => a.due.localeCompare(b.due))
  return (
    <HomeScreen>
      {learners.map((l) => <LearnerCard key={l.id} learner={l} />)}
      {role === 'parent' && !learners.length && !applications.length ? (
        <Card style={{ gap: 12 }}>
          <Txt size="heading" weight="semibold">Welcome</Txt>
          <Muted>Your children appear here once a school admits them. Start by applying for a place.</Muted>
          <Button label="Register a learner" onPress={() => router.push('/apply')} />
        </Card>
      ) : null}
      {applications.map((a) => (
        <Card key={a.id} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Txt size="heading" weight="semibold">{a.firstName} {a.surname}</Txt><Muted>Grade {a.grade}, {a.year}. {a.ap}</Muted></View><StatusBadge status={a.status} /></View>
          <Button kind="secondary" label="Track application" onPress={() => router.push(`/application/${a.id}`)} />
        </Card>
      ))}
      {learners.length ? (
        <Card>
          <Txt size="heading" weight="semibold">Homework due</Txt>
          {due.length ? due.map((h, i) => (
            <Row key={h.id + h.who} first={i === 0}><View style={{ flex: 1 }}><Txt weight="semibold">{h.title}</Txt><Muted size="small">{role === 'parent' ? `${h.who}, ` : ''}{h.subject}</Muted></View><Badge tone={isUrgent(h.due) ? 'ember' : 'plain'}>{dueLabel(h.due)}</Badge></Row>
          )) : <Empty>Nothing due. Enjoy the afternoon.</Empty>}
        </Card>
      ) : null}
      <DaysAway learners={learners} />
      <Announcements />
    </HomeScreen>
  )
}

export function TeacherHome() {
  const state = useData()
  const classes = [...new Set(state.assignments.map((a) => a.classId))]
  return (
    <HomeScreen>
      {!classes.length ? <Card><Empty>Your school hasn't given you a class yet.</Empty></Card> : null}
      {classes.map((classId) => {
        const register = state.registers[classId], count = classRoster(state, classId).length
        const name = state.classes.find((c) => c.id === classId)?.name ?? 'Class'
        return (
          <Card key={classId} style={{ gap: 12 }}>
            <View><Txt size="heading" weight="semibold">Register for {name}</Txt><Muted>{register ? `Saved. ${Object.values(register).filter((s) => s === 'absent').length} absent.` : `${count} learners to mark today.`}</Muted></View>
            <Button kind={register ? 'secondary' : 'primary'} label={register ? 'Edit register' : 'Take register'} onPress={() => router.navigate({ pathname: '/teacher/register', params: { classId } })} />
          </Card>
        )
      })}
      <Support />
      <Announcements />
    </HomeScreen>
  )
}
