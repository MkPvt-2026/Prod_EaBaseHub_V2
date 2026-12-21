-- ======================================================
-- 011_factory_access_review.sql
-- ระบบบันทึกของเสีย รอบ 2 (21 ธ.ค. 69) — ต้องรัน 010 ก่อน
--   1) สิทธิ์รายคน: profiles.factory_apps = แอปของเสียที่คนนี้ใช้ได้ (ใช้ได้กับทุก Role)
--        entry = บันทึกของเสีย · review = ตรวจรายวัน/ส่งบัญชี · accounting = บัญชีของเสีย
--        summary = สรุปของเสีย · settings = ตั้งค่าโรงงาน (แผนก เครื่อง อาการ QR)
--      ว่าง (null) = ใช้ค่าตาม Role: พนักงานโรงงาน → entry · หัวหน้างานโรงงาน → entry, review · Admin → ทุกแอป
--      profiles.factory_depts = แผนกที่ดูแล (ว่าง = ทุกแผนก) เหมือนรอบ 1
--   2) หัวหน้างาน: แก้ไข / ยกเลิก รายการที่รอตรวจ · ส่งบัญชีทีละหลายรายการ
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

alter table public.profiles add column if not exists factory_apps text[];

alter table public.factory_waste_reports
  add column if not exists edited_by     uuid,
  add column if not exists edited_name   text,
  add column if not exists edited_at     timestamptz,
  add column if not exists cancel_reason text;

-- ---------- 1) สิทธิ์ ----------
create or replace function public.factory_my_apps() returns text[]
language sql security definer stable set search_path = public as $$
  select case
    when lower(p.role) = 'admin' then array['entry', 'review', 'accounting', 'summary', 'settings']
    when p.factory_apps is not null then p.factory_apps
    when lower(p.role) = 'factorystaff' then array['entry']
    when lower(p.role) = 'factorysupervisor' then array['entry', 'review']
    else array[]::text[]
  end
  from public.profiles p
  where p.id = auth.uid() and lower(coalesce(nullif(p.status, ''), 'active')) = 'active';
$$;

create or replace function public.factory_has_app(p_app text) returns boolean
language sql security definer stable set search_path = public as $$
  select coalesce(p_app = any(public.factory_my_apps()), false);
$$;

-- แผนกที่ผู้ใช้ปัจจุบันเห็นได้ (null = ไม่มีสิทธิ์ระบบของเสียเลย)
create or replace function public.factory_my_depts() returns text[]
language sql security definer stable set search_path = public as $$
  with me as (
    select lower(p.role) as r, p.factory_depts as d, public.factory_my_apps() as apps
    from public.profiles p
    where p.id = auth.uid() and lower(coalesce(nullif(p.status, ''), 'active')) = 'active'
  )
  select case
    when me.r = 'admin' or (coalesce(cardinality(me.apps), 0) > 0 and coalesce(cardinality(me.d), 0) = 0)
      then (select array_agg(code order by sort_order, code) from public.factory_departments)
    when coalesce(cardinality(me.apps), 0) > 0
      then (select array_agg(code order by sort_order, code) from public.factory_departments where code = any(me.d))
  end
  from me;
$$;

-- บันทึกได้: QR → แผนกของ QR · ล็อกอิน → คนที่มีสิทธิ์ "บันทึกของเสีย" ตามแผนกที่ดูแล
create or replace function public.factory_entry_access(p_token text, out mode text, out depts text[])
language plpgsql security definer stable set search_path = public as $$
begin
  if coalesce(btrim(p_token), '') <> '' then
    select 'qr', array[t.department_code] into mode, depts
    from public.factory_qr_tokens t join public.factory_departments d on d.code = t.department_code
    where t.token = btrim(p_token) and t.is_active and d.is_active;
    if depts is null then
      raise exception 'QR_INVALID' using hint = 'QR นี้ใช้ไม่ได้แล้ว หรือถูกยกเลิก';
    end if;
    return;
  end if;
  if not public.factory_has_app('entry') then
    raise exception 'NO_ACCESS' using hint = 'บัญชีนี้ไม่มีสิทธิ์บันทึกของเสีย';
  end if;
  mode := 'login';
  select array_agg(code order by sort_order, code) into depts
  from public.factory_departments where is_active and code = any(public.factory_my_depts());
  if depts is null then
    raise exception 'NO_DEPT' using hint = 'ยังไม่ได้กำหนดแผนกให้บัญชีนี้';
  end if;
