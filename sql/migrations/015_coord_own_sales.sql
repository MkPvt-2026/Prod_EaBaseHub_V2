-- ======================================================
-- 015_coord_own_sales.sql
-- ประสานงานขายเห็นเฉพาะข้อมูลของเซลที่ตัวเองดูแล · 22 ธ.ค. 69
--   - เซลที่ฉันดูแล = profiles.coordinator_id ของเซลคนนั้นเป็นฉัน (Admin ตั้งที่หน้า "ทีม Sales")
--   - เซลที่ยังไม่มีผู้ดูแล (หรือผู้ดูแลถูกระงับ) = ประสานงานทุกคนเห็นได้ งานจะได้ไม่ตกหล่น
--   - ใบที่ฉันเคยคีย์เอง (coordinator_id = ฉัน) ยังเห็นได้ แม้ภายหลังเซลย้ายไปคนอื่น
--   - คิวนัดส่ง: เห็นวันนัดส่งของทุกคน (ดูอย่างเดียว) จะได้ไม่นัดชนกัน แก้ได้เฉพาะใบของตัวเอง
--   - Admin เห็นทั้งหมดเหมือนเดิม · เซล/หัวหน้าไม่เปลี่ยน
-- ต้องรัน 002, 004, 013 และ 014 ก่อน · รันซ้ำได้ ไม่ลบข้อมูล
-- ======================================================

-- ------------------------------------------------------
-- 1) helper: ประสานงานคนปัจจุบันดูแลเซลคนนี้ได้ไหม
-- ------------------------------------------------------
create or replace function public.so_coord_sees(p_sale text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when public.so_my_role() = 'admin' then true
    when coalesce(public.so_my_role(), '') <> 'salesCoordinator' then false
    else coalesce((
      select c.id is null or c.id = auth.uid()
      from public.profiles s
      left join public.profiles c
        on c.id = s.coordinator_id and c.role = 'salesCoordinator'
       and coalesce(lower(c.status), 'active') = 'active'
      where s.id::text = p_sale
    ), true)   -- ไม่พบเซล / ร้านไม่มีเซล = ไม่มีผู้ดูแล
  end
$$;


-- ------------------------------------------------------
-- 2) ใบสั่งขาย: ประสานงานอ่านได้เฉพาะเซลที่ดูแล + เซลที่ยังไม่มีผู้ดูแล + ใบที่ตัวเองคีย์
--    (รายการสินค้า ประวัติ ข้อความในใบ อ่านตามหัวใบอยู่แล้ว จึงถูกจำกัดไปด้วย)
-- ------------------------------------------------------
drop policy if exists so_select on public.sales_orders;
create policy so_select on public.sales_orders for select using (
  sale_id = auth.uid()
  or public.so_my_role() = 'admin'
  or (public.so_my_role() = 'salesCoordinator' and status <> 'draft'
      and (coordinator_id = auth.uid() or public.so_coord_sees(sale_id::text)))
  or (public.so_my_role() = 'manager' and province = public.so_my_area())
);

-- กันแก้ใบของเซลที่ประสานงานคนอื่นดูแล (ครอบทุกฟังก์ชัน: คีย์ใบ ใส่เลขบิล ยกเลิก นัดส่ง คิวเดิม)
create or replace function public.so_coord_guard()
returns trigger language plpgsql as $$
begin
  if public.so_my_role() = 'salesCoordinator'
     and not public.so_coord_sees(new.sale_id::text)
     and not (tg_op = 'UPDATE' and old.coordinator_id = auth.uid()) then
    raise exception 'ใบนี้เป็นของเซลที่ประสานงานคนอื่นดูแล แก้ไม่ได้';
  end if;
  return new;
end $$;

drop trigger if exists so_coord_guard on public.sales_orders;
create trigger so_coord_guard before insert or update on public.sales_orders
for each row execute function public.so_coord_guard();


