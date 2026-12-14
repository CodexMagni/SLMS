import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { announcementSchema, fieldErrors, formatDate } from '@slms/shared'
import { client, useData, useSchoolId } from '../store'
import { Button, Dialog, Empty, Field } from './ui'

/** School news from the last 60 days. Administrators can post and remove it. */
export function Announcements({ canEdit = false }: { canEdit?: boolean }) {
  const { announcements, learners } = useData()
  const [adding, setAdding] = useState(false)
  if (!announcements.length && !canEdit) return null
  const manySchools = new Set(announcements.map((a) => a.schoolId)).size > 1
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Announcements</h2>
        {canEdit && <Button kind="secondary" onClick={() => setAdding(true)}><Plus size={18} />New announcement</Button>}
      </div>
      {announcements.length ? (
        <ul className="divide-y divide-line">
          {announcements.map((a) => (
            <li key={a.id} className="flex items-start gap-4 py-4 last:pb-0">
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{a.title}</h3>
                <p className="text-sm text-muted">{formatDate(a.date)}{manySchools && `, ${learners.find((l) => l.schoolId === a.schoolId)?.schoolName ?? ''}`}</p>
                <p className="mt-1 break-words whitespace-pre-line">{a.body}</p>
              </div>
              {canEdit && <button type="button" className="nav-tool" aria-label={`Remove ${a.title}`} title="Remove" onClick={() => { if (confirm(`Remove "${a.title}"?`)) void client.run('removeAnnouncement', { id: a.id }) }}><Trash2 size={18} /></button>}
            </li>
          ))}
        </ul>
      ) : <div className="mt-4"><Empty>Nothing posted. Families and staff see announcements on their dashboards.</Empty></div>}
      {adding && <NewAnnouncement onClose={() => setAdding(false)} />}
    </section>
  )
}

function NewAnnouncement({ onClose }: { onClose: () => void }) {
  const schoolId = useSchoolId()
  const [form, setForm] = useState({ title: '', body: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  return (
    <Dialog title="New announcement" onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        const r = announcementSchema.safeParse(form)
        setErrors(r.success ? {} : fieldErrors(r.error))
        if (!r.success) return
        setBusy(true)
        try { await client.run('addAnnouncement', { ...r.data, schoolId }, { quiet: true }); onClose() }
        catch (x) { setErrors({ body: (x as Error).message }) } finally { setBusy(false) }
      }}>
        <Field label="Title" error={errors.title}>{(p) => <input {...p} className="field" maxLength={100} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />}</Field>
        <Field label="Message" error={errors.body} hint="Every parent, learner and staff member at the school sees this.">{(p) => <textarea {...p} className="field h-32 py-3" maxLength={2000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />}</Field>
        <div className="flex justify-end gap-3"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>Post</Button></div>
      </form>
    </Dialog>
  )
}