end;
$$;
revoke execute on function public.factory_entry_access(text) from public, anon, authenticated;

-- ---------- 2) ตรวจข้อมูลรายงาน (ใช้ร่วมกันตอนบันทึก / หัวหน้าแก้ไข) ----------
create or replace function public.factory_check_report(p_dept text, p_report jsonb) returns numeric
language plpgsql security definer stable set search_path = public as $$
declare
  v_machine text := btrim(coalesce(p_report->>'machine_no', ''));
  v_shift text := btrim(coalesce(p_report->>'work_shift', ''));
  v_at timestamptz := (p_report->>'incident_at')::timestamptz;
  v_items jsonb := coalesce(p_report->'items', '[]'::jsonb);
  v_total numeric := 0;
  it jsonb;
  v_kg numeric;
  v_prob text;
  v_detail text;
begin
  if not exists (select 1 from public.factory_machines where department_code = p_dept and machine_no = v_machine) then
    raise exception 'BAD_MACHINE' using hint = 'ไม่พบเครื่องนี้ในแผนก';
  end if;
  if not exists (select 1 from public.factory_shifts where name = v_shift) then
    raise exception 'BAD_SHIFT' using hint = 'กรุณาเลือกกะ';
  end if;
  if v_at is null or v_at > now() + interval '1 hour' or v_at < now() - interval '60 days' then
    raise exception 'BAD_TIME' using hint = 'วัน-เวลาที่พบปัญหาไม่ถูกต้อง';
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 or jsonb_array_length(v_items) > 30 then
    raise exception 'NO_ITEMS' using hint = 'กรุณาเพิ่มรายการปัญหาอย่างน้อย 1 รายการ';
  end if;
  for it in select * from jsonb_array_elements(v_items) loop
    v_prob := btrim(coalesce(it->>'problem_type', ''));
    v_kg := round(nullif(it->>'waste_kg', '')::numeric, 2);
    v_detail := nullif(left(btrim(coalesce(it->>'detail', '')), 300), '');
    if not exists (select 1 from public.factory_problems where department_code = p_dept and problem_type = v_prob) then
      raise exception 'BAD_PROBLEM' using hint = 'ไม่พบอาการ "' || v_prob || '" ในแผนกนี้';
    end if;
    if v_prob = 'อื่นๆ' and v_detail is null then
      raise exception 'NO_DETAIL' using hint = 'อาการ "อื่นๆ" ต้องพิมพ์รายละเอียด';
    end if;
    if v_kg is null or v_kg <= 0 or v_kg > 10000 then
      raise exception 'BAD_WEIGHT' using hint = 'น้ำหนักต้องมากกว่า 0 และไม่เกิน 10,000 kg';
    end if;
    v_total := v_total + v_kg;
  end loop;
  return v_total;
end;
$$;
revoke execute on function public.factory_check_report(text, jsonb) from public, anon, authenticated;

create or replace function public.factory_put_items(p_report_id uuid, p_items jsonb) returns void
language plpgsql security definer volatile set search_path = public as $$
declare it jsonb; n int := 0;
begin
  delete from public.factory_waste_items where report_id = p_report_id;
  for it in select * from jsonb_array_elements(p_items) loop
    n := n + 1;
    insert into public.factory_waste_items (report_id, item_no, problem_type, waste_kg, detail)
    values (p_report_id, n, btrim(it->>'problem_type'), round((it->>'waste_kg')::numeric, 2),
            nullif(left(btrim(coalesce(it->>'detail', '')), 300), ''));
  end loop;
end;
$$;
revoke execute on function public.factory_put_items(uuid, jsonb) from public, anon, authenticated;

create or replace function public.factory_submit_waste(p_token text, p_report jsonb)
returns jsonb language plpgsql security definer volatile set search_path = public as $$
declare
  a record;
  v_client uuid := nullif(p_report->>'client_id', '')::uuid;
  v_dept text := btrim(coalesce(p_report->>'dept', ''));
  v_name text := left(btrim(coalesce(p_report->>'reporter_name', '')), 80);
  v_at timestamptz;
  v_id uuid;
  v_total numeric;
