// =====================================================
// formClaim.js — แจ้งเคลมสินค้า (v2 ธ.ค. 2569)
// - เลือกร้านครั้งเดียว แล้วเพิ่มสินค้าได้หลายรายการ
// - แต่ละรายการ = เคลม 1 แถวในตาราง claims (ฝั่ง QC ใช้งานได้เหมือนเดิม)
// - รายการที่แจ้งพร้อมกันผูกกันด้วยคอลัมน์ claim_group_id
//   (ถ้ายังไม่ได้รัน SQL เพิ่มคอลัมน์ หน้าเว็บยังใช้งานได้ แค่ร่างจะแสดงแยกรายการ)
// =====================================================
import { sendLineNotify } from "/js/services/lineNotify.js";

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const CLAIM_TYPES = [
  "ชำรุดจากขนส่ง",
  "ฉีกขาด สภาพไม่สมบูรณ์",
  "ซีลไม่ติด",
  "อุปกรณ์ไม่ครบ",
  "สภาพสินค้า",
  "อื่นๆ",
];

const CATEGORY_ICON_MAP = {
  "ถุงอเนกประสงค์":      { icon: "shopping_bag", color: "#f59e0b" },
  "ถุง":                 { icon: "shopping_bag", color: "#f59e0b" },
  "ถุงขยะ":              { icon: "delete",       color: "#6b7280" },
  "ถุงเพาะชำ":           { icon: "potted_plant", color: "#22c55e" },
  "ท่อ PE":              { icon: "plumbing",     color: "#3b82f6" },
  "ท่อพีอี":             { icon: "plumbing",     color: "#3b82f6" },
  "ตาข่ายกรองแสง":       { icon: "grid_on",      color: "#8b5cf6" },
  "พลาสติก PE":          { icon: "layers",       color: "#0d9488" },
  "พลาสติกโรงเรือน":     { icon: "home",         color: "#0d9488" },
  "พลาสติกปูบ่อ":        { icon: "water",        color: "#06b6d4" },
  "พลาสติกคลุมดิน":      { icon: "grass",        color: "#84cc16" },
  "เทปน้ำพุ่ง":          { icon: "water_drop",   color: "#0ea5e9" },
  "สินค้า ซื้อมา-ขายไป": { icon: "inventory_2",  color: "#ec4899" },
  "อื่นๆ":               { icon: "edit_note",    color: "#9ca3af", isCustom: true },
};
const DEFAULT_ICON = { icon: "category", color: "#6b7280" };

// หาไอคอนหมวด: ชื่อที่มีวงเล็บ/เว้นวรรคต่างกัน เช่น "ตาข่ายกรองแสง ( สแลน )" ก็ได้ไอคอนที่ถูก (แบบเดียวกับหน้ารายงาน)
function iconFor(name) {
  if (CATEGORY_ICON_MAP[name]) return CATEGORY_ICON_MAP[name];
  const norm = (t) => String(t || "").replace(/[\s()]/g, "");
  const n = norm(name);
  const key = Object.keys(CATEGORY_ICON_MAP)
    .sort((a, b) => norm(b).length - norm(a).length)
    .find((k) => n.startsWith(norm(k)));
  return key ? CATEGORY_ICON_MAP[key] : DEFAULT_ICON;
}

// ปุ่มหมวด: แถวเดียวถ้าพอ ไม่พอก็แบ่งแถวให้เท่า ๆ กัน แถวล่างจัดกลาง (ไม่ให้เหลือปุ่มเดียวโดด ๆ)
function layoutCats() {
  const box = document.querySelector(".cv-item.is-open .cv-cats");
  const n = box?.querySelectorAll(".cv-cat").length || 0;
  if (!box || !n || !box.clientWidth) return;
  const minW = 84;
  const fit = Math.max(1, Math.floor((box.clientWidth + 8) / (minW + 8)));
  const rows = Math.ceil(n / Math.min(n, fit));
  box.style.setProperty("--cat-cols", Math.ceil(n / rows));
}
window.addEventListener("resize", () => layoutCats());

// ---------- สถานะของฟอร์ม ----------
let items = [];            // รายการสินค้าที่กำลังกรอก
let openUid = null;        // รายการที่เปิดกรอกอยู่
let editing = null;        // { key, groupId, customer } เมื่อเปิดร่างมาแก้
let removedRowIds = [];    // แถวร่างเดิมที่ผู้ใช้กดลบรายการออก
let categories = [];       // หมวดสินค้า (โหลดครั้งเดียว)
let categoriesState = "loading";
let groupColOk = true;     // false = ฐานข้อมูลยังไม่มีคอลัมน์ claim_group_id

let _uidSeq = 0;
const uid = () => `it${Date.now().toString(36)}${(_uidSeq++).toString(36)}`;

function newGroupId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function newItem() {
  return { uid: uid(), rowId: null, product: "", qty: "", buyDate: "", mfgDate: "", types: [], detail: "", files: [], savedMedia: [] };
}

const findItem = (u) => items.find((it) => it.uid === u);
const mediaCount = (it) => it.files.length + it.savedMedia.length;
const isBlank = (it) =>
  !it.product.trim() && !it.qty.trim() && !it.types.length && !it.detail.trim() && !mediaCount(it) && !it.buyDate && !it.mfgDate;

function itemMissing(it) {
  const m = [];
  if (!it.product.trim()) m.push("ชื่อสินค้า");
  if (!it.qty.trim()) m.push("จำนวน");
  if (!it.types.length) m.push("ปัญหาที่พบ");
  if (it.types.includes("อื่นๆ") && !it.detail.trim()) m.push("รายละเอียดปัญหา");
  if (!mediaCount(it)) m.push("รูป/วิดีโอ");
  return m;
}

// =====================================================
// เครื่องมือทั่วไป
// =====================================================
function esc(t) {
  return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function isVideoUrl(url) { return /\.(mp4|mov|avi|webm|m4v|3gp)(\?|$)/i.test(url || ""); }
function formatDate(s) {
  if (!s) return "-";
  const [y, m, d] = String(s).slice(0, 10).split("-");
  return `${d}/${m}/${Number(y) + 543}`;
}
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function showToast(msg, type = "success") {
  document.querySelector(".toast-msg")?.remove();
  const colors = {
    success: { bg: "#15803d", icon: "✅" },
    error:   { bg: "#dc2626", icon: "❌" },
    warning: { bg: "#d97706", icon: "⚠️" },
    info:    { bg: "#2563eb", icon: "ℹ️" },
  };
  const c = colors[type] || colors.success;
  const toast = document.createElement("div");
  toast.className = "toast-msg";
  Object.assign(toast.style, {
    position: "fixed", bottom: "104px", left: "50%", transform: "translateX(-50%) translateY(80px)",
    background: c.bg, color: "#fff", padding: "14px 24px", borderRadius: "14px",
    fontFamily: "Kanit, sans-serif", fontSize: "15px", fontWeight: "500",
    boxShadow: "0 8px 32px rgba(0,0,0,0.25)", zIndex: "99999",
    transition: "transform 0.3s ease, opacity 0.3s", opacity: "0",
    maxWidth: "90vw", textAlign: "center", whiteSpace: "pre-line",
  });
  toast.textContent = `${c.icon}  ${msg}`;
  document.body.appendChild(toast);
  requestAnimationFrame(() => { toast.style.transform = "translateX(-50%) translateY(0)"; toast.style.opacity = "1"; });
  setTimeout(() => {
    toast.style.transform = "translateX(-50%) translateY(80px)";
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 400);
  }, 3500);
}

