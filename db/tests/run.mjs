// Runs every migration in an in-memory Postgres and checks the rules that must never break.
// The sign-in tables come from the first migration, exactly as on Neon.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { schoolYears } from '../../packages/shared/src/calendar.ts'

const db = new PGlite()
let passed = 0
const check = async (name, fn) => { await fn(); passed++; console.log('  ok  ' + name) }

await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated;
  -- Worst case: something grants everything to the API roles by default, so the migrations must take it back.
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;`)
const dir = new URL('../migrations/', import.meta.url)
for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const u = { owner: id(1), adminA: id(2), adminB: id(3), teacher: id(4), parent: id(5), stranger: id(6), learner: id(7), otherTeacher: id(8) }
for (const [k, v] of Object.entries(u)) await db.query(`INSERT INTO auth.users (id, email, password_hash, raw_user_meta_data) VALUES ($1, $2, 'x', $3)`, [v, `${k.toLowerCase()}@example.co.za`, { first_name: k, account_type: k === 'parent' || k === 'stranger' ? 'parent' : 'staff' }])
await db.query(`INSERT INTO platform_admins VALUES ($1)`, [u.owner])

/** Run SQL as a signed-in user, with RLS applied. */
const as = async (user, sql, params = []) => {
  await db.exec(`SELECT set_config('request.user_id', '${user}', false); SET ROLE authenticated;`)
  try { return (await db.query(sql, params)).rows } finally { await db.exec('RESET ROLE') }
}
const denied = (p, pattern) => assert.rejects(p, pattern)
const one = async (p) => Object.values((await p)[0])[0]

console.log('Foundation')
const open = (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`)).rows
await check('every table has RLS', () => assert.deepEqual(open, []))
await check('signed-out visitors can read and run nothing', async () => {
  const t = (await db.query(`SELECT relname FROM pg_class c WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r','v') AND has_table_privilege('anon', c.oid, 'SELECT')`)).rows
  const f = (await db.query(`SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prorettype <> 'trigger'::regtype AND has_function_privilege('anon', oid, 'EXECUTE')`)).rows
  assert.deepEqual([t, f], [[], []])
})
await check('a new parent is flagged without any school', async () => {
  assert.deepEqual(await as(u.parent, `SELECT is_parent FROM profiles`), [{ is_parent: true }])
  assert.deepEqual(await as(u.parent, `SELECT * FROM get_my_memberships()`), [])
})
const school = {}
for (const [k, admin] of [['A', u.adminA], ['B', u.adminB]]) {
  const app = await one(as(admin, `INSERT INTO school_applications (applicant_id, name, school_type, province, contact_email) VALUES ($1, $2, 'public', 'Gauteng', 'a@example.co.za') RETURNING id`, [admin, `School ${k}`]))
  await denied(as(admin, `SELECT approve_school($1)`, [app]), /Not allowed/)
  school[k] = await one(as(u.owner, `SELECT approve_school($1)`, [app]))
}
await check("School A's admin sees only School A", async () => assert.deepEqual(await as(u.adminA, `SELECT name FROM schools`), [{ name: 'School A' }]))
await check('an admin cannot change status, grant roles or forge the audit log', async () => {
  await denied(as(u.adminA, `UPDATE schools SET status = 'active'`), /permission denied/)
  await denied(as(u.adminA, `INSERT INTO school_members (school_id, user_id, role) VALUES ('${school.B}', '${u.adminA}', 'school_admin')`), /permission denied/)
  await denied(as(u.adminA, `SELECT log_action(NULL, 'fake', NULL)`), /permission denied/)
})

