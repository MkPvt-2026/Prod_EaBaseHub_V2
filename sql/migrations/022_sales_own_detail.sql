-- ======================================================
-- 022_sales_own_detail.sql
-- หน้า "ยอดขายของฉัน": แตะกราฟแล้วดูรายละเอียด · 23 ธ.ค. 2569 · ต้องรัน 021 มาก่อน
--   my_sales_lines(ตั้งแต่, ถึง)         = ยอดแยก ร้าน × สินค้า (ใช้ตอนแตะกลุ่มสินค้า)
--   my_sales_lines(ตั้งแต่, ถึง, ร้าน)    = ยอดของร้านนั้น แยก สินค้า × วันที่ (ใช้ตอนแตะร้าน)
--   ส่งเฉพาะยอดของรหัสเซลที่ผูกกับบัญชีที่เปิดหน้า ไม่มีต้นทุน/กำไร
--   my_sales_report() แก้ให้แยกสินค้าตามชื่อ (เดิมแยกตามรหัส แต่ใน Express สินค้าหลายรุ่นใช้รหัสเดียวกัน หรือไม่มีรหัส)
-- รันซ้ำได้ ไม่ลบ/ไม่แก้ข้อมูลเดิม
-- ======================================================
create or replace function public.my_sales_lines(p_from date, p_to date, p_shop text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_code text;
begin
  select nullif(trim(express_sales_code), '') into v_code
    from public.profiles where id = auth.uid() and lower(coalesce(status, '')) = 'active';
  if v_code is null then return '[]'::jsonb; end if;

  return (
    with s as (
      select coalesce(customer_code, '') c, coalesce(customer_name, '') cn, trim(coalesce(product_name, '')) pn,
             coalesce(unit, '') u, coalesce(qty_net, 0) q, coalesce(amount_net, 0) a, report_date::date d
      from public.sales_data
      where sales_code = v_code and report_date::date between p_from and p_to
        and (p_shop is null or coalesce(customer_code, '') = p_shop)
    ), g as (
      select c, max(cn) cn, pn, u, case when p_shop is null then null else d end d, sum(q) q, sum(a) a
      from s group by c, pn, u, case when p_shop is null then null else d end
    )
    select coalesce(jsonb_agg(jsonb_build_object('shop', c, 'shop_name', cn, 'name', pn, 'unit', u, 'date', d, 'qty', q, 'amount', a)), '[]'::jsonb) from g
  );
end $$;
revoke all on function public.my_sales_lines(date, date, text) from public, anon;
grant execute on function public.my_sales_lines(date, date, text) to authenticated;

create or replace function public.my_sales_report(p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_code text; v_first date; v_last date; v_from date; v_to date;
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

  return jsonb_build_object(
    'code', v_code, 'first_date', v_first, 'last_date', v_last, 'from', v_from, 'to', v_to,
    'month_total', (select coalesce(sum(amount_net), 0) from public.sales_data
                    where sales_code = v_code and report_date::date between date_trunc('month', v_to)::date and v_to),
    'shops', (select coalesce(jsonb_agg(jsonb_build_object('code', c, 'name', n, 'amount', a) order by a desc), '[]'::jsonb)
              from (select customer_code c, max(customer_name) n, coalesce(sum(amount_net), 0) a
                    from public.sales_data
                    where sales_code = v_code and report_date::date between v_from and v_to
                    group by customer_code) s),
    'products', (select coalesce(jsonb_agg(jsonb_build_object('name', n, 'unit', u, 'qty', q, 'amount', a) order by a desc), '[]'::jsonb)
                 from (select trim(coalesce(product_name, '')) n, coalesce(unit, '') u, coalesce(sum(qty_net), 0) q, coalesce(sum(amount_net), 0) a
                       from public.sales_data
                       where sales_code = v_code and report_date::date between v_from and v_to
                       group by trim(coalesce(product_name, '')), coalesce(unit, '')) p)
  );
end $$;
revoke all on function public.my_sales_report(date, date) from public, anon;
grant execute on function public.my_sales_report(date, date) to authenticated;

insert into public.schema_migrations (version, name) values ('022', 'sales_own_detail') on conflict (version) do nothing;
