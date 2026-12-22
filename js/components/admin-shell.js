/* ==========================================================
   admin-shell.js — เมนูซ้ายชุดเดียวของทุกหน้า Admin
   ใช้คู่กับ /css/pages/admin/admin-shell.css

   วิธีใช้: ใส่ <script src="/js/components/admin-shell.js"></script> ท้ายหน้า
            (หลัง supabaseClient.js) แล้ว body จะได้ class "as-body"
   - โน้ตบุ๊ก (≥1200): แสดงชื่อเต็ม กดย่อได้ (จำค่าไว้ในเครื่อง)
   - แท็บเล็ต (<1200): เปิดมาย่อเหลือไอคอน กดขยายแล้วลอยทับ แตะนอกเมนูเพื่อปิด
   - ตัวเลขผู้สมัครรออนุมัติ / คำขอเปิดร้านรอสร้าง / ตัวเลือกที่เซลเสนอ (นับโดย js/services/ea-badges.js)
   ========================================================== */
(function () {
  "use strict";

  const MENU = [
    { href: "/pages/dashboard/adminDashboard.html", icon: "space_dashboard", label: "หน้าหลัก" },
    { group: "ผู้ใช้" },
    { href: "/pages/admin/admintor.html", icon: "manage_accounts", label: "ผู้ใช้งาน", badge: "pendingUsers", also: ["/pages/admin/adminUserEdit.html"] },
    { href: "/pages/admin/adminSales.html", icon: "badge", label: "ทีม Sales" },
    { href: "/pages/admin/messages-New-Admin.html", icon: "notifications", label: "ข้อความแจ้งเตือน" },
    { href: "/pages/admin/activityLog.html", icon: "history", label: "บันทึกการใช้งาน" },
    { group: "ข้อมูล" },
    { href: "/pages/admin/adminShops.html", icon: "storefront", label: "ร้านค้า" },
    { href: "/pages/admin/newShopRequests.html", icon: "add_business", label: "คำขอเปิดร้าน", badge: "newShopTodo" },
    { href: "/pages/admin/AddProductSpec.html", icon: "inventory_2", label: "สินค้า" },
    { href: "/pages/admin/salesSuggestions.html", icon: "edit_note", label: "ตัวเลือกที่เซลเสนอ", badge: "pendingSuggest" },
    { href: "/pages/admin/merge-customers.html", icon: "merge", label: "รวมรหัสลูกค้า" },
    { href: "/pages/admin/Adminannouncements.html", icon: "campaign", label: "ประชาสัมพันธ์" },
  ];
  const KEY = "eaAdminSideMini";
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isWide = () => window.matchMedia("(min-width: 1200px)").matches;

  // หน้าที่ยังไม่โหลดฟอนต์ไอคอน / Kanit → โหลดให้
  function ensureFonts() {
    const has = (k) => [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => (l.href || "").includes(k));
    const add = (href) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.appendChild(l); };
    if (!has("Material+Symbols")) add("https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200");
    if (!has("family=Kanit")) add("https://fonts.googleapis.com/css2?family=Kanit:wght@300;400;500;600&display=swap");
  }

  function build() {
    if (document.getElementById("asSide")) return;
    ensureFonts();
    const path = location.pathname.replace(/\/+$/, "");
    const body = document.body;
    body.classList.add("as-body");

    const items = MENU.map((m) => {
      if (m.group) return `<div class="as-gh">${esc(m.group)}</div>`;
      const on = path === m.href || (m.also || []).includes(path);
      return `<a class="as-item${on ? " is-on" : ""}" href="${m.href}" title="${esc(m.label)}"${on ? ' aria-current="page"' : ""}>
        <span class="material-symbols-outlined">${m.icon}</span><span class="as-t">${esc(m.label)}</span>
        ${m.badge ? `<span class="as-n" data-as-badge="${m.badge}" hidden></span>` : ""}</a>`;
    }).join("");

    const aside = document.createElement("aside");
    aside.className = "as-side";
    aside.id = "asSide";
    aside.setAttribute("aria-label", "เมนู Admin");
    aside.innerHTML = `
      <a class="as-brand" href="/pages/dashboard/adminDashboard.html" title="หน้าหลัก Admin">
        <span class="as-logo"><img src="/assets/icons/icon-192.png" alt="EABaseHub"></span>
        <span><b>EABaseHub</b><small>Admin</small></span>
      </a>
      <nav class="as-nav">${items}</nav>
      <div class="as-foot">
        <button type="button" class="as-item as-toggle" id="asToggle" title="ย่อ/ขยายเมนู">
          <span class="material-symbols-outlined">left_panel_close</span><span class="as-t">ย่อเมนู</span></button>
        <button type="button" class="as-item" id="asLogout" title="ออกจากระบบ">
          <span class="material-symbols-outlined">logout</span><span class="as-t">ออกจากระบบ</span></button>
      </div>`;
    body.insertBefore(aside, body.firstChild);
    const dim = document.createElement("div");
    dim.className = "as-dim";
    body.insertBefore(dim, aside.nextSibling);

    applyMode();
    window.matchMedia("(min-width: 1200px)").addEventListener?.("change", () => { body.classList.remove("as-over"); applyMode(); });
    document.getElementById("asToggle").addEventListener("click", toggle);
    dim.addEventListener("click", () => { body.classList.remove("as-over"); applyMode(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && body.classList.contains("as-over")) { body.classList.remove("as-over"); applyMode(); } });
    document.getElementById("asLogout").addEventListener("click", logout);
  }

  function applyMode() {
    const b = document.body;
    if (b.classList.contains("as-over")) { b.classList.remove("as-mini"); return; }
    const mini = isWide() ? localStorage.getItem(KEY) === "1" : true;
    b.classList.toggle("as-mini", mini);
  }
  function toggle() {
    const b = document.body;
    if (isWide()) {
      const mini = !b.classList.contains("as-mini");
      try { localStorage.setItem(KEY, mini ? "1" : "0"); } catch (e) { /* ignore */ }
      b.classList.toggle("as-mini", mini);
    } else {
      b.classList.toggle("as-over");
      applyMode();
    }
  }
  async function logout() {
    try { if (typeof supabaseClient !== "undefined") await supabaseClient.auth.signOut(); } catch (e) { /* ignore */ }
    location.href = (typeof eaLoginUrl === "function" ? eaLoginUrl() : "/pages/auth/login.html");
  }

  // ตัวเลขที่เมนู — นับและวาดโดยตัวกลาง js/services/ea-badges.js (สีเดียวกันทั้งแอป + เด้งเมื่อเพิ่ม + อัปเดตเอง)
  //   หน้าที่นับได้แม่นกว่า (เช่นหลังอนุมัติผู้ใช้) เรียก AdminShell.setBadge("pendingUsers", n) ได้เหมือนเดิม
  function setBadge(name, n) {
    if (window.EaBadges) { EaBadges.set(name, n); return; }
    document.querySelectorAll(`[data-as-badge="${name}"]`).forEach((el) => { el.textContent = n > 99 ? "99+" : n; el.hidden = !n; });
  }
  function loadBadges() { if (window.EaBadges) return EaBadges.refresh(); }

  // menu: ให้หน้าหลัก Admin วาดแถวไอคอนจากรายการเดียวกับเมนูซ้าย (เพิ่มหน้าใหม่ที่ MENU ที่เดียว)
  window.AdminShell = { setBadge, refreshBadges: loadBadges, menu: MENU.map((m) => ({ ...m })) };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
