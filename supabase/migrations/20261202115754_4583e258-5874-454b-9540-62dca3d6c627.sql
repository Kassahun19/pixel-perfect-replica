CREATE TABLE public.course_ratings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
 rating integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (user_id, course_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_ratings TO authenticated;
GRANT ALL ON public.course_ratings TO service_role;
ALTER TABLE public.course_ratings ENABLE ROW LEVEL SECURITY;
CREATE INDEX course_ratings_course_id_idx ON public.course_ratings(course_id);
CREATE POLICY course_ratings_read_own ON public.course_ratings FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY course_ratings_insert_own ON public.course_ratings FOR INSERT TO authenticated WITH CHECK (
 user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.status = 'published') AND EXISTS (SELECT 1 FROM public.enrollments e WHERE e.course_id = course_ratings.course_id AND e.user_id = (SELECT auth.uid()))
);
CREATE POLICY course_ratings_update_own ON public.course_ratings FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (
 user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.status = 'published') AND EXISTS (SELECT 1 FROM public.enrollments e WHERE e.course_id = course_ratings.course_id AND e.user_id = (SELECT auth.uid()))
);
CREATE POLICY course_ratings_delete_own ON public.course_ratings FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE FUNCTION public.validate_course_rating() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN
 IF NEW.rating < 1 OR NEW.rating > 5 THEN RAISE EXCEPTION 'Rating must be between 1 and 5 stars'; END IF;
 IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR NEW.course_id <> OLD.course_id) THEN RAISE EXCEPTION 'Rating ownership cannot be changed'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER validate_course_rating BEFORE INSERT OR UPDATE ON public.course_ratings FOR EACH ROW EXECUTE FUNCTION public.validate_course_rating();
CREATE TRIGGER course_ratings_updated_at BEFORE UPDATE ON public.course_ratings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE OR REPLACE FUNCTION public.academy_public_stats()
RETURNS TABLE(learners_count bigint, courses_count bigint, rating numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
SELECT (SELECT count(DISTINCT user_id) FROM public.user_roles WHERE role = 'student'),
 (SELECT count(*) FROM public.courses WHERE status = 'published'),
 (SELECT round(avg(r.rating), 1) FROM public.course_ratings r JOIN public.courses c ON c.id = r.course_id WHERE c.status = 'published');
$$;
REVOKE ALL ON FUNCTION public.academy_public_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.academy_public_stats() TO service_role;
COMMENT ON FUNCTION public.academy_public_stats() IS 'Server-only aggregate: unique students, published courses, and the average of genuine course ratings. No private rows returned.';