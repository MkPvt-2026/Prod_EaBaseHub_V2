// ============================================================
// adminShops.js v3.0 — ร้านค้า (Admin · ธีมมืด · เมนูซ้ายจาก admin-shell.js)
//
// shops    : id, shop_name, shop_code, province, sale_id, status, created_at  (ดึงครบ แบ่งหน้า 1,000 แถว)
// profiles : id, display_name, username, role, status, area
//
// v3.0 (17 ธ.ค. 2569)
//  - ไม่ต้องเลือกเซลล์ก่อน: ดูทุกร้านได้ทันที · กลุ่มด้านซ้าย = ทุกร้าน / ไม่มีเซลล์ดูแล / เซลล์ถูกระงับ / รายเซลล์ (พร้อมจำนวนร้าน)
//  - เดิมดูร้านที่ไม่มีเซลล์ดูแลไม่ได้เลย (ต้องเลือกเซลล์) → ตอนนี้กดดูแล้วกำหนดเซลล์ได้ทันที
//  - ตารางมีคอลัมน์เซลล์ผู้ดูแล + สถานะร้าน · ตัวกรองจังหวัดสร้างจากข้อมูลจริง
//  - แต่ละแถว: "แก้ไข" + เมนู ⋯ (ย้ายให้เซลล์คนอื่น · เอาเซลล์ออก · ลบร้าน)
//  - เลือกหลายร้าน: ย้ายให้เซลล์ (เลือกในแถบได้เลย) · เอาเซลล์ออก · ลบ
//  - เดิมนับเฉพาะ role "sales" ตัวพิมพ์เล็ก → รวม "sale"/"Sales" · ย้ายให้ได้เฉพาะเซลล์ที่ใช้งานได้
//  - ตรวจผลบันทึกจริง (RLS) · กันรหัสร้านซ้ำ
//  - เปิดตรงได้: ?sale=<id> · ?filter=orphan · ?filter=blocked
// ============================================================
"use strict";

const PROVINCES = "กระบี่|กรุงเทพมหานคร|กาญจนบุรี|กาฬสินธุ์|กำแพงเพชร|ขอนแก่น|จันทบุรี|ฉะเชิงเทรา|ชลบุรี|ชัยนาท|ชัยภูมิ|ชุมพร|เชียงราย|เชียงใหม่|ตรัง|ตราด|ตาก|นครนายก|นครปฐม|นครพนม|นครราชสีมา|นครศรีธรรมราช|นครสวรรค์|นนทบุรี|นราธิวาส|น่าน|บึงกาฬ|บุรีรัมย์|ปทุมธานี|ประจวบคีรีขันธ์|ปราจีนบุรี|ปัตตานี|พระนครศรีอยุธยา|พะเยา|พังงา|พัทลุง|พิจิตร|พิษณุโลก|เพชรบุรี|เพชรบูรณ์|แพร่|ภูเก็ต|มหาสารคาม|มุกดาหาร|แม่ฮ่องสอน|ยโสธร|ยะลา|ร้อยเอ็ด|ระนอง|ระยอง|ราชบุรี|ลพบุรี|ลำปาง|ลำพูน|เลย|ศรีสะเกษ|สกลนคร|สงขลา|สตูล|สมุทรปราการ|สมุทรสงคราม|สมุทรสาคร|สระแก้ว|สระบุรี|สิงห์บุรี|สุโขทัย|สุพรรณบุรี|สุราษฎร์ธานี|สุรินทร์|หนองคาย|หนองบัวลำภู|อ่างทอง|อำนาจเจริญ|อุดรธานี|อุตรดิตถ์|อุทัยธานี|อุบลราชธานี".split("|");
const PAGE = 300;

let users = [];        // profiles
let shops = [];
let _group = "all";    // all | orphan | blocked | <sale id>
let _limit = PAGE;
let _sel = new Set();
let _menuId = null, _editId = null, _moveId = null, _busy = false;

