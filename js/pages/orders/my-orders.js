// =====================================================
// my-orders.js — ใบสั่งขาย (ดูอย่างเดียว): รอผลิต หรือกำหนดส่งวันไหน · 25 ธ.ค. 69
//   ประสานงานขายคีย์ใบ (coord-entry.html) และตั้งวันส่ง / รอผลิต (coord-ship.html)
//   เซล      → เห็นใบของตัวเอง
//   หัวหน้า  → เห็นใบในเขตตัวเอง (ตามสิทธิ์ so_select) เลือกดูรายคนได้
//   ?id=...  → เปิดใบนั้น (มาจากแจ้งเตือน)
// =====================================================

let me = null;
let orders = [];
let cur = null;
let stFilter = "all";
let loadNo = 0;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const narrow = matchMedia("(max-width: 900px)");
const norm = (s) => String(s ?? "").toLowerCase();
const first = (s) => String(s || "").trim().split(/\s+/)[0] || "-";
const isMgr = () => ["manager", "admin"].includes(normalizeRole(me?.role));
// Manager มีร้านของตัวเอง: เปิดมาเห็น "ของฉัน" ก่อน แล้วเลือกดูเซลในเขตได้
const ownsShops = () => normalizeRole(me?.role) === "manager";
const canOpenForm = () => canAccessPage(normalizeRole(me?.role), "/pages/orders/order-form.html");
const COLS = "id, order_no, order_date, sale_id, sale_name, shop_name, province, status, express_doc_no, return_reason, coordinator_name, created_at, extra, delivery_date, ship_by, wait_mfg, sales_order_lines(count)";

const dayShort = (d) => new Date(d).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
const dayLong = (d) => new Date(d).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "short", year: "2-digit" });
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
// วันนี้ / พรุ่งนี้ / อีก n วัน · วันที่ผ่านมาแล้วไม่บอกว่า "ส่งแล้ว" เพราะระบบยังไม่มีคนยืนยันว่าของถึงร้าน
function until(d) {
  const n = Math.round((new Date(d) - new Date(soToday())) / 864e5);
  return n < 0 ? "" : n === 0 ? "วันนี้" : n === 1 ? "พรุ่งนี้" : `อีก ${n} วัน`;
}

// ----- สถานะที่เซลอยากรู้: ของจะไปเมื่อไร -----
function kind(o) {
  if (o.status === "cancelled") return "cx";
  if (o.wait_mfg) return "mfg";
  return o.delivery_date ? "ship" : "none";
}
const shipBy = (o) => o.ship_by || "รถบริษัท";
function chip(o) {
  const k = kind(o);
  const [label, sub] = {
    cx: ["ยกเลิก", o.return_reason || ""],
    mfg: ["รอผลิต", o.delivery_date ? `ส่งประมาณ ${dayShort(o.delivery_date)}` : "ยังไม่ทราบวันส่ง"],
    ship: [`ส่ง ${dayShort(o.delivery_date)}`, until(o.delivery_date)],
    none: ["ยังไม่กำหนดวันส่ง", ""],
  }[k];
  return `<span class="mo-st ${k}">${soEsc(label)}</span>${sub && k !== "cx" ? `<small>${soEsc(sub)}</small>` : ""}`;
}
function whenBox(o) {
  const k = kind(o);
  const [head, sub] = {
    cx: ["ยกเลิก", o.return_reason || ""],
    mfg: ["รอผลิต", o.delivery_date ? `ส่งประมาณ ${dayLong(o.delivery_date)} · ผลิตเสร็จแล้วจะแจ้งวันส่งจริง` : "ยังไม่ทราบวันส่ง ประสานงานขายจะแจ้งอีกครั้ง"],
    ship: [`กำหนดส่ง ${o.delivery_date ? dayLong(o.delivery_date) : ""}`, [until(o.delivery_date), shipBy(o)].filter(Boolean).join(" · ")],
    none: ["ยังไม่กำหนดวันส่ง", "ประสานงานขายจะแจ้งเมื่อกำหนดวันส่งแล้ว"],
  }[k];
  return `<div class="mo-when ${k}"><b>${soEsc(head)}</b>${soEsc(sub)}</div>`;
}
function billText(o) {
  if (o.status === "keyed") return `เปิดบิลแล้ว${o.express_doc_no ? ` · ${o.express_doc_no}` : ""}`;
  if (o.status === "returned") return `ตีกลับ${o.return_reason ? `: ${o.return_reason}` : ""}`;
  return o.status === "cancelled" ? "" : "รอเปิดบิล";
}

