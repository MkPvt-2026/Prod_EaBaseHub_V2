// =====================================================
// order-form.js — สร้าง / แก้ไข / ดู ใบสั่งซื้อ (ฝั่งเซล)
//
//   /pages/orders/order-form.html            → ใบใหม่
//   /pages/orders/order-form.html?id=...     → เปิดใบเดิม (แก้ได้ถ้าเป็นร่างหรือถูกตีกลับ)
//   /pages/orders/order-form.html?reorder=...→ ใบใหม่ โดยคัดลอกร้านและรายการจากใบเก่า
// =====================================================

const params = new URLSearchParams(location.search);
const orderIdParam = params.get("id");
const reorderParam = params.get("reorder");
const shopParam = params.get("shop");      // มาจากหน้า "ร้านของฉัน" → เลือกร้านไว้ให้

let me = null;
let order = null;          // ใบที่เปิดอยู่ (null = ใบใหม่ที่ยังไม่บันทึก)
let editable = true;
let reorderFromId = null;
let shopContact = null;    // ข้อมูลติดต่อร้านที่เซลอัปเดตไว้ (ตาราง shop_details)

let shops = [];
let categories = [];
let products = [];
let variants = [];
let lines = [];            // [{category_id, product_id, variant_id, qty, unit, note, express_code}]

const $ = (id) => document.getElementById(id);

// -----------------------------------------------------
// ข้อมูลหลัก
// -----------------------------------------------------
async function loadMasterData() {
  let shopQuery = supabaseClient.from("shops").select("*").eq("status", "Active").order("shop_name");
  if (me.role !== "admin") shopQuery = shopQuery.eq("sale_id", me.id);

  const [shopRes, catRes, prodRes, varRes] = await Promise.all([
    shopQuery,
    supabaseClient.from("categories").select("id, name").order("name"),
    supabaseClient.from("products").select("*").order("name"),
    supabaseClient.from("product_variants").select("*"),
  ]);

  if (shopRes.error) throw shopRes.error;
  shops = shopRes.data || [];
  categories = catRes.data || [];
  products = prodRes.data || [];
  // ตาราง variant อาจยังไม่มีข้อมูลหรือไม่มีสิทธิ์อ่าน: ไม่ถือเป็น error
  variants = (varRes.data || []).filter((v) => !v.status || String(v.status).toLowerCase() !== "inactive");
}

const byId = (list, id) => list.find((x) => String(x.id) === String(id));

function variantLabel(v) {
  if (!v) return "";
  const size = [v.length, v.width, v.thickness].filter((x) => x !== null && x !== undefined && x !== "").join("×");
  return [v.sku, v.brand, v.color, size, v.feature].filter(Boolean).join(" · ") || `รุ่น ${v.id}`;
}

// รหัส Express: เอาจากรุ่นก่อน ถ้าไม่มีใช้ของสินค้า (เว้นว่างได้ ประสานงานขายเติมทีหลัง)
function resolveExpressCode(productId, variantId) {
  const v = byId(variants, variantId);
  const p = byId(products, productId);
  return v?.express_code || p?.express_code || "";
}

function shopAddress(s) {
  return s?.address || s?.shop_address || s?.ship_address || "";
}

// -----------------------------------------------------
// หัวเอกสาร
// -----------------------------------------------------
function fillShopSelect(selectedId) {
  const sel = $("shopSelect");
  const opts = shops.map((s) =>
    `<option value="${soEsc(s.id)}">${soEsc(s.shop_name)}${s.province ? " · " + soEsc(s.province) : ""}</option>`);

  // ใบเก่าอาจเป็นร้านที่ตอนนี้ไม่ Active แล้ว: ใส่ไว้ให้เห็น
  if (selectedId && !byId(shops, selectedId) && order) {
    opts.unshift(`<option value="${soEsc(selectedId)}">${soEsc(order.shop_name)}</option>`);
  }
  sel.innerHTML = `<option value="">— เลือกร้านค้า —</option>` + opts.join("");
  if (selectedId) sel.value = String(selectedId);
}

