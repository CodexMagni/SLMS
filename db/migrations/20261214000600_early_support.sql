-- Early Support (staff notes and follow-ups about learners who are slipping), announcements, and password changes.

-- Goes up when a password changes, which ends every older sign-in.
ALTER TABLE auth.users ADD COLUMN token_version INT NOT NULL DEFAULT 0;

CREATE TABLE announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON announcements (school_id, created_at DESC);
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
CREATE POLICY members_read ON announcements FOR SELECT TO authenticated USING (is_school_member(school_id));
CREATE POLICY admins_manage ON announcements FOR ALL TO authenticated
  USING (has_school_role(school_id, ARRAY['school_admin']::app_role[])) WITH CHECK (has_school_role(school_id, ARRAY['school_admin']::app_role[]));
REVOKE ALL ON announcements FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON announcements TO authenticated;

-- What staff did to help a learner. Reached only through the functions below, so families never see it in the apps.
CREATE TABLE support_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  learner_id UUID NOT NULL REFERENCES learners(id),
  author_id UUID NOT NULL REFERENCES profiles(id),
  kind TEXT NOT NULL CHECK (kind IN ('note', 'call', 'meeting', 'plan')),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  follow_up DATE,
  followed_up_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON support_notes (school_id, learner_id, created_at DESC);
ALTER TABLE support_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON support_notes FROM anon, authenticated;

-- The school's administrators, and teachers who teach this learner there now.
CREATE FUNCTION can_support(p_school UUID, p_learner UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM learners l WHERE l.id = p_learner AND l.school_id = p_school)
     AND (has_school_role(p_school, ARRAY['school_admin']::app_role[])
          OR EXISTS (SELECT 1 FROM learner_enrolments e WHERE e.learner_id = p_learner AND e.school_id = p_school AND e.status = 'active' AND teaches_class(e.class_id)));
$$;

CREATE FUNCTION add_support_note(p_learner_id UUID, p_kind TEXT, p_body TEXT, p_follow_up DATE DEFAULT NULL) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_school UUID; v_id UUID;
BEGIN
  SELECT l.school_id INTO v_school FROM learners l WHERE l.id = p_learner_id;
  IF v_school IS NULL OR NOT can_support(v_school, p_learner_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  INSERT INTO support_notes (school_id, learner_id, author_id, kind, body, follow_up)
  VALUES (v_school, p_learner_id, auth.uid(), p_kind, btrim(p_body), p_follow_up) RETURNING id INTO v_id;
  PERFORM log_action(v_school, 'support.note_added', p_learner_id, jsonb_build_object('kind', p_kind));
  RETURN v_id;
END $$;

CREATE FUNCTION finish_follow_up(p_note_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n support_notes;
BEGIN
  SELECT * INTO n FROM support_notes WHERE id = p_note_id FOR UPDATE;
  IF NOT FOUND OR NOT can_support(n.school_id, n.learner_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE support_notes SET followed_up_at = now() WHERE id = n.id AND followed_up_at IS NULL;
END $$;

CREATE FUNCTION school_support_notes(p_school_id UUID) RETURNS TABLE (
  id UUID, learner_id UUID, author TEXT, kind TEXT, body TEXT, follow_up DATE, followed_up BOOLEAN, created_on DATE)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT has_school_role(p_school_id, ARRAY['school_admin', 'teacher']::app_role[]) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY
  SELECT n.id, n.learner_id, concat_ws(' ', p.first_name, p.surname), n.kind, n.body, n.follow_up, n.followed_up_at IS NOT NULL,
         (n.created_at AT TIME ZONE 'Africa/Johannesburg')::date
    FROM support_notes n JOIN profiles p ON p.id = n.author_id
   WHERE n.school_id = p_school_id AND can_support(n.school_id, n.learner_id)
   ORDER BY n.created_at DESC;
END $$;

REVOKE EXECUTE ON FUNCTION can_support(UUID, UUID), add_support_note(UUID, TEXT, TEXT, DATE), finish_follow_up(UUID), school_support_notes(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION add_support_note(UUID, TEXT, TEXT, DATE), finish_follow_up(UUID), school_support_notes(UUID) TO authenticated;