console.log('Calendar')
await check('national dates match the apps', async () => {
  for (const y of Object.values(schoolYears)) {
    const terms = (await db.query(`SELECT number, start_date::text AS start, end_date::text AS end FROM national_terms WHERE year = ${y.year} ORDER BY number`)).rows
    assert.deepEqual(terms, y.terms.map((t) => ({ number: t.number, start: t.start, end: t.end })))
    const hol = (await db.query(`SELECT date::text, name, kind FROM national_holidays WHERE extract(year FROM date) = ${y.year} ORDER BY national_holidays.date`)).rows
    assert.deepEqual(hol, y.holidays)
  }
})
const year = await one(as(u.adminA, `SELECT create_academic_year($1, 2028)`, [school.A]))
await check('a new school year arrives with four terms', async () => assert.equal(await one(as(u.adminA, `SELECT count(*)::int FROM academic_terms`)), 4))
await check("admins cannot touch another school's calendar", () => denied(as(u.adminA, `INSERT INTO school_events (school_id, date, title) VALUES ($1, '2028-02-01', 'x')`, [school.B]), /row-level security/))

console.log('Admissions')
await as(u.adminA, `UPDATE academic_years SET admissions_open = true`)
const grade = await one(as(u.adminA, `INSERT INTO grades (school_id, level) VALUES ($1, 0) RETURNING id`, [school.A]))
const mkClass = (name, cap) => one(as(u.adminA, `INSERT INTO classes (school_id, academic_year_id, grade_id, name, capacity) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [school.A, year, grade, name, cap]))
const classA = await mkClass('R-A', 1), classB = await mkClass('R-B', 30)
await check('a parent with no school can find one with places', async () => {
  assert.deepEqual(await as(u.parent, `SELECT name FROM list_open_schools()`), [{ name: 'School A' }])
  assert.deepEqual(await as(u.parent, `SELECT * FROM schools`), [])
})
const start = (who, first) => one(as(who, `SELECT start_application($1, $2, $3, 'new', NULL, $4, 'Mokoena', '2022-03-14')`, [school.A, year, grade, first]))
const submit = (who, a) => as(who, `SELECT * FROM submit_application($1, 'v1')`, [a]).then((r) => r[0])
const app1 = await start(u.parent, 'Kabelo')
await check('the school cannot see a draft', async () => assert.deepEqual(await as(u.adminA, `SELECT * FROM admissions`), []))
await check('only the applicant can submit', () => denied(submit(u.stranger, app1), /not yours/))
const n1 = await submit(u.parent, app1)
await check('AP and SCN share the same digits', () => assert.equal(n1.application_number.slice(2), n1.student_number.slice(3)))
await check('submitting twice fails and changes nothing', async () => {
  await denied(submit(u.parent, app1), /already submitted/)
  assert.equal(await one(as(u.parent, `SELECT application_number FROM admissions`)), n1.application_number)
})
await check('consent is recorded', async () => assert.equal(await one(as(u.parent, `SELECT count(*)::int FROM consents`)), 1))
await check('other parents and schools see nothing', async () => {
  for (const who of [u.stranger, u.adminB]) for (const t of ['admissions', 'learners', 'admission_history', 'consents']) assert.deepEqual(await as(who, `SELECT * FROM ${t}`), [], t)
})
await check('another school cannot approve', () => denied(as(u.adminB, `SELECT approve_application($1, $2)`, [app1, classA]), /Not allowed/))
const learner1 = await one(as(u.parent, `SELECT id FROM learners`))
const app1b = await one(as(u.parent, `SELECT start_application($1, $2, $3, 'new', $4)`, [school.A, year, grade, learner1]))
const n1b = await submit(u.parent, app1b)
await check("a second application keeps the child's SCN", () => { assert.equal(n1b.student_number, n1.student_number); assert.notEqual(n1b.application_number, n1.application_number) })
await check('rejecting one of two applications keeps the SCN reserved', async () => {
  await denied(as(u.adminA, `SELECT reject_application($1, '  ')`, [app1b]), /reason/)
  await as(u.adminA, `SELECT reject_application($1, 'Duplicate')`, [app1b])
  assert.equal(await one(as(u.parent, `SELECT student_number_status FROM learners`)), 'reserved')
})
await check('a decided application cannot be reset', () => denied(submit(u.parent, app1b), /already submitted/))
await check('approval activates the same SCN, links the parent and enrols', async () => {
  await as(u.adminA, `SELECT approve_application($1, $2)`, [app1, classA])
  assert.deepEqual(await as(u.parent, `SELECT student_number, student_number_status FROM learners`), [{ student_number: n1.student_number, student_number_status: 'active' }])
  assert.deepEqual(await as(u.parent, `SELECT role FROM get_my_memberships()`), [{ role: 'parent' }])
  assert.equal(await one(as(u.parent, `SELECT count(*)::int FROM learner_enrolments`)), 1)
})
const app2 = await start(u.stranger, 'Aisha'); await submit(u.stranger, app2)
await check('a full class refuses, and the approval is undone', async () => {
  await denied(as(u.adminA, `SELECT approve_application($1, $2)`, [app2, classA]), /full/)
  assert.equal(await one(as(u.stranger, `SELECT status FROM admissions`)), 'submitted')
})
await check('withdrawing the only application voids its SCN', async () => {
  await as(u.stranger, `SELECT withdraw_application($1)`, [app2])
  assert.equal(await one(as(u.stranger, `SELECT student_number_status FROM learners`)), 'void')
})
await check('a student number can never be changed', () => denied(db.query(`UPDATE learners SET student_number = 'SCN000000001' WHERE id = $1`, [learner1]), /cannot be changed/))
await check('history is append-only', () => denied(db.query(`DELETE FROM admission_history`), /append-only/))
await check('a class move keeps the old enrolment', async () => {
  await as(u.adminA, `SELECT move_class($1, $2)`, [learner1, classB])
  assert.deepEqual((await as(u.parent, `SELECT status FROM learner_enrolments ORDER BY status`)).map((r) => r.status), ['active', 'moved'])
})

console.log('Classroom')
const subject = await one(as(u.adminA, `INSERT INTO subjects (school_id, name) VALUES ($1, 'Mathematics') RETURNING id`, [school.A]))
const term = await one(as(u.adminA, `SELECT id FROM academic_terms WHERE number = 1`))
await db.query(`INSERT INTO school_members (school_id, user_id, role) VALUES ($1, $2, 'teacher'), ($1, $3, 'teacher')`, [school.A, u.teacher, u.otherTeacher])
await as(u.adminA, `INSERT INTO teacher_assignments VALUES ($1, $2, $3, $4)`, [school.A, u.teacher, classB, subject])
await check('teachers see only learners in their classes', async () => {
  assert.equal((await as(u.teacher, `SELECT * FROM learners`)).length, 1)
  assert.equal((await as(u.otherTeacher, `SELECT * FROM learners`)).length, 0)
})
const mkAssessment = (name, max, weight) => one(as(u.teacher, `INSERT INTO assessments (school_id, class_id, subject_id, term_id, name, date, maximum_mark, weight) VALUES ($1, $2, $3, $4, $5, '2028-02-01', $6, $7) RETURNING id`, [school.A, classB, subject, term, name, max, weight]))
const as1 = await mkAssessment('Test', 100, 25), as2 = await mkAssessment('Assignment', 50, 25), as3 = await mkAssessment('Exam', 100, 50)
const mark = (who, a, v, reason = null) => as(who, `SELECT save_mark($1, $2, $3, $4)`, [a, learner1, v, reason])
await check('55 out of 50 is rejected', () => denied(mark(u.teacher, as2, 55), /above the maximum/))
await check('only the assigned teacher can enter marks', async () => { await denied(mark(u.otherTeacher, as1, 50), /Not allowed/); await denied(mark(u.parent, as1, 100), /Not allowed/) })
await mark(u.teacher, as1, 78); await mark(u.teacher, as2, 42); await mark(u.teacher, as3, 81)
await check('drafts are hidden from parents', async () => assert.deepEqual(await as(u.parent, `SELECT * FROM marks`), []))
await check('published marks give the weighted term mark', async () => {
  await as(u.teacher, `SELECT publish_marks($1)`, [[as1, as2, as3]])
  assert.equal(Number(await one(as(u.parent, `SELECT term_mark FROM term_subject_results`))), 81)
})
await check('changing a published mark needs a reason and is logged', async () => {
  await denied(mark(u.teacher, as1, 80), /reason/)
  await mark(u.teacher, as1, 80, 'Re-marked')
  assert.deepEqual(await as(u.adminA, `SELECT old_mark::int AS a, new_mark::int AS b, reason FROM mark_changes`), [{ a: 78, b: 80, reason: 'Re-marked' }])
})
await check('a register saves in one call, for this class only', async () => {
  assert.equal(await one(as(u.teacher, `SELECT save_register($1, '2028-02-01', $2)`, [classB, { [learner1]: 'absent' }])), 1)
  await denied(as(u.teacher, `SELECT save_register($1, '2028-02-01', $2)`, [classB, { [u.parent]: 'absent' }]), /not in this class/)
  assert.equal(await one(as(u.parent, `SELECT status FROM attendance`)), 'absent')
})
console.log('App')
await check('auth.users is private', () => denied(as(u.parent, `SELECT email FROM auth.users`), /permission denied/))
await check('my_profile shows only me, with my email', async () =>
  assert.deepEqual(await as(u.parent, `SELECT email, is_parent, is_platform_admin FROM my_profile()`), [{ email: 'parent@example.co.za', is_parent: true, is_platform_admin: false }]))
await check('a parent sees their applications with the school name', async () =>
  assert.deepEqual((await as(u.parent, `SELECT school_name, status FROM my_applications() ORDER BY status`)).map((r) => r.school_name), ['School A', 'School A']))
await check('only admissions staff list a school\'s applications', async () => {
  assert.equal((await as(u.adminA, `SELECT * FROM school_admissions($1)`, [school.A])).length, 3)
  await denied(as(u.adminB, `SELECT * FROM school_admissions($1)`, [school.A]), /Not allowed/)
  await denied(as(u.teacher, `SELECT * FROM school_admissions($1)`, [school.A]), /Not allowed/)
})
await check('admins add staff by email, strangers cannot', async () => {
  await denied(as(u.adminB, `SELECT add_staff($1, 'stranger@example.co.za', 'teacher')`, [school.A]), /Not allowed/)
  await denied(as(u.adminA, `SELECT add_staff($1, 'nobody@example.co.za', 'teacher')`, [school.A]), /No account/)
  await denied(as(u.adminA, `SELECT add_staff($1, 'stranger@example.co.za', 'parent')`, [school.A]), /administrator, teacher/)
  await as(u.adminA, `SELECT add_staff($1, ' Stranger@Example.co.za ', 'support_staff')`, [school.A])
  assert.ok((await as(u.adminA, `SELECT email, role FROM school_staff($1)`, [school.A])).some((r) => r.email === 'stranger@example.co.za' && r.role === 'support_staff'))
  await as(u.adminA, `SELECT remove_staff($1, $2, 'support_staff')`, [school.A, u.stranger])
  assert.ok(!(await as(u.adminA, `SELECT email FROM school_staff($1)`, [school.A])).some((r) => r.email === 'stranger@example.co.za'))
})
await check('members see class lists with teachers; outsiders do not', async () => {
  assert.equal((await as(u.parent, `SELECT * FROM school_classes($1)`, [school.A])).length, 2)
  await denied(as(u.adminB, `SELECT * FROM school_classes($1)`, [school.A]), /Not allowed/)
})
await check('only the platform team lists every school', async () => {
  assert.equal((await as(u.owner, `SELECT * FROM platform_schools() WHERE kind = 'school'`)).length, 2)
  await denied(as(u.adminA, `SELECT * FROM platform_schools()`), /Not allowed/)
})
const hw = await one(as(u.teacher, `INSERT INTO homework (school_id, class_id, subject_id, title, instructions, due_date) VALUES ($1, $2, $3, 'Fractions', 'Q1-12', '2028-02-03') RETURNING id`, [school.A, classB, subject]))
await check('a parent ticks homework done and the teacher sees it', async () => {
  await denied(as(u.stranger, `SELECT toggle_homework($1, $2)`, [hw, learner1]), /Not allowed/)
  await denied(as(u.teacher, `SELECT toggle_homework($1, $2)`, [hw, learner1]), /Not allowed/)
  assert.equal(await one(as(u.parent, `SELECT toggle_homework($1, $2)`, [hw, learner1])), true)
  assert.equal((await as(u.teacher, `SELECT * FROM homework_done`)).length, 1)
  assert.equal((await as(u.otherTeacher, `SELECT * FROM homework_done`)).length, 0)
  assert.equal(await one(as(u.parent, `SELECT toggle_homework($1, $2)`, [hw, learner1])), false)
})
await check('documents can be ticked while open, not after a decision', async () => {
  await denied(as(u.parent, `SELECT set_application_documents($1, $2)`, [app1, ['Proof of residence']]), /already decided/)
  await denied(as(u.stranger, `SELECT set_application_documents($1, $2)`, [app1, []]), /already decided/)
})
await check('an admin gives a learner a login', async () => {
  await denied(as(u.adminB, `SELECT set_learner_login($1, 'learner@example.co.za')`, [learner1]), /Not allowed/)
  await as(u.adminA, `SELECT set_learner_login($1, 'learner@example.co.za')`, [learner1])
  assert.deepEqual(await as(u.learner, `SELECT id FROM learners`), [{ id: learner1 }])
})
console.log('Early Support')
await check('teachers and admins of the school add and read notes; nobody else can', async () => {
  const note = (who) => as(who, `SELECT add_support_note($1, 'call', ' Phoned home ', '2028-02-10')`, [learner1])
  const id = await one(note(u.teacher))
  for (const who of [u.parent, u.learner, u.stranger, u.adminB, u.otherTeacher]) await denied(note(who), /Not allowed/)
  for (const who of [u.teacher, u.adminA]) assert.deepEqual((await as(who, `SELECT * FROM school_support_notes($1)`, [school.A])).map((r) => [r.body, r.followed_up]), [['Phoned home', false]])
  for (const who of [u.parent, u.learner, u.adminB]) await denied(as(who, `SELECT * FROM school_support_notes($1)`, [school.A]), /Not allowed/)
  await denied(as(u.parent, `SELECT finish_follow_up($1)`, [id]), /Not allowed/)
  await as(u.adminA, `SELECT finish_follow_up($1)`, [id])
  assert.equal((await as(u.teacher, `SELECT * FROM school_support_notes($1)`, [school.A]))[0].followed_up, true)
})
await check('support notes cannot be read or changed directly', async () => {
  for (const who of [u.parent, u.teacher, u.adminA]) await denied(as(who, `SELECT * FROM support_notes`), /permission denied/)
  await denied(as(u.adminA, `DELETE FROM support_notes`), /permission denied/)
  await denied(as(u.teacher, `SELECT can_support($1, $2)`, [school.A, learner1]), /permission denied/)
})
await check('only admins post announcements; only their school reads them', async () => {
  const post = (who) => as(who, `INSERT INTO announcements (school_id, title, body) VALUES ($1, 'Sports day', 'Friday')`, [school.A])
  await post(u.adminA)
  for (const who of [u.teacher, u.parent, u.adminB]) await denied(post(who), /row-level security/)
  for (const who of [u.teacher, u.parent, u.learner]) assert.equal((await as(who, `SELECT * FROM announcements`)).length, 1)
  for (const who of [u.adminB, u.stranger]) assert.equal((await as(who, `SELECT * FROM announcements`)).length, 0)
})
await check('suspending a school cuts off admins, teachers, parents and learners', async () => {
  await as(u.owner, `SELECT set_school_status($1, 'suspended')`, [school.A])
  for (const who of [u.adminA, u.teacher, u.parent, u.learner]) for (const t of ['learners', 'marks', 'attendance', 'schools', 'learner_enrolments']) assert.deepEqual(await as(who, `SELECT * FROM ${t}`), [], t)
})
console.log(`\n${passed} database checks passed`)