begin
  select * into a from public.factory_entry_access(p_token);
  if v_client is not null then
    select id into v_id from public.factory_waste_reports where client_id = v_client;
    if v_id is not null then
      return jsonb_build_object('id', v_id, 'duplicate', true);
    end if;
  end if;
  if not (v_dept = any(a.depts)) then raise exception 'BAD_DEPT' using hint = 'ไม่มีสิทธิ์บันทึกแผนกนี้'; end if;
  if v_name = '' then raise exception 'NO_NAME' using hint = 'กรุณาใส่ชื่อผู้บันทึก'; end if;
  v_total := public.factory_check_report(v_dept, p_report);
  v_at := (p_report->>'incident_at')::timestamptz;

  insert into public.factory_waste_reports
    (client_id, report_date, incident_at, work_shift, department_code, machine_no,
     reporter_name, created_by, source, total_waste_kg, note)
  values
    (v_client, (v_at at time zone 'Asia/Bangkok')::date, v_at, btrim(p_report->>'work_shift'), v_dept,
     btrim(p_report->>'machine_no'), v_name, auth.uid(), a.mode, v_total,
     nullif(left(btrim(coalesce(p_report->>'note', '')), 500), ''))
  returning id into v_id;
  perform public.factory_put_items(v_id, p_report->'items');
  return jsonb_build_object('id', v_id, 'duplicate', false, 'total_waste_kg', v_total);
end;
$$;
grant execute on function public.factory_submit_waste(text, jsonb) to anon, authenticated;

-- ---------- 3) หัวหน้างาน: แก้ไข / ยกเลิก / ส่งบัญชี ----------
create or replace function public.factory_my_name() returns text
language sql security definer stable set search_path = public as $$
  select coalesce(nullif(j->>'display_name', ''), nullif(j->>'full_name', ''), nullif(j->>'username', ''), nullif(j->>'email', ''))
  from (select to_jsonb(p) as j from public.profiles p where p.id = auth.uid()) x;
$$;

-- แก้ 010: เวอร์ชันแรกอ้างคอลัมน์ profiles.full_name ซึ่งไม่มีในฐานข้อมูลจริง
create or replace function public.factory_entry_context(p_token text default null, p_dept text default null)
returns jsonb language plpgsql security definer stable set search_path = public as $$
declare
  a record;
  v_dept text;
  v_name text;
begin
  select * into a from public.factory_entry_access(p_token);
  v_dept := case when p_dept = any(a.depts) then p_dept else a.depts[1] end;
  if a.mode = 'login' then
    -- อ่านผ่าน jsonb เพื่อไม่ผูกกับคอลัมน์ที่บางโปรเจกต์ไม่มี (เช่น full_name)
    select coalesce(nullif(j->>'display_name', ''), nullif(j->>'full_name', ''), nullif(j->>'username', '')) into v_name
    from (select to_jsonb(p) as j from public.profiles p where p.id = auth.uid()) x;
  end if;
  return jsonb_build_object(
    'mode', a.mode,
    'dept', v_dept,
    'user_name', v_name,
    'depts', (select jsonb_agg(jsonb_build_object('code', code, 'name', name) order by sort_order, code)
              from public.factory_departments where code = any(a.depts)),
    'machines', (select coalesce(jsonb_agg(machine_no order by sort_order, machine_no), '[]'::jsonb)
                 from public.factory_machines where department_code = v_dept and is_active),
    'problems', (select coalesce(jsonb_agg(problem_type order by sort_order, problem_type), '[]'::jsonb)
                 from public.factory_problems where department_code = v_dept and is_active),
    'shifts', (select coalesce(jsonb_agg(name order by sort_order), '[]'::jsonb)
               from public.factory_shifts where is_active)
  );
end;
$$;

-- แก้รายการที่ยังรอตรวจ (แผนกเดิม) · p_report แบบเดียวกับตอนบันทึก (ไม่ต้องมี dept / reporter_name)
create or replace function public.factory_review_save(p_id uuid, p_report jsonb)
returns jsonb language plpgsql security definer volatile set search_path = public as $$
declare
  r public.factory_waste_reports;
  v_total numeric;
  v_at timestamptz;