const $ = (id) => document.getElementById(id);
function esc(t) { return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
const fmtN = (n) => (Number(n) || 0).toLocaleString("th-TH");
function roleKey(r) { const k = String(r || "").trim().toLowerCase().replace(/\s/g, ""); return k === "sale" ? "sales" : k; }
const isActive = (x) => String(x?.status || "").trim().toLowerCase() === "active";
const nameOf = (u) => u?.display_name || u?.username || u?.email || "-";
function toast(msg, bad) {
  const t = $("atToast"); if (!t) return;
  t.textContent = msg; t.className = `as-toast${bad ? " is-bad" : ""} is-show`;
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("is-show"), 2800);
}
async function fetchAll(table, cols, pageSize = 1000) {
  const out = [];
  for (let from = 0; from < 300000; from += pageSize) {
    const { data, error } = await supabaseClient.from(table).select(cols).order("created_at", { ascending: false }).range(from, from + pageSize - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return out;
}
const byId = () => new Map(users.map((u) => [u.id, u]));
const ownerOf = (s, m) => (s.sale_id ? m.get(s.sale_id) : null);
const isOrphan = (s, m) => !ownerOf(s, m);                                    // ไม่มีเซลล์ หรือเซลล์ถูกลบไปแล้ว
const isBlocked = (s, m) => { const o = ownerOf(s, m); return !!o && !isActive(o); };
// คนที่ดูแลร้านได้: เซล + Manager/การตลาด (Manager มีร้านของตัวเอง · 22 ธ.ค.)
const OWNER_ROLES = ["sales", "manager", "marketing"];
const canOwn = (u) => OWNER_ROLES.includes(roleKey(u.role));
const movable = () => users.filter((u) => canOwn(u) && isActive(u)).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "th"));
const saleOptions = (first) => `<option value="">${first}</option>` + movable().map((u) => `<option value="${esc(u.id)}">${esc(nameOf(u))}${u.username ? " · " + esc(u.username) : ""}${u.area ? " · " + esc(u.area) : ""}</option>`).join("");

// ============================================================
// โหลด
// ============================================================
async function loadAll() {
  closeMenu();
  $("shopTable").innerHTML = `<tr><td colspan="7" class="as-empty">กำลังโหลด...</td></tr>`;
  try {
    const [pr, sh] = await Promise.all([
      supabaseClient.from("profiles").select("id, email, display_name, username, role, status, area"),
      fetchAll("shops", "id, shop_name, shop_code, province, sale_id, status, created_at"),
    ]);
    if (pr.error) throw pr.error;
    users = pr.data || [];
    shops = sh;
    const ids = new Set(shops.map((s) => s.id));
    _sel = new Set([..._sel].filter((id) => ids.has(id)));
    const provs = [...new Set([...PROVINCES, ...shops.map((s) => (s.province || "").trim()).filter(Boolean)])];
    const used = new Set(shops.map((s) => (s.province || "").trim()));
    const cur = $("filterProvince").value;
    $("filterProvince").innerHTML = `<option value="">ทุกจังหวัด</option>` + provs.filter((p) => used.has(p)).sort((a, b) => a.localeCompare(b, "th")).map((p) => `<option>${esc(p)}</option>`).join("") + `<option value="_none">ไม่ระบุจังหวัด</option>`;
    $("filterProvince").value = cur;
    $("fProvince").innerHTML = `<option value="">— ไม่ระบุ —</option>` + provs.sort((a, b) => a.localeCompare(b, "th")).map((p) => `<option>${esc(p)}</option>`).join("");
    $("bulkSale").innerHTML = saleOptions("ย้ายให้เซลล์...");
    renderSide(); render();
  } catch (e) {
    console.error("loadAll:", e);
    $("shopTable").innerHTML = `<tr><td colspan="7" class="as-empty is-error">โหลดข้อมูลไม่สำเร็จ: ${esc(e.message || e)}</td></tr>`;
  }
}

