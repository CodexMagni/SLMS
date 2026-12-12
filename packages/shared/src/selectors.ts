import { average, markError, termMark } from './marks'
import type { AppState, ApplicationStatus, Learner, SchoolTerm } from './types'

const openStatuses: ApplicationStatus[] = ['submitted', 'under_review', 'info_required', 'waitlisted']
export const isOpen = (s: ApplicationStatus) => openStatuses.includes(s)

type MarkState = Pick<AppState, 'assessments' | 'learners' | 'draft' | 'published'>

/** Marks that can't be published as they stand. */
export function markProblems(s: MarkState, assessmentIds: string[]) {
  return assessmentIds.flatMap((id) => {
    const a = s.assessments.find((x) => x.id === id)
    if (!a) return []
    return Object.entries(s.draft[id] ?? {}).flatMap(([learnerId, v]) => {
      const error = v === null ? null : markError(v, a.maximum)
      const learner = s.learners.find((l) => l.id === learnerId)
      return error && learner ? [{ assessment: a, learner, error }] : []
    })
  })
}

/** Published marks the draft would change: these need a reason. */
export function publishedChanges(s: MarkState, assessmentIds: string[]) {
  return assessmentIds.flatMap((assessmentId) =>
    Object.entries(s.published[assessmentId] ?? {}).flatMap(([learnerId, from]) => {
      const to = s.draft[assessmentId]?.[learnerId]
      return to !== undefined && to !== null && to !== from ? [{ assessmentId, learnerId, from, to }] : []
    }))
}

/** The term marks are shown for at a learner's school. */
export const currentTerm = (s: Pick<AppState, 'terms' | 'currentTerms'>, schoolId: string | undefined): SchoolTerm | undefined =>
  schoolId ? s.terms.find((t) => t.id === s.currentTerms[schoolId]) : undefined
export const termLabel = (t: SchoolTerm | undefined) => (t ? `Term ${t.number}, ${t.year}` : 'No term yet')

/** Published results for one learner in the current term, grouped by subject. */
export function subjectResults(s: AppState, learner: Learner) {
  const termId = s.currentTerms[learner.schoolId]
  const mine = s.assessments.filter((a) => a.classId === learner.classId && a.termId === termId)
  const subjects = [...new Set(mine.map((a) => a.subject))].sort()
  return subjects.map((subject) => {
    const items = mine
      .filter((a) => a.subject === subject && s.published[a.id]?.[learner.id] !== undefined)
      .map((a) => ({ ...a, obtained: s.published[a.id]![learner.id]! }))
    return { subject, items, mark: termMark(items) }
  }).filter((r) => r.items.length)
}

export const termAverage = (s: AppState, learner: Learner) =>
  average(subjectResults(s, learner).map((r) => r.mark).filter((m): m is number => m !== null))

export const homeworkFor = (s: AppState, learner: Learner) =>
  s.homework.filter((h) => h.classId === learner.classId).sort((a, b) => a.due.localeCompare(b.due))
export const homeworkDue = (s: AppState, learner: Learner) => homeworkFor(s, learner).filter((h) => !h.doneBy.includes(learner.id))

/** Learners in one class, by surname. */
export const classRoster = (s: AppState, classId: string | undefined) =>
  s.learners.filter((l) => l.classId === classId).sort((a, b) => a.surname.localeCompare(b.surname) || a.firstName.localeCompare(b.firstName))

/** "Good morning" until noon, then afternoon and evening, by the device clock. */
export function greeting(now = new Date()) {
  const h = now.getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}
