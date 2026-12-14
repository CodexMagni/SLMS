import { useState } from 'react'
import { Link } from 'react-router-dom'
import { KeyRound, Search } from 'lucide-react'
import { formatDate, grades, greeting, isOpen, statusLabels, TODAY, type Application, type ApplicationStatus, type Learner, type SchoolRecord } from '@slms/shared'
import { client, useClient, useData } from '../store'
import { Badge, Button, buttonClass, Dialog, Empty, Field, NumberTag, PageHeader, StatusBadge } from '../components/ui'
import { Announcements } from '../components/Announcements'
import { TodayCard } from './family'
import { SupportCard } from './support'

export function AdminDashboard() {
  const s = useData(), { me } = useClient()
  const open = s.applications.filter((a) => isOpen(a.status))
  const classes = s.classes.filter((c) => c.year === Number(TODAY.slice(0, 4)))
  const marked = classes.filter((c) => s.registers[c.id]).length
  const absent = Object.values(s.registers).flatMap((r) => Object.values(r)).filter((x) => x === 'absent').length
  const setupDone = s.years.length > 0 && s.grades.length > 0 && s.classes.length > 0 && s.subjects.length > 0
  return (
    <>
      <PageHeader title={`${greeting()}, ${me!.firstName || me!.name}`} note={formatDate(TODAY, true)} />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          {!setupDone && (
            <section className="card border-jacaranda p-5">
              <h2 className="text-xl">Finish setting up your school</h2>
              <p className="mt-1 text-muted">Add the school year, grades, classes and subjects, then your staff. Parents can apply once admissions are open.</p>
              <Link to="/admin/setup" className={`${buttonClass()} mt-4`}>Open school setup</Link>
            </section>
          )}
          <SupportCard role="admin" />
          <section className="card p-5">
            <div className="mb-2 flex items-baseline justify-between gap-4"><h2 className="text-xl">{open.length} open applications</h2><Link to="/admin/admissions" className="font-semibold text-ember-text hover:underline">Admissions</Link></div>
            {open.length ? <ul className="divide-y divide-line">{open.slice(0, 5).map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold">{a.firstName} {a.surname}</p><p className="text-sm text-muted">Grade {a.grade}, sent {formatDate(a.submittedOn)}</p></div><StatusBadge status={a.status} /></li>)}</ul>
              : <Empty>No applications waiting.</Empty>}
          </section>
          {classes.length > 0 && (
            <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
              <div><h2>Today's registers</h2><p className="text-muted">{marked} of {classes.length} classes marked{marked ? `, ${absent} absent` : ''}.</p></div>
              <Badge tone={marked === classes.length ? 'good' : 'warn'}>{marked === classes.length ? 'All in' : 'Waiting'}</Badge>
            </section>
          )}
          <Announcements canEdit />
        </div>
        <TodayCard calendarPath="/admin/calendar" />
      </div>
    </>
  )
}

export function Admissions() {
  const { applications, years } = useData()
  const [query, setQuery] = useState('')
  const [grade, setGrade] = useState('')
  const [status, setStatus] = useState<'' | 'open' | ApplicationStatus>('')
  const [openId, setOpenId] = useState<string | null>(null)
  const q = query.trim().toLowerCase()
  const matches = (a: Application) =>
    (!q || `${a.firstName} ${a.surname} ${a.ap} ${a.scn ?? ''} ${a.parentName}`.toLowerCase().includes(q)) &&
    (!grade || a.grade === grade) && (!status || (status === 'open' ? isOpen(a.status) : a.status === status))
  const rows = applications.filter(matches)
  const current = applications.find((a) => a.id === openId)
  const openYears = years.filter((y) => y.admissionsOpen).map((y) => y.year)
  return (
    <>
      <PageHeader title="Admissions" note={`${openYears.length ? `Open for ${openYears.join(' and ')}. ` : 'Admissions are closed: open them in School setup. '}${applications.filter((a) => isOpen(a.status)).length} open, ${applications.filter((a) => a.status === 'approved').length} approved`} />
      <div className="mb-5 flex flex-wrap gap-3">
        <div className="relative min-w-64 flex-1"><Search size={18} aria-hidden className="absolute top-3.5 left-3.5 text-muted" /><input type="search" aria-label="Search applications" placeholder="Name, AP or SCN number" className="field pl-10" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <select aria-label="Grade" className="field w-auto" value={grade} onChange={(e) => setGrade(e.target.value)}><option value="">All grades</option>{grades.map((g) => <option key={g} value={g}>Grade {g}</option>)}</select>
        <select aria-label="Status" className="field w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="">All statuses</option><option value="open">All open</option>{Object.entries(statusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      {rows.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-4xl text-left">
            <thead className="text-sm text-muted"><tr>{['Learner', 'Application', 'Student number', 'Grade', 'Sent', 'Documents', 'Status'].map((h) => <th key={h} className="p-4 font-medium">{h}</th>)}<th className="relative p-4"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.id} className="border-t border-line">
                <th scope="row" className="px-4 py-3 font-semibold">{a.firstName} {a.surname}<span className="block text-sm font-medium text-muted">{a.parentName}</span></th>
                <td className="px-4">{a.ap}</td>
                <td className="px-4">{a.scn && <NumberTag value={a.scn} status={a.scnStatus} />}</td>
                <td className="px-4">{a.grade}, {a.year}</td>
                <td className="px-4 whitespace-nowrap">{formatDate(a.submittedOn)}</td>
                <td className={`px-4 whitespace-nowrap ${a.documents.length < a.requiredDocuments ? 'font-semibold text-warn' : ''}`}>{a.documents.length} of {a.requiredDocuments}</td>
                <td className="px-4"><StatusBadge status={a.status} /></td>
                <td className="px-2 text-right"><button type="button" className={buttonClass('quiet')} aria-label={`${isOpen(a.status) ? 'Review' : 'View'} ${a.firstName} ${a.surname}`} onClick={() => setOpenId(a.id)}>{isOpen(a.status) ? 'Review' : 'View'}</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <Empty>{applications.length ? 'No applications match. Clear the search or choose another filter.' : 'No applications yet.'}</Empty>}
      {current && <Review key={current.id} a={current} onClose={() => setOpenId(null)} />}
    </>
  )
}

