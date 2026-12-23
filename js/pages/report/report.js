// =====================================================
// report.js  v7.0 (ธ.ค. 2569) — หน้าเขียนรายงานเยี่ยมร้านแบบใหม่
// - วันที่ / ผลการเยี่ยม เป็นปุ่มแตะ
// - เลือกจังหวัด (จำไว้ให้) → เลือกร้าน (บอกร้านที่ทำแล้ววันนี้ กันกรอกซ้ำ)
// - แตะหมวด → แตะสินค้า, เลือกขนาด/สีในแถวสินค้า, ใช้สินค้าชุดเดิมจากครั้งก่อน
// - ข้อความสำเร็จรูปสำหรับหมายเหตุ
// Draft  → localStorage  (ไม่ขึ้น Supabase) · key เดิม ร่างเก่ายังอยู่
// Submit → Supabase ตาราง reports (status = 'submitted') เหมือนเดิม
// v7.1 — "อื่นๆ (ระบุเอง)" ในช่องตัวเลือก + "สินค้าอื่น (ระบุเอง)"
//        ค่าที่พิมพ์เองส่งรายงานได้ทันที และส่งไปให้แอดมินตรวจที่ตาราง sales_suggestions
// =====================================================

const DRAFT_KEY = "ea_report_drafts";
const COMMENT_READ_KEY = "ea_comment_reads"; // เก็บ { reportId: last_read_at }

let submittedReports = [];
let shopsMap = {};
let productsMap = {};
let categoriesCache = [];
let currentViewReportId = null;
let currentReplyReportId = null;
let currentReplyToText = "";
let currentReplyName = "";
let isSubmittingReply = false;

// รายการสินค้าที่เลือกแล้ว (in-memory)
let selectedProducts = [];
let editingDraftId = null; // ร่างที่กำลังแก้ไข (ยังไม่ลบออกจากเครื่องจนกว่าจะบันทึก)
let sentPeriod = "week"; // ตัวกรองรายการที่ส่งแล้ว: week | month | all
let sentLimit = 10;

// Unread comment counts per report
let unreadCommentCountsMap = {};

// ---------- เพิ่มใน v7 ----------
const LAST_PROVINCE_KEY = "ea_report_last_province";
let provinceShops = []; // ร้านในจังหวัดที่เลือก [{id, shop_code, shop_name}]
let productsByCat = {}; // categoryId → [{id, name}]
let productCat = {}; // productId → categoryId
let attrsCache = {}; // productId → [{id, name, input_type, is_required, options[]}]
let activeCatId = null;

// ---------- ระบุเอง (v7.1) ----------
// ตัวเลือกที่ไม่มีในรายการ → เก็บค่าที่พิมพ์ลง attributes ตามปกติ
// สินค้าที่ไม่มีในระบบ → แถว reports.product_id = null + attributes._other_product / _other_category / _other_detail
//   ในหน้านี้ใช้รหัสชั่วคราว "other:<ชื่อ>" แทน product_id (แปลงเป็น null ตอนส่ง)
const OTHER_OPTION = "__other__";
const OTHER_PREFIX = "other:";
let typingAttr = {}; // `${uid}|${attrId}` → true (กำลังพิมพ์ค่าเอง)
let otherProductOpen = false; // เปิดช่องพิมพ์ชื่อสินค้าอื่น
function normKey(v) {
  return String(v || "").toLowerCase().replace(/\s+/g, "");
}
function isOtherProduct(id) {
  return String(id || "").startsWith(OTHER_PREFIX);
}
// จำชื่อ/หมวดของสินค้าที่พิมพ์เอง แล้วคืนรหัสชั่วคราว
function adoptOtherProduct(attributes) {
  const name = String(attributes?._other_product || "").trim();
  if (!name) return null;
  const id = OTHER_PREFIX + normKey(name);
  productsMap[id] = name;
  if (attributes._other_category) productCat[id] = attributes._other_category;
  attrsCache[id] = [];
  return id;
}
// แถว reports ที่เป็นสินค้าพิมพ์เอง → ให้มี product_id ชั่วคราว (ใช้ร่วมกับโค้ดเดิมได้)
function adoptReportRow(r) {
  if (r && !r.product_id && r.attributes?._other_product) r.product_id = adoptOtherProduct(r.attributes);
  return r;
}
// คีย์ระบบใน attributes (ขึ้นต้นด้วย _) ไม่ใช่รหัสคุณสมบัติ
function attrIdKeys(attrs) {
  return Object.keys(attrs || {}).filter((k) => !k.startsWith("_"));
}

const CATEGORY_ICON_MAP = {
  "ถุงอเนกประสงค์": { icon: "shopping_bag", color: "#f59e0b" },
  "ถุง": { icon: "shopping_bag", color: "#f59e0b" },
  "ถุงขยะ": { icon: "delete", color: "#6b7280" },
  "ถุงเพาะชำ": { icon: "potted_plant", color: "#22c55e" },
  "ท่อ PE": { icon: "plumbing", color: "#3b82f6" },
  "ท่อพีอี": { icon: "plumbing", color: "#3b82f6" },
  "ตาข่ายกรองแสง": { icon: "grid_on", color: "#8b5cf6" },
  "พลาสติก PE": { icon: "layers", color: "#0d9488" },
  "พลาสติกโรงเรือน": { icon: "home", color: "#0d9488" },
  "พลาสติกปูบ่อ": { icon: "water", color: "#06b6d4" },
  "พลาสติกคลุมดิน": { icon: "grass", color: "#84cc16" },
  "เทปน้ำพุ่ง": { icon: "water_drop", color: "#0ea5e9" },
  "สินค้า ซื้อมา-ขายไป": { icon: "inventory_2", color: "#ec4899" },
  "อื่นๆ": { icon: "category", color: "#9ca3af" },
};
const DEFAULT_ICON = { icon: "category", color: "#6b7280" };

// ข้อความสำเร็จรูป — แก้/เพิ่มได้ตรงนี้
const NOTE_PHRASES = ["คุยโปรโมชั่น", "ขอใบเสนอราคา", "นัดเข้าพบอีกครั้ง", "สต็อกใกล้หมด", "ทวงหนี้/เก็บเงิน"];
const INTEREST_PHRASES = ["ราคาถูกกว่าคู่แข่ง", "ลูกค้าถามหา", "ขอตัวอย่าง"];

// =====================================================
// COMMENT READ HELPERS (localStorage)
// =====================================================
function getCommentReads() {
  try {
    return JSON.parse(localStorage.getItem(COMMENT_READ_KEY) || "{}");
  } catch (e) {
    return {};
  }
}

function saveCommentReads(reads) {
  localStorage.setItem(COMMENT_READ_KEY, JSON.stringify(reads));
}

function markCommentsAsRead(reportId) {
  const reads = getCommentReads();
  reads[reportId] = new Date().toISOString();
  saveCommentReads(reads);

  // อัปเดต badge ทันที — ลบ badge ออกจาก DOM
  unreadCommentCountsMap[reportId] = 0;
  const btn = document.querySelector(`button[data-report-id="${reportId}"]`);
  if (btn) {
    const badge = btn.querySelector(".comment-notify-badge");
    if (badge) badge.remove();
  }
}

// =====================================================
// LOAD UNREAD COMMENT COUNTS
// =====================================================
async function loadUnreadCommentCounts(reportIds) {
  unreadCommentCountsMap = {};
  if (!reportIds || !reportIds.length) return;

  const reads = getCommentReads();

  try {
    const { data, error } = await supabaseClient
      .from("report_comments")
      .select("report_id, created_at")
      .in("report_id", reportIds);

    if (error) throw error;

    (data || []).forEach((c) => {
      const lastRead = reads[c.report_id];
      // นับเฉพาะ comment ที่มาหลังจากอ่านล่าสุด
      if (!lastRead || new Date(c.created_at) > new Date(lastRead)) {
        unreadCommentCountsMap[c.report_id] =
          (unreadCommentCountsMap[c.report_id] || 0) + 1;
      }
    });
  } catch (e) {
    console.error("loadUnreadCommentCounts", e);
  }
}

// =====================================================
// INIT
// =====================================================
document.addEventListener("DOMContentLoaded", async () => {
  try {
    await protectPage(["admin", "executive", "sales", "manager", "user"]);
  } catch (e) {
    return;
  }

  setupLogout();
  setupEventListeners();
  setupSentFilters();
  renderQuickChips();
  setReportDate(todayStr());
  setStatusVisit("เข้าพบลูกค้า");

  await Promise.all([
    loadUserHeader(),
    loadProvinces(),
    loadPickerCategories(),
    loadSubmittedReports(),
    loadNotifyBadge(),
  ]);
  await renderDraftList();
  renderSelectedProducts();

  // มาจากหน้า "ร้านของฉัน" (?shop=ID) → เลือกจังหวัดและร้านให้อัตโนมัติ
  const shopParam = new URLSearchParams(location.search).get("shop");
  if (shopParam) {
    await preselectShop(shopParam);
  } else {
    await restoreLastProvince();
  }
  refreshFormStatus();

  // เปิดรายงานอัตโนมัติเมื่อมาจากลิงก์ ?id=xxx (เช่น จากหน้าแจ้งเตือน)
  const openId = new URLSearchParams(location.search).get("id");
  if (openId) {
    const target = submittedReports.find((x) => String(x.id) === openId);
    if (target) handleView(target.id);
  }
});

async function loadNotifyBadge() {
  try {
    const {
      data: { session },
    } = await supabaseClient.auth.getSession();
    if (!session) return;
    const { count, error } = await supabaseClient
      .from("notifications")
      .select("*", { count: "exact", head: true })
      .eq("user_id", session.user.id)
      .eq("is_read", false);
    if (error) throw error;
    const b = document.getElementById("notifyBadge");
    if (b && count > 0) {
      b.textContent = count > 99 ? "99+" : count;
      b.hidden = false;
    }
  } catch (e) {
    console.warn("loadNotifyBadge", e?.message);
  }
}


// =====================================================
// HEADER
// =====================================================
async function loadUserHeader() {
  try {
    const {
      data: { session },
    } = await supabaseClient.auth.getSession();
    if (!session) return;
    const { data: p } = await supabaseClient
      .from("profiles")
      .select("display_name,role")
      .eq("id", session.user.id)
      .single();
    const name = p?.display_name || session.user.email;
    const $ = (id) => document.getElementById(id);
    if ($("userName")) $("userName").textContent = name;
    if ($("userRole")) $("userRole").textContent = p?.role || "";
    if ($("userAvatar"))
      $("userAvatar").textContent = name.charAt(0).toUpperCase();
  } catch (e) {
    console.error("loadUserHeader", e);
  }
}

// =====================================================
// LOCALSTORAGE DRAFT HELPERS
// =====================================================
function getDrafts() {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || "[]");
  } catch (e) {
    return [];
  }
}
function saveDraftsToStorage(drafts) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts));
}
function genDraftId() {
  return "draft_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
}

// =====================================================
// RESOLVE SHOP NAMES
// =====================================================
async function resolveShopNames(ids) {
  const missing = [...new Set(ids.filter((id) => id && !shopsMap[id]))];
  if (!missing.length) return;
  try {
    const { data } = await supabaseClient
      .from("shops")
      .select("id,shop_name")
      .in("id", missing);
    data?.forEach((s) => {
      shopsMap[s.id] = s.shop_name;
    });
  } catch (e) {
    console.error("resolveShopNames", e);
  }
}

// =====================================================
// RESOLVE ATTRIBUTE NAMES
// =====================================================
async function resolveAttrNames(attrIds) {
  const missing = [...new Set(attrIds.filter((id) => id))];
  if (!missing.length) return {};
  try {
    const { data } = await supabaseClient
      .from("attributes")
      .select("id,name")
      .in("id", missing);
    return Object.fromEntries((data || []).map((a) => [a.id, a.name]));
  } catch (e) {
    return {};
  }
}