-- ------------------------------------------------------
-- 3) ร้านค้า: ประสานงานอ่านได้เฉพาะร้านของเซลที่ดูแล (+ ร้านที่ยังไม่มีผู้ดูแล)
--    (ถ้าตาราง shops ยังไม่เปิด RLS จะไม่มีผล หน้าเว็บกรองให้อีกชั้น)
-- ------------------------------------------------------
do $$
begin
  if to_regclass('public.shops') is not null
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'shops' and column_name = 'sale_id') then
    drop policy if exists coord_read on public.shops;
    create policy coord_read on public.shops for select to authenticated
      using (public.so_my_role() = 'salesCoordinator' and public.so_coord_sees(sale_id::text));
  end if;
end $$;

create or replace function public.so_shop_info(p_shop_id text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_shop jsonb;
  v_det  jsonb;
begin
  if not public.so_is_coord() then return null; end if;
  select to_jsonb(s) into v_shop from public.shops s where s.id::text = p_shop_id limit 1;
  if v_shop is null or not public.so_coord_sees(v_shop->>'sale_id') then return null; end if;
  if to_regclass('public.shop_details') is not null then
    execute 'select to_jsonb(d) from public.shop_details d where d.shop_id::text = $1 limit 1'
      into v_det using p_shop_id;
  end if;
  return jsonb_build_object('shop', v_shop, 'details', v_det);
end $$;

create or replace function public.so_shop_history(p_shop_id text)
returns setof public.shop_details_history
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.so_is_coord() then return; end if;
  if not exists (select 1 from public.shops s
                 where s.id::text = p_shop_id and public.so_coord_sees(to_jsonb(s)->>'sale_id')) then
    return;
  end if;
  return query
    select * from public.shop_details_history
    where shop_id = p_shop_id order by changed_at desc limit 50;
end $$;


-- ------------------------------------------------------
-- 4) เคลม: เฉพาะเซลที่ดูแล
-- ------------------------------------------------------
create or replace function public.so_coord_claims(p_since date default null)
returns setof public.claims
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.so_is_coord() then return; end if;
  return query
    select c.* from public.claims c
    where coalesce(c.status, '') <> 'draft'
      and (p_since is null or c.created_at >= p_since)
      and public.so_coord_sees(c.user_id::text)
    order by c.created_at desc
    limit 2000;
end $$;


-- ------------------------------------------------------
-- 5) คิวนัดส่งของทุกคน (ดูอย่างเดียว ไม่มีรายการสินค้า/ยอดเงิน)
--    mine = แก้ได้ · owner_name = ประสานงานที่ดูแลใบนั้น
-- ------------------------------------------------------
create or replace function public.so_ship_board(p_since date default null)
returns table (
  id uuid, order_no text, sale_id uuid, sale_name text, shop_name text, province text,
  status text, express_doc_no text, order_date date, delivery_date date, ship_by text,
  line_count bigint, mine boolean, owner_name text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.so_is_coord() then return; end if;
  return query
    select o.id, o.order_no, o.sale_id, o.sale_name, o.shop_name, o.province,
           o.status, o.express_doc_no, o.order_date, o.delivery_date, o.ship_by,
           (select count(*) from public.sales_order_lines l where l.order_id = o.id),
           (o.coordinator_id = auth.uid() or public.so_coord_sees(o.sale_id::text)),
           coalesce(public.so_name_of(c.id), o.coordinator_name)
    from public.sales_orders o
    left join public.profiles s on s.id = o.sale_id
    left join public.profiles c on c.id = s.coordinator_id and c.role = 'salesCoordinator'
    where o.status in ('submitted', 'processing', 'keyed')
      and (o.order_date >= coalesce(p_since, current_date - 45)
           or o.delivery_date >= current_date - 1)
    order by o.order_date desc
    limit 2000;
end $$;


revoke execute on function public.so_coord_sees(text)   from public, anon;
revoke execute on function public.so_ship_board(date)   from public, anon;
grant  execute on function public.so_coord_sees(text)   to authenticated;
grant  execute on function public.so_ship_board(date)   to authenticated;
grant  execute on function public.so_shop_info(text)    to authenticated;
grant  execute on function public.so_shop_history(text) to authenticated;
grant  execute on function public.so_coord_claims(date) to authenticated;

notify pgrst, 'reload schema';

insert into public.schema_migrations (version, name) values ('015', 'coord_own_sales')
on conflict (version) do nothing;
