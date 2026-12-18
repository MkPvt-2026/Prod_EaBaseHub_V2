// ============================================================
// mk-products.js — วิเคราะห์สินค้า (18 ธ.ค. 69 · หน้าใหม่)
// ────────────────────────────────────────────────────────────
// ตัวเลข: สินค้าที่มียอด · ยอดขาย · อัตรากำไรเฉลี่ย · คืนสินค้า
// กราฟ: ขายดี 10 อันดับ (ยอดเงิน / จำนวน / กำไร) · อัตรากำไรสูงสุด · สินค้าที่คืนบ่อย
// ตาราง: สินค้าที่ลูกค้าสนใจจากรายงานเข้าร้าน (reports.product_id → products.name) เทียบยอดขายจริง
//        จับคู่ชื่อสินค้าในรายงานกับชื่อในยอดขายแบบตัดช่องว่าง — ไม่พบ = "ไม่พบในยอดขาย"
// ?product=<product_code> → แสดงการ์ดสินค้านั้นด้านบน
// ============================================================
(function () {
  "use strict";
  const { $, esc, baht, int, pct, delta, normName } = MK;
  let anchor = null, seq = 0, topBy = "amount", cache = null;
  const focus = new URLSearchParams(location.search).get("product");

  async function load() {
    const my = ++seq;
    const R = MK.range(MK.filter.period, anchor);
    const sales = MK.filter.sales || null;
    MK.showRange(R);
    $("mkPage").classList.add("is-loading");
    try {
      const [pCur, pPrev, master, reps, sList] = await Promise.all([
        MK.q("mk_by_product", R.a, R.b, sales), MK.q("mk_by_product", R.pa, R.pb, sales),
        MK.master(), MK.reports(R.from, R.to), MK.q("mk_by_sales", R.a, R.b, null),
      ]);
      if (my !== seq) return;
      const sold = pCur.filter((p) => p.amount > 0 || p.qty > 0);
      const amt = sold.reduce((t, p) => t + p.amount, 0), prof = sold.reduce((t, p) => t + p.profit, 0);
      const amtP = pPrev.reduce((t, p) => t + p.amount, 0), profP = pPrev.reduce((t, p) => t + p.profit, 0);
      const qty = sold.reduce((t, p) => t + p.qty, 0), ret = pCur.reduce((t, p) => t + p.qty_return, 0);
      const m = pct(prof, amt), mP = pct(profP, amtP), dm = m - mP;
      const soldP = pPrev.filter((p) => p.amount > 0 || p.qty > 0).length;
      $("kpis").innerHTML = `
        <div class="kp"><small>สินค้าที่มียอด</small><b>${int(sold.length)} รายการ</b>${soldP ? `<i>ช่วงก่อน ${int(soldP)} รายการ</i>` : "<i>&nbsp;</i>"}</div>
        <div class="kp"><small>ยอดขาย${esc(R.label)}</small><b>${baht(amt)}</b>${delta(amt, amtP)}</div>
        ${MK.SHOW_PROFIT ? `<div class="kp"><small>อัตรากำไรเฉลี่ย</small><b>${m.toFixed(1)}%</b>${amtP ? `<i class="${dm >= 0 ? "up" : "dn"}">${dm >= 0 ? "▲" : "▼"} ${Math.abs(dm).toFixed(1)} จุด</i>` : "<i>&nbsp;</i>"}</div>`
          : `<div class="kp"><small>จำนวนที่ขาย</small><b>${int(qty)}</b>${delta(qty, pPrev.reduce((t, p) => t + p.qty, 0))}</div>`}
        <div class="kp"><small>คืนสินค้า</small><b>${pct(ret, qty + ret).toFixed(1)}%</b><i>ของจำนวนที่ขาย (${int(ret)} หน่วย)</i></div>`;

      cache = { R, sold, pCur };
      drawTop();

      const top = sold.slice().sort((a, b) => b.amount - a.amount).slice(0, 10);
      if (!MK.SHOW_PROFIT) {
        // แทน "อัตรากำไรสูงสุด" ด้วย "ยอดเพิ่มขึ้นมากสุด" เทียบช่วงก่อน
        const hd = $("margin").previousElementSibling;
        if (hd) hd.innerHTML = `<h4>ยอดเพิ่มขึ้นมากสุด</h4><span class="sp"></span><span class="unit">เทียบ${esc(R.cmp || "ช่วงก่อน")}</span>`;
        const pm = new Map(pPrev.map((p) => [p.product_code, p.amount]));
        $("margin").innerHTML = MK.hbars(sold.map((p) => ({ name: p.product_name || p.product_code, v: p.amount - (pm.get(p.product_code) || 0), href: `?product=${encodeURIComponent(p.product_code)}` }))
          .filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 5), { fmt: (v) => "+" + baht(v), color: "var(--s-ok)", empty: "ไม่มีสินค้าที่ยอดเพิ่มขึ้น" });
      } else $("margin").innerHTML = MK.hbars(top.filter((p) => p.amount > 0).map((p) => ({ name: p.product_name || p.product_code, v: pct(p.profit, p.amount), href: `?product=${encodeURIComponent(p.product_code)}` })).sort((a, b) => b.v - a.v).slice(0, 5),
        { fmt: (v) => v.toFixed(1) + "%", color: "var(--s-ok)" });
      const minQ = Math.max(5, qty / Math.max(1, sold.length) * 0.5);
      $("returns").innerHTML = MK.hbars(pCur.filter((p) => p.qty_return > 0 && p.qty + p.qty_return >= minQ)
        .map((p) => ({ name: p.product_name || p.product_code, v: pct(p.qty_return, p.qty + p.qty_return), href: `?product=${encodeURIComponent(p.product_code)}` }))
        .sort((a, b) => b.v - a.v).slice(0, 5), { fmt: (v) => v.toFixed(1) + "%", color: "var(--s-bad)", empty: "ไม่มีการคืนสินค้าในช่วงนี้" });

      // สินค้าที่สนใจ (รายงานเข้าร้าน)
      let rr = reps.filter((r) => r.product_id != null);
      if (sales) {
        const p = MK.salesProfileMap(master, sList).get(sales);
        rr = p ? rr.filter((r) => String(r.sale_id) === String(p.id)) : [];
      }
      const im = new Map(); rr.forEach((r) => { const k = String(r.product_id); if (!im.has(k)) im.set(k, new Set()); im.get(k).add(String(r.shop_id)); });
      const byName = new Map(); pCur.forEach((p) => byName.set(normName(p.product_name), p));
      const findSale = (name) => {
        const k = normName(name); if (!k) return null;
        if (byName.has(k)) return byName.get(k);
        let best = null; byName.forEach((p, n) => { if (n && (n.includes(k) || k.includes(n)) && (!best || p.amount > best.amount)) best = p; });
        return best;
      };
      const irows = [...im].map(([id, set]) => ({ name: master.products.get(id) || `สินค้า #${id}`, n: set.size })).sort((a, b) => b.n - a.n).slice(0, 12);
      const mxn = Math.max(1, ...irows.map((r) => r.n));
      $("interest").innerHTML = irows.length ? irows.map((r) => { const s = findSale(r.name); return `<tr><td class="t">${esc(r.name)}</td>
          <td class="nw"><span class="bar" style="width:${(r.n / mxn * 90).toFixed(0)}px;background:var(--s-ok)"></span>${int(r.n)} ร้าน</td>
          <td class="r nw">${s ? int(s.amount) : '<span class="chip y">ไม่พบในยอดขาย</span>'}</td></tr>`; }).join("")
        : `<tr><td colspan="3" class="empty">ยังไม่มีรายงานเข้าร้านที่ระบุสินค้าในช่วงนี้</td></tr>`;

      if (focus) renderCard(focus, pCur, pPrev, R);
      MK.fillSalesSelect(sList.filter((s) => s.sales_code).sort((a, b) => b.amount - a.amount).map((s) => ({ code: s.sales_code, name: s.sales_name })));
      MK.feedSearch({ products: pCur.map((p) => ({ code: p.product_code, name: p.product_name })), sales: sList.map((s) => ({ code: s.sales_code, name: s.sales_name })) });
    } catch (e) {
      console.error("mk-products:", e);
      MK.fail($("mkNote"), e); $("mkNote").hidden = false;
    } finally {
      if (my === seq) $("mkPage").classList.remove("is-loading");
    }
  }

  function drawTop() {
    if (!cache) return;
    const k = topBy, fmt = k === "qty" ? int : baht;
    $("top10").innerHTML = MK.hbars(cache.sold.slice().sort((a, b) => b[k] - a[k]).slice(0, 10)
      .map((p) => ({ name: p.product_name || p.product_code, v: p[k], href: `?product=${encodeURIComponent(p.product_code)}` })), { rank: true, fmt });
  }

  function renderCard(code, pCur, pPrev, R) {
    const p = pCur.find((x) => x.product_code === code), q = pPrev.find((x) => x.product_code === code);
    const card = $("prodCard"); card.hidden = false;
    const rank = p ? pCur.filter((x) => x.amount > p.amount).length + 1 : null;
    card.innerHTML = `<div class="hd"><h4>${esc((p || q || {}).product_name || code)}</h4><span class="muted" style="font-size:12.5px">รหัส ${esc(code)}${rank ? ` · อันดับ ${rank} ตามยอดขาย` : ""}</span><span class="sp"></span><a href="mk-products.html">ปิด ✕</a></div>
      <div class="k4" style="gap:10px">
        <div class="kp"><small>ยอดขาย${esc(R.label)}</small><b>${baht(p ? p.amount : 0)}</b>${delta(p ? p.amount : 0, q ? q.amount : 0)}</div>
        <div class="kp"><small>จำนวนที่ขาย</small><b>${int(p ? p.qty : 0)}</b>${delta(p ? p.qty : 0, q ? q.qty : 0)}</div>
        ${MK.SHOW_PROFIT ? `<div class="kp"><small>อัตรากำไร</small><b>${p ? pct(p.profit, p.amount).toFixed(1) : "0"}%</b><i>กำไร ${baht(p ? p.profit : 0)}</i></div>`
          : `<div class="kp"><small>ราคาเฉลี่ยต่อหน่วย</small><b>${p && p.qty ? baht(p.amount / p.qty) : "—"}</b><i>&nbsp;</i></div>`}
        <div class="kp"><small>คืนสินค้า</small><b>${int(p ? p.qty_return : 0)}</b><i>${p && p.qty ? pct(p.qty_return, p.qty + p.qty_return).toFixed(1) + "% ของจำนวนที่ขาย" : "&nbsp;"}</i></div>
      </div>`;
  }

  function exportCsv() {
    if (!cache) return;
    const { R, pCur } = cache;
    MK.csv(`สินค้า_${R.a}_${R.b}`, ["รหัสสินค้า", "สินค้า", "จำนวน", "คืน", "ยอดขาย"].concat(MK.SHOW_PROFIT ? ["กำไร", "อัตรากำไร %"] : []),
      pCur.slice().sort((a, b) => b.amount - a.amount).map((p) => [p.product_code, p.product_name, p.qty, p.qty_return, p.amount.toFixed(2)].concat(MK.SHOW_PROFIT ? [p.profit.toFixed(2), pct(p.profit, p.amount).toFixed(1)] : [])));
  }

  async function init() {
    MK.filterBar($("mkFilter"), { sales: true, excel: exportCsv }, load);
    $("topBy").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      topBy = b.dataset.k; $("topBy").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); drawTop();
    }));
    await MK.shell("box");
    try { anchor = await MK.latestDate(); } catch (e) { anchor = new Date(); }
    $("kpis").innerHTML = Array.from({ length: 4 }, () => `<div class="kp">${MK.skel(2)}</div>`).join("");
    load();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