// ============================================================
// กลุ่มด้านซ้าย
// ============================================================
function renderSide() {
  const m = byId(), q = $("saleSearch").value.trim().toLowerCase();
  const cnt = {};
  let orphan = 0, blocked = 0;
  shops.forEach((s) => { if (isOrphan(s, m)) orphan++; else { cnt[s.sale_id] = (cnt[s.sale_id] || 0) + 1; if (isBlocked(s, m)) blocked++; } });
  const people = users.filter((u) => canOwn(u) || cnt[u.id])
    .filter((u) => !q || [u.display_name, u.username, u.area].join(" ").toLowerCase().includes(q))
    .sort((a, b) => (isActive(b) - isActive(a)) || nameOf(a).localeCompare(nameOf(b), "th"));
  const item = (k, label, n, sub, warn, off) => `<button type="button" class="sh-item${_group === k ? " is-on" : ""}${off ? " is-off" : ""}" onclick="setGroup('${esc(k)}')">
    <span class="t">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ""}</span><span class="n${warn && n ? " w" : ""}">${fmtN(n)}</span></button>`;
  $("sideList").innerHTML =
    (q ? "" : item("all", "ทุกร้าน", shops.length) + item("orphan", "ไม่มีเซลล์ดูแล", orphan, "", true) + item("blocked", "เซลล์ถูกระงับ", blocked, "", true))
    + `<div class="sh-gh">เซลล์ (${fmtN(people.length)})</div>`
    + (people.map((u) => item(u.id, nameOf(u), cnt[u.id] || 0, [u.username, u.area, isActive(u) ? "" : "ระงับ", roleKey(u.role) === "sales" ? "" : roleKey(u.role)].filter(Boolean).join(" · "), false, !isActive(u))).join("") || `<div class="as-empty">ไม่พบเซลล์</div>`);
}
function setGroup(k) {
  _group = k; _limit = PAGE; _sel.clear();
  renderSide(); render();
}
function groupLabel() {
  if (_group === "all") return "ทุกร้าน";
  if (_group === "orphan") return "ร้านที่ไม่มีเซลล์ดูแล";
  if (_group === "blocked") return "ร้านที่เซลล์ถูกระงับ";
  const u = users.find((x) => x.id === _group);
  return u ? `ร้านของ ${nameOf(u)}${isActive(u) ? "" : " (ระงับ)"}` : "ร้านค้า";
}

