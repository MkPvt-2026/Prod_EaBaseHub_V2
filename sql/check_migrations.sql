-- ======================================================
-- check_migrations.sql — ตรวจว่าฐานข้อมูลนี้ "ยังไม่ได้รัน" migration ไหนบ้าง
-- อ่านอย่างเดียว ไม่สร้าง/ไม่แก้/ไม่ลบอะไรเลย · ใช้ได้ทั้ง Dev และ Main
--
-- วิธีใช้: Supabase (โปรเจกต์ที่ต้องการตรวจ) → SQL Editor → วางทั้งไฟล์ → Run
-- ผลลัพธ์ 1 แถวต่อ 1 ไฟล์ใน sql/migrations/
--   ✅ รันแล้ว            = มีครบทุกอย่างที่ไฟล์นั้นสร้าง
--   ⚠️ รันไม่ครบ/ฉบับเก่า = มีบางส่วน (เช่นเคยรัน sales_orders ฉบับก่อน) → รันไฟล์นั้นซ้ำได้เลย
--   ❌ ยังไม่ได้รัน        = ไม่มีอะไรจากไฟล์นั้นเลย → ต้องรัน
-- คอลัมน์ missing บอกว่าขาดอะไร · คอลัมน์ logged บอกว่าจดไว้ใน schema_migrations หรือยัง
--
-- ตรวจจาก "ของจริงในฐานข้อมูล" (ตาราง คอลัมน์ ฟังก์ชัน สิทธิ์ trigger)
-- จึงใช้ได้แม้ไฟล์ที่เคยรันไปก่อนหน้านี้จะไม่ได้จดไว้
-- ======================================================

