import { describe, expect, it } from 'vitest'
import { actionSchemas, addDays, applicationSchema, availablePortals, contrast, countSchoolDays, dayType, emptyState, localDate, markProblems, monthGrid, palettes, percent, publishedChanges, schoolAccents, schoolYears, signUpSchema, subjectResults, termMark, TODAY, yearProgress, type AppState, type Learner } from './index'

describe('school calendar', () => {
  it.each([2027, 2028])('%i matches the school-day counts printed in the gazette', (y) => {
    for (const t of schoolYears[y]!.terms) expect(countSchoolDays(t.start, t.end), `term ${t.number}`).toBe(t.schoolDays)
  })
  it('classifies days the way the gazette colours them', () => {
    const cases = { '2027-01-08': 'closed', '2027-01-11': 'admin', '2027-01-13': 'school', '2027-03-21': 'public', '2027-03-23': 'break', '2027-04-26': 'special', '2027-05-01': 'public', '2027-05-08': 'weekend', '2027-09-23': 'break', '2027-10-05': 'school', '2027-12-09': 'admin', '2027-12-13': 'closed', '2028-06-15': 'break' }
    for (const [d, type] of Object.entries(cases)) expect(dayType(d), d).toBe(type)
  })
  it('lays months out from Sunday', () => {
    const feb = monthGrid(2027, 1)
    expect(feb[0]).toEqual([null, '2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-06'])
    expect(feb.flat().filter(Boolean)).toHaveLength(28)
    expect(monthGrid(2028, 1).flat().filter(Boolean)).toHaveLength(29)
  })
  it('counts progress through the year', () => {
    const p = yearProgress('2027-02-16')!
    expect([p.total, p.done, p.term?.number]).toEqual([197, 25, 1])
    expect(yearProgress('2030-01-01')).toBeNull()
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
  })
})

describe('marks', () => {
  it('weights the spec example correctly', () => {
    const row = (a: number, b: number, c: number) => percent(termMark([{ obtained: a, maximum: 100, weight: 25 }, { obtained: b, maximum: 50, weight: 25 }, { obtained: c, maximum: 100, weight: 50 }]))
    expect([row(78, 42, 81), row(65, 38, 74), row(89, 45, 92), row(71, 40, 105)]).toEqual(['81.0%', '72.3%', '90.8%', '–'])
  })
})

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const SCHOOL = uuid(1), CLASS = uuid(2), TERM = uuid(3), MATHS = uuid(4)
const thandi: Learner = { id: uuid(10), firstName: 'Thandi', surname: 'M', schoolId: SCHOOL, schoolName: 'A', grade: '5', classId: CLASS, hasLogin: false, attendance: null, history: [] }
const johan: Learner = { ...thandi, id: uuid(11), firstName: 'Johan' }
const assessment = (n: number, name: string, maximum: number, weight: number) => ({ id: uuid(n), classId: CLASS, subjectId: MATHS, subject: 'Mathematics', termId: TERM, name, maximum, weight, date: '2027-02-01' })
const state = (patch: Partial<AppState>): AppState => ({
  ...emptyState('2027-02-16'), learners: [thandi, johan], currentTerms: { [SCHOOL]: TERM },
  assessments: [assessment(20, 'Test', 100, 25), assessment(21, 'Assignment', 50, 25), assessment(22, 'Exam', 100, 50)], ...patch,
})

describe('admissions', () => {
  const input = { schoolId: SCHOOL, academicYearId: uuid(5), gradeId: uuid(6), firstName: 'Sizwe', surname: 'Mokoena', dateOfBirth: '2022-01-05', type: 'new', documents: [], consent: true }
  it('needs consent, a real date and a chosen school', () => {
    expect(applicationSchema.safeParse(input).success).toBe(true)
    expect(applicationSchema.safeParse({ ...input, consent: false }).success).toBe(false)
    expect(applicationSchema.safeParse({ ...input, dateOfBirth: '2022-02-30' }).success).toBe(false)
    expect(applicationSchema.safeParse({ ...input, schoolId: '' }).success).toBe(false)
  })
  it('needs a reason only through the database, but refuses empty rejections early', () => {
    expect(actionSchemas.rejectSchool.safeParse({ id: SCHOOL, reason: '  ' }).success).toBe(false)
  })
})