// ============================================================
// ตาราง
// ============================================================
function filtered() {
  const m = byId(), q = $("searchShop").value.trim().toLowerCase();
  const pv = $("filterProvince").value, st = $("filterStatus").value;
  return shops.filter((s) => {
    if (_group === "orphan" && !isOrphan(s, m)) return false;
    if (_group === "blocked" && !isBlocked(s, m)) return false;
    if (!["all", "orphan", "blocked"].includes(_group) && s.sale_id !== _group) return false;
    if (pv === "_none" ? (s.province || "").trim() : pv && (s.province || "").trim() !== pv) return false;
    if (st === "active" && !isActive(s)) return false;
    if (st === "inactive" && isActive(s)) return false;
    if (q && ![s.shop_name, s.shop_code, s.province, nameOf(ownerOf(s, m))].join(" ").toLowerCase().includes(q)) return false;
    return true;
  });
}
function render() {
  closeMenu();
  const m = byId(), list = filtered(), shown = list.slice(0, _limit);
  $("groupTitle").textContent = groupLabel();
  $("resultText").textContent = `${fmtN(list.length)} ร้าน`;
  $("moreBox").hidden = list.length <= _limit;
  if (!list.length) {
    $("shopTable").innerHTML = `<tr><td colspan="7" class="as-empty">${_group === "orphan" && !shops.some((s) => isOrphan(s, m)) ? "ทุกร้านมีเซลล์ดูแลแล้ว" : "ไม่พบร้านตามเงื่อนไข"}</td></tr>`;
  } else {
    $("shopTable").innerHTML = shown.map((s) => {
      const o = ownerOf(s, m), id = esc(s.id), sel = _sel.has(s.id);
      return `<tr class="${sel ? "is-sel" : ""}${isActive(s) ? "" : " is-off"}">
        <td class="c-cb"><input type="checkbox" data-id="${id}" ${sel ? "checked" : ""} aria-label="เลือก ${esc(s.shop_name)}" /></td>
        <td>${s.shop_code ? `<span class="at3-code">${esc(s.shop_code)}</span>` : `<span class="as-muted">—</span>`}</td>
        <td class="sh-name">${esc(s.shop_name || "-")}</td>
        <td>${s.province ? esc(s.province) : `<span class="as-muted">—</span>`}</td>
        <td>${o ? `${esc(nameOf(o))}${isActive(o) ? "" : ` <span class="as-pill off">ระงับ</span>`}` : `<span class="as-flag">ไม่มีเซลล์ดูแล</span>`}</td>
        <td>${isActive(s) ? `<span class="as-pill">Active</span>` : `<span class="as-pill off">${esc(s.status || "ไม่ Active")}</span>`}</td>
        <td class="c-act"><div class="at3-act">
          ${o && isActive(o) ? `<button type="button" class="as-btn sm" onclick="openShopModal('${id}')"><span class="material-symbols-outlined">edit</span>แก้ไข</button>`
            : `<button type="button" class="as-btn sm" onclick="openMove('${id}')"><span class="material-symbols-outlined">person_add</span>กำหนดเซลล์</button>`}
          <button type="button" class="as-btn sm ic" data-menu="${id}" onclick="openMenu(event, '${id}')" title="เพิ่มเติม" aria-label="เพิ่มเติม" aria-haspopup="menu"><span class="material-symbols-outlined">more_horiz</span></button>
        </div></td></tr>`;
    }).join("");
  }
  syncSelection();
}
function showMore() { _limit += PAGE; render(); }

// ============================================================
// เลือกหลายร้าน
// ============================================================
function syncSelection() {
  const boxes = [...document.querySelectorAll('#shopTable input[type="checkbox"]')];
  $("selectAll").checked = boxes.length > 0 && boxes.every((b) => b.checked);
  $("selectAll").indeterminate = !$("selectAll").checked && boxes.some((b) => b.checked);
  $("bulkBar").hidden = !_sel.size;
  $("bulkCount").textContent = `เลือก ${fmtN(_sel.size)} ร้าน`;
}
function clearSelection() { _sel.clear(); render(); }
function selectedIds() { return [..._sel]; }

