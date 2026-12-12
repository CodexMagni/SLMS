import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, Plus } from 'lucide-react'
import { applicationSchema, fieldErrors, formatDate, isOpen, requiredDocuments, TODAY, type Application, type ApplicationInput, type OpenGrade, type OpenSchool } from '@slms/shared'
import { client, useData } from '../store'
import { Button, buttonClass, Empty, Field, NumberTag, PageHeader, StatusBadge } from '../components/ui'

export function Applications() {
  const mine = useData().applications
  return (
    <>
      <PageHeader title="Applications"><Link to="/parent/applications/new" className={buttonClass()}><Plus size={18} />Register a learner</Link></PageHeader>
      {mine.length === 0 && <Empty>No applications yet. Register a learner to apply for a place.</Empty>}
      <ul className="space-y-4">
        {mine.map((a) => (
          <li key={a.id} className="card flex flex-wrap items-center gap-4 p-5">
            <div className="min-w-48 flex-1"><h2>{a.firstName} {a.surname}</h2><p className="text-muted">Grade {a.grade}, {a.year} at {a.schoolName}. Sent {formatDate(a.submittedOn)}</p></div>
            <StatusBadge status={a.status} /><NumberTag value={a.ap} />{a.scn && <NumberTag value={a.scn} status={a.scnStatus} />}
            <Link to={`/parent/applications/${a.id}`} className={buttonClass('secondary')}>Open</Link>
          </li>
        ))}
      </ul>
    </>
  )
}

function Documents({ a }: { a: Application }) {
  const [docs, setDocs] = useState(a.documents)
  const changed = docs.length !== a.documents.length || docs.some((d) => !a.documents.includes(d))
  return (
    <section className="card mt-5 p-5">
      <h2>Documents you have ready</h2>
      <p className="mb-2 text-muted">Bring these to the school, or tell them which you have. File upload is coming.</p>
      {requiredDocuments.map((d) => (
        <label key={d} className="flex items-center gap-3 border-t border-line py-3"><input type="checkbox" className="size-5 accent-(--jacaranda)" checked={docs.includes(d)} onChange={(e) => setDocs(e.target.checked ? [...docs, d] : docs.filter((x) => x !== d))} />{d}</label>
      ))}
      {changed && <div className="mt-3 flex justify-end"><Button kind="secondary" onClick={() => void client.run('setApplicationDocuments', { id: a.id, documents: docs })}>Save documents</Button></div>}
    </section>
  )
}