function setButtonLoading(btn, loading, text = "กำลังบันทึก...") {
  if (loading) eaBusy.on(btn, text); else eaBusy.off(btn);
}

async function waitFor(check, maxMs) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > maxMs) return false;
    await delay(100);
  }
  return true;
}

// =====================================================
// เริ่มต้นหน้า
// =====================================================
document.addEventListener("DOMContentLoaded", async () => {
  setBusy(true);
  try {
    const ok = await waitFor(() => typeof supabaseClient !== "undefined", 5000);
    if (!ok) { showFatalError("ไม่สามารถเชื่อมต่อระบบได้ กรุณารีเฟรชหน้าใหม่"); return; }

    await protectPage();

    let userReady = await waitFor(() => !!window.currentUser?.id, 5000);
    if (!userReady && typeof initUserService === "function") {
      await initUserService();
      userReady = await waitFor(() => !!window.currentUser?.id, 3000);
    }

    loadUserData();
    document.getElementById("claimDate").value = todayStr();
    document.getElementById("logoutBtn")?.addEventListener("click", logout);
    setupStaticEvents();
    setupModalOverlay();

    items = [newItem()];
    openUid = items[0].uid;
    renderItems();
    setBusy(false);

    await Promise.allSettled([loadCustomerList(), loadDrafts(), loadCategories(), loadNotifyBadge()]);

    // มาจากหน้า "ร้านของฉัน" (?shop=ชื่อร้าน) → เลือกร้านให้อัตโนมัติ
    const shopParam = new URLSearchParams(location.search).get("shop");
    if (shopParam) setCustomerValue(shopParam);
    updateStatus();
  } catch (error) {
    console.error("❌ Error initializing page:", error);
    setBusy(false);
    showToast("เกิดข้อผิดพลาดในการโหลดหน้า กรุณารีเฟรช", "error");
  }
});

function setBusy(on) {
  document.querySelectorAll(".cv-main, .cv-side").forEach((el) => {
    el.style.opacity = on ? "0.5" : "";
    el.style.pointerEvents = on ? "none" : "";
  });
}

function showFatalError(msg) {
  setBusy(false);
  (document.querySelector(".cv-page") || document.body).insertAdjacentHTML("afterbegin",
    `<div style="background:#fef2f2;border:1px solid #fca5a5;border-radius:14px;padding:18px;margin-bottom:16px;color:#b91c1c;font-size:15px;text-align:center">
      ❌ ${esc(msg)}<br>
      <button onclick="location.reload()" style="margin-top:10px;height:44px;padding:0 20px;background:#dc2626;color:#fff;border:0;border-radius:12px;font:inherit;cursor:pointer">รีเฟรชหน้า</button>
    </div>`);
}

function loadUserData() {
  const user = window.currentUser;
  if (!user) return;
  document.querySelectorAll("[data-user]").forEach((el) => {
    const v = user[el.getAttribute("data-user")] ?? (el.getAttribute("data-user") === "area" ? user.zone : null);
    if (v === undefined || v === null || v === "") return;
    if (el.tagName === "INPUT") el.value = v; else el.textContent = v;
  });
}

async function loadNotifyBadge() {
  try {
    if (!window.currentUser?.id) return;
    const { count, error } = await supabaseClient
      .from("notifications").select("*", { count: "exact", head: true })
      .eq("user_id", window.currentUser.id).eq("is_read", false);
    if (error) throw error;
    const b = document.getElementById("notifyBadge");
    if (b && count > 0) { b.textContent = count > 99 ? "99+" : count; b.hidden = false; }
  } catch (e) {
    console.warn("โหลดจำนวนแจ้งเตือนไม่สำเร็จ:", e?.message);
  }
}

// =====================================================
// ร้านค้า
// =====================================================
async function loadCustomerList(retryCount = 0) {
  const sel = document.getElementById("customer");
  if (!sel) return;
  const keep = sel.value;
  sel.innerHTML = '<option value="">⏳ กำลังโหลดร้านค้า...</option>';
  sel.disabled = true;
  try {
    const { data, error } = await supabaseClient.from("shops").select("id, shop_name").order("shop_name");
    if (error) throw error;
    sel.innerHTML = '<option value="">-- เลือกร้านค้า / ลูกค้า --</option>';
    sel.disabled = false;
    const frag = document.createDocumentFragment();
    (data || []).forEach((s) => frag.appendChild(new Option(s.shop_name, s.shop_name)));
    sel.appendChild(frag);
    if (keep) setCustomerValue(keep);
  } catch (err) {
    console.error("❌ Error loading shops:", err);
    sel.disabled = false;
    if (retryCount < 2) { await delay(1500); return loadCustomerList(retryCount + 1); }
    sel.innerHTML = '<option value="">❌ โหลดไม่สำเร็จ - แตะเพื่อลองใหม่</option>';
    sel.addEventListener("focus", () => loadCustomerList(), { once: true });
  }
}

function setCustomerValue(name) {
  const sel = document.getElementById("customer");
  if (!sel || !name) return;
  if (![...sel.options].some((o) => o.value === name)) sel.add(new Option(name, name));
  sel.value = name;
}

// =====================================================
// หมวดสินค้า
// =====================================================
async function loadCategories() {
  try {
    const { data, error } = await supabaseClient.from("categories").select("id, name").order("name");
    if (error) throw error;
    categories = data || [];
    categoriesState = "ok";
  } catch (err) {
    console.error("❌ loadCategories error:", err);
    categoriesState = "error";
  }
  const box = document.querySelector(".cv-item.is-open .cv-cats");
  if (box) box.innerHTML = categoriesHtml();
  layoutCats();
}

function categoriesHtml() {
  if (categoriesState === "loading") return '<div class="cv-empty">กำลังโหลดหมวดสินค้า...</div>';
  if (categoriesState === "error" || !categories.length)
    return '<div class="cv-empty is-error">โหลดหมวดสินค้าไม่สำเร็จ — พิมพ์ชื่อสินค้าเองในช่องด้านล่างได้</div>';
  return categories.map((c) => {
    const { icon, color } = iconFor(c.name);
    return `<button type="button" class="cv-cat" data-cat-id="${esc(c.id)}" data-cat-name="${esc(c.name)}">
      <span class="material-symbols-outlined" style="color:${color}">${icon}</span>${esc(c.name)}</button>`;
  }).join("");
}

// =====================================================
// แสดงรายการสินค้า
// =====================================================
function renderItems() {
  const box = document.getElementById("cfItems");
  if (!box) return;
  box.innerHTML = items.map((it, i) => (it.uid === openUid ? openItemHtml(it, i) : closedItemHtml(it, i))).join("");
  layoutCats();
  updateStatus();
}

