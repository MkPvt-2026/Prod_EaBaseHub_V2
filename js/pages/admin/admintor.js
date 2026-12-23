// ============================================================
// admintor.js v2.0 — ผู้ใช้งานและสิทธิ์ (Admin · ใช้บนโน้ตบุ๊กเป็นหลัก)
//
// ตาราง profiles: id, email, username, display_name, role, status, area, manager_id, created_at
// ผู้สมัครใหม่ (register.js) = role "user" + status "Inactive" → Admin กำหนด Role แล้วเปิดใช้งาน
//
// v2.0 แก้จากเดิม
//  - ชื่อที่มี & < > แสดงเพี้ยน (escape ซ้ำ 2 ครั้ง)
//  - Admin ระงับ / ลบ / ลด Role ของตัวเองได้ → ล็อกตัวเองออกจากระบบ · กันลดจำนวน Admin ที่ใช้งานได้จนเหลือ 0
//  - role "sale" / "Admin" / "adminqc" (สะกดต่างกัน) ไม่ถูกนับ/กรอง และเปิดแก้ไขแล้วช่อง Role ว่าง
//    → แสดงตาม role ที่ถูกต้อง และบันทึกเป็นค่ามาตรฐาน (เช่น sale → sales ซึ่งหน้า sales ใช้)
//  - สถานะตัวพิมพ์เล็ก/ว่าง ทำให้บันทึกไม่ได้ · ตัวกรองสถานะต้องตรงตัวพิมพ์
//  - บันทึก/เปลี่ยนสถานะ "ไม่มี error" แต่ไม่มีแถวถูกแก้ (สิทธิ์ RLS) → หน้าบอกว่าสำเร็จ · ตอนนี้ตรวจผลจริง
//  - ระงับใช้งานไม่มีถามยืนยัน · กดซ้ำได้ระหว่างบันทึก
//  - ลบผู้ใช้ที่ยังมีร้านในความดูแล → ร้านกลายเป็นไม่มีผู้ดูแล · ตอนนี้ตรวจก่อนและไม่ให้ลบ
//  - อนุมัติผู้สมัครเป็น role "user" ซึ่งไม่มีหน้าให้ใช้ → บังคับเลือก Role งาน
//  - เพิ่ม "หัวหน้าทีม (Manager)" (profiles.manager_id) ใช้กับการอนุมัติราคาพิเศษขั้น Manager
//  - ชื่อบนหัวเว็บเดิมถูกทับด้วยอีเมลจากสคริปต์ในหน้า
//
// v3.0 (17 ธ.ค. 2569) — หน้าตาใหม่ (เมนูซ้ายจาก admin-shell.js · สีเขียวชุดเดียว)
//  - ปุ่ม "เพิ่มผู้ใช้": สร้างบัญชีเข้าระบบ (Auth) + โปรไฟล์ที่เปิดใช้งานทันที ด้วยรหัสผ่านชั่วคราว
//    ใช้ client แยกที่ไม่เก็บ session → Admin ไม่ถูกออกจากระบบ
//  - แต่ละแถวเหลือปุ่ม "แก้ไข" + เมนู ⋯ (ระงับ/เปิดใช้ · ส่งลิงก์ตั้งรหัสผ่านใหม่ · ลบ)
//  - ตัวกรองสถานะเป็นปุ่มเลือก (ทั้งหมด / ใช้งานได้ / รออนุมัติ / ระงับ) + เลือก Role
//  - v3.1: เพิ่ม Role "ประสานงานขาย" (salesCoordinator) ให้เลือกตอนเพิ่ม/แก้ไขผู้ใช้
//  - v3.2: เพิ่ม Role โรงงาน "พนักงานโรงงาน" (factoryStaff) · "หัวหน้างานโรงงาน" (factorySupervisor) (21 ธ.ค. 69)
//  - v3.4: กล่องสิทธิ์เพิ่ม "แอปฝ่ายบัญชี" (profiles.acc_apps · sql/migrations/012)
//  - v3.3: กล่อง "ระบบบันทึกของเสีย" ในหน้าแก้ไขผู้ใช้ — เลือกแอปของเสีย + แผนกที่ดูแลรายคน (profiles.factory_apps / factory_depts)
//  - v3.5: ช่อง "รหัสเซลใน Express" (profiles.express_sales_code · sql/migrations/021) ในหน้าแก้ไขผู้ใช้ (22 ธ.ค. 69)
//  - เปิดจากหน้าหลักได้: ?add=1 · ?approve=<id> · ?delete=<id> · ?status=pending · ?role=sales
// ============================================================
"use strict";

const ROLES = [
  { v: "sales", label: "Sales", icon: "badge", help: "พนักงานขาย — รายงานเยี่ยมร้าน แบบฟอร์ม เคลม" },
  { v: "salesCoordinator", label: "ประสานงานขาย", icon: "support_agent", help: "ฝ่ายประสานงานขาย — รับและจัดการคิวคำสั่งซื้อจากเซลล์" },
  { v: "manager", label: "Manager", icon: "supervisor_account", help: "หัวหน้าทีม — ดูรายงานทีม อนุมัติราคาพิเศษขั้นที่ 1" },
  { v: "marketing", label: "Marketing", icon: "campaign", help: "การตลาด — ประชาสัมพันธ์ ขอราคาพิเศษ" },
  { v: "executive", label: "Executive", icon: "workspace_premium", help: "ผู้บริหาร — ภาพรวม และอนุมัติขั้นสุดท้าย" },
  { v: "accounting", label: "Accounting", icon: "account_balance", help: "บัญชี — วงเงินลูกค้า" },
  { v: "adminQc", label: "Admin QC", icon: "verified_user", help: "QC — งานเคลมและตรวจคุณภาพ" },
  { v: "factoryStaff", label: "พนักงานโรงงาน", icon: "precision_manufacturing", help: "โรงงาน — บันทึกของเสียของแผนกที่ดูแล" },
  { v: "factorySupervisor", label: "หัวหน้างานโรงงาน", icon: "engineering", help: "โรงงาน — บันทึกของเสีย พิมพ์ QR แผนก (หน้าตรวจรายวันมาในรอบถัดไป)" },
  { v: "admin", label: "Admin", icon: "shield", help: "ผู้ดูแลระบบ — เข้าได้ทุกหน้า จัดการผู้ใช้" },
  { v: "user", label: "User (ยังไม่กำหนด)", icon: "person", help: "ยังไม่มีหน้าที่ใช้งานได้ — ใช้กับผู้สมัครที่ยังไม่อนุมัติ" },
];
const ROLE_BY = Object.fromEntries(ROLES.map((r) => [r.v.toLowerCase(), r]));

