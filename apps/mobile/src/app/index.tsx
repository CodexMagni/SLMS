import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Redirect, router } from 'expo-router'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import { availablePortals, fieldErrors, roleLabels, signInSchema, signUpSchema, type Session } from '@slms/shared'
import { Button, Card, Choice, Field, Muted, Row, Screen, Txt } from '../components/ui'
import { YearRing } from '../components/YearRing'
import { client, useClient } from '../lib/store'
import { useColors } from '../lib/theme'

/** Portals the phone app has. School administrators and the platform team use the web system. */
const onPhone: Session['role'][] = ['parent', 'learner', 'teacher']

function AuthForm() {
  const c = useColors()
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
    try { if (mode === 'sign-in') await client.signIn(form); else await client.signUp(form) } catch (e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Card style={{ gap: 16 }}>
      <Txt size="heading" weight="semibold">{mode === 'sign-in' ? 'Sign in' : 'Create an account'}</Txt>
      {mode === 'sign-up' ? <>
        <Choice label="Account type" value={form.accountType} onChange={(accountType) => set({ accountType })} options={[{ value: 'parent', label: 'Parent' }, { value: 'staff', label: 'Staff or learner' }]} />
        <Field label="First name" autoComplete="given-name" value={form.firstName} onChangeText={(firstName) => set({ firstName })} error={errors.firstName} />
        <Field label="Surname" autoComplete="family-name" value={form.surname} onChangeText={(surname) => set({ surname })} error={errors.surname} />
      </> : null}
      <Field label="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={form.email} onChangeText={(email) => set({ email })} error={errors.email} />
      <Field label="Password" secureTextEntry autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} value={form.password} onChangeText={(password) => set({ password })} error={errors.password} hint={mode === 'sign-up' ? 'At least 10 characters.' : undefined} />
      {problem ? <Txt color={c.bad}>{problem}</Txt> : null}
      <Button label={busy ? 'One moment…' : mode === 'sign-in' ? 'Sign in' : 'Create account'} disabled={busy} onPress={() => void submit()} />
      <Button kind="secondary" label={mode === 'sign-in' ? 'New here? Create an account' : 'I have an account'} onPress={() => { setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in'); setErrors({}); setProblem(null) }} />
    </Card>
  )
}

function Chooser() {
  const c = useColors(), { me } = useClient()
  const all = availablePortals(me!)
  const portals = all.filter((p) => onPhone.includes(p.role))
  if (portals.length === 1) return <Redirect href={`/${portals[0]!.role}`} />
  const go = async (p: Session) => { await client.open(p); router.replace(`/${p.role}`) }
  return (
    <Card>
      <Txt size="heading" weight="semibold">Hello, {me!.firstName || me!.email}</Txt>
      {portals.length ? portals.map((p, i) => (
        <Pressable key={p.role + (p.schoolId ?? '')} accessibilityRole="button" onPress={() => void go(p)}>
          <Row first={i === 0}>
            <View style={{ flex: 1 }}><Txt weight="semibold">{roleLabels[p.role]}</Txt><Muted size="small">{me!.memberships.find((m) => m.schoolId === p.schoolId)?.schoolName ?? 'Your children and applications'}</Muted></View>
            <ChevronRight color={c.muted} size={20} />
          </Row>
        </Pressable>
      )) : (
        <Muted style={{ marginTop: 8 }}>
          {all.length ? 'Your account is for the school office or platform team. Use the SLMS web system.' : `To work in a school, ask its administrator to add ${me!.email}. Learners: ask the school to link this email to your record.`}
        </Muted>
      )}
      <View style={{ marginTop: 16 }}><Button kind="secondary" label="Sign out" onPress={() => void client.signOut()} /></View>
    </Card>
  )
}

export default function Start() {
  const c = useColors(), { status } = useClient()
  return (
    <Screen edges title="SLMS" note="Every school day, from Grade R to matric">
      <Card style={{ overflow: 'hidden', alignItems: 'center', paddingVertical: 24 }}>
        <LinearGradient colors={[c.surface, c.glow]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <YearRing size={240} />
      </Card>
      {status === 'starting' ? <Muted style={{ textAlign: 'center' }}>Loading…</Muted> : status === 'signed-in' ? <Chooser /> : <AuthForm />}
    </Screen>
  )
}
