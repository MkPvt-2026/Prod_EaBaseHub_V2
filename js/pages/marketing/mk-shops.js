// ============================================================
// mk-shops.js — วิเคราะห์ร้านค้า (18 ธ.ค. 69 · หน้าใหม่)
// ────────────────────────────────────────────────────────────
// ตัวเลข: ร้านที่ซื้อ · ร้านใหม่ · หยุดซื้อเกิน 60 วัน · ยอดเฉลี่ยต่อร้าน
// กราฟ: ยอดตามจังหวัด · ความถี่การซื้อ (90 วัน) · ร้านยอดสูงสุด 10 · กลุ่มร้าน (บน 20%) · เงินสด/เครดิต · เข้าร้าน/ไม่ได้เข้า
// ตาราง: ร้านที่ยอดลดลงมาก (3 เดือนล่าสุด เทียบ 3 เดือนก่อน)
// จังหวัด: จับคู่ sales_data.customer_code กับ shops.shop_code (ร้านที่ไม่มีรหัสในระบบ → "ไม่ทราบจังหวัด")
// ?shop=<customer_code> → แสดงการ์ดร้านนั้นด้านบน (จากช่องค้นหา)
// ============================================================
(function () {
  "use strict";
  const { $, esc, baht, int, delta, ymd, addD, addM, fromYmd, thD, thDY, TH_M } = MK;
  let anchor = null, seq = 0, lastRows = [];
  const focusShop = new URLSearchParams(location.search).get("shop");
  const UNKNOWN = "ไม่ทราบจังหวัด";

  async function load() {
    const my = ++seq;
    const R = MK.range(MK.filter.period, anchor);
    const sales = MK.filter.sales || null;
    const prov = $("provSel") ? $("provSel").value : "";
    MK.showRange(R);
    $("mkPage").classList.add("is-loading");
    try {
      const m6from = addM(anchor, -5);
      const [cCur, cPrev, c90, months, span, master, repsR, reps180, c6] = await Promise.all([
        MK.q("mk_by_customer", R.a, R.b, sales), MK.q("mk_by_customer", R.pa, R.pb, sales),
        MK.q("mk_by_customer", ymd(addD(anchor, -89)), ymd(anchor), sales),
        MK.q("mk_customer_months", ymd(m6from), ymd(anchor), sales),
        MK.customerSpan(sales, anchor),
        MK.master(), MK.reports(R.from, R.to), MK.reports(addD(anchor, -179), anchor),
        MK.q("mk_by_customer", ymd(m6from), ymd(anchor), sales),
      ]);
      if (my !== seq) return;

      const shopOf = (code) => master.shopByCode.get(String(code || "").trim());
      const provOf = (code) => { const s = shopOf(code); return (s && s.province) || UNKNOWN; };
      fillProv(master, cCur);
      const inProv = (c) => !prov || provOf(c.customer_code) === prov;

      const buyers = cCur.filter((c) => c.amount > 0 && inProv(c));
      const buyersP = cPrev.filter((c) => c.amount > 0 && inProv(c));
      const amt = buyers.reduce((s, c) => s + c.amount, 0), amtP = buyersP.reduce((s, c) => s + c.amount, 0);
      const avg = buyers.length ? amt / buyers.length : 0, avgP = buyersP.length ? amtP / buyersP.length : 0;
      const spanF = span.filter(inProv);
      const isNew = (s, a, b) => s.first >= a && s.first <= b;
      const nNew = spanF.filter((s) => isNew(s, R.a, R.b)).length, nNewP = spanF.filter((s) => isNew(s, R.pa, R.pb)).length;
      const d60 = ymd(addD(anchor, -60)), d365 = ymd(addD(anchor, -365));
      const stopped = spanF.filter((s) => s.last < d60 && s.last >= d365);
      const totalShops = master.shops.filter((s) => (!s.status || String(s.status).toLowerCase() === "active") && (!prov || (s.province || UNKNOWN) === prov)).length;
      const approx = span.some((s) => s.approx);

      $("kpis").innerHTML = `
        <div class="kp"><small>ร้านที่ซื้อ${esc(R.label)}</small><b>${int(buyers.length)}</b><i>${totalShops ? `จากร้านในระบบ ${int(totalShops)}` : "&nbsp;"}</i></div>
        <div class="kp"${approx ? ' title="ยังไม่ได้ติดตั้ง SQL: นับจากยอดขาย 13 เดือนล่าสุด"' : ""}><small>ร้านใหม่ (ซื้อครั้งแรก)</small><b>${int(nNew)}</b><i class="${nNew >= nNewP ? "up" : "dn"}">${nNew >= nNewP ? "▲" : "▼"} ${int(Math.abs(nNew - nNewP))} จากช่วงก่อน</i></div>
        <div class="kp${stopped.length ? " o" : ""}"><small>หยุดซื้อเกิน 60 วัน</small><b>${int(stopped.length)}</b><i>เคยซื้อในรอบ 1 ปี · ควรให้เซลเข้าเยี่ยม</i></div>
        <div class="kp"><small>ยอดเฉลี่ยต่อร้าน</small><b>${int(avg)}</b>${delta(avg, avgP)}</div>`;

      // จังหวัด
      const pm = new Map(); buyers.forEach((c) => { const p = provOf(c.customer_code); pm.set(p, (pm.get(p) || 0) + c.amount); });
      const provRows = [...pm].map(([name, v]) => ({ name, v })).sort((a, b) => (a.name === UNKNOWN) - (b.name === UNKNOWN) || b.v - a.v).slice(0, 8);
      $("byProv").innerHTML = MK.hbars(provRows);

      // ความถี่ 90 วัน
      const B = [["1 วัน", 1, 1], ["2–3", 2, 3], ["4–6", 4, 6], ["7–10", 7, 10], ["มากกว่า 10", 11, 1e9]];
      const f90 = c90.filter((c) => c.amount > 0 && inProv(c));
      MK.draw($("freq"), (w) => MK.cols(w, B.map(([name, a, b]) => ({ name, v: f90.filter((c) => c.days >= a && c.days <= b).length })), { h: 190, fmt: (v) => int(v) + " ร้าน" }));

      // 10 อันดับ
      const sorted = buyers.slice().sort((a, b) => b.amount - a.amount);
      $("top10").innerHTML = MK.hbars(sorted.slice(0, 10).map((c) => ({ name: c.customer_name || c.customer_code, v: c.amount, sub: c.sales_name, href: `?shop=${encodeURIComponent(c.customer_code)}` })), { rank: true });

      // กลุ่มร้าน
      if (sorted.length >= 5) {
        const n20 = Math.max(1, Math.round(sorted.length * 0.2)), n50 = Math.max(n20 + 1, Math.round(sorted.length * 0.5));
        const s = (a, b) => sorted.slice(a, b).reduce((t, c) => t + c.amount, 0);
        const top = s(0, n20), mid = s(n20, n50), low = s(n50, sorted.length);
        $("paretoTxt").textContent = `ร้าน 20% แรก (${int(n20)} ร้าน) ทำยอด ${Math.round(top / (amt || 1) * 100)}% ของทั้งหมด`;
        $("pareto").innerHTML = MK.split([{ name: "กลุ่มบน 20%", v: top, color: "#3B6FE0" }, { name: "กลุ่มกลาง 30%", v: mid, color: "#93B4F2" }, { name: "กลุ่มล่าง 50%", v: low, color: "#DCE5F7" }]);
      } else { $("paretoTxt").textContent = ""; $("pareto").innerHTML = `<div class="none">ร้านน้อยเกินไปที่จะแบ่งกลุ่ม</div>`; }
      $("payMix").innerHTML = MK.split([{ name: "เงินสด", v: buyers.reduce((t, c) => t + c.cash, 0), color: "#6B93E8" }, { name: "เครดิต", v: buyers.reduce((t, c) => t + c.credit, 0), color: "#C9D6F2" }]);
      const visitedCodes = new Set(MK.visits(repsR).map((v) => master.shopById.get(v.shop_id)).filter(Boolean).map((s) => String(s.shop_code || "").trim()));
      const bv = buyers.filter((c) => visitedCodes.has(String(c.customer_code).trim())).length;
      $("visitMix").innerHTML = MK.split([{ name: "เซลเข้าร้านแล้ว", v: bv, color: "#4CA982" }, { name: "ไม่มีรายงานเข้าร้าน", v: buyers.length - bv, color: "#D7EEE4" }]).replace(/title="[^"]*"/g, "");

      // ร้านที่ยอดลดลง
      const mk = []; for (let i = 5; i >= 0; i--) { const d = addM(anchor, -i); mk.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); }
      const byC = new Map(); months.forEach((r) => { if (!byC.has(r.customer_code)) byC.set(r.customer_code, {}); byC.get(r.customer_code)[r.m] = r.amount; });
      const spanBy = new Map(span.map((s) => [s.customer_code, s]));
      const names = new Map(); [...cCur, ...cPrev, ...c90, ...c6].forEach((c) => { if (!names.has(c.customer_code)) names.set(c.customer_code, c); });
      const lastVisit = new Map(); MK.visits(reps180).forEach((v) => { const s = master.shopById.get(v.shop_id); if (!s || !s.shop_code) return; const k = String(s.shop_code).trim(); if (!lastVisit.has(k) || lastVisit.get(k) < v.day) lastVisit.set(k, v.day); });
      const drops = [];
      byC.forEach((m, code) => {
        if (prov && provOf(code) !== prov) return;
        const vals = mk.map((k) => m[k] || 0);
        const prev3 = vals[0] + vals[1] + vals[2], last3 = vals[3] + vals[4] + vals[5];
        if (prev3 < 3000) return;
        const ch = (last3 - prev3) / prev3 * 100;
        if (ch > -20) return;
        drops.push({ code, vals, last3, ch, lost: prev3 - last3 });
      });
      drops.sort((a, b) => b.lost - a.lost); // ยอดที่หายไปมากสุดก่อน
      lastRows = drops.map((d) => ({ d, c: names.get(d.code) || {}, s: spanBy.get(d.code), lv: lastVisit.get(String(d.code).trim()) }));
      $("drops").innerHTML = lastRows.length ? lastRows.slice(0, 12).map(({ d, c, s, lv }) => `<tr>
          <td><a href="?shop=${encodeURIComponent(d.code)}" style="text-decoration:none"><div class="t">${esc(c.customer_name || d.code)}</div><div class="m">${esc(provOf(d.code))}</div></a></td>
          <td class="nw">${esc(c.sales_name || "—")}</td>
          <td>${MK.spark(d.vals, { color: "var(--s-bad)" })}</td>
          <td class="r nw">${baht(d.last3)}</td>
          <td class="r nw"><span class="dn">${d.ch.toFixed(0)}%</span></td>
          <td class="nw">${s ? thD(fromYmd(s.last)) : "—"}</td>
          <td class="nw">${lv ? thD(fromYmd(lv)) : '<span class="muted">ไม่มีใน 180 วัน</span>'}</td></tr>`).join("")
        : `<tr><td colspan="7" class="empty">ไม่มีร้านที่ยอดลดลงเกิน 20%</td></tr>`;

      if (focusShop) renderShopCard(focusShop, { cCur, months: byC.get(focusShop), mk, span: spanBy.get(focusShop), lv: lastVisit.get(String(focusShop).trim()), name: names.get(focusShop), shop: shopOf(focusShop), R });

      MK.fillSalesSelect(uniqSales(cCur.concat(cPrev)));
      MK.feedSearch({ shops: [...names.values()].map((c) => ({ code: c.customer_code, name: c.customer_name })), sales: uniqSales(cCur) });
      lastExport = { R, buyers, provOf };
    } catch (e) {
      console.error("mk-shops:", e);
      MK.fail($("mkNote"), e); $("mkNote").hidden = false;
    } finally {
      if (my === seq) $("mkPage").classList.remove("is-loading");
    }
  }

  function renderShopCard(code, x) {
    const card = $("shopCard"); card.hidden = false;
    const c = x.cCur.find((r) => r.customer_code === code);
    const vals = x.mk.map((k) => (x.months && x.months[k]) || 0);
    const nm = (x.name && x.name.customer_name) || (x.shop && x.shop.shop_name) || code;
    card.innerHTML = `<div class="hd"><h4>${esc(nm)}</h4><span class="muted" style="font-size:12.5px">รหัส ${esc(code)} · ${esc((x.shop && x.shop.province) || UNKNOWN)} · เซล ${esc((x.name && x.name.sales_name) || "—")}</span><span class="sp"></span><a href="mk-shops.html">ปิด ✕</a></div>
      <div class="k4" style="gap:10px">
        <div class="kp"><small>ยอด${esc(x.R.label)}</small><b>${baht(c ? c.amount : 0)}</b><i>ซื้อ ${int(c ? c.days : 0)} วัน</i></div>
        <div class="kp"><small>ยอด 6 เดือน</small><b>${baht(vals.reduce((a, b) => a + b, 0))}</b><i>${MK.spark(vals, { w: 120, h: 18 })}</i></div>
        <div class="kp"><small>ซื้อล่าสุด</small><b>${x.span ? thDY(fromYmd(x.span.last)) : "—"}</b><i>${x.span ? `ซื้อครั้งแรก ${thDY(fromYmd(x.span.first))}` : "&nbsp;"}</i></div>
        <div class="kp"><small>เซลเข้าร้านล่าสุด</small><b>${x.lv ? thDY(fromYmd(x.lv)) : "—"}</b><i>${x.lv ? "&nbsp;" : "ไม่มีรายงานใน 180 วัน"}</i></div>
      </div>`;
  }

  let lastExport = null;
  function exportCsv() {
    if (!lastExport) return;
    const { R, buyers, provOf } = lastExport;
    MK.csv(`ร้านค้า_${R.a}_${R.b}`, ["รหัสลูกค้า", "ร้านค้า", "จังหวัด", "เซล", "ยอดขาย", "กำไร", "เงินสด", "เครดิต", "จำนวนวันที่ซื้อ", "ซื้อล่าสุด"],
      buyers.slice().sort((a, b) => b.amount - a.amount).map((c) => [c.customer_code, c.customer_name, provOf(c.customer_code), c.sales_name, c.amount.toFixed(2), c.profit.toFixed(2), c.cash.toFixed(2), c.credit.toFixed(2), c.days, c.last_date]));
  }

  const uniqSales = (rows) => { const m = new Map(); rows.forEach((r) => { if (r.sales_code && !m.has(r.sales_code)) m.set(r.sales_code, { code: r.sales_code, name: r.sales_name }); }); return [...m.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), "th")); };
  let provFilled = false;
  function fillProv(master, cCur) {
    if (provFilled) return; provFilled = true;
    const set = new Set(master.shops.map((s) => s.province).filter(Boolean));
    const sel = $("provSel");
    sel.innerHTML = `<option value="">ทุกจังหวัด</option>` + [...set].sort((a, b) => a.localeCompare(b, "th")).map((p) => `<option>${esc(p)}</option>`).join("") + `<option>${UNKNOWN}</option>`;
  }

  async function init() {
    MK.filterBar($("mkFilter"), { sales: true, extra: `<select class="sel" id="provSel" aria-label="จังหวัด"><option value="">ทุกจังหวัด</option></select>`, excel: exportCsv }, load);
    $("provSel").addEventListener("change", load);
    await MK.shell("store");
    try { anchor = await MK.latestDate(); } catch (e) { anchor = new Date(); }
    $("kpis").innerHTML = Array.from({ length: 4 }, () => `<div class="kp">${MK.skel(2)}</div>`).join("");
    load();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
