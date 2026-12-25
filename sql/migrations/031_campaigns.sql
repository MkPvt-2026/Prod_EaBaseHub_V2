-- ======================================================
-- 031_campaigns.sql
-- แคมเปญสะสมยอด · 25 ธ.ค. 2569 · ต้องรัน 002, 015 มาก่อน
--   ผู้จัดการสร้างแคมเปญ (สินค้า · ขั้น · เขต) → ประสานงานขายเลือกร้านที่เข้า → เซลดูยอดร้านตัวเอง
--   ยอดนับจากบิล Express ที่นำเข้าแล้ว (sales_data.qty_net) ตั้งแต่วันเริ่มแคมเปญ แม้ร้านกดเข้าทีหลัง
--   จับคู่ร้านด้วย shops.shop_code = sales_data.customer_code
-- รันซ้ำได้ ไม่ลบข้อมูล · ไม่แก้ตารางเดิม · ไม่ส่งต้นทุน/กำไรออกไปที่หน้าเว็บ
-- ======================================================

-- ------------------------------------------------------
-- 1) ตาราง (หน้าเว็บอ่าน/เขียนผ่านฟังก์ชันด้านล่างเท่านั้น)
-- ------------------------------------------------------
create table if not exists public.campaigns (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  status        text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  start_date    date not null,
  end_date      date not null,
  count_mode    text not null default 'sum' check (count_mode in ('sum', 'order')), -- sum = สะสมทุกบิล · order = นับทีละใบสั่ง
  apply_from    text check (apply_from in ('first', 'after')),                       -- first = ลดตั้งแต่ชิ้นแรก · after = หลังครบขั้น · null = ยังไม่กำหนด
  unit          text not null default 'ม้วน',
  kg_per_unit   numeric check (kg_per_unit > 0),   -- 1 หน่วยหนักกี่ กก. (สินค้าที่ Express ขายเป็น กก.)
  split_zone    boolean not null default false,    -- แยกขั้น กทม. / ต่างจังหวัด
  bkk_metro     boolean not null default false,    -- เขต กทม. รวมปริมณฑล
  products      jsonb not null default '[]',       -- สินค้าที่ได้ส่วนลด [{code, name}]
  also_products jsonb not null default '[]',       -- สินค้าอื่นที่นับยอดรวม แต่ไม่ลด [{code, name}]
  steps         jsonb not null default '[]',       -- [{zone: all|bkk|up, min, kind: pct|baht|free|price, value, per}]
  old_rules     jsonb not null default '[]',       -- ร้านที่มีส่วนลดอยู่แล้ว [{old, min, pct}]
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.campaign_shops (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  shop_id     text not null,
  status      text not null check (status in ('joined', 'declined')),
  old_pct     numeric,                             -- ส่วนลดที่ร้านมีอยู่แล้ว (%)
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  primary key (campaign_id, shop_id)
);

alter table public.campaigns      enable row level security;
alter table public.campaign_shops enable row level security;
revoke all on public.campaigns, public.campaign_shops from anon, authenticated;

-- ------------------------------------------------------
-- 2) ตัวช่วย (เรียกจากหน้าเว็บโดยตรงไม่ได้)
-- ------------------------------------------------------
-- ตำแหน่งของผู้ใช้ที่ยังใช้งานอยู่ เช่น manager · salescoordinator · sales
create or replace function public.camp_role()
returns text language sql stable security definer set search_path = public as $$
  select case r when 'sale' then 'sales' else r end from (
    select lower(replace(coalesce(role, ''), ' ', '')) as r
    from public.profiles where id = auth.uid() and lower(coalesce(status, '')) = 'active') p
$$;