with item(ver, mname, kind, sch, tbl, obj, note) as (values
  ('000','schema_migrations','table','public','schema_migrations',null,null),

  ('001','approval_notify_and_shop_images','column','public','notifications','link',null),
  ('001','approval_notify_and_shop_images','policy','public','notifications','approval notify insert',null),
  ('001','approval_notify_and_shop_images','policy','storage','objects','new-shop photo upload',null),
  ('001','approval_notify_and_shop_images','policy','storage','objects','shop-images read',null),

  ('002','sales_orders','column','public','products','express_code',null),
  ('002','sales_orders','column','public','products','unit',null),
  ('002','sales_orders','column','public','product_variants','express_code',null),
  ('002','sales_orders','table','public','sales_orders',null,null),
  ('002','sales_orders','table','public','sales_order_lines',null,null),
  ('002','sales_orders','table','public','sales_order_events',null,null),
  ('002','sales_orders','table','public','sales_order_comments',null,null),
  ('002','sales_orders','column','public','profiles','coordinator_id',null),
  ('002','sales_orders','function','public',null,'so_coord_targets',null),
  ('002','sales_orders','function','public',null,'so_change_status',null),
  ('002','sales_orders','function','public',null,'so_add_comment',null),
  ('002','sales_orders','funcbody','public',null,'so_change_status','so_coord_targets'),
  ('002','sales_orders','funcbody','public',null,'so_add_comment','so_coord_targets'),
  ('002','sales_orders','trigger','public','sales_orders','so_before_write',null),
  ('002','sales_orders','policy','public','sales_orders','so_select',null),
  ('002','sales_orders','policy','public','shops','coord_read',null),
  ('002','sales_orders','role_ok','public','profiles','salesCoordinator',null),

  ('003','claims_multi_item','column','public','claims','claim_group_id',null),
  ('003','claims_multi_item','index','public',null,'claims_claim_group_id_idx',null),

  ('004','shop_details_history','table','public','shop_details_history',null,null),
  ('004','shop_details_history','function','public',null,'shop_details_log_change',null),
  ('004','shop_details_history','trigger','public','shop_details','shop_details_log_change',null),
  ('004','shop_details_history','policy','public','shop_details_history','shop_details_history_read',null),

  ('005','admin_insert_profiles','function','public',null,'ea_is_admin',null),
  ('005','admin_insert_profiles','policy','public','profiles','admin insert profiles',null),

  ('006','sales_suggestions','table','public','sales_suggestions',null,null),
  ('006','sales_suggestions','policy','public','sales_suggestions','suggest insert own',null),
  ('006','sales_suggestions','policy','public','sales_suggestions','suggest read own or admin',null),
  ('006','sales_suggestions','policy','public','sales_suggestions','suggest admin update',null),
  ('006','sales_suggestions','policy','public','reports','admin update reports',null),

  ('007','notifications_read_policies','policy','public','notifications','notifications read own',null),
  ('007','notifications_read_policies','policy','public','notifications','notifications update own',null),
  ('007','notifications_read_policies','publication','public','notifications','supabase_realtime',null),

  ('008','admin_users_nomail','function','public',null,'eau_is_admin',null),
  ('008','admin_users_nomail','function','public',null,'admin_create_user_nomail',null),
  ('008','admin_users_nomail','function','public',null,'admin_set_password',null),

  ('009','marketing_dashboard','index','public',null,'sales_data_report_date_idx',null),
  ('009','marketing_dashboard','function','public',null,'mk_daily',null),
  ('009','marketing_dashboard','function','public',null,'mk_by_sales',null),
  ('009','marketing_dashboard','function','public',null,'mk_by_customer',null),
  ('009','marketing_dashboard','function','public',null,'mk_by_product',null),
  ('009','marketing_dashboard','function','public',null,'mk_customer_months',null),
  ('009','marketing_dashboard','function','public',null,'mk_customer_span',null),

  ('010','factory_waste','table','public','factory_departments',null,null),
  ('010','factory_waste','table','public','factory_machines',null,null),
  ('010','factory_waste','table','public','factory_problems',null,null),
  ('010','factory_waste','table','public','factory_shifts',null,null),
  ('010','factory_waste','table','public','factory_qr_tokens',null,null),
  ('010','factory_waste','table','public','factory_waste_reports',null,null),
  ('010','factory_waste','table','public','factory_waste_items',null,null),
  ('010','factory_waste','column','public','profiles','factory_depts',null),
  ('010','factory_waste','function','public',null,'factory_my_depts',null),
  ('010','factory_waste','function','public',null,'factory_entry_context',null),
  ('010','factory_waste','function','public',null,'factory_submit_waste',null),
  ('010','factory_waste','policy','public','factory_waste_reports','factory_waste_reports_read',null),
  ('010','factory_waste','policy','public','factory_qr_tokens','factory_qr_tokens_read',null),
  ('010','factory_waste','role_ok','public','profiles','factoryStaff',null),
  ('010','factory_waste','role_ok','public','profiles','factorySupervisor',null),

  ('011','factory_access_review','column','public','profiles','factory_apps',null),
  ('011','factory_access_review','column','public','factory_waste_reports','cancel_reason',null),
  ('011','factory_access_review','function','public',null,'factory_my_apps',null),
  ('011','factory_access_review','function','public',null,'factory_has_app',null),
  ('011','factory_access_review','function','public',null,'factory_check_report',null),
  ('011','factory_access_review','function','public',null,'factory_review_save',null),
  ('011','factory_access_review','function','public',null,'factory_review_cancel',null),
  ('011','factory_access_review','function','public',null,'factory_send_accounting',null),
  ('011','factory_access_review','funcbody','public',null,'factory_entry_access','factory_has_app'),
  ('011','factory_access_review','funcbody','public',null,'factory_my_depts','factory_my_apps'),
  ('011','factory_access_review','funcbody','public',null,'factory_entry_context','to_jsonb(p)'),
  ('011','factory_access_review','funcbody','public',null,'factory_my_name','to_jsonb(p)'),
  ('012','accounting_home_scrap','column','public','profiles','acc_apps',null),
  ('012','accounting_home_scrap','column','public','factory_waste_reports','returned_reason',null),
  ('012','accounting_home_scrap','table','public','factory_production',null,null),
  ('012','accounting_home_scrap','function','public',null,'acc_my_apps',null),
  ('012','accounting_home_scrap','function','public',null,'factory_acc_check',null),
  ('012','accounting_home_scrap','function','public',null,'factory_acc_return',null),

  ('013','coord_order_entry','function','public',null,'so_is_coord',null),
  ('013','coord_order_entry','function','public',null,'so_coord_save',null),
  ('013','coord_order_entry','function','public',null,'so_set_bill',null),
  ('013','coord_order_entry','function','public',null,'so_coord_cancel',null),
  ('013','coord_order_entry','function','public',null,'so_shop_info',null),
  ('013','coord_order_entry','index','public','sales_orders','sales_orders_bill_idx',null),

  ('014','coord_ship_claims','column','public','sales_orders','ship_by',null),
  ('014','coord_ship_claims','function','public',null,'so_set_ship',null),
  ('014','coord_ship_claims','function','public',null,'so_coord_claims',null),
  ('014','coord_ship_claims','function','public',null,'so_shop_history',null),
  ('015','coord_own_sales','function','public',null,'so_coord_sees',null),
  ('015','coord_own_sales','function','public',null,'so_ship_board',null),
  ('015','coord_own_sales','trigger','public','sales_orders','so_coord_guard',null),
  ('015','coord_own_sales','funcbody','public',null,'so_coord_claims','so_coord_sees'),
  ('015','coord_own_sales','funcbody','public',null,'so_shop_info','so_coord_sees'),
  ('016','coord_wait_mfg','column','public','sales_orders','wait_mfg',null),
  ('016','coord_wait_mfg','funcbody','public',null,'so_set_ship','p_wait'),
  ('016','coord_wait_mfg','funcbody','public',null,'so_ship_board','wait_mfg'),
  ('017','coord_wait_date','funcbody','public',null,'so_set_ship','ผลิตเสร็จ'),

  ('018','activity_log','table','public','audit_log',null,null),
  ('018','activity_log','table','public','access_log',null,null),
  ('018','activity_log','policy','public','audit_log','audit_log_admin_read',null),
  ('018','activity_log','policy','public','access_log','access_log_admin_read',null),
  ('018','activity_log','trigger','public','profiles','audit_row',null),
  ('018','activity_log','trigger','public','shops','audit_row',null),
  ('018','activity_log','trigger','public','shop_details','audit_row',null),
  ('018','activity_log','trigger','public','products','audit_row',null),
  ('018','activity_log','trigger','public','product_variants','audit_row',null),
  ('018','activity_log','trigger','public','sales_orders','audit_row',null),
  ('018','activity_log','trigger','public','claims','audit_row',null),
  ('018','activity_log','trigger','public','approval_requests','audit_row',null),
  ('018','activity_log','trigger','public','sales_order_lines','audit_order_line',null),
  ('018','activity_log','trigger','public','audit_log','audit_order_finish',null),
  ('018','activity_log','function','public',null,'access_touch',null),
  ('018','activity_log','function','public',null,'access_logout',null),
  ('018','activity_log','funcbody','public',null,'admin_set_password','audit_put'),

  ('019','sales_import_replace','function','public',null,'sd_can_import',null),
  ('019','sales_import_replace','policy','public','sales_data','sales_data_import_delete',null),
  ('019','sales_import_replace','policy','public','sales_data','sales_data_import_update',null),

  ('020','manager_own_sales','column','public','profiles','express_sales_code',null),
  ('020','manager_own_sales','funcbody','public',null,'mk_daily','p_exclude'),

  ('021','sales_own_report','policy','public','sales_data','sales_data_hide_from_sales',null),
  ('021','sales_own_report','function','public',null,'my_sales_report',null),
  ('021','sales_own_report','function','public',null,'sd_sales_codes',null),
  ('021','sales_own_report','trigger','public','profiles','profiles_guard_sales_code',null),

  ('022','sales_own_detail','function','public',null,'my_sales_lines',null),
  ('022','sales_own_detail','funcbody','public',null,'my_sales_report','trim(coalesce(product_name'),

  ('023','sales_import_by_name','function','public',null,'sd_import_by_name',null),
  ('023','sales_import_by_name','index','public',null,'sales_data_line_uq',null),

  ('024','sales_own_rows','function','public',null,'my_sales_rows',null),

  ('025','team_sales_rows','function','public',null,'team_sales_rows',null),

  ('026','trip_questions','table','public','trip_questions',null,null),
  ('026','trip_questions','table','public','trip_question_messages',null,null),
  ('026','trip_questions','table','public','trip_reviews',null,null),
  ('026','trip_questions','function','public',null,'trip_ask',null),
  ('026','trip_questions','function','public',null,'trip_reply',null),
  ('026','trip_questions','function','public',null,'trip_resolve',null),
  ('026','trip_questions','function','public',null,'trip_review',null),
  ('026','trip_questions','policy','public','trip_questions','trip_questions_read',null),

  ('027','product_analysis','function','public',null,'product_analysis',null),

  ('028','shop_analysis','function','public',null,'shop_analysis',null),

  ('029','exec_analysis','function','public',null,'exec_key_customers',null),
  ('029','exec_analysis','function','public',null,'exec_field_cost',null),
  ('029','exec_analysis','function','public',null,'exec_special_price',null),
  ('029','exec_analysis','function','public',null,'exec_factory_waste',null),
  ('030','exec_trends','function','public',null,'exec_trends',null),
  ('031','campaigns','table','public','campaigns',null,null),
  ('031','campaigns','table','public','campaign_shops',null,null),
  ('031','campaigns','function','public',null,'camp_totals',null),
  ('031','campaigns','function','public',null,'camp_products',null),
  ('031','campaigns','function','public',null,'camp_save',null),
  ('031','campaigns','function','public',null,'camp_delete',null),
  ('031','campaigns','function','public',null,'camp_list',null),
  ('031','campaigns','function','public',null,'camp_shops',null),
  ('031','campaigns','function','public',null,'camp_set_shop',null),
  ('031','campaigns','function','public',null,'camp_for_shop',null),

  ('032','profile_guard','trigger','public','profiles','profiles_guard_self',null),
  ('032','profile_guard','function','public',null,'auth_login_email',null),
  ('032','profile_guard','function','public',null,'auth_signup_check',null),
  ('032','profile_guard','function','public',null,'auth_account_state',null),

  ('033','close_anon_profiles','function','public',null,'eau_is_active',null),
  ('033','close_anon_profiles','no_policy','public','profiles','anon_select_profiles',null)
),
checked as (
  select i.*,
    case i.kind
      when 'table' then to_regclass(format('%I.%I', i.sch, i.tbl)) is not null
      when 'index' then to_regclass(format('%I.%I', i.sch, i.obj)) is not null
      when 'column' then exists (select 1 from information_schema.columns c
                                 where c.table_schema = i.sch and c.table_name = i.tbl and c.column_name = i.obj)
      when 'function' then exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                                   where n.nspname = i.sch and p.proname = i.obj)
      when 'funcbody' then exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                                   where n.nspname = i.sch and p.proname = i.obj and p.prosrc like '%' || i.note || '%')
      when 'policy' then exists (select 1 from pg_policies pp
                                 where pp.schemaname = i.sch and pp.tablename = i.tbl and pp.policyname = i.obj)
      when 'no_policy' then not exists (select 1 from pg_policies pp
                                        where pp.schemaname = i.sch and pp.tablename = i.tbl and pp.policyname = i.obj)
      when 'trigger' then exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
                                  join pg_namespace n on n.oid = c.relnamespace
                                  where n.nspname = i.sch and c.relname = i.tbl and t.tgname = i.obj and not t.tgisinternal)
      when 'publication' then exists (select 1 from pg_publication_tables pt
                                      where pt.pubname = i.obj and pt.schemaname = i.sch and pt.tablename = i.tbl)
      when 'role_ok' then not exists (select 1 from pg_constraint k
                                      where k.conrelid = to_regclass('public.profiles') and k.contype = 'c'
                                        and pg_get_constraintdef(k.oid) ilike '%role%'
                                        and pg_get_constraintdef(k.oid) not ilike '%' || i.obj || '%')
    end as ok,
    case i.kind
      when 'table' then 'ตาราง ' || i.tbl
      when 'index' then 'index ' || i.obj
      when 'column' then 'คอลัมน์ ' || i.tbl || '.' || i.obj
      when 'function' then 'ฟังก์ชัน ' || i.obj || '()'
      when 'funcbody' then i.obj || '() ยังเป็นฉบับเก่า'
      when 'policy' then 'สิทธิ์ "' || i.obj || '" บน ' || i.tbl
      when 'no_policy' then 'ยังไม่ได้ปิดสิทธิ์ "' || i.obj || '" บน ' || i.tbl
      when 'trigger' then 'trigger ' || i.obj || ' บน ' || i.tbl
      when 'publication' then 'realtime ของ ' || i.tbl
      when 'role_ok' then 'profiles.role มี check constraint ที่ยังไม่รับ ' || i.obj || ' (ต้องแก้มือ)'
    end as label
  from item i
)
select
  ver as "#",
  ver || '_' || mname || '.sql' as file,
  case when bool_and(ok) then '✅ รันแล้ว'
       when bool_or(ok) then '⚠️ รันไม่ครบ/ฉบับเก่า'
       else '❌ ยังไม่ได้รัน' end as status,
  count(*) filter (where ok) || '/' || count(*) as found,
  coalesce(string_agg(label, ' · ' order by label) filter (where not ok), '') as missing,
  case when to_regclass('public.schema_migrations') is null then 'ยังไม่มีตารางจด'
       when (xpath('/row/c/text()', query_to_xml(
              format('select count(*) as c from public.schema_migrations where version = %L', ver),
              false, true, '')))[1]::text = '1' then 'จดแล้ว'
       else 'ยังไม่จด' end as logged
from checked
group by ver, mname
order by ver;