// =====================================================
// FORMAT ATTRIBUTES → "ชื่อ: ค่า, ..."
// =====================================================
async function formatAttrInline(attributes) {
  if (!attributes || !Object.keys(attributes).length) return "";
  const attrMap = await resolveAttrNames(attrIdKeys(attributes));
  return Object.entries(attributes)
    .filter(([k, v]) => v && (!k.startsWith("_") || k === "_other_detail"))
    .map(([k, v]) => `${k === "_other_detail" ? "รายละเอียด" : attrMap[k] || k}: ${v}`)
    .join(", ");
}
// =====================================================
// วันที่ / ผลการเยี่ยม (ปุ่มแตะ)
// =====================================================
function ymd(d) {
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function todayStr() {
  return ymd(new Date());
}
function yesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return ymd(d);
}
function setReportDate(v) {
  const inp = document.getElementById("reportDate");
  if (inp) inp.value = v || todayStr();
  syncDateSeg();
  refreshFormStatus();
}
function syncDateSeg() {
  const v = document.getElementById("reportDate")?.value || "";
  const mode = v === todayStr() ? "today" : v === yesterdayStr() ? "yesterday" : "pick";
  document.querySelectorAll("#dateSeg button").forEach((b) => b.classList.toggle("on", b.dataset.date === mode));
  const lbl = document.getElementById("datePickLabel");
  if (lbl) lbl.textContent = mode === "pick" && v ? formatDateShort(v) : "เลือกวัน";
}
function openDatePicker() {
  const inp = document.getElementById("reportDate");
  if (!inp) return;
  try {
    inp.showPicker();
  } catch (e) {
    inp.style.pointerEvents = "auto";
    inp.focus();
    inp.click();
  }
}
function setStatusVisit(v) {
  const inp = document.getElementById("status");
  if (inp) inp.value = v || "เข้าพบลูกค้า";
  document.querySelectorAll("#statusSeg button").forEach((b) => b.classList.toggle("on", b.dataset.value === inp.value));
}
// ชื่อวันแบบสั้นสำหรับข้อความ เช่น "วันนี้" / "เมื่อวาน" / "16 ธ.ค."
function reportDateWord() {
  const v = document.getElementById("reportDate")?.value || "";
  if (v === todayStr()) return "วันนี้";
  if (v === yesterdayStr()) return "เมื่อวาน";
  return "วันที่ " + formatDateShort(v);
}