const decisions = { approved: 'Approve', under_review: 'Mark as under review', waitlisted: 'Waitlist', info_required: 'Ask for more information', rejected: 'Reject' } as const
type Decision = keyof typeof decisions

function Review({ a, onClose }: { a: Application; onClose: () => void }) {
  const { classes } = useData()
  const options = classes.filter((c) => c.grade === a.grade && c.year === a.year)
  const [decision, setDecision] = useState<Decision>('approved')
  const [classId, setClassId] = useState(options.find((c) => c.enrolled < c.capacity)?.id ?? options[0]?.id ?? '')
  const [message, setMessage] = useState('')
  const needsMessage = decision === 'rejected' || decision === 'info_required'
  const facts = [['Grade and year', `Grade ${a.grade}, ${a.year}`], ['Born', formatDate(a.dateOfBirth, true)], ['Parent', a.parentName], ['Type', a.type === 'new' ? 'New admission' : 'Transfer']]
  return (
    <Dialog title={`${a.firstName} ${a.surname}`} onClose={onClose}>
      <div className="mb-5 flex flex-wrap gap-2"><StatusBadge status={a.status} /><NumberTag value={a.ap} />{a.scn && <NumberTag value={a.scn} status={a.scnStatus} />}</div>
      <dl className="grid grid-cols-2 gap-4">
        {facts.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
        <div className="col-span-2"><dt className="text-sm text-muted">Documents the parent has ready</dt><dd className="font-semibold">{a.documents.join(', ') || 'None yet'}</dd></div>
        {a.message && <div className="col-span-2"><dt className="text-sm text-muted">Message to parent</dt><dd>{a.message}</dd></div>}
      </dl>
      {isOpen(a.status) && (
        <form className="mt-6 space-y-4 border-t border-line pt-5" onSubmit={async (e) => {
          e.preventDefault()
          const ok = decision === 'approved'
            ? await client.run('approveApplication', { id: a.id, classId })
            : await client.run('decideApplication', { id: a.id, status: decision, message })
          if (ok !== false) onClose()
        }}>
          <Field label="Decision">{(p) => <select {...p} className="field" value={decision} onChange={(e) => setDecision(e.target.value as Decision)}>{Object.entries(decisions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
          {decision === 'approved'
            ? <Field label="Class" hint={options.length ? (a.scn ? `Approving activates ${a.scn}.` : undefined) : `There is no Grade ${a.grade} class for ${a.year}. Add one in School setup first.`}>
                {(p) => <select {...p} className="field" value={classId} onChange={(e) => setClassId(e.target.value)} disabled={!options.length}>{options.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.enrolled} of {c.capacity})</option>)}</select>}
              </Field>
            : <Field label={needsMessage ? 'Reason' : 'Message (optional)'} hint="The parent will see this.">{(p) => <input {...p} className="field" value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>}
          <div className="flex justify-end gap-3 pt-2"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit" kind={decision === 'rejected' ? 'danger' : 'primary'} disabled={(needsMessage && !message.trim()) || (decision === 'approved' && !classId)}>{decisions[decision]}</Button></div>
        </form>
      )}
    </Dialog>
  )
}

export function Learners() {
  const { learners } = useData()
  const [query, setQuery] = useState('')
  const [login, setLogin] = useState<Learner | null>(null)
  const q = query.trim().toLowerCase()
  const rows = learners.filter((l) => !q || `${l.firstName} ${l.surname} ${l.scn ?? ''} ${l.className ?? ''}`.toLowerCase().includes(q))
    .sort((a, b) => (a.className ?? '').localeCompare(b.className ?? '') || a.surname.localeCompare(b.surname))
  return (
    <>
      <PageHeader title="Learners" note={`${learners.length} admitted learners`} />
      <input type="search" aria-label="Search learners" placeholder="Name, class or SCN number" className="field mb-5 max-w-md" value={query} onChange={(e) => setQuery(e.target.value)} />
      {rows.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-xl text-left">
            <thead className="text-sm text-muted"><tr>{['Learner', 'Student number', 'Class', 'Class teacher', 'Attendance', 'Own login'].map((h) => <th key={h} className="p-4 font-medium">{h}</th>)}</tr></thead>
            <tbody>{rows.map((l) => (
              <tr key={l.id} className="border-t border-line">
                <th scope="row" className="px-4 py-3.5 font-semibold">{l.firstName} {l.surname}</th>
                <td className="px-4">{l.scn && <NumberTag value={l.scn} status={l.scnStatus} />}</td>
                <td className="px-4">{l.className ?? '–'}</td><td className="px-4">{l.classTeacher ?? '–'}</td>
                <td className="px-4">{l.attendance === null ? '–' : `${l.attendance}%`}</td>
                <td className="px-2">{l.hasLogin ? <Badge tone="good">Yes</Badge> : <button type="button" className={buttonClass('quiet')} onClick={() => setLogin(l)}><KeyRound size={16} />Give login</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <Empty>{learners.length ? 'No learner matches that search.' : 'Learners appear here when you approve applications.'}</Empty>}
      {login && <LearnerLogin learner={login} onClose={() => setLogin(null)} />}
    </>
  )
}

function LearnerLogin({ learner, onClose }: { learner: Learner; onClose: () => void }) {
  const [email, setEmail] = useState('')
  return (
    <Dialog title={`A login for ${learner.firstName}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if ((await client.run('setLearnerLogin', { learnerId: learner.id, email })) !== false) onClose() }}>
        <p className="text-muted">{learner.firstName} first creates an account in SLMS (as school staff or learner). Enter that account's email to link it. They'll then see their own marks, homework and calendar.</p>
        <Field label="Learner's email">{(p) => <input {...p} type="email" autoFocus className="field" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <div className="flex justify-end gap-3 pt-2"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!email.trim()}>Link account</Button></div>
      </form>
    </Dialog>
  )
}

export function Schools() {
  const { schools } = useData()
  const [rejecting, setRejecting] = useState<SchoolRecord | null>(null)
  const groups = [
    { title: 'Waiting for approval', items: schools.filter((s) => s.status === 'pending') },
    { title: 'On the platform', items: schools.filter((s) => s.kind === 'school') },
    { title: 'Not approved', items: schools.filter((s) => s.status === 'rejected') },
  ].filter((g) => g.items.length)
  return (
    <>
      <PageHeader title="Schools" note="Suspending a school cuts off everyone in it until you reactivate it." />
      {!groups.length && <Empty>No schools yet. Schools appear here when someone registers one.</Empty>}
      <div className="space-y-7">
        {groups.map((g) => (
          <section key={g.title}>
            <h2 className="mb-3">{g.title}</h2>
            <ul className="card divide-y divide-line px-5">{g.items.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-4">
                <div className="min-w-48 flex-1">
                  <p className="font-semibold">{s.name}</p>
                  <p className="text-muted">{s.type}, {s.province}{s.code && `, ${s.code}`}{s.kind === 'school' && `, ${s.learners} learners`}</p>
                  {s.applicantName && <p className="text-sm text-muted">From {s.applicantName}, {s.contactEmail}</p>}
                </div>
                {s.status === 'pending' && <><Button kind="danger" onClick={() => setRejecting(s)}>Reject</Button><Button onClick={() => void client.run('approveSchool', { id: s.id })}>Approve</Button></>}
                {s.status === 'active' && <><Badge tone="good">Active</Badge><Button kind="danger" onClick={() => { if (window.confirm(`Suspend ${s.name}? Everyone in it loses access.`)) void client.run('setSchoolStatus', { id: s.id, status: 'suspended' }) }}>Suspend</Button></>}
                {s.status === 'suspended' && <><Badge tone="bad">Suspended</Badge><Button kind="secondary" onClick={() => void client.run('setSchoolStatus', { id: s.id, status: 'active' })}>Reactivate</Button></>}
              </li>
            ))}</ul>
          </section>
        ))}
      </div>
      {rejecting && <RejectSchool school={rejecting} onClose={() => setRejecting(null)} />}
    </>
  )
}

function RejectSchool({ school, onClose }: { school: SchoolRecord; onClose: () => void }) {
  const [reason, setReason] = useState('')
  return (
    <Dialog title={`Reject ${school.name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if ((await client.run('rejectSchool', { id: school.id, reason })) !== false) onClose() }}>
        <Field label="Reason" hint="The person who registered the school sees this.">{(p) => <input {...p} autoFocus className="field" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <div className="flex justify-end gap-3 pt-2"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit" kind="danger" disabled={!reason.trim()}>Reject</Button></div>
      </form>
    </Dialog>
  )
}
