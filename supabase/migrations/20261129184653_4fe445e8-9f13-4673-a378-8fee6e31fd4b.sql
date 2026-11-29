CREATE OR REPLACE FUNCTION public.has_course_unlocked(_user uuid, _course uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user IS NOT NULL AND (
    EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_id = _user
        AND role IN ('owner', 'admin', 'instructor')
    )
    OR EXISTS (
      SELECT 1
      FROM public.payments
      WHERE user_id = _user
        AND course_id = _course
        AND status = 'approved'
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.can_access_lesson(_user uuid, _lesson uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.lessons l
    WHERE l.id = _lesson AND (
      (SELECT count(*) FROM public.lessons l2
        WHERE l2.course_id = l.course_id
          AND (l2.position < l.position OR (l2.position = l.position AND l2.id < l.id))) < 5
      OR public.has_course_unlocked(_user, l.course_id)
      OR public.is_staff(_user)
      OR public.is_course_instructor(_user, l.course_id)
    )
  )
$$;