-- ======================================================
-- 014_coord_ship_claims.sql
-- เมนูเพิ่มของประสานงานขาย · 21 ธ.ค. 69
--   1) วันนัดส่ง (ใช้คอลัมน์ delivery_date เดิม) + ส่งโดย (ว่าง = รถบริษัท)
--   2) ประสานงานดูรายการเคลมได้ (ดูอย่างเดียว ไม่รับเคลมแทนเซล)
--   3) ประสานงานดูประวัติแก้ข้อมูลร้านได้
-- ต้องรัน 002, 004 และ 013 ก่อน · รันซ้ำได้ ไม่ลบข้อมูล
-- ======================================================

-- ส่งโดย: ว่าง = รถบริษัท · มีค่า = ขนส่งอื่น (พิมพ์ชื่อ)
alter table public.sales_orders add column if not exists ship_by text;
create index if not exists sales_orders_delivery_idx on public.sales_orders (delivery_date) where delivery_date is not null;


-- วันที่แบบไทย เช่น 23/12/69
create or replace function public.so_th_date(d date)
returns text language sql immutable as $$
  select to_char(d, 'DD/MM/') || lpad(((extract(year from d)::int + 543) % 100)::text, 2, '0')
$$;

-- ------------------------------------------------------
-- 1) ตั้ง/เลื่อน/ลบ วันนัดส่ง
-- ------------------------------------------------------
create or replace function public.so_set_ship(p_order_id uuid, p_date date, p_ship_by text default null)
returns public.sales_orders
language plpgsql security definer set search_path = public as $$
declare
  me      uuid := auth.uid();
  o       public.sales_orders;
  v_old   date;
  v_by    text := nullif(btrim(coalesce(p_ship_by, '')), '');
begin
  if not public.so_is_coord() then raise exception 'เฉพาะประสานงานขายเท่านั้น'; end if;
  select * into o from public.sales_orders where id = p_order_id for update;
  if not found then raise exception 'ไม่พบใบสั่งขาย'; end if;
  if o.status = 'cancelled' then raise exception 'ใบนี้ยกเลิกแล้ว'; end if;
  v_old := o.delivery_date;
  if v_old is not distinct from p_date and o.ship_by is not distinct from v_by then return o; end if;

  update public.sales_orders set delivery_date = p_date, ship_by = v_by where id = o.id returning * into o;

  if v_old is distinct from p_date then
    insert into public.sales_order_events (order_id, from_status, to_status, actor_id, actor_name, comment)
    values (o.id, o.status, o.status, me, public.so_name_of(me),
            case when p_date is null then 'ลบวันนัดส่ง'
                 when v_old is null then 'นัดส่ง ' || public.so_th_date(p_date)
                 else 'เลื่อนนัดส่ง ' || public.so_th_date(v_old) || ' → ' || public.so_th_date(p_date) end
            || case when v_by is not null then ' · ' || v_by else '' end);
    if p_date is not null and o.sale_id <> me then
      insert into public.notifications (user_id, type, title, message, link)
      values (o.sale_id, 'sales_order',
              case when v_old is null then 'นัดส่งแล้ว ' else 'เลื่อนวันส่ง ' end || o.order_no,
              coalesce(o.shop_name, '') || ' · ส่ง ' || public.so_th_date(p_date) || ' · ' || coalesce(v_by, 'รถบริษัท'),
              '/pages/orders/my-orders.html?id=' || o.id);
    end if;
  end if;
  return o;
end $$;


-- ------------------------------------------------------
-- 2) เคลมสำหรับประสานงาน (ดูอย่างเดียว · ไม่รวมร่าง)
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
    order by c.created_at desc
    limit 2000;
end $$;


-- ------------------------------------------------------
-- 3) ประวัติแก้ข้อมูลร้าน (จาก 004) สำหรับประสานงาน
-- ------------------------------------------------------
create or replace function public.so_shop_history(p_shop_id text)
returns setof public.shop_details_history
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.so_is_coord() then return; end if;
  return query
    select * from public.shop_details_history
    where shop_id = p_shop_id order by changed_at desc limit 50;
end $$;


revoke execute on function public.so_set_ship(uuid, date, text)   from public, anon;
revoke execute on function public.so_coord_claims(date)           from public, anon;
revoke execute on function public.so_shop_history(text)           from public, anon;
grant  execute on function public.so_set_ship(uuid, date, text)   to authenticated;
grant  execute on function public.so_coord_claims(date)           to authenticated;
grant  execute on function public.so_shop_history(text)           to authenticated;

notify pgrst, 'reload schema';

insert into public.schema_migrations (version, name) values ('014', 'coord_ship_claims')
on conflict (version) do nothing;
