-- ======================================================
-- 004_shop_details_history.sql
-- ประวัติการแก้ไขข้อมูลร้าน หน้า "ร้านของฉัน" (17 ธ.ค.)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

-- =====================================================
-- ประวัติการแก้ไขข้อมูลร้าน (ธ.ค. 2569)
-- ทุกครั้งที่เซลบันทึกข้อมูลร้านในหน้า "ร้านของฉัน" / "แก้ไขข้อมูลร้าน"
-- ระบบจะเก็บว่า ใคร แก้ ช่องไหน จากค่าอะไร เป็นค่าอะไร ลงตาราง shop_details_history
--
-- ปลอดภัยกับข้อมูลเดิม: สร้างตารางใหม่ + trigger เท่านั้น ไม่แก้/ไม่ลบข้อมูลเดิม
-- รันซ้ำได้ ไม่ error
-- =====================================================

create table if not exists public.shop_details_history (
  id              bigserial primary key,
  shop_id         text not null,
  changed_by      uuid,
  changed_by_name text,
  changed_at      timestamptz not null default now(),
  changes         jsonb not null            -- { "phone": { "old": "...", "new": "..." }, ... }
);

create index if not exists shop_details_history_shop_idx
  on public.shop_details_history (shop_id, changed_at desc);

-- บันทึกเฉพาะช่องที่เปลี่ยนจริง
create or replace function public.shop_details_log_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  k     text;
  diff  jsonb := '{}'::jsonb;
  o     jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  n     jsonb := to_jsonb(new);
  who   uuid  := coalesce(auth.uid(), (n ->> 'updated_by')::uuid);
  wname text;
begin
  foreach k in array array['address','maps_url','phone','contact_name','line_id','shipping','note'] loop
    if (o -> k) is distinct from (n -> k)
       and not (coalesce(o -> k, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb, '[]'::jsonb)
            and coalesce(n -> k, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb, '[]'::jsonb)) then
      diff := diff || jsonb_build_object(k, jsonb_build_object('old', o -> k, 'new', n -> k));
    end if;
  end loop;

  if diff = '{}'::jsonb then
    return new;
  end if;

  select display_name into wname from public.profiles where id = who;

  insert into public.shop_details_history (shop_id, changed_by, changed_by_name, changes)
  values (n ->> 'shop_id', who, wname, diff);

  return new;
end;
$$;

drop trigger if exists shop_details_log_change on public.shop_details;
create trigger shop_details_log_change
  after insert or update on public.shop_details
  for each row execute function public.shop_details_log_change();

-- สิทธิ์: อ่านได้อย่างเดียว (เขียนผ่าน trigger เท่านั้น)
-- เซลเห็นประวัติร้านที่ตัวเองดูแล · แอดมิน/ผู้จัดการ/ผู้บริหาร เห็นทุกร้าน
alter table public.shop_details_history enable row level security;

drop policy if exists shop_details_history_read on public.shop_details_history;
create policy shop_details_history_read on public.shop_details_history
  for select to authenticated
  using (
    exists (select 1 from public.shops s
            where s.id::text = shop_details_history.shop_id and s.sale_id = auth.uid())
    or exists (select 1 from public.profiles p
               where p.id = auth.uid() and p.role in ('admin', 'manager', 'executive'))
  );

grant select on public.shop_details_history to authenticated;

-- ให้ระบบ API รู้จักตารางใหม่ทันที


-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('004', 'shop_details_history')
on conflict (version) do nothing;
notify pgrst, 'reload schema';
