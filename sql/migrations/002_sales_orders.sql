-- ======================================================
-- 002_sales_orders.sql
-- ระบบใบสั่งซื้อ + ประสานงานขาย (16–17 ธ.ค.) · ฉบับล่าสุดรวมทุกรอบ (ถ้าเคยรันฉบับเก่า ให้รันไฟล์นี้ทับได้เลย)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- ======================================================

-- ======================================================
-- sales_orders.sql
-- ระบบใบสั่งซื้อ: เซลส่งใบสั่งซื้อ → ประสานงานขายคีย์เข้า Express
--
-- วิธีใช้: เปิด Supabase → SQL Editor → วางทั้งไฟล์ → Run
-- รันซ้ำได้ (ใช้ if not exists / create or replace ทั้งไฟล์)
--
-- ออกแบบให้ "ปรับทีหลังได้":
--   - รหัสสินค้า Express (express_code) เป็นค่าว่างได้ทุกที่
--     เติมทีหลังได้ใน products / product_variants
--     หรือให้ประสานงานขายพิมพ์ใส่ในใบตอนคีย์
--   - ใบสั่งซื้อเก็บ "ภาพ ณ ตอนสั่ง" (ชื่อร้าน จังหวัด ชื่อสินค้า รหัส)
--     ถ้าข้อมูลหลักเปลี่ยนภายหลัง ใบเก่ายังอ่านถูก
--   - id ของร้าน/สินค้าเก็บเป็น text ไม่ผูก foreign key
--     จึงใช้ได้ไม่ว่าตารางเดิมจะใช้ id แบบ uuid หรือตัวเลข
--   - มีคอลัมน์ extra (jsonb) ไว้ใส่ฟิลด์ใหม่โดยไม่ต้องแก้ตาราง
-- ======================================================


-- ------------------------------------------------------
-- 1) คอลัมน์รหัส Express ในข้อมูลสินค้าเดิม (ว่างไว้ก่อนได้)
-- ------------------------------------------------------
alter table public.products         add column if not exists express_code text;
alter table public.products         add column if not exists unit         text;
alter table public.product_variants add column if not exists express_code text;

-- notifications เดิมมี user_id, type, title, message, is_read
-- เพิ่ม link ให้กดแจ้งเตือนแล้วเปิดใบได้ทันที
alter table public.notifications    add column if not exists link text;


-- ------------------------------------------------------
-- 2) ตารางหลัก
-- ------------------------------------------------------
create sequence if not exists public.sales_order_no_seq;

