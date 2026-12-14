import { Link } from 'react-router-dom'
import { Check, Plus } from 'lucide-react'
import { attendanceLabels, currentTerm, dueLabel, formatDate, greeting, homeworkDue, homeworkFor, isOpen, isUrgent, percent, subjectResults, termAverage, termLabel, TODAY, upcomingItems, yearProgress, type Learner } from '@slms/shared'
import { client, useClient, useData } from '../store'
import { Announcements } from '../components/Announcements'
import { Avatar, Badge, buttonClass, Empty, NumberTag, PageHeader, StatusBadge } from '../components/ui'
import { TrendChart } from '../components/TrendChart'
import { Upcoming } from '../components/Upcoming'
import { YearRing } from '../components/YearRing'

type Family = 'parent' | 'learner'

/** The school year at a glance, shown on every dashboard. */
export function TodayCard({ calendarPath }: { calendarPath: string }) {
  const { events } = useData()
  const p = yearProgress(TODAY)
  return (
    <section className="card relative overflow-hidden p-5">
      <div aria-hidden className="absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,var(--glow),transparent_70%)]" />
      <div className="relative">
        <YearRing className="mx-auto w-56" />
        {p?.term ? <p className="mt-1 mb-4 text-center"><strong>{p.daysLeftInTerm} school days left</strong> in Term {p.term.number}</p>
          : p?.nextTerm && <p className="mt-1 mb-4 text-center">Term {p.nextTerm.number} starts <strong>{formatDate(p.nextTerm.start, true)}</strong></p>}
        <div className="flex items-baseline justify-between border-t border-line pt-4"><h2>Coming up</h2><Link to={calendarPath} className="font-semibold text-ember-text hover:underline">Calendar</Link></div>
        <Upcoming items={upcomingItems(events, TODAY, 4)} />
      </div>
    </section>
  )
}

function ChildCard({ learner, showSchool }: { learner: Learner; showSchool: boolean }) {
  const state = useData()
  const stats = [['Term average', percent(termAverage(state, learner), 0)], ['Attendance', learner.attendance === null ? '–' : `${learner.attendance}%`], ['Homework', String(homeworkDue(state, learner).length)]]
  const days = state.absences.filter((a) => a.learnerId === learner.id)
  return (
    <article className="card p-5">
      <div className="flex items-start gap-4">
        <Avatar name={`${learner.firstName} ${learner.surname}`} />
        <div className="min-w-0 flex-1">
          <h2>{learner.firstName} {learner.surname}</h2>
          <p className="mb-2 text-muted">
            {learner.className ? `Class ${learner.className}` : 'No class yet'}{learner.classTeacher && `, ${learner.classTeacher}`}{showSchool && `. ${learner.schoolName}`}
          </p>
          {learner.scn && <NumberTag value={learner.scn} status={learner.scnStatus} />}
        </div>
      </div>
      <dl className="nums mt-5 grid grid-cols-3 divide-x divide-line">
        {stats.map(([k, v], i) => <div key={k} className={i ? 'pl-4' : ''}><dt className="text-sm text-muted">{k}</dt><dd className="text-3xl font-semibold tracking-tight">{v}</dd></div>)}
      </dl>
      {days.length > 0 && (
        <details className="mt-4 border-t border-line pt-4">
          <summary className="cursor-pointer font-semibold">Days away or late ({days.length} in the last 60 days)</summary>
          <ul className="mt-2 space-y-2">{days.map((d) => <li key={d.date} className="flex items-center justify-between gap-4"><span>{formatDate(d.date, true)}</span><Badge tone={d.status === 'absent' ? 'bad' : d.status === 'late' ? 'warn' : 'info'}>{attendanceLabels[d.status]}</Badge></li>)}</ul>
        </details>
      )}
    </article>
  )
}

