
// ======================================================
// appsCatalog.js — รายการแอปทั้งหมดของระบบ (ใช้ร่วมกัน)
//   - หน้า "แอปทั้งหมด"  (js/pages/apps/apps.js)
//   - หน้าแรก           (js/pages/home/home-apps.js)
//
// ✏️ เพิ่ม/แก้แอป → แก้ที่ APPS ด้านล่างที่เดียว
//    [ชื่อ, ไอคอน (Material Symbols), สี, กลุ่ม, หน้า, คำค้นเพิ่ม, หน้าอื่นที่นับเป็นแอปนี้, แสดงเฉพาะ role]
// ======================================================

const AP_GROUPS = {
  sale:  { name: "งานขาย",               color: "#16a34a" },
  svc:   { name: "เคลมสินค้า",            color: "#dc2626" },
  doc:   { name: "ขออนุมัติ / เอกสาร",     color: "#d97706" },
  team:  { name: "ทีมขาย / การตลาด",      color: "#7c3aed" },
  exec:  { name: "ผู้บริหาร",              color: "#0f766e" },
  acc:   { name: "บัญชี",                 color: "#0369a1" },
  coord: { name: "ประสานงานขาย",          color: "#2563eb" },
  msg:   { name: "สื่อสาร",               color: "#db2777" },
  admin: { name: "ตั้งค่าระบบ (Admin)",    color: "#475569" },
};

const AP_COLORS = {
  green: ["#22c55e", "#15803d"], lime: ["#a3e635", "#4d7c0f"], blue: ["#3b82f6", "#1d4ed8"],
  teal: ["#2dd4bf", "#0f766e"], cyan: ["#22d3ee", "#0891b2"], indigo: ["#818cf8", "#4338ca"],
  red: ["#f87171", "#dc2626"], rose: ["#fb7185", "#e11d48"], orange: ["#fb923c", "#ea580c"],
  amber: ["#fbbf24", "#d97706"], sky: ["#38bdf8", "#0369a1"], violet: ["#a78bfa", "#6d28d9"],
  pink: ["#f472b6", "#db2777"], slate: ["#94a3b8", "#475569"],
};

