// =====================================================
// coord-lookup.js — ข้อมูลอ้างอิงของประสานงานขาย (ดูอย่างเดียว)
//   ?tab=history  ประวัติการสั่ง (ใบที่ส่งแล้วทั้งหมด ค้นตามร้าน/เลขที่/เลข Express)
//   ?tab=products สินค้า + รหัส Express (คลิกรหัสเพื่อคัดลอก)
//   ?tab=shops    ข้อมูลร้านค้าของเซลที่ฉันดูแล
//   ?tab=news     ประชาสัมพันธ์
// =====================================================

let me = null;
let team = null;
const $ = (id) => document.getElementById(id);
const Q = "/pages/orders/order-queue.html";
const TABS = ["history", "products", "shops", "news"];
const params = new URLSearchParams(location.search);
let tab = TABS.includes(params.get("tab")) ? params.get("tab") : "history";
const cache = {};

const norm = (s) => String(s ?? "").toLowerCase();
const hit = (q, ...vals) => !q || vals.some((v) => norm(v).includes(q));
const cp = (v) => (v ? `<button class="code mono" type="button" data-copy="${soEsc(v)}" title="คลิกเพื่อคัดลอก">${soEsc(v)} <small>⧉</small></button>` : `<span class="pm">ยังไม่มีรหัส</span>`);

// ขอบเขตเซล: เซลที่ฉันดูแล / รายคน / ทั้งหมด
function fillScope() {
  const sel = $("lkScope");
  const opts = [];
  if (!team.isAdmin && !team.noCol) opts.push(`<option value="mine">เซลที่ฉันดูแล (${team.mySales.length})</option>`);
  opts.push(`<option value="all">เซลทุกคน</option>`);
  team.sales.forEach((s) => opts.push(`<option value="sale:${s.id}">${soEsc(czName(s))}</option>`));
  sel.innerHTML = opts.join("");
}
function scopeOk(saleId) {
  const v = $("lkScope").value;
  if (v === "all") return true;
  if (v === "mine") return team.ownerOf(saleId) === me.id;
  return v === "sale:" + saleId;
}

// -----------------------------------------------------
// โหลดข้อมูลแต่ละแท็บ (ครั้งแรกครั้งเดียว)
// -----------------------------------------------------
async function loadTab(t) {
  if (cache[t]) return cache[t];
  if (t === "history") {
    const { data, error } = await supabaseClient.from("sales_orders")
      .select("id, order_no, sale_id, sale_name, shop_id, shop_name, province, status, order_date, keyed_at, express_doc_no, coordinator_name")
      .in("status", CZ_STATUSES).order("order_date", { ascending: false }).limit(1000);
    if (error) throw error;
    cache[t] = data || [];
  } else if (t === "products") {
    const [c, p, v] = await Promise.all([
      supabaseClient.from("categories").select("id, name"),
      supabaseClient.from("products").select("*"),
      supabaseClient.from("product_variants").select("*"),
    ]);
    if (p.error) throw p.error;
    const cat = new Map((c.data || []).map((x) => [String(x.id), x.name]));
    const prods = (p.data || []).filter((x) => !x.status || norm(x.status) !== "inactive");
    const vars = (v.data || []).filter((x) => !x.status || norm(x.status) !== "inactive");
    const label = (x) => {
      const size = [x.length, x.width, x.thickness].filter((y) => y !== null && y !== undefined && y !== "").join("×");
      return [x.sku, x.brand, x.color, size, x.feature].filter(Boolean).join(" · ") || `รุ่น ${x.id}`;
    };
    const rows = [];
    prods.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "th")).forEach((pr) => {
      const vs = vars.filter((x) => String(x.product_id) === String(pr.id));
      const base = { cat: cat.get(String(pr.category_id)) || "", name: pr.name || "-", unit: pr.unit || "" };
      if (!vs.length) rows.push({ ...base, variant: "", code: pr.express_code || "" });
      vs.forEach((x) => rows.push({ ...base, variant: label(x), code: x.express_code || pr.express_code || "" }));
    });
    cache[t] = rows;
  } else if (t === "shops") {
    const { data, error } = await supabaseClient.from("shops").select("id, shop_name, shop_code, province, sale_id, status");
    if (error) throw error;
    const hist = await loadTab("history").catch(() => []);
    const last = new Map();
    hist.forEach((o) => { const k = String(o.shop_id); if (!last.has(k)) last.set(k, o); });
    cache[t] = (data || []).map((s) => ({ ...s, last: last.get(String(s.id)) || null }))
      .sort((a, b) => String(a.shop_name || "").localeCompare(String(b.shop_name || ""), "th"));
  } else if (t === "news") {
    const { data, error } = await supabaseClient.from("announcements").select("*")
      .order("created_at", { ascending: false }).limit(60);
    if (error) throw error;
    cache[t] = (data || []).filter((a) => a.is_active !== false)
      .sort((a, b) => (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0));
  }
  return cache[t];
}

