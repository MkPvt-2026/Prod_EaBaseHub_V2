-- ======================================================
-- sql/dev/remove_test_orders_express.sql · 22 ธ.ค. 69
-- ลบใบสั่งขายทดสอบที่สร้างจาก seed_test_orders_express.sql
-- (รายการสินค้า ประวัติ และข้อความในใบ ลบตามไปเอง)
-- ======================================================
delete from public.notifications where link in (
  select '/pages/orders/my-orders.html?id=' || id from public.sales_orders where extra->>'test_seed' = 'express-131026');
delete from public.sales_orders where extra->>'test_seed' = 'express-131026';
