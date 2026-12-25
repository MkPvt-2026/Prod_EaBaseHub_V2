// ============================================================
// mk-core.js — ส่วนกลางของหน้าการตลาด (18 ธ.ค. 69)
// ────────────────────────────────────────────────────────────
// ใช้กับ: marketingHome.html (ภาพรวมการขาย) · mk-shops.html · mk-sales.html · mk-products.html
//   1) โครงหน้า: เมนูซ้าย (ไอคอน) · แถบบน (ค้นหา + ชื่อผู้ใช้) · ออกจากระบบ
//   2) ตัวกรอง: ช่วงเวลา (จำไว้ข้ามหน้า) · เซล
//   3) ดึงข้อมูล: sales_data (ผ่านฟังก์ชัน SQL mk_* ถ้าติดตั้งแล้ว · ไม่มี → ดึงข้อมูลดิบมาคำนวณในเครื่อง)
//                 shops / profiles / products / reports
//   4) กราฟแบบ SVG/CSS โทนนุ่ม (ไม่ใช้ Chart.js) · ชี้แล้วเห็นตัวเลข
// "วันนี้" ของหน้า = วันที่ล่าสุดที่นำเข้ายอดขาย (ยอดขายนำเข้าตามหลัง 1 วัน)
// ============================================================
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

  // ---------- วันที่ ----------
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromYmd = (s) => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const addM = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
  const daysBetween = (a, b) => Math.round((fromYmd(ymd(b)) - fromYmd(ymd(a))) / 86400000);
  const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const thD = (d) => `${d.getDate()} ${TH_M[d.getMonth()]}`;
  const thDY = (d) => `${d.getDate()} ${TH_M[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`;
  const thMY = (d) => `${TH_M[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`;

  // ---------- ตัวเลข ----------
  function baht(v) { // ย่อ: 4.03 ล. · 712k · 980
    v = num(v); const a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e8 ? 0 : 2) + " ล.";
    if (a >= 1e4) return Math.round(v / 1000).toLocaleString("th-TH") + "k";
    return Math.round(v).toLocaleString("th-TH");
  }
  const int = (v) => Math.round(num(v)).toLocaleString("th-TH");
  const pct = (a, b) => (b ? (a / b) * 100 : 0);
  function delta(cur, prev, opts = {}) { // ▲ 6.2% · ▼ 1.4%
    if (!prev) return `<i>${opts.none || "ไม่มีข้อมูลช่วงก่อน"}</i>`;
    const d = ((cur - prev) / Math.abs(prev)) * 100;
    if (!Number.isFinite(d)) return "<i>—</i>";
    const up = d >= 0;
    return `<i class="${up ? "up" : "dn"}">${up ? "▲" : "▼"} ${Math.abs(d).toFixed(1)}%${opts.suffix || ""}</i>`;
  }
  const normName = (s) => String(s || "").replace(/^\s*(นางสาว|นาย|นาง|น\.ส\.|คุณ|ร้าน)\s*/, "").replace(/[\s"'.()\-_/]/g, "").toLowerCase();

  // ---------- ไอคอน ----------
  const ICON = {
    total: '<path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z"/><path d="M15.5 3.8a8.5 8.5 0 0 1 4.7 4.7h-4.7z"/>',
    myshop: '<path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M5.5 12v8h13v-8M9.5 17.5a2.5 2.5 0 0 1 5 0"/><circle cx="12" cy="14" r="1.6"/>',
    cart: '<path d="M3 4h2l2.2 10.5h10.6L20 7H6.2M9 19.5h.01M17 19.5h.01"/>',
    visit: '<path d="M14 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM14 4v5h5M9 14l2 2 4-4"/>',
    claim: '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16h.01"/>',
    mychart: '<path d="M5 20V13M10 20V9M15 20v-4M20 20V6M4 20h17"/>',
    insight: '<path d="M4 5v14h16M7.5 14.5l3.5-4 3 2.5 5-6.5M15.5 6.5H19V10"/>',
    home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
    store: '<path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12v8h13v-8M10 20v-5h4v5"/>',
    people: '<path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c1.8.9 3 2.9 3 5.6"/>',
    box: '<path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5zM4 7.5l8 3.5 8-3.5M12 11v9"/>',
    report: '<path d="M9 4h6v3H9zM7 5.5H5.5V20h13V5.5H17M9 12h6M9 16h4"/>',
    mega: '<path d="M4 10v4h3l7 4V6l-7 4zM17.5 9.5a3.5 3.5 0 0 1 0 5"/>',
    upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v5h16v-5"/>',
    dash: '<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z"/>',
    grid: '<path d="M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8 8zM8 8.2h.01"/>',
    msg: '<path d="M4 5h16v11H9l-5 4z"/>',
    chart: '<path d="M5 20V11M10 20V5M15 20v-6M20 20V8"/>',
    check: '<path d="M9 4h6v3H9zM7 5.5H5.5V20h13V5.5H17M8.5 13l2.5 2.5 4.5-5"/>',
    shopadd: '<path d="M4 9.5 5.5 4h13L20 9.5H4zM5.5 12v8h7M17 14v6M14 17h6"/>',
    merge: '<path d="M6 4v5a6 6 0 0 0 6 6h6M6 20v-5M15 12l3 3-3 3"/>',
    out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
    down: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4 19h16"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4-4"/>',
  };
  const icon = (k, attrs = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${attrs}>${ICON[k] || ""}</svg>`;

  // เมนูซ้าย (ซ่อนเมนูที่ role ไม่มีสิทธิ์อัตโนมัติ: auth.js)
  const RAIL = [
    { k: "home", href: "/pages/marketing/marketingHome.html?scope=team", tip: "ภาพรวมการขาย" },
    { k: "total", href: "/pages/marketing/mk-total.html", tip: "ยอดขายรวม" },
    { k: "store", href: "/pages/marketing/mk-shops.html", tip: "วิเคราะห์ร้านค้า" },
    { k: "people", href: "/pages/marketing/mk-sales.html", tip: "ผลงานเซล" },
    { k: "box", href: "/pages/marketing/mk-products.html", tip: "วิเคราะห์สินค้า" },
    { k: "check", href: "/pages/marketing/mk-approvals.html", tip: "งานอนุมัติ" },
    { k: "upload", href: "/pages/components/importData.html", tip: "นำเข้ายอดขาย" },
  ];
  // หน้าที่ไม่อยู่ในเมนูซ้าย (25 ธ.ค. 69 · เมนูยาวเกินจอ) — เข้าจากไอคอนแอปหน้าแรก · ช่องค้นหายังหาเจอ
  const RAIL_MORE = [
    { k: "tag", href: "/pages/marketing/mk-campaigns.html", tip: "แคมเปญสะสมยอด" },
    { k: "report", href: "/pages/reports/reportTracker.html", tip: "รายงานเข้าร้านของทีม" },
    { k: "mega", href: "/pages/marketing/announcements.html", tip: "ประชาสัมพันธ์" },
    { k: "myshop", href: "/pages/forms/shopUser.html", tip: "ร้านค้าของฉัน" },
    { k: "cart", href: "/pages/orders/my-orders.html", tip: "สถานะใบสั่งขาย" },
    { k: "visit", href: "/pages/reports/report.html", tip: "รายงานเยี่ยมร้าน" },
    { k: "claim", href: "/pages/forms/formClaim.html", tip: "แจ้งเคลม" },
    { k: "mychart", href: "/pages/marketing/marketingHome.html?scope=mine", tip: "ยอดขายของฉัน" },
  ];
  // ผู้บริหาร: เมนูของผู้บริหาร + หน้าชุดเดียวกับ Manager (ใต้เส้นคั่น) — ใช้ทั้งหน้าผู้บริหารและหน้าภาพรวมการขาย
  const RAIL_EXEC = [
    // เรียงตามความสำคัญ: ยอดขาย/วิเคราะห์ → (เส้นคั่น) → อนุมัติ · งานค้าง · การเข้าร้าน
    { k: "home", href: "/pages/executive/executive-Hub.html", tip: "หน้าหลัก" },
    { k: "chart", href: "/pages/marketing/marketingHome.html", tip: "ภาพรวมการขาย" },
    { k: "insight", href: "/pages/executive/executive-Analysis.html", tip: "วิเคราะห์ธุรกิจ" },
    { k: "store", href: "/pages/marketing/mk-shops.html", tip: "วิเคราะห์ร้านค้า" },
    { k: "people", href: "/pages/marketing/mk-sales.html", tip: "ผลงานเซล" },
    { k: "box", href: "/pages/marketing/mk-products.html", tip: "วิเคราะห์สินค้า" },
    { sep: true },
    { k: "check", href: "/pages/executive/executive-Approval.html", tip: "อนุมัติงาน" },
    { k: "dash", href: "/pages/executive/executive-Dashboard.html", tip: "งานค้าง & ทีมขาย" },
    { k: "report", href: "/pages/executive/executiveHome.html", tip: "สรุปการเข้าร้าน" },
  ];
  // หน้าชุด Manager เมื่อผู้บริหารเปิด: คีย์เมนูของหน้า → คีย์ในเมนูผู้บริหาร
  const EXEC_ACTIVE = { home: "chart", check: "check", report: "report" };
  // งานอื่น ๆ (หน้าภาพรวม) — แสดงเฉพาะที่ role เปิดได้
  const APPS = [
    { href: "/pages/reports/reportTracker.html", label: "รายงานเข้าร้าน", k: "report", bg: "#CCFBF1", fg: "#0F766E" },
    { href: "/pages/forms/special-price-sale.html", label: "ขอราคาพิเศษ", k: "tag", bg: "#FEF3C7", fg: "#B45309", roles: ["admin", "marketing"] },
    { href: "/pages/marketing/mk-approvals.html", label: "งานอนุมัติ", k: "check", bg: "#FEF3C7", fg: "#B45309" },
    { href: "/pages/executive/executive-Approval.html", label: "อนุมัติงาน (ผู้บริหาร)", k: "check", bg: "#FEF3C7", fg: "#B45309" },
    { href: "/pages/executive/executive-Dashboard.html", label: "ภาพรวมผู้บริหาร", k: "chart", bg: "#DBEAFE", fg: "#1D4ED8" },
    { href: "/pages/dashboard/managerDashboard.html", label: "Dashboard ทีม", k: "chart", bg: "#DBEAFE", fg: "#1D4ED8" },
    { href: "/pages/marketing/announcements.html", label: "ประชาสัมพันธ์", k: "mega", bg: "#FCE7F3", fg: "#BE185D" },
    { href: "/pages/dashboard/messages-New.html", label: "ข้อความ", k: "msg", bg: "#F3E8FF", fg: "#7E22CE" },
    { href: "/pages/components/importData.html", label: "นำเข้ายอดขาย", k: "upload", bg: "#E0E7FF", fg: "#4338CA" },
    { href: "/pages/admin/merge-customers.html", label: "รวมรหัสลูกค้า", k: "merge", bg: "#F1F5F9", fg: "#475569", roles: ["admin"] },
  ];

  // ===== สวิตช์ต้นทุน/กำไร =====
  // false = ไม่แสดงกำไร / อัตรากำไรในทุกหน้าชุดนี้ และไม่ดึงคอลัมน์ profit จากตารางยอดขาย
  // ถ้าผู้บริหารอนุญาตให้แสดงในอนาคต เปลี่ยนเป็น true ที่บรรทัดนี้บรรทัดเดียว
  const SHOW_PROFIT = false;
  if (!SHOW_PROFIT) document.documentElement.classList.add("no-profit");
  const MK = { SHOW_PROFIT, $, esc, num, ymd, fromYmd, addD, addM, daysBetween, thD, thDY, thMY, TH_M, baht, int, pct, delta, normName, icon, APPS };
  MK.user = { role: null, name: "", id: null };

  // ======================================================
  // โครงหน้า
  // ======================================================
  const ROLE_KEY = "mk-role";
  const guessRole = () => { try { return localStorage.getItem(ROLE_KEY) || ""; } catch (e) { return ""; } };
  let _active = null, _railRole = null;
  function drawRail(role) {
    const rail = $("mkRail");
    if (!rail || role === _railRole) return;
    _railRole = role;
    const ex = role === "executive";
    const list = ex ? RAIL_EXEC : RAIL;
    const act = ex && !/\/pages\/executive\//.test(location.pathname) ? (EXEC_ACTIVE[_active] || _active) : _active;
    const homeHref = ex ? "/pages/executive/executive-Hub.html" : "/pages/marketing/marketingHome.html";
    rail.innerHTML = `<a class="logo" href="${homeHref}" title="หน้าแรก"><img src="/assets/icons/icon-192.png" alt="EABaseHub"></a>` +
      list.map((r) => (r.sec ? `<span class="sec" aria-hidden="true">${r.sec}</span>` : r.sep ? '<span class="sep" aria-hidden="true"></span>' : `<a href="${r.href}" class="mk-tip${r.k === act ? " on" : ""}" data-tip="${r.tip}" aria-label="${r.tip}">${icon(r.k)}</a>`)).join("") +
      `<span class="sp"></span><button type="button" class="mk-tip" data-tip="ออกจากระบบ" aria-label="ออกจากระบบ" id="mkLogout">${icon("out")}</button>`;
    $("mkLogout").addEventListener("click", () => { if (typeof logout === "function") logout(); else location.href = "/pages/auth/login.html"; });
  }
  // active = คีย์เมนูของหน้า · opts.role = บังคับเมนูตาม role (หน้าผู้บริหาร) · ไม่ระบุ = เดาจากครั้งก่อน แล้ววาดใหม่เมื่อรู้ role จริง
  MK.shell = function (active, opts = {}) {
    _active = active;
    drawRail(opts.role || guessRole());
    setupSearch();
    return loadMe().then((u) => {
      if (u.role) { try { localStorage.setItem(ROLE_KEY, u.role); } catch (e) { /* ignore */ } }
      if (!opts.role && u.role) drawRail(u.role);
      return u;
    });
  };
  MK.isExec = () => (MK.user.role || _railRole) === "executive";

  async function loadMe() {
    for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
    try {
      const r = typeof eaGetMyProfile === "function" ? await eaGetMyProfile() : null;
      const p = r && r.profile;
      if (p) {
        MK.user = { id: p.id, role: typeof normalizeRole === "function" ? normalizeRole(p.role) : p.role, name: p.display_name || p.full_name || p.username || "" };
        MK.myCode = String(p.express_sales_code || "").trim(); // รหัสเซลใน Express ของคนนี้ (sql/migrations/020)
      }
    } catch (e) { console.warn("profile:", e); }
    const nm = MK.user.name || "ผู้ใช้";
    scopeUi();
    if ($("mkMeName")) $("mkMeName").textContent = nm;
    const ua = $("userAvatar"); // หน้าผู้บริหาร: ใส่อักษรแรกถ้าหน้ายังไม่ได้ใส่
    if (ua && !$("mkMeAv") && /^\?$|^$/.test(ua.textContent.trim())) ua.textContent = nm.replace(/^(นางสาว|นาย|นาง|คุณ)\s*/, "").trim().charAt(0) || "?";
    if ($("mkMeAv")) $("mkMeAv").textContent = nm.replace(/^(นางสาว|นาย|นาง|คุณ)\s*/, "").trim().charAt(0) || "?";
    return MK.user;
  }
  MK.canOpen = (href, roles) => {
    const role = MK.user.role || window.EA_ROLE;
    if (roles && role !== "admin" && !roles.includes(role)) return false;
    return typeof canAccessPage === "function" && role ? canAccessPage(role, href) : true;
  };

  // ---------- ค้นหา (กด / ) : เมนู · เซล · ร้าน · สินค้า ----------
  function setupSearch() {
    const box = $("mkSearch"); const input = box && box.querySelector("input");
    if (!input) return;
    const sug = document.createElement("div"); sug.className = "mk-sug"; sug.hidden = true; box.appendChild(sug);
    let items = [], on = -1;
    const pages = () => (_railRole === "executive" ? RAIL_EXEC : RAIL.concat(RAIL_MORE)).filter((r) => !r.sep).map((r) => ({ t: r.tip, s: "หน้า", href: r.href }))
      .concat(MK.searchPages || []).filter((x, i, all) => all.findIndex((y) => y.href === x.href) === i); // searchPages = แอปในหน้าหลักผู้บริหาร (executive-Hub.js) · ตัดตัวซ้ำ
    function find(q) {
      q = normName(q);
      if (!q) return [];
      const out = [];
      const add = (t, s, href) => { if (out.length < 12 && normName(t).includes(q)) out.push({ t, s, href }); };
      pages().forEach((p) => add(p.t, p.s, p.href));
      (MK.searchIndex.sales || []).forEach((x) => add(x.name, "เซล", `/pages/marketing/mk-sales.html?sales=${encodeURIComponent(x.code)}`));
      (MK.searchIndex.shops || []).forEach((x) => add(x.name, "ร้าน", `/pages/marketing/mk-shops.html?shop=${encodeURIComponent(x.code)}`));
      (MK.searchIndex.products || []).forEach((x) => add(x.name, "สินค้า", `/pages/marketing/mk-products.html?product=${encodeURIComponent(x.code)}`));
      return out;
    }
    function draw() {
      if (!input.value.trim()) { sug.hidden = true; return; }
      sug.innerHTML = items.length ? items.map((x, i) => `<a href="${x.href}" class="${i === on ? "on" : ""}">${esc(x.t)}<small>${x.s}</small></a>`).join("")
        : `<div class="none">ไม่พบ${MK.searchIndex.ready ? "" : " (กำลังโหลดรายชื่อ…)"}</div>`;
      sug.hidden = false;
    }
    input.addEventListener("input", () => { items = find(input.value); on = items.length ? 0 : -1; draw(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { on = Math.min(items.length - 1, on + 1); draw(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { on = Math.max(0, on - 1); draw(); e.preventDefault(); }
      else if (e.key === "Enter" && items[on]) { location.href = items[on].href; }
      else if (e.key === "Escape") { input.value = ""; sug.hidden = true; input.blur(); }
    });
    input.addEventListener("blur", () => setTimeout(() => { sug.hidden = true; }, 150));
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
    });
  }
  MK.searchIndex = { sales: [], shops: [], products: [], ready: false };
  MK.feedSearch = function ({ sales, shops, products }) {
    const uniq = (arr) => { const m = new Map(); arr.forEach((x) => { if (x.code && x.name && !m.has(x.code)) m.set(x.code, x); }); return [...m.values()]; };
    if (sales) MK.searchIndex.sales = uniq(MK.searchIndex.sales.concat(sales));
    if (shops) MK.searchIndex.shops = uniq(MK.searchIndex.shops.concat(shops));
    if (products) MK.searchIndex.products = uniq(MK.searchIndex.products.concat(products));
    MK.searchIndex.ready = true;
  };

  // ======================================================
  // ตัวกรอง (ช่วงเวลา · เซล) — จำไว้ข้ามหน้าในแท็บนี้
  // ======================================================
  const FKEY = "mk-filter-v1";
  MK.PERIODS = [["7d", "7 วัน"], ["month", "เดือนนี้"], ["lastmonth", "เดือนก่อน"], ["quarter", "ไตรมาสนี้"], ["year", "ปีนี้"]];
  MK.filter = (() => { try { return Object.assign({ period: "month", sales: "", scope: "team" }, JSON.parse(sessionStorage.getItem(FKEY) || "{}")); } catch (e) { return { period: "month", sales: "", scope: "team" }; } })();
  const qp = new URLSearchParams(location.search);
  if (qp.get("sales") !== null) MK.filter.sales = qp.get("sales");
  if (["team", "mine", "all"].includes(qp.get("scope"))) MK.filter.scope = qp.get("scope");
  MK.saveFilter = () => { try { sessionStorage.setItem(FKEY, JSON.stringify({ period: MK.filter.period, sales: MK.filter.sales, scope: MK.filter.scope })); } catch (e) { /* ignore */ } };
  // ขอบเขตยอด: ใช้เฉพาะ Manager / การตลาด (role อื่นเห็นทั้งหมดเสมอ)
  const SCOPE_ROLES = ["manager", "marketing"];
  MK.myCode = "";
  MK.scope = () => (SCOPE_ROLES.includes(MK.user.role || window.EA_ROLE) ? MK.filter.scope || "team" : "all");
  MK.SCOPES = [["team", "ทีมเซล"], ["mine", "ของฉัน"], ["all", "รวมทั้งหมด"]];
  function scopeUi() {
    const box = $("mkScope");
    const ok = SCOPE_ROLES.includes(MK.user.role || window.EA_ROLE);
    if (box) box.hidden = !ok;
    const mine = box && box.querySelector('[data-s="mine"]');
    if (mine && !MK.myCode) mine.title = "ยังไม่ได้ตั้งรหัสเซล Express ของคุณ (profiles.express_sales_code) — ให้แอดมินตั้งค่าก่อน";
    const ss = $("mkSalesSel"); if (ss) ss.hidden = ok && MK.scope() === "mine";
    let hint = $("mkScopeHint");
    const need = ok && MK.scope() === "mine" && !MK.myCode && MK.user.id;
    if (need && !hint) {
      hint = document.createElement("div"); hint.id = "mkScopeHint"; hint.className = "mk-hint";
      hint.textContent = "ยังแสดงยอดของคุณไม่ได้ เพราะยังไม่ได้ผูกรหัสเซลใน Express กับบัญชีนี้ ให้แอดมินรัน sql/migrations/020 แล้วใส่รหัสเซลของคุณ";
      document.querySelector(".fbar")?.insertAdjacentElement("afterend", hint);
    }
    if (hint) hint.hidden = !need;
  }
  MK._scopeUi = scopeUi;

  // ช่วงเวลา + ช่วงเปรียบเทียบ (anchor = วันที่ล่าสุดที่มียอดขาย)
  MK.range = function (period, anchor) {
    const a = fromYmd(ymd(anchor));
    let from, to = a, prevFrom, prevTo, label, cmp;
    if (period === "7d") { from = addD(a, -6); prevTo = addD(from, -1); prevFrom = addD(prevTo, -6); label = "7 วันล่าสุด"; cmp = "7 วันก่อนหน้า"; }
    else if (period === "lastmonth") { from = addM(a, -1); to = addD(addM(a, 0), -1); prevFrom = addM(a, -2); prevTo = addD(from, -1); label = "เดือนก่อน"; cmp = "เดือนก่อนหน้านั้น"; }
    else if (period === "quarter") { from = new Date(a.getFullYear(), Math.floor(a.getMonth() / 3) * 3, 1); const n = daysBetween(from, a); prevFrom = addM(from, -3); prevTo = addD(prevFrom, n); label = "ไตรมาสนี้"; cmp = "ช่วงเดียวกันไตรมาสก่อน"; }
    else if (period === "year") { from = new Date(a.getFullYear(), 0, 1); prevFrom = new Date(a.getFullYear() - 1, 0, 1); prevTo = new Date(a.getFullYear() - 1, a.getMonth(), a.getDate()); label = "ปีนี้"; cmp = "ช่วงเดียวกันปีก่อน"; }
    else { from = new Date(a.getFullYear(), a.getMonth(), 1); prevFrom = addM(a, -1); const last = addD(addM(a, 0), -1); prevTo = new Date(prevFrom.getFullYear(), prevFrom.getMonth(), Math.min(a.getDate(), last.getDate())); label = "เดือนนี้"; cmp = "ช่วงเดียวกันเดือนก่อน"; }
    if (prevTo > addD(from, -1)) prevTo = addD(from, -1);
    return { from, to, prevFrom, prevTo, label, cmp, a: ymd(from), b: ymd(to), pa: ymd(prevFrom), pb: ymd(prevTo) };
  };

  // แถบตัวกรอง: el = ที่วาง · opts.sales (แสดงตัวเลือกเซล) · opts.extra (html เพิ่ม) · onChange()
  MK.filterBar = function (el, opts, onChange) {
    el.classList.add("fbar");
    el.innerHTML = `<div class="pills" role="tablist">${MK.PERIODS.map(([k, t]) => `<button type="button" data-p="${k}" class="${k === MK.filter.period ? "on" : ""}">${t}</button>`).join("")}</div>
      <div class="pills" id="mkScope" role="tablist" aria-label="ขอบเขตยอด" hidden>${MK.SCOPES.map(([k, t]) => `<button type="button" data-s="${k}" class="${k === (MK.filter.scope || "team") ? "on" : ""}">${t}</button>`).join("")}</div>
      ${opts.sales ? `<select class="sel" id="mkSalesSel" aria-label="เซล"><option value="">ทุกเซล</option></select>` : ""}
      ${opts.extra || ""}<span class="rng" id="mkRng"></span><span class="sp"></span>
      ${opts.excel ? `<button type="button" class="btn g" id="mkExcel">${icon("down")}Excel</button>` : ""}`;
    el.querySelectorAll(".pills button").forEach((b) => b.addEventListener("click", () => {
      MK.filter.period = b.dataset.p; MK.saveFilter();
      el.querySelectorAll(".pills button").forEach((x) => x.classList.toggle("on", x === b));
      onChange();
    }));
    el.querySelectorAll("#mkScope button").forEach((b) => b.addEventListener("click", () => {
      MK.filter.scope = b.dataset.s; if (b.dataset.s === "mine") MK.filter.sales = ""; MK.saveFilter();
      el.querySelectorAll("#mkScope button").forEach((x) => x.classList.toggle("on", x === b));
      if ($("mkSalesSel")) $("mkSalesSel").value = MK.filter.sales;
      scopeUi(); onChange();
    }));
    scopeUi();
    const ss = $("mkSalesSel");
    if (ss) ss.addEventListener("change", () => { MK.filter.sales = ss.value; MK.saveFilter(); onChange(); });
    if (opts.excel && $("mkExcel")) $("mkExcel").addEventListener("click", opts.excel);
  };
  MK.fillSalesSelect = function (list) {
    const ss = $("mkSalesSel"); if (!ss) return;
    const cur = MK.filter.sales;
    ss.innerHTML = `<option value="">ทุกเซล</option>` + list.map((s) => `<option value="${esc(s.code)}">${esc(s.name || s.code)}</option>`).join("");
    if (cur && !list.some((s) => s.code === cur)) ss.insertAdjacentHTML("beforeend", `<option value="${esc(cur)}">${esc(cur)}</option>`);
    ss.value = cur || "";
  };
  MK.showRange = (R) => { if ($("mkRng")) $("mkRng").textContent = `${thD(R.from)} – ${thDY(R.to)} · เทียบ${R.cmp}`; };

  // ======================================================
  // ข้อมูล
  // ======================================================
  const sb = () => window.supabaseClient;
  async function fetchAll(build, size = 1000) { // ดึงทีละหน้า (Supabase ให้ครั้งละ 1000 แถว) · 4 หน้าพร้อมกัน
    const out = [];
    let from = 0, done = false;
    while (!done) {
      const jobs = [0, 1, 2, 3].map((i) => build().range(from + i * size, from + (i + 1) * size - 1));
      const res = await Promise.all(jobs);
      for (const r of res) {
        if (r.error) throw r.error;
        const d = r.data || [];
        out.push(...d);
        if (d.length < size) { done = true; break; }
      }
      from += 4 * size;
      if (from > 2e6) break;
    }
    return out;
  }
  MK.fetchAll = fetchAll;

  // วันที่ล่าสุดที่มียอดขาย (= "วันนี้" ของหน้า)
  let _latest = null;
  MK.latestDate = function () {
    if (_latest) return _latest;
    _latest = (async () => {
      const { data, error } = await sb().from("sales_data").select("report_date").order("report_date", { ascending: false }).limit(1);
      if (error) throw error;
      return data && data[0] ? fromYmd(data[0].report_date) : new Date();
    })();
    _latest.catch(() => { _latest = null; });
    return _latest;
  };

  // ---- ฟังก์ชัน SQL (mk_*) ถ้ามี / ไม่มี → ดึงดิบมาคำนวณ ----
  MK.rpcReady = null; // null = ยังไม่รู้ · true/false
  const RAW_COLS = "report_date, sales_code, sales_name, customer_code, customer_name, product_code, product_name, qty_net, qty_return, amount_cash, amount_credit, amount_net" + (SHOW_PROFIT ? ", profit" : "");
  const _raw = new Map();
  function rawRows(a, b, sales) {
    const key = `${a}|${b}|${sales || ""}`;
    for (const [k, p] of _raw) { // ใช้ช่วงที่ครอบอยู่แล้วได้
      const [ka, kb, ks] = k.split("|");
      if (ks === (sales || "") && ka <= a && kb >= b) return p.then((rows) => rows.filter((r) => r.report_date >= a && r.report_date <= b));
    }
    const p = fetchAll(() => {
      let q = sb().from("sales_data").select(RAW_COLS).gte("report_date", a).lte("report_date", b).order("id", { ascending: true });
      if (sales) q = q.eq("sales_code", sales);
      return q;
    }).then((rows) => rows.map((r) => Object.assign(r, { report_date: String(r.report_date).slice(0, 10) })));
    _raw.set(key, p); p.catch(() => _raw.delete(key));
    return p;
  }
  const groupSum = (rows, keyFn, init, add) => { const m = new Map(); rows.forEach((r) => { const k = keyFn(r); if (!m.has(k)) m.set(k, init(r)); add(m.get(k), r); }); return [...m.values()]; };
  const LOCAL = {
    mk_daily: (rows) => groupSum(rows, (r) => r.report_date, (r) => ({ d: r.report_date, amount: 0, profit: 0, cash: 0, credit: 0, _s: new Set() }),
      (o, r) => { o.amount += num(r.amount_net); o.profit += num(r.profit); o.cash += num(r.amount_cash); o.credit += num(r.amount_credit); o._s.add(r.customer_code); })
      .map((o) => (o.shops = o._s.size, delete o._s, o)).sort((x, y) => (x.d < y.d ? -1 : 1)),
    mk_by_sales: (rows) => groupSum(rows, (r) => r.sales_code, (r) => ({ sales_code: r.sales_code, sales_name: r.sales_name, amount: 0, profit: 0, _s: new Set() }),
      (o, r) => { o.amount += num(r.amount_net); o.profit += num(r.profit); o._s.add(r.customer_code); }).map((o) => (o.shops = o._s.size, delete o._s, o)),
    mk_by_customer: (rows) => groupSum(rows, (r) => r.customer_code, (r) => ({ customer_code: r.customer_code, customer_name: r.customer_name, sales_code: r.sales_code, sales_name: r.sales_name, amount: 0, profit: 0, cash: 0, credit: 0, _d: new Set(), last_date: r.report_date }),
      (o, r) => { o.amount += num(r.amount_net); o.profit += num(r.profit); o.cash += num(r.amount_cash); o.credit += num(r.amount_credit); o._d.add(r.report_date); if (r.report_date > o.last_date) o.last_date = r.report_date; })
      .map((o) => (o.days = o._d.size, delete o._d, o)),
    mk_by_product: (rows) => groupSum(rows, (r) => r.product_code, (r) => ({ product_code: r.product_code, product_name: r.product_name, qty: 0, qty_return: 0, amount: 0, profit: 0 }),
      (o, r) => { o.qty += num(r.qty_net); o.qty_return += num(r.qty_return); o.amount += num(r.amount_net); o.profit += num(r.profit); }),
    mk_customer_months: (rows) => groupSum(rows, (r) => r.customer_code + "|" + r.report_date.slice(0, 7), (r) => ({ customer_code: r.customer_code, m: r.report_date.slice(0, 7), amount: 0 }),
      (o, r) => { o.amount += num(r.amount_net); }),
  };
  const _q = new Map();
  MK.q = function (fn, a, b, sales) {
    // ขอบเขต (Manager): ทีมเซล = ไม่รวมยอดรหัสเซลของฉัน · ของฉัน = เฉพาะรหัสของฉัน · รวม = ทั้งหมด
    let exclude = null;
    const sc = MK.scope();
    if (sc === "mine") sales = MK.myCode || "__no_code__";
    else if (sc === "team" && !sales && MK.myCode) exclude = MK.myCode;
    const key = `${fn}|${a}|${b}|${sales || ""}|${exclude || ""}`;
    if (_q.has(key)) return _q.get(key);
    const p = (async () => {
      const useRpc = MK.rpcReady !== false && (!exclude || MK.rpcExcludeReady !== false);
      if (useRpc) {
        const args = { p_from: a, p_to: b, p_sales: sales || null };
        if (exclude) args.p_exclude = exclude; // ต้องรัน sql/migrations/020 (ฟังก์ชันรุ่นที่ตัดรหัสเซลออกได้)
        const { data, error } = await sb().rpc(fn, args);
        if (!error) { MK.rpcReady = true; return (data || []).map(numify); }
        if (/function|PGRST202|42883|schema cache/i.test(`${error.code} ${error.message}`)) {
          if (exclude) { MK.rpcExcludeReady = false; console.info("mk: ยังไม่ได้รัน 020 → ตัดยอดของฉันในเครื่อง"); }
          else { MK.rpcReady = false; console.info("mk: ยังไม่ได้ติดตั้ง sql/marketing_dashboard.sql → คำนวณในเครื่อง"); }
        } else throw error;
      }
      let rows = await rawRows(a, b, sales);
      if (exclude) rows = rows.filter((r) => r.sales_code !== exclude);
      return LOCAL[fn](rows);
    })();
    _q.set(key, p); p.catch(() => _q.delete(key));
    return p;
  };
  function numify(o) { ["amount", "profit", "cash", "credit", "shops", "days", "qty", "qty_return"].forEach((k) => { if (k in o) o[k] = num(o[k]); }); if (o.d) o.d = String(o.d).slice(0, 10); if (o.last_date) o.last_date = String(o.last_date).slice(0, 10); return o; }

  // วันที่ซื้อครั้งแรก/ล่าสุด (ทั้งหมด · ไม่มี SQL → ใช้ข้อมูล 13 เดือนล่าสุดแทน)
  MK.customerSpan = async function (sales, anchor) {
    if (MK.scope() === "mine") sales = MK.myCode || "__no_code__";
    if (MK.rpcReady !== false) {
      const { data, error } = await sb().rpc("mk_customer_span", { p_sales: sales || null });
      if (!error) { MK.rpcReady = true; return (data || []).map((r) => ({ customer_code: r.customer_code, first: String(r.first_date).slice(0, 10), last: String(r.last_date).slice(0, 10) })); }
      MK.rpcReady = false;
    }
    const rows = await rawRows(ymd(addM(anchor, -12)), ymd(anchor), sales);
    return groupSum(rows, (r) => r.customer_code, (r) => ({ customer_code: r.customer_code, first: r.report_date, last: r.report_date, approx: true }),
      (o, r) => { if (r.report_date < o.first) o.first = r.report_date; if (r.report_date > o.last) o.last = r.report_date; });
  };

  // ---- ข้อมูลหลัก (ร้าน · เซล · สินค้า) เก็บในแท็บนี้ 15 นาที ----
  const MASTER_KEY = "mk-master-v1", MASTER_TTL = 15 * 60 * 1000;
  let _master = null;
  MK.master = function () {
    if (_master) return _master;
    _master = (async () => {
      try { const c = JSON.parse(sessionStorage.getItem(MASTER_KEY) || "null"); if (c && Date.now() - c.t < MASTER_TTL) return build(c); } catch (e) { /* ignore */ }
      const shopsQ = (cols) => () => sb().from("shops").select(cols).order("id");
      const [shops, prods, people] = await Promise.all([
        fetchAll(shopsQ("id, shop_name, shop_code, province, sale_id, status")).catch(() => fetchAll(shopsQ("id, shop_name, shop_code, province, sale_id"))).catch(() => []),
        sb().from("products").select("id, name").then((r) => r.data || [], () => []),
        sb().from("profiles").select("id, display_name, username, role, status").in("role", ["sales", "sale", "Sales", "manager"]).then((r) => r.data || [], () => []),
      ]);
      const m = { t: Date.now(), shops, products: prods, people };
      try { sessionStorage.setItem(MASTER_KEY, JSON.stringify(m)); } catch (e) { /* เกินพื้นที่ */ }
      return build(m);
    })();
    _master.catch(() => { _master = null; });
    return _master;
    function build(m) {
      const shopById = new Map(), shopByCode = new Map();
      m.shops.forEach((s) => { shopById.set(String(s.id), s); if (s.shop_code) shopByCode.set(String(s.shop_code).trim(), s); });
      const people = new Map(m.people.map((p) => [String(p.id), p]));
      const products = new Map(m.products.map((p) => [String(p.id), p.name]));
      return { shops: m.shops, shopById, shopByCode, people, products };
    }
  };
  MK.personName = (p) => (p ? p.display_name || p.username || "" : "");

  // ---- รายงานเข้าร้าน (เฉพาะคอลัมน์ที่ใช้) ----
  const REPORT_COLS = "id, sale_id, shop_id, report_date, submitted_at, created_at, product_id, status_visit";
  const _rep = new Map();
  MK.reports = function (from, to, cols = REPORT_COLS) {
    const a = ymd(from), b = ymd(to), key = `${cols}|${a}|${b}`;
    if (_rep.has(key)) return _rep.get(key);
    const ta = from.toISOString(), tb = addD(to, 1).toISOString();
    const run = (c) => fetchAll(() => sb().from("reports").select(c)
      .or(`and(report_date.gte.${a},report_date.lte.${b}),and(report_date.is.null,submitted_at.gte.${ta},submitted_at.lt.${tb})`)
      .order("id", { ascending: true }));
    const p = run(cols).catch(() => run("id, sale_id, shop_id, report_date, submitted_at, created_at, product_id"))
      .then((rows) => rows.map((r) => Object.assign(r, { day: r.report_date ? String(r.report_date).slice(0, 10) : ymd(new Date(r.submitted_at || r.created_at)) })))
      .catch((e) => { console.warn("reports:", e.message || e); return []; });
    _rep.set(key, p);
    return p;
  };
  // การเข้าร้าน 1 ครั้ง = เซล × ร้าน × วัน
  MK.visits = (rows) => { const m = new Map(); const sc = MK.scope(), me = String(MK.user.id || ""); rows.forEach((r) => {
    if (me && sc === "team" && String(r.sale_id) === me) return; // รายงานของฉันไม่ปนกับทีม
    if (sc === "mine" && String(r.sale_id) !== me) return; const k = `${r.sale_id}|${r.shop_id}|${r.day}`; if (!m.has(k)) m.set(k, { sale_id: String(r.sale_id), shop_id: r.shop_id == null ? null : String(r.shop_id), day: r.day }); }); return [...m.values()]; };

  // จับคู่เซลในยอดขาย (sales_name) กับโปรไฟล์ (display_name)
  MK.salesProfileMap = function (master, salesRows) {
    const byName = new Map();
    master.people.forEach((p) => { [p.display_name, p.username].forEach((n) => { const k = normName(n); if (k) byName.set(k, p); }); });
    const out = new Map(); // sales_code → profile
    salesRows.forEach((s) => {
      const k = normName(s.sales_name);
      let p = byName.get(k);
      if (!p && k.length >= 3) for (const [n, pp] of byName) { if (n.startsWith(k) || k.startsWith(n)) { p = pp; break; } }
      if (p) out.set(s.sales_code, p);
    });
    return out;
  };

  // ======================================================
  // กราฟ (วาดใหม่เมื่อเปลี่ยนขนาดจอ)
  // ======================================================
  const _draws = new Set();
  MK.draw = function (el, fn) { if (!el) return; const d = () => { el.innerHTML = fn(Math.max(240, el.clientWidth)); }; el._mkDraw = d; _draws.add(el); d(); };
  let _rz; window.addEventListener("resize", () => { clearTimeout(_rz); _rz = setTimeout(() => _draws.forEach((el) => el.isConnected ? el._mkDraw() : _draws.delete(el)), 150); });

  // ชี้ที่กราฟ → ตัวเลข (data-tip บน element ใน svg)
  document.addEventListener("pointermove", (e) => {
    const t = e.target.closest && e.target.closest("[data-tip]");
    const wrap = t && t.closest(".chart-wrap");
    let tip = document.querySelector(".chart-wrap > .tip");
    if (!wrap || t.closest(".mk-rail")) { if (tip) tip.remove(); return; }
    if (!tip || tip.parentNode !== wrap) { if (tip) tip.remove(); tip = document.createElement("div"); tip.className = "tip"; wrap.appendChild(tip); }
    tip.innerHTML = t.getAttribute("data-tip");
    const r = wrap.getBoundingClientRect();
    tip.style.left = Math.min(r.width - 60, Math.max(60, e.clientX - r.left)) + "px";
    tip.style.top = (e.clientY - r.top - 8) + "px";
  });

  // แถบนอน: rows = [{ name, v, href?, sub? }]
  MK.hbars = function (rows, opts = {}) {
    if (!rows.length) return `<div class="none">${opts.empty || "ยังไม่มีข้อมูลในช่วงนี้"}</div>`;
    const fmt = opts.fmt || baht; const mx = Math.max(...rows.map((r) => Math.abs(r.v))) || 1;
    return `<div class="hb${opts.rank ? " rk" : ""}">${rows.map((r, i) => {
      const tag = r.href ? "a" : "div";
      return `<${tag} class="r"${r.href ? ` href="${r.href}"` : ""} title="${esc(r.name)}${r.sub ? " · " + esc(r.sub) : ""}">${opts.rank ? `<span class="n">${i + 1}</span>` : ""}<span>${esc(r.name)}</span><div class="tr"><i style="width:${(Math.abs(r.v) / mx * 100).toFixed(1)}%${opts.color ? ";background:" + opts.color : ""}"></i></div><b>${fmt(r.v)}</b></${tag}>`;
    }).join("")}</div>`;
  };

  // แถบสัดส่วน 100%: parts = [{ name, v, color }]
  MK.split = function (parts) {
    const tot = parts.reduce((s, p) => s + Math.max(0, p.v), 0);
    if (!tot) return `<div class="none">ยังไม่มีข้อมูล</div>`;
    return `<div class="split"><div class="bar">${parts.filter((p) => p.v > 0).map((p) => `<i style="flex:${p.v};background:${p.color}" title="${esc(p.name)} ${baht(p.v)}"></i>`).join("")}</div>
      <div class="lg">${parts.map((p) => `<span><i class="sq" style="background:${p.color}"></i>${esc(p.name)} <b>${Math.round(p.v / tot * 100)}%</b></span>`).join("")}</div></div>`;
  };

  // เส้นสะสมรายวัน: cur/prev = [{ d:'YYYY-MM-DD', v }] เรียงตามวัน (ครบทุกวันในช่วง)
  MK.lineCum = function (w, cur, prev, opts = {}) {
    const h = opts.h || 200, pl = 40, pr = 14, pt = 12, pb = 22;
    const cum = (arr) => { let s = 0; return arr.map((x) => (s += x.v)); };
    const c = cum(cur), p = cum(prev);
    const n = Math.max(cur.length, prev.length, 2);
    const ymax = niceMax(Math.max(1, ...c, ...p));
    const X = (i) => pl + (w - pl - pr) * (n === 1 ? 0 : i / (n - 1));
    const Y = (v) => pt + (h - pt - pb) * (1 - v / ymax);
    let g = "";
    for (let k = 0; k <= 4; k++) { const v = ymax * k / 4, y = Y(v); g += `<line x1="${pl}" x2="${w - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#EEF2F6"/><text x="${pl - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end">${axisFmt(v)}</text>`; }
    const step = Math.max(1, Math.ceil(n / 7));
    for (let i = 0; i < n; i += step) { const d = cur[i] ? fromYmd(cur[i].d) : null; if (d) g += `<text x="${X(i).toFixed(1)}" y="${h - 5}" text-anchor="middle">${opts.dayOnly ? d.getDate() : thD(d)}</text>`; }
    const pts = (arr) => arr.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
    const lastI = c.length - 1;
    const area = c.length ? `${X(0).toFixed(1)},${Y(0)} ${pts(c)} ${X(lastI).toFixed(1)},${Y(0)}` : "";
    let hit = "";
    const bw = (w - pl - pr) / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const dc = cur[i], dp = prev[i];
      const tip = `${dc ? thDY(fromYmd(dc.d)) : ""}<br>สะสม <b>${baht(c[i] ?? 0)}</b>${dc ? ` · วันนี้ ${baht(dc.v)}` : ""}${p[i] != null ? `<br><span style="opacity:.75">ช่วงก่อน ${baht(p[i])}</span>` : ""}`;
      hit += `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${pt}" width="${bw.toFixed(1)}" height="${h - pt - pb}" fill="transparent" data-tip="${esc(tip)}"/>`;
    }
    const lastLbl = lastI >= 0 ? `<circle cx="${X(lastI).toFixed(1)}" cy="${Y(c[lastI]).toFixed(1)}" r="4.5" fill="var(--s1)" stroke="#fff" stroke-width="2"/>
      <text x="${Math.min(X(lastI) + 8, w - 50).toFixed(1)}" y="${(Y(c[lastI]) - 9).toFixed(1)}" style="fill:#0F172A;font-weight:500">${baht(c[lastI])}</text>` : "";
    return `<svg class="ch" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${g}
      ${area ? `<polygon points="${area}" fill="var(--s1)" opacity=".07"/>` : ""}
      ${p.length ? `<polyline points="${pts(p)}" fill="none" stroke="var(--s-prev)" stroke-width="2" stroke-dasharray="4 4"/>` : ""}
      ${c.length ? `<polyline points="${pts(c)}" fill="none" stroke="var(--s1)" stroke-width="2.2" stroke-linejoin="round"/>` : ""}${lastLbl}${hit}</svg>`;
  };

  // แท่งคู่ (ช่วงนี้ vs ช่วงก่อน): rows = [{ name, cur, prev }]
  MK.vgroup = function (w, rows, opts = {}) {
    const h = opts.h || 210, pl = 40, pr = 6, pt = 14, pb = 36;
    if (!rows.length) return `<div class="none">ยังไม่มีข้อมูลในช่วงนี้</div>`;
    const ymax = niceMax(Math.max(1, ...rows.map((r) => Math.max(r.cur, r.prev))));
    const n = rows.length, slot = (w - pl - pr) / n, bw = Math.max(6, Math.min(18, slot * 0.28));
    const Y = (v) => pt + (h - pt - pb) * (1 - v / ymax);
    let g = "";
    for (let k = 0; k <= 4; k++) { const v = ymax * k / 4, y = Y(v); g += `<line x1="${pl}" x2="${w - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#EEF2F6"/><text x="${pl - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end">${axisFmt(v)}</text>`; }
    rows.forEach((r, i) => {
      const cx = pl + slot * i + slot / 2;
      [[cx - bw - 1, r.prev, "var(--s0)"], [cx + 1, r.cur, "var(--s1)"]].forEach(([x, v, col]) => { g += bar(x, Y(v), bw, Y(0), col); });
      const tip = `${esc(r.title || r.name)}<br>${esc(r.curLabel || opts.curLabel || "ช่วงนี้")} <b>${baht(r.cur)}</b><br>${esc(r.prevLabel || opts.prevLabel || "ช่วงก่อน")} ${baht(r.prev)}`;
      g += `<rect x="${(cx - slot / 2).toFixed(1)}" y="${pt}" width="${slot.toFixed(1)}" height="${h - pt - pb}" fill="transparent" data-tip="${esc(tip)}"/>`;
      const lbl = r.name.length > 9 && slot < 90 ? r.name.slice(0, 8) + "…" : r.name;
      g += `<text x="${cx.toFixed(1)}" y="${h - 20}" text-anchor="middle" style="fill:#334155">${esc(lbl)}</text>`;
      if (r.prev) { const d = (r.cur - r.prev) / r.prev * 100; g += `<text x="${cx.toFixed(1)}" y="${h - 5}" text-anchor="middle" style="fill:${d >= 0 ? "#15803D" : "#B91C1C"}">${d >= 0 ? "+" : ""}${d.toFixed(0)}%</text>`; }
    });
    return `<svg class="ch" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${g}</svg>`;
  };

  // แท่งตั้ง (ค่าเดียว): rows = [{ name, v }]
  MK.cols = function (w, rows, opts = {}) {
    const h = opts.h || 180, pl = 8, pr = 8, pt = 20, pb = 22;
    if (!rows.some((r) => r.v)) return `<div class="none">ยังไม่มีข้อมูลในช่วงนี้</div>`;
    const mx = Math.max(...rows.map((r) => r.v)) * 1.1 || 1, n = rows.length, slot = (w - pl - pr) / n, bw = Math.min(40, slot * 0.55);
    const Y = (v) => pt + (h - pt - pb) * (1 - v / mx);
    let g = `<line x1="${pl}" x2="${w - pr}" y1="${Y(0)}" y2="${Y(0)}" stroke="#E5E7EB"/>`;
    rows.forEach((r, i) => {
      const cx = pl + slot * i + slot / 2;
      g += bar(cx - bw / 2, Y(r.v), bw, Y(0), opts.color || "var(--s1)");
      g += `<text x="${cx.toFixed(1)}" y="${(Y(r.v) - 6).toFixed(1)}" text-anchor="middle" style="fill:#334155">${(opts.fmt || int)(r.v)}</text><text x="${cx.toFixed(1)}" y="${h - 5}" text-anchor="middle">${esc(r.name)}</text>`;
    });
    return `<svg class="ch" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${g}</svg>`;
  };

  MK.spark = function (vals, opts = {}) {
    const w = opts.w || 90, h = opts.h || 24;
    if (!vals.length) return "";
    const mx = Math.max(...vals), mn = Math.min(0, ...vals);
    const pts = vals.map((v, i) => `${(w * i / Math.max(1, vals.length - 1)).toFixed(1)},${(h - 2 - (h - 4) * (v - mn) / ((mx - mn) || 1)).toFixed(1)}`).join(" ");
    return `<svg width="${w}" height="${h}" style="vertical-align:middle;overflow:visible"><polyline points="${pts}" fill="none" stroke="${opts.color || "var(--s1)"}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  };

  function bar(x, y, bw, y0, col) { // แท่งปลายมน 4px ติดฐาน
    const hh = Math.max(0, y0 - y); if (hh < 0.5) return "";
    const r = Math.min(4, hh, bw / 2);
    return `<path d="M${x.toFixed(1)},${y0.toFixed(1)} V${(y + r).toFixed(1)} Q${x.toFixed(1)},${y.toFixed(1)} ${(x + r).toFixed(1)},${y.toFixed(1)} H${(x + bw - r).toFixed(1)} Q${(x + bw).toFixed(1)},${y.toFixed(1)} ${(x + bw).toFixed(1)},${(y + r).toFixed(1)} V${y0.toFixed(1)}Z" fill="${col}"/>`;
  }
  function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v))); const f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
  function axisFmt(v) { if (v >= 1e6) return (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + "ล."; if (v >= 1e3) return Math.round(v / 1e3) + "k"; return String(Math.round(v)); }

  // ครบทุกวันในช่วง (วันที่ไม่มียอด = 0)
  MK.fillDays = function (from, to, rows, key = "amount") {
    const m = new Map(rows.map((r) => [r.d, r[key]]));
    const out = []; for (let d = new Date(from); d <= to; d = addD(d, 1)) out.push({ d: ymd(d), v: num(m.get(ymd(d))) });
    return out;
  };

  // ---------- Excel (CSV ที่ Excel เปิดได้ ภาษาไทยไม่เพี้ยน) ----------
  MK.csv = function (name, head, rows) {
    if (!SHOW_PROFIT) { // ตัดคอลัมน์กำไรออกจากไฟล์ส่งออกด้วย
      const keep = head.map((h, i) => (/กำไร/.test(h) ? -1 : i)).filter((i) => i >= 0);
      head = keep.map((i) => head[i]); rows = rows.map((r) => keep.map((i) => r[i]));
    }
    const q = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const text = "\uFEFF" + [head, ...rows].map((r) => r.map(q).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = name + ".csv"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  MK.skel = (n = 4) => Array.from({ length: n }, (_, i) => `<div class="sk" style="width:${90 - i * 12}%"></div>`).join("");
  MK.fail = (el, e) => { if (el) el.innerHTML = `<div class="mk-note">โหลดข้อมูลไม่สำเร็จ: ${esc(e && (e.message || e))} · <a href="javascript:location.reload()">ลองใหม่</a></div>`; };
  MK.avCls = (i) => (i % 3 === 1 ? " g" : i % 3 === 2 ? " y" : "");
  MK.initial = (s) => String(s || "?").replace(/^\s*(นางสาว|นาย|นาง|คุณ)\s*/, "").trim().charAt(0) || "?";

  window.MK = MK;
})();
