// =====================================================
// coord-claims.js — สินค้าส่งเคลม (ประสานงานขาย · ดูอย่างเดียว) · 21 ธ.ค. 69
//   ประสานงานไม่ได้รับเคลมแทนเซล แค่ดูว่ามีสินค้าส่งเคลมอะไร สถานะ QC ถึงไหน
//   อ่านผ่าน rpc so_coord_claims (sql/migrations/014_coord_ship_claims.sql) · ไม่รวมร่าง
//   ?q=ชื่อร้าน&s=all → เปิดมาพร้อมคำค้น (จากหน้าข้อมูลร้าน)
// =====================================================

let me = null;
let team = null;
let rows = [];         // แถวจากตาราง claims
let groups = [];       // รวมตาม claim_group_id (แจ้งพร้อมกัน)
let st = "open";
let days = 30;
let curKey = null;
const $ = (id) => document.getElementById(id);
const norm = (s) => String(s ?? "").toLowerCase();
const params = new URLSearchParams(location.search);

const QC = {
  pending: ["wait", "รอรับเรื่อง"], submitted: ["wait", "รอรับเรื่อง"],
  checking: ["blue", "กำลังตรวจสอบ"], in_progress: ["blue", "กำลังตรวจสอบ"], waiting_ceo: ["blue", "รออนุมัติ"],
  approved: ["ok", "อนุมัติแล้ว"], exec_approved: ["ok", "อนุมัติแล้ว"],
  rejected: ["cx", "ไม่อนุมัติ"], exec_rejected: ["cx", "ไม่อนุมัติ"],
};
const qcOf = (c) => c.qc_status || c.status || "pending";
const isDone = (c) => ["approved", "exec_approved", "rejected", "exec_rejected"].includes(qcOf(c));
const badge = (c) => { const m = QC[qcOf(c)] || ["wait", qcOf(c)]; return `<span class="ke-st ${m[0]}">${soEsc(m[1])}</span>`; };
const arr = (v) => Array.isArray(v) ? v : (typeof v === "string" && v ? (() => { try { const x = JSON.parse(v); return Array.isArray(x) ? x : [v]; } catch { return v.split(",").map((s) => s.trim()).filter(Boolean); } })() : []);

