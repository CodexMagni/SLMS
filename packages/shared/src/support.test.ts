import { describe, expect, it } from 'vitest'
import { supportCases, supportReasons, type SupportSignals } from './support'
import { emptyState, type AppState, type AttendanceStatus, type Learner, type SupportNote } from './types'

const days = (text: string) => [...text].map((c) => ({ p: 'present', a: 'absent', l: 'late', e: 'excused' })[c] as AttendanceStatus)
const signals = (s: Partial<SupportSignals>): SupportSignals => ({ learnerId: 'a', recent: [], subjects: [], homeworkSet: 0, homeworkMissed: 0, ...s })
const texts = (s: Partial<SupportSignals>) => supportReasons(signals(s)).map((r) => r.text)

describe('supportReasons', () => {
  it('says nothing for a learner who is doing fine, or has no records', () => {
    expect(texts({})).toEqual([])
    expect(texts({ recent: days('ppppppppap'), subjects: [{ subject: 'Maths', mark: 62, previous: 65 }], homeworkSet: 5, homeworkMissed: 2 })).toEqual([])
  })
  it('counts a run of absences from the newest day, and excused days break it', () => {
    expect(texts({ recent: days('aaapp') })).toEqual(['Absent 3 recorded days in a row'])
    expect(texts({ recent: days('aaa') })).toEqual(['Absent 3 recorded days in a row'])
    expect(texts({ recent: days('aeapppppppppp') })).toEqual([])
  })
  it('flags one absence in five, once there are enough days to judge', () => {
    expect(texts({ recent: days('papp') })).toEqual([])
    expect(texts({ recent: days('papppppapp') })).toEqual(['Absent 2 of the last 10 recorded days'])
  })
  it('flags lateness, low marks, falling marks and unticked homework', () => {
    expect(texts({ recent: days('lplplplp') })).toEqual(['Late 4 of the last 8 recorded days'])
    expect(texts({ subjects: [{ subject: 'Maths', mark: 39.9 }, { subject: 'English', mark: 40 }] })).toEqual(['Maths is at 39.9%'])
    expect(texts({ subjects: [{ subject: 'Maths', mark: 55, previous: 65 }] })).toEqual(['Maths fell from 65% to 55%'])
    expect(texts({ homeworkSet: 4, homeworkMissed: 3 })).toEqual(['3 of 4 recent homework tasks not ticked'])
  })
})

describe('supportCases', () => {
  const learner = (id: string) => ({ id, firstName: id, surname: id }) as Learner
  const state = (patch: Partial<AppState>): AppState => ({ ...emptyState('2027-02-16'), learners: [learner('a'), learner('b'), learner('c')], ...patch })
  it('puts the most urgent first and leaves out learners without reasons', () => {
    const cases = supportCases(state({ support: [signals({ learnerId: 'a', recent: days('papppppapp') }), signals({ learnerId: 'b', recent: days('aaa') }), signals({ learnerId: 'c' })] }))
    expect(cases.map((c) => [c.learner.id, c.level])).toEqual([['b', 'now'], ['a', 'watch']])
  })
  it('keeps a learner listed until the follow-up is done', () => {
    const note: SupportNote = { id: 'n', learnerId: 'c', author: 'T', kind: 'call', body: 'x', followUp: '2027-02-20', followedUp: false, createdOn: '2027-02-16' }
    expect(supportCases(state({ supportNotes: [note] })).map((c) => c.followUp?.id)).toEqual(['n'])
    expect(supportCases(state({ supportNotes: [{ ...note, followedUp: true }] }))).toEqual([])
  })
})