const APPS = [
  // ---------- งานขาย ----------
  ["รายงานเยี่ยมร้าน", "edit_document", "green", "sale", "/pages/reports/report.html", "report เขียนรายงาน เข้าร้าน"],
  ["แผนงาน / ผลงาน", "event_note", "lime", "sale", "/pages/forms/formPlan.html", "plan actual แผน", ["/pages/forms/formActual.html"]],
  ["สั่งซื้อสินค้า", "shopping_cart", "blue", "sale", "/pages/orders/my-orders.html", "order ใบสั่งซื้อ", ["/pages/orders/order-form.html"]],
  ["ร้านค้าของฉัน", "storefront", "teal", "sale", "/pages/forms/shopUser.html", "shop ลูกค้า", ["/pages/forms/shopDetail.html"]],
  ["ขอเปิดร้านใหม่", "add_business", "cyan", "sale", "/pages/forms/new-shop-sale.html", "ร้านใหม่ new shop"],
  ["ยอดขายของฉัน", "bar_chart", "indigo", "sale", "/pages/dashboard/salesDashboard.html", "dashboard ยอดขาย"],
  // ---------- เคลม ----------
  ["แจ้งเคลมสินค้า", "report", "red", "svc", "/pages/forms/formClaim.html", "claim เคลม"],
  ["จัดการเคลม QC", "fact_check", "rose", "svc", "/pages/Qc-claim/adminQc.html", "qc claim เคลม"],
  ["เคลมภายใน", "home_repair_service", "orange", "svc", "/pages/Qc-claim/internal-claims.html", "qc claim เคลม"],
  ["เคลมภายนอก", "local_shipping", "amber", "svc", "/pages/Qc-claim/external-claims.html", "qc claim เคลม ลูกค้า"],
  ["ภาพรวม QC", "monitoring", "red", "svc", "/pages/dashboard/QcDashboard.html", "qc dashboard เคลม"],
  // ---------- ขออนุมัติ / เอกสาร ----------
  ["เบิกเงิน / ฟอร์ม", "receipt_long", "amber", "doc", "/pages/forms/formHub.html", "เบิก แบบฟอร์ม form"],
  ["ขอราคาพิเศษ", "sell", "orange", "doc", "/pages/forms/special-price-sale.html", "ราคา special price"],
  ["ขอวงเงินชั่วคราว", "credit_card", "sky", "doc", "/pages/forms/credit-limit-sale.html", "วงเงิน credit"],
  ["อนุมัติราคาพิเศษ", "price_check", "orange", "doc", "/pages/forms/special-price-manager.html", "ราคา special price", ["/pages/forms/special-price-manager-doc.html"]],
  ["อนุมัติเปิดร้าน", "domain_add", "cyan", "doc", "/pages/forms/new-shop-manager.html", "ร้านใหม่ new shop", ["/pages/forms/new-shop-manager-doc.html"]],
  // ---------- ทีมขาย / การตลาด ----------
  ["หน้าหลักการตลาด", "campaign", "violet", "team", "/pages/marketing/marketingHome.html", "marketing การตลาด"],
  ["ติดตามรายงานทีม", "assignment_turned_in", "indigo", "team", "/pages/reports/reportTracker.html", "report tracker รายงาน"],
  ["ภาพรวมผู้จัดการ", "leaderboard", "violet", "team", "/pages/dashboard/managerDashboard.html", "manager dashboard"],
  ["นำเข้าข้อมูล", "upload_file", "slate", "team", "/pages/components/importData.html", "import excel"],
  ["ประชาสัมพันธ์", "celebration", "pink", "team", "/pages/marketing/announcements.html", "ประกาศ announcement"],
  // ---------- ผู้บริหาร ----------
  ["ภาพรวมบริษัท", "insights", "teal", "exec", "/pages/executive/executive-Dashboard.html", "dashboard ผู้บริหาร"],
  ["อนุมัติงาน", "approval", "green", "exec", "/pages/executive/executive-Approval.html", "อนุมัติ approve", ["/pages/executive/executive-ApprovalDoc.html"]],
  ["รายงานเข้าร้านค้า", "pin_drop", "indigo", "exec", "/pages/executive/executiveHome.html", "รายงาน report"],
  ["อนุมัติวงเงิน", "credit_score", "sky", "exec", "/pages/forms/credit-limit-approval.html", "วงเงิน credit"],
  ["ราคาพิเศษ", "sell", "orange", "exec", "/pages/forms/special-price-executive.html", "special price ราคา", null, ["executive"]],
  // ---------- บัญชี / ประสานงานขาย ----------
  ["วงเงินลูกค้า", "account_balance", "sky", "acc", "/pages/Accounting/credit-limit-finance.html", "บัญชี credit วงเงิน", ["/pages/Accounting/credit-limit-finance2.html"]],
  ["คิวใบสั่งซื้อ", "inventory", "blue", "coord", "/pages/orders/order-queue.html", "order express สั่งซื้อ"],
  // ---------- สื่อสาร ----------
  ["แจ้งเตือน", "notifications", "violet", "msg", "/pages/components/notifications.html", "notification"],
  ["ข้อความ", "chat", "pink", "msg", "/pages/dashboard/messages-New.html", "message แชท", ["/pages/admin/messages-New-Admin.html"]],
  // ---------- Admin ----------
  ["ภาพรวมระบบ", "dashboard", "slate", "admin", "/pages/dashboard/adminDashboard.html", "admin"],
  ["ผู้ใช้งานและสิทธิ์", "manage_accounts", "slate", "admin", "/pages/admin/admintor.html", "user สิทธิ์ ผู้ใช้", ["/pages/admin/adminUserEdit.html"]],
  ["จัดการเซลล์", "badge", "indigo", "admin", "/pages/admin/adminSales.html", "sales เซล"],
  ["สิทธิ์ร้านค้า", "store", "teal", "admin", "/pages/admin/adminShops.html", "shop ร้าน"],
  ["ข้อมูลสินค้า", "inventory_2", "amber", "admin", "/pages/admin/AddProductSpec.html", "product สินค้า"],
  ["ประกาศ (Admin)", "campaign", "pink", "admin", "/pages/admin/Adminannouncements.html", "ประชาสัมพันธ์ announcement"],
  ["รวมรหัสลูกค้า", "merge", "cyan", "admin", "/pages/admin/merge-customers.html", "merge ลูกค้า"],
  ["คำขอเปิดร้าน", "domain_add", "green", "admin", "/pages/admin/newShopRequests.html", "ร้านใหม่ new shop"],
];