async function load() {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const { data, error } = await supabaseClient.rpc("so_coord_claims", { p_since: since });
  if (error) {
    const hint = /so_coord_claims/.test(error.message) ? " (ยังไม่ได้รัน SQL 014)" : "";
    $("clRows").innerHTML = `<tr><td colspan="5" class="ke-empty">โหลดไม่สำเร็จ: ${soEsc(error.message)}${hint}</td></tr>`;
    return;
  }
  rows = data || [];
  const m = new Map();
  rows.forEach((c) => {
    const k = String(c.claim_group_id || c.id);
    if (!m.has(k)) m.set(k, { key: k, items: [], user_id: c.user_id, customer: c.customer, emp_name: c.emp_name, date: c.claim_date || c.created_at, created_at: c.created_at });
    m.get(k).items.push(c);
  });
  groups = [...m.values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  render();
}

function scopeOk(g) {
  return czScopeOk(team, $("clScope").value, g.user_id);
}
// สถานะของทั้งกลุ่ม: ยังมีรายการค้าง = กำลังดำเนินการ
const gDone = (g) => g.items.every(isDone);
const gHead = (g) => g.items.find((c) => !isDone(c)) || g.items[0];
const saleName = (g) => czName(team.byId.get(g.user_id)) !== "-" ? czName(team.byId.get(g.user_id)) : (g.emp_name || "-");

function render() {
  const q = norm($("czSearch").value.trim());
  const base = groups.filter(scopeOk).filter((g) => !q || norm(`${g.customer} ${saleName(g)} ${g.items.map((c) => c.product).join(" ")}`).includes(q));
  const nOpen = base.filter((g) => !gDone(g)).length;
  document.querySelector('[data-n="open"]').textContent = nOpen || "";
  document.querySelector('[data-n="done"]').textContent = (base.length - nOpen) || "";
  const list = base.filter((g) => st === "all" || (st === "open" ? !gDone(g) : gDone(g)));
  $("clRows").innerHTML = list.length ? list.map((g) => {
    const first = g.items[0];
    const more = g.items.length > 1 ? ` <span class="muted">+${g.items.length - 1} รายการ</span>` : "";
    return `<tr class="click ${g.key === curKey ? "on" : ""}" data-k="${soEsc(g.key)}">
      <td class="muted">${soDate(g.date)}</td>
      <td class="shop"><b>${soEsc(g.customer || "-")}</b></td>
      <td class="c-sale">${soEsc(czFirst(saleName(g)))}</td>
      <td>${soEsc(first.product || "-")} <span class="muted">· ${soEsc(first.qty || "")}</span>${more}</td>
      <td>${badge(gHead(g))}</td></tr>`;
  }).join("") : `<tr><td colspan="5" class="ke-empty">${czMineEmptyHint(team, $("clScope").value) || (st === "open" ? "ไม่มีเคลมที่กำลังดำเนินการ" : "ไม่มีรายการ")}</td></tr>`;
  if (curKey && !list.some((g) => g.key === curKey)) { curKey = null; $("clDet").innerHTML = `<div class="ke-empty">เลือกรายการเพื่อดูรายละเอียดและรูป</div>`; }
}

function show(g) {
  curKey = g.key;
  document.querySelectorAll("#clRows tr[data-k]").forEach((tr) => tr.classList.toggle("on", tr.dataset.k === g.key));
  $("clDet").innerHTML = `
    <div class="cs-hd"><div><h2 style="font-size:16px">${soEsc(g.customer || "-")}</h2>
      <div class="muted" style="font-size:12.5px">แจ้งโดย ${soEsc(saleName(g))} · ${soDate(g.date)} · ${g.items.length} รายการ</div></div></div>
    <div class="cl-items">${g.items.map((c) => {
      const media = arr(c.media_urls).filter((u) => /^https?:\/\//.test(u));
      const types = arr(c.claim_types);
      return `<div class="cl-item">
        <div class="t"><b>${soEsc(c.product || "-")}</b>${badge(c)}</div>
        <div class="muted" style="font-size:12.5px">จำนวน ${soEsc(c.qty || "-")}${c.mfg_date ? " · ผลิต " + soDate(c.mfg_date) : ""}${c.buy_date ? " · ซื้อ " + soDate(c.buy_date) : ""}</div>
        ${types.length ? `<div class="cl-tags">${types.map((t) => `<span>${soEsc(t)}</span>`).join("")}</div>` : ""}
        ${c.detail ? `<div>${soEsc(c.detail)}</div>` : ""}
        ${media.length ? `<div class="cl-ph">${media.slice(0, 8).map((u) => /\.(mp4|mov|webm)(\?|$)/i.test(u) ? `<a href="${soEsc(u)}" target="_blank" rel="noopener" style="display:grid;place-items:center;font-size:12px;color:#334155">วิดีโอ</a>` : `<a href="${soEsc(u)}" target="_blank" rel="noopener"><img src="${soEsc(u)}" alt="" loading="lazy" /></a>`).join("")}</div>` : ""}
      </div>`;
    }).join("")}</div>
    <div class="kb-foot">อยากรู้รายละเอียดเพิ่ม ถามเซลหรือ QC ได้โดยตรง</div>`;
}

function bind() {
  $("clStatus").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; st = b.dataset.s; [...$("clStatus").children].forEach((x) => x.classList.toggle("on", x === b)); render(); });
  $("clDays").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; days = Number(b.dataset.d); [...$("clDays").children].forEach((x) => x.classList.toggle("on", x === b)); load(); });
  $("clScope").addEventListener("change", render);
  $("czSearch").addEventListener("input", render);
  $("clRows").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-k]"); if (tr) show(groups.find((g) => g.key === tr.dataset.k)); });
  document.addEventListener("keydown", (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
    if (e.key === "/") { e.preventDefault(); $("czSearch").focus(); }
  });
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "salesCoordinator"]);
  me = await soLoadMe();
  if (!me) return;
  czInitShell(me);
  team = await czLoadTeam(me);
  $("clScope").innerHTML = czScopeOptions(team);
  if (params.get("q")) { $("czSearch").value = params.get("q"); st = "all"; [...$("clStatus").children].forEach((x) => x.classList.toggle("on", x.dataset.s === "all")); }
  if (params.get("s") === "all") $("clScope").selectedIndex = 0;
  bind();
  await load();
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
