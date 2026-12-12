-- Phase 8: teacher assignments, marks, attendance, homework.
CREATE TABLE teacher_assignments (
  school_id UUID NOT NULL, teacher_id UUID NOT NULL REFERENCES profiles(id),
  class_id UUID NOT NULL, subject_id UUID NOT NULL,
  PRIMARY KEY (teacher_id, class_id, subject_id),
  FOREIGN KEY (class_id, school_id) REFERENCES classes (id, school_id),
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id)
);
CREATE TABLE assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL, class_id UUID NOT NULL, subject_id UUID NOT NULL, term_id UUID NOT NULL,
  name TEXT NOT NULL, date DATE NOT NULL,
  maximum_mark NUMERIC(8,2) NOT NULL CHECK (maximum_mark > 0),
  weight NUMERIC(6,2) NOT NULL CHECK (weight > 0),
  UNIQUE (id, school_id),
  FOREIGN KEY (class_id, school_id) REFERENCES classes (id, school_id),
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id),
  FOREIGN KEY (term_id, school_id) REFERENCES academic_terms (id, school_id)
);
CREATE INDEX ON assessments (class_id, subject_id, term_id);
CREATE TABLE marks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL, assessment_id UUID NOT NULL, learner_id UUID NOT NULL REFERENCES learners(id),
  mark_obtained NUMERIC(8,2) NOT NULL CHECK (mark_obtained >= 0),
  published_at TIMESTAMPTZ, -- empty while the mark is a draft
  updated_by UUID NOT NULL REFERENCES profiles(id),
  UNIQUE (assessment_id, learner_id),
  FOREIGN KEY (assessment_id, school_id) REFERENCES assessments (id, school_id)
);
CREATE INDEX ON marks (learner_id);
CREATE TABLE mark_changes (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id UUID NOT NULL REFERENCES schools(id), mark_id UUID NOT NULL REFERENCES marks(id),
  old_mark NUMERIC(8,2) NOT NULL, new_mark NUMERIC(8,2) NOT NULL,
  changed_by UUID NOT NULL, reason TEXT NOT NULL, changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER mark_changes_append_only BEFORE UPDATE OR DELETE ON mark_changes FOR EACH ROW EXECUTE FUNCTION block_changes();
CREATE TABLE attendance (
  school_id UUID NOT NULL, class_id UUID NOT NULL, learner_id UUID NOT NULL REFERENCES learners(id),
  date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused', 'early_departure')),
  recorded_by UUID NOT NULL REFERENCES profiles(id),
  PRIMARY KEY (learner_id, date),
  FOREIGN KEY (class_id, school_id) REFERENCES classes (id, school_id)
);
CREATE INDEX ON attendance (class_id, date);
CREATE TABLE homework (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL, class_id UUID NOT NULL, subject_id UUID NOT NULL,
  title TEXT NOT NULL, instructions TEXT NOT NULL, due_date DATE NOT NULL,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  FOREIGN KEY (class_id, school_id) REFERENCES classes (id, school_id),
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id)
);
CREATE INDEX ON homework (class_id, due_date);

CREATE FUNCTION check_mark_limit() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_max NUMERIC;
BEGIN
  SELECT maximum_mark INTO v_max FROM assessments WHERE id = NEW.assessment_id;
  IF NEW.mark_obtained > v_max THEN RAISE EXCEPTION 'Mark % is above the maximum of %', trim_scale(NEW.mark_obtained), trim_scale(v_max); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER marks_limit BEFORE INSERT OR UPDATE ON marks FOR EACH ROW EXECUTE FUNCTION check_mark_limit();

CREATE FUNCTION teaches_class(p_class UUID, p_subject UUID DEFAULT NULL) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM teacher_assignments t WHERE t.class_id = p_class AND t.teacher_id = auth.uid()
                    AND (p_subject IS NULL OR t.subject_id = p_subject) AND has_school_role(t.school_id, ARRAY['teacher']::app_role[]));
$$;
CREATE FUNCTION teaches_learner(p_learner UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM learner_enrolments e WHERE e.learner_id = p_learner AND e.status = 'active' AND teaches_class(e.class_id));
$$;
CREATE FUNCTION in_my_family_class(p_class UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM learner_enrolments e WHERE e.class_id = p_class AND e.status = 'active' AND (is_guardian_of(e.learner_id) OR is_own_learner(e.learner_id)));
$$;

