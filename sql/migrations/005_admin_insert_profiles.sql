-- ======================================================
-- 005_admin_insert_profiles.sql
-- Admin กดเพิ่มผู้ใช้ได้ (สิทธิ์ insert profiles) (17 ธ.ค.)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

create or replace function public.ea_is_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and lower(role) = 'admin' and lower(coalesce(status, '')) = 'active');
$$;

drop policy if exists "admin insert profiles" on public.profiles;
create policy "admin insert profiles" on public.profiles
  for insert to authenticated with check (public.ea_is_admin());


-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('005', 'admin_insert_profiles')
on conflict (version) do nothing;
