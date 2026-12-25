// ======================================================
// roleConfig.js v2 — สิทธิ์การเข้าหน้า "ชุดเดียว" ของทั้งระบบ
// โหลดไฟล์นี้ก่อน auth.js ทุกหน้า
//
// ใช้ 2 ชั้นจากรายการเดียวกันนี้ (auth.js เป็นผู้บังคับใช้):
//   1) ซ่อนเมนู / การ์ด / ลิงก์ ที่ role ไม่มีสิทธิ์ (ทุกหน้า รวมเมนูที่โหลดทีหลัง)
//   2) กันเปิดหน้าตรงจาก URL — ไม่มีสิทธิ์ → พากลับหน้าแรกของ role ตัวเอง
//
// ✏️ เพิ่ม/แก้สิทธิ์ → แก้ที่ PAGE_ACCESS ด้านล่างที่เดียว
//    - Admin เปิดได้ทุกหน้าเสมอ (ไม่ต้องใส่) แต่เมนูของ Admin แสดงเฉพาะงาน Admin (nav-admin.html)
//    - หน้าที่ "ไม่อยู่ในรายการ" และไม่ใช่หน้าสาธารณะ = Admin เท่านั้น (กันหน้าใหม่ที่ลืมกำหนดสิทธิ์)
//
// ⚠️ role ต้องตรงกับ profiles.role: admin, adminQc, manager, executive, sales, salesCoordinator, marketing, accounting, user,
//    factoryStaff (พนักงานโรงงาน), factorySupervisor (หัวหน้างานโรงงาน)
//    (สะกดต่างกัน เช่น sale / adminqc ระบบปรับให้เอง)
// ⚠️ นี่คือการกันบนหน้าเว็บ — ข้อมูลจริงต้องกันด้วย RLS ของ Supabase ด้วย
// ======================================================

const ROLES_ALL = ["admin", "adminQc", "manager", "executive", "sales", "salesCoordinator", "marketing", "accounting", "user", "factoryStaff", "factorySupervisor"];

// ตำแหน่งที่ใช้แอปออฟฟิศ EABaseHub (login-office.html) · แอปเซล EAConnect (login.html) = เซล · พนักงานโรงงาน
window.EA_OFFICE_ROLES = ["admin", "manager", "executive", "marketing", "adminQc", "salesCoordinator", "accounting"];

// ตำแหน่งที่ให้สิทธิ์ระบบของเสียรายคนได้ (ทุกตำแหน่ง ยกเว้นผู้สมัครที่ยังไม่อนุมัติ)
const FACTORY_ROLES = ROLES_ALL.filter((r) => r !== "user");

// หน้าแรกของแต่ละ role (ต้องเป็นหน้าที่ role นั้นเข้าได้)
const ROLE_HOME = {
  admin: "/pages/dashboard/adminDashboard.html",
  adminQc: "/pages/dashboard/QcDashboard.html",
  manager: "/pages/marketing/marketingHome.html",
  executive: "/pages/executive/executive-Hub.html",
  sales: "/index.html",
  salesCoordinator: "/pages/orders/coord-home.html", // 22 ธ.ค. 69: เข้าระบบแล้วเปิดหน้าแรกของประสานงานก่อน
  marketing: "/pages/marketing/marketingHome.html",
  accounting: "/pages/Accounting/acc-home.html", // หน้าแรกฝ่ายบัญชี (21 ธ.ค. 69)
  user: "/index.html",
  factoryStaff: "/pages/factory/waste-entry.html",
  factorySupervisor: "/pages/factory/daily-review.html",
};

// หน้าที่ไม่ต้องล็อกอิน / ไม่ตรวจสิทธิ์
const PUBLIC_PAGES = [
  "/pages/auth/login.html",
  "/pages/auth/login-office.html", // login ฝ่ายสำนักงาน (ประสานงานขาย · บัญชี · แอดมิน)
  "/pages/auth/register.html",
  "/pages/auth/forgotPassword.html",
  "/pages/auth/resetPassword.html",
  "/pages/auth/update-password.html",
  "/pages/auth/pending-approval.html",
  "/UnderDev.html",
  "/commingSoon.html",
  "/pages/factory/waste-entry.html", // บันทึกของเสีย: สแกน QR แผนกแล้วบันทึกได้โดยไม่ล็อกอิน (สิทธิ์จริงตรวจในฟังก์ชัน Supabase)
];
const PUBLIC_PREFIX = ["/pages/components/nav-"]; // ชิ้นส่วนเมนูที่ fetch มาใส่หน้า

