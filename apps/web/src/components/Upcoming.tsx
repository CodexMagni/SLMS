import { formatDate, relativeDay, type UpcomingItem } from '@slms/shared'

const dot = { public: 'bg-ember', special: 'bg-ember', term: 'bg-jacaranda', event: 'bg-good' }

export function Upcoming({ items }: { items: UpcomingItem[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={i.date + i.title} className="flex gap-3 py-3">
          <span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${dot[i.kind]}`} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{i.title}</p>
            <p className="text-sm text-muted">{formatDate(i.date)}{i.detail && `. ${i.detail}`}</p>
          </div>
          <span className="text-sm whitespace-nowrap text-muted">{relativeDay(i.date)}</span>
        </li>
      ))}
    </ul>
  )
}
