import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Plus } from 'lucide-react'
import { attendanceLabels, fieldErrors, formatDate, supportCases, supportKindLabels, supportNoteSchema, TODAY, type AttendanceStatus, type SupportCase, type SupportKind, type SupportNote } from '@slms/shared'
import { client, useData } from '../store'
import { Avatar, Badge, Button, buttonClass, Dialog, Empty, Field, PageHeader, Segmented } from '../components/ui'

const dayColour: Record<AttendanceStatus, string> = { present: 'bg-good', absent: 'bg-bad', late: 'bg-warn', excused: 'bg-jacaranda' }

/** The last recorded days, oldest first, so a run of absences stands out. */
function DayStrip({ recent }: { recent: AttendanceStatus[] }) {
  if (!recent.length) return null
  const counts = (Object.keys(attendanceLabels) as AttendanceStatus[]).map((s) => [s, recent.filter((x) => x === s).length] as const).filter(([, n]) => n)
  const summary = counts.map(([s, n]) => `${attendanceLabels[s]} ${n}`).join(', ')
  return (
    <div>
      <p className="mb-1.5 text-sm text-muted">Last {recent.length} recorded days: {summary}</p>
      <div aria-hidden className="flex gap-1">{[...recent].reverse().map((s, i) => <span key={i} title={attendanceLabels[s]} className={`w-2 rounded-sm ${s === 'present' ? 'h-3 self-end opacity-40' : 'h-6'} ${dayColour[s]}`} />)}</div>
    </div>
  )
}

const late = (n: SupportNote) => n.followUp! < TODAY
const followUpText = (n: SupportNote) => (n.followUp === TODAY ? 'Follow up today' : `${late(n) ? 'Follow-up was due' : 'Follow up'} ${formatDate(n.followUp!)}`)

function NoteItem({ n, who }: { n: SupportNote; who?: string }) {
  return (
    <li className="py-3">
      <p className="text-sm text-muted">{who && <strong className="text-text">{who}. </strong>}{supportKindLabels[n.kind]} by {n.author}, {formatDate(n.createdOn)}</p>
      <p className="break-words whitespace-pre-line">{n.body}</p>
      {n.followUp && (n.followedUp ? <p className="mt-1 text-sm font-semibold text-good">Followed up</p> : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Badge tone={late(n) ? 'bad' : n.followUp === TODAY ? 'ember' : 'plain'}>{followUpText(n)}</Badge>
          <button type="button" className="inline-flex items-center gap-1 font-semibold text-ember-text hover:underline" onClick={() => void client.run('finishFollowUp', { id: n.id })}><Check size={16} aria-hidden />Mark as done</button>
        </div>
      ))}
    </li>
  )
}

function CaseCard({ c, onNote }: { c: SupportCase; onNote: () => void }) {
  const { support } = useData()
  const [all, setAll] = useState(false)
  const name = `${c.learner.firstName} ${c.learner.surname}`
  const shown = all ? c.notes : c.notes.filter((n, i) => i === 0 || n === c.followUp)
  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={name} />
        <div className="min-w-40 flex-1"><h2>{name}</h2><p className="text-muted">{c.learner.className ? `Class ${c.learner.className}` : 'No class'}</p></div>
        <Badge tone={c.level === 'now' ? 'bad' : 'warn'}>{c.level === 'now' ? 'Needs support now' : c.reasons.length ? 'Keep an eye on' : 'Follow-up open'}</Badge>
      </div>
      <div className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
        {c.reasons.length
          ? <ul className="list-disc space-y-1 pl-5 marker:text-ember">{c.reasons.map((r) => <li key={r.text}>{r.text}</li>)}</ul>
          : <p className="text-muted">No warning signs now. A follow-up is still open.</p>}
        <DayStrip recent={support.find((s) => s.learnerId === c.learner.id)?.recent ?? []} />
      </div>
      {shown.length > 0 && <ul className="mt-4 divide-y divide-line border-t border-line">{shown.map((n) => <NoteItem key={n.id} n={n} />)}</ul>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button kind="secondary" onClick={onNote} aria-label={`Add a note for ${name}`}><Plus size={18} />Add a note</Button>
        {c.notes.length > shown.length && <Button kind="quiet" onClick={() => setAll(true)}>Show all {c.notes.length} notes</Button>}
        {!c.notes.length && <span className="text-muted">Nobody has written a note yet.</span>}
      </div>
    </article>
  )
}

type View = 'now' | 'watch' | 'notes'

