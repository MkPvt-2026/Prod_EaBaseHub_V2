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


/* ===== แอปทั้งหมด (ไอคอนบนสุด) =====
   1) กลุ่ม Admin — จากรายการเดียวกับเมนูซ้าย (AdminShell.menu)
   2) แอปทุกตัวของระบบ — จาก js/core/appsCatalog.js (รายการเดียวกับหน้า "แอปทั้งหมด")
   เพิ่มแอป/หน้าใหม่ที่สองไฟล์นั้น ไอคอนที่นี่ขึ้นเอง */
(function renderAdminApps() {
  const box = document.getElementById("adminApps");
  if (!box) return;
  const HOME = "/pages/dashboard/adminDashboard.html";
  const TINT = {
    "admintor.html": "#60a5fa", "adminSales.html": "#4ade9f", "messages-New-Admin.html": "#fbbf24",
    "activityLog.html": "#a5b4fc", "adminShops.html": "#f472b6", "newShopRequests.html": "#fb923c",
    "AddProductSpec.html": "#38bdf8", "salesSuggestions.html": "#c084fc", "merge-customers.html": "#2dd4bf",
    "Adminannouncements.html": "#f87171",
  };
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const groups = [];
  const seen = new Set([HOME]);

  // 1) กลุ่ม Admin
  ((window.AdminShell && AdminShell.menu) || []).forEach((m) => {
    if (m.group) { groups.push({ name: m.group, items: [] }); return; }
    if (!groups.length || seen.has(m.href)) return;
    seen.add(m.href);
    groups[groups.length - 1].items.push({ ...m, color: TINT[m.href.split("/").pop()] });
  });

  // 2) แอปทั้งระบบ (ข้ามที่ซ้ำกับกลุ่ม Admin)
  if (typeof APPS !== "undefined" && typeof AP_GROUPS !== "undefined") {
    const pal = typeof AP_COLORS !== "undefined" ? AP_COLORS : {};
    const byGroup = {};
    APPS.forEach(([label, icon, color, grp, href, , also]) => {
      if (seen.has(href) || (also || []).some((h) => seen.has(h))) return;
      seen.add(href);
      (byGroup[grp] = byGroup[grp] || []).push({ label, icon, href, color: (pal[color] || [])[0] });
    });
    Object.keys(AP_GROUPS).forEach((k) => {
      if (byGroup[k]) groups.push({ name: AP_GROUPS[k].name.replace(/\s*\(Admin\)/, ""), items: byGroup[k] });
    });
  }

  const tile = (m, col, row) => {
    const badge = m.badge ? `<b class="ah-n" data-as-badge="${m.badge}" data-ea-key="${esc(m.href)}" hidden></b>` : "";
    return `<a class="ah-tile" href="${esc(m.href)}" style="--c:${m.color || "var(--as-ac)"};grid-area:${row}/${col}"><span class="ah-ic"><span class="material-symbols-outlined">${esc(m.icon)}</span>${badge}</span><span>${esc(m.label)}</span></a>`;
  };
  const list = groups.filter((g) => g.items.length);
  if (!list.length) { box.hidden = true; return; }

  // จัดเป็นตารางคอลัมน์เท่ากันทั้งการ์ด: ไอคอนทุกแถวตรงคอลัมน์กัน · กลุ่มเรียงต่อกันตามลำดับ เต็มแถวแล้วขึ้นแถวใหม่
  const maxGroup = Math.max(...list.map((g) => g.items.length));
  let lastCols = 0;
  // วางกลุ่มเรียงตามลำดับ เต็มแถวแล้วขึ้นแถวใหม่ · กลุ่มในแถวสุดท้ายย้ายขึ้นไปเติมแถวก่อนหน้าที่ยังมีที่
  function pack(cols) {
    const rows = [];
    list.forEach((g) => {
      const r = rows[rows.length - 1];
      if (r && r.used + g.items.length <= cols) { r.groups.push(g); r.used += g.items.length; }
      else rows.push({ groups: [g], used: g.items.length });
    });
    if (rows.length > 1) {
      const last = rows[rows.length - 1];
      last.groups = last.groups.filter((g) => {
        const n = g.items.length;
        const r = rows.slice(0, -1).find((x) => x.used + n <= cols);
        if (!r) return true;
        r.groups.push(g); r.used += n; last.used -= n;
        return false;
      });
      if (!last.groups.length) rows.pop();
    }
    return rows;
  }
  function layout() {
    const w = box.clientWidth - 28;
    const maxCols = Math.max(maxGroup, Math.min(12, Math.floor(w / 100) || maxGroup));
    // ลองจำนวนคอลัมน์ต่าง ๆ แล้วเลือกแบบที่แถวเต็มที่สุด (ช่องว่างน้อยสุด) → ดูสมมาตร
    let best = null;
    for (let c = maxCols; c >= Math.max(maxGroup, maxCols - 3); c--) {
      const rs = pack(c);
      const spare = rs.reduce((t, r) => t + (c - r.used), 0);
      if (!best || spare < best.spare) best = { cols: c, rows: rs, spare };
    }
    const cols = best.cols, rows = best.rows;
    if (cols === lastCols && box.childElementCount) return;
    lastCols = cols;
    box.style.setProperty("--cols", cols);
    let html = "";
    rows.forEach((r, i) => {
      const lr = i * 2 + 1, tr = i * 2 + 2;
      // แถวที่มีกลุ่มเดียวและไม่เต็ม → วางกลางแถว (ยังตรงคอลัมน์)
      let col = r.groups.length === 1 ? Math.floor((cols - r.used) / 2) + 1 : 1;
      // คอลัมน์ที่เหลือ → เว้นเป็นช่องว่างระหว่างกลุ่ม ให้ทุกแถวชิดซ้ายและขวาเท่ากัน
      const gaps = r.groups.length - 1;
      const spare = cols - r.used;
      const gapAt = (k) => (gaps ? Math.floor((spare * (k + 1)) / gaps) - Math.floor((spare * k) / gaps) : 0);
      r.groups.forEach((g, gi) => {
        const n = g.items.length;
        html += `<small class="ah-gl" style="grid-area:${lr}/${col}/${lr + 1}/${col + n}">${esc(g.name)}</small>`;
        g.items.forEach((m, k) => { html += tile(m, col + k, tr); });
        col += n + (gi < gaps ? gapAt(gi) : 0);
      });
    });
    box.innerHTML = html;
    if (window.EaBadges && EaBadges.refresh) EaBadges.refresh();
  }
  layout();
  if (window.ResizeObserver) new ResizeObserver(layout).observe(box);
  else window.addEventListener("resize", layout);
})();
