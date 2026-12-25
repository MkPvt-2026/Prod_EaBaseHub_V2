// ======================================================
// home-apps.js — "แอปของฉัน" บนหน้าแรก (แบบ Odoo สีอ่อน)
//
// - แถวบน: แอปที่ใช้บ่อยของตำแหน่งนั้น (HOME_FEATURED) ไอคอนใหญ่
// - ด้านล่าง: แอปที่เหลือ แยกตามกลุ่ม ไอคอนเล็ก
// - เห็นเฉพาะแอปที่ตำแหน่งนั้นเข้าได้ (ใช้ APPS จาก js/core/appsCatalog.js + roleConfig.js)
// - ตัวเลขแดง = แจ้งเตือนที่ยังไม่อ่านที่ลิงก์ไปหน้าของแอปนั้น
// ======================================================

// ✏️ แอปใช้บ่อย (แถวบน) ของแต่ละตำแหน่ง — ใส่ "หน้า" ของแอป เรียงตามลำดับที่อยากให้เห็น (แนะนำ 4 แอป)
const HOME_FEATURED = {
  sales: [
    "/pages/reports/report.html",
    "/pages/orders/my-orders.html",
    "/pages/forms/formClaim.html",
    "/pages/forms/formHub.html",
  ],
};
const HOME_FEATURED_MAX = 4;

// ✏️ หน้าแรกของเซล: จัดตายตัว 2 แถว แถวละ 4 (แอปที่ไม่อยู่ในนี้ ไม่แสดงบนหน้าแรก)
//   label = ชื่อที่แสดงบนหน้าแรก (ถ้าไม่ใส่ ใช้ชื่อใน appsCatalog.js)
//   soon  = true → แสดงเป็นสีเทา "เร็ว ๆ นี้" กดไม่ได้
const SALES_HOME = {
  top: [
    { page: "/pages/reports/report.html", label: "รายงาน" },
    { page: "/pages/forms/formClaim.html" },
    { page: "/pages/forms/formHub.html" }, // แผนออกทริปอยู่ในเบิกค่าใช้จ่าย
    { page: "/pages/dashboard/salesDashboard.html" },
  ],
  bottom: [
    { page: "/pages/forms/shopUser.html" },
    { page: "/pages/forms/new-shop-sale.html" },
    { page: "/pages/forms/special-price-sale.html" },
    { page: "/pages/forms/credit-limit-sale.html" },
    { page: "/pages/products/product-guide.html", soon: typeof EA_PRODUCT_GUIDE_OPEN !== "undefined" && !EA_PRODUCT_GUIDE_OPEN }, // ข้อมูลสินค้า: เปิด/ปิดที่ EA_PRODUCT_GUIDE_OPEN (roleConfig.js)
    { page: "/pages/orders/my-orders.html", soon: typeof EA_SALES_ORDERS_OPEN !== "undefined" && !EA_SALES_ORDERS_OPEN }, // ใบสั่งขาย: เปิด/ปิดที่ EA_SALES_ORDERS_OPEN (roleConfig.js)
  ],
};
let haSalesLayout = null; // { top:[{app,label,soon}], bottom:[...] } เมื่อเป็นเซล

// สีอ่อน (พื้น) คู่กับสีเข้ม (ไอคอน) ตามสีของแอปใน appsCatalog.js
const HA_SOFT = {
  green: "#dcfce7", lime: "#ecfccb", blue: "#dbeafe", teal: "#ccfbf1", cyan: "#cffafe", indigo: "#e0e7ff",
  red: "#fee2e2", rose: "#ffe4e6", orange: "#ffedd5", amber: "#fef3c7", sky: "#e0f2fe", violet: "#ede9fe",
  pink: "#fce7f3", slate: "#f1f5f9",
};

const haEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const haPath = (p) => (typeof normalizePath === "function" ? normalizePath(p) : String(p));

let haMine = [];
let haFeat = [];
let haBadges = {};
let haUserId = null;
let haProfile = null; // ใช้ตรวจสิทธิ์รายคนของระบบของเสีย

function haAppsForRole(role) {
  if (typeof APPS === "undefined") return [];
  return APPS.filter((a) => {
    const page = a[4];
    if (typeof isRegisteredPage === "function" && !isRegisteredPage(page)) return false;
    if (a[7] && role !== "admin" && !a[7].includes(role)) return false;
    if (typeof factoryPageAllowed === "function" && !factoryPageAllowed(haProfile, page)) return false;
    return typeof canAccessPage === "function" ? canAccessPage(role, page) : true;
  });
}