export function FamilyDashboard({ role }: { role: Family }) {
  const state = useData(), { me } = useClient()
  const learners = state.learners
  const applications = role === 'parent' ? state.applications.filter((a) => isOpen(a.status)) : []
  const homework = learners.flatMap((l) => homeworkDue(state, l).map((h) => ({ ...h, who: l.firstName }))).sort((a, b) => a.due.localeCompare(b.due))
  const schools = new Set(learners.map((l) => l.schoolId)).size
  return (
    <>
      <PageHeader title={`${greeting()}, ${me!.firstName || me!.name}`} note={formatDate(TODAY, true)}>
        {role === 'parent' && <Link to="/parent/applications/new" className={buttonClass()}><Plus size={18} />Register a learner</Link>}
      </PageHeader>
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          {learners.length > 0 && <div className={`grid gap-5 ${learners.length > 1 ? 'lg:grid-cols-2' : ''}`}>{learners.map((l) => <ChildCard key={l.id} learner={l} showSchool={schools > 1} />)}</div>}
          {role === 'parent' && !learners.length && !applications.length && (
            <section className="card p-6">
              <h2>Welcome</h2>
              <p className="mt-1 text-muted">Your children appear here once a school admits them. Start by applying for a place.</p>
              <Link to="/parent/applications/new" className={`${buttonClass()} mt-4`}><Plus size={18} />Register a learner</Link>
            </section>
          )}
          <Announcements />
          {applications.map((a) => (
            <article key={a.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-control p-5">
              <Avatar name={`${a.firstName} ${a.surname}`} />
              <div className="min-w-40 flex-1"><h2>{a.firstName} {a.surname}</h2><p className="text-muted">Grade {a.grade}, {a.year} at {a.schoolName}</p></div>
              <StatusBadge status={a.status} />
              <NumberTag value={a.ap} />
              <Link to={`/parent/applications/${a.id}`} className={buttonClass('secondary')}>Track application</Link>
            </article>
          ))}
          {learners.length > 0 && (
            <section className="card p-5">
              <div className="mb-2 flex items-baseline justify-between"><h2>Homework due</h2><Link to={`/${role}/homework`} className="font-semibold text-ember-text hover:underline">See all</Link></div>
              {homework.length ? (
                <ul className="divide-y divide-line">
                  {homework.map((h) => (
                    <li key={h.id + h.who} className="flex items-center justify-between gap-4 py-3">
                      <div><p className="font-semibold">{h.title}</p><p className="text-sm text-muted">{role === 'parent' && `${h.who}, `}{h.subject}</p></div>
                      <Badge tone={isUrgent(h.due) ? 'ember' : 'plain'}>{dueLabel(h.due)}</Badge>
                    </li>
                  ))}
                </ul>
              ) : <Empty>Nothing due. Enjoy the afternoon.</Empty>}
            </section>
          )}
        </div>
        <TodayCard calendarPath={`/${role}/calendar`} />
      </div>
    </>
  )
}

export function FamilyMarks({ role }: { role: Family }) {
  const state = useData()
  const terms = [...new Set(state.learners.map((l) => termLabel(currentTerm(state, l.schoolId))))]
  return (
    <>
      <PageHeader title="Marks" note={`${terms.join('; ') || 'This term'}. Only published marks appear here.`} />
      {!state.learners.length && <Empty>Marks appear once a school admits your child.</Empty>}
      <div className="space-y-5">
        {state.learners.map((l) => {
          const results = subjectResults(state, l), average = termAverage(state, l)
          const t = currentTerm(state, l.schoolId)
          const points = average === null || !t ? l.history : [...l.history, { term: `T${t.number} ${t.year}`, average }]
          return (
            <section key={l.id} className="card grid gap-x-10 gap-y-6 p-5 lg:grid-cols-2">
              <div>
                <h2 className="text-xl">{role === 'parent' ? `${l.firstName}${l.className ? `, Class ${l.className}` : ''}` : 'By subject'}</h2>
                {results.length ? results.map((r) => (
                  <div key={r.subject} className="border-b border-line py-4 last:border-0">
                    <div className="flex items-baseline justify-between gap-4"><h3>{r.subject}</h3><span className="nums text-2xl font-semibold">{percent(r.mark)}</span></div>
                    <ul className="nums mt-1 space-y-1 text-muted">{r.items.map((i) => <li key={i.id} className="flex justify-between gap-4"><span>{i.name}, {formatDate(i.date)}</span><span>{i.obtained} / {i.maximum}</span></li>)}</ul>
                  </div>
                )) : <div className="mt-4"><Empty>No marks published yet this term.</Empty></div>}
              </div>
              {points.length > 1 && <div><h2 className="mb-4">Term average over time</h2><TrendChart points={points} label={`${l.firstName}'s term averages`} /></div>}
            </section>
          )
        })}
      </div>
    </>
  )
}

export function FamilyHomework({ role }: { role: Family }) {
  const state = useData()
  return (
    <>
      <PageHeader title="Homework" note={role === 'learner' ? 'Tick each one when you finish it.' : 'Tick homework your child has finished.'} />
      {!state.learners.length && <Empty>Homework appears once a school admits your child.</Empty>}
      <div className="space-y-5">
        {state.learners.map((l) => (
          <section key={l.id} className="card p-5">
            {role === 'parent' && <h2 className="mb-2 text-xl">{l.firstName}{l.className && `, Class ${l.className}`}</h2>}
            {homeworkFor(state, l).length === 0 && <Empty>No homework set.</Empty>}
            <ul className="divide-y divide-line">
              {homeworkFor(state, l).map((h) => {
                const done = h.doneBy.includes(l.id)
                return (
                  <li key={h.id} className="flex gap-4 py-4">
                    <button type="button" role="checkbox" aria-checked={done} aria-label={`${h.title} done`} onClick={() => void client.run('toggleHomework', { homeworkId: h.id, learnerId: l.id })}
                      className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border ${done ? 'border-good bg-good-soft text-good' : 'border-control'}`}>{done && <Check size={18} strokeWidth={3} />}</button>
                    <div className="flex-1"><p className={`font-semibold ${done ? 'text-muted line-through' : ''}`}>{h.title}</p><p className="text-muted">{h.subject}. {h.instructions}</p></div>
                    <div><Badge tone={done ? 'good' : isUrgent(h.due) ? 'ember' : 'plain'}>{done ? 'Done' : dueLabel(h.due)}</Badge></div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
