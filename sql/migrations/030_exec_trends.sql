-- ======================================================
-- 030_exec_trends.sql
-- กราฟเส้นในหน้า "วิเคราะห์ธุรกิจ" ของผู้บริหาร · 25 ธ.ค. 2569
--   exec_trends('sales', ถึงวันที่) = ยอดขายสะสมรายวันตั้งแต่ต้นปี เทียบปีก่อนทั้งปี
--   exec_trends('cost',  ถึงวันที่) = ค่าออกตลาดและยอดขาย 12 เดือน
--   exec_trends('waste', ถึงวันที่) = ของเสียที่บัญชีตรวจแล้วและยอดผลิตดี 12 เดือน
--   นิยามและสิทธิ์เดียวกับ 029 (admin · executive) · ต้องรัน 029 ก่อน
-- อ่านอย่างเดียว ไม่แก้ข้อมูล · รันซ้ำได้
-- ======================================================
create or replace function public.exec_trends(p_kind text, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_first date; v_last date; v_to date; v_from date; v_year date; v_pyear date;
begin
  perform public.exec_analysis_guard();
  if p_kind in ('sales', 'cost') then
    select min(report_date::date), max(report_date::date) into v_first, v_last from public.sales_data;
  elsif p_kind = 'waste' then
    v_last := (now() at time zone 'Asia/Bangkok')::date;
    select min(report_date) into v_first from public.factory_waste_reports where status <> 'cancelled';
  else
    raise exception 'ไม่รู้จักกราฟ %', p_kind using errcode = '22023';
  end if;
  if v_first is null then return jsonb_build_object('first_date', null); end if;
  v_to   := least(greatest(coalesce(p_to, v_last), (date_trunc('month', v_first) + interval '1 month - 1 day')::date), v_last); -- เหมือน 029
  v_from := (date_trunc('month', v_to) - interval '11 months')::date;

  if p_kind = 'sales' then
    v_year  := date_trunc('year', v_to)::date;
    v_pyear := (v_year - interval '1 year')::date;
    return (
      with d as (
        select report_date::date d, sum(coalesce(amount_net, 0)) a from public.sales_data
        where report_date::date between v_pyear and v_to group by 1
      ), c as (
        select d, sum(a) over (partition by d >= v_year order by d) a from d
      )
      select jsonb_build_object(
        'first_date', v_first, 'to', v_to, 'prev_to', (v_to - interval '1 year')::date,
        -- [วันที่, ยอดสะสมตั้งแต่ 1 ม.ค.]
        'now',  (select coalesce(jsonb_agg(jsonb_build_array(d, a) order by d), '[]'::jsonb) from c where d >= v_year),
        'prev', (select coalesce(jsonb_agg(jsonb_build_array(d, a) order by d), '[]'::jsonb) from c where d < v_year))
    );
  elsif p_kind = 'cost' then
    return (
      with s as (
        select date_trunc('month', report_date::date)::date m, sum(coalesce(amount_net, 0)) a
        from public.sales_data where report_date::date between v_from and v_to group by 1
      ), a0 as (
        select to_jsonb(x) j from public.actuals x where x.end_date is not null and x.start_date is not null
      ), c as ( -- ใบเคลียร์ที่ส่งแล้ว ลงในเดือนที่จบทริป (สูตรเดียวกับ exec_field_cost)
        select date_trunc('month', (j->>'end_date')::date)::date m,
               sum(coalesce(nullif(public.exec_analysis_num(j->>'grand_total'), 0),
                 public.exec_analysis_num(j->>'allowance_rate') * public.exec_analysis_num(j->>'allowance_days')
                 + public.exec_analysis_num(j->>'hotel_rate') * public.exec_analysis_num(j->>'hotel_nights')
                 + public.exec_analysis_num(j->>'other_cost'))) c
        from a0 where lower(coalesce(j->>'status', '')) <> 'draft' and (j->>'end_date')::date between v_from and v_to group by 1
      )
      -- 12 เดือน เก่า → ใหม่: [ค่าออกตลาด, ยอดขาย]
      select jsonb_build_object('first_date', v_first, 'to', v_to, 'months',
        jsonb_agg(jsonb_build_array(coalesce(c.c, 0), coalesce(s.a, 0)) order by g.m))
      from (select (v_from + make_interval(months => i))::date m from generate_series(0, 11) i) g
      left join s on s.m = g.m left join c on c.m = g.m
    );
  end if;

  return (
    with r as (
      select report_date d, date_trunc('month', report_date)::date m, department_code dep, machine_no mc, total_waste_kg kg
      from public.factory_waste_reports where status = 'accounting_checked' and report_date between v_from and v_to
    ), w as (
      select m, sum(kg) kg from r group by 1
    ), g as ( -- ยอดผลิตดี เฉพาะเครื่อง-วันที่มีรายการตรวจแล้ว
      select x.m, sum(p.production_kg) good from (select distinct m, d, dep, mc from r) x
      join public.factory_production p on p.work_date = x.d and p.department_code = x.dep and p.machine_no = x.mc group by 1
    )
    -- 12 เดือน เก่า → ใหม่: [ของเสียที่ตรวจแล้ว, ผลิตดี]
    select jsonb_build_object('first_date', v_first, 'to', v_to, 'months',
      jsonb_agg(jsonb_build_array(coalesce(w.kg, 0), coalesce(g.good, 0)) order by t.m))
    from (select (v_from + make_interval(months => i))::date m from generate_series(0, 11) i) t
    left join w on w.m = t.m left join g on g.m = t.m
  );
end $$;

revoke all on function public.exec_trends(text, date) from public, anon;
grant execute on function public.exec_trends(text, date) to authenticated;

insert into public.schema_migrations (version, name) values ('030', 'exec_trends') on conflict (version) do nothing;
notify pgrst, 'reload schema';
