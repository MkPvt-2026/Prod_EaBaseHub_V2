// =====================================================
// shopUser.js — ร้านของฉัน (แท็บเล็ตแนวนอนเป็นหลัก)
//
// ซ้าย  : รายชื่อร้าน + ค้นหา + เรียง (ชื่อ / ไม่ได้เยี่ยมนานสุด) + กรองจังหวัด
//         แต่ละร้านบอก "เยี่ยมล่าสุดเมื่อไร" (สีเขียว/เหลือง/แดง)
// ขวา   : รายละเอียดร้านที่เลือก
//         ปุ่มลัด: เขียนรายงาน / สั่งซื้อ / แจ้งเคลม / แก้ไขข้อมูลร้าน
//         ปุ่มสรุป 4 ช่อง (แบบ smart buttons): ภาพรวม · การเยี่ยม · ใบสั่งซื้อ · เคลม
//         ภาพรวม = ข้อมูลติดต่อ (+ ประวัติการแก้ไข) คู่กับ 6 เรื่องล่าสุดของร้าน
// จอแคบ : แสดงรายชื่ออย่างเดียว แตะร้าน → รายละเอียดเต็มจอ (มีปุ่มย้อนกลับ)
// =====================================================

const SU = {
  user: null,
  shops: [],
  visits: {}, // shop_id → [{ date, status, note }] เรียงใหม่→เก่า
  selectedId: null,
  sort: "name",
  province: "",
  keyword: "",
};

