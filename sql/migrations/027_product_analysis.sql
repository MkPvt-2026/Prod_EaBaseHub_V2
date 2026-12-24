-- ======================================================
-- 027_product_analysis.sql
-- หน้า "วิเคราะห์สินค้า" · 24 ธ.ค. 2569
--   product_analysis(ถึงวันที่) = ยอดขาย 6 เดือน (เดือน × เซล × ร้าน × สินค้า) + รายงานเข้าร้านที่ระบุสินค้า + ใบแจ้งเคลม
--   ว่าง = ถึงวันล่าสุดที่บริษัทมียอดขาย
--   เดือนที่ยังไม่จบ เทียบเดือนก่อนถึงวันที่เดียวกัน (cut) เช่น 1–24 ต.ค. กับ 1–24 ก.ย.
--   เปิดได้เฉพาะ admin · manager · executive · marketing ที่สถานะ Active · ไม่ส่งต้นทุน/กำไร
-- อ่านอย่างเดียว ไม่แก้ข้อมูล · รันซ้ำได้
-- ======================================================
create or replace function public.product_analysis(p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_first date; v_last date; v_to date; v_from date; v_month date; v_cut int;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and lower(coalesce(status, '')) = 'active'
      and lower(replace(coalesce(role, ''), ' ', '')) in ('admin', 'manager', 'executive', 'marketing')
  ) then
    raise exception 'ดูวิเคราะห์สินค้าได้เฉพาะ Admin, Manager, ผู้บริหาร และการตลาด' using errcode = '42501';
  end if;

  select min(report_date::date), max(report_date::date) into v_first, v_last from public.sales_data;
  if v_first is null then
    return jsonb_build_object('first_date', null, 'last_date', null);
  end if;

  v_to    := greatest(v_first, least(coalesce(p_to, v_last), v_last));
  v_month := date_trunc('month', v_to)::date;
  v_from  := (v_month - interval '5 months')::date;
  -- จบเดือนแล้ว = เทียบเต็มเดือน
  v_cut   := case when v_to = (v_month + interval '1 month - 1 day')::date then 31 else extract(day from v_to)::int end;

  return (
    with s as (
      select report_date::date d,
             ((extract(year from report_date::date) - extract(year from v_from)) * 12
               + extract(month from report_date::date) - extract(month from v_from))::int m,
             trim(coalesce(sales_code, '')) n, trim(coalesce(sales_name, '')) nn,
             coalesce(nullif(trim(customer_code), ''), trim(coalesce(customer_name, ''))) k,
             trim(coalesce(customer_code, '')) cc, trim(coalesce(customer_name, '')) cn,
             trim(coalesce(product_name, '')) pn, trim(coalesce(product_code, '')) pc, trim(coalesce(unit, '')) u,
             coalesce(qty_net, 0) q, coalesce(amount_net, 0) a
      from public.sales_data
      where report_date::date between v_from and v_to
    ), g as (
      select m, n, k, pn, pc, u, sum(q) q, sum(a) a,
             coalesce(sum(a) filter (where extract(day from d) <= v_cut), 0) ac, max(d) ld
      from s group by m, n, k, pn, pc, u
    ), c as (
      select k, max(cc) cc, max(cn) cn from s group by k
    ), p as (
      select pn, pc, u, row_number() over (order by pn, pc, u) - 1 i from (select distinct pn, pc, u from g) x
    ), sh as (
      select to_jsonb(x) j from public.shops x
    ), h as (
      select trim(j->>'shop_code') cc, max(trim(j->>'province')) v from sh where coalesce(trim(j->>'shop_code'), '') <> '' group by 1
    ), shid as (
      select j->>'id' id, coalesce(trim(j->>'shop_code'), '') cc, coalesce(trim(j->>'shop_name'), '') name, trim(j->>'province') v from sh
    ), shname as ( -- ใบเคลมเก็บชื่อร้าน ไม่ได้เก็บรหัส
      select distinct on (name) name, id, cc, v from shid where name <> '' order by name, (cc <> '') desc, id
    ), pr as (
      select j->>'id' id, coalesce(trim(j->>'express_sales_code'), '') code,
             coalesce(nullif(trim(j->>'display_name'), ''), trim(j->>'username'), '') name
      from (select to_jsonb(x) j from public.profiles x) y
    ), ca as (
      select j->>'id' id, trim(j->>'name') name from (select to_jsonb(x) j from public.categories x) y
    ), pd as (
      select y.j->>'id' id, trim(y.j->>'name') name, coalesce(ca.name, '') cat
      from (select to_jsonb(x) j from public.products x) y left join ca on ca.id = y.j->>'category_id'
    ), r0 as (
      select to_jsonb(x) j from public.reports x
    ), r1 as (
      select j, coalesce(nullif(j->>'report_date', '')::date,
                         (coalesce(j->>'submitted_at', j->>'created_at')::timestamptz at time zone 'Asia/Bangkok')::date) d
      from r0 where j->>'product_id' is not null or j->'attributes'->>'_other_product' is not null
    ), rp as (
      select r1.d, r1.j->>'shop_id' sid, r1.j->>'sale_id' uid,
             coalesce(pd.name, trim(r1.j->'attributes'->>'_other_product')) name,
             coalesce(nullif(pd.cat, ''), r1.j->'attributes'->>'_other_category', '') cat
      from r1 left join pd on pd.id = r1.j->>'product_id'
      where r1.d between v_month and v_to
    ), c0 as (
      select to_jsonb(x) j from public.claims x where coalesce(x.status, '') <> 'draft'
    ), c1 as (
      select j, coalesce(nullif(j->>'claim_date', '')::date, ((j->>'created_at')::timestamptz at time zone 'Asia/Bangkok')::date) d from c0
    )
    select jsonb_build_object(
      'first_date', v_first, 'last_date', v_last, 'to', v_to, 'from', v_from, 'month', v_month, 'cut', v_cut,
      -- จำนวนวันที่มียอดขาย: [เดือนนี้, เดือนก่อนถึงวันเดียวกัน] ใช้เตือนเมื่อนำเข้าไม่ครบ
      'days', (select jsonb_build_array(count(distinct d) filter (where m = 5),
                                        count(distinct d) filter (where m = 4 and extract(day from d) <= v_cut)) from s),
      -- รหัสเซล → ชื่อ
      'people', (select coalesce(jsonb_object_agg(n, nn), '{}'::jsonb) from (select n, max(nn) nn from s group by n) x),
      -- รหัสร้าน → [ชื่อ, จังหวัด]
      'shops', (select coalesce(jsonb_object_agg(c.k, jsonb_build_array(c.cn, h.v)), '{}'::jsonb) from c left join h on h.cc = c.cc),
      -- [สินค้า, รหัสสินค้า, หน่วย]
      'products', (select coalesce(jsonb_agg(jsonb_build_array(pn, pc, u) order by i), '[]'::jsonb) from p),
      -- [เดือน 0–5 (5 = เดือนที่เลือก), รหัสร้าน, ลำดับสินค้า, รหัสเซล, ยอด, ยอดถึงวันเทียบ, จำนวน, วันที่ขายล่าสุด]
      'rows', (select coalesce(jsonb_agg(jsonb_build_array(g.m, g.k, p.i, g.n, g.a, g.ac, g.q, g.ld)), '[]'::jsonb)
               from g join p on p.pn = g.pn and p.pc = g.pc and p.u = g.u),
      -- รายงานเข้าร้านที่ระบุสินค้า เดือนที่เลือก: [วันที่, รหัสร้าน, ชื่อร้าน, จังหวัด, สินค้า, หมวด, รหัสเซล, ชื่อเซล, id เซล]
      'interest', (select coalesce(jsonb_agg(jsonb_build_array(rp.d, coalesce(nullif(z.cc, ''), 'id:' || rp.sid), z.name, z.v, rp.name, rp.cat, pr.code, pr.name, rp.uid)), '[]'::jsonb)
                   from rp left join shid z on z.id = rp.sid left join pr on pr.id = rp.uid
                   where coalesce(rp.name, '') <> '' and rp.sid is not null),
      -- ใบเคลม 6 เดือน: [วันที่, สินค้า, ชื่อร้าน, จังหวัด, สาเหตุ, สถานะ, รหัสเซล, ชื่อเซล, id เซล]
      'claims', (select coalesce(jsonb_agg(jsonb_build_array(c1.d, trim(c1.j->>'product'), trim(coalesce(c1.j->>'customer', '')), z.v,
                          c1.j->'claim_types', coalesce(nullif(c1.j->>'qc_status', ''), c1.j->>'status'),
                          pr.code, coalesce(nullif(pr.name, ''), c1.j->>'emp_name'), c1.j->>'user_id') order by c1.d desc), '[]'::jsonb)
                 from c1 left join shname z on z.name = trim(c1.j->>'customer') left join pr on pr.id = c1.j->>'user_id'
                 where c1.d between v_from and v_to and coalesce(trim(c1.j->>'product'), '') <> '')
    )
  );
end $$;
revoke all on function public.product_analysis(date) from public, anon;
grant execute on function public.product_analysis(date) to authenticated;

insert into public.schema_migrations (version, name) values ('027', 'product_analysis') on conflict (version) do nothing;
notify pgrst, 'reload schema';