// หน้า → role ที่เข้าได้ (นอกจาก Admin)
// ✏️ สวิตช์หน้า "ใบสั่งขาย" ของเซล (เปิดให้ใช้ 25 ธ.ค. 69) — ดูอย่างเดียว: รอผลิต / กำหนดส่งวันไหน
//   true  = เซลเปิดดูได้
//   false = ปิด (เมนูซ่อนเอง · เปิดลิงก์ตรงจะกลับหน้าแรก · หน้าแรกขึ้น "เร็ว ๆ นี้")
//   ไม่เกี่ยวกับการสั่งซื้อ: เซลยังเปิด order-form.html ไม่ได้ ประสานงานขายเป็นคนคีย์ใบ (ปุ่ม "สั่งซื้อ" ในร้านค้าของฉันจึงยังปิด)
const EA_SALES_ORDERS_OPEN = true;

// ✏️ สวิตช์หน้า "ข้อมูลสินค้า" ของเซล (25 ธ.ค. 69) — ร่างหน้าไว้แล้ว ยังไม่เปิดให้เซลใช้
//   false = หน้าแรกเซลขึ้นสีเทา "เร็ว ๆ นี้" กดไม่ได้ · เมนูซ้ายซ่อน · เปิดลิงก์ตรงจะกลับหน้าแรก (Admin เปิดดูได้)
//   true  = เปิดให้เซลใช้
const EA_PRODUCT_GUIDE_OPEN = false;