export function ApplicationDetail() {
  const { id } = useParams()
  const [confirming, setConfirming] = useState(false)
  const a = useData().applications.find((x) => x.id === id)
  if (!a) return <><PageHeader title="Application not found" /><Link to="/parent/applications" className={buttonClass('secondary')}>Back to applications</Link></>
  const decided = !isOpen(a.status)
  const outcome = { approved: `${a.firstName} has a place.`, rejected: 'Not admitted.', withdrawn: 'You withdrew this application.' }[a.status as string]
  const steps = [
    { title: 'Application submitted', text: `${formatDate(a.submittedOn)}. AP and SCN issued.`, done: true },
    { title: 'Documents ready', text: `${a.documents.length} of ${a.requiredDocuments} required documents.`, done: a.documents.length >= a.requiredDocuments },
    { title: 'School review', text: 'The admissions office checks the details and may ask for more.', done: decided },
    { title: 'Admission decision', text: outcome ?? "You'll see the decision here.", done: decided },
  ]
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`${a.firstName} ${a.surname}`} note={`Grade ${a.grade}, ${a.year} at ${a.schoolName}`}><StatusBadge status={a.status} /></PageHeader>
      {a.message && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-warn-soft px-4 py-3 text-warn">
          <p className="flex-1"><strong>From the school:</strong> {a.message}</p>
          {a.status === 'info_required' && <Button kind="secondary" onClick={() => void client.run('resubmitApplication', { id: a.id })}>I've sent it: back to the school</Button>}
        </div>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <section className="card p-5"><h2 className="text-muted">Application number</h2><p className="nums mt-1 text-3xl font-semibold tracking-tight">{a.ap}</p><p className="mt-2 text-muted">Use this to track the application.</p></section>
        {a.scn && (
          <section className="rounded-2xl border border-jacaranda bg-jacaranda-soft p-5">
            <h2 className="text-jacaranda-text">Student number</h2><p className="nums mt-1 text-3xl font-semibold tracking-tight">{a.scn}</p>
            <p className="mt-2 text-jacaranda-text">{{ reserved: `Reserved. It becomes active if ${a.firstName} is admitted.`, active: `Active. It stays ${a.firstName}'s number for life.`, inactive: 'Inactive.', void: "No longer in use. It won't be given to another child." }[a.scnStatus ?? 'reserved']}</p>
          </section>
        )}
      </div>
      <section className="card mt-5 p-5">
        <h2 className="mb-4">What happens next</h2>
        <ol>
          {steps.map((s, i) => (
            <li key={s.title} className="relative flex gap-4 pb-6 last:pb-0">
              {i < steps.length - 1 && <span aria-hidden className={`absolute top-8 bottom-0 left-[15px] w-0.5 ${s.done ? 'bg-jacaranda' : 'bg-line'}`} />}
              <span className={`grid size-8 shrink-0 place-items-center rounded-full ${s.done ? 'bg-jacaranda-soft text-jacaranda-text' : 'border-2 border-line'}`}>{s.done && <Check size={16} strokeWidth={3} aria-label="Done" />}</span>
              <div><p className="font-semibold">{s.title}</p><p className="text-muted">{s.text}</p></div>
            </li>
          ))}
        </ol>
      </section>
      {!decided && <Documents key={a.documents.join()} a={a} />}
      {!decided && (
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          {confirming ? <>
            <p className="flex-1">Withdraw {a.firstName}'s application? You can't undo this.</p>
            <Button kind="secondary" onClick={() => setConfirming(false)}>Keep it</Button>
            <Button kind="danger" onClick={async () => { await client.run('withdrawApplication', { id: a.id }); setConfirming(false) }}>Withdraw</Button>
          </> : <Button kind="danger" onClick={() => setConfirming(true)}>Withdraw application</Button>}
        </div>
      )}
    </div>
  )
}

const stepNames = ['Learner', 'School', 'Documents', 'Review']
const stepFields = [['firstName', 'surname', 'dateOfBirth'], ['schoolId', 'academicYearId', 'gradeId', 'type'], [], ['consent']]