// =====================================================
// จังหวัด / ร้านค้า
// =====================================================
async function loadProvinces() {
  try {
    const { data } = await supabaseClient
      .from("shops")
      .select("province")
      .eq("status", "Active")
      .not("province", "is", null);
    const sel = document.getElementById("provinceSelect");
    if (!sel) return;
    const provinces = [...new Set((data || []).map((s) => s.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
    sel.innerHTML = `<option value="">-- เลือกจังหวัด --</option>`;
    provinces.forEach((p) => sel.add(new Option(p, p)));
  } catch (e) {
    console.error("loadProvinces", e);
  }
}

async function restoreLastProvince() {
  const last = localStorage.getItem(LAST_PROVINCE_KEY);
  const sel = document.getElementById("provinceSelect");
  if (!last || !sel || ![...sel.options].some((o) => o.value === last)) return;
  sel.value = last;
  await loadShopsByProvince(last);
}

async function loadShopsByProvince(province) {
  provinceShops = [];
  setShopValue("");
  const btn = document.getElementById("shopBtn");
  if (btn) btn.disabled = true;
  setShopBtnText(province ? "กำลังโหลดร้าน..." : "เลือกจังหวัดก่อน", true);
  if (!province) {
    refreshFormStatus();
    return;
  }
  try {
    const { data } = await supabaseClient
      .from("shops")
      .select("id,shop_code,shop_name")
      .eq("status", "Active")
      .eq("province", province)
      .order("shop_name");
    provinceShops = data || [];
    provinceShops.forEach((s) => (shopsMap[s.id] = s.shop_name));
    if (btn) btn.disabled = false;
    setShopBtnText(provinceShops.length ? "แตะเพื่อเลือกร้าน" : "ไม่มีร้านในจังหวัดนี้", true);
  } catch (e) {
    console.error("loadShopsByProvince", e);
    setShopBtnText("โหลดร้านไม่สำเร็จ — ลองเลือกจังหวัดใหม่", true);
  }
  refreshFormStatus();
}

function setShopBtnText(text, placeholder) {
  const el = document.getElementById("shopBtnText");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("is-ph", !!placeholder);
}

function setShopValue(id) {
  const inp = document.getElementById("shopSelect");
  if (inp) inp.value = id ? String(id) : "";
  if (id) {
    setShopBtnText(shopsMap[id] || String(id), false);
    showFieldError(false);
  } else if (provinceShops.length) {
    setShopBtnText("แตะเพื่อเลือกร้าน", true);
  }
}

function selectShop(id) {
  setShopValue(id);
  closeShopDropdown();
  refreshFormStatus();
}

function openShopDropdown() {
  const dd = document.getElementById("shopDd");
  const btn = document.getElementById("shopBtn");
  if (!dd || !btn || btn.disabled) return;
  dd.hidden = false;
  btn.classList.add("is-open");
  btn.setAttribute("aria-expanded", "true");
  const s = document.getElementById("shopSearch");
  if (s) s.value = "";
  renderShopList();
  // เลื่อนรายการไปที่ร้านที่ยังไม่ได้ทำร้านแรก
  const firstTodo = dd.querySelector(".vr-dd-i.is-on, .vr-dd-i:not(.is-done)");
  if (firstTodo) firstTodo.scrollIntoView({ block: "nearest" });
}
function closeShopDropdown() {
  const dd = document.getElementById("shopDd");
  const btn = document.getElementById("shopBtn");
  if (dd) dd.hidden = true;
  if (btn) {
    btn.classList.remove("is-open");
    btn.setAttribute("aria-expanded", "false");
  }
}

// สถานะของร้านในวันที่เลือก: done (บันทึก/ส่งแล้ว), lastVisit
function shopDayStatus(shopId) {
  const date = document.getElementById("reportDate")?.value || "";
  const sid = String(shopId);
  const inDraft = getDrafts().some((d) => String(d.shop_id) === sid && d.report_date === date && d.id !== editingDraftId);
  const inSent = submittedReports.some((r) => String(r.shop_id) === sid && r.report_date === date);
  let last = null;
  submittedReports.forEach((r) => {
    if (String(r.shop_id) === sid && r.report_date && (!last || r.report_date > last)) last = r.report_date;
  });
  return { done: inDraft || inSent, inDraft, inSent, last };
}

function renderShopList() {
  const list = document.getElementById("shopList");
  if (!list) return;
  const q = (document.getElementById("shopSearch")?.value || "").trim().toLowerCase();
  const cur = document.getElementById("shopSelect")?.value || "";
  const shops = provinceShops.filter(
    (s) => !q || (s.shop_name || "").toLowerCase().includes(q) || (s.shop_code || "").toLowerCase().includes(q),
  );
  if (!shops.length) {
    list.innerHTML = `<div class="vr-dd-empty">${q ? "ไม่พบร้านที่ค้นหา" : "ไม่มีร้านในจังหวัดนี้"}</div>`;
    return;
  }
  list.innerHTML = shops
    .map((s) => {
      const st = shopDayStatus(s.id);
      const isOn = String(s.id) === cur;
      const cls = isOn ? "is-on" : st.done ? "is-done" : "";
      const icon = isOn ? "radio_button_checked" : st.done ? "check_circle" : "radio_button_unchecked";
      const tag = isOn
        ? "กำลังกรอก"
        : st.inSent
          ? `ส่งแล้ว${reportDateWord()}`
          : st.inDraft
            ? `บันทึกแล้ว${reportDateWord()}`
            : st.last
              ? `เยี่ยมล่าสุด ${formatDateShort(st.last)}`
              : "";
      return `<button type="button" class="vr-dd-i ${cls}" role="option" data-shop-id="${escapeHtml(String(s.id))}">
        <span class="material-symbols-outlined">${icon}</span>
        <b>${escapeHtml(s.shop_name)}${s.shop_code ? `<small>${escapeHtml(s.shop_code)}</small>` : ""}</b>
        ${tag ? `<em>${escapeHtml(tag)}</em>` : ""}
      </button>`;
    })
    .join("");
  layoutCategoryTiles();
}

function renderShopProgress() {
  const el = document.getElementById("shopProgress");
  if (!el) return;
  if (!provinceShops.length) {
    el.hidden = true;
    return;
  }
  const done = provinceShops.filter((s) => shopDayStatus(s.id).done).length;
  el.textContent = `ทำแล้ว${reportDateWord()} ${done} จาก ${provinceShops.length} ร้าน`;
  el.hidden = false;
}

function renderShopInfo() {
  const box = document.getElementById("shopInfo");
  if (!box) return;
  const id = document.getElementById("shopSelect")?.value;
  if (!id) {
    box.hidden = true;
    box.className = "vr-shopinfo";
    return;
  }
  const st = shopDayStatus(id);
  box.hidden = false;
  if (st.done) {
    const draft = getDrafts().find((d) => String(d.shop_id) === String(id) && d.report_date === document.getElementById("reportDate").value && d.id !== editingDraftId);
    box.className = "vr-shopinfo is-warn";
    box.innerHTML = `<span class="material-symbols-outlined">warning</span>
      <span>ร้านนี้${st.inSent ? "ส่งรายงาน" : "บันทึกร่าง"}${reportDateWord()}ไปแล้ว ระวังกรอกซ้ำ</span>
      ${draft ? `<button type="button" class="vr-link" onclick="editDraftToForm('${draft.id}')">เปิดร่างเดิมแทน</button>` : ""}`;
    return;
  }
  box.className = "vr-shopinfo";
  const lastGroup = lastVisitGroup(id);
  box.innerHTML = lastGroup
    ? `<span class="is-green">เยี่ยมล่าสุด ${escapeHtml(formatDate(lastGroup.report_date))}</span>
       <span>${lastGroup.products.length ? `ครั้งก่อนมีสินค้าเรา ${lastGroup.products.length} รายการ` : "ครั้งก่อนยังไม่มีสินค้าเรา"}</span>`
    : `<span>ยังไม่เคยส่งรายงานร้านนี้</span>`;
}

// รายงานครั้งล่าสุดของร้านนี้ (ของเราเอง) — ใช้กับ "ใช้สินค้าชุดเดิม"
function lastVisitGroup(shopId) {
  const groups = groupSubmittedReports(submittedReports).filter((g) => String(g.shop_id) === String(shopId));
  if (!groups.length) return null;
  groups.sort((a, b) => String(b.report_date || "").localeCompare(String(a.report_date || "")));
  return groups[0];
}

async function preselectShop(shopId) {
  try {
    const { data: shop } = await supabaseClient
      .from("shops")
      .select("id,shop_name,province")
      .eq("id", shopId)
      .single();
    if (!shop?.province) return;
    const provSel = document.getElementById("provinceSelect");
    if (!provSel) return;
    if (![...provSel.options].some((o) => o.value === shop.province)) {
      provSel.add(new Option(shop.province, shop.province));
    }
    provSel.value = shop.province;
    await loadShopsByProvince(shop.province);
    if (provinceShops.some((s) => String(s.id) === String(shop.id))) {
      selectShop(shop.id);
      showToast(`เลือกร้าน “${shop.shop_name}” ให้แล้ว`);
    }
  } catch (e) {
    console.warn("preselectShop", e);
  }
}

// =====================================================
// สินค้า — หมวด / ชิปสินค้า / คุณสมบัติ
// =====================================================
async function loadPickerCategories() {
  try {
    const { data } = await supabaseClient.from("categories").select("id,name").order("name");
    categoriesCache = data || [];
  } catch (e) {
    console.error("loadPickerCategories", e);
  }
  renderCategoryTiles();
}

// ไอคอนหมวด: ชื่อตรงก่อน แล้วค่อยเทียบแบบไม่สนช่องว่าง/วงเล็บ เช่น "ตาข่ายกรองแสง ( สแลน )"
function categoryIcon(name) {
  if (CATEGORY_ICON_MAP[name]) return CATEGORY_ICON_MAP[name];
  const norm = (t) => String(t || "").replace(/[\s()]/g, "");
  const n = norm(name);
  const key = Object.keys(CATEGORY_ICON_MAP)
    .sort((a, b) => norm(b).length - norm(a).length)
    .find((k) => n.startsWith(norm(k)));
  return key ? CATEGORY_ICON_MAP[key] : DEFAULT_ICON;
}

// จำนวนคอลัมน์ของปุ่มหมวด: แถวเดียวถ้าพอ ไม่พอก็แบ่งแถวให้เท่า ๆ กัน (ไม่ให้เหลือปุ่มเดียวโดด ๆ)
function layoutCategoryTiles() {
  const box = document.getElementById("catTiles");
  const n = box?.querySelectorAll(".vr-cat").length || 0;
  if (!box || !n || !box.clientWidth) return;
  const minW = 74;
  const fit = Math.max(1, Math.floor((box.clientWidth + 8) / (minW + 8)));
  const rows = Math.ceil(n / Math.min(n, fit));
  box.style.setProperty("--cat-cols", Math.ceil(n / rows));
}
window.addEventListener("resize", () => layoutCategoryTiles());

function renderCategoryTiles() {
  const box = document.getElementById("catTiles");
  if (!box) return;
  if (!categoriesCache.length) {
    box.innerHTML = `<div class="vr-empty">ไม่พบหมวดสินค้า</div>`;
    return;
  }
  const countByCat = {};
  selectedProducts.forEach((p) => {
    const c = productCat[p.product_id];
    if (c) countByCat[c] = (countByCat[c] || 0) + 1;
  });
  box.innerHTML = categoriesCache
    .map((c) => {
      const { icon, color } = categoryIcon(c.name);
      const n = countByCat[c.id] || 0;
      return `<button type="button" class="vr-cat${String(activeCatId) === String(c.id) ? " on" : ""}" data-cat-id="${escapeHtml(String(c.id))}">
        <span class="material-symbols-outlined" style="color:${color}">${icon}</span>${escapeHtml(c.name)}${n ? `<i>${n}</i>` : ""}
      </button>`;
    })
    .join("");
}

async function openCategory(catId) {
  if (String(activeCatId) !== String(catId)) otherProductOpen = false;
  activeCatId = catId;
  renderCategoryTiles();
  const box = document.getElementById("prodChips");
  if (!box) return;
  box.hidden = false;
  if (!productsByCat[catId]) {
    box._html = null;
    box.innerHTML = `<div class="vr-prods-h">กำลังโหลดสินค้า...</div>`;
    try {
      const { data } = await supabaseClient
        .from("products")
        .select("id,name,category_id")
        .eq("category_id", catId)
        .order("name");
      productsByCat[catId] = data || [];
      productsByCat[catId].forEach((p) => {
        productsMap[p.id] = p.name;
        productCat[p.id] = p.category_id;
      });
    } catch (e) {
      console.error("openCategory", e);
      box._html = null;
      box.innerHTML = `<div class="vr-prods-h">โหลดสินค้าไม่สำเร็จ — แตะหมวดอีกครั้ง</div>`;
      return;
    }
  }
  if (String(activeCatId) === String(catId)) renderProductChips();
}

function renderProductChips() {
  const box = document.getElementById("prodChips");
  if (!box || !activeCatId) return;
  const cat = categoriesCache.find((c) => String(c.id) === String(activeCatId));
  const prods = productsByCat[activeCatId] || [];
  const picked = new Set(selectedProducts.map((p) => String(p.product_id)));
  const html =
    `<div class="vr-prods-h">${escapeHtml(cat?.name || "")} — แตะสินค้าเพื่อเพิ่ม (แตะซ้ำเพื่อเอาออก)</div>` +
    (prods.length
      ? prods
          .map(
            (p) =>
              `<button type="button" class="vr-pchip${picked.has(String(p.id)) ? " on" : ""}" data-product-id="${escapeHtml(String(p.id))}">${escapeHtml(p.name)}</button>`,
          )
          .join("")
      : `<div class="vr-prods-h">หมวดนี้ยังไม่มีสินค้า</div>`) +
    (otherProductOpen
      ? `<div class="vr-other-new">
          <span class="material-symbols-outlined">add_box</span>
          <input type="text" id="otherProductInput" maxlength="120" placeholder="พิมพ์ชื่อสินค้า เช่น ท่อ PE 32 มม." autocomplete="off" enterkeyhint="done" />
          <button type="button" class="vr-btn is-outline is-sm" data-other-act="cancel">ยกเลิก</button>
          <button type="button" class="vr-btn is-primary is-sm" data-other-act="add"><span class="material-symbols-outlined">add</span>เพิ่ม</button>
        </div>`
      : `<button type="button" class="vr-pchip is-other" data-other-act="open"><span class="material-symbols-outlined">add</span>สินค้าอื่น (ระบุเอง)</button>`);
  // ไม่เปลี่ยน → ไม่วาดใหม่ (กันปุ่มหายระหว่างแตะ และไม่ล้างชื่อที่กำลังพิมพ์)
  if (box._html === html && box.innerHTML) return;
  box._html = html;
  box.innerHTML = html;
}

// ---------- สินค้าอื่น (ระบุเอง) ----------
function openOtherProduct() {
  otherProductOpen = true;
  renderProductChips();
  const inp = document.getElementById("otherProductInput");
  inp?.focus();
}
function closeOtherProduct() {
  otherProductOpen = false;
  renderProductChips();
}
function addOtherProduct() {
  const inp = document.getElementById("otherProductInput");
  const name = (inp?.value || "").trim().replace(/\s+/g, " ");
  if (!name) {
    inp?.focus();
    showToast("พิมพ์ชื่อสินค้าก่อน");
    return;
  }
  // ชื่อตรงกับสินค้าที่มีอยู่ในหมวดนี้ → เลือกตัวนั้นแทน
  const exist = (productsByCat[activeCatId] || []).find((p) => normKey(p.name) === normKey(name));
  if (exist) {
    if (!selectedProducts.some((p) => String(p.product_id) === String(exist.id))) toggleProduct(exist.id);
    closeOtherProduct();
    showToast(`มี “${exist.name}” ในรายการอยู่แล้ว — เลือกให้แล้ว`);
    return;
  }
  const attrs = { _other_product: name, ...(activeCatId ? { _other_category: String(activeCatId) } : {}) };
  const id = adoptOtherProduct(attrs);
  if (selectedProducts.some((p) => p.product_id === id)) {
    closeOtherProduct();
    showToast(`“${name}” อยู่ในรายการแล้ว`);
    return;
  }
  selectedProducts.push(newPicked(id, attrs));
  otherProductOpen = false;
  document.querySelector(".vr-sec-products")?.classList.remove("has-error");
  renderSelectedProducts().then(() => {
    document.querySelector(`.vr-ai[data-uid="${selectedProducts[selectedProducts.length - 1]._uid}"] input`)?.focus();
  });
}

// โหลดชื่อ + หมวดของสินค้าที่ยังไม่รู้จัก (เช่น จากร่างหรือรายงานครั้งก่อน)
async function ensureProducts(ids) {
  const missing = [...new Set(ids.filter((id) => id && !isOtherProduct(id) && (!productsMap[id] || !productCat[id])))];
  if (!missing.length) return;
  try {
    const { data } = await supabaseClient.from("products").select("id,name,category_id").in("id", missing);
    data?.forEach((p) => {
      productsMap[p.id] = p.name;
      productCat[p.id] = p.category_id;
    });
  } catch (e) {
    console.error("ensureProducts", e);
  }
}

// คุณสมบัติของสินค้า (ความยาว สี % ฯลฯ) — โหลดครั้งเดียวแล้วจำไว้
async function loadAttrs(productId) {
  if (attrsCache[productId]) return attrsCache[productId];
  if (isOtherProduct(productId)) return (attrsCache[productId] = []);
  try {
    const { data: attrs } = await supabaseClient
      .from("attributes")
      .select("*")
      .eq("product_id", productId)
      .order("order_no", { ascending: true });
    const list = attrs || [];
    const selIds = list.filter((a) => a.input_type === "select").map((a) => a.id);
    let opts = [];
    if (selIds.length) {
      const { data } = await supabaseClient
        .from("attribute_options")
        .select("attribute_id,value")
        .in("attribute_id", selIds)
        .order("value");
      opts = data || [];
    }
    attrsCache[productId] = list.map((a) => ({
      ...a,
      options: opts.filter((o) => String(o.attribute_id) === String(a.id)).map((o) => o.value),
    }));
  } catch (e) {
    console.error("loadAttrs", e);
    return [];
  }
  return attrsCache[productId];
}

function newPicked(productId, attributes) {
  if (isOtherProduct(productId) || (!productId && attributes?._other_product)) productId = adoptOtherProduct(attributes) || productId;
  return {
    _uid: Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    product_id: productId,
    product_name: productsMap[productId] || productId,
    attributes: { ...(attributes || {}) },
  };
}

function toggleProduct(productId) {
  const same = selectedProducts.filter((p) => String(p.product_id) === String(productId));
  if (same.length) {
    if (same.length > 1 && !confirm(`เอา “${productsMap[productId] || ""}” ออกทั้ง ${same.length} แบบ?`)) return;
    selectedProducts = selectedProducts.filter((p) => String(p.product_id) !== String(productId));
  } else {
    selectedProducts.push(newPicked(productId));
  }
  document.querySelector(".vr-sec-products")?.classList.remove("has-error");
  renderSelectedProducts();
}

function duplicateSelectedProduct(uid) {
  const idx = selectedProducts.findIndex((p) => p._uid === uid);
  if (idx < 0) return;
  selectedProducts.splice(idx + 1, 0, newPicked(selectedProducts[idx].product_id));
  renderSelectedProducts();
  showToast("เพิ่มอีกแบบแล้ว — เลือกขนาด/สีของแบบใหม่");
}

function removeSelectedProduct(uid) {
  selectedProducts = selectedProducts.filter((p) => p._uid !== uid);
  renderSelectedProducts();
}

function setPickedAttr(uid, attrId, value) {
  const item = selectedProducts.find((p) => p._uid === uid);
  if (!item) return;
  if (value === OTHER_OPTION) {
    // เลือก "อื่นๆ (ระบุเอง)" → เปลี่ยนเป็นช่องพิมพ์ (ใส่ค่าที่พิมพ์ไว้ก่อนหน้าให้แก้ต่อ)
    const attr = (attrsCache[item.product_id] || []).find((a) => String(a.id) === String(attrId));
    const cur = item.attributes[attrId];
    if (!(cur && attr && !attr.options.includes(cur))) delete item.attributes[attrId];
    typingAttr[`${uid}|${attrId}`] = true;
    renderSelectedProducts().then(() => {
      const inp = document.querySelector(`.vr-attr[data-uid="${uid}"][data-attr-id="${attrId}"] input`);
      if (inp) {
        inp.focus();
        inp.select();
      }
    });
    return;
  }
  if (value) item.attributes[attrId] = value;
  else delete item.attributes[attrId];
  const wrap = document.querySelector(`.vr-attr[data-uid="${uid}"][data-attr-id="${attrId}"]`);
  const attr = (attrsCache[item.product_id] || []).find((a) => String(a.id) === String(attrId));
  if (wrap && attr) wrap.classList.toggle("need", !!attr.is_required && !value);
  refreshFormStatus();
}

// สินค้าที่ยังเลือกคุณสมบัติบังคับไม่ครบ → [{item, attr}]
function missingRequiredAttrs() {
  const out = [];
  selectedProducts.forEach((item) => {
    (attrsCache[item.product_id] || []).forEach((a) => {
      if (a.is_required && !item.attributes[a.id]) out.push({ item, attr: a });
    });
  });
  return out;
}

let renderSelectedSeq = 0;
async function renderSelectedProducts() {
  const container = document.getElementById("selectedProductList");
  const countEl = document.getElementById("selectedProductCount");
  if (!container) return;
  const seq = ++renderSelectedSeq;
  if (countEl) countEl.textContent = selectedProducts.length;
  renderCategoryTiles();
  renderProductChips();

  if (!selectedProducts.length) {
    const noProd = document.getElementById("noProductFlag")?.checked;
    container.innerHTML = noProd
      ? ""
      : `<div class="vr-empty">ยังไม่มีสินค้า — แตะหมวดด้านบน แล้วแตะชื่อสินค้าที่ร้านขาย</div>`;
    refreshFormStatus();
    return;
  }

  await Promise.all([...new Set(selectedProducts.map((p) => p.product_id))].map(loadAttrs));
  if (seq !== renderSelectedSeq) return; // มีการวาดใหม่ระหว่างรอ

  const hasSelect = selectedProducts.some((p) => (attrsCache[p.product_id] || []).some((a) => a.input_type === "select"));
  container.innerHTML = (hasSelect
    ? `<div class="vr-other-hint"><span class="material-symbols-outlined">info</span>ไม่มีขนาด/สีที่ต้องการ เลือก “อื่นๆ (ระบุเอง)” แล้วพิมพ์ได้เลย ส่งรายงานได้ทันที แอดมินจะตรวจแล้วเพิ่มให้ทุกคนเลือกได้ครั้งหน้า</div>`
    : "") + selectedProducts
    .map((item) => {
      const attrs = attrsCache[item.product_id] || [];
      const fields = attrs
        .map((a) => {
          const val = item.attributes[a.id] || "";
          const need = a.is_required && !val;
          let control;
          let extraCls = "";
          if (a.input_type === "select" && typingAttr[`${item._uid}|${a.id}`]) {
            // กำลังพิมพ์ค่าเอง
            extraCls = " is-typed";
            control = `<input type="text" data-uid="${item._uid}" data-attr-id="${escapeHtml(String(a.id))}" data-typed="1" value="${escapeHtml(val)}"
              placeholder="พิมพ์${escapeHtml(a.name)}" maxlength="60" enterkeyhint="done" autocomplete="off" />
              <button type="button" class="vr-attr-x" data-attr-back="1" title="กลับไปเลือกจากรายการ" aria-label="กลับไปเลือกจากรายการ"><span class="material-symbols-outlined">close</span></button>`;
          } else if (a.input_type === "select") {
            const options = [...a.options];
            const custom = val && !options.includes(val);
            if (custom) options.unshift(val);
            control = `<select data-uid="${item._uid}" data-attr-id="${escapeHtml(String(a.id))}">
              <option value="">เลือก</option>
              ${options.map((o) => `<option value="${escapeHtml(o)}"${o === val ? " selected" : ""}>${escapeHtml(o)}</option>`).join("")}
              <option value="${OTHER_OPTION}">อื่นๆ (ระบุเอง)…</option>
            </select>${custom ? `<span class="vr-new-tag"><span class="material-symbols-outlined">edit</span>ระบุเอง</span>` : ""}`;
            if (custom) extraCls = " has-tag";
          } else {
            control = `<input type="${a.input_type === "number" ? "number" : "text"}" inputmode="${a.input_type === "number" ? "decimal" : "text"}"
              data-uid="${item._uid}" data-attr-id="${escapeHtml(String(a.id))}" value="${escapeHtml(val)}" placeholder="ระบุ" />`;
          }
          return `<label class="vr-attr${need ? " need" : ""}${extraCls}" data-uid="${item._uid}" data-attr-id="${escapeHtml(String(a.id))}">${escapeHtml(a.name)}: ${control}</label>`;
        })
        .join("");
      const other = isOtherProduct(item.product_id);
      const otherField = other
        ? `<label class="vr-attr is-free">รายละเอียด: <input type="text" data-uid="${item._uid}" data-attr-id="_other_detail" value="${escapeHtml(item.attributes._other_detail || "")}" placeholder="ขนาด / สี / ยี่ห้อ (ถ้ามี)" maxlength="120" autocomplete="off" /></label>`
        : "";
      return `<div class="vr-ai selected-product-item${other ? " is-other" : ""}" data-uid="${item._uid}">
        <div class="vr-ai-t">
          <b>${escapeHtml(productsMap[item.product_id] || item.product_name)}</b>
          ${fields || otherField ? `<div class="vr-attrs">${fields}${otherField}</div>` : ""}
        </div>
        ${attrs.length ? `<button type="button" class="vr-ai-btn is-wide" title="เพิ่มสินค้านี้อีกแบบ (ขนาด/สีอื่น)" onclick="duplicateSelectedProduct('${item._uid}')"><span class="material-symbols-outlined">library_add</span><span>อีกแบบ</span></button>` : ""}
        <button type="button" class="vr-ai-btn is-del" title="เอาออก" onclick="removeSelectedProduct('${item._uid}')"><span class="material-symbols-outlined">close</span></button>
      </div>`;
    })
    .join("");
  refreshFormStatus();
}

// ---------- ใช้สินค้าชุดเดิมจากครั้งก่อน ----------
function renderReuseBox() {
  const box = document.getElementById("reuseBox");
  if (!box) return;
  const id = document.getElementById("shopSelect")?.value;
  const g = id ? lastVisitGroup(id) : null;
  if (!g || !g.products.length) {
    box.hidden = true;
    return;
  }
  const names = [...new Set(g.products.map((p) => productsMap[p.product_id] || "—"))];
  const already = g.products.every((p) => selectedProducts.some((s) => String(s.product_id) === String(p.product_id)));
  document.getElementById("reuseText").textContent = `${formatDateShort(g.report_date)} · ${names.join(" · ")}`;
  document.getElementById("reuseBtnLabel").textContent = already ? "ใช้แล้ว" : `ใช้ชุดนี้ (${g.products.length})`;
  document.getElementById("reuseBtn").disabled = already;
  box.hidden = false;
}

async function applyLastProducts() {
  const id = document.getElementById("shopSelect")?.value;
  const g = id ? lastVisitGroup(id) : null;
  if (!g || !g.products.length) return;
  await ensureProducts(g.products.map((p) => p.product_id));
  let added = 0;
  g.products.forEach((p) => {
    const dup = selectedProducts.some(
      (s) => String(s.product_id) === String(p.product_id) && JSON.stringify(s.attributes) === JSON.stringify(p.attributes || {}),
    );
    if (!dup) {
      selectedProducts.push(newPicked(p.product_id, p.attributes));
      added++;
    }
  });
  document.querySelector(".vr-sec-products")?.classList.remove("has-error");
  await renderSelectedProducts();
  showToast(added ? `ใส่สินค้าชุดเดิมให้แล้ว ${added} รายการ — ลบหรือเพิ่มได้ตามจริง` : "สินค้าชุดเดิมอยู่ในรายการแล้ว");
}

// ---------- ข้อความสำเร็จรูป ----------
function renderQuickChips() {
  const map = { note: NOTE_PHRASES, productInterest: INTEREST_PHRASES };
  document.querySelectorAll(".vr-qchips").forEach((box) => {
    const phrases = map[box.dataset.target] || [];
    box.innerHTML = phrases
      .map((p) => `<button type="button" class="vr-qc" data-phrase="${escapeHtml(p)}">${escapeHtml(p)}</button>`)
      .join("");
  });
  syncQuickChips();
}
function syncQuickChips() {
  document.querySelectorAll(".vr-qchips").forEach((box) => {
    const text = document.getElementById(box.dataset.target)?.value || "";
    box.querySelectorAll(".vr-qc").forEach((b) => b.classList.toggle("on", text.includes(b.dataset.phrase)));
  });
}
function toggleQuickPhrase(targetId, phrase) {
  const ta = document.getElementById(targetId);
  if (!ta) return;
  let parts = ta.value
    .split(/\s*,\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (ta.value.includes(phrase)) {
    if (parts.includes(phrase)) parts = parts.filter((p) => p !== phrase);
    else parts = [ta.value.replace(phrase, "").replace(/\s*,\s*,/g, ",").replace(/^[\s,]+|[\s,]+$/g, "")].filter(Boolean);
  } else {
    parts.push(phrase);
  }
  ta.value = parts.join(", ");
  syncQuickChips();
}

// =====================================================
// สถานะฟอร์ม (หัวข้อ ✓ / แถบล่าง / รายการร้าน)
// =====================================================
function formIssue() {
  const d = collectFormData();
  if (!d.report_date) return { text: "เลือกวันที่เข้าเยี่ยม", el: "secShop" };
  if (!d.province) return { text: "เลือกจังหวัด", el: "secShop" };
  if (!d.shop_id) return { text: "เลือกร้านที่เข้าเยี่ยม", el: "secShop" };
  if (!d.products.length && !d.no_product)
    return { text: "แตะสินค้าที่ร้านขาย หรือเปิด “ร้านนี้ยังไม่มีสินค้าของเรา”", el: "secProducts" };
  const miss = missingRequiredAttrs();
  if (miss.length)
    return { text: `${productsMap[miss[0].item.product_id] || "สินค้า"} ยังไม่ได้เลือก${miss[0].attr.name}`, el: "secProducts" };
  return null;
}

function refreshFormStatus() {
  const d = collectFormData();
  const issue = formIssue();
  const set = (id, on) => document.getElementById(id)?.classList.toggle("is-done", !!on);
  set("num1", d.report_date && d.shop_id);
  set("num2", d.no_product || (d.products.length && !missingRequiredAttrs().length));
  set("num3", d.note || d.product_interest);

  const box = document.getElementById("readyBox");
  const text = document.getElementById("readyText");
  const icon = document.getElementById("readyIcon");
  if (box && text && icon) {
    box.classList.toggle("is-ok", !issue);
    icon.textContent = issue ? "rule" : "check_circle";
    text.textContent = issue
      ? issue.text
      : editingDraftId
        ? "พร้อมบันทึกการแก้ไข"
        : "ครบแล้ว — กด “บันทึก + ร้านถัดไป”";
  }

  renderShopProgress();
  renderShopInfo();
  renderReuseBox();
  if (!document.getElementById("shopDd")?.hidden) renderShopList();
  renderSideStats();
  renderCurrentRow();
  const submitAllBtn = document.getElementById("submitAllBtn");
  if (submitAllBtn) submitAllBtn.disabled = getDrafts().length === 0 && !d.shop_id;
}

function scrollToIssue() {
  const issue = formIssue();
  if (!issue) return;
  document.getElementById(issue.el)?.scrollIntoView({ behavior: "smooth", block: "center" });
  showToast(issue.text);
}

// =====================================================
// SAVE DRAFT → localStorage
// =====================================================
function saveDraft(opts = {}) {
  const data = collectFormData();
  if (!data.report_date) {
    showToast("กรุณาเลือกวันที่เข้าเยี่ยม");
    return false;
  }
  if (!data.shop_id) {
    showFieldError(true);
    document.getElementById("secShop")?.scrollIntoView({ behavior: "smooth", block: "center" });
    showToast("กรุณาเลือกร้านค้าก่อนบันทึก");
    return false;
  }
  showFieldError(false);
  if (!data.products.length && !data.no_product) {
    const sec = document.querySelector(".vr-sec-products");
    sec?.classList.add("has-error");
    sec?.scrollIntoView({ behavior: "smooth", block: "center" });
    showToast("แตะสินค้าที่ร้านขายอย่างน้อย 1 รายการ หรือเปิด “ร้านนี้ยังไม่มีสินค้าของเรา”");
    return false;
  }
  const miss = missingRequiredAttrs();
  if (miss.length) {
    const sec = document.querySelector(".vr-sec-products");
    sec?.scrollIntoView({ behavior: "smooth", block: "center" });
    showToast(`${productsMap[miss[0].item.product_id] || "สินค้า"} ยังไม่ได้เลือก${miss[0].attr.name}`);
    return false;
  }
  document.querySelector(".vr-sec-products")?.classList.remove("has-error");

  let drafts = getDrafts();
  const wasEditing = !!editingDraftId && drafts.some((x) => x.id === editingDraftId);
  if (!wasEditing && shopDayStatus(data.shop_id).done) {
    if (!confirm(`“${shopsMap[data.shop_id] || "ร้านนี้"}” มีรายงาน${reportDateWord()}อยู่แล้ว\nยังต้องการบันทึกเพิ่มอีกรายการใช่ไหม?`)) return false;
  }
  if (wasEditing) {
    drafts = drafts.map((x) => (x.id === editingDraftId ? { ...x, ...data, saved_at: new Date().toISOString() } : x));
  } else {
    drafts.push({ ...data, id: genDraftId(), saved_at: new Date().toISOString(), is_draft: true });
  }
  saveDraftsToStorage(drafts);

  const shopName = shopsMap[data.shop_id] || "";
  setEditingDraft(null);
  clearForm();
  renderDraftList();
  if (!opts.silent) {
    showToast(wasEditing ? "บันทึกการแก้ไขแล้ว" : `บันทึก “${truncate(shopName, 24)}” แล้ว — เลือกร้านถัดไปได้เลย`);
    window.scrollTo({ top: 0, behavior: "smooth" });
    // เปิดรายการร้านให้เลือกร้านถัดไปทันที
    if (!wasEditing && provinceShops.length) setTimeout(openShopDropdown, 350);
  }
  return true;
}

function showFieldError(show) {
  const g = document.getElementById("shopGroup");
  const e = document.getElementById("shopError");
  if (g) g.classList.toggle("has-error", !!show);
  if (e) e.hidden = !show;
}

// แสดง/ซ่อนแถบ "กำลังแก้ไขร่าง" และเปลี่ยนชื่อปุ่ม
function setEditingDraft(draft) {
  editingDraftId = draft ? draft.id : null;
  const banner = document.getElementById("editBanner");
  const label = document.getElementById("saveDraftLabel");
  const shopEl = document.getElementById("editBannerShop");
  if (banner) banner.hidden = !draft;
  if (shopEl) shopEl.textContent = draft ? shopsMap[draft.shop_id] || "" : "";
  if (label) label.innerHTML = draft ? "บันทึกการแก้ไข" : `บันทึก<span class="vr-hide-sm"> + ร้านถัดไป</span>`;
  renderDraftList();
}

function cancelEditDraft() {
  setEditingDraft(null);
  clearForm();
  showToast("ยกเลิกการแก้ไข — ร่างเดิมยังอยู่");
}

function confirmClearForm() {
  const d = collectFormData();
  const hasData = d.shop_id || d.note || d.product_interest || d.products.length;
  if (hasData && !confirm("ล้างข้อมูลที่กรอกไว้ในฟอร์ม?")) return;
  setEditingDraft(null);
  clearForm();
}

// =====================================================
// EDIT DRAFT
// =====================================================
async function editDraftToForm(draftId) {
  const d = getDrafts().find((x) => x.id === draftId);
  if (!d) return;
  closeShopDropdown();
  showFieldError(false);
  editingDraftId = d.id; // ตั้งก่อน เพื่อไม่ให้ร้านนี้ถูกนับว่า "ทำแล้ว" จากร่างตัวเอง

  setReportDate(d.report_date || todayStr());
  setStatusVisit(d.status_visit);
  document.getElementById("note").value = d.note || "";
  document.getElementById("productInterest").value = d.product_interest || "";
  syncQuickChips();

  const noProd = document.getElementById("noProductFlag");
  if (noProd) {
    noProd.checked = !!d.no_product;
    applyNoProductUI();
  }

  const provSel = document.getElementById("provinceSelect");
  if (d.province && provSel) {
    if (![...provSel.options].some((o) => o.value === d.province)) provSel.add(new Option(d.province, d.province));
    provSel.value = d.province;
    await loadShopsByProvince(d.province);
  }
  if (d.shop_id) {
    await resolveShopNames([d.shop_id]);
    setShopValue(d.shop_id);
  }

  await ensureProducts((d.products || []).map((p) => p.product_id));
  selectedProducts = (d.products || []).map((p) => newPicked(p.product_id, p.attributes));
  await renderSelectedProducts();
  setEditingDraft(d);
  refreshFormStatus();
  window.scrollTo({ top: 0, behavior: "smooth" });
  showToast("เปิดร่างขึ้นฟอร์มแล้ว — แก้ไขแล้วกด “บันทึกการแก้ไข”");
}

// =====================================================
// DELETE DRAFT
// =====================================================
function deleteDraft(draftId) {
  if (!confirm("ลบร่างนี้? (ลบแล้วกู้คืนไม่ได้)")) return;
  saveDraftsToStorage(getDrafts().filter((x) => x.id !== draftId));
  if (editingDraftId === draftId) {
    setEditingDraft(null);
    clearForm();
  }
  showToast("ลบร่างแล้ว");
  renderDraftList();
}

// =====================================================
// แผงด้านข้าง: ตัวเลข / รอส่ง
// =====================================================
function renderSideStats() {
  const drafts = getDrafts();
  const today = todayStr();
  const todayShops = new Set();
  drafts.forEach((d) => d.report_date === today && d.shop_id && todayShops.add(String(d.shop_id)));
  submittedReports.forEach((r) => r.report_date === today && r.shop_id && todayShops.add(String(r.shop_id)));
  const week = groupSubmittedReports(submittedReports).filter((g) => inSentPeriod(g, "week")).length;
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  set("statToday", todayShops.size);
  set("statPending", drafts.length);
  set("statWeek", week);
}

// แถว "กำลังกรอก" บนสุดของรายการรอส่ง
function renderCurrentRow() {
  const body = document.getElementById("draftBody");
  if (!body) return;
  body.querySelector(".vr-dr.is-cur.is-live")?.remove();
  const d = collectFormData();
  if (editingDraftId || !d.shop_id) return;
  const n = d.no_product ? "ไม่มีสินค้าเรา" : `${d.products.length} สินค้า`;
  body.insertAdjacentHTML(
    "afterbegin",
    `<div class="vr-dr is-cur is-live"><div class="vr-dr-t"><b>${escapeHtml(shopsMap[d.shop_id] || "")}</b><small>กำลังกรอก · ${n} · ยังไม่ได้บันทึก</small></div></div>`,
  );
  body.querySelector(".vr-empty")?.remove();
}

async function renderDraftList() {
  const drafts = getDrafts();
  const counter = document.getElementById("draftCount");
  const list = document.getElementById("draftBody");
  const submitAllBtn = document.getElementById("submitAllBtn");
  const submitAllLabel = document.getElementById("submitAllLabel");

  if (counter) counter.textContent = drafts.length;
  if (submitAllLabel) submitAllLabel.textContent = drafts.length ? `ส่งรายงาน ${drafts.length} ร้าน` : "ส่งรายงาน";
  if (!list) return;

  await resolveShopNames(drafts.map((d) => d.shop_id));
  await ensureProducts(drafts.flatMap((d) => (d.products || []).map((p) => p.product_id)));

  list.innerHTML = drafts.length
    ? drafts
        .map((d) => {
          const shopName = shopsMap[d.shop_id] || "ยังไม่ได้เลือกร้าน";
          const nProd = (d.products || []).length;
          const incomplete = !d.shop_id || (!d.no_product && !nProd);
          const when =
            d.report_date === todayStr()
              ? `วันนี้ ${d.saved_at ? new Date(d.saved_at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) : ""}`
              : formatDateShort(d.report_date);
          const sub = incomplete ? "ข้อมูลไม่ครบ — แตะแก้ไข" : d.no_product ? "ไม่มีสินค้าเรา" : `${nProd} สินค้า`;
          const isEditing = editingDraftId === d.id;
          return `<div class="vr-dr rp-draft${isEditing ? " is-cur" : ""}${incomplete ? " is-incomplete" : ""}" data-id="${d.id}">
            <div class="vr-dr-t"><b>${escapeHtml(shopName)}</b><small>${isEditing ? "กำลังแก้ไข" : `${escapeHtml(when.trim())} · ${escapeHtml(sub)}`}</small></div>
            ${isEditing ? "" : `<button type="button" class="vr-mini" title="แก้ไข" onclick="editDraftToForm('${d.id}')"><span class="material-symbols-outlined">edit</span></button>`}
            <button type="button" class="vr-mini is-del" title="ลบ" onclick="deleteDraft('${d.id}')"><span class="material-symbols-outlined">delete</span></button>
          </div>`;
        })
        .join("")
    : `<div class="vr-empty">ยังไม่มีร่าง — กรอกแล้วกด “บันทึก + ร้านถัดไป”</div>`;
  refreshFormStatus();
}


// =====================================================
// SUBMIT ONE DRAFT
// =====================================================
async function submitOneDraft(draftId) {
  const drafts = getDrafts();
  const d = drafts.find((x) => x.id === draftId);
  if (!d) return;

  if (!d.shop_id) {
    alert("ต้องเลือกร้านค้า");
    return;
  }

  try {
    const {
      data: { session },
    } = await supabaseClient.auth.getSession();
    if (!session) {
      alert("Session หมดอายุ กรุณาล็อกอินใหม่");
      return;
    }

    const now = new Date().toISOString();
    const rows = draftToRows(d, session.user.id, now);

    const { data: inserted, error } = await supabaseClient.from("reports").insert(rows).select("*");
    if (error) throw error;
    await recordSuggestions(inserted || [], session.user.id);

    saveDraftsToStorage(drafts.filter((x) => x.id !== draftId));
    if (editingDraftId === draftId) {
      setEditingDraft(null);
      clearForm();
    }
    showToast("ส่งรายงานสำเร็จ");
    await renderDraftList();
    await loadSubmittedReports();
  } catch (e) {
    console.error("submitOneDraft", e);
    alert("ส่งไม่สำเร็จ: " + e.message);
  }
}
// =====================================================
// ร่าง → แถว reports (1 แถวต่อสินค้า · ไม่มีสินค้า = 1 แถว product_id null)
// =====================================================
function draftToRows(d, saleId, now) {
  const base = {
    report_date: d.report_date,
    shop_id: d.shop_id,
    source: d.source || null,
    status: "submitted",
    status_visit: d.status_visit || null,
    product_interest: d.product_interest || null,
    note: d.note,
    sale_id: saleId,
    submitted_at: now,
    created_at: d.saved_at || now,
  };
  if (!d.products || !d.products.length) return [{ ...base, product_id: null, attributes: {} }];
  return d.products.map((p) => {
    const attrs = { ...(p.attributes || {}) };
    if (attrs._other_detail === "") delete attrs._other_detail;
    return { ...base, product_id: isOtherProduct(p.product_id) ? null : p.product_id, attributes: attrs };
  });
}

// =====================================================
// ค่าที่เซลพิมพ์เอง → ตาราง sales_suggestions (ให้แอดมินตรวจ)
// ส่งไม่สำเร็จ (เช่น ยังไม่ได้สร้างตาราง) → รายงานยังส่งได้ตามปกติ
// =====================================================
async function recordSuggestions(insertedRows, saleId) {
  try {
    const ids = [...new Set(insertedRows.map((r) => r.product_id).filter(Boolean))];
    await Promise.all(ids.map(loadAttrs));
    const out = [];
    insertedRows.forEach((r) => {
      const attrs = r.attributes || {};
      if (!r.product_id && attrs._other_product) {
        out.push({
          kind: "product",
          value: attrs._other_product,
          detail: attrs._other_detail || null,
          category_id: attrs._other_category ? String(attrs._other_category) : null,
          product_id: null,
          attribute_id: null,
          report_id: String(r.id),
          shop_id: r.shop_id != null ? String(r.shop_id) : null,
          suggested_by: saleId,
        });
        return;
      }
      if (!r.product_id) return;
      (attrsCache[r.product_id] || []).forEach((a) => {
        const v = attrs[a.id];
        if (a.input_type === "select" && v && !a.options.includes(v)) {
          out.push({
            kind: "option",
            value: v,
            detail: null,
            category_id: productCat[r.product_id] != null ? String(productCat[r.product_id]) : null,
            product_id: String(r.product_id),
            attribute_id: String(a.id),
            report_id: String(r.id),
            shop_id: r.shop_id != null ? String(r.shop_id) : null,
            suggested_by: saleId,
          });
        }
      });
    });
    if (!out.length) return;
    const { error } = await supabaseClient.from("sales_suggestions").insert(out);
    if (error) console.warn("recordSuggestions", error.message);
  } catch (e) {
    console.warn("recordSuggestions", e);
  }
}

// =====================================================
// SUBMIT ALL DRAFTS
// =====================================================
async function submitAllDrafts() {
  // ร้านที่กรอกอยู่แต่ยังไม่ได้บันทึก → ถามว่าจะบันทึกแล้วส่งรวมกันไหม
  const pending = collectFormData();
  if (pending.shop_id) {
    const name = shopsMap[pending.shop_id] || "ร้านที่กรอกอยู่";
    if (!confirm(`“${name}” ที่กรอกอยู่ยังไม่ได้บันทึก\nกด OK เพื่อบันทึกแล้วส่งรวมกัน หรือ Cancel เพื่อกลับไปกรอกต่อ`)) return;
    if (!saveDraft({ silent: true })) return;
  }
  const drafts = getDrafts();
  if (!drafts.length) {
    alert("ไม่มีร่างที่รอส่ง");
    return;
  }

  // เช็คเฉพาะ shop_id — ส่วน products ไม่จำเป็นถ้าติ๊ก "ร้านนี้ยังไม่มีสินค้า"
  const incomplete = drafts.filter(
    (d) => !d.shop_id || (!d.no_product && !d.products?.length),
  );
  if (incomplete.length) {
    alert(
      `มี ${incomplete.length} ร่างที่ข้อมูลยังไม่ครบ (มีป้าย "ข้อมูลไม่ครบ")\nกด "แก้ไข" แล้วเลือกร้านค้า และเพิ่มสินค้า (หรือเปิด "ร้านนี้ยังไม่มีสินค้าของเรา")`,
    );
    return;
  }
  if (
    !confirm(
      `ยืนยันส่งรายงาน ${drafts.length} รายการ?\nรายงานที่ส่งแล้วจะไม่สามารถแก้ไขได้`,
    )
  )
    return;

  try {
    const {
      data: { session },
    } = await supabaseClient.auth.getSession();
    if (!session) {
      alert("Session หมดอายุ");
      return;
    }

    const now = new Date().toISOString();
    const rows = drafts.flatMap((d) => draftToRows(d, session.user.id, now));

    const { data: inserted, error } = await supabaseClient.from("reports").insert(rows).select("*");
    if (error) throw error;
    await recordSuggestions(inserted || [], session.user.id);

    saveDraftsToStorage([]);
    showToast(`ส่งรายงาน ${rows.length} รายการสำเร็จ!`);
    if (editingDraftId) {
      setEditingDraft(null);
      clearForm();
    }
    await renderDraftList();
    await loadSubmittedReports();
  } catch (e) {
    console.error("submitAllDrafts", e);
    alert("เกิดข้อผิดพลาด: " + e.message);
  }
}

// =====================================================
// LOAD SUBMITTED
// =====================================================
async function loadSubmittedReports() {
  const tbody = document.getElementById("reportBody");
  if (!tbody) return;
  tbody.innerHTML = `<div class="rp-empty">กำลังโหลด...</div>`;
  try {
    const {
      data: { session },
    } = await supabaseClient.auth.getSession();
    if (!session) return;

    const { data, error } = await supabaseClient
      .from("reports")
      .select("*")
      .eq("sale_id", session.user.id)
      .eq("status", "submitted")
      .order("submitted_at", { ascending: false });
    if (error) throw error;

    submittedReports = (data || []).map(adoptReportRow);

    const missingProds = [
      ...new Set(
        submittedReports
          .map((r) => r.product_id)
          .filter((id) => id && !isOtherProduct(id) && !productsMap[id]),
      ),
    ];
    if (missingProds.length) {
      const { data: prods } = await supabaseClient
        .from("products")
        .select("id,name")
        .in("id", missingProds);
      prods?.forEach((p) => {
        productsMap[p.id] = p.name;
      });
    }

    await resolveShopNames(submittedReports.map((r) => r.shop_id));

    // ดึงจำนวน unread comment (เทียบกับ last_read_at ใน localStorage)
    await loadUnreadCommentCounts(submittedReports.map((r) => r.id));

    await renderSubmittedTable();
  } catch (e) {
    console.error("loadSubmittedReports", e);
    tbody.innerHTML = `<div class="rp-empty is-error">โหลดรายงานไม่สำเร็จ — ลองรีเฟรชหน้า</div>`;
  }
}

// =====================================================
// RENDER SUBMITTED TABLE
// =====================================================
function truncate(str, maxLen) {
  if (!str || str === "—") return str || "—";
  return str.length > maxLen ? str.slice(0, maxLen) + "…" : str;
}

function formatDateShort(s) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleDateString("th-TH", {
      day: "numeric",
      month: "short",
    });
  } catch (e) {
    return "—";
  }
}

// =====================================================
// GROUP SUBMITTED REPORTS — รวม shop + date + sale เดียวกัน
// =====================================================
function groupSubmittedReports(reports) {
  const groups = {};

  for (const r of reports) {
    // key = ร้าน + วันที่รายงาน + เซลล์
    const key = `${r.shop_id || "no-shop"}__${r.report_date || "no-date"}__${r.sale_id || "no-sale"}`;

    if (!groups[key]) {
      groups[key] = {
        // ใช้ id ของ row แรกเป็นตัวแทน (สำหรับ handleView)
        id: r.id,
        ids: [r.id], // เก็บ id ทั้งหมดใน group
        shop_id: r.shop_id,
        sale_id: r.sale_id,
        report_date: r.report_date,
        submitted_at: r.submitted_at,
        source: r.source,
        status_visit: r.status_visit,
        product_interest: r.product_interest,
        note: r.note,
        manager_acknowledged: r.manager_acknowledged,
        products: [], // รวมสินค้าทุกตัว
      };
    } else {
      groups[key].ids.push(r.id);
      // ใช้ submitted_at ล่าสุด
      if (
        r.submitted_at &&
        (!groups[key].submitted_at ||
          new Date(r.submitted_at) > new Date(groups[key].submitted_at))
      ) {
        groups[key].submitted_at = r.submitted_at;
      }
      // ถ้ามีตัวไหน ack แล้ว → group นี้ถือว่า ack
      if (r.manager_acknowledged) groups[key].manager_acknowledged = true;
    }

    // เพิ่มสินค้า (ถ้า row นี้มี product_id)
    if (r.product_id) {
      groups[key].products.push({
        row_id: r.id,
        product_id: r.product_id,
        attributes: r.attributes || {},
      });
    }
  }

  // เรียงตาม submitted_at ใหม่สุดก่อน
  return Object.values(groups).sort(
    (a, b) => new Date(b.submitted_at || 0) - new Date(a.submitted_at || 0),
  );
}

// ช่วงเวลา: สัปดาห์นี้ (จันทร์–อาทิตย์) / เดือนนี้ — เทียบจากวันที่เข้าเยี่ยม
function inSentPeriod(g, period) {
  if (period === "all") return true;
  const raw = g.report_date || g.submitted_at;
  if (!raw) return false;
  const d = new Date(String(raw).length <= 10 ? raw + "T00:00:00" : raw);
  const now = new Date();
  if (period === "month") return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const nextMonday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7);
  return d >= monday && d < nextMonday;
}

function showMoreSent() {
  sentLimit += 10;
  renderSubmittedTable();
}

function setupSentFilters() {
  document.querySelectorAll("#sentPeriodChips .vr-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      sentPeriod = btn.dataset.period;
      sentLimit = 10;
      document.querySelectorAll("#sentPeriodChips .vr-chip").forEach((b) => b.classList.toggle("active", b === btn));
      const title = document.getElementById("sentTitle");
      if (title) title.textContent = { week: "ส่งแล้วสัปดาห์นี้", month: "ส่งแล้วเดือนนี้", all: "ส่งแล้วทั้งหมด" }[sentPeriod];
      renderSubmittedTable();
    });
  });
  const search = document.getElementById("sentSearch");
  if (search) {
    let t;
    search.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        sentLimit = 10;
        renderSubmittedTable();
      }, 200);
    });
  }
  document.getElementById("sentFilterBtn")?.addEventListener("click", (e) => {
    const f = document.getElementById("sentFilter");
    if (!f) return;
    f.hidden = !f.hidden;
    e.currentTarget.textContent = f.hidden ? "ดูทั้งหมด / ค้นหา" : "ซ่อนตัวกรอง";
    if (!f.hidden) document.getElementById("sentSearch")?.focus();
  });
}

