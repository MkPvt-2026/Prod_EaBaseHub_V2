-- ======================================================
-- 013_coord_order_entry.sql
-- ประสานงานขายคีย์ใบสั่งขายเอง (แทนสมุด) · 21 ธ.ค. 69
--
-- ขั้นตอนใหม่: เซลไม่ต้องคีย์ใบแล้ว
--   ประสานงานรับออเดอร์ (โทร / LINE) → คีย์ใบในแอป (สถานะ processing = "รอเปิดบิล")
--   → เปิดบิลใน Express → ใส่เลขบิลกลับมาในแอป (สถานะ keyed = "เปิดบิลแล้ว")
--   เซลกับหัวหน้าเห็นสถานะในหน้า "ใบสั่งขายของฉัน" เอง ไม่ต้องโทรถาม
--
-- ใช้ตารางเดิมจาก 002 ทั้งหมด (ไม่เพิ่มตาราง ไม่เปลี่ยนสถานะ) · เพิ่มเฉพาะฟังก์ชัน
-- ต้องรัน 002 ก่อน · รันซ้ำได้ ไม่ลบข้อมูล
-- ======================================================


-- ------------------------------------------------------
-- 1) ใช่ประสานงานขาย / Admin ไหม
-- ------------------------------------------------------
create or replace function public.so_is_coord()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.so_my_role() in ('salesCoordinator', 'admin'), false)
$$;


-- ------------------------------------------------------
-- 2) บันทึกใบสั่งขาย (สร้างใหม่ หรือแก้ใบเดิม)
--    p_id      : null = ใบใหม่ · มีค่า = แก้ใบเดิม (ต้องเป็นใบที่ยังไม่ยกเลิก)
--    p_header  : {sale_id, shop_id, shop_name, province, ship_address, order_date,
--                 delivery_date, note, shop_contact, reorder_from_id}
--    p_lines   : [{product_id, product_name, variant_id, variant_label, category_id,
--                  category_name, express_code, qty, unit, note}]
--    p_bill_no : เลขบิล Express (ถ้าเปิดบิลแล้ว) · ว่าง = รอเปิดบิล
-- ------------------------------------------------------
create or replace function public.so_coord_save(
  p_id      uuid,
  p_header  jsonb,
  p_lines   jsonb,
  p_bill_no text default null
)
returns public.sales_orders
language plpgsql security definer set search_path = public as $$
declare
  me       uuid := auth.uid();
  my_name  text := public.so_name_of(auth.uid());
  o        public.sales_orders;
  v_sale   uuid;
  v_bill   text := nullif(btrim(coalesce(p_bill_no, '')), '');
  v_to     text;
  v_old    text;
  v_count  int;
