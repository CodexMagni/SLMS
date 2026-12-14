import { emptyState, gradeName, type AppState, type AttendanceStatus, type Learner, type Me, type Membership, type Role, type SchoolRecord, type StaffRole, type SupportSignals } from '@slms/shared'
import type { Db } from './db'

const portalRole = { school_admin: 'admin', teacher: 'teacher', parent: 'parent', learner: 'learner' } as Record<string, Role | undefined>

export async function loadMe(db: Db): Promise<Me | null> {
  const { rows: [p] } = await db.query(`SELECT * FROM my_profile()`)
  if (!p) return null
  const { rows } = await db.query(`SELECT school_id, school_name, role FROM get_my_memberships() ORDER BY school_name`)
  const memberships: Membership[] = rows.flatMap((r) => {
    const role = portalRole[r.role]
    return role ? [{ schoolId: r.school_id, schoolName: r.school_name, role }] : []
  })
  const { rows: mine } = await db.query(`SELECT id, name, status, decision_reason FROM school_applications WHERE applicant_id = auth.uid() ORDER BY created_at DESC`)
  const firstName = p.first_name ?? '', surname = p.surname ?? ''
  return {
    id: p.id, email: p.email, firstName, surname, name: [firstName, surname].filter(Boolean).join(' ') || p.email,
    isParent: p.is_parent, isPlatformAdmin: p.is_platform_admin, memberships,
    schoolApplications: mine.map((r) => ({ id: r.id, name: r.name, status: r.status, reason: r.decision_reason ?? undefined })),
  }
}

