// =====================================================
// sales-rail.js — เมนูซ้ายของเซลบนหน้าใช้งาน (23 ธ.ค. 69)
// วิธีใช้: ใส่ <script src="/js/components/sales-rail.js" data-on="/pages/forms/formHub.html"></script> หลัง auth.js
//   data-on = เมนูที่ไฮไลต์ · แสดงเฉพาะ role sales (Manager ใช้เมนูของ mk-shell.js)
//   หน้าเว้นที่ให้เมนูเองใต้ html.sr-on (เช่น css/pages/forms/expense.css)
// ✏️ รายการเมนูให้ตรงกับเมนูซ้ายใน index.html · หน้าที่เซลยังไม่มีสิทธิ์ auth.js ซ่อนให้เอง
// =====================================================
(function () {
  "use strict";
  const on = document.currentScript?.dataset.on;
  const MENU = [
    ["/index.html", "home", "หน้าแรก"],
    ["/pages/reports/report.html", "edit_document", "เขียนรายงานเยี่ยมร้าน"],
    ["/pages/forms/formClaim.html", "report", "แจ้งเคลมสินค้า"],
    ["/pages/forms/formHub.html", "receipt_long", "เบิกค่าใช้จ่าย"],
    ["/pages/dashboard/salesDashboard.html", "bar_chart", "ยอดขาย"],
    ["/pages/forms/shopUser.html", "storefront", "ร้านค้าของฉัน"],
    ["/pages/products/campaigns.html", "flag", "แคมเปญ"],
    ["/pages/products/product-guide.html", "menu_book", "ข้อมูลสินค้า"], // ซ่อนเองเมื่อ EA_PRODUCT_GUIDE_OPEN = false
    ["/pages/forms/new-shop-sale.html", "add_business", "ขอเปิดร้านใหม่"],
    ["/pages/forms/special-price-sale.html", "sell", "ขอราคาพิเศษ"],
    ["/pages/forms/credit-limit-sale.html", "credit_card", "ขอวงเงินเฉพาะบิล"],
    ["/pages/orders/my-orders.html", "shopping_cart", "สถานะใบสั่งขาย"],
    // "ข้อความ" (ประกาศ) เอาออก 23 ธ.ค. 69 — เปิดจากส่วนประชาสัมพันธ์บนหน้าแรก → "ดูประกาศทั้งหมด"
  ];
  const ic = (n) => `<span class="material-symbols-outlined" aria-hidden="true">${n}</span>`;

  function build() {
    if (document.getElementById("salesRail")) return;
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "/css/components/sales-rail.css";
    document.head.appendChild(css);
    const el = document.createElement("aside");
    el.className = "sr"; el.id = "salesRail";
    el.innerHTML = `<a class="sr-logo" href="/index.html" title="หน้าแรก"><i><img src="/assets/icons/icon-192.png" alt=""></i><span class="sr-t">EAConnect</span></a>
      <nav aria-label="เมนูหลัก">${MENU.map(([url, icon, name]) => `<a href="${url}" title="${name}"${url === on ? ' class="is-on"' : ""}>${ic(icon)}<span class="sr-t">${name}</span></a>`).join("")}</nav>
      <button type="button" class="sr-toggle" title="ขยายเมนู" aria-expanded="false">${ic("left_panel_close")}<span class="sr-t">ขยายเมนู</span></button>`;
    document.body.prepend(el);
    document.documentElement.classList.add("sr-on");

    const btn = el.querySelector(".sr-toggle");
    let dim = null;
    const toggle = (open) => {
      el.classList.toggle("is-open", open);
      dim?.remove(); dim = null;
      if (open) { dim = document.createElement("div"); dim.className = "sr-dim"; dim.addEventListener("click", () => toggle(false)); document.body.appendChild(dim); }
      btn.title = btn.querySelector(".sr-t").textContent = open ? "ย่อเมนู" : "ขยายเมนู";
      btn.setAttribute("aria-expanded", String(open));
    };
    btn.addEventListener("click", () => toggle(!el.classList.contains("is-open")));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && dim) toggle(false); });
  }

  if (typeof eaGetMyProfile !== "function") return;
  eaGetMyProfile().then(({ profile }) => { if (profile && normalizeRole(profile.role) === "sales") build(); }).catch(() => { /* auth.js แจ้งปัญหาการเข้าสู่ระบบเอง */ });
})();