create or replace function public.camp_norm(t text)
returns text language sql immutable set search_path = public as $$
  select lower(btrim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')))
$$;

create or replace function public.camp_is_kg(t text)
returns boolean language sql immutable set search_path = public as $$
  select replace(lower(btrim(coalesce(t, ''))), '.', '') in ('กก', 'กิโล', 'กิโลกรัม', 'kg')
$$;

create or replace function public.camp_zone(p_province text, p_metro boolean)
returns text language sql immutable set search_path = public as $$
  select case
    when btrim(coalesce(p_province, '')) = '' then null
    when p_province ~ '(กรุงเทพ|กทม)' then 'bkk'
    when p_metro and p_province ~ '(นนทบุรี|ปทุมธานี|สมุทรปราการ|สมุทรสาคร|นครปฐม)' then 'bkk'
    else 'up' end
$$;

-- ผู้ใช้คนนี้เห็นร้านของเซลคนนี้ไหม
create or replace function public.camp_sees(p_role text, p_sale text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_role in ('admin', 'manager') then true
    when p_role = 'salescoordinator' then public.so_coord_sees(p_sale)
    when p_role = 'sales' then coalesce(p_sale = auth.uid()::text, false)
    else false end
$$;

-- ยอดของแต่ละรหัสลูกค้า Express ในแคมเปญ (p_code = เฉพาะร้านเดียว)
--   count_mode = order: Express ไม่ส่งเลขบิลมาในไฟล์ จึงใช้ "ยอดรวมต่อวัน" วันที่มากที่สุด
--   other = จำนวนบรรทัดที่หน่วยไม่ตรงกับแคมเปญ จึงไม่ได้นับ
create or replace function public.camp_totals(p_id uuid, p_code text default null)
returns table (code text, qty numeric, other bigint)
language sql stable security definer set search_path = public as $$
  with c as (select * from public.campaigns where id = p_id),
  p as (
    select distinct btrim(coalesce(x ->> 'code', '')) as pc, public.camp_norm(x ->> 'name') as pn
    from c, jsonb_array_elements(c.products || c.also_products) x
  ),
  l as (
    select btrim(s.customer_code) as cc, s.report_date as d,
      case
        when btrim(coalesce(s.unit, '')) in ('', c.unit) then s.qty_net
        when public.camp_is_kg(s.unit) and c.kg_per_unit is not null then s.qty_net / c.kg_per_unit
      end as q
    from c join public.sales_data s on s.report_date between c.start_date and c.end_date
    join p on p.pc = btrim(coalesce(s.product_code, '')) and p.pn = public.camp_norm(s.product_name)
    where p_code is null or btrim(s.customer_code) = p_code
  ),
  d as (select cc, d, sum(q) as q, count(*) filter (where q is null) as o from l group by cc, d)
  select cc, round(coalesce(case when (select count_mode from c) = 'order' then max(q) else sum(q) end, 0), 2), sum(o)::bigint
  from d group by cc
$$;

revoke all on function public.camp_role(), public.camp_norm(text), public.camp_is_kg(text), public.camp_zone(text, boolean),
  public.camp_sees(text, text), public.camp_totals(uuid, text) from public, anon, authenticated;

-- ------------------------------------------------------
-- 3) ผู้จัดการ
-- ------------------------------------------------------
-- สินค้าที่เคยขายใน 1 ปี ให้เลือกเข้าแคมเปญ
create or replace function public.camp_products()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.camp_role(), '') not in ('admin', 'manager') then
    raise exception 'เฉพาะผู้จัดการ' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('code', pc, 'name', pn, 'unit', u) order by pn), '[]')
    from (
      select btrim(coalesce(product_code, '')) as pc, btrim(regexp_replace(product_name, '\s+', ' ', 'g')) as pn,
             mode() within group (order by unit) as u
      from public.sales_data
      where report_date >= (now() at time zone 'Asia/Bangkok')::date - 365 and coalesce(btrim(product_name), '') <> ''
      group by 1, 2) x);
end $$;

