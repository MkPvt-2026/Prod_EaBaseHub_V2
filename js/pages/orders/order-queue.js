// =====================================================
// order-queue.js — คิวใบสั่งซื้อของประสานงานขาย (คอมพิวเตอร์เป็นหลัก · ธ.ค. 2569)
//
// จอเดียว 3 ช่อง: คิว (ซ้าย) · ใบที่เลือก (กลาง) · ข้อความกับเซล (ขวา)
// ขอบเขตคิว: ค่าเริ่มต้น = ใบของเซลที่ฉันดูแล (profiles.coordinator_id)
//   ?sale=<id>   เฉพาะเซลคนนั้น         ?coord=<id>  คิวของเพื่อน
//   ?coord=none  เซลที่ยังไม่มีผู้ดูแล     ?coord=all   ทุกคน
//   ?id=<id>     เปิดใบนั้นทันที (ลิงก์จากแจ้งเตือน)   ?tab=  ?q=
// คีย์ลัด: ↑↓/J K เลือกใบ · A รับงาน · C คัดลอกทั้งใบ · Space ติ๊กบรรทัด · E เลข Express
//          Ctrl+Enter ปิดใบ · R ตีกลับ · M ข้อความ · / ค้นหา · Esc ปิด
// =====================================================

let me = null;
let team = null;
let orders = [];
let scope = { kind: "mine" };
let currentTab = "submitted";
let openOrder = null;   // ใบที่เปิดอยู่ (ข้อมูลเต็ม)
let openLines = [];
let curLine = 0;        // บรรทัดที่กำลังคีย์ (สำหรับ Space)
let chatTab = "msg";
let chatData = { comments: [], events: [] };
let loadingDetail = 0;
let shopHist = null;     // ประวัติการสั่งของร้านในใบที่เปิดอยู่ { orders, ref, refLines, keyedCount }

const $ = (id) => document.getElementById(id);
const typing = () => /input|textarea|select/i.test(document.activeElement?.tagName || "");

// -----------------------------------------------------
// ติ๊กบรรทัดที่คีย์แล้ว (จำไว้ในเครื่องนี้)
// -----------------------------------------------------
const tickKey = (id) => `czTick:${id}`;
function getTicks(orderId) {
  try { return new Set(JSON.parse(localStorage.getItem(tickKey(orderId)) || "[]")); } catch { return new Set(); }
}
function setTicks(orderId, set) {
  try {
    if (set.size) localStorage.setItem(tickKey(orderId), JSON.stringify([...set]));
    else localStorage.removeItem(tickKey(orderId));
  } catch { /* ignore */ }
}

// -----------------------------------------------------
// ขอบเขต (เซลของฉัน / เซลคนเดียว / ของเพื่อน / ไม่มีผู้ดูแล / ทุกคน)
// -----------------------------------------------------
function defaultScope() { return { kind: (team.isAdmin || team.noCol) ? "all" : "mine" }; }
function scopeFromUrl() {
  const q = new URLSearchParams(location.search);
  if (q.get("sale")) return { kind: "sale", id: q.get("sale") };
  const c = q.get("coord");
  if (c === "none") return { kind: "none" };
  if (c === "all") return { kind: "all" };
  if (c && c !== me.id) return { kind: "coord", id: c };
  return defaultScope();
}
function scopeLabel(s) {
  if (s.kind === "all") return "ทุกคน";
  if (s.kind === "none") return "ยังไม่มีผู้ดูแล";
  if (s.kind === "coord") return `คิวของ ${czFirst(czName(team.byId.get(s.id)))}`;
  if (s.kind === "sale") return czFirst(czName(team.byId.get(s.id)));
  return "ของฉันทั้งหมด";
}
function syncUrl() {
  const q = new URLSearchParams(location.search);
  ["sale", "coord", "tab", "q"].forEach((k) => q.delete(k));
  if (scope.kind === "sale") q.set("sale", scope.id);
  if (scope.kind === "coord") q.set("coord", scope.id);
  if (scope.kind === "none") q.set("coord", "none");
  if (scope.kind === "all" && !(team.isAdmin || team.noCol)) q.set("coord", "all");
  if (openOrder) q.set("id", openOrder.id); else q.delete("id");
  history.replaceState(null, "", `${location.pathname}${q.toString() ? "?" + q : ""}`);
}
function setScope(s) {
  scope = s;
  syncUrl();
  renderAll();
}
const inScope = (o) => team.inScope(o, scope);

function renderScope() {
  const box = $("scope");
  if (team.noCol) { box.innerHTML = `<span class="lb">คิวรวม (ยังไม่ได้แบ่งเซลให้ประสานงาน)</span>`; return; }
  const openOf = (pred) => orders.filter((o) => o.status === "submitted" && pred(o)).length;
  const pills = [`<span class="lb">เซล</span>`];
  if (!team.isAdmin) {
    pills.push(`<button class="pill ${scope.kind === "mine" ? "on" : ""}" data-scope="mine" type="button">ของฉันทั้งหมด <i>${openOf((o) => team.inScope(o, { kind: "mine" }))}</i></button>`);
    team.mySales.forEach((s) => pills.push(
      `<button class="pill ${scope.kind === "sale" && scope.id === s.id ? "on" : ""}" data-scope="sale:${s.id}" type="button">${soEsc(czFirst(czName(s)))} <i>${openOf((o) => o.sale_id === s.id)}</i></button>`));
  } else {
    pills.push(`<button class="pill ${scope.kind === "all" ? "on" : ""}" data-scope="all" type="button">ทุกคน <i>${openOf(() => true)}</i></button>`);
  }
  // ขอบเขตอื่นที่เลือกอยู่ (ของเพื่อน / ไม่มีผู้ดูแล / ทุกคน / เซลนอกความดูแล)
  const foreign = scope.kind === "coord" || scope.kind === "none"
    || (scope.kind === "all" && !team.isAdmin)
    || (scope.kind === "sale" && !team.mySales.some((s) => s.id === scope.id));
  if (foreign) {
    pills.push(`<button class="pill on other" data-scope="${team.isAdmin ? "all" : "mine"}" type="button" title="กลับไปคิวของฉัน">${soEsc(scopeLabel(scope))} <i>${openOf(inScope)}</i> <span class="x">✕</span></button>`);
  }
  const opts = [
    ...team.coords.filter((c) => c.id !== me.id && team.isAdmin).map((c) => `<option value="coord:${c.id}">คิวของ ${soEsc(czName(c))} (${team.salesOf(c.id).length} เซล)</option>`),
    `<option value="none">เซลที่ยังไม่มีผู้ดูแล</option>`,
    team.isAdmin ? "" : `<option value="all">ทุกคนที่ฉันเห็น</option>`,
  ].join("");
  pills.push(`<select class="pill add" id="otherSel" aria-label="ดูคิวอื่น"><option value="">${team.isAdmin ? "+ เลือกคิว" : "+ คิวอื่น"}</option>${opts}</select>`);
  box.innerHTML = pills.join("");
}

