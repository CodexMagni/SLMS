import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { changePasswordSchema, fieldErrors } from '@slms/shared'
import { Logo } from '../components/Logo'
import { Button, Field } from '../components/ui'
import { client, useClient } from '../store'

const blank = { current: '', next: '', again: '' }

export function Account() {
  const { status, me, error } = useClient()
  const [form, setForm] = useState(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  if (status === 'starting') return <main className="grid min-h-dvh place-content-center text-muted">Loading…</main>
  if (status === 'signed-out' || !me) return <Navigate to="/" replace />

  const submit = async () => {
    const r = changePasswordSchema.safeParse(form)
    const found = { ...(r.success ? {} : fieldErrors(r.error)), ...(form.next !== form.again ? { again: "The two new passwords don't match" } : {}) }
    setErrors(found); setProblem(null); setDone(false)
    if (!r.success || Object.keys(found).length) return
    setBusy(true)
    try { await client.changePassword(r.data); setForm(blank); setDone(true) } catch (e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }
  const input = (key: keyof typeof blank, label: string, autoComplete: string, hint?: string) => (
    <Field label={label} error={errors[key]} hint={hint}>{(p) => <input {...p} type="password" autoComplete={autoComplete} className="field" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}</Field>
  )

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <div className="mb-8 flex items-center justify-between"><Logo /><Link to="/" className="inline-flex items-center gap-2 font-semibold text-ember-text hover:underline"><ArrowLeft size={18} aria-hidden />Back</Link></div>
      <h1>Your account</h1>
      <p className="mt-1 mb-6 text-muted">{me.name}, {me.email}</p>
      <section className="card p-5">
        <h2 className="mb-4 text-xl">Change your password</h2>
        <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
          {input('current', 'Current password', 'current-password')}
          {input('next', 'New password', 'new-password', 'At least 10 characters.')}
          {input('again', 'New password again', 'new-password')}
          {problem && <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-bad">{problem}</p>}
          {done && <p role="status" className="rounded-xl bg-good-soft px-4 py-3 text-good">Password changed. Your other devices are signed out.</p>}
          <Button type="submit" disabled={busy}>{busy ? 'One moment…' : 'Change password'}</Button>
        </form>
      </section>
      {!me.isParent && (
        <section className="card mt-5 p-5">
          <h2 className="text-xl">Are you also a parent?</h2>
          <p className="mt-1 mb-4 text-muted">Add the parent portal to this account to apply for your own children and follow their progress.</p>
          {error && <p role="alert" className="mb-4 rounded-xl bg-bad-soft px-4 py-3 text-bad">{error}</p>}
          <Button kind="secondary" onClick={async () => { if ((await client.run('becomeParent', {}, { reload: false })) !== false) await client.reloadMe().catch(() => {}) }}>Add the parent portal</Button>
        </section>
      )}
    </main>
  )
}
