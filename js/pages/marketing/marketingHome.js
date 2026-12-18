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

  function renderApps() {
    const list = MK.APPS.filter((a) => MK.canOpen(a.href, a.roles));
    $("apps").innerHTML = list.map((a) => `<a href="${a.href}"><span class="ic" style="background:${a.bg};color:${a.fg}">${MK.icon(a.k)}</span>${esc(a.label)}</a>`).join("") || `<span class="muted">—</span>`;
  }

  async function init() {
    MK.filterBar($("mkFilter"), { sales: true }, load);
    const me = await MK.shell("home");
    const h = new Date().getHours();
    $("hello").textContent = `${h < 12 ? "สวัสดีตอนเช้า" : h < 17 ? "สวัสดี" : "สวัสดีตอนเย็น"} ${String(me.name || "").split(" ")[0]}`.trim();
    renderApps();
    try {
      anchor = await MK.latestDate();
      $("helloSub").textContent = `ภาพรวมการขาย · ข้อมูลยอดขายถึง ${MK.thDY(anchor)} (นำเข้าล่าสุด)`;
    } catch (e) {
      anchor = new Date();
      $("helloSub").textContent = "ภาพรวมการขาย";
    }
    $("kpis").innerHTML = Array.from({ length: 5 }, () => `<div class="kp">${MK.skel(2)}</div>`).join("");
    load();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