create table if not exists public.sales_orders (
  id               uuid primary key default gen_random_uuid(),
  order_no         text unique,
  sale_id          uuid not null references auth.users(id) default auth.uid(),
  sale_name        text,
  shop_id          text not null,
  shop_name        text,
  province         text,
  ship_address     text,
  order_date       date not null default (now() at time zone 'Asia/Bangkok')::date,
  delivery_date    date,
  note             text,
  reorder_from_id  uuid references public.sales_orders(id) on delete set null,
  status           text not null default 'draft'
                   check (status in ('draft','submitted','processing','returned','keyed','cancelled')),
  coordinator_id   uuid references auth.users(id),
  coordinator_name text,
  express_doc_no   text,
  return_reason    text,
  submitted_at     timestamptz,
  keyed_at         timestamptz,
  extra            jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists sales_orders_sale_idx   on public.sales_orders (sale_id, created_at desc);
create index if not exists sales_orders_status_idx on public.sales_orders (status, submitted_at);
create index if not exists sales_orders_shop_idx   on public.sales_orders (shop_id, created_at desc);

create table if not exists public.sales_order_lines (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.sales_orders(id) on delete cascade,
  sort_order    int  not null default 0,
  category_id   text,
  category_name text,
  product_id    text,
  product_name  text,
  variant_id    text,
  variant_label text,
  express_code  text,            -- ว่างได้ ประสานงานขายเติมตอนคีย์ได้
  qty           numeric not null check (qty > 0),
  unit          text,
  note          text,
  extra         jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists sales_order_lines_order_idx on public.sales_order_lines (order_id, sort_order);

create table if not exists public.sales_order_events (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.sales_orders(id) on delete cascade,
  from_status text,
  to_status   text not null,
  actor_id    uuid default auth.uid(),
  actor_name  text,
  comment     text,
  created_at  timestamptz not null default now()
);

create index if not exists sales_order_events_order_idx on public.sales_order_events (order_id, created_at);


-- ------------------------------------------------------
-- 2.1) ประสานงานขายที่ดูแลเซลแต่ละคน (ธ.ค. 2569)
--      Admin กำหนดที่หน้า "ทีม Sales" · ว่าง = ยังไม่มีผู้ดูแล (แจ้งเตือนประสานงานทุกคน)
-- ------------------------------------------------------
alter table public.profiles add column if not exists coordinator_id uuid references auth.users(id) on delete set null;
create index if not exists profiles_coordinator_idx on public.profiles (coordinator_id);

-- คนที่ต้องได้รับแจ้งเตือนใบของเซลคนนี้: ผู้ดูแลที่ยังใช้งานได้ ถ้าไม่มี → ประสานงานขายทุกคน
create or replace function public.so_coord_targets(p_sale uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  with mine as (
    select c.id from public.profiles s
    join public.profiles c on c.id = s.coordinator_id
    where s.id = p_sale and c.role = 'salesCoordinator'
      and coalesce(lower(c.status), 'active') = 'active'
  )
  select id from mine
  union all
  select p.id from public.profiles p
  where not exists (select 1 from mine)
    and p.role = 'salesCoordinator' and coalesce(lower(p.status), 'active') = 'active'
$$;


-- ------------------------------------------------------
-- 3) helper: role และชื่อของผู้ใช้ปัจจุบัน
-- ------------------------------------------------------
create or replace function public.so_my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.so_my_area()
returns text language sql stable security definer set search_path = public as $$
  select area from public.profiles where id = auth.uid()
$$;

create or replace function public.so_name_of(uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(p.display_name, p.username, u.email)
  from auth.users u left join public.profiles p on p.id = u.id
  where u.id = uid
$$;


-- ------------------------------------------------------
-- 4) trigger: เลขที่ใบ + updated_at
--    เลขที่ใบ = SO-ปีพ.ศ.2หลักเดือน-ลำดับ เช่น SO-6912-0001
-- ------------------------------------------------------
create or replace function public.so_before_write()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.order_no is null then
      new.order_no := 'SO-'
        || lpad((((extract(year from now() at time zone 'Asia/Bangkok'))::int + 543) % 100)::text, 2, '0')
        || to_char(now() at time zone 'Asia/Bangkok', 'MM')
        || '-' || lpad(nextval('public.sales_order_no_seq')::text, 4, '0');
    end if;
    if new.sale_name is null then
      new.sale_name := public.so_name_of(new.sale_id);
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists so_before_write on public.sales_orders;
create trigger so_before_write before insert or update on public.sales_orders
for each row execute function public.so_before_write();


-- ------------------------------------------------------
-- 5) เปลี่ยนสถานะ (ทุกการเปลี่ยนสถานะต้องผ่านฟังก์ชันนี้)
--    เช็คสิทธิ์ตามตาราง:
--      เซล        : draft/returned → submitted, draft/submitted/returned → cancelled
--      ประสานงานขาย: submitted → processing / returned
--                   processing → keyed / returned / submitted (คืนเข้าคิว)
--    บันทึกประวัติ + ส่งแจ้งเตือนให้อีกฝั่ง
-- ------------------------------------------------------
create or replace function public.so_change_status(
  p_order_id       uuid,
  p_to             text,
  p_comment        text default null,
  p_express_doc_no text default null
)
returns public.sales_orders
language plpgsql security definer set search_path = public as $$
declare
  o       public.sales_orders;
  me      uuid := auth.uid();
  my_role text := public.so_my_role();
  is_sale boolean;
  is_coord boolean := my_role in ('salesCoordinator', 'admin');
  ok      boolean := false;
  line_count int;
  old_status text;
