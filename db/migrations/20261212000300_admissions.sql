-- Phase 6: learners, applications, AP and SCN numbers, enrolment on approval.
CREATE SEQUENCE learner_identity_seq START 100000001 NO CYCLE;

CREATE TABLE learners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES schools(id), -- empty until admitted
  user_id UUID UNIQUE REFERENCES profiles(id), -- empty until the learner gets a login
  student_number TEXT UNIQUE CHECK (student_number ~ '^SCN[0-9]{9}$'),
  student_number_status scn_status,
  first_name TEXT NOT NULL, middle_name TEXT, surname TEXT NOT NULL,
  date_of_birth DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((student_number IS NULL) = (student_number_status IS NULL))
);
CREATE INDEX ON learners (school_id);

CREATE TABLE learner_guardians (
  learner_id UUID NOT NULL REFERENCES learners(id),
  guardian_id UUID NOT NULL REFERENCES profiles(id),
  relationship TEXT NOT NULL DEFAULT 'parent',
  is_verified BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (learner_id, guardian_id)
);
CREATE INDEX ON learner_guardians (guardian_id);

-- POPIA: who consented to the processing of a child's information, when, and to which notice.
CREATE TABLE consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id UUID NOT NULL REFERENCES learners(id),
  guardian_id UUID NOT NULL REFERENCES profiles(id),
  notice_version TEXT NOT NULL,
  given_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE admissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  learner_id UUID NOT NULL REFERENCES learners(id),
  applicant_id UUID NOT NULL REFERENCES profiles(id),
  application_number TEXT UNIQUE CHECK (application_number ~ '^AP[0-9]{9}$'),
  academic_year_id UUID NOT NULL,
  grade_id UUID NOT NULL,
  application_type TEXT NOT NULL CHECK (application_type IN ('new', 'transfer')),
  status application_status NOT NULL DEFAULT 'draft',
  decision_reason TEXT,
  submitted_at TIMESTAMPTZ, decided_at TIMESTAMPTZ,
  decided_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES academic_years (id, school_id),
  FOREIGN KEY (grade_id, school_id) REFERENCES grades (id, school_id),
  CHECK (status = 'draft' OR application_number IS NOT NULL)
);
CREATE INDEX ON admissions (school_id, status);
CREATE INDEX ON admissions (applicant_id);
CREATE INDEX ON admissions (learner_id);

CREATE TABLE admission_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admission_id UUID NOT NULL REFERENCES admissions(id),
  from_status application_status, to_status application_status NOT NULL,
  changed_by UUID, reason TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON admission_history (admission_id);
CREATE TRIGGER admission_history_append_only BEFORE UPDATE OR DELETE ON admission_history FOR EACH ROW EXECUTE FUNCTION block_changes();

CREATE TABLE learner_enrolments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL,
  learner_id UUID NOT NULL REFERENCES learners(id),
  class_id UUID NOT NULL,
  academic_year_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'moved', 'completed', 'left')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (class_id, school_id) REFERENCES classes (id, school_id),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES academic_years (id, school_id)
);
-- One ACTIVE enrolment per learner per year; class moves keep the old row as history.
CREATE UNIQUE INDEX one_active_enrolment ON learner_enrolments (learner_id, academic_year_id) WHERE status = 'active';
CREATE INDEX ON learner_enrolments (class_id) WHERE status = 'active';

CREATE FUNCTION protect_student_number() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.student_number IS NOT NULL AND NEW.student_number IS DISTINCT FROM OLD.student_number THEN
    RAISE EXCEPTION 'student_number cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER protect_scn BEFORE UPDATE ON learners FOR EACH ROW EXECUTE FUNCTION protect_student_number();

CREATE FUNCTION is_guardian_of(p_learner UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM learner_guardians g JOIN learners l ON l.id = g.learner_id LEFT JOIN schools s ON s.id = l.school_id
     WHERE g.learner_id = p_learner AND g.guardian_id = auth.uid() AND (l.school_id IS NULL OR s.status = 'active'));