async function waitForAppReady(maxMs = 5000) {
  const start = Date.now();
  while (typeof supabaseClient === "undefined") {
    if (Date.now() - start > maxMs) throw new Error("Supabase ยังไม่โหลด");
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function getUser() {
  if (typeof getCurrentUser === "function") {
    const user = await getCurrentUser();
    if (user) return user;
  }
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) {
    window.location.href = "/pages/auth/login.html";
    return null;
  }
  return user;
}

// จำนวนแจ้งเตือนที่ยังไม่อ่าน (กระดิ่งในส่วนหัวของเซล)
async function loadNotifyBadge(userId) {
  try {
    const { count, error } = await supabaseClient
      .from("notifications").select("*", { count: "exact", head: true })
      .eq("user_id", userId).eq("is_read", false);
    if (error) throw error;
    const b = document.getElementById("notifyBadge");
    if (b && count > 0) { b.textContent = count > 99 ? "99+" : count; b.hidden = false; }
  } catch (e) {
    console.warn("loadNotifyBadge:", e?.message);
  }
}

async function loadUserName(userId) {
  const nameEl = document.getElementById("userName");
  const avatarEl = document.getElementById("userAvatar");
  const { data } = await supabaseClient.from("profiles").select("display_name").eq("id", userId).single();
  const name = data?.display_name || SU.user?.email || "ไม่ทราบชื่อ";
  if (nameEl) nameEl.textContent = name;
  if (avatarEl) avatarEl.textContent = name.trim().charAt(0).toUpperCase();
}

// ---------- helpers ----------
function suEsc(t) {
  return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function parseDay(s) {
  if (!s) return null;
  const d = new Date(String(s).length <= 10 ? s + "T00:00:00" : s);
  return isNaN(d) ? null : d;
}
function daysSince(d) {
  if (!d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return Math.round((today - x) / 86400000);
}
function visitLevel(days) {
  if (days === null) return "bad";
  if (days <= 7) return "ok";
  if (days <= 30) return "warn";
  return "bad";
}
function visitText(days) {
  if (days === null) return "ยังไม่เคยเยี่ยม";
  if (days <= 0) return "เยี่ยมวันนี้";
  if (days === 1) return "เมื่อวาน";
  if (days < 30) return `${days} วันก่อน`;
  if (days < 365) return `${Math.floor(days / 30)} เดือนก่อน`;
  return "เกิน 1 ปี";
}
function thDate(d) {
  return d ? d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "—";
}
// ตัวอักษรย่อของร้าน: ตัดคำนำหน้า (ร้าน/หจก./บ./บริษัท) และข้ามสระหน้า (เ แ โ ใ ไ)
function initialOf(name) {
  const n = String(name || "?").replace(/^(ร้าน|หจก\.?|บจก\.?|บ\.|บริษัท)\s*/, "");
  const ch = [...n].find((c) => !/[เแโใไ\s]/.test(c));
  return (ch || n.charAt(0) || "?").toUpperCase();
}
function lastVisit(shopId) {
  return SU.visits[shopId]?.[0]?.date || null;
}

// ---------- data ----------
async function loadShops() {
  const { data, error } = await supabaseClient
    .from("shops")
    .select("*")
    .eq("sale_id", SU.user.id)
    .order("shop_name");
  if (error) throw error;
  SU.shops = data || [];
}

// การเยี่ยมทั้งหมดของเซลล์ (ใช้หา "เยี่ยมล่าสุด" ของแต่ละร้าน) — ถ้าโหลดไม่ได้ หน้ายังใช้งานได้
async function loadVisits() {
  try {
    const { data, error } = await supabaseClient
      .from("reports")
      .select("shop_id, report_date, status_visit, note, submitted_at")
      .eq("sale_id", SU.user.id)
      .eq("status", "submitted")
      .order("report_date", { ascending: false });
    if (error) throw error;
    const map = {};
    const seen = new Set();
    (data || []).forEach((r) => {
      if (!r.shop_id) return;
      // หลายแถวต่อการเยี่ยม (แยกตามสินค้า) → รวมเป็น 1 ครั้งต่อร้านต่อวัน
      const key = `${r.shop_id}|${r.report_date}`;
      if (seen.has(key)) return;
      seen.add(key);
      (map[r.shop_id] ||= []).push({ date: parseDay(r.report_date || r.submitted_at), status: r.status_visit, note: r.note });
    });
    Object.values(map).forEach((arr) => arr.sort((a, b) => (b.date || 0) - (a.date || 0)));
    SU.visits = map;
  } catch (e) {
    console.warn("loadVisits:", e);
    SU.visits = {};
  }
}

// ---------- list ----------
function fillProvinceFilter() {
  const sel = document.getElementById("provinceFilter");
  if (!sel) return;
  const provinces = [...new Set(SU.shops.map((s) => s.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
  sel.innerHTML = `<option value="">ทุกจังหวัด (${SU.shops.length})</option>` +
    provinces.map((p) => `<option value="${suEsc(p)}">${suEsc(p)} (${SU.shops.filter((s) => s.province === p).length})</option>`).join("");
}

function filteredShops() {
  const kw = SU.keyword.trim().toLowerCase();
  let list = SU.shops.filter((s) => {
    if (SU.province && s.province !== SU.province) return false;
    if (!kw) return true;
    return `${s.shop_name} ${s.shop_code || ""} ${s.province || ""}`.toLowerCase().includes(kw);
  });
  if (SU.sort === "visit") {
    // ไม่เคยเยี่ยมขึ้นก่อน แล้วตามด้วยที่เยี่ยมนานที่สุด
    list = list.slice().sort((a, b) => {
      const da = lastVisit(a.id), db = lastVisit(b.id);
      if (!da && !db) return a.shop_name.localeCompare(b.shop_name, "th");
      if (!da) return -1;
      if (!db) return 1;
      return da - db;
    });
  } else {
    list = list.slice().sort((a, b) => (a.shop_name || "").localeCompare(b.shop_name || "", "th"));
  }
  return list;
}

function renderList() {
  const box = document.getElementById("shopList");
  const counter = document.getElementById("shopCount");
  if (!box) return;
  const list = filteredShops();
  if (counter) {
    counter.textContent = list.length === SU.shops.length ? `${SU.shops.length} ร้าน` : `${list.length} จาก ${SU.shops.length} ร้าน`;
  }
  if (!SU.shops.length) {
    box.innerHTML = `<div class="su-empty"><span class="material-symbols-outlined">store</span>ยังไม่มีร้านที่ดูแล<br><small>ติดต่อผู้ดูแลระบบเพื่อกำหนดร้านให้</small></div>`;
    return;
  }
  if (!list.length) {
    box.innerHTML = `<div class="su-empty"><span class="material-symbols-outlined">search_off</span>ไม่พบร้านที่ตรงกับคำค้น</div>`;
    return;
  }
  box.innerHTML = list.map((s) => {
    const days = daysSince(lastVisit(s.id));
    const lv = visitLevel(days);
    const sel = String(s.id) === String(SU.selectedId);
    return `
      <button type="button" class="su-item${sel ? " is-selected" : ""}" role="option" aria-selected="${sel}" data-id="${suEsc(s.id)}">
        <span class="su-avatar">${suEsc(initialOf(s.shop_name))}</span>
        <span class="su-item-body">
          <span class="su-item-name">${suEsc(s.shop_name)}</span>
          <span class="su-item-sub">${s.shop_code ? `<span>${suEsc(s.shop_code)}</span>` : ""}<span>${suEsc(s.province || "—")}</span></span>
        </span>
        <span class="su-visit lv-${lv}">${visitText(days)}</span>
      </button>`;
  }).join("");
}

// ---------- detail ----------
// ขวา: หัวร้าน → ปุ่มลัด 3 ปุ่ม → ปุ่มสรุป 4 ช่อง (ภาพรวม / เยี่ยม / ออเดอร์ / เคลม)
// แตะปุ่มสรุป → เปลี่ยนเนื้อหาด้านล่าง (แบบ smart buttons) ไม่ต้องออกจากหน้า

const SU_ORDER_STATUS = {
  draft:      { label: "ร่าง",              cls: "st-draft" },
  submitted:  { label: "ส่งแล้ว รอคีย์",     cls: "st-wait" },
  processing: { label: "กำลังคีย์",          cls: "st-wait" },
  returned:   { label: "ตีกลับให้แก้",       cls: "st-warn" },
  keyed:      { label: "คีย์เข้า Express แล้ว", cls: "st-ok" },
  cancelled:  { label: "ยกเลิก",            cls: "st-bad" },
};
const SU_ORDER_OPEN = ["draft", "submitted", "processing", "returned"];

const SU_CLAIM_STATUS = {
  draft:         { label: "ร่าง",          cls: "st-draft" },
  pending:       { label: "รอ QC รับเรื่อง", cls: "st-wait" },
  checking:      { label: "QC กำลังตรวจ",  cls: "st-wait" },
  waiting_ceo:   { label: "รอผู้บริหาร",    cls: "st-wait" },
  approved:      { label: "อนุมัติแล้ว",    cls: "st-ok" },
  exec_approved: { label: "อนุมัติแล้ว",    cls: "st-ok" },
  rejected:      { label: "ไม่อนุมัติ",     cls: "st-bad" },
  exec_rejected: { label: "ไม่อนุมัติ",     cls: "st-bad" },
};

function claimStatusKey(c) {
  if (c.status === "draft") return "draft";
  if (c.exec_status === "approved") return "exec_approved";
  if (c.exec_status === "rejected") return "exec_rejected";
  if (c.qc_status) return c.qc_status;
  if (c.picked_at) return "checking";
  return "pending";
}
function claimIsOpen(c) {
  return ["pending", "checking", "waiting_ceo"].includes(claimStatusKey(c));
}
function suBadge(map, key) {
  const s = map[key] || { label: key || "—", cls: "st-draft" };
  return `<span class="su-badge ${s.cls}">${suEsc(s.label)}</span>`;
}

// ข้อมูลประวัติของร้านที่เปิดอยู่ (โหลดใหม่ทุกครั้งที่เปลี่ยนร้าน)
SU.tab = "overview";
SU.hist = { shopId: null, orders: null, claims: null, edits: null };

async function loadShopOrders(shop) {
  try {
    let { data, error } = await supabaseClient
      .from("sales_orders")
      .select("id, order_no, order_date, status, note, express_doc_no, return_reason, sales_order_lines(count)")
      .eq("shop_id", String(shop.id))
      .eq("sale_id", SU.user.id)
      .order("order_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return data || [];
  } catch (e) {
    // ยังไม่ได้ติดตั้งระบบใบสั่งซื้อ หรือไม่มีสิทธิ์ → ซ่อนเงียบ ๆ
    console.warn("loadShopOrders:", e);
    return [];
  }
}

async function loadShopClaims(shop) {
  try {
    const { data, error } = await supabaseClient
      .from("claims")
      .select("*")
      .eq("customer", shop.shop_name)
      .eq("user_id", SU.user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return data || [];
  } catch (e) {
    console.warn("loadShopClaims:", e);
    return [];
  }
}

// ประวัติการแก้ไขข้อมูลร้าน (ตาราง shop_details_history — ยังไม่รัน SQL ก็ไม่ error แค่ไม่แสดง)
async function loadShopHistory(shop) {
  try {
    const { data, error } = await supabaseClient
      .from("shop_details_history")
      .select("changed_at, changed_by_name, changes")
      .eq("shop_id", String(shop.id))
      .order("changed_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    return data || [];
  } catch (e) {
    console.warn("loadShopHistory:", e);
    return [];
  }
}

const SU_FIELD_LABEL = {
  address: "ที่อยู่", maps_url: "แผนที่", phone: "เบอร์โทร", contact_name: "ผู้ติดต่อ",
  line_id: "LINE", shipping: "ขนส่ง", note: "หมายเหตุ",
};
function histVal(v) {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "ว่าง";
  return Array.isArray(v) ? v.join(", ") : String(v);
}
function historyBlock(list) {
  if (!list || !list.length) return "";
  const first = list[0];
  return `
    <details class="su-hist">
      <summary>แก้ไขล่าสุด ${thDate(parseDay(first.changed_at))}${first.changed_by_name ? ` โดย ${suEsc(first.changed_by_name)}` : ""} · ดูประวัติ ${list.length} ครั้ง</summary>
      <ul>
        ${list.map((h) => `
          <li>
            <span class="su-hist-when">${thDate(parseDay(h.changed_at))}${h.changed_by_name ? ` · ${suEsc(h.changed_by_name)}` : ""}</span>
            ${Object.entries(h.changes || {}).map(([k, c]) => `
              <span class="su-hist-change"><b>${SU_FIELD_LABEL[k] || suEsc(k)}</b> ${suEsc(histVal(c.old))} → ${suEsc(histVal(c.new))}</span>`).join("")}
          </li>`).join("")}
      </ul>
    </details>`;
}

async function selectShop(id, { push = true } = {}) {
  SU.selectedId = id;
  document.querySelectorAll(".su-item").forEach((el) => {
    const on = el.dataset.id === String(id);
    el.classList.toggle("is-selected", on);
    el.setAttribute("aria-selected", on);
  });
  const shop = SU.shops.find((s) => String(s.id) === String(id));
  if (!shop) return;

  if (push) {
    const url = new URL(location.href);
    url.searchParams.set("id", id);
    history.replaceState(null, "", url);
  }
  document.getElementById("shopApp")?.classList.add("show-detail");

  if (SU.hist.shopId !== String(shop.id)) {
    SU.hist = { shopId: String(shop.id), orders: null, claims: null, edits: null };
    SU.tab = "overview";
  }
  SU.detail = null;
  renderDetail(shop, true);

  const [detail, orders, claims, edits] = await Promise.all([
    typeof loadShopDetail === "function" ? loadShopDetail(shop.id).catch((e) => { console.warn("loadShopDetail:", e); return null; }) : null,
    loadShopOrders(shop),
    loadShopClaims(shop),
    loadShopHistory(shop),
  ]);
  if (String(SU.selectedId) !== String(shop.id)) return;
  SU.detail = detail;
  SU.hist.orders = orders;
  SU.hist.claims = claims;
  SU.hist.edits = edits;
  renderDetail(shop, false);
}

function closeDetail() {
  document.getElementById("shopApp")?.classList.remove("show-detail");
}

function setTab(tab) {
  SU.tab = tab;
  const shop = SU.shops.find((s) => String(s.id) === String(SU.selectedId));
  if (shop) renderDetail(shop, !SU.hist.orders);
}

function infoRow(icon, label, valueHtml) {
  return `<div class="su-info-row"><span class="material-symbols-outlined">${icon}</span><span class="su-info-label">${label}</span><span class="su-info-value">${valueHtml}</span></div>`;
}

// ---------- ส่วนประกอบ ----------
function tileHtml(key, icon, label, value, sub) {
  const on = SU.tab === key;
  return `
    <button type="button" class="su-tile${on ? " is-on" : ""}" data-tab="${key}" aria-pressed="${on}">
      <span class="material-symbols-outlined">${icon}</span>
      <span class="su-tile-body">
        <span class="su-tile-label">${label}</span>
        <b>${value}</b>
        <small>${sub}</small>
      </span>
    </button>`;
}

function contactCard(shop, d, loading) {
  const empty = `<span class="su-muted">ยังไม่ได้กรอก</span>`;
  const phone = d.phone ? `<a href="tel:${suEsc(String(d.phone).replace(/[^0-9+]/g, ""))}">${suEsc(d.phone)}</a>` : empty;
  const maps = d.maps_url ? `<a href="${suEsc(d.maps_url)}" target="_blank" rel="noopener">เปิดแผนที่</a>` : "";
  const shipping = (d.shipping || []).length ? d.shipping.map((x) => `<span class="su-chip">${suEsc(x)}</span>`).join("") : empty;
  const filled = [d.phone, d.contact_name, d.address, d.line_id].filter(Boolean).length;
  const editUrl = `/pages/forms/shopDetail.html?id=${encodeURIComponent(shop.id)}`;
  return `
    <section class="su-card">
      <h3><span class="material-symbols-outlined">contact_phone</span>ข้อมูลติดต่อ
        ${loading ? `<span class="su-loading">กำลังโหลด...</span>` : filled < 2 ? `<a class="su-fill" href="${editUrl}">กรอกข้อมูลเพิ่ม</a>` : ""}</h3>
      ${infoRow("call", "โทร", phone)}
      ${infoRow("person", "ผู้ติดต่อ", d.contact_name ? suEsc(d.contact_name) : empty)}
      ${infoRow("chat", "LINE", d.line_id ? suEsc(d.line_id) : empty)}
      ${infoRow("home_pin", "ที่อยู่", d.address ? `${suEsc(d.address)} ${maps}` : (maps || empty))}
      ${infoRow("local_shipping", "ขนส่ง", `<span class="su-chips">${shipping}</span>`)}
      ${d.note ? infoRow("sticky_note_2", "หมายเหตุ", suEsc(d.note)) : ""}
      ${historyBlock(SU.hist.edits)}
    </section>`;
}

// ใบสั่งขาย: ซ่อนปุ่ม/แท็บเมื่อยังไม่เปิดให้ตำแหน่งนี้ใช้ (สวิตช์ EA_SALES_ORDERS_OPEN ใน roleConfig.js)
function suOrdersOpen() {
  return typeof canAccessPage !== "function" || !window.EA_ROLE || canAccessPage(window.EA_ROLE, "/pages/orders/order-form.html");
}
function orderUrl(o) { return `/pages/orders/order-form.html?id=${encodeURIComponent(o.id)}`; }
function reorderUrl(o) { return `/pages/orders/order-form.html?reorder=${encodeURIComponent(o.id)}`; }
function claimTitle(c) { return `${c.product || "สินค้า"}${c.qty ? ` · ${c.qty}` : ""}`; }

// ไทม์ไลน์รวม: เยี่ยม + ออเดอร์ + เคลม เรียงใหม่→เก่า
function timelineItems(visits, orders, claims) {
  const items = [];
  visits.forEach((v) => items.push({
    date: v.date, icon: "storefront", type: "เยี่ยมร้าน",
    title: v.status || "เข้าพบลูกค้า", sub: v.note || "", badge: "",
  }));
  orders.forEach((o) => items.push({
    date: parseDay(o.order_date), icon: "receipt_long", type: "ใบสั่งซื้อ",
    title: `${o.order_no || "ใบสั่งซื้อ"} · ${o.sales_order_lines?.[0]?.count ?? 0} รายการ`,
    sub: "", badge: suBadge(SU_ORDER_STATUS, o.status), href: orderUrl(o),
  }));
  claims.forEach((c) => items.push({
    date: parseDay(c.claim_date || c.created_at), icon: "report", type: "เคลม",
    title: claimTitle(c), sub: "", badge: suBadge(SU_CLAIM_STATUS, claimStatusKey(c)),
  }));
  return items.sort((a, b) => (b.date || 0) - (a.date || 0));
}

function rowHtml(it) {
  const inner = `
    <span class="su-row-date">${thDate(it.date)}</span>
    <span class="su-row-icon material-symbols-outlined" title="${suEsc(it.type)}">${it.icon}</span>
    <span class="su-row-body">
      <b>${suEsc(it.title)}</b>
      ${it.sub ? `<small>${suEsc(it.sub)}</small>` : ""}
    </span>
    ${it.badge || ""}`;
  return it.href
    ? `<li><a class="su-row is-link" href="${it.href}">${inner}</a></li>`
    : `<li><div class="su-row">${inner}</div></li>`;
}

function emptyBox(icon, text, actionHtml = "") {
  return `<div class="su-empty is-small"><span class="material-symbols-outlined">${icon}</span>${text}${actionHtml}</div>`;
}

function loadingBox() {
  return `<div class="su-empty is-small"><span class="su-loading">กำลังโหลดประวัติ...</span></div>`;
}

// ---------- แต่ละแท็บ ----------
function tabOverview(shop, d, visits, orders, claims, loading) {
  const items = timelineItems(visits, orders || [], claims || []).slice(0, 6);
  const total = visits.length + (orders || []).length + (claims || []).length;
  return `
    <div class="su-grid">
      ${contactCard(shop, d, loading)}
      <section class="su-card">
        <h3><span class="material-symbols-outlined">history</span>ล่าสุดของร้านนี้
          ${total > 6 ? `<span class="su-h3-note">6 จาก ${total} รายการ</span>` : ""}</h3>
        ${loading && !orders ? loadingBox()
          : items.length ? `<ul class="su-rows is-compact">${items.map(rowHtml).join("")}</ul>`
          : emptyBox("history", "ยังไม่มีประวัติกับร้านนี้")}
      </section>
    </div>`;
}

function tabVisits(shop, visits) {
  const reportUrl = `/pages/reports/report.html?shop=${encodeURIComponent(shop.id)}`;
  if (!visits.length) return emptyBox("storefront", "ยังไม่มีรายงานการเยี่ยมร้านนี้", `<a class="su-empty-btn" href="${reportUrl}">เขียนรายงานเยี่ยมร้าน</a>`);
  const items = visits.map((v) => ({ date: v.date, icon: "storefront", type: "เยี่ยมร้าน", title: v.status || "เข้าพบลูกค้า", sub: v.note || "" }));
  return `<section class="su-card is-list"><ul class="su-rows">${items.map(rowHtml).join("")}</ul></section>`;
}

function tabOrders(shop, orders, loading) {
  const newUrl = `/pages/orders/order-form.html?shop=${encodeURIComponent(shop.id)}`;
  if (loading && !orders) return loadingBox();
  if (!orders.length) return emptyBox("receipt_long", "ยังไม่มีใบสั่งซื้อของร้านนี้", `<a class="su-empty-btn" href="${newUrl}">สร้างใบสั่งซื้อ</a>`);
  return `
    <section class="su-card is-list">
      <ul class="su-rows">
        ${orders.map((o) => `
          <li>
            <div class="su-row">
              <span class="su-row-date">${thDate(parseDay(o.order_date))}</span>
              <a class="su-row-body is-link" href="${orderUrl(o)}">
                <b>${suEsc(o.order_no || "ใบสั่งซื้อ")}</b>
                <small>${o.sales_order_lines?.[0]?.count ?? 0} รายการ${o.express_doc_no ? ` · Express ${suEsc(o.express_doc_no)}` : ""}${o.status === "returned" && o.return_reason ? ` · ${suEsc(o.return_reason)}` : ""}</small>
              </a>
              ${suBadge(SU_ORDER_STATUS, o.status)}
              ${!["draft", "returned"].includes(o.status) ? `<a class="su-mini-btn" href="${reorderUrl(o)}"><span class="material-symbols-outlined">replay</span>สั่งซ้ำ</a>` : `<a class="su-mini-btn" href="${orderUrl(o)}"><span class="material-symbols-outlined">edit</span>แก้ไข</a>`}
            </div>
          </li>`).join("")}
      </ul>
    </section>`;
}

function tabClaims(shop, claims, loading) {
  const claimUrl = `/pages/forms/formClaim.html?shop=${encodeURIComponent(shop.shop_name || "")}`;
  if (loading && !claims) return loadingBox();
  if (!claims.length) return emptyBox("report", "ยังไม่มีการแจ้งเคลมของร้านนี้", `<a class="su-empty-btn" href="${claimUrl}">แจ้งเคลมสินค้า</a>`);
  return `
    <section class="su-card is-list">
      <ul class="su-rows">
        ${claims.map((c) => {
          const types = (c.claim_types || []).join(", ");
          const sub = [types, c.detail].filter(Boolean).join(" · ");
          return `
          <li>
            <div class="su-row">
              <span class="su-row-date">${thDate(parseDay(c.claim_date || c.created_at))}</span>
              <span class="su-row-body">
                <b>${suEsc(claimTitle(c))}</b>
                ${sub ? `<small>${suEsc(sub)}</small>` : ""}
              </span>
              ${suBadge(SU_CLAIM_STATUS, claimStatusKey(c))}
            </div>
          </li>`;
        }).join("")}
      </ul>
    </section>`;
}

// ---------- รวมทั้งหน้า ----------
function renderDetail(shop, loading) {
  const ph = document.getElementById("detailPlaceholder");
  const body = document.getElementById("detailBody");
  if (!body) return;
  if (ph) ph.hidden = true;
  body.hidden = false;

  const d = SU.detail || {};
  const visits = SU.visits[shop.id] || [];
  const orders = SU.hist.orders;
  const claims = SU.hist.claims;

  const days = daysSince(visits[0]?.date || null);
  const lv = visitLevel(days);
  const filled = [d.phone, d.contact_name, d.address, d.line_id].filter(Boolean).length;
  const openOrders = (orders || []).filter((o) => SU_ORDER_OPEN.includes(o.status)).length;
  const openClaims = (claims || []).filter(claimIsOpen).length;
  const dash = `<span class="su-muted">…</span>`;

  const editUrl = `/pages/forms/shopDetail.html?id=${encodeURIComponent(shop.id)}`;
  const reportUrl = `/pages/reports/report.html?shop=${encodeURIComponent(shop.id)}`;
  const orderNewUrl = `/pages/orders/order-form.html?shop=${encodeURIComponent(shop.id)}`;
  const claimUrl = `/pages/forms/formClaim.html?shop=${encodeURIComponent(shop.shop_name || "")}`;

  let content = "";
  if (SU.tab === "visits") content = tabVisits(shop, visits);
  else if (SU.tab === "orders" && suOrdersOpen()) content = tabOrders(shop, orders, loading);
  else if (SU.tab === "claims") content = tabClaims(shop, claims, loading);
  else content = tabOverview(shop, d, visits, suOrdersOpen() ? orders : [], claims, loading);

  body.innerHTML = `
    <div class="su-detail-head">
      <button type="button" class="su-back" onclick="closeDetail()" aria-label="กลับไปที่รายชื่อร้าน">
        <span class="material-symbols-outlined">arrow_back</span>
      </button>
      <div class="su-detail-title">
        <h2>${suEsc(shop.shop_name)}</h2>
        <div class="su-detail-sub">
          ${shop.shop_code ? `<span class="su-code">${suEsc(shop.shop_code)}</span>` : ""}
          <span><span class="material-symbols-outlined">location_on</span>${suEsc(shop.province || "ไม่ระบุจังหวัด")}</span>
          <span class="lv-text-${lv}"><span class="material-symbols-outlined">schedule</span>${visitText(days)}</span>
        </div>
      </div>
      <a class="su-btn-ghost" href="${editUrl}"><span class="material-symbols-outlined">edit</span>แก้ไขข้อมูลร้าน</a>
    </div>

    <div class="su-actions is-three">
      <a class="su-action is-primary" href="${reportUrl}">
        <span class="material-symbols-outlined">edit_document</span>
        <span><b>เขียนรายงาน</b><small>เยี่ยมร้านนี้</small></span>
      </a>
      ${suOrdersOpen() ? `<a class="su-action" href="${orderNewUrl}">
        <span class="material-symbols-outlined">shopping_cart</span>
        <span><b>สั่งซื้อ</b><small>ใบใหม่ของร้านนี้</small></span>
      </a>` : `<div class="su-action is-soon" aria-disabled="true">
        <span class="material-symbols-outlined">shopping_cart</span>
        <span><b>สั่งซื้อ</b><small>เร็ว ๆ นี้</small></span>
      </div>`}
      <a class="su-action" href="${claimUrl}">
        <span class="material-symbols-outlined">report</span>
        <span><b>แจ้งเคลม</b><small>สินค้าของร้านนี้</small></span>
      </a>
    </div>

    <div class="su-tiles" role="tablist" aria-label="ประวัติร้าน">
      ${tileHtml("overview", "dashboard", "ภาพรวม", `${filled}/4`, "ข้อมูลติดต่อที่กรอก")}
      ${tileHtml("visits", "storefront", "การเยี่ยม", `${visits.length} <i>ครั้ง</i>`, visits[0] ? `ล่าสุด ${thDate(visits[0].date)}` : "ยังไม่เคยเยี่ยม")}
      ${!suOrdersOpen() ? "" : tileHtml("orders", "receipt_long", "ใบสั่งซื้อ", orders ? `${orders.length} <i>ใบ</i>` : dash, orders ? (openOrders ? `กำลังดำเนินการ ${openOrders} ใบ` : "ไม่มีใบค้าง") : "กำลังโหลด")}
      ${tileHtml("claims", "report", "เคลม", claims ? `${claims.length} <i>รายการ</i>` : dash, claims ? (openClaims ? `รอผล ${openClaims} รายการ` : "ไม่มีเรื่องค้าง") : "กำลังโหลด")}
    </div>

    <div class="su-tab-body">${content}</div>
  `;

  body.querySelectorAll(".su-tile").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
}

// ---------- events ----------
function initEvents() {
  document.getElementById("searchInput")?.addEventListener("input", (e) => {
    SU.keyword = e.target.value;
    renderList();
  });
  document.getElementById("provinceFilter")?.addEventListener("change", (e) => {
    SU.province = e.target.value;
    renderList();
  });
  document.querySelectorAll("#sortSeg button").forEach((btn) => {
    btn.addEventListener("click", () => {
      SU.sort = btn.dataset.sort;
      document.querySelectorAll("#sortSeg button").forEach((b) => b.classList.toggle("active", b === btn));
      renderList();
    });
  });
  document.getElementById("shopList")?.addEventListener("click", (e) => {
    const item = e.target.closest(".su-item");
    if (item) selectShop(item.dataset.id);
  });
  ["logoutBtn", "suLogoutBtn"].forEach((id) => document.getElementById(id)?.addEventListener("click", async () => {
    try { await supabaseClient.auth.signOut(); } catch (e) { /* ignore */ }
    window.location.href = "/pages/auth/login.html";
  }));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeDetail();
  });
}

// ---------- init ----------
async function init() {
  try {
    await waitForAppReady();
    SU.user = await getUser();
    if (!SU.user) return;
    initEvents();
    loadNotifyBadge(SU.user.id);
    await Promise.all([loadUserName(SU.user.id), loadShops(), loadVisits()]);
    fillProvinceFilter();
    renderList();

    // เปิดร้านจากลิงก์ ?id= หรือเลือกร้านแรกให้อัตโนมัติบนจอกว้าง
    const want = new URLSearchParams(location.search).get("id");
    const first = filteredShops()[0];
    if (want && SU.shops.some((s) => String(s.id) === want)) selectShop(want, { push: false });
    else if (first && window.matchMedia("(min-width: 900px)").matches) {
      selectShop(first.id, { push: false });
      document.getElementById("shopApp")?.classList.remove("show-detail");
    }
  } catch (err) {
    console.error(err);
    const box = document.getElementById("shopList");
    if (box) box.innerHTML = `<div class="su-empty is-error">โหลดรายชื่อร้านไม่สำเร็จ<br><button type="button" onclick="location.reload()">ลองใหม่</button></div>`;
  }
}

init();
