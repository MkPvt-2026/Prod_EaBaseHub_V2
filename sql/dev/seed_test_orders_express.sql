-- ======================================================
-- sql/dev/seed_test_orders_express.sql · 22 ธ.ค. 69 (ฉบับ 2: 14 ใบ)
-- ใบสั่งขายทดสอบ สำหรับลองหน้าประสานงาน บน Dev เท่านั้น (อย่ารันบน Production)
-- ร้านและสินค้าเอามาจากรายงาน Express วันที่ 13/10/69 (ชื่อสินค้า + รหัส Express + จำนวน + หน่วย)
--   - ชื่อร้านขึ้นต้นด้วย "[ทดสอบ]" · รหัสร้านขึ้นต้นด้วย TEST- · เลขบิลขึ้นต้นด้วย TEST-
--   - ร้านไม่ได้ผูกกับตาราง shops จริง (รหัสลูกค้า Express ยังไม่ตรงกับในแอป)
--   - กระจายใบให้เซลสูงสุด 6 คน สลับตามประสานงานที่ดูแล (จะได้เห็นคิวของทุกคน)
--   - มีทั้ง เปิดบิลแล้ว / รอเปิดบิล · นัดส่งวันนี้ถึง +6 วัน · รอผลิต · ยังไม่นัด
-- ลบทิ้งด้วย sql/dev/remove_test_orders_express.sql · รันซ้ำได้ (ลบชุดเดิมก่อนแล้วสร้างใหม่)
-- ต้องรัน 002, 013, 014 ก่อน (ถ้ารัน 016 แล้ว จะตั้ง "รอผลิต" ให้ด้วย)
-- ======================================================
do $$
declare
  sales    uuid[];
  v_sale   uuid;
  o_id     uuid;
  v_today  date := (now() at time zone 'Asia/Bangkok')::date;
  has_wait boolean := exists (select 1 from information_schema.columns
                              where table_schema = 'public' and table_name = 'sales_orders' and column_name = 'wait_mfg');
