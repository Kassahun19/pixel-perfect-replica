REVOKE ALL ON FUNCTION public.academy_public_stats() FROM anon, authenticated;
ALTER FUNCTION public.academy_public_stats() SECURITY INVOKER;
GRANT EXECUTE ON FUNCTION public.academy_public_stats() TO service_role;