describe('accounts', () => {
  it('asks for a long enough password and lower-cases the email', () => {
    expect(signUpSchema.safeParse({ firstName: 'N', surname: 'M', email: 'n@x.co.za', password: 'short', accountType: 'parent' }).success).toBe(false)
    expect(signUpSchema.parse({ firstName: 'N', surname: 'M', email: ' N@X.co.za ', password: 'long enough pw', accountType: 'parent' }).email).toBe('n@x.co.za')
  })
  it('opens a portal for each role, per school', () => {
    const portals = availablePortals({ id: '1', email: 'a@b.co', firstName: 'A', surname: 'B', name: 'A B', isParent: true, isPlatformAdmin: false, schoolApplications: [],
      memberships: [{ schoolId: 's1', schoolName: 'One', role: 'teacher' }, { schoolId: 's2', schoolName: 'Two', role: 'teacher' }, { schoolId: 's1', schoolName: 'One', role: 'parent' }] })
    expect(portals).toEqual([{ role: 'parent' }, { role: 'teacher', schoolId: 's1' }, { role: 'teacher', schoolId: 's2' }])
  })
})

describe('publishing marks', () => {
  const ids = [uuid(20), uuid(21), uuid(22)]
  it('finds invalid marks and published marks that would change', () => {
    const s = state({
      draft: { [uuid(20)]: { [thandi.id]: 80, [johan.id]: 65 }, [uuid(21)]: { [thandi.id]: 55 } },
      published: { [uuid(20)]: { [thandi.id]: 78, [johan.id]: 65 } },
    })
    expect(markProblems(s, ids).map((p) => [p.learner.firstName, p.error])).toEqual([['Thandi', 'Max 50']])
    expect(publishedChanges(s, ids)).toEqual([{ assessmentId: uuid(20), learnerId: thandi.id, from: 78, to: 80 }])
  })
  it('weights published marks into the term mark, ignoring other terms', () => {
    const s = state({ published: { [uuid(20)]: { [thandi.id]: 78 }, [uuid(21)]: { [thandi.id]: 42 }, [uuid(22)]: { [thandi.id]: 81 }, [uuid(23)]: { [thandi.id]: 10 } } })
    s.assessments.push({ ...assessment(23, 'Old', 100, 100), termId: uuid(99) })
    const maths = subjectResults(s, thandi)
    expect(maths.map((r) => [r.subject, r.items.length, percent(r.mark)])).toEqual([['Mathematics', 3, '81.0%']])
    expect(subjectResults(s, johan)).toEqual([])
  })
})

describe('colour scheme', () => {
  it.each(['dark', 'light'] as const)('%s text meets WCAG AA', (mode) => {
    const p = palettes[mode]
    const pairs: [string, string][] = [
      ...[p.bg, p.surface, p.raised].flatMap((b) => [[p.text, b], [p.muted, b], [p.emberText, b], [p.jacarandaText, b]] as [string, string][]),
      [p.onEmber, p.ember], [p.emberText, p.emberSoft], [p.jacarandaText, p.jacarandaSoft], [p.good, p.goodSoft], [p.warn, p.warnSoft], [p.bad, p.badSoft], [p.bad, p.surface], [p.good, p.surface],
    ]
    for (const [a, b] of pairs) expect(contrast(a, b), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5)
    for (const c of [p.control, p.ember, p.jacaranda]) expect(contrast(c, p.surface), c).toBeGreaterThanOrEqual(3)
  })
  it('keeps white readable on every school accent', () => {
    for (const a of schoolAccents) expect(contrast('#FFFFFF', a), a).toBeGreaterThanOrEqual(4.5)
  })
})

describe('today', () => {
  it('is the real local date', () => {
    expect(TODAY).toBe(localDate())
    expect(localDate(new Date(2026, 11, 12, 23, 59))).toBe('2026-12-12')
  })
  it('counts towards next year before it starts', () => {
    const p = yearProgress('2026-12-12')!
    expect([p.year.year, p.done, p.term, p.nextTerm?.start, p.marker]).toEqual([2027, 0, undefined, '2027-01-13', '2027-01-01'])
    expect(yearProgress('2027-01-13')!.done).toBe(1)
    expect(yearProgress('2027-01-14')!.done).toBe(2)
  })
})
