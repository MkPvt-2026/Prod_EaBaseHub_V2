-- ======================================================
-- 021_sales_own_report.sql
-- เซลดูยอดขายของตัวเอง (หน้า "ยอดขายของฉัน") · 22 ธ.ค. 2569
--   ใช้ข้อมูลชุดเดียวกับที่ Manager นำเข้าทุกวัน (sales_data) · ต้องรัน 008, 019 และ 020 มาก่อน
--
-- 1) เซลอ่านตาราง sales_data ตรง ๆ ไม่ได้ (ในตารางมียอดของทุกคน ต้นทุน และกำไร)
--    role อื่นอ่านได้ตามสิทธิ์เดิม
-- 2) my_sales_report() ส่งเฉพาะยอดของรหัสเซลที่ผูกกับบัญชีที่เปิดหน้า ไม่มีต้นทุน/กำไร
-- 3) ผูกรหัสเซล และเปลี่ยน role ได้เฉพาะ Admin (กันเซลเปลี่ยนเป็นรหัสคนอื่นเอง)
-- 4) sd_sales_codes() รายชื่อรหัสเซลให้ Admin เลือกในหน้าจัดการผู้ใช้
-- รันซ้ำได้ ไม่ลบ/ไม่แก้ข้อมูลเดิม
-- ======================================================

-- ------------------------------------------------------
-- 1) สิทธิ์อ่าน sales_data
-- ------------------------------------------------------
-- บัญชีนี้อ่านยอดของทุกคนได้ไหม (เซล / ผู้สมัครที่ยังไม่มี role / ไม่ได้เข้าระบบ = ไม่ได้)
create or replace function public.sd_can_read_all()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(replace(coalesce(p.role, ''), ' ', '')) not in ('', 'sales', 'sale', 'user')
  )
$$;
revoke all on function public.sd_can_read_all() from public;
grant execute on function public.sd_can_read_all() to anon, authenticated;

-- ถ้าตารางยังไม่เปิด RLS: ใส่สิทธิ์เดิมให้ครบก่อนแล้วค่อยเปิด (กันหน้า Manager อ่าน/นำเข้าไม่ได้)
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.sales_data'::regclass) then
    drop policy if exists sales_data_read_base on public.sales_data;
    create policy sales_data_read_base on public.sales_data for select to authenticated using (true);
    drop policy if exists sales_data_import_insert on public.sales_data;
    create policy sales_data_import_insert on public.sales_data for insert to authenticated
      with check ((select public.sd_can_import()));
    alter table public.sales_data enable row level security;
  end if;
end $$;

-- restrictive = ต้องผ่านข้อนี้ "เพิ่ม" จากสิทธิ์อ่านเดิมทุกข้อ จึงไม่ต้องลบสิทธิ์เดิม
drop policy if exists sales_data_hide_from_sales on public.sales_data;
create policy sales_data_hide_from_sales on public.sales_data
  as restrictive for select to public
  using ((select public.sd_can_read_all()));

create index if not exists sales_data_code_date_idx on public.sales_data (sales_code, report_date);

-- ------------------------------------------------------
-- 2) ยอดขายของฉัน
--    p_from / p_to ว่าง = เดือนล่าสุดที่บริษัทมีข้อมูล
--    ยอดเก่ายึดตามรหัสเซลในบิล (ร้านย้ายเซลแล้ว ยอดเก่ายังเป็นของคนเดิม)
-- ------------------------------------------------------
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
                 from (select max(product_name) n, coalesce(unit, '') u, coalesce(sum(qty_net), 0) q, coalesce(sum(amount_net), 0) a
                       from public.sales_data
                       where sales_code = v_code and report_date::date between v_from and v_to
                       group by product_code, coalesce(unit, '')) p)
  );
end $$;
revoke all on function public.my_sales_report(date, date) from public, anon;
grant execute on function public.my_sales_report(date, date) to authenticated;

-- ------------------------------------------------------
-- 3) รหัสเซล และ role เปลี่ยนได้เฉพาะ Admin
--    (auth.uid() ว่าง = SQL Editor / ระบบ → ทำได้ตามเดิม)
-- ------------------------------------------------------
create or replace function public.profiles_guard_sales_code()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.eau_is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if new.express_sales_code is not null then
      raise exception 'ผูกรหัสเซล Express ได้เฉพาะ Admin' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.express_sales_code is distinct from old.express_sales_code then
    raise exception 'ผูกรหัสเซล Express ได้เฉพาะ Admin' using errcode = '42501';
  end if;
  if new.role is distinct from old.role and lower(coalesce(new.role, '')) <> 'user' then
    raise exception 'เปลี่ยน Role ได้เฉพาะ Admin' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.profiles_guard_sales_code() from public;

drop trigger if exists profiles_guard_sales_code on public.profiles;
create trigger profiles_guard_sales_code before insert or update on public.profiles
  for each row execute function public.profiles_guard_sales_code();

-- ------------------------------------------------------
-- 4) รายชื่อรหัสเซลในข้อมูลยอดขาย (Admin เท่านั้น)
-- ------------------------------------------------------
create or replace function public.sd_sales_codes()
returns table (code text, name text) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eau_is_admin() then
    raise exception 'เฉพาะ Admin' using errcode = '42501';
  end if;
  return query
    select s.sales_code::text, max(s.sales_name)::text from public.sales_data s
    where coalesce(s.sales_code, '') <> '' group by s.sales_code order by 1;
end $$;
revoke all on function public.sd_sales_codes() from public, anon;
grant execute on function public.sd_sales_codes() to authenticated;

insert into public.schema_migrations (version, name) values ('021', 'sales_own_report') on conflict (version) do nothing;