$$;
CREATE FUNCTION is_own_learner(p_learner UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM learners l JOIN schools s ON s.id = l.school_id
                  WHERE l.id = p_learner AND l.user_id = auth.uid() AND s.status = 'active');
$$;
-- Admissions staff see a learner once that learner has been submitted to their school.
CREATE FUNCTION is_applicant_to_my_school(p_learner UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM admissions a WHERE a.learner_id = p_learner AND a.status <> 'draft' AND has_permission(a.school_id, 'admissions'));
$$;

CREATE FUNCTION start_application(p_school_id UUID, p_academic_year_id UUID, p_grade_id UUID, p_type TEXT,
  p_learner_id UUID DEFAULT NULL, p_first_name TEXT DEFAULT NULL, p_surname TEXT DEFAULT NULL, p_date_of_birth DATE DEFAULT NULL) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_learner UUID := p_learner_id; v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF NOT EXISTS (SELECT 1 FROM list_open_grades(p_school_id) o WHERE o.academic_year_id = p_academic_year_id AND o.grade_id = p_grade_id) THEN
    RAISE EXCEPTION 'This grade is not open for applications';
  END IF;
  IF v_learner IS NULL THEN
    INSERT INTO learners (first_name, surname, date_of_birth) VALUES (p_first_name, p_surname, p_date_of_birth) RETURNING id INTO v_learner;
    INSERT INTO learner_guardians (learner_id, guardian_id) VALUES (v_learner, auth.uid());
  ELSIF NOT is_guardian_of(v_learner) THEN
    RAISE EXCEPTION 'Learner not found';
  END IF;
  INSERT INTO admissions (school_id, learner_id, applicant_id, academic_year_id, grade_id, application_type)
  VALUES (p_school_id, v_learner, auth.uid(), p_academic_year_id, p_grade_id, p_type) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION submit_application(p_admission_id UUID, p_notice_version TEXT)
RETURNS TABLE (application_number TEXT, student_number TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_learner UUID; v_digits TEXT;
BEGIN
  IF COALESCE(btrim(p_notice_version), '') = '' THEN RAISE EXCEPTION 'Consent is required'; END IF;
  SELECT a.learner_id INTO v_learner FROM admissions a
   WHERE a.id = p_admission_id AND a.status = 'draft' AND a.applicant_id = auth.uid()
     AND EXISTS (SELECT 1 FROM learner_guardians g WHERE g.learner_id = a.learner_id AND g.guardian_id = auth.uid())
     FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found, not yours, or already submitted'; END IF;

  v_digits := lpad(nextval('learner_identity_seq')::text, 9, '0');
  UPDATE admissions a SET application_number = 'AP' || v_digits, status = 'submitted', submitted_at = now() WHERE a.id = p_admission_id;
  UPDATE learners l SET student_number = COALESCE(l.student_number, 'SCN' || v_digits), student_number_status = 'reserved'
   WHERE l.id = v_learner AND l.student_number_status IS DISTINCT FROM 'active';
  INSERT INTO consents (learner_id, guardian_id, notice_version) VALUES (v_learner, auth.uid(), p_notice_version);
  INSERT INTO admission_history (admission_id, from_status, to_status, changed_by) VALUES (p_admission_id, 'draft', 'submitted', auth.uid());
  RETURN QUERY SELECT a.application_number, l.student_number FROM admissions a JOIN learners l ON l.id = a.learner_id WHERE a.id = p_admission_id;
END $$;

-- Shared by every status change after submission: locks the row, checks it is still open, writes history and audit.
CREATE FUNCTION change_admission_status(p_admission_id UUID, p_to application_status, p_reason TEXT) RETURNS admissions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a admissions;
BEGIN
  SELECT * INTO a FROM admissions WHERE id = p_admission_id FOR UPDATE;
  IF NOT FOUND OR a.status NOT IN ('submitted', 'under_review', 'info_required', 'waitlisted') THEN
    RAISE EXCEPTION 'Application not found or already decided';
  END IF;
  UPDATE admissions SET status = p_to, decision_reason = NULLIF(btrim(p_reason), ''),
         decided_at = CASE WHEN p_to IN ('approved', 'rejected') THEN now() END,
         decided_by = CASE WHEN p_to IN ('approved', 'rejected') THEN auth.uid() END
   WHERE id = a.id;
  INSERT INTO admission_history (admission_id, from_status, to_status, changed_by, reason) VALUES (a.id, a.status, p_to, auth.uid(), NULLIF(btrim(p_reason), ''));
  PERFORM log_action(a.school_id, 'admission.' || p_to, a.id, jsonb_build_object('from', a.status));
  RETURN a;
END $$;

-- A number is voided only when no other application for the same child is open or approved.
CREATE FUNCTION void_unused_scn(p_learner UUID) RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE learners l SET student_number_status = 'void'
   WHERE l.id = p_learner AND l.student_number_status = 'reserved'
     AND NOT EXISTS (SELECT 1 FROM admissions a WHERE a.learner_id = l.id AND a.status IN ('submitted', 'under_review', 'info_required', 'waitlisted', 'approved'));
$$;

CREATE FUNCTION require_admissions_access(p_admission_id UUID) RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM admissions a WHERE a.id = p_admission_id AND has_permission(a.school_id, 'admissions')) THEN RAISE EXCEPTION 'Not allowed'; END IF;
END $$;