function thumbHtml(it) {
  const img = it.files.find((f) => f.kind === "image")?.url || it.savedMedia.find((u) => !isVideoUrl(u));
  const n = mediaCount(it);
  const inner = img
    ? `<img src="${esc(img)}" alt="" loading="lazy">`
    : `<span class="material-symbols-outlined">${n ? "videocam" : "hide_image"}</span>`;
  return `<div class="cv-thumb">${inner}${n > 1 ? `<i>${n}</i>` : ""}</div>`;
}

function closedItemHtml(it, i) {
  const miss = itemMissing(it);
  const meta = [it.qty && `จำนวน ${esc(it.qty)}`, it.buyDate && `เปิดบิล ${formatDate(it.buyDate)}`].filter(Boolean).join(" · ");
  return `
  <div class="cv-item ${miss.length ? "is-warn" : "is-ok"}" data-uid="${it.uid}">
    <div class="cv-item-sum" data-act="open">
      <span class="cv-idx">${i + 1}</span>
      ${thumbHtml(it)}
      <div class="cv-sum-text">
        <b>${esc(it.product || "ยังไม่ระบุสินค้า")}</b>
        <small>${meta || "&nbsp;"}</small>
        <div class="cv-tags">
          ${it.types.map((t) => `<span class="cv-tag">${esc(t)}</span>`).join("")}
          ${miss.length ? `<span class="cv-tag is-warn">ยังขาด: ${miss.join(", ")}</span>` : '<span class="cv-tag is-ok">ครบแล้ว</span>'}
        </div>
      </div>
      <div class="cv-item-acts">
        <button type="button" class="cv-sbtn" data-act="open"><span class="material-symbols-outlined">edit</span><span class="t">แก้ไข</span></button>
      </div>
    </div>
  </div>`;
}

function openItemHtml(it, i) {
  const other = it.types.includes("อื่นๆ");
  return `
  <div class="cv-item is-open" data-uid="${it.uid}">
    <div class="cv-item-sum">
      <span class="cv-idx">${i + 1}</span>
      <div class="cv-sum-text">
        <b>รายการที่ ${i + 1} — กำลังกรอก</b>
        <small>เลือกสินค้า ปัญหา และแนบรูปของสินค้านี้</small>
      </div>
      <div class="cv-item-acts">
        ${items.length > 1 || !isBlank(it) ? `<button type="button" class="cv-sbtn is-danger" data-act="remove"><span class="material-symbols-outlined">delete</span><span class="t">${items.length > 1 ? "ลบรายการ" : "ล้างรายการ"}</span></button>` : ""}
      </div>
    </div>
    <div class="cv-item-body">
      <div class="cv-sub"><span class="material-symbols-outlined cv-c-green">inventory_2</span>สินค้า <span class="cv-opt">แตะหมวดเพื่อเลือก หรือพิมพ์ชื่อเองในช่องด้านล่าง</span></div>
      <div class="cv-cats">${categoriesHtml()}</div>
      <div class="cv-grid4">
        <div class="cv-field"><label>ชื่อสินค้า <em class="cv-req">*</em></label>
          <input type="text" data-field="product" value="${esc(it.product)}" placeholder="เลือกจากหมวด หรือพิมพ์เอง"></div>
        <div class="cv-field"><label>จำนวน (ระบุหน่วย) <em class="cv-req">*</em></label>
          <input type="text" data-field="qty" value="${esc(it.qty)}" placeholder="เช่น 10 ม้วน"></div>
        <div class="cv-field"><label>วันที่เปิดบิล <span class="cv-opt">(ถ้ามี)</span></label>
          <input type="date" data-field="buyDate" value="${esc(it.buyDate)}"></div>
        <div class="cv-field"><label>วันที่ผลิต <span class="cv-opt">(ถ้ามี)</span></label>
          <input type="date" data-field="mfgDate" value="${esc(it.mfgDate)}"></div>
      </div>

      <div class="cv-sub"><span class="material-symbols-outlined" style="color:#dc2626">error</span>ปัญหาที่พบ <em class="cv-req">*</em> <span class="cv-opt">เลือกได้หลายข้อ</span></div>
      <div class="cv-chips">
        ${CLAIM_TYPES.map((t) => `<button type="button" class="cv-chip${it.types.includes(t) ? " is-on" : ""}" data-type="${esc(t)}" aria-pressed="${it.types.includes(t)}">${esc(t)}</button>`).join("")}
      </div>
      <div class="cv-field cv-detail">
        <label>รายละเอียดปัญหา <span class="cv-opt${other ? " is-required" : ""}" data-detail-hint>${other ? "(เลือก “อื่นๆ” ต้องกรอก)" : "(ถ้ามี)"}</span></label>
        <textarea data-field="detail" rows="3" placeholder="เช่น ลักษณะความเสียหาย จุดที่พบปัญหา สภาพการใช้งาน...">${esc(it.detail)}</textarea>
      </div>

      <div class="cv-sub"><span class="material-symbols-outlined" style="color:#2563eb">photo_camera</span>รูป / วิดีโอของสินค้านี้ <em class="cv-req">*</em></div>
      <div class="cv-media">
        ${it.savedMedia.map((u) => `
          <div class="cv-media-box is-saved">
            ${isVideoUrl(u) ? `<video src="${esc(u)}" muted playsinline preload="metadata"></video><span class="material-symbols-outlined cv-media-ic">videocam</span>` : `<img src="${esc(u)}" alt="" loading="lazy">`}
            <button type="button" class="cv-media-del" data-del-saved="${esc(u)}" title="ลบไฟล์นี้">✕</button>
          </div>`).join("")}
        ${it.files.map((f, idx) => `
          <div class="cv-media-box">
            ${f.kind === "video" ? `<video src="${esc(f.url)}" muted playsinline preload="metadata"></video><span class="material-symbols-outlined cv-media-ic">videocam</span>` : `<img src="${esc(f.url)}" alt="">`}
            <button type="button" class="cv-media-del" data-del-file="${idx}" title="ลบไฟล์นี้">✕</button>
          </div>`).join("")}
        <label class="cv-add" title="ถ่าย/เลือกรูป">
          <span class="material-symbols-outlined">add_a_photo</span>เพิ่มรูป
          <input type="file" accept="image/*" multiple hidden data-pick="image">
        </label>
        <label class="cv-add" title="ถ่าย/เลือกวิดีโอ">
          <span class="material-symbols-outlined">videocam</span>เพิ่มวิดีโอ
          <input type="file" accept="video/*" multiple hidden data-pick="video">
        </label>
      </div>
      <p class="cv-media-note">ถ่ายให้เห็นจุดที่เสียหาย และฉลาก/ล็อตสินค้า อย่างน้อย 1 ไฟล์</p>

      <div class="cv-done-row">
        <button type="button" class="cv-btn is-primary" data-act="done"><span class="material-symbols-outlined">check</span>เสร็จรายการนี้</button>
      </div>
    </div>
  </div>`;
}