const PAGE_ACCESS = {
  // ---------- หน้า "แอปทั้งหมด" (ทุกตำแหน่ง · แต่ละคนเห็นเฉพาะแอปที่ตัวเองเข้าได้) ----------
  "/pages/apps/apps.html":                      [], // Admin เท่านั้น (21 ธ.ค. 69) — ทุกฝ่ายใช้แอปรวมบนหน้าแรกของตัวเอง · ปุ่ม "แอปทั้งหมด" ในเมนูข้างจึงซ่อนเองสำหรับ role อื่น

  // ---------- โรงงาน · ระบบบันทึกของเสีย (21 ธ.ค. 69) ----------
  // ทุกตำแหน่งเปิดหน้าได้ แต่ใครใช้แอปไหนได้ ตั้งรายคนในหน้าผู้ใช้งาน (profiles.factory_apps) → ดู FACTORY_PAGE_APP ด้านล่าง
  // หน้าบันทึกเป็นหน้าสาธารณะ (อยู่ใน PUBLIC_PAGES) · ใส่ไว้ที่นี่ด้วยเพื่อให้แสดงในหน้าแอปทั้งหมด
  "/pages/factory/waste-entry.html":            FACTORY_ROLES,
  "/pages/factory/daily-review.html":           FACTORY_ROLES, // ตรวจรายวัน / ส่งบัญชี (หัวหน้างาน)
  "/pages/factory/qr-print.html":               FACTORY_ROLES, // พิมพ์ QR แผนก/เครื่อง
  "/pages/factory/scrap-review.html":           FACTORY_ROLES, // ตรวจรับของเสีย (ฝ่ายบัญชี)
  "/pages/Accounting/acc-home.html":            ["accounting"], // หน้าแรกฝ่ายบัญชี

  // ---------- เซลล์ ----------
  "/index.html":                                ["sales", "manager", "user"],
  "/pages/reports/report.html":                 ["sales", "manager"],
  "/pages/forms/formClaim.html":                ["sales", "manager"],
  "/pages/forms/formHub.html":                  ["sales", "manager"],
  "/pages/forms/formPlan.html":                 ["sales", "manager"],
  "/pages/forms/formActual.html":               ["sales", "manager"],
  "/pages/forms/tripHistory.html":              ["sales", "manager"], // ประวัติ / พิมพ์ย้อนหลัง (ของตัวเอง)
  "/pages/forms/shopUser.html":                 ["sales", "manager"],
  "/pages/forms/shopDetail.html":               ["sales", "manager"],
  "/pages/components/notifications.html":       ["sales", "manager", "salesCoordinator"],
  "/pages/orders/my-orders.html":               EA_SALES_ORDERS_OPEN ? ["sales", "manager"] : ["manager"], // ดูสถานะใบสั่งขาย
  "/pages/orders/order-form.html":              ["manager"], // ใบแบบเดิม · เซลยังไม่เปิด
  "/pages/products/product-guide.html":         EA_PRODUCT_GUIDE_OPEN ? ["sales"] : [], // ข้อมูลสินค้าไว้คุยกับลูกค้า
  "/pages/products/campaigns.html":             ["sales"], // แคมเปญสะสมยอด (เซลดูอย่างเดียว เฉพาะร้านตัวเอง)
  "/pages/dashboard/messages-New.html":         ["sales", "manager", "marketing", "executive", "adminQc", "accounting"],

  // ---------- ราคาพิเศษ (ผู้ขอ → Manager → ผู้บริหาร) ----------
  "/pages/forms/special-price-sale.html":       ["sales", "marketing"],
  "/pages/forms/special-price-manager.html":    ["manager"],
  "/pages/forms/special-price-manager-doc.html": ["manager"], // เอกสารขออนุมัติ (Manager)

  // ---------- เปิดร้านค้าใหม่ (เซลล์ → Manager → ผู้บริหาร · approval_requests.request_type = new_area_shop) ----------
  "/pages/forms/new-shop-sale.html":            ["sales", "manager"],
  "/pages/forms/new-shop-manager.html":         ["manager"],
  "/pages/forms/new-shop-manager-doc.html":     ["manager"],

  // ---------- วงเงินชั่วคราว ----------
  "/pages/forms/credit-limit-sale.html":        ["sales", "manager"], // ผู้ขอ (เซลล์) · บัญชี/ผู้บริหารมีหน้าของตัวเอง
  // หน้าเก่า (ตัวอย่างข้อมูลตายตัว) → ทางผ่านไปหน้าจริงตาม role (js/core/legacy-redirect.js)
  "/pages/forms/credit-limit-detail.html":      ["sales", "manager", "accounting", "executive"],
  "/pages/forms/credit-limit-tracking.html":    ["sales", "manager", "accounting", "executive"],
  "/pages/forms/credit-limit-a4-document.html": ["sales", "manager", "accounting", "executive"],
  "/pages/forms/credit-limit-signature.html":   ["sales", "manager", "accounting", "executive"],
  "/pages/forms/Credit-Limit.html":             ["sales", "manager", "accounting", "executive"],
  "/pages/Accounting/credit-limit-finance2.html": ["accounting"],
  "/pages/forms/special-price-tracking.html":   ["sales", "marketing", "manager", "executive"],
  "/pages/forms/special-price-document.html":   ["sales", "marketing", "manager", "executive"],
  "/pages/forms/special-price-executive.html":  ["sales", "marketing", "manager", "executive"],
  "/pages/forms/Special-Price.html":            ["sales", "marketing", "manager", "executive"],
  "/pages/forms/credit-limit-approval.html":    ["manager", "executive"],
  "/pages/Accounting/credit-limit-finance.html":["accounting"],

  // ---------- ประสานงานขาย (รับใบสั่งซื้อไปคีย์เข้า Express) ----------
  "/pages/orders/coord-home.html":              ["salesCoordinator"],
  "/pages/orders/order-queue.html":             ["salesCoordinator"],
  "/pages/orders/coord-entry.html":             ["salesCoordinator"], // คีย์ใบสั่งขาย (แทนสมุด) · 21 ธ.ค. 69
  "/pages/orders/coord-book.html":              ["salesCoordinator"], // สมุดใบสั่งขาย · ใส่เลขบิล Express
  "/pages/orders/coord-ship.html":              ["salesCoordinator"], // นัดส่ง (วันนัดส่ง + ส่งโดย)
  "/pages/orders/coord-shops.html":             ["salesCoordinator"], // ข้อมูลร้าน (ดูอย่างเดียว)
  "/pages/orders/coord-campaigns.html":         ["salesCoordinator"], // แคมเปญสะสมยอด: เลือกร้านเข้า + ดูขั้น
  "/pages/orders/coord-claims.html":            ["salesCoordinator"], // สินค้าส่งเคลม (ดูอย่างเดียว)
  "/pages/orders/coord-lookup.html":            ["salesCoordinator"], // ข้อมูลอ้างอิง (ดูอย่างเดียว): ประวัติการสั่ง · สินค้า · ร้านค้า · ประชาสัมพันธ์

  // ---------- Manager / การตลาด ----------
  "/pages/marketing/marketingHome.html":        ["manager", "executive", "marketing"],
  // หน้าสรุปผลการตลาด (18 ธ.ค. 69) — ภาพรวมการขาย = marketingHome.html
  "/pages/marketing/mk-shops.html":             ["manager", "executive", "marketing"],
  "/pages/marketing/mk-sales.html":             ["manager", "executive", "marketing"],
  "/pages/marketing/mk-total.html":             ["manager", "marketing"], // ยอดขายรวมทุกเซล (ฐานข้อมูลตรวจสิทธิ์ซ้ำใน team_sales_rows)
  "/pages/marketing/mk-campaigns.html":         ["manager"], // แคมเปญสะสมยอด: สร้าง/แก้แคมเปญ (ฐานข้อมูลตรวจสิทธิ์ซ้ำใน camp_save)
  "/pages/marketing/mk-products.html":          ["manager", "executive", "marketing"],
  "/pages/marketing/mk-approvals.html":         ["manager", "executive", "marketing"], // งานอนุมัติ (Manager อนุมัติ · ผู้บริหารดูคิวขั้นตัวเอง · การตลาดติดตามคำขอ)
  "/pages/dashboard/managerDashboard.html":     ["manager"],
  "/pages/reports/trip-questions.html":         ["sales", "manager", "marketing"], // คำถามจากหัวหน้าเรื่องทริป (เปิดจากกระดิ่ง · เห็นเฉพาะของตัวเอง)
  "/pages/reports/reportTracker.html":          ["manager", "executive", "marketing"], // ผู้บริหารใช้ร่วมกับ Manager (18 ธ.ค. 69)
  "/pages/dashboard/RfmDashboard.html":         [], // RFM ยกเลิกทั้งระบบ (เหลือ Admin เปิดดูข้อมูลเดิม)
  "/pages/dashboard/salesDashboard.html":       ["sales", "manager", "marketing"],
  "/pages/components/rfmImport.html":           [], // RFM ยกเลิกทั้งระบบ
  "/pages/components/importData.html":          ["manager", "marketing"],
  "/pages/marketing/announcements.html":        ["manager", "marketing"], // ประชาสัมพันธ์ ฝั่งการตลาด (Admin ใช้หน้าของ Admin)
  "/pages/admin/messages-New-Admin.html":       ["manager", "adminQc"],

  // ---------- ผู้บริหาร (อนุมัติขั้นสุดท้ายต่อจาก Manager) ----------
  "/pages/executive/executive-Hub.html":        ["executive"], // หน้าหลัก (ปุ่มเมนูแบบ Form Hub)
  "/pages/executive/executive-Analysis.html":   ["executive"], // วิเคราะห์ธุรกิจ (25 ธ.ค. 69)
  "/pages/executive/executive-Dashboard.html":  ["executive"],
  "/pages/executive/executiveHome.html":        ["executive"],
  "/pages/executive/executive-Approval.html":   ["executive"],
  "/pages/executive/executive-ApprovalDoc.html": ["executive"], // เอกสารขออนุมัติ (ดู/อนุมัติ)

  // ---------- QC ----------
  "/pages/dashboard/QcDashboard.html":          ["adminQc", "manager"],
  "/pages/Qc-claim/adminQc.html":               ["adminQc"],
  "/pages/Qc-claim/internal-claims.html":       ["adminQc"],
  "/pages/Qc-claim/external-claims.html":       ["adminQc"],

  // ---------- Admin เท่านั้น (ใส่ไว้ให้เห็นชัด) ----------
  "/pages/dashboard/adminDashboard.html":       [],
  "/pages/admin/admintor.html":                 [],
  "/pages/admin/adminSales.html":               [],
  "/pages/admin/adminShops.html":               [],
  "/pages/admin/adminUserEdit.html":            [],
  "/pages/admin/AddProductSpec.html":           [],
  "/pages/admin/Adminannouncements.html":       [], // ประชาสัมพันธ์ ฝั่ง Admin — ประกาศชุดเดียวกับฝั่งการตลาด แสดงที่การ์ดหน้าแรกเซลล์
  "/pages/admin/merge-customers.html":          [],
  "/pages/admin/activityLog.html":              [], // บันทึกการใช้งาน (ข้อมูลอ่านได้เฉพาะ Admin ที่ฐานข้อมูลด้วย)
  "/pages/admin/newShopRequests.html":          [], // คำขอเปิดร้านที่อนุมัติแล้ว → Admin สร้างร้าน
  // หน้าอื่นที่ไม่อยู่ในรายการ = Admin เท่านั้น
};

