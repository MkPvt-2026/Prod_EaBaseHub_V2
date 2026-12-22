-- ======================================================
-- 017_coord_wait_date.sql
-- รอผลิต + วันส่งประมาณ · 22 ธ.ค. 69
--   - ใบรอผลิตใส่วันส่งคร่าวๆ ได้ (เดิมใส่วันแล้ว "รอผลิต" หายเอง)
--   - กด "รอผลิต" ออกเมื่อผลิตเสร็จ → วันนั้นเป็นวันส่งจริง และเซลได้แจ้งเตือน
--   - แก้แค่ฟังก์ชัน so_set_ship (ไม่มีคอลัมน์ใหม่)
-- ต้องรัน 016 ก่อน · รันซ้ำได้ ไม่ลบข้อมูล
-- ======================================================

create or replace function public.so_set_ship(p_order_id uuid, p_date date, p_ship_by text default null, p_wait boolean default null)
returns public.sales_orders
language plpgsql security definer set search_path = public as $$
declare
  me       uuid := auth.uid();
  o        public.sales_orders;
  v_old    date;
  v_oldw   boolean;
  v_by     text := nullif(btrim(coalesce(p_ship_by, '')), '');
  v_wait   boolean;
  v_date   date := p_date;
begin
  if not public.so_is_coord() then raise exception 'เฉพาะประสานงานขายเท่านั้น'; end if;
  select * into o from public.sales_orders where id = p_order_id for update;
  if not found then raise exception 'ไม่พบใบสั่งขาย'; end if;
  if o.status = 'cancelled' then raise exception 'ใบนี้ยกเลิกแล้ว'; end if;
  v_old  := o.delivery_date;
  v_oldw := coalesce(o.wait_mfg, false);
  -- 017: รอผลิตใส่วันประมาณได้ · ใส่วันไม่ล้างรอผลิต · ยกเลิกรอผลิตเมื่อไร วันนั้นเป็นวันส่งจริง
  v_wait := coalesce(p_wait, v_oldw);
  if v_old is not distinct from v_date and o.ship_by is not distinct from v_by and v_oldw = v_wait then return o; end if;

  update public.sales_orders set delivery_date = v_date, ship_by = v_by, wait_mfg = v_wait
  where id = o.id returning * into o;

  if v_wait and not v_oldw then
    insert into public.sales_order_events (order_id, from_status, to_status, actor_id, actor_name, comment)
    values (o.id, o.status, o.status, me, public.so_name_of(me),
            'รอผลิต' || case when v_date is not null then ' · ประมาณ ' || public.so_th_date(v_date) else '' end);
    if o.sale_id <> me then
      insert into public.notifications (user_id, type, title, message, link)
      values (o.sale_id, 'sales_order', 'รอผลิต ' || o.order_no,
              coalesce(o.shop_name, '') || case when v_date is not null then ' · ส่งประมาณ ' || public.so_th_date(v_date) else ' · จะแจ้งวันส่งอีกครั้ง' end, '/pages/orders/my-orders.html?id=' || o.id);
    end if;
  elsif v_old is distinct from v_date or (v_oldw and not v_wait) then
    insert into public.sales_order_events (order_id, from_status, to_status, actor_id, actor_name, comment)
    values (o.id, o.status, o.status, me, public.so_name_of(me),
            case when v_oldw and not v_wait then 'ผลิตเสร็จ · ' else '' end ||
            case when v_date is null then case when v_oldw and not v_wait then 'ยังไม่นัดวันส่ง' else 'ลบวันนัดส่ง' end
                 when v_old is null or v_old = v_date then 'นัดส่ง ' || public.so_th_date(v_date)
                 else 'เลื่อนนัดส่ง ' || public.so_th_date(v_old) || ' → ' || public.so_th_date(v_date) end
            || case when v_wait and v_date is not null then ' (ประมาณ)' else '' end
            || case when v_by is not null then ' · ' || v_by else '' end);
    if v_date is not null and (v_old is distinct from v_date or (v_oldw and not v_wait)) and o.sale_id <> me then
      insert into public.notifications (user_id, type, title, message, link)
      values (o.sale_id, 'sales_order',
              case when v_wait then 'วันส่งประมาณ ' when v_old is null or v_oldw then 'นัดส่งแล้ว ' else 'เลื่อนวันส่ง ' end || o.order_no,
              coalesce(o.shop_name, '') || case when v_wait then ' · ประมาณ ' else ' · ส่ง ' end || public.so_th_date(v_date) || ' · ' || coalesce(v_by, 'รถบริษัท'),
              '/pages/orders/my-orders.html?id=' || o.id);
    end if;
  end if;
  return o;
end $$;

revoke execute on function public.so_set_ship(uuid, date, text, boolean) from public, anon;
grant  execute on function public.so_set_ship(uuid, date, text, boolean) to authenticated;

notify pgrst, 'reload schema';

insert into public.schema_migrations (version, name) values ('017', 'coord_wait_date')
on conflict (version) do nothing;