// ---------- สรุป + แถบล่าง ----------
function updateStatus() {
  const customer = document.getElementById("customer")?.value || "";
  const claimDate = document.getElementById("claimDate")?.value || "";
  const filled = items.filter((it) => !isBlank(it));
  const countLabel = `${Math.max(filled.length, 1)} รายการ`;

  const cnt = document.getElementById("cfItemCount");
  if (cnt) cnt.textContent = `${items.length} รายการ`;

  const shopBox = document.querySelector(".cv-sum-shop");
  document.getElementById("cfSumShop").textContent = customer || "ยังไม่เลือกร้าน";
  document.getElementById("cfSumMeta").textContent = `${claimDate ? formatDate(claimDate) : "—"} · ${filled.length} รายการ`;
  shopBox?.classList.toggle("is-missing", !customer);

  const list = document.getElementById("cfSumList");
  if (list) {
    list.innerHTML = items.map((it, i) => {
      const miss = itemMissing(it);
      const cur = it.uid === openUid;
      const cls = cur ? "is-cur" : miss.length ? "is-warn" : "is-ok";
      const icon = cur ? "edit" : miss.length ? "error" : "check_circle";
      const note = cur ? "กำลังกรอก" : miss.length ? `ขาด${miss[0]}${miss.length > 1 ? ` +${miss.length - 1}` : ""}` : "";
      return `<li class="${cls}" data-goto="${it.uid}"><span class="material-symbols-outlined">${icon}</span>
        <span class="t">${i + 1}. ${esc(it.product || "ยังไม่ระบุสินค้า")}</span>${note ? `<em>${esc(note)}</em>` : ""}</li>`;
    }).join("");
  }

  // แถบล่าง
  const problems = [];
  if (!customer) problems.push("ร้าน");
  const incomplete = filled.filter((it) => itemMissing(it).length).length;
  const ready = document.getElementById("cfReady");
  const text = document.getElementById("cfReadyText");
  let msg;
  if (!filled.length) msg = customer ? "เพิ่มสินค้าที่ต้องการเคลมอย่างน้อย 1 รายการ" : "เลือกร้านค้าและเพิ่มสินค้าที่ต้องการเคลม";
  else if (!customer) msg = "ยังไม่ได้เลือกร้านค้า แตะเพื่อเลือก";
  else if (incomplete) msg = `อีก ${incomplete} รายการยังไม่ครบ แตะเพื่อดู`;
  else msg = `ข้อมูลครบ ส่งเคลมได้เลย (${filled.length} รายการ)`;
  const allOk = !!customer && filled.length > 0 && !incomplete;
  if (text) text.textContent = msg;
  ready?.classList.toggle("is-ready", allOk);

  const sub = document.getElementById("cfSubmitLabel");
  if (sub) sub.textContent = filled.length > 1 ? `ส่งเคลม ${filled.length} รายการ` : "ส่งเคลม";
  void countLabel;
}

