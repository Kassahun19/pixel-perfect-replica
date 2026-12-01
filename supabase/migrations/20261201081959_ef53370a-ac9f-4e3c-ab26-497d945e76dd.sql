CREATE OR REPLACE FUNCTION public.academy_public_stats()
RETURNS TABLE(learners_count bigint, courses_count bigint, rating numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    (SELECT count(DISTINCT user_id) FROM public.user_roles WHERE role = 'student'),
    (SELECT count(*) FROM public.courses WHERE status = 'published'),
    NULL::numeric;
$$;
REVOKE ALL ON FUNCTION public.academy_public_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.academy_public_stats() TO anon, authenticated, service_role;
COMMENT ON FUNCTION public.academy_public_stats() IS 'Public aggregate counts only. Rating is null until a genuine persisted rating source is configured; never derive ratings from payments.';