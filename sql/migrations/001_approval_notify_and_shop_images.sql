-- ======================================================
-- 001_approval_notify_and_shop_images.sql
-- รอบ 49: แจ้งเตือนงานอนุมัติ (notifications.link + สิทธิ์ส่ง) · รูปร้านจากคำขอเปิดร้าน (bucket shop-images)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

alter table public.notifications add column if not exists link text;

drop policy if exists "approval notify insert" on public.notifications;
create policy "approval notify insert" on public.notifications
  for insert to authenticated with check (true);

drop policy if exists "new-shop photo upload" on storage.objects;
create policy "new-shop photo upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'shop-images' and (storage.foldername(name))[1] = 'new-shop'
              and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists "shop-images read" on storage.objects;
create policy "shop-images read" on storage.objects
  for select to authenticated using (bucket_id = 'shop-images');


-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('001', 'approval_notify_and_shop_images')
on conflict (version) do nothing;
