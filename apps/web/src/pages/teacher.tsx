import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert, Plus, Trash2 } from 'lucide-react'
import { assessmentSchema, attendanceLabels, average, classRoster, currentTerm, dayType, dayTypeLabels, dueLabel, fieldErrors, formatDate, greeting, homeworkSchema, markError, markProblems, percent, publishedChanges, termLabel, termMark, TODAY, type AppState, type Assignment, type AttendanceStatus, type Learner } from '@slms/shared'
import { client, useClient, useData, useSchoolId } from '../store'
import { Badge, Button, buttonClass, Dialog, Empty, Field, PageHeader } from '../components/ui'
import { Announcements } from '../components/Announcements'
import { TodayCard } from './family'
import { SupportCard } from './support'

const key = (a: Pick<Assignment, 'classId' | 'subjectId'>) => `${a.classId}|${a.subjectId}`
let chosen = '' // the class and subject last picked, kept while the app is open
const className = (s: AppState, classId: string) => s.classes.find((c) => c.id === classId)?.name ?? 'Class'

/** The teacher's class-and-subject pairs, and the one being worked on. */
function useTeaching() {
  const state = useData()
  const [current, setCurrent] = useState(chosen)
  const assignment = state.assignments.find((a) => key(a) === current) ?? state.assignments[0]
  const choose = (k: string) => { chosen = k; setCurrent(k) }
  return { state, assignments: state.assignments, assignment, choose }
}

function AssignmentPicker({ value, onChange, byClass = false }: { value?: Assignment; onChange: (k: string) => void; byClass?: boolean }) {
  const state = useData()
  const options = byClass ? [...new Map(state.assignments.map((a) => [a.classId, a])).values()] : state.assignments
  if (options.length < 2 || !value) return null
  return (
    <select aria-label={byClass ? 'Class' : 'Class and subject'} className="field w-auto" value={key(byClass ? options.find((o) => o.classId === value.classId)! : value)} onChange={(e) => onChange(e.target.value)}>
      {options.map((a) => <option key={key(a)} value={key(a)}>{className(state, a.classId)}{byClass ? '' : `, ${a.subject}`}</option>)}
    </select>
  )
}

const NoClasses = () => <Empty>Your school hasn't given you a class yet. Ask the school administrator to assign you a class and subject.</Empty>

export function TeacherDashboard() {
  const state = useData(), { me } = useClient()
  const classes = [...new Set(state.assignments.map((a) => a.classId))]
  return (
    <>
      <PageHeader title={`${greeting()}, ${me!.firstName || me!.name}`} note={formatDate(TODAY, true)} />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          {!state.assignments.length && <NoClasses />}
          {classes.map((classId) => {
            const register = state.registers[classId], count = classRoster(state, classId).length
            return (
              <section key={classId} className="card flex flex-wrap items-center gap-4 p-5">
                <div className="min-w-48 flex-1"><h2 className="text-xl">Register for {className(state, classId)}</h2><p className="text-muted">{register ? `Saved. ${Object.values(register).filter((s) => s === 'absent').length} absent.` : `${count} learners to mark today.`}</p></div>
                <Link to="/teacher/register" onClick={() => { chosen = key(state.assignments.find((a) => a.classId === classId)!) }} className={buttonClass(register ? 'secondary' : 'primary')}>{register ? 'Edit register' : 'Take register'}</Link>
              </section>
            )
          })}
          <SupportCard role="teacher" />
          {state.assignments.map((a) => {
            const ids = state.assessments.filter((x) => x.classId === a.classId && x.subjectId === a.subjectId).map((x) => x.id)
            const unpublished = ids.filter((id) => Object.entries(state.draft[id] ?? {}).some(([l, v]) => state.published[id]?.[l] !== v)).length
            return (
              <section key={key(a)} className="card flex flex-wrap items-center gap-4 p-5">
                <div className="min-w-48 flex-1"><h2 className="text-xl">{a.subject}, {className(state, a.classId)}</h2><p className="text-muted">{!ids.length ? 'No assessments yet this term.' : unpublished ? `${unpublished} assessments with marks not published.` : 'All marks published.'}</p></div>
                <Link to="/teacher/marks" onClick={() => { chosen = key(a) }} className={buttonClass(unpublished ? 'primary' : 'secondary')}>{unpublished ? 'Finish marks' : 'Marks'}</Link>
              </section>
            )
          })}
          <Announcements />
        </div>
        <TodayCard calendarPath="/teacher/calendar" />
      </div>
    </>
  )
}

