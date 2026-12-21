-- ======================================================
-- 008_admin_users_nomail.sql
-- Admin เพิ่มผู้ใช้แบบไม่มีอีเมล (เข้าด้วย Username) + ตั้งรหัสผ่านใหม่ให้ (18 ธ.ค.)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

-- ======================================================
-- admin_users.sql  (18 ธ.ค. 69)
-- Admin เพิ่มผู้ใช้แบบ "ไม่มีอีเมล" (เข้าระบบด้วย Username) + ตั้งรหัสผ่านใหม่ให้ผู้ใช้
--
-- วิธีใช้: Supabase → SQL Editor → วางทั้งไฟล์ → Run (รันซ้ำได้)
--
-- ทำไมต้องมีไฟล์นี้
--   ระบบล็อกอินของ Supabase ต้องมีอีเมลทุกบัญชี
--   บัญชีแบบไม่มีอีเมลจึงใช้ "อีเมลภายใน" <username>@nomail.eabasehub.local
--   (ไม่มีใครเห็น · ไม่ส่งอีเมลไปไหน · ยืนยันให้แล้วทันที)
--   ผู้ใช้พิมพ์ Username ที่หน้า login ได้เลย (หน้า login หา email จาก username ให้เอง)
--
-- ฟังก์ชันทั้งสองตัวเรียกได้เฉพาะ Admin ที่ใช้งานอยู่ (เช็คใน profiles)
-- ======================================================

create extension if not exists pgcrypto with schema extensions;

-- ผู้เรียกเป็น Admin ที่ใช้งานอยู่ไหม
create or replace function public.eau_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and lower(replace(coalesce(role, ''), ' ', '')) = 'admin'
      and lower(coalesce(status, '')) = 'active'
  );
$$;

-- ------------------------------------------------------
-- 1) สร้างผู้ใช้แบบไม่มีอีเมล
-- ------------------------------------------------------
create or replace function public.admin_create_user_nomail(
  p_username     text,
  p_password     text,
  p_display_name text,
  p_role         text,
  p_area         text default null,
  p_manager_id   uuid default null
) returns uuid
language plpgsql security definer
set search_path = public, extensions, auth
as $$
declare
  v_id    uuid := gen_random_uuid();
  v_user  text := lower(trim(p_username));
  v_email text;
begin
  if not public.eau_is_admin() then
    raise exception 'เฉพาะ Admin เท่านั้น';
  end if;
  if v_user !~ '^[a-z0-9._-]{3,40}$' then
    raise exception 'Username ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-40 ตัว';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร';
  end if;
  if coalesce(trim(p_display_name), '') = '' then
    raise exception 'กรุณาใส่ชื่อ-นามสกุล';
  end if;
  if exists (select 1 from public.profiles where lower(username) = v_user) then
    raise exception 'Username % ถูกใช้แล้ว', v_user;
  end if;

  v_email := v_user || '@nomail.eabasehub.local';
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Username % มีบัญชีเข้าระบบอยู่แล้ว', v_user;
  end if;

  -- บัญชีเข้าระบบ (ยืนยันแล้ว · ช่อง token ต้องเป็น '' ไม่ใช่ null ไม่งั้นล็อกอินไม่ได้)
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'no_email', true),
    jsonb_build_object('username', v_user, 'display_name', trim(p_display_name)),
    now(), now(), '', '', '', ''
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  -- โปรไฟล์ (เปิดใช้งานทันที) · ถ้ามี trigger สร้างโปรไฟล์ให้แล้วก็อัปเดตทับ
  insert into public.profiles (id, email, username, display_name, role, status, area)
  values (v_id, v_email, v_user, trim(p_display_name), p_role, 'Active', nullif(trim(coalesce(p_area, '')), ''))
  on conflict (id) do update set
    email = excluded.email, username = excluded.username, display_name = excluded.display_name,
    role = excluded.role, status = excluded.status, area = excluded.area;

  -- หัวหน้าทีม (ถ้าตารางมีคอลัมน์ manager_id)
  if p_manager_id is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'manager_id'
  ) then
    execute 'update public.profiles set manager_id = $1 where id = $2' using p_manager_id, v_id;
  end if;

  return v_id;
end $$;

revoke all on function public.admin_create_user_nomail(text, text, text, text, text, uuid) from public, anon;
grant execute on function public.admin_create_user_nomail(text, text, text, text, text, uuid) to authenticated;

-- ------------------------------------------------------
-- 2) Admin ตั้งรหัสผ่านใหม่ให้ผู้ใช้ (ใช้ได้ทุกบัญชี · จำเป็นสำหรับบัญชีไม่มีอีเมล)
-- ------------------------------------------------------
create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void
language plpgsql security definer
set search_path = public, extensions, auth
as $$
begin
  if not public.eau_is_admin() then
    raise exception 'เฉพาะ Admin เท่านั้น';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = p_user;
  if not found then
    raise exception 'ไม่พบบัญชีเข้าระบบของผู้ใช้นี้';
  end if;
end $$;

revoke all on function public.admin_set_password(uuid, text) from public, anon;
grant execute on function public.admin_set_password(uuid, text) to authenticated;



-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('008', 'admin_users_nomail')
on conflict (version) do nothing;
notify pgrst, 'reload schema';