let allUsers = [];
let _status = "";      // "" | "active" | "pending" | "inactive"
let _editId = null;
let _deleteId = null;
let _menuId = null;
let _busy = false;
// ============================================================
// ตัวช่วย
// ============================================================
function esc(t) { return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function $(id) { return document.getElementById(id); }
function roleKey(role) { const r = String(role || "").trim().toLowerCase().replace(/\s/g, ""); return r === "sale" ? "sales" : r; }
function roleMeta(role) { return ROLE_BY[roleKey(role)] || null; }
function canonRole(role) { return roleMeta(role)?.v || "user"; }
function isActive(u) { return String(u.status || "").trim().toLowerCase() === "active"; }
function isPending(u) { return !isActive(u) && roleKey(u.role) === "user"; } // ผู้สมัครใหม่
// บัญชีแบบไม่มีอีเมล (สร้างจาก sql/admin_users.sql) ใช้อีเมลภายในนี้ · ไม่แสดงให้เห็น
const NOMAIL_DOMAIN = "@nomail.eabasehub.local";
const isNoMail = (u) => String(u?.email || "").toLowerCase().endsWith(NOMAIL_DOMAIN);
function emailLabel(u) { return isNoMail(u) ? `Username: ${u.username || "-"} · ไม่มีอีเมล` : (u?.email || "-"); }
function nameOf(u) { return u?.display_name || u?.username || u?.email || "-"; }
function fmtDate(iso) { if (!iso) return "-"; const d = new Date(iso); return isNaN(d) ? "-" : d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }); }
function meId() { return window.currentUser?.id || null; }
function activeAdmins() { return allUsers.filter((u) => roleKey(u.role) === "admin" && isActive(u)); }
function toast(msg, type = "ok") {
  const t = $("atToast"); if (!t) return;
  t.textContent = msg; t.className = `as-toast${type === "ok" ? "" : " is-bad"} is-show`;
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("is-show"), 2800);
}
function roleBadge(role) {
  const m = roleMeta(role);
  if (!m) return `<span class="as-flag">${esc(role || "ไม่มี Role")}</span>`;
  return esc(m.label.replace(" (ยังไม่กำหนด)", ""));
}
function statusBadge(u) {
  if (isActive(u)) return `<span class="as-pill">ใช้งานได้</span>`;
  if (isPending(u)) return `<span class="as-pill w">รออนุมัติ</span>`;
  return `<span class="as-pill off">ระงับ</span>`;
}
const avatar = (u, cls = "") => `<span class="as-av${cls}">${esc(nameOf(u).trim().charAt(0).toUpperCase())}</span>`;

// ============================================================
// เริ่มต้น
// ============================================================
document.addEventListener("DOMContentLoaded", async () => {
  if (typeof supabaseClient === "undefined") { eaAlert("ระบบยังไม่พร้อม กรุณารีเฟรชหน้า"); return; }
  if (typeof protectPage === "function") await protectPage(["admin"]);
  if (!window.currentUser?.id && typeof loadCurrentUser === "function") await loadCurrentUser();
  if (roleKey(window.currentUser?.role) && roleKey(window.currentUser.role) !== "admin") return; // กำลังถูกพาออก
  const name = nameOf(window.currentUser);
  $("userName").textContent = name;
  $("userAvatar").textContent = name.trim().charAt(0).toUpperCase();
  setupFilters();
  await loadUsers();
  applyUrlParams();
});

// เปิดจากหน้าหลัก Admin: ?add=1 (&as=<role>) · ?approve=<id> · ?delete=<id> · ?status=pending · ?role=sales
function applyUrlParams() {
  const q = new URLSearchParams(location.search);
  if (!q.toString()) return;
  if (q.get("status")) setStatus(q.get("status"));
  if (q.get("role")) { $("filterRole").value = q.get("role"); renderTable(); }
  if (q.get("add")) {
    openAddModal();
    // ?as=salesCoordinator → เลือกตำแหน่งไว้ให้ (มาจากปุ่ม "เพิ่มประสานงานขาย" หน้าทีม Sales)
    const as = q.get("as");
    if (as && [...$("addRole").options].some((o) => o.value === as)) { $("addRole").value = as; onAddRoleChange(); }
  }
  else if (q.get("approve") && allUsers.some((u) => u.id === q.get("approve"))) openEditModal(q.get("approve"), true);
  else if (q.get("delete") && allUsers.some((u) => u.id === q.get("delete"))) openDeleteModal(q.get("delete"));
  history.replaceState(null, "", location.pathname); // รีเฟรชแล้วไม่เปิดซ้ำ
}

function setupFilters() {
  $("filterRole").innerHTML = `<option value="">ทุก Role</option>` + ROLES.map((r) => `<option value="${r.v}">${esc(r.label.replace(" (ยังไม่กำหนด)", ""))}</option>`).join("") + `<option value="_unknown">ไม่มี / ไม่รู้จัก</option>`;
  $("editRole").innerHTML = ROLES.map((r) => `<option value="${r.v}">${esc(r.label)}</option>`).join("");
  $("addRole").innerHTML = ROLES.filter((r) => r.v !== "user").map((r) => `<option value="${r.v}">${esc(r.label)}</option>`).join("");
  $("filterRole").addEventListener("change", renderTable);
  $("searchUser").addEventListener("input", renderTable);
  $("editRole").addEventListener("change", onEditRoleChange);
  $("addRole").addEventListener("change", onAddRoleChange);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeMenu(); closeEditModal(); closeDeleteModal(); closeAddModal(); }
    if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) { e.preventDefault(); $("searchUser").focus(); }
  });
  [$("editModal"), $("deleteModal"), $("addModal")].forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) { closeEditModal(); closeDeleteModal(); closeAddModal(); } }));
  document.addEventListener("click", (e) => { if (!e.target.closest("#rowMenu, [data-menu]")) closeMenu(); });
  window.addEventListener("resize", closeMenu);
  document.querySelector(".at3-table-wrap").addEventListener("scroll", closeMenu);
  window.addEventListener("scroll", closeMenu, true);
}