async function onShopChange(prefillAddress = true) {
  const shopId = $("shopSelect").value;
  const s = byId(shops, shopId);
  $("province").value = s?.province || (order && String(order.shop_id) === shopId ? order.province || "" : "");
  if (prefillAddress && s) $("shipAddress").value = shopAddress(s);
  loadPastOrders();
  await loadShopContact(shopId, prefillAddress);
}

// ข้อมูลติดต่อที่เซลอัปเดตในหน้า "ร้านของฉัน" → ใช้ที่อยู่นี้ก่อน และแนบผู้ติดต่อไปกับใบสั่งซื้อ
async function loadShopContact(shopId, prefillAddress) {
  shopContact = null;
  renderShopContact();
  if (!shopId) return;
  try {
    const { data, error } = await supabaseClient
      .from("shop_details")
      .select("address, phone, contact_name, line_id, shipping")
      .eq("shop_id", shopId)
      .maybeSingle();
    if (error) throw error;
    if ($("shopSelect").value !== shopId) return;
    shopContact = data || null;
  } catch (e) {
    console.warn("loadShopContact:", e);
  }
  if (prefillAddress && editable && shopContact?.address) $("shipAddress").value = shopContact.address;
  renderShopContact();
}

function contactSnapshot() {
  const c = shopContact;
  if (!c) return null;
  const snap = {
    contact_name: c.contact_name || null,
    phone: c.phone || null,
    line_id: c.line_id || null,
    shipping: c.shipping || [],
  };
  return snap.contact_name || snap.phone || snap.line_id || snap.shipping.length ? snap : null;
}

function renderShopContact() {
  const box = $("shopContact");
  if (!box) return;
  const c = contactSnapshot() || (order && String(order.shop_id) === $("shopSelect").value ? order.extra?.shop_contact : null);
  if (!c) { box.hidden = true; box.innerHTML = ""; return; }
  const parts = [
    c.contact_name ? `<span>ผู้ติดต่อ <b>${soEsc(c.contact_name)}</b></span>` : "",
    c.phone ? `<span>โทร <a href="tel:${soEsc(String(c.phone).replace(/[^0-9+]/g, ""))}">${soEsc(c.phone)}</a></span>` : "",
    c.line_id ? `<span>LINE <b>${soEsc(c.line_id)}</b></span>` : "",
    (c.shipping || []).length ? `<span>ขนส่ง <b>${soEsc(c.shipping.join(", "))}</b></span>` : "",
  ].filter(Boolean);
  box.innerHTML = `<span class="so-sc-label">ข้อมูลร้าน</span>${parts.join("")}`;
  box.hidden = false;
}

async function loadPastOrders() {
  const sel = $("pastOrderSelect");
  const shopId = $("shopSelect").value;
  if (!shopId || !editable) {
    sel.innerHTML = `<option value="">เลือกร้านก่อน</option>`;
    sel.disabled = true;
    $("useOrderBtn").disabled = true;
    return;
  }
  const { data, error } = await supabaseClient
    .from("sales_orders")
    .select("id, order_no, order_date, status, sales_order_lines(count)")
    .eq("shop_id", shopId)
    .in("status", ["submitted", "processing", "keyed"])
    .order("order_date", { ascending: false })
    .limit(20);

  const list = (data || []).filter((o) => !order || o.id !== order.id);
  if (error || list.length === 0) {
    sel.innerHTML = `<option value="">ร้านนี้ยังไม่มีออเดอร์เก่า</option>`;
    sel.disabled = true;
    $("useOrderBtn").disabled = true;
    return;
  }
  sel.innerHTML = `<option value="">— เลือกออเดอร์เก่า —</option>` + list.map((o) =>
    `<option value="${o.id}">${soEsc(o.order_no)} · ${soDate(o.order_date)} · ${o.sales_order_lines?.[0]?.count ?? 0} รายการ</option>`).join("");
  sel.disabled = false;
  $("useOrderBtn").disabled = false;
}

// คัดลอกรายการจากใบเก่า (รหัส Express ใช้ของปัจจุบันก่อน ถ้าไม่มีใช้ของใบเก่า)
async function copyLinesFrom(orderId) {
  const { data, error } = await supabaseClient
    .from("sales_order_lines")
    .select("*")
    .eq("order_id", orderId)
    .order("sort_order");
  if (error) throw error;
  return (data || []).map((l) => ({
    category_id: l.category_id || byId(products, l.product_id)?.category_id || "",
    product_id: l.product_id || "",
    variant_id: l.variant_id || "",
    product_name: l.product_name,
    variant_label: l.variant_label,
    express_code: resolveExpressCode(l.product_id, l.variant_id) || l.express_code || "",
    qty: l.qty,
    unit: l.unit || "",
    note: l.note || "",
  }));
}