begin
  delete from public.sales_orders where extra->>'test_seed' = 'express-131026';

  -- เซลที่ใช้งานอยู่ เรียงสลับตามประสานงาน (คนที่ 1 ของแต่ละประสานงานก่อน แล้วค่อยคนที่ 2 ...)
  select array_agg(id order by rn, coord_key) into sales
  from (
    select id, coalesce(coordinator_id::text, 'zz') as coord_key,
           row_number() over (partition by coordinator_id order by display_name) as rn
    from public.profiles
    where role = 'sales' and coalesce(lower(status), 'active') = 'active'
  ) s where rn <= 3;
  if sales is null then raise exception 'ไม่พบผู้ใช้ role = sales ในระบบ'; end if;
  sales := sales[1:6];

  -- 1) ซีเอส พลัส กรุ๊ปส์ จำกัด (สมุทรสาคร) · 6 รายการ · เปิดบิลแล้ว · นัดส่ง +1 วัน
  v_sale := sales[1 + (0 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ซ025', '[ทดสอบ] ซีเอส พลัส กรุ๊ปส์ จำกัด', 'สมุทรสาคร', v_today - 0,
      v_today + 1, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'keyed', c.id, public.so_name_of(c.id), 'TEST-IV6912-0001', now() - interval '0 minutes', now() - interval '0 minutes',
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ตาข่าย 60% (ดำ) 2x100m. ต้นไม้', '3-6-01200601000', 6, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',5579.43)),
      (o_id, 1, 'ตาข่าย 60% (เขียว) 2x100m. ต้นไม้', '3-6-0120060100', 2, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',2046.73)),
      (o_id, 2, 'ตาข่าย 70% (ดำ) 2x100m. ต้นไม้', '3-6-01200701000', 6, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',6056.08)),
      (o_id, 3, 'ตาข่าย 70% (เขียว) 2x100m. ต้นไม้', '3-6-0120070100', 2, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',2205.61)),
      (o_id, 4, 'ตาข่าย 80% (ดำ) 2x100m. ต้นไม้', '3-6-01200801000', 8, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',8672.9)),
      (o_id, 5, 'ตาข่าย 80% (เขียว) 2x100m. ต้นไม้', '3-6-0120080100', 2, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',2355.14));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'keyed', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ) · เลขบิล TEST-IV6912-0001');

  -- 2) หฤทัย กระถาง (นนทบุรี) · 5 รายการ · รอเปิดบิล · นัดส่ง +2 วัน
  v_sale := sales[1 + (1 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ห005', '[ทดสอบ] หฤทัย กระถาง', 'นนทบุรี', v_today - 1,
      v_today + 2, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'processing', c.id, public.so_name_of(c.id), null, now() - interval '7 minutes', null,
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ถุงเพาะชำ ดำ 3"x6"', '3-4-00000030060', 30, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',1200.0)),
      (o_id, 1, 'ถุงเพาะชำ ดำ 4"x8"', '3-4-00000040080', 150, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',5550.0)),
      (o_id, 2, 'ถุงเพาะชำ ดำ 5"x10"', '3-4-00000050100', 90, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',3330.0)),
      (o_id, 3, 'ถุงเพาะชำ ดำ 7"x10"', '3-4-00000070100', 60, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',2220.0)),
      (o_id, 4, 'ถุงเพาะชำ ดำ 7"x14"', '3-4-00000070140', 60, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',2220.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'processing', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ)');

  -- 3) ทิพาพร(กุ้ง) (นนทบุรี) · 3 รายการ · รอเปิดบิล · ยังไม่นัดส่ง
  v_sale := sales[1 + (2 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ท074', '[ทดสอบ] ทิพาพร(กุ้ง)', 'นนทบุรี', v_today - 2,
      null, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'processing', c.id, public.so_name_of(c.id), null, now() - interval '14 minutes', null,
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ถุงเพาะชำ ดำ 8"x16"', '3-4-00000080160', 30, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',1110.0)),
      (o_id, 1, 'ตาข่ายแข็ง(ดำ)90ซม.3มม.', '6-0-00009003300', 6, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',2400.0)),
      (o_id, 2, 'ตาข่ายแข็ง(ดำ)90ซม.5มม.#340', '6-0-00009005300', 2, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',800.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'processing', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ)');

  -- 4) พีพี โกรท อินฟินิตี้ จำกัด (นครนายก) · 6 รายการ · เปิดบิลแล้ว · นัดส่ง +0 วัน
  v_sale := sales[1 + (3 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-พ138', '[ทดสอบ] พีพี โกรท อินฟินิตี้ จำกัด', 'นครนายก', v_today - 0,
      v_today + 0, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'keyed', c.id, public.so_name_of(c.id), 'TEST-IV6912-0002', now() - interval '21 minutes', now() - interval '21 minutes',
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ตาข่าย 80% เงิน 3x100m. ไม่ป้าย', '3-6-11308010030', 4, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',6897.2)),
      (o_id, 1, 'ตาข่าย 50% เงิน 4x100m. ไม่ป้าย', '3-6-11405010030', 2, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',3682.24)),
      (o_id, 2, 'ตาข่าย 80% เงิน 4x100m. ไม่ป้าย', '3-6-11408010030', 2, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',4598.13)),
      (o_id, 3, 'พีอีใส 0.15x4.00x45y.', '4-1-09150400045', 3, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',3728.98)),
      (o_id, 4, 'พีอีใส 0.20x4.00x40y.', '4-1-09200400040', 2, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',3009.35)),
      (o_id, 5, 'กรีนเฮ้าส์ใส 0.10x6.00x50m.(UV7%)', '4-3-0110600507', 2, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',5327.1));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'keyed', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ) · เลขบิล TEST-IV6912-0002');

  -- 5) เด่นใหญ่ โกลเบิล ไลน์ จำกัด (กรุงเทพมหานคร) · 6 รายการ · รอเปิดบิล · รอผลิต
  v_sale := sales[1 + (4 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ด025', '[ทดสอบ] เด่นใหญ่ โกลเบิล ไลน์ จำกัด', 'กรุงเทพมหานคร', v_today - 1,
      null, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'processing', c.id, public.so_name_of(c.id), null, now() - interval '28 minutes', null,
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'พีอีใส (แมวน้ำ)0.08x3.60x40y.', '4-1-14080360040', 50, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',24000.0)),
      (o_id, 1, 'พีอีใส (แมวน้ำ)0.12x3.60x40y.', '4-1-14120360040', 50, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',35500.0)),
      (o_id, 2, 'พีอีใส (แมวน้ำ)0.15x3.60x40y.', '4-1-14150360040', 50, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',49000.0)),
      (o_id, 3, 'พีอีดำ (แมวน้ำ)0.08x3.60x40y.', '4-2-14080360040', 50, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',24000.0)),
      (o_id, 4, 'พีอีดำ (แมวน้ำ)0.12x3.60x40y.', '4-2-14120360040', 40, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',28400.0)),
      (o_id, 5, 'พีอีดำ (แมวน้ำ)0.15x3.60x40y.', '4-2-14150360040', 50, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',49000.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'processing', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ)');
  if has_wait then execute 'update public.sales_orders set wait_mfg = true where id = $1' using o_id; end if;

  -- 6) นทีการเกษตร (บึงกาฬ) · 2 รายการ · เปิดบิลแล้ว · นัดส่ง +1 วัน
  v_sale := sales[1 + (5 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-น056', '[ทดสอบ] นทีการเกษตร', 'บึงกาฬ', v_today - 2,
      v_today + 1, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'keyed', c.id, public.so_name_of(c.id), 'TEST-IV6912-0003', now() - interval '35 minutes', now() - interval '35 minutes',
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ถุงเพาะชำ ดำ 2"x13"', '3-4-00000020130', 600, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',25200.0)),
      (o_id, 1, 'ถุงเพาะชำ ดำ 2.5"x13"', '3-4-00000025130', 150, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',6300.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'keyed', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ) · เลขบิล TEST-IV6912-0003');

  -- 7) ศรีธานี (นครราชสีมา) · 1 รายการ · รอเปิดบิล · รอผลิต
  v_sale := sales[1 + (6 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ศ008', '[ทดสอบ] ศรีธานี', 'นครราชสีมา', v_today - 0,
      null, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'processing', c.id, public.so_name_of(c.id), null, now() - interval '42 minutes', null,
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ท่อดำLD (PN.2.5) 25mm. 200y. ส้ม', '3-2-04025025180', 300, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',198000.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'processing', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ)');
  if has_wait then execute 'update public.sales_orders set wait_mfg = true where id = $1' using o_id; end if;

  -- 8) มหาเฮงเคมีเกษตรภัณฑ์ (สระบุรี) · 1 รายการ · รอเปิดบิล · ยังไม่นัดส่ง
  v_sale := sales[1 + (7 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ม069', '[ทดสอบ] มหาเฮงเคมีเกษตรภัณฑ์', 'สระบุรี', v_today - 1,
      null, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'processing', c.id, public.so_name_of(c.id), null, now() - interval '49 minutes', null,
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ถาดเพาะ105(L)-นกอินทรี', '6-1-00001050000', 300, 'ใบ', jsonb_build_object('test_seed','express-131026','amount_net',3150.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'processing', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ)');

  -- 9) จอมพระพันธุ์ไม้ (สุรินทร์) · 1 รายการ · เปิดบิลแล้ว · นัดส่ง +3 วัน
  v_sale := sales[1 + (8 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-จ083', '[ทดสอบ] จอมพระพันธุ์ไม้', 'สุรินทร์', v_today - 2,
      v_today + 3, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'keyed', c.id, public.so_name_of(c.id), 'TEST-IV6912-0004', now() - interval '56 minutes', now() - interval '56 minutes',
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ถุงเพาะชำ ดำ 4"x8"', '3-4-00000040080', 150, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',5850.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'keyed', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ) · เลขบิล TEST-IV6912-0004');

  -- 10) ปภัสสร ไข่ษรศักดิ์ (ร้อยเอ็ด) · 1 รายการ · รอเปิดบิล · นัดส่ง +4 วัน
  v_sale := sales[1 + (9 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ป062', '[ทดสอบ] ปภัสสร ไข่ษรศักดิ์', 'ร้อยเอ็ด', v_today - 0,
      v_today + 4, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'processing', c.id, public.so_name_of(c.id), null, now() - interval '63 minutes', null,
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ตาข่าย 80% (เขียว) 3x50m. ช้าง', '3-6-01300800501', 1, 'ม้วน', jsonb_build_object('test_seed','express-131026','amount_net',922.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'processing', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ)');

  -- 11) เขาฝ้ายนานาภัณฑ์ (นครศรีธรรมราช) · 1 รายการ · เปิดบิลแล้ว · ยังไม่นัดส่ง
  v_sale := sales[1 + (10 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ข008', '[ทดสอบ] เขาฝ้ายนานาภัณฑ์', 'นครศรีธรรมราช', v_today - 1,
      null, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'keyed', c.id, public.so_name_of(c.id), 'TEST-IV6912-0005', now() - interval '70 minutes', now() - interval '70 minutes',
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'สายยางPVC(สีฟ้า)5หุนx100ม.(5/8)', '5-8-00000581000', 36.5, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',2263.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'keyed', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ) · เลขบิล TEST-IV6912-0005');

  -- 12) ทรงชัยการค้า (กรุงเทพมหานคร) · 1 รายการ · รอเปิดบิล · นัดส่ง +1 วัน
  v_sale := sales[1 + (11 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ท043', '[ทดสอบ] ทรงชัยการค้า', 'กรุงเทพมหานคร', v_today - 2,
      v_today + 1, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'processing', c.id, public.so_name_of(c.id), null, now() - interval '77 minutes', null,
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ถุงเพาะชำ ดำ 2.5"x7" ไม่โลโก้', '3-4-00000025071', 300, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',12000.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'processing', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ)');

  -- 13) ศิริบุญอินเตอร์พลาส จำกัด (นนทบุรี) · 1 รายการ · รอเปิดบิล · นัดส่ง +6 วัน
  v_sale := sales[1 + (12 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-ศ0402', '[ทดสอบ] ศิริบุญอินเตอร์พลาส จำกัด', 'นนทบุรี', v_today - 0,
      v_today + 6, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'processing', c.id, public.so_name_of(c.id), null, now() - interval '84 minutes', null,
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ถุงขยะ ดำ 36"x45" ea', '3-4-00004360450', 300, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',10654.21));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'processing', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ)');

  -- 14) เจ๊ต้อย อุปกรณ์การเกษตร (นนทบุรี) · 1 รายการ · เปิดบิลแล้ว · นัดส่ง +2 วัน
  v_sale := sales[1 + (13 % array_length(sales, 1))];
  insert into public.sales_orders (sale_id, sale_name, shop_id, shop_name, province, order_date, delivery_date, note,
      status, coordinator_id, coordinator_name, express_doc_no, submitted_at, keyed_at, extra)
  select v_sale, public.so_name_of(v_sale), 'TEST-จ092', '[ทดสอบ] เจ๊ต้อย อุปกรณ์การเกษตร', 'นนทบุรี', v_today - 1,
      v_today + 2, 'ข้อมูลทดสอบจาก Express 13/10/69 (ลบได้)',
      'keyed', c.id, public.so_name_of(c.id), 'TEST-IV6912-0006', now() - interval '91 minutes', now() - interval '91 minutes',
      jsonb_build_object('test_seed', 'express-131026', 'entered_by', 'coordinator')
  from (select (select coordinator_id from public.profiles where id = v_sale) as id) c
  returning id into o_id;
  insert into public.sales_order_lines (order_id, sort_order, product_name, express_code, qty, unit, extra) values
      (o_id, 0, 'ถุงเพาะชำ ดำ 6"x12" ไม่โลโก้', '3-4-00000060121', 30, 'กก.', jsonb_build_object('test_seed','express-131026','amount_net',1110.0));
  insert into public.sales_order_events (order_id, from_status, to_status, actor_name, comment)
  values (o_id, null, 'keyed', 'ข้อมูลทดสอบ', 'คีย์ใบ (ข้อมูลทดสอบ) · เลขบิล TEST-IV6912-0006');

  raise notice 'สร้างใบทดสอบ 14 ใบแล้ว';
end $$;

-- ดูผล
select o.order_no, o.shop_name, o.sale_name, o.coordinator_name as ผู้ดูแล, o.status, o.express_doc_no, o.delivery_date,
       (select count(*) from public.sales_order_lines l where l.order_id = o.id) as รายการ
from public.sales_orders o where o.extra->>'test_seed' = 'express-131026' order by o.delivery_date nulls first, o.order_no;
