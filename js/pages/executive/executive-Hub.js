// ============================================================
// executive-Hub.js — หน้าหลักผู้บริหาร (25 ธ.ค. 69 · เขียนใหม่ ชุดเดียวกับหน้าแรก Manager)
// ────────────────────────────────────────────────────────────
// แอปทั้งหมด (ตัวเลขแดง = งานรออนุมัติแยกประเภท) · โปรไฟล์ + ปฏิทิน (mk-home-side.js)
// ยอดขาย 3 ช่อง · ยอดขายรายเดือนเทียบปีก่อน · งานที่รออนุมัตินานสุด
// ข้อมูล: sales_data (ผ่าน mk-core.js) · งานอนุมัติ (executive-rules.js กติกาเดียวกับหน้าอนุมัติ)
//
// ✏️ เพิ่ม / ลบ / แก้แอป → แก้ที่ EXEC_APPS ที่เดียว
//    [ชื่อ, ไอคอน Material Symbols, สี, หน้า, ประเภทงานที่นับเป็นตัวเลข ("all" = ทุกประเภท)]
//    แอปที่ role เปิดไม่ได้จะถูกซ่อนเอง (roleConfig.js)
// ============================================================
(function () {
  "use strict";
  const { $, esc, baht, int, delta, ymd } = MK;
  const APPROVAL = "/pages/executive/executive-Approval.html";
  const DAY = 86400000;
  const LATE_DAYS = 3;  // รอตั้งแต่กี่วันขึ้นไป = ตัวเลขสีส้ม
  const WAIT_ROWS = 4;  // จำนวนงานรออนุมัติที่แสดงในหน้านี้

  const EXEC_APPS = [
    { g: "วิเคราะห์การขาย", items: [
      ["ภาพรวมการขาย", "bar_chart", "#4F46E5", "/pages/marketing/marketingHome.html"],
      ["วิเคราะห์ธุรกิจ", "query_stats", "#2563EB", "/pages/executive/executive-Analysis.html"],
      ["วิเคราะห์ร้านค้า", "storefront", "#0D9488", "/pages/marketing/mk-shops.html"],
      ["ผลงานเซล", "groups", "#16A34A", "/pages/marketing/mk-sales.html"],
      ["วิเคราะห์สินค้า", "inventory_2", "#EA580C", "/pages/marketing/mk-products.html"],
    ] },
    { g: "งานอนุมัติ", items: [
      ["รออนุมัติทั้งหมด", "approval", "#2563EB", `${APPROVAL}?status=pending`, "all"],
      ["ราคาพิเศษ", "sell", "#D97706", `${APPROVAL}?type=special_price&status=pending`, "special_price"],
      ["วงเงินชั่วคราว", "credit_score", "#0369A1", `${APPROVAL}?type=temp_credit_limit&status=pending`, "temp_credit_limit"],
      ["เคลมสินค้า", "report", "#DC2626", `${APPROVAL}?type=claim&status=pending`, "claim"],
      ["เปิดร้านใหม่", "add_business", "#0891B2", `${APPROVAL}?type=new_area_shop&status=pending`, "new_area_shop"],
      ["ประวัติอนุมัติ", "history", "#475569", APPROVAL],
    ] },
    { g: "รายงาน / สื่อสาร", items: [
      ["งานค้าง & ทีมขาย", "space_dashboard", "#7C3AED", "/pages/executive/executive-Dashboard.html"],
      ["สรุปการเข้าร้าน", "pin_drop", "#4F46E5", "/pages/executive/executiveHome.html"],
      ["รายงานของทีม", "assignment_turned_in", "#16A34A", "/pages/reports/reportTracker.html"],
      ["ข้อความ", "chat", "#DB2777", "/pages/dashboard/messages-New.html"],
    ] },
  ];

  // ---------- แอป ----------
  function renderApps() {
    const groups = EXEC_APPS.map((G) => ({ g: G.g, items: G.items.filter((a) => MK.canOpen(a[3].split("?")[0])) })).filter((G) => G.items.length);
    const tile = (a) => `<a class="mk-app-t" href="${esc(a[3])}" style="--c:${a[2]}"><span class="ic"><span class="material-symbols-outlined" aria-hidden="true">${esc(a[1])}</span>${a[4] ? `<b class="n" data-type="${esc(a[4])}" hidden></b>` : ""}</span><span class="t">${esc(a[0])}</span></a>`;
    const box = $("mkApps");
    box.classList.add("ex-apps");
    box.innerHTML = groups.map((G) => `<div class="mk-app-g"><div class="gh">${esc(G.g)}</div><div class="gi">${G.items.map(tile).join("")}</div></div>`).join("");
    MK.searchPages = groups.flatMap((G) => G.items.map((a) => ({ t: a[0], s: G.g, href: a[3] })));
  }

  // ---------- งานรออนุมัติ ----------
  const waitedDays = (r) => Math.max(0, Math.floor((Date.now() - execArrivedAt(r)) / DAY));

  function waitRow(r) {
    const type = (EXEC_TYPE[execNormType(r.request_type)] || {}).label || "คำขอ";
    const who = r.request_by_name || r.requester_name || r.sale_name;
    const d = waitedDays(r);
    const sub = [r.request_title !== r.shop_name && r.request_title, who && `ผู้ขอ ${who}`].filter(Boolean).join(" · ");
    return `<a href="/pages/executive/executive-ApprovalDoc.html?id=${encodeURIComponent(r.id)}${r._legacy ? "&src=claim" : ""}">
      <b>${esc([type, r.shop_name].filter(Boolean).join(" · "))}</b><span class="${d >= LATE_DAYS ? "late" : ""}">${d ? `${d} วัน` : "วันนี้"}</span><small>${esc(sub)}</small></a>`;
  }

  async function loadPending() {
    try {
      const { pending } = await loadExecApprovals();
      const count = { all: pending.length };
      pending.forEach((r) => { const t = execNormType(r.request_type); count[t] = (count[t] || 0) + 1; });
      document.querySelectorAll("#mkApps .n").forEach((el) => {
        const n = count[el.dataset.type] || 0;
        el.hidden = !n; el.textContent = n > 99 ? "99+" : n; el.title = `รออนุมัติ ${n} รายการ`;
      });
      setExecNavBadge(pending.length); // ตัวเลขบนเมนูซ้าย
      const oldest = pending.length ? waitedDays(pending[0]) : 0; // เรียงจากรอนานสุดแล้ว
      $("helloSub").textContent = pending.length ? `หน้าหลัก · มีงานรออนุมัติ ${pending.length} รายการ${oldest ? ` รอนานสุด ${oldest} วัน` : ""}` : "หน้าหลัก · ไม่มีงานรออนุมัติ";
      $("exWait").innerHTML = pending.length ? pending.slice(0, WAIT_ROWS).map(waitRow).join("") : '<div class="none">ไม่มีงานรออนุมัติ</div>';
    } catch (e) {
      console.error("งานรออนุมัติ:", e);
      $("helloSub").textContent = "หน้าหลัก";
      $("exWait").innerHTML = '<div class="none">โหลดงานรออนุมัติไม่สำเร็จ</div>';
    }
  }

  // ปฏิทิน: วันที่มีงานมาถึงขั้นผู้บริหาร (รวมงานที่ตัดสินไปแล้ว)
  // งานที่ขอไว้ก่อนเดือนนี้แต่เพิ่งผ่านขั้นก่อนหน้า ก็นับ จึงดึงย้อนหลังเผื่อ 60 วัน
  async function arrivedDays(from, to) {
    const run = (sel) => MK.fetchAll(() => supabaseClient.from("approval_requests").select(sel)
      .gte("created_at", MK.addD(from, -60).toISOString()).lt("created_at", MK.addD(to, 1).toISOString())
      .order("id", { ascending: true }));
    const sel = await execApprovalSelect();
    const rows = execRebuildLight(await run(sel).catch((e) => { if (sel === "*") throw e; return run("*"); }));
    const a = ymd(from), b = ymd(to);
    return new Set(rows.filter(execAtStage).map((r) => ymd(execArrivedAt(r))).filter((d) => d >= a && d <= b));
  }

  // ---------- ยอดขาย ----------
  async function loadSales() {
    $("kpis").innerHTML = Array.from({ length: 3 }, () => `<div class="kp">${MK.skel(2)}</div>`).join("");
    try {
      const end = await MK.latestDate(); // วันที่ล่าสุดที่นำเข้ายอดขาย
      const Y = end.getFullYear(), M = end.getMonth(), D = end.getDate();
      const R = MK.range("month", end), RY = MK.range("year", end);
      const [days, cCur, cPrev] = await Promise.all([
        MK.q("mk_daily", ymd(new Date(Y - 2, M + 1, 1)), R.b, null), // 24 เดือน ครอบคลุมยอดสะสมปีก่อนด้วย
        MK.q("mk_by_customer", R.a, R.b, null), MK.q("mk_by_customer", R.pa, R.pb, null),
      ]);
      const sum = (a, b) => days.reduce((s, r) => (r.d >= a && r.d <= b ? s + (r.amount || 0) : s), 0);
      const buyers = (rows) => rows.filter((c) => c.amount > 0).length;
      const n = buyers(cCur), np = buyers(cPrev);
      const yearCur = sum(RY.a, RY.b), monthCur = sum(R.a, R.b);
      $("kpis").innerHTML = `
        <a class="kp" href="/pages/marketing/marketingHome.html"><small>ยอดขายเดือนนี้ (ถึง ${esc(MK.thD(end))})</small><b>${baht(monthCur)}</b>${delta(monthCur, sum(R.pa, R.pb), { suffix: " จากช่วงก่อน" })}</a>
        <a class="kp" href="/pages/marketing/marketingHome.html"><small>ยอดขายสะสมปี ${Y + 543}</small><b>${baht(yearCur)}</b>${delta(yearCur, sum(RY.pa, RY.pb), { suffix: " จากปีก่อน", none: "ไม่มีข้อมูลปีก่อน" })}</a>
        <a class="kp" href="/pages/marketing/mk-shops.html"><small>ร้านที่ซื้อเดือนนี้</small><b>${int(n)}</b>${n && n === np ? "<i>เท่ากับช่วงก่อน</i>" : np ? `<i class="${n >= np ? "up" : "dn"}">${n >= np ? "▲" : "▼"} ${int(Math.abs(n - np))} ร้าน</i>` : "<i>ไม่มีข้อมูลช่วงก่อน</i>"}</a>`;

      // 12 เดือนล่าสุด เทียบเดือนเดียวกันปีก่อน · เดือนล่าสุดยังไม่ครบ → เทียบถึงวันเดียวกัน (เหมือนหน้าภาพรวมการขาย)
      const bars = [];
      for (let i = 11; i >= 0; i--) {
        const m = new Date(Y, M - i, 1), y = m.getFullYear(), k = m.getMonth();
        const span = (yy) => [ymd(new Date(yy, k, 1)), ymd(i ? new Date(yy, k + 1, 0) : new Date(yy, k, Math.min(D, new Date(yy, k + 1, 0).getDate())))];
        bars.push({ name: MK.TH_M[k] + (i ? "" : "*"), title: `${MK.TH_M[k]} ${y + 543}${i ? "" : ` (1–${D})`}`, cur: sum(...span(y)), prev: sum(...span(y - 1)), curLabel: `ปี ${y + 543}`, prevLabel: `ปี ${y + 542}` });
      }
      $("monLg").innerHTML = '<span><i class="sq" style="background:var(--s0)"></i>ปีก่อน</span><span><i class="sq" style="background:var(--s1)"></i>12 เดือนล่าสุด</span>';
      $("monNote").textContent = `บาท · *${MK.TH_M[M]} ถึงวันที่ ${D}`;
      MK.draw($("monthly"), (w) => MK.vgroup(w, bars, { h: 240 }));

      // รายชื่อสำหรับช่องค้นหา (โหลดทีหลัง ไม่หน่วงตัวเลข)
      MK.feedSearch({ shops: cCur.concat(cPrev).map((c) => ({ code: c.customer_code, name: c.customer_name })) });
      const [sales, products] = await Promise.all([MK.q("mk_by_sales", R.a, R.b, null), MK.q("mk_by_product", R.a, R.b, null)]).catch(() => [[], []]);
      MK.feedSearch({ sales: sales.map((s) => ({ code: s.sales_code, name: s.sales_name })), products: products.map((p) => ({ code: p.product_code, name: p.product_name })) });
    } catch (e) {
      console.error("ยอดขาย:", e);
      $("kpis").hidden = true;
      $("monthly").innerHTML = '<div class="none">โหลดยอดขายไม่สำเร็จ</div>';
      MK.fail($("mkNote"), e); $("mkNote").hidden = false;
    }
  }

  // มีงานใหม่ / ตัดสินแล้ว → ปรับตัวเลขเอง
  function watch() {
    let t = null;
    try {
      supabaseClient.channel("exec-hub").on("postgres_changes", { event: "*", schema: "public", table: "approval_requests" }, () => { clearTimeout(t); t = setTimeout(loadPending, 1500); }).subscribe();
    } catch (e) { console.warn("exec-hub realtime:", e); }
  }

  async function init() {
    $("mkTopOut").addEventListener("click", () => $("mkLogout").click()); // ปุ่มเดียวกับท้ายเมนูซ้าย (mk-core.js)
    const me = await MK.shell("home", { role: "executive" });
    const h = new Date().getHours();
    $("hello").textContent = `${h < 12 ? "สวัสดีตอนเช้า" : h < 17 ? "สวัสดี" : "สวัสดีตอนเย็น"} ${String(me.name || "").split(" ")[0]}`.trim();
    renderApps();
    MK.homeSide({ days: arrivedDays, dayTip: "มีงานอนุมัติเข้ามา" }).catch((e) => console.warn("homeSide:", e));
    loadPending();
    loadSales();
    watch();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