// -----------------------------------------------------
// รายการสินค้า
// -----------------------------------------------------
function blankLine() {
  return { category_id: "", product_id: "", variant_id: "", express_code: "", qty: "", unit: "", note: "" };
}

function optionList(list, selected, labelFn, placeholder) {
  return `<option value="">${placeholder}</option>` + list.map((x) =>
    `<option value="${soEsc(x.id)}" ${String(x.id) === String(selected) ? "selected" : ""}>${soEsc(labelFn(x))}</option>`).join("");
}

function renderLines() {
  const body = $("lineBody");
  $("lineCount").textContent = `${lines.length} รายการ`;

  if (!editable) {
    body.innerHTML = lines.length ? lines.map((l, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${soEsc(l.category_name || byId(categories, l.category_id)?.name || "-")}</td>
        <td class="so-strong">${soEsc(l.product_name || "-")}</td>
        <td>${soEsc(l.variant_label || "-")}</td>
        <td>${l.express_code ? `<span class="so-code">${soEsc(l.express_code)}</span>` : `<span class="so-muted">ยังไม่มีรหัส</span>`}</td>
        <td class="num">${soQty(l.qty)}</td>
        <td>${soEsc(l.unit || "")}</td>
        <td>${soEsc(l.note || "")}</td>
        <td></td>
      </tr>`).join("") : `<tr><td colspan="9" class="so-empty">ไม่มีรายการ</td></tr>`;
    return;
  }

  if (lines.length === 0) lines.push(blankLine());

  body.innerHTML = lines.map((l, i) => {
    const prodList = products.filter((p) => !l.category_id || String(p.category_id) === String(l.category_id));
    const varList = variants.filter((v) => String(v.product_id) === String(l.product_id));
    return `
      <tr data-i="${i}">
        <td data-label="#">${i + 1}</td>
        <td data-label="หมวดสินค้า"><select class="so-input sm" data-f="category_id">${optionList(categories, l.category_id, (c) => c.name, "ทุกหมวด")}</select></td>
        <td data-label="สินค้า *"><select class="so-input sm" data-f="product_id">${optionList(prodList, l.product_id, (p) => p.name, "— เลือกสินค้า —")}</select></td>
        <td data-label="รุ่น / ขนาด">${varList.length
          ? `<select class="so-input sm" data-f="variant_id">${optionList(varList, l.variant_id, variantLabel, "— ไม่ระบุ —")}</select>`
          : `<span class="so-muted">-</span>`}</td>
        <td data-label="รหัส Express">${l.express_code ? `<span class="so-code">${soEsc(l.express_code)}</span>` : `<span class="so-muted">${l.product_id ? "ยังไม่มีรหัส" : "-"}</span>`}</td>
        <td data-label="จำนวน *"><input class="so-input sm num" data-f="qty" type="number" min="0" step="any" inputmode="decimal" value="${soEsc(l.qty)}" /></td>
        <td data-label="หน่วย"><input class="so-input sm" data-f="unit" list="unitList" value="${soEsc(l.unit)}" /></td>
        <td data-label="หมายเหตุ"><input class="so-input sm" data-f="note" value="${soEsc(l.note)}" /></td>
        <td class="so-del-cell"><button class="so-icon-btn" data-del="${i}" title="ลบรายการ" type="button">✕</button></td>
      </tr>`;
  }).join("");
}

function onLineInput(e) {
  const tr = e.target.closest("tr[data-i]");
  const f = e.target.dataset.f;
  if (!tr || !f) return;
  const l = lines[Number(tr.dataset.i)];
  l[f] = e.target.value;

  if (f === "category_id") {
    const p = byId(products, l.product_id);
    if (p && l.category_id && String(p.category_id) !== String(l.category_id)) {
      l.product_id = ""; l.variant_id = ""; l.express_code = "";
    }
    renderLines();
  } else if (f === "product_id") {
    const p = byId(products, l.product_id);
    l.variant_id = "";
    if (p && !l.category_id) l.category_id = p.category_id ?? "";
    if (p?.unit && !l.unit) l.unit = p.unit;
    l.express_code = resolveExpressCode(l.product_id, "");
    renderLines();
  } else if (f === "variant_id") {
    l.express_code = resolveExpressCode(l.product_id, l.variant_id);
    renderLines();
  }
}

// -----------------------------------------------------
// บันทึก / ส่ง / ยกเลิก
// -----------------------------------------------------
function collect() {
  const shopId = $("shopSelect").value;
  const shop = byId(shops, shopId);
  const cleanLines = lines.filter((l) => l.product_id || l.qty);

  const errors = [];
  if (!shopId) errors.push("กรุณาเลือกร้านค้า");
  if (!$("orderDate").value) errors.push("กรุณาใส่วันที่สั่ง");
  if (cleanLines.length === 0) errors.push("กรุณาเพิ่มสินค้าอย่างน้อย 1 รายการ");
  cleanLines.forEach((l, i) => {
    if (!l.product_id) errors.push(`รายการที่ ${i + 1}: ยังไม่ได้เลือกสินค้า`);
    if (!(Number(l.qty) > 0)) errors.push(`รายการที่ ${i + 1}: จำนวนต้องมากกว่า 0`);
  });

  const header = {
    shop_id: String(shopId),
    shop_name: shop?.shop_name || order?.shop_name || "",
    province: $("province").value || null,
    ship_address: $("shipAddress").value.trim() || null,
    order_date: $("orderDate").value,
    delivery_date: $("deliveryDate").value || null,
    note: $("note").value.trim() || null,
    status: "draft",
  };
  // แนบข้อมูลติดต่อร้าน ณ วันที่สั่ง ให้ประสานงานขายเห็น (ไม่ทับข้อมูลอื่นใน extra)
  const snap = contactSnapshot();
  if (snap) header.extra = { ...(order?.extra || {}), shop_contact: snap };
  if (reorderFromId) header.reorder_from_id = reorderFromId;

  const rows = cleanLines.map((l, i) => {
    const p = byId(products, l.product_id);
    const v = byId(variants, l.variant_id);
    const c = byId(categories, l.category_id || p?.category_id);
    return {
      sort_order: i,
      category_id: c ? String(c.id) : (l.category_id ? String(l.category_id) : null),
      category_name: c?.name || l.category_name || null,
      product_id: l.product_id ? String(l.product_id) : null,
      product_name: p?.name || l.product_name || null,
      variant_id: l.variant_id ? String(l.variant_id) : null,
      variant_label: v ? variantLabel(v) : (l.variant_label || null),
      express_code: l.express_code || null,
      qty: Number(l.qty),
      unit: l.unit || null,
      note: l.note || null,
    };
  });

  return { errors, header, rows };
}

// ดึงจอลงเพื่อรีเฟรช: แก้ใบแล้วยังไม่ได้บันทึก → ถามก่อน (js/core/pull-refresh.js)
let savedForm = null;
const formNow = () => { const { header, rows } = collect(); return JSON.stringify([{ ...header, extra: null, reorder_from_id: null }, rows]); };
window.eaUnsaved = () => editable && savedForm !== null && formNow() !== savedForm;

async function save() {
  const { errors, header, rows } = collect();
  if (errors.length) {
    soToast(errors[0], "err");
    return null;
  }

  if (!order) {
    const { data, error } = await supabaseClient
      .from("sales_orders").insert({ ...header, sale_id: me.id, sale_name: me.name })
      .select().single();
    if (error) throw error;
    order = data;
  } else {
    const { data, error } = await supabaseClient
      .from("sales_orders").update(header).eq("id", order.id)
      .select().single();
    if (error) throw error;
    order = data;
    const del = await supabaseClient.from("sales_order_lines").delete().eq("order_id", order.id);
    if (del.error) throw del.error;
  }

  const ins = await supabaseClient
    .from("sales_order_lines")
    .insert(rows.map((r) => ({ ...r, order_id: order.id })));
  if (ins.error) throw ins.error;

  history.replaceState(null, "", `?id=${order.id}`);
  reorderFromId = null;
  savedForm = formNow();
  return order;
}

async function withBusy(btn, fn) {
  const all = document.querySelectorAll("#actionBar button");
  all.forEach((b) => (b.disabled = true));
  eaBusy.on(btn, btn.id === "submitBtn" ? "กำลังส่ง..." : "กำลังบันทึก...");
  try {
    await fn();
  } catch (err) {
    console.error(err);
    soToast(err.message || "บันทึกไม่สำเร็จ", "err");
  } finally {
    eaBusy.off(btn);
    all.forEach((b) => (b.disabled = false));
  }
}

async function onSaveDraft() {
  await withBusy($("saveDraftBtn"), async () => {
    if (await save()) {
      soToast(`บันทึกร่าง ${order.order_no} แล้ว`);
      renderHeaderState();
      loadHistory();
    }
  });
}

async function onSubmit() {
  await withBusy($("submitBtn"), async () => {
    if (!(await save())) return;
    await soChangeStatus(order.id, "submitted");
    soToast(`ส่ง ${order.order_no} ให้ประสานงานขายแล้ว`);
    setTimeout(() => (location.href = "/pages/orders/my-orders.html"), 900);
  });
}

async function onCancelOrder() {
  if (!order) return;
  if (!(await eaConfirm(`ยกเลิกใบสั่งซื้อ ${order.order_no} ?`, { type: "danger", okText: "ยกเลิกใบนี้", cancelText: "ไม่ยกเลิก" }))) return;
  await withBusy($("cancelOrderBtn"), async () => {
    await soChangeStatus(order.id, "cancelled", "เซลยกเลิก");
    soToast("ยกเลิกแล้ว");
    setTimeout(() => (location.href = "/pages/orders/my-orders.html"), 900);
  });
}

// -----------------------------------------------------
// สถานะของหน้า
// -----------------------------------------------------
function renderHeaderState() {
  const isOwner = !order || order.sale_id === me.id;
  editable = isOwner && (!order || order.status === "draft" || order.status === "returned");

  $("pageTitle").textContent = order ? `ใบสั่งซื้อ ${order.order_no}` : "สร้างใบสั่งซื้อใหม่";
  $("pageSub").textContent = order
    ? `สร้างเมื่อ ${soDateTime(order.created_at)}${order.sale_name ? " · " + order.sale_name : ""}`
    : "เลือกร้าน เลือกหมวด เลือกสินค้า แล้วใส่จำนวน";
  $("statusBox").innerHTML = "";
  $("statusBar").innerHTML = soStatusBar(order ? order.status : "draft");

  const rb = $("returnBanner");
  rb.hidden = !(order?.status === "returned");
  if (!rb.hidden) rb.innerHTML = `<strong>ประสานงานขายตีกลับใบนี้:</strong> ${soEsc(order.return_reason || "-")}<br/>แก้ไขแล้วกด "ส่งให้ประสานงานขาย" อีกครั้ง`;

  const kb = $("keyedBanner");
  kb.hidden = !(order?.status === "keyed");
  if (!kb.hidden) kb.innerHTML = `คีย์เข้า Express แล้ว เลขที่ <span class="so-code">${soEsc(order.express_doc_no)}</span> โดย ${soEsc(order.coordinator_name || "-")} เมื่อ ${soDateTime(order.keyed_at)}`;

  document.querySelectorAll("#shopSelect, #orderDate, #deliveryDate, #shipAddress, #note")
    .forEach((el) => (el.disabled = !editable));
  $("reorderBox").hidden = !editable;
  $("addLineBtn").hidden = !editable;
  $("saveDraftBtn").hidden = !editable;
  $("submitBtn").hidden = !editable;
  $("cancelOrderBtn").hidden = !(order && isOwner && ["draft", "submitted", "returned"].includes(order.status));
  $("actionBar").hidden = $("saveDraftBtn").hidden && $("cancelOrderBtn").hidden;
}

async function loadHistory() {
  if (!order) return;
  $("chatterBox").hidden = false;
  await soMountChatter($("chatter"), order, { toLabel: "ประสานงานขาย" });
}

// -----------------------------------------------------
// INIT
// -----------------------------------------------------
async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") {
    await protectPage(["admin", "sales", "manager", "user"]);
  }
  me = await soLoadMe();
  if (!me) return;

  // 21 ธ.ค. 69: เซลไม่ต้องคีย์ใบแล้ว ประสานงานขายคีย์ให้ → ใบใหม่/สั่งซ้ำ พาไปหน้าดูสถานะ
  // (เปิดใบเดิมด้วย ?id= ยังได้ เพื่อดูรายการ คุยกับประสานงาน และแก้ใบร่าง/ตีกลับที่ค้างจากระบบเดิม)
  if (!orderIdParam) {
    location.replace("/pages/orders/my-orders.html?new=1");
    return;
  }

  $("saleName").value = me.name;
  $("orderDate").value = soToday();

  await loadMasterData();

  if (orderIdParam) {
    const { data, error } = await supabaseClient.from("sales_orders").select("*").eq("id", orderIdParam).single();
    if (error || !data) throw new Error("ไม่พบใบสั่งซื้อนี้");
    order = data;
    // เปิดใบเดิม: ใช้รหัส Express ที่บันทึกไว้ในใบ ไม่ดึงใหม่
    const saved = await supabaseClient.from("sales_order_lines").select("*").eq("order_id", order.id).order("sort_order");
    lines = (saved.data || []).map((l) => ({ ...l, category_id: l.category_id || "", product_id: l.product_id || "", variant_id: l.variant_id || "" }));

    $("saleName").value = order.sale_name || me.name;
    fillShopSelect(order.shop_id);
    $("province").value = order.province || "";
    $("orderDate").value = order.order_date || soToday();
    $("deliveryDate").value = order.delivery_date || "";
    $("shipAddress").value = order.ship_address || "";
    $("note").value = order.note || "";
  } else if (reorderParam) {
    const { data } = await supabaseClient.from("sales_orders").select("*").eq("id", reorderParam).single();
    if (data) {
      reorderFromId = data.id;
      fillShopSelect(data.shop_id);
      await onShopChange(true);
      if (!$("shipAddress").value) $("shipAddress").value = data.ship_address || "";
      lines = await copyLinesFrom(data.id);
      soToast(`คัดลอกรายการจาก ${data.order_no} แล้ว`);
    } else {
      fillShopSelect("");
    }
  } else if (shopParam && byId(shops, shopParam)) {
    fillShopSelect(shopParam);
    await onShopChange(true);
  } else {
    fillShopSelect("");
  }
  if (orderIdParam && order) loadShopContact(String(order.shop_id), false);

  renderHeaderState();
  renderLines();
  savedForm = formNow();
  if (editable && $("shopSelect").value) loadPastOrders();
  loadHistory();

  $("shopSelect").addEventListener("change", () => onShopChange(true));
  $("lineBody").addEventListener("change", onLineInput);
  $("lineBody").addEventListener("input", (e) => {
    if (["qty", "unit", "note"].includes(e.target.dataset.f)) onLineInput(e);
  });
  $("lineBody").addEventListener("click", (e) => {
    const i = e.target.dataset.del;
    if (i === undefined) return;
    lines.splice(Number(i), 1);
    renderLines();
  });
  $("addLineBtn").addEventListener("click", () => {
    const last = lines[lines.length - 1];
    lines.push({ ...blankLine(), category_id: last?.category_id || "" });
    renderLines();
  });
  $("useOrderBtn").addEventListener("click", async () => {
    const id = $("pastOrderSelect").value;
    if (!id) return soToast("เลือกออเดอร์เก่าก่อน", "err");
    const hasData = lines.some((l) => l.product_id);
    if (hasData && !(await eaConfirm("แทนรายการปัจจุบันด้วยรายการจากใบเก่า?", { type: "warning", okText: "แทนที่" }))) return;
    lines = await copyLinesFrom(id);
    reorderFromId = id;
    renderLines();
    soToast("คัดลอกรายการแล้ว แก้จำนวนได้ก่อนส่ง");
  });
  $("saveDraftBtn").addEventListener("click", onSaveDraft);
  $("submitBtn").addEventListener("click", onSubmit);
  $("cancelOrderBtn").addEventListener("click", onCancelOrder);
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
