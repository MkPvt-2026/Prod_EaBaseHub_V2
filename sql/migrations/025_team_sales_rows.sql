-- ======================================================
-- 025_team_sales_rows.sql
-- หน้า "ยอดขายรวม" ของ Manager / การตลาด · 23 ธ.ค. 2569
--   team_sales_rows(ตั้งแต่, ถึง) = รายการขายของทุกเซล วันที่ × เซล × ร้าน × สินค้า
--   ของช่วงที่เลือก และของเดือนปัจจุบัน · ว่าง = เดือนล่าสุดที่บริษัทมีข้อมูล
--   จังหวัดของร้านจากตาราง shops ใช้เมื่อท้ายชื่อร้านใน Express ไม่มีจังหวัด
--   เปิดได้เฉพาะ admin · manager · marketing ที่สถานะ Active · ไม่ส่งต้นทุน/กำไร
-- รันซ้ำได้ ไม่ลบ/ไม่แก้ข้อมูลเดิม
-- ======================================================
create or replace function public.team_sales_rows(p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_first date; v_last date; v_from date; v_to date;
  v_month date := date_trunc('month', now() at time zone 'Asia/Bangkok')::date;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and lower(coalesce(status, '')) = 'active'
      and lower(replace(coalesce(role, ''), ' ', '')) in ('admin', 'manager', 'marketing')
  ) then
    raise exception 'ดูยอดขายรวมได้เฉพาะ Admin, Manager และการตลาด' using errcode = '42501';
  end if;

  select min(report_date::date), max(report_date::date) into v_first, v_last from public.sales_data;
  if v_first is null then
    return jsonb_build_object('last_date', null, 'first_date', null);
  end if;

  v_to   := coalesce(p_to, v_last);
  v_from := coalesce(p_from, date_trunc('month', v_to)::date);

  return (
    with s as (
      select report_date::date d, trim(coalesce(sales_code, '')) n, trim(coalesce(sales_name, '')) nn,
             coalesce(nullif(trim(customer_code), ''), trim(coalesce(customer_name, ''))) k,
             trim(coalesce(customer_code, '')) cc, trim(coalesce(customer_name, '')) cn,
             trim(coalesce(product_name, '')) pn, trim(coalesce(product_code, '')) pc, coalesce(unit, '') u,
             coalesce(qty_net, 0) q, coalesce(amount_net, 0) a
      from public.sales_data
      where report_date::date between v_from and v_to
         or report_date::date between v_month and (v_month + interval '1 month - 1 day')::date
    ), g as (
      select d, n, k, pn, pc, u, sum(q) q, sum(a) a from s group by d, n, k, pn, pc, u
    ), c as (
      select k, max(cc) cc, max(cn) cn from s group by k
    ), h as (
      select trim(shop_code) cc, max(trim(province)) v from public.shops where coalesce(trim(shop_code), '') <> '' group by 1
    ), p as (
      -- เลขลำดับสินค้า (เริ่ม 0) ใช้แทนชื่อในแต่ละรายการ ให้ข้อมูลที่ส่งเล็กลง
      select pn, pc, u, row_number() over (order by pn, pc, u) - 1 i from (select distinct pn, pc, u from g) x
    )
    select jsonb_build_object(
      'first_date', v_first, 'last_date', v_last, 'from', v_from, 'to', v_to, 'month', v_month,
      -- รหัสเซล → ชื่อ
      'people', (select coalesce(jsonb_object_agg(n, nn), '{}'::jsonb) from (select n, max(nn) nn from s group by n) x),
      -- รหัสร้าน → [ชื่อ, จังหวัด]
      'shops', (select coalesce(jsonb_object_agg(c.k, jsonb_build_array(c.cn, h.v)), '{}'::jsonb) from c left join h on h.cc = c.cc),
      -- [สินค้า, รหัสสินค้า, หน่วย]
      'products', (select coalesce(jsonb_agg(jsonb_build_array(pn, pc, u) order by i), '[]'::jsonb) from p),
      -- [วันที่, รหัสร้าน, ลำดับสินค้า, จำนวน, ยอดสุทธิ, รหัสเซล]
      'rows', (select coalesce(jsonb_agg(jsonb_build_array(g.d, g.k, p.i, g.q, g.a, g.n) order by g.d desc, g.a desc), '[]'::jsonb)
               from g join p on p.pn = g.pn and p.pc = g.pc and p.u = g.u)
    )
  );
end $$;
revoke all on function public.team_sales_rows(date, date) from public, anon;
grant execute on function public.team_sales_rows(date, date) to authenticated;

insert into public.schema_migrations (version, name) values ('025', 'team_sales_rows') on conflict (version) do nothing;
