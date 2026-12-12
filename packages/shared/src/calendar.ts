/**
 * South African public school calendars.
 * 2027: final. Government Gazette 52178, Notice 5902, 25 February 2025.
 * 2028: PROPOSED. Government Gazette 53626, Notice 6792, 4 November 2025 (call for comments).
 * Dates are ISO strings (YYYY-MM-DD) and all maths is in UTC, so no time zone can shift a day.
 */
export type ISODate = string

export interface Term { number: 1 | 2 | 3 | 4; start: ISODate; end: ISODate; staffStart?: ISODate; staffEnd?: ISODate; schoolDays: number }
export interface Holiday { date: ISODate; name: string; kind: 'public' | 'special' }
export interface SchoolYear { year: number; status: 'final' | 'proposed'; source: string; terms: [Term, Term, Term, Term]; holidays: Holiday[] }
export type DayType = 'school' | 'weekend' | 'public' | 'special' | 'admin' | 'break' | 'closed'

const pub = (date: ISODate, name: string): Holiday => ({ date, name, kind: 'public' })

export const schoolYears: Record<number, SchoolYear> = {
  2027: {
    year: 2027, status: 'final', source: 'Government Gazette 52178, Notice 5902, 25 February 2025',
    terms: [
      { number: 1, start: '2027-01-13', end: '2027-03-19', staffStart: '2027-01-11', schoolDays: 48 },
      { number: 2, start: '2027-04-06', end: '2027-06-25', schoolDays: 56 },
      { number: 3, start: '2027-07-20', end: '2027-09-22', schoolDays: 46 },
      { number: 4, start: '2027-10-05', end: '2027-12-08', staffEnd: '2027-12-10', schoolDays: 47 },
    ],
    holidays: [
      pub('2027-01-01', "New Year's Day"), pub('2027-03-21', 'Human Rights Day'), pub('2027-03-22', 'Public holiday'),
      pub('2027-03-26', 'Good Friday'), pub('2027-03-29', 'Family Day'),
      { date: '2027-04-26', name: 'Special school holiday', kind: 'special' },
      pub('2027-04-27', 'Freedom Day'), pub('2027-05-01', "Workers' Day"), pub('2027-06-16', 'Youth Day'),
      pub('2027-08-09', "National Women's Day"), pub('2027-09-24', 'Heritage Day'), pub('2027-12-16', 'Day of Reconciliation'),
      pub('2027-12-25', 'Christmas Day'), pub('2027-12-26', 'Day of Goodwill'), pub('2027-12-27', 'Public holiday'),
    ],
  },
  2028: {
    year: 2028, status: 'proposed', source: 'Government Gazette 53626, Notice 6792, 4 November 2025',
    terms: [
      { number: 1, start: '2028-01-12', end: '2028-03-17', staffStart: '2028-01-10', schoolDays: 48 },
      { number: 2, start: '2028-03-28', end: '2028-06-14', schoolDays: 52 },
      { number: 3, start: '2028-07-11', end: '2028-09-22', schoolDays: 53 },
      { number: 4, start: '2028-10-03', end: '2028-12-06', staffEnd: '2028-12-08', schoolDays: 47 },
    ],
    holidays: [
      pub('2028-01-01', "New Year's Day"), pub('2028-03-21', 'Human Rights Day'), pub('2028-04-14', 'Good Friday'),
      pub('2028-04-16', 'Easter Sunday'), pub('2028-04-17', 'Family Day'), pub('2028-04-27', 'Freedom Day'),
      { date: '2028-04-28', name: 'Special school holiday', kind: 'special' },
      pub('2028-05-01', "Workers' Day"), pub('2028-06-16', 'Youth Day'), pub('2028-08-09', "National Women's Day"),
      pub('2028-09-24', 'Heritage Day'), pub('2028-09-25', 'Public holiday'), pub('2028-12-16', 'Day of Reconciliation'),
      pub('2028-12-25', 'Christmas Day'), pub('2028-12-26', 'Day of Goodwill'),
    ],
  },
}

