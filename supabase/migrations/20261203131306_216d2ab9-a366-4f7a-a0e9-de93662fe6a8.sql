CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text;
  v_first_name text;
  v_last_name text;
  v_avatar_url text;
BEGIN
  v_full_name := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', '')), '');
  v_first_name := COALESCE(
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'first_name', '')), ''),
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'given_name', '')), ''),
    CASE WHEN v_full_name IS NOT NULL THEN split_part(v_full_name, ' ', 1) ELSE '' END
  );
  v_last_name := COALESCE(
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'last_name', '')), ''),
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'family_name', '')), ''),
    CASE
      WHEN v_full_name IS NOT NULL AND position(' ' in v_full_name) > 0
      THEN TRIM(substring(v_full_name from position(' ' in v_full_name) + 1))
      ELSE ''
    END
  );
  v_avatar_url := COALESCE(
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')), ''),
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'picture', '')), '')
  );

  INSERT INTO public.profiles (id, first_name, last_name, email, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(v_first_name, ''),
    COALESCE(v_last_name, ''),
    COALESCE(NEW.email, ''),
    v_avatar_url
  )
  ON CONFLICT (id) DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = NEW.id) THEN
    IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'owner') THEN
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'owner');
    ELSE
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'student');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;