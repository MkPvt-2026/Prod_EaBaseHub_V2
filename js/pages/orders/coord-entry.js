// =====================================================
// coord-entry.js — ประสานงานขายคีย์ใบสั่งขายเอง (แทนสมุด) · 21 ธ.ค. 69
//
//   /pages/orders/coord-entry.html          → ใบใหม่
//   /pages/orders/coord-entry.html?id=...   → แก้ใบเดิม (เปิดจากสมุด)
//
// ขั้นตอน: เลือกเซล (จำไว้) → ร้าน → พิมพ์รหัส/ชื่อสินค้า Enter → จำนวน Enter → ... → Ctrl+Enter
// บันทึกผ่าน rpc so_coord_save (sql/migrations/013_coord_order_entry.sql)
// ไม่มีเลขบิล = "รอเปิดบิล" · มีเลขบิล = "เปิดบิลแล้ว"
// =====================================================

let me = null;
let team = null;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const LS_SALE = "ke.lastSale";

let shops = [];
let items = [];            // สินค้าที่เลือกได้ (1 แถว = 1 รุ่น หรือ 1 สินค้าที่ไม่มีรุ่น)
let lines = [];            // รายการในใบ
let shop = null;           // ร้านที่เลือก
let shopInfo = null;       // ที่อยู่/ผู้ติดต่อ/ขนส่ง จาก so_shop_info
let lastOrder = null;      // ใบล่าสุดของร้านนี้ {id, order_no, order_date, n}
let freq = new Map();      // สินค้าที่ร้านนี้สั่งบ่อย key → จำนวนครั้ง
let pending = null;        // สินค้าที่เลือกในแถวกรอก รอใส่จำนวน
let delivery = "";         // "" (ยังไม่ระบุ) | wait (รอผลิต) | pick (เลือกวัน)
let editing = null;        // ใบที่กำลังแก้
let book = [];
let bookFilter = "all";
let saving = false;
let camps = [];            // แคมเปญที่ร้านนี้เข้าอยู่ (camp_for_shop · sql/migrations/031)

const norm = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const isoDay = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const itemKey = (productId, variantId) => `${productId || ""}|${variantId || ""}`;

// -----------------------------------------------------
// ข้อมูลหลัก: เซล · ร้าน · สินค้า
// -----------------------------------------------------
function variantLabel(v) {
  if (!v) return "";
  const size = [v.length, v.width, v.thickness].filter((x) => x !== null && x !== undefined && x !== "").join("×");
  return [v.sku, v.brand, v.color, size, v.feature].filter(Boolean).join(" · ") || `รุ่น ${v.id}`;
}

async function loadMaster() {
  const [shopRes, catRes, prodRes, varRes] = await Promise.all([
    supabaseClient.from("shops").select("*").order("shop_name"),
    supabaseClient.from("categories").select("id, name"),
    supabaseClient.from("products").select("*").order("name"),
    supabaseClient.from("product_variants").select("*"),
  ]);
  if (shopRes.error) throw shopRes.error;
  if (prodRes.error) throw prodRes.error;
  const active = (x) => !x.status || norm(x.status) === "active";
  shops = (shopRes.data || []).filter((s) => !s.status || norm(s.status) !== "inactive");

  const cats = new Map((catRes.data || []).map((c) => [String(c.id), c.name]));
  const prods = (prodRes.data || []).filter((p) => !p.status || norm(p.status) !== "inactive");
  const vars = (varRes.data || []).filter((v) => !v.status || norm(v.status) !== "inactive");
  const varsOf = new Map();
  vars.forEach((v) => { const k = String(v.product_id); if (!varsOf.has(k)) varsOf.set(k, []); varsOf.get(k).push(v); });

  items = [];
  prods.forEach((p) => {
    const cat = cats.get(String(p.category_id)) || "";
    const base = { product_id: String(p.id), product_name: p.name, category_id: p.category_id != null ? String(p.category_id) : "", category_name: cat, unit: p.unit || "" };
    const vs = varsOf.get(String(p.id)) || [];
    if (!vs.length) {
      items.push({ ...base, variant_id: "", variant_label: "", express_code: p.express_code || "" });
    } else {
      vs.forEach((v) => items.push({ ...base, variant_id: String(v.id), variant_label: variantLabel(v), express_code: v.express_code || p.express_code || "" }));
    }
  });
  items.forEach((it) => { it.key = itemKey(it.product_id, it.variant_id); it.hay = norm(`${it.express_code} ${it.product_name} ${it.variant_label} ${it.category_name}`); });
  void active;
}

function fillSales() {
  const sel = $("keSale");
  // ประสานงานคีย์ได้เฉพาะเซลที่ดูแล + เซลที่ยังไม่มีผู้ดูแล (SQL 015 กันไว้อีกชั้น)
  const list = team.visibleSales.filter(czActive);
  const mine = team.isAdmin || team.noCol ? [] : list.filter((s) => team.ownerOf(s.id) === me.id);
  const others = list.filter((s) => !mine.includes(s));
  const opt = (s) => `<option value="${soEsc(s.id)}">${soEsc(czName(s))}${s.area ? " · " + soEsc(s.area) : ""}</option>`;
  sel.innerHTML = `<option value="">— เลือกเซล —</option>`
    + (mine.length && others.length ? `<optgroup label="เซลที่ฉันดูแล">${mine.map(opt).join("")}</optgroup><optgroup label="ยังไม่มีผู้ดูแล">${others.map(opt).join("")}</optgroup>` : list.map(opt).join(""));
  const last = localStorage.getItem(LS_SALE);
  if (last && list.some((s) => s.id === last)) sel.value = last;
}
const saleId = () => $("keSale").value;
const saleName = (id) => czName(team.byId.get(id));

