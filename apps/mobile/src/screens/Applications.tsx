import { useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import ArrowLeft from 'lucide-react-native/icons/arrow-left'
import Check from 'lucide-react-native/icons/check'
import { applicationSchema, fieldErrors, formatDate, isOpen, isValidDate, requiredDocuments, type ApplicationInput, type OpenGrade, type OpenSchool } from '@slms/shared'
import { Button, Card, Choice, Empty, Field, IconButton, Muted, Row, Screen, StatusBadge, Txt } from '../components/ui'
import { client, useData } from '../lib/store'
import { useColors } from '../lib/theme'

const back = () => (router.canGoBack() ? router.back() : router.replace('/parent'))
function Back() {
  const c = useColors()
  return <IconButton label="Go back" onPress={back}><ArrowLeft color={c.text} size={24} /></IconButton>
}

export function Applications() {
  const mine = useData().applications
  return (
    <Screen title="Applications">
      <Button label="Register a learner" onPress={() => router.push('/apply')} />
      {mine.length === 0 ? <Empty>No applications yet.</Empty> : null}
      {mine.map((a) => (
        <Card key={a.id} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Txt size="heading" weight="semibold">{a.firstName} {a.surname}</Txt><Muted>Grade {a.grade}, {a.year} at {a.schoolName}. {a.ap}</Muted></View><StatusBadge status={a.status} /></View>
          <Button kind="secondary" label="Open" onPress={() => router.push(`/application/${a.id}`)} />
        </Card>
      ))}
    </Screen>
  )
}

export function ApplicationDetail({ id }: { id: string }) {
  const c = useColors(), [confirming, setConfirming] = useState(false)
  const a = useData().applications.find((x) => x.id === id)
  if (!a) return <Screen edges title="Application not found" back={<Back />}><Muted>Go back and open it from your applications.</Muted></Screen>
  const decided = !isOpen(a.status)
  const steps: [string, string, boolean][] = [
    ['Application submitted', `${formatDate(a.submittedOn)}. AP and SCN issued.`, true],
    ['Documents ready', `${a.documents.length} of ${a.requiredDocuments} required documents.`, a.documents.length >= a.requiredDocuments],
    ['School review', 'The school may ask for more.', decided],
    ['Admission decision', { approved: `${a.firstName} has a place.`, rejected: 'Not admitted.', withdrawn: 'You withdrew this application.' }[a.status as string] ?? "You'll see the decision here.", decided],
  ]
  return (
    <Screen edges title={`${a.firstName} ${a.surname}`} note={`Grade ${a.grade}, ${a.year} at ${a.schoolName}`} back={<Back />}>
      <StatusBadge status={a.status} />
      {a.message ? <View style={{ backgroundColor: c.warnSoft, borderRadius: 14, padding: 14, gap: 10 }}><Txt color={c.warn}><Txt weight="bold" color={c.warn}>From the school: </Txt>{a.message}</Txt>{a.status === 'info_required' ? <Button kind="secondary" label="I've sent it: back to the school" onPress={() => void client.run('resubmitApplication', { id: a.id })} /> : null}</View> : null}
      <Card><Muted>Application number</Muted><Txt size="figure" weight="semibold">{a.ap}</Txt></Card>
      {a.scn ? <Card style={{ backgroundColor: c.jacarandaSoft, borderColor: c.jacaranda }}>
        <Txt color={c.jacarandaText}>Student number</Txt><Txt size="figure" weight="semibold">{a.scn}</Txt>
        <Txt color={c.jacarandaText}>{{ reserved: `Reserved. It becomes active if ${a.firstName} is admitted.`, active: `Active. It stays ${a.firstName}'s number for life.`, inactive: 'Inactive.', void: 'No longer in use.' }[a.scnStatus ?? 'reserved']}</Txt>
      </Card> : null}
      <Card>
        <Txt size="heading" weight="semibold">What happens next</Txt>
        {steps.map(([title, text, done], i) => (
          <Row key={title} first={i === 0}>
            <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: done ? 0 : 2, borderColor: c.line, backgroundColor: done ? c.jacarandaSoft : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{done ? <Check color={c.jacarandaText} size={18} /> : null}</View>
            <View style={{ flex: 1 }}><Txt weight="semibold">{title}</Txt><Muted size="small">{text}</Muted></View>
          </Row>
        ))}
      </Card>
      {decided ? null : confirming ? (
        <Card style={{ gap: 12 }}>
          <Txt>Withdraw {a.firstName}'s application? You can't undo this.</Txt>
          <View style={{ flexDirection: 'row', gap: 10 }}><Button grow kind="secondary" label="Keep it" onPress={() => setConfirming(false)} /><Button grow kind="danger" label="Withdraw" onPress={async () => { await client.run('withdrawApplication', { id: a.id }); setConfirming(false) }} /></View>
        </Card>
      ) : <Button kind="danger" label="Withdraw application" onPress={() => setConfirming(true)} />}
    </Screen>
  )
}

function Tick({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on} onPress={onPress} style={{ flexDirection: 'row', gap: 12, paddingVertical: 10 }}>
      <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 1, borderColor: on ? c.jacaranda : c.control, backgroundColor: on ? c.jacarandaSoft : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on ? <Check color={c.jacarandaText} size={17} /> : null}</View>
      <Txt style={{ flex: 1 }}>{label}</Txt>
    </Pressable>
  )
}

