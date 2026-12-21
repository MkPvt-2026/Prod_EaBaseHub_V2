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

// AP_GROUPS / AP_COLORS / APPS ย้ายไปไว้ที่ js/core/appsCatalog.js (ใช้ร่วมกับหน้าแรก)

const ROLE_LABEL = {
  admin: "ผู้ดูแลระบบ", adminQc: "QC", manager: "ผู้จัดการ", executive: "ผู้บริหาร",
  sales: "พนักงานขาย", salesCoordinator: "ประสานงานขาย", marketing: "การตลาด", accounting: "บัญชี", user: "ผู้ใช้งาน",
  factoryStaff: "พนักงานโรงงาน", factorySupervisor: "หัวหน้างานโรงงาน",
};

const $ap = (id) => document.getElementById(id);
const apEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const apPath = (p) => (typeof normalizePath === "function" ? normalizePath(p) : String(p));

let apMine = [];
let apProfile = null; // ใช้ตรวจสิทธิ์รายคนของระบบของเสีย
let apBadges = {};

// แอปที่ role นี้เห็น: ต้องอยู่ใน PAGE_ACCESS (ติดตั้งแล้ว) และ role เข้าได้
function appsForRole(role) {
  return APPS.filter((a) => {
    const page = a[4];
    if (typeof isRegisteredPage === "function" && !isRegisteredPage(page)) return false;
    if (a[7] && role !== "admin" && !a[7].includes(role)) return false;
    if (typeof factoryPageAllowed === "function" && !factoryPageAllowed(apProfile, page)) return false;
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
        ${n ? `<b class="ap-badge" data-ea-key="${apEsc([href, ...(a[6] || [])].map(apPath).join("|"))}">${n > 99 ? "99+" : n}</b>` : ""}
      </span>
      <span class="ap-name">${apEsc(name)}${typeof AP_EN !== "undefined" && AP_EN[href] ? `<small class="ap-en">${apEsc(AP_EN[href])}</small>` : ""}</span>
    </a>`;
}

function render() {
  const box = $ap("apGroups");
  const kw = ($ap("apSearch").value || "").trim().toLowerCase();
  const list = kw
    ? apMine.filter((a) => (a[0] + " " + (a[5] || "") + " " + AP_GROUPS[a[3]].name + " " + ((typeof AP_EN !== "undefined" && AP_EN[a[4]]) || "")).toLowerCase().includes(kw))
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

// ตัวเลขแดง — ใช้ตัวนับกลาง (js/services/ea-badges.js):
//   แจ้งเตือนที่ยังไม่อ่านที่ลิงก์ไปหน้าของแอปนั้น + งานที่รอคุณ · เพิ่มขึ้นแล้วเด้ง · อัปเดตเอง
function loadBadges() {
  if (!window.EaBadges) { setTimeout(loadBadges, 200); return; } // ea-badges.js โหลดทีหลัง
  const apply = () => {
    const next = {};
    apMine.forEach((a) => {
      const n = [a[4], ...(a[6] || [])].reduce((s, p) => s + EaBadges.get(p), 0);
      if (n) next[a[4]] = n;
    });
    const dot = $ap("apBellDot");
    if (dot) EaBadges.paint(dot, EaBadges.get(EaBadges.TOTAL), EaBadges.TOTAL);
    if (JSON.stringify(next) === JSON.stringify(apBadges)) return;
    apBadges = next;
    render();
  };
  EaBadges.onChange(apply);
  apply();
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
    apProfile = profile;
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
    loadBadges();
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