// -----------------------------------------------------
// ร้าน: ค้นหา + เลือก
// -----------------------------------------------------
let shopHits = [];
let shopIdx = 0;

function searchShops(q) {
  const tokens = norm(q).split(" ").filter(Boolean);
  const sid = saleId();
  const hit = (s) => { const h = norm(`${s.shop_name} ${s.shop_code || ""} ${s.province || ""}`); return tokens.every((t) => h.includes(t)); };
  const all = shops.filter(hit);
  const own = all.filter((s) => sid && String(s.sale_id) === sid);
  const rest = all.filter((s) => !own.includes(s));
  return { own: own.slice(0, 30), rest: tokens.length ? rest.slice(0, 30) : [] };
}

function renderShopAc() {
  const q = $("keShopQ").value;
  const { own, rest } = searchShops(q);
  shopHits = [...own, ...rest];
  if (shopIdx >= shopHits.length) shopIdx = 0;
  const row = (s, i) => `<div class="ke-o ${i === shopIdx ? "on" : ""}" data-i="${i}">
      <span class="ke-code ${s.shop_code ? "" : "no"}">${soEsc(s.shop_code || "-")}</span>
      <span class="nm"><b>${soEsc(s.shop_name)}</b> <span class="muted">· ${soEsc(s.province || "")}</span></span>
      <span class="ke-tag">${soEsc(czFirst(saleName(s.sale_id)) || "")}</span></div>`;
  let html = "";
  if (own.length) html += `<div class="grp">ร้านของ ${soEsc(czFirst(saleName(saleId())))}</div>` + own.map((s, i) => row(s, i)).join("");
  if (rest.length) html += `<div class="grp">${own.length ? "ร้านของเซลคนอื่น" : "ร้านทั้งหมด"}</div>` + rest.map((s, i) => row(s, own.length + i)).join("");
  if (!shopHits.length) html = `<div class="none">${q ? "ไม่พบร้านนี้" : (saleId() ? "เซลคนนี้ยังไม่มีร้าน พิมพ์ชื่อร้านเพื่อค้นทั้งหมด" : "พิมพ์ชื่อร้าน หรือเลือกเซลก่อน")}</div>`;
  const ac = $("keShopAc");
  ac.innerHTML = `<div class="ke-ol">${html}</div><div class="ft"><span><span class="kbd">↑</span> <span class="kbd">↓</span> เลือก</span><span><span class="kbd">Enter</span> ใช้ร้านนี้</span></div>`;
  ac.hidden = false;
  ac.querySelector(".ke-o.on")?.scrollIntoView({ block: "nearest" });
}

async function pickShop(s, { keepLines = false } = {}) {
  shop = s;
  camps = [];
  renderCamps();
  $("keShopAc").hidden = true;
  $("keShopQ").hidden = true;
  $("keShopQ").value = "";
  const box = $("keShopPick");
  box.innerHTML = `<b>${soEsc(s.shop_name)}</b><span class="muted">· ${soEsc(s.province || "")}${s.shop_code ? " ·" : ""}</span>${s.shop_code ? `<span class="mono muted" style="font-size:12.5px">${soEsc(s.shop_code)}</span>` : ""}<button type="button" class="x" title="เปลี่ยนร้าน (F3)" aria-label="เปลี่ยนร้าน">×</button>`;
  box.hidden = false;

  // เลือกร้านก่อนเซล → ตั้งเซลตามเจ้าของร้านให้
  if (!saleId() && s.sale_id && team.byId.get(String(s.sale_id))) {
    $("keSale").value = String(s.sale_id);
    localStorage.setItem(LS_SALE, String(s.sale_id));
  }
  if (!keepLines) $("keProdQ").focus();
  renderInfo();
  await Promise.all([loadShopInfo(s), loadShopHistory(s), loadCamps(s)]);
  renderInfo();
}

function clearShop() {
  shop = null; shopInfo = null; lastOrder = null; freq = new Map(); camps = [];
  renderCamps();
  $("keShopPick").hidden = true;
  $("keShopQ").hidden = false;
  $("keShopQ").value = "";
  renderInfo();
}

// -----------------------------------------------------
// แถบแคมเปญ: ร้านที่เข้าแคมเปญ ใบนี้ทำให้ถึงขั้นไหน (บอกเฉย ๆ ไม่ลดราคาให้เอง)
// -----------------------------------------------------
async function loadCamps(s) {
  try {
    const d = await EaCampaign.rpc("camp_for_shop", { p_shop_id: String(s.id) });
    if (shop !== s) return;
    camps = d || [];
    renderCamps();
  } catch (e) { console.warn("camp_for_shop:", e.message); }
}

function renderCamps() {
  const C = EaCampaign;
  const billed = editing?.status === "keyed"; // เปิดบิลแล้ว: ยอดใบนี้อาจอยู่ในบิล Express แล้ว ไม่บวกซ้ำ
  $("keCamp").innerHTML = camps.map((c) => {
    const here = billed ? 0 : Math.round(C.qtyOfLines(c, lines) * 100) / 100;
    const byOrder = c.count_mode === "order";
    const steps = C.stepsFor(c, c.zone, c.old_pct);
    if (!steps || !steps.length || (byOrder && !here)) return "";
    const total = (byOrder ? 0 : Number(c.qty)) + here;
    const lv = C.level(steps, total), unit = C.esc(c.unit);
    const sum = byOrder ? `ใบนี้ ${C.num(here)} ${unit}` : here ? `สะสม ${C.num(c.qty)} + ใบนี้ ${C.num(here)} = ${C.num(total)} ${unit}` : `สะสม ${C.num(total)} ${unit}`;
    const next = lv.next ? `อีก ${C.num(lv.need)} ${unit} ได้${C.esc(lv.next.text)}` : "ครบทุกขั้น";
    return `<div><b>${C.esc(c.name)}</b><span>${sum}</span><span>${lv.now ? `<b>ถึงขั้น ${C.num(lv.now.min)} ${C.esc(lv.now.text)}</b> · ` : ""}${next}</span><a href="/pages/orders/coord-campaigns.html?id=${c.id}" target="_blank" rel="noopener">ดูแคมเปญ</a></div>`;
  }).join("");
  $("keCamp").hidden = !$("keCamp").innerHTML;
}

async function loadShopInfo(s) {
  shopInfo = null;
  try {
    const { data, error } = await supabaseClient.rpc("so_shop_info", { p_shop_id: String(s.id) });
    if (error) throw error;
    if (shop !== s) return;
    shopInfo = data || null;
  } catch (e) { console.warn("so_shop_info:", e.message); }
}

async function loadShopHistory(s) {
  lastOrder = null; freq = new Map();
  const { data, error } = await supabaseClient.from("sales_orders")
    .select("id, order_no, order_date, status, sales_order_lines(product_id, variant_id)")
    .eq("shop_id", String(s.id)).in("status", ["submitted", "processing", "keyed"])
    .order("order_date", { ascending: false }).order("created_at", { ascending: false }).limit(12);
  if (error || shop !== s) return;
  const list = (data || []).filter((o) => !editing || o.id !== editing.id);
  list.forEach((o) => (o.sales_order_lines || []).forEach((l) => {
    const k = itemKey(l.product_id, l.variant_id);
    freq.set(k, (freq.get(k) || 0) + 1);
  }));
  if (list[0]) lastOrder = { ...list[0], n: (list[0].sales_order_lines || []).length };
}

function infoAddress() {
  const d = shopInfo?.details || {}; const s = shopInfo?.shop || shop || {};
  return d.address || s.address || s.shop_address || s.ship_address || "";
}
function infoContact() {
  const d = shopInfo?.details || {};
  const ship = Array.isArray(d.shipping) ? d.shipping : (d.shipping ? [d.shipping] : []);
  const c = { contact_name: d.contact_name || null, phone: d.phone || null, line_id: d.line_id || null, shipping: ship };
  return c.contact_name || c.phone || c.line_id || ship.length ? c : null;
}

function renderInfo() {
  const box = $("keInfo");
  if (!shop) { box.innerHTML = `<span class="empty">เลือกร้านแล้ว ที่อยู่ส่ง ผู้ติดต่อ และขนส่งประจำจะขึ้นมาเอง</span>`; return; }
  const addr = (editing && editing.shop_id === String(shop.id) && editing.ship_address) || infoAddress();
  const c = infoContact();
  const parts = [
    `<span><span class="muted">ส่งที่</span> <b>${soEsc(addr || "ยังไม่มีที่อยู่")}</b></span>`,
    c?.shipping?.length ? `<span><span class="muted">ขนส่ง</span> <b>${soEsc(c.shipping.join(", "))}</b></span>` : "",
    c?.contact_name || c?.phone ? `<span><span class="muted">ผู้ติดต่อ</span> <b>${soEsc([c.contact_name, c.phone].filter(Boolean).join(" "))}</b></span>` : "",
  ].filter(Boolean);
  const btn = lastOrder
    ? `<button type="button" class="btn" id="keLast" title="Ctrl+D">↻ ดึงรายการใบล่าสุดของร้านนี้ <span class="muted last-meta">· ${soDate(lastOrder.order_date)} · ${lastOrder.n} รายการ</span></button>`
    : `<span class="muted" style="font-size:12.5px">ร้านนี้ยังไม่มีใบเก่าในระบบ</span>`;
  box.innerHTML = parts.join("") + `<span class="sp"></span>` + btn;
}

async function pullLastOrder() {
  if (!lastOrder) return soToast("ร้านนี้ยังไม่มีใบเก่า", "err");
  const { data, error } = await supabaseClient.from("sales_order_lines").select("*").eq("order_id", lastOrder.id).order("sort_order");
  if (error) return soToast("ดึงรายการไม่สำเร็จ: " + error.message, "err");
  const have = new Set(lines.map((l) => itemKey(l.product_id, l.variant_id) + "|" + (l.product_id ? "" : l.product_name)));
  let added = 0;
  (data || []).forEach((l) => {
    const k = itemKey(l.product_id, l.variant_id) + "|" + (l.product_id ? "" : l.product_name);
    if (have.has(k)) return;
    const it = items.find((x) => x.key === itemKey(l.product_id, l.variant_id));
    lines.push({
      product_id: l.product_id || "", variant_id: l.variant_id || "",
      product_name: it?.product_name || l.product_name || "", variant_label: it?.variant_label || l.variant_label || "",
      category_id: it?.category_id || l.category_id || "", category_name: it?.category_name || l.category_name || "",
      express_code: it?.express_code || l.express_code || "", qty: l.qty, unit: l.unit || it?.unit || "", note: l.note || "",
    });
    added++;
  });
  if (!editing) lastOrder.pulled = true;
  renderLines();
  soToast(added ? `ดึง ${added} รายการจาก ${lastOrder.order_no} แล้ว แก้จำนวนได้เลย` : "รายการจากใบล่าสุดมีครบแล้ว");
  $("keLines").querySelector(".ke-q")?.focus();
  $("keLines").querySelector(".ke-q")?.select();
}

// -----------------------------------------------------
// สินค้า: ค้นหา + แถวกรอก
// -----------------------------------------------------
let prodHits = [];
let prodIdx = 0;

function searchItems(q) {
  const tokens = norm(q).split(" ").filter(Boolean);
  if (!tokens.length) {
    // ยังไม่พิมพ์: แสดงที่ร้านนี้สั่งบ่อย
    return items.filter((it) => freq.has(it.key)).sort((a, b) => freq.get(b.key) - freq.get(a.key)).slice(0, 12);
  }
  const q0 = tokens.join(" ");
  return items.filter((it) => tokens.every((t) => it.hay.includes(t)))
    .map((it) => ({ it, s: (norm(it.express_code) === q0 ? 1000 : 0) + (norm(it.express_code).startsWith(tokens[0]) ? 100 : 0) + (freq.get(it.key) || 0) * 10 }))
    .sort((a, b) => b.s - a.s || a.it.product_name.localeCompare(b.it.product_name, "th"))
    .slice(0, 40).map((x) => x.it);
}

function renderProdAc() {
  const q = $("keProdQ").value;
  prodHits = searchItems(q);
  if (prodIdx >= prodHits.length) prodIdx = 0;
  const ac = $("keProdAc");
  if (!q.trim() && !prodHits.length) { ac.hidden = true; return; }
  const rows = prodHits.map((it, i) => `<div class="ke-o ${i === prodIdx ? "on" : ""}" data-i="${i}">
      <span class="ke-code ${it.express_code ? "" : "no"}">${soEsc(it.express_code || "ยังไม่มีรหัส")}</span>
      <span class="nm"><b>${soEsc(it.product_name)}</b>${it.variant_label ? " · " + soEsc(it.variant_label) : ""}${freq.has(it.key) ? ` <span class="ke-tag">· สั่งบ่อยร้านนี้</span>` : ""}</span>
      <span class="ke-tag">${soEsc(it.unit || "")}</span></div>`).join("");
  ac.innerHTML = (q.trim() ? "" : `<div class="grp">ร้านนี้สั่งบ่อย</div>`)
    + `<div class="ke-ol">${rows || `<div class="none">ไม่พบสินค้านี้ · กด Shift+Enter เพื่อใส่เป็นข้อความ</div>`}</div>`
    + `<div class="ft"><span><span class="kbd">↑</span> <span class="kbd">↓</span> เลือก</span><span><span class="kbd">Enter</span> ใช้ตัวนี้</span><span>ไม่มีในรายการ? <span class="kbd">Shift</span>+<span class="kbd">Enter</span> ใส่เป็นข้อความ</span></div>`;
  ac.hidden = false;
  ac.querySelector(".ke-o.on")?.scrollIntoView({ block: "nearest" });
}

function choose(it) {
  pending = { ...it };
  $("keProdAc").hidden = true;
  $("keProdQ").value = it.express_code ? `${it.express_code} · ${it.product_name}${it.variant_label ? " " + it.variant_label : ""}` : `${it.product_name}${it.variant_label ? " " + it.variant_label : ""}`;
  $("keEntryUnit").textContent = it.unit || "";
  $("keEntryName").textContent = "";
  $("keEntryQty").focus();
}

function chooseFree(text) {
  const t = text.trim();
  if (!t) return;
  pending = { product_id: "", variant_id: "", product_name: t, variant_label: "", category_id: "", category_name: "", express_code: "", unit: "" };
  $("keProdAc").hidden = true;
  $("keEntryName").innerHTML = `<span class="ke-free">ไม่มีในรายการ · ใส่เป็นข้อความ</span>`;
  $("keEntryQty").focus();
}

function commitEntry() {
  const qty = Number($("keEntryQty").value);
  if (!pending) {
    const q = $("keProdQ").value.trim();
    if (q && prodHits.length) { choose(prodHits[prodIdx] || prodHits[0]); return; }
    $("keProdQ").focus();
    return;
  }
  if (!(qty > 0)) { soToast("ใส่จำนวนก่อน", "err"); $("keEntryQty").focus(); return; }
  // สินค้าเดียวกันซ้ำ → รวมจำนวน
  const same = pending.product_id && lines.find((l) => l.product_id === pending.product_id && l.variant_id === pending.variant_id);
  if (same) { same.qty = Number(same.qty) + qty; soToast(`รวมจำนวนกับบรรทัดเดิมแล้ว (${soQty(same.qty)})`); }
  else lines.push({ ...pending, qty, note: "" });
  resetEntry();
  renderLines();
  $("keProdQ").focus();
}

function resetEntry() {
  pending = null;
  $("keProdQ").value = "";
  $("keEntryQty").value = "";
  $("keEntryUnit").textContent = "";
  $("keEntryName").textContent = "";
  $("keProdAc").hidden = true;
}

function renderLines() {
  $("keCount").textContent = lines.length;
  $("keEntryNo").textContent = lines.length + 1;
  renderCamps();
  $("keLines").innerHTML = lines.map((l, i) => `
    <tr data-i="${i}">
      <td class="n">${i + 1}</td>
      <td>${l.express_code ? `<span class="ke-code">${soEsc(l.express_code)}</span>` : `<span class="ke-code no">${l.product_id ? "ยังไม่มีรหัส" : "ข้อความ"}</span>`}</td>
      <td><div class="pn">${soEsc(l.product_name)}${l.variant_label ? ` <span class="ps">· ${soEsc(l.variant_label)}</span>` : ""}</div></td>
      <td class="r"><input class="ke-q" data-f="qty" type="number" min="0" step="any" inputmode="decimal" value="${soEsc(l.qty)}" /></td>
      <td><input class="ke-u" data-f="unit" value="${soEsc(l.unit || "")}" /></td>
      <td><input class="ke-nt" data-f="note" value="${soEsc(l.note || "")}" placeholder="" /></td>
      <td><button type="button" class="ke-rm" data-rm="${i}" title="ลบบรรทัด" aria-label="ลบบรรทัด">×</button></td>
    </tr>`).join("");
}

// -----------------------------------------------------
// วันนัดส่ง (delivery_date) · แก้ภายหลังได้ที่หน้านัดส่ง
// -----------------------------------------------------
// รอผลิต: ใส่วันส่งประมาณได้ (ไม่บังคับ) · เลือกวัน: วันส่งจริง
function setDelivery(d, date) {
  delivery = d;
  const inp = $("keDelDate");
  if (!d) inp.value = "";
  else if (date !== undefined) inp.value = date || "";
  document.querySelectorAll("#keDel .ke-chip").forEach((b) => b.classList.toggle("on", b.dataset.d === d));
  inp.hidden = !d;
  inp.classList.toggle("approx", d === "wait");
  inp.title = d === "wait" ? "วันส่งประมาณ (ไม่ต้องใส่ก็ได้)" : "วันนัดส่ง";
  if (d === "pick" && !inp.value) inp.focus();
}
function deliveryDate() {
  return delivery ? ($("keDelDate").value || null) : null;
}

// -----------------------------------------------------
// บันทึก
// -----------------------------------------------------
async function save() {
  if (saving) return;
  if (pending && Number($("keEntryQty").value) > 0) commitEntry();
  const errs = [];
  if (!saleId()) errs.push("เลือกเซลก่อน (F2)");
  if (!shop) errs.push("เลือกร้านก่อน (F3)");
  const good = lines.filter((l) => Number(l.qty) > 0 && (l.product_id || l.product_name));
  if (!good.length) errs.push("ใส่สินค้าอย่างน้อย 1 รายการ");
  if (errs.length) { soToast(errs[0], "err"); if (!saleId()) $("keSale").focus(); else if (!shop) $("keShopQ").focus(); else $("keProdQ").focus(); return; }

  const bill = $("keBill").value.trim();
  if (bill) {
    const { data: dup } = await supabaseClient.from("sales_orders").select("order_no").eq("express_doc_no", bill).neq("id", editing?.id || "00000000-0000-0000-0000-000000000000").limit(1);
    if (dup?.length && !(await eaConfirm(`เลขบิล ${bill} ใช้กับใบ ${dup[0].order_no} แล้ว ยังจะบันทึกไหม?`, { type: "warning", okText: "บันทึกต่อ" }))) return;
  }

  const contact = infoContact();
  const header = {
    sale_id: saleId(),
    shop_id: String(shop.id),
    shop_name: shop.shop_name || "",
    province: shop.province || "",
    ship_address: (editing && editing.shop_id === String(shop.id) && editing.ship_address) || infoAddress() || "",
    order_date: $("keDate").value || soToday(),
    delivery_date: deliveryDate(),
    note: $("keNote").value.trim(),
    shop_contact: contact,
    reorder_from_id: lastOrder?.pulled ? lastOrder.id : null,
  };
  const rows = good.map((l) => ({
    product_id: l.product_id || null, product_name: l.product_name || null,
    variant_id: l.variant_id || null, variant_label: l.variant_label || null,
    category_id: l.category_id || null, category_name: l.category_name || null,
    express_code: l.express_code || null, qty: Number(l.qty), unit: l.unit || null, note: l.note || null,
  }));

  saving = true;
  $("keSave").disabled = true;
  try {
    const { data, error } = await supabaseClient.rpc("so_coord_save", {
      p_id: editing?.id || null, p_header: header, p_lines: rows, p_bill_no: bill || null,
    });
    if (error) throw new Error(error.message);
    localStorage.setItem(LS_SALE, saleId());
    const o = Array.isArray(data) ? data[0] : data;
    // รอผลิต (SQL 016): ตั้ง/ยกเลิกผ่าน so_set_ship หลังบันทึกใบ
    const wantWait = delivery === "wait";
    if (o?.id && (wantWait || editing?.wait_mfg)) {
      const r = await supabaseClient.rpc("so_set_ship", { p_order_id: o.id, p_date: deliveryDate(), p_ship_by: o.ship_by ?? null, p_wait: wantWait });
      if (r.error) soToast("บันทึกใบแล้ว แต่ตั้ง \"รอผลิต\" ไม่สำเร็จ: " + r.error.message + (/p_wait|so_set_ship/.test(r.error.message) ? " (ยังไม่ได้รัน SQL 016)" : ""), "err");
    }
    if (editing) {
      soToast(`บันทึก ${o?.order_no || ""} แล้ว`);
      setTimeout(() => (location.href = "/pages/orders/coord-book.html"), 700);
      return;
    }
    soToast(`บันทึก ${o?.order_no || ""} · ${shop.shop_name} แล้ว ${bill ? "· เปิดบิลแล้ว" : "· รอเลขบิล"}`);
    newOrder();
    await loadBook(o?.id);
  } catch (e) {
    soToast("บันทึกไม่สำเร็จ: " + e.message, "err");
  } finally {
    saving = false;
    $("keSave").disabled = false;
  }
}