begin
  select * into o from public.sales_orders where id = p_order_id for update;
  if not found then raise exception 'ไม่พบใบสั่งซื้อ'; end if;
  old_status := o.status;

  is_sale := (o.sale_id = me);

  -- เซล
  if is_sale and p_to = 'submitted' and o.status in ('draft', 'returned') then ok := true; end if;
  if is_sale and p_to = 'cancelled' and o.status in ('draft', 'submitted', 'returned') then ok := true; end if;

  -- ประสานงานขาย
  if is_coord and o.status = 'submitted'  and p_to in ('processing', 'returned') then ok := true; end if;
  if is_coord and o.status = 'processing' and p_to in ('keyed', 'returned', 'submitted') then ok := true; end if;

  if not ok then
    raise exception 'เปลี่ยนสถานะจาก % เป็น % ไม่ได้', o.status, p_to;
  end if;

  if p_to = 'submitted' and o.status <> 'processing' then
    select count(*) into line_count from public.sales_order_lines where order_id = o.id;
    if line_count = 0 then raise exception 'ใบสั่งซื้อต้องมีสินค้าอย่างน้อย 1 รายการ'; end if;
  end if;
  if p_to = 'returned' and coalesce(trim(p_comment), '') = '' then
    raise exception 'กรุณาใส่เหตุผลที่ตีกลับ';
  end if;
  if p_to = 'keyed' and coalesce(trim(p_express_doc_no), '') = '' then
    raise exception 'กรุณาใส่เลขที่เอกสาร Express';
  end if;

  update public.sales_orders set
    status           = p_to,
    submitted_at     = case when p_to = 'submitted' and o.status <> 'processing' then now() else submitted_at end,
    coordinator_id   = case when p_to = 'processing' then me
                            when p_to = 'submitted' then null else coordinator_id end,
    coordinator_name = case when p_to = 'processing' then public.so_name_of(me)
                            when p_to = 'submitted' then null else coordinator_name end,
    return_reason    = case when p_to = 'returned' then p_comment
                            when p_to = 'submitted' and o.status <> 'processing' then null else return_reason end,
    express_doc_no   = case when p_to = 'keyed' then trim(p_express_doc_no) else express_doc_no end,
    keyed_at         = case when p_to = 'keyed' then now() else keyed_at end
  where id = o.id
  returning * into o;

  insert into public.sales_order_events (order_id, from_status, to_status, actor_id, actor_name, comment)
  values (o.id, old_status, p_to, me, public.so_name_of(me), coalesce(p_comment, p_express_doc_no));

  -- แจ้งเตือน
  if p_to = 'submitted' and is_sale then
    insert into public.notifications (user_id, type, title, message, link)
    select p.id, 'sales_order', 'ใบสั่งซื้อใหม่ ' || o.order_no,
           coalesce(o.sale_name, '') || ' ส่งใบสั่งซื้อร้าน ' || coalesce(o.shop_name, ''),
           '/pages/orders/order-queue.html?id=' || o.id
    from public.so_coord_targets(o.sale_id) as t(id)
    join public.profiles p on p.id = t.id;
  elsif p_to = 'returned' then
    insert into public.notifications (user_id, type, title, message, link)
    values (o.sale_id, 'sales_order', 'ใบสั่งซื้อ ' || o.order_no || ' ถูกตีกลับ',
            'เหตุผล: ' || p_comment, '/pages/orders/order-form.html?id=' || o.id);
  elsif p_to = 'keyed' then
    insert into public.notifications (user_id, type, title, message, link)
    values (o.sale_id, 'sales_order', 'ใบสั่งซื้อ ' || o.order_no || ' คีย์เข้า Express แล้ว',
            'เลขที่ Express: ' || o.express_doc_no, '/pages/orders/order-form.html?id=' || o.id);
  end if;

  return o;
end $$;

grant execute on function public.so_change_status(uuid, text, text, text) to authenticated;


