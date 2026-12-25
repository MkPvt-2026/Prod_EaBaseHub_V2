-- ======================================================
-- 032_profile_guard.sql
-- ปิดช่องโหว่สิทธิ์ผู้ใช้ · 25 ธ.ค. 2569 · รันได้ทันทีทั้ง Dev และ Main (ไม่ต้องรอโค้ดหน้าเว็บ)
--   1) คนที่ไม่ใช่ Admin สร้าง/แก้โปรไฟล์ให้ตัวเองเป็น Admin เปิดบัญชีเอง หรือเพิ่มสิทธิ์แอปเองไม่ได้
--   2) customer_rfm เปิดอ่านโดยไม่ล็อกอินไม่ได้
--   3) ฟังก์ชันให้หน้าล็อกอิน/สมัครใช้ แทนการเปิดตาราง profiles ให้คนทั่วไปอ่าน
-- ขั้นถัดไป: 033_close_anon_profiles.sql ให้รัน "หลัง" ลงโค้ดหน้าล็อกอินชุดใหม่แล้วเท่านั้น
-- รันซ้ำได้ ไม่ลบและไม่แก้ข้อมูล · ไม่ต้องมี migration ก่อนหน้า
-- ======================================================

-- ตารางจด migration (เหมือนใน 000 · ใส่ไว้เผื่อฐานที่ยังไม่ได้รัน 000)
create table if not exists public.schema_migrations (
  version    text primary key,
  name       text not null,
  applied_at timestamptz not null default now(),
  applied_by text default current_user
);
alter table public.schema_migrations enable row level security;
revoke all on public.schema_migrations from anon, authenticated;

-- ผู้เรียกเป็น Admin ที่ใช้งานอยู่ไหม (เหมือนใน 008 · ใส่ไว้เผื่อฐานที่ยังไม่ได้รัน 008)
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
-- 1) กันการให้สิทธิ์ตัวเอง
--    ผ่านได้เสมอ: SQL Editor, service role, Admin ที่ใช้งานอยู่
--    แก้เองได้: ชื่อ เบอร์ รูป ตำแหน่งงานที่แสดง · นอกนั้นต้องเป็น Admin
-- ------------------------------------------------------
create or replace function public.profiles_guard_self()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o jsonb; n jsonb := to_jsonb(new); k text;
  free text[] := array['display_name', 'phone', 'avatar_url', 'position', 'updated_at'];
  is_user boolean := lower(btrim(coalesce(new.role, ''))) = 'user';
  is_active boolean := lower(btrim(coalesce(new.status, ''))) = 'active';
begin
  if (coalesce(auth.role(), '') not in ('anon', 'authenticated')
      and coalesce(current_setting('role', true), '') not in ('anon', 'authenticated'))
     or public.eau_is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- ผู้สมัครใหม่: ต้องเป็น user ที่รออนุมัติ และไม่มีสิทธิ์พิเศษติดมา
    if not is_user or is_active then
      raise exception 'บัญชีใหม่ต้องรอ Admin อนุมัติ' using errcode = '42501';
    end if;
    foreach k in array array['express_sales_code', 'factory_apps', 'factory_depts', 'acc_apps'] loop
      if coalesce(n ->> k, '') not in ('', '[]', '{}') then
        raise exception 'กำหนดสิทธิ์ได้เฉพาะ Admin (%)', k using errcode = '42501';
      end if;
    end loop;
    return new;
  end if;

  o := to_jsonb(old);
  -- ผู้สมัครที่ยังรออนุมัติ แก้ชื่อผู้ใช้/อีเมลที่กรอกไว้ได้
  if lower(btrim(coalesce(old.role, ''))) = 'user' and lower(btrim(coalesce(old.status, ''))) <> 'active' then
    free := free || array['username', 'email'];
  end if;
  -- ลดสิทธิ์ตัวเองกลับเป็นผู้สมัคร (user) หรือปิดบัญชีตัวเองได้ แต่เพิ่มไม่ได้
  if is_user then free := free || array['role']; end if;
  if not is_active then free := free || array['status']; end if;

  select string_agg(e.key, ', ') into k
    from jsonb_each(n - free) e where e.value is distinct from o -> e.key;
  if k is not null then
    raise exception 'แก้ไขได้เฉพาะ Admin (%)', k using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.profiles_guard_self() from public;

drop trigger if exists profiles_guard_self on public.profiles;
create trigger profiles_guard_self before insert or update on public.profiles
  for each row execute function public.profiles_guard_self();

-- ------------------------------------------------------
-- 2) ข้อมูลลูกค้า RFM: ต้องล็อกอินก่อน และหน้าเว็บอ่านได้อย่างเดียว
-- ------------------------------------------------------
do $$
declare f record;
begin
  if to_regclass('public.customer_rfm') is not null then
    revoke all on public.customer_rfm from public, anon, authenticated;
    grant select on public.customer_rfm to authenticated;
  end if;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where s.nspname = 'public' and p.proname = 'get_customer_rfm_by_range' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

-- ------------------------------------------------------
-- 3) ฟังก์ชันสำหรับหน้าที่ยังไม่ได้ล็อกอิน (ถามได้ทีละชื่อ ดึงรายชื่อทั้งหมดไม่ได้)
-- ------------------------------------------------------
-- ล็อกอินด้วย Username: คืนอีเมลที่ใช้ล็อกอิน
create or replace function public.auth_login_email(p_username text)
returns text language sql stable security definer set search_path = public as $$
  select email from public.profiles
  where username in (btrim(p_username), lower(btrim(p_username)))
  order by (username = btrim(p_username)) desc, created_at limit 1;
$$;

-- สมัครสมาชิก: ชื่อผู้ใช้/อีเมลซ้ำไหม
create or replace function public.auth_signup_check(p_username text, p_email text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'username_taken', exists (select 1 from public.profiles where username = btrim(p_username)),
    'email_taken', exists (select 1 from public.profiles where lower(email) = lower(btrim(p_email))));
$$;

-- ลืมรหัสผ่าน / รออนุมัติ: none = ไม่มีบัญชี · inactive = รออนุมัติ · norole = รอกำหนดตำแหน่ง · active = ใช้งานได้
create or replace function public.auth_account_state(p_email text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when lower(coalesce(status, '')) <> 'active' then 'inactive'
                when lower(coalesce(role, 'user')) = 'user' then 'norole' else 'active' end
    from public.profiles where lower(email) = lower(btrim(p_email)) limit 1), 'none');
$$;

revoke all on function public.auth_login_email(text), public.auth_signup_check(text, text), public.auth_account_state(text) from public;
grant execute on function public.auth_login_email(text), public.auth_signup_check(text, text), public.auth_account_state(text) to anon, authenticated;

insert into public.schema_migrations (version, name) values ('032', 'profile_guard') on conflict (version) do nothing;
notify pgrst, 'reload schema';
