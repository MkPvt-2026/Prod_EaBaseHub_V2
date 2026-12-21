-- ======================================================
-- 000_schema_migrations.sql
-- ตารางจดว่าฐานข้อมูลนี้รันไฟล์ migration ไหนไปแล้ว (Dev / Main ต่างคนต่างจด)
-- รันไฟล์นี้ก่อนไฟล์อื่นเสมอ · รันซ้ำได้
-- ======================================================

create table if not exists public.schema_migrations (
  version    text primary key,              -- เช่น '001'
  name       text not null,
  applied_at timestamptz not null default now(),
  applied_by text default current_user
);

-- อ่านได้อย่างเดียวจากแอป (ไม่ให้ผู้ใช้แก้)
alter table public.schema_migrations enable row level security;
revoke all on public.schema_migrations from anon, authenticated;

insert into public.schema_migrations (version, name) values ('000', 'schema_migrations')
on conflict (version) do nothing;
