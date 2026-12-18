// ============================================================
// adminSales.js v3.0 — ทีม Sales (Admin · ธีมมืด · เมนูซ้ายจาก admin-shell.js)
//
// profiles : id, email, username, display_name, role, status, area, manager_id
// shops    : id, sale_id, status   (ดึงครบทุกแถว แบ่งหน้า 1,000 แถว)
//
// v3.0 (17 ธ.ค. 2569)
//  - หน้าตาใหม่ ใช้เมนูซ้าย/สีชุดเดียวกับหน้า Admin อื่น
//  - เดิมนับเฉพาะ role "sales" ตัวพิมพ์เล็ก → นับ "sale"/"Sales" ด้วย
//  - เดิมนับร้านได้สูงสุด 1,000 แถว → ดึงครบ · แยกร้าน Active / ทั้งหมด
//  - เพิ่ม: หัวหน้าทีม · สถานะ · กรองพื้นที่/สถานะ · มุมมอง "ตามทีม" (จัดกลุ่มตามหัวหน้าทีม)
//  - ภาพรวม: เซลล์ใช้งานได้ · ร้านที่มีเซลล์ดูแล · ยังไม่ระบุพื้นที่ / ไม่มีหัวหน้าทีม / ไม่มีร้าน (กดเพื่อกรอง)
//  - แก้ไขผ่านหน้าต่าง (ชื่อ · รหัส · พื้นที่ · หัวหน้าทีม) แทนการคลิกแก้ในตาราง · ตรวจผลบันทึกจริง (RLS)
//  - ปุ่ม "ร้านค้า" → หน้าร้านค้าของเซลล์คนนั้น (adminShops.html?sale=<id>)
//
// v3.1 (17 ธ.ค. 2569) — ประสานงานขายที่ดูแลเซล (profiles.coordinator_id)
//  - คอลัมน์ "ประสานงานขาย" + ช่องในหน้าต่างแก้ไข · ภาพรวม "ยังไม่มีประสานงานขาย" (กดเพื่อกรอง)
//  - มุมมอง "ตามประสานงาน": การ์ดละคน + "ยังไม่มีผู้ดูแล"
//    ย้ายเซล: ลากไปวาง · ปุ่ม "ย้าย" ทีละคน · ติ๊กหลายคนแล้ว "ย้ายไปที่" · "สลับ" ทั้งกลุ่มระหว่าง 2 คน
//  - ถ้ายังไม่ได้รัน sql/sales_orders.sql รอบใหม่ (ไม่มีคอลัมน์) → ซ่อนส่วนนี้ทั้งหมด หน้าเดิมใช้ได้ปกติ
// ============================================================
"use strict";

let allUsers = [];     // profiles ทั้งหมด (ใช้หาหัวหน้าทีม)
let sales = [];        // เซลล์ + จำนวนร้าน
let shopTotal = 0;
let _view = "list";
let _quick = "";       // "" | noArea | noMgr | noCoord | noShop
let _pick = new Set(); // เซลที่ติ๊กไว้ในมุมมอง "ตามประสานงาน"
let _swapFrom = null;
let _editId = null;
let _busy = false;

const $ = (id) => document.getElementById(id);
function esc(t) { return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
const fmtN = (n) => (Number(n) || 0).toLocaleString("th-TH");
function roleKey(r) { const k = String(r || "").trim().toLowerCase().replace(/\s/g, ""); return k === "sale" ? "sales" : k; }
const isActive = (x) => String(x?.status || "").trim().toLowerCase() === "active";
const nameOf = (u) => u?.display_name || u?.username || u?.email || "-";
const avatar = (u) => `<span class="as-av">${esc(nameOf(u).trim().charAt(0).toUpperCase())}</span>`;
function toast(msg, bad) {
  const t = $("atToast"); if (!t) return;
  t.textContent = msg; t.className = `as-toast${bad ? " is-bad" : ""} is-show`;
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("is-show"), 2800);
}

