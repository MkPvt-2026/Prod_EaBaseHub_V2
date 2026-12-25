-- ======================================================
-- 029_exec_analysis.sql
-- หน้า "วิเคราะห์ธุรกิจ" ของผู้บริหาร · 25 ธ.ค. 2569
--   exec_key_customers(ถึงวันที่)  = ลูกค้าหลัก: ยอดแต่ละร้านตั้งแต่ต้นปี เทียบช่วงเดียวกันปีก่อน
--   exec_field_cost(ถึงวันที่)     = ค่าออกตลาด: ใบเคลียร์ (actuals) 6 เดือน เทียบยอดขาย + การเข้าร้าน
--   exec_special_price(ถึงวันที่)  = ราคาพิเศษ: ส่วนลดที่อนุมัติ 6 เดือน + ยอดซื้อของร้านหลังอนุมัติ
--   exec_factory_waste(ถึงวันที่)  = ของเสียโรงงาน 6 เดือน (สูตร % เดียวกับหน้าบัญชี) + จำนวนใบเคลม
--   แท็บ "ยอดขึ้น–ลง" ใช้ shop_analysis (028) ที่มีอยู่แล้ว
--   เดือนที่ยังไม่จบ เทียบเดือนก่อนถึงวันที่เดียวกัน (cut)
--   เปิดได้เฉพาะ admin · executive ที่สถานะ Active · ไม่ส่งต้นทุน/กำไร
-- อ่านอย่างเดียว ไม่แก้ข้อมูล · รันซ้ำได้
-- ======================================================

-- ---------- ตรวจสิทธิ์ (ใช้ภายในไฟล์นี้) ----------
create or replace function public.exec_analysis_guard()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and lower(coalesce(status, '')) = 'active'
      and lower(replace(coalesce(role, ''), ' ', '')) in ('admin', 'executive')
  ) then
    raise exception 'ดูวิเคราะห์ธุรกิจได้เฉพาะผู้บริหาร และ Admin' using errcode = '42501';
  end if;
end $$;

-- ข้อความ → ตัวเลข (ไม่ใช่ตัวเลข = 0) ใช้กับข้อมูลใน payload ของคำขอ
create or replace function public.exec_analysis_num(p text)
returns numeric language sql immutable set search_path = public as $$
  select case when replace(p, ',', '') ~ '^\s*-?\d+(\.\d+)?\s*$' then replace(p, ',', '')::numeric else 0 end;
$$;

-- ชื่อร้านสำหรับจับคู่: ตัดวงเล็บท้ายชื่อ (จังหวัดใน Express) ช่องว่าง และคำว่า "ร้าน" ข้างหน้า
create or replace function public.exec_analysis_shop(p text)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(regexp_replace(lower(coalesce(p, '')), '\s*\([^()]*\)\s*$', ''), '^\s*ร้าน|[\s"''.\-_/]', '', 'g');
$$;

