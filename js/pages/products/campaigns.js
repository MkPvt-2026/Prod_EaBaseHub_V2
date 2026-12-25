// =====================================================
// products/campaigns.js — แคมเปญสะสมยอด ฝั่งเซล (25 ธ.ค. 69)
//   ดูอย่างเดียว เห็นเฉพาะร้านของตัวเอง (ฐานข้อมูลคัดให้ใน camp_shops · sql/migrations/031)
//   เลือกร้านเข้าแคมเปญทำที่หน้าประสานงานขาย · กติกาขั้นอยู่ที่ js/components/campaign-core.js
// =====================================================
(function () {
  "use strict";
  const C = EaCampaign, list = document.getElementById("cpList"), box = document.getElementById("cpDetail");
  let items = [], last = null, cur = null, rows = [], tab = "joined";

  function drawList() {
    list.innerHTML = items.map((c) => `<button type="button" data-id="${c.id}"${c === cur ? ' aria-current="true"' : ""}>${C.esc(c.name)}<small>${C.period(c)}${c.ended ? " · จบแล้ว" : ""}</small></button>`).join("");
  }

  async function open(c) {
    cur = c; tab = "joined";
    drawList();
    box.innerHTML = '<div class="cp-empty">กำลังโหลด...</div>';
    try {
      const d = await C.rpc("camp_shops", { p_id: c.id });
      if (cur !== c) return;
      rows = d.rows;
      draw();
    } catch (e) {
      if (cur !== c) return;
      fail(e, () => open(c));
    }
  }
  function fail(e, retry) {
    console.error(e);
    box.innerHTML = `<div class="cp-empty">โหลดไม่สำเร็จ: ${C.esc(e.message)}<br><br><button type="button" class="pg-btn">ลองใหม่</button></div>`;
    box.querySelector("button").addEventListener("click", retry);
  }

  function row(r) {
    const w = C.warn(r), unit = C.esc(cur.unit);
    const name = `<div class="cp-n"><b>${C.esc(r.name)}</b><span>${C.esc(r.province || "ไม่ระบุจังหวัด")}</span>${w ? `<em>${w}</em>` : ""}</div>`;
    if (r.status !== "joined") return `<div class="cp-row">${name}<div class="cp-x">${Number(r.qty) ? `ซื้อแล้ว ${C.num(r.qty)} ${unit}` : "ยังไม่มียอด"}</div></div>`;
    const steps = C.stepsFor(cur, r.zone, r.old_pct);
    if (!steps || !steps.length) return `<div class="cp-row">${name}<div class="cp-x">${C.num(r.qty)} ${unit} · ${steps ? "ไม่มีขั้นสำหรับเขตนี้" : "ร้านยังไม่ระบุจังหวัด"}</div></div>`;
    const lv = C.level(steps, Number(r.qty));
    return `<div class="cp-row is-in">${name}<div class="cp-q">${C.num(r.qty)}</div>${C.track(steps, Number(r.qty))}<div class="cp-x">${lv.now ? `<b>${C.esc(lv.now.text)}</b>` : ""}${lv.next ? `อีก ${C.num(lv.need)} ${unit}` : "ครบทุกขั้น"}</div></div>`;
  }

  function draw() {
    const joined = rows.filter((r) => r.status === "joined"), not = rows.filter((r) => r.status !== "joined");
    const show = tab === "joined" ? joined : not;
    box.innerHTML = `<h2>${C.esc(cur.name)}</h2>
      <div class="cp-sub">${C.period(cur)} · ${C.left(cur)}${last ? ` · ยอดถึง ${C.day(last)}` : ""}</div>
      ${C.rules(cur)}
      <div class="cp-seg" role="group" aria-label="ร้าน"><button type="button" data-t="joined" aria-pressed="${tab === "joined"}">เข้าแคมเปญแล้ว ${joined.length}</button><button type="button" data-t="not" aria-pressed="${tab !== "joined"}">ยังไม่เข้า ${not.length}</button></div>
      <div>${show.map(row).join("") || `<div class="cp-empty">${tab === "joined" ? "ยังไม่มีร้านของคุณในแคมเปญนี้ แจ้งประสานงานขายให้กดเข้าแคมเปญได้" : "ทุกร้านเข้าแคมเปญแล้ว"}</div>`}</div>`;
  }

  list.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) open(items.find((c) => c.id === b.dataset.id)); });
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) { tab = b.dataset.t; draw(); } });

  async function init() {
    try {
      const { profile } = await eaGetMyProfile();
      if (!profile) return; // auth.js พาไปหน้าเข้าสู่ระบบเอง
      document.getElementById("pgBack").href = getDefaultPage(profile.role);
      const d = await C.rpc("camp_list");
      last = d.last;
      items = d.items.filter((c) => c.status !== "draft").sort((a, b) => a.ended - b.ended); // ที่เปิดอยู่ขึ้นก่อน
      if (items.length) open(items[0]);
      else box.innerHTML = '<div class="cp-empty">ตอนนี้ยังไม่มีแคมเปญ</div>';
    } catch (e) { fail(e, init); }
  }
  init();
})();