// ============================================================
// บันทึก (ตรวจว่ามีแถวถูกแก้จริง — RLS)
// ============================================================
async function updateShops(ids, patch, okMsg) {
  if (_busy || !ids.length) return false;
  _busy = true;
  try {
    let done = 0;
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabaseClient.from("shops").update(patch).in("id", ids.slice(i, i + 200)).select("id");
      if (error) throw error;
      done += Array.isArray(data) ? data.length : 0;
    }
    if (!done) throw new Error("ไม่มีสิทธิ์แก้ไขร้านค้า (ตรวจ RLS ของตาราง shops)");
    ids.forEach((id) => { const s = shops.find((x) => x.id === id); if (s) Object.assign(s, patch); });
    _sel.clear(); renderSide(); render();
    toast(done < ids.length ? `${okMsg} (${fmtN(done)} จาก ${fmtN(ids.length)} ร้าน)` : okMsg);
    return true;
  } catch (e) {
    console.error("updateShops:", e);
    eaAlert("บันทึกไม่สำเร็จ: " + (e.message || e));
    return false;
  } finally { _busy = false; }
}
async function deleteShops(ids) {
  if (_busy || !ids.length) return;
  _busy = true;
  try {
    let done = 0;
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabaseClient.from("shops").delete().in("id", ids.slice(i, i + 200)).select("id");
      if (error) throw error;
      done += Array.isArray(data) ? data.length : 0;
    }
    if (!done) throw new Error("ไม่มีสิทธิ์ลบร้านค้า (ตรวจ RLS ของตาราง shops)");
    const gone = new Set(ids); shops = shops.filter((s) => !gone.has(s.id));
    _sel.clear(); renderSide(); render();
    toast(`ลบ ${fmtN(done)} ร้านแล้ว`);
  } catch (e) {
    eaAlert("ลบไม่สำเร็จ: " + (e.code === "23503" ? "ร้านนี้มีข้อมูลอื่นอ้างอิงอยู่ (รายงาน / คำสั่งซื้อ ฯลฯ) — แนะนำให้เอาเซลล์ออกแทนการลบ" : e.message || e));
  } finally { _busy = false; }
}
async function bulkMove() {
  const to = $("bulkSale").value, ids = selectedIds();
  if (!to) { eaAlert("เลือกเซลล์ที่จะย้ายร้านไปให้ก่อน"); $("bulkSale").focus(); return; }
  const u = users.find((x) => x.id === to);
  if (!(await eaConfirm(`ย้าย ${fmtN(ids.length)} ร้านไปให้ ${nameOf(u)}?`, { okText: "ย้าย" }))) return;
  await updateShops(ids, { sale_id: to }, `ย้าย ${fmtN(ids.length)} ร้านไปให้ ${nameOf(u)} แล้ว`);
}
async function bulkUnlink() {
  const ids = selectedIds();
  if (!(await eaConfirm(`เอาเซลล์ผู้ดูแลออกจาก ${fmtN(ids.length)} ร้าน?\nร้านจะอยู่ในกลุ่ม "ไม่มีเซลล์ดูแล"`, { type: "warning", okText: "เอาออก" }))) return;
  await updateShops(ids, { sale_id: null }, `เอาเซลล์ออกจาก ${fmtN(ids.length)} ร้านแล้ว`);
}
async function bulkDelete() {
  const ids = selectedIds();
  if (!(await eaConfirm(`ลบ ${fmtN(ids.length)} ร้านออกจากระบบ?\n⚠️ กู้คืนไม่ได้`, { type: "danger", okText: "ลบ" }))) return;
  await deleteShops(ids);
}

// ============================================================
// เมนู ⋯
// ============================================================
function openMenu(ev, id) {
  ev.stopPropagation();
  if (_menuId === id) { closeMenu(); return; }
  const s = shops.find((x) => x.id === id); if (!s) return;
  const btn = ev.currentTarget, m = $("rowMenu");
  m.innerHTML = `
    <button type="button" role="menuitem" onclick="menuDo('edit')"><span class="material-symbols-outlined">edit</span>แก้ไขร้าน</button>
    <button type="button" role="menuitem" onclick="menuDo('move')"><span class="material-symbols-outlined">swap_horiz</span>${s.sale_id ? "ย้ายให้เซลล์คนอื่น" : "กำหนดเซลล์ผู้ดูแล"}</button>
    <button type="button" role="menuitem" onclick="menuDo('unlink')" ${s.sale_id ? "" : "disabled"}><span class="material-symbols-outlined">link_off</span>เอาเซลล์ออก</button>
    <button type="button" role="menuitem" class="bad" onclick="menuDo('delete')"><span class="material-symbols-outlined">delete</span>ลบร้าน</button>`;
  m.hidden = false;
  const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.top = Math.max(8, r.bottom + 4 + mh > window.innerHeight ? r.top - mh - 4 : r.bottom + 4) + "px";
  m.style.left = Math.max(8, Math.min(r.right - mw, window.innerWidth - mw - 8)) + "px";
  document.querySelectorAll("[data-menu].is-open").forEach((b) => b.classList.remove("is-open"));
  btn.classList.add("is-open");
  _menuId = id;
}
function closeMenu() {
  const m = $("rowMenu"); if (m) m.hidden = true;
  document.querySelectorAll("[data-menu].is-open").forEach((b) => b.classList.remove("is-open"));
  _menuId = null;
}
async function menuDo(a) {
  const id = _menuId; closeMenu(); if (!id) return;
  const s = shops.find((x) => x.id === id); if (!s) return;
  if (a === "edit") openShopModal(id);
  else if (a === "move") openMove(id);
  else if (a === "unlink") { if (await eaConfirm(`เอาเซลล์ผู้ดูแลออกจาก “${s.shop_name}”?`, { type: "warning", okText: "เอาออก" })) await updateShops([id], { sale_id: null }, "เอาเซลล์ออกแล้ว"); }
  else if (a === "delete") { if (await eaConfirm(`ลบร้าน “${s.shop_name}” ออกจากระบบ?\n⚠️ กู้คืนไม่ได้`, { type: "danger", okText: "ลบ" })) await deleteShops([id]); }
}

