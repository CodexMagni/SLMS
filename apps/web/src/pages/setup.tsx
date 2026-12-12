import { useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { classSchema, fieldErrors, gradeName, schoolYears, staffRoleLabels, TODAY, type StaffRole } from '@slms/shared'
import { client, useData, useSchoolId } from '../store'
import { Badge, Button, Empty, Field, PageHeader } from '../components/ui'

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="text-xl">{title}</h2>
      {note && <p className="mt-1 text-muted">{note}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  )
}

function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full border transition ${on ? 'border-jacaranda bg-jacaranda' : 'border-control bg-raised'}`}>
      <span className={`absolute top-0.5 size-5.5 rounded-full bg-surface shadow transition-all ${on ? 'left-[1.35rem]' : 'left-0.5'}`} />
    </button>
  )
}

const RemoveButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" aria-label={label} onClick={onClick} className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad"><Trash2 size={17} /></button>
)

export function Setup() {
  const schoolId = useSchoolId()
  const s = useData()
  const thisYear = Number(TODAY.slice(0, 4))
  const yearChoices = [...new Set([thisYear, thisYear + 1, ...Object.keys(schoolYears).map(Number)])].filter((y) => !s.years.some((x) => x.year === y)).sort()
  const [newYear, setNewYear] = useState(yearChoices[0] ?? thisYear)
  const levelChoices = Array.from({ length: 13 }, (_, i) => i).filter((l) => !s.grades.some((g) => g.level === l))
  const [newLevel, setNewLevel] = useState(levelChoices[0] ?? 0)
  const [subject, setSubject] = useState('')
  const [staff, setStaff] = useState({ email: '', role: 'teacher' as StaffRole })
  const teachers = s.staff.filter((m) => m.role === 'teacher')
  const [cls, setCls] = useState({ name: '', capacity: '35', yearId: '', gradeId: '', classTeacherId: '' })
  const [clsErrors, setClsErrors] = useState<Record<string, string>>({})
  const [teach, setTeach] = useState({ teacherId: '', classId: '', subjectId: '' })
  const nameOf = (id?: string) => s.staff.find((m) => m.userId === id)?.name

  const addClass = async () => {
    const r = classSchema.safeParse(cls)
    const yearId = cls.yearId || s.years.at(-1)?.id, gradeId = cls.gradeId || s.grades[0]?.id
    if (!r.success) return setClsErrors(fieldErrors(r.error))
    if (!yearId || !gradeId) return setClsErrors({ name: 'Add a school year and a grade first.' })
    setClsErrors({})
    if ((await client.run('addClass', { schoolId, yearId, gradeId, name: r.data.name, capacity: r.data.capacity, classTeacherId: cls.classTeacherId || undefined })) !== false) setCls({ ...cls, name: '' })
  }

  return (
    <>
      <PageHeader title="School setup" note="Work from top to bottom. Each part needs the one above it." />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Section title="1. School years" note="A new year starts with the national term dates. Turn admissions on to let parents apply for that year.">
          {s.years.length ? (
            <ul className="divide-y divide-line">{s.years.map((y) => {
              const terms = s.terms.filter((t) => t.year === y.year)
              return (
                <li key={y.id} className="flex items-center gap-3 py-3">
                  <div className="flex-1"><p className="font-semibold">{y.year}</p><p className="text-sm text-muted">{terms.length ? `${terms.length} terms` : 'No national dates for this year yet'}</p></div>
                  <span className="text-sm text-muted">Admissions {y.admissionsOpen ? 'open' : 'closed'}</span>
                  <Toggle on={y.admissionsOpen} label={`Admissions for ${y.year}`} onChange={(open) => void client.run('setYearAdmissions', { id: y.id, open })} />
                </li>
              )
            })}</ul>
          ) : <Empty>No school year yet.</Empty>}
          {yearChoices.length > 0 && (
            <div className="flex gap-3">
              <select aria-label="Year to add" className="field w-auto" value={newYear} onChange={(e) => setNewYear(Number(e.target.value))}>{yearChoices.map((y) => <option key={y} value={y}>{y}</option>)}</select>
              <Button kind="secondary" onClick={() => void client.run('createYear', { schoolId, year: newYear })}>Add year</Button>
            </div>
          )}
        </Section>

        <Section title="2. Grades" note="Turn a grade off to stop new applications for it.">
          {s.grades.length ? (
            <ul className="flex flex-wrap gap-2">{s.grades.map((g) => (
              <li key={g.id} className="flex items-center gap-2 rounded-full border border-line py-1 pr-1 pl-3">
                <span className="font-semibold">Grade {g.grade}</span>
                <Toggle on={g.admissionsOpen} label={`Admissions for Grade ${g.grade}`} onChange={(open) => void client.run('setGradeAdmissions', { id: g.id, open })} />
              </li>
            ))}</ul>
          ) : <Empty>No grades yet.</Empty>}
          {levelChoices.length > 0 && (
            <div className="flex gap-3">
              <select aria-label="Grade to add" className="field w-auto" value={newLevel} onChange={(e) => setNewLevel(Number(e.target.value))}>{levelChoices.map((l) => <option key={l} value={l}>Grade {gradeName(l)}</option>)}</select>
              <Button kind="secondary" onClick={() => void client.run('addGrade', { schoolId, level: newLevel })}>Add grade</Button>
            </div>
          )}
        </Section>

        <Section title="3. Subjects">
          {s.subjects.length ? <ul className="flex flex-wrap gap-2">{s.subjects.map((x) => <li key={x.id}><Badge>{x.name}</Badge></li>)}</ul> : <Empty>No subjects yet.</Empty>}
          <form className="flex gap-3" onSubmit={async (e) => { e.preventDefault(); if (subject.trim() && (await client.run('addSubject', { schoolId, name: subject })) !== false) setSubject('') }}>
            <input aria-label="Subject name" placeholder="Mathematics" className="field" value={subject} onChange={(e) => setSubject(e.target.value)} />
            <Button kind="secondary" type="submit" disabled={!subject.trim()}>Add subject</Button>
          </form>
        </Section>

        <Section title="4. Staff" note="Each person creates their own account first, then you add them by email.">
          {s.staff.length ? (
            <ul className="divide-y divide-line">{s.staff.map((m) => (
              <li key={m.userId + m.role} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1"><p className="font-semibold">{m.name}</p><p className="truncate text-sm text-muted">{m.email}</p></div>
                <Badge>{staffRoleLabels[m.role]}</Badge>
                <RemoveButton label={`Remove ${m.name} as ${staffRoleLabels[m.role]}`} onClick={() => { if (window.confirm(`Remove ${m.name} as ${staffRoleLabels[m.role].toLowerCase()}?`)) void client.run('removeStaff', { schoolId, userId: m.userId, role: m.role }) }} />
              </li>
            ))}</ul>
          ) : <Empty>No staff yet.</Empty>}
          <form className="flex flex-wrap gap-3" onSubmit={async (e) => { e.preventDefault(); if ((await client.run('addStaff', { schoolId, ...staff })) !== false) setStaff({ ...staff, email: '' }) }}>
            <input type="email" aria-label="Staff email" placeholder="teacher@school.co.za" className="field min-w-56 flex-1" value={staff.email} onChange={(e) => setStaff({ ...staff, email: e.target.value })} />
            <select aria-label="Role" className="field w-auto" value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value as StaffRole })}>{Object.entries(staffRoleLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <Button kind="secondary" type="submit" disabled={!staff.email.trim()}>Add</Button>
          </form>
        </Section>

        <Section title="5. Classes" note="Approving an application places the learner in one of these.">
          {s.classes.length ? (
            <ul className="divide-y divide-line">{s.classes.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-32 flex-1"><p className="font-semibold">{c.name}</p><p className="text-sm text-muted">Grade {c.grade}, {c.year}. {c.enrolled} of {c.capacity} places taken</p></div>
                <select aria-label={`Class teacher for ${c.name}`} className="field w-auto" value={c.classTeacherId ?? ''} onChange={(e) => void client.run('setClassTeacher', { id: c.id, teacherId: e.target.value || null })}>
                  <option value="">No class teacher</option>{teachers.map((t) => <option key={t.userId} value={t.userId}>{t.name}</option>)}
                </select>
              </li>
            ))}</ul>
          ) : <Empty>No classes yet.</Empty>}
          <form noValidate className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void addClass() }}>
            <Field label="Class name" error={clsErrors.name}>{(p) => <input {...p} className="field" placeholder="5-B" value={cls.name} onChange={(e) => setCls({ ...cls, name: e.target.value })} />}</Field>
            <Field label="Places" error={clsErrors.capacity}>{(p) => <input {...p} type="number" className="field" value={cls.capacity} onChange={(e) => setCls({ ...cls, capacity: e.target.value })} />}</Field>
            <Field label="Year">{(p) => <select {...p} className="field" value={cls.yearId || s.years.at(-1)?.id || ''} onChange={(e) => setCls({ ...cls, yearId: e.target.value })}>{s.years.map((y) => <option key={y.id} value={y.id}>{y.year}</option>)}</select>}</Field>
            <Field label="Grade">{(p) => <select {...p} className="field" value={cls.gradeId || s.grades[0]?.id || ''} onChange={(e) => setCls({ ...cls, gradeId: e.target.value })}>{s.grades.map((g) => <option key={g.id} value={g.id}>Grade {g.grade}</option>)}</select>}</Field>
            <Field label="Class teacher (optional)">{(p) => <select {...p} className="field" value={cls.classTeacherId} onChange={(e) => setCls({ ...cls, classTeacherId: e.target.value })}><option value="">None yet</option>{teachers.map((t) => <option key={t.userId} value={t.userId}>{t.name}</option>)}</select>}</Field>
            <div className="flex items-end"><Button kind="secondary" type="submit" className="w-full">Add class</Button></div>
          </form>
        </Section>

        <Section title="6. Who teaches what" note="A teacher sees the learners, register, marks and homework for these classes and subjects.">
          {s.assignments.length ? (
            <ul className="divide-y divide-line">{s.assignments.map((a) => (
              <li key={a.teacherId + a.classId + a.subjectId} className="flex items-center gap-3 py-3">
                <p className="flex-1"><strong>{nameOf(a.teacherId) ?? 'Former staff'}</strong> teaches {a.subject} to {s.classes.find((c) => c.id === a.classId)?.name}</p>
                <RemoveButton label="Remove" onClick={() => void client.run('unassignTeacher', { teacherId: a.teacherId, classId: a.classId, subjectId: a.subjectId })} />
              </li>
            ))}</ul>
          ) : <Empty>No teaching assignments yet.</Empty>}
          {teachers.length && s.classes.length && s.subjects.length ? (
            <form className="flex flex-wrap gap-3" onSubmit={async (e) => {
              e.preventDefault()
              const v = { teacherId: teach.teacherId || teachers[0]!.userId, classId: teach.classId || s.classes[0]!.id, subjectId: teach.subjectId || s.subjects[0]!.id }
              await client.run('assignTeacher', { schoolId, ...v })
            }}>
              <select aria-label="Teacher" className="field w-auto" value={teach.teacherId} onChange={(e) => setTeach({ ...teach, teacherId: e.target.value })}>{teachers.map((t) => <option key={t.userId} value={t.userId}>{t.name}</option>)}</select>
              <select aria-label="Subject" className="field w-auto" value={teach.subjectId} onChange={(e) => setTeach({ ...teach, subjectId: e.target.value })}>{s.subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <select aria-label="Class" className="field w-auto" value={teach.classId} onChange={(e) => setTeach({ ...teach, classId: e.target.value })}>{s.classes.map((c) => <option key={c.id} value={c.id}>{c.name}, {c.year}</option>)}</select>
              <Button kind="secondary" type="submit">Assign</Button>
            </form>
          ) : <p className="text-sm text-muted">Add a teacher, a class and a subject first.</p>}
        </Section>
      </div>
    </>
  )
}
