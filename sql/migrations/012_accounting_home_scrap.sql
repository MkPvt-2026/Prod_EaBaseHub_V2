-- ======================================================
-- 012_accounting_home_scrap.sql
-- หน้าแรกฝ่ายบัญชี + ตรวจรับของเสีย (21 ธ.ค. 69) — ต้องรัน 010, 011 ก่อน
--   1) สิทธิ์แอปบัญชีรายคน: profiles.acc_apps
--        credit = ตรวจวงเงินเฉพาะบิล
--      ว่าง (null) = ใช้ค่าตาม Role: บัญชี → credit · Admin → ทุกแอป · Role อื่น → ไม่มี
--      (แอปของเสียฝั่งบัญชี ใช้ profiles.factory_apps เดิม: accounting = ตรวจรับของเสีย · summary = รายงานของเสีย)
--   2) ยอดผลิตดี (kg) รายเครื่อง-รายวัน: ตาราง factory_production
--   3) บัญชีตรวจรับ (กรอกยอดผลิตดี) / ตีกลับให้หัวหน้าแก้
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

alter table public.profiles add column if not exists acc_apps text[];

alter table public.factory_waste_reports
  add column if not exists returned_reason text,
  add column if not exists returned_name   text,
  add column if not exists returned_at     timestamptz;

-- ---------- 1) สิทธิ์แอปบัญชี ----------
create or replace function public.acc_my_apps() returns text[]
language sql security definer stable set search_path = public as $$
  select case
    when lower(p.role) = 'admin' then array['credit']
    when p.acc_apps is not null then p.acc_apps
    when lower(p.role) = 'accounting' then array['credit']
    else array[]::text[]
  end
  from public.profiles p
  where p.id = auth.uid() and lower(coalesce(nullif(p.status, ''), 'active')) = 'active';
$$;
grant execute on function public.acc_my_apps() to authenticated;

-- ---------- 2) ยอดผลิตดี ----------
create table if not exists public.factory_production (
  work_date       date not null,
  department_code text not null references public.factory_departments(code) on update cascade,
  machine_no      text not null,
  production_kg   numeric(12,2) not null check (production_kg >= 0),
  entered_by      uuid,
  entered_name    text,
  updated_at      timestamptz not null default now(),
  primary key (work_date, department_code, machine_no)
);
alter table public.factory_production enable row level security;
drop policy if exists factory_production_read on public.factory_production;
create policy factory_production_read on public.factory_production for select to authenticated
  using ((public.factory_has_app('accounting') or public.factory_has_app('summary'))
         and public.factory_can_dept(department_code));
-- เขียนผ่านฟังก์ชันด้านล่างเท่านั้น
revoke insert, update, delete on public.factory_production from anon, authenticated;
grant select on public.factory_production to authenticated;

-- ---------- 3) ตรวจรับ / ตีกลับ ----------
-- p_rows = [{ "date":"2026-12-21", "dept":"PIPE", "machine":"ท่อ2", "production_kg":1240 }, ...]
-- บันทึกยอดผลิตของเครื่อง-วันนั้น และตั้งรายงานที่ส่งบัญชีแล้วทั้งหมดของเครื่อง-วันนั้น เป็น "บัญชีตรวจแล้ว"
-- (กรอกซ้ำได้ เพื่อแก้ยอดผลิตของรายการที่ตรวจแล้ว)
create or replace function public.factory_acc_check(p_rows jsonb)
returns jsonb language plpgsql security definer volatile set search_path = public as $$
declare
  x jsonb;
  v_date date; v_dept text; v_machine text; v_kg numeric;
  v_name text := public.factory_my_name();
  n_rows int := 0; n_reports int := 0; k int;
begin
  if not public.factory_has_app('accounting') then
    raise exception 'NO_ACCESS' using hint = 'บัญชีนี้ไม่มีสิทธิ์ตรวจรับของเสีย';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'BAD_INPUT' using hint = 'ข้อมูลไม่ถูกต้อง';
  end if;
  for x in select * from jsonb_array_elements(p_rows) loop
    v_date := (x->>'date')::date;
    v_dept := x->>'dept';
    v_machine := x->>'machine';
    v_kg := round((x->>'production_kg')::numeric, 2);
    if v_date is null or coalesce(v_dept, '') = '' or coalesce(v_machine, '') = '' then
      raise exception 'BAD_INPUT' using hint = 'ข้อมูลไม่ครบ (วันที่ แผนก เครื่อง)';
    end if;
    if v_kg is null or v_kg <= 0 then
      raise exception 'BAD_KG' using hint = 'ยอดผลิตดีต้องมากกว่า 0 (' || v_machine || ')';
    end if;
    if not public.factory_can_dept(v_dept) then
      raise exception 'BAD_DEPT' using hint = 'ไม่ใช่แผนกที่คุณดูแล';
    end if;
    insert into public.factory_production (work_date, department_code, machine_no, production_kg, entered_by, entered_name, updated_at)
    values (v_date, v_dept, v_machine, v_kg, auth.uid(), v_name, now())
    on conflict (work_date, department_code, machine_no) do update
      set production_kg = excluded.production_kg, entered_by = excluded.entered_by,
          entered_name = excluded.entered_name, updated_at = now();
    update public.factory_waste_reports set
      status = 'accounting_checked', production_kg = v_kg,
      accounting_by = auth.uid(), accounting_at = now(), updated_at = now()
    where report_date = v_date and department_code = v_dept and machine_no = v_machine
      and status in ('sent_accounting', 'accounting_checked');
    get diagnostics k = row_count;
    n_rows := n_rows + 1; n_reports := n_reports + k;
  end loop;
  return jsonb_build_object('machines', n_rows, 'reports', n_reports);
end;
$$;

-- ตีกลับให้หัวหน้าแก้ (เฉพาะที่ส่งบัญชีแล้ว ยังไม่ตรวจ) → กลับเป็น "รอตรวจ"
create or replace function public.factory_acc_return(p_ids uuid[], p_reason text)
returns int language plpgsql security definer volatile set search_path = public as $$
declare n int;
begin
  if not public.factory_has_app('accounting') then
    raise exception 'NO_ACCESS' using hint = 'บัญชีนี้ไม่มีสิทธิ์ตีกลับ';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'NO_REASON' using hint = 'กรุณาใส่เหตุผลที่ตีกลับ';
  end if;
  update public.factory_waste_reports set
    status = 'pending', returned_reason = left(btrim(p_reason), 300),
    returned_name = public.factory_my_name(), returned_at = now(), updated_at = now()
  where id = any(p_ids) and status = 'sent_accounting' and public.factory_can_dept(department_code);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.factory_acc_check(jsonb) from public, anon;
revoke execute on function public.factory_acc_return(uuid[], text) from public, anon;
grant execute on function public.factory_acc_check(jsonb) to authenticated;
grant execute on function public.factory_acc_return(uuid[], text) to authenticated;

notify pgrst, 'reload schema';

-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('012', 'accounting_home_scrap')
on conflict (version) do nothing;
