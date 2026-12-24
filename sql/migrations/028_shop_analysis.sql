-- ======================================================
-- 028_shop_analysis.sql
-- หน้า "วิเคราะห์ร้านค้า" · 24 ธ.ค. 2569
--   shop_analysis(ถึงวันที่) = ยอดขาย 6 เดือน (เดือน × เซล × ร้าน × สินค้า) + การเข้าเยี่ยมจากรายงานเข้าร้าน + ใบแจ้งเคลม
--   ว่าง = ถึงวันล่าสุดที่บริษัทมียอดขาย
--   เดือนที่ยังไม่จบ เทียบเดือนก่อนถึงวันที่เดียวกัน (cut) เช่น 1–24 ต.ค. กับ 1–24 ก.ย.
--   เปิดได้เฉพาะ admin · manager · executive · marketing ที่สถานะ Active · ไม่ส่งต้นทุน/กำไร
-- อ่านอย่างเดียว ไม่แก้ข้อมูล · รันซ้ำได้
-- ======================================================
create or replace function public.shop_analysis(p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_first date; v_last date; v_to date; v_from date; v_month date; v_cut int; v_seen date;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and lower(coalesce(status, '')) = 'active'
      and lower(replace(coalesce(role, ''), ' ', '')) in ('admin', 'manager', 'executive', 'marketing')
  ) then
    raise exception 'ดูวิเคราะห์ร้านค้าได้เฉพาะ Admin, Manager, ผู้บริหาร และการตลาด' using errcode = '42501';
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
  -- ดูข้อมูลล่าสุดอยู่: นับการเข้าเยี่ยมและเคลมถึงวันนี้ เพราะยอดขายมักนำเข้าช้ากว่า
  v_seen  := case when v_to = v_last then greatest(v_to, (now() at time zone 'Asia/Bangkok')::date) else v_to end;

  return (
    with s0 as (
      select report_date::date d,
             coalesce(nullif(trim(customer_code), ''), trim(coalesce(customer_name, ''))) k,
             trim(coalesce(customer_code, '')) cc, trim(coalesce(customer_name, '')) cn,
             trim(coalesce(sales_code, '')) n, trim(coalesce(sales_name, '')) nn,
             trim(coalesce(product_name, '')) pn, trim(coalesce(product_code, '')) pc, trim(coalesce(unit, '')) u,
             coalesce(qty_net, 0) q, coalesce(amount_net, 0) a
      from public.sales_data where report_date::date <= v_to
    ), s as (
      select *, ((extract(year from d) - extract(year from v_from)) * 12 + extract(month from d) - extract(month from v_from))::int m
      from s0 where d >= v_from
    ), g as (
      select m, n, k, pn, pc, u, sum(q) q, sum(a) a,
             coalesce(sum(a) filter (where extract(day from d) <= v_cut), 0) ac, max(d) ld
      from s group by m, n, k, pn, pc, u
    ), c as (
      select k, max(cc) cc, max(cn) cn from s group by k
    ), life as ( -- ซื้อครั้งแรก/ล่าสุด นับเฉพาะวันที่ยอดเป็นบวก (ไม่นับใบคืนสินค้า)
      select k, min(d) fd, max(d) ld from (select k, d from s0 group by k, d having sum(a) > 0) x group by k
    ), p as (
      select pn, pc, u, row_number() over (order by pn, pc, u) - 1 i from (select distinct pn, pc, u from g) x
    ), shid as (
      select j->>'id' id, coalesce(trim(j->>'shop_code'), '') cc, coalesce(trim(j->>'shop_name'), '') name, coalesce(trim(j->>'province'), '') v
      from (select to_jsonb(x) j from public.shops x) y
    ), h as (
      select cc, max(v) v from shid where cc <> '' group by cc
    ), shname as ( -- ใบเคลมเก็บชื่อร้าน ไม่ได้เก็บรหัส · ชื่อซ้ำกันหลายร้าน = ไม่เดา
      select name, max(cc) cc, max(v) v from shid where name <> '' group by name having count(*) = 1
    ), pr as (
      select j->>'id' id, coalesce(nullif(trim(j->>'display_name'), ''), trim(j->>'username'), '') name
      from (select to_jsonb(x) j from public.profiles x) y
    ), pd as (
      select y.j->>'id' id, trim(y.j->>'name') name from (select to_jsonb(x) j from public.products x) y
    ), r1 as (
      select j, coalesce(nullif(j->>'report_date', '')::date,
                         (coalesce(j->>'submitted_at', j->>'created_at')::timestamptz at time zone 'Asia/Bangkok')::date) d
      from (select to_jsonb(x) j from public.reports x) y where j->>'shop_id' is not null
    ), r2 as ( -- เข้าร้าน 1 ครั้ง = เซล × ร้าน × วัน (รายงานหนึ่งครั้งมีได้หลายแถว แถวละสินค้า)
      select r1.d, r1.j->>'shop_id' sid, r1.j->>'sale_id' uid, max(nullif(trim(r1.j->>'status_visit'), '')) st,
             string_agg(distinct coalesce(pd.name, nullif(trim(r1.j->'attributes'->>'_other_product'), '')), ', ') items,
             max(nullif(trim(r1.j->>'note'), '')) note
      from r1 left join pd on pd.id = r1.j->>'product_id'
      where r1.d <= v_seen group by 1, 2, 3
    ), c1 as (
      select j, coalesce(nullif(j->>'claim_date', '')::date, ((j->>'created_at')::timestamptz at time zone 'Asia/Bangkok')::date) d
      from (select to_jsonb(x) j from public.claims x where coalesce(x.status, '') <> 'draft') y
    )
    select jsonb_build_object(
      'first_date', v_first, 'last_date', v_last, 'to', v_to, 'from', v_from, 'month', v_month, 'cut', v_cut,
      -- จำนวนวันที่มียอดขาย: [เดือนนี้, เดือนก่อนถึงวันเดียวกัน] ใช้เตือนเมื่อนำเข้าไม่ครบ
      'days', (select jsonb_build_array(count(distinct d) filter (where m = 5),
                                        count(distinct d) filter (where m = 4 and extract(day from d) <= v_cut)) from s),
      -- รหัสเซล → ชื่อ
      'people', (select coalesce(jsonb_object_agg(n, nn), '{}'::jsonb) from (select n, max(nn) nn from s group by n) x),
      -- รหัสร้าน → [ชื่อ, จังหวัด, ซื้อครั้งแรก, ซื้อล่าสุด] (ครั้งแรก/ล่าสุด จากยอดขายทั้งหมดที่เคยนำเข้า)
      'shops', (select coalesce(jsonb_object_agg(c.k, jsonb_build_array(c.cn, h.v, life.fd, life.ld)), '{}'::jsonb)
                from c left join h on h.cc = c.cc left join life on life.k = c.k),
      -- [สินค้า, รหัสสินค้า, หน่วย]
      'products', (select coalesce(jsonb_agg(jsonb_build_array(pn, pc, u) order by i), '[]'::jsonb) from p),
      -- [เดือน 0–5 (5 = เดือนที่เลือก), รหัสร้าน, ลำดับสินค้า, รหัสเซล, ยอด, ยอดถึงวันเทียบ, จำนวน, วันที่ขายล่าสุด]
      'rows', (select coalesce(jsonb_agg(jsonb_build_array(g.m, g.k, p.i, g.n, g.a, g.ac, g.q, g.ld)), '[]'::jsonb)
               from g join p on p.pn = g.pn and p.pc = g.pc and p.u = g.u),
      -- เข้าเยี่ยมล่าสุดของแต่ละร้าน (ทั้งหมดที่เคยมีรายงาน): [รหัสร้าน, ชื่อร้าน, จังหวัด, วันที่]
      'seen', (select coalesce(jsonb_agg(jsonb_build_array(z.cc, z.name, z.v, x.d)), '[]'::jsonb)
               from (select sid, max(d) d from r2 group by sid) x join shid z on z.id = x.sid),
      -- การเข้าเยี่ยม 6 เดือน: [วันที่, รหัสร้าน, ชื่อร้าน, จังหวัด, ชื่อเซล, ผลการเยี่ยม, สินค้าที่สนใจ, หมายเหตุ]
      'visits', (select coalesce(jsonb_agg(jsonb_build_array(r2.d, z.cc, z.name, z.v, pr.name, r2.st, r2.items, left(r2.note, 120)) order by r2.d desc), '[]'::jsonb)
                 from r2 join shid z on z.id = r2.sid left join pr on pr.id = r2.uid where r2.d >= v_from),
      -- ใบเคลม 6 เดือน: [วันที่, รหัสร้าน, ชื่อร้าน, จังหวัด, สินค้า, สาเหตุ, สถานะ]
      'claims', (select coalesce(jsonb_agg(jsonb_build_array(c1.d, z.cc, trim(c1.j->>'customer'), z.v, trim(coalesce(c1.j->>'product', '')),
                          c1.j->'claim_types', coalesce(nullif(c1.j->>'qc_status', ''), c1.j->>'status')) order by c1.d desc), '[]'::jsonb)
                 from c1 left join shname z on z.name = trim(c1.j->>'customer')
                 where c1.d between v_from and v_seen and coalesce(trim(c1.j->>'customer'), '') <> '')
    )
  );
end $$;
revoke all on function public.shop_analysis(date) from public, anon;
grant execute on function public.shop_analysis(date) to authenticated;

insert into public.schema_migrations (version, name) values ('028', 'shop_analysis') on conflict (version) do nothing;
notify pgrst, 'reload schema';