// ดึงจอลงเพื่อรีเฟรช: มีข้อมูลที่ยังไม่ได้บันทึก → ถามก่อน (js/core/pull-refresh.js)
window.eaUnsaved = () => !!(lines.length || shop || pending || editing || $("keNote").value.trim());
// ใบใหม่: คงเซลไว้ ล้างที่เหลือ
function newOrder() {
  lines = [];
  resetEntry();
  clearShop();
  $("keNote").value = "";
  $("keBill").value = "";
  $("keDate").value = soToday();
  setDelivery("");
  renderLines();
  $("keShopQ").focus();
}

// -----------------------------------------------------
// แก้ใบเดิม (?id=)
// -----------------------------------------------------
async function openEdit(id) {
  const [oRes, lRes] = await Promise.all([
    supabaseClient.from("sales_orders").select("*").eq("id", id).single(),
    supabaseClient.from("sales_order_lines").select("*").eq("order_id", id).order("sort_order"),
  ]);
  if (oRes.error) throw oRes.error;
  const o = oRes.data;
  if (o.status === "cancelled") { soToast("ใบนี้ยกเลิกแล้ว", "err"); return; }
  editing = o;
  $("keSale").value = o.sale_id;
  if (!$("keSale").value) {
    $("keSale").insertAdjacentHTML("beforeend", `<option value="${soEsc(o.sale_id)}">${soEsc(o.sale_name || "-")}</option>`);
    $("keSale").value = o.sale_id;
  }
  const s = shops.find((x) => String(x.id) === String(o.shop_id)) || { id: o.shop_id, shop_name: o.shop_name, province: o.province, sale_id: o.sale_id };
  $("keDate").value = o.order_date || soToday();
  if (o.wait_mfg) setDelivery("wait", o.delivery_date || "");
  else if (o.delivery_date) setDelivery("pick", o.delivery_date);
  $("keNote").value = o.note || "";
  $("keBill").value = o.express_doc_no || "";
  lines = (lRes.data || []).map((l) => ({
    product_id: l.product_id || "", variant_id: l.variant_id || "", product_name: l.product_name || "", variant_label: l.variant_label || "",
    category_id: l.category_id || "", category_name: l.category_name || "", express_code: l.express_code || "",
    qty: l.qty, unit: l.unit || "", note: l.note || "",
  }));
  renderLines();
  const bar = $("keEditBar");
  bar.innerHTML = `<span>กำลังแก้ใบ <b class="mono">${soEsc(o.order_no)}</b> · ${soStatusText(o)}${o.sale_id && o.extra?.entered_by !== "coordinator" ? " · ใบนี้เซลส่งมาจากระบบเดิม" : ""}</span>
    <span class="sp"></span>
    <button type="button" class="btn r sm" id="keCancelOrder">ยกเลิกใบนี้</button>
    <a class="btn g sm" href="/pages/orders/coord-entry.html">คีย์ใบใหม่แทน</a>`;
  bar.hidden = false;
  $("keSave").innerHTML = `บันทึกการแก้ไข <span class="kbd">Ctrl+Enter</span>`;
  await pickShop(s, { keepLines: true });
}

function soStatusText(o) {
  if (o.status === "keyed") return `เปิดบิลแล้ว ${soEsc(o.express_doc_no || "")}`;
  if (o.status === "cancelled") return "ยกเลิก";
  if (o.status === "processing" || o.status === "submitted") return "รอเปิดบิล";
  return soEsc(SO_STATUS[o.status]?.label || o.status);
}

async function cancelOrder() {
  if (!editing) return;
  const reason = await eaPrompt(`ยกเลิกใบ ${editing.order_no} · ใส่เหตุผล (เช่น ร้านขอยกเลิก)`);
  if (reason === null) return;
  if (!reason.trim()) return soToast("ต้องใส่เหตุผล", "err");
  const { error } = await supabaseClient.rpc("so_coord_cancel", { p_order_id: editing.id, p_reason: reason.trim() });
  if (error) return soToast("ยกเลิกไม่สำเร็จ: " + error.message, "err");
  soToast("ยกเลิกใบแล้ว");
  setTimeout(() => (location.href = "/pages/orders/coord-book.html"), 700);
}