/** The data for one portal. `schoolId` is required for learner, teacher and admin portals. */
export async function loadState(db: Db, me: Me, role: Role, schoolId: string | undefined, today: string): Promise<AppState> {
  const s = emptyState(today)

  if (role === 'platform') {
    if (!me.isPlatformAdmin) throw Object.assign(new Error('This account is not on the platform team.'), { status: 403 })
    const { rows } = await db.query(`SELECT * FROM platform_schools()`)
    s.schools = rows.map((r): SchoolRecord => ({
      id: r.id, kind: r.kind, name: r.name, province: r.province, type: r.school_type[0].toUpperCase() + r.school_type.slice(1),
      status: r.status, code: r.school_code ?? undefined, learners: r.learners, contactEmail: r.contact_email ?? undefined, applicantName: r.applicant_name ?? undefined,
    }))
    return s
  }

  if (role !== 'parent') {
    if (!schoolId || !me.memberships.some((m) => m.schoolId === schoolId && m.role === role))
      throw Object.assign(new Error('You are not a member of that school in this role.'), { status: 403 })
  } else if (!me.isParent && !me.memberships.some((m) => m.role === 'parent')) {
    throw Object.assign(new Error('This account is not a parent account.'), { status: 403 })
  }

  // Learners this portal is about. The row-level rules apply as well; these filters keep each portal to its own people.
  const who = {
    parent: `EXISTS (SELECT 1 FROM learner_guardians g WHERE g.learner_id = l.id AND g.guardian_id = auth.uid())`,
    learner: `l.user_id = auth.uid()`,
    teacher: `teaches_learner(l.id)`,
    admin: `TRUE`,
  }[role]
  const { rows: learnerRows } = await db.query(`
    SELECT DISTINCT ON (l.id) l.id, l.first_name, l.surname, l.school_id, l.student_number, l.student_number_status, l.user_id IS NOT NULL AS has_login, e.class_id
      FROM learners l
      LEFT JOIN learner_enrolments e ON e.learner_id = l.id AND e.status = 'active'
      LEFT JOIN academic_years y ON y.id = e.academic_year_id
     WHERE l.school_id IS NOT NULL AND ($1::uuid IS NULL OR l.school_id = $1) AND ${who}
     -- This year's class first: a learner may already have a place for next year.
     ORDER BY l.id, (y.year = extract(year FROM $2::date)) DESC NULLS LAST, y.year NULLS LAST`, [role === 'parent' ? null : schoolId, today])

  const schoolIds = role === 'parent' ? [...new Set(learnerRows.map((r) => r.school_id as string))] : [schoolId!]
  const schoolNames = new Map(me.memberships.map((m) => [m.schoolId, m.schoolName]))

  // Classes, with grade and class teacher, for every school in view.
  for (const id of schoolIds) {
    const { rows } = await db.query(`SELECT * FROM school_classes($1)`, [id])
    s.classes.push(...rows.map((r) => ({
      id: r.id, name: r.name, yearId: r.academic_year_id, year: r.year, gradeId: r.grade_id, grade: gradeName(r.grade_level),
      capacity: r.capacity, enrolled: r.enrolled, classTeacherId: r.class_teacher_id ?? undefined, classTeacher: r.class_teacher ?? undefined,
    })))
  }
  const classOf = new Map(s.classes.map((c) => [c.id, c]))

  // Terms: the current one per school is the latest that has started, else the first coming up.
  const { rows: termRows } = await db.query(`
    SELECT t.id, t.school_id, y.year, t.number, t.start_date, t.end_date FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
     WHERE t.school_id = ANY($1) ORDER BY t.start_date`, [schoolIds])
  s.terms = termRows.map((r) => ({ id: r.id, schoolId: r.school_id, year: r.year, number: r.number, start: r.start_date, end: r.end_date }))
  for (const id of schoolIds) {
    const terms = s.terms.filter((t) => t.schoolId === id)
    const t = terms.filter((x) => x.start <= today).at(-1) ?? terms[0]
    if (t) s.currentTerms[id] = t.id
  }
  const termIds = Object.values(s.currentTerms)
  const termName = new Map(s.terms.map((t) => [t.id, `T${t.number} ${t.year}`]))

  const learnerIds = learnerRows.map((r) => r.id as string)
  const { rows: attendance } = await db.query(`
    SELECT learner_id, round(100.0 * count(*) FILTER (WHERE status IN ('present', 'late')) / count(*))::int AS pct
      FROM attendance WHERE learner_id = ANY($1) GROUP BY learner_id`, [learnerIds])
  const attendanceOf = new Map(attendance.map((r) => [r.learner_id, r.pct as number]))

  const history = new Map<string, { term: string; average: number; start: string }[]>()
  if (role === 'parent' || role === 'learner') {
    const { rows } = await db.query(`SELECT learner_id, term_id, round(avg(term_mark), 1) AS average FROM term_subject_results WHERE learner_id = ANY($1) GROUP BY 1, 2`, [learnerIds])
    for (const r of rows) {
      const term = s.terms.find((t) => t.id === r.term_id)
      if (!term || termIds.includes(term.id)) continue
      history.set(r.learner_id, [...(history.get(r.learner_id) ?? []), { term: termName.get(term.id)!, average: r.average, start: term.start }])
    }
  }

  s.learners = learnerRows.map((r): Learner => {
    const c = r.class_id ? classOf.get(r.class_id) : undefined
    return {
      id: r.id, firstName: r.first_name, surname: r.surname, schoolId: r.school_id, schoolName: schoolNames.get(r.school_id) ?? '',
      grade: c?.grade ?? '', classId: c?.id, className: c?.name, classTeacher: c?.classTeacher,
      scn: r.student_number ?? undefined, scnStatus: r.student_number_status ?? undefined, hasLogin: r.has_login,
      attendance: attendanceOf.get(r.id) ?? null,
      history: (history.get(r.id) ?? []).sort((a, b) => a.start.localeCompare(b.start)).map(({ term, average }) => ({ term, average })),
    }
  })

  // Teaching assignments: a teacher's own, or the whole school's for its administrators.
  if (role === 'teacher' || role === 'admin') {
    const { rows } = await db.query(`
      SELECT t.teacher_id, t.class_id, t.subject_id, s.name FROM teacher_assignments t JOIN subjects s ON s.id = t.subject_id
       WHERE t.school_id = $1 AND ($2 OR t.teacher_id = auth.uid()) ORDER BY s.name`, [schoolId, role === 'admin'])
    s.assignments = rows.map((r) => ({ teacherId: r.teacher_id, classId: r.class_id, subjectId: r.subject_id, subject: r.name }))
  }

  const classIds = role === 'teacher' ? [...new Set(s.assignments.map((a) => a.classId))]
    : role === 'admin' ? s.classes.map((c) => c.id)
    : [...new Set(s.learners.flatMap((l) => (l.classId ? [l.classId] : [])))]

  if (role !== 'admin') {
    const { rows } = await db.query(`
      SELECT a.id, a.class_id, a.subject_id, s.name AS subject, a.term_id, a.name, a.maximum_mark, a.weight, a.date
        FROM assessments a JOIN subjects s ON s.id = a.subject_id
       WHERE a.class_id = ANY($1) AND a.term_id = ANY($2)
         AND ($3 OR EXISTS (SELECT 1 FROM teacher_assignments t WHERE t.teacher_id = auth.uid() AND t.class_id = a.class_id AND t.subject_id = a.subject_id))
       ORDER BY a.date, a.name`, [classIds, termIds, role !== 'teacher'])
    s.assessments = rows.map((r) => ({ id: r.id, classId: r.class_id, subjectId: r.subject_id, subject: r.subject, termId: r.term_id, name: r.name, maximum: r.maximum_mark, weight: r.weight, date: r.date }))
    const { rows: marks } = await db.query(`SELECT assessment_id, learner_id, mark_obtained, published_at IS NOT NULL AS published FROM marks WHERE assessment_id = ANY($1)`, [s.assessments.map((a) => a.id)])
    for (const m of marks) {
      ;(s.draft[m.assessment_id] ??= {})[m.learner_id] = m.mark_obtained
      if (m.published) (s.published[m.assessment_id] ??= {})[m.learner_id] = m.mark_obtained
    }

    const { rows: hw } = await db.query(`
      SELECT h.id, h.class_id, h.subject_id, s.name AS subject, h.title, h.instructions, h.due_date,
             COALESCE((SELECT array_agg(d.learner_id) FROM homework_done d WHERE d.homework_id = h.id), '{}') AS done_by
        FROM homework h JOIN subjects s ON s.id = h.subject_id
       WHERE h.class_id = ANY($1) AND h.due_date >= $2::date - 14 ORDER BY h.due_date, h.title`, [classIds, today])
    s.homework = hw.map((r) => ({ id: r.id, classId: r.class_id, subjectId: r.subject_id, subject: r.subject, title: r.title, instructions: r.instructions, due: r.due_date, doneBy: r.done_by }))
  }

  const { rows: events } = await db.query(`
    SELECT id, school_id, date, title, detail, audience FROM school_events
     WHERE school_id = ANY($1) AND date >= make_date(extract(year FROM $2::date)::int, 1, 1) ORDER BY date, title`, [schoolIds, today])
  s.events = events.map((r) => ({ id: r.id, schoolId: r.school_id, date: r.date, title: r.title, detail: r.detail ?? undefined, audience: r.audience }))

  const { rows: news } = await db.query(`
    SELECT id, school_id, title, body, (created_at AT TIME ZONE 'Africa/Johannesburg')::date AS date FROM announcements
     WHERE school_id = ANY($1) AND created_at > now() - interval '60 days' ORDER BY created_at DESC LIMIT 20`, [schoolIds])
  s.announcements = news.map((r) => ({ id: r.id, schoolId: r.school_id, title: r.title, body: r.body, date: r.date }))

  if (role === 'parent' || role === 'learner') {
    const { rows } = await db.query(`
      SELECT learner_id, date, status FROM attendance
       WHERE learner_id = ANY($1) AND status IN ('absent', 'late', 'excused') AND date BETWEEN $2::date - 60 AND $2::date ORDER BY date DESC`, [learnerIds, today])
    s.absences = rows.map((r) => ({ learnerId: r.learner_id, date: r.date, status: r.status }))
  } else {
    s.support = await loadSupport(db, learnerIds, schoolId!, today)
    const { rows } = await db.query(`SELECT * FROM school_support_notes($1)`, [schoolId])
    s.supportNotes = rows.map((r) => ({ id: r.id, learnerId: r.learner_id, author: r.author, kind: r.kind, body: r.body, followUp: r.follow_up ?? undefined, followedUp: r.followed_up, createdOn: r.created_on }))
  }

  if (role === 'teacher' || role === 'admin') {
    const { rows } = await db.query(`SELECT class_id, learner_id, status FROM attendance WHERE date = $1 AND class_id = ANY($2)`, [today, classIds])
    for (const r of rows) (s.registers[r.class_id] ??= {})[r.learner_id] = r.status as AttendanceStatus
  }

  if (role === 'parent' || role === 'admin') {
    const { rows } = role === 'parent' ? await db.query(`SELECT * FROM my_applications()`) : await db.query(`SELECT * FROM school_admissions($1)`, [schoolId])
    s.applications = rows.map((r) => ({
      id: r.id, schoolId: r.school_id, schoolName: r.school_name, ap: r.application_number, scn: r.student_number ?? undefined, scnStatus: r.student_number_status ?? undefined,
      firstName: r.first_name, surname: r.surname, dateOfBirth: r.date_of_birth, grade: gradeName(r.grade_level), year: r.year, type: r.application_type,
      parentName: r.applicant_name, submittedOn: (r.submitted_at as Date).toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' }), documents: r.documents, requiredDocuments: 3,
      status: r.status, message: r.decision_reason ?? undefined,
    }))
  }

  if (role === 'admin') {
    const subjects = await db.query(`SELECT id, name FROM subjects WHERE school_id = $1 ORDER BY name`, [schoolId])
    const years = await db.query(`SELECT id, year, admissions_open FROM academic_years WHERE school_id = $1 ORDER BY year`, [schoolId])
    const grades = await db.query(`SELECT id, level, admissions_open FROM grades WHERE school_id = $1 ORDER BY level`, [schoolId])
    const staff = await db.query(`SELECT * FROM school_staff($1)`, [schoolId])
    s.subjects = subjects.rows.map((r) => ({ id: r.id, name: r.name }))
    s.years = years.rows.map((r) => ({ id: r.id, year: r.year, admissionsOpen: r.admissions_open }))
    s.grades = grades.rows.map((r) => ({ id: r.id, level: r.level, grade: gradeName(r.level), admissionsOpen: r.admissions_open }))
    s.staff = staff.rows.map((r) => ({ userId: r.user_id, name: r.name ?? r.email, email: r.email, role: r.role as StaffRole }))
  } else if (role === 'teacher') {
    s.subjects = [...new Map(s.assignments.map((a) => [a.subjectId, { id: a.subjectId, name: a.subject }])).values()]
  }
  return s
}