const attendanceStyle: Record<AttendanceStatus, string> = {
  present: 'border-good bg-good-soft text-good', absent: 'border-bad bg-bad-soft text-bad',
  late: 'border-warn bg-warn-soft text-warn', excused: 'border-jacaranda bg-jacaranda-soft text-jacaranda-text',
}

export function Register() {
  const { state, assignment, choose } = useTeaching()
  if (!assignment) return <><PageHeader title="Register" /><NoClasses /></>
  return <RegisterDay key={assignment.classId} state={state} classId={assignment.classId} picker={<AssignmentPicker byClass value={assignment} onChange={choose} />} />
}

type Entries = Record<string, AttendanceStatus>

/** Today's register, or an earlier day's to correct or fill in. */
function RegisterDay({ state, classId, picker }: { state: AppState; classId: string; picker: React.ReactNode }) {
  const [date, setDate] = useState(TODAY)
  const [past, setPast] = useState<{ date: string; entries: Entries } | null>(null)
  useEffect(() => {
    if (date === TODAY) return
    let current = true
    void client.run('getRegister', { classId, date }, { reload: false }).then((entries) => { if (!current) return; if (entries === false) setDate(TODAY); else setPast({ date, entries }) })
    return () => { current = false }
  }, [classId, date])
  const tools = <>
    {picker}
    <input type="date" aria-label="Day" className="field w-auto" max={TODAY} value={date} onChange={(e) => { if (e.target.value && e.target.value <= TODAY) { setPast(null); setDate(e.target.value) } }} />
  </>
  const found = date === TODAY ? state.registers[classId] : past?.date === date ? past.entries : null
  if (found === null) return <><PageHeader title={`Register, ${className(state, classId)}`} note={formatDate(date, true)}>{tools}</PageHeader><p className="py-10 text-center text-muted">Loading…</p></>
  return <ClassRegister key={date} state={state} classId={classId} date={date} initial={found} picker={tools} />
}