// ============================================================
// ย้ายร้านเดียว
// ============================================================
function openMove(id) {
  const s = shops.find((x) => x.id === id); if (!s) return;
  const o = s.sale_id ? users.find((u) => u.id === s.sale_id) : null;
  _moveId = id;
  $("moveTitle").textContent = o ? "ย้ายร้านให้เซลล์คนอื่น" : "กำหนดเซลล์ผู้ดูแล";
  $("moveInfo").innerHTML = `<span class="material-symbols-outlined">storefront</span><span><b>${esc(s.shop_name)}</b>${s.province ? " · " + esc(s.province) : ""}<br>ผู้ดูแลตอนนี้: ${o ? esc(nameOf(o)) + (isActive(o) ? "" : " (ระงับ)") : "ไม่มี"}</span>`;
  $("moveSale").innerHTML = saleOptions("— เลือกเซลล์ —");
  $("moveSale").value = "";
  $("moveErr").hidden = true;
  $("moveModal").hidden = false;
  setTimeout(() => $("moveSale").focus(), 50);
}
function closeMove() { $("moveModal").hidden = true; _moveId = null; }
async function confirmMove() {
  const to = $("moveSale").value;
  if (!to) { $("moveErr").textContent = "กรุณาเลือกเซลล์"; $("moveErr").hidden = false; return; }
  const s = shops.find((x) => x.id === _moveId); if (!s) return;
  if (to === s.sale_id) { closeMove(); return; }
  $("moveBtn").disabled = true;
  const ok = await updateShops([s.id], { sale_id: to }, `ย้าย “${s.shop_name}” ให้ ${nameOf(users.find((u) => u.id === to))} แล้ว`);
  $("moveBtn").disabled = false;
  if (ok) closeMove();
}