-- ---------- 1) ลูกค้าหลัก ----------
create or replace function public.exec_key_customers(p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_first date; v_last date; v_to date; v_from date; v_pfrom date; v_pto date;
begin
  perform public.exec_analysis_guard();
  select min(report_date::date), max(report_date::date) into v_first, v_last from public.sales_data;
  if v_first is null then return jsonb_build_object('first_date', null, 'last_date', null); end if;
  v_to    := least(greatest(coalesce(p_to, v_last), (date_trunc('month', v_first) + interval '1 month - 1 day')::date), v_last); -- เลือกก่อนเดือนแรก = แสดงเดือนแรกเต็มเดือน
  v_from  := date_trunc('year', v_to)::date;
  v_pfrom := (v_from - interval '1 year')::date;
  -- สิ้นเดือน ก.พ. ปีอธิกสุรทิน: ถึงสิ้นเดือนเหมือนกันทั้งสองปี
  v_pto   := case when v_to = (date_trunc('month', v_to) + interval '1 month - 1 day')::date
                  then (date_trunc('month', v_to) - interval '1 year' + interval '1 month - 1 day')::date
                  else (v_to - interval '1 year')::date end;
  return (
    with s as (
      select report_date::date d, coalesce(nullif(trim(customer_code), ''), trim(coalesce(customer_name, ''))) k,
             trim(coalesce(customer_code, '')) cc, trim(coalesce(customer_name, '')) cn, coalesce(amount_net, 0) a
      from public.sales_data
      where report_date::date between v_from and v_to or report_date::date between v_pfrom and v_pto
    ), c as (
      select k, max(cc) cc, max(cn) cn,
             coalesce(sum(a) filter (where d >= v_from), 0) cur, coalesce(sum(a) filter (where d < v_from), 0) prev
      from s group by k
    ), l as ( -- ซื้อล่าสุด: ไม่นับวันที่มีแต่ใบคืนสินค้า
      select k, max(d) ld from (select k, d from s group by k, d having sum(a) > 0) x group by k
    ), h as (
      select trim(shop_code) cc, max(trim(province)) v from public.shops where coalesce(trim(shop_code), '') <> '' group by 1
    )
    select jsonb_build_object(
      'first_date', v_first, 'last_date', v_last, 'to', v_to, 'from', v_from, 'prev_from', v_pfrom, 'prev_to', v_pto,
      -- จำนวนวันที่มียอดขาย [ปีนี้, ปีก่อน]
      'days', (select jsonb_build_array(count(distinct d) filter (where d >= v_from), count(distinct d) filter (where d < v_from)) from s),
      -- [รหัสร้าน, ชื่อร้าน, จังหวัด, ยอดปีนี้, ยอดปีก่อน, ซื้อล่าสุด]
      'shops', (select coalesce(jsonb_agg(jsonb_build_array(c.k, c.cn, h.v, c.cur, c.prev, l.ld) order by c.cur desc), '[]'::jsonb)
                from c left join h on h.cc = c.cc left join l on l.k = c.k)
    )
  );
end $$;

-- ---------- 2) ค่าออกตลาด ----------
create or replace function public.exec_field_cost(p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_first date; v_last date; v_to date; v_from date; v_month date; v_cut int;
begin
  perform public.exec_analysis_guard();
  select min(report_date::date), max(report_date::date) into v_first, v_last from public.sales_data;
  if v_first is null then return jsonb_build_object('first_date', null, 'last_date', null); end if;
  v_to    := least(greatest(coalesce(p_to, v_last), (date_trunc('month', v_first) + interval '1 month - 1 day')::date), v_last); -- เลือกก่อนเดือนแรก = แสดงเดือนแรกเต็มเดือน
  v_month := date_trunc('month', v_to)::date;
  v_from  := (v_month - interval '5 months')::date;
  v_cut   := case when v_to = (v_month + interval '1 month - 1 day')::date then 31 else extract(day from v_to)::int end;
  return (
    with s as (
      select report_date::date d, trim(coalesce(sales_code, '')) n, trim(coalesce(sales_name, '')) nn,
             trim(coalesce(customer_code, '')) cc, coalesce(amount_net, 0) a
      from public.sales_data where report_date::date between v_from and v_to
    ), sm as (
      select ((extract(year from d) - extract(year from v_from)) * 12 + extract(month from d) - extract(month from v_from))::int m,
             n, max(nn) nn, sum(a) a, coalesce(sum(a) filter (where extract(day from d) <= v_cut), 0) ac
      from s group by 1, n
    ), a0 as (
      select to_jsonb(x) j from public.actuals x where x.end_date is not null and x.start_date is not null
    ), a1 as ( -- ใบเคลียร์ที่ส่งแล้ว (ไม่นับร่าง)
      select j->>'user_id' uid, trim(coalesce(j->>'user_name', '')) uname, j->>'ref_plan_id' plan,
             (j->>'start_date')::date sd, (j->>'end_date')::date ed,
             coalesce(nullif(public.exec_analysis_num(j->>'grand_total'), 0),
               public.exec_analysis_num(j->>'allowance_rate') * public.exec_analysis_num(j->>'allowance_days')
               + public.exec_analysis_num(j->>'hotel_rate') * public.exec_analysis_num(j->>'hotel_nights')
               + public.exec_analysis_num(j->>'other_cost')) c
      from a0 where lower(coalesce(j->>'status', '')) <> 'draft'
    ), am as ( -- ค่าใช้จ่ายลงในเดือนที่จบทริป
      select ((extract(year from ed) - extract(year from v_from)) * 12 + extract(month from ed) - extract(month from v_from))::int m,
             uid, max(uname) uname, sum(c) c, coalesce(sum(c) filter (where extract(day from ed) <= v_cut), 0) cc, count(*) k
      from a1 where ed between v_from and v_to group by 1, uid
    ), t0 as (
      select to_jsonb(x) - 'trips' j from public.trips x where x.end_date is not null and x.start_date is not null
    ), t1 as (
      select j->>'id' id, j->>'user_id' uid, trim(coalesce(j->>'user_name', '')) uname, (j->>'start_date')::date sd, (j->>'end_date')::date ed
      from t0 where coalesce(j->>'is_latest', 'true') <> 'false' and lower(coalesce(j->>'status', '')) <> 'draft'
    ), r1 as ( -- เข้าร้าน 1 ครั้ง = เซล × ร้าน × วัน
      select distinct j->>'sale_id' uid, j->>'shop_id' sid,
             coalesce(nullif(j->>'report_date', '')::date, (coalesce(j->>'submitted_at', j->>'created_at')::timestamptz at time zone 'Asia/Bangkok')::date) d
      from (select to_jsonb(x) j from public.reports x) y where j->>'shop_id' is not null
    )
    select jsonb_build_object(
      'first_date', v_first, 'last_date', v_last, 'to', v_to, 'from', v_from, 'month', v_month, 'cut', v_cut,
      -- ยอดขาย: [เดือน 0–5, รหัสเซล, ชื่อเซล, ยอด, ยอดถึงวันเทียบ]
      'sales', (select coalesce(jsonb_agg(jsonb_build_array(m, n, nn, a, ac)), '[]'::jsonb) from sm),
      -- ค่าออกตลาด: [เดือน 0–5, id เซล, ชื่อในใบ, บาท, บาทถึงวันเทียบ, จำนวนใบ]
      'costs', (select coalesce(jsonb_agg(jsonb_build_array(m, uid, uname, c, cc, k)), '[]'::jsonb) from am),
      -- บัญชีผู้ใช้: [id, ชื่อ, username, รหัสเซล Express]
      'people', (select coalesce(jsonb_agg(jsonb_build_array(j->>'id', coalesce(nullif(trim(j->>'display_name'), ''), trim(j->>'username')), j->>'username', trim(j->>'express_sales_code'))), '[]'::jsonb)
                 from (select to_jsonb(x) j from public.profiles x) y),
      -- เข้าร้านเดือนที่เลือก: [id เซล, รหัสร้าน (ว่าง = ร้านยังไม่มีรหัส), จำนวนครั้ง]
      'visits', (select coalesce(jsonb_agg(jsonb_build_array(uid, cc, k)), '[]'::jsonb) from (
                   select r1.uid, coalesce(trim(sh.shop_code), '') cc, count(*) k
                   from r1 left join public.shops sh on sh.id::text = r1.sid
                   where r1.d between v_month and v_to group by 1, 2) x),
      -- ร้านที่ซื้อเดือนที่เลือก: [รหัสเซล, รหัสร้าน]
      'buys', (select coalesce(jsonb_agg(jsonb_build_array(n, cc)), '[]'::jsonb) from (
                 select n, cc from s where d >= v_month and cc <> '' group by n, cc having sum(a) > 0) x),
      -- ทริปที่จบในเดือนที่เลือก แต่ยังไม่ส่งใบเคลียร์: [id เซล, ชื่อ, เริ่ม, จบ]
      'open_trips', (select coalesce(jsonb_agg(jsonb_build_array(t1.uid, t1.uname, t1.sd, t1.ed) order by t1.ed), '[]'::jsonb) from t1
                     where t1.ed between v_month and v_to
                       and not exists (select 1 from a1 where a1.plan = t1.id or (a1.uid = t1.uid and a1.sd <= t1.ed and a1.ed >= t1.sd)))
    )
  );
end $$;

-- ---------- 3) ราคาพิเศษ ----------
-- นับถึงวันนี้ (ไม่ใช่ถึงวันที่นำเข้ายอดขาย) · ยอดซื้อหลังอนุมัติ นับถึงวันล่าสุดที่มียอดขาย
create or replace function public.exec_special_price(p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_first date; v_sales date; v_to date; v_from date; v_month date; v_cut int;
begin
  perform public.exec_analysis_guard();
  select min((coalesce(approved_at, created_at)::timestamptz at time zone 'Asia/Bangkok')::date) into v_first
  from public.approval_requests where request_type = 'special_price' and request_status in ('approved', 'rejected');
  if v_first is null then return jsonb_build_object('first_date', null, 'last_date', null); end if;
  select max(report_date::date) into v_sales from public.sales_data;
  v_to    := least(greatest(coalesce(p_to, v_today), (date_trunc('month', v_first) + interval '1 month - 1 day')::date), v_today); -- เลือกก่อนเดือนแรก = แสดงเดือนแรกเต็มเดือน
  v_month := date_trunc('month', v_to)::date;
  v_from  := (v_month - interval '5 months')::date;
  v_cut   := case when v_to = (v_month + interval '1 month - 1 day')::date then 31 else extract(day from v_to)::int end;
  return (
    with q as (
      select id::text id, request_status st, trim(coalesce(shop_code, '')) cc, trim(coalesce(shop_name, '')) sn,
             trim(coalesce(province, '')) v, trim(coalesce(sale_name, '')) who, payload::jsonb -> 'items' items,
             (coalesce(approved_at, updated_at, created_at)::timestamptz at time zone 'Asia/Bangkok')::date d
      from public.approval_requests
      where request_type = 'special_price' and request_status in ('approved', 'rejected')
        and coalesce(approved_at, updated_at, created_at)::timestamptz >= (v_from::timestamp at time zone 'Asia/Bangkok')
    ), r as (
      select *, ((extract(year from d) - extract(year from v_from)) * 12 + extract(month from d) - extract(month from v_from))::int m
      from q where d between v_from and v_to
    ), it as (
      select r.id, o, trim(coalesce(x->>'name', '')) name, trim(coalesce(x->>'unit', '')) u, public.exec_analysis_num(x->>'qty') qty,
             public.exec_analysis_num(x->>'normal_price') np, public.exec_analysis_num(x->>'request_price') rp
      from r cross join lateral jsonb_array_elements(case when jsonb_typeof(r.items) = 'array' then r.items else '[]'::jsonb end) with ordinality y(x, o)
      where r.st = 'approved'
    ), ig as (
      select id, jsonb_agg(jsonb_build_array(name, u, qty, case when np > 0 and rp > 0 then np * qty else 0 end, case when np > 0 and rp > 0 then (np - rp) * qty else 0 end) order by o) items
      from it group by id -- ไม่กรอกราคาปกติหรือราคาที่ขอ = ไม่นับเป็นส่วนลด
    ), cu as ( -- ร้านใน Express
      select coalesce(nullif(trim(customer_code), ''), trim(coalesce(customer_name, ''))) k, max(trim(customer_code)) cc,
             public.exec_analysis_shop(max(customer_name)) nm
      from public.sales_data group by 1
    ), un as ( -- ชื่อซ้ำกันหลายร้าน = ไม่เดา
      select nm, max(k) k from cu where nm <> '' group by nm having count(*) = 1
    ), mt as (
      select r.id, r.d, coalesce(c1.k, un.k) k
      from r left join cu c1 on r.cc <> '' and c1.cc = r.cc
             left join un on c1.k is null and un.nm = public.exec_analysis_shop(r.sn)
      where r.st = 'approved'
    ), sd as (
      select coalesce(nullif(trim(customer_code), ''), trim(coalesce(customer_name, ''))) k, report_date::date d, sum(amount_net) a
      from public.sales_data where report_date::date >= v_from group by 1, 2
    ), bt as (
      select mt.id, coalesce(sum(sd.a), 0) a from mt left join sd on sd.k = mt.k and sd.d >= mt.d
      where mt.k is not null group by mt.id
    )
    select jsonb_build_object(
      'first_date', v_first, 'last_date', v_today, 'to', v_to, 'from', v_from, 'month', v_month, 'cut', v_cut, 'sales_to', v_sales,
      -- [เดือน 0–5, วันที่ตัดสิน, id, สถานะ, รหัสร้านในยอดขาย (null = จับคู่ไม่ได้), ชื่อร้าน, จังหวัด, เซล, ยอดซื้อหลังอนุมัติ, สินค้า[ชื่อ, หน่วย, จำนวน, ราคาปกติรวม, ส่วนลดรวม]]
      'requests', (select coalesce(jsonb_agg(jsonb_build_array(r.m, r.d, r.id, r.st, mt.k, r.sn, r.v, r.who, bt.a, coalesce(ig.items, '[]'::jsonb)) order by r.d desc), '[]'::jsonb)
                   from r left join mt on mt.id = r.id left join bt on bt.id = r.id left join ig on ig.id = r.id)
    )
  );
end $$;

-- ---------- 4) ของเสียโรงงาน ----------
-- % ของเสีย = ของเสียที่บัญชีตรวจแล้ว ÷ (ผลิตดี + ของเสียที่ตรวจแล้ว) สูตรเดียวกับหน้าบัญชี
create or replace function public.exec_factory_waste(p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_first date; v_to date; v_from date; v_month date; v_cut int;
begin
  perform public.exec_analysis_guard();
  select min(report_date) into v_first from public.factory_waste_reports where status <> 'cancelled';
  if v_first is null then return jsonb_build_object('first_date', null, 'last_date', null); end if;
  v_to    := least(greatest(coalesce(p_to, v_today), (date_trunc('month', v_first) + interval '1 month - 1 day')::date), v_today); -- เลือกก่อนเดือนแรก = แสดงเดือนแรกเต็มเดือน
  v_month := date_trunc('month', v_to)::date;
  v_from  := (v_month - interval '5 months')::date;
  v_cut   := case when v_to = (v_month + interval '1 month - 1 day')::date then 31 else extract(day from v_to)::int end;
  return (
    with r as (
      select id, report_date d, department_code dep, machine_no mc, total_waste_kg kg, status = 'accounting_checked' ok,
             ((extract(year from report_date) - extract(year from v_from)) * 12 + extract(month from report_date) - extract(month from v_from))::int m,
             extract(day from report_date) <= v_cut c
      from public.factory_waste_reports where status <> 'cancelled' and report_date between v_from and v_to
    ), w as (
      select m, c, dep, mc, sum(kg) kg, coalesce(sum(kg) filter (where ok), 0) okg from r group by 1, 2, 3, 4
    ), g as ( -- ยอดผลิตดี เฉพาะเครื่อง-วันที่มีรายการตรวจแล้ว
      select x.m, x.c, x.dep, x.mc, sum(p.production_kg) good
      from (select distinct m, c, d, dep, mc from r where ok) x
      join public.factory_production p on p.work_date = x.d and p.department_code = x.dep and p.machine_no = x.mc group by 1, 2, 3, 4
    ), cl as (
      select coalesce(nullif(j->>'claim_date', '')::date, ((j->>'created_at')::timestamptz at time zone 'Asia/Bangkok')::date) d
      from (select to_jsonb(x) j from public.claims x where coalesce(x.status, '') <> 'draft') y
    )
    select jsonb_build_object(
      'first_date', v_first, 'last_date', v_today, 'to', v_to, 'from', v_from, 'month', v_month, 'cut', v_cut,
      -- รหัสแผนก → [ชื่อ, เกณฑ์ของเสียสูงสุด %]
      'depts', (select coalesce(jsonb_object_agg(code, jsonb_build_array(name, (to_jsonb(dp)->>'max_waste_percent')::numeric)), '{}'::jsonb) from public.factory_departments dp),
      -- [เดือน 0–5, อยู่ในช่วงเทียบ, แผนก, เครื่อง, ของเสียทั้งหมด, ของเสียที่ตรวจแล้ว, ผลิตดี]
      'rows', (select coalesce(jsonb_agg(jsonb_build_array(w.m, w.c, w.dep, w.mc, w.kg, w.okg, coalesce(g.good, 0))), '[]'::jsonb)
               from w left join g on g.m = w.m and g.c = w.c and g.dep = w.dep and g.mc = w.mc),
      -- ปัญหา เดือนที่เลือก (5) และเดือนก่อนช่วงเดียวกัน (4): [เดือน, แผนก, ปัญหา, กก.]
      'problems', (select coalesce(jsonb_agg(jsonb_build_array(m, dep, p, kg)), '[]'::jsonb) from (
                     select r.m, r.dep, trim(i.problem_type) p, sum(i.waste_kg) kg from r join public.factory_waste_items i on i.report_id = r.id
                     where r.m = 5 or (r.m = 4 and r.c) group by 1, 2, 3) x),
      -- ใบแจ้งเคลม [เดือนที่เลือก, เดือนก่อนช่วงเดียวกัน]
      'claims', (select jsonb_build_array(count(*) filter (where d between v_month and v_to),
                   count(*) filter (where d >= (v_month - interval '1 month')::date and d < v_month and extract(day from d) <= v_cut)) from cl)
    )
  );
end $$;

revoke all on function public.exec_analysis_guard(), public.exec_analysis_num(text), public.exec_analysis_shop(text),
  public.exec_key_customers(date), public.exec_field_cost(date), public.exec_special_price(date), public.exec_factory_waste(date) from public, anon;
grant execute on function public.exec_key_customers(date), public.exec_field_cost(date), public.exec_special_price(date), public.exec_factory_waste(date) to authenticated;

insert into public.schema_migrations (version, name) values ('029', 'exec_analysis') on conflict (version) do nothing;
notify pgrst, 'reload schema';
