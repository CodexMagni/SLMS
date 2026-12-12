import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { statusLabels, statusTone, type ApplicationStatus, type ScnStatus } from '@slms/shared'

const buttonStyles = {
  primary: 'bg-ember text-on-ember hover:brightness-110 disabled:bg-raised disabled:text-muted disabled:hover:brightness-100',
  secondary: 'border border-control text-text hover:bg-raised disabled:text-muted',
  danger: 'border border-bad text-bad hover:bg-bad-soft',
  quiet: 'text-ember-text hover:bg-raised',
}
export const buttonClass = (kind: keyof typeof buttonStyles = 'primary') =>
  `inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 font-semibold whitespace-nowrap transition ${buttonStyles[kind]}`

export function Button({ kind = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: keyof typeof buttonStyles }) {
  return <button type="button" className={`${buttonClass(kind)} ${className}`} {...props} />
}

const tones = {
  info: 'bg-jacaranda-soft text-jacaranda-text', good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad', plain: 'bg-raised text-text', ember: 'bg-ember-soft text-ember-text',
}
export function Badge({ tone = 'plain', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-sm leading-none font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>
}
export const StatusBadge = ({ status }: { status: ApplicationStatus }) => <Badge tone={statusTone[status]}>{statusLabels[status]}</Badge>

export function PageHeader({ title, children, note }: { title: ReactNode; children?: ReactNode; note?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1>{title}</h1>
        {note && <p className="mt-1 text-muted">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </header>
  )
}

export const Avatar = ({ name, size = 'size-11' }: { name: string; size?: string }) => (
  <span aria-hidden className={`grid ${size} shrink-0 place-items-center rounded-full bg-jacaranda-soft font-semibold text-jacaranda-text`}>
    {name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
  </span>
)

/** AP and SCN numbers: solid when active, dashed while reserved, struck through when void. */
export function NumberTag({ value, status }: { value: string; status?: ScnStatus }) {
  const look = status === 'reserved' ? 'border-dashed border-control' : status === 'void' || status === 'inactive' ? 'border-line text-muted line-through' : 'border-line bg-raised'
  return (
    <span className={`nums inline-block rounded-lg border px-2 py-0.5 text-sm font-semibold tracking-wide whitespace-nowrap ${look}`}>
      {value}{status === 'reserved' && <span className="font-medium text-muted"> reserved</span>}
    </span>
  )
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId()
  const note = error ?? hint
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'text-bad' : 'text-muted'}`}>{note}</p>}
    </div>
  )
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      className="w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-text">
      <div className="p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id={id} className="text-xl">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-m-2 grid size-10 place-items-center rounded-full text-muted hover:bg-raised hover:text-text"><X size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Segmented<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full border border-line bg-surface p-1">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={`h-9 rounded-full px-4 font-semibold transition ${o.value === value ? 'bg-jacaranda-soft text-jacaranda-text' : 'text-muted hover:text-text'}`}>{o.label}</button>
      ))}
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-muted">{children}</p>