export function EarlySupport() {
  const state = useData()
  const cases = supportCases(state)
  const of = { now: cases.filter((c) => c.level === 'now'), watch: cases.filter((c) => c.level === 'watch') }
  const [picked, setPicked] = useState<View | null>(null)
  const view = picked ?? (of.now.length || !of.watch.length ? 'now' : 'watch')
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const nameOf = (id: string) => { const l = state.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.surname}` : 'Learner' }
  return (
    <>
      <PageHeader title="Early Support" note="Learners whose attendance, marks or homework are slipping, and what is being done.">
        <Button disabled={!state.learners.length} onClick={() => setNoteFor('')}><Plus size={18} />New note</Button>
      </PageHeader>
      <div className="mb-5"><Segmented label="Show" value={view} onChange={setPicked} options={[{ value: 'now', label: `Now (${of.now.length})` }, { value: 'watch', label: `Watch (${of.watch.length})` }, { value: 'notes', label: `Notes (${state.supportNotes.length})` }]} /></div>
      {view === 'notes' ? (
        state.supportNotes.length ? <ul className="card divide-y divide-line px-5 py-2">{state.supportNotes.map((n) => <NoteItem key={n.id} n={n} who={nameOf(n.learnerId)} />)}</ul> : <Empty>No notes yet.</Empty>
      ) : of[view].length
        ? <div className="space-y-5">{of[view].map((c) => <CaseCard key={c.learner.id} c={c} onNote={() => setNoteFor(c.learner.id)} />)}</div>
        : <Empty>{view === 'now' ? 'No learner needs urgent support from what is recorded.' : 'No learners to watch from what is recorded.'}</Empty>}
      <details className="mt-6 text-muted">
        <summary className="cursor-pointer font-semibold">How learners get on this list</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Absent 3 recorded days in a row, or on 1 in 5 of the last 20 recorded days</li>
          <li>Late on 4 or more of those days</li>
          <li>A subject mark below 40%, or down 10 points or more from the term before</li>
          <li>3 or more homework tasks from the last two weeks not ticked, in classes that tick homework</li>
        </ul>
        <p className="mt-2">Three absences in a row, or two or more other signs together, usually mean "now". Teachers see marks only for subjects they teach. Families and learners can't see this page or its notes in the app.</p>
      </details>
      {noteFor !== null && <NoteDialog learnerId={noteFor} onClose={() => setNoteFor(null)} />}
    </>
  )
}

function NoteDialog({ learnerId, onClose }: { learnerId: string; onClose: () => void }) {
  const { learners } = useData()
  const [form, setForm] = useState({ learnerId, kind: 'call' as SupportKind, body: '', followUp: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  const known = learners.find((l) => l.id === learnerId)
  const sorted = [...learners].sort((a, b) => a.surname.localeCompare(b.surname))
  return (
    <Dialog title={known ? `Note for ${known.firstName} ${known.surname}` : 'New note'} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        const r = supportNoteSchema.safeParse({ kind: form.kind, body: form.body, followUp: form.followUp || undefined })
        setErrors({ ...(r.success ? {} : fieldErrors(r.error)), ...(form.learnerId ? {} : { learnerId: 'Choose a learner' }) })
        if (!r.success || !form.learnerId) return
        setBusy(true)
        try { await client.run('addSupportNote', { ...r.data, learnerId: form.learnerId }, { quiet: true }); onClose() }
        catch (x) { setErrors({ body: (x as Error).message }) } finally { setBusy(false) }
      }}>
        {!known && <Field label="Learner" error={errors.learnerId}>{(p) => <select {...p} className="field" value={form.learnerId} onChange={(e) => set({ learnerId: e.target.value })}><option value="">Choose a learner</option>{sorted.map((l) => <option key={l.id} value={l.id}>{l.surname}, {l.firstName}{l.className && ` (${l.className})`}</option>)}</select>}</Field>}
        <Field label="What is it?">{(p) => <select {...p} className="field" value={form.kind} onChange={(e) => set({ kind: e.target.value as SupportKind })}>{Object.entries(supportKindLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
        <Field label="What happened, or what will you do?" error={errors.body} hint="Keep it to facts. Administrators and this learner's teachers can read it.">{(p) => <textarea {...p} className="field h-28 py-3" maxLength={1000} value={form.body} onChange={(e) => set({ body: e.target.value })} />}</Field>
        <Field label="Follow up on (optional)" error={errors.followUp}>{(p) => <input {...p} type="date" min={TODAY} className="field" value={form.followUp} onChange={(e) => set({ followUp: e.target.value })} />}</Field>
        <div className="flex justify-end gap-3"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>Save note</Button></div>
      </form>
    </Dialog>
  )
}

/** Dashboard summary: who needs help now and which follow-ups are due. */
export function SupportCard({ role }: { role: 'teacher' | 'admin' }) {
  const state = useData()
  const cases = supportCases(state), now = cases.filter((c) => c.level === 'now')
  const due = state.supportNotes.filter((n) => n.followUp && !n.followedUp && n.followUp <= TODAY).length
  if (!state.learners.length) return null
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl">Early Support</h2>
          <p className="text-muted">{cases.length ? `${now.length} ${now.length === 1 ? 'needs' : 'need'} support now, ${cases.length - now.length} to watch.` : 'No warning signs from what is recorded.'}{due > 0 && ` ${due} follow-up${due === 1 ? '' : 's'} due.`}</p>
        </div>
        <Link to={`/${role}/support`} className={buttonClass(now.length || due ? 'primary' : 'secondary')}>Open Early Support</Link>
      </div>
      {now.length > 0 && <ul className="mt-3 divide-y divide-line">{now.slice(0, 3).map((c) => <li key={c.learner.id} className="py-3"><p className="font-semibold">{c.learner.firstName} {c.learner.surname}{c.learner.className && `, ${c.learner.className}`}</p><p className="text-sm text-muted">{c.reasons.map((r) => r.text).join('. ')}</p></li>)}</ul>}
    </section>
  )
}