begin
  if not public.so_is_coord() then
    raise exception 'เฉพาะประสานงานขายเท่านั้นที่คีย์ใบได้';
  end if;

  v_sale := nullif(p_header->>'sale_id', '')::uuid;
  if v_sale is null then raise exception 'กรุณาเลือกเซล'; end if;
  if not exists (select 1 from public.profiles where id = v_sale) then raise exception 'ไม่พบเซลคนนี้'; end if;
  if coalesce(btrim(p_header->>'shop_id'), '') = '' then raise exception 'กรุณาเลือกร้าน'; end if;

  select count(*) into v_count
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l
  where coalesce(nullif(l->>'qty', '')::numeric, 0) > 0
    and coalesce(nullif(btrim(l->>'product_id'), ''), nullif(btrim(l->>'product_name'), '')) is not null;
  if v_count = 0 then raise exception 'ใบต้องมีสินค้าอย่างน้อย 1 รายการ'; end if;

  v_to := case when v_bill is null then 'processing' else 'keyed' end;

  if p_id is null then
    insert into public.sales_orders (
      sale_id, sale_name, shop_id, shop_name, province, ship_address,
      order_date, delivery_date, note, reorder_from_id,
      status, coordinator_id, coordinator_name, express_doc_no,
      submitted_at, keyed_at, extra
    ) values (
      v_sale, public.so_name_of(v_sale),
      btrim(p_header->>'shop_id'), nullif(p_header->>'shop_name', ''), nullif(p_header->>'province', ''),
      nullif(btrim(coalesce(p_header->>'ship_address', '')), ''),
      coalesce(nullif(p_header->>'order_date', '')::date, (now() at time zone 'Asia/Bangkok')::date),
      nullif(p_header->>'delivery_date', '')::date,
      nullif(btrim(coalesce(p_header->>'note', '')), ''),
      nullif(p_header->>'reorder_from_id', '')::uuid,
      v_to, me, my_name, v_bill,
      now(), case when v_bill is null then null else now() end,
      jsonb_strip_nulls(jsonb_build_object(
        'entered_by', 'coordinator',
        'shop_contact', case when jsonb_typeof(p_header->'shop_contact') = 'object' then p_header->'shop_contact' end))
    )
    returning * into o;
    v_old := null;
  else
    select * into o from public.sales_orders where id = p_id for update;
    if not found then raise exception 'ไม่พบใบสั่งขาย'; end if;
    if o.status = 'cancelled' then raise exception 'ใบนี้ยกเลิกแล้ว แก้ไม่ได้'; end if;
    v_old := o.status;

    update public.sales_orders set
      sale_id          = v_sale,
      sale_name        = public.so_name_of(v_sale),
      shop_id          = btrim(p_header->>'shop_id'),
      shop_name        = nullif(p_header->>'shop_name', ''),
      province         = nullif(p_header->>'province', ''),
      ship_address     = nullif(btrim(coalesce(p_header->>'ship_address', '')), ''),
      order_date       = coalesce(nullif(p_header->>'order_date', '')::date, order_date),
      delivery_date    = nullif(p_header->>'delivery_date', '')::date,
      note             = nullif(btrim(coalesce(p_header->>'note', '')), ''),
      status           = v_to,
      coordinator_id   = coalesce(coordinator_id, me),
      coordinator_name = coalesce(coordinator_name, my_name),
      express_doc_no   = v_bill,
      submitted_at     = coalesce(submitted_at, now()),
      keyed_at         = case when v_bill is null then null else coalesce(keyed_at, now()) end,
      extra            = coalesce(extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
                           'shop_contact', case when jsonb_typeof(p_header->'shop_contact') = 'object' then p_header->'shop_contact' end))
    where id = p_id
    returning * into o;

    delete from public.sales_order_lines where order_id = o.id;
  end if;

  insert into public.sales_order_lines (
    order_id, sort_order, category_id, category_name, product_id, product_name,
    variant_id, variant_label, express_code, qty, unit, note
  )
  select o.id, (t.n - 1)::int,
         nullif(l->>'category_id', ''), nullif(l->>'category_name', ''),
         nullif(l->>'product_id', ''), nullif(l->>'product_name', ''),
         nullif(l->>'variant_id', ''), nullif(l->>'variant_label', ''),
         nullif(btrim(coalesce(l->>'express_code', '')), ''),
         (l->>'qty')::numeric, nullif(l->>'unit', ''), nullif(btrim(coalesce(l->>'note', '')), '')
  from jsonb_array_elements(p_lines) with ordinality as t(l, n)
  where coalesce(nullif(l->>'qty', '')::numeric, 0) > 0
    and coalesce(nullif(btrim(l->>'product_id'), ''), nullif(btrim(l->>'product_name'), '')) is not null;

  insert into public.sales_order_events (order_id, from_status, to_status, actor_id, actor_name, comment)
  values (o.id, v_old, o.status, me, my_name,
          case when v_old is null then 'ประสานงานคีย์ใบ' else 'แก้ไขใบ' end
          || case when v_bill is not null then ' · บิล ' || v_bill else '' end);

  -- แจ้งเซล (เฉพาะใบใหม่ และตอนเพิ่งได้เลขบิล)
  if v_old is null and v_sale <> me then
    insert into public.notifications (user_id, type, title, message, link)
    values (v_sale, 'sales_order',
            'คีย์ใบสั่งขายให้แล้ว ' || o.order_no,
            coalesce(o.shop_name, '') || case when v_bill is not null then ' · เปิดบิลแล้ว ' || v_bill else ' · รอเปิดบิล' end,
            '/pages/orders/my-orders.html?id=' || o.id);
  elsif v_bill is not null and coalesce(v_old, '') <> 'keyed' and v_sale <> me then
    insert into public.notifications (user_id, type, title, message, link)
    values (v_sale, 'sales_order', 'เปิดบิลแล้ว ' || o.order_no,
            coalesce(o.shop_name, '') || ' · บิล ' || v_bill, '/pages/orders/my-orders.html?id=' || o.id);
  end if;

  return o;
end $$;


-- ------------------------------------------------------
-- 3) ใส่ / แก้ / ลบ เลขบิล Express ของใบ (ใช้ในสมุด)
--    เลขว่าง = กลับเป็น "รอเปิดบิล"
-- ------------------------------------------------------
create or replace function public.so_set_bill(p_order_id uuid, p_bill_no text)
returns public.sales_orders
language plpgsql security definer set search_path = public as $$
declare
  me      uuid := auth.uid();
  my_name text := public.so_name_of(auth.uid());
  o       public.sales_orders;
  v_bill  text := nullif(btrim(coalesce(p_bill_no, '')), '');
  v_old   text;
  v_oldno text;