// ---------- เปิด / ปิด / ลบรายการ ----------
function openItem(u, scroll = true) {
  openUid = u;
  renderItems();
  if (scroll) {
    const el = document.querySelector(`.cv-item[data-uid="${u}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function flashItem(u) {
  const el = document.querySelector(`.cv-item[data-uid="${u}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("cf-flash"); void el.offsetWidth; el.classList.add("cf-flash");
}

function flashSection(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("cf-flash"); void el.offsetWidth; el.classList.add("cf-flash");
}

function revokeFiles(it) { it.files.forEach((f) => { try { URL.revokeObjectURL(f.url); } catch (_) {} }); }

async function removeItem(u) {
  const it = findItem(u);
  if (!it) return;
  if (!isBlank(it) && !(await eaConfirm(`ลบรายการ “${it.product || "สินค้านี้"}” ออกจากการเคลม?`, { type: "danger", okText: "ลบ" }))) return;
  if (it.rowId) removedRowIds.push(it.rowId);
  revokeFiles(it);
  if (items.length === 1) {
    items = [newItem()];
    openUid = items[0].uid;
  } else {
    const idx = items.indexOf(it);
    items.splice(idx, 1);
    if (openUid === u) openUid = null;
  }
  renderItems();
}

function addItem() {
  const cur = findItem(openUid);
  if (cur && isBlank(cur)) { flashItem(cur.uid); showToast("กรอกรายการนี้ก่อน แล้วค่อยเพิ่มรายการใหม่", "info"); return; }
  const it = newItem();
  items.push(it);
  openItem(it.uid);
}

// =====================================================
// Event ต่างๆ
// =====================================================
function setupStaticEvents() {
  const box = document.getElementById("cfItems");

  box.addEventListener("click", async (e) => {
    const itemEl = e.target.closest(".cv-item");
    if (!itemEl) return;
    const u = itemEl.dataset.uid;
    const it = findItem(u);
    if (!it) return;

    const delSaved = e.target.closest("[data-del-saved]");
    if (delSaved) {
      e.preventDefault();
      if (!(await eaConfirm("ลบไฟล์ที่แนบไว้แล้วนี้ออก?", { type: "danger", okText: "ลบ" }))) return;
      it.savedMedia = it.savedMedia.filter((x) => x !== delSaved.dataset.delSaved);
      renderItems();
      return;
    }
    const delFile = e.target.closest("[data-del-file]");
    if (delFile) {
      e.preventDefault();
      const [f] = it.files.splice(Number(delFile.dataset.delFile), 1);
      if (f) URL.revokeObjectURL(f.url);
      renderItems();
      return;
    }
    const chip = e.target.closest(".cv-chip");
    if (chip) {
      const t = chip.dataset.type;
      it.types = it.types.includes(t) ? it.types.filter((x) => x !== t) : [...it.types, t];
      chip.classList.toggle("is-on", it.types.includes(t));
      chip.setAttribute("aria-pressed", it.types.includes(t));
      const hint = itemEl.querySelector("[data-detail-hint]");
      if (hint) {
        const other = it.types.includes("อื่นๆ");
        hint.textContent = other ? "(เลือก “อื่นๆ” ต้องกรอก)" : "(ถ้ามี)";
        hint.classList.toggle("is-required", other);
      }
      updateStatus();
      return;
    }
    const cat = e.target.closest(".cv-cat");
    if (cat) { openProductModal(cat.dataset.catId, cat.dataset.catName); return; }

    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "open" && openUid !== u) openItem(u);
    else if (act === "remove") removeItem(u);
    else if (act === "done") {
      const miss = itemMissing(it);
      openUid = null;
      renderItems();
      if (miss.length && !isBlank(it)) showToast(`บันทึกรายการไว้แล้ว แต่ยังขาด: ${miss.join(", ")}`, "warning");
      document.getElementById("cfAddItem")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });

  box.addEventListener("input", (e) => {
    const f = e.target.dataset?.field;
    if (!f) return;
    const it = findItem(e.target.closest(".cv-item")?.dataset.uid);
    if (it) { it[f] = e.target.value; updateStatus(); }
  });

  box.addEventListener("change", (e) => {
    const kind = e.target.dataset?.pick;
    if (!kind) return;
    const it = findItem(e.target.closest(".cv-item")?.dataset.uid);
    if (!it) return;
    const picked = Array.from(e.target.files || []).filter((file) => file.type.startsWith(kind + "/") || (!file.type && kind === "image"));
    picked.forEach((file) => it.files.push({ file, kind, url: URL.createObjectURL(file) }));
    e.target.value = "";
    if (picked.length) renderItems();
  });

  document.getElementById("cfAddItem")?.addEventListener("click", addItem);

  ["customer", "claimDate"].forEach((id) => {
    const el = document.getElementById(id);
    el?.addEventListener("change", updateStatus);
    el?.addEventListener("input", updateStatus);
  });

  document.getElementById("cfSumList")?.addEventListener("click", (e) => {
    const li = e.target.closest("[data-goto]");
    if (!li) return;
    if (openUid !== li.dataset.goto) openItem(li.dataset.goto);
    else flashItem(li.dataset.goto);
  });
  document.querySelector(".cv-sum-shop")?.addEventListener("click", () => flashSection("cfSecCustomer"));

  document.getElementById("cfReady")?.addEventListener("click", () => {
    if (!document.getElementById("customer").value) { flashSection("cfSecCustomer"); return; }
    const bad = items.find((it) => !isBlank(it) && itemMissing(it).length) || items.find(isBlank);
    if (bad) { if (openUid !== bad.uid) openItem(bad.uid, false); flashItem(bad.uid); }
  });
}

// =====================================================
// หน้าต่างเลือกสินค้า (ใส่ชื่อลงรายการที่เปิดอยู่)
// =====================================================
function setOpenProduct(name) {
  const it = findItem(openUid);
  if (!it) return;
  it.product = name;
  const input = document.querySelector(`.cv-item[data-uid="${it.uid}"] [data-field="product"]`);
  if (input) input.value = name;
  updateStatus();
}

window.openProductModal = async function (categoryId, categoryName) {
  if (iconFor(categoryName).isCustom) { openCustomProductInput(); return; }
  const modal = document.getElementById("productModal");
  if (!modal) return;
  modal.style.display = "flex";
  modal._currentCategoryId = categoryId;
  modal._readyToClose = false;
  setTimeout(() => { modal._readyToClose = true; }, 150);
  await showProductList(categoryId);
};

function openCustomProductInput() {
  const modal = document.getElementById("productModal");
  if (!modal) return;
  modal.style.display = "flex";
  modal._readyToClose = false;
  setTimeout(() => { modal._readyToClose = true; }, 150);
  document.getElementById("modalBody").innerHTML = `
    <div class="custom-product-container">
      <p class="modal-step-label">✏️ กรอกชื่อสินค้าเอง</p>
      <div class="form-group">
        <label for="customProductName">ชื่อสินค้า <span style="color:#dc2626">*</span></label>
        <input type="text" id="customProductName" placeholder="พิมพ์ชื่อสินค้าที่ต้องการเคลม...">
      </div>
      <div class="form-group">
        <label for="customProductSpec">รายละเอียด/สเปค (ถ้ามี)</label>
        <input type="text" id="customProductSpec" placeholder="เช่น ขนาด, สี, รุ่น...">
      </div>
      <button type="button" class="modal-confirm-btn" onclick="confirmCustomProduct()">✅ ยืนยันเลือกสินค้านี้</button>
    </div>`;
  const nameInput = document.getElementById("customProductName");
  setTimeout(() => nameInput?.focus(), 100);
  nameInput?.addEventListener("keypress", (e) => { if (e.key === "Enter") window.confirmCustomProduct(); });
}

window.confirmCustomProduct = function () {
  const name = document.getElementById("customProductName")?.value?.trim();
  const spec = document.getElementById("customProductSpec")?.value?.trim();
  if (!name) { showToast("กรุณากรอกชื่อสินค้า", "warning"); document.getElementById("customProductName")?.focus(); return; }
  const full = spec ? `${name} (${spec})` : name;
  setOpenProduct(full);
  window.closeProductModal();
  showToast(`เลือกสินค้า: ${full}`);
};

async function showProductList(categoryId) {
  const body = document.getElementById("modalBody");
  body.innerHTML = '<p class="modal-loading">⏳ กำลังโหลดสินค้า...</p>';
  try {
    const { data, error } = await supabaseClient.from("products").select("id, name").eq("category_id", categoryId).order("name");
    if (error) throw error;
    if (!data?.length) { body.innerHTML = '<p class="modal-empty">📭 ไม่มีสินค้าในหมวดนี้</p>'; return; }
    body.innerHTML = '<p class="modal-step-label">📦 เลือกสินค้าที่ต้องการเคลม</p><div class="modal-list" id="productListContainer"></div>';
    const container = document.getElementById("productListContainer");
    data.forEach((p) => {
      const item = document.createElement("div");
      item.className = "modal-list-item";
      item.innerHTML = `<span>${esc(p.name)}</span><span class="modal-arrow">›</span>`;
      item.addEventListener("click", (e) => { e.stopPropagation(); showAttributeSelectors(p.id, p.name); });
      container.appendChild(item);
    });
  } catch (err) {
    console.error("❌ Error loading products:", err);
    body.innerHTML = `<p class="modal-error">❌ โหลดสินค้าไม่สำเร็จ: ${esc(err.message)}</p>
      <button type="button" class="modal-confirm-btn" id="cvRetryProducts">ลองใหม่</button>`;
    document.getElementById("cvRetryProducts")?.addEventListener("click", () => showProductList(categoryId));
  }
}

async function showAttributeSelectors(productId, productName) {
  const body = document.getElementById("modalBody");
  const modal = document.getElementById("productModal");
  body.innerHTML = '<p class="modal-loading">⏳ กำลังโหลดข้อมูลสินค้า...</p>';
  const selected = {};
  const compose = () => {
    const parts = Object.values(selected).filter(Boolean);
    return parts.length ? `${productName} ${parts.join(" ")}` : productName;
  };
  try {
    const { data: attrs, error } = await supabaseClient
      .from("attributes").select("id, name, input_type, order_no").eq("product_id", productId).order("order_no");
    if (error) throw error;
    if (!attrs?.length) {
      setOpenProduct(productName);
      window.closeProductModal();
      showToast(`เลือกสินค้า: ${productName}`);
      return;
    }
    const optionResults = await Promise.all(
      attrs.map((a) => supabaseClient.from("attribute_options").select("id, value").eq("attribute_id", a.id).order("value"))
    );
    body.innerHTML = "";

    const back = document.createElement("button");
    back.type = "button";
    back.className = "modal-back-btn";
    back.textContent = "‹ ย้อนกลับ";
    back.addEventListener("click", (e) => { e.stopPropagation(); showProductList(modal._currentCategoryId); });
    body.appendChild(back);

    const label = document.createElement("p");
    label.className = "modal-step-label";
    label.innerHTML = `🔧 เลือกสเปคของ: <strong>${esc(productName)}</strong>`;
    body.appendChild(label);

    const wrap = document.createElement("div");
    wrap.className = "modal-attr-selectors";
    body.appendChild(wrap);

    attrs.forEach((attr, idx) => {
      const options = optionResults[idx].data || [];
      const group = document.createElement("div");
      group.className = "modal-attr-group";
      const l = document.createElement("p");
      l.className = "modal-attr-label";
      l.textContent = `🔹 ${attr.name}`;
      group.appendChild(l);
      if (!options.length) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "modal-attr-input";
        input.placeholder = `ระบุ${attr.name}`;
        input.addEventListener("input", (e) => { selected[attr.name] = e.target.value; });
        group.appendChild(input);
      } else {
        const chips = document.createElement("div");
        chips.className = "modal-chip-wrap";
        options.forEach((opt) => {
          const chip = document.createElement("div");
          chip.className = "modal-chip";
          chip.textContent = opt.value;
          chip.addEventListener("click", (e) => {
            e.stopPropagation();
            chips.querySelectorAll(".modal-chip").forEach((c) => c.classList.remove("selected"));
            chip.classList.add("selected");
            selected[attr.name] = opt.value;
          });
          chips.appendChild(chip);
        });
        group.appendChild(chips);
      }
      wrap.appendChild(group);
    });

    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "modal-confirm-btn";
    ok.textContent = "✅ ยืนยันเลือกสินค้านี้";
    ok.addEventListener("click", (e) => {
      e.stopPropagation();
      const v = compose();
      setOpenProduct(v);
      showToast(`เลือกสินค้า: ${v}`);
      window.closeProductModal();
    });
    body.appendChild(ok);
  } catch (err) {
    console.error("❌ Error loading attributes:", err);
    body.innerHTML = `<p class="modal-error">❌ โหลดข้อมูลไม่สำเร็จ: ${esc(err.message)}</p>`;
  }
}

window.closeProductModal = function () {
  const modal = document.getElementById("productModal");
  if (modal) { modal.style.display = "none"; modal._readyToClose = false; }
  updateStatus();
};

function setupModalOverlay() {
  const modal = document.getElementById("productModal");
  modal?.addEventListener("click", (e) => { if (e.target === modal && modal._readyToClose) window.closeProductModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && modal?.style.display === "flex") window.closeProductModal(); });
}

// =====================================================
// ตรวจข้อมูล
// =====================================================
function validate(full) {
  if (!document.getElementById("claimDate").value) { showToast("กรุณาเลือกวันที่แจ้งเคลม", "warning"); flashSection("cfSecCustomer"); return null; }
  if (!document.getElementById("customer").value) { showToast("กรุณาเลือกร้านค้า / ลูกค้า", "warning"); flashSection("cfSecCustomer"); return null; }
  const list = items.filter((it) => !isBlank(it));
  if (!list.length) {
    showToast("กรุณาเพิ่มสินค้าที่ต้องการเคลมอย่างน้อย 1 รายการ", "warning");
    if (items[0]) { if (openUid !== items[0].uid) openItem(items[0].uid, false); flashItem(items[0].uid); }
    return null;
  }
  for (const it of list) {
    const miss = full ? itemMissing(it) : itemMissing(it).filter((m) => m === "ชื่อสินค้า" || m === "จำนวน");
    if (miss.length) {
      const n = items.indexOf(it) + 1;
      showToast(`รายการที่ ${n} ยังขาด: ${miss.join(", ")}`, "warning");
      if (openUid !== it.uid) openItem(it.uid, false);
      flashItem(it.uid);
      return null;
    }
  }
  if (!window.currentUser?.id) { showToast("ไม่พบข้อมูลผู้ใช้ กรุณาล็อกอินใหม่", "error"); return null; }
  return list;
}

// =====================================================
// บันทึกลงฐานข้อมูล
// =====================================================
const isGroupColError = (err) => /claim_group_id/i.test(`${err?.message || ""} ${err?.details || ""} ${err?.hint || ""}`);

// insert/update 1 แถว — ถ้ายังไม่มีคอลัมน์ claim_group_id จะลองใหม่โดยไม่ส่งคอลัมน์นี้
async function writeRow(row, rowId) {
  const payload = { ...row };
  if (!groupColOk) delete payload.claim_group_id;
  const run = () => rowId
    ? supabaseClient.from("claims").update(payload).eq("id", rowId).select("id").single()
    : supabaseClient.from("claims").insert([payload]).select("id").single();
  let { data, error } = await run();
  if (error && groupColOk && isGroupColError(error)) {
    console.warn("⚠️ ยังไม่มีคอลัมน์ claim_group_id ในตาราง claims — บันทึกแบบไม่ผูกกลุ่ม (รัน SQL ในวิธีติดตั้งเพื่อเปิดใช้)");
    groupColOk = false;
    delete payload.claim_group_id;
    ({ data, error } = await run());
  }
  if (error) throw error;
  return data.id;
}

async function uploadFiles(claimId, files) {
  const results = await Promise.allSettled(files.map(async (f, i) => {
    const ext = (f.file.name.split(".").pop() || (f.kind === "video" ? "mp4" : "jpg")).toLowerCase();
    const folder = f.kind === "video" ? "videos" : "images";
    const path = `${folder}/${claimId}_${i}_${Date.now()}.${ext}`;
    const { error } = await supabaseClient.storage.from("claim-media")
      .upload(path, f.file, { upsert: true, contentType: f.file.type || (f.kind === "video" ? "video/mp4" : "image/jpeg") });
    if (error) throw error;
    return supabaseClient.storage.from("claim-media").getPublicUrl(path).data.publicUrl;
  }));
  const urls = [];
  let failed = 0;
  results.forEach((r) => { if (r.status === "fulfilled" && r.value) urls.push(r.value); else { failed++; console.error("❌ Upload error:", r.reason); } });
  return { urls, failed };
}

async function persist(list, status) {
  const user = window.currentUser;
  const isDraft = status === "draft";
  const groupId = editing?.groupId || newGroupId();
  if (editing) editing.groupId = groupId;
  const shared = {
    user_id: user.id,
    emp_name: user.display_name || user.full_name,
    area: user.area || user.zone,
    claim_date: document.getElementById("claimDate").value,
    customer: document.getElementById("customer").value,
    status: isDraft ? "draft" : "submitted",
    qc_status: isDraft ? "draft" : "pending",
    picked_at: null,
    claim_group_id: groupId,
  };
  let uploadFailed = 0;

  for (const it of list) {
    const row = {
      ...shared,
      product: it.product.trim(),
      qty: it.qty.trim(),
      buy_date: it.buyDate || null,
      mfg_date: it.mfgDate || null,
      claim_types: it.types,
      detail: it.detail.trim(),
      media_urls: it.savedMedia,
    };
    if (it.rowId) row.updated_at = new Date().toISOString();
    else row.created_at = new Date().toISOString();

    it.rowId = await writeRow(row, it.rowId);

    if (it.files.length) {
      const { urls, failed } = await uploadFiles(it.rowId, it.files);
      uploadFailed += failed;
      if (urls.length) {
        const merged = [...it.savedMedia, ...urls];
        const { error } = await supabaseClient.from("claims").update({ media_urls: merged }).eq("id", it.rowId);
        if (error) throw error;
        revokeFiles(it);
        it.savedMedia = merged;
        it.files = [];
      }
    }
  }

  // ร่างเดิมที่ถูกลบรายการออก
  if (removedRowIds.length) {
    const { error } = await supabaseClient.from("claims").delete().in("id", removedRowIds).eq("status", "draft");
    if (error) console.warn("⚠️ ลบรายการร่างเดิมไม่สำเร็จ:", error.message);
    else removedRowIds = [];
  }
  return { groupId, uploadFailed };
}

function notifyLine(rows, customer) {
  if (!rows.length) return;
  const multi = rows.length > 1;
  const payload = {
    claimId: rows[0].id,
    shop: customer,
    product: multi ? rows.map((r, i) => `${i + 1}) ${r.product} (${r.qty})`).join("\n") : rows[0].product,
    qty: multi ? `${rows.length} รายการ` : rows[0].qty,
    claimTypes: [...new Set(rows.flatMap((r) => r.claim_types || []))],
    detail: multi ? rows.filter((r) => r.detail).map((r) => `${r.product}: ${r.detail}`).join("\n") : rows[0].detail || "",
    mediaUrls: rows.flatMap((r) => r.media_urls || []),
    sales: window.currentUser?.display_name || window.currentUser?.full_name,
  };
  sendLineNotify(payload).catch((e) => console.warn("⚠️ Line Notify:", e));
}

window.saveDraft = async function () {
  const list = validate(false);
  if (!list) return;
  const btn = document.querySelector(".btn-draft");
  setButtonLoading(btn, true);
  try {
    const { uploadFailed } = await persist(list, "draft");
    showToast(uploadFailed
      ? `บันทึกร่างแล้ว แต่อัปโหลดไฟล์ไม่สำเร็จ ${uploadFailed} ไฟล์`
      : editing ? "บันทึกการแก้ไขร่างแล้ว" : `บันทึกร่างแล้ว (${list.length} รายการ)`, uploadFailed ? "warning" : "success");
    clearForm();
    await loadDrafts();
  } catch (err) {
    console.error("❌ Error saving draft:", err);
    showToast("บันทึกไม่สำเร็จ: " + err.message, "error");
  } finally {
    setButtonLoading(btn, false);
  }
};

window.submitClaim = async function (draftKey = null) {
  if (draftKey && editing && draftKey === editing.key) draftKey = null;
  if (draftKey) return submitDraftGroup(draftKey);

  const list = validate(true);
  if (!list) return;
  const customer = document.getElementById("customer").value;
  if (!(await eaConfirm(`ยืนยันส่งเคลม ${list.length} รายการ ของ ${customer}?\n\nส่งแล้วจะแก้ไขไม่ได้`, { okText: "ส่งเคลม" }))) return;
  const btn = document.querySelector(".btn-submit");
  setButtonLoading(btn, true, "กำลังส่ง...");
  try {
    const { uploadFailed } = await persist(list, "submitted");
    const rows = list.map((it) => ({ id: it.rowId, product: it.product, qty: it.qty, claim_types: it.types, detail: it.detail, media_urls: it.savedMedia }));
    notifyLine(rows, customer);
    showToast(uploadFailed
      ? `ส่งเคลมแล้ว แต่อัปโหลดไฟล์ไม่สำเร็จ ${uploadFailed} ไฟล์`
      : `ส่งเคลมสำเร็จ ${list.length} รายการ — ฝ่าย QC จะตรวจสอบต่อ`, uploadFailed ? "warning" : "success");
    clearForm();
    await loadDrafts();
  } catch (err) {
    console.error("❌ Error submitting claim:", err);
    showToast("ส่งเคลมไม่สำเร็จ: " + err.message + "\nรายการที่บันทึกไปแล้วจะไม่ซ้ำ กดส่งอีกครั้งได้", "error");
  } finally {
    setButtonLoading(btn, false);
  }
};

// =====================================================
// ร่างที่บันทึกไว้ (รวมเป็นกลุ่มตาม claim_group_id)
// =====================================================
const draftKeyOf = (r) => r.claim_group_id || r.id;

function groupDrafts(rows) {
  const map = new Map();
  rows.forEach((r) => {
    const k = draftKeyOf(r);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  });
  return [...map.entries()].map(([key, list]) => {
    list.sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
    return { key, rows: list };
  });
}

async function loadDrafts() {
  const box = document.getElementById("draftBody");
  const countEl = document.getElementById("cfDraftCount");
  if (!box) return;
  if (!window.currentUser?.id) { box.innerHTML = '<div class="cv-empty">กรุณาล็อกอินเพื่อดูร่าง</div>'; return; }
  try {
    const { data, error } = await supabaseClient.from("claims").select("*")
      .eq("user_id", window.currentUser.id).eq("status", "draft")
      .order("created_at", { ascending: false });
    if (error) throw error;
    window._claimDrafts = data || [];
    const groups = groupDrafts(window._claimDrafts);
    if (countEl) countEl.textContent = groups.length;
    if (!groups.length) {
      box.innerHTML = '<div class="cv-empty"><span class="material-symbols-outlined">inbox</span>ยังไม่มีร่าง</div>';
      return;
    }
    box.innerHTML = groups.map(({ key, rows }) => {
      const first = rows[0];
      const media = rows.flatMap((r) => r.media_urls || []);
      const img = media.find((u) => !isVideoUrl(u));
      const thumb = img
        ? `<img src="${esc(img)}" alt="" loading="lazy">`
        : `<span class="material-symbols-outlined">${media.length ? "videocam" : "hide_image"}</span>`;
      const incomplete = rows.filter((r) => !(r.claim_types || []).length || !(r.media_urls || []).length).length;
      const names = rows.map((r) => r.product).filter(Boolean).join(", ");
      return `
      <div class="cv-draft${editing?.key === key ? " is-editing" : ""}" data-key="${esc(key)}">
        <div class="cv-draft-main">
          <div class="cv-thumb">${thumb}</div>
          <div class="cv-draft-text">
            <b>${esc(first.customer || "ยังไม่ระบุร้าน")}</b>
            <small>${rows.length} รายการ · ${formatDate(first.claim_date)}${incomplete ? ` · <span style="color:#b45309">ยังไม่ครบ ${incomplete}</span>` : ""}</small>
            <small>${esc(names)}</small>
          </div>
        </div>
        <div class="cv-draft-acts">
          <button type="button" class="cv-sbtn" onclick="editDraft('${esc(key)}')"><span class="material-symbols-outlined">edit</span>เปิด</button>
          <button type="button" class="cv-sbtn is-danger" onclick="deleteDraft('${esc(key)}')"><span class="material-symbols-outlined">delete</span>ลบ</button>
          <button type="button" class="cv-sbtn is-primary" data-submit="${esc(key)}" onclick="submitClaim('${esc(key)}')"><span class="material-symbols-outlined">send</span>ส่ง</button>
        </div>
      </div>`;
    }).join("");
  } catch (err) {
    console.error("❌ Error loading drafts:", err);
    box.innerHTML = '<div class="cv-empty is-error">โหลดร่างไม่สำเร็จ <button type="button" class="cv-link" onclick="loadDrafts()">ลองใหม่</button></div>';
  }
}
window.loadDrafts = loadDrafts;

async function fetchDraftRows(key) {
  const cached = (window._claimDrafts || []).filter((r) => draftKeyOf(r) === key);
  const ids = cached.length ? cached.map((r) => r.id) : [key];
  const { data, error } = await supabaseClient.from("claims").select("*").in("id", ids).eq("status", "draft");
  if (error) throw error;
  return (data || []).sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
}

window.editDraft = async function (key) {
  const hasWork = items.some((it) => !isBlank(it)) && (!editing || editing.key !== key);
  if (hasWork && !(await eaConfirm("ข้อมูลที่กรอกค้างในฟอร์มตอนนี้จะหายไป เปิดร่างนี้แทนเลยไหม?\n\n(ถ้าต้องการเก็บไว้ ให้กด “ยกเลิก” แล้วบันทึกร่างก่อน)", { type: "warning", okText: "เปิด" }))) return;
  const btn = eaBusy.pressed();
  eaBusy.on(btn);
  try {
    const rows = await fetchDraftRows(key);
    if (!rows.length) { showToast("ไม่พบร่างนี้แล้ว", "warning"); await loadDrafts(); return; }
    items.forEach(revokeFiles);
    removedRowIds = [];
    const first = rows[0];
    document.getElementById("claimDate").value = first.claim_date || todayStr();
    setCustomerValue(first.customer || "");
    items = rows.map((r) => ({
      uid: uid(), rowId: r.id,
      product: r.product || "", qty: r.qty || "",
      buyDate: r.buy_date || "", mfgDate: r.mfg_date || "",
      types: Array.isArray(r.claim_types) ? r.claim_types : [],
      detail: r.detail || "", files: [], savedMedia: r.media_urls || [],
    }));
    editing = { key, groupId: first.claim_group_id || null, customer: first.customer };
    const firstBad = items.find((it) => itemMissing(it).length);
    openUid = firstBad ? firstBad.uid : null;
    renderItems();
    showEditBanner(first.customer);
    document.getElementById("claimForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
    showToast("เปิดร่างขึ้นฟอร์มแล้ว — แก้ไขแล้วกดบันทึกร่าง หรือส่งเคลม", "info");
  } catch (err) {
    console.error("❌ Error editing draft:", err);
    showToast("เปิดร่างไม่สำเร็จ: " + err.message, "error");
  } finally {
    eaBusy.off(btn);
  }
};

window.deleteDraft = async function (key) {
  const rows = (window._claimDrafts || []).filter((r) => draftKeyOf(r) === key);
  const n = rows.length || 1;
  if (!(await eaConfirm(`ลบร่างเคลม${rows[0]?.customer ? ` ของ ${rows[0].customer}` : ""} (${n} รายการ)?\n\nลบแล้วกู้คืนไม่ได้`, { type: "danger", okText: "ลบ" }))) return;
  const btn = eaBusy.pressed();
  eaBusy.on(btn);
  try {
    const ids = rows.length ? rows.map((r) => r.id) : [key];
    const { error } = await supabaseClient.from("claims").delete().in("id", ids).eq("status", "draft");
    if (error) throw error;
    showToast("ลบร่างแล้ว");
    if (editing?.key === key) clearForm();
    await loadDrafts();
  } catch (err) {
    console.error("❌ Error deleting draft:", err);
    showToast("ลบไม่สำเร็จ: " + err.message, "error");
  } finally {
    eaBusy.off(btn);
  }
};

async function submitDraftGroup(key) {
  const btn = document.querySelector(`button[data-submit="${CSS.escape(key)}"]`);
  let rows;
  try { rows = await eaBusy.run(btn, "", () => fetchDraftRows(key)); } catch (err) { showToast("โหลดร่างไม่สำเร็จ: " + err.message, "error"); return; }
  if (!rows.length) { showToast("ไม่พบร่างนี้แล้ว", "warning"); await loadDrafts(); return; }
  const bad = rows.filter((r) => !(r.claim_types || []).length || !(r.media_urls || []).length
    || ((r.claim_types || []).includes("อื่นๆ") && !String(r.detail || "").trim()));
  if (bad.length) {
    if (await eaConfirm(`ร่างนี้ยังมี ${bad.length} รายการที่ข้อมูลไม่ครบ (ปัญหาที่พบ / รูปหลักฐาน)\n\nเปิดร่างขึ้นฟอร์มเพื่อเพิ่มข้อมูลเลยไหม?`, { type: "warning", okText: "เปิด" })) window.editDraft(key);
    return;
  }
  if (!(await eaConfirm(`ยืนยันส่งเคลม ${rows.length} รายการ ของ ${rows[0].customer || "-"}?\n\nส่งแล้วจะแก้ไขไม่ได้`, { okText: "ส่งเคลม" }))) return;
  setButtonLoading(btn, true, "กำลังส่ง...");
  try {
    const { error } = await supabaseClient.from("claims")
      .update({ status: "submitted", qc_status: "pending", picked_at: null, updated_at: new Date().toISOString() })
      .in("id", rows.map((r) => r.id)).eq("status", "draft");
    if (error) throw error;
    notifyLine(rows, rows[0].customer);
    showToast(`ส่งเคลมสำเร็จ ${rows.length} รายการ 🎉`);
    await loadDrafts();
  } catch (err) {
    console.error("❌ Error submitting draft:", err);
    showToast("ส่งเคลมไม่สำเร็จ: " + err.message, "error");
  } finally {
    setButtonLoading(btn, false);
  }
}

// =====================================================
// ล้างฟอร์ม / แถบแก้ไขร่าง
// =====================================================
function clearForm() {
  items.forEach(revokeFiles);
  items = [newItem()];
  openUid = items[0].uid;
  editing = null;
  removedRowIds = [];
  document.getElementById("claimDate").value = todayStr();
  const sel = document.getElementById("customer");
  if (sel) sel.value = "";
  hideEditBanner();
  renderItems();
}

// ดึงจอลงเพื่อรีเฟรช: มีข้อมูลที่ยังไม่ได้บันทึก → ถามก่อน (js/core/pull-refresh.js)
window.eaUnsaved = () => items.some((it) => !isBlank(it)) || !!document.getElementById("customer")?.value;
window.confirmClearClaim = async function () {
  const hasData = items.some((it) => !isBlank(it)) || document.getElementById("customer").value;
  if (hasData && !(await eaConfirm("ล้างข้อมูลที่กรอกไว้ในฟอร์มทั้งหมด?" + (editing ? "\n\n(ร่างที่บันทึกไว้ยังอยู่)" : ""), { type: "danger", okText: "ล้าง" }))) return;
  clearForm();
};

function showEditBanner(customer) {
  const banner = document.getElementById("cfEditBanner");
  document.getElementById("cfEditName").textContent = customer || "";
  if (banner) banner.hidden = false;
  const lbl = document.getElementById("cfDraftLabel");
  if (lbl) lbl.textContent = "บันทึกการแก้ไข";
  document.querySelectorAll(".cv-draft").forEach((el) => el.classList.toggle("is-editing", el.dataset.key === editing?.key));
}

function hideEditBanner() {
  const banner = document.getElementById("cfEditBanner");
  if (banner) banner.hidden = true;
  const lbl = document.getElementById("cfDraftLabel");
  if (lbl) lbl.textContent = "บันทึกร่าง";
  document.querySelectorAll(".cv-draft.is-editing").forEach((el) => el.classList.remove("is-editing"));
}

window.cancelDraftEdit = function () {
  clearForm();
  showToast("ยกเลิกการแก้ไข — ร่างเดิมยังอยู่", "info");
};

async function logout() {
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    showToast("ออกจากระบบแล้ว", "info");
    setTimeout(() => { window.location.href = "/pages/auth/login.html"; }, 500);
  } catch (err) {
    console.error("❌ Logout error:", err);
    showToast("ออกจากระบบไม่สำเร็จ", "error");
  }
}