function ClassRegister({ state, classId, date, initial, picker }: { state: AppState; classId: string; date: string; initial?: Entries; picker: React.ReactNode }) {
  const roster = classRoster(state, classId)
  // Learners who have since left the class stay as they were.
  const [entries, setEntries] = useState<Entries>(() => Object.fromEntries(roster.flatMap((l) => (initial?.[l.id] ? [[l.id, initial[l.id]!]] : []))))
  const [saved, setSaved] = useState(roster.length > 0 && roster.every((l) => initial?.[l.id]))
  const set = (next: Entries) => { setEntries(next); setSaved(false) }
  const left = roster.filter((l) => !entries[l.id]).length
  const day = dayType(date)
  return (
    <>
      <PageHeader title={`Register, ${className(state, classId)}`} note={`${formatDate(date, true)}${day !== 'school' ? `. ${dayTypeLabels[day]}: not a school day.` : ''}`}>
        {picker}
        <Button kind="secondary" disabled={!roster.length} onClick={() => set(Object.fromEntries(roster.map((l) => [l.id, 'present' as const])))}>Mark all present</Button>
        <Button disabled={!roster.length || left > 0 || saved} onClick={async () => { if ((await client.run('saveRegister', { classId, date, entries })) !== false) setSaved(true) }}>{saved ? 'Register saved' : left ? `${left} left to mark` : 'Save register'}</Button>
      </PageHeader>
      {!roster.length ? <Empty>No learners in this class yet.</Empty> : (
        <ul className="card divide-y divide-line px-5">
          {roster.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div><p className="font-semibold">{l.firstName} {l.surname}</p><p className="nums text-sm text-muted">{l.scn}</p></div>
              <div role="group" aria-label={`${l.firstName} ${l.surname}`} className="flex flex-wrap gap-1.5">
                {(Object.keys(attendanceLabels) as AttendanceStatus[]).map((s) => (
                  <button key={s} type="button" aria-pressed={entries[l.id] === s} onClick={() => set({ ...entries, [l.id]: s })}
                    className={`h-10 rounded-full border px-4 font-semibold ${entries[l.id] === s ? attendanceStyle[s] : 'border-line text-muted hover:text-text'}`}>{attendanceLabels[s]}</button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export function Marks() {
  const { state, assignment, choose } = useTeaching()
  if (!assignment) return <><PageHeader title="Marks" /><NoClasses /></>
  return <MarkSheet key={key(assignment)} state={state} a={assignment} picker={<AssignmentPicker value={assignment} onChange={choose} />} />
}

type Edits = Record<string, Record<string, number | null>>

function MarkSheet({ state, a, picker }: { state: AppState; a: Assignment; picker: React.ReactNode }) {
  const schoolId = useSchoolId()
  const [edits, setEdits] = useState<Edits>({})
  const [reasonOpen, setReasonOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [reason, setReason] = useState('')
  const roster = classRoster(state, a.classId)
  const assessments = state.assessments.filter((x) => x.classId === a.classId && x.subjectId === a.subjectId)
  const ids = assessments.map((x) => x.id)
  // What the teacher sees: saved marks with unsaved edits on top.
  const draft: Edits = Object.fromEntries(ids.map((id) => [id, { ...state.draft[id], ...edits[id] }]))
  const view = { ...state, draft }
  const problems = markProblems(view, ids), changes = publishedChanges(view, ids)
  const pending = ids.some((id) => Object.entries(draft[id] ?? {}).some(([l, v]) => v !== null && state.published[id]?.[l] !== v))
  const unsaved = () => ids.flatMap((id) => Object.entries(edits[id] ?? {}).flatMap(([learnerId, v]) => v !== null && v !== state.draft[id]?.[learnerId] && !markError(v, assessments.find((x) => x.id === id)!.maximum) ? [{ assessmentId: id, learnerId, value: v }] : []))
  const clearEdits = () => setEdits({})

  /** Drafts save when you leave the box. Changes to published marks wait for Publish, which asks for a reason. */
  const saveCell = async (assessmentId: string, learnerId: string) => {
    const v = edits[assessmentId]?.[learnerId], max = assessments.find((x) => x.id === assessmentId)!.maximum
    if (v === undefined || v === null || markError(v, max) || state.published[assessmentId]?.[learnerId] !== undefined || v === state.draft[assessmentId]?.[learnerId]) return
    if ((await client.run('saveMarks', { changes: [{ assessmentId, learnerId, value: v }], publish: [] })) !== false)
      setEdits((e) => { const { [learnerId]: _, ...rest } = e[assessmentId] ?? {}; return { ...e, [assessmentId]: rest } })
  }
  const publish = async (why?: string) => {
    if ((await client.run('saveMarks', { changes: unsaved(), reason: why, publish: ids })) !== false) { clearEdits(); setReason(''); setReasonOpen(false) }
  }

  const row = (l: Learner) => {
    const entered = assessments.flatMap((x) => { const v = draft[x.id]?.[l.id]; return v === null || v === undefined ? [] : [{ obtained: v, maximum: x.maximum, weight: x.weight }] })
    return entered.length === assessments.length && entered.length ? termMark(entered) : null
  }
  const columnAverage = (id: string, max: number) => average(Object.values(draft[id] ?? {}).filter((v): v is number => v !== null && v !== undefined && !markError(v, max)))
  const problemText = problems.map((p) => `${p.learner.firstName} ${p.learner.surname}, ${p.assessment.name} (${p.error.toLowerCase()})`).join('; ')
  return (
    <>
      <PageHeader title={`${a.subject}, ${className(state, a.classId)}`} note={`${termLabel(currentTerm(state, schoolId))}. Drafts save when you leave a box; parents see marks once you publish.`}>
        {picker}
        <Button kind="secondary" onClick={() => setAdding(true)}><Plus size={18} />Add assessment</Button>
        {!pending && !problems.length && assessments.length > 0 && <Badge tone="good">Published</Badge>}
        <Button disabled={!pending || problems.length > 0} onClick={() => (changes.length ? setReasonOpen(true) : void publish())}>Publish marks</Button>
      </PageHeader>
      {problems.length > 0 && (
        <p role="status" className="mb-5 flex items-center gap-3 rounded-xl bg-bad-soft px-4 py-3 text-bad"><CircleAlert size={20} aria-hidden className="shrink-0" />Fix {problems.length === 1 ? 'one mark' : `${problems.length} marks`} before you publish: {problemText}.</p>
      )}
      {!roster.length ? <Empty>No learners in this class yet.</Empty> : !assessments.length ? <Empty>No assessments this term. Add one to start entering marks.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-2xl">
            <thead className="text-sm text-muted">
              <tr>
                <th className="p-4 text-left font-medium">Learner</th>
                {assessments.map((x) => <th key={x.id} className="p-4 text-right font-medium"><span className="block font-semibold text-text">{x.name}</span>out of {x.maximum}, {x.weight}%</th>)}
                <th className="p-4 text-right font-medium"><span className="block font-semibold text-text">Term mark</span>weighted</th>
              </tr>
            </thead>
            <tbody>
              {roster.map((l) => (
                <tr key={l.id} className="border-t border-line">
                  <th scope="row" className="px-4 py-2.5 text-left font-semibold">{l.firstName} {l.surname}<span className="block text-sm font-medium text-muted">{l.scn}</span></th>
                  {assessments.map((x) => {
                    const v = draft[x.id]?.[l.id] ?? null, error = v === null ? null : markError(v, x.maximum)
                    return (
                      <td key={x.id} className="px-4 py-2.5 text-right whitespace-nowrap">
                        {error && <span className="mr-2 text-sm font-semibold text-bad">{error}</span>}
                        <input type="number" inputMode="decimal" min={0} max={x.maximum} aria-label={`${l.firstName} ${l.surname}, ${x.name}`} aria-invalid={!!error} value={v ?? ''}
                          onChange={(e) => { const value = e.target.value === '' ? null : Number(e.target.value); setEdits((ed) => ({ ...ed, [x.id]: { ...ed[x.id], [l.id]: value } })) }}
                          onBlur={() => void saveCell(x.id, l.id)}
                          className="field inline-block w-20 [appearance:textfield] text-right [&::-webkit-inner-spin-button]:appearance-none" />
                      </td>
                    )
                  })}
                  <td className="px-4 py-2.5 text-right text-lg font-semibold">{percent(row(l))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line bg-raised">
                <th scope="row" className="p-4 text-left font-semibold">Class average</th>
                {assessments.map((x) => <td key={x.id} className="p-4 pr-7.5 text-right font-semibold">{columnAverage(x.id, x.maximum)?.toFixed(1) ?? '–'}</td>)}
                <td className="p-4 text-right text-lg font-semibold">{percent(average(roster.map(row).filter((m): m is number => m !== null)))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {reasonOpen && (
        <Dialog title="Change published marks" onClose={() => setReasonOpen(false)}>
          <form onSubmit={(e) => { e.preventDefault(); void publish(reason) }}>
            <ul className="mb-4 space-y-1">{changes.map((c) => <li key={c.assessmentId + c.learnerId}>{roster.find((l) => l.id === c.learnerId)?.firstName}, {assessments.find((x) => x.id === c.assessmentId)?.name}: {c.from} to {c.to}</li>)}</ul>
            <Field label="Reason" hint="Kept with the old and new marks.">{(p) => <input {...p} autoFocus className="field" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
            <div className="mt-6 flex justify-end gap-3"><Button kind="secondary" onClick={() => setReasonOpen(false)}>Cancel</Button><Button type="submit" disabled={!reason.trim()}>Publish marks</Button></div>
          </form>
        </Dialog>
      )}
      {adding && <AddAssessment a={a} onClose={() => setAdding(false)} />}
    </>
  )
}

function AddAssessment({ a, onClose }: { a: Assignment; onClose: () => void }) {
  const [form, setForm] = useState({ name: '', date: TODAY, maximum: '', weight: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  return (
    <Dialog title={`New ${a.subject} assessment`} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        const r = assessmentSchema.safeParse(form)
        if (!r.success) return setErrors(fieldErrors(r.error))
        try { await client.run('addAssessment', { ...r.data, classId: a.classId, subjectId: a.subjectId }, { quiet: true }); onClose() } catch (err) { setProblem((err as Error).message) }
      }}>
        <Field label="Name" error={errors.name}>{(p) => <input {...p} autoFocus className="field" placeholder="Test 1" value={form.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" error={errors.date}>{(p) => <input {...p} type="date" className="field" value={form.date} onChange={(e) => set({ date: e.target.value })} />}</Field>
          <Field label="Out of" error={errors.maximum}>{(p) => <input {...p} type="number" inputMode="decimal" className="field" value={form.maximum} onChange={(e) => set({ maximum: e.target.value })} />}</Field>
          <Field label="Weight %" error={errors.weight}>{(p) => <input {...p} type="number" inputMode="decimal" className="field" value={form.weight} onChange={(e) => set({ weight: e.target.value })} />}</Field>
        </div>
        {problem && <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-bad">{problem}</p>}
        <div className="flex justify-end gap-3 pt-2"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit">Add assessment</Button></div>
      </form>
    </Dialog>
  )
}

export function TeacherHomework() {
  const { state, assignment, choose } = useTeaching()
  const [adding, setAdding] = useState(false)
  if (!assignment) return <><PageHeader title="Homework" /><NoClasses /></>
  const roster = classRoster(state, assignment.classId)
  const homework = state.homework.filter((h) => h.classId === assignment.classId && h.subjectId === assignment.subjectId)
  return (
    <>
      <PageHeader title={`Homework, ${className(state, assignment.classId)}`} note={assignment.subject}>
        <AssignmentPicker value={assignment} onChange={choose} />
        <Button onClick={() => setAdding(true)}><Plus size={18} />Set homework</Button>
      </PageHeader>
      {homework.length ? (
        <ul className="space-y-4">
          {homework.map((h) => (
            <li key={h.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1"><h2>{h.title}</h2><p className="text-muted">{h.instructions}</p></div>
                <Badge>{dueLabel(h.due)}</Badge>
                <button type="button" aria-label={`Remove ${h.title}`} onClick={() => { if (window.confirm(`Remove "${h.title}"?`)) void client.run('removeHomework', { id: h.id }) }} className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad"><Trash2 size={18} /></button>
              </div>
              <p className="mt-3"><strong>{h.doneBy.length} of {roster.length} done</strong>{h.doneBy.length > 0 && <span className="text-muted">: {h.doneBy.map((id) => state.learners.find((l) => l.id === id)?.firstName).filter(Boolean).join(', ')}</span>}</p>
            </li>
          ))}
        </ul>
      ) : <Empty>No homework set for this class and subject.</Empty>}
      {adding && <SetHomework a={assignment} onClose={() => setAdding(false)} />}
    </>
  )
}

function SetHomework({ a, onClose }: { a: Assignment; onClose: () => void }) {
  const [form, setForm] = useState({ title: '', instructions: '', due: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const closed = form.due && dayType(form.due) !== 'school'
  return (
    <Dialog title={`Set ${a.subject} homework`} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        const r = homeworkSchema.safeParse(form)
        if (!r.success) return setErrors(fieldErrors(r.error))
        if ((await client.run('addHomework', { ...r.data, classId: a.classId, subjectId: a.subjectId })) !== false) onClose()
      }}>
        <Field label="Title" error={errors.title}>{(p) => <input {...p} autoFocus className="field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />}</Field>
        <Field label="Instructions" error={errors.instructions}>{(p) => <textarea {...p} rows={3} className="field h-auto py-2.5" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />}</Field>
        <Field label="Due date" error={errors.due} hint={closed ? 'There is no school on this day. Consider another date.' : undefined}>{(p) => <input {...p} type="date" min={TODAY} className="field" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />}</Field>
        <div className="flex justify-end gap-3 pt-2"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit">Set homework</Button></div>
      </form>
    </Dialog>
  )
}
