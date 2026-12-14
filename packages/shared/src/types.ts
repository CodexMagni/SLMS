import type { ISODate } from './calendar'
import type { SupportSignals } from './support'

/** A portal. `admin` is a school administrator; `platform` is the team that approves schools. */
export type Role = 'parent' | 'learner' | 'teacher' | 'admin' | 'platform'
export type ApplicationStatus = 'submitted' | 'under_review' | 'info_required' | 'waitlisted' | 'approved' | 'rejected' | 'withdrawn'
export type ScnStatus = 'reserved' | 'active' | 'inactive' | 'void'
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused'
export type StaffRole = 'school_admin' | 'teacher' | 'support_staff'

export interface Membership { schoolId: string; schoolName: string; role: Role }
export interface Me {
  id: string; email: string; firstName: string; surname: string; name: string
  isParent: boolean; isPlatformAdmin: boolean; memberships: Membership[]
  /** Schools this person asked to register, and what the platform team decided. */
  schoolApplications: MySchoolApplication[]
}
/** Where the person is working: a portal, and for school portals, which school. */
export interface Session { role: Role; schoolId?: string }

export interface Learner {
  id: string; firstName: string; surname: string; schoolId: string; schoolName: string
  grade: string; classId?: string; className?: string; classTeacher?: string
  scn?: string; scnStatus?: ScnStatus; hasLogin: boolean
  /** Share of recorded days present or late, 0 to 100. Null before the first register. */
  attendance: number | null
  /** Term averages before the current term, oldest first. */
  history: { term: string; average: number }[]
}
export interface Application {
  id: string; schoolId: string; schoolName: string; ap: string; scn?: string; scnStatus?: ScnStatus
  firstName: string; surname: string; dateOfBirth: ISODate; grade: string; year: number; type: 'new' | 'transfer'
  parentName: string; submittedOn: ISODate; documents: string[]; requiredDocuments: number; status: ApplicationStatus; message?: string
}
export interface SchoolTerm { id: string; schoolId: string; year: number; number: number; start: ISODate; end: ISODate }
export interface Assessment { id: string; classId: string; subjectId: string; subject: string; termId: string; name: string; maximum: number; weight: number; date: ISODate }
export interface Homework { id: string; classId: string; subjectId: string; subject: string; title: string; instructions: string; due: ISODate; doneBy: string[] }
export interface SchoolEvent { id: string; schoolId: string; date: ISODate; title: string; detail?: string; audience: string }
export interface Announcement { id: string; schoolId: string; title: string; body: string; date: ISODate }
/** A day a learner was away or late, for their family. */
export interface Absence { learnerId: string; date: ISODate; status: Exclude<AttendanceStatus, 'present'> }
export type SupportKind = 'note' | 'call' | 'meeting' | 'plan'
export interface SupportNote { id: string; learnerId: string; author: string; kind: SupportKind; body: string; followUp?: ISODate; followedUp: boolean; createdOn: ISODate }
export interface ClassInfo {
  id: string; name: string; yearId: string; year: number; gradeId: string; grade: string
  capacity: number; enrolled: number; classTeacherId?: string; classTeacher?: string
}
export interface Assignment { teacherId: string; classId: string; subjectId: string; subject: string }
export interface StaffMember { userId: string; name: string; email: string; role: StaffRole }
export interface AcademicYear { id: string; year: number; admissionsOpen: boolean }
export interface GradeInfo { id: string; level: number; grade: string; admissionsOpen: boolean }
export interface Subject { id: string; name: string }
export interface SchoolRecord {
  id: string; kind: 'application' | 'school'; name: string; province: string; type: string
  status: 'pending' | 'active' | 'suspended' | 'rejected'; code?: string; learners: number; contactEmail?: string; applicantName?: string
}
export interface MySchoolApplication { id: string; name: string; status: 'pending' | 'approved' | 'rejected'; reason?: string }

/** Everything one portal shows, already limited by the database to what this person may see. */
export interface AppState {
  today: ISODate
  learners: Learner[]
  applications: Application[]
  terms: SchoolTerm[]
  /** The term marks are shown for, per school: the latest one that has started. */
  currentTerms: Record<string, string>
  assessments: Assessment[]
  /** Every mark this person may see, published or not (parents and learners only get published ones). */
  draft: Record<string, Record<string, number | null>>
  published: Record<string, Record<string, number>>
  homework: Homework[]
  events: SchoolEvent[]
  announcements: Announcement[]
  /** Family portals: days away or late in the last 60 days, newest first. */
  absences: Absence[]
  /** Teacher and administrator portals: what the Early Support rules look at, and what staff did. */
  support: SupportSignals[]
  supportNotes: SupportNote[]
  /** Today's register per class: learner id to status. */
  registers: Record<string, Record<string, AttendanceStatus>>
  classes: ClassInfo[]
  assignments: Assignment[]
  subjects: Subject[]
  years: AcademicYear[]
  grades: GradeInfo[]
  staff: StaffMember[]
  schools: SchoolRecord[]
}

export const emptyState = (today: ISODate): AppState => ({
  today, learners: [], applications: [], terms: [], currentTerms: {}, assessments: [], draft: {}, published: {}, homework: [], events: [],
  announcements: [], absences: [], support: [], supportNotes: [],
  registers: {}, classes: [], assignments: [], subjects: [], years: [], grades: [], staff: [], schools: [],
})

export const grades = ['R', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as const
export const gradeName = (level: number) => (level === 0 ? 'R' : String(level))
export const requiredDocuments = ['Birth certificate or ID', 'Proof of residence', 'Previous report or clinic card'] as const
export const provinces = ['Eastern Cape', 'Free State', 'Gauteng', 'KwaZulu-Natal', 'Limpopo', 'Mpumalanga', 'North West', 'Northern Cape', 'Western Cape'] as const

export const roleLabels: Record<Role, string> = { parent: 'Parent', learner: 'Learner', teacher: 'Teacher', admin: 'School administrator', platform: 'Platform team' }
export const staffRoleLabels: Record<StaffRole, string> = { school_admin: 'Administrator', teacher: 'Teacher', support_staff: 'Support staff' }
export const statusLabels: Record<ApplicationStatus, string> = {
  submitted: 'Submitted', under_review: 'Under review', info_required: 'Info required', waitlisted: 'Waitlisted',
  approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn',
}
export const statusTone: Record<ApplicationStatus, 'info' | 'warn' | 'good' | 'bad' | 'plain'> = {
  submitted: 'info', under_review: 'info', info_required: 'warn', waitlisted: 'plain', approved: 'good', rejected: 'bad', withdrawn: 'plain',
}
export const supportKindLabels: Record<SupportKind, string> = { note: 'Note', call: 'Phone call', meeting: 'Meeting', plan: 'Support plan' }
export const attendanceLabels: Record<AttendanceStatus, string> = { present: 'Present', absent: 'Absent', late: 'Late', excused: 'Excused' }
