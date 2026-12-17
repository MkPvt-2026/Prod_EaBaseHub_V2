// ======================================================
// apps.js — หน้า "แอปทั้งหมด" (แบบ Odoo)
//
// - แสดงเฉพาะแอปที่ตำแหน่งนั้นเข้าได้ (ตรวจจาก roleConfig.js ชุดเดียวกับระบบสิทธิ์)
// - แอปที่ยังไม่ได้ติดตั้ง (ไม่อยู่ใน PAGE_ACCESS) จะไม่แสดง แม้เป็น Admin
// - ตัวเลขแดงบนไอคอน = แจ้งเตือนที่ยังไม่อ่าน ซึ่งลิงก์ไปหน้าของแอปนั้น
//
// ✏️ เพิ่ม/แก้แอป → แก้ที่ APPS ด้านล่างที่เดียว
//    [ชื่อ, ไอคอน (Material Symbols), สี, กลุ่ม, หน้า, คำค้นเพิ่ม, หน้าอื่นที่นับเป็นแอปนี้, แสดงเฉพาะ role]
//    (แสดงเฉพาะ role = ใช้เมื่อหน้านั้นเปิดได้หลายตำแหน่ง แต่อยากให้เป็นแอปของบางตำแหน่งเท่านั้น)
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

const ROLE_LABEL = {
  admin: "ผู้ดูแลระบบ", adminQc: "QC", manager: "ผู้จัดการ", executive: "ผู้บริหาร",
  sales: "พนักงานขาย", salesCoordinator: "ประสานงานขาย", marketing: "การตลาด", accounting: "บัญชี", user: "ผู้ใช้งาน",
};

const $ap = (id) => document.getElementById(id);
const apEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const apPath = (p) => (typeof normalizePath === "function" ? normalizePath(p) : String(p));

let apMine = [];
let apBadges = {};

// แอปที่ role นี้เห็น: ต้องอยู่ใน PAGE_ACCESS (ติดตั้งแล้ว) และ role เข้าได้
function appsForRole(role) {
  return APPS.filter((a) => {
    const page = a[4];
    if (typeof isRegisteredPage === "function" && !isRegisteredPage(page)) return false;
    if (a[7] && role !== "admin" && !a[7].includes(role)) return false;
    return typeof canAccessPage === "function" ? canAccessPage(role, page) : true;
  });
}

function appHtml(a) {
  const [name, icon, color, , href] = a;
  const c = AP_COLORS[color] || AP_COLORS.slate;
  const n = apBadges[href] || 0;
  return `<a class="ap-app-item" href="${apEsc(href)}" title="${apEsc(name)}">
      <span class="ap-ic" style="--c1:${c[0]};--c2:${c[1]}">
        <span class="material-symbols-outlined">${apEsc(icon)}</span>
        ${n ? `<b class="ap-badge">${n > 99 ? "99+" : n}</b>` : ""}
      </span>
      <span class="ap-name">${apEsc(name)}</span>
    </a>`;
}

function render() {
  const box = $ap("apGroups");
  const kw = ($ap("apSearch").value || "").trim().toLowerCase();
  const list = kw
    ? apMine.filter((a) => (a[0] + " " + (a[5] || "") + " " + AP_GROUPS[a[3]].name).toLowerCase().includes(kw))
    : apMine;

  if (!list.length) {
    box.innerHTML = `<div class="ap-state">${kw ? `ไม่พบแอป "${apEsc(kw)}"` : "ยังไม่มีแอปสำหรับตำแหน่งนี้"}</div>`;
    return;
  }
  box.innerHTML = Object.keys(AP_GROUPS)
    .map((k) => [k, list.filter((a) => a[3] === k)])
    .filter(([, l]) => l.length)
    .map(([k, l]) => `<section class="ap-group" style="--n:${l.length};--m:${Math.max(2, Math.min(l.length, 7))}">
        <h2><i style="background:${AP_GROUPS[k].color}"></i>${apEsc(AP_GROUPS[k].name)} <small>${l.length}</small></h2>
        <div class="ap-icons">${l.map(appHtml).join("")}</div>
      </section>`)
    .join("");
}

