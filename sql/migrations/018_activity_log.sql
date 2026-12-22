-- ======================================================
-- 018_activity_log.sql
-- บันทึกการใช้งาน (หน้า Admin → บันทึกการใช้งาน) · 22 ธ.ค. 2569
--   1) audit_log   = ใครเพิ่ม/แก้/ลบอะไร ค่าเดิม → ค่าใหม่ (จับที่ฐานข้อมูล แก้จากหน้าไหนก็บันทึก)
--   2) access_log  = เข้า-ออกระบบ (1 แถวต่อ 1 เครื่องต่อ 1 วัน)
-- อ่านได้เฉพาะ Admin · เขียน/แก้/ลบจากหน้าเว็บไม่ได้ · เก็บ 1 ปี แล้วลบของเก่าเอง
-- ถ้าการบันทึกผิดพลาด งานหลักของผู้ใช้ยังบันทึกได้ตามปกติ
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · ต้องรัน 008 และ 017 มาก่อน
-- ======================================================

-- ------------------------------------------------------
-- 1) ตาราง
-- ------------------------------------------------------
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default clock_timestamp(),
  txid       bigint not null default txid_current(),
  actor_id   uuid,                              -- ว่าง = แก้จาก SQL Editor / ระบบ
  actor_name text,
  actor_role text,
  action     text not null check (action in ('insert','update','delete','password')),
  table_name text not null,
  kind       text,                              -- ประเภทคำขอ (approval_requests)
  row_id     text,
  title      text,                              -- ชื่อที่คนอ่านรู้เรื่อง ณ ตอนนั้น
  changed    jsonb not null default '{}'::jsonb, -- {"ช่อง": [ค่าเดิม, ค่าใหม่]}
  lines      jsonb,                             -- ใบสั่งขาย: สินค้าที่ต่างจากเดิม
  lines_old  jsonb,
  lines_new  jsonb
);
create index if not exists audit_log_at_idx    on public.audit_log (at desc);
create index if not exists audit_log_actor_idx on public.audit_log (actor_id, at desc);
create index if not exists audit_log_row_idx   on public.audit_log (table_name, row_id, at desc);

create table if not exists public.access_log (
  session_id text not null,
  day        date not null,
  user_id    uuid not null,
  user_name  text,
  user_role  text,
  login_at   timestamptz not null,              -- เวลาที่กรอกรหัสเข้าระบบจริง (อาจเป็นวันก่อนหน้า ถ้าเข้าค้างไว้)
  first_at   timestamptz not null default now(),-- เปิดใช้ครั้งแรกของวันนั้น
  last_at    timestamptz not null default now(),-- ใช้งานล่าสุดของวันนั้น
  logout_at  timestamptz,
  device     text,
  primary key (session_id, day)
);
create index if not exists access_log_day_idx  on public.access_log (day desc, first_at desc);
create index if not exists access_log_user_idx on public.access_log (user_id, day desc);

alter table public.audit_log  enable row level security;
alter table public.access_log enable row level security;
revoke all on public.audit_log, public.access_log from public, anon, authenticated;
grant select on public.audit_log, public.access_log to authenticated;

drop policy if exists audit_log_admin_read on public.audit_log;
create policy audit_log_admin_read on public.audit_log for select to authenticated using ((select public.eau_is_admin()));
drop policy if exists access_log_admin_read on public.access_log;
create policy access_log_admin_read on public.access_log for select to authenticated using ((select public.eau_is_admin()));


