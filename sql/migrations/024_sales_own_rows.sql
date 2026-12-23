-- ======================================================
-- 024_sales_own_rows.sql
-- หน้า "ยอดขายของฉัน" แบบมีตัวกรองและตารางรายการ · 23 ธ.ค. 2569 · ต้องรัน 021 มาก่อน
--   my_sales_rows(ตั้งแต่, ถึง) = รายการขาย วันที่ × ร้าน × สินค้า ของช่วงที่เลือก และของเดือนปัจจุบัน
--   ว่าง = เดือนล่าสุดที่บริษัทมีข้อมูล
--   จังหวัดของร้านจากตาราง shops ใช้เมื่อท้ายชื่อร้านใน Express ไม่มีจังหวัด
--   ส่งเฉพาะยอดของรหัสเซลที่ผูกกับบัญชีที่เปิดหน้า ไม่มีต้นทุน/กำไร
-- รันซ้ำได้ ไม่ลบ/ไม่แก้ข้อมูลเดิม
-- ======================================================
create or replace function public.my_sales_rows(p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_code text; v_first date; v_last date; v_from date; v_to date;
  v_month date := date_trunc('month', now() at time zone 'Asia/Bangkok')::date;
begin
  select nullif(trim(express_sales_code), '') into v_code
    from public.profiles where id = auth.uid() and lower(coalesce(status, '')) = 'active';
  if v_code is null then
    return jsonb_build_object('code', null);
  end if;

  select max(report_date::date) into v_last from public.sales_data;
  select min(report_date::date) into v_first from public.sales_data where sales_code = v_code;
  if v_first is null then
    return jsonb_build_object('code', v_code, 'last_date', v_last, 'first_date', null);
  end if;

  v_to   := coalesce(p_to, v_last);
  v_from := coalesce(p_from, date_trunc('month', v_to)::date);

  return (
    with s as (
      select report_date::date d,
             coalesce(nullif(trim(customer_code), ''), trim(coalesce(customer_name, ''))) k,
             trim(coalesce(customer_code, '')) cc, trim(coalesce(customer_name, '')) cn,
             trim(coalesce(product_name, '')) pn, trim(coalesce(product_code, '')) pc, coalesce(unit, '') u,
             coalesce(qty_net, 0) q, coalesce(amount_net, 0) a
      from public.sales_data
      where sales_code = v_code
        and (report_date::date between v_from and v_to
          or report_date::date between v_month and (v_month + interval '1 month - 1 day')::date)
    ), g as (
      select d, k, pn, pc, u, sum(q) q, sum(a) a from s group by d, k, pn, pc, u
    ), c as (
      select k, max(cc) cc, max(cn) cn from s group by k
    )
    select jsonb_build_object(
      'code', v_code, 'first_date', v_first, 'last_date', v_last, 'from', v_from, 'to', v_to, 'month', v_month,
      -- รหัสร้าน → [ชื่อ, จังหวัด]
      'shops', (select coalesce(jsonb_object_agg(c.k, jsonb_build_array(c.cn,
                  (select max(trim(h.province)) from public.shops h where c.cc <> '' and trim(h.shop_code) = c.cc))), '{}'::jsonb) from c),
      -- [วันที่, รหัสร้าน, สินค้า, รหัสสินค้า, หน่วย, จำนวน, ยอดสุทธิ]
      'rows', (select coalesce(jsonb_agg(jsonb_build_array(d, k, pn, pc, u, q, a) order by d desc, a desc), '[]'::jsonb) from g)
    )
  );
end $$;
revoke all on function public.my_sales_rows(date, date) from public, anon;
grant execute on function public.my_sales_rows(date, date) to authenticated;

insert into public.schema_migrations (version, name) values ('024', 'sales_own_rows') on conflict (version) do nothing;