-- สร้าง (p_id = null) หรือแก้แคมเปญ
create or replace function public.camp_save(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_status text := coalesce(p ->> 'status', 'draft');
begin
  if coalesce(public.camp_role(), '') not in ('admin', 'manager') then
    raise exception 'เฉพาะผู้จัดการสร้างหรือแก้แคมเปญได้' using errcode = '42501';
  end if;
  if btrim(coalesce(p ->> 'name', '')) = '' then raise exception 'ยังไม่ได้ใส่ชื่อแคมเปญ'; end if;
  if v_status <> 'draft' then
    if jsonb_array_length(coalesce(p -> 'products', '[]')) = 0 then raise exception 'ยังไม่ได้เลือกสินค้า'; end if;
    if jsonb_array_length(coalesce(p -> 'steps', '[]')) = 0 then raise exception 'ยังไม่ได้ใส่ขั้นส่วนลด'; end if;
  end if;
  if p_id is null then
    insert into public.campaigns (name, start_date, end_date)
    values (btrim(p ->> 'name'), (p ->> 'start_date')::date, (p ->> 'end_date')::date) returning id into v_id;
  else
    select id into v_id from public.campaigns where id = p_id for update;
    if v_id is null then raise exception 'ไม่พบแคมเปญนี้'; end if;
  end if;
  update public.campaigns set
    name = btrim(p ->> 'name'), status = v_status,
    start_date = (p ->> 'start_date')::date, end_date = (p ->> 'end_date')::date,
    count_mode = coalesce(p ->> 'count_mode', 'sum'), apply_from = nullif(p ->> 'apply_from', ''),
    unit = coalesce(nullif(btrim(p ->> 'unit'), ''), 'ม้วน'), kg_per_unit = nullif(p ->> 'kg_per_unit', '')::numeric,
    split_zone = coalesce((p ->> 'split_zone')::boolean, false), bkk_metro = coalesce((p ->> 'bkk_metro')::boolean, false),
    products = coalesce(p -> 'products', '[]'), also_products = coalesce(p -> 'also_products', '[]'),
    steps = coalesce(p -> 'steps', '[]'), old_rules = coalesce(p -> 'old_rules', '[]'),
    updated_at = now()
  where id = v_id;
  return v_id;
end $$;

-- ลบได้เฉพาะแบบร่างที่ยังไม่มีร้านเข้า (แคมเปญที่เปิดแล้วให้ปิดแทน)
create or replace function public.camp_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.camp_role(), '') not in ('admin', 'manager') then
    raise exception 'เฉพาะผู้จัดการลบแคมเปญได้' using errcode = '42501';
  end if;
  delete from public.campaigns c where c.id = p_id and c.status = 'draft'
    and not exists (select 1 from public.campaign_shops s where s.campaign_id = c.id);
  if not found then raise exception 'ลบได้เฉพาะแบบร่างที่ยังไม่มีร้านเข้า'; end if;
end $$;

-- ------------------------------------------------------
-- 4) ใช้ร่วมกัน: ผู้จัดการ · ประสานงานขาย · เซล
-- ------------------------------------------------------
-- รายการแคมเปญ + จำนวนร้านที่เข้า (นับเฉพาะร้านที่ผู้ใช้คนนี้เห็น)
create or replace function public.camp_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := coalesce(public.camp_role(), '');
begin
  if r not in ('admin', 'manager', 'salescoordinator', 'sales') then
    raise exception 'ไม่มีสิทธิ์ดูแคมเปญ' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'last', (select max(report_date) from public.sales_data),
    'items', (
      select coalesce(jsonb_agg(to_jsonb(c) - 'created_by' || jsonb_build_object(
        'ended', c.status = 'closed' or c.end_date < (now() at time zone 'Asia/Bangkok')::date,
        'joined', (select count(*) from public.campaign_shops cs join public.shops s on s.id::text = cs.shop_id
                   where cs.campaign_id = c.id and cs.status = 'joined' and public.camp_sees(r, s.sale_id::text))
      ) order by c.start_date desc, c.created_at desc), '[]')
      from public.campaigns c where c.status <> 'draft' or r in ('admin', 'manager')));
end $$;

-- ร้านทั้งหมดที่ผู้ใช้เห็น พร้อมยอดในแคมเปญ
create or replace function public.camp_shops(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := coalesce(public.camp_role(), ''); c public.campaigns;
begin
  if r not in ('admin', 'manager', 'salescoordinator', 'sales') then
    raise exception 'ไม่มีสิทธิ์ดูแคมเปญ' using errcode = '42501';
  end if;
  select * into c from public.campaigns where id = p_id and (status <> 'draft' or r in ('admin', 'manager'));
  if c.id is null then raise exception 'ไม่พบแคมเปญนี้'; end if;
  return (
    with t as materialized (select * from public.camp_totals(p_id)),
    s as (
      select s.id::text as id, s.shop_name, btrim(coalesce(s.shop_code, '')) as code, s.province, s.sale_id::text as sale_id
      from public.shops s
      where public.camp_sees(r, s.sale_id::text)
        and (lower(coalesce(s.status, '')) <> 'inactive'
             or exists (select 1 from public.campaign_shops cs where cs.campaign_id = p_id and cs.shop_id = s.id::text))
    )
    select jsonb_build_object(
      'rows', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'name', s.shop_name, 'code', s.code, 'province', s.province,
          'zone', public.camp_zone(s.province, c.bkk_metro),
          'sale', coalesce(pr.display_name, pr.username), 'status', cs.status, 'old_pct', cs.old_pct,
          'qty', coalesce(t.qty, 0), 'other', coalesce(t.other, 0)) order by coalesce(t.qty, 0) desc, s.shop_name), '[]')
        from s left join t on t.code = s.code and s.code <> ''
        left join public.profiles pr on pr.id::text = s.sale_id
        left join public.campaign_shops cs on cs.campaign_id = p_id and cs.shop_id = s.id),
      -- ซื้อสินค้าในแคมเปญแล้ว แต่รหัสลูกค้า Express ยังไม่ตรงกับร้านไหนในแอป
      'unmatched', case when r = 'sales' then 0 else (select count(*) from t
        where t.qty > 0 and not exists (select 1 from public.shops x where btrim(coalesce(x.shop_code, '')) = t.code)) end));