// -----------------------------------------------------
// สมุดวันนี้ (ใบที่ฉันคีย์วันนี้ + ที่ยังรอเลขบิล)
// -----------------------------------------------------
async function loadBook(curId = null) {
  const today = soToday();
  const { data, error } = await supabaseClient.from("sales_orders")
    .select("id, order_no, sale_id, sale_name, shop_name, status, express_doc_no, order_date, created_at, coordinator_id, sales_order_lines(count)")
    .eq("coordinator_id", me.id).in("status", ["processing", "keyed", "cancelled"])
    .gte("created_at", new Date(today + "T00:00:00").toISOString())
    .order("created_at", { ascending: false }).limit(300);
  if (error) { $("keBook").innerHTML = `<div class="ke-empty">โหลดสมุดไม่สำเร็จ: ${soEsc(error.message)}</div>`; return; }
  book = data || [];
  renderBook(curId);
}

function renderBook(curId = null) {
  const wait = book.filter((o) => o.status === "processing");
  const done = book.filter((o) => o.status === "keyed");
  $("keBookN").textContent = `${book.filter((o) => o.status !== "cancelled").length} ใบ`;
  $("keBookWait").textContent = wait.length;
  $("keToday").innerHTML = `<span>วันนี้คีย์ <b>${book.filter((o) => o.status !== "cancelled").length}</b> ใบ</span><span class="${wait.length ? "warn" : ""}">รอใส่เลขบิล Express <b>${wait.length}</b></span><span>เปิดบิลแล้ว <b>${done.length}</b></span>`;
  const list = bookFilter === "wait" ? wait : book;
  const q = norm($("czSearch").value);
  const rows = list.filter((o) => !q || norm(`${o.order_no} ${o.shop_name} ${o.sale_name} ${o.express_doc_no || ""}`).includes(q));
  $("keBook").innerHTML = rows.length ? rows.map((o) => {
    const t = new Date(o.created_at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
    const iv = o.status === "keyed" ? `<button type="button" class="ke-bill-ok" data-bill="${o.id}" title="คลิกเพื่อแก้เลขบิล">${soEsc(o.express_doc_no)}</button>`
      : o.status === "cancelled" ? `<span class="ke-cx">ยกเลิก</span>`
      : `<button type="button" class="ke-bill-btn" data-bill="${o.id}">+ ใส่เลขบิล</button>`;
    return `<div class="ke-bk ${o.id === curId ? "cur" : ""} ${o.status === "cancelled" ? "cx" : ""}" data-id="${o.id}">
      <span class="t">${t}</span>
      <a class="s" href="/pages/orders/coord-entry.html?id=${o.id}" title="เปิดแก้ใบนี้">${soEsc(o.shop_name || "-")}</a>
      <span class="iv">${iv}</span>
      <span class="m">${soEsc(czFirst(o.sale_name))} · ${o.sales_order_lines?.[0]?.count ?? 0} รายการ · ${soEsc(o.order_no)}</span></div>`;
  }).join("") : `<div class="ke-empty">${bookFilter === "wait" ? "ไม่มีใบที่รอเลขบิล" : "วันนี้ยังไม่ได้คีย์ใบ"}</div>`;
}

function editBill(btn) {
  const id = btn.dataset.bill;
  const o = book.find((x) => x.id === id);
  if (!o) return;
  const inp = document.createElement("input");
  inp.className = "ke-bill-in";
  inp.value = o.express_doc_no || "";
  inp.placeholder = "เลขบิล แล้ว Enter";
  btn.replaceWith(inp);
  inp.focus(); inp.select();
  let done = false;
  const finish = async (saveIt) => {
    if (done) return; done = true;
    const v = inp.value.trim();
    if (saveIt && v !== (o.express_doc_no || "")) {
      const { data, error } = await supabaseClient.rpc("so_set_bill", { p_order_id: id, p_bill_no: v });
      if (error) { soToast("บันทึกเลขบิลไม่สำเร็จ: " + error.message, "err"); }
      else { const n = Array.isArray(data) ? data[0] : data; Object.assign(o, { status: n.status, express_doc_no: n.express_doc_no }); soToast(v ? `ใส่เลขบิล ${v} แล้ว` : "ลบเลขบิลแล้ว"); }
    }
    renderBook(id);
  };
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    if (e.key === "Escape") { e.preventDefault(); finish(false); }
  });
  inp.addEventListener("blur", () => finish(true));
}