-- ------------------------------------------------------
-- 6) สิทธิ์ (RLS)
-- ------------------------------------------------------
grant select, insert, update, delete on public.sales_orders      to authenticated;
grant select, insert, update, delete on public.sales_order_lines to authenticated;
grant select                         on public.sales_order_events to authenticated;
grant usage on sequence public.sales_order_no_seq to authenticated;

alter table public.sales_orders       enable row level security;
alter table public.sales_order_lines  enable row level security;
alter table public.sales_order_events enable row level security;

-- ใบสั่งซื้อ: อ่าน
drop policy if exists so_select on public.sales_orders;
create policy so_select on public.sales_orders for select using (
  sale_id = auth.uid()
  or public.so_my_role() = 'admin'
  or (public.so_my_role() = 'salesCoordinator' and status <> 'draft')
  or (public.so_my_role() = 'manager' and province = public.so_my_area())
);

-- ใบสั่งซื้อ: เซลสร้างได้เฉพาะของตัวเอง สถานะร่าง
drop policy if exists so_insert on public.sales_orders;
create policy so_insert on public.sales_orders for insert with check (
  sale_id = auth.uid() and status = 'draft'
);

-- ใบสั่งซื้อ: เซลแก้ได้เฉพาะใบร่างหรือใบที่ถูกตีกลับ (บันทึกแล้วกลับเป็นร่าง)
drop policy if exists so_update on public.sales_orders;
create policy so_update on public.sales_orders for update
  using (sale_id = auth.uid() and status in ('draft', 'returned'))
  with check (sale_id = auth.uid() and status = 'draft');

-- รายการสินค้า: อ่านได้ถ้าอ่านหัวใบได้
drop policy if exists sol_select on public.sales_order_lines;
create policy sol_select on public.sales_order_lines for select using (
  exists (select 1 from public.sales_orders o where o.id = order_id)
);

-- รายการสินค้า: เซลเพิ่ม/แก้/ลบได้ตอนใบเป็นร่างหรือถูกตีกลับ
drop policy if exists sol_sale_write on public.sales_order_lines;
create policy sol_sale_write on public.sales_order_lines for all
  using (exists (select 1 from public.sales_orders o
                 where o.id = order_id and o.sale_id = auth.uid() and o.status in ('draft', 'returned')))
  with check (exists (select 1 from public.sales_orders o
                 where o.id = order_id and o.sale_id = auth.uid() and o.status in ('draft', 'returned')));

-- รายการสินค้า: ประสานงานขายแก้ได้ (เช่นเติมรหัส Express) ระหว่างรอคีย์/กำลังคีย์
drop policy if exists sol_coord_update on public.sales_order_lines;
create policy sol_coord_update on public.sales_order_lines for update
  using (public.so_my_role() in ('salesCoordinator', 'admin') and exists (
    select 1 from public.sales_orders o where o.id = order_id and o.status in ('submitted', 'processing')))
  with check (public.so_my_role() in ('salesCoordinator', 'admin'));

-- ประวัติ: อ่านได้ถ้าอ่านหัวใบได้ (เขียนผ่าน so_change_status เท่านั้น)
drop policy if exists soe_select on public.sales_order_events;
create policy soe_select on public.sales_order_events for select using (
  exists (select 1 from public.sales_orders o where o.id = order_id)
);


-- ------------------------------------------------------
-- 7) role ใหม่
--    ตั้งผู้ใช้เป็นประสานงานขาย:
--    update public.profiles set role = 'salesCoordinator' where email = '...';
--    (ถ้า profiles.role มี check constraint จำกัดค่าไว้ ต้องเพิ่ม 'salesCoordinator' ในนั้นด้วย)
-- ------------------------------------------------------


-- ------------------------------------------------------
-- 8) ข้อความในใบ (คุยกันระหว่างเซลกับประสานงานขาย แบบ chatter)
-- ------------------------------------------------------
create table if not exists public.sales_order_comments (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.sales_orders(id) on delete cascade,
  author_id   uuid not null default auth.uid(),
  author_name text,
  body        text not null check (length(trim(body)) > 0),
  created_at  timestamptz not null default now()
);
create index if not exists sales_order_comments_order_idx on public.sales_order_comments (order_id, created_at);

