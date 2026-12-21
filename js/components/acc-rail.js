// ======================================================
// acc-rail.js — เมนูข้างชุดเดียวของฝ่ายบัญชี (21 ธ.ค. 69)
//   วาง <nav class="acr" data-acc-rail></nav> ไว้ต้น body + โหลด css/components/acc-rail.css
//   เมนูที่ไม่มีสิทธิ์จะถูกซ่อน (roleConfig.js accAppsOf / factoryAppsOf)
//   ตัวเลขแจ้งเตือน: window.accRailBadge("credit" | "scrap", n)
// ======================================================
(function () {
  "use strict";
  const ITEMS = [
    { k: "home",   href: "/pages/Accounting/acc-home.html",            icon: "home",         label: "หน้าแรก" },
    { k: "credit", href: "/pages/Accounting/credit-limit-finance.html", icon: "credit_score", label: "วงเงิน",  need: ["acc", "credit"] },
    { k: "scrap",  href: "/pages/factory/scrap-review.html",           icon: "fact_check",   label: "ของเสีย", need: ["fx", "accounting"] },
  ];
  const norm = (p) => String(p || "").replace(/\/+$/, "").toLowerCase();

  function render(nav) {
    const here = norm(location.pathname);
    nav.setAttribute("aria-label", "เมนูฝ่ายบัญชี");
    nav.innerHTML =
      `<a class="acr-logo" href="/pages/Accounting/acc-home.html" title="หน้าแรกฝ่ายบัญชี"><img src="/assets/icons/icon-192.png" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'🌳'}))" /></a>` +
      ITEMS.map((i) => `<a class="acr-i${norm(i.href) === here ? " on" : ""}" href="${i.href}" data-k="${i.k}" title="${i.label}"${i.need ? " hidden" : ""}${norm(i.href) === here ? ' aria-current="page"' : ""}><span class="material-symbols-outlined">${i.icon}</span><span>${i.label}</span><b class="acr-b" hidden></b></a>`).join("") +
      `<span class="acr-grow"></span><button class="acr-i" type="button" data-k="out" title="ออกจากระบบ"><span class="material-symbols-outlined">logout</span><span>ออก</span></button>`;
    nav.querySelector('[data-k="out"]').addEventListener("click", () => (typeof logout === "function" ? logout() : (location.href = "/pages/auth/login.html")));
    document.body.classList.add("has-acr");
  }

  async function permit(nav) {
    for (let i = 0; i < 50 && (typeof supabaseClient === "undefined" || typeof eaGetMyProfile !== "function"); i++) await new Promise((r) => setTimeout(r, 100));
    try {
      const { profile } = await eaGetMyProfile();
      const acc = typeof accAppsOf === "function" ? accAppsOf(profile) : [];
      const fx = typeof factoryAppsOf === "function" ? factoryAppsOf(profile) : [];
      ITEMS.filter((i) => i.need).forEach((i) => {
        const ok = (i.need[0] === "acc" ? acc : fx).includes(i.need[1]);
        const a = nav.querySelector(`[data-k="${i.k}"]`);
        if (a) a.hidden = !ok;
      });
    } catch (e) {
      console.warn("acc-rail:", e);
    }
  }

  window.accRailBadge = function (k, n) {
    const b = document.querySelector(`.acr [data-k="${k}"] .acr-b`);
    if (!b) return;
    b.textContent = n > 99 ? "99+" : n;
    b.hidden = !n;
  };

  function init() {
    const nav = document.querySelector("[data-acc-rail]");
    if (!nav) return;
    render(nav);
    permit(nav);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
