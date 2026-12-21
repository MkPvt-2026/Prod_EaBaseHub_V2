-- ======================================================
-- 009_marketing_dashboard.sql
-- สรุปยอดขายฝั่งเซิร์ฟเวอร์ให้หน้าการตลาด/ผู้บริหารโหลดเร็ว (18 ธ.ค.)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

-- =====================================================================
-- marketing_dashboard.sql — สรุปยอดขายฝั่งเซิร์ฟเวอร์ ให้หน้าการตลาดโหลดเร็ว (18 ธ.ค. 69)
-- ใช้กับ: pages/marketing/marketingHome.html · mk-shops.html · mk-sales.html · mk-products.html
--
-- วิธีติดตั้ง: Supabase → SQL Editor → วางทั้งไฟล์ → Run (รันซ้ำได้)
-- ถ้ายังไม่รัน หน้าเว็บยังใช้ได้ แต่จะดึงข้อมูลดิบมาคำนวณในเครื่อง (ช้ากว่า เมื่อเลือกช่วงยาว ๆ)
--
-- ทุกฟังก์ชันเป็น SECURITY INVOKER (ค่าเริ่มต้น) → สิทธิ์อ่าน sales_data ตาม RLS เดิมทุกอย่าง
-- p_sales = รหัสเซล (sales_code) หรือ null = ทุกคน
-- =====================================================================

-- ดัชนีช่วยค้นตามวันที่ (มีอยู่แล้วก็ข้าม)
create index if not exists sales_data_report_date_idx on public.sales_data (report_date);

-- 1) ยอดรายวัน
create or replace function public.mk_daily(p_from date, p_to date, p_sales text default null)
returns table (d date, amount numeric, profit numeric, cash numeric, credit numeric, shops bigint)
language sql stable as $$
  select report_date::date, coalesce(sum(amount_net),0), coalesce(sum(profit),0),
         coalesce(sum(amount_cash),0), coalesce(sum(amount_credit),0), count(distinct customer_code)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
  group by 1 order by 1;
$$;

-- 2) ตามเซล
create or replace function public.mk_by_sales(p_from date, p_to date, p_sales text default null)
returns table (sales_code text, sales_name text, amount numeric, profit numeric, shops bigint)
language sql stable as $$
  select sales_code::text, max(sales_name)::text, coalesce(sum(amount_net),0), coalesce(sum(profit),0), count(distinct customer_code)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
  group by 1;
$$;

-- 3) ตามร้าน (ลูกค้า)
create or replace function public.mk_by_customer(p_from date, p_to date, p_sales text default null)
returns table (customer_code text, customer_name text, sales_code text, sales_name text,
               amount numeric, profit numeric, cash numeric, credit numeric, days bigint, last_date date)
language sql stable as $$
  select customer_code::text, max(customer_name)::text, max(sales_code)::text, max(sales_name)::text,
         coalesce(sum(amount_net),0), coalesce(sum(profit),0), coalesce(sum(amount_cash),0), coalesce(sum(amount_credit),0),
         count(distinct report_date), max(report_date::date)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
  group by 1;
$$;

-- 4) ตามสินค้า
create or replace function public.mk_by_product(p_from date, p_to date, p_sales text default null)
returns table (product_code text, product_name text, qty numeric, qty_return numeric, amount numeric, profit numeric)
language sql stable as $$
  select product_code::text, max(product_name)::text, coalesce(sum(qty_net),0), coalesce(sum(qty_return),0),
         coalesce(sum(amount_net),0), coalesce(sum(profit),0)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
  group by 1;
$$;

-- 5) ร้าน × เดือน (ใช้ดูแนวโน้มและร้านที่ยอดลดลง)
create or replace function public.mk_customer_months(p_from date, p_to date, p_sales text default null)
returns table (customer_code text, m text, amount numeric)
language sql stable as $$
  select customer_code::text, to_char(report_date::date, 'YYYY-MM'), coalesce(sum(amount_net),0)
  from public.sales_data
  where report_date::date between p_from and p_to and (p_sales is null or sales_code = p_sales)
  group by 1, 2;
$$;

-- 6) วันที่ซื้อครั้งแรก / ล่าสุดของแต่ละร้าน (ทั้งหมด)
create or replace function public.mk_customer_span(p_sales text default null)
returns table (customer_code text, first_date date, last_date date)
language sql stable as $$
  select customer_code::text, min(report_date::date), max(report_date::date)
  from public.sales_data
  where (p_sales is null or sales_code = p_sales)
  group by 1;
$$;

grant execute on function public.mk_daily(date, date, text) to authenticated;
grant execute on function public.mk_by_sales(date, date, text) to authenticated;
grant execute on function public.mk_by_customer(date, date, text) to authenticated;
grant execute on function public.mk_by_product(date, date, text) to authenticated;
grant execute on function public.mk_customer_months(date, date, text) to authenticated;
grant execute on function public.mk_customer_span(text) to authenticated;

-- ทดสอบ: select * from mk_daily(current_date - 30, current_date);


-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('009', 'marketing_dashboard')
on conflict (version) do nothing;