begin
  if not public.factory_has_app('review') then
    raise exception 'NO_ACCESS' using hint = 'บัญชีนี้ไม่มีสิทธิ์ตรวจรายวัน';
  end if;
  select * into r from public.factory_waste_reports where id = p_id for update;
  if r.id is null or not public.factory_can_dept(r.department_code) then
    raise exception 'NOT_FOUND' using hint = 'ไม่พบรายการ หรือไม่ใช่แผนกที่คุณดูแล';
  end if;
  if r.status <> 'pending' then
    raise exception 'LOCKED' using hint = 'รายการนี้ส่งบัญชีแล้ว แก้ไขไม่ได้';
  end if;
  v_total := public.factory_check_report(r.department_code, p_report);
  v_at := (p_report->>'incident_at')::timestamptz;
  update public.factory_waste_reports set
    incident_at = v_at,
    report_date = (v_at at time zone 'Asia/Bangkok')::date,
    work_shift = btrim(p_report->>'work_shift'),
    machine_no = btrim(p_report->>'machine_no'),
    note = nullif(left(btrim(coalesce(p_report->>'note', '')), 500), ''),
    total_waste_kg = v_total,
    edited_by = auth.uid(), edited_name = public.factory_my_name(), edited_at = now(), updated_at = now()
  where id = p_id;
  perform public.factory_put_items(p_id, p_report->'items');
  return jsonb_build_object('id', p_id, 'total_waste_kg', v_total);
end;
$$;

-- ยกเลิกรายการที่ยังรอตรวจ (ไม่ลบ เก็บไว้ดูย้อนหลัง · ไม่นับในยอด)
create or replace function public.factory_review_cancel(p_ids uuid[], p_reason text)
returns int language plpgsql security definer volatile set search_path = public as $$
declare n int;
begin
  if not public.factory_has_app('review') then
    raise exception 'NO_ACCESS' using hint = 'บัญชีนี้ไม่มีสิทธิ์ตรวจรายวัน';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'NO_REASON' using hint = 'กรุณาใส่เหตุผลที่ยกเลิก';
  end if;
  update public.factory_waste_reports set
    status = 'cancelled', cancel_reason = left(btrim(p_reason), 300),
    edited_by = auth.uid(), edited_name = public.factory_my_name(), edited_at = now(), updated_at = now()
  where id = any(p_ids) and status = 'pending' and public.factory_can_dept(department_code);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ส่งบัญชี (เฉพาะรายการที่รอตรวจ ในแผนกที่ดูแล)
create or replace function public.factory_send_accounting(p_ids uuid[])
returns int language plpgsql security definer volatile set search_path = public as $$
declare n int;
begin
  if not public.factory_has_app('review') then
    raise exception 'NO_ACCESS' using hint = 'บัญชีนี้ไม่มีสิทธิ์ส่งบัญชี';
  end if;
  update public.factory_waste_reports set
    status = 'sent_accounting', supervisor_id = auth.uid(), supervisor_name = public.factory_my_name(),
    sent_at = now(), updated_at = now()
  where id = any(p_ids) and status = 'pending' and public.factory_can_dept(department_code);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.factory_review_save(uuid, jsonb) from public, anon;
revoke execute on function public.factory_review_cancel(uuid[], text) from public, anon;
revoke execute on function public.factory_send_accounting(uuid[]) from public, anon;
grant execute on function public.factory_review_save(uuid, jsonb) to authenticated;
grant execute on function public.factory_review_cancel(uuid[], text) to authenticated;
grant execute on function public.factory_send_accounting(uuid[]) to authenticated;

-- ---------- 4) RLS ตามสิทธิ์รายคน ----------
-- ข้อมูลหลัก + QR: แก้ได้เฉพาะ Admin และคนที่มีสิทธิ์ "ตั้งค่าโรงงาน"
do $$
declare t text;
begin
  foreach t in array array['factory_departments', 'factory_machines', 'factory_problems', 'factory_shifts'] loop
    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.factory_has_app(''settings'')) with check (public.factory_has_app(''settings''))', t || '_admin_write', t);
  end loop;
end $$;

drop policy if exists factory_qr_tokens_read on public.factory_qr_tokens;
create policy factory_qr_tokens_read on public.factory_qr_tokens for select to authenticated
  using (public.factory_has_app('settings')
         or (public.factory_has_app('review') and public.factory_can_dept(department_code)));
drop policy if exists factory_qr_tokens_admin_write on public.factory_qr_tokens;
create policy factory_qr_tokens_admin_write on public.factory_qr_tokens for all to authenticated
  using (public.factory_has_app('settings')) with check (public.factory_has_app('settings'));

-- รายงาน: อ่านได้ตามแผนกที่ดูแล ของคนที่มีสิทธิ์ระบบของเสียอย่างน้อย 1 แอป (policy เดิมจาก 010 ใช้ต่อได้เลย)

notify pgrst, 'reload schema';

-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('011', 'factory_access_review')
on conflict (version) do nothing;
