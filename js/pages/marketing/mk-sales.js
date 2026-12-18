// ============================================================
// mk-sales.js — ผลงานเซล (18 ธ.ค. 69 · หน้าใหม่)
// ────────────────────────────────────────────────────────────
// ตัวเลข: ยอดขายรวมทีม · เซลที่มียอด · ร้านต่อเซล · เข้าร้านต่อเซล
// กราฟแท่งคู่: ยอดแต่ละคน ช่วงนี้ vs ช่วงก่อน
// ตาราง: ยอด · เทียบช่วงก่อน · กำไร% · ร้านที่ซื้อ · เข้าร้าน · เข้าแล้วซื้อ
// เซลในยอดขาย (sales_name) ↔ โปรไฟล์ (display_name) จับคู่ด้วยชื่อ — คนที่จับคู่ไม่ได้ ช่องเข้าร้านแสดง "—"
// ?sales=<sales_code> → ไฮไลต์แถวของเซลคนนั้น
// ============================================================
(function () {
  "use strict";
  const { $, esc, baht, int, pct, delta } = MK;
  let anchor = null, seq = 0, lastExport = null;
  const focus = new URLSearchParams(location.search).get("sales");

  async function load() {
    const my = ++seq;
    const R = MK.range(MK.filter.period, anchor);
    MK.showRange(R);
    $("mkPage").classList.add("is-loading");
    try {
      const [sCur, sPrev, master, reps, cCur] = await Promise.all([
        MK.q("mk_by_sales", R.a, R.b, null), MK.q("mk_by_sales", R.pa, R.pb, null),
        MK.master(), MK.reports(R.from, R.to), MK.q("mk_by_customer", R.a, R.b, null),
      ]);
      if (my !== seq) return;
      const prevBy = new Map(sPrev.map((s) => [s.sales_code, s]));
      const spMap = MK.salesProfileMap(master, sCur.concat(sPrev));
      const visits = MK.visits(reps);

      // ร้านที่ซื้อของแต่ละเซล (รหัสลูกค้า)
      const buyBy = new Map(); cCur.forEach((c) => { if (c.amount <= 0) return; if (!buyBy.has(c.sales_code)) buyBy.set(c.sales_code, new Set()); buyBy.get(c.sales_code).add(String(c.customer_code).trim()); });
      const rows = sCur.filter((s) => s.amount || s.shops).map((s) => {
        const p = spMap.get(s.sales_code), prev = prevBy.get(s.sales_code);
        let nv = null, conv = null;
        if (p) {
          const mine = visits.filter((v) => v.sale_id === String(p.id));
          nv = mine.length;
          const codes = new Set(mine.map((v) => master.shopById.get(v.shop_id)).filter(Boolean).map((x) => String(x.shop_code || "").trim()).filter(Boolean));
          const buy = buyBy.get(s.sales_code) || new Set();
          conv = codes.size ? [...codes].filter((c) => buy.has(c)).length / codes.size * 100 : null;
        }
        return { code: s.sales_code, name: s.sales_name || s.sales_code, amount: s.amount, prev: prev ? prev.amount : 0, profit: s.profit, shops: s.shops, visits: nv, conv };
      }).sort((a, b) => b.amount - a.amount);

      const tot = rows.reduce((t, r) => t + r.amount, 0), totP = sPrev.reduce((t, r) => t + r.amount, 0);
      const active = rows.filter((r) => r.amount > 0).length;
      const people = [...master.people.values ? master.people.values() : []].filter((p) => /^sales?$/i.test(String(p.role || "")) && (!p.status || String(p.status).toLowerCase() === "active")).length;
      const withV = rows.filter((r) => r.visits != null);
      $("kpis").innerHTML = `
        <div class="kp"><small>ยอดขายรวมทีม</small><b>${baht(tot)}</b>${delta(tot, totP)}</div>
        <div class="kp"><small>เซลที่มียอด${esc(R.label)}</small><b>${int(active)}${people ? ` / ${int(people)}` : ""}</b><i>${people && people > active ? `${int(people - active)} คนยังไม่มียอด` : "&nbsp;"}</i></div>
        <div class="kp"><small>ร้านที่ซื้อต่อเซล (เฉลี่ย)</small><b>${active ? int(rows.reduce((t, r) => t + r.shops, 0) / active) : "–"}</b><i>ร้าน</i></div>
        <div class="kp"><small>เข้าร้านต่อเซล (เฉลี่ย)</small><b>${withV.length ? int(withV.reduce((t, r) => t + r.visits, 0) / withV.length) : "–"}</b><i>จากรายงานเข้าร้าน</i></div>`;

      MK.draw($("vg"), (w) => MK.vgroup(w, rows.slice(0, Math.max(4, Math.min(12, Math.floor(w / 80)))).map((r) => ({ name: String(r.name).split(" ")[0], cur: r.amount, prev: r.prev })), { h: 220 }));

      const mx = Math.max(1, ...rows.map((r) => r.amount));
      $("tbl").innerHTML = rows.length ? rows.map((r, i) => `<tr${r.code === focus ? ' style="background:var(--soft)"' : ""}>
          <td><div class="who"><div class="av${MK.avCls(i)}">${esc(MK.initial(r.name))}</div><span class="t">${esc(r.name)}</span></div></td>
          <td class="nw"><span class="bar" style="width:${(r.amount / mx * 120).toFixed(0)}px"></span>${int(r.amount)}</td>
          <td class="r nw">${r.prev ? `<span class="${r.amount >= r.prev ? "up" : "dn"}">${r.amount >= r.prev ? "▲" : "▼"} ${Math.abs((r.amount - r.prev) / r.prev * 100).toFixed(1)}%</span>` : '<span class="muted">ใหม่</span>'}</td>
          <td class="r pf">${pct(r.profit, r.amount).toFixed(1)}%</td>
          <td class="r">${int(r.shops)}</td>
          <td class="r">${r.visits == null ? '<span class="muted" title="จับคู่ชื่อเซลกับบัญชีผู้ใช้ไม่ได้">—</span>' : int(r.visits)}</td>
          <td class="r">${r.conv == null ? '<span class="muted">—</span>' : r.conv.toFixed(0) + "%"}</td></tr>`).join("")
        : `<tr><td colspan="7" class="empty">ยังไม่มียอดขายในช่วงนี้</td></tr>`;
      const unmatched = rows.filter((r) => r.visits == null).length;
      $("foot").textContent = `เข้าแล้วซื้อ = ร้านที่เซลมีรายงานเข้าร้าน แล้วมียอดซื้อในช่วงเดียวกัน${unmatched ? ` · ${unmatched} คนจับคู่ชื่อในยอดขายกับบัญชีผู้ใช้ไม่ได้ จึงไม่มีข้อมูลเข้าร้าน` : ""}`;
      if (focus) { const tr = [...$("tbl").children].find((x) => x.style.background); if (tr) tr.scrollIntoView({ block: "center" }); }

      MK.feedSearch({ sales: rows.map((r) => ({ code: r.code, name: r.name })) });
      lastExport = { R, rows };
    } catch (e) {
      console.error("mk-sales:", e);
      MK.fail($("mkNote"), e); $("mkNote").hidden = false;
    } finally {
      if (my === seq) $("mkPage").classList.remove("is-loading");
    }
  }

  function exportCsv() {
    if (!lastExport) return;
    const { R, rows } = lastExport;
    MK.csv(`ผลงานเซล_${R.a}_${R.b}`, ["รหัสเซล", "เซล", "ยอดขาย", "ยอดช่วงก่อน", "กำไร", "อัตรากำไร %", "ร้านที่ซื้อ", "เข้าร้าน", "เข้าแล้วซื้อ %"],
      rows.map((r) => [r.code, r.name, r.amount.toFixed(2), r.prev.toFixed(2), r.profit.toFixed(2), pct(r.profit, r.amount).toFixed(1), r.shops, r.visits ?? "", r.conv == null ? "" : r.conv.toFixed(0)]));
  }

  async function init() {
    MK.filterBar($("mkFilter"), { sales: false, excel: exportCsv }, load);
    await MK.shell("people");
    try { anchor = await MK.latestDate(); } catch (e) { anchor = new Date(); }
    $("kpis").innerHTML = Array.from({ length: 4 }, () => `<div class="kp">${MK.skel(2)}</div>`).join("");
    load();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
