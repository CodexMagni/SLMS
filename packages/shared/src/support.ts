import type { AppState, AttendanceStatus, Learner, SupportNote } from './types'

/** What the rules look at for one learner. Only what the signed-in person may see. */
export interface SupportSignals {
  learnerId: string
  /** The last 20 recorded days, newest first. */
  recent: AttendanceStatus[]
  /** Published marks per subject: this term, and the last term that had marks before it. */
  subjects: { subject: string; mark: number; previous?: number }[]
  /** Homework past its due date in the last two weeks, and how much of it is not ticked. */
  homeworkSet: number
  homeworkMissed: number
}
export interface SupportReason { text: string; points: number }
export type SupportLevel = 'now' | 'watch'
export interface SupportCase { learner: Learner; level: SupportLevel; points: number; reasons: SupportReason[]; notes: SupportNote[]; followUp?: SupportNote }

/** The rules, in one place so a school can see and change them. */
export const supportRules = {
  absentInARow: 3, absentShare: 0.2, minDays: 5, lateDays: 4, lowMark: 40, markDrop: 10, homeworkMissed: 3,
  /** From this many points a learner "needs support now"; below it they are one to watch. */
  now: 3,
}

/** Plain reasons a learner may need help. There is no hidden score: every point has a sentence. */
export function supportReasons(s: SupportSignals): SupportReason[] {
  const r = supportRules, out: SupportReason[] = []
  const firstPresent = s.recent.findIndex((x) => x !== 'absent')
  const streak = firstPresent === -1 ? s.recent.length : firstPresent
  const absent = s.recent.filter((x) => x === 'absent').length, late = s.recent.filter((x) => x === 'late').length
  if (streak >= r.absentInARow) out.push({ text: `Absent ${streak} recorded days in a row`, points: 3 })
  else if (s.recent.length >= r.minDays && absent / s.recent.length >= r.absentShare) out.push({ text: `Absent ${absent} of the last ${s.recent.length} recorded days`, points: 2 })
  if (late >= r.lateDays) out.push({ text: `Late ${late} of the last ${s.recent.length} recorded days`, points: 1 })
  for (const x of s.subjects) {
    const drop = x.previous === undefined ? 0 : x.previous - x.mark
    if (drop >= r.markDrop) out.push({ text: `${x.subject} fell from ${x.previous}% to ${x.mark}%`, points: 2 })
    else if (x.mark < r.lowMark) out.push({ text: `${x.subject} is at ${x.mark}%`, points: 2 })
  }
  if (s.homeworkMissed >= r.homeworkMissed) out.push({ text: `${s.homeworkMissed} of ${s.homeworkSet} recent homework tasks not ticked`, points: 1 })
  return out.sort((a, b) => b.points - a.points)
}

/** Learners to act on, most urgent first. Includes anyone with an open follow-up, even once their signals recover. */
export function supportCases(state: AppState): SupportCase[] {
  const signals = new Map(state.support.map((s) => [s.learnerId, s]))
  return state.learners.flatMap((learner): SupportCase[] => {
    const s = signals.get(learner.id), reasons = s ? supportReasons(s) : []
    const notes = state.supportNotes.filter((n) => n.learnerId === learner.id)
    const followUp = notes.filter((n) => n.followUp && !n.followedUp).sort((a, b) => a.followUp!.localeCompare(b.followUp!))[0]
    if (!reasons.length && !followUp) return []
    const points = reasons.reduce((n, x) => n + x.points, 0)
    return [{ learner, level: points >= supportRules.now ? 'now' : 'watch', points, reasons, notes, followUp }]
  }).sort((a, b) => b.points - a.points || a.learner.surname.localeCompare(b.learner.surname))
}
