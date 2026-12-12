import { addDays, daysBetween, formatDate, nationalDates, type UpcomingItem } from './calendar'
import { TODAY } from './today'
import type { SchoolEvent } from './types'

/** National dates and school events together, soonest first. */
export function upcomingItems(events: SchoolEvent[], from = TODAY, limit = 5): UpcomingItem[] {
  const year = Number(from.slice(0, 4))
  const own = events.map((e) => ({ date: e.date, title: e.title, kind: 'event' as const, detail: [e.audience, e.detail].filter(Boolean).join('. ') }))
  return [...nationalDates(year), ...nationalDates(year + 1), ...own]
    .filter((i) => i.date >= from).sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit)
}

export function relativeDay(date: string) {
  const n = daysBetween(TODAY, date)
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 ? `In ${n} days` : 'Past'
}

export const dueLabel = (due: string) =>
  due < TODAY ? 'Overdue' : due === TODAY ? 'Due today' : due === addDays(TODAY, 1) ? 'Due tomorrow' : `Due ${formatDate(due)}`
export const isUrgent = (due: string) => due <= addDays(TODAY, 1)