// ======================================================
// 🔧 HELPERS
// ======================================================
// รองรับ role ที่สะกดต่างกันใน DB (เช่น sale / adminqc / Admin)
function normalizeRole(role) {
  if (!role) return role;
  const r = String(role).trim().replace(/\s/g, "");
  if (r.toLowerCase() === "sale") return "sales";
  return ROLES_ALL.find((k) => k.toLowerCase() === r.toLowerCase()) || r;
}

// path ให้อยู่รูปเดียวกัน: "/" → "/index", ตัด .html และ / ท้าย (รองรับเว็บที่ตัดนามสกุล .html)
function normalizePath(path) {
  let p = String(path || "/").split("?")[0].split("#")[0];
  try { p = decodeURI(p); } catch (e) { /* ignore */ }
  if (!p.startsWith("/")) p = "/" + p;
  p = p.replace(/\/+$/, "") || "/index";
  if (p === "/index.html" || p === "/") p = "/index";
  return p.replace(/\.html$/i, "");
}
const _ACCESS = Object.fromEntries(Object.entries(PAGE_ACCESS).map(([k, v]) => [normalizePath(k), v]));
const _PUBLIC = new Set(PUBLIC_PAGES.map(normalizePath));

function isPublicPage(path) {
  const p = normalizePath(path);
  return _PUBLIC.has(p) || PUBLIC_PREFIX.some((x) => p.startsWith(normalizePath(x)));
}