// ----- โหลด -----
async function load() {
  const no = ++loadNo;
  const since = daysAgo(Number($("moPeriod").value));
  let q = supabaseClient.from("sales_orders").select(COLS)
    .neq("status", "draft")
    // ใบเก่าที่ยังรอผลิต หรือยังไม่ถึงวันส่ง แสดงเสมอ แม้สั่งไว้ก่อนช่วงที่เลือก
    .or(`order_date.gte.${since},and(wait_mfg.is.true,status.neq.cancelled),and(delivery_date.gte.${soToday()},status.neq.cancelled)`)
    .order("order_date", { ascending: false }).order("created_at", { ascending: false }).limit(1000);
  if (!isMgr()) q = q.eq("sale_id", me.id);
  else if ($("moSale").value) q = q.eq("sale_id", $("moSale").value);
  const { data, error } = await q;
  if (no !== loadNo) return; // เปลี่ยนตัวกรองระหว่างโหลด
  if (error) {
    console.error(error);
    $("moList").innerHTML = `<div class="mo-empty">โหลดไม่สำเร็จ: ${soEsc(error.message)}<br><br><button type="button" class="pg-btn" id="moRetry">ลองใหม่</button></div>`;
    $("moRetry").addEventListener("click", load);
    return;
  }
  orders = data || [];
  if (isMgr()) await fillSales();
  const id = cur?.id || params.get("id");
  let o = id && orders.find((x) => x.id === id);
  // ใบที่เก่ากว่าช่วงที่เลือก (เปิดจากแจ้งเตือน)
  if (!o && !cur && id) {
    ({ data: o } = await supabaseClient.from("sales_orders").select(COLS).eq("id", id).maybeSingle());
    if (no !== loadNo) return;
    if (o) orders.unshift(o);
  }
  renderList();
  if (o) select(o, !!params.get("id") && !cur);
  else if (cur || !narrow.matches) {
    cur = null;
    const top = visible()[0];
    if (top && !narrow.matches) select(top, false);
    else { showList(); $("moDet").innerHTML = `<div class="mo-empty">เลือกใบเพื่อดูวันส่งและรายการสินค้า</div>`; }
  }
}

let saleOpts = false;
async function fillSales() {
  if (saleOpts) return;
  saleOpts = true;
  const names = new Map(orders.map((o) => [o.sale_id, o.sale_name || "-"]));
  // รายชื่อเซลในเขต (90 วัน) แยกจากรายการที่กรองอยู่ เพื่อให้เลือกคนอื่นได้แม้เปิดมาที่ "ของฉัน"
  const { data } = await supabaseClient.from("sales_orders").select("sale_id, sale_name").gte("order_date", daysAgo(90)).limit(1000);
  (data || []).forEach((o) => { if (!names.has(o.sale_id)) names.set(o.sale_id, o.sale_name || "-"); });
  names.delete(me.id);
  const sel = $("moSale"), keep = sel.value;
  sel.innerHTML = (ownsShops() ? `<option value="${soEsc(me.id)}">ของฉัน</option>` : "") + `<option value="">เซลทุกคน</option>`
    + [...names].sort((a, b) => String(a[1]).localeCompare(String(b[1]), "th"))
      .map(([id, n]) => `<option value="${soEsc(id)}">${soEsc(n)}</option>`).join("");
  sel.value = keep;
  sel.hidden = false;
}

// ----- รายการ -----
function visible() {
  const q = norm($("moQ").value.trim());
  const rows = orders.filter((o) => (stFilter === "all" ? kind(o) !== "cx" : kind(o) === stFilter)
    && (!q || norm(`${o.shop_name} ${o.order_no} ${o.express_doc_no || ""} ${o.sale_name || ""}`).includes(q)));
  if (stFilter !== "ship") return rows;
  // มีวันส่งแล้ว: วันที่จะถึงก่อนอยู่บน · วันที่ผ่านแล้วอยู่ล่าง
  const today = soToday(), past = (o) => o.delivery_date < today;
  return rows.sort((a, b) => past(a) - past(b) || (past(a) ? -1 : 1) * a.delivery_date.localeCompare(b.delivery_date));
}
function renderList() {
  const n = { all: 0, mfg: 0, ship: 0, none: 0, cx: 0 };
  orders.forEach((o) => { const k = kind(o); n[k]++; if (k !== "cx") n.all++; });
  $("moStatus").querySelectorAll("button").forEach((b) => {
    b.querySelector("i").textContent = n[b.dataset.s] || "";
    b.setAttribute("aria-pressed", String(b.dataset.s === stFilter));
  });
  $("moList").innerHTML = visible().map((o) => {
    const meta = [isMgr() && first(o.sale_name), `สั่ง ${dayShort(o.order_date)}`, `${o.sales_order_lines?.[0]?.count ?? 0} รายการ`, billText(o)].filter(Boolean).join(" · ");
    return `<button type="button" class="mo-row" data-id="${soEsc(o.id)}"${cur?.id === o.id ? ' aria-current="true"' : ""}>
      <span><b>${soEsc(o.shop_name || "-")}</b><small>${soEsc(meta)}</small></span><span class="mo-r">${chip(o)}</span></button>`;
  }).join("") || `<div class="mo-empty">${$("moQ").value.trim() ? "ไม่พบใบที่ค้นหา" : "ไม่มีใบในช่วงนี้"}</div>`;
}