// -----------------------------------------------------
// โหลด + แสดงรายการ
// -----------------------------------------------------
async function loadQueue() {
  orders = await czLoadOrders();
  fillProvince();
  renderAll();
  if (window.EaBadges) EaBadges.refresh();
}

function fillProvince() {
  const sel = $("provinceFilter"), cur = sel.value;
  const list = [...new Set(orders.map((o) => o.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
  sel.innerHTML = `<option value="">ทุกจังหวัด</option>` + list.map((p) => `<option value="${soEsc(p)}">${soEsc(p)}</option>`).join("");
  sel.value = list.includes(cur) ? cur : "";
}

function tabMatch(o, tab) {
  if (tab === "keyed") return o.status === "keyed" && czIsToday(o.keyed_at);
  return o.status === tab;
}
function visible() {
  const kw = $("searchInput").value.trim().toLowerCase();
  const prov = $("provinceFilter").value;
  const list = orders.filter((o) => {
    if (!kw && !inScope(o)) return false; // ค้นหา = ค้นทุกคิว ทุกสถานะ
    if (prov && o.province !== prov) return false;
    if (kw) return `${o.order_no} ${o.shop_name} ${o.sale_name} ${o.express_doc_no || ""}`.toLowerCase().includes(kw);
    return tabMatch(o, currentTab);
  });
  const t = (o) => (o.status === "keyed" ? o.keyed_at : o.status === "returned" ? o.updated_at : o.submitted_at) || o.updated_at || "";
  const newFirst = $("sortSel").value === "new" || !!kw || currentTab === "keyed" || currentTab === "returned";
  list.sort((a, b) => (newFirst ? (t(a) < t(b) ? 1 : -1) : (t(a) > t(b) ? 1 : -1)));
  return list;
}

function renderCounts() {
  const prov = $("provinceFilter").value;
  const base = orders.filter((o) => inScope(o) && (!prov || o.province === prov));
  ["submitted", "processing", "returned", "keyed"].forEach((s) => {
    const el = document.querySelector(`[data-cnt="${s}"]`);
    if (el) el.textContent = base.filter((o) => tabMatch(o, s)).length;
  });
  // แถบบน: ตัวเลขวันนี้ของขอบเขตที่เลือก
  const inToday = base.filter((o) => czIsToday(o.submitted_at)).length;
  const keyedToday = base.filter((o) => o.status === "keyed" && czIsToday(o.keyed_at));
  const waiting = base.filter((o) => o.status === "submitted").sort((a, b) => (a.submitted_at > b.submitted_at ? 1 : -1));
  const avgMin = keyedToday.length
    ? Math.round(keyedToday.reduce((s, o) => s + Math.max(0, new Date(o.keyed_at) - new Date(o.submitted_at || o.keyed_at)), 0) / keyedToday.length / 60000)
    : null;
  const fmtMin = (m) => (m < 60 ? `${m} นาที` : `${Math.floor(m / 60)} ชม. ${m % 60} น.`);
  $("today").innerHTML = `
    <span>วันนี้เข้ามา <b>${inToday}</b></span>
    <span>คีย์แล้ว <b>${keyedToday.length}</b></span>
    <span class="${waiting[0] && czWaitLong(waiting[0].submitted_at) ? "warn" : ""}">รอนานสุด <b>${waiting[0] ? czWait(waiting[0].submitted_at) : "-"}</b></span>
    <span class="x">เวลาคีย์เฉลี่ย <b>${avgMin == null ? "-" : fmtMin(avgMin)}</b></span>`;
}

function renderRows() {
  const list = visible();
  const box = $("rows");
  const kw = $("searchInput").value.trim();
  if (!list.length) {
    box.innerHTML = `<div class="empty">${kw ? "ไม่พบใบที่ค้นหา" : "ไม่มีใบในสถานะนี้"}</div>`;
    return;
  }
  box.innerHTML = list.map((o) => {
    let right;
    if (o.status === "submitted") right = `<span class="wait ${czWaitLong(o.submitted_at) ? "o" : ""}">รอ ${czWait(o.submitted_at)}</span>`;
    else if (o.status === "keyed") right = `<span class="wait">${czTime(o.keyed_at)}</span>`;
    else right = `<span class="wait">${czTime(o.updated_at)}</span>`;
    let tail = "";
    if (o.status === "processing") {
      tail = `<span class="sp"></span><span class="who"><i>${czInitial(o.coordinator_name)}</i>${o.coordinator_id === me.id ? "คุณกำลังคีย์" : soEsc(czFirst(o.coordinator_name)) + " กำลังคีย์"}</span>`;
    } else if (kw || o.status === "keyed") {
      tail = `<span class="sp"></span><span class="st ${o.status}">${o.status === "keyed" ? soEsc(o.express_doc_no || "คีย์แล้ว") : soEsc(SO_STATUS[o.status]?.label || o.status)}</span>`;
    }
    const due = o.delivery_date && o.status === "submitted" ? `<span class="chip y">ต้องการ ${soDate(o.delivery_date)}</span>` : "";
    return `<div class="row ${openOrder?.id === o.id ? "on" : ""}" data-id="${o.id}">
      <span class="no mono">${soEsc(o.order_no)}</span>${right}
      <span class="shop">${soEsc(o.shop_name || "-")}</span>
      <div class="meta">${soEsc([o.province, czFirst(o.sale_name), `${czLineCount(o)} รายการ`].filter(Boolean).join(" · "))} ${due} ${tail}</div>
    </div>`;
  }).join("");
}

function renderAll() {
  renderScope();
  renderCounts();
  renderRows();
}

// -----------------------------------------------------
// รายละเอียดใบ
// -----------------------------------------------------
async function openDetail(id, { keepChat } = {}) {
  const token = ++loadingDetail;
  const [oRes, lRes] = await Promise.all([
    supabaseClient.from("sales_orders").select("*").eq("id", id).single(),
    supabaseClient.from("sales_order_lines").select("*").eq("order_id", id).order("sort_order"),
  ]);
  if (token !== loadingDetail) return; // ผู้ใช้เลือกใบอื่นไปแล้ว
  if (oRes.error || !oRes.data) return soToast("ไม่พบใบสั่งซื้อนี้", "err");
  openOrder = oRes.data;
  openLines = lRes.data || [];
  const i = orders.findIndex((o) => o.id === id);
  if (i >= 0) orders[i] = { ...orders[i], ...openOrder };

  const ticks = getTicks(id);
  curLine = openLines.findIndex((l) => !ticks.has(l.id));
  if (curLine < 0) curLine = 0;
  chatData = { comments: [], events: [] };
  shopHist = null;

  $("work").classList.remove("no-order");
  if (!keepChat) $("work").classList.remove("chat-open");
  renderDetail();
  renderRows();
  loadChat();
  loadShopHistory(token);
  syncUrl();
  document.querySelector(`.row[data-id="${id}"]`)?.scrollIntoView({ block: "nearest" });
}

function statusBar(st) {
  if (st === "returned") return `<div class="sbar"><span class="d">ส่งแล้ว</span><span class="c w">ตีกลับให้แก้</span><span>คีย์เข้า Express แล้ว</span></div>`;
  if (st === "cancelled") return `<div class="sbar"><span class="c">ยกเลิกแล้ว</span></div>`;
  const steps = [["submitted", "ส่งแล้ว รอคีย์"], ["processing", "กำลังคีย์"], ["keyed", "คีย์เข้า Express แล้ว"]];
  const idx = steps.findIndex(([k]) => k === st);
  return `<div class="sbar">${steps.map(([k, l], n) => `<span class="${n < idx ? "d" : ""} ${n === idx ? "c" : ""} ${n === idx && k === "keyed" ? "k" : ""}">${l}</span>`).join("")}</div>`;
}

function renderDetail() {
  const o = openOrder;
  const c = o.extra?.shop_contact || {};
  $("dNo").textContent = o.order_no || "-";
  $("dShop").textContent = o.shop_name || "";
  $("dBar").innerHTML = statusBar(o.status);

  // ปุ่มบน
  const acts = [];
  if (o.status === "submitted" || o.status === "processing") acts.push(`<button class="btn r" data-act="return" type="button">ตีกลับให้เซล <span class="kbd">R</span></button>`);
  if (o.status === "processing") acts.push(`<button class="btn g" data-act="release" type="button">คืนเข้าคิว</button>`);
  acts.push(`<span class="sp"></span>`);
  acts.push(`<button class="btn g chatlink" data-act="chat" type="button">💬 ข้อความ</button>`);
  if (o.status === "processing") acts.push(`<span class="pm">${o.coordinator_id === me.id ? "รับงานโดยคุณ" : `${soEsc(o.coordinator_name || "คนอื่น")} กำลังคีย์`}</span>`);
  const owner = team.ownerOf(o.sale_id);
  if (!team.noCol && !team.isAdmin && owner !== me.id) {
    acts.push(`<span class="pm">· ${owner ? "เซลของ " + soEsc(czFirst(czName(team.byId.get(owner)))) : "เซลยังไม่มีผู้ดูแล"}</span>`);
  }
  $("dActs").innerHTML = acts.join("");

  // ร้านค้า · จัดส่ง
  const kv = (k, v, copy) => (v ? `<dt>${k}</dt><dd><span>${v}</span>${copy ? ` <button class="cp" type="button" data-copy="${soEsc(copy)}" title="คัดลอก">⧉</button>` : ""}</dd>` : "");
  const phone = c.phone ? String(c.phone) : "";
  $("dShopInfo").innerHTML = [
    kv("ร้าน", `<b>${soEsc(o.shop_name || "-")}</b>`, o.shop_name),
    kv("จังหวัด", soEsc(o.province || "")),
    kv("ที่อยู่จัดส่ง", soEsc(o.ship_address || ""), o.ship_address),
    kv("ผู้ติดต่อ", soEsc([c.contact_name, phone].filter(Boolean).join(" · ")), phone || c.contact_name),
    kv("LINE", soEsc(c.line_id || "")),
    kv("ขนส่งประจำ", soEsc((c.shipping || []).join(", "))),
  ].join("");

  // ใบสั่งซื้อ
  const sale = team.byId.get(o.sale_id);
  $("dOrderInfo").innerHTML = [
    kv("เซล", soEsc([o.sale_name || czName(sale), sale?.area].filter(Boolean).join(" · "))),
    kv("วันที่สั่ง", `${soDate(o.order_date)}${o.submitted_at ? " · ส่ง " + czTime(o.submitted_at) : ""}`),
    kv("ต้องการรับของ", o.delivery_date ? soDate(o.delivery_date) : "-"),
    o.express_doc_no ? kv("เลขที่ Express", `<b class="mono">${soEsc(o.express_doc_no)}</b>`, o.express_doc_no) : "",
  ].join("");
  $("dNotes").innerHTML =
    `<div id="dChips"></div>` +
    (o.note ? `<div class="note">หมายเหตุเซล: ${soEsc(o.note)}</div>` : "") +
    (o.status === "returned" && o.return_reason ? `<div class="note r">เหตุผลที่ตีกลับ: ${soEsc(o.return_reason)}</div>` : "");

  renderShopHistory();
  renderLines();
  renderClose();
}

// -----------------------------------------------------
// ประวัติการสั่งของร้านนี้ (ใบก่อนหน้า + ข้อมูลประจำร้าน)
// ประสานงานดูแลร้านหลายร้อยร้าน จำไม่ได้ว่า "แบบเดิม" คืออะไร
// -----------------------------------------------------
const HIST_LIMIT = 8;
const lineKey = (l) => (l.express_code || l.variant_id || l.product_id || `${l.product_name}|${l.variant_label}`).toString().trim().toLowerCase();

async function loadShopHistory(token) {
  const o = openOrder;
  if (!o?.shop_id) return;
  const { data, error } = await supabaseClient.from("sales_orders")
    .select("id, order_no, status, order_date, submitted_at, keyed_at, express_doc_no, reorder_from_id, extra")
    .eq("shop_id", o.shop_id).neq("id", o.id)
    .in("status", ["submitted", "processing", "returned", "keyed"])
    .order("order_date", { ascending: false }).limit(HIST_LIMIT);
  if (token !== loadingDetail || error) return;
  const list = data || [];
  const { count } = await supabaseClient.from("sales_orders").select("id", { count: "exact", head: true })
    .eq("shop_id", o.shop_id).eq("status", "keyed");
  // รหัสร้าน (shop_code) จากตารางร้าน · ถ้าไม่มีสิทธิ์อ่านก็ข้ามไป
  const shopRes = await supabaseClient.from("shops").select("shop_code").eq("id", o.shop_id).maybeSingle();
  let lines = [];
  if (list.length) {
    const r = await supabaseClient.from("sales_order_lines")
      .select("order_id, sort_order, express_code, product_id, variant_id, product_name, variant_label, qty, unit")
      .in("order_id", list.map((x) => x.id)).order("sort_order");
    lines = r.data || [];
  }
  if (token !== loadingDetail) return;
  list.forEach((x) => { x.lines = lines.filter((l) => l.order_id === x.id); });
  // ใบอ้างอิง: ใบที่เซลกด "สั่งซ้ำ" มา ถ้าไม่มีใช้ใบล่าสุดที่คีย์แล้ว
  const ref = list.find((x) => x.id === o.reorder_from_id) || list.find((x) => x.status === "keyed") || null;
  shopHist = { shopCode: shopRes?.data?.shop_code || "", orders: list, ref, refByReorder: !!(ref && ref.id === o.reorder_from_id), keyedCount: count ?? list.filter((x) => x.status === "keyed").length };
  renderShopHistory();
  renderLines();
}

function histCompare(l) {
  const prev = shopHist.ref.lines.find((x) => lineKey(x) === lineKey(l));
  if (!prev) return `<span class="same nw">ใหม่</span>`;
  if (Number(prev.qty) === Number(l.qty)) return `<span class="same eq">เท่าเดิม</span>`;
  return `<span class="same df">เดิม ${soQty(prev.qty)}</span>`;
}

function mostCommon(arr) {
  const m = new Map();
  arr.filter(Boolean).forEach((v) => m.set(v, (m.get(v) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0] || null;
}

function renderShopHistory() {
  const o = openOrder;
  const h = shopHist;
  const box = $("dHist");
  const has = !!(h && h.orders.length);
  $("dStdCard").hidden = !has;
  $("dCards").classList.toggle("three", has);
  $("dHistTh").hidden = !(h && h.ref);
  $("dHistTh").textContent = h?.ref ? `ประวัติการสั่ง (${soDate(h.ref.order_date)})` : "ประวัติการสั่ง";
  box.hidden = !has;

  // ป้ายสรุปในการ์ดใบสั่งซื้อ
  const chips = [];
  if (h?.ref && h.refByReorder) chips.push(`<button class="chip" type="button" data-hist-open="${h.ref.id}">สร้างจากใบ <b class="mono">${soEsc(h.ref.order_no)}</b></button>`);
  if (o.note && /เดิม/.test(o.note) && h?.ref) chips.push(`<span class="chip">เซลอ้างถึง <b>แบบเดิม</b> · ดูประวัติการสั่งด้านล่าง</span>`);
  const chipBox = document.getElementById("dChips");
  if (chipBox) chipBox.innerHTML = chips.length ? `<div class="chips">${chips.join("")}</div>` : "";
  if (!has) { box.innerHTML = ""; return; }

  // ร้านนี้ปกติ
  const keyed = h.orders.filter((x) => x.status === "keyed");
  const ship = mostCommon(h.orders.flatMap((x) => x.extra?.shop_contact?.shipping || []));
  const lastKeyed = keyed[0];
  const dates = keyed.map((x) => new Date(x.order_date).getTime()).filter((t) => !isNaN(t));
  let every = "";
  if (dates.length >= 2) {
    const gap = (dates[0] - dates[dates.length - 1]) / (dates.length - 1) / 864e5;
    every = gap >= 1 ? `~${Math.round(gap)} วัน` : "";
  }
  const kv = (k, v, copy) => (v ? `<dt>${k}</dt><dd><span>${v}</span>${copy ? ` <button class="cp" type="button" data-copy="${soEsc(copy)}" title="คัดลอก">⧉</button>` : ""}</dd>` : "");
  $("dStdSub").textContent = `· จากใบที่คีย์แล้ว ${h.keyedCount} ใบ`;
  $("dStd").innerHTML = [
    h.shopCode ? kv("รหัสร้าน", `<b class="mono">${soEsc(h.shopCode)}</b>`, h.shopCode) : "",
    ship ? kv("ขนส่ง", `${soEsc(ship[0])}<span class="src">· ${ship[1]} ใบ</span>`) : "",
    lastKeyed?.express_doc_no ? kv("Express ล่าสุด", `<b class="mono">${soEsc(lastKeyed.express_doc_no)}</b><span class="src">· ดูราคาเดิม</span>`, lastKeyed.express_doc_no) : "",
    lastKeyed ? kv("สั่งล่าสุด", soDate(lastKeyed.order_date)) : "",
    every ? kv("สั่งทุก", every) : "",
  ].join("");

  // ตารางใบก่อนหน้า
  let summary = "";
  if (h.ref) {
    const cnt = { eq: 0, df: 0, nw: 0 };
    openLines.forEach((l) => {
      const p = h.ref.lines.find((x) => lineKey(x) === lineKey(l));
      cnt[!p ? "nw" : Number(p.qty) === Number(l.qty) ? "eq" : "df"]++;
    });
    summary = `เทียบกับใบนี้: เหมือนเดิม ${cnt.eq} · เปลี่ยนจำนวน ${cnt.df} · ใหม่ ${cnt.nw}`;
  }
  const items = (x) => x.lines.map((l) => `${[l.product_name, l.variant_label].filter(Boolean).join(" ")} ×${soQty(l.qty)}`).join(" · ") || "-";
  const st = (x) => x.status === "keyed" ? "คีย์แล้ว" : (SO_STATUS[x.status]?.label || x.status);
  const SHOW = 3;
  const rows = h.orders.map((x, i) => `<div class="hrow ${h.ref && x.id === h.ref.id ? "ref" : ""} ${i >= SHOW ? "more" : ""}">
      <a class="mono" href="#" data-hist-open="${x.id}" title="เปิดใบนี้">${soEsc(x.order_no || "-")}</a>
      <span>${soDate(x.order_date)} · ${soEsc(st(x))}</span>
      <span class="mono">${x.express_doc_no ? `Express ${soEsc(x.express_doc_no)} <button class="cp" type="button" data-copy="${soEsc(x.express_doc_no)}" title="คัดลอก">⧉</button>` : `<span class="pm">-</span>`}</span>
      <span class="it" title="${soEsc(items(x))}">${soEsc(items(x))}</span>
      <span class="x">${h.ref && x.id === h.ref.id ? (h.refByReorder ? "ใบที่เซลอ้าง" : "ใช้เทียบ") : `${x.lines.length} รายการ`}</span>
    </div>`).join("");
  box.innerHTML = `<div class="hh"><h3>ประวัติการสั่งของร้านนี้</h3><span class="pm">${summary}</span><span class="sp"></span>
      ${h.orders.length > SHOW ? `<button class="btn g" type="button" data-hist-all>ดูประวัติการสั่งทั้งหมด ${h.orders.length} ใบ</button>` : ""}</div>${rows}`;
}

const canEditCodes = () => openOrder && ["submitted", "processing"].includes(openOrder.status);

function renderLines() {
  const ticks = getTicks(openOrder.id);
  const tickable = openOrder.status === "processing";
  const done = openLines.filter((l) => ticks.has(l.id)).length;
  $("dLineTitle").textContent = `รายการสินค้า ${openLines.length}`;
  $("dProg").innerHTML = tickable && openLines.length
    ? `คีย์แล้ว ${done}/${openLines.length} <span class="bar"><i style="width:${Math.round(done / openLines.length * 100)}%"></i></span>` : "";
  const editCodes = canEditCodes();
  $("dLines").innerHTML = openLines.map((l, i) => {
    const on = ticks.has(l.id);
    const code = l.express_code
      ? `<button class="code mono" type="button" data-code="${soEsc(l.express_code)}" data-i="${i}" title="คลิกเพื่อคัดลอก">${soEsc(l.express_code)} <small>⧉</small></button>`
      : editCodes
        ? `<input class="miss" data-code-line="${l.id}" placeholder="+ ใส่รหัส Express" title="พิมพ์รหัสแล้วกด Enter" />`
        : `<span class="pm">ไม่มีรหัส</span>`;
    return `<tr class="${on ? "done" : ""} ${tickable && i === curLine ? "cur" : ""}">
      <td>${tickable ? `<button class="tick ${on ? "on" : ""}" type="button" data-tick="${l.id}" aria-label="ติ๊กบรรทัด ${i + 1}">${on ? "✓" : ""}</button>` : ""}</td>
      <td class="pm">${i + 1}</td>
      <td>${code}</td>
      <td><div class="pn">${soEsc(l.product_name || "-")}</div><div class="pm">${soEsc([l.category_name, l.variant_label].filter(Boolean).join(" · "))}</div></td>
      <td class="num qty">${soQty(l.qty)}</td>
      <td>${soEsc(l.unit || "")}</td>
      ${shopHist?.ref ? `<td>${histCompare(l)}</td>` : ""}
      <td class="pm">${soEsc(l.note || "")}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="${shopHist?.ref ? 8 : 7}" class="pm" style="text-align:center;padding:20px">ไม่มีรายการ</td></tr>`;
}

function renderClose() {
  const o = openOrder;
  const box = $("dClose");
  const missing = openLines.filter((l) => !l.express_code).length;
  const warn = missing ? `<span class="sp"></span><span class="pm">⚠ ยังไม่มีรหัส ${missing} รายการ</span>` : "";
  if (o.status === "submitted") {
    box.innerHTML = `<span class="lbl">ใบนี้ยังไม่มีคนรับ</span><button class="btn p big" data-act="processing" type="button">รับงาน <span class="kbd">A</span></button>${warn}`;
  } else if (o.status === "processing") {
    box.innerHTML = `<span class="lbl">ปิดใบ</span>
      <input id="expressDocNo" class="inp mono" placeholder="เลขที่เอกสาร Express" autocomplete="off" />
      <button class="btn p big" data-act="keyed" type="button">✓ คีย์เสร็จแล้ว <span class="kbd">Ctrl+Enter</span></button>${warn}`;
  } else if (o.status === "keyed") {
    box.innerHTML = `<span class="lbl">คีย์เข้า Express แล้ว</span><b class="mono">${soEsc(o.express_doc_no || "-")}</b><span class="pm">${czTime(o.keyed_at)}${o.coordinator_name ? " · " + soEsc(o.coordinator_name) : ""}</span>`;
  } else if (o.status === "returned") {
    box.innerHTML = `<span class="lbl">รอเซลแก้ไขแล้วส่งใหม่</span>`;
  } else {
    box.innerHTML = `<span class="lbl">${soEsc(SO_STATUS[o.status]?.label || o.status)}</span>`;
  }
}

// -----------------------------------------------------
// คัดลอก / ติ๊ก
// -----------------------------------------------------
function copyLine(i) {
  const l = openLines[i];
  if (!l?.express_code) return;
  curLine = i;
  soCopy(l.express_code, `คัดลอก ${l.express_code} แล้ว · บรรทัด ${i + 1}/${openLines.length}`);
  renderLines();
  const btn = document.querySelector(`#dLines .code[data-i="${i}"]`);
  if (btn) { btn.classList.add("just"); btn.querySelector("small").textContent = "คัดลอกแล้ว"; }
}
function copyAll(withQty) {
  if (!openLines.length) return;
  const missing = openLines.filter((l) => !l.express_code).length;
  soCopy(soExpressText(openLines, withQty),
    `คัดลอก ${openLines.length - missing} ${withQty ? "รายการแล้ว (รหัส จำนวน หน่วย)" : "รหัสแล้ว"}${missing ? ` · ข้าม ${missing} รายการที่ไม่มีรหัส` : ""}`);
}
function toggleTick(lineId, advance) {
  if (openOrder?.status !== "processing") return;
  const t = getTicks(openOrder.id);
  if (t.has(lineId)) t.delete(lineId); else t.add(lineId);
  setTicks(openOrder.id, t);
  if (advance) {
    const next = openLines.findIndex((l, i) => i > curLine && !t.has(l.id));
    const first = openLines.findIndex((l) => !t.has(l.id));
    curLine = next >= 0 ? next : first >= 0 ? first : curLine;
  }
  renderLines();
  if (openLines.length && openLines.every((l) => t.has(l.id))) soToast("ติ๊กครบทุกบรรทัดแล้ว ใส่เลขที่ Express แล้วกด Ctrl+Enter");
}

async function saveLineCode(lineId, code) {
  const { error } = await supabaseClient.from("sales_order_lines").update({ express_code: code }).eq("id", lineId);
  if (error) return soToast("บันทึกรหัสไม่สำเร็จ: " + error.message, "err");
  const l = openLines.find((x) => x.id === lineId);
  if (l) l.express_code = code;
  renderLines();
  renderClose();
  soToast("บันทึกรหัสแล้ว");
}

// -----------------------------------------------------
// เปลี่ยนสถานะ
// -----------------------------------------------------
async function act(kind) {
  const o = openOrder;
  if (!o) return;
  try {
    if (kind === "chat") {
      $("work").classList.toggle("chat-open");
      if ($("work").classList.contains("chat-open")) $("chatText").focus();
      return;
    }
    if (kind === "return") {
      if (["submitted", "processing"].includes(o.status)) openReturn();
      return;
    }
    if (kind === "processing") {
      if (o.status !== "submitted") return;
      await soChangeStatus(o.id, "processing");
      soToast(`รับงาน ${o.order_no} แล้ว`);
    } else if (kind === "release") {
      if (o.status !== "processing") return;
      await soChangeStatus(o.id, "submitted", "คืนเข้าคิว");
      soToast("คืนเข้าคิวแล้ว");
    } else if (kind === "keyed") {
      if (o.status !== "processing") return;
      const inp = $("expressDocNo");
      const docNo = (inp?.value || "").trim();
      if (!docNo) { inp?.focus(); return soToast("กรุณาใส่เลขที่เอกสาร Express", "err"); }
      const before = visible();
      const idx = before.findIndex((x) => x.id === o.id);
      await soChangeStatus(o.id, "keyed", null, docNo);
      setTicks(o.id, new Set());
      soToast(`ปิด ${o.order_no} แล้ว · Express ${docNo}`);
      // ไปใบถัดไปในรายการเดิม
      await loadQueue();
      const after = visible();
      const next = after[Math.min(Math.max(idx, 0), after.length - 1)];
      if (next) return openDetail(next.id, { keepChat: true });
      // ไม่มีใบที่กำลังคีย์เหลือ → ไปใบแรกที่รอคีย์
      if (currentTab === "processing" && !$("searchInput").value.trim()) {
        currentTab = "submitted";
        document.querySelectorAll("#tabs .tab").forEach((x) => x.classList.toggle("on", x.dataset.tab === currentTab));
        renderRows();
        const first = visible()[0];
        if (first) return openDetail(first.id, { keepChat: true });
      }
      return closeDetail();
    }
    await loadQueue();
    await openDetail(o.id, { keepChat: true });
  } catch (err) {
    console.error(err);
    soToast(err.message, "err");
  }
}

// กล่องตีกลับ
function openReturn() {
  const o = openOrder;
  $("retTitle").textContent = `ตีกลับ ${o.order_no} ให้เซลแก้ไข`;
  $("retSub").textContent = `${o.sale_name || "เซล"} ได้รับแจ้งเตือนพร้อมเหตุผลนี้ ใบจะกลับไปเป็น “ตีกลับให้แก้”`;
  $("retText").value = "";
  document.querySelectorAll("#retReasons button").forEach((b) => b.classList.remove("on"));
  $("retModal").hidden = false;
  setTimeout(() => $("retText").focus(), 30);
}
function closeReturn() { $("retModal").hidden = true; }
async function confirmReturn() {
  const reason = $("retText").value.trim();
  if (!reason) { $("retText").focus(); return soToast("กรุณาใส่เหตุผล", "err"); }
  const o = openOrder;
  $("retOk").disabled = true;
  try {
    await soChangeStatus(o.id, "returned", reason);
    closeReturn();
    soToast(`ตีกลับ ${o.order_no} ให้เซลแล้ว`);
    await loadQueue();
    await openDetail(o.id, { keepChat: true });
  } catch (err) {
    soToast(err.message, "err");
  } finally { $("retOk").disabled = false; }
}

function closeDetail() {
  loadingDetail++;
  openOrder = null;
  openLines = [];
  $("work").classList.add("no-order");
  $("work").classList.remove("chat-open");
  syncUrl();
  renderRows();
}

// -----------------------------------------------------
// ข้อความ + ประวัติ
// -----------------------------------------------------
async function loadChat() {
  const o = openOrder;
  if (!o) return;
  const [ev, cm] = await Promise.all([
    supabaseClient.from("sales_order_events").select("*").eq("order_id", o.id).order("created_at", { ascending: false }),
    supabaseClient.from("sales_order_comments").select("*").eq("order_id", o.id).order("created_at", { ascending: false }),
  ]);
  if (openOrder?.id !== o.id) return;
  chatData = { events: ev.data || [], comments: cm.data || [] };
  const n = chatData.comments.length;
  $("ctMsg").textContent = `ข้อความ${n ? " " + n : ""}`;
  const cl = document.querySelector('#dActs [data-act="chat"]');
  if (cl) cl.textContent = `💬 ข้อความ${n ? " " + n : ""}`;
  renderFeed();
}
function renderFeed() {
  const feed = $("feed");
  $("compose").hidden = chatTab !== "msg";
  document.querySelectorAll(".chat .ch [data-ctab]").forEach((b) => b.classList.toggle("on", b.dataset.ctab === chatTab));
  if (chatTab === "msg") {
    feed.innerHTML = chatData.comments.length ? chatData.comments.map((c) => {
      const mine = c.author_id === me.id;
      return `<div class="it"><div class="av ${mine ? "" : "g"}">${czInitial(c.author_name)}</div>
        <div><div class="m"><b>${soEsc(c.author_name || "-")}${mine ? " (คุณ)" : ""}</b> · ${czTime(c.created_at)}</div>
        <div class="bub ${mine ? "me" : ""}">${soEsc(c.body).replace(/\n/g, "<br/>")}</div></div></div>`;
    }).join("") : `<div class="empty">ยังไม่มีข้อความ พิมพ์ถามเซลได้ที่ช่องด้านบน</div>`;
  } else {
    feed.innerHTML = chatData.events.length ? chatData.events.map((e) => `
      <div class="it"><div class="av">${czInitial(e.actor_name)}</div><div>
        <div class="m"><b>${soEsc(e.actor_name || "-")}</b> · ${czTime(e.created_at)}</div>
        <div style="margin-top:3px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          ${e.from_status ? `<span class="st ${e.from_status}">${soEsc(SO_STATUS[e.from_status]?.label || e.from_status)}</span> →` : ""}
          <span class="st ${e.to_status}">${soEsc(SO_STATUS[e.to_status]?.label || e.to_status)}</span></div>
        ${e.comment ? `<div class="pm" style="margin-top:3px">${soEsc(e.comment)}</div>` : ""}
      </div></div>`).join("") : `<div class="empty">ยังไม่มีประวัติ</div>`;
  }
}
async function sendChat() {
  const body = $("chatText").value.trim();
  if (!body || !openOrder) return;
  $("chatSend").disabled = true;
  const { error } = await supabaseClient.rpc("so_add_comment", { p_order_id: openOrder.id, p_body: body });
  $("chatSend").disabled = false;
  if (error) return soToast(error.message, "err");
  $("chatText").value = "";
  chatTab = "msg";
  loadChat();
}

// -----------------------------------------------------
// คีย์ลัด (ใช้ e.code → ใช้ได้ทั้งแป้นไทย/อังกฤษ)
// -----------------------------------------------------
function moveSel(d) {
  const list = visible();
  if (!list.length) return;
  const i = openOrder ? list.findIndex((o) => o.id === openOrder.id) : -1;
  const n = i < 0 ? (d > 0 ? 0 : list.length - 1) : Math.min(list.length - 1, Math.max(0, i + d));
  if (list[n] && list[n].id !== openOrder?.id) openDetail(list[n].id, { keepChat: true });
}
function onKey(e) {
  if (!$("retModal").hidden) {
    if (e.key === "Escape") closeReturn();
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confirmReturn(); }
    return;
  }
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    if (document.activeElement === $("chatText")) { e.preventDefault(); sendChat(); return; }
    if (openOrder?.status === "processing") { e.preventDefault(); act("keyed"); }
    return;
  }
  if (e.key === "Escape") {
    if (typing()) { document.activeElement.blur(); return; }
    if ($("work").classList.contains("chat-open")) { $("work").classList.remove("chat-open"); return; }
    if (openOrder) closeDetail();
    return;
  }
  if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.code;
  if (k === "Slash") { e.preventDefault(); $("searchInput").focus(); return; }
  if (k === "ArrowDown" || k === "KeyJ") { e.preventDefault(); moveSel(1); return; }
  if (k === "ArrowUp" || k === "KeyK") { e.preventDefault(); moveSel(-1); return; }
  if (!openOrder) return;
  if (k === "KeyA") { e.preventDefault(); act("processing"); }
  else if (k === "KeyR") { e.preventDefault(); act("return"); }
  else if (k === "KeyC") { e.preventDefault(); copyAll(true); }
  else if (k === "KeyE") { e.preventDefault(); $("expressDocNo")?.focus(); }
  else if (k === "KeyM") {
    e.preventDefault();
    $("work").classList.add("chat-open");
    chatTab = "msg"; renderFeed();
    $("chatText").focus();
  } else if (k === "Space" && openOrder.status === "processing" && openLines[curLine]) {
    e.preventDefault();
    toggleTick(openLines[curLine].id, true);
  }
}

// -----------------------------------------------------
// INIT
// -----------------------------------------------------
async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "salesCoordinator"]);
  me = await soLoadMe();
  if (!me) return;
  czInitShell(me);
  team = await czLoadTeam(me);
  scope = scopeFromUrl();

  const q = new URLSearchParams(location.search);
  if (["submitted", "processing", "returned", "keyed"].includes(q.get("tab"))) currentTab = q.get("tab");
  if (q.get("q")) $("searchInput").value = q.get("q");
  const markTab = () => document.querySelectorAll("#tabs .tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === currentTab));
  markTab();

  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (!b) return;
    currentTab = b.dataset.tab;
    markTab();
    $("searchInput").value = "";
    renderRows();
  });
  $("scope").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-scope]");
    if (!b) return;
    const [kind, id] = b.dataset.scope.split(":");
    setScope(id ? { kind, id } : { kind });
  });
  $("scope").addEventListener("change", (e) => {
    if (e.target.id !== "otherSel" || !e.target.value) return;
    const [kind, id] = e.target.value.split(":");
    setScope(id ? { kind, id } : { kind });
  });
  $("searchInput").addEventListener("input", renderRows);
  $("searchInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const f = visible()[0]; if (f) { openDetail(f.id, { keepChat: true }); e.target.blur(); } }
    if (e.key === "ArrowDown") { e.preventDefault(); e.target.blur(); moveSel(1); }
  });
  ["provinceFilter", "sortSel"].forEach((id) => $(id).addEventListener("change", () => { renderCounts(); renderRows(); }));
  $("rows").addEventListener("click", (e) => {
    const r = e.target.closest(".row[data-id]");
    if (r) openDetail(r.dataset.id, { keepChat: true });
  });
  $("refreshBtn").addEventListener("click", async () => {
    try { await loadQueue(); if (openOrder) await openDetail(openOrder.id, { keepChat: true }); soToast("อัปเดตแล้ว"); }
    catch (err) { soToast(err.message, "err"); }
  });

  // รายละเอียด
  $("copyNo").addEventListener("click", () => openOrder && soCopy(openOrder.order_no, `คัดลอก ${openOrder.order_no} แล้ว`));
  $("dActs").addEventListener("click", (e) => { const a = e.target.closest("[data-act]"); if (a) act(a.dataset.act); });
  $("dClose").addEventListener("click", (e) => { const a = e.target.closest("[data-act]"); if (a) act(a.dataset.act); });
  $("dClose").addEventListener("keydown", (e) => {
    if (e.target.id === "expressDocNo" && e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); act("keyed"); }
  });
  // ประวัติการสั่งของร้าน: คัดลอกเลข Express / เปิดใบเก่า / ดูทั้งหมด
  const histClick = (e) => {
    const op = e.target.closest("[data-hist-open]");
    if (op) { e.preventDefault(); openDetail(op.dataset.histOpen); return; }
    if (e.target.closest("[data-hist-all]")) { $("dHist").classList.add("all"); e.target.closest("[data-hist-all]").remove(); return; }
    const b = e.target.closest("#dHist [data-copy]");
    if (b) soCopy(b.dataset.copy, `คัดลอก ${b.dataset.copy} แล้ว`);
  };
  $("dHist").addEventListener("click", histClick);
  $("dCards").addEventListener("click", (e) => { if (e.target.closest("[data-hist-open]")) histClick(e); });
  document.querySelector(".cards").addEventListener("click", (e) => {
    const b = e.target.closest("[data-copy]");
    if (b) soCopy(b.dataset.copy, "คัดลอกแล้ว");
  });
  $("dLines").addEventListener("click", (e) => {
    const c = e.target.closest("[data-code]");
    if (c) { copyLine(Number(c.dataset.i)); return; }
    const t = e.target.closest("[data-tick]");
    if (t) {
      const i = openLines.findIndex((l) => l.id === t.dataset.tick);
      if (i >= 0) curLine = i;
      toggleTick(t.dataset.tick, false);
    }
  });
  $("dLines").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.dataset.codeLine) {
      const v = e.target.value.trim();
      if (v) saveLineCode(e.target.dataset.codeLine, v);
    }
  });
  $("copyAllBtn").addEventListener("click", () => copyAll(true));
  $("copyCodesBtn").addEventListener("click", () => copyAll(false));

  // ข้อความ
  document.querySelector(".chat .ch").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ctab]");
    if (b) { chatTab = b.dataset.ctab; renderFeed(); }
  });
  $("chatClose").addEventListener("click", () => $("work").classList.remove("chat-open"));
  $("chatSend").addEventListener("click", sendChat);

  // ตีกลับ
  $("retReasons").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    b.classList.toggle("on");
    const picked = [...document.querySelectorAll("#retReasons button.on")].map((x) => x.textContent);
    const ta = $("retText");
    const free = ta.value.includes(": ") ? ta.value.slice(ta.value.indexOf(": ") + 2) : ta.value; // เก็บข้อความที่พิมพ์เอง
    ta.value = picked.length ? `${picked.join(", ")}: ${free}` : free;
    ta.focus();
  });
  $("retCancel").addEventListener("click", closeReturn);
  $("retOk").addEventListener("click", confirmReturn);
  $("retModal").addEventListener("click", (e) => { if (e.target === $("retModal")) closeReturn(); });

  document.addEventListener("keydown", onKey);

  await loadQueue();

  const openId = q.get("id");
  if (openId) {
    const o = orders.find((x) => x.id === openId);
    if (o) {
      // ใบจากแจ้งเตือนที่อยู่นอกขอบเขต/แท็บปัจจุบัน → สลับให้เห็นในรายการ
      if (!inScope(o)) {
        const owner = team.ownerOf(o.sale_id);
        scope = owner ? (owner === me.id ? { kind: "mine" } : { kind: "coord", id: owner }) : { kind: "none" };
        if (team.isAdmin) scope = { kind: "all" };
      }
      if (!tabMatch(o, currentTab) && (o.status !== "keyed" || czIsToday(o.keyed_at))) currentTab = o.status;
      markTab();
      renderAll();
    }
    await openDetail(openId);
  }

  // รีเฟรชเองทุก 1 นาที / ตอนกลับมาที่หน้า (ไม่รบกวนตอนกำลังพิมพ์)
  const auto = () => { if (!document.hidden && !typing() && $("retModal").hidden) loadQueue().catch(() => {}); };
  setInterval(auto, 60000);
  document.addEventListener("visibilitychange", auto);
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