/**
 * role นี้เปิดหน้านี้ได้ไหม
 * @param {string} role
 * @param {string} path — pathname หรือ URL ภายในเว็บ
 */
function canAccessPage(role, path) {
  if (isPublicPage(path)) return true;
  role = normalizeRole(role);
  if (role === "admin") return true;               // Admin เปิดได้ทุกหน้า
  const allowed = _ACCESS[normalizePath(path)];
  if (!allowed) return false;                       // ไม่อยู่ในรายการ = Admin เท่านั้น
  return allowed.includes(role);
}

function getDefaultPage(role) {
  return ROLE_HOME[normalizeRole(role)] || "/pages/auth/login.html";
}

// ---------- รองรับโค้ดเดิมที่อ่าน ROLE_CONFIG ----------
const ROLE_CONFIG = Object.fromEntries(ROLES_ALL.map((r) => [r, {
  defaultPage: ROLE_HOME[r],
  allowedPages: r === "admin" ? Object.keys(PAGE_ACCESS) : Object.keys(PAGE_ACCESS).filter((p) => PAGE_ACCESS[p].includes(r)),
}]));
function getRoleConfig(role) { return ROLE_CONFIG[normalizeRole(role)] || null; }

// หน้านี้อยู่ในรายการ PAGE_ACCESS ไหม (หน้า "แอปทั้งหมด" ใช้ซ่อนแอปของระบบที่ยังไม่ได้ติดตั้ง)
function isRegisteredPage(path) {
  return Object.prototype.hasOwnProperty.call(_ACCESS, normalizePath(path));
}

