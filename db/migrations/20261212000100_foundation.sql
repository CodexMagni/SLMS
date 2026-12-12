-- Phase 3 and 5: tenancy, roles, school approval, audit log.
-- Clients change data only through the functions granted at the end of each file.
CREATE TYPE app_role AS ENUM ('school_admin', 'teacher', 'support_staff', 'parent', 'learner');
CREATE TYPE school_status AS ENUM ('active', 'suspended');
CREATE TYPE scn_status AS ENUM ('reserved', 'active', 'inactive', 'void');
CREATE TYPE application_status AS ENUM ('draft', 'submitted', 'under_review', 'info_required', 'waitlisted', 'approved', 'rejected', 'withdrawn');

CREATE SEQUENCE school_code_seq START 1001;

CREATE TABLE schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_code TEXT NOT NULL UNIQUE DEFAULT 'SCH-' || nextval('school_code_seq'),
  name TEXT NOT NULL,
  emis_number TEXT,
  school_type TEXT NOT NULL CHECK (school_type IN ('public', 'independent', 'other')),
  province TEXT NOT NULL,
  district TEXT,
  status school_status NOT NULL DEFAULT 'active',
  accent_color TEXT NOT NULL DEFAULT '#6F4CC0' CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name TEXT, surname TEXT, phone TEXT,
  -- Opens the parent portal before any school membership exists. Grants no data access.
  is_parent BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE school_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  user_id UUID NOT NULL REFERENCES profiles(id),
  role app_role NOT NULL,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (school_id, user_id, role)
);
CREATE INDEX ON school_members (user_id) WHERE is_active;

CREATE TABLE platform_admins (user_id UUID PRIMARY KEY REFERENCES profiles(id));

CREATE TABLE school_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id UUID NOT NULL REFERENCES profiles(id),
  name TEXT NOT NULL,
  emis_number TEXT,
  school_type TEXT NOT NULL CHECK (school_type IN ('public', 'independent', 'other')),
  province TEXT NOT NULL,
  district TEXT,
  principal_name TEXT,
  contact_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decision_reason TEXT,
  school_id UUID REFERENCES schools(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id UUID REFERENCES schools(id),
  actor_id UUID,
  action TEXT NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_logs (school_id, created_at DESC);

CREATE FUNCTION block_changes() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION block_changes();

CREATE FUNCTION handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO profiles (id, first_name, surname, phone, is_parent)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'first_name', NEW.raw_user_meta_data->>'surname',
          NEW.raw_user_meta_data->>'phone', COALESCE(NEW.raw_user_meta_data->>'account_type' = 'parent', false));
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Permission helpers. All of them require the school to be active, so suspending a school cuts everyone off.
CREATE FUNCTION is_platform_admin() RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid());
$$;
CREATE FUNCTION has_school_role(p_school UUID, p_roles app_role[]) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM school_members m JOIN schools s ON s.id = m.school_id
     WHERE m.school_id = p_school AND m.user_id = auth.uid() AND m.is_active AND s.status = 'active' AND m.role = ANY (p_roles));
$$;
CREATE FUNCTION is_school_member(p_school UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT has_school_role(p_school, enum_range(NULL::app_role));
$$;
CREATE FUNCTION has_permission(p_school UUID, p_permission TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT has_school_role(p_school, ARRAY['school_admin']::app_role[]) OR EXISTS (
    SELECT 1 FROM school_members m JOIN schools s ON s.id = m.school_id
     WHERE m.school_id = p_school AND m.user_id = auth.uid() AND m.is_active AND s.status = 'active'
       AND m.role = 'support_staff' AND p_permission = ANY (m.permissions));
$$;

CREATE FUNCTION log_action(p_school UUID, p_action TEXT, p_entity UUID, p_details JSONB DEFAULT '{}') RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO audit_logs (school_id, actor_id, action, entity_id, details) VALUES (p_school, auth.uid(), p_action, p_entity, p_details);
$$;

CREATE FUNCTION get_my_memberships() RETURNS TABLE (school_id UUID, school_name TEXT, role app_role)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.school_id, s.name, m.role FROM school_members m JOIN schools s ON s.id = m.school_id
   WHERE m.user_id = auth.uid() AND m.is_active AND s.status = 'active';
$$;

CREATE FUNCTION approve_school(p_application_id UUID) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a school_applications; v_school UUID;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT * INTO a FROM school_applications WHERE id = p_application_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'School application not found or already decided'; END IF;
  INSERT INTO schools (name, emis_number, school_type, province, district)
  VALUES (a.name, a.emis_number, a.school_type, a.province, a.district) RETURNING id INTO v_school;
  INSERT INTO school_members (school_id, user_id, role) VALUES (v_school, a.applicant_id, 'school_admin');
  UPDATE school_applications SET status = 'approved', school_id = v_school WHERE id = a.id;
  PERFORM log_action(v_school, 'school.approved', v_school);
  RETURN v_school;
END $$;

CREATE FUNCTION reject_school(p_application_id UUID, p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF COALESCE(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  UPDATE school_applications SET status = 'rejected', decision_reason = btrim(p_reason) WHERE id = p_application_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'School application not found or already decided'; END IF;
  PERFORM log_action(NULL, 'school.rejected', p_application_id);
END $$;

CREATE FUNCTION set_school_status(p_school_id UUID, p_status school_status) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE schools SET status = p_status WHERE id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'School not found'; END IF;
  PERFORM log_action(p_school_id, 'school.' || p_status, p_school_id);
END $$;

ALTER TABLE schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY read_own_school ON schools FOR SELECT TO authenticated USING (is_platform_admin() OR is_school_member(id));
CREATE POLICY admin_updates_school ON schools FOR UPDATE TO authenticated
  USING (has_school_role(id, ARRAY['school_admin']::app_role[])) WITH CHECK (has_school_role(id, ARRAY['school_admin']::app_role[]));
CREATE POLICY read_members ON school_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_school_role(school_id, ARRAY['school_admin']::app_role[]));
CREATE POLICY read_profiles ON profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR EXISTS (SELECT 1 FROM school_members m WHERE m.user_id = profiles.id AND has_school_role(m.school_id, ARRAY['school_admin']::app_role[])));
CREATE POLICY update_own_profile ON profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY read_school_applications ON school_applications FOR SELECT TO authenticated USING (applicant_id = auth.uid() OR is_platform_admin());
CREATE POLICY create_school_application ON school_applications FOR INSERT TO authenticated
  WITH CHECK (applicant_id = auth.uid() AND status = 'pending' AND school_id IS NULL);
CREATE POLICY read_audit ON audit_logs FOR SELECT TO authenticated
  USING (is_platform_admin() OR has_school_role(school_id, ARRAY['school_admin']::app_role[]));

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT SELECT ON schools, profiles, school_members, school_applications, audit_logs TO authenticated;
GRANT UPDATE (accent_color, logo_path) ON schools TO authenticated;
GRANT UPDATE (first_name, surname, phone, is_parent) ON profiles TO authenticated;
GRANT INSERT ON school_applications TO authenticated;
GRANT EXECUTE ON FUNCTION is_platform_admin(), has_school_role(UUID, app_role[]), is_school_member(UUID), has_permission(UUID, TEXT),
  get_my_memberships(), approve_school(UUID), reject_school(UUID, TEXT), set_school_status(UUID, school_status) TO authenticated;
