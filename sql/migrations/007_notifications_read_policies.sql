-- ======================================================
-- 007_notifications_read_policies.sql
-- แก้ "กดอ่านแล้วตัวเลขไม่ลด" + realtime ของแจ้งเตือน (17 ธ.ค.)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

drop policy if exists "notifications read own" on public.notifications;
create policy "notifications read own" on public.notifications
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "notifications update own" on public.notifications;
create policy "notifications update own" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- realtime ของแจ้งเตือน (ข้ามเองถ้ามีอยู่แล้ว)
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;


-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('007', 'notifications_read_policies')
on conflict (version) do nothing;
