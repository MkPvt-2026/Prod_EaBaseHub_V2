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
// ============================================================
"use strict";

let allUsers = [];     // profiles ทั้งหมด (ใช้หาหัวหน้าทีม)
let sales = [];        // เซลล์ + จำนวนร้าน
let shopTotal = 0;
let _view = "list";
let _quick = "";       // "" | noArea | noMgr | noShop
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
  $("salesTable").innerHTML = `<tr><td colspan="8" class="as-empty">กำลังโหลด...</td></tr>`;
  try {
    let res = await supabaseClient.from("profiles").select("id, email, username, display_name, role, status, area, manager_id").order("display_name");
    if (res.error && /manager_id/.test(res.error.message || "")) {
      window._noManagerCol = true;
      res = await supabaseClient.from("profiles").select("id, email, username, display_name, role, status, area").order("display_name");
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
    $("salesTable").innerHTML = `<tr><td colspan="8" class="as-empty is-error">โหลดข้อมูลไม่สำเร็จ: ${esc(e.message || e)}</td></tr>`;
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
}

// ============================================================
// ตัวกรอง / แสดงผล
// ============================================================
const QUICK = {
  noArea: { label: "เซลล์ที่ยังไม่ระบุพื้นที่", fn: (u) => !String(u.area || "").trim() },
  noMgr: { label: "เซลล์ที่ยังไม่มีหัวหน้าทีม", fn: (u) => !u.manager_id },
  noShop: { label: "เซลล์ที่ยังไม่มีร้านในความดูแล", fn: (u) => !u.shopAll },
};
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
      if (![u.display_name, u.username, u.email, u.area, mg ? nameOf(mg) : ""].join(" ").toLowerCase().includes(q)) return false;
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
  if (!list.length) { $("salesTable").innerHTML = `<tr><td colspan="8" class="as-empty">${sales.length ? "ไม่พบเซลล์ตามเงื่อนไข" : "ยังไม่มีผู้ใช้ role Sales — เพิ่มได้ที่ปุ่ม “เพิ่มเซลล์”"}</td></tr>`; return; }
  if (_view === "team" && !window._noManagerCol) {
    const groups = new Map();
    list.forEach((u) => { const k = byId.has(u.manager_id) ? u.manager_id : ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(u); });
    const keys = [...groups.keys()].sort((a, b) => (a === "") - (b === "") || nameOf(byId.get(a)).localeCompare(nameOf(byId.get(b)), "th"));
    $("salesTable").innerHTML = keys.map((k) => {
      const g = groups.get(k), mg = byId.get(k);
      const act = g.reduce((s, u) => s + u.shopActive, 0);
      return `<tr class="sl-team"><td colspan="8"><b>${k ? esc(nameOf(mg)) : "ยังไม่มีหัวหน้าทีม"}</b>${k && mg?.area ? esc(mg.area) + " · " : ""}เซลล์ ${fmtN(g.length)} คน · ร้าน Active ${fmtN(act)}</td></tr>` + g.map((u) => row(u, byId)).join("");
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
    if (e.key === "Escape") closeEdit();
    if (e.key === "Enter" && !$("editModal").hidden && e.target.tagName === "INPUT") saveEdit();
    if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) { e.preventDefault(); $("searchSales").focus(); }
  });
  $("editModal").addEventListener("click", (e) => { if (e.target === $("editModal")) closeEdit(); });
  await loadSales();
});