export function NewApplication() {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [schools, setSchools] = useState<OpenSchool[] | null>(null)
  const [openGrades, setOpenGrades] = useState<OpenGrade[]>([])
  const [form, setForm] = useState<ApplicationInput>({ schoolId: '', academicYearId: '', gradeId: '', firstName: '', surname: '', dateOfBirth: '', type: 'new', documents: [], consent: false })
  const set = (patch: Partial<ApplicationInput>) => setForm((f) => ({ ...f, ...patch }))

  useEffect(() => { void client.run('openSchools', {}, { reload: false }).then((r) => setSchools(r || [])) }, [])
  useEffect(() => {
    if (!form.schoolId) return
    void client.run('openGrades', { schoolId: form.schoolId }, { reload: false }).then((r) => {
      const list = r || []
      setOpenGrades(list)
      set({ academicYearId: list[0]?.academicYearId ?? '', gradeId: list[0]?.gradeId ?? '' })
    })
  }, [form.schoolId])

  const school = schools?.find((s) => s.id === form.schoolId)
  const choice = openGrades.find((g) => g.gradeId === form.gradeId && g.academicYearId === form.academicYearId)
  const next = async () => {
    const result = applicationSchema.safeParse(form)
    const found = result.success ? {} : fieldErrors(result.error)
    const here = Object.fromEntries(Object.entries(found).filter(([k]) => stepFields[step]!.includes(k)))
    setErrors(here)
    if (Object.keys(here).length) return
    if (step < 3) return setStep(step + 1)
    if (!result.success) return
    setBusy(true); setProblem(null)
    try {
      const r = await client.run('submitApplication', result.data, { quiet: true })
      if (r) navigate(`/parent/applications/${r.id}`, { replace: true })
    } catch (e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }
  const summary = [['Learner', `${form.firstName} ${form.surname}`], ['Date of birth', form.dateOfBirth && formatDate(form.dateOfBirth, true)], ['School', school?.name ?? ''], ['Grade and year', choice ? `Grade ${choice.grade}, ${choice.year}` : ''], ['Type', form.type === 'new' ? 'New admission' : 'Transfer'], ['Documents', `${form.documents.length} of ${requiredDocuments.length} ready`]]
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Register a learner" note="Apply for a place. You get an application number and a student number straight away." />
      <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Steps">
        {stepNames.map((n, i) => <li key={n} aria-current={i === step ? 'step' : undefined} className={`border-t-4 pt-2 text-sm font-semibold ${i <= step ? 'border-jacaranda' : 'border-line text-muted'}`}>{n}</li>)}
      </ol>
      <form noValidate className="card space-y-5 p-6" onSubmit={(e) => { e.preventDefault(); void next() }}>
        {step === 0 && <>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="First name" error={errors.firstName}>{(p) => <input {...p} className="field" value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} />}</Field>
            <Field label="Surname" error={errors.surname}>{(p) => <input {...p} className="field" value={form.surname} onChange={(e) => set({ surname: e.target.value })} />}</Field>
          </div>
          <Field label="Date of birth" error={errors.dateOfBirth && 'Enter the date of birth'}>{(p) => <input {...p} type="date" max={TODAY} className="field" value={form.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} />}</Field>
        </>}
        {step === 1 && <>
          {schools === null ? <p className="text-muted">Finding schools…</p> : !schools.length ? <Empty>No school is taking applications right now.</Empty> : <>
            <Field label="School" error={errors.schoolId}>{(p) => <select {...p} className="field" value={form.schoolId} onChange={(e) => { setOpenGrades([]); set({ schoolId: e.target.value, academicYearId: '', gradeId: '' }) }}><option value="">Choose a school</option>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.district ? `${s.district}, ` : ''}{s.province}</option>)}</select>}</Field>
            {form.schoolId && (
              <Field label="Grade and year" error={errors.gradeId || errors.academicYearId} hint={!openGrades.length ? 'This school has no grades open for applications.' : undefined}>
                {(p) => <select {...p} className="field" value={`${form.academicYearId}|${form.gradeId}`} onChange={(e) => { const [academicYearId, gradeId] = e.target.value.split('|'); set({ academicYearId: academicYearId!, gradeId: gradeId! }) }}>{openGrades.map((g) => <option key={g.academicYearId + g.gradeId} value={`${g.academicYearId}|${g.gradeId}`}>Grade {g.grade}, starting {g.year}</option>)}</select>}
              </Field>
            )}
          </>}
          <Field label="Type of application">{(p) => <select {...p} className="field" value={form.type} onChange={(e) => set({ type: e.target.value as 'new' | 'transfer' })}><option value="new">New admission</option><option value="transfer">Transfer from another school</option></select>}</Field>
        </>}
        {step === 2 && (
          <fieldset>
            <legend className="mb-1 font-semibold">Which documents do you have ready?</legend>
            <p className="mb-4 text-muted">The school will ask for these. You can update this list later.</p>
            {requiredDocuments.map((d) => (
              <label key={d} className="flex items-center gap-3 border-t border-line py-3.5"><input type="checkbox" className="size-5 accent-(--jacaranda)" checked={form.documents.includes(d)} onChange={(e) => set({ documents: e.target.checked ? [...form.documents, d] : form.documents.filter((x) => x !== d) })} />{d}</label>
            ))}
          </fieldset>
        )}
        {step === 3 && <>
          <dl className="grid gap-4 sm:grid-cols-2">{summary.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
          <div className="border-t border-line pt-5">
            <label className="flex items-start gap-3"><input type="checkbox" aria-invalid={!!errors.consent} className="mt-0.5 size-5 shrink-0 accent-(--jacaranda)" checked={form.consent} onChange={(e) => set({ consent: e.target.checked })} />
              I am this child's parent or guardian, and I consent to the school using these details to process the application.</label>
            {errors.consent && <p role="alert" className="mt-2 text-sm text-bad">{errors.consent}</p>}
          </div>
        </>}
        {problem && <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-bad">{problem}</p>}
        <div className="flex justify-between gap-3 border-t border-line pt-5">
          {step ? <Button kind="secondary" onClick={() => { setErrors({}); setStep(step - 1) }}>Back</Button> : <Link to="/parent" className={buttonClass('secondary')}>Cancel</Link>}
          <Button type="submit" disabled={busy || (step === 1 && !openGrades.length)}>{step < 3 ? 'Continue' : busy ? 'Submitting…' : 'Submit application'}</Button>
        </div>
      </form>
    </div>
  )
}
