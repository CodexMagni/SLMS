import { z } from 'zod'
import { isValidDate } from './calendar'
import { announcementSchema, applicationSchema, assessmentSchema, classSchema, eventSchema, homeworkSchema, schoolApplicationSchema, supportNoteSchema } from './schemas'
import type { AttendanceStatus } from './types'

const id = z.string().uuid()
const date = z.string().refine(isValidDate, 'Choose a date')
const open = z.boolean()

/**
 * Every change the apps can ask for. The API validates the payload with these, then calls the
 * database function or writes the row; the database decides whether this person may do it.
 */
export const actionSchemas = {
  // Parents
  openSchools: z.object({}),
  openGrades: z.object({ schoolId: id }),
  submitApplication: applicationSchema,
  setApplicationDocuments: z.object({ id, documents: z.array(z.string().max(80)).max(10) }),
  withdrawApplication: z.object({ id }),
  resubmitApplication: z.object({ id }),
  toggleHomework: z.object({ homeworkId: id, learnerId: id }),

  /** Staff who are also parents: opens the parent portal for this account. */
  becomeParent: z.object({}),

  // Teachers
  /** The saved register for one class and day. */
  getRegister: z.object({ classId: id, date }),
  saveRegister: z.object({ classId: id, date, entries: z.record(z.string().uuid(), z.enum(['present', 'absent', 'late', 'excused'])) }),
  addAssessment: assessmentSchema.extend({ classId: id, subjectId: id }),
  /** Saves the marks in `changes`, then publishes every listed assessment. A changed published mark needs `reason`. */
  saveMarks: z.object({
    changes: z.array(z.object({ assessmentId: id, learnerId: id, value: z.number().min(0) })).max(2000),
    reason: z.string().trim().max(300).optional(),
    publish: z.array(id).max(200),
  }),
  addHomework: homeworkSchema.extend({ classId: id, subjectId: id }),
  removeHomework: z.object({ id }),

  // Teachers and school administrators
  addSupportNote: supportNoteSchema.extend({ learnerId: id }),
  finishFollowUp: z.object({ id }),

  // School administrators
  addAnnouncement: announcementSchema.extend({ schoolId: id }),
  removeAnnouncement: z.object({ id }),
  decideApplication: z.object({ id, status: z.enum(['under_review', 'info_required', 'waitlisted', 'rejected']), message: z.string().trim().max(500).optional() }),
  approveApplication: z.object({ id, classId: id }),
  addEvent: eventSchema.extend({ schoolId: id }),
  removeEvent: z.object({ id }),
  createYear: z.object({ schoolId: id, year: z.number().int().min(2020).max(2100) }),
  setYearAdmissions: z.object({ id, open }),
  addGrade: z.object({ schoolId: id, level: z.number().int().min(0).max(12) }),
  setGradeAdmissions: z.object({ id, open }),
  addClass: classSchema.extend({ schoolId: id, yearId: id, gradeId: id, classTeacherId: id.optional() }),
  setClassTeacher: z.object({ id, teacherId: id.nullable() }),
  addSubject: z.object({ schoolId: id, name: z.string().trim().min(1, 'Name the subject').max(80) }),
  addStaff: z.object({ schoolId: id, email: z.string().trim().toLowerCase().email('Enter their email address'), role: z.enum(['school_admin', 'teacher', 'support_staff']) }),
  removeStaff: z.object({ schoolId: id, userId: id, role: z.enum(['school_admin', 'teacher', 'support_staff']) }),
  assignTeacher: z.object({ schoolId: id, teacherId: id, classId: id, subjectId: id }),
  unassignTeacher: z.object({ teacherId: id, classId: id, subjectId: id }),
  setLearnerLogin: z.object({ learnerId: id, email: z.string().trim().toLowerCase().email('Enter the learner\'s email address') }),

  // Anyone signed in, and the platform team
  applyForSchool: schoolApplicationSchema,
  approveSchool: z.object({ id }),
  rejectSchool: z.object({ id, reason: z.string().trim().min(1, 'Give a reason').max(500) }),
  setSchoolStatus: z.object({ id, status: z.enum(['active', 'suspended']) }),
}
export type ActionName = keyof typeof actionSchemas
export type ActionInput<A extends ActionName> = z.input<(typeof actionSchemas)[A]>

export interface OpenSchool { id: string; name: string; province: string; district?: string }
export interface OpenGrade { academicYearId: string; year: number; gradeId: string; level: number; grade: string }

/** What an action returns, when it returns anything. */
export interface ActionResults {
  openSchools: OpenSchool[]
  openGrades: OpenGrade[]
  submitApplication: { id: string; ap: string; scn: string }
  getRegister: Record<string, AttendanceStatus>
}
export type ActionResult<A extends ActionName> = A extends keyof ActionResults ? ActionResults[A] : null
