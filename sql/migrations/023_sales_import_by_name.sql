-- ======================================================
-- 023_sales_import_by_name.sql
-- นำเข้ายอดขาย: เก็บแยกทุกรุ่น แม้ Express ใช้รหัสสินค้าเดียวกัน · 23 ธ.ค. 2569 · ต้องรัน 019 มาก่อน
--   เช่น ดำเงิน(ช้าง) เจาะ 40 กับ เจาะ 60 ใช้รหัส 3-7-013508310 เหมือนกัน
--   เดิมกันซ้ำด้วย เซล + ร้าน + รหัสสินค้า + วันที่ → หลายรุ่นถูกรวมเป็นบรรทัดเดียว
--   ใหม่กันซ้ำด้วย เซล + ร้าน + รหัสสินค้า + ชื่อสินค้า + หน่วย + วันที่
-- รันซ้ำได้ ไม่ลบ/ไม่แก้ข้อมูลเดิม · วันที่นำเข้าไปแล้วต้องนำเข้าไฟล์เดิมใหม่จึงจะแยกรุ่น
-- ======================================================

-- unique index ของ sales_data ที่ใช้คอลัมน์ชุดเดิม 4 ช่อง
create or replace function public.sd_old_import_key()
returns setof regclass language sql stable set search_path = public as $$
  select i.indexrelid::regclass
  from pg_index i
  where i.indrelid = 'public.sales_data'::regclass and i.indisunique and not i.indisprimary
    and (select array_agg(a.attname::text order by a.attname::text)
         from pg_attribute a where a.attrelid = i.indrelid and a.attnum = any (i.indkey::int2[]))
        = array['customer_code', 'product_code', 'report_date', 'sales_code']
$$;

-- 1) เอากติกาเดิมออก
do $$
declare k regclass; c text;
begin
  for k in select * from public.sd_old_import_key() loop
    select conname into c from pg_constraint where conindid = k and conrelid = 'public.sales_data'::regclass and contype = 'u';
    if c is not null then
      execute format('alter table public.sales_data drop constraint %I', c);
    else
      execute format('drop index %s', k);
    end if;
  end loop;
end $$;

-- 2) กติกาใหม่
do $$
begin
  create unique index if not exists sales_data_line_uq on public.sales_data
    (sales_code, customer_code, product_code, product_name, unit, report_date);
exception when unique_violation then
  raise notice 'ข้อมูลเดิมมีบรรทัดซ้ำ จึงยังไม่สร้าง sales_data_line_uq · นำเข้ายอดขายใช้ได้ตามปกติ';
end $$;

-- 3) ให้หน้านำเข้าเช็กว่าพร้อมเก็บแยกรุ่นหรือยัง
create or replace function public.sd_import_by_name()
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.sd_old_import_key())
$$;
revoke all on function public.sd_old_import_key() from public, anon, authenticated;
revoke all on function public.sd_import_by_name() from public, anon;
grant execute on function public.sd_import_by_name() to authenticated;

insert into public.schema_migrations (version, name) values ('023', 'sales_import_by_name') on conflict (version) do nothing;