async function renderSubmittedTable() {
  const list = document.getElementById("reportBody");
  const moreBtn = document.getElementById("sentMoreBtn");
  if (!list) return;

  const grouped = groupSubmittedReports(submittedReports);
  const setCount = (id, n) => {
    const el = document.getElementById(id);
    if (el) el.textContent = n;
  };
  const counts = {
    week: grouped.filter((g) => inSentPeriod(g, "week")).length,
    month: grouped.filter((g) => inSentPeriod(g, "month")).length,
    all: grouped.length,
  };
  setCount("sentCountWeek", counts[sentPeriod]);
  setCount("sentCountMonth", counts.month);
  setCount("sentCountAll", counts.all);

  const q = (document.getElementById("sentSearch")?.value || "").trim().toLowerCase();
  const filtered = grouped.filter((g) => {
    if (!inSentPeriod(g, sentPeriod)) return false;
    if (!q) return true;
    const hay = [shopsMap[g.shop_id], g.note, ...g.products.map((p) => productsMap[p.product_id])].join(" ").toLowerCase();
    return hay.includes(q);
  });

  if (!filtered.length) {
    const msg = !grouped.length
      ? "ยังไม่มีรายงานที่ส่ง"
      : q
        ? "ไม่พบรายงานที่ตรงกับคำค้น"
        : sentPeriod === "week"
          ? "สัปดาห์นี้ยังไม่ได้ส่งรายงาน"
          : "ไม่มีรายงานในช่วงนี้";
    list.innerHTML = `<div class="rp-empty"><span class="material-symbols-outlined">description</span>${msg}</div>`;
    if (moreBtn) moreBtn.hidden = true;
    refreshFormStatus();
    return;
  }

  const shown = filtered.slice(0, sentLimit);
  list.innerHTML = shown
    .map((g) => {
      const shopName = shopsMap[g.shop_id] || "—";
      const n = g.products.length;
      const unread = g.ids.reduce((sum, id) => sum + (unreadCommentCountsMap[id] || 0), 0);
      return `<button type="button" class="vr-sent" onclick="handleView('${g.id}')" data-report-id="${g.id}">
        <span class="vr-sent-t">
          <b>${escapeHtml(shopName)}</b>
          <small>${escapeHtml(formatDateShort(g.report_date || g.submitted_at))} · ${n ? `${n} สินค้า` : "ไม่มีสินค้าเรา"}${g.note ? ` · ${escapeHtml(truncate(g.note, 40))}` : ""}</small>
        </span>
        ${unread > 0 ? `<span class="vr-tag is-new comment-notify-badge">หัวหน้าตอบ ${unread}</span>` : g.manager_acknowledged ? `<span class="vr-tag is-ok">หัวหน้าอ่านแล้ว</span>` : ""}
      </button>`;
    })
    .join("");
  if (moreBtn) {
    moreBtn.hidden = filtered.length <= sentLimit;
    moreBtn.textContent = `แสดงเพิ่ม (อีก ${filtered.length - shown.length})`;
  }
  refreshFormStatus();
}


