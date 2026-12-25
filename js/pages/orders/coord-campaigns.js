// =====================================================
// coord-campaigns.js — แคมเปญสะสมยอด (ประสานงานขาย) · 25 ธ.ค. 69
//   เลือกร้านเข้า/ไม่เข้าแคมเปญ → ดูว่าแต่ละร้านถึงขั้นไหน
//   เห็นและกดได้เฉพาะร้านของเซลที่ดูแล + เซลที่ยังไม่มีผู้ดูแล (ตรวจซ้ำใน sql/migrations/031)
//   ?id=<campaign id> → เปิดแคมเปญนั้นเลย · กติกาขั้นอยู่ที่ js/components/campaign-core.js
// =====================================================
(function () {
  "use strict";
  const C = EaCampaign, $ = (id) => document.getElementById(id);
  const MAX = 200; // แสดงทีละไม่เกินนี้ ที่เหลือใช้ค้นหา
  const TABS = { joined: "เข้าแล้ว", none: "ยังไม่เลือก", declined: "ไม่เข้า" };
  const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>';

  let list = [], last = null, seg = "open";
  let cur = null, rows = [], unmatched = 0, tab = "joined", step = "", zone = "";
  let editing = null; // ร้านที่เปิดกล่องแก้อยู่

  const inTab = (t) => rows.filter((r) => (r.status || "none") === t);
  const isOpen = () => cur && !cur.ended;

  function drawList() {
    const of = (s) => list.filter((c) => c.ended === (s === "ended"));
    [...$("cgSeg").children].forEach((b) => {
      b.classList.toggle("on", b.dataset.s === seg);
      b.textContent = `${b.dataset.s === "open" ? "เปิดอยู่" : "จบแล้ว"} ${of(b.dataset.s).length}`;
    });
    $("cgList").innerHTML = of(seg).map((c) => `<div class="cs-it${cur && cur.id === c.id ? " on" : ""}" data-id="${c.id}" role="button" tabindex="0"><b>${C.esc(c.name)}</b><span>${C.period(c)}</span><span>เข้าแล้ว ${c.joined} ร้าน</span></div>`).join("")
      || `<div class="ke-empty">${seg === "open" ? "ยังไม่มีแคมเปญที่เปิดอยู่" : "ยังไม่มีแคมเปญที่จบแล้ว"}</div>`;
  }

  async function open(c) {
    cur = c; rows = []; step = zone = ""; editing = null;
    drawList();
    if (!c) { $("cgDet").innerHTML = '<div class="ke-empty">ผู้จัดการยังไม่ได้เปิดแคมเปญ</div>'; return; }
    history.replaceState(null, "", `?id=${c.id}`);
    $("cgDet").innerHTML = '<div class="ke-empty">กำลังโหลด...</div>';
    try {
      const d = await C.rpc("camp_shops", { p_id: c.id });
      if (cur !== c) return;
      rows = d.rows; unmatched = d.unmatched;
      tab = inTab("joined").length || c.ended ? "joined" : "none";
      drawDetail();
    } catch (e) {
      if (cur !== c) return;
      console.error(e);
      $("cgDet").innerHTML = `<div class="ke-empty">โหลดไม่สำเร็จ: ${C.esc(e.message)}<br><br><button type="button" class="btn" data-retry>ลองใหม่</button></div>`;
    }
  }

  function drawDetail() {
    $("cgDet").innerHTML = `
      <div><div class="cs-hd"><h2>${C.esc(cur.name)}</h2></div>
        <div class="cg-sub">${C.period(cur)} (${C.left(cur)}) · ${last ? `นับจากบิล Express ถึง ${C.day(last)}` : "ยังไม่มียอดจาก Express"}</div>
        ${C.rules(cur)}</div>
      <div class="cg-bar"><div class="kb-seg" id="cgTabs"></div><span class="sp"></span>
        <select id="cgStep" aria-label="ขั้น">${C.stepOptions(cur)}</select>
        <select id="cgZone" aria-label="เขต"><option value="">ทุกเขต</option><option value="bkk">กทม.${cur.bkk_metro ? " + ปริมณฑล" : ""}</option><option value="up">ต่างจังหวัด</option></select></div>
      <div class="cg-tb" id="cgTb"></div>`;
    drawRows();
  }

  function pickTable(show) {
    const say = tab === "none";
    return `<table class="cm-t"><thead><tr><th>ร้าน</th><th>เซล</th><th class="r">${cur.count_mode === "order" ? C.qtyHead(cur) : `ซื้อแล้ว (${C.esc(cur.unit)})`}</th><th></th></tr></thead><tbody>${show.map((r) => `<tr data-id="${C.esc(r.id)}">
      <td class="cm-s"><b>${C.esc(r.name)}</b><span>${C.esc(r.province || "ไม่ระบุจังหวัด")}</span>${C.warn(r) ? `<em>${C.warn(r)}</em>` : ""}</td><td>${C.esc(C.first(r.sale) || "-")}</td><td class="r">${C.num(r.qty)}</td>
      <td class="r">${!isOpen() ? "" : (say ? '<button type="button" class="btn g" data-set="declined">ไม่เข้า</button>' : '<button type="button" class="btn g" data-set="">ยังไม่เลือก</button>') + '<button type="button" class="btn p" data-set="joined">เข้าแคมเปญ</button>'}</td></tr>`).join("")}</tbody></table>`;
  }

  function drawRows() {
    $("cgTabs").innerHTML = Object.entries(TABS).map(([k, t]) => `<button type="button" data-t="${k}" class="${k === tab ? "on" : ""}">${t} ${inTab(k).length}</button>`).join("");
    $("cgStep").hidden = tab !== "joined";
    const all = C.filter(cur, inTab(tab), { step: tab === "joined" ? step : "", zone, q: $("czSearch").value });
    const show = all.slice(0, MAX), box = $("cgTb");
    const empty = inTab(tab).length ? "ไม่พบร้านที่ค้นหา" : { joined: "ยังไม่มีร้านที่เข้าแคมเปญ", none: "เลือกครบทุกร้านแล้ว", declined: "ไม่มีร้านที่ไม่เข้า" }[tab];
    box.innerHTML = (!all.length ? `<div class="ke-empty">${empty}</div>`
      : tab === "joined" ? C.table(cur, show, isOpen() ? (r) => `<button type="button" class="cg-more" data-edit aria-label="แก้ ${C.esc(r.name)}">${DOTS}</button>` : null)
      : pickTable(show))
      + (all.length > MAX ? `<div class="cg-ft">แสดง ${MAX} จาก ${all.length} ร้าน พิมพ์ชื่อร้านด้านบนเพื่อค้นหา</div>` : "")
      + (tab === "none" && unmatched ? `<div class="cg-ft">มีอีก ${unmatched} รหัสลูกค้าใน Express ที่ซื้อแล้ว แต่ไม่ตรงกับร้านในแอป จึงยังไม่อยู่ในรายการ</div>` : "");
  }

  // บันทึกแล้วค่อยเปลี่ยนบนจอ
  async function setShop(r, status, oldPct, btn, msg) {
    const c = cur;
    await eaBusy.run(btn, "", async () => {
      try {
        await C.rpc("camp_set_shop", { p_id: c.id, p_shop_id: r.id, p_status: status || null, p_old_pct: oldPct || null });
        c.joined += (status === "joined") - (r.status === "joined");
        r.status = status || null; r.old_pct = oldPct || null;
        soToast(msg);
      } catch (e) { console.error(e); soToast("บันทึกไม่สำเร็จ: " + e.message, "err"); }
    });
    if (cur !== c) { drawList(); return; }
    const y = $("cgTb").scrollTop;
    drawList(); drawRows();
    $("cgTb").scrollTop = y;
  }

  function edit(r) {
    editing = r;
    $("cgDlgT").textContent = r.name;
    const rules = cur.old_rules || [];
    $("cgOldBox").hidden = !rules.length;
    $("cgOld").innerHTML = '<option value="">ไม่มี</option>' + [...new Set(rules.map((x) => Number(x.old)))].map((p) => `<option value="${p}">${p}%</option>`).join("");
    $("cgOld").value = r.old_pct ? String(Number(r.old_pct)) : "";
    $("cgDlg").showModal();
  }

  function bind() {
    $("cgSeg").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.dataset.s === seg) return;
      seg = b.dataset.s;
      const first = list.find((c) => c.ended === (seg === "ended"));
      if (first) open(first); else drawList();
    });
    const pick = (e) => { const it = e.target.closest(".cs-it"); if (it) open(list.find((c) => c.id === it.dataset.id)); };
    $("cgList").addEventListener("click", pick);
    $("cgList").addEventListener("keydown", (e) => { if (e.key === "Enter") pick(e); });
    $("cgDet").addEventListener("click", (e) => {
      const t = e.target.closest("[data-t]"), set = e.target.closest("[data-set]");
      if (e.target.closest("[data-retry]")) return open(cur);
      if (t) { tab = t.dataset.t; drawRows(); $("cgTb").scrollTop = 0; return; }
      const tr = e.target.closest("tr[data-id]"), r = tr && rows.find((x) => x.id === tr.dataset.id);
      if (r && set) {
        const s = set.dataset.set;
        setShop(r, s, r.old_pct, set, s === "joined" ? `${r.name} เข้าแคมเปญแล้ว` : s ? `${r.name} ไม่เข้าแคมเปญ` : "ย้ายกลับไปยังไม่เลือกแล้ว");
      } else if (r && e.target.closest("[data-edit]")) edit(r);
    });
    $("cgDet").addEventListener("change", (e) => {
      if (e.target.id === "cgStep") step = e.target.value;
      else if (e.target.id === "cgZone") zone = e.target.value;
      else return;
      drawRows();
    });
    $("czSearch").addEventListener("input", () => { if ($("cgTb")) drawRows(); });
    $("cgClose").addEventListener("click", () => $("cgDlg").close());
    $("cgOld").addEventListener("change", () => setShop(editing, "joined", $("cgOld").value, null, "บันทึกส่วนลดเดิมแล้ว"));
    $("cgOut").addEventListener("click", async () => { const r = editing; await setShop(r, "", r.old_pct, $("cgOut"), `เอา ${r.name} ออกแล้ว`); $("cgDlg").close(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) { e.preventDefault(); $("czSearch").focus(); }
    });
  }

  async function init() {
    await soWaitForSupabase();
    await protectPage(["admin", "salesCoordinator"]);
    const me = await soLoadMe();
    if (!me) return;
    czInitShell(me);
    bind();
    const d = await C.rpc("camp_list");
    list = d.items.filter((c) => c.status !== "draft"); last = d.last;
    const id = new URLSearchParams(location.search).get("id");
    const first = list.find((c) => c.id === id) || list.find((c) => !c.ended) || null;
    if (first && first.ended) seg = "ended";
    await open(first);
  }
  init().catch((e) => {
    console.error(e);
    $("cgList").innerHTML = "";
    $("cgDet").innerHTML = `<div class="ke-empty">โหลดไม่สำเร็จ: ${C.esc(e.message)}</div>`;
  });
})();