function haIcon(a, big, opt = {}) {
  const [catName, icon, color, , href] = a;
  const name = opt.label || catName;
  if (opt.soon) {
    return `<div class="${big ? "ha-big" : "ha-sm"} ha-soon" aria-disabled="true" title="${haEsc(name)} (เร็ว ๆ นี้)">
      <span class="ha-ic"><span class="material-symbols-outlined">${haEsc(icon)}</span></span>
      <span class="ha-name">${haEsc(name)}</span>
      <span class="ha-soon-tag">เร็ว ๆ นี้</span>
    </div>`;
  }
  const dark = (typeof AP_COLORS !== "undefined" && (AP_COLORS[color] || AP_COLORS.slate)[1]) || "#475569";
  const soft = HA_SOFT[color] || HA_SOFT.slate;
  const n = haBadges[href] || 0;
  return `<a class="${big ? "ha-big" : "ha-sm"}" href="${haEsc(href)}" title="${haEsc(name)}">
      <span class="ha-ic" style="background:${soft};color:${dark}"><span class="material-symbols-outlined">${haEsc(icon)}</span></span>
      <span class="ha-name">${haEsc(name)}</span>
      ${n ? `<b class="ha-badge" data-ea-key="${haEsc([href, ...(a[6] || [])].map(haPath).join("|"))}">${n > 99 ? "99+" : n}</b>` : ""}
    </a>`;
}

function haRender() {
  const feat = document.getElementById("homeAppsFeat");
  const more = document.getElementById("homeAppsMore");
  if (!feat || !more) return;

  if (haSalesLayout) {
    const row = (l, big) => l.map((x) => haIcon(x.app, big, x)).join("");
    feat.innerHTML = row(haSalesLayout.top, true);
    feat.style.setProperty("--n", haSalesLayout.top.length || 1);
    more.innerHTML = haSalesLayout.bottom.length
      ? `<div class="ha-row4" style="--n:${haSalesLayout.bottom.length}">${row(haSalesLayout.bottom, false)}</div>`
      : "";
    more.hidden = !haSalesLayout.bottom.length;
    more.classList.add("is-sales");
    return;
  }

  feat.innerHTML = haFeat.map((a) => haIcon(a, true)).join("");
  feat.style.setProperty("--n", haFeat.length || 1);

  const rest = haMine.filter((a) => !haFeat.includes(a));
  const groups = typeof AP_GROUPS !== "undefined" ? AP_GROUPS : {};
  const html = Object.keys(groups)
    .map((k) => [k, rest.filter((a) => a[3] === k)])
    .filter(([, l]) => l.length)
    .map(([k, l]) => `<div class="ha-grp" style="--n:${l.length}">
        <div class="ha-gt"><i style="background:${groups[k].color}"></i>${haEsc(groups[k].name)}</div>
        <div class="ha-row">${l.map((a) => haIcon(a, false)).join("")}</div>
      </div>`)
    .join("");
  more.innerHTML = html;
  more.hidden = !html;
}

// ตัวเลขแดงบนไอคอน — ใช้ตัวนับกลาง (js/services/ea-badges.js):
//   แจ้งเตือนที่ยังไม่อ่านที่ลิงก์ไปหน้าของแอปนั้น + งานที่รอคุณ · เพิ่มขึ้นแล้วเด้ง · อัปเดตเอง
function haCount(a) {
  if (!window.EaBadges) return 0;
  const pages = [a[4], ...(a[6] || [])];
  return pages.reduce((s, p) => s + EaBadges.get(p), 0);
}
function refreshHomeAppBadges() {
  if (!haMine.length || !window.EaBadges) return;
  const next = {};
  haMine.forEach((a) => { const n = haCount(a); if (n) next[a[4]] = n; });
  if (JSON.stringify(next) === JSON.stringify(haBadges)) return;
  haBadges = next;
  haRender();
}
function haHookBadges() {
  if (window.EaBadges) { EaBadges.onChange(refreshHomeAppBadges); refreshHomeAppBadges(); return; }
  setTimeout(haHookBadges, 200); // ea-badges.js โหลดทีหลัง
}

async function initHomeApps() {
  for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
  try {
    const { session, profile } = typeof eaGetMyProfile === "function"
      ? await eaGetMyProfile()
      : await (async () => {
          const { data: { session } } = await supabaseClient.auth.getSession();
          if (!session) return { session };
          const r = await supabaseClient.from("profiles").select("role").eq("id", session.user.id).single();
          return { session, profile: r.data };
        })();
    if (!session || !profile) return;

    const role = typeof normalizeRole === "function" ? normalizeRole(profile.role) : profile.role;
    haProfile = profile;
    haUserId = session.user.id;
    haMine = haAppsForRole(role);

    if (role === "sales") {
      const pick = (l) => l
        .map((x) => ({ ...x, app: (x.soon ? APPS : haMine).find((a) => haPath(a[4]) === haPath(x.page)) }))
        .filter((x) => x.app);
      haSalesLayout = { top: pick(SALES_HOME.top), bottom: pick(SALES_HOME.bottom) };
      haMine = [...haSalesLayout.top, ...haSalesLayout.bottom].filter((x) => !x.soon).map((x) => x.app);
      haRender();
      haHookBadges();
      return;
    }

    const want = (HOME_FEATURED[role] || []).map(haPath);
    haFeat = want.map((p) => haMine.find((a) => haPath(a[4]) === p)).filter(Boolean);
    if (!haFeat.length) haFeat = haMine.slice(0, HOME_FEATURED_MAX); // ตำแหน่งอื่น: 4 แอปแรก
    haFeat = haFeat.slice(0, HOME_FEATURED_MAX);

    haRender();
    haHookBadges();
  } catch (e) {
    console.error("แอปของฉัน (หน้าแรก):", e);
  }
}

document.addEventListener("DOMContentLoaded", initHomeApps);