// ======================================================
// 🏭 ระบบบันทึกของเสีย — สิทธิ์รายคน (ตรงกับฟังก์ชัน factory_my_apps ใน sql/migrations/011)
//   profiles.factory_apps ว่าง → ค่าตาม Role: พนักงานโรงงาน = entry · หัวหน้างานโรงงาน = entry, review · Admin = ทุกแอป
// ======================================================
const FACTORY_APPS = [
  { k: "entry",      label: "บันทึกของเสีย",        help: "พนักงานหน้างาน" },
  { k: "review",     label: "ตรวจของเสียรายวัน",     help: "หัวหน้างาน · ส่งบัญชี" },
  { k: "accounting", label: "ตรวจรับของเสีย",        help: "บัญชี · กรอกผลิตดี" },
  { k: "summary",    label: "รายงานของเสีย",         help: "ดูอย่างเดียว" },
  { k: "settings",   label: "ตั้งค่าโรงงาน",          help: "แผนก เครื่อง อาการ QR" },
];
// หน้า → แอปที่ต้องมี (มีอย่างใดอย่างหนึ่งก็เปิดได้)
const FACTORY_PAGE_APP = {
  "/pages/factory/waste-entry.html":  ["entry"],
  "/pages/factory/daily-review.html": ["review"],
  "/pages/factory/qr-print.html":     ["review", "settings"],
  "/pages/factory/scrap-review.html": ["accounting"],
};
const _FACTORY_PAGE = Object.fromEntries(Object.entries(FACTORY_PAGE_APP).map(([k, v]) => [normalizePath(k), v]));

function factoryAppsOf(profile) {
  if (!profile) return [];
  const r = normalizeRole(profile.role);
  if (r === "admin") return FACTORY_APPS.map((a) => a.k);
  if (Array.isArray(profile.factory_apps)) return profile.factory_apps;
  if (r === "factoryStaff") return ["entry"];
  if (r === "factorySupervisor") return ["entry", "review"];
  return [];
}
// 🧾 แอปฝ่ายบัญชี — สิทธิ์รายคน (ตรงกับฟังก์ชัน acc_my_apps ใน sql/migrations/012)
//   profiles.acc_apps ว่าง → ค่าตาม Role: บัญชี = credit · Admin = ทุกแอป
const ACC_APPS = [
  { k: "credit", label: "ตรวจวงเงินเฉพาะบิล", help: "เฉพาะ Role บัญชี" },
];
const ACC_PAGE_APP = {
  "/pages/Accounting/credit-limit-finance.html":  ["credit"],
  "/pages/Accounting/credit-limit-finance2.html": ["credit"],
};
const _ACC_PAGE = Object.fromEntries(Object.entries(ACC_PAGE_APP).map(([k, v]) => [normalizePath(k), v]));

function accAppsOf(profile) {
  if (!profile) return [];
  const r = normalizeRole(profile.role);
  if (r === "admin") return ACC_APPS.map((a) => a.k);
  if (Array.isArray(profile.acc_apps)) return profile.acc_apps;
  if (r === "accounting") return ["credit"];
  return [];
}

// หน้านี้ผู้ใช้คนนี้ใช้ได้ไหม ตามสิทธิ์รายคน (ระบบของเสีย + แอปบัญชี) · หน้าอื่น → true
function factoryPageAllowed(profile, path) {
  const p = normalizePath(path);
  const needF = _FACTORY_PAGE[p];
  if (needF && !needF.some((k) => factoryAppsOf(profile).includes(k))) return false;
  const needA = _ACC_PAGE[p];
  if (needA && !needA.some((k) => accAppsOf(profile).includes(k))) return false;
  return true;
}

// ปุ่ม "แอปทั้งหมด" ในเมนูซ้ายของทุกหน้า (js/components/apps-link.js) · ตอนนี้เห็นเฉพาะ Admin (auth.js ซ่อนลิงก์ที่ไม่มีสิทธิ์)
(function loadAppsLink() {
  if (typeof document === "undefined" || window.__eaAppsLink) return;
  window.__eaAppsLink = true;
  const s = document.createElement("script");
  s.src = "/js/components/apps-link.js";
  s.defer = true;
  (document.head || document.documentElement).appendChild(s);
})();

// ตัวเลขแจ้งเตือน (badge) ชุดเดียวของทุกหน้า (js/services/ea-badges.js)
(function loadBadges() {
  if (typeof document === "undefined" || window.__eaBadgesJs) return;
  window.__eaBadgesJs = true;
  const s = document.createElement("script");
  s.src = "/js/services/ea-badges.js";
  s.defer = true;
  (document.head || document.documentElement).appendChild(s);
})();

console.log("✅ roleConfig.js v2 loaded");
