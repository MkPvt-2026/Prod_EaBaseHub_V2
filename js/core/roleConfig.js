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
// ⚠️ role ต้องตรงกับ profiles.role: admin, adminQc, manager, executive, sales, salesCoordinator, marketing, accounting, user
//    (สะกดต่างกัน เช่น sale / adminqc ระบบปรับให้เอง)
// ⚠️ นี่คือการกันบนหน้าเว็บ — ข้อมูลจริงต้องกันด้วย RLS ของ Supabase ด้วย
// ======================================================

const ROLES_ALL = ["admin", "adminQc", "manager", "executive", "sales", "salesCoordinator", "marketing", "accounting", "user"];

// หน้าแรกของแต่ละ role (ต้องเป็นหน้าที่ role นั้นเข้าได้)
const ROLE_HOME = {
  admin: "/pages/dashboard/adminDashboard.html",
  adminQc: "/pages/dashboard/QcDashboard.html",
  manager: "/pages/marketing/marketingHome.html",
  executive: "/pages/executive/executive-Hub.html",
  sales: "/index.html",
  salesCoordinator: "/pages/orders/coord-home.html",
  marketing: "/pages/marketing/marketingHome.html",
  accounting: "/pages/Accounting/credit-limit-finance.html",
  user: "/index.html",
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
];
const PUBLIC_PREFIX = ["/pages/components/nav-"]; // ชิ้นส่วนเมนูที่ fetch มาใส่หน้า

// หน้า → role ที่เข้าได้ (นอกจาก Admin)
const PAGE_ACCESS = {
  // ---------- หน้า "แอปทั้งหมด" (ทุกตำแหน่ง · แต่ละคนเห็นเฉพาะแอปที่ตัวเองเข้าได้) ----------
  "/pages/apps/apps.html":                      ["adminQc", "manager", "executive", "sales", "marketing", "accounting", "user"], // ประสานงานขายไม่ใช้ (18 ธ.ค. 69)

  // ---------- เซลล์ ----------
  "/index.html":                                ["sales", "manager", "user"],
  "/pages/reports/report.html":                 ["sales", "manager"],
  "/pages/forms/formClaim.html":                ["sales", "manager"],
  "/pages/forms/formHub.html":                  ["sales", "manager"],
  "/pages/forms/formPlan.html":                 ["sales", "manager"],
  "/pages/forms/formActual.html":               ["sales", "manager"],
  "/pages/forms/shopUser.html":                 ["sales", "manager"],
  "/pages/forms/shopDetail.html":               ["sales", "manager"],
  "/pages/components/notifications.html":       ["sales", "manager", "salesCoordinator"],
  "/pages/orders/my-orders.html":               ["sales", "manager"], // ใบสั่งซื้อของเซล
  "/pages/orders/order-form.html":              ["sales", "manager"],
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
  "/pages/orders/coord-lookup.html":            ["salesCoordinator"], // ข้อมูลอ้างอิง (ดูอย่างเดียว): ประวัติการสั่ง · สินค้า · ร้านค้า · ประชาสัมพันธ์

  // ---------- Manager / การตลาด ----------
  "/pages/marketing/marketingHome.html":        ["manager", "executive", "marketing"],
  // หน้าสรุปผลการตลาด (18 ธ.ค. 69) — ภาพรวมการขาย = marketingHome.html
  "/pages/marketing/mk-shops.html":             ["manager", "executive", "marketing"],
  "/pages/marketing/mk-sales.html":             ["manager", "executive", "marketing"],
  "/pages/marketing/mk-products.html":          ["manager", "executive", "marketing"],
  "/pages/marketing/mk-approvals.html":         ["manager", "executive", "marketing"], // งานอนุมัติ (Manager อนุมัติ · ผู้บริหารดูคิวขั้นตัวเอง · การตลาดติดตามคำขอ)
  "/pages/dashboard/managerDashboard.html":     ["manager"],
  "/pages/reports/reportTracker.html":          ["manager", "executive", "marketing"], // ผู้บริหารใช้ร่วมกับ Manager (18 ธ.ค. 69)
  "/pages/dashboard/RfmDashboard.html":         [], // RFM ยกเลิกทั้งระบบ (เหลือ Admin เปิดดูข้อมูลเดิม)
  "/pages/dashboard/salesDashboard.html":       ["sales", "manager", "marketing"],
  "/pages/components/rfmImport.html":           [], // RFM ยกเลิกทั้งระบบ
  "/pages/components/importData.html":          ["manager", "marketing"],
  "/pages/marketing/announcements.html":        ["manager", "marketing"], // ประชาสัมพันธ์ ฝั่งการตลาด (Admin ใช้หน้าของ Admin)
  "/pages/admin/messages-New-Admin.html":       ["manager", "adminQc"],

  // ---------- ผู้บริหาร (อนุมัติขั้นสุดท้ายต่อจาก Manager) ----------
  "/pages/executive/executive-Hub.html":        ["executive"], // หน้าหลัก (ปุ่มเมนูแบบ Form Hub)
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

// ปุ่ม "แอปทั้งหมด" ในเมนูซ้ายของทุกหน้า (js/components/apps-link.js)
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
