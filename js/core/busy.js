// =====================================================
// busy.js — สถานะ "กดแล้ว / กำลังทำงาน" ของปุ่ม (23 ธ.ค. 69) · ใช้ร่วมกันทุกหน้า
//
// วิธีใช้: ใส่ <script src="/js/core/busy.js"></script> ก่อนสคริปต์ของหน้า แล้ว
//   eaBusy.on(btn, "กำลังส่ง...")   → ปุ่มหมุน + กดซ้ำไม่ได้      (ไม่ใส่ข้อความ = หมุนอย่างเดียว)
//   eaBusy.off(btn)                 → กลับเป็นปกติ (ใส่ใน finally เสมอ)
//   eaBusy.run(btn, "กำลังส่ง...", async () => { ... })  → เปิด/ปิดให้เอง ทั้งตอนสำเร็จและตอนผิดพลาด
//   eaBusy.pressed()                → ปุ่มที่ผู้ใช้เพิ่งแตะ (ไม่นับปุ่มในกล่องยืนยัน) ใช้เมื่อฟังก์ชันไม่รู้ว่ามาจากปุ่มไหน
// ปุ่มเล็กที่มีแต่ไอคอน จะหมุนอย่างเดียว ไม่แสดงข้อความ
//
// ทำงานเองโดยไม่ต้องเรียก:
//   - แตะปุ่ม/ลิงก์ → ยุบลงเล็กน้อยทันที
//   - แตะ "ออกจากระบบ" → หมุนจนกว่าจะไปหน้าเข้าสู่ระบบ
//   - แตะแล้วกำลังเปิดหน้าใหม่ → ไอคอนของปุ่มนั้นหมุนจนกว่าหน้าใหม่จะขึ้น
// ไม่แก้เนื้อหาเดิมในปุ่ม (วางทับไว้) จึงอัปเดตตัวเลข/ข้อความในปุ่มระหว่างทำงานได้ตามปกติ
// =====================================================
(function () {
  "use strict";
  if (window.eaBusy) return;

  const style = document.createElement("style");
  style.textContent = `
    @keyframes eaSpin { to { transform: rotate(360deg); } }
    :is(button, a[href], [role="button"]) { -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
    :is(button, a[href], [role="button"]):active:not(:disabled) { scale: .97; filter: brightness(.95); }
    .ea-spin { flex: none; display: inline-block; box-sizing: border-box; width: 18px; height: 18px; border-radius: 50%; border: 2.5px solid currentColor; border-right-color: transparent; animation: eaSpin .7s linear infinite; }
    button.ea-busy { position: relative; -webkit-text-fill-color: transparent !important; cursor: progress !important; }
    button.ea-busy > :not(.ea-busy-in) { visibility: hidden !important; }
    .ea-busy-in { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--ea-busy-c); -webkit-text-fill-color: currentColor; white-space: nowrap; }
    .ea-going { pointer-events: none; }
    .ea-going-ic { position: relative; -webkit-text-fill-color: transparent !important; }
    .ea-going-ic::after { content: ""; position: absolute; inset: 0; margin: auto; box-sizing: border-box; width: .8em; height: .8em; border-radius: 50%; border: max(2.5px, .1em) solid var(--ea-busy-c); border-right-color: transparent; animation: eaSpin .7s linear infinite; }
    @media (prefers-reduced-motion: reduce) { .ea-spin, .ea-going-ic::after { animation-duration: 2s; } }
    @media print { .ea-busy-in { display: none; } }`;
  document.head.appendChild(style);

  // ---------- ปุ่มที่รอผล ----------
  function on(btn, text = "") {
    if (!btn || btn.classList.contains("ea-busy")) return;
    if (btn.offsetWidth < 90) text = "";
    btn.style.setProperty("--ea-busy-c", getComputedStyle(btn).color);
    const box = document.createElement("span");
    box.className = "ea-busy-in";
    box.setAttribute("role", "status");
    box.innerHTML = `<i class="ea-spin" aria-hidden="true"></i>`;
    if (text) box.append(text);
    btn.appendChild(box);
    btn.classList.add("ea-busy");
    btn.setAttribute("aria-busy", "true");
    btn.setAttribute("aria-disabled", "true");
    if (!text) return;
    // ข้อความยาวกว่าปุ่ม → ขยายปุ่มให้พอดี (ปุ่มไม่หดเล็กลง เนื้อหาข้าง ๆ จึงไม่กระโดด)
    box.style.inset = "auto";
    const need = Math.ceil(box.getBoundingClientRect().width) + 24;
    box.style.inset = "";
    if (need > btn.offsetWidth) { btn._eaMinW = btn.style.minWidth; btn.style.minWidth = need + "px"; }
  }
  function off(btn) {
    if (!btn || !btn.classList.contains("ea-busy")) return;
    btn.querySelector(":scope > .ea-busy-in")?.remove();
    btn.classList.remove("ea-busy");
    btn.removeAttribute("aria-busy");
    btn.removeAttribute("aria-disabled");
    if (btn._eaMinW !== undefined) { btn.style.minWidth = btn._eaMinW; delete btn._eaMinW; }
  }
  async function run(btn, text, fn) {
    if (btn && btn.classList.contains("ea-busy")) return undefined;
    on(btn, text);
    const seen = new Promise((r) => setTimeout(r, 300)); // เน็ตเร็วมากก็ยังให้ทันเห็นว่ากดติด
    try { return await fn(); } finally { await seen; off(btn); }
  }

  // ---------- ปุ่ม/ลิงก์ที่เปิดหน้าใหม่ ----------
  const LOGOUT = '#logoutBtn, #sdLogout, #suLogoutBtn, #ntLogoutBtn, button[onclick="logout()"]';
  let last = null, lastAt = 0, going = null;
  document.addEventListener("click", (e) => {
    // ปุ่มที่กำลังทำงานอยู่ → ไม่รับการกดซ้ำ (รวม Enter / Space)
    if (e.target.closest?.(".ea-busy, .ea-going")) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!e.isTrusted || e.target.closest?.(".ead")) return; // ไม่นับการกดในกล่องยืนยัน
    last = e.target.closest?.('a[href], button, [role="button"]') || null;
    lastAt = Date.now();
    if (last?.matches(LOGOUT)) {
      const btn = last;
      on(btn, "กำลังออก...");
      setTimeout(() => off(btn), 10000); // ออกไม่สำเร็จ → กดใหม่ได้
    }
  }, true);
  function stopGoing() {
    if (!going) return;
    going.el.classList.remove("ea-going");
    going.ic?.classList.remove("ea-going-ic");
    going = null;
  }
  // beforeunload = กำลังออกจากหน้านี้จริง ๆ (เปิดแท็บใหม่ / เลื่อนในหน้าเดิม จะไม่เข้าเงื่อนไขนี้)
  window.addEventListener("beforeunload", () => {
    if (going || !last || Date.now() - lastAt > 5000 || last.classList.contains("ea-busy")) return;
    const ic = last.querySelector(".material-symbols-outlined");
    if (ic) { ic.style.setProperty("--ea-busy-c", getComputedStyle(ic).color); ic.classList.add("ea-going-ic"); }
    last.classList.add("ea-going");
    going = { el: last, ic };
    setTimeout(stopGoing, 15000); // ดาวน์โหลดไฟล์ หรือเปิดหน้าไม่สำเร็จ → คืนปุ่มให้กดใหม่ได้
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) stopGoing(); }); // กดย้อนกลับมา

  const pressed = () => (last && last.isConnected && last.tagName === "BUTTON" ? last : null);

  window.eaBusy = { on, off, run, pressed };
})();
