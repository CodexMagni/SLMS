import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, LogOut } from 'lucide-react'
import { availablePortals, fieldErrors, roleLabels, signInSchema, signUpSchema, type MySchoolApplication, type Session } from '@slms/shared'
import { Logo } from '../components/Logo'
import { Badge, Button, buttonClass, Field, Segmented } from '../components/ui'
import { YearRing } from '../components/YearRing'
import { client, useClient } from '../store'

const portalText: Record<Session['role'], string> = {
  parent: 'Follow your children and apply for a place', learner: 'See your marks, homework and calendar',
  teacher: 'Take the register and enter marks', admin: 'Admissions, learners, calendar and setup', platform: 'Approve and manage schools',
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="relative flex flex-col justify-between gap-10 overflow-hidden p-8 lg:p-14">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_20%_100%,var(--glow),transparent_65%)]" />
        <Logo className="relative" />
        <div className="relative max-w-lg">
          <YearRing className="-ml-4 w-64 lg:w-80" />
          <h1 className="mt-6 text-4xl leading-tight lg:text-5xl">Every school day, from Grade R to matric</h1>
          <p className="mt-4 text-lg text-muted">Admissions, marks, homework and the official school calendar in one place.</p>
        </div>
        <span />
      </section>
      <section className="flex flex-col justify-center border-line bg-surface p-8 lg:border-l lg:p-14">
        <div className="mx-auto w-full max-w-md">{children}</div>
      </section>
    </main>
  )
}

function AuthForm() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [form, setForm] = useState({ firstName: '', surname: '', email: '', password: '', accountType: 'parent' as 'parent' | 'staff' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(useClient().error)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })

  const submit = async () => {
    const r = mode === 'sign-in' ? signInSchema.safeParse(form) : signUpSchema.safeParse(form)
    setErrors(r.success ? {} : fieldErrors(r.error))
    if (!r.success) return
    setBusy(true); setProblem(null); client.clearError()
    try {
      if (mode === 'sign-in') await client.signIn(form)
      else await client.signUp(form)
    } catch (e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      <h2 className="text-2xl">{mode === 'sign-in' ? 'Sign in' : 'Create an account'}</h2>
      <p className="mt-1 mb-6 text-muted">{mode === 'sign-in' ? 'Use the email you signed up with.' : 'Parents apply for places. Staff ask their school to add them once the account exists.'}</p>
      <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        {mode === 'sign-up' && <>
          <Segmented label="Account type" value={form.accountType} onChange={(accountType) => set({ accountType })} options={[{ value: 'parent', label: 'Parent or guardian' }, { value: 'staff', label: 'School staff or learner' }]} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" error={errors.firstName}>{(p) => <input {...p} autoComplete="given-name" className="field" value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} />}</Field>
            <Field label="Surname" error={errors.surname}>{(p) => <input {...p} autoComplete="family-name" className="field" value={form.surname} onChange={(e) => set({ surname: e.target.value })} />}</Field>
          </div>
        </>}
        <Field label="Email" error={errors.email}>{(p) => <input {...p} type="email" autoComplete="email" className="field" value={form.email} onChange={(e) => set({ email: e.target.value })} />}</Field>
        <Field label="Password" error={errors.password} hint={mode === 'sign-up' ? 'At least 10 characters.' : undefined}>{(p) => <input {...p} type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} className="field" value={form.password} onChange={(e) => set({ password: e.target.value })} />}</Field>
        {problem && <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-bad">{problem}</p>}
        <Button type="submit" disabled={busy} className="w-full">{busy ? 'One moment…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}</Button>
      </form>
      <p className="mt-6 text-center text-muted">
        {mode === 'sign-in' ? 'New here? ' : 'Already have an account? '}
        <button type="button" className="font-semibold text-ember-text hover:underline" onClick={() => { setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in'); setErrors({}); setProblem(null) }}>
          {mode === 'sign-in' ? 'Create an account' : 'Sign in'}
        </button>
      </p>
      {mode === 'sign-in' && <p className="mt-2 text-center text-sm text-muted">Forgot your password? Ask your school to contact the SLMS team.</p>}
    </>
  )
}

const schoolStatus = (a: MySchoolApplication) =>
  a.status === 'pending' ? <Badge tone="info">Waiting for approval</Badge> : a.status === 'approved' ? <Badge tone="good">Approved</Badge> : <Badge tone="bad">Not approved</Badge>

function PortalChooser() {
  const { me } = useClient()
  const navigate = useNavigate()
  const mine = me!.schoolApplications
  const portals = availablePortals(me!)
  // Refresh who this person is, so a school approved since sign-in shows up.
  useEffect(() => { void client.reloadMe().catch(() => {}) }, [])

  const go = async (p: Session) => { await client.open(p); navigate(`/${p.role}`) }
  if (portals.length === 1 && !mine.some((a) => a.status === 'pending')) return <Navigate to={`/${portals[0]!.role}`} replace />

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div><h2 className="text-2xl">Hello, {me!.firstName || me!.email}</h2><p className="mt-1 mb-6 text-muted">{portals.length ? 'Choose where to go.' : 'Your account is ready.'}</p></div>
        <button type="button" className="nav-tool" aria-label="Sign out" title="Sign out" onClick={() => void client.signOut()}><LogOut size={18} /></button>
      </div>
      {portals.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {portals.map((p) => (
            <li key={p.role + (p.schoolId ?? '')}>
              <button type="button" onClick={() => void go(p)} className="group flex w-full items-center gap-4 py-4 text-left">
                <div className="flex-1"><p className="text-lg font-semibold group-hover:text-ember-text">{roleLabels[p.role]}</p><p className="text-muted">{me!.memberships.find((m) => m.schoolId === p.schoolId)?.schoolName ?? portalText[p.role]}</p></div>
                <ArrowRight size={20} aria-hidden className="text-muted transition group-hover:translate-x-1 group-hover:text-ember-text" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {mine.length > 0 && (
        <section className="mt-6">
          <h3 className="mb-2 font-semibold">Your school registrations</h3>
          <ul className="divide-y divide-line border-y border-line">
            {mine.map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold">{a.name}</p>{a.reason && <p className="text-sm text-muted">{a.reason}</p>}</div>{schoolStatus(a)}</li>)}
          </ul>
        </section>
      )}
      {!portals.length && (
        <div className="space-y-3 text-muted">
          <p>To work in a school, ask its administrator to add <strong className="text-text">{me!.email}</strong> as staff. Learners: ask the school to link this email to your record.</p>
          <p>Then sign out and in again.</p>
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/register-school" className={buttonClass('secondary')}>Register a school</Link>
        <Link to="/account" className={buttonClass('quiet')}>Your account</Link>
      </div>
    </>
  )
}

/** The first page: sign in, or choose a portal once signed in. */
export function Start() {
  const { status } = useClient()
  if (status === 'starting') return <main className="grid min-h-dvh place-content-center text-muted">Loading…</main>
  return <Frame>{status === 'signed-in' ? <PortalChooser /> : <AuthForm />}</Frame>
}
export const SignIn = Start
