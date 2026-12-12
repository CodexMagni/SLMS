-- What the web and mobile apps need on top of the core rules: homework ticks, the documents checklist,
-- adding staff and learner logins by email, and read functions for screens that show names across tenants.

-- Documents the parent says they have ready. File upload replaces this later.
ALTER TABLE admissions ADD COLUMN documents TEXT[] NOT NULL DEFAULT '{}';

CREATE FUNCTION set_application_documents(p_admission_id UUID, p_documents TEXT[]) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE admissions SET documents = COALESCE(p_documents, '{}')
   WHERE id = p_admission_id AND applicant_id = auth.uid() AND status IN ('draft', 'submitted', 'under_review', 'info_required', 'waitlisted');
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found or already decided'; END IF;
END $$;

-- Homework a learner has finished, ticked by the learner or a guardian.
CREATE TABLE homework_done (
  homework_id UUID NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES learners(id),
  done_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (homework_id, learner_id)
);
ALTER TABLE homework_done ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_done ON homework_done FOR SELECT TO authenticated
  USING (is_guardian_of(learner_id) OR is_own_learner(learner_id)
         OR EXISTS (SELECT 1 FROM homework h WHERE h.id = homework_id AND (teaches_class(h.class_id) OR has_school_role(h.school_id, ARRAY['school_admin']::app_role[]))));
REVOKE ALL ON homework_done FROM anon, authenticated;
GRANT SELECT ON homework_done TO authenticated;