// -----------------------------------------------------
// แสดงผล
// -----------------------------------------------------
const ST = { submitted: "รอคีย์", processing: "กำลังคีย์", returned: "ตีกลับ", keyed: "คีย์แล้ว" };

function renderHistory(list, q) {
  const rows = list.filter((o) => scopeOk(o.sale_id) && hit(q, o.order_no, o.shop_name, o.shop_id, o.express_doc_no, o.sale_name, o.province));
  $("lkCount").textContent = `${rows.length} ใบ`;
  if (!rows.length) return `<div class="empty">ไม่พบใบสั่งซื้อ</div>`;
  return `<table class="lk-t"><thead><tr><th>เลขที่ใบ</th><th>วันที่สั่ง</th><th>ร้าน</th><th>เซล</th><th>สถานะ</th><th>เลขที่ Express</th><th></th></tr></thead><tbody>
    ${rows.slice(0, 500).map((o) => `<tr>
      <td class="mono">${soEsc(o.order_no || "-")}</td>
      <td>${soDate(o.order_date)}</td>
      <td><b>${soEsc(o.shop_name || "-")}</b><div class="pm">${soEsc(o.province || "")}</div></td>
      <td>${soEsc(czFirst(o.sale_name))}</td>
      <td><span class="lk-st ${o.status}">${ST[o.status] || o.status}</span></td>
      <td>${o.express_doc_no ? cp(o.express_doc_no) : `<span class="pm">-</span>`}</td>
      <td><a class="btn g sm" href="${Q}?id=${o.id}">เปิดใบ</a></td>
    </tr>`).join("")}</tbody></table>${rows.length > 500 ? `<div class="empty">แสดง 500 ใบแรก · พิมพ์ค้นหาเพื่อหาใบที่ต้องการ</div>` : ""}`;
}

function renderProducts(list, q) {
  const miss = $("lkMiss").checked;
  const rows = list.filter((r) => (!miss || !r.code) && hit(q, r.name, r.variant, r.code, r.cat));
  $("lkCount").textContent = `${rows.length} รายการ · ยังไม่มีรหัส ${list.filter((r) => !r.code).length}`;
  if (!rows.length) return `<div class="empty">ไม่พบสินค้า</div>`;
  return `<table class="lk-t"><thead><tr><th>รหัส Express</th><th>สินค้า</th><th>รุ่น / ขนาด</th><th>หมวด</th><th>หน่วย</th></tr></thead><tbody>
    ${rows.slice(0, 800).map((r) => `<tr>
      <td>${cp(r.code)}</td><td><b>${soEsc(r.name)}</b></td><td>${soEsc(r.variant || "-")}</td>
      <td class="pm">${soEsc(r.cat)}</td><td>${soEsc(r.unit)}</td></tr>`).join("")}</tbody></table>`;
}

