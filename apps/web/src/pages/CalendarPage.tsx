import { useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { addDays, calendarYearFor, countSchoolDays, dayType, dayTypeLabels, TODAY, eventSchema, fieldErrors, formatDate, holidayOn, isoDate, monthGrid, monthNames, schoolYears, termOn, upcomingItems, weekdayNames, type DayType, type SchoolEvent } from '@slms/shared'
import { client, useData, useSchoolId } from '../store'
import { Badge, Button, Dialog, Field, PageHeader, Segmented } from '../components/ui'
import { Upcoming } from '../components/Upcoming'

const dayStyle: Record<DayType, string> = {
  school: 'bg-raised text-text',
  weekend: 'text-muted',
  closed: 'text-muted',
  break: 'bg-jacaranda-soft text-jacaranda-text',
  public: 'bg-ember text-on-ember font-bold',
  special: 'bg-ember-soft text-ember-text font-bold',
  admin: 'border border-dashed border-control text-text',
}
const legend: DayType[] = ['school', 'break', 'public', 'special', 'admin']
const years = Object.keys(schoolYears).map(Number)

/** Today if the calendar covers it, else 1 January of the next year it does. */
const startDay = () => (calendarYearFor(TODAY) === Number(TODAY.slice(0, 4)) ? TODAY : isoDate(calendarYearFor(TODAY) ?? years[0]!, 0, 1))

export function CalendarPage({ canEdit = false }: { canEdit?: boolean }) {
  const { events } = useData()
  const [year, setYear] = useState(() => Number(startDay().slice(0, 4)))
  const [view, setView] = useState<'year' | 'month'>(() => (window.innerWidth < 768 ? 'month' : 'year'))
  const [selected, setSelected] = useState(startDay)
  const [adding, setAdding] = useState(false)
  const info = schoolYears[year]!
  const month = Number(selected.slice(5, 7)) - 1

  const select = (d: string) => {
    if (!schoolYears[Number(d.slice(0, 4))]) return
    setSelected(d)
    setYear(Number(d.slice(0, 4)))
  }
  const changeYear = (y: number) => select(y === Number(TODAY.slice(0, 4)) ? TODAY : isoDate(y, 0, 1))
  const changeMonth = (step: number) => select(isoDate(year, month + step, 1))
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = addDays(selected, step)
    select(next)
    requestAnimationFrame(() => document.getElementById(`day-${next}`)?.focus())
  }
  const day = (d: string, large = false) => {
    const type = dayType(d), dayEvents = events.filter((e) => e.date === d)
    const name = [formatDate(d, true), holidayOn(d)?.name ?? dayTypeLabels[type], ...dayEvents.map((e) => e.title)].join(', ')
    return (
      <button key={d} id={`day-${d}`} type="button" tabIndex={d === selected ? 0 : -1} aria-label={name} aria-pressed={d === selected} aria-current={d === TODAY ? 'date' : undefined}
        title={name} onClick={() => select(d)}
        className={`relative transition hover:brightness-125 ${dayStyle[type]} ${d === selected ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : ''}
          ${large ? 'flex min-h-16 flex-col items-start gap-1 rounded-xl p-2 text-left md:min-h-24' : 'grid aspect-square place-items-center rounded-md text-sm'}`}>
        <span className={d === TODAY ? 'underline decoration-ember decoration-2 underline-offset-4' : ''}>{Number(d.slice(8))}</span>
        {large && (
          <span className="hidden w-full space-y-1 text-xs leading-tight font-semibold md:block">
            {holidayOn(d) && <span className="block">{holidayOn(d)!.name}</span>}
            {dayEvents.map((e) => <span key={e.id} className="block rounded bg-good-soft px-1.5 py-1 text-good">{e.title}</span>)}
          </span>
        )}
        {dayEvents.length > 0 && <span className={`absolute size-1.5 rounded-full bg-good ${large ? 'top-2 right-2 md:hidden' : 'bottom-0.5'}`} />}
      </button>
    )
  }

  return (
    <>
      <PageHeader title="School calendar" note={`${info.terms.reduce((n, t) => n + t.schoolDays, 0)} school days in ${year}`}>
        <Segmented label="Year" value={year} onChange={changeYear} options={years.map((y) => ({ value: y, label: schoolYears[y]!.status === 'proposed' ? `${y} (proposed)` : String(y) }))} />
        <Segmented label="View" value={view} onChange={setView} options={[{ value: 'year', label: 'Year' }, { value: 'month', label: 'Month' }]} />
        {canEdit && <Button onClick={() => setAdding(true)}><Plus size={18} />Add event</Button>}
      </PageHeader>

      {info.status === 'proposed' && (
        <p className="mb-5 rounded-xl bg-warn-soft px-4 py-3 text-warn">These {year} dates come from the call for public comment. Check them against the final notice before planning around them.</p>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_20rem]">
        <section aria-label={`${year} calendar`} className="card p-5">
          <ul className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
            {legend.map((t) => <li key={t} className="flex items-center gap-2"><span aria-hidden className={`size-4 rounded ${dayStyle[t]}`} />{dayTypeLabels[t]}</li>)}
            <li className="flex items-center gap-2"><span aria-hidden className="size-2 rounded-full bg-good" />School event</li>
          </ul>
          {view === 'year' ? (
            <div onKeyDown={onKeyDown} className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {monthNames.map((name, m) => (
                <div key={name} role="group" aria-label={`${name} ${year}`}>
                  <button type="button" className="mb-2 font-semibold hover:text-ember-text" onClick={() => { select(isoDate(year, m, 1)); setView('month') }}>{name}</button>
                  <div className="nums grid grid-cols-7 gap-1">
                    {weekdayNames.map((w) => <span key={w} aria-hidden className="text-center text-xs text-muted">{w[0]}</span>)}
                    {monthGrid(year, m).flat().map((d, i) => (d ? day(d) : <span key={i} />))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div onKeyDown={onKeyDown} role="group" aria-label={`${monthNames[month]} ${year}`}>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl">{monthNames[month]} {year}</h2>
                <div className="flex gap-2">
                  <Button kind="secondary" className="w-11 px-0!" aria-label="Previous month" onClick={() => changeMonth(-1)}><ChevronLeft size={20} /></Button>
                  <Button kind="secondary" className="w-11 px-0!" aria-label="Next month" onClick={() => changeMonth(1)}><ChevronRight size={20} /></Button>
                </div>
              </div>
              <div className="nums grid grid-cols-7 gap-1.5">
                {weekdayNames.map((w) => <span key={w} className="pb-1 text-center text-sm text-muted">{w.slice(0, 3)}</span>)}
                {monthGrid(year, month).flat().map((d, i) => (d ? day(d, true) : <span key={i} />))}
              </div>
            </div>
          )}
        </section>

        <aside className="space-y-5">
          <DayPanel date={selected} events={events.filter((e) => e.date === selected)} canEdit={canEdit} />
          <section className="card p-5">
            <h2>{selected === TODAY ? 'Coming up' : `After ${formatDate(selected)}`}</h2>
            <Upcoming items={upcomingItems(events, addDays(selected, 1), 5)} />
          </section>
        </aside>
      </div>

      <section className="card mt-5 overflow-x-auto p-5">
        <h2 className="mb-3">{year} terms</h2>
        <table className="w-full min-w-xl text-left">
          <thead className="text-sm text-muted"><tr><th className="pb-2 font-medium">Term</th><th className="pb-2 font-medium">Learners start</th><th className="pb-2 font-medium">Learners finish</th><th className="pb-2 font-medium">Teachers</th><th className="pb-2 text-right font-medium">School days</th></tr></thead>
          <tbody>
            {info.terms.map((t) => (
              <tr key={t.number} className="border-t border-line">
                <th scope="row" className="py-3 font-semibold">Term {t.number}</th>
                <td>{formatDate(t.start)}</td><td>{formatDate(t.end)}</td>
                <td className="text-muted">{t.staffStart ? `From ${formatDate(t.staffStart)}` : t.staffEnd ? `Until ${formatDate(t.staffEnd)}` : 'Same dates'}</td>
                <td className="text-right">{t.schoolDays}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-muted">Public school dates. Source: {info.source}.</p>
      </section>

      {adding && <AddEvent date={selected} onClose={() => setAdding(false)} onAdded={select} />}
    </>
  )
}

function DayPanel({ date, events, canEdit }: { date: string; events: SchoolEvent[]; canEdit: boolean }) {
  const type = dayType(date), term = termOn(date), holiday = holidayOn(date)
  return (
    <section className="card p-5" aria-live="polite">
      <h2 className="text-xl">{formatDate(date, true)}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        <Badge tone={holiday ? 'ember' : type === 'break' ? 'info' : 'plain'}>{holiday?.name ?? dayTypeLabels[type]}</Badge>
        {date === TODAY && <Badge tone="ember">Today</Badge>}
      </div>
      {term && type === 'school' && <p className="mt-3 text-muted">Day {countSchoolDays(term.start, date)} of {term.schoolDays} in Term {term.number}</p>}
      {events.map((e) => (
        <div key={e.id} className="mt-4 flex items-start justify-between gap-3 border-t border-line pt-4">
          <div><p className="font-semibold">{e.title}</p><p className="text-sm text-muted">{[e.audience, e.detail].filter(Boolean).join('. ')}</p></div>
          {canEdit && <button type="button" aria-label={`Remove ${e.title}`} onClick={() => void client.run('removeEvent', { id: e.id })} className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad"><Trash2 size={18} /></button>}
        </div>
      ))}
    </section>
  )
}

function AddEvent({ date, onClose, onAdded }: { date: string; onClose: () => void; onAdded: (d: string) => void }) {
  const schoolId = useSchoolId()
  const [form, setForm] = useState({ title: '', date, audience: 'Whole school', detail: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  const noLearners = form.date && dayType(form.date) !== 'school'
  return (
    <Dialog title="Add a school event" onClose={onClose}>
      <form className="space-y-4" noValidate onSubmit={(e) => {
        e.preventDefault()
        const result = eventSchema.safeParse(form)
        if (!result.success) return setErrors(fieldErrors(result.error))
        void client.run('addEvent', { ...result.data, schoolId }).then((ok) => { if (ok !== false) { onAdded(result.data.date); onClose() } })
      }}>
        <Field label="Event" error={errors.title}>{(p) => <input {...p} autoFocus className="field" value={form.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" error={errors.date} hint={noLearners ? 'Learners are not at school on this day.' : undefined}>{(p) => <input {...p} type="date" min={`${years[0]}-01-01`} max={`${years.at(-1)}-12-31`} className="field" value={form.date} onChange={(e) => set({ date: e.target.value })} />}</Field>
          <Field label="For">{(p) => <select {...p} className="field" value={form.audience} onChange={(e) => set({ audience: e.target.value })}>{['Whole school', 'Grade R', ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`), 'Staff'].map((a) => <option key={a}>{a}</option>)}</select>}</Field>
        </div>
        <Field label="Details (optional)">{(p) => <input {...p} className="field" placeholder="Time and place" value={form.detail} onChange={(e) => set({ detail: e.target.value })} />}</Field>
        <div className="flex justify-end gap-3 pt-2"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit">Add event</Button></div>
      </form>
    </Dialog>
  )
}