// -----------------------------------------------------
// ปุ่ม · คีย์ลัด
// -----------------------------------------------------
function bind() {
  $("keSale").addEventListener("change", () => {
    localStorage.setItem(LS_SALE, saleId());
    if (!shop) { $("keShopQ").focus(); }
  });

  const sq = $("keShopQ");
  sq.addEventListener("focus", () => { shopIdx = 0; renderShopAc(); });
  sq.addEventListener("input", () => { shopIdx = 0; renderShopAc(); });
  sq.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== sq) $("keShopAc").hidden = true; }, 150));
  sq.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); shopIdx = Math.min(shopIdx + 1, shopHits.length - 1); renderShopAc(); }
    if (e.key === "ArrowUp") { e.preventDefault(); shopIdx = Math.max(shopIdx - 1, 0); renderShopAc(); }
    if (e.key === "Enter" && !e.ctrlKey) { e.preventDefault(); if (shopHits[shopIdx]) pickShop(shopHits[shopIdx]); }
    if (e.key === "Escape") $("keShopAc").hidden = true;
  });
  $("keShopAc").addEventListener("mousedown", (e) => { const r = e.target.closest(".ke-o[data-i]"); if (r) { e.preventDefault(); pickShop(shopHits[Number(r.dataset.i)]); } });
  $("keShopPick").addEventListener("click", () => { clearShop(); $("keShopQ").focus(); });

  const pq = $("keProdQ");
  pq.addEventListener("focus", () => { if (!pending) { prodIdx = 0; renderProdAc(); } });
  pq.addEventListener("input", () => { pending = null; $("keEntryUnit").textContent = ""; $("keEntryName").textContent = ""; prodIdx = 0; renderProdAc(); });
  pq.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== pq || pending) $("keProdAc").hidden = true; }, 150));
  pq.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); prodIdx = Math.min(prodIdx + 1, prodHits.length - 1); renderProdAc(); }
    if (e.key === "ArrowUp") { e.preventDefault(); prodIdx = Math.max(prodIdx - 1, 0); renderProdAc(); }
    if (e.key === "Enter" && !e.ctrlKey) {
      e.preventDefault();
      if (e.shiftKey) return chooseFree(pq.value);
      if (pending) return $("keEntryQty").focus();
      if (prodHits[prodIdx]) return choose(prodHits[prodIdx]);
      if (!pq.value.trim()) return $("keNote").focus();
      soToast("ไม่พบสินค้านี้ · กด Shift+Enter เพื่อใส่เป็นข้อความ", "err");
    }
    if (e.key === "Escape") { resetEntry(); }
  });
  $("keProdAc").addEventListener("mousedown", (e) => { const r = e.target.closest(".ke-o[data-i]"); if (r) { e.preventDefault(); choose(prodHits[Number(r.dataset.i)]); } });
  $("keEntryQty").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.ctrlKey) { e.preventDefault(); commitEntry(); }
    if (e.key === "Escape") { e.preventDefault(); $("keProdQ").focus(); }
  });

  const lb = $("keLines");
  lb.addEventListener("input", (e) => {
    const tr = e.target.closest("tr[data-i]"); const f = e.target.dataset.f;
    if (tr && f) { lines[Number(tr.dataset.i)][f] = e.target.value; renderCamps(); }
  });
  lb.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.ctrlKey && e.target.matches("input")) { e.preventDefault(); $("keProdQ").focus(); }
  });
  lb.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-rm]");
    if (rm) { lines.splice(Number(rm.dataset.rm), 1); renderLines(); }
  });

  // กดปุ่มที่เลือกอยู่ซ้ำ = ยกเลิก (ยังไม่ระบุ)
  $("keDel").addEventListener("click", (e) => { const b = e.target.closest(".ke-chip"); if (b) setDelivery(b.dataset.d === delivery ? "" : b.dataset.d); });
  $("keInfo").addEventListener("click", (e) => { if (e.target.closest("#keLast")) pullLastOrder(); });
  $("keSave").addEventListener("click", save);
  $("keClear").addEventListener("click", async () => { if (editing) location.href = "/pages/orders/coord-entry.html"; else if (!lines.length || (await eaConfirm("ล้างใบนี้?", { type: "danger", okText: "ล้าง" }))) newOrder(); });
  $("keEditBar").addEventListener("click", (e) => { if (e.target.closest("#keCancelOrder")) cancelOrder(); });
  $("keNote").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.ctrlKey) { e.preventDefault(); $("keBill").focus(); } });
  $("keBill").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.ctrlKey) { e.preventDefault(); $("keSave").focus(); } });

  document.querySelectorAll("[data-bf]").forEach((b) => b.addEventListener("click", () => {
    bookFilter = b.dataset.bf;
    document.querySelectorAll("[data-bf]").forEach((x) => x.classList.toggle("on", x === b));
    renderBook();
  }));
  $("keBook").addEventListener("click", (e) => { const b = e.target.closest("[data-bill]"); if (b) editBill(b); });
  $("czSearch").addEventListener("input", () => renderBook());

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); save(); return; }
    if (e.key === "F2") { e.preventDefault(); $("keSale").focus(); return; }
    if (e.key === "F3") { e.preventDefault(); clearShop(); $("keShopQ").focus(); return; }
    if (e.ctrlKey && (e.key === "d" || e.key === "D")) { e.preventDefault(); if (shop) pullLastOrder(); return; }
    if (e.altKey && (e.key === "b" || e.key === "B")) { e.preventDefault(); bookFilter = "wait"; document.querySelectorAll("[data-bf]").forEach((x) => x.classList.toggle("on", x.dataset.bf === "wait")); renderBook(); $("keBook").querySelector("[data-bill]")?.click(); return; }
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
    if (!typing && e.key === "/") { e.preventDefault(); $("czSearch").focus(); }
    if (!typing && (e.key === "b" || e.key === "B")) location.href = "/pages/orders/coord-book.html";
  });
}

// -----------------------------------------------------
async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "salesCoordinator"]);
  me = await soLoadMe();
  if (!me) return;
  czInitShell(me);
  $("keDate").value = soToday();
  team = await czLoadTeam(me);
  await loadMaster();
  fillSales();
  bind();
  renderLines();
  const id = params.get("id");
  const shopParam = params.get("shop");   // มาจากหน้าข้อมูลร้าน "คีย์ใบให้ร้านนี้"
  const preShop = shopParam && shops.find((s) => String(s.id) === shopParam);
  if (id) await openEdit(id);
  else if (preShop) {
    if (preShop.sale_id && team.byId.get(String(preShop.sale_id))) $("keSale").value = String(preShop.sale_id);
    await pickShop(preShop);
  } else if (saleId()) $("keShopQ").focus(); else $("keSale").focus();
  await loadBook();
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