// =====================================================
// VIEW SUBMITTED — + mark as read
// =====================================================
async function handleView(id) {
  // หา row ที่กด แล้วหา group ที่มัน belong อยู่
  const clicked = submittedReports.find((x) => x.id === id);
  if (!clicked) return;
  currentViewReportId = id;

  // หาทุก row ใน group เดียวกัน
  const groupRows = submittedReports.filter(
    (r) =>
      r.shop_id === clicked.shop_id &&
      r.report_date === clicked.report_date &&
      r.sale_id === clicked.sale_id,
  );

  const r = clicked; // ใช้ clicked เป็นตัวแทนสำหรับ field ที่ shared
  const ackAny = groupRows.some((x) => x.manager_acknowledged);

  document.getElementById("modalTitle").innerText = "รายละเอียดรายงาน";
  const set = (eid, v) => {
    const el = document.getElementById(eid);
    if (el) el.innerText = v || "—";
  };
  set("m-date", formatDate(r.submitted_at || r.report_date));
  set("m-store", shopsMap[r.shop_id] || "—");
  set("m-source", r.source || "—");
  set("m-status", ackAny ? "ส่งแล้ว • ผู้บริหารอ่านแล้ว" : "ส่งแล้ว");
  set("m-product-interest", r.product_interest || "—");

  // แสดงสินค้าทุกตัวใน group
  const prodEl = document.getElementById("m-product");
  const attrEl = document.getElementById("m-attributes");
  const productsWithId = groupRows.filter((x) => x.product_id);

  if (productsWithId.length === 0) {
    if (prodEl) prodEl.innerText = "—";
    if (attrEl) attrEl.innerHTML = "";
  } else if (productsWithId.length === 1) {
    // สินค้าเดียว — แสดงแบบเดิม
    if (prodEl)
      prodEl.innerText = productsMap[productsWithId[0].product_id] || "—";
    if (attrEl)
      attrEl.innerHTML = await formatAttributesBlock(
        productsWithId[0].attributes,
      );
  } else {
    // หลายสินค้า — แสดงเป็นลิสต์
    if (prodEl) prodEl.innerText = `${productsWithId.length} รายการ`;
    if (attrEl) {
      let html = "";
      for (const row of productsWithId) {
        const name = productsMap[row.product_id] || "—";
        const attrBlock = await formatAttributesBlock(row.attributes);
        html += `
          <div style="background:#f8fafc;border-radius:6px;padding:8px 10px;margin-bottom:6px;border-left:3px solid #f0ad4e;">
            <div style="font-weight:600;font-size:13px;margin-bottom:4px;">${escapeHtml(name)}</div>
            ${attrBlock || '<div style="color:#aaa;font-size:12px;">ไม่มี attribute</div>'}
          </div>`;
      }
      attrEl.innerHTML = html;
    }
  }

  const noteEl = document.getElementById("m-note");
  if (noteEl) {
    noteEl.value = r.note || "";
    noteEl.disabled = true;
  }

  const saveBtn = document.getElementById("saveEditBtn");
  if (saveBtn) saveBtn.style.display = "none";

  // โหลด comment ของทุก id ใน group
  await loadManagerCommentsForGroup(groupRows.map((x) => x.id));

  // Mark ทุก id ใน group ว่าอ่านแล้ว
  groupRows.forEach((x) => markCommentsAsRead(x.id));

  openModal();
}