// ============================================================
// เพิ่ม / แก้ไขร้าน
// ============================================================
function openShopModal(id) {
  closeMenu();
  const s = id ? shops.find((x) => x.id === id) : null;
  _editId = s ? s.id : null;
  $("shopTitle").textContent = s ? "แก้ไขร้านค้า" : "เพิ่มร้านค้า";
  $("fName").value = s?.shop_name || "";
  $("fCode").value = s?.shop_code || "";
  $("fSale").innerHTML = saleOptions("— ไม่มีเซลล์ดูแล —");
  // เซลล์เดิมที่ถูกระงับ / ไม่ใช่ Sales → ยังแสดงให้เห็น
  if (s?.sale_id && !movable().some((u) => u.id === s.sale_id)) {
    const o = users.find((u) => u.id === s.sale_id);
    $("fSale").insertAdjacentHTML("beforeend", `<option value="${esc(s.sale_id)}">${esc(o ? nameOf(o) : "ผู้ใช้ที่ถูกลบ")} (เดิม${o && !isActive(o) ? " · ระงับ" : ""})</option>`);
  }
  $("fSale").value = s ? (s.sale_id || "") : (["all", "orphan", "blocked"].includes(_group) ? "" : _group);
  const pv = (s?.province || "").trim();
  if (pv && ![...$("fProvince").options].some((o) => o.value === pv)) $("fProvince").insertAdjacentHTML("beforeend", `<option>${esc(pv)}</option>`);
  $("fProvince").value = pv;
  $("shopErr").hidden = true;
  $("shopModal").hidden = false;
  setTimeout(() => $("fName").focus(), 50);
}
function closeShopModal() { $("shopModal").hidden = true; _editId = null; }
async function saveShop() {
  if (_busy) return;
  const err = (m) => { $("shopErr").textContent = m; $("shopErr").hidden = false; };
  const name = $("fName").value.trim(), code = $("fCode").value.trim();
  if (!name) return err("กรุณาใส่ชื่อร้าน");
  if (code && shops.some((x) => x.id !== _editId && (x.shop_code || "").trim().toLowerCase() === code.toLowerCase())) return err(`รหัสร้าน “${code}” มีอยู่แล้ว`);
  const row = { shop_name: name, shop_code: code || null, province: $("fProvince").value || null, sale_id: $("fSale").value || null };
  _busy = true; $("shopSaveBtn").disabled = true;
  try {
    if (_editId) {
      const { data, error } = await supabaseClient.from("shops").update(row).eq("id", _editId).select("id");
      if (error) throw error;
      if (Array.isArray(data) && !data.length) throw new Error("ไม่มีสิทธิ์แก้ไขร้านนี้ (ตรวจ RLS ของตาราง shops)");
      Object.assign(shops.find((x) => x.id === _editId) || {}, row);
      toast("บันทึกร้านแล้ว");
    } else {
      const { data, error } = await supabaseClient.from("shops").insert({ ...row, status: "active" }).select("id, shop_name, shop_code, province, sale_id, status, created_at").single();
      if (error) throw error;
      shops.unshift(data || { ...row, status: "active" });
      toast(`เพิ่มร้าน “${name}” แล้ว`);
    }
    closeShopModal(); renderSide(); render();
  } catch (e) {
    err("บันทึกไม่สำเร็จ: " + (e.code === "23505" ? "รหัสร้านนี้มีอยู่แล้ว" : e.message || e));
  } finally { _busy = false; $("shopSaveBtn").disabled = false; }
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

  $("searchShop").addEventListener("input", () => { _limit = PAGE; render(); });
  $("filterProvince").addEventListener("change", () => { _limit = PAGE; render(); });
  $("filterStatus").addEventListener("change", () => { _limit = PAGE; render(); });
  $("saleSearch").addEventListener("input", renderSide);
  $("shopTable").addEventListener("change", (e) => {
    const id = e.target.dataset?.id; if (!id) return;
    e.target.checked ? _sel.add(id) : _sel.delete(id);
    e.target.closest("tr").classList.toggle("is-sel", e.target.checked);
    syncSelection();
  });
  $("selectAll").addEventListener("change", (e) => {
    document.querySelectorAll('#shopTable input[type="checkbox"]').forEach((b) => { b.checked = e.target.checked; e.target.checked ? _sel.add(b.dataset.id) : _sel.delete(b.dataset.id); b.closest("tr").classList.toggle("is-sel", e.target.checked); });
    syncSelection();
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#rowMenu, [data-menu]")) closeMenu(); });
  window.addEventListener("scroll", closeMenu, true);
  window.addEventListener("resize", closeMenu);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeMenu(); closeShopModal(); closeMove(); }
    if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) { e.preventDefault(); $("searchShop").focus(); }
  });
  [$("shopModal"), $("moveModal")].forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) { closeShopModal(); closeMove(); } }));

  // เปิดตรง: ?sale=<id> · ?filter=orphan|blocked
  const q = new URLSearchParams(location.search);
  if (q.get("sale")) _group = q.get("sale");
  else if (["orphan", "blocked"].includes(q.get("filter"))) _group = q.get("filter");
  await loadAll();
  if (!["all", "orphan", "blocked"].includes(_group) && !users.some((u) => u.id === _group)) setGroup("all");
});
