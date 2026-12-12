-- Phase 5: academic structure (admissions needs it) and the national school calendar.
CREATE TABLE national_years (
  year INT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('final', 'proposed')),
  source TEXT NOT NULL
);
CREATE TABLE national_terms (
  year INT NOT NULL REFERENCES national_years(year),
  number INT NOT NULL CHECK (number BETWEEN 1 AND 4),
  start_date DATE NOT NULL, end_date DATE NOT NULL CHECK (end_date > start_date),
  staff_start DATE, staff_end DATE,
  PRIMARY KEY (year, number)
);
CREATE TABLE national_holidays (
  date DATE PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('public', 'special'))
);

INSERT INTO national_years VALUES
  (2027, 'final', 'Government Gazette 52178, Notice 5902, 25 February 2025'),
  (2028, 'proposed', 'Government Gazette 53626, Notice 6792, 4 November 2025');
INSERT INTO national_terms VALUES
  (2027, 1, '2027-01-13', '2027-03-19', '2027-01-11', NULL),
  (2027, 2, '2027-04-06', '2027-06-25', NULL, NULL),
  (2027, 3, '2027-07-20', '2027-09-22', NULL, NULL),
  (2027, 4, '2027-10-05', '2027-12-08', NULL, '2027-12-10'),
  (2028, 1, '2028-01-12', '2028-03-17', '2028-01-10', NULL),
  (2028, 2, '2028-03-28', '2028-06-14', NULL, NULL),
  (2028, 3, '2028-07-11', '2028-09-22', NULL, NULL),
  (2028, 4, '2028-10-03', '2028-12-06', NULL, '2028-12-08');
INSERT INTO national_holidays VALUES
  ('2027-01-01', 'New Year''s Day', 'public'), ('2027-03-21', 'Human Rights Day', 'public'), ('2027-03-22', 'Public holiday', 'public'),
  ('2027-03-26', 'Good Friday', 'public'), ('2027-03-29', 'Family Day', 'public'), ('2027-04-26', 'Special school holiday', 'special'),
  ('2027-04-27', 'Freedom Day', 'public'), ('2027-05-01', 'Workers'' Day', 'public'), ('2027-06-16', 'Youth Day', 'public'),
  ('2027-08-09', 'National Women''s Day', 'public'), ('2027-09-24', 'Heritage Day', 'public'), ('2027-12-16', 'Day of Reconciliation', 'public'),
  ('2027-12-25', 'Christmas Day', 'public'), ('2027-12-26', 'Day of Goodwill', 'public'), ('2027-12-27', 'Public holiday', 'public'),
  ('2028-01-01', 'New Year''s Day', 'public'), ('2028-03-21', 'Human Rights Day', 'public'), ('2028-04-14', 'Good Friday', 'public'),
  ('2028-04-16', 'Easter Sunday', 'public'), ('2028-04-17', 'Family Day', 'public'), ('2028-04-27', 'Freedom Day', 'public'),
  ('2028-04-28', 'Special school holiday', 'special'), ('2028-05-01', 'Workers'' Day', 'public'), ('2028-06-16', 'Youth Day', 'public'),
  ('2028-08-09', 'National Women''s Day', 'public'), ('2028-09-24', 'Heritage Day', 'public'), ('2028-09-25', 'Public holiday', 'public'),
  ('2028-12-16', 'Day of Reconciliation', 'public'), ('2028-12-25', 'Christmas Day', 'public'), ('2028-12-26', 'Day of Goodwill', 'public');

