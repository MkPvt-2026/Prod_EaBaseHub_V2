// ============================================================
// marketingHome.js — หน้าแรกการตลาด = ภาพรวมการขาย (18 ธ.ค. 69 · เขียนใหม่)
// ────────────────────────────────────────────────────────────
// ตัวเลข 5 ช่อง · ยอดขายสะสมรายวัน (เทียบช่วงก่อน) · ยอดตามเซล · เงินสด/เครดิต
// สินค้าขายดี · ร้านยอดสูงสุด · งานอื่น ๆ (เฉพาะที่ role เปิดได้)
// ข้อมูล: sales_data (ผ่าน mk-core.js) + reports (นับการเข้าร้าน)
// Manager ใช้หน้านี้เป็นหน้าแรกด้วย (roleConfig.js ROLE_HOME) — งานอนุมัติของ Manager อยู่ใน "งานอื่น ๆ"
// ============================================================
(function () {
  "use strict";
  const { $, esc, baht, int, pct, delta, ymd } = MK;
  let anchor = null, seq = 0;

  // ---- ยอดขายรายเดือน 12 เดือนล่าสุด เทียบเดือนเดียวกันปีก่อน (ไม่ขึ้นกับตัวเลือกช่วงเวลา · ขึ้นกับเซลที่เลือก) ----
  // เดือนล่าสุดยังไม่ครบเดือน → เทียบกับปีก่อนแค่วันที่ 1 ถึงวันเดียวกัน
  async function loadMonthly(sales, my) {
    const el = $("monthly");
    try {
      const end = anchor || new Date();
      const endY = end.getFullYear(), endM = end.getMonth(), endD = end.getDate();
      const from = new Date(endY - 2, endM + 1, 1); // 24 เดือน
      const rows = await MK.q("mk_daily", ymd(from), ymd(end), sales);
      if (my !== seq) return;
      const byM = new Map();
      rows.forEach((r) => {
        const [y, m, d] = String(r.d).slice(0, 10).split("-").map(Number);
        const k = y * 12 + (m - 1);
        const lastPrevYear = k === (endY - 1) * 12 + endM;
        if (lastPrevYear && d > endD) return; // เทียบช่วงเดียวกันของเดือนล่าสุด
        byM.set(k, (byM.get(k) || 0) + (r.amount || 0));
      });
      const out = [];
      for (let i = 11; i >= 0; i--) {
        const k = endY * 12 + endM - i, y = Math.floor(k / 12), m = k % 12;
        const last = i === 0;
        out.push({ name: MK.TH_M[m] + (last ? "*" : ""), title: `${MK.TH_M[m]} ${y + 543}${last ? ` (1–${endD})` : ""}`,
          cur: byM.get(k) || 0, prev: byM.get(k - 12) || 0, curLabel: `ปี ${y + 543}`, prevLabel: `ปี ${y + 542}` });
      }
      $("monLg").innerHTML = `<span><i class="sq" style="background:var(--s0)"></i>ปีก่อน</span><span><i class="sq" style="background:var(--s1)"></i>12 เดือนล่าสุด</span>`;
      $("monNote").textContent = `บาท · *${MK.TH_M[endM]} ถึงวันที่ ${endD} เทียบช่วงเดียวกันปีก่อน`;
      MK.draw(el, (w) => MK.vgroup(w, out, { h: 220 }));
    } catch (e) {
      console.error(e);
      if (my === seq) el.innerHTML = `<div class="none">โหลดยอดรายเดือนไม่สำเร็จ</div>`;
    }
  }

  async function load() {
    const my = ++seq;
    const R = MK.range(MK.filter.period, anchor);
    const sales = MK.filter.sales || null;
    MK.showRange(R);
    $("mkPage").classList.add("is-loading");
    try {
      const [dCur, dPrev, sCur, cCur, cPrev, pCur, master, reps] = await Promise.all([
        MK.q("mk_daily", R.a, R.b, sales), MK.q("mk_daily", R.pa, R.pb, sales),
        MK.q("mk_by_sales", R.a, R.b, null),
        MK.q("mk_by_customer", R.a, R.b, sales), MK.q("mk_by_customer", R.pa, R.pb, sales),
        MK.q("mk_by_product", R.a, R.b, sales),
        MK.master(), MK.reports(R.from, R.to),
      ]);
      if (my !== seq) return;
      noteRpc();
      const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
      const amt = sum(dCur, "amount"), amtP = sum(dPrev, "amount"), prof = sum(dCur, "profit");
      const buyers = cCur.filter((c) => c.amount > 0), buyersP = cPrev.filter((c) => c.amount > 0);
      const avg = buyers.length ? amt / buyers.length : 0, avgP = buyersP.length ? amtP / buyersP.length : 0;

      // การเข้าร้าน (เซลที่เลือก → เฉพาะของเซลคนนั้น)
      const spMap = MK.salesProfileMap(master, sCur);
      let visits = MK.visits(reps);
      if (sales) { const p = spMap.get(sales); visits = p ? visits.filter((v) => v.sale_id === String(p.id)) : []; }
      const visitedCodes = new Set(visits.map((v) => master.shopById.get(v.shop_id)).filter(Boolean).map((s) => String(s.shop_code || "").trim()).filter(Boolean));
      const buyerCodes = new Set(buyers.map((c) => String(c.customer_code).trim()));
      const conv = visitedCodes.size ? [...visitedCodes].filter((c) => buyerCodes.has(c)).length / visitedCodes.size * 100 : null;
      const shopsVisited = new Set(visits.map((v) => v.shop_id)).size;

      const salesLink = (k) => `/pages/marketing/${k}`;
      $("kpis").innerHTML = `
        <a class="kp" href="${salesLink("mk-sales.html")}"><small>ยอดขาย${esc(R.label)}</small><b>${baht(amt)}</b>${delta(amt, amtP, { suffix: " จากช่วงก่อน" })}</a>
        ${MK.SHOW_PROFIT ? `<div class="kp"><small>กำไรขั้นต้น</small><b>${baht(prof)}</b><i>อัตรากำไร ${pct(prof, amt).toFixed(1)}%</i></div>`
          : `<div class="kp"><small>ขายเครดิต</small><b>${baht(sum(dCur, "credit"))}</b><i>${pct(sum(dCur, "credit"), sum(dCur, "cash") + sum(dCur, "credit")).toFixed(0)}% ของยอดขาย</i></div>`}
        <a class="kp" href="${salesLink("mk-shops.html")}"><small>ร้านที่ซื้อ</small><b>${int(buyers.length)}</b>${buyersP.length ? `<i class="${buyers.length >= buyersP.length ? "up" : "dn"}">${buyers.length >= buyersP.length ? "▲" : "▼"} ${int(Math.abs(buyers.length - buyersP.length))} ร้าน</i>` : "<i>ไม่มีข้อมูลช่วงก่อน</i>"}</a>
        <div class="kp"><small>ยอดเฉลี่ยต่อร้าน</small><b>${int(avg)}</b>${delta(avg, avgP)}</div>
        <a class="kp" href="/pages/reports/reportTracker.html"><small>เข้าร้าน${esc(R.label)}</small><b>${int(visits.length)}</b><i>${conv == null ? `${int(shopsVisited)} ร้าน` : `ร้านที่เข้าแล้วซื้อ ${conv.toFixed(0)}%`}</i></a>`;

      // เส้นสะสม
      const cur = MK.fillDays(R.from, R.to, dCur), prev = MK.fillDays(R.prevFrom, R.prevTo, dPrev);
      const dayOnly = MK.filter.period === "month" || MK.filter.period === "lastmonth";
      $("lineLg").innerHTML = `<span><i style="background:var(--s1)"></i>${esc(R.label)}</span><span><i style="background:var(--s-prev)"></i>${esc(R.cmp)}</span>`;
      MK.draw($("line"), (w) => MK.lineCum(w, cur, prev, { h: 210, dayOnly }));
      loadMonthly(sales, my);

      // เซล
      const sRows = sCur.filter((s) => s.amount).sort((a, b) => b.amount - a.amount).slice(0, 6)
        .map((s) => ({ name: s.sales_name || s.sales_code, v: s.amount, href: `/pages/marketing/mk-sales.html?sales=${encodeURIComponent(s.sales_code)}` }));
      $("bySales").innerHTML = MK.hbars(sRows);
      $("payMix").innerHTML = MK.split([{ name: "เงินสด", v: sum(dCur, "cash"), color: "#6B93E8" }, { name: "เครดิต", v: sum(dCur, "credit"), color: "#C9D6F2" }]);

      $("topProducts").innerHTML = MK.hbars(pCur.filter((p) => p.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 6)
        .map((p) => ({ name: p.product_name || p.product_code, v: p.amount, href: `/pages/marketing/mk-products.html?product=${encodeURIComponent(p.product_code)}` })), { rank: true });
      $("topShops").innerHTML = MK.hbars(buyers.sort((a, b) => b.amount - a.amount).slice(0, 6)
        .map((c) => ({ name: c.customer_name || c.customer_code, v: c.amount, sub: c.sales_name, href: `/pages/marketing/mk-shops.html?shop=${encodeURIComponent(c.customer_code)}` })), { rank: true });

      MK.fillSalesSelect(sCur.filter((s) => s.sales_code).sort((a, b) => b.amount - a.amount).map((s) => ({ code: s.sales_code, name: s.sales_name })));
      MK.feedSearch({
        sales: sCur.map((s) => ({ code: s.sales_code, name: s.sales_name })),
        shops: cCur.map((c) => ({ code: c.customer_code, name: c.customer_name })),
        products: pCur.map((p) => ({ code: p.product_code, name: p.product_name })),
      });
    } catch (e) {
      console.error("marketingHome:", e);
      MK.fail($("mkNote"), e); $("mkNote").hidden = false;
    } finally {
      if (my === seq) $("mkPage").classList.remove("is-loading");
    }
  }

  function noteRpc() {
    if (MK.rpcReady === false && !sessionStorage.getItem("mk-rpc-hint")) {
      $("mkNote").innerHTML = `<div class="mk-note">หน้านี้คำนวณยอดขายในเครื่อง ช่วงเวลายาว ๆ อาจโหลดช้า · ให้ผู้ดูแลระบบรัน <b>sql/marketing_dashboard.sql</b> ใน Supabase เพื่อให้เร็วขึ้น</div>`;
      $("mkNote").hidden = false;
      sessionStorage.setItem("mk-rpc-hint", "1");
    }
  }

  // ---- แอปรวม (บนสุดของหน้าแรก) — ชุดเดียวกับหน้าแรกแอดมิน ----
  // แสดงเฉพาะแอปที่ role เปิดได้ (roleConfig.js) · เรียงกลุ่มตามความสำคัญ
  // จัดกลุ่มเป็นแถว ไม่ตัดกลุ่มกลางแถว และเลือกจำนวนคอลัมน์ที่ทำให้แถวเต็มชิดขอบทั้งสองข้างมากที่สุด
  // ✏️ เพิ่ม/แก้แอป → แก้ HOME_APPS ที่เดียว [ชื่อ, ไอคอน Material Symbols, สี, หน้า, หน้าอื่นที่นับเป็นแอปนี้ (ตัวเลขแจ้งเตือน)]
  const HOME_APPS = [
    { area: "ดูแลทีม", g: "วิเคราะห์การขาย", items: [
      ["ยอดขายรวม", "pie_chart", "#4F46E5", "/pages/marketing/mk-total.html"],
      ["วิเคราะห์ร้านค้า", "storefront", "#0D9488", "/pages/marketing/mk-shops.html"],
      ["ผลงานเซล", "groups", "#16A34A", "/pages/marketing/mk-sales.html"],
      ["วิเคราะห์สินค้า", "inventory_2", "#EA580C", "/pages/marketing/mk-products.html"],
      ["ภาพรวมทีม", "leaderboard", "#7C3AED", "/pages/dashboard/managerDashboard.html"],
    ] },
    { area: "ดูแลทีม", g: "งานอนุมัติ", items: [
      ["งานอนุมัติ", "approval", "#2563EB", "/pages/marketing/mk-approvals.html"],
      ["อนุมัติราคาพิเศษ", "price_check", "#D97706", "/pages/forms/special-price-manager.html"],
      ["อนุมัติเปิดร้าน", "domain_add", "#0891B2", "/pages/forms/new-shop-manager.html"],
      ["อนุมัติวงเงิน", "credit_score", "#0369A1", "/pages/forms/credit-limit-approval.html"],
    ] },
    { area: "ดูแลทีม", g: "ทีมขาย / การตลาด", items: [
      ["รายงานเข้าร้านของทีม", "assignment_turned_in", "#4F46E5", "/pages/reports/reportTracker.html"],
      ["ประชาสัมพันธ์", "celebration", "#DB2777", "/pages/marketing/announcements.html"],
      ["นำเข้ายอดขาย", "upload_file", "#475569", "/pages/components/importData.html"],
      ["ภาพรวม QC", "monitoring", "#DC2626", "/pages/dashboard/QcDashboard.html"],
    ] },
    { area: "งานขายของฉัน", g: "ร้านค้า & ขาย", items: [
      ["ร้านค้าของฉัน", "storefront", "#0D9488", "/pages/forms/shopUser.html"],
      ["ใบสั่งขาย", "shopping_cart", "#2563EB", "/pages/orders/my-orders.html"],
      ["รายงานเยี่ยมร้าน", "edit_document", "#16A34A", "/pages/reports/report.html"],
      ["แผนงาน / ผลงาน", "event_note", "#65A30D", "/pages/forms/formPlan.html"],
      ["ยอดขายของฉัน", "bar_chart", "#4F46E5", "/pages/marketing/marketingHome.html?scope=mine"],
      ["แจ้งเคลม", "report", "#DC2626", "/pages/forms/formClaim.html"],
    ] },
    { area: "งานขายของฉัน", g: "ขออนุมัติ / เอกสาร", items: [
      ["ขอเปิดร้านใหม่", "add_business", "#0891B2", "/pages/forms/new-shop-sale.html"],
      ["ขอราคาพิเศษ", "sell", "#EA580C", "/pages/forms/special-price-sale.html"],
      ["ขอวงเงินชั่วคราว", "credit_card", "#0369A1", "/pages/forms/credit-limit-sale.html"],
      ["เบิกเงิน / ฟอร์ม", "receipt_long", "#D97706", "/pages/forms/formHub.html"],
    ] },
    { area: "งานขายของฉัน", g: "สื่อสาร", items: [
      ["แจ้งเตือน", "notifications", "#7C3AED", "/pages/components/notifications.html"],
      ["ข้อความ", "chat", "#DB2777", "/pages/dashboard/messages-New.html"],
    ] },
  ];
  const TILE_MIN = 94; // ความกว้างขั้นต่ำของแอป 1 ช่อง (px)

  function packApps(groups, n) {
    // แบ่งกลุ่มที่ยาวเกิน n · วางกลุ่มลงแถว (ไม่ตัดกลุ่ม) · คืน { rows, waste }
    const parts = [];
    groups.forEach((g) => { for (let i = 0; i < g.items.length; i += n) parts.push({ area: g.area, g: g.g, items: g.items.slice(i, i + n), cont: i > 0 }); });
    const rows = [];
    parts.forEach((p) => {
      const r = rows.find((x) => x.area === p.area && x.used + p.items.length <= n);
      if (r) { r.parts.push(p); r.used += p.items.length; } else rows.push({ area: p.area, parts: [p], used: p.items.length });
    });
    rows.forEach((r) => r.parts.sort((a, b) => groups.findIndex((g) => g.g === a.g) - groups.findIndex((g) => g.g === b.g)));
    const waste = rows.reduce((s, r) => s + (n - r.used), 0);
    return { rows, waste };
  }

  function renderApps() {
    const box = $("mkApps");
    const groups = HOME_APPS.map((G) => ({ area: G.area, g: G.g, items: G.items.filter((a) => a[3] !== location.pathname && MK.canOpen(a[3])) }))
      .filter((G) => G.items.length);
    if (!groups.length) { box.hidden = true; return; }
    box.hidden = false;
    const draw = () => {
      const w = box.clientWidth - 32; // padding ซ้ายขวา
      const max = Math.max(4, Math.floor(w / TILE_MIN)), total = groups.reduce((s, G) => s + G.items.length, 0);
      let best = null;
      for (let n = Math.min(max, total); n >= Math.max(4, Math.ceil(max * 0.55)); n--) {
        const p = packApps(groups, n), rowsN = p.rows.length;
        const score = p.waste + rowsN * 4; // แถวน้อยสำคัญกว่า · เท่ากันเลือกคอลัมน์มากกว่า // ช่องว่างน้อยสุดก่อน แล้วจำนวนแถวน้อย
        if (!best || score < best.score) best = { n, score, ...p };
      }
      const tile = (a) => `<a class="mk-app-t" href="${esc(a[3])}" style="--c:${a[2]}"><span class="ic"><span class="material-symbols-outlined" aria-hidden="true">${esc(a[1])}</span><b class="n" data-ea-key="${esc([a[3]].concat(a[4] || []).join("|"))}" hidden></b></span><span class="t">${esc(a[0])}</span></a>`;
      box.style.setProperty("--cols", best.n);
      // แถวที่ไม่เต็ม (ยกเว้นแถวสุดท้าย) → ขยายกลุ่มท้ายแถวให้ชิดขอบขวา
      best.rows.forEach((r, i) => { r.parts.forEach((p) => (p.span = p.items.length)); const lastOfArea = i === best.rows.length - 1 || best.rows[i + 1].area !== r.area; if (!lastOfArea || r.used >= best.n * 0.75) r.parts[r.parts.length - 1].span += best.n - r.used; });
      let lastArea = "";
      box.innerHTML = best.rows.map((r) => { const ar = r.parts[0].area !== lastArea ? (lastArea = r.parts[0].area, `<div class="mk-area">${esc(lastArea)}</div>`) : ""; return ar + `<div class="mk-app-row">${r.parts.map((p) =>
        `<div class="mk-app-g" style="grid-column:span ${p.span}"><div class="gh">${p.cont ? "" : esc(p.g)}</div><div class="gi" style="grid-template-columns:repeat(${p.items.length},minmax(0,1fr))">${p.items.map(tile).join("")}</div></div>`).join("")}</div>`; }).join("");
    };
    let lastW = 0, t;
    const redraw = () => { const w = box.clientWidth; if (w && w !== lastW) { lastW = w; draw(); } };
    redraw();
    new ResizeObserver(() => { clearTimeout(t); t = setTimeout(redraw, 120); }).observe(box);
  }

  async function init() {
    MK.filterBar($("mkFilter"), { sales: true }, load);
    // มาจากเมนู "ยอดขายของฉัน" (?scope=mine) → หน้าเดียวกัน แต่ซ่อนกล่องแอป ให้เห็นยอดทันที
    const mineView = new URLSearchParams(location.search).get("scope") === "mine";
    const me = await MK.shell(mineView ? "mychart" : "home");
    const h = new Date().getHours();
    if (mineView) {
      $("hello").textContent = "ยอดขายของฉัน";
      document.querySelector(".mk-top h1, header h1") && (document.querySelector(".mk-top h1, header h1").textContent = "ยอดขายของฉัน");
      $("mkApps").hidden = true;
      $("mkScope")?.remove(); // หน้านี้ล็อกไว้ที่ "ของฉัน" · ดูทีมได้ที่ภาพรวมการขาย
      document.title = "ยอดขายของฉัน | EABaseHub";
    } else {
      $("hello").textContent = `${h < 12 ? "สวัสดีตอนเช้า" : h < 17 ? "สวัสดี" : "สวัสดีตอนเย็น"} ${String(me.name || "").split(" ")[0]}`.trim();
      // โปรไฟล์ + ปฏิทินด้านขวา (mk-home-side.js) — ใส่ก่อนวาดกล่องแอป กล่องแอปจะได้วัดความกว้างที่เหลือถูก
      if (!MK.isExec()) await MK.homeSide().catch((e) => console.warn("homeSide:", e));
      renderApps();
    }
    try {
      anchor = await MK.latestDate();
      $("helloSub").textContent = `${mineView ? "ยอดจากรหัสเซลของคุณใน Express" : "ภาพรวมการขาย"} · ข้อมูลยอดขายถึง ${MK.thDY(anchor)} (นำเข้าล่าสุด)`;
    } catch (e) {
      anchor = new Date();
      $("helloSub").textContent = "ภาพรวมการขาย";
    }
    $("kpis").innerHTML = Array.from({ length: 5 }, () => `<div class="kp">${MK.skel(2)}</div>`).join("");
    load();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