const steps = ['Learner', 'School', 'Documents', 'Review']
const stepFields = [['firstName', 'surname', 'dateOfBirth'], ['schoolId', 'academicYearId', 'gradeId'], [], ['consent']]

export function Apply() {
  const c = useColors()
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [born, setBorn] = useState({ day: '', month: '', year: '' })
  const [form, setForm] = useState<ApplicationInput>({ schoolId: '', academicYearId: '', gradeId: '', firstName: '', surname: '', dateOfBirth: '', type: 'new', documents: [], consent: false })
  const [schools, setSchools] = useState<OpenSchool[] | null>(null)
  const [openGrades, setOpenGrades] = useState<OpenGrade[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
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
  const school = schools?.find((x) => x.id === form.schoolId)
  const choice = openGrades.find((g) => g.gradeId === form.gradeId && g.academicYearId === form.academicYearId)
  const setDate = (patch: Partial<typeof born>) => {
    const next = { ...born, ...patch }, iso = `${next.year}-${next.month.padStart(2, '0')}-${next.day.padStart(2, '0')}`
    setBorn(next)
    set({ dateOfBirth: isValidDate(iso) ? iso : '' })
  }
  const next = async () => {
    const result = applicationSchema.safeParse(form), found = result.success ? {} : fieldErrors(result.error)
    const here = Object.fromEntries(Object.entries(found).filter(([k]) => stepFields[step]!.includes(k)))
    setErrors(here)
    if (Object.keys(here).length) return
    if (step < 3) return setStep(step + 1)
    if (!result.success) return
    setBusy(true); setProblem(null)
    try {
      const r = await client.run('submitApplication', result.data, { quiet: true })
      if (r) router.replace(`/application/${r.id}`)
    } catch (e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Screen edges title="Register a learner" note={`Step ${step + 1} of 4: ${steps[step]}`} back={<Back />}>
      <View style={{ flexDirection: 'row', gap: 6 }}>{steps.map((s, i) => <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? c.jacaranda : c.line }} />)}</View>
      <Card style={{ gap: 18 }}>
        {step === 0 ? <>
          <Field label="First name" value={form.firstName} onChangeText={(v) => set({ firstName: v })} error={errors.firstName} />
          <Field label="Surname" value={form.surname} onChangeText={(v) => set({ surname: v })} error={errors.surname} />
          <View style={{ gap: 6 }}>
            <Txt weight="semibold">Date of birth</Txt>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Field label="Day" keyboardType="number-pad" maxLength={2} value={born.day} onChangeText={(v) => setDate({ day: v })} /></View>
              <View style={{ flex: 1 }}><Field label="Month" keyboardType="number-pad" maxLength={2} value={born.month} onChangeText={(v) => setDate({ month: v })} /></View>
              <View style={{ flex: 1.4 }}><Field label="Year" keyboardType="number-pad" maxLength={4} value={born.year} onChangeText={(v) => setDate({ year: v })} /></View>
            </View>
            {errors.dateOfBirth ? <Txt size="small" color={c.bad}>Enter a real date, for example 14 3 2022</Txt> : null}
          </View>
        </> : null}
        {step === 1 ? <>
          {schools === null ? <Muted>Finding schools…</Muted> : !schools.length ? <Empty>No school is taking applications right now.</Empty> : (
            <View style={{ gap: 8 }}><Txt weight="semibold">School</Txt><Choice label="School" value={form.schoolId || undefined} onChange={(schoolId) => { setOpenGrades([]); set({ schoolId, academicYearId: '', gradeId: '' }) }} options={schools.map((x) => ({ value: x.id, label: x.name }))} />{errors.schoolId ? <Txt size="small" color={c.bad}>{errors.schoolId}</Txt> : null}</View>
          )}
          {form.schoolId ? (
            <View style={{ gap: 8 }}><Txt weight="semibold">Grade and year</Txt>
              {openGrades.length ? <Choice label="Grade and year" value={`${form.academicYearId}|${form.gradeId}`} onChange={(v) => { const [academicYearId, gradeId] = v.split('|'); set({ academicYearId: academicYearId!, gradeId: gradeId! }) }} options={openGrades.map((g) => ({ value: `${g.academicYearId}|${g.gradeId}`, label: `Grade ${g.grade}, ${g.year}` }))} /> : <Muted>No grades open at this school.</Muted>}
            </View>
          ) : null}
          <View style={{ gap: 8 }}><Txt weight="semibold">Type of application</Txt><Choice label="Type" value={form.type} onChange={(type) => set({ type })} options={[{ value: 'new', label: 'New admission' }, { value: 'transfer', label: 'Transfer' }]} /></View>
        </> : null}
        {step === 2 ? <View>
          <Txt weight="semibold">Which documents do you have ready?</Txt>
          <Muted style={{ marginBottom: 6 }}>The school will ask for these. You can update this list later on the web.</Muted>
          {requiredDocuments.map((d) => <Tick key={d} label={d} on={form.documents.includes(d)} onPress={() => set({ documents: form.documents.includes(d) ? form.documents.filter((x) => x !== d) : [...form.documents, d] })} />)}
        </View> : null}
        {step === 3 ? <>
          {[['Learner', `${form.firstName} ${form.surname}`], ['Date of birth', formatDate(form.dateOfBirth, true)], ['School', `${school?.name ?? ''}${choice ? `, Grade ${choice.grade}, ${choice.year}` : ''}`], ['Documents', `${form.documents.length} of ${requiredDocuments.length} ready`]].map(([k, v]) => <View key={k}><Muted size="small">{k}</Muted><Txt weight="semibold">{v}</Txt></View>)}
          <Tick on={form.consent} onPress={() => set({ consent: !form.consent })} label="I am this child's parent or guardian, and I consent to the school using these details to process the application." />
          {errors.consent ? <Txt size="small" color={c.bad}>{errors.consent}</Txt> : null}
        </> : null}
        {problem ? <Txt color={c.bad}>{problem}</Txt> : null}
      </Card>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button grow kind="secondary" label={step ? 'Back' : 'Cancel'} onPress={() => { setErrors({}); if (step) setStep(step - 1); else back() }} />
        <Button grow label={step < 3 ? 'Continue' : busy ? 'Submitting…' : 'Submit'} disabled={busy || (step === 1 && !openGrades.length)} onPress={() => void next()} />
      </View>
    </Screen>
  )
}
