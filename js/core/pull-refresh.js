// =====================================================
// pull-refresh.js — ดึงจอลงเพื่อรีเฟรช (24 ธ.ค. 69) · supabaseClient.js โหลดให้ทุกหน้าเอง ไม่ต้องใส่ <script> เพิ่ม
//
// อยู่บนสุดของหน้า (หรือบนสุดของรายการที่เลื่อนได้) → ลากนิ้วลง → ปล่อย = โหลดหน้าใหม่ทั้งหน้า
//
// หน้าที่มีฟอร์ม: บอกว่ามีข้อมูลค้างอยู่ไหม แล้วระบบจะถามก่อนรีเฟรชให้
//   window.eaUnsaved = () => _dirty;
// ไม่ได้บอกไว้ → ดูจากช่องที่ผู้ใช้พิมพ์และค่ายังต่างจากเดิม (ไม่นับช่องค้นหา / ตัวกรอง)
//
// ไม่ทำงานเมื่อ: อยู่หน้าเข้าระบบ · แตะในหน้าต่าง popup หรือเมนูซ้าย · เซ็นชื่อ · กำลังบันทึก/ส่งอยู่
// ส่วนไหนไม่อยากให้ดึงได้ ใส่ data-no-pull
// =====================================================
(function () {
  "use strict";
  if (window.eaPullRefresh || window.top !== window || location.pathname.includes("/pages/auth/")) return;
  window.eaPullRefresh = true;

  const SHOW = 12;   // ลากเกินนี้ (px) ป้ายเริ่มโผล่
  const FIRE = 130;  // ลากถึงนี้แล้วปล่อย = รีเฟรช
  const RING = 59.7; // เส้นรอบวงของวงกลมในป้าย

  // overscroll-behavior: ปิดการดึงรีเฟรชของ Chrome เอง ไม่ให้ขึ้นซ้อนกัน
  const style = document.createElement("style");
  style.textContent = `
    html, body { overscroll-behavior-y: contain; }
    .ea-ptr { position: fixed; left: 50%; top: 0; z-index: 2147482000; display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: 44px; padding: 0 20px 0 12px; border: 1px solid #e5e7eb; border-radius: 22px; background: #fff; box-shadow: 0 6px 20px rgba(15, 23, 42, .14); color: #1f2937; font: 500 16px/1 "Kanit", "Segoe UI", sans-serif; white-space: nowrap; pointer-events: none; transform: translate(-50%, -60px); }
    .ea-ptr.is-settling { transition: transform .2s ease-out; }
    .ea-ptr svg { flex: none; width: 24px; height: 24px; fill: none; stroke: var(--ea-ptr-c); stroke-width: 2.6; stroke-linecap: round; }
    .ea-ptr .bg { stroke: #e5e7eb; }
    .ea-ptr .ar { stroke-width: 2; }
    .ea-ptr:is(.is-ready, .is-loading, .is-offline) .ar { display: none; }
    .ea-ptr.is-loading svg { animation: eaPtrSpin .8s linear infinite; }
    .ea-ptr.is-offline svg { display: none; }
    .ea-ptr.is-offline { padding-left: 20px; }
    @keyframes eaPtrSpin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .ea-ptr.is-settling { transition: none; } .ea-ptr.is-loading svg { animation-duration: 2.4s; } }
    @media print { .ea-ptr { display: none; } }`;
  document.head.appendChild(style);

  // ---------- ป้าย ----------
  let pill = null;
  function makePill() {
    pill = document.createElement("div");
    pill.className = "ea-ptr";
    pill.setAttribute("role", "status");
    // สีตามเมนูซ้ายของหน้านั้น: ผู้จัดการ/สำนักงาน น้ำเงิน · บัญชี น้ำตาล · อื่น ๆ เขียว
    const color = document.querySelector(".mk-rail") ? "#2563eb" : document.querySelector(".acr") ? "#6b4a12" : "#15803d";
    pill.style.setProperty("--ea-ptr-c", color);
    pill.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="bg" cx="12" cy="12" r="9.5"/><circle class="fg" cx="12" cy="12" r="9.5" transform="rotate(-90 12 12)"/><path class="ar" d="M12 8v7.5M9 12.8l3 3 3-3"/></svg><span></span>`;
    document.body.appendChild(pill);
  }
  function paint(state, y, ring, text) {
    if (!pill) makePill();
    pill.className = `ea-ptr is-${state}${state === "pull" || state === "ready" ? "" : " is-settling"}`;
    pill.style.transform = `translate(-50%, ${y}px)`;
    pill.querySelector(".fg").style.strokeDasharray = `${RING * ring} ${RING}`;
    const label = pill.querySelector("span");
    if (label.textContent !== text) label.textContent = text;
  }
  function hide() {
    if (!pill) return;
    const el = pill;
    pill = null;
    el.classList.add("is-settling");
    el.style.transform = "translate(-50%, -60px)";
    setTimeout(() => el.remove(), 250);
  }

  // ---------- เริ่มดึงจากจุดนี้ได้ไหม ----------
  function canPull(target) {
    if (!(target instanceof Element) || target.closest("canvas, input[type=range], [data-no-pull]")) return false;
    if (document.querySelector(".ea-busy")) return false; // กำลังบันทึก / ส่งอยู่
    const root = document.scrollingElement || document.documentElement;
    if (root.scrollTop > 0) return false;
    for (let el = target; el && el !== document.documentElement; el = el.parentElement) {
      if (el.scrollTop > 0) return false; // รายการยังไม่อยู่บนสุด
      if (getComputedStyle(el).position === "fixed") {
        // popup / เมนูซ้าย / แถบล่าง → ไม่ดึง · แถบหัวหน้าจอที่ติดด้านบน → ดึงได้
        const r = el.getBoundingClientRect();
        if (!(r.top <= 0 && r.height <= 90 && r.width > innerWidth / 2)) return false;
      }
    }
    return true;
  }

  // ---------- มีข้อมูลที่กรอกค้างไว้ไหม ----------
  const typed = new Map(); // ช่องที่ผู้ใช้แตะ → ค่าก่อนแก้
  const FIELD = 'textarea, input:not([type]), input[type="text"], input[type="number"], input[type="tel"], input[type="email"], input[type="url"]';
  const isFilter = (el) => /search|filter|ค้นหา|กรอง/i.test([el.id, el.name, el.className, el.placeholder, el.getAttribute("aria-label")].join(" "));
  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (el.matches?.(FIELD) && !el.readOnly && !typed.has(el) && !isFilter(el)) typed.set(el, el.value);
  });
  function hasUnsaved() {
    if (typeof window.eaUnsaved === "function") return !!window.eaUnsaved();
    for (const [el, before] of typed) if (el.isConnected && el.value.trim() && el.value !== before) return true;
    return [...document.querySelectorAll('input[type="file"]')].some((el) => el.files.length);
  }

  const loadDialog = () => window.eaConfirm ? Promise.resolve() : new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/js/core/confirm-dialog.js";
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });

  // ---------- รีเฟรช ----------
  let working = false;
  async function refresh() {
    working = true;
    if (!navigator.onLine) { // โหลดใหม่ตอนไม่มีเน็ต หน้าเดิมจะหายไป → คงหน้าเดิมไว้
      paint("offline", 18, 0, "ไม่มีอินเทอร์เน็ต ยังรีเฟรชไม่ได้");
      setTimeout(() => { hide(); working = false; }, 2200);
      return;
    }
    if (hasUnsaved()) {
      hide();
      let ok = false;
      try {
        await loadDialog();
        ok = await window.eaConfirm("รีเฟรชหน้านี้?\nข้อมูลที่กรอกไว้และยังไม่ได้บันทึกจะหายไป", { type: "warning", okText: "รีเฟรช", cancelText: "กรอกต่อ" });
      } catch (e) { /* เปิดกล่องถามไม่ได้ → ไม่รีเฟรช */ }
      if (!ok) { working = false; return; }
      window.eaSkipLeaveAsk = true; // ถามแล้ว → ไม่ให้เบราว์เซอร์ถามซ้ำ (ดู supabaseClient.js)
    }
    paint("loading", 18, 0.3, "กำลังโหลดข้อมูลใหม่");
    setTimeout(() => location.reload(), 150); // ให้ป้ายขึ้นก่อน
    setTimeout(() => { hide(); working = false; window.eaSkipLeaveAsk = false; }, 15000); // โหลดไม่สำเร็จ → ดึงใหม่ได้
  }

  // ---------- นิ้ว ----------
  let start = null; // { x, y, on, dist }
  document.addEventListener("touchstart", (e) => {
    if (start?.on) hide();
    start = null;
    if (working || e.touches.length !== 1 || !canPull(e.target)) return;
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, dist: 0, target: e.target };
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!start) return;
    const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y;
    if (!start.on) {
      if (Math.abs(dx) < SHOW && Math.abs(dy) < SHOW) return;
      if (dy < Math.abs(dx) * 1.5) { start = null; return; } // เลื่อนลง / ปัดซ้ายขวา
      start.on = true;
    }
    // ลากกลับขึ้นจนหน้าเริ่มเลื่อน → ยกเลิก
    if (e.touches.length > 1 || dy < SHOW || !canPull(start.target)) { hide(); start = null; return; }
    start.dist = dy;
    const p = Math.min(dy / FIRE, 1);
    if (p < 1) paint("pull", -46 + 64 * p, p, "ดึงลงเพื่อรีเฟรช");
    else paint("ready", 18 + Math.min((dy - FIRE) / 12, 12), 1, "ปล่อยเพื่อรีเฟรช");
  }, { passive: true });

  document.addEventListener("touchend", () => {
    const s = start;
    start = null;
    if (!s?.on) return;
    if (s.dist >= FIRE) refresh(); else hide();
  }, { passive: true });
  document.addEventListener("touchcancel", () => { if (start?.on) hide(); start = null; }, { passive: true });

  // กดย้อนกลับมาหน้าเดิม → ไม่ให้ป้ายค้าง
  window.addEventListener("pageshow", (e) => { if (e.persisted) { hide(); working = false; } });
})();