CREATE FUNCTION place_in_class(p_learner UUID, p_class UUID) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c classes;
BEGIN
  SELECT * INTO c FROM classes WHERE id = p_class FOR UPDATE; -- the lock stops two approvals taking the last place
  IF (SELECT count(*) FROM learner_enrolments e WHERE e.class_id = c.id AND e.status = 'active') >= c.capacity THEN RAISE EXCEPTION 'Class % is full', c.name; END IF;
  UPDATE learner_enrolments SET status = 'moved' WHERE learner_id = p_learner AND academic_year_id = c.academic_year_id AND status = 'active';
  INSERT INTO learner_enrolments (school_id, learner_id, class_id, academic_year_id) VALUES (c.school_id, p_learner, c.id, c.academic_year_id);
END $$;

CREATE FUNCTION approve_application(p_admission_id UUID, p_class_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a admissions;
BEGIN
  PERFORM require_admissions_access(p_admission_id);
  a := change_admission_status(p_admission_id, 'approved', NULL);
  IF NOT EXISTS (SELECT 1 FROM classes c WHERE c.id = p_class_id AND c.school_id = a.school_id AND c.grade_id = a.grade_id AND c.academic_year_id = a.academic_year_id) THEN
    RAISE EXCEPTION 'Choose a class in the grade and year applied for';
  END IF;
  UPDATE learners SET school_id = a.school_id, student_number_status = 'active' WHERE id = a.learner_id;
  UPDATE learner_guardians SET is_verified = true WHERE learner_id = a.learner_id AND guardian_id = a.applicant_id;
  INSERT INTO school_members (school_id, user_id, role) VALUES (a.school_id, a.applicant_id, 'parent') ON CONFLICT DO NOTHING;
  PERFORM place_in_class(a.learner_id, p_class_id);
END $$;

CREATE FUNCTION reject_application(p_admission_id UUID, p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a admissions;
BEGIN
  PERFORM require_admissions_access(p_admission_id);
  IF COALESCE(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  a := change_admission_status(p_admission_id, 'rejected', p_reason);
  PERFORM void_unused_scn(a.learner_id);
END $$;

CREATE FUNCTION review_application(p_admission_id UUID, p_status application_status, p_message TEXT DEFAULT NULL) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM require_admissions_access(p_admission_id);
  IF p_status NOT IN ('under_review', 'info_required', 'waitlisted') THEN RAISE EXCEPTION 'Use the approve or reject function'; END IF;
  IF p_status = 'info_required' AND COALESCE(btrim(p_message), '') = '' THEN RAISE EXCEPTION 'Say what is missing'; END IF;
  PERFORM change_admission_status(p_admission_id, p_status, p_message);
END $$;

CREATE FUNCTION withdraw_application(p_admission_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a admissions;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM admissions x WHERE x.id = p_admission_id AND x.applicant_id = auth.uid()) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  a := change_admission_status(p_admission_id, 'withdrawn', NULL);
  PERFORM void_unused_scn(a.learner_id);
END $$;

-- After an information request: back to submitted, with the same AP number.
CREATE FUNCTION resubmit_application(p_admission_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM admissions x WHERE x.id = p_admission_id AND x.applicant_id = auth.uid() AND x.status = 'info_required') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  PERFORM change_admission_status(p_admission_id, 'submitted', NULL);
END $$;

CREATE FUNCTION move_class(p_learner_id UUID, p_class_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_school UUID;
BEGIN
  SELECT c.school_id INTO v_school FROM classes c JOIN learners l ON l.school_id = c.school_id WHERE c.id = p_class_id AND l.id = p_learner_id;
  IF v_school IS NULL OR NOT has_school_role(v_school, ARRAY['school_admin']::app_role[]) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  PERFORM place_in_class(p_learner_id, p_class_id);
  PERFORM log_action(v_school, 'learner.class_moved', p_learner_id, jsonb_build_object('class_id', p_class_id));
END $$;

ALTER TABLE learners ENABLE ROW LEVEL SECURITY;
ALTER TABLE learner_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE admission_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE learner_enrolments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON learners, learner_guardians, consents, admissions, admission_history, learner_enrolments FROM anon, authenticated;
REVOKE ALL ON SEQUENCE learner_identity_seq FROM anon, authenticated;
GRANT SELECT ON learners, learner_guardians, consents, admissions, admission_history, learner_enrolments TO authenticated;

CREATE POLICY family_reads ON learners FOR SELECT TO authenticated USING (is_guardian_of(id) OR is_own_learner(id));
CREATE POLICY school_reads ON learners FOR SELECT TO authenticated
  USING (has_school_role(school_id, ARRAY['school_admin']::app_role[]) OR is_applicant_to_my_school(id));
CREATE POLICY read_links ON learner_guardians FOR SELECT TO authenticated
  USING (guardian_id = auth.uid() OR EXISTS (SELECT 1 FROM learners l WHERE l.id = learner_id AND has_school_role(l.school_id, ARRAY['school_admin']::app_role[])));
CREATE POLICY read_consents ON consents FOR SELECT TO authenticated
  USING (guardian_id = auth.uid() OR EXISTS (SELECT 1 FROM learners l WHERE l.id = learner_id AND has_school_role(l.school_id, ARRAY['school_admin']::app_role[])));
CREATE POLICY read_admissions ON admissions FOR SELECT TO authenticated
  USING (applicant_id = auth.uid() OR (status <> 'draft' AND has_permission(school_id, 'admissions')));
CREATE POLICY read_history ON admission_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM admissions a WHERE a.id = admission_id));
CREATE POLICY read_enrolments ON learner_enrolments FOR SELECT TO authenticated
  USING (has_school_role(school_id, ARRAY['school_admin']::app_role[]) OR is_guardian_of(learner_id) OR is_own_learner(learner_id));

REVOKE EXECUTE ON FUNCTION change_admission_status(UUID, application_status, TEXT), void_unused_scn(UUID), require_admissions_access(UUID), place_in_class(UUID, UUID),
  is_guardian_of(UUID), is_own_learner(UUID), is_applicant_to_my_school(UUID),
  start_application(UUID, UUID, UUID, TEXT, UUID, TEXT, TEXT, DATE), submit_application(UUID, TEXT), approve_application(UUID, UUID), reject_application(UUID, TEXT),
  review_application(UUID, application_status, TEXT), withdraw_application(UUID), resubmit_application(UUID), move_class(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION is_guardian_of(UUID), is_own_learner(UUID), is_applicant_to_my_school(UUID),
  start_application(UUID, UUID, UUID, TEXT, UUID, TEXT, TEXT, DATE), submit_application(UUID, TEXT), approve_application(UUID, UUID), reject_application(UUID, TEXT),
  review_application(UUID, application_status, TEXT), withdraw_application(UUID), resubmit_application(UUID), move_class(UUID, UUID) TO authenticated;
