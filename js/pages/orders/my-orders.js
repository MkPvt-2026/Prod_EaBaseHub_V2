// =====================================================
// my-orders.js — ใบสั่งขายของฉัน (ดูสถานะอย่างเดียว) · 21 ธ.ค. 69
//   เซลไม่ต้องคีย์ใบแล้ว: ประสานงานขายคีย์ให้ (coord-entry.html)
//   เซล      → เห็นใบของตัวเอง
//   หัวหน้า  → เห็นใบในเขตตัวเอง (ตามสิทธิ์ so_select) เลือกดูรายคนได้
//   ?id=...  → เปิดใบนั้น (มาจากแจ้งเตือน) · ?new=1 → มาจากปุ่มสร้างใบเดิม
// =====================================================

let me = null;
let orders = [];
let cur = null;
let days = 7;
let stFilter = "all";
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const norm = (s) => String(s ?? "").toLowerCase();
const first = (s) => String(s || "").trim().split(/\s+/)[0] || "-";
const isMgr = () => ["manager", "admin"].includes(String(me?.role || ""));
const COLS = "id, order_no, order_date, sale_id, sale_name, shop_name, province, status, express_doc_no, return_reason, coordinator_name, submitted_at, keyed_at, created_at, extra, sales_order_lines(count)";

// สถานะแบบใหม่: รอเปิดบิล / เปิดบิลแล้ว / ยกเลิก (ใบจากระบบเดิม: ร่าง / ตีกลับ)
function stKind(o) {
  if (o.status === "keyed") return "ok";
  if (o.status === "cancelled") return "cx";
  if (o.status === "processing" || o.status === "submitted") return "wait";
  return "old";
}
function stBadge(o) {
  const k = stKind(o);
  const label = { ok: "เปิดบิลแล้ว", cx: "ยกเลิก", wait: "รอเปิดบิล" }[k] || (SO_STATUS[o.status]?.label || o.status);
  return `<span class="mo-st ${k}">${soEsc(label)}</span>`;
}
const when = (o) => {
  const today = new Date().toDateString() === new Date(o.created_at).toDateString();
  return today ? `วันนี้ ${new Date(o.created_at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}` : soDate(o.order_date || o.created_at);
};

async function load() {
  const since = new Date(Date.now() - days * 864e5);
  since.setMinutes(since.getMinutes() - since.getTimezoneOffset());
  let q = supabaseClient.from("sales_orders").select(COLS)
    .gte("order_date", since.toISOString().slice(0, 10))
    .order("order_date", { ascending: false }).order("created_at", { ascending: false }).limit(500);
  if (!isMgr()) q = q.eq("sale_id", me.id);
  else if ($("moSale").value) q = q.eq("sale_id", $("moSale").value);
  const { data, error } = await q;
  if (error) { $("moList").innerHTML = `<div class="mo-empty">โหลดไม่สำเร็จ: ${soEsc(error.message)}</div>`; return; }
  orders = (data || []).filter((o) => o.status !== "draft" || o.sale_id === me.id);
  if (isMgr()) fillSales();
  renderList();
  const want = cur?.id || params.get("id");
  if (want) {
    const o = orders.find((x) => x.id === want);
    if (o) select(o);
    else if (params.get("id") && !cur) openById(params.get("id"));
  }
  // ชื่อประสานงานที่คีย์ใบล่าสุด → ใส่ในข้อความด้านบน
  const lastCoord = orders.find((o) => o.coordinator_name)?.coordinator_name;
  if (lastCoord && !isMgr()) $("moNote").textContent = `ประสานงานขาย (${first(lastCoord)}) เป็นคนคีย์ใบให้ ถ้าจะสั่งเพิ่ม โทรหรือ LINE หา${first(lastCoord)}ได้เลย`;
}

// ใบที่เก่ากว่าช่วงวันที่เลือก (เปิดจากแจ้งเตือน)
async function openById(id) {
  const { data } = await supabaseClient.from("sales_orders").select(COLS).eq("id", id).maybeSingle();
  if (data) { orders.unshift(data); renderList(); select(data); }
}

let saleOpts = false;
function fillSales() {
  if (saleOpts) return;
  saleOpts = true;
  const names = new Map();
  orders.forEach((o) => names.set(o.sale_id, o.sale_name || "-"));
  const sel = $("moSale");
  sel.innerHTML = `<option value="">เซลทุกคน</option>` + [...names].sort((a, b) => String(a[1]).localeCompare(String(b[1]), "th"))
    .map(([id, n]) => `<option value="${soEsc(id)}">${soEsc(n)}</option>`).join("");
  sel.hidden = false;
}

function renderList() {
  const q = norm($("moQ").value.trim());
  const cnt = { all: 0, wait: 0, ok: 0, cx: 0 };
  orders.forEach((o) => { const k = stKind(o); if (k !== "cx") cnt.all++; if (k === "old") cnt.wait++; else cnt[k]++; });
  Object.entries(cnt).forEach(([k, v]) => { const el = document.querySelector(`[data-n="${k}"]`); if (el) el.textContent = v || ""; });

  const pass = (o) => {
    const k = stKind(o);
    if (stFilter === "all") return k !== "cx";
    if (stFilter === "wait") return k === "wait" || k === "old";
    return k === stFilter;
  };
  const rows = orders.filter(pass).filter((o) => !q || norm(`${o.shop_name} ${o.order_no} ${o.express_doc_no || ""} ${o.sale_name || ""}`).includes(q));
  $("moList").innerHTML = rows.length ? rows.map((o) => {
    const n = o.sales_order_lines?.[0]?.count ?? 0;
    const tail = o.status === "keyed" ? `บิล ${soEsc(o.express_doc_no || "")}`
      : o.status === "cancelled" ? soEsc(o.return_reason || "ยกเลิก")
      : o.status === "returned" ? `ตีกลับ: ${soEsc(o.return_reason || "")}` : soEsc(o.order_no);
    return `<div class="mo-row ${cur?.id === o.id ? "on" : ""}" data-id="${o.id}">
      <span class="s">${soEsc(o.shop_name || "-")}</span>${stBadge(o)}
      <span class="m">${isMgr() ? soEsc(first(o.sale_name)) + " · " : ""}${when(o)} · ${n} รายการ · ${tail}</span></div>`;
  }).join("") : `<div class="mo-empty">ไม่มีใบในช่วงนี้</div>`;
}

