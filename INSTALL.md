# วิธีติดตั้ง: หน้าคำขอของเซล เมนูซ้ายสีเขียว (รอบ 21 · 23 ธ.ค. 2569)

ลงหลังชุดร้านค้าของฉัน (รอบ 20) · ไม่ต้องรัน SQL

## วางไฟล์ทับในโปรเจกต์ตามโฟลเดอร์เดิม
| ไฟล์ | สถานะ |
|---|---|
| `pages/forms/new-shop-sale.html` | แก้ |
| `pages/forms/special-price-sale.html` | แก้ |
| `pages/forms/credit-limit-sale.html` | แก้ |
| `css/pages/forms/request-sales.css` | ใหม่ (หน้าตาเฉพาะเซล) |
| `js/pages/forms/special-price-common.js` | แก้ (กระดิ่งแจ้งเตือน · ช่องเซ็นชื่อ) |
| `js/pages/forms/special-price-sale.js` | แก้ (กด "ทำซ้ำ" แล้วเลื่อนขึ้นบนสุด) |
| `js/components/sales-rail.js` | เหมือนรอบ 17–20 ทับได้ |
| `css/components/sales-rail.css` | เหมือนรอบ 17–20 ทับได้ |
| `CHANGELOG-FIXES.md` | เพิ่มรอบ 21 |

## ลองหลังติดตั้ง
1. กด Ctrl+Shift+R
2. เข้าด้วยบัญชีเซล เปิดทั้ง 3 หน้าจากเมนูเขียว ลองเซ็นชื่อ บันทึกร่าง และกด "ตรวจ & ส่งคำขอ"
3. เข้าด้วยบัญชีผู้จัดการ → หน้าตาเดิม