CREATE FUNCTION save_mark(p_assessment_id UUID, p_learner_id UUID, p_mark NUMERIC, p_reason TEXT DEFAULT NULL) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a assessments; m marks;
BEGIN
  SELECT * INTO a FROM assessments WHERE id = p_assessment_id;
  IF NOT FOUND OR NOT teaches_class(a.class_id, a.subject_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM learner_enrolments e WHERE e.learner_id = p_learner_id AND e.class_id = a.class_id AND e.status = 'active') THEN
    RAISE EXCEPTION 'Learner is not in this class';
  END IF;
  SELECT * INTO m FROM marks WHERE assessment_id = a.id AND learner_id = p_learner_id FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO marks (school_id, assessment_id, learner_id, mark_obtained, updated_by) VALUES (a.school_id, a.id, p_learner_id, p_mark, auth.uid());
  ELSIF m.mark_obtained <> p_mark THEN
    IF m.published_at IS NOT NULL THEN
      IF COALESCE(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'A reason is required to change a published mark'; END IF;
      INSERT INTO mark_changes (school_id, mark_id, old_mark, new_mark, changed_by, reason) VALUES (a.school_id, m.id, m.mark_obtained, p_mark, auth.uid(), btrim(p_reason));
    END IF;
    UPDATE marks SET mark_obtained = p_mark, updated_by = auth.uid() WHERE id = m.id;
  END IF;
END $$;

CREATE FUNCTION publish_marks(p_assessment_ids UUID[]) RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INT;
BEGIN
  IF EXISTS (SELECT 1 FROM unnest(p_assessment_ids) x LEFT JOIN assessments a ON a.id = x WHERE a.id IS NULL OR NOT teaches_class(a.class_id, a.subject_id)) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE marks SET published_at = now() WHERE assessment_id = ANY (p_assessment_ids) AND published_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- entries: {"<learner id>": "present", ...}, saved in one call
CREATE FUNCTION save_register(p_class_id UUID, p_date DATE, p_entries JSONB) RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INT;
BEGIN
  IF NOT teaches_class(p_class_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  INSERT INTO attendance (school_id, class_id, learner_id, date, status, recorded_by)
  SELECT e.school_id, e.class_id, e.learner_id, p_date, j.value, auth.uid()
    FROM jsonb_each_text(p_entries) j JOIN learner_enrolments e ON e.learner_id = j.key::uuid AND e.class_id = p_class_id AND e.status = 'active'
  ON CONFLICT (learner_id, date) DO UPDATE SET status = EXCLUDED.status, recorded_by = EXCLUDED.recorded_by;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> (SELECT count(*) FROM jsonb_object_keys(p_entries)) THEN RAISE EXCEPTION 'The register lists a learner who is not in this class'; END IF;
  RETURN n;
END $$;

-- security_invoker: the reader's own RLS decides which marks count.
CREATE VIEW term_subject_results WITH (security_invoker = true) AS
  SELECT m.learner_id, a.term_id, a.subject_id, round(sum(m.mark_obtained / a.maximum_mark * 100 * a.weight) / sum(a.weight), 1) AS term_mark
    FROM marks m JOIN assessments a ON a.id = m.assessment_id WHERE m.published_at IS NOT NULL GROUP BY 1, 2, 3;

ALTER TABLE teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE mark_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE homework ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON teacher_assignments, assessments, marks, mark_changes, attendance, homework, term_subject_results FROM anon, authenticated;
GRANT SELECT ON teacher_assignments, assessments, marks, mark_changes, attendance, homework, term_subject_results TO authenticated;
GRANT INSERT, DELETE ON teacher_assignments TO authenticated;
GRANT INSERT ON assessments TO authenticated;
GRANT INSERT, UPDATE, DELETE ON homework TO authenticated;

CREATE POLICY teacher_reads_learners ON learners FOR SELECT TO authenticated USING (teaches_learner(id));
CREATE POLICY teacher_reads_enrolments ON learner_enrolments FOR SELECT TO authenticated USING (teaches_class(class_id));
CREATE POLICY admins_manage ON teacher_assignments FOR ALL TO authenticated
  USING (has_school_role(school_id, ARRAY['school_admin']::app_role[])) WITH CHECK (has_school_role(school_id, ARRAY['school_admin']::app_role[]));
CREATE POLICY own_assignments ON teacher_assignments FOR SELECT TO authenticated USING (teacher_id = auth.uid());
CREATE POLICY read_assessments ON assessments FOR SELECT TO authenticated
  USING (has_school_role(school_id, ARRAY['school_admin']::app_role[]) OR teaches_class(class_id) OR in_my_family_class(class_id));
CREATE POLICY teacher_adds_assessments ON assessments FOR INSERT TO authenticated WITH CHECK (teaches_class(class_id, subject_id));
CREATE POLICY read_marks ON marks FOR SELECT TO authenticated USING (
  has_school_role(school_id, ARRAY['school_admin']::app_role[])
  OR EXISTS (SELECT 1 FROM assessments a WHERE a.id = assessment_id AND teaches_class(a.class_id, a.subject_id))
  OR (published_at IS NOT NULL AND (is_guardian_of(learner_id) OR is_own_learner(learner_id))));
CREATE POLICY read_mark_changes ON mark_changes FOR SELECT TO authenticated USING (has_school_role(school_id, ARRAY['school_admin']::app_role[]));
CREATE POLICY read_attendance ON attendance FOR SELECT TO authenticated
  USING (has_school_role(school_id, ARRAY['school_admin']::app_role[]) OR teaches_class(class_id) OR is_guardian_of(learner_id) OR is_own_learner(learner_id));
CREATE POLICY read_homework ON homework FOR SELECT TO authenticated
  USING (has_school_role(school_id, ARRAY['school_admin']::app_role[]) OR teaches_class(class_id) OR in_my_family_class(class_id));
CREATE POLICY teacher_manages_homework ON homework FOR ALL TO authenticated
  USING (teaches_class(class_id, subject_id)) WITH CHECK (teaches_class(class_id, subject_id) AND created_by = auth.uid());

REVOKE EXECUTE ON FUNCTION teaches_class(UUID, UUID), teaches_learner(UUID), in_my_family_class(UUID), save_mark(UUID, UUID, NUMERIC, TEXT), publish_marks(UUID[]), save_register(UUID, DATE, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION teaches_class(UUID, UUID), teaches_learner(UUID), in_my_family_class(UUID), save_mark(UUID, UUID, NUMERIC, TEXT), publish_marks(UUID[]), save_register(UUID, DATE, JSONB) TO authenticated;
