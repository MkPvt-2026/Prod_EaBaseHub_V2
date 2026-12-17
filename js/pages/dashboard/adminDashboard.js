/* ==========================================================
   adminDashboard.js v3.0 — หน้าหลัก Admin (ธีมมืด · เมนูซ้ายจาก admin-shell.js)

   ข้อมูลจริงจาก Supabase
   - profiles          : id, email, username, display_name, role, status, area, created_at
   - shops             : id, sale_id, status        (ดึงครบทุกแถว แบ่งหน้า 1,000 แถว)
   - approval_requests : คำขอเปิดร้านใหม่ (request_type new_area_shop) ที่อนุมัติแล้วแต่ยังไม่สร้างร้าน

   v3.0 (17 ธ.ค. 2569)
   - เหลือ 4 ตัวเลข: ผู้ใช้งาน · ผู้สมัครรออนุมัติ · ร้านค้า · คำขอเปิดร้านรอสร้าง
   - "งานที่ต้องทำ" แทน "ข้อมูลที่ควรตรวจ" — แสดงเฉพาะเรื่องที่มีค้าง + ปุ่มไปจัดการ
     ผู้สมัครใหม่แสดงรายชื่อ กด "อนุมัติ" เปิดหน้าผู้ใช้งานพร้อมหน้าต่างอนุมัติของคนนั้น
   - เอาเมนูไอคอน / "เร็ว ๆ นี้" / ตาราง Sales / กราฟ Role ออก (มีในเมนูซ้ายและหน้าทีม Sales แล้ว)
   ========================================================== */
"use strict";

function esc(t) { return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function setText(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }
const fmtN = (n) => (Number(n) || 0).toLocaleString("th-TH");
function fmtDate(iso) { if (!iso) return "-"; const d = new Date(iso); return isNaN(d) ? "-" : d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }); }
function isActive(s) { return String(s || "").trim().toLowerCase() === "active"; }
function initial(t) { return esc(String(t || "?").trim().charAt(0).toUpperCase() || "?"); }

const ROLE_LABEL = { admin: "Admin", adminqc: "Admin QC", executive: "Executive", manager: "Manager", marketing: "Marketing", accounting: "Accounting", sales: "Sales", salescoordinator: "ประสานงานขาย", user: "User" };
function roleKey(role) { const r = String(role || "").trim().toLowerCase().replace(/\s/g, ""); return r === "sale" ? "sales" : r; }
function roleLabel(role) { const k = roleKey(role); return ROLE_LABEL[k] || (k ? role : "ไม่มี Role"); }
const isPending = (p) => !isActive(p.status) && roleKey(p.role) === "user"; // ผู้สมัครใหม่ (register.js)

// ดึงครบทุกแถว (Supabase ส่งได้ครั้งละ 1,000 แถว)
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
// คำขอเปิดร้านที่อนุมัติแล้วแต่ยังไม่สร้างร้าน (null = อ่านไม่ได้)
async function countNewShopTodo() {
  try {
    const { data, error } = await supabaseClient.from("approval_requests")
      .select("request_status, status, pl_created:payload->shop_created").eq("request_type", "new_area_shop").limit(1000);
    if (error) throw error;
    return (data || []).filter((r) => ["approved", "exec_approved"].includes(r.request_status || r.status) && !r.pl_created).length;
  } catch (e) { console.warn("[AdminDashboard] new shop:", e.message || e); return null; }
}

let _loading = false;
async function loadDashboardData() {
  if (_loading) return;
  _loading = true;
  setText("updatedText", "กำลังโหลดข้อมูล...");
  try {
    const [profilesRes, shops, newShop] = await Promise.all([
      supabaseClient.from("profiles").select("id, email, username, display_name, role, status, area, created_at").order("created_at", { ascending: false }),
      fetchAll("shops", "id, sale_id, status"),
      countNewShopTodo(),
    ]);
    if (profilesRes.error) throw profilesRes.error;
    render(profilesRes.data || [], shops, newShop);
    setText("updatedText", `อัปเดต ${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} น.`);
  } catch (err) {
    console.error("[AdminDashboard]", err);
    setText("updatedText", "โหลดข้อมูลไม่สำเร็จ");
    document.getElementById("todoList").innerHTML = `<div class="as-empty is-error">โหลดข้อมูลไม่สำเร็จ: ${esc(err.message || err)}</div>`;
    document.getElementById("recentUsersBody").innerHTML = `<tr><td class="as-empty is-error">โหลดข้อมูลไม่สำเร็จ</td></tr>`;
  } finally {
    _loading = false;
  }
}