// ============================================================
// โหลดข้อมูล
// ============================================================
async function loadUsers() {
  closeMenu();
  $("userTable").innerHTML = `<tr><td colspan="7" class="as-empty">กำลังโหลด...</td></tr>`;
  // คอลัมน์สิทธิ์ระบบของเสีย (sql/migrations/011) — ถ้ายังไม่ได้รัน SQL ก็ทำงานต่อได้ แค่ซ่อนกล่องสิทธิ์
  let res = await supabaseClient.from("profiles").select("id, email, username, display_name, role, status, area, manager_id, created_at, factory_apps, factory_depts, acc_apps").order("created_at", { ascending: false });
  if (res.error && /acc_apps/.test(res.error.message || "")) {
    window._noAccCol = true; // ยังไม่ได้รัน 012 → ซ่อนส่วนแอปบัญชี
    res = await supabaseClient.from("profiles").select("id, email, username, display_name, role, status, area, manager_id, created_at, factory_apps, factory_depts").order("created_at", { ascending: false });
  }
  if (res.error && /factory_/.test(res.error.message || "")) {
    window._noFactoryCols = true;
    res = await supabaseClient.from("profiles").select("id, email, username, display_name, role, status, area, manager_id, created_at").order("created_at", { ascending: false });
  }
  if (res.error && /manager_id/.test(res.error.message || "")) {
    // ฐานข้อมูลยังไม่มีคอลัมน์ manager_id → ทำงานต่อได้ แต่ซ่อนช่องหัวหน้าทีม
    window._noManagerCol = true;
    res = await supabaseClient.from("profiles").select("id, email, username, display_name, role, status, area, created_at").order("created_at", { ascending: false });
  }
  if (res.error) {
    console.error("loadUsers:", res.error);
    $("userTable").innerHTML = `<tr><td colspan="7" class="as-empty is-error">โหลดข้อมูลไม่สำเร็จ: ${esc(res.error.message)}</td></tr>`;
    return;
  }
  allUsers = res.data || [];
  await loadSalesCodes();
  $("areaList").innerHTML = [...new Set(allUsers.map((u) => (u.area || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th")).map((a) => `<option value="${esc(a)}"></option>`).join("");
  renderAll();
}
// ============================================================
// รหัสเซลใน Express (sql/migrations/020 + 021) — ดึงแยก ถ้ายังไม่ได้รัน SQL ก็แค่ซ่อนช่องนี้
// ============================================================
const SALES_CODE_ROLES = ["sales", "manager", "marketing"];
let _salesCodes = null; // [{code, name}] · null = ใช้ไม่ได้
async function loadSalesCodes() {
  const [codes, mine] = await Promise.all([
    supabaseClient.rpc("sd_sales_codes"),
    supabaseClient.from("profiles").select("id, express_sales_code"),
  ]);
  if (codes.error || mine.error) { _salesCodes = null; return; }
  _salesCodes = codes.data || [];
  const by = new Map((mine.data || []).map((p) => [p.id, p.express_sales_code]));
  allUsers.forEach((u) => { u.express_sales_code = by.get(u.id) || null; });
}
function fillSalesCode(u) {
  const cur = u.express_sales_code || "";
  const list = _salesCodes || [];
  const owner = (code) => allUsers.find((x) => x.id !== u.id && x.express_sales_code === code);
  $("editSalesCode").innerHTML = `<option value="">— ยังไม่ผูก —</option>` +
    list.map((c) => `<option value="${esc(c.code)}">${esc(c.code)} · ${esc(c.name || "")}${owner(c.code) ? ` (ใช้กับ ${esc(nameOf(owner(c.code)))})` : ""}</option>`).join("") +
    (cur && !list.some((c) => c.code === cur) ? `<option value="${esc(cur)}">${esc(cur)} (ยังไม่มียอดขาย)</option>` : "");
  $("editSalesCode").value = cur;
}
function renderAll() {
  // อนุมัติ/ลบผู้สมัครครบแล้วขณะกรอง "รออนุมัติ" → กลับไปแสดงทั้งหมด
  if (_status === "pending" && !allUsers.some(isPending)) _status = "";
  renderPending(); renderSeg(); renderTable();
  if (window.AdminShell) AdminShell.setBadge("pendingUsers", allUsers.filter(isPending).length);
}

// ============================================================
// ผู้สมัครใหม่
// ============================================================
function renderPending() {
  const list = allUsers.filter(isPending);
  $("pendingBox").hidden = !list.length;
  $("pendingCount").textContent = list.length;
  $("pendingList").innerHTML = list.slice(0, 8).map((u) => `
    <div class="at3-pend">
      ${avatar(u, " sm")}
      <span class="at3-pend-tx"><b>${esc(nameOf(u))}</b><small>${esc(emailLabel(u))} · ${fmtDate(u.created_at)}</small></span>
      <button type="button" class="as-btn sm pri" onclick="openEditModal('${esc(u.id)}', true)">อนุมัติ</button>
      <button type="button" class="as-btn sm ic" onclick="openDeleteModal('${esc(u.id)}')" title="ไม่อนุมัติ / ลบ" aria-label="ไม่อนุมัติ"><span class="material-symbols-outlined">close</span></button>
    </div>`).join("") + (list.length > 8 ? `<button type="button" class="at3-more" onclick="setStatus('pending')">ดูทั้งหมด ${list.length} คน ›</button>` : "");
}

// ============================================================
// ตัวกรองสถานะ
// ============================================================
function renderSeg() {
  const n = (fn) => allUsers.filter(fn).length;
  const segs = [
    { k: "", label: "ทั้งหมด", n: allUsers.length },
    { k: "active", label: "ใช้งานได้", n: n(isActive) },
    { k: "pending", label: "รออนุมัติ", n: n(isPending), w: true },
    { k: "inactive", label: "ระงับ", n: n((u) => !isActive(u) && !isPending(u)) },
  ];
  $("statusSeg").innerHTML = segs.map((g) => `<button type="button" role="tab" aria-selected="${_status === g.k}" class="${_status === g.k ? "is-on" : ""}${g.w && g.n ? " is-w" : ""}" onclick="setStatus('${g.k}')">${esc(g.label)}<b>${g.n}</b></button>`).join("");
}
function setStatus(k) {
  _status = ["", "active", "pending", "inactive"].includes(k) ? k : "";
  renderSeg(); renderTable();
}

// ============================================================
// ตาราง
// ============================================================
function filtered() {
  const q = $("searchUser").value.trim().toLowerCase();
  const rf = $("filterRole").value;
  const managers = new Map(allUsers.map((u) => [u.id, u]));
  return allUsers.filter((u) => {
    if (rf === "_unknown" ? !!roleMeta(u.role) : rf && roleKey(u.role) !== rf.toLowerCase()) return false;
    if (_status === "active" && !isActive(u)) return false;
    if (_status === "pending" && !isPending(u)) return false;
    if (_status === "inactive" && (isActive(u) || isPending(u))) return false;
    if (q) {
      const mg = managers.get(u.manager_id);
      const hay = [u.display_name, u.username, u.email, u.area, roleMeta(u.role)?.label, mg ? nameOf(mg) : ""].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }); // เรียงใหม่ล่าสุดก่อน (ตามที่โหลดมา)
}
function renderTable() {
  closeMenu();
  const rows = filtered();
  const byId = new Map(allUsers.map((u) => [u.id, u]));
  $("resultText").textContent = rows.length === allUsers.length ? `${rows.length} คน` : `${rows.length} จาก ${allUsers.length} คน`;
  if (!rows.length) { $("userTable").innerHTML = `<tr><td colspan="7" class="as-empty">ไม่พบผู้ใช้ตามเงื่อนไข</td></tr>`; return; }
  $("userTable").innerHTML = rows.map((u) => {
    const id = esc(u.id), me = u.id === meId(), mg = byId.get(u.manager_id);
    const needsMgr = roleKey(u.role) === "sales" && !u.manager_id && !window._noManagerCol;
    return `<tr class="${isActive(u) || isPending(u) ? "" : "is-off"}">
      <td><div class="at3-user">${avatar(u)}
        <span><b>${esc(u.display_name || "-")}${me ? `<span class="at3-me">คุณ</span>` : ""}</b><small>${esc(emailLabel(u))}</small></span></div></td>
      <td>${u.username ? `<span class="at3-code">${esc(u.username)}</span>` : `<span class="as-muted">—</span>`}</td>
      <td>${roleBadge(u.role)}</td>
      <td>${u.area ? esc(u.area) : (roleKey(u.role) === "sales" ? `<span class="as-flag">ไม่ระบุ</span>` : `<span class="as-muted">—</span>`)}</td>
      <td class="as-hide-t">${window._noManagerCol ? `<span class="as-muted">—</span>` : mg ? esc(nameOf(mg)) : needsMgr ? `<span class="as-flag">ยังไม่กำหนด</span>` : `<span class="as-muted">—</span>`}</td>
      <td>${statusBadge(u)}</td>
      <td class="c-act"><div class="at3-act">
        ${isPending(u)
          ? `<button type="button" class="as-btn sm pri" onclick="openEditModal('${id}', true)"><span class="material-symbols-outlined">how_to_reg</span>อนุมัติ</button>`
          : `<button type="button" class="as-btn sm" onclick="openEditModal('${id}')"><span class="material-symbols-outlined">edit</span>แก้ไข</button>`}
        <button type="button" class="as-btn sm ic" data-menu="${id}" onclick="openMenu(event, '${id}')" title="เพิ่มเติม" aria-label="เพิ่มเติม" aria-haspopup="menu"><span class="material-symbols-outlined">more_horiz</span></button>
      </div></td></tr>`;
  }).join("");
}

// ============================================================
// เมนู ⋯
// ============================================================
function openMenu(ev, id) {
  ev.stopPropagation();
  if (_menuId === id) { closeMenu(); return; }
  const u = allUsers.find((x) => x.id === id); if (!u) return;
  const me = u.id === meId();
  const btn = ev.currentTarget;
  const items = [];
  if (!isPending(u)) {
    items.push(isActive(u)
      ? `<button type="button" role="menuitem" onclick="menuDo('toggle')" ${me ? 'disabled title="ระงับบัญชีตัวเองไม่ได้"' : ""}><span class="material-symbols-outlined">block</span>ระงับการใช้งาน</button>`
      : `<button type="button" role="menuitem" onclick="menuDo('toggle')"><span class="material-symbols-outlined">check_circle</span>เปิดใช้งาน</button>`);
  }
  if (u.email && !isNoMail(u)) items.push(`<button type="button" role="menuitem" onclick="menuDo('reset')"><span class="material-symbols-outlined">forward_to_inbox</span>ส่งลิงก์ตั้งรหัสผ่านใหม่</button>`);
  items.push(`<button type="button" role="menuitem" onclick="menuDo('setpw')"><span class="material-symbols-outlined">lock_reset</span>ตั้งรหัสผ่านใหม่ให้เลย</button>`);
  items.push(`<button type="button" role="menuitem" class="bad" onclick="menuDo('delete')" ${me ? 'disabled title="ลบบัญชีตัวเองไม่ได้"' : ""}><span class="material-symbols-outlined">delete</span>${isPending(u) ? "ไม่อนุมัติ / ลบ" : "ลบผู้ใช้"}</button>`);
  const m = $("rowMenu");
  m.innerHTML = items.join("");
  m.hidden = false;
  const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  const top = r.bottom + 4 + mh > window.innerHeight ? r.top - mh - 4 : r.bottom + 4;
  m.style.top = Math.max(8, top) + "px";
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
function menuDo(action) {
  const id = _menuId; closeMenu(); if (!id) return;
  if (action === "toggle") toggleStatus(id);
  else if (action === "reset") sendReset(id);
  else if (action === "setpw") adminSetPassword(id);
  else if (action === "delete") openDeleteModal(id);
}
// Admin ตั้งรหัสผ่านใหม่ให้ (ต้องรัน sql/admin_users.sql) · จำเป็นสำหรับบัญชีไม่มีอีเมล
async function adminSetPassword(id) {
  const u = allUsers.find((x) => x.id === id); if (!u) return;
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const a = new Uint32Array(8); (window.crypto || window.msCrypto).getRandomValues(a);
  const pw = "Ea-" + Array.from(a, (n) => abc[n % abc.length]).join("");
  if (!(await eaConfirm(`ตั้งรหัสผ่านใหม่ให้ ${nameOf(u)}?\n\nรหัสผ่านใหม่: ${pw}\n\nรหัสเดิมจะใช้ไม่ได้ทันที`, { type: "warning", okText: "ตั้งรหัสใหม่" }))) return;
  try {
    const { error } = await supabaseClient.rpc("admin_set_password", { p_user: u.id, p_password: pw });
    if (error) throw error;
    toast(`ตั้งรหัสผ่านใหม่ให้ ${nameOf(u)} แล้ว`, "ok");
    eaAlert(`ตั้งรหัสผ่านใหม่แล้ว\n\n${isNoMail(u) ? "Username" : "เข้าระบบด้วย"}: ${isNoMail(u) ? u.username : (u.username || u.email)}\nรหัสผ่านใหม่: ${pw}\n\nส่งข้อมูลนี้ให้ผู้ใช้`);
  } catch (e) {
    const m = e.message || String(e);
    eaAlert("ตั้งรหัสผ่านไม่สำเร็จ: " + (/admin_set_password|function|schema cache/i.test(m) ? "ยังไม่ได้รัน sql/admin_users.sql" : m));
  }
}
async function sendReset(id) {
  const u = allUsers.find((x) => x.id === id); if (!u?.email) return;
  if (!(await eaConfirm(`ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่ ${u.email}?`, { okText: "ส่งลิงก์" }))) return;
  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(u.email, { redirectTo: `${location.origin}/pages/auth/resetPassword.html` });
    if (error) throw error;
    toast(`ส่งลิงก์ไปที่ ${u.email} แล้ว`, "ok");
  } catch (e) {
    eaAlert("ส่งลิงก์ไม่สำเร็จ: " + (e.message || e));
  }
}

// ============================================================
// เปลี่ยนสถานะ
// ============================================================
async function toggleStatus(id) {
  if (_busy) return;
  const u = allUsers.find((x) => x.id === id); if (!u) return;
  const toActive = !isActive(u);
  if (!toActive) {
    if (u.id === meId()) { eaAlert("ระงับบัญชีตัวเองไม่ได้"); return; }
    if (roleKey(u.role) === "admin" && activeAdmins().length <= 1) { eaAlert("ต้องมี Admin ที่ใช้งานได้อย่างน้อย 1 คน"); return; }
    if (!(await eaConfirm(`ระงับการใช้งานของ ${nameOf(u)}?\nผู้ใช้จะเข้าระบบไม่ได้จนกว่าจะเปิดใช้อีกครั้ง`, { type: "danger", okText: "ระงับการใช้งาน" }))) return;
  } else if (!roleMeta(u.role) || roleKey(u.role) === "user") {
    openEditModal(id, true); return; // ต้องเลือก Role ก่อนเปิดใช้งาน
  }
  await updateProfile(id, { status: toActive ? "Active" : "Inactive" }, toActive ? `เปิดใช้งาน ${nameOf(u)} แล้ว` : `ระงับ ${nameOf(u)} แล้ว`);
}

// อัปเดตและตรวจว่ามีแถวถูกแก้จริง (กรณีสิทธิ์ RLS ไม่ให้แก้ จะไม่มี error แต่ไม่มีแถว)
async function updateProfile(id, patch, okMsg) {
  _busy = true;
  try {
    const { data, error } = await supabaseClient.from("profiles").update(patch).eq("id", id).select("id");
    if (error) throw error;
    if (Array.isArray(data) && !data.length) throw new Error("ไม่มีสิทธิ์แก้ไขผู้ใช้นี้ (ตรวจ RLS ของตาราง profiles)");
    const u = allUsers.find((x) => x.id === id); if (u) Object.assign(u, patch);
    renderAll();
    toast(okMsg, "ok");
    return true;
  } catch (e) {
    console.error("updateProfile:", e);
    eaAlert("บันทึกไม่สำเร็จ: " + (e.code === "23505" ? "Username นี้ถูกใช้แล้ว" : e.message));
    return false;
  } finally { _busy = false; }
}

// ============================================================
// แก้ไข / อนุมัติ
// ============================================================
function openEditModal(id, approving) {
  const u = allUsers.find((x) => x.id === id); if (!u) return;
  _editId = id;
  const me = u.id === meId();
  $("editTitle").textContent = approving ? "อนุมัติผู้สมัคร" : "แก้ไขผู้ใช้";
  $("editWho").innerHTML = `${avatar(u)}<span><b>${esc(nameOf(u))}</b><small>${esc(emailLabel(u))} · สร้าง ${fmtDate(u.created_at)}</small></span>`;
  $("editDisplayName").value = u.display_name || "";
  $("editUsername").value = u.username || "";
  const r = canonRole(u.role);
  $("editRole").value = approving && r === "user" ? "sales" : r;
  $("editStatus").value = approving ? "Active" : (isActive(u) ? "Active" : "Inactive");
  $("editArea").value = u.area || "";
  // หัวหน้าทีม: Manager ที่ใช้งานได้ (ยกเว้นตัวเอง)
  const mgrs = allUsers.filter((m) => roleKey(m.role) === "manager" && m.id !== u.id).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "th"));
  $("editManager").innerHTML = `<option value="">— ไม่มี —</option>` + mgrs.map((m) => `<option value="${esc(m.id)}">${esc(nameOf(m))}${m.area ? " · " + esc(m.area) : ""}${isActive(m) ? "" : " (ระงับ)"}</option>`).join("")
    + (u.manager_id && !mgrs.some((m) => m.id === u.manager_id) ? `<option value="${esc(u.manager_id)}">(หัวหน้าเดิม — ไม่ใช่ Manager แล้ว)</option>` : "");
  $("editManager").value = u.manager_id || "";
  $("managerField").hidden = !!window._noManagerCol;
  // ป้องกันล็อกตัวเอง
  $("editRole").disabled = me; $("editStatus").disabled = me;
  const notes = [];
  if (me) notes.push("นี่คือบัญชีของคุณ — เปลี่ยน Role หรือระงับตัวเองไม่ได้ (กันล็อกตัวเองออกจากระบบ)");
  if (roleMeta(u.role) && u.role !== canonRole(u.role)) notes.push(`Role ในระบบสะกดเป็น “${u.role}” — บันทึกแล้วจะปรับเป็น “${canonRole(u.role)}” ให้หน้าใช้งานถูกต้อง`);
  if (!roleMeta(u.role) && u.role) notes.push(`Role “${u.role}” ไม่มีในระบบ — กรุณาเลือก Role ใหม่`);
  $("editNote").hidden = !notes.length; $("editNote").innerHTML = notes.map(esc).join("<br>");
  $("editErr").hidden = true;
  fillFactoryPerm(u);
  fillSalesCode(u);
  onEditRoleChange();
  $("editModal").hidden = false;
  setTimeout(() => (approving ? $("editRole") : $("editDisplayName")).focus(), 50);
}
function onEditRoleChange() {
  const r = ROLE_BY[$("editRole").value.toLowerCase()];
  $("roleHelp").textContent = r ? r.help : "";
  $("salesCodeField").hidden = !_salesCodes || !SALES_CODE_ROLES.includes($("editRole").value);
  $("managerField").classList.toggle("is-dim", !["sales", "marketing"].includes($("editRole").value) && !window._noManagerCol);
}
function closeEditModal() { $("editModal").hidden = true; _editId = null; }

// ============================================================
// สิทธิ์ระบบบันทึกของเสีย (รายคน)
//   factory_apps ว่าง (null) = ใช้ค่าตาม Role (roleConfig.js factoryAppsOf) → พอกดบันทึกจะจดค่าที่เลือกไว้จริง
//   factory_depts ว่าง = ทุกแผนก
// ============================================================
let _fxDepts = null;    // [{code,name}]
let _fxPermDirty = false;
let _accPermDirty = false;
async function loadFactoryDepts() {
  if (_fxDepts) return _fxDepts;
  const { data, error } = await supabaseClient.from("factory_departments").select("code, name, sort_order, is_active").order("sort_order");
  _fxDepts = error ? [] : (data || []).filter((d) => d.is_active);
  return _fxDepts;
}
function fillFactoryPerm(u) {
  const box = $("fxPerm");
  if (!box) return;
  box.hidden = !!window._noFactoryCols || typeof FACTORY_APPS === "undefined";
  if (box.hidden) return;
  _fxPermDirty = false;
  const apps = typeof factoryAppsOf === "function" ? factoryAppsOf(u) : (u.factory_apps || []);
  $("fxApps").innerHTML = FACTORY_APPS.map((a) =>
    `<label class="at3-fx-app${apps.includes(a.k) ? " on" : ""}"><input type="checkbox" value="${a.k}"${apps.includes(a.k) ? " checked" : ""} />
       <span>${esc(a.label)} <small>· ${esc(a.help)}</small></span></label>`).join("");
  $("fxPermHint").textContent = Array.isArray(u.factory_apps) ? "เลือกได้หลายอย่าง · ไม่เลือก = ไม่เห็นแอปของเสีย"
    : "ตอนนี้ใช้ค่าตาม Role · เลือกได้หลายอย่าง · ไม่เลือก = ไม่เห็นแอปของเสีย";
  // แอปฝ่ายบัญชี (acc_apps)
  const accOn = !window._noAccCol && typeof ACC_APPS !== "undefined";
  $("accPermH").hidden = $("accApps").hidden = !accOn;
  if (accOn) {
    const acc = typeof accAppsOf === "function" ? accAppsOf(u) : (u.acc_apps || []);
    $("accApps").innerHTML = ACC_APPS.map((a) =>
      `<label class="at3-fx-app${acc.includes(a.k) ? " on" : ""}"><input type="checkbox" value="${a.k}"${acc.includes(a.k) ? " checked" : ""} />
         <span>${esc(a.label)} <small>· ${esc(a.help)}</small></span></label>`).join("");
  }
  _accPermDirty = false;
  const mine = Array.isArray(u.factory_depts) ? u.factory_depts : [];
  const draw = (list) => {
    $("fxDepts").innerHTML = `<button type="button" class="at3-fx-dept${mine.length ? "" : " on"}" data-all>ทุกแผนก</button>` +
      list.map((d) => `<button type="button" class="at3-fx-dept${mine.includes(d.code) ? " on" : ""}" data-code="${esc(d.code)}">${esc(d.name)}</button>`).join("");
  };
  draw(_fxDepts || []);
  if (!_fxDepts) loadFactoryDepts().then((l) => { if (_editId === u.id) draw(l); });
}
function readFactoryPerm(role) {
  if (window._noFactoryCols || !$("fxPerm") || $("fxPerm").hidden) return {};
  const u = allUsers.find((x) => x.id === _editId) || {};
  const apps = [...$("fxApps").querySelectorAll("input:checked")].map((i) => i.value);
  const depts = [...$("fxDepts").querySelectorAll(".at3-fx-dept.on[data-code]")].map((b) => b.dataset.code);
  const out = { factory_depts: depts.length ? depts : null };
  // ไม่ได้แตะกล่องสิทธิ์ + เดิมใช้ค่าตาม Role → คงไว้เป็นค่าตาม Role (เปลี่ยน Role แล้วสิทธิ์ตามไปเอง)
  if (_fxPermDirty || Array.isArray(u.factory_apps)) out.factory_apps = apps;
  if (role === "admin") delete out.factory_apps; // Admin ใช้ได้ทุกแอปเสมอ
  if (!window._noAccCol && !$("accApps").hidden && role !== "admin" && (_accPermDirty || Array.isArray(u.acc_apps))) {
    out.acc_apps = [...$("accApps").querySelectorAll("input:checked")].map((i) => i.value);
  }
  return out;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest(".at3-fx-dept");
  if (!b) return;
  _fxPermDirty = true;
  if (b.hasAttribute("data-all")) {
    $("fxDepts").querySelectorAll(".at3-fx-dept").forEach((x) => x.classList.toggle("on", x === b));
  } else {
    b.classList.toggle("on");
    const any = $("fxDepts").querySelector(".at3-fx-dept.on[data-code]");
    $("fxDepts").querySelector("[data-all]").classList.toggle("on", !any);
  }
});
document.addEventListener("change", (e) => {
  if (e.target.closest && e.target.closest("#accApps")) {
    _accPermDirty = true;
    e.target.closest(".at3-fx-app").classList.toggle("on", e.target.checked);
    return;
  }
  if (!e.target.closest || !e.target.closest("#fxApps")) return;
  _fxPermDirty = true;
  e.target.closest(".at3-fx-app").classList.toggle("on", e.target.checked);
});

async function saveUser() {
  if (_busy || !_editId) return;
  const u = allUsers.find((x) => x.id === _editId); if (!u) return;
  const me = u.id === meId();
  const role = me ? canonRole(u.role) : $("editRole").value;
  const status = me ? "Active" : $("editStatus").value;
  const err = (m) => { $("editErr").textContent = m; $("editErr").hidden = false; };
  if (!$("editDisplayName").value.trim()) return err("กรุณาใส่ชื่อที่แสดง");
  if (status === "Active" && role === "user") return err("ผู้ใช้ role “User” ยังไม่มีหน้าให้ใช้งาน — กรุณาเลือก Role งานก่อนเปิดใช้งาน");
  const wasActiveAdmin = roleKey(u.role) === "admin" && isActive(u);
  if (wasActiveAdmin && (role !== "admin" || status !== "Active") && activeAdmins().length <= 1) return err("ต้องมี Admin ที่ใช้งานได้อย่างน้อย 1 คน");
  const uname = $("editUsername").value.trim();
  if (uname && allUsers.some((x) => x.id !== u.id && (x.username || "").trim().toLowerCase() === uname.toLowerCase())) return err(`Username “${uname}” ถูกใช้แล้ว`);
  if (role === "sales" && !$("editArea").value.trim() && status === "Active" && !(await eaConfirm("ยังไม่ได้ระบุพื้นที่ของเซลล์ — บันทึกต่อเลยไหม?", { type: "warning", okText: "บันทึกต่อ" }))) return;

  const patch = {
    display_name: $("editDisplayName").value.trim() || null,
    username: uname || null,
    role, status,
    area: $("editArea").value.trim() || null,
  };
  if (!window._noManagerCol) patch.manager_id = $("editManager").value || null;
  Object.assign(patch, readFactoryPerm(role));
  if (_salesCodes && SALES_CODE_ROLES.includes(role)) {
    patch.express_sales_code = $("editSalesCode").value || null;
    const dup = patch.express_sales_code && allUsers.find((x) => x.id !== u.id && x.express_sales_code === patch.express_sales_code);
    if (dup && !(await eaConfirm(`รหัส ${patch.express_sales_code} ผูกกับ ${nameOf(dup)} อยู่แล้ว — ให้ทั้งสองคนเห็นยอดชุดเดียวกันไหม?`, { type: "warning", okText: "ใช้รหัสนี้" }))) return;
  }
  if (role !== "admin" && wasActiveAdmin && !(await eaConfirm(`ลด Role ของ ${nameOf(u)} จาก Admin เป็น ${ROLE_BY[role.toLowerCase()]?.label}?`, { type: "warning", okText: "เปลี่ยน Role" }))) return;

  const btn = $("saveBtn"); btn.disabled = true;
  const ok = await updateProfile(u.id, patch, isPending(u) && status === "Active" ? `อนุมัติ ${patch.display_name} เป็น ${ROLE_BY[role.toLowerCase()].label} แล้ว` : "บันทึกแล้ว");
  btn.disabled = false;
  if (ok) closeEditModal();
}

// ============================================================
// ลบ
// ============================================================
async function openDeleteModal(id) {
  const u = allUsers.find((x) => x.id === id); if (!u) return;
  if (u.id === meId()) { eaAlert("ลบบัญชีตัวเองไม่ได้"); return; }
  _deleteId = id;
  $("delWho").innerHTML = `${avatar(u)}<span><b>${esc(nameOf(u))}</b><small>${esc(emailLabel(u))} · ${esc(roleMeta(u.role)?.label || u.role || "ไม่มี Role")}</small></span>`;
  $("delBtn").disabled = true;
  $("delSuspendBtn").hidden = !isActive(u);
  $("delTitle").textContent = isPending(u) ? "ไม่อนุมัติผู้สมัคร (ลบ)" : "ลบผู้ใช้ออกจากระบบ";
  $("delInfo").className = "at3-note"; $("delInfo").textContent = "กำลังตรวจข้อมูลที่เกี่ยวข้อง...";
  $("deleteModal").hidden = false;
  const block = [];
  if (roleKey(u.role) === "admin" && isActive(u) && activeAdmins().length <= 1) block.push("เป็น Admin คนสุดท้ายที่ใช้งานได้");
  try {
    const { count, error } = await supabaseClient.from("shops").select("id", { count: "exact", head: true }).eq("sale_id", id);
    if (error) throw error;
    if (count) block.push(`ยังมีร้านค้าในความดูแล ${count.toLocaleString("th-TH")} ร้าน — ย้ายร้านให้เซลล์คนอื่นก่อน (หน้าสิทธิ์ร้านค้า)`);
  } catch (e) { console.warn("shop check:", e); block.push("ตรวจร้านในความดูแลไม่สำเร็จ — ลองใหม่อีกครั้ง"); }
  const team = allUsers.filter((x) => x.manager_id === id).length;
  if (_deleteId !== id) return;
  if (block.length) { $("delInfo").className = "at3-note is-bad"; $("delInfo").innerHTML = "ลบไม่ได้:<br>• " + block.map(esc).join("<br>• "); return; }
  $("delInfo").className = "at3-note is-warn";
  $("delInfo").innerHTML = (team ? `เป็นหัวหน้าทีมของ ${team} คน — ลบแล้วคนในทีมจะไม่มีหัวหน้า<br>` : "") + "ข้อมูลที่ผู้ใช้นี้เคยบันทึก (รายงาน คำขอ ฯลฯ) จะยังอยู่ แต่จะไม่แสดงชื่อผู้ใช้";
  $("delBtn").disabled = false;
}
function closeDeleteModal() { $("deleteModal").hidden = true; _deleteId = null; }
async function suspendInsteadOfDelete() {
  const id = _deleteId; closeDeleteModal();
  if (id) await toggleStatus(id);
}
async function confirmDelete() {
  if (_busy || !_deleteId) return;
  const u = allUsers.find((x) => x.id === _deleteId); if (!u) return;
  if (!(await eaConfirm(`ยืนยันลบ ${nameOf(u)} ออกจากระบบ? (กู้คืนไม่ได้)`, { type: "danger", okText: "ลบ" }))) return;
  _busy = true; $("delBtn").disabled = true;
  try {
    const { data, error } = await supabaseClient.from("profiles").delete().eq("id", u.id).select("id");
    if (error) throw error;
    if (Array.isArray(data) && !data.length) throw new Error("ไม่มีสิทธิ์ลบผู้ใช้นี้ (ตรวจ RLS ของตาราง profiles)");
    allUsers = allUsers.filter((x) => x.id !== u.id);
    closeDeleteModal(); renderAll();
    toast(`ลบ ${nameOf(u)} แล้ว`, "ok");
  } catch (e) {
    eaAlert("ลบไม่สำเร็จ: " + e.message);
    $("delBtn").disabled = false;
  } finally { _busy = false; }
}

// ============================================================
// เพิ่มผู้ใช้ใหม่ (สร้างบัญชีเข้าระบบ + โปรไฟล์ที่เปิดใช้งานแล้ว)
// ============================================================
function genPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const a = new Uint32Array(8); (window.crypto || window.msCrypto).getRandomValues(a);
  $("addPassword").value = "Ea-" + Array.from(a, (n) => abc[n % abc.length]).join("");
}
function fillManagerSelect(sel, excludeId) {
  const mgrs = allUsers.filter((m) => roleKey(m.role) === "manager" && m.id !== excludeId).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "th"));
  sel.innerHTML = `<option value="">— ไม่มี —</option>` + mgrs.map((m) => `<option value="${esc(m.id)}">${esc(nameOf(m))}${m.area ? " · " + esc(m.area) : ""}${isActive(m) ? "" : " (ระงับ)"}</option>`).join("");
}
let _addMode = "email";
function setAddMode(mode) {
  _addMode = mode === "user" ? "user" : "email";
  const nm = _addMode === "user";
  document.querySelectorAll("#addModal .at3-mode [data-mode]").forEach((b) => {
    const on = b.dataset.mode === _addMode; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", on);
  });
  $("addEmailField").hidden = nm;
  $("addUsernameField").classList.toggle("full", nm);
  // โหมด Username: ช่อง Username ขึ้นก่อนชื่อ
  if (nm) $("addNameField").before($("addUsernameField")); else $("addUsernameField").before($("addNameField"));
  $("addUsernameLabel").innerHTML = nm ? "Username (ใช้เข้าสู่ระบบ) <i>*</i>" : "รหัสพนักงาน / Username";
  $("addUsernameHelp").hidden = !nm;
  $("addNote").textContent = nm
    ? "บัญชีแบบไม่มีอีเมลใช้ “ลืมรหัสผ่าน” เองไม่ได้ ถ้าลืม ให้แอดมินกด ⋮ → “ตั้งรหัสผ่านใหม่ให้เลย”"
    : "ส่งอีเมลและรหัสผ่านชั่วคราวให้ผู้ใช้ เข้าระบบครั้งแรกแล้วเปลี่ยนรหัสผ่านได้ที่ “ลืมรหัสผ่าน”";
  setTimeout(() => (nm ? $("addUsername") : $("addEmail")).focus(), 30);
}
function openAddModal() {
  closeMenu();
  ["addEmail", "addName", "addUsername", "addArea"].forEach((id) => { $(id).value = ""; });
  $("addRole").value = "sales";
  fillManagerSelect($("addManager"), null);
  $("addManagerField").hidden = !!window._noManagerCol;
  genPassword();
  onAddRoleChange();
  $("addErr").hidden = true;
  $("addBtn").disabled = false;
  $("addModal").hidden = false;
  setAddMode("email");
}
function closeAddModal() { const m = $("addModal"); if (m) m.hidden = true; }
function onAddRoleChange() {
  const r = ROLE_BY[$("addRole").value.toLowerCase()];
  $("addRoleHelp").textContent = r ? r.help : "";
  $("addManagerField").classList.toggle("is-dim", !["sales", "marketing"].includes($("addRole").value));
}
// client แยกสำหรับสมัครบัญชีให้คนอื่น: ไม่เก็บ session → Admin ที่ล็อกอินอยู่ไม่ถูกสลับบัญชี
function signupClient() {
  const cfg = (typeof config !== "undefined" && config?.url) ? config : { url: supabaseClient.supabaseUrl, anonKey: supabaseClient.supabaseKey };
  return supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "ea-admin-signup" } });
}
// เพิ่มผู้ใช้แบบไม่มีอีเมล (เข้าระบบด้วย Username) → sql/admin_users.sql
async function saveNewUserNoMail(err, { name, uname, role, area, password }) {
  const u = uname.toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(u)) return err("Username ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-40 ตัว (ไม่มีช่องว่าง/ภาษาไทย)");
  if (!name) return err("กรุณาใส่ชื่อ-นามสกุล");
  if (!role || role === "user") return err("กรุณาเลือก Role");
  if (password.length < 8) return err("รหัสผ่านชั่วคราวต้องยาวอย่างน้อย 8 ตัวอักษร");
  if (allUsers.some((x) => (x.username || "").trim().toLowerCase() === u)) return err(`Username “${u}” ถูกใช้แล้ว`);
  if (role === "sales" && !area && !(await eaConfirm("ยังไม่ได้ระบุพื้นที่ของเซลล์ — เพิ่มผู้ใช้ต่อเลยไหม?", { type: "warning", okText: "เพิ่มต่อ" }))) return;
  _busy = true; $("addBtn").disabled = true;
  try {
    const { error } = await supabaseClient.rpc("admin_create_user_nomail", {
      p_username: u, p_password: password, p_display_name: name, p_role: role,
      p_area: area || null, p_manager_id: (!window._noManagerCol && $("addManager").value) || null,
    });
    if (error) {
      const m = error.message || "";
      if (/admin_create_user_nomail|schema cache|function/i.test(m) && !/Username|รหัสผ่าน|Admin/.test(m)) throw new Error("ยังไม่ได้รัน sql/admin_users.sql ใน Supabase");
      throw error;
    }
    closeAddModal();
    await loadUsers();
    toast(`เพิ่ม ${name} แล้ว`, "ok");
    eaAlert(`เพิ่มผู้ใช้แล้ว (ไม่มีอีเมล)\n\nUsername: ${u}\nรหัสผ่านชั่วคราว: ${password}\n\nส่งข้อมูลนี้ให้ผู้ใช้ · เข้าระบบได้ทันที`);
  } catch (e) {
    err(e.message || String(e));
  } finally { _busy = false; $("addBtn").disabled = false; }
}
async function saveNewUser() {
  if (_busy) return;
  const err = (m) => { $("addErr").textContent = m; $("addErr").hidden = false; };
  $("addErr").hidden = true;
  const email = $("addEmail").value.trim().toLowerCase();
  const name = $("addName").value.trim();
  const uname = $("addUsername").value.trim();
  const role = $("addRole").value;
  const area = $("addArea").value.trim();
  const password = $("addPassword").value;
  if (_addMode === "user") return saveNewUserNoMail(err, { name, uname, role, area, password });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err("กรุณาใส่อีเมลให้ถูกต้อง");
  if (!name) return err("กรุณาใส่ชื่อ-นามสกุล");
  if (!role || role === "user") return err("กรุณาเลือก Role");
  if (password.length < 8) return err("รหัสผ่านชั่วคราวต้องยาวอย่างน้อย 8 ตัวอักษร");
  if (allUsers.some((x) => (x.email || "").trim().toLowerCase() === email)) return err(`อีเมล ${email} มีในระบบแล้ว`);
  if (uname && allUsers.some((x) => (x.username || "").trim().toLowerCase() === uname.toLowerCase())) return err(`Username “${uname}” ถูกใช้แล้ว`);
  if (role === "sales" && !area && !(await eaConfirm("ยังไม่ได้ระบุพื้นที่ของเซลล์ — เพิ่มผู้ใช้ต่อเลยไหม?", { type: "warning", okText: "เพิ่มต่อ" }))) return;

  _busy = true; $("addBtn").disabled = true;
  try {
    // 1) สร้างบัญชีเข้าระบบ
    const { data, error } = await signupClient().auth.signUp({ email, password, options: { data: { username: uname || null, display_name: name } } });
    if (error) {
      if (/already|registered|exists/i.test(error.message || "")) throw new Error(`อีเมล ${email} มีบัญชีเข้าระบบอยู่แล้ว\nถ้าเป็นผู้ใช้เดิมที่ถูกลบโปรไฟล์ ให้ผู้ใช้สมัครใหม่จากหน้าสมัครสมาชิก แล้วอนุมัติที่หน้านี้`);
      throw error;
    }
    const user = data?.user;
    if (!user?.id || (Array.isArray(user.identities) && user.identities.length === 0)) throw new Error(`อีเมล ${email} มีบัญชีเข้าระบบอยู่แล้ว`);

    // 2) โปรไฟล์ (เปิดใช้งานทันที)
    const row = { id: user.id, email, username: uname || null, display_name: name, role, status: "Active", area: area || null };
    if (!window._noManagerCol) row.manager_id = $("addManager").value || null;
    const { data: saved, error: pErr } = await supabaseClient.from("profiles").upsert(row).select("id");
    if (pErr || (Array.isArray(saved) && !saved.length)) {
      console.error("add profile:", pErr);
      throw new Error("สร้างบัญชีเข้าระบบแล้ว แต่บันทึกโปรไฟล์ไม่สำเร็จ" + (pErr?.message ? `: ${pErr.message}` : "") +
        "\nผู้ใช้จะขึ้นเป็น “รออนุมัติ” เมื่อเข้าระบบครั้งแรก หรือให้ผู้ดูแลฐานข้อมูลเพิ่มสิทธิ์ Admin เพิ่มโปรไฟล์ (ดู CHANGELOG-FIXES.md)");
    }
    closeAddModal();
    await loadUsers();
    const needConfirm = !data.session;
    toast(needConfirm ? `เพิ่ม ${name} แล้ว · ผู้ใช้ต้องกดยืนยันในอีเมลก่อนเข้าระบบ` : `เพิ่ม ${name} แล้ว`, "ok");
    eaAlert(`เพิ่มผู้ใช้แล้ว\n\nอีเมล: ${email}\nรหัสผ่านชั่วคราว: ${password}\n\nส่งข้อมูลนี้ให้ผู้ใช้` + (needConfirm ? "\n(ผู้ใช้ต้องกดลิงก์ยืนยันในอีเมลก่อน จึงจะเข้าระบบได้)" : ""));
  } catch (e) {
    err(e.message || String(e));
  } finally { _busy = false; $("addBtn").disabled = false; }
}