/** What the Early Support rules need. Runs as the signed-in person, so a teacher's view covers only marks they may see. */
async function loadSupport(db: Db, learnerIds: string[], schoolId: string, today: string): Promise<SupportSignals[]> {
  const of = new Map<string, SupportSignals>(learnerIds.map((id) => [id, { learnerId: id, recent: [], subjects: [], homeworkSet: 0, homeworkMissed: 0 }]))
  // Only days in the last 60, so an old absence doesn't follow a learner into a new term.
  const { rows: days } = await db.query(`
    SELECT learner_id, status FROM (
      SELECT learner_id, date, status, row_number() OVER (PARTITION BY learner_id ORDER BY date DESC) AS n
        FROM attendance WHERE learner_id = ANY($1) AND school_id = $2 AND date BETWEEN $3::date - 60 AND $3::date) d
     WHERE n <= 20 ORDER BY learner_id, n`, [learnerIds, schoolId, today])
  // Leaving early still counts as having been at school.
  for (const r of days) of.get(r.learner_id)!.recent.push(r.status === 'early_departure' ? 'present' : r.status)

  const { rows: marks } = await db.query(`
    SELECT r.learner_id, s.name AS subject, r.term_mark, t.start_date FROM term_subject_results r
      JOIN academic_terms t ON t.id = r.term_id JOIN subjects s ON s.id = r.subject_id
     WHERE r.learner_id = ANY($1) AND t.school_id = $2 AND t.start_date BETWEEN $3::date - 400 AND $3::date
     ORDER BY t.start_date DESC`, [learnerIds, schoolId, today])
  const { rows: [current] } = await db.query(`SELECT max(start_date) AS start FROM academic_terms WHERE school_id = $1 AND start_date <= $2`, [schoolId, today])
  for (const r of marks) {
    const list = of.get(r.learner_id)!.subjects, known = list.find((x) => x.subject === r.subject)
    if (r.start_date === current.start) list.push({ subject: r.subject, mark: r.term_mark })
    else if (known && known.previous === undefined) known.previous = r.term_mark
  }

  // Homework nobody in the class ticked says nothing about one learner, so it doesn't count.
  const { rows: homework } = await db.query(`
    SELECT e.learner_id, count(*)::int AS set, count(*) FILTER (WHERE d.learner_id IS NULL)::int AS missed
      FROM learner_enrolments e JOIN homework h ON h.class_id = e.class_id AND h.due_date >= $3::date - 14 AND h.due_date < $3::date
       AND EXISTS (SELECT 1 FROM homework_done x WHERE x.homework_id = h.id)
      LEFT JOIN homework_done d ON d.homework_id = h.id AND d.learner_id = e.learner_id
     WHERE e.learner_id = ANY($1) AND e.school_id = $2 AND e.status = 'active' GROUP BY 1`, [learnerIds, schoolId, today])
  for (const r of homework) Object.assign(of.get(r.learner_id)!, { homeworkSet: r.set, homeworkMissed: r.missed })
  return [...of.values()].filter((x) => x.recent.length || x.subjects.length || x.homeworkSet)
}
