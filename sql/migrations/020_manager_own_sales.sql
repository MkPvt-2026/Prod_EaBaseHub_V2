-- ======================================================
-- 020_manager_own_sales.sql
-- Manager / การตลาด: แยก "ยอดขายของฉัน" ออกจาก "ทีมเซล" (22 ธ.ค. 69)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
--
-- 1) profiles.express_sales_code = รหัสเซลใน Express ของคนนี้ (ใช้กับปุ่ม "ของฉัน")
-- 2) ฟังก์ชันสรุปยอด mk_* รุ่น 4 ช่อง (p_exclude) = ตัดยอดของรหัสนี้ออก ใช้กับปุ่ม "ทีมเซล"
--    รุ่นเดิม 3 ช่องจาก 009 ยังอยู่ หน้าอื่นใช้ได้เหมือนเดิม
-- ======================================================

alter table public.profiles add column if not exists express_sales_code text;
comment on column public.profiles.express_sales_code is 'ฐ-01';

-- ใส่รหัสเซลของ Manager (แก้ 2 จุดแล้วเอา -- ออก):
update public.profiles set express_sales_code = 'ฐ-01'
where username in ('Thapanee', 'AdminN');
select sales_code, max(sales_name), count(*) from public.sales_data group by 1 order by 1;

create or replace function public.mk_daily(p_from date, p_to date, p_sales text, p_exclude text)
returns table (d date, amount numeric, profit numeric, cash numeric, credit numeric, shops bigint)
language sql stable as $$
  select report_date::date, coalesce(sum(amount_net),0), coalesce(sum(profit),0),
         coalesce(sum(amount_cash),0), coalesce(sum(amount_credit),0), count(distinct customer_code)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
    and (p_exclude is null or sales_code is distinct from p_exclude)
  group by 1 order by 1;
$$;

create or replace function public.mk_by_sales(p_from date, p_to date, p_sales text, p_exclude text)
returns table (sales_code text, sales_name text, amount numeric, profit numeric, shops bigint)
language sql stable as $$
  select sales_code::text, max(sales_name)::text, coalesce(sum(amount_net),0), coalesce(sum(profit),0), count(distinct customer_code)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
    and (p_exclude is null or sales_code is distinct from p_exclude)
  group by 1;
$$;

create or replace function public.mk_by_customer(p_from date, p_to date, p_sales text, p_exclude text)
returns table (customer_code text, customer_name text, sales_code text, sales_name text,
               amount numeric, profit numeric, cash numeric, credit numeric, days bigint, last_date date)
language sql stable as $$
  select customer_code::text, max(customer_name)::text, max(sales_code)::text, max(sales_name)::text,
         coalesce(sum(amount_net),0), coalesce(sum(profit),0), coalesce(sum(amount_cash),0), coalesce(sum(amount_credit),0),
         count(distinct report_date), max(report_date::date)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
    and (p_exclude is null or sales_code is distinct from p_exclude)
  group by 1;
$$;

create or replace function public.mk_by_product(p_from date, p_to date, p_sales text, p_exclude text)
returns table (product_code text, product_name text, qty numeric, qty_return numeric, amount numeric, profit numeric)
language sql stable as $$
  select product_code::text, max(product_name)::text, coalesce(sum(qty_net),0), coalesce(sum(qty_return),0),
         coalesce(sum(amount_net),0), coalesce(sum(profit),0)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
    and (p_exclude is null or sales_code is distinct from p_exclude)
  group by 1;
$$;

create or replace function public.mk_customer_months(p_from date, p_to date, p_sales text, p_exclude text)
returns table (customer_code text, m text, amount numeric)
language sql stable as $$
  select customer_code::text, to_char(report_date::date, 'YYYY-MM'), coalesce(sum(amount_net),0)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
    and (p_exclude is null or sales_code is distinct from p_exclude)
  group by 1, 2;
$$;

grant execute on function public.mk_daily(date, date, text, text) to authenticated;
grant execute on function public.mk_by_sales(date, date, text, text) to authenticated;
grant execute on function public.mk_by_customer(date, date, text, text) to authenticated;
grant execute on function public.mk_by_product(date, date, text, text) to authenticated;
grant execute on function public.mk_customer_months(date, date, text, text) to authenticated;

insert into public.schema_migrations (version, name) values ('020', 'manager_own_sales') on conflict (version) do nothing;
