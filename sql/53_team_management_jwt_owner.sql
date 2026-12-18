-- ============================================================
-- ELZOGHBI — خطوة 53: إدارة الفريق بجلسة الإيميل (JWT)
-- ============================================================
-- المشكلة: دوال إدارة الفريق القديمة (خطوة 04) بتتحقق من المالك
-- باسم المستخدم وكلمة المرور القدام. لما المالك يدخل بالإيميل
-- (Supabase Auth) مفيش بيانات قديمة في المتصفح، فإنشاء موظف كان
-- بيرجع «إدارة الفريق متاحة لحساب المالك بس» رغم إنه المالك.
-- الحل: نسخ JWT من نفس الدوال بتتحقق من admin_profiles
-- (auth.uid() ودور owner ونشط). الدوال القديمة زي ما هي للي
-- بيدخل باسم المستخدم. الموظفين العاديين مبيقدروش يدّيروا الفريق
-- في الحالتين.
--
-- طريقة التشغيل: انسخ الملف كله والصقه في Supabase SQL Editor
-- واضغط Run مرة واحدة. آمن للتشغيل أكتر من مرة.
-- ============================================================

create or replace function public._is_owner_jwt()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_profiles
     where user_id = auth.uid()
       and role = 'owner'
       and coalesce(is_active, true)
  );
$$;
revoke all on function public._is_owner_jwt() from public, anon;
grant execute on function public._is_owner_jwt() to authenticated;

create or replace function public.admin_users_list_jwt()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public._is_owner_jwt() then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  return jsonb_build_object('ok', true, 'users', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id,
      'username', username,
      'display_name', display_name,
      'role_label', role_label,
      'permissions', permissions,
      'is_active', is_active,
      'last_login_at', last_login_at,
      'created_at', created_at
    ) order by created_at)
    from public.admin_users
  ), '[]'::jsonb));
end;
$$;

create or replace function public.admin_user_save_jwt(
  p_id text,
  p_username text,
  p_display_name text,
  p_role_label text,
  p_permissions jsonb,
  p_is_active boolean,
  p_new_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id text; v_salt text; v_owner_name text;
begin
  if not public._is_owner_jwt() then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if coalesce(trim(p_username), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'username_required');
  end if;
  select lower(coalesce(credentials->>'username', ''))
    into v_owner_name from public.site_settings where id = 'main';
  if lower(trim(p_username)) = coalesce(v_owner_name, '') then
    return jsonb_build_object('ok', false, 'error', 'username_is_owner');
  end if;

  if p_id is null or p_id = '' then
    if coalesce(p_new_password, '') = '' then
      return jsonb_build_object('ok', false, 'error', 'password_required');
    end if;
    if exists (select 1 from public.admin_users where lower(username) = lower(trim(p_username))) then
      return jsonb_build_object('ok', false, 'error', 'username_taken');
    end if;
    v_id := 'usr_' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint
            || '_' || substr(md5(random()::text), 1, 6);
    v_salt := md5(random()::text || clock_timestamp()::text);
    insert into public.admin_users
      (id, username, display_name, role_label, pass_salt, pass_hash, permissions, is_active)
    values
      (v_id, trim(p_username), coalesce(p_display_name, ''), coalesce(p_role_label, ''),
       v_salt, public._admin_hash_pw(v_salt, p_new_password),
       coalesce(p_permissions, '[]'::jsonb), coalesce(p_is_active, true));
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  if exists (select 1 from public.admin_users
              where lower(username) = lower(trim(p_username)) and id <> p_id) then
    return jsonb_build_object('ok', false, 'error', 'username_taken');
  end if;

  if coalesce(p_new_password, '') <> '' then
    v_salt := md5(random()::text || clock_timestamp()::text);
    update public.admin_users set
      username = trim(p_username),
      display_name = coalesce(p_display_name, ''),
      role_label = coalesce(p_role_label, ''),
      permissions = coalesce(p_permissions, '[]'::jsonb),
      is_active = coalesce(p_is_active, true),
      pass_salt = v_salt,
      pass_hash = public._admin_hash_pw(v_salt, p_new_password),
      updated_at = now()
    where id = p_id;
  else
    update public.admin_users set
      username = trim(p_username),
      display_name = coalesce(p_display_name, ''),
      role_label = coalesce(p_role_label, ''),
      permissions = coalesce(p_permissions, '[]'::jsonb),
      is_active = coalesce(p_is_active, true),
      updated_at = now()
    where id = p_id;
  end if;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;

create or replace function public.admin_user_delete_jwt(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public._is_owner_jwt() then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  delete from public.admin_users where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_users_list_jwt() from public, anon;
revoke all on function public.admin_user_save_jwt(text, text, text, text, jsonb, boolean, text) from public, anon;
revoke all on function public.admin_user_delete_jwt(text) from public, anon;
grant execute on function public.admin_users_list_jwt() to authenticated;
grant execute on function public.admin_user_save_jwt(text, text, text, text, jsonb, boolean, text) to authenticated;
grant execute on function public.admin_user_delete_jwt(text) to authenticated;

-- تحقق بعد التشغيل (وانت داخل بحساب المالك في SQL Editor مش هيرجع
-- true لأن auth.uid() فاضي هناك — التحقق الحقيقي من الداشبورد):
--   select proname from pg_proc
--    where proname like 'admin_user%jwt' or proname = '_is_owner_jwt';
-- المفروض 4 دوال.