-- Returns whether the homework is now marked done.
CREATE FUNCTION toggle_homework(p_homework_id UUID, p_learner_id UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (is_guardian_of(p_learner_id) OR is_own_learner(p_learner_id)) OR NOT EXISTS (
    SELECT 1 FROM homework h JOIN learner_enrolments e ON e.class_id = h.class_id AND e.status = 'active'
     WHERE h.id = p_homework_id AND e.learner_id = p_learner_id) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  DELETE FROM homework_done WHERE homework_id = p_homework_id AND learner_id = p_learner_id;
  IF FOUND THEN RETURN false; END IF;
  INSERT INTO homework_done (homework_id, learner_id) VALUES (p_homework_id, p_learner_id);
  RETURN true;
END $$;

-- Staff sign up themselves, then an admin adds them by email.
CREATE FUNCTION add_staff(p_school_id UUID, p_email TEXT, p_role app_role) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user UUID;
BEGIN
  IF NOT has_school_role(p_school_id, ARRAY['school_admin']::app_role[]) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF p_role NOT IN ('school_admin', 'teacher', 'support_staff') THEN RAISE EXCEPTION 'Staff can be an administrator, teacher or support staff'; END IF;
  SELECT id INTO v_user FROM auth.users WHERE email = lower(btrim(p_email));
  IF v_user IS NULL THEN RAISE EXCEPTION 'No account uses that email. Ask them to create one first.'; END IF;
  INSERT INTO school_members (school_id, user_id, role) VALUES (p_school_id, v_user, p_role)
  ON CONFLICT (school_id, user_id, role) DO UPDATE SET is_active = true;
  PERFORM log_action(p_school_id, 'staff.added', v_user, jsonb_build_object('role', p_role));
  RETURN v_user;
END $$;

CREATE FUNCTION remove_staff(p_school_id UUID, p_user_id UUID, p_role app_role) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT has_school_role(p_school_id, ARRAY['school_admin']::app_role[]) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF p_user_id = auth.uid() AND p_role = 'school_admin' THEN RAISE EXCEPTION 'You cannot remove yourself as administrator'; END IF;
  UPDATE school_members SET is_active = false WHERE school_id = p_school_id AND user_id = p_user_id AND role = p_role;
  PERFORM log_action(p_school_id, 'staff.removed', p_user_id, jsonb_build_object('role', p_role));
END $$;

-- Gives an admitted learner their own login, using an account they created.
CREATE FUNCTION set_learner_login(p_learner_id UUID, p_email TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_school UUID; v_user UUID;
BEGIN
  SELECT school_id INTO v_school FROM learners WHERE id = p_learner_id;
  IF v_school IS NULL OR NOT has_school_role(v_school, ARRAY['school_admin']::app_role[]) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT id INTO v_user FROM auth.users WHERE email = lower(btrim(p_email));
  IF v_user IS NULL THEN RAISE EXCEPTION 'No account uses that email. Ask the learner to create one first.'; END IF;
  IF EXISTS (SELECT 1 FROM learners WHERE user_id = v_user AND id <> p_learner_id) THEN RAISE EXCEPTION 'That account already belongs to another learner'; END IF;
  UPDATE learners SET user_id = v_user WHERE id = p_learner_id;
  INSERT INTO school_members (school_id, user_id, role) VALUES (v_school, v_user, 'learner') ON CONFLICT (school_id, user_id, role) DO UPDATE SET is_active = true;
  PERFORM log_action(v_school, 'learner.login_set', p_learner_id);
END $$;

-- The signed-in person, with the email that auth.users keeps private.
CREATE FUNCTION my_profile() RETURNS TABLE (id UUID, email TEXT, first_name TEXT, surname TEXT, is_parent BOOLEAN, is_platform_admin BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, u.email, p.first_name, p.surname, p.is_parent, is_platform_admin()
    FROM profiles p JOIN auth.users u ON u.id = p.id WHERE p.id = auth.uid();
$$;

-- A parent's own applications, with the school's name (the parent is not yet a member there).
CREATE FUNCTION my_applications() RETURNS TABLE (
  id UUID, school_id UUID, school_name TEXT, application_number TEXT, student_number TEXT, student_number_status scn_status,
  first_name TEXT, surname TEXT, date_of_birth DATE, grade_level INT, year INT, application_type TEXT,
  status application_status, decision_reason TEXT, submitted_at TIMESTAMPTZ, documents TEXT[], applicant_name TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id, s.id, s.name, a.application_number, l.student_number, l.student_number_status, l.first_name, l.surname, l.date_of_birth,
         g.level, y.year, a.application_type, a.status, a.decision_reason, a.submitted_at, a.documents, concat_ws(' ', p.first_name, p.surname)
    FROM admissions a JOIN learners l ON l.id = a.learner_id JOIN schools s ON s.id = a.school_id
    JOIN grades g ON g.id = a.grade_id JOIN academic_years y ON y.id = a.academic_year_id JOIN profiles p ON p.id = a.applicant_id
   WHERE a.applicant_id = auth.uid() AND a.status <> 'draft'
   ORDER BY a.submitted_at DESC;
$$;

-- Applications to one school, for its admissions staff, with each parent's name.
CREATE FUNCTION school_admissions(p_school_id UUID) RETURNS TABLE (
  id UUID, school_id UUID, school_name TEXT, application_number TEXT, student_number TEXT, student_number_status scn_status,
  first_name TEXT, surname TEXT, date_of_birth DATE, grade_level INT, year INT, application_type TEXT,
  status application_status, decision_reason TEXT, submitted_at TIMESTAMPTZ, documents TEXT[], applicant_name TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT has_permission(p_school_id, 'admissions') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY
  SELECT a.id, s.id, s.name, a.application_number, l.student_number, l.student_number_status, l.first_name, l.surname, l.date_of_birth,
         g.level, y.year, a.application_type, a.status, a.decision_reason, a.submitted_at, a.documents, concat_ws(' ', p.first_name, p.surname)
    FROM admissions a JOIN learners l ON l.id = a.learner_id JOIN schools s ON s.id = a.school_id
    JOIN grades g ON g.id = a.grade_id JOIN academic_years y ON y.id = a.academic_year_id JOIN profiles p ON p.id = a.applicant_id
   WHERE a.school_id = p_school_id AND a.status <> 'draft'
   ORDER BY a.submitted_at DESC;
END $$;

-- Classes with their class teacher's name and how full they are, for anyone in the school.
CREATE FUNCTION school_classes(p_school_id UUID) RETURNS TABLE (
  id UUID, name TEXT, academic_year_id UUID, year INT, grade_id UUID, grade_level INT, capacity INT, class_teacher_id UUID, class_teacher TEXT, enrolled INT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_school_member(p_school_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY
  SELECT c.id, c.name, y.id, y.year, g.id, g.level, c.capacity, c.class_teacher_id, NULLIF(concat_ws(' ', p.first_name, p.surname), ''),
         (SELECT count(*)::int FROM learner_enrolments e WHERE e.class_id = c.id AND e.status = 'active')
    FROM classes c JOIN academic_years y ON y.id = c.academic_year_id JOIN grades g ON g.id = c.grade_id LEFT JOIN profiles p ON p.id = c.class_teacher_id
   WHERE c.school_id = p_school_id ORDER BY y.year, g.level, c.name;
END $$;

-- Staff and their roles, for the school's administrators.
CREATE FUNCTION school_staff(p_school_id UUID) RETURNS TABLE (user_id UUID, name TEXT, email TEXT, role app_role)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT has_school_role(p_school_id, ARRAY['school_admin']::app_role[]) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY
  SELECT m.user_id, NULLIF(concat_ws(' ', p.first_name, p.surname), ''), u.email, m.role
    FROM school_members m JOIN profiles p ON p.id = m.user_id JOIN auth.users u ON u.id = m.user_id
   WHERE m.school_id = p_school_id AND m.is_active AND m.role IN ('school_admin', 'teacher', 'support_staff')
   ORDER BY m.role, p.first_name;
END $$;

-- Every school and school application, for the platform team.
CREATE FUNCTION platform_schools() RETURNS TABLE (
  id UUID, kind TEXT, name TEXT, province TEXT, school_type TEXT, status TEXT, school_code TEXT, learners INT, contact_email TEXT, applicant_name TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY
  SELECT a.id, 'application', a.name, a.province, a.school_type, a.status, NULL::text, 0, a.contact_email, NULLIF(concat_ws(' ', p.first_name, p.surname), '')
    FROM school_applications a JOIN profiles p ON p.id = a.applicant_id WHERE a.status IN ('pending', 'rejected')
  UNION ALL
  SELECT s.id, 'school', s.name, s.province, s.school_type, s.status::text, s.school_code,
         (SELECT count(*)::int FROM learners l WHERE l.school_id = s.id), NULL, NULL
    FROM schools s
  ORDER BY 3;
END $$;

REVOKE EXECUTE ON FUNCTION set_application_documents(UUID, TEXT[]), toggle_homework(UUID, UUID), add_staff(UUID, TEXT, app_role), remove_staff(UUID, UUID, app_role),
  set_learner_login(UUID, TEXT), my_profile(), my_applications(), school_admissions(UUID), school_classes(UUID), school_staff(UUID), platform_schools() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_application_documents(UUID, TEXT[]), toggle_homework(UUID, UUID), add_staff(UUID, TEXT, app_role), remove_staff(UUID, UUID, app_role),
  set_learner_login(UUID, TEXT), my_profile(), my_applications(), school_admissions(UUID), school_classes(UUID), school_staff(UUID), platform_schools() TO authenticated;
