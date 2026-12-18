// =====================================================
// qc-shell.js — ของที่หน้า QC ใช้ร่วมกัน (18 ธ.ค. 69)
// ใช้กับ adminQc.html · external-claims.html · internal-claims.html (โหลดหลังสคริปต์ของหน้า)
//  - กด "/" เพื่อไปช่องค้นหาด้านบน
//  - ช่องตัวเลขด้านบน (summary-card ที่มี data-status) กดแล้วกรองสถานะ + แสดงว่ากำลังกรองอยู่
//    (หน้าจัดการเคลมใช้ data-filter ของเดิมใน adminQc.js)
// =====================================================
(function () {
  "use strict";

  function init() {
    // ---------- "/" → ช่องค้นหา ----------
    const search = document.getElementById("searchInput");
    if (search) {
      document.addEventListener("keydown", (e) => {
        const tag = (e.target.tagName || "").toLowerCase();
        if (e.key === "/" && !["input", "textarea", "select"].includes(tag) && !e.target.isContentEditable) {
          e.preventDefault();
          search.focus();
        }
      });
      // ช่อง type="search" มีปุ่ม × ล้างคำค้น → ให้กรองใหม่เหมือนพิมพ์
      search.addEventListener("search", () => search.dispatchEvent(new Event("input")));
    }

    // ---------- ช่องตัวเลข = แท็บกรองสถานะ ----------
    const statusEl = document.getElementById("filterStatus");
    const cards = [...document.querySelectorAll(".summary-card[data-status]")];
    if (!statusEl || !cards.length) return;

    const paint = () => {
      const v = statusEl.value || "";
      cards.forEach((c) => c.classList.toggle("is-active", (c.dataset.status || "") === v));
    };
    const pick = (card) => {
      const v = card.dataset.status || "";
      if (v && ![...statusEl.options].some((o) => o.value === v)) {
        const o = document.createElement("option");
        o.value = v; o.textContent = card.querySelector(".summary-head")?.textContent || v;
        statusEl.appendChild(o);
      }
      statusEl.value = v;
      statusEl.dispatchEvent(new Event("change"));
      paint();
    };
    cards.forEach((card) => {
      card.addEventListener("click", () => pick(card));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(card); }
      });
    });
    statusEl.addEventListener("change", paint);
    // ปุ่มรีเซ็ตตัวกรอง → กลับไปแท็บ "ทั้งหมด"
    document.querySelectorAll(".btn-filter-reset").forEach((b) => b.addEventListener("click", () => setTimeout(paint, 0)));
    paint();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