export const dayTypeLabels: Record<DayType, string> = {
  school: 'School day', weekend: 'Weekend', public: 'Public holiday', special: 'Special school holiday',
  admin: 'Staff only', break: 'School holiday', closed: 'School closed',
}
export const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const DAY = 86_400_000
const toUTC = (d: ISODate) => Date.parse(d + 'T00:00:00Z')
export const addDays = (d: ISODate, n: number): ISODate => new Date(toUTC(d) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (a: ISODate, b: ISODate) => Math.round((toUTC(b) - toUTC(a)) / DAY)
export const weekday = (d: ISODate) => new Date(toUTC(d)).getUTCDay()
export const isoDate = (y: number, m0: number, d: number): ISODate => new Date(Date.UTC(y, m0, d)).toISOString().slice(0, 10)
/** A moment's date on the device's own calendar (not UTC). */
export const localDate = (now = new Date()): ISODate => isoDate(now.getFullYear(), now.getMonth(), now.getDate())
export const isValidDate =(d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(toUTC(d)) && addDays(d, 0) === d

/** "Tue 16 Feb", or "Tuesday 16 February 2027" when long. */
export function formatDate(d: ISODate, long = false) {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number]
  const w = weekdayNames[weekday(d)]!, mo = monthNames[m - 1]!
  return long ? `${w} ${day} ${mo} ${y}` : `${w.slice(0, 3)} ${day} ${mo.slice(0, 3)}`
}

export const holidayOn = (d: ISODate) => schoolYears[Number(d.slice(0, 4))]?.holidays.find((h) => h.date === d)
export const termOn = (d: ISODate) => schoolYears[Number(d.slice(0, 4))]?.terms.find((t) => d >= t.start && d <= t.end)

export function dayType(d: ISODate): DayType {
  const year = schoolYears[Number(d.slice(0, 4))]
  const holiday = holidayOn(d)
  if (holiday) return holiday.kind
  const w = weekday(d)
  if (w === 0 || w === 6) return 'weekend'
  if (!year) return 'closed'
  if (termOn(d)) return 'school'
  const [t1, , , t4] = year.terms
  if ((t1.staffStart && d >= t1.staffStart && d < t1.start) || (t4.staffEnd && d > t4.end && d <= t4.staffEnd)) return 'admin'
  return d < t1.start || d > t4.end ? 'closed' : 'break'
}

export function countSchoolDays(from: ISODate, to: ISODate) {
  let n = 0
  for (let d = from; d <= to; d = addDays(d, 1)) if (dayType(d) === 'school') n++
  return n
}

/** Weeks (Sunday first, like the gazette) covering a month; null pads days outside it. */
export function monthGrid(year: number, month0: number): (ISODate | null)[][] {
  const count = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate()
  const cells: (ISODate | null)[] = Array(weekday(isoDate(year, month0, 1))).fill(null)
  for (let d = 1; d <= count; d++) cells.push(isoDate(year, month0, d))
  while (cells.length % 7) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
}

/** The calendar year to show for a date: its own, or the next one we have dates for (e.g. December before it). */
export function calendarYearFor(d: ISODate): number | undefined {
  const y = Number(d.slice(0, 4))
  return schoolYears[y] ? y : schoolYears[y + 1] ? y + 1 : undefined
}

/** Where a date sits in its school year: what the year ring and the dashboards show. */
export function yearProgress(today: ISODate) {
  const y = calendarYearFor(today)
  const year = y === undefined ? undefined : schoolYears[y]
  if (!year) return null
  const total = year.terms.reduce((n, t) => n + t.schoolDays, 0)
  const term = termOn(today)
  const nextTerm = year.terms.find((t) => t.start > today)
  return {
    year, total, term, nextTerm,
    /** Where the ring's today marker sits: 1 January while the year has not begun. */
    marker: today < isoDate(year.year, 0, 1) ? isoDate(year.year, 0, 1) : today,
    done: countSchoolDays(year.terms[0].start, today),
    daysLeftInTerm: term ? countSchoolDays(today, term.end) : 0,
  }
}

/** Arcs for the year ring, as fractions of the calendar year (0 = 1 January). */
export function yearArcs(year: SchoolYear) {
  const start = isoDate(year.year, 0, 1)
  const length = daysBetween(start, isoDate(year.year + 1, 0, 1))
  const at = (d: ISODate) => daysBetween(start, d) / length
  return { at, terms: year.terms.map((t) => ({ number: t.number, from: at(t.start), to: at(addDays(t.end, 1)) })) }
}

export interface UpcomingItem { date: ISODate; title: string; kind: 'public' | 'special' | 'term' | 'event'; detail?: string }

/** Holidays and term boundaries in date order, ready to merge with a school's own events. */
export function nationalDates(year: number): UpcomingItem[] {
  const y = schoolYears[year]
  if (!y) return []
  return [
    ...y.holidays.map((h) => ({ date: h.date, title: h.name, kind: h.kind })),
    ...y.terms.flatMap((t) => [
      { date: t.start, title: `Term ${t.number} starts`, kind: 'term' as const },
      { date: t.end, title: `Term ${t.number} ends`, kind: 'term' as const },
    ]),
  ].sort((a, b) => a.date.localeCompare(b.date))
}