// =====================================================
// ROLE BADGE HELPER — แสดง role ของผู้ comment
// รองรับ 4 roles: admin / executive / manager / user
// (สอดคล้องกับ reportTracker.js)
// =====================================================
function getCommentRoleStyle(role) {
  if (typeof getRoleMeta === "function") {
    const meta = getRoleMeta(role);

    const stylePresets = {
      "comment-admin": {
        bgColor: "#fde8e8",
        borderColor: "#dc2626",
        badgeGrad: "linear-gradient(135deg,#dc2626,#991b1b)",
        icon: "shield",
      },
      "comment-executive": {
        bgColor: "#fff9e6",
        borderColor: "#f0ad4e",
        badgeGrad: "linear-gradient(135deg,#f0ad4e,#ec971f)",
        icon: "admin_panel_settings",
      },
      "comment-manager": {
        bgColor: "#e8f4fd",
        borderColor: "#0a51e9",
        badgeGrad: "linear-gradient(135deg,#0a51e9,#0841b8)",
        icon: "work",
      },
      "comment-sales": {
        bgColor: "#ecfdf5",
        borderColor: "#10b981",
        badgeGrad: "linear-gradient(135deg,#10b981,#047857)",
        icon: "support_agent",
      },
      "comment-user": {
        bgColor: "#f5f5f5",
        borderColor: "#6c757d",
        badgeGrad: "#7d7d6c",
        icon: "person",
      },
    };

    const preset =
      stylePresets[meta.cssClass] ||
      stylePresets[`comment-${role}`] ||
      stylePresets["comment-user"];

    const cleanLabel = (meta.labelShort || meta.label || getDefaultLabel(role))
      .replace(
        /[\u{1F300}-\u{1F9FF}\u{1F600}-\u{1F64F}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F680}-\u{1F6FF}]/gu,
        "",
      )
      .trim();

    return {
      label: cleanLabel || getDefaultLabel(role),
      ...preset,
    };
  }

  switch (role) {
    case "admin":
      return {
        label: "Admin",
        icon: "shield",
        bgColor: "#fde8e8",
        borderColor: "#dc2626",
        badgeGrad: "linear-gradient(135deg,#dc2626,#991b1b)",
      };

    case "executive":
      return {
        label: "Executive",
        icon: "verified",
        bgColor: "#fff9e6",
        borderColor: "#f0ad4e",
        badgeGrad: "linear-gradient(135deg,#f0ad4e,#ec971f)",
      };

    case "manager":
      return {
        label: "Manager",
        icon: "star_half",
        bgColor: "#e8f4fd",
        borderColor: "#0a51e9",
        badgeGrad: "linear-gradient(135deg,#0a51e9,#0841b8)",
      };

    case "sales":
      return {
        label: "Sale",
        icon: "support_agent",
        bgColor: "#ecfdf5",
        borderColor: "#10b981",
        badgeGrad: "linear-gradient(135deg,#10b981,#047857)",
      };

    default:
      return {
        label: "User",
        icon: "person",
        bgColor: "#f5f5f5",
        borderColor: "#6c757d",
        badgeGrad: "#7d7d6c",
      };
  }
}