function renderShops(list, q) {
  const rows = list.filter((s) => scopeOk(s.sale_id) && hit(q, s.shop_name, s.shop_code, s.province));
  $("lkCount").textContent = `${rows.length} ร้าน`;
  if (!rows.length) return `<div class="empty">ไม่พบร้านค้า${list.length ? "" : " (บัญชีนี้อาจยังไม่มีสิทธิ์อ่านข้อมูลร้าน · ให้แอดมินรัน sql/sales_orders.sql รอบใหม่)"}</div>`;
  return `<table class="lk-t"><thead><tr><th>รหัสร้าน</th><th>ร้าน</th><th>จังหวัด</th><th>เซล</th><th>สั่งล่าสุด</th><th></th></tr></thead><tbody>
    ${rows.slice(0, 800).map((s) => `<tr>
      <td>${cp(s.shop_code)}</td>
      <td><b>${soEsc(s.shop_name || "-")}</b>${norm(s.status) === "inactive" ? ` <span class="pm">(ปิดแล้ว)</span>` : ""}</td>
      <td>${soEsc(s.province || "")}</td>
      <td>${soEsc(czFirst(czName(team.byId.get(s.sale_id))))}</td>
      <td>${s.last ? `${soDate(s.last.order_date)}${s.last.express_doc_no ? ` · <span class="mono">${soEsc(s.last.express_doc_no)}</span>` : ""}` : `<span class="pm">-</span>`}</td>
      <td>${s.last ? `<button class="btn g sm" type="button" data-hist="${soEsc(s.shop_name || "")}">ประวัติการสั่ง</button>` : ""}</td>
    </tr>`).join("")}</tbody></table>`;
}

function renderNews(list, q) {
  const rows = list.filter((a) => hit(q, a.title, a.content));
  $("lkCount").textContent = `${rows.length} เรื่อง`;
  if (!rows.length) return `<div class="empty">ยังไม่มีประกาศ</div>`;
  return `<div class="lk-news">${rows.map((a) => `<article class="card">
      <h3>${a.is_pinned ? "📌 " : ""}${soEsc(a.title || "ไม่มีหัวข้อ")} <span class="pm">· ${soDate(a.created_at)}</span></h3>
      ${a.cover_image_url ? `<img src="${soEsc(a.cover_image_url)}" alt="" loading="lazy" />` : ""}
      <p>${soEsc(a.content || "").replace(/\n/g, "<br>")}</p></article>`).join("")}</div>`;
}

async function render() {
  document.querySelectorAll("#lkTabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  $("lkScope").hidden = !["history", "shops"].includes(tab);
  $("lkMissWrap").hidden = tab !== "products";
  $("lkQ").placeholder = { history: "ค้นหาร้าน เลขที่ใบ เลข Express", products: "ค้นหาชื่อสินค้า รหัส Express", shops: "ค้นหาร้าน รหัสร้าน จังหวัด", news: "ค้นหาประกาศ" }[tab];
  const body = $("lkBody");
  const t = tab;
  let list;
  try { list = await loadTab(t); } catch (err) {
    body.innerHTML = `<div class="empty">โหลดไม่สำเร็จ: ${soEsc(err.message || "")}</div>`;
    $("lkCount").textContent = "";
    return;
  }
  if (t !== tab) return;
  const q = norm($("lkQ").value.trim());
  body.innerHTML = { history: renderHistory, products: renderProducts, shops: renderShops, news: renderNews }[t](list, q);
}

function setTab(t) {
  tab = t;
  const u = new URL(location.href);
  u.searchParams.set("tab", t);
  u.searchParams.delete("q");
  history.replaceState(null, "", u);
  render();
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "salesCoordinator"]);
  me = await soLoadMe();
  if (!me) return;
  czInitShell(me);
  team = await czLoadTeam(me);
  fillScope();
  if (params.get("q")) $("lkQ").value = params.get("q");

  $("lkTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { $("lkQ").value = ""; setTab(b.dataset.tab); } });
  let tm;
  $("lkQ").addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(render, 150); });
  $("lkScope").addEventListener("change", render);
  $("lkMiss").addEventListener("change", render);
  $("lkBody").addEventListener("click", (e) => {
    const c = e.target.closest("[data-copy]");
    if (c) return soCopy(c.dataset.copy, `คัดลอก ${c.dataset.copy} แล้ว`);
    const h = e.target.closest("[data-hist]");
    if (h) { setTab("history"); $("lkQ").value = h.dataset.hist; render(); }
  });
  $("czSearch").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.value.trim()) location.href = `${Q}?q=${encodeURIComponent(e.target.value.trim())}`;
  });
  document.addEventListener("keydown", (e) => {
    if (/input|textarea|select/i.test(document.activeElement?.tagName || "") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "Slash") { e.preventDefault(); $("lkQ").focus(); }
    if (e.code === "KeyQ") location.href = Q;
  });
  render();
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