end $$;

-- ------------------------------------------------------
-- 5) ประสานงานขาย
-- ------------------------------------------------------
-- p_status: joined = เข้า · declined = ไม่เข้า · null = กลับไปยังไม่เลือก
create or replace function public.camp_set_shop(p_id uuid, p_shop_id text, p_status text, p_old_pct numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare r text := coalesce(public.camp_role(), ''); v_sale text;
begin
  if r not in ('admin', 'salescoordinator') then
    raise exception 'เฉพาะประสานงานขายเลือกร้านเข้าแคมเปญได้' using errcode = '42501';
  end if;
  select sale_id::text into v_sale from public.shops where id::text = p_shop_id;
  if not found then raise exception 'ไม่พบร้านนี้'; end if;
  if not public.camp_sees(r, v_sale) then
    raise exception 'ร้านนี้อยู่กับประสานงานขายคนอื่น' using errcode = '42501';
  end if;
  if not exists (select 1 from public.campaigns where id = p_id and status = 'open'
                 and end_date >= (now() at time zone 'Asia/Bangkok')::date) then
    raise exception 'แคมเปญนี้ไม่ได้เปิดอยู่';
  end if;
  if p_status is null then
    delete from public.campaign_shops where campaign_id = p_id and shop_id = p_shop_id;
  else
    insert into public.campaign_shops (campaign_id, shop_id, status, old_pct, updated_by)
    values (p_id, p_shop_id, p_status, p_old_pct, auth.uid())
    on conflict (campaign_id, shop_id) do update
      set status = excluded.status, old_pct = excluded.old_pct, updated_by = excluded.updated_by, updated_at = now();
  end if;
end $$;

-- แคมเปญที่เปิดอยู่ของร้านนี้ (แถบในหน้าคีย์ใบสั่งขาย) · เฉพาะร้านที่กดเข้าแล้ว
create or replace function public.camp_for_shop(p_shop_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := coalesce(public.camp_role(), ''); s record; d date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if r not in ('admin', 'salescoordinator') then
    raise exception 'ไม่มีสิทธิ์ดูแคมเปญ' using errcode = '42501';
  end if;
  select sale_id::text as sale, btrim(coalesce(shop_code, '')) as code, province into s from public.shops where id::text = p_shop_id;
  if not found or not public.camp_sees(r, s.sale) then return '[]'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(c) - 'created_by' || jsonb_build_object(
      'zone', public.camp_zone(s.province, c.bkk_metro), 'old_pct', cs.old_pct,
      'qty', case when s.code = '' then 0 else coalesce((select t.qty from public.camp_totals(c.id, s.code) t), 0) end
    ) order by c.end_date), '[]')
    from public.campaigns c join public.campaign_shops cs on cs.campaign_id = c.id and cs.shop_id = p_shop_id and cs.status = 'joined'
    where c.status = 'open' and d between c.start_date and c.end_date);
end $$;

revoke all on function public.camp_products(), public.camp_save(uuid, jsonb), public.camp_delete(uuid), public.camp_list(),
  public.camp_shops(uuid), public.camp_set_shop(uuid, text, text, numeric), public.camp_for_shop(text) from public, anon;
grant execute on function public.camp_products(), public.camp_save(uuid, jsonb), public.camp_delete(uuid), public.camp_list(),
  public.camp_shops(uuid), public.camp_set_shop(uuid, text, text, numeric), public.camp_for_shop(text) to authenticated;

insert into public.schema_migrations (version, name) values ('031', 'campaigns') on conflict (version) do nothing;
notify pgrst, 'reload schema';
