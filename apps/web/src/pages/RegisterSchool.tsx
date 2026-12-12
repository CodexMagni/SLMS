import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { fieldErrors, provinces, schoolApplicationSchema, type SchoolApplicationInput } from '@slms/shared'
import { Logo } from '../components/Logo'
import { Button, buttonClass, Field, PageHeader } from '../components/ui'
import { client, useClient } from '../store'

/** A signed-in person asks the platform team to add their school. Once approved, they become its administrator. */
export function RegisterSchool() {
  const { status, me } = useClient()
  const [form, setForm] = useState<SchoolApplicationInput>({ name: '', emisNumber: '', schoolType: 'public', province: 'Gauteng', district: '', principalName: '', contactEmail: me?.email ?? '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const set = (patch: Partial<SchoolApplicationInput>) => setForm({ ...form, ...patch })

  if (status === 'starting') return null
  if (status === 'signed-out') return <Navigate to="/" replace />

  const submit = async () => {
    const r = schoolApplicationSchema.safeParse(form)
    if (!r.success) return setErrors(fieldErrors(r.error))
    setErrors({}); setProblem(null)
    try {
      await client.run('applyForSchool', r.data, { quiet: true, reload: false })
      await client.reloadMe()
      setSent(true)
    } catch (e) { setProblem((e as Error).message) }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Link to="/"><Logo /></Link>
      <div className="mt-8">
        <PageHeader title="Register a school" note="The platform team checks every school before it goes live. You become its administrator when they approve it." />
        {sent ? (
          <section className="card space-y-4 p-6">
            <h2>Sent for approval</h2>
            <p className="text-muted">You'll see the decision on your start page. Once approved, sign in to open the School administrator portal, set up the year, grades and classes, and add your staff.</p>
            <Link to="/" className={buttonClass()}>Back to the start</Link>
          </section>
        ) : (
          <form noValidate className="card space-y-5 p-6" onSubmit={(e) => { e.preventDefault(); void submit() }}>
            <Field label="School name" error={errors.name}>{(p) => <input {...p} className="field" value={form.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Type">{(p) => <select {...p} className="field" value={form.schoolType} onChange={(e) => set({ schoolType: e.target.value as SchoolApplicationInput['schoolType'] })}><option value="public">Public</option><option value="independent">Independent</option><option value="other">Other</option></select>}</Field>
              <Field label="EMIS number (optional)" error={errors.emisNumber}>{(p) => <input {...p} className="field" inputMode="numeric" value={form.emisNumber} onChange={(e) => set({ emisNumber: e.target.value })} />}</Field>
              <Field label="Province" error={errors.province}>{(p) => <select {...p} className="field" value={form.province} onChange={(e) => set({ province: e.target.value as SchoolApplicationInput['province'] })}>{provinces.map((x) => <option key={x}>{x}</option>)}</select>}</Field>
              <Field label="District (optional)">{(p) => <input {...p} className="field" value={form.district} onChange={(e) => set({ district: e.target.value })} />}</Field>
              <Field label="Principal (optional)">{(p) => <input {...p} className="field" value={form.principalName} onChange={(e) => set({ principalName: e.target.value })} />}</Field>
              <Field label="Contact email" error={errors.contactEmail}>{(p) => <input {...p} type="email" className="field" value={form.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} />}</Field>
            </div>
            {problem && <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-bad">{problem}</p>}
            <div className="flex justify-between gap-3 border-t border-line pt-5"><Link to="/" className={buttonClass('secondary')}>Cancel</Link><Button type="submit">Send for approval</Button></div>
          </form>
        )}
      </div>
    </main>
  )
}
