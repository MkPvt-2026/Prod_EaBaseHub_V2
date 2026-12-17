-- =====================================================
-- แจ้งเคลมหลายสินค้าในครั้งเดียว (ธ.ค. 2569)
-- เพิ่มคอลัมน์ claim_group_id ในตาราง claims
-- ใช้ผูกสินค้าหลายรายการที่แจ้งพร้อมกัน (ร้านเดียวกัน) ไว้ด้วยกัน
--
-- ปลอดภัยกับข้อมูลเดิม: แค่เพิ่มคอลัมน์ว่าง ไม่แก้/ไม่ลบข้อมูลเดิม
-- รันซ้ำได้ ไม่ error
-- =====================================================

alter table public.claims
  add column if not exists claim_group_id uuid;

create index if not exists claims_claim_group_id_idx
  on public.claims (claim_group_id);

comment on column public.claims.claim_group_id is
  'รหัสกลุ่มการแจ้งเคลม: สินค้าหลายรายการที่แจ้งพร้อมกันจากร้านเดียวกันจะมีค่าเดียวกัน (ข้อมูลเก่าเป็นค่าว่าง)';

-- ให้ระบบ API รู้จักคอลัมน์ใหม่ทันที
notify pgrst, 'reload schema';