async function fetchAll(table, cols, pageSize = 1000) {
  const out = [];
  for (let from = 0; from < 200000; from += pageSize) {
    const { data, error } = await supabaseClient.from(table).select(cols).range(from, from + pageSize - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return out;
}

// ============================================================
// โหลด
// ============================================================
async function loadSales() {
  $("salesTable").innerHTML = `<tr><td colspan="9" class="as-empty">กำลังโหลด...</td></tr>`;
  try {
    const cols = () => ["id, email, username, display_name, role, status, area", window._noManagerCol ? "" : "manager_id", window._noCoordCol ? "" : "coordinator_id"].filter(Boolean).join(", ");
    let res = await supabaseClient.from("profiles").select(cols()).order("display_name");
    for (let i = 0; i < 2 && res.error; i++) {
      const m = res.error.message || "";
      if (/coordinator_id/.test(m)) window._noCoordCol = true;
      else if (/manager_id/.test(m)) window._noManagerCol = true;
      else break;
      res = await supabaseClient.from("profiles").select(cols()).order("display_name");
    }
    if (res.error) throw res.error;
    const shops = await fetchAll("shops", "id, sale_id, status");
    allUsers = res.data || [];
    const cnt = {};
    shops.forEach((s) => { if (!s.sale_id) return; const c = (cnt[s.sale_id] ||= { all: 0, active: 0 }); c.all++; if (isActive(s)) c.active++; });
    shopTotal = shops.length;
    sales = allUsers.filter((u) => roleKey(u.role) === "sales").map((u) => ({ ...u, shopAll: cnt[u.id]?.all || 0, shopActive: cnt[u.id]?.active || 0 }));
    const covered = shops.filter((s) => s.sale_id && allUsers.some((u) => u.id === s.sale_id)).length;
    $("sCovered").textContent = fmtN(covered);
    $("sShops").textContent = fmtN(shopTotal);
    // ตัวเลือกพื้นที่
    const areas = [...new Set(sales.map((u) => (u.area || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
    const cur = $("filterArea").value;
    $("filterArea").innerHTML = `<option value="">ทุกพื้นที่</option>` + areas.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join("") + `<option value="_none">ยังไม่ระบุ</option>`;
    $("filterArea").value = cur;
    $("areaList").innerHTML = [...new Set(allUsers.map((u) => (u.area || "").trim()).filter(Boolean))].map((a) => `<option value="${esc(a)}"></option>`).join("");
    renderSummary();
    render();
  } catch (e) {
    console.error("loadSales:", e);
    $("salesTable").innerHTML = `<tr><td colspan="9" class="as-empty is-error">โหลดข้อมูลไม่สำเร็จ: ${esc(e.message || e)}</td></tr>`;
  }
}

function renderSummary() {
  const act = sales.filter(isActive);
  const noArea = act.filter((u) => !String(u.area || "").trim()).length;
  const noMgr = window._noManagerCol ? 0 : act.filter((u) => !u.manager_id).length;
  const noShop = act.filter((u) => !u.shopAll).length;
  $("sActive").textContent = fmtN(act.length);
  [["sNoArea", noArea], ["sNoMgr", noMgr], ["sNoShop", noShop]].forEach(([id, n]) => { $(id).textContent = fmtN(n); $(id).classList.toggle("w", n > 0); });
  $("sNoMgr").closest("button").hidden = !!window._noManagerCol;
  const noCoord = window._noCoordCol ? 0 : act.filter((u) => !coordOf(u)).length;
  $("sNoCoord").textContent = fmtN(noCoord);
  $("sNoCoord").classList.toggle("w", noCoord > 0);
  $("sNoCoordBox").hidden = !!window._noCoordCol;
  document.querySelector(".sl-sum").style.gridTemplateColumns = `repeat(${window._noCoordCol ? 5 : 6}, minmax(0, 1fr))`;
  $("viewCoordBtn").hidden = !!window._noCoordCol;
  $("addCoordBtn").hidden = !!window._noCoordCol;
  document.querySelectorAll(".c-coord").forEach((th) => { th.hidden = !!window._noCoordCol; });
}

// ============================================================
// ตัวกรอง / แสดงผล
// ============================================================
const QUICK = {
  noArea: { label: "เซลล์ที่ยังไม่ระบุพื้นที่", fn: (u) => !String(u.area || "").trim() },
  noMgr: { label: "เซลล์ที่ยังไม่มีหัวหน้าทีม", fn: (u) => !u.manager_id },
  noShop: { label: "เซลล์ที่ยังไม่มีร้านในความดูแล", fn: (u) => !u.shopAll },
  noCoord: { label: "เซลล์ที่ยังไม่มีประสานงานขาย", fn: (u) => !coordOf(u) },
};

// ประสานงานขายที่ใช้งานได้ · ผู้ดูแลของเซล (คนที่ไม่ใช่ประสานงานแล้ว = ไม่มี)
const coordList = () => allUsers.filter((u) => roleKey(u.role) === "salescoordinator" && isActive(u)).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "th"));
function coordOf(u) {
  if (window._noCoordCol || !u?.coordinator_id) return null;
  const c = allUsers.find((x) => x.id === u.coordinator_id);
  return c && roleKey(c.role) === "salescoordinator" && isActive(c) ? c : null;
}
function quickFilter(k) {
  _quick = _quick === k ? "" : k;
  if (_quick) $("filterStatus").value = "active";
  render();
}
function setView(v) {
  _view = v;
  document.querySelectorAll("#viewSeg button").forEach((b) => b.classList.toggle("is-on", b.dataset.view === v));
  render();
}
function filtered() {
  const q = $("searchSales").value.trim().toLowerCase();
  const area = $("filterArea").value, st = $("filterStatus").value;
  const byId = new Map(allUsers.map((u) => [u.id, u]));
  return sales.filter((u) => {
    if (st === "active" && !isActive(u)) return false;
    if (st === "inactive" && isActive(u)) return false;
    if (area === "_none" ? String(u.area || "").trim() : area && (u.area || "").trim() !== area) return false;
    if (_quick && !QUICK[_quick].fn(u)) return false;
    if (q) {
      const mg = byId.get(u.manager_id);
      const co = coordOf(u);
      if (![u.display_name, u.username, u.email, u.area, mg ? nameOf(mg) : "", co ? nameOf(co) : ""].join(" ").toLowerCase().includes(q)) return false;
    }
    return true;
  }).sort((a, b) => (b.shopActive - a.shopActive) || nameOf(a).localeCompare(nameOf(b), "th"));
}
function row(u, byId) {
  const mg = byId.get(u.manager_id), id = esc(u.id);
  return `<tr class="${isActive(u) ? "" : "is-off"}">
    <td><div class="at3-user">${avatar(u)}<span><b>${esc(u.display_name || "-")}</b><small>${esc(u.email || "-")}</small></span></div></td>
    <td>${u.username ? `<span class="at3-code">${esc(u.username)}</span>` : `<span class="as-flag">ไม่มี</span>`}</td>
    <td>${u.area ? esc(u.area) : `<span class="as-flag">ไม่ระบุ</span>`}</td>
    <td class="as-hide-t">${window._noManagerCol ? `<span class="as-muted">—</span>` : mg ? esc(nameOf(mg)) : `<span class="as-flag">ยังไม่กำหนด</span>`}</td>
    <td class="c-coord" ${window._noCoordCol ? "hidden" : ""}>${coordOf(u) ? `<span class="sl-co">${esc(nameOf(coordOf(u)))}</span>` : `<span class="as-flag">ยังไม่กำหนด</span>`}</td>
    <td class="num">${u.shopActive ? `<b>${fmtN(u.shopActive)}</b>` : `<span class="sl-zero">0</span>`}</td>
    <td class="num">${u.shopAll ? fmtN(u.shopAll) : `<span class="sl-zero">0</span>`}</td>
    <td>${isActive(u) ? `<span class="as-pill">ใช้งานได้</span>` : `<span class="as-pill off">ระงับ</span>`}</td>
    <td class="c-act"><div class="at3-act">
      <button type="button" class="as-btn sm" onclick="openEdit('${id}')"><span class="material-symbols-outlined">edit</span>แก้ไข</button>
      <a class="as-btn sm" href="/pages/admin/adminShops.html?sale=${encodeURIComponent(u.id)}" title="ร้านในความดูแล"><span class="material-symbols-outlined">storefront</span>ร้านค้า</a>
    </div></td></tr>`;
}
function render() {
  const list = filtered();
  const byId = new Map(allUsers.map((u) => [u.id, u]));
  $("filterNote").hidden = !_quick;
  if (_quick) $("filterNote").innerHTML = `แสดงเฉพาะ: ${esc(QUICK[_quick].label)} <button type="button" onclick="quickFilter('')">ล้างตัวกรอง ✕</button>`;
  $("resultText").textContent = `${list.length} คน`;
  const board = _view === "coord" && !window._noCoordCol;
  $("tableWrap").hidden = board;
  $("coordBoard").hidden = !board;
  if (board) { renderBoard(list); return; }
  updateBulk();
  if (!list.length) { $("salesTable").innerHTML = `<tr><td colspan="9" class="as-empty">${sales.length ? "ไม่พบเซลล์ตามเงื่อนไข" : "ยังไม่มีผู้ใช้ role Sales — เพิ่มได้ที่ปุ่ม “เพิ่มเซลล์”"}</td></tr>`; return; }
  if (_view === "team" && !window._noManagerCol) {
    const groups = new Map();
    list.forEach((u) => { const k = byId.has(u.manager_id) ? u.manager_id : ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(u); });
    const keys = [...groups.keys()].sort((a, b) => (a === "") - (b === "") || nameOf(byId.get(a)).localeCompare(nameOf(byId.get(b)), "th"));
    $("salesTable").innerHTML = keys.map((k) => {
      const g = groups.get(k), mg = byId.get(k);
      const act = g.reduce((s, u) => s + u.shopActive, 0);
      return `<tr class="sl-team"><td colspan="9"><b>${k ? esc(nameOf(mg)) : "ยังไม่มีหัวหน้าทีม"}</b>${k && mg?.area ? esc(mg.area) + " · " : ""}เซลล์ ${fmtN(g.length)} คน · ร้าน Active ${fmtN(act)}</td></tr>` + g.map((u) => row(u, byId)).join("");
    }).join("");
  } else {
    $("salesTable").innerHTML = list.map((u) => row(u, byId)).join("");
  }
}

// ============================================================
// แก้ไข
// ============================================================
function openEdit(id) {
  const u = sales.find((x) => x.id === id); if (!u) return;
  _editId = id;
  $("editWho").innerHTML = `${avatar(u)}<span><b>${esc(nameOf(u))}</b><small>${esc(u.email || "-")} · ร้าน Active ${fmtN(u.shopActive)} / ${fmtN(u.shopAll)}</small></span>`;
  $("eName").value = u.display_name || "";
  $("eCode").value = u.username || "";
  $("eArea").value = u.area || "";
  const mgrs = allUsers.filter((m) => roleKey(m.role) === "manager").sort((a, b) => nameOf(a).localeCompare(nameOf(b), "th"));
  $("eMgr").innerHTML = `<option value="">— ไม่มี —</option>` + mgrs.map((m) => `<option value="${esc(m.id)}">${esc(nameOf(m))}${m.area ? " · " + esc(m.area) : ""}${isActive(m) ? "" : " (ระงับ)"}</option>`).join("")
    + (u.manager_id && !mgrs.some((m) => m.id === u.manager_id) ? `<option value="${esc(u.manager_id)}">(หัวหน้าเดิม — ไม่ใช่ Manager แล้ว)</option>` : "");
  $("eMgr").value = u.manager_id || "";
  $("eMgrField").hidden = !!window._noManagerCol;
  const cs = coordList();
  $("eCoord").innerHTML = `<option value="">— ยังไม่มีผู้ดูแล (แจ้งประสานงานทุกคน) —</option>` + cs.map((c) => {
    const n = sales.filter((x) => x.id !== u.id && isActive(x) && coordOf(x)?.id === c.id).length;
    return `<option value="${esc(c.id)}">${esc(nameOf(c))} · ดูแลอยู่ ${fmtN(n)} คน</option>`;
  }).join("");
  $("eCoord").value = coordOf(u)?.id || "";
  $("eCoordField").hidden = !!window._noCoordCol;
  $("editErr").hidden = true;
  $("editModal").hidden = false;
  setTimeout(() => $("eArea").focus(), 50);
}
function closeEdit() { $("editModal").hidden = true; _editId = null; }
async function saveEdit() {
  if (_busy || !_editId) return;
  const u = sales.find((x) => x.id === _editId); if (!u) return;
  const err = (m) => { $("editErr").textContent = m; $("editErr").hidden = false; };
  const name = $("eName").value.trim(), code = $("eCode").value.trim();
  if (!name) return err("กรุณาใส่ชื่อที่แสดง");
  if (code && allUsers.some((x) => x.id !== u.id && (x.username || "").trim().toLowerCase() === code.toLowerCase())) return err(`รหัส “${code}” ถูกใช้แล้ว`);
  const patch = { display_name: name, username: code || null, area: $("eArea").value.trim() || null };
  if (!window._noManagerCol) patch.manager_id = $("eMgr").value || null;
  if (!window._noCoordCol) patch.coordinator_id = $("eCoord").value || null;
  _busy = true; $("saveBtn").disabled = true;
  try {
    const { data, error } = await supabaseClient.from("profiles").update(patch).eq("id", u.id).select("id");
    if (error) throw error;
    if (Array.isArray(data) && !data.length) throw new Error("ไม่มีสิทธิ์แก้ไขผู้ใช้นี้ (ตรวจ RLS ของตาราง profiles)");
    Object.assign(u, patch);
    const p = allUsers.find((x) => x.id === u.id); if (p) Object.assign(p, patch);
    closeEdit(); renderSummary(); render();
    toast(`บันทึก ${name} แล้ว`);
  } catch (e) {
    err("บันทึกไม่สำเร็จ: " + (e.code === "23505" ? "รหัสนี้ถูกใช้แล้ว" : e.message || e));
  } finally { _busy = false; $("saveBtn").disabled = false; }
}

// ============================================================
// มุมมอง "ตามประสานงาน" — จัดกลุ่ม / ย้าย / สลับ
// ============================================================
function renderBoard(list) {
  const cs = coordList();
  const groups = [...cs.map((c) => ({ id: c.id, c, rows: list.filter((u) => coordOf(u)?.id === c.id) })),
    { id: "", c: null, rows: list.filter((u) => !coordOf(u)) }];
  _pick = new Set([..._pick].filter((id) => list.some((u) => u.id === id)));
  const moveOpts = (u) => [`<option value="">ย้าย…</option>`,
    ...cs.filter((c) => c.id !== coordOf(u)?.id).map((c) => `<option value="${esc(c.id)}">→ ${esc(nameOf(c))}</option>`),
    coordOf(u) ? `<option value="_none">→ ยังไม่มีผู้ดูแล</option>` : ""].join("");
  $("coordBoard").innerHTML = (cs.length ? "" : `<div class="sl-board-note">ยังไม่มีผู้ใช้ตำแหน่งประสานงานขาย — กด “เพิ่มประสานงานขาย” ด้านบน หรือเปลี่ยน Role ที่หน้า “ผู้ใช้งาน”</div>`) + groups.map((g) => {
    const shops = g.rows.reduce((s, u) => s + u.shopActive, 0);
    const head = g.c
      ? `<span class="as-av">${esc(nameOf(g.c).trim().charAt(0).toUpperCase())}</span>
         <span class="sl-gh-t"><b>${esc(nameOf(g.c))}</b><small>${fmtN(g.rows.length)} เซล · ร้าน Active ${fmtN(shops)}</small></span>
         <button type="button" class="as-btn sm" onclick="openSwap('${esc(g.id)}')" title="สลับเซลทั้งกลุ่มกับประสานงานอีกคน"><span class="material-symbols-outlined">swap_horiz</span>สลับ</button>
         <a class="as-btn sm ic" href="/pages/orders/order-queue.html?coord=${encodeURIComponent(g.id)}" title="เปิดคิวของ ${esc(nameOf(g.c))}"><span class="material-symbols-outlined">open_in_new</span></a>`
      : `<span class="as-av sl-av-w">!</span>
         <span class="sl-gh-t"><b>ยังไม่มีผู้ดูแล</b><small>${fmtN(g.rows.length)} เซล · ใบสั่งซื้อแจ้งเตือนประสานงานทุกคน</small></span>`;
    const rows = g.rows.map((u) => `
      <div class="sl-gr ${_pick.has(u.id) ? "is-on" : ""} ${isActive(u) ? "" : "is-off"}" draggable="true" data-sale="${esc(u.id)}">
        <input type="checkbox" class="sl-cb" data-pick="${esc(u.id)}" ${_pick.has(u.id) ? "checked" : ""} aria-label="เลือก ${esc(nameOf(u))}" />
        <span class="sl-gr-t"><b>${esc(u.display_name || "-")}</b><small>${esc([u.username, u.area].filter(Boolean).join(" · ") || "ไม่ระบุพื้นที่")}${isActive(u) ? "" : " · ระงับ"}</small></span>
        <select class="at3-select sl-mv" data-move="${esc(u.id)}" aria-label="ย้าย ${esc(nameOf(u))}">${moveOpts(u)}</select>
      </div>`).join("");
    return `<div class="sl-gc" data-drop="${esc(g.id)}">
      <div class="sl-gh">${head}</div>
      ${rows || `<div class="sl-empty">${g.c ? "ยังไม่มีเซล — ลากเซลมาวางที่นี่" : "ทุกคนมีผู้ดูแลแล้ว"}</div>`}
    </div>`;
  }).join("");
  updateBulk();
}

function updateBulk() {
  const on = _view === "coord" && _pick.size > 0;
  $("bulkBar").hidden = !on;
  if (!on) return;
  const names = [..._pick].map((id) => nameOf(sales.find((u) => u.id === id)).split(" ")[0]);
  $("bulkText").textContent = `เลือก ${_pick.size} คน (${names.slice(0, 4).join(", ")}${names.length > 4 ? "…" : ""})`;
  const cur = $("bulkTarget").value;
  $("bulkTarget").innerHTML = coordList().map((c) => `<option value="${esc(c.id)}">${esc(nameOf(c))}</option>`).join("") + `<option value="_none">ยังไม่มีผู้ดูแล</option>`;
  if (cur) $("bulkTarget").value = cur;
}
function clearPick() { _pick.clear(); render(); }

// ย้ายเซลหลายคนไปให้ประสานงาน (null = ยังไม่มีผู้ดูแล)
async function moveSales(ids, coordId) {
  if (_busy || !ids.length) return;
  _busy = true;
  try {
    const { data, error } = await supabaseClient.from("profiles").update({ coordinator_id: coordId || null }).in("id", ids).select("id");
    if (error) throw error;
    if (Array.isArray(data) && data.length < ids.length) throw new Error("ไม่มีสิทธิ์แก้ไขผู้ใช้บางคน (ตรวจ RLS ของตาราง profiles)");
    ids.forEach((id) => {
      [sales.find((x) => x.id === id), allUsers.find((x) => x.id === id)].forEach((u) => { if (u) u.coordinator_id = coordId || null; });
    });
    const to = coordId ? nameOf(allUsers.find((x) => x.id === coordId)) : "ยังไม่มีผู้ดูแล";
    toast(`ย้าย ${ids.length} คนไป ${to} แล้ว`);
    ids.forEach((id) => _pick.delete(id));
    renderSummary(); render();
  } catch (e) {
    toast("ย้ายไม่สำเร็จ: " + (e.message || e), true);
  } finally { _busy = false; }
}
function bulkMove() {
  const v = $("bulkTarget").value;
  moveSales([..._pick], v === "_none" ? null : v);
}

// สลับเซลทั้งกลุ่มระหว่างประสานงาน 2 คน
function openSwap(fromId) {
  _swapFrom = fromId;
  const from = allUsers.find((x) => x.id === fromId);
  const others = coordList().filter((c) => c.id !== fromId);
  if (!others.length) return toast("ต้องมีประสานงานขายอย่างน้อย 2 คน", true);
  $("swapLabel").textContent = `สลับเซลทั้งหมดของ ${nameOf(from)} กับ`;
  $("swapTarget").innerHTML = others.map((c) => `<option value="${esc(c.id)}">${esc(nameOf(c))} (${fmtN(sales.filter((u) => coordOf(u)?.id === c.id).length)} เซล)</option>`).join("");
  $("swapErr").hidden = true;
  updateSwapNote();
  $("swapModal").hidden = false;
}
function updateSwapNote() {
  const a = allUsers.find((x) => x.id === _swapFrom), b = allUsers.find((x) => x.id === $("swapTarget").value);
  const la = sales.filter((u) => coordOf(u)?.id === a?.id).map((u) => nameOf(u).split(" ")[0]);
  const lb = sales.filter((u) => coordOf(u)?.id === b?.id).map((u) => nameOf(u).split(" ")[0]);
  $("swapNote").querySelector("span:last-child").textContent =
    `${nameOf(a)} จะดูแล: ${lb.join(", ") || "-"} · ${nameOf(b)} จะดูแล: ${la.join(", ") || "-"} (ใบที่ค้างอยู่ย้ายตามเซล)`;
}
function closeSwap() { const m = $("swapModal"); if (m) m.hidden = true; _swapFrom = null; }
async function doSwap() {
  const a = _swapFrom, b = $("swapTarget").value;
  if (!a || !b || _busy) return;
  const la = sales.filter((u) => coordOf(u)?.id === a).map((u) => u.id);
  const lb = sales.filter((u) => coordOf(u)?.id === b).map((u) => u.id);
  _busy = true; $("swapBtn").disabled = true;
  try {
    if (la.length) { const r = await supabaseClient.from("profiles").update({ coordinator_id: b }).in("id", la).select("id"); if (r.error) throw r.error; }
    if (lb.length) { const r = await supabaseClient.from("profiles").update({ coordinator_id: a }).in("id", lb).select("id"); if (r.error) throw r.error; }
    la.forEach((id) => [sales, allUsers].forEach((arr) => { const u = arr.find((x) => x.id === id); if (u) u.coordinator_id = b; }));
    lb.forEach((id) => [sales, allUsers].forEach((arr) => { const u = arr.find((x) => x.id === id); if (u) u.coordinator_id = a; }));
    closeSwap(); renderSummary(); render();
    toast("สลับกลุ่มแล้ว");
  } catch (e) {
    $("swapErr").textContent = "สลับไม่สำเร็จ: " + (e.message || e); $("swapErr").hidden = false;
    await loadSales(); // ข้อมูลอาจเปลี่ยนไปครึ่งเดียว → โหลดใหม่
  } finally { _busy = false; $("swapBtn").disabled = false; }
}

function setupBoard() {
  const b = $("coordBoard");
  b.addEventListener("change", (e) => {
    const cb = e.target.closest("[data-pick]");
    if (cb) { cb.checked ? _pick.add(cb.dataset.pick) : _pick.delete(cb.dataset.pick); cb.closest(".sl-gr").classList.toggle("is-on", cb.checked); updateBulk(); return; }
    const mv = e.target.closest("[data-move]");
    if (mv && mv.value) moveSales([mv.dataset.move], mv.value === "_none" ? null : mv.value);
  });
  // ลากเซลไปวางที่การ์ด (ลากคนที่ติ๊กไว้ = ย้ายทั้งหมดที่ติ๊ก)
  b.addEventListener("dragstart", (e) => {
    const r = e.target.closest("[data-sale]"); if (!r) return;
    const ids = _pick.has(r.dataset.sale) ? [..._pick] : [r.dataset.sale];
    e.dataTransfer.setData("text/plain", ids.join(","));
    e.dataTransfer.effectAllowed = "move";
    r.classList.add("is-drag");
  });
  b.addEventListener("dragend", () => b.querySelectorAll(".is-drag, .is-over").forEach((x) => x.classList.remove("is-drag", "is-over")));
  b.addEventListener("dragover", (e) => {
    const g = e.target.closest("[data-drop]"); if (!g) return;
    e.preventDefault();
    b.querySelectorAll(".is-over").forEach((x) => x !== g && x.classList.remove("is-over"));
    g.classList.add("is-over");
  });
  b.addEventListener("drop", (e) => {
    const g = e.target.closest("[data-drop]"); if (!g) return;
    e.preventDefault();
    g.classList.remove("is-over");
    const ids = (e.dataTransfer.getData("text/plain") || "").split(",").filter(Boolean)
      .filter((id) => (coordOf(sales.find((u) => u.id === id))?.id || "") !== g.dataset.drop);
    if (ids.length) moveSales(ids, g.dataset.drop || null);
  });
  $("swapTarget").addEventListener("change", updateSwapNote);
  $("swapModal").addEventListener("click", (e) => { if (e.target === $("swapModal")) closeSwap(); });
}

// ============================================================
// เริ่มต้น
// ============================================================
document.addEventListener("DOMContentLoaded", async () => {
  if (typeof supabaseClient === "undefined") return;
  if (typeof protectPage === "function") await protectPage(["admin"]);
  if (!window.currentUser?.id && typeof loadCurrentUser === "function") await loadCurrentUser();
  if (roleKey(window.currentUser?.role) && roleKey(window.currentUser.role) !== "admin") return;
  const me = nameOf(window.currentUser);
  $("userName").textContent = me;
  $("userAvatar").textContent = me.trim().charAt(0).toUpperCase();
  $("searchSales").addEventListener("input", render);
  $("filterArea").addEventListener("change", render);
  $("filterStatus").addEventListener("change", render);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeEdit(); closeSwap(); }
    if (e.key === "Enter" && !$("editModal").hidden && e.target.tagName === "INPUT") saveEdit();
    if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) { e.preventDefault(); $("searchSales").focus(); }
  });
  $("editModal").addEventListener("click", (e) => { if (e.target === $("editModal")) closeEdit(); });
  setupBoard();
  if (new URLSearchParams(location.search).get("view") === "coord") setView("coord");
  await loadSales();
});