grant select on public.sales_order_comments to authenticated;
alter table public.sales_order_comments enable row level security;

drop policy if exists soc_select on public.sales_order_comments;
create policy soc_select on public.sales_order_comments for select using (
  exists (select 1 from public.sales_orders o where o.id = order_id)
);

-- เขียนข้อความผ่านฟังก์ชันนี้เท่านั้น: เช็คว่าเห็นใบนี้ได้ แล้วแจ้งเตือนอีกฝั่ง
create or replace function public.so_add_comment(p_order_id uuid, p_body text)
returns public.sales_order_comments
language plpgsql security definer set search_path = public as $$
declare
  o  public.sales_orders;
  c  public.sales_order_comments;
  me uuid := auth.uid();
  my_role text := public.so_my_role();
begin
  if coalesce(trim(p_body), '') = '' then raise exception 'กรุณาพิมพ์ข้อความ'; end if;
  select * into o from public.sales_orders where id = p_order_id;
  if not found then raise exception 'ไม่พบใบสั่งซื้อ'; end if;
  if not (o.sale_id = me or my_role = 'admin'
          or (my_role = 'salesCoordinator' and o.status <> 'draft')) then
    raise exception 'ไม่มีสิทธิ์เขียนข้อความในใบนี้';
  end if;

  insert into public.sales_order_comments (order_id, author_id, author_name, body)
  values (o.id, me, public.so_name_of(me), trim(p_body))
  returning * into c;

  if o.sale_id = me then
    -- เซลเขียน → แจ้งคนที่รับงาน ถ้ายังไม่มีคนรับ แจ้งประสานงานขายทุกคน (ใบร่างไม่แจ้ง)
    if o.status <> 'draft' then
      insert into public.notifications (user_id, type, title, message, link)
      select p.id, 'sales_order', 'ข้อความใหม่ใน ' || o.order_no,
             coalesce(c.author_name, '') || ': ' || left(c.body, 120),
             '/pages/orders/order-queue.html?id=' || o.id
      from public.profiles p
      where (o.coordinator_id is not null and p.id = o.coordinator_id)
         or (o.coordinator_id is null and p.id in (select public.so_coord_targets(o.sale_id)));
    end if;
  else
    insert into public.notifications (user_id, type, title, message, link)
    values (o.sale_id, 'sales_order', 'ข้อความใหม่ใน ' || o.order_no,
            coalesce(c.author_name, '') || ': ' || left(c.body, 120),
            '/pages/orders/order-form.html?id=' || o.id);
  end if;

  return c;
end $$;

grant execute on function public.so_add_comment(uuid, text) to authenticated;

-- ------------------------------------------------------
-- 9) ประสานงานขาย: อ่านข้อมูลอ้างอิงได้ (ดูอย่างเดียว) — 17 ธ.ค. 69
--    ใช้กับหน้า coord-lookup.html (สินค้า + รหัส Express · ร้านค้า · ประชาสัมพันธ์)
--    และ "รหัสร้าน" ในการ์ดร้านนี้ปกติของหน้าคิว
--    เพิ่มเฉพาะสิทธิ์ "อ่าน" ให้ role salesCoordinator · ไม่แตะ policy เดิมของตาราง
--    (ตารางไหนยังไม่เปิด RLS ก็ไม่มีผลอะไร · ตารางไหนไม่มีในระบบจะข้ามไป)
-- ------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['shops', 'products', 'product_variants', 'categories', 'announcements'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists coord_read on public.%I', t);
      execute format('create policy coord_read on public.%I for select to authenticated using (public.so_my_role() = %L)', t, 'salesCoordinator');
      execute format('grant select on public.%I to authenticated', t);
    end if;
  end loop;
end $$;



-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('002', 'sales_orders')
on conflict (version) do nothing;
notify pgrst, 'reload schema';