CREATE TABLE academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  year INT NOT NULL,
  admissions_open BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (school_id, year), UNIQUE (id, school_id)
);
CREATE TABLE academic_terms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL,
  academic_year_id UUID NOT NULL,
  number INT NOT NULL,
  start_date DATE NOT NULL, end_date DATE NOT NULL CHECK (end_date > start_date),
  UNIQUE (academic_year_id, number), UNIQUE (id, school_id),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES academic_years (id, school_id)
);
CREATE TABLE grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  level INT NOT NULL CHECK (level BETWEEN 0 AND 12), -- 0 is Grade R
  admissions_open BOOLEAN NOT NULL DEFAULT true,
  learner_login BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (school_id, level), UNIQUE (id, school_id)
);
CREATE TABLE classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL,
  academic_year_id UUID NOT NULL,
  grade_id UUID NOT NULL,
  name TEXT NOT NULL,
  capacity INT NOT NULL CHECK (capacity > 0),
  class_teacher_id UUID REFERENCES profiles(id),
  UNIQUE (academic_year_id, name), UNIQUE (id, school_id),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES academic_years (id, school_id),
  FOREIGN KEY (grade_id, school_id) REFERENCES grades (id, school_id)
);
CREATE TABLE subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  name TEXT NOT NULL,
  UNIQUE (school_id, name), UNIQUE (id, school_id)
);
CREATE TABLE class_subjects (
  school_id UUID NOT NULL, class_id UUID NOT NULL, subject_id UUID NOT NULL,
  PRIMARY KEY (class_id, subject_id),
  FOREIGN KEY (class_id, school_id) REFERENCES classes (id, school_id),
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id)
);
CREATE TABLE school_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  date DATE NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  detail TEXT,
  audience TEXT NOT NULL DEFAULT 'Whole school'
);
CREATE INDEX ON school_events (school_id, date);

-- Setup wizard: create a school's year with the national term dates filled in. The school can edit them after.
CREATE FUNCTION create_academic_year(p_school_id UUID, p_year INT) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID;
BEGIN
  IF NOT has_school_role(p_school_id, ARRAY['school_admin']::app_role[]) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  INSERT INTO academic_years (school_id, year) VALUES (p_school_id, p_year) RETURNING id INTO v_id;
  INSERT INTO academic_terms (school_id, academic_year_id, number, start_date, end_date)
  SELECT p_school_id, v_id, t.number, t.start_date, t.end_date FROM national_terms t WHERE t.year = p_year;
  RETURN v_id;
END $$;

-- Parents are not members of a school before admission, so these expose only what they need to choose one.
CREATE FUNCTION list_open_schools() RETURNS TABLE (id UUID, name TEXT, province TEXT, district TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.name, s.province, s.district FROM schools s
   WHERE s.status = 'active' AND EXISTS (SELECT 1 FROM academic_years y WHERE y.school_id = s.id AND y.admissions_open) ORDER BY s.name;
$$;
CREATE FUNCTION list_open_grades(p_school_id UUID) RETURNS TABLE (academic_year_id UUID, year INT, grade_id UUID, level INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT y.id, y.year, g.id, g.level FROM schools s
    JOIN academic_years y ON y.school_id = s.id AND y.admissions_open
    JOIN grades g ON g.school_id = s.id AND g.admissions_open
   WHERE s.id = p_school_id AND s.status = 'active' ORDER BY y.year, g.level;
$$;

-- National dates are public information: every signed-in user reads them, nobody edits them from the apps.
-- School-owned tables follow two rules: members read, admins manage.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['national_years', 'national_terms', 'national_holidays'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY read_all ON %I FOR SELECT TO authenticated USING (true)', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON %I TO authenticated', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['academic_years', 'academic_terms', 'grades', 'classes', 'subjects', 'class_subjects', 'school_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY members_read ON %I FOR SELECT TO authenticated USING (is_school_member(school_id))', t);
    EXECUTE format('CREATE POLICY admins_manage ON %I FOR ALL TO authenticated USING (has_school_role(school_id, ARRAY[''school_admin'']::app_role[])) WITH CHECK (has_school_role(school_id, ARRAY[''school_admin'']::app_role[]))', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO authenticated', t);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION create_academic_year(UUID, INT), list_open_schools(), list_open_grades(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION create_academic_year(UUID, INT), list_open_schools(), list_open_grades(UUID) TO authenticated;
