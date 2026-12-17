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

function haAppsForRole(role) {
  if (typeof APPS === "undefined") return [];
  return APPS.filter((a) => {
    const page = a[4];
    if (typeof isRegisteredPage === "function" && !isRegisteredPage(page)) return false;
    if (a[7] && role !== "admin" && !a[7].includes(role)) return false;
    return typeof canAccessPage === "function" ? canAccessPage(role, page) : true;
  });
}

function haIcon(a, big) {
  const [name, icon, color, , href] = a;
  const dark = (typeof AP_COLORS !== "undefined" && (AP_COLORS[color] || AP_COLORS.slate)[1]) || "#475569";
  const soft = HA_SOFT[color] || HA_SOFT.slate;
  const n = haBadges[href] || 0;
  return `<a class="${big ? "ha-big" : "ha-sm"}" href="${haEsc(href)}" title="${haEsc(name)}">
      <span class="ha-ic" style="background:${soft};color:${dark}"><span class="material-symbols-outlined">${haEsc(icon)}</span></span>
      <span class="ha-name">${haEsc(name)}</span>
      ${n ? `<b class="ha-badge">${n > 99 ? "99+" : n}</b>` : ""}
    </a>`;
}

function haRender() {
  const feat = document.getElementById("homeAppsFeat");
  const more = document.getElementById("homeAppsMore");
  if (!feat || !more) return;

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

// ตัวเลขแดงบนไอคอน (เรียกซ้ำได้ — index.js เรียกทุกครั้งที่จำนวนแจ้งเตือนเปลี่ยน)
async function refreshHomeAppBadges() {
  if (!haUserId || !haMine.length) return;
  try {
    let res = await supabaseClient.from("notifications").select("link, post_id")
      .eq("user_id", haUserId).eq("is_read", false).limit(500);
    if (res.error) { // ยังไม่มีคอลัมน์ link → นับเฉพาะยอดรวม
      res = await supabaseClient.from("notifications").select("post_id")
        .eq("user_id", haUserId).eq("is_read", false).limit(500);
      if (res.error) throw res.error;
    }
    const rows = res.data || [];
    const byPage = {};
    rows.forEach((r) => {
      let link = r.link || (r.post_id ? "/pages/reports/report.html" : "");
      if (!link) return;
      try { link = new URL(link, location.origin).pathname; } catch (e) { return; }
      const p = haPath(link);
      byPage[p] = (byPage[p] || 0) + 1;
    });
    haBadges = {};
    haMine.forEach((a) => {
      const n = [a[4], ...(a[6] || [])].map(haPath).reduce((s, p) => s + (byPage[p] || 0), 0);
      if (n) haBadges[a[4]] = n;
    });
    haBadges["/pages/components/notifications.html"] = rows.length;
    haRender();
  } catch (e) {
    console.warn("โหลดตัวเลขบนแอปไม่สำเร็จ:", e.message || e);
  }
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
    haUserId = session.user.id;
    haMine = haAppsForRole(role);

    const want = (HOME_FEATURED[role] || []).map(haPath);
    haFeat = want.map((p) => haMine.find((a) => haPath(a[4]) === p)).filter(Boolean);
    if (!haFeat.length) haFeat = haMine.slice(0, HOME_FEATURED_MAX); // ตำแหน่งอื่น: 4 แอปแรก
    haFeat = haFeat.slice(0, HOME_FEATURED_MAX);

    haRender();
    refreshHomeAppBadges();
  } catch (e) {
    console.error("แอปของฉัน (หน้าแรก):", e);
  }
}

document.addEventListener("DOMContentLoaded", initHomeApps);