// ----- รายละเอียด -----
function showList() { document.body.classList.remove("show-det"); }
async function select(o, open = true) {
  const same = cur?.id === o.id;
  cur = o;
  if (open) document.body.classList.add("show-det");
  $("moList").querySelectorAll(".mo-row").forEach((r) => r.toggleAttribute("aria-current", r.dataset.id === o.id));
  const det = $("moDet");
  if (!same) { det.innerHTML = `<div class="mo-empty">กำลังโหลด...</div>`; det.scrollTop = 0; }
  const { data: lines, error } = await supabaseClient.from("sales_order_lines").select("*").eq("order_id", o.id).order("sort_order");
  if (cur !== o) return;
  const shipping = [].concat(o.extra?.shop_contact?.shipping || []).join(", ");
  const kv = [
    ["บิล", billText(o)],
    ["ขนส่งประจำของร้าน", shipping],
    ["เซล", isMgr() ? o.sale_name : ""],
    ["ประสานงานขาย", o.coordinator_name],
  ].filter(([, v]) => v);
  det.innerHTML = `<h2>${soEsc(o.shop_name || "-")}</h2>
    <p class="mo-sub">${soEsc(o.order_no)} · สั่ง ${soDate(o.order_date)}</p>
    ${whenBox(o)}
    ${kv.length ? `<dl class="mo-kv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${soEsc(v)}</dd>`).join("")}</dl>` : ""}
    <section><h3>สินค้า${lines ? ` ${lines.length} รายการ` : ""}</h3>${error ? `<div class="mo-empty">โหลดรายการสินค้าไม่สำเร็จ</div>` : `<table class="mo-lines"><tbody>${(lines || []).map((l) => `
      <tr><td>${soEsc(l.product_name || "-")}${[l.variant_label, l.note].filter(Boolean).map((v) => `<small>${soEsc(v)}</small>`).join("")}</td><td>${soQty(l.qty)} ${soEsc(l.unit || "")}</td></tr>`).join("")}</tbody></table>`}</section>
    ${canOpenForm() ? `<a class="mo-link" href="/pages/orders/order-form.html?id=${encodeURIComponent(o.id)}">ดูใบเต็ม · ข้อความถึงประสานงาน ›</a>` : ""}`;
}

function bind() {
  $("moPeriod").addEventListener("change", load);
  $("moSale").addEventListener("change", load);
  $("moQ").addEventListener("input", renderList);
  $("moStatus").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { stFilter = b.dataset.s; renderList(); } });
  $("moList").addEventListener("click", (e) => { const r = e.target.closest(".mo-row"); if (r) select(orders.find((o) => o.id === r.dataset.id)); });
  $("moBack").addEventListener("click", (e) => { if (narrow.matches && document.body.classList.contains("show-det")) { e.preventDefault(); showList(); } });
  // กลับมาที่แอป → โหลดวันส่งล่าสุด
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "sales", "manager", "user"]);
  me = await soLoadMe();
  if (!me) return;
  $("moBack").href = getDefaultPage(normalizeRole(me.role));
  if (ownsShops() && !params.get("sale")) { // เปิดมาที่ "ของฉัน"
    $("moSale").innerHTML = `<option value="${soEsc(me.id)}">ของฉัน</option>`;
    $("moSale").value = me.id;
  }
  bind();
  await load();
}

init().catch((err) => {
  console.error(err);
  $("moList").innerHTML = `<div class="mo-empty">โหลดไม่สำเร็จ: ${soEsc(err.message)}</div>`;
});