-- ------------------------------------------------------
-- 2) ตัวช่วย
-- ------------------------------------------------------
-- ค่า 1 ช่อง → ค่าที่เก็บในบันทึก: รหัสคน/หมวด → ชื่อ · รูป/ลายเซ็น → คำบอก · ข้อความยาวตัดสั้น
create or replace function public.audit_val(p_key text, v jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t text; n text;
begin
  if v is null or jsonb_typeof(v) = 'null' then return 'null'::jsonb; end if;
  if jsonb_typeof(v) in ('object', 'array') then
    if v::text like '%"data:%' then v := regexp_replace(v::text, '"data:[^"]*"', '"(ลายเซ็น/รูป)"', 'g')::jsonb; end if;
    if length(v::text) > 20000 then return to_jsonb('(ข้อมูลยาว)'::text); end if;
    return v;
  end if;
  if jsonb_typeof(v) <> 'string' then return v; end if;
  t := v #>> '{}';
  if t like 'data:%' or p_key like '%signature%' then return to_jsonb('(ลายเซ็น/รูป)'::text); end if;
  if p_key = 'category_id' then
    select c.name into n from public.categories c where c.id::text = t;
    return to_jsonb(coalesce(n, t));
  end if;
  if t ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select coalesce(nullif(p.display_name, ''), p.username) into n from public.profiles p where p.id = t::uuid;
    return to_jsonb(coalesce(n, t));
  end if;
  if length(t) > 500 then return to_jsonb(left(t, 500) || '…'); end if;
  return v;
exception when others then
  return to_jsonb(left(v #>> '{}', 500));
end $$;

-- ช่องที่ไม่ต้องบันทึก (ระบบเติมเอง หรือซ้ำกับช่องชื่อ)
create or replace function public.audit_skip(p_table text, p_key text)
returns boolean language sql immutable as $$
  select p_key in ('id', 'created_at', 'updated_at', 'updated_by')
      or (p_table = 'sales_orders' and p_key in ('sale_id', 'shop_id', 'coordinator_id', 'submitted_at', 'keyed_at', 'reorder_from_id', 'extra'))
$$;

-- ผลต่างของ 2 แถว → {"ช่อง": [เดิม, ใหม่]}
create or replace function public.audit_diff(p_table text, o jsonb, n jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(k, jsonb_build_array(public.audit_val(k, o->k), public.audit_val(k, n->k))), '{}'::jsonb)
  from (select jsonb_object_keys(coalesce(o, '{}'::jsonb) || coalesce(n, '{}'::jsonb)) as k) ks
  where not public.audit_skip(p_table, k)
    and coalesce(nullif(o->k, 'null'::jsonb), '""'::jsonb) is distinct from coalesce(nullif(n->k, 'null'::jsonb), '""'::jsonb)
$$;

-- รวมผลต่าง 2 ชุดของรายการเดียวกัน: คงค่าเดิมของชุดแรก ใช้ค่าใหม่ของชุดหลัง
create or replace function public.audit_merge(a jsonb, b jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
  from (
    select k, case when a ? k and b ? k then jsonb_build_array(a->k->0, b->k->1)
                   else coalesce(a->k, b->k) end as v
    from (select jsonb_object_keys(a || b) as k) ks
  ) m
  where v->0 is distinct from v->1
$$;

-- ชื่อที่คนอ่านรู้เรื่องของแต่ละแถว
create or replace function public.audit_title(p_table text, r jsonb)
returns text language plpgsql stable security definer set search_path = public as $$
declare t text;
begin
  case p_table
    when 'profiles' then
      t := coalesce(nullif(r->>'display_name', ''), nullif(r->>'username', ''), r->>'email');
    when 'shops' then
      t := concat_ws(' · ', nullif(r->>'shop_code', ''), nullif(r->>'shop_name', ''));
    when 'shop_details' then
      select concat_ws(' · ', nullif(s.shop_code, ''), s.shop_name) into t from public.shops s where s.id::text = r->>'shop_id';
    when 'products' then
      t := r->>'name';
    when 'product_variants' then
      select concat_ws(' · ', p.name, coalesce(nullif(r->>'sku', ''), nullif(concat_ws(' ', r->>'color', r->>'length', r->>'width'), ''))) into t
      from (select (select p.name from public.products p where p.id::text = r->>'product_id') as name) p;
    when 'sales_orders' then
      t := concat_ws(' · ', nullif(r->>'order_no', ''), nullif(r->>'shop_name', ''));
    when 'claims' then
      t := concat_ws(' · ', nullif(r->>'customer', ''), nullif(r->>'product', ''));
    when 'approval_requests' then
      t := coalesce(nullif(r->>'shop_name', ''), nullif(r#>>'{payload,shop_new,shop_name}', ''),
                    nullif(r#>>'{payload,shop,shop_name}', ''), nullif(r->>'request_title', ''));
    else t := null;
  end case;
  return left(coalesce(nullif(t, ''), '-'), 300);
exception when others then
  return '-';
end $$;

-- เพิ่ม 1 บันทึก · ใบสั่งขาย: ในการบันทึกครั้งเดียวกันรวมเป็นแถวเดียว
create or replace function public.audit_put(
  p_action text, p_table text, p_row_id text, p_title text, p_kind text,
  p_changed jsonb, p_line_old jsonb default null, p_line_new jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_name text; v_role text;
begin
  if p_table = 'sales_orders' then
    select a.id into v_id from public.audit_log a
    where a.table_name = p_table and a.row_id = p_row_id and a.txid = txid_current()
    order by a.at desc limit 1;
    if v_id is not null then
      update public.audit_log a set
        changed   = public.audit_merge(a.changed, coalesce(p_changed, '{}'::jsonb)),
        title     = coalesce(p_title, a.title),
        lines_old = case when p_line_old is null then a.lines_old else coalesce(a.lines_old, '[]'::jsonb) || p_line_old end,
        lines_new = case when p_line_new is null then a.lines_new else coalesce(a.lines_new, '[]'::jsonb) || p_line_new end
      where a.id = v_id;
      return;
    end if;
  end if;
  select coalesce(nullif(p.display_name, ''), nullif(p.username, ''), p.email), p.role into v_name, v_role
  from public.profiles p where p.id = auth.uid();
  insert into public.audit_log (actor_id, actor_name, actor_role, action, table_name, kind, row_id, title, changed, lines_old, lines_new)
  values (auth.uid(), coalesce(v_name, 'ระบบ / SQL'), v_role, p_action, p_table, p_kind, p_row_id, p_title,
          coalesce(p_changed, '{}'::jsonb),
          case when p_line_old is null then null else jsonb_build_array(p_line_old) end,
          case when p_line_new is null then null else jsonb_build_array(p_line_new) end);
end $$;


-- ------------------------------------------------------
-- 3) ตัวจับการแก้ไข
-- ------------------------------------------------------
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; r jsonb; d jsonb;
begin
  begin
    if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
    if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
    r := coalesce(n, o);
    -- ใบสั่งขายที่ยังเป็นร่างของเซล ไม่บันทึกจนกว่าจะส่ง
    if tg_table_name = 'sales_orders' and coalesce(o->>'status', 'draft') = 'draft' and coalesce(n->>'status', 'draft') = 'draft' then
      return null;
    end if;
    d := public.audit_diff(tg_table_name, o, n);
    if tg_op = 'UPDATE' and d = '{}'::jsonb then return null; end if;
    perform public.audit_put(lower(tg_op), tg_table_name, coalesce(r->>'id', r->>'shop_id'),
                             public.audit_title(tg_table_name, r), r->>'request_type', d);
  exception when others then
    raise warning 'audit_row %: %', tg_table_name, sqlerrm;
  end;
  return null;
end $$;

-- รายการสินค้าในใบสั่งขาย → เก็บรวมกับแถวของใบนั้น
create or replace function public.audit_order_line()
returns trigger language plpgsql security definer set search_path = public as $$
declare v public.sales_orders; o jsonb; n jsonb;
begin
  begin
    select * into v from public.sales_orders where id = case when tg_op = 'DELETE' then old.order_id else new.order_id end;
    if not found or v.status = 'draft' then return null; end if;
    if tg_op <> 'INSERT' then
      o := jsonb_build_object('n', concat_ws(' ', old.product_name, old.variant_label), 'q', old.qty, 'u', old.unit, 'm', old.note, 'c', old.express_code);
    end if;
    if tg_op <> 'DELETE' then
      n := jsonb_build_object('n', concat_ws(' ', new.product_name, new.variant_label), 'q', new.qty, 'u', new.unit, 'm', new.note, 'c', new.express_code);
    end if;
    if o is not distinct from n then return null; end if;
    perform public.audit_put('update', 'sales_orders', v.id::text, public.audit_title('sales_orders', to_jsonb(v)), null, '{}'::jsonb, o, n);
  exception when others then
    raise warning 'audit_order_line: %', sqlerrm;
  end;
  return null;
end $$;

-- สินค้าที่ต่างจริงหลังหักลบกัน (โปรแกรมลบแล้วใส่ใหม่ทุกครั้งที่บันทึก)
create or replace function public.audit_line_diff(p_old jsonb, p_new jsonb)
returns jsonb language sql immutable as $$
  with o as (
    select e->>'n' as n, coalesce(e->>'u', '') as u, sum((e->>'q')::numeric) as q,
           string_agg(e->>'m', ' / ' order by e->>'m') as m, string_agg(distinct e->>'c', ' / ') as c
    from jsonb_array_elements(coalesce(p_old, '[]'::jsonb)) e group by 1, 2
  ), w as (
    select e->>'n' as n, coalesce(e->>'u', '') as u, sum((e->>'q')::numeric) as q,
           string_agg(e->>'m', ' / ' order by e->>'m') as m, string_agg(distinct e->>'c', ' / ') as c
    from jsonb_array_elements(coalesce(p_new, '[]'::jsonb)) e group by 1, 2
  )
  select jsonb_agg(jsonb_build_object('n', coalesce(o.n, w.n), 'u', coalesce(o.u, w.u),
           'q', jsonb_build_array(o.q, w.q), 'm', jsonb_build_array(o.m, w.m), 'c', jsonb_build_array(o.c, w.c))
         order by coalesce(o.n, w.n))
  from o full join w on o.n = w.n and o.u = w.u
  where o.q is distinct from w.q or o.m is distinct from w.m or o.c is distinct from w.c
$$;

-- รายการใน p_a ที่ไม่มีใน p_b (นับตัวซ้ำด้วย)
create or replace function public.audit_minus(p_a jsonb, p_b jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(e), '[]'::jsonb) from (
    (select e, row_number() over (partition by e) as i from jsonb_array_elements(coalesce(p_a, '[]'::jsonb)) e)
    except
    (select e, row_number() over (partition by e) as i from jsonb_array_elements(coalesce(p_b, '[]'::jsonb)) e)
  ) x
$$;

-- จบการบันทึก: คำนวณสินค้าที่ต่าง · หน้าเซลบันทึกแยกเป็นหลายคำสั่ง → รวมกับแถวก่อนหน้าของคนเดียวกันภายใน 15 วินาที
create or replace function public.audit_order_finish()
returns trigger language plpgsql security definer set search_path = public as $$
declare a public.audit_log; b public.audit_log; v_lines jsonb; v_old jsonb; v_new jsonb;
begin
  begin
    select * into a from public.audit_log where id = new.id;
    if not found then return null; end if;
    if a.action = 'update' and a.changed = '{}'::jsonb then
      select * into b from public.audit_log x
      where x.table_name = a.table_name and x.row_id = a.row_id and x.id < a.id and x.action <> 'delete'
        and x.actor_id is not distinct from a.actor_id and x.at > a.at - interval '15 seconds'
      order by x.id desc limit 1;
      if b.id is not null then
        delete from public.audit_log where id = a.id;
        -- ของที่เพิ่งใส่ในแถวก่อนแล้วถูกลบ/แก้ในแถวนี้ หักลบกัน เหลือแค่ ก่อนแก้ → หลังแก้
        v_old := coalesce(b.lines_old, '[]'::jsonb) || public.audit_minus(a.lines_old, b.lines_new);
        v_new := public.audit_minus(b.lines_new, a.lines_old) || coalesce(a.lines_new, '[]'::jsonb);
        b.lines_old := v_old; b.lines_new := v_new;
        a := b;
      end if;
    end if;
    v_lines := public.audit_line_diff(a.lines_old, a.lines_new);
    if a.action = 'update' and a.changed = '{}'::jsonb and v_lines is null then
      delete from public.audit_log where id = a.id;   -- บันทึกซ้ำโดยไม่มีอะไรเปลี่ยน
    else
      update public.audit_log set lines = v_lines, lines_old = a.lines_old, lines_new = a.lines_new where id = a.id;
    end if;
  exception when others then
    raise warning 'audit_order_finish: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists audit_order_finish on public.audit_log;
create constraint trigger audit_order_finish after insert on public.audit_log
  deferrable initially deferred for each row when (new.table_name = 'sales_orders')
  execute function public.audit_order_finish();

do $$
declare t text;
begin
  foreach t in array array['profiles','shops','shop_details','products','product_variants','sales_orders','claims','approval_requests'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists audit_row on public.%I', t);
      execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function public.audit_row()', t);
    end if;
  end loop;
end $$;

drop trigger if exists audit_order_line on public.sales_order_lines;
create trigger audit_order_line after insert or update or delete on public.sales_order_lines
  for each row execute function public.audit_order_line();


-- ------------------------------------------------------
-- 4) Admin ตั้งรหัสผ่านใหม่ → บันทึกว่าตั้งให้ใคร (ไม่เก็บรหัส) · เหมือน 008 เพิ่มแค่บรรทัดบันทึก
-- ------------------------------------------------------
create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void
language plpgsql security definer
set search_path = public, extensions, auth
as $$
begin
  if not public.eau_is_admin() then
    raise exception 'เฉพาะ Admin เท่านั้น';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = p_user;
  if not found then
    raise exception 'ไม่พบบัญชีเข้าระบบของผู้ใช้นี้';
  end if;
  perform public.audit_put('password', 'profiles', p_user::text,
    (select public.audit_title('profiles', to_jsonb(p)) from public.profiles p where p.id = p_user), null, '{}'::jsonb);
end $$;
revoke all on function public.admin_set_password(uuid, text) from public, anon;
grant execute on function public.admin_set_password(uuid, text) to authenticated;


-- ------------------------------------------------------
-- 5) เข้า-ออกระบบ (หน้าเว็บเรียกเองทุก 5 นาทีที่เปิดใช้อยู่ · js/core/supabaseClient.js)
-- ------------------------------------------------------
create or replace function public.access_touch(p_device text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  sid text := coalesce(auth.jwt()->>'session_id', auth.uid()::text);
  d date := (now() at time zone 'Asia/Bangkok')::date;
  p public.profiles; v_login timestamptz;
begin
  if me is null then return; end if;
  update public.access_log set last_at = now() where session_id = sid and day = d and user_id = me and logout_at is null;
  if found then return; end if;
  select * into p from public.profiles where id = me;
  if not found or lower(coalesce(p.status, '')) <> 'active' then return; end if;
  begin
    select s.created_at into v_login from auth.sessions s where s.id::text = sid;
  exception when others then v_login := null;
  end;
  insert into public.access_log (session_id, day, user_id, user_name, user_role, login_at, device)
  values (sid, d, me, coalesce(nullif(p.display_name, ''), nullif(p.username, ''), p.email), p.role,
          coalesce(v_login, (select min(l.login_at) from public.access_log l where l.session_id = sid), now()), left(p_device, 80))
  on conflict (session_id, day) do nothing;
  -- เก็บ 1 ปี: ลบของเก่าตอนมีคนเข้าใช้ครั้งแรกของวัน
  delete from public.audit_log  where at  < now() - interval '1 year';
  delete from public.access_log where day < d - 365;
end $$;

create or replace function public.access_logout(p_all boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  sid text := coalesce(auth.jwt()->>'session_id', auth.uid()::text);
  d date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if me is null then return; end if;
  -- ปุ่มออกจากระบบของเว็บออกทุกเครื่องของผู้ใช้คนนั้น (ค่าเริ่มต้นของ Supabase) → เครื่องอื่นที่ใช้วันนี้ปิดด้วย
  update public.access_log set logout_at = now(), last_at = case when session_id = sid then now() else last_at end
  where user_id = me and day = d and logout_at is null and (p_all or session_id = sid);
end $$;


-- ฟังก์ชันภายใน: ห้ามเรียกจากหน้าเว็บ
revoke all on function
  public.audit_val(text, jsonb), public.audit_skip(text, text), public.audit_diff(text, jsonb, jsonb),
  public.audit_merge(jsonb, jsonb), public.audit_title(text, jsonb),
  public.audit_put(text, text, text, text, text, jsonb, jsonb, jsonb),
  public.audit_row(), public.audit_order_line(), public.audit_line_diff(jsonb, jsonb), public.audit_minus(jsonb, jsonb), public.audit_order_finish(),
  public.access_touch(text), public.access_logout(boolean)
from public, anon, authenticated;
grant execute on function public.access_touch(text), public.access_logout(boolean) to authenticated;

notify pgrst, 'reload schema';

insert into public.schema_migrations (version, name) values ('018', 'activity_log')
on conflict (version) do nothing;
