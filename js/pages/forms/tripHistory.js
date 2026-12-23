// =====================================================
// tripHistory.js — ประวัติ / พิมพ์ย้อนหลัง (23 ธ.ค. 69)
// 1 แถว = 1 ทริปของตัวเอง: แผนการเดินทาง (trips) + ใบเดินทางจริงที่อ้างอิงแผนนั้น (actuals.ref_plan_id)
// ใบเดินทางจริงที่ไม่ได้อ้างอิงแผน แสดงเป็นแถวของตัวเอง · หน้านี้อ่านอย่างเดียว ไม่แก้ข้อมูล
// ตัวเอกสาร A4 อยู่ที่ trip-docs.js
// =====================================================
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const { escHtml, fmtMoney } = TripDocs;
  const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
  const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

  let rows = [];               // [{ key, plan, actuals, start, end }]
  const picked = new Set();    // key ที่ติ๊กเลือก
  let docRow = null, opener = null;

  document.addEventListener("DOMContentLoaded", async () => {
    $("thYear").addEventListener("change", () => { fillMonths(); picked.clear(); render(); });
    $("thMonth").addEventListener("change", () => { picked.clear(); render(); });
    $("thList").addEventListener("click", onListClick);
    $("thList").addEventListener("change", onPick);
    $("thClear").addEventListener("click", () => { picked.clear(); render(); });
    $("thPrint").addEventListener("click", () => printRows(visible().filter((r) => picked.has(r.key))));
    $("thDocPrint").addEventListener("click", () => docRow && printRows([docRow]));
    $("thDocClose").addEventListener("click", closeDoc);
    $("thDoc").addEventListener("click", (e) => { if (e.target.id === "thDoc") closeDoc(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDoc(); });
    await load();
  });

  // ---------- โหลด ----------
  async function load() {
    $("thList").innerHTML = `<p class="ex-msg">กำลังโหลด...</p>`;
    try {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (!session) { location.href = "/pages/auth/login.html"; return; }
      const mine = (table) => supabaseClient.from(table).select("*").eq("user_id", session.user.id).order("start_date", { ascending: false });
      const [t, a] = await Promise.all([mine("trips"), mine("actuals")]);
      if (t.error) throw t.error;
      if (a.error) throw a.error;
      build((t.data || []).filter((p) => p.is_latest !== false), (a.data || []).filter((x) => x.status !== "draft"));
      fillYears();
      render();
    } catch (e) {
      console.error("tripHistory:", e);
      $("thList").innerHTML = `<p class="ex-msg">โหลดประวัติไม่สำเร็จ: ${escHtml(e.message)}<button type="button" class="ex-pbtn" data-act="reload">ลองใหม่</button></p>`;
    }
  }
  function build(plans, actuals) {
    const ids = new Set(plans.map((p) => String(p.id)));
    rows = plans.map((p) => ({ key: `p${p.id}`, plan: p, actuals: actuals.filter((a) => String(a.ref_plan_id) === String(p.id)), start: p.start_date, end: p.end_date }));
    actuals.filter((a) => !ids.has(String(a.ref_plan_id))).forEach((a) => rows.push({ key: `a${a.id}`, plan: null, actuals: [a], start: a.start_date, end: a.end_date }));
    rows.sort((x, y) => String(y.start || "").localeCompare(String(x.start || "")));
  }

  // ---------- ตัวกรอง ----------
  const yearOf = (r) => String(r.start || "").slice(0, 4);
  const monthOf = (r) => String(r.start || "").slice(5, 7);
  const opt = (v, t) => `<option value="${v}">${t}</option>`;
  function fillYears() {
    const ys = [...new Set(rows.map(yearOf).filter(Boolean))];
    $("thYear").innerHTML = opt("", "ทุกปี") + ys.map((y) => opt(y, `ปี ${+y + 543}`)).join("");
    const now = String(new Date().getFullYear());
    $("thYear").value = ys.includes(now) ? now : "";
    $("thYear").disabled = $("thMonth").disabled = !rows.length;
    fillMonths();
  }
  function fillMonths() {
    const y = $("thYear").value, keep = $("thMonth").value;
    const ms = [...new Set(rows.filter((r) => !y || yearOf(r) === y).map(monthOf).filter(Boolean))].sort();
    $("thMonth").innerHTML = opt("", "ทุกเดือน") + ms.map((m) => opt(m, MONTHS[+m - 1])).join("");
    $("thMonth").value = ms.includes(keep) ? keep : "";
  }
  function visible() {
    const y = $("thYear").value, m = $("thMonth").value;
    return rows.filter((r) => (!y || yearOf(r) === y) && (!m || monthOf(r) === m));
  }

  // ---------- แสดง ----------
  function period(s, e) {
    const p = (d) => { const [y, m, dd] = String(d || "").slice(0, 10).split("-").map(Number); return dd ? { y: String(y + 543).slice(-2), m: MON[m - 1], d: dd } : null; };
    const a = p(s), b = p(e);
    if (!a) return "ไม่ระบุวันที่";
    if (!b || s === e) return `${a.d} ${a.m} ${a.y}`;
    if (a.y !== b.y) return `${a.d} ${a.m} ${a.y} – ${b.d} ${b.m} ${b.y}`;
    return a.m === b.m ? `${a.d}–${b.d} ${b.m} ${b.y}` : `${a.d} ${a.m} – ${b.d} ${b.m} ${b.y}`;
  }
  function provinces(r) {
    if (!r.plan) return "–";
    const list = [...new Set(TripDocs.planRowsOf(r.plan).rows.map((t) => t.to).filter((x) => x && x !== "จังหวัด"))];
    return list.length ? escHtml(list.join(", ")) : "–";
  }
  const actualTotal = (a) => (a.grand_total != null ? Number(a.grand_total) || 0 : TripDocs.expenseTotal(a));
  function render() {
    const list = visible();
    $("thCount").textContent = rows.length ? `${list.length} ทริป` : "";
    if (!list.length) {
      $("thList").innerHTML = `<p class="ex-msg">${rows.length ? "ไม่มีทริปในช่วงที่เลือก" : "ยังไม่มีเอกสารที่ส่งเข้าระบบ"}</p>`;
      renderBar(); return;
    }
    const icon = `<span class="material-symbols-outlined">print</span>`;
    $("thList").innerHTML = `<table>
      <thead><tr><th class="c-ck"><label class="ex-ck"><input type="checkbox" id="thAll" aria-label="เลือกทั้งหมด"></label></th><th>วันเดินทาง</th><th>ไปจังหวัด</th><th class="r">เบิกล่วงหน้า</th><th class="r">ใช้จริง</th><th><span hidden>พิมพ์</span></th></tr></thead>
      <tbody>${list.map((r) => {
        const when = period(r.start, r.end);
        return `<tr data-key="${escHtml(r.key)}">
          <td class="c-ck"><label class="ex-ck"><input type="checkbox" data-pick aria-label="เลือกทริป ${when}"></label></td>
          <td><button type="button" class="ex-open" data-act="open">${when}<small>${r.plan ? escHtml(r.plan.doc_no || "ไม่มีเลขที่") : "ไม่ได้อ้างอิงแผน"}</small></button></td>
          <td>${provinces(r)}</td>
          <td class="r">${r.plan ? fmtMoney(TripDocs.planAdvance(r.plan)) : "–"}</td>
          <td class="r">${r.actuals.length ? fmtMoney(r.actuals.reduce((s, a) => s + actualTotal(a), 0)) : "–"}</td>
          <td><div class="ex-acts">
            ${r.plan ? `<button type="button" class="ex-pbtn" data-act="plan">${icon}แผน</button>` : ""}
            ${r.actuals.length
              ? `<button type="button" class="ex-pbtn" data-act="actual">${icon}ใบเดินทางจริง${r.actuals.length > 1 ? ` (${r.actuals.length})` : ""}</button>`
              : `<a class="ex-pbtn is-todo" href="/pages/forms/formActual.html?plan=${encodeURIComponent(r.plan.id)}" title="ทำใบเดินทางจริงของทริปนี้">ยังไม่ได้ทำใบจริง</a>`}
          </div></td></tr>`;
      }).join("")}</tbody></table>`;
    renderBar();
  }
  function renderBar() {
    const list = visible(), n = list.filter((r) => picked.has(r.key)).length;
    $("thBar").hidden = !n;
    $("thSel").textContent = `เลือกแล้ว ${n} ทริป`;
    $("thList").querySelectorAll("tr[data-key]").forEach((tr) => { tr.querySelector("[data-pick]").checked = picked.has(tr.dataset.key); });
    const all = $("thAll"); if (all) all.checked = n > 0 && n === list.length;
  }

  // ---------- เลือก / กด ----------
  function onPick(e) {
    if (e.target.id === "thAll") visible().forEach((r) => (e.target.checked ? picked.add(r.key) : picked.delete(r.key)));
    else if (e.target.matches("[data-pick]")) {
      const k = e.target.closest("tr").dataset.key;
      if (e.target.checked) picked.add(k); else picked.delete(k);
    }
    renderBar();
  }
  function onListClick(e) {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "reload") { load(); return; }
    if (e.target.closest("a, label")) return;
    const r = rows.find((x) => x.key === e.target.closest("tr[data-key]")?.dataset.key);
    if (!r) return;
    if (act === "plan") TripDocs.print([TripDocs.plan(r.plan)], { title: title(r), auto: true });
    else if (act === "actual") TripDocs.print(r.actuals.map((a) => TripDocs.actual(a, r.plan)), { title: title(r), auto: true });
    else openDoc(r);
  }

  // ---------- เอกสาร ----------
  const title = (r) => `${r.plan?.doc_no || "ใบเดินทางจริง"} ${period(r.start, r.end)}`;
  const docsOf = (r) => [r.plan && TripDocs.plan(r.plan), ...r.actuals.map((a) => TripDocs.actual(a, r.plan))].filter(Boolean);
  function printRows(list) {
    if (!list.length) return;
    TripDocs.print(list.flatMap(docsOf), { title: list.length === 1 ? title(list[0]) : `เอกสารเดินทาง ${list.length} ทริป`, auto: true });
  }
  function openDoc(r) {
    docRow = r; opener = document.activeElement;
    $("thDocTitle").textContent = title(r);
    $("thDocBody").innerHTML = docsOf(r).map((h) => `<div class="a4-page">${h}</div>`).join("");
    $("thDoc").style.display = "flex";
    $("thDoc").scrollTop = 0;
    $("thDocPrint").focus();
  }
  function closeDoc() {
    if (!docRow) return;
    docRow = null;
    $("thDoc").style.display = "none";
    opener?.focus?.();
  }
})();
