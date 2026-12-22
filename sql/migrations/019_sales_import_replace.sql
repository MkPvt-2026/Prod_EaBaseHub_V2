-- ======================================================
-- 019_sales_import_replace.sql
-- หน้านำเข้ายอดขายจาก Express: ให้ "แทนที่ข้อมูลวันเดิม" ได้ · 22 ธ.ค. 2569
--   อัปโหลดวันเดิมซ้ำ หน้าเว็บจะลบข้อมูลวันนั้นใน sales_data ก่อนแล้วบันทึกใหม่
--   แต่ตาราง sales_data ยังไม่มีสิทธิ์ลบ (RLS) → ลบไม่ได้ หน้าเว็บจึงหยุดไว้กันยอดซ้ำ
--   ไฟล์นี้เพิ่มสิทธิ์ลบ/แก้ sales_data ให้ admin · manager · marketing
--   (กลุ่มเดียวกับที่เปิดหน้านำเข้ายอดขายได้ ใน roleConfig.js)
-- รันซ้ำได้ ไม่ลบ/ไม่แก้ข้อมูล · ไม่เปลี่ยนสิทธิ์อ่านหรือเพิ่มข้อมูลเดิม
-- ======================================================

-- ผู้ใช้ปัจจุบันนำเข้ายอดขายได้ไหม (อ่าน role จาก profiles)
create or replace function public.sd_can_import()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.role, '')) in ('admin', 'manager', 'marketing')
  )
$$;
revoke all on function public.sd_can_import() from public;
grant execute on function public.sd_can_import() to authenticated;

grant select, insert, update, delete on public.sales_data to authenticated;

drop policy if exists sales_data_import_delete on public.sales_data;
create policy sales_data_import_delete on public.sales_data
  for delete to authenticated
  using ((select public.sd_can_import()));

drop policy if exists sales_data_import_update on public.sales_data;
create policy sales_data_import_update on public.sales_data
  for update to authenticated
  using ((select public.sd_can_import()))
  with check ((select public.sd_can_import()));

insert into public.schema_migrations (version, name) values ('019', 'sales_import_replace') on conflict (version) do nothing;