function render(profiles, shops, newShop) {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const active = profiles.filter((p) => isActive(p.status)).length;
  const pending = profiles.filter(isPending);
  const sales = profiles.filter((p) => roleKey(p.role) === "sales" && isActive(p.status));

  // ร้าน
  let orphan = 0, toBlockedSale = 0;
  const salesWithShop = new Set();
  shops.forEach((s) => {
    const owner = s.sale_id ? byId.get(s.sale_id) : null;
    if (!owner) { orphan++; return; } // ไม่มีผู้ดูแล หรือผู้ดูแลถูกลบไปแล้ว
    salesWithShop.add(owner.id);
    if (!isActive(owner.status) && isActive(s.status)) toBlockedSale++;
  });
  const shopsActive = shops.filter((s) => isActive(s.status)).length;

  // ตัวเลข
  setText("kUsersActive", fmtN(active));
  setText("kUsers", fmtN(profiles.length));
  setText("kPending", fmtN(pending.length));
  setText("kPendingSub", pending.length ? "อนุมัติได้ในงานที่ต้องทำ" : "ไม่มีค้าง");
  document.getElementById("kPending").classList.toggle("w", pending.length > 0);
  setText("kShops", fmtN(shops.length));
  setText("kShopsSub", `Active ${fmtN(shopsActive)} ร้าน`);
  if (newShop === null) { setText("kNewShop", "—"); setText("kNewShopSub", "อ่านข้อมูลไม่ได้"); }
  else {
    setText("kNewShop", fmtN(newShop));
    setText("kNewShopSub", newShop ? "อนุมัติแล้ว รอสร้างร้าน" : "ไม่มีค้าง");
    document.getElementById("kNewShop").classList.toggle("w", newShop > 0);
  }
  if (window.AdminShell) AdminShell.setBadge("pendingUsers", pending.length);

  // งานที่ต้องทำ
  const salesNoArea = sales.filter((p) => !String(p.area || "").trim());
  const salesNoShop = sales.filter((p) => !salesWithShop.has(p.id));
  const noRole = profiles.filter((p) => !ROLE_LABEL[roleKey(p.role)]);
  const names = (list) => list.slice(0, 3).map((p) => p.display_name || p.username || p.email || "-").join(", ") + (list.length > 3 ? ` และอีก ${list.length - 3} คน` : "");
  const tasks = [
    { n: orphan, label: "ร้านที่ไม่มีเซลล์ดูแล", hint: "กำหนดเซลล์ผู้ดูแลให้ร้าน", url: "/pages/admin/adminShops.html?filter=orphan", btn: "ไปจัดการ" },
    { n: toBlockedSale, label: "ร้าน Active ที่เซลล์ถูกระงับ", hint: "ย้ายร้านให้เซลล์ที่ใช้งานอยู่", url: "/pages/admin/adminShops.html?filter=blocked", btn: "ไปจัดการ" },
    { n: newShop || 0, label: "คำขอเปิดร้านที่รอสร้างร้าน", hint: "ผู้บริหารอนุมัติแล้ว", url: "/pages/admin/newShopRequests.html", btn: "ไปสร้างร้าน" },
    { n: salesNoArea.length, label: "เซลล์ที่ยังไม่ระบุพื้นที่ขาย", hint: names(salesNoArea), url: "/pages/admin/admintor.html?role=sales", btn: "แก้ไข" },
    { n: salesNoShop.length, label: "เซลล์ที่ยังไม่มีร้านในความดูแล", hint: names(salesNoShop), url: "/pages/admin/adminShops.html", btn: "ไปจัดการ" },
    { n: noRole.length, label: "ผู้ใช้ที่ไม่มี Role หรือ Role ไม่รู้จัก", hint: "เข้าใช้งานหน้าใดไม่ได้", url: "/pages/admin/admintor.html", btn: "แก้ไข" },
  ];
  const open = tasks.filter((t) => t.n > 0);
  let html = "";
  if (pending.length) {
    html += `<div class="ah-row"><span class="ah-num">${fmtN(pending.length)}</span><span class="ah-tx">ผู้สมัครใหม่รออนุมัติ<small>กำหนด Role แล้วเปิดใช้งาน ผู้ใช้จึงจะเข้าระบบได้</small></span></div>
      <div class="ah-sub">${pending.slice(0, 5).map((p) => `
        <div class="ah-pend"><span class="as-av sm">${initial(p.display_name || p.email)}</span>
          <span class="ah-tx"><b>${esc(p.display_name || p.username || "-")}</b><small>${esc(p.email || "-")} · ${fmtDate(p.created_at)}</small></span>
          <a class="as-btn sm pri" href="/pages/admin/admintor.html?approve=${encodeURIComponent(p.id)}">อนุมัติ</a>
          <a class="as-btn sm ic" href="/pages/admin/admintor.html?delete=${encodeURIComponent(p.id)}" title="ไม่อนุมัติ / ลบ" aria-label="ไม่อนุมัติ"><span class="material-symbols-outlined">close</span></a>
        </div>`).join("")}
        ${pending.length > 5 ? `<a class="ah-more" href="/pages/admin/admintor.html?status=pending">ดูทั้งหมด ${fmtN(pending.length)} คน ›</a>` : ""}</div>`;
  }
  html += open.map((t) => `
    <div class="ah-row"><span class="ah-num">${fmtN(t.n)}</span>
      <span class="ah-tx">${esc(t.label)}<small>${esc(t.hint)}</small></span>
      <a class="as-btn sm" href="${esc(t.url)}">${esc(t.btn)}</a></div>`).join("");
  if (!html) html = `<div class="ah-allok"><span class="material-symbols-outlined">task_alt</span>ไม่มีงานค้าง ข้อมูลครบทุกอย่าง</div>`;
  document.getElementById("todoList").innerHTML = html;

  // ผู้ใช้ล่าสุด (ไม่รวมผู้สมัครที่รออนุมัติ — แสดงในงานที่ต้องทำแล้ว)
  const recent = profiles.filter((p) => !isPending(p)).slice(0, 5);
  document.getElementById("recentUsersBody").innerHTML = recent.length ? recent.map((p) => `
    <tr class="${isActive(p.status) ? "" : "is-off"}">
      <td><div class="ah-u"><span class="as-av">${initial(p.display_name || p.username || p.email)}</span>
        <span><b>${esc(p.display_name || p.username || "-")}</b><small>${esc(p.email || "-")}</small></span></div></td>
      <td>${esc(roleLabel(p.role))}</td>
      <td class="as-hide-t">${p.area ? esc(p.area) : `<span class="as-muted">—</span>`}</td>
      <td>${isActive(p.status) ? `<span class="as-pill">ใช้งานได้</span>` : `<span class="as-pill off">ระงับ</span>`}</td>
      <td class="as-muted">${fmtDate(p.created_at)}</td>
    </tr>`).join("") : `<tr><td class="as-empty">ยังไม่มีผู้ใช้</td></tr>`;
}

function renderHeaderUser() {
  const cu = window.currentUser || {};
  const name = cu.display_name || cu.full_name || cu.username || cu.email || "Admin";
  setText("userName", name);
  setText("userAvatar", String(name).trim().charAt(0).toUpperCase());
}

document.addEventListener("DOMContentLoaded", async () => {
  setText("todayText", new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  if (typeof supabaseClient === "undefined") { setText("updatedText", "ระบบยังไม่พร้อม กรุณารีเฟรชหน้า"); return; }
  if (typeof protectPage === "function") await protectPage(["admin"]); // จะพาออกถ้าไม่ใช่ admin
  if (!window.currentUser?.id && typeof loadCurrentUser === "function") await loadCurrentUser();
  if (window.currentUser?.role && roleKey(window.currentUser.role) !== "admin") return; // กำลังถูกพาออกจากหน้า
  renderHeaderUser();
  await loadDashboardData();
});
