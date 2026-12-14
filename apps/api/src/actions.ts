import { actionSchemas, gradeName, type ActionName } from '@slms/shared'
import type { z } from 'zod'
import type { Db } from './db'

/** The consent notice parents accept when they submit. Change it when the wording changes. */
const NOTICE_VERSION = 'popia-2026-12'

type Input<A extends ActionName> = z.output<(typeof actionSchemas)[A]>
type Handler<A extends ActionName> = (db: Db, input: Input<A>) => Promise<unknown>

/** Fails with a message for the person when an update or delete touched nothing (missing, or not theirs). */
const changed = (r: { rowCount: number | null }, message = "That wasn't found, or you're not allowed to change it.") => {
  if (!r.rowCount) throw Object.assign(new Error(message), { status: 404 })
  return null
}

const handlers: { [A in ActionName]: Handler<A> } = {
  async openSchools(db) {
    const { rows } = await db.query(`SELECT * FROM list_open_schools()`)
    return rows.map((r) => ({ id: r.id, name: r.name, province: r.province, district: r.district ?? undefined }))
  },
  async openGrades(db, { schoolId }) {
    const { rows } = await db.query(`SELECT * FROM list_open_grades($1)`, [schoolId])
    return rows.map((r) => ({ academicYearId: r.academic_year_id, year: r.year, gradeId: r.grade_id, level: r.level, grade: gradeName(r.level) }))
  },
  async submitApplication(db, a) {
    // The same child keeps one student number for life, so reuse their record when this parent applied before.
    const { rows: [existing] } = await db.query(`
      SELECT l.id FROM learners l JOIN learner_guardians g ON g.learner_id = l.id AND g.guardian_id = auth.uid()
       WHERE lower(l.first_name) = lower($1) AND lower(l.surname) = lower($2) AND l.date_of_birth = $3 LIMIT 1`, [a.firstName, a.surname, a.dateOfBirth])
    const { rows: [{ id }] } = await db.query(`SELECT start_application($1, $2, $3, $4, $5, $6, $7, $8) AS id`,
      [a.schoolId, a.academicYearId, a.gradeId, a.type, existing?.id ?? null, existing ? null : a.firstName, existing ? null : a.surname, existing ? null : a.dateOfBirth])
    await db.query(`SELECT set_application_documents($1, $2)`, [id, a.documents])
    const { rows: [n] } = await db.query(`SELECT * FROM submit_application($1, $2)`, [id, NOTICE_VERSION])
    return { id, ap: n.application_number, scn: n.student_number }
  },
  async setApplicationDocuments(db, { id, documents }) { await db.query(`SELECT set_application_documents($1, $2)`, [id, documents]); return null },
  async withdrawApplication(db, { id }) { await db.query(`SELECT withdraw_application($1)`, [id]); return null },
  async resubmitApplication(db, { id }) { await db.query(`SELECT resubmit_application($1)`, [id]); return null },
  async toggleHomework(db, { homeworkId, learnerId }) {
    const { rows: [r] } = await db.query(`SELECT toggle_homework($1, $2) AS done`, [homeworkId, learnerId])
    return r.done
  },

  async becomeParent(db) { return changed(await db.query(`UPDATE profiles SET is_parent = true WHERE id = auth.uid()`)) },

  async getRegister(db, { classId, date }) {
    const { rows } = await db.query(`SELECT learner_id, status FROM attendance WHERE class_id = $1 AND date = $2`, [classId, date])
    return Object.fromEntries(rows.map((r) => [r.learner_id, r.status]))
  },
  async saveRegister(db, { classId, date, entries }) {
    await db.query(`SELECT save_register($1, $2, $3)`, [classId, date, JSON.stringify(entries)])
    return null
  },
  async addAssessment(db, a) {
    const r = await db.query(`
      INSERT INTO assessments (school_id, class_id, subject_id, term_id, name, date, maximum_mark, weight)
      SELECT c.school_id, c.id, $2, t.id, $3, $4, $5, $6 FROM classes c
        JOIN academic_terms t ON t.academic_year_id = c.academic_year_id AND $4::date BETWEEN t.start_date AND t.end_date
       WHERE c.id = $1 RETURNING id`, [a.classId, a.subjectId, a.name, a.date, a.maximum, a.weight])
    return changed(r, "That date isn't inside a term of this class's school year.")
  },
  async saveMarks(db, { changes, reason, publish }) {
    for (const c of changes) await db.query(`SELECT save_mark($1, $2, $3, $4)`, [c.assessmentId, c.learnerId, c.value, reason ?? null])
    if (publish.length) await db.query(`SELECT publish_marks($1)`, [publish])
    return null
  },
  async addHomework(db, h) {
    const r = await db.query(`
      INSERT INTO homework (school_id, class_id, subject_id, title, instructions, due_date)
      SELECT c.school_id, c.id, $2, $3, $4, $5 FROM classes c WHERE c.id = $1`, [h.classId, h.subjectId, h.title, h.instructions, h.due])
    return changed(r)
  },
  async removeHomework(db, { id }) { return changed(await db.query(`DELETE FROM homework WHERE id = $1`, [id])) },

  async addSupportNote(db, n) { await db.query(`SELECT add_support_note($1, $2, $3, $4)`, [n.learnerId, n.kind, n.body, n.followUp ?? null]); return null },
  async finishFollowUp(db, { id }) { await db.query(`SELECT finish_follow_up($1)`, [id]); return null },

  async addAnnouncement(db, a) { await db.query(`INSERT INTO announcements (school_id, title, body) VALUES ($1, $2, $3)`, [a.schoolId, a.title, a.body]); return null },
  async removeAnnouncement(db, { id }) { return changed(await db.query(`DELETE FROM announcements WHERE id = $1`, [id])) },
  async decideApplication(db, { id, status, message }) {
    if (status === 'rejected') await db.query(`SELECT reject_application($1, $2)`, [id, message ?? ''])
    else await db.query(`SELECT review_application($1, $2, $3)`, [id, status, message ?? null])
    return null
  },
  async approveApplication(db, { id, classId }) { await db.query(`SELECT approve_application($1, $2)`, [id, classId]); return null },
  async addEvent(db, e) {
    await db.query(`INSERT INTO school_events (school_id, date, title, detail, audience) VALUES ($1, $2, $3, $4, $5)`, [e.schoolId, e.date, e.title, e.detail || null, e.audience])
    return null
  },
  async removeEvent(db, { id }) { return changed(await db.query(`DELETE FROM school_events WHERE id = $1`, [id])) },
  async createYear(db, { schoolId, year }) { await db.query(`SELECT create_academic_year($1, $2)`, [schoolId, year]); return null },
  async setYearAdmissions(db, { id, open }) { return changed(await db.query(`UPDATE academic_years SET admissions_open = $2 WHERE id = $1`, [id, open])) },
  async addGrade(db, { schoolId, level }) { await db.query(`INSERT INTO grades (school_id, level) VALUES ($1, $2)`, [schoolId, level]); return null },
  async setGradeAdmissions(db, { id, open }) { return changed(await db.query(`UPDATE grades SET admissions_open = $2 WHERE id = $1`, [id, open])) },
  async addClass(db, c) {
    await db.query(`INSERT INTO classes (school_id, academic_year_id, grade_id, name, capacity, class_teacher_id) VALUES ($1, $2, $3, $4, $5, $6)`,
      [c.schoolId, c.yearId, c.gradeId, c.name, c.capacity, c.classTeacherId ?? null])
    return null
  },
  async setClassTeacher(db, { id, teacherId }) { return changed(await db.query(`UPDATE classes SET class_teacher_id = $2 WHERE id = $1`, [id, teacherId])) },
  async addSubject(db, { schoolId, name }) { await db.query(`INSERT INTO subjects (school_id, name) VALUES ($1, $2)`, [schoolId, name]); return null },
  async addStaff(db, { schoolId, email, role }) { await db.query(`SELECT add_staff($1, $2, $3)`, [schoolId, email, role]); return null },
  async removeStaff(db, { schoolId, userId, role }) { await db.query(`SELECT remove_staff($1, $2, $3)`, [schoolId, userId, role]); return null },
  async assignTeacher(db, a) {
    await db.query(`INSERT INTO teacher_assignments (school_id, teacher_id, class_id, subject_id) VALUES ($1, $2, $3, $4)`, [a.schoolId, a.teacherId, a.classId, a.subjectId])
    return null
  },
  async unassignTeacher(db, a) {
    return changed(await db.query(`DELETE FROM teacher_assignments WHERE teacher_id = $1 AND class_id = $2 AND subject_id = $3`, [a.teacherId, a.classId, a.subjectId]))
  },
  async setLearnerLogin(db, { learnerId, email }) { await db.query(`SELECT set_learner_login($1, $2)`, [learnerId, email]); return null },

  async applyForSchool(db, a) {
    await db.query(`
      INSERT INTO school_applications (applicant_id, name, emis_number, school_type, province, district, principal_name, contact_email)
      VALUES (auth.uid(), $1, $2, $3, $4, $5, $6, $7)`, [a.name, a.emisNumber || null, a.schoolType, a.province, a.district || null, a.principalName || null, a.contactEmail])
    return null
  },
  async approveSchool(db, { id }) { await db.query(`SELECT approve_school($1)`, [id]); return null },
  async rejectSchool(db, { id, reason }) { await db.query(`SELECT reject_school($1, $2)`, [id, reason]); return null },
  async setSchoolStatus(db, { id, status }) { await db.query(`SELECT set_school_status($1, $2)`, [id, status]); return null },
}

export const isAction = (name: string): name is ActionName => Object.hasOwn(handlers, name)

/** Validates the payload, then runs the action. Throws a 400 with the first problem when the payload is wrong. */
export async function runAction(db: Db, name: ActionName, payload: unknown) {
  const parsed = actionSchemas[name].safeParse(payload)
  if (!parsed.success) throw Object.assign(new Error(parsed.error.issues[0]?.message ?? 'Check the values you entered.'), { status: 400 })
  return (handlers[name] as Handler<typeof name>)(db, parsed.data as never)
}