function getDefaultLabel(role) {
  const labels = {
    admin: "แอดมิน",
    executive: "ผู้บริหาร",
    manager: "ผู้จัดการ",
    sales: "เซลล์",
    user: "ผู้ใช้",
  };
  return labels[role] || "ผู้ใช้";
}
// =====================================================
// LOAD MANAGER COMMENTS — highlight ข้อความใหม่
// รองรับ 4 roles (admin / executive / manager / user)
// =====================================================
async function loadManagerComments(reportId) {
  const container = document.getElementById("m-manager-comments");
  if (!container) return;

  try {
    const { data } = await supabaseClient
      .from("report_comments")
      .select(`
  id,
  report_id,
  manager_id,
  comment,
  created_at,
  profiles:manager_id (
    display_name,
    role
  )
`)
      .eq("report_id", reportId)
      .order("created_at", { ascending: true });

    if (!data?.length) {
      container.innerHTML = `<div style="color:#aaa;font-size:12px;padding:4px 0;">ยังไม่มี comment</div>`;
      return;
    }

    // หา last_read_at เพื่อ highlight comment ใหม่
    const reads = getCommentReads();
    const lastRead = reads[reportId] ? new Date(reads[reportId]) : null;

    container.innerHTML = data
      .map((c) => {
        const profile = Array.isArray(c.profiles)
  ? c.profiles[0]
  : c.profiles;

const role = profile?.role || "user";
const displayName = profile?.display_name || "ผู้ใช้";
        const isNew = lastRead ? new Date(c.created_at) > lastRead : true;

        // ดึง style ตาม role (4 tier)
        const style = getCommentRoleStyle(role);

        const roleBadge = `
        <span style="
          display:inline-flex;
          align-items:center;
          gap:3px;
          background:${style.badgeGrad};
          color:#fff;
          font-size:10px;
          padding:2px 8px;
          border-radius:10px;
          margin-left:6px;
          font-weight:500;
          white-space:nowrap;
        ">
          <span class="material-symbols-outlined" style="font-size:12px;">${style.icon}</span>
          ${style.label}
        </span>`;

        // Badge "ใหม่" สำหรับ comment ที่ยังไม่เคยอ่าน
        const newBadge = isNew
          ? '<span style="background:#ef4444;color:#fff;font-size:9px;padding:2px 6px;border-radius:8px;margin-left:6px;font-weight:600;">ใหม่</span>'
          : "";

        return `
        <div style="
          background:${style.bgColor};
          border-left:3px solid ${style.borderColor};
          border-radius:6px;
          padding:8px 10px;
          margin-bottom:6px;
          ${isNew ? "box-shadow:0 0 0 2px rgba(239,68,68,0.15);" : ""}
        ">
          <div style="font-size:11px;color:#555;margin-bottom:3px;display:flex;align-items:center;flex-wrap:wrap;gap:4px;">
            <strong>${escapeHtml(displayName)}</strong>
            ${roleBadge}
            ${newBadge}
            <span style="color:#999;margin-left:auto;">${formatDateTime(c.created_at)}</span>
          </div>
          <div style="font-size:13px;color:#333;white-space:pre-wrap;word-break:break-word;">${escapeHtml(c.comment)}</div>
        </div>
      `;
      })
      .join("");
  } catch (e) {
    console.error("loadManagerComments error:", e);
    container.innerHTML = "";
  }
}

function openModal() {
  const m = document.getElementById("reportModal");
  if (m) {
    m.style.display = "flex";
    document.body.style.overflow = "hidden";
  }
}
function closeModal() {
  const m = document.getElementById("reportModal");
  if (m) {
    m.style.display = "none";
    document.body.style.overflow = "";
  }
}

function renderCommentText(rawText) {
  const text = String(rawText || "");

  if (!text.startsWith("↳ ตอบกลับ ")) {
    return `<div style="font-size:13px;color:#333;white-space:pre-wrap;word-break:break-word;">${escapeHtml(text)}</div>`;
  }

  const lines = text.split("\n");
  const replyLine = lines[0] || "";
  const mainText = lines.slice(1).join("\n");

  return `
    <div style="
      margin-bottom:6px;
      padding:6px 8px;
      border-left:3px solid #94a3b8;
      background:#f8fafc;
      border-radius:6px;
      font-size:12px;
      color:#64748b;
    ">
      ${escapeHtml(replyLine)}
    </div>

    <div style="font-size:13px;color:#333;white-space:pre-wrap;word-break:break-word;">
      ${escapeHtml(mainText)}
    </div>
  `;
}



async function loadManagerCommentsForGroup(reportIds) {
  const container = document.getElementById("m-manager-comments");
  if (!container) return;

  try {
    const { data } = await supabaseClient
      .from("report_comments")
      .select(
        `
  id,
  report_id,
  manager_id,
  comment,
  created_at,
  profiles:manager_id (
    display_name,
    role
  )
`,
      )
      .in("report_id", reportIds)
      .order("created_at", { ascending: true });

    if (!data?.length) {
      container.innerHTML = `<div style="color:#aaa;font-size:12px;padding:4px 0;">ยังไม่มี comment</div>`;
      return;
    }

    const reads = getCommentReads();

    container.innerHTML = data
      .map((c) => {
        const profile = Array.isArray(c.profiles)
  ? c.profiles[0]
  : c.profiles;

const role = profile?.role || "user";
const displayName = profile?.display_name || "ผู้ใช้";
        const lastRead = reads[c.report_id]
          ? new Date(reads[c.report_id])
          : null;
        const isNew = lastRead ? new Date(c.created_at) > lastRead : true;

        const style = getCommentRoleStyle(role);

        const roleBadge = `
        <span style="display:inline-flex;align-items:center;gap:3px;background:${style.badgeGrad};
          color:#fff;font-size:10px;padding:2px 8px;border-radius:10px;margin-left:6px;
          font-weight:500;white-space:nowrap;">
          <span class="material-symbols-outlined" style="font-size:12px;">${style.icon}</span>
          ${style.label}
        </span>`;

        const newBadge = isNew
          ? '<span style="background:#ef4444;color:#fff;font-size:9px;padding:2px 6px;border-radius:8px;margin-left:6px;font-weight:600;">ใหม่</span>'
          : "";

        return `
        <div style="background:${style.bgColor};border-left:3px solid ${style.borderColor};
          border-radius:6px;padding:8px 10px;margin-bottom:6px;
          ${isNew ? "box-shadow:0 0 0 2px rgba(239,68,68,0.15);" : ""}">
          <div style="font-size:11px;color:#555;margin-bottom:3px;display:flex;align-items:center;flex-wrap:wrap;gap:4px;">
            <strong>${escapeHtml(displayName)}</strong>
            ${roleBadge}
            ${newBadge}
            <span style="color:#999;margin-left:auto;">${formatDateTime(c.created_at)}</span>
          </div>
          <div style="font-size:13px;color:#333;white-space:pre-wrap;word-break:break-word;">${renderCommentText(c.comment)}</div>

<div style="display:flex;justify-content:flex-end;margin-top:6px;">
  <button type="button"
    onclick="startReplyComment('${c.report_id}', '${escapeJs(displayName)}', '${role}', '${escapeJs(c.comment)}')"
    style="border:0;background:rgba(255,255,255,.8);padding:4px 10px;border-radius:12px;font-size:11px;cursor:pointer;color:#0f766e;">
    ตอบกลับ
  </button>
</div>
        </div>`;
      })
      .join("");
  } catch (e) {
    console.error("loadManagerCommentsForGroup error:", e);
    container.innerHTML = "";
  }
}

// =====================================================
// FORM HELPERS
// =====================================================
function collectFormData() {
  return {
    report_date: document.getElementById("reportDate")?.value || null,
    province: document.getElementById("provinceSelect")?.value || null,
    shop_id: document.getElementById("shopSelect")?.value || null,
    status_visit: document.getElementById("status")?.value || null,
    note: document.getElementById("note")?.value.trim() || null,
    product_interest: document.getElementById("productInterest")?.value.trim() || null,
    no_product: document.getElementById("noProductFlag")?.checked || false,
    products: selectedProducts.map((p) => ({
      product_id: p.product_id,
      attributes: p.attributes || {},
    })),
  };
}

// ล้างฟอร์มสำหรับร้านถัดไป — คงวันที่และจังหวัดไว้ (ส่วนใหญ่ทริปเดียวกัน)
function clearForm() {
  setShopValue("");
  showFieldError(false);
  setStatusVisit("เข้าพบลูกค้า");
  const noProd = document.getElementById("noProductFlag");
  if (noProd) {
    noProd.checked = false;
    applyNoProductUI();
  }
  document.getElementById("note").value = "";
  document.getElementById("productInterest").value = "";
  syncQuickChips();
  selectedProducts = [];
  typingAttr = {};
  otherProductOpen = false;
  activeCatId = null;
  const chips = document.getElementById("prodChips");
  if (chips) chips.hidden = true;
  document.querySelector(".vr-sec-products")?.classList.remove("has-error");
  renderSelectedProducts();
}

function applyNoProductUI() {
  const on = !!document.getElementById("noProductFlag")?.checked;
  if (on) selectedProducts = [];
  document.getElementById("productPicker")?.classList.toggle("disabled", on);
  document.getElementById("noProductMsg").hidden = !on;
  document.querySelector(".vr-toggle")?.classList.toggle("active", on);
  if (on) document.querySelector(".vr-sec-products")?.classList.remove("has-error");
  renderSelectedProducts();
}

