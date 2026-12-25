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
  factory: { name: "โรงงาน · ของเสีย",   color: "#b45309" },
  msg:   { name: "สื่อสาร",               color: "#db2777" },
  admin: { name: "ตั้งค่าระบบ (Admin)",    color: "#475569" },
};

// ชื่ออังกฤษตัวเล็กใต้ชื่อแอป (หน้า → ชื่อ) · 21 ธ.ค. 69
const AP_EN = {
  "/pages/reports/report.html": "Visit Report", "/pages/forms/formPlan.html": "Trip Plan",
  "/pages/orders/my-orders.html": "Sales Order", "/pages/forms/shopUser.html": "My Shops",
  "/pages/products/product-guide.html": "Product Guide", "/pages/products/campaigns.html": "Campaigns", "/pages/marketing/mk-campaigns.html": "Campaigns", "/pages/orders/coord-campaigns.html": "Campaigns", "/pages/forms/new-shop-sale.html": "New Shop", "/pages/dashboard/salesDashboard.html": "Sales Dashboard",
  "/pages/forms/formClaim.html": "Claim Request", "/pages/Qc-claim/adminQc.html": "Claim Management",
  "/pages/Qc-claim/internal-claims.html": "Internal Claim", "/pages/Qc-claim/external-claims.html": "Customer Claim",
  "/pages/dashboard/QcDashboard.html": "QC Dashboard", "/pages/forms/formHub.html": "Expense Claim",
  "/pages/forms/special-price-sale.html": "Special Price", "/pages/forms/credit-limit-sale.html": "Temporary Credit",
  "/pages/forms/special-price-manager.html": "Price Approval", "/pages/forms/new-shop-manager.html": "Shop Approval",
  "/pages/marketing/marketingHome.html": "Marketing", "/pages/marketing/mk-total.html": "Total Sales", "/pages/reports/reportTracker.html": "Report Tracker",
  "/pages/dashboard/managerDashboard.html": "Team Dashboard", "/pages/components/importData.html": "Import",
  "/pages/marketing/announcements.html": "Announcements", "/pages/executive/executive-Dashboard.html": "Executive Dashboard", "/pages/executive/executive-Analysis.html": "Business Analysis",
  "/pages/executive/executive-Approval.html": "Approvals", "/pages/executive/executiveHome.html": "Visit Reports",
  "/pages/forms/credit-limit-approval.html": "Credit Approval", "/pages/forms/special-price-executive.html": "Special Price",
  "/pages/Accounting/credit-limit-finance.html": "Temporary Credit", "/pages/factory/scrap-review.html": "Scrap Review",
  "/pages/orders/order-queue.html": "Order Queue", "/pages/factory/waste-entry.html": "Scrap Entry",
  "/pages/factory/daily-review.html": "Daily Scrap Check", "/pages/factory/qr-print.html": "QR Codes",
  "/pages/components/notifications.html": "Notifications", "/pages/dashboard/messages-New.html": "Messages",
  "/pages/dashboard/adminDashboard.html": "Admin Dashboard", "/pages/admin/admintor.html": "Users & Roles",
  "/pages/admin/adminSales.html": "Sales Reps", "/pages/admin/adminShops.html": "Shop Assignment",
  "/pages/admin/AddProductSpec.html": "Products", "/pages/admin/Adminannouncements.html": "Manage Announcements",
  "/pages/admin/merge-customers.html": "Merge Customers", "/pages/admin/newShopRequests.html": "New Shop Requests",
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
  ["เยี่ยมร้าน", "edit_document", "green", "sale", "/pages/reports/report.html", "report เขียนรายงาน เข้าร้าน"],
  ["แผนออกทริป", "event_note", "lime", "sale", "/pages/forms/formPlan.html", "plan actual แผน", ["/pages/forms/formActual.html"]],
  ["สถานะใบสั่งขาย", "shopping_cart", "blue", "sale", "/pages/orders/my-orders.html", "order ใบสั่งซื้อ", ["/pages/orders/order-form.html"]],
  ["ร้านค้าของฉัน", "storefront", "teal", "sale", "/pages/forms/shopUser.html", "shop ลูกค้า", ["/pages/forms/shopDetail.html"]],
  ["ขอเปิดร้านใหม่", "add_business", "cyan", "sale", "/pages/forms/new-shop-sale.html", "ร้านใหม่ new shop"],
  ["ยอดขาย", "bar_chart", "indigo", "sale", "/pages/dashboard/salesDashboard.html", "dashboard ยอดขาย"],
  ["ข้อมูลสินค้า", "menu_book", "green", "sale", "/pages/products/product-guide.html", "product guide จุดขาย คุณสมบัติ มาตรฐาน สแลน ท่อ พลาสติก ถุง"],
  ["แคมเปญ", "flag", "green", "sale", "/pages/products/campaigns.html", "campaign โปรโมชั่น สะสมยอด ส่วนลด"],
  // ---------- เคลม ----------
  ["แจ้งเคลม", "report", "red", "svc", "/pages/forms/formClaim.html", "claim เคลม"],
  ["จัดการเคลม", "fact_check", "rose", "svc", "/pages/Qc-claim/adminQc.html", "qc claim เคลม"],
  ["เคลมภายใน", "home_repair_service", "orange", "svc", "/pages/Qc-claim/internal-claims.html", "qc claim เคลม"],
  ["เคลมลูกค้า", "local_shipping", "amber", "svc", "/pages/Qc-claim/external-claims.html", "qc claim เคลม ลูกค้า"],
  ["แดชบอร์ด QC", "monitoring", "red", "svc", "/pages/dashboard/QcDashboard.html", "qc dashboard เคลม"],
  // ---------- ขออนุมัติ / เอกสาร ----------
  ["เบิกค่าใช้จ่าย", "receipt_long", "amber", "doc", "/pages/forms/formHub.html", "เบิก แบบฟอร์ม form"],
  ["ขอราคาพิเศษ", "sell", "orange", "doc", "/pages/forms/special-price-sale.html", "ราคา special price"],
  ["ขอวงเงินเฉพาะบิล", "credit_card", "sky", "doc", "/pages/forms/credit-limit-sale.html", "วงเงิน credit"],
  ["อนุมัติราคาพิเศษ", "price_check", "orange", "doc", "/pages/forms/special-price-manager.html", "ราคา special price", ["/pages/forms/special-price-manager-doc.html"]],
  ["อนุมัติเปิดร้าน", "domain_add", "cyan", "doc", "/pages/forms/new-shop-manager.html", "ร้านใหม่ new shop", ["/pages/forms/new-shop-manager-doc.html"]],
  // ---------- ทีมขาย / การตลาด ----------
  ["ยอดขายรวม", "pie_chart", "indigo", "team", "/pages/marketing/mk-total.html", "total sales ยอดขาย ทุกเซล"],
  ["แคมเปญสะสมยอด", "sell", "blue", "team", "/pages/marketing/mk-campaigns.html", "campaign โปรโมชั่น ส่วนลด ขั้น"],
  ["หน้าหลักการตลาด", "campaign", "violet", "team", "/pages/marketing/marketingHome.html", "marketing การตลาด"],
  ["ติดตามรายงานทีม", "assignment_turned_in", "indigo", "team", "/pages/reports/reportTracker.html", "report tracker รายงาน"],
  ["แดชบอร์ดทีมขาย", "leaderboard", "violet", "team", "/pages/dashboard/managerDashboard.html", "manager dashboard"],
  ["นำเข้าข้อมูล", "upload_file", "slate", "team", "/pages/components/importData.html", "import excel"],
  ["ประกาศ", "celebration", "pink", "team", "/pages/marketing/announcements.html", "ประกาศ announcement"],
  // ---------- ผู้บริหาร ----------
  ["วิเคราะห์ธุรกิจ", "query_stats", "indigo", "exec", "/pages/executive/executive-Analysis.html", "วิเคราะห์ ลูกค้าหลัก ค่าออกตลาด ของเสีย analysis"],
  ["แดชบอร์ดผู้บริหาร", "insights", "teal", "exec", "/pages/executive/executive-Dashboard.html", "dashboard ผู้บริหาร"],
  ["รออนุมัติ", "approval", "green", "exec", "/pages/executive/executive-Approval.html", "อนุมัติ approve", ["/pages/executive/executive-ApprovalDoc.html"]],
  ["รายงานเยี่ยมร้าน", "pin_drop", "indigo", "exec", "/pages/executive/executiveHome.html", "รายงาน report"],
  ["อนุมัติวงเงินเฉพาะบิล", "credit_score", "sky", "exec", "/pages/forms/credit-limit-approval.html", "วงเงิน credit"],
  ["ราคาพิเศษ", "sell", "orange", "exec", "/pages/forms/special-price-executive.html", "special price ราคา", null, ["executive"]],
  // ---------- บัญชี / ประสานงานขาย ----------
  ["ตรวจวงเงินเฉพาะบิล", "credit_score", "sky", "acc", "/pages/Accounting/credit-limit-finance.html", "บัญชี credit วงเงิน ชั่วคราว", ["/pages/Accounting/credit-limit-finance2.html"]],
  ["ตรวจรับของเสีย", "fact_check", "orange", "acc", "/pages/factory/scrap-review.html", "ของเสีย scrap บัญชี ผลิตดี โรงงาน"],
  ["คิวใบสั่งขาย", "inventory", "blue", "coord", "/pages/orders/order-queue.html", "order express สั่งซื้อ"],
  ["แคมเปญสะสมยอด", "sell", "blue", "coord", "/pages/orders/coord-campaigns.html", "campaign โปรโมชั่น ส่วนลด ขั้น"],
  // ---------- โรงงาน · ระบบบันทึกของเสีย ----------
  // (ใครเห็นแอปไหน ตั้งรายคนในหน้าผู้ใช้งาน → roleConfig.js FACTORY_PAGE_APP)
  ["บันทึกของเสีย", "delete", "orange", "factory", "/pages/factory/waste-entry.html", "ของเสีย waste โรงงาน factory qr"],
  ["ตรวจของเสียรายวัน", "fact_check", "teal", "factory", "/pages/factory/daily-review.html", "ของเสีย ตรวจ หัวหน้างาน ส่งบัญชี โรงงาน"],
  ["QR หน้างาน", "qr_code_2", "slate", "factory", "/pages/factory/qr-print.html", "qr พิมพ์ ของเสีย โรงงาน"],
  // ---------- สื่อสาร ----------
  ["แจ้งเตือน", "notifications", "violet", "msg", "/pages/components/notifications.html", "notification"],
  ["ข้อความ", "chat", "pink", "msg", "/pages/dashboard/messages-New.html", "message แชท", ["/pages/admin/messages-New-Admin.html"]],
  // ---------- Admin ----------
  ["ภาพรวมระบบ", "dashboard", "slate", "admin", "/pages/dashboard/adminDashboard.html", "admin"],
  ["ผู้ใช้และสิทธิ์", "manage_accounts", "slate", "admin", "/pages/admin/admintor.html", "user สิทธิ์ ผู้ใช้", ["/pages/admin/adminUserEdit.html"]],
  ["พนักงานขาย", "badge", "indigo", "admin", "/pages/admin/adminSales.html", "sales เซล"],
  ["กำหนดร้านให้เซล", "store", "teal", "admin", "/pages/admin/adminShops.html", "shop ร้าน"],
  ["สินค้า", "inventory_2", "amber", "admin", "/pages/admin/AddProductSpec.html", "product สินค้า"],
  ["จัดการประกาศ", "campaign", "pink", "admin", "/pages/admin/Adminannouncements.html", "ประชาสัมพันธ์ announcement"],
  ["รวมรหัสลูกค้า", "merge", "cyan", "admin", "/pages/admin/merge-customers.html", "merge ลูกค้า"],
  ["คำขอเปิดร้าน", "domain_add", "green", "admin", "/pages/admin/newShopRequests.html", "ร้านใหม่ new shop"],
];
