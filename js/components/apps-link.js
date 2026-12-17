// ======================================================
// apps-link.js — เพิ่มเมนู "แอปทั้งหมด" ในเมนูซ้ายของทุกหน้าอัตโนมัติ
// roleConfig.js เป็นผู้โหลดไฟล์นี้ (ไม่ต้องใส่ <script> เองในแต่ละหน้า)
//
// วิธีทำ: หาเมนูซ้ายของหน้า → copy ปุ่มแรก (หน้าหลัก) → เปลี่ยนเป็น "แอปทั้งหมด"
//        แล้ววางต่อจากปุ่มแรก หน้าตาจึงเข้ากับเมนูเดิมของแต่ละหน้าเอง
// ======================================================
(function () {
  const APPS_URL = "/pages/apps/apps.html";
  const LABEL = "แอปทั้งหมด";
  // เมนูซ้ายที่ใช้ในระบบ (หน้าแรกเซล / หน้าผู้บริหาร-การตลาด-บัญชี / หน้า QC / เมนูที่โหลดจาก nav-*.html)
  const MENUS = "#sidebarMenu, .sidebar-nav, .ea-menu, .app-nav";
  const LABEL_EL = ".nav-label, .ea-text, .menu-text, .label";

  const path = location.pathname.replace(/\/+$/, "");
  if (/\/pages\/apps\/apps(\.html)?$/i.test(path)) return; // อยู่หน้าแอปทั้งหมดแล้ว
  if (typeof isPublicPage === "function" && isPublicPage(location.pathname)) return; // หน้า login ฯลฯ

  function addTo(menu) {
    // หน้าละ 1 ปุ่มพอ (บางหน้ามีเมนูล่างหรือเมนูที่โหลดซ้ำ)
    if (!menu || document.querySelector("[data-apps-link]")) return;
    const first = menu.querySelector(":scope > a[href]");
    if (!first) return;
    const a = first.cloneNode(true);
    a.setAttribute("href", APPS_URL);
    a.setAttribute("title", LABEL);
    a.setAttribute("data-apps-link", "");
    a.removeAttribute("id");
    a.removeAttribute("data-roles");
    a.removeAttribute("onclick");
    a.classList.remove("active", "is-active", "on");
    if (a.hasAttribute("data-short")) a.setAttribute("data-short", LABEL);
    a.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    a.querySelectorAll("b, .badge, .ed-nav-badge, .nav-badge").forEach((el) => el.remove());
    const icon = a.querySelector(".material-symbols-outlined, .material-icons");
    if (icon) icon.textContent = "apps";
    const label = a.querySelector(LABEL_EL);
    if (label) label.textContent = LABEL;
    else if (!icon) a.textContent = LABEL;
    else {
      // ปุ่มที่มีไอคอน + ข้อความเปล่า ๆ → แทนข้อความที่ไม่ใช่ไอคอน
      [...a.childNodes].forEach((n) => { if (n.nodeType === 3 && n.textContent.trim()) n.textContent = " " + LABEL; });
    }
    first.after(a);
  }

  function scan(root) {
    const scope = root && root.querySelectorAll ? root : document;
    if (scope.matches && scope.matches(MENUS)) addTo(scope);
    scope.querySelectorAll(MENUS).forEach(addTo);
  }

  function start() {
    scan(document);
    // บางหน้าโหลดเมนูทีหลัง (nav-service.js) → คอยดูอีกสักพัก
    const mo = new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) scan(n); })));
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => mo.disconnect(), 20000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
