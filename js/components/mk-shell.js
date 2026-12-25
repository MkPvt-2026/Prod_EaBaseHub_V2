// =====================================================
// mk-shell.js — ครอบหน้าเดิมด้วยเมนูซ้าย + แถบบนชุดเดียวกับหน้า Manager (22 ธ.ค. 69)
// ─────────────────────────────────────────────────────
// • โหลดโดย auth.js เฉพาะ role manager / marketing — เซลเปิดหน้าเดียวกันยังเห็นหน้าเดิม
// • ทำงานเฉพาะหน้าที่อยู่ใน PAGES ด้านล่าง (หน้าที่ทำธีมใหม่แล้ว เช่น marketingHome ไม่ต้องใส่)
// • ซ่อนเมนู/หัว/ท้ายหน้าเดิม · สีของ role ในหน้าเดิมเปลี่ยนเป็นโทนน้ำเงินนุ่มชุดเดียวกัน
// • เมนูซ้ายวาดโดย mk-core.js (MK.shell) → แก้รายการเมนูที่ RAIL ใน mk-core.js ที่เดียว
// ✏️ เพิ่มหน้า: "/path.html": ["คีย์เมนูที่ไฮไลต์ (ว่างได้)", "ชื่อหน้าบนแถบบน"]
// =====================================================
(function () {
  "use strict";
  if (window.__mkShell) return;
  window.__mkShell = true;

  const PAGES = {
    // ---- ดูแลทีม ----
    "/pages/dashboard/managerDashboard.html": ["", "ภาพรวมทีม"],
    "/pages/forms/special-price-manager.html": ["check", "อนุมัติราคาพิเศษ"],
    "/pages/forms/special-price-manager-doc.html": ["check", "อนุมัติราคาพิเศษ"],
    "/pages/forms/new-shop-manager.html": ["check", "อนุมัติเปิดร้าน"],
    "/pages/forms/new-shop-manager-doc.html": ["check", "อนุมัติเปิดร้าน"],
    "/pages/marketing/mk-total.html": ["total", "ยอดขายรวม"],
    "/pages/marketing/mk-campaigns.html": ["", "แคมเปญสะสมยอด"],
    "/pages/marketing/announcements.html": ["mega", "ประชาสัมพันธ์"],
    "/pages/forms/credit-limit-approval.html": ["check", "อนุมัติวงเงิน"], // สลับขั้นตอนด้วยปุ่มลอยด้านขวาของหน้า
    "/pages/forms/special-price-tracking.html": ["check", "ติดตามราคาพิเศษ"],
    "/pages/forms/special-price-executive.html": ["check", "ราคาพิเศษ"],
    "/pages/forms/Special-Price.html": ["check", "ราคาพิเศษ"],
    // ---- งานขายของฉัน (หน้าเดียวกับเซล) ----
    "/pages/forms/shopUser.html": ["myshop", "ร้านค้าของฉัน"],
    "/pages/forms/shopDetail.html": ["myshop", "รายละเอียดร้าน"],
    "/pages/orders/my-orders.html": ["cart", "สถานะใบสั่งขาย"],
    "/pages/orders/order-form.html": ["cart", "ใบสั่งขาย"],
    "/pages/reports/report.html": ["visit", "รายงานเยี่ยมร้าน"],
    "/pages/reports/trip-questions.html": ["visit", "คำถามจากหัวหน้า"],
    "/pages/forms/formPlan.html": ["visit", "แผนการเดินทาง"],
    "/pages/forms/formActual.html": ["visit", "ใบเดินทางจริง (สรุป)"],
    "/pages/forms/tripHistory.html": ["visit", "ประวัติ / พิมพ์ย้อนหลัง"],
    "/pages/forms/formClaim.html": ["claim", "แจ้งเคลม"],
    "/pages/dashboard/salesDashboard.html": ["mychart", "ยอดขายของฉัน"],
    "/pages/forms/formHub.html": ["", "เบิกค่าใช้จ่าย"],
    "/pages/forms/new-shop-sale.html": ["", "ขอเปิดร้านใหม่"],
    "/pages/forms/special-price-sale.html": ["", "ขอราคาพิเศษ"],
    "/pages/forms/credit-limit-sale.html": ["", "ขอวงเงินชั่วคราว"],
    "/pages/forms/credit-limit-detail.html": ["", "วงเงินชั่วคราว"],
    "/pages/forms/credit-limit-tracking.html": ["", "ติดตามวงเงิน"],
    "/pages/forms/credit-limit-signature.html": ["", "ลงนามวงเงิน"],
    "/pages/forms/Credit-Limit.html": ["", "วงเงินชั่วคราว"],
    // ---- สื่อสาร ----
    "/pages/components/notifications.html": ["", "แจ้งเตือน"],
    "/pages/dashboard/messages-New.html": ["", "ข้อความ"],
  };

  // เว็บจริง (Cloudflare Pages) ตัด .html ออกจากที่อยู่หน้า → เทียบได้ทั้งแบบมีและไม่มี .html
  const path = location.pathname.replace(/\/+$/, "").replace(/\.html$/i, "");
  const cfg = PAGES[path + ".html"];
  if (!cfg) return;

  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addCss = (href) => { if (document.querySelector(`link[href="${href}"]`)) return; const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.appendChild(l); };
  const addJs = (src) => new Promise((res) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = res; document.body.appendChild(s);
  });

  addCss("https://fonts.googleapis.com/css2?family=Kanit:wght@300;400;500;600&display=swap");
  addCss("/css/components/mk-shell.css");
  document.documentElement.classList.add("mkx-on");

  async function build() {
    if (document.getElementById("mkRail")) return;
    const wrap = document.createElement("div");
    wrap.className = "mkx";
    wrap.innerHTML = `<nav class="mk-rail" id="mkRail" aria-label="เมนู"></nav>
      <header class="mkx-top"><h1>${esc(cfg[1])}</h1><span class="sp"></span><div class="mk-me"><div class="av" id="mkMeAv">?</div><span id="mkMeName"></span></div></header>`;
    document.body.prepend(wrap);
    await addJs("/js/pages/marketing/mk-core.js");
    if (window.MK) MK.shell(cfg[0]);
    if (!window.EaBadges) addJs("/js/services/ea-badges.js");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
})();