async function select(o) {
  if (!o) return;
  cur = o;
  document.body.classList.add("show-det");
  document.querySelectorAll(".mo-row").forEach((r) => r.classList.toggle("on", r.dataset.id === o.id));
  const det = $("moDet");
  det.innerHTML = `<div class="mo-empty">กำลังโหลด...</div>`;
  const { data: lines } = await supabaseClient.from("sales_order_lines").select("*").eq("order_id", o.id).order("sort_order");
  if (cur !== o) return;
  const t = (iso) => iso ? (new Date().toDateString() === new Date(iso).toDateString()
    ? new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) : soDate(iso)) : "";
  const byCoord = o.extra?.entered_by === "coordinator";
  const coord = o.coordinator_name ? " · " + soEsc(first(o.coordinator_name)) : "";
  const tl = o.status === "cancelled"
    ? `<div><span class="c d"></span><span>คีย์ใบแล้ว${coord}</span><span class="muted">${t(o.submitted_at || o.created_at)}</span></div>
       <div><span class="c x"></span><span>ยกเลิก · ${soEsc(o.return_reason || "")}</span><span></span></div>`
    : `<div><span class="c ${o.submitted_at ? "d" : ""}"></span><span>${byCoord ? "คีย์ใบแล้ว" : "ส่งใบแล้ว"}${coord}</span><span class="muted">${t(o.submitted_at)}</span></div>
       <div><span class="c ${o.status === "keyed" ? "d" : ""}"></span><span class="${o.status === "keyed" ? "" : "muted"}">เปิดบิล Express${o.express_doc_no ? ` · <span class="mono">${soEsc(o.express_doc_no)}</span>` : ""}</span><span class="muted">${o.status === "keyed" ? t(o.keyed_at) : "รอ"}</span></div>`;
  det.innerHTML = `
    <div class="hd"><button type="button" class="mo-back" id="moDetBack" style="border:0;background:none;display:none">‹</button><b>${soEsc(o.shop_name || "-")}</b><span class="sp"></span><span class="mono muted" style="font-size:12px">${soEsc(o.order_no)}</span></div>
    <div class="mo-tl">${tl}</div>
    <table class="mo-lines"><tbody>${(lines || []).map((l) => `
      <tr><td>${soEsc(l.product_name || "-")}${l.variant_label ? `<div class="v">${soEsc(l.variant_label)}</div>` : ""}${l.note ? `<div class="v">${soEsc(l.note)}</div>` : ""}</td>
      <td class="r">${soQty(l.qty)} ${soEsc(l.unit || "")}</td></tr>`).join("") || `<tr><td class="muted">ไม่มีรายการ</td></tr>`}</tbody></table>
    <div class="mo-kv">
      ${isMgr() ? `<span>เซล <b>${soEsc(o.sale_name || "-")}</b></span>` : ""}
      ${o.extra?.shop_contact?.shipping?.length ? `<span>ขนส่ง <b>${soEsc(o.extra.shop_contact.shipping.join(", "))}</b></span>` : ""}
    </div>
    <a class="mo-link" href="/pages/orders/order-form.html?id=${o.id}">${o.status === "draft" || o.status === "returned" ? "เปิดใบ (ระบบเดิม) เพื่อแก้หรือยกเลิก" : "ดูใบเต็ม · ข้อความถึงประสานงาน"} ›</a>`;
  if (matchMedia("(max-width: 900px)").matches) { const b = $("moDetBack"); b.style.display = "inline"; b.onclick = () => document.body.classList.remove("show-det"); }
}

function bind() {
  $("moPeriod").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; days = Number(b.dataset.p); [...$("moPeriod").children].forEach((x) => x.classList.toggle("on", x === b)); load(); });
  $("moStatus").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; stFilter = b.dataset.s; [...$("moStatus").children].forEach((x) => x.classList.toggle("on", x === b)); renderList(); });
  $("moQ").addEventListener("input", renderList);
  $("moSale").addEventListener("change", load);
  $("moList").addEventListener("click", (e) => { const r = e.target.closest(".mo-row"); if (r) select(orders.find((o) => o.id === r.dataset.id)); });
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "sales", "manager", "user"]);
  me = await soLoadMe();
  if (!me) return;
  $("moAv").textContent = String(me.name || "?").trim().charAt(0);
  $("moAv").title = me.name || "";
  if (isMgr()) { $("moTitle").textContent = "ใบสั่งขายในเขต"; $("moNote").textContent = "ประสานงานขายเป็นคนคีย์ใบให้เซล ใบไหนยังไม่เปิดบิลจะขึ้น \"รอเปิดบิล\""; }
  if (params.get("new")) $("moNote").classList.add("hi");
  bind();
  await load();
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