// ตัวเลขแดง: นับแจ้งเตือนที่ยังไม่อ่าน แยกตามหน้าที่แจ้งเตือนลิงก์ไป
async function loadBadges(userId) {
  try {
    let res = await supabaseClient.from("notifications").select("link, post_id")
      .eq("user_id", userId).eq("is_read", false).limit(500);
    if (res.error) { // ยังไม่มีคอลัมน์ link (ยังไม่ได้รัน SQL ใบสั่งซื้อ) → นับเฉพาะยอดรวม
      res = await supabaseClient.from("notifications").select("post_id")
        .eq("user_id", userId).eq("is_read", false).limit(500);
      if (res.error) throw res.error;
    }
    const rows = res.data || [];
    const byPage = {};
    rows.forEach((r) => {
      let link = r.link || (r.post_id ? "/pages/reports/report.html" : "");
      if (!link) return;
      try { link = new URL(link, location.origin).pathname; } catch (e) { return; }
      const p = apPath(link);
      byPage[p] = (byPage[p] || 0) + 1;
    });
    apBadges = {};
    apMine.forEach((a) => {
      const pages = [a[4], ...(a[6] || [])].map(apPath);
      const n = pages.reduce((s, p) => s + (byPage[p] || 0), 0);
      if (n) apBadges[a[4]] = n;
    });
    // แอป "แจ้งเตือน" = ยอดรวมที่ยังไม่อ่าน
    apBadges["/pages/components/notifications.html"] = rows.length;
    const dot = $ap("apBellDot");
    if (dot) { dot.hidden = !rows.length; dot.textContent = rows.length > 99 ? "99+" : rows.length; }
    render();
  } catch (e) {
    console.warn("โหลดตัวเลขแจ้งเตือนไม่สำเร็จ:", e.message || e);
  }
}

async function initApps() {
  for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
  try {
    const { session, profile } = typeof eaGetMyProfile === "function"
      ? await eaGetMyProfile()
      : await (async () => {
          const { data: { session } } = await supabaseClient.auth.getSession();
          if (!session) return { session };
          const r = await supabaseClient.from("profiles").select("*").eq("id", session.user.id).single();
          return { session, profile: r.data };
        })();
    if (!session || !profile) return; // auth.js พาไปหน้า login ให้เอง

    const role = typeof normalizeRole === "function" ? normalizeRole(profile.role) : profile.role;
    const home = typeof getDefaultPage === "function" ? getDefaultPage(role) : "/index.html";
    ["apLogo", "apRailHome", "apBack", "apTabHome"].forEach((id) => { const el = $ap(id); if (el) el.href = home; });

    const name = profile.display_name || profile.full_name || profile.name || profile.username || (session.user.email || "").split("@")[0];
    $ap("apWho").textContent = [name, ROLE_LABEL[role] || role].filter(Boolean).join(" · ");

    apMine = appsForRole(role);
    $ap("apCount").textContent = `${apMine.length} แอปที่คุณใช้ได้`;

    const canBell = typeof canAccessPage !== "function" || canAccessPage(role, "/pages/components/notifications.html");
    $ap("apBell").hidden = !canBell;
    $ap("apTabBell").hidden = !canBell;

    render();
    loadBadges(session.user.id);
  } catch (e) {
    console.error("หน้าแอปทั้งหมด:", e);
    $ap("apGroups").innerHTML = `<div class="ap-state">โหลดไม่สำเร็จ <button type="button" onclick="location.reload()">ลองใหม่</button></div>`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  $ap("apSearch").addEventListener("input", render);
  // กด Enter ในช่องค้นหา → เปิดแอปแรกที่เจอ
  $ap("apSearch").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const first = document.querySelector(".ap-app-item");
    if (first) location.href = first.getAttribute("href");
  });
  initApps();
});
