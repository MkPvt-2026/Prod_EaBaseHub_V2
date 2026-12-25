-- ======================================================
-- 033_close_anon_profiles.sql
-- ปิดการอ่านรายชื่อผู้ใช้ (อีเมล · Username · ตำแหน่ง) โดยไม่ล็อกอิน · 25 ธ.ค. 2569
--
-- ⚠️ รัน "หลัง" ลงโค้ดหน้าล็อกอินชุดใหม่ (มีไฟล์ js/core/authLookup.js) บนเว็บของฐานนั้นแล้วเท่านั้น
--    ถ้าเว็บยังเป็นโค้ดเก่า การล็อกอินด้วย Username การสมัคร และลืมรหัสผ่านจะใช้ไม่ได้
--    (ล็อกอินด้วยอีเมลยังใช้ได้)
--
-- ถ้าต้องถอยกลับ:
--   create policy anon_select_profiles on public.profiles for select to anon using (true);
-- รันซ้ำได้ ไม่ลบและไม่แก้ข้อมูล · ต้องรัน 032 มาก่อน
-- ======================================================

do $$ begin
  if to_regprocedure('public.auth_login_email(text)') is null then
    raise exception 'ต้องรัน 032_profile_guard.sql ก่อน';
  end if;
end $$;

-- ผู้เรียกมีบัญชีที่อนุมัติแล้วไหม
create or replace function public.eau_is_active()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and lower(coalesce(status, '')) = 'active');
$$;
revoke all on function public.eau_is_active() from public, anon;
grant execute on function public.eau_is_active() to authenticated;

drop policy if exists anon_select_profiles on public.profiles;

-- รายชื่อเพื่อนร่วมงาน: เฉพาะบัญชีที่อนุมัติแล้ว (ผู้สมัครที่รออนุมัติเห็นแค่ของตัวเอง)
drop policy if exists profiles_read_basic_for_authenticated on public.profiles;
create policy profiles_read_basic_for_authenticated on public.profiles
  for select to authenticated using ((select public.eau_is_active()));

insert into public.schema_migrations (version, name) values ('033', 'close_anon_profiles') on conflict (version) do nothing;
notify pgrst, 'reload schema';