begin
  if not public.so_is_coord() then raise exception 'เฉพาะประสานงานขายเท่านั้น'; end if;

  select * into o from public.sales_orders where id = p_order_id for update;
  if not found then raise exception 'ไม่พบใบสั่งขาย'; end if;
  if o.status not in ('submitted', 'processing', 'keyed') then
    raise exception 'ใบสถานะนี้ใส่เลขบิลไม่ได้';
  end if;
  v_old := o.status;
  v_oldno := o.express_doc_no;
  if coalesce(v_oldno, '') = coalesce(v_bill, '') then return o; end if;

  update public.sales_orders set
    status           = case when v_bill is null then 'processing' else 'keyed' end,
    express_doc_no   = v_bill,
    keyed_at         = case when v_bill is null then null else now() end,
    coordinator_id   = coalesce(coordinator_id, me),
    coordinator_name = coalesce(coordinator_name, my_name),
    submitted_at     = coalesce(submitted_at, now())
  where id = o.id
  returning * into o;

  insert into public.sales_order_events (order_id, from_status, to_status, actor_id, actor_name, comment)
  values (o.id, v_old, o.status, me, my_name,
          case when v_bill is null then 'ลบเลขบิล ' || coalesce(v_oldno, '')
               when v_oldno is null then 'ใส่เลขบิล ' || v_bill
               else 'แก้เลขบิล ' || v_oldno || ' → ' || v_bill end);

  if v_bill is not null and v_oldno is null and o.sale_id <> me then
    insert into public.notifications (user_id, type, title, message, link)
    values (o.sale_id, 'sales_order', 'เปิดบิลแล้ว ' || o.order_no,
            coalesce(o.shop_name, '') || ' · บิล ' || v_bill, '/pages/orders/my-orders.html?id=' || o.id);
  end if;

  return o;
end $$;


-- ------------------------------------------------------
-- 4) ยกเลิกใบ (ต้องใส่เหตุผล เช่น ร้านขอยกเลิก)
-- ------------------------------------------------------
create or replace function public.so_coord_cancel(p_order_id uuid, p_reason text)
returns public.sales_orders
language plpgsql security definer set search_path = public as $$
declare
  me      uuid := auth.uid();
  o       public.sales_orders;
  v_old   text;
begin
  if not public.so_is_coord() then raise exception 'เฉพาะประสานงานขายเท่านั้น'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'กรุณาใส่เหตุผลที่ยกเลิก'; end if;

  select * into o from public.sales_orders where id = p_order_id for update;
  if not found then raise exception 'ไม่พบใบสั่งขาย'; end if;
  if o.status = 'cancelled' then return o; end if;
  v_old := o.status;

  update public.sales_orders set status = 'cancelled', return_reason = btrim(p_reason)
  where id = o.id returning * into o;

  insert into public.sales_order_events (order_id, from_status, to_status, actor_id, actor_name, comment)
  values (o.id, v_old, 'cancelled', me, public.so_name_of(me), btrim(p_reason));

  if o.sale_id <> me then
    insert into public.notifications (user_id, type, title, message, link)
    values (o.sale_id, 'sales_order', 'ยกเลิกใบสั่งขาย ' || o.order_no,
            coalesce(o.shop_name, '') || ' · ' || btrim(p_reason), '/pages/orders/my-orders.html?id=' || o.id);
  end if;
  return o;
end $$;


-- ------------------------------------------------------
-- 5) ข้อมูลร้านสำหรับหน้าคีย์ใบ (ที่อยู่ ผู้ติดต่อ ขนส่งประจำ)
--    อ่านจาก shops + shop_details ให้ประสานงานโดยไม่ต้องเปิดสิทธิ์ตารางเพิ่ม
-- ------------------------------------------------------
create or replace function public.so_shop_info(p_shop_id text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_shop jsonb;
  v_det  jsonb;
begin
  if not public.so_is_coord() then return null; end if;
  select to_jsonb(s) into v_shop from public.shops s where s.id::text = p_shop_id limit 1;
  if to_regclass('public.shop_details') is not null then
    execute 'select to_jsonb(d) from public.shop_details d where d.shop_id::text = $1 limit 1'
      into v_det using p_shop_id;
  end if;
  return jsonb_build_object('shop', v_shop, 'details', v_det);
end $$;


revoke execute on function public.so_is_coord()                        from public, anon;
revoke execute on function public.so_coord_save(uuid, jsonb, jsonb, text) from public, anon;
revoke execute on function public.so_set_bill(uuid, text)              from public, anon;
revoke execute on function public.so_coord_cancel(uuid, text)          from public, anon;
revoke execute on function public.so_shop_info(text)                   from public, anon;
grant  execute on function public.so_is_coord()                        to authenticated;
grant  execute on function public.so_coord_save(uuid, jsonb, jsonb, text) to authenticated;
grant  execute on function public.so_set_bill(uuid, text)              to authenticated;
grant  execute on function public.so_coord_cancel(uuid, text)          to authenticated;
grant  execute on function public.so_shop_info(text)                   to authenticated;

-- ค้นเลขบิลเร็วขึ้น (สมุด + เช็กเลขซ้ำ)
create index if not exists sales_orders_bill_idx on public.sales_orders (express_doc_no) where express_doc_no is not null;
create index if not exists sales_orders_date_idx on public.sales_orders (order_date desc, created_at desc);

notify pgrst, 'reload schema';

-- บันทึกว่ารันไฟล์นี้แล้ว (ต้องรัน 000 ก่อน)
insert into public.schema_migrations (version, name) values ('013', 'coord_order_entry')
on conflict (version) do nothing;