// =====================================================
// EVENT LISTENERS
// =====================================================
function setupEventListeners() {
  // วันที่
  document.querySelectorAll("#dateSeg button").forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.date === "today") setReportDate(todayStr());
      else if (b.dataset.date === "yesterday") setReportDate(yesterdayStr());
      else openDatePicker();
    }),
  );
  document.getElementById("reportDate")?.addEventListener("change", (e) => {
    e.target.style.pointerEvents = "";
    setReportDate(e.target.value);
  });

  // ผลการเยี่ยม
  document.querySelectorAll("#statusSeg button").forEach((b) => b.addEventListener("click", () => setStatusVisit(b.dataset.value)));

  // จังหวัด → จำไว้
  document.getElementById("provinceSelect")?.addEventListener("change", async (e) => {
    if (e.target.value) localStorage.setItem(LAST_PROVINCE_KEY, e.target.value);
    await loadShopsByProvince(e.target.value);
    if (provinceShops.length) openShopDropdown();
  });

  // ร้านค้า
  document.getElementById("shopBtn")?.addEventListener("click", () => {
    const dd = document.getElementById("shopDd");
    if (dd && !dd.hidden) closeShopDropdown();
    else openShopDropdown();
  });
  document.getElementById("shopSearch")?.addEventListener("input", renderShopList);
  document.getElementById("shopList")?.addEventListener("click", (e) => {
    const b = e.target.closest(".vr-dd-i");
    if (b) selectShop(b.dataset.shopId);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".vr-picker")) closeShopDropdown();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeShopDropdown();
  });

  // สินค้า
  document.getElementById("catTiles")?.addEventListener("click", (e) => {
    const b = e.target.closest(".vr-cat");
    if (!b) return;
    if (String(activeCatId) === String(b.dataset.catId)) {
      activeCatId = null;
      document.getElementById("prodChips").hidden = true;
      renderCategoryTiles();
    } else openCategory(b.dataset.catId);
  });
  const chipsBox = document.getElementById("prodChips");
  chipsBox?.addEventListener("click", (e) => {
    const o = e.target.closest("[data-other-act]");
    if (o) {
      const act = o.dataset.otherAct;
      if (act === "open") openOtherProduct();
      else if (act === "cancel") closeOtherProduct();
      else if (act === "add") addOtherProduct();
      return;
    }
    const b = e.target.closest(".vr-pchip");
    if (b && b.dataset.productId) toggleProduct(b.dataset.productId);
  });
  chipsBox?.addEventListener("keydown", (e) => {
    if (e.target.id !== "otherProductInput") return;
    if (e.key === "Enter") {
      e.preventDefault();
      addOtherProduct();
    } else if (e.key === "Escape") closeOtherProduct();
  });
  const list = document.getElementById("selectedProductList");
  list?.addEventListener("change", (e) => {
    const f = e.target.closest("[data-attr-id]");
    if (!f || !(f.tagName === "SELECT" || f.tagName === "INPUT")) return;
    if (f.dataset.typed) {
      // พิมพ์เสร็จ → กลับเป็นช่องเลือก (มีป้าย "ระบุเอง")
      const v = f.value.trim().replace(/\s+/g, " ");
      setPickedAttr(f.dataset.uid, f.dataset.attrId, v);
      if (v) {
        delete typingAttr[`${f.dataset.uid}|${f.dataset.attrId}`];
        renderSelectedProducts();
      }
      return;
    }
    setPickedAttr(f.dataset.uid, f.dataset.attrId, f.value.trim());
  });
  list?.addEventListener("input", (e) => {
    const f = e.target;
    if (f.tagName === "INPUT" && f.dataset.attrId) setPickedAttr(f.dataset.uid, f.dataset.attrId, f.value.trim());
  });
  list?.addEventListener("keydown", (e) => {
    const f = e.target;
    if (f.tagName === "INPUT" && f.dataset.typed && e.key === "Enter") {
      e.preventDefault();
      f.blur();
    }
  });
  list?.addEventListener("click", (e) => {
    const x = e.target.closest("[data-attr-back]");
    if (!x) return;
    e.preventDefault();
    const lab = x.closest(".vr-attr");
    const uid = lab?.dataset.uid;
    const attrId = lab?.dataset.attrId;
    if (!uid) return;
    delete typingAttr[`${uid}|${attrId}`];
    const item = selectedProducts.find((p) => p._uid === uid);
    const attr = item && (attrsCache[item.product_id] || []).find((a) => String(a.id) === String(attrId));
    if (item && attr && !attr.options.includes(item.attributes[attrId])) delete item.attributes[attrId];
    renderSelectedProducts();
  });
  document.getElementById("reuseBtn")?.addEventListener("click", applyLastProducts);
  document.getElementById("noProductFlag")?.addEventListener("change", applyNoProductUI);

  // หมายเหตุ + ข้อความสำเร็จรูป
  document.querySelectorAll(".vr-qchips").forEach((box) =>
    box.addEventListener("click", (e) => {
      const b = e.target.closest(".vr-qc");
      if (b) toggleQuickPhrase(box.dataset.target, b.dataset.phrase);
      refreshFormStatus();
    }),
  );
  ["note", "productInterest"].forEach((id) =>
    document.getElementById(id)?.addEventListener("input", () => {
      syncQuickChips();
      refreshFormStatus();
    }),
  );

  // แถบล่าง
  document.getElementById("readyBox")?.addEventListener("click", scrollToIssue);

  // modal
  document.getElementById("closeModalBtn")?.addEventListener("click", closeModal);
  const modal = document.getElementById("reportModal");
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
}

// =====================================================
// EXPORT CSV
// =====================================================
function exportData(type) {
  if (type !== "csv") {
    alert("ฟีเจอร์นี้กำลังพัฒนา");
    return;
  }
  if (!submittedReports.length) {
    alert("ไม่มีข้อมูล");
    return;
  }
  const headers = [
    "วันที่ส่ง",
    "ร้านค้า",
    "สินค้า",
    "รายละเอียด",
    "ผู้บริหารอ่านแล้ว",
  ];
  const rows = submittedReports.map((r) => [
    formatDate(r.submitted_at || r.report_date),
    shopsMap[r.shop_id] || "—",
    productsMap[r.product_id] || "—",
    (r.note || "—").replace(/,/g, " "),
    r.manager_acknowledged ? "ใช่" : "ยังไม่",
  ]);
  const csv = [headers, ...rows]
    .map((r) => r.map((c) => `"${c}"`).join(","))
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `my_reports_${new Date().toISOString().split("T")[0]}.csv`;
  a.click();
}

// =====================================================
// HELPERS
// =====================================================
function formatDate(s) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleDateString("th-TH", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch (e) {
    return "—";
  }
}

function formatDateTime(s) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleDateString("th-TH", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (e) {
    return "—";
  }
}

async function formatAttributesBlock(attrs) {
  const entries = Object.entries(attrs || {}).filter(([k, v]) => v && (!k.startsWith("_") || k === "_other_detail"));
  if (!entries.length) return "";
  try {
    const keys = attrIdKeys(attrs);
    const { data: ad } = keys.length
      ? await supabaseClient.from("attributes").select("id,name").in("id", keys)
      : { data: [] };
    const am = Object.fromEntries((ad || []).map((a) => [a.id, a.name]));
    am._other_detail = "รายละเอียด";
    return (
      `<div style="background:#f8fafc;border-radius:6px;padding:8px;font-size:13px;">` +
      entries
        .map(
          ([k, v]) =>
            `<strong>${escapeHtml(am[k] || k)}:</strong> ${escapeHtml(v)}`,
        )
        .join("<br>") +
      `</div>`
    );
  } catch (e) {
    return "";
  }
}

function escapeHtml(t) {
  if (!t) return "";
  const d = document.createElement("div");
  d.textContent = t;
  return d.innerHTML;
}

function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) {
    console.log(msg);
    return;
  }
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 3000);
}

function setupLogout() {
  const btn = document.getElementById("logoutBtn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
    window.location.href = "/pages/auth/login.html";
  });
}

// ตอบกลับ คอมเมนท์

function escapeJs(str) {
  return String(str || "")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "");
}



function startReplyComment(reportId, displayName, role = "user", replyText = "") {
  console.log("reply target:", { reportId, displayName, role, replyText });

  currentReplyReportId = reportId;
  currentReplyName = displayName || "ผู้ใช้";
  currentReplyToText = replyText || "";

  const box = document.getElementById("commentReplyBox");
  const target = document.getElementById("replyTargetText");
  const text = document.getElementById("replyCommentText");

  const style = getCommentRoleStyle(role);

  if (box) box.style.display = "block";

  if (target) {
    target.innerHTML = `
      <div style="
        font-size:12px;
        color:#64748b;
        margin-bottom:6px;
      ">
        กำลังตอบกลับ
      </div>

      <div style="
        display:flex;
        align-items:center;
        gap:8px;
        flex-wrap:wrap;
      ">
        <span class="reply-role-name" style="
  background:${style.badgeGrad};
          color:#fff;
          padding:3px 10px;
          border-radius:999px;
          font-size:11px;
          font-weight:600;
        ">
          ${style.label}
        </span>

        <strong>
          ${escapeHtml(currentReplyName)}
        </strong>
      </div>

      <div style="
        margin-top:8px;
        padding:8px 10px;
        border-left:3px solid #cbd5e1;
        background:#f8fafc;
        border-radius:6px;
        color:#475569;
        font-size:12px;
      ">
        ${escapeHtml(currentReplyToText).slice(0, 80)}
      </div>
    `;
  }

  if (text) {
    text.value = "";
    text.focus();
  }
}

function cancelReplyComment() {
  currentReplyReportId = null;
  currentReplyName = "";

  const box = document.getElementById("commentReplyBox");
  const text = document.getElementById("replyCommentText");

  if (box) box.style.display = "none";
  if (text) text.value = "";
}

async function submitReplyComment() {
  if (isSubmittingReply) return; // กันกดเบิ้ล

  const text = document.getElementById("replyCommentText");
  const comment = text?.value?.trim();

  if (!currentReplyReportId) {
    showToast("ไม่พบรายการที่จะตอบกลับ");
    return;
  }

  if (!comment) {
    showToast("กรุณาพิมพ์ข้อความก่อนส่ง");
    return;
  }

  isSubmittingReply = true;

  const submitBtn = document.querySelector("#commentReplyBox button:last-child");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังส่ง...";
  }

  try {
    const {
      data: { session },
    } = await supabaseClient.auth.getSession();

    if (!session) {
      alert("Session หมดอายุ กรุณาเข้าสู่ระบบใหม่");
      return;
    }

   const replyRoleBadge = document.querySelector("#replyTargetText .reply-role-name");

const replyRole =
  replyRoleBadge?.textContent?.trim() || "ผู้ใช้";

const finalComment = currentReplyToText
  ? `↳ ตอบกลับ ${replyRole}: ${currentReplyToText}\n${comment}`
  : comment;

const { error } = await supabaseClient.from("report_comments").insert({
  report_id: currentReplyReportId,
  manager_id: session.user.id,
  comment: finalComment,
});

    if (error) throw error;

    showToast("ส่งตอบกลับแล้ว");
    cancelReplyComment();

    await loadManagerCommentsForGroup([currentReplyReportId]);
  } catch (e) {
    console.error("submitReplyComment error:", e);
    alert("ส่งตอบกลับไม่สำเร็จ: " + e.message);
  } finally {
    isSubmittingReply = false;

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "ส่งตอบกลับ";
    }
  }
}


// =====================================================
// 💾 SAVE EDIT — บันทึกหมายเหตุของรายงานที่เปิดอยู่
// (ปุ่ม #saveEditBtn ใน modal เรียกใช้ฟังก์ชันนี้)
// =====================================================
async function saveEdit() {
  if (!currentViewReportId) return;
  const noteEl = document.getElementById("m-note");
  const note = noteEl ? noteEl.value.trim() : "";
  const { error } = await supabaseClient
    .from("reports")
    .update({ note })
    .eq("id", currentViewReportId);
  if (error) {
    console.error("❌ saveEdit error:", error);
    showToast("บันทึกไม่สำเร็จ: " + error.message);
    return;
  }
  showToast("บันทึกเรียบร้อย");
  closeModal();
  await renderSubmittedTable();
}
window.saveEdit = saveEdit;

