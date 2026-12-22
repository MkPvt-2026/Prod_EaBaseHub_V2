// =====================================================
// coord-shops.js — ข้อมูลร้าน (ประสานงานขาย · ดูอย่างเดียว) · 21 ธ.ค. 69
//   ค้นร้าน → ที่อยู่ ผู้ติดต่อ ขนส่งประจำ เซลที่ดูแล
//   แท็บ: ประวัติการสั่ง · สินค้าที่สั่งบ่อย · เคลม · ประวัติแก้ข้อมูลร้าน
//   ?id=<shop id> → เปิดร้านนั้นเลย
// =====================================================

let me = null;
let team = null;
let shops = [];
let scope = "mine";
let cur = null;
let tab = "orders";
let detail = null;      // {info, orders, lines, claims, hist}
const $ = (id) => document.getElementById(id);
const norm = (s) => String(s ?? "").toLowerCase();
const params = new URLSearchParams(location.search);

async function loadShops() {
  const { data, error } = await supabaseClient.from("shops").select("*").order("shop_name");
  if (error) throw error;
  shops = (data || []).filter((s) => !s.status || norm(s.status) !== "inactive");
}

function renderList() {
  const tokens = norm($("czSearch").value.trim()).split(/\s+/).filter(Boolean);
  // ประสานงานเห็นเฉพาะร้านของเซลที่ดูแล + ร้านที่ยังไม่มีผู้ดูแล (Admin เห็นทุกร้าน)
  const list = shops.filter((s) => team.canSee(s.sale_id)
    && tokens.every((t) => norm(`${s.shop_name} ${s.shop_code || ""} ${s.province || ""}`).includes(t)));
  $("csCount").textContent = `${list.length} ร้าน`;
  $("csList").innerHTML = list.slice(0, 300).map((s) => `
    <div class="cs-it ${cur && String(cur.id) === String(s.id) ? "on" : ""}" data-id="${soEsc(s.id)}">
      <b>${soEsc(s.shop_name)}</b>
      <span>${soEsc([s.shop_code, s.province, czFirst(czName(team.byId.get(String(s.sale_id))))].filter((x) => x && x !== "-").join(" · "))}</span>
    </div>`).join("") || `<div class="ke-empty">ไม่พบร้าน</div>`;
}

async function openShop(s) {
  cur = s;
  renderList();
  history.replaceState(null, "", `?id=${encodeURIComponent(s.id)}`);
  $("csDet").innerHTML = `<div class="ke-empty">กำลังโหลด...</div>`;
  const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const [info, ord, cl, hi] = await Promise.all([
    supabaseClient.rpc("so_shop_info", { p_shop_id: String(s.id) }),
    supabaseClient.from("sales_orders").select("id, order_no, order_date, status, express_doc_no, delivery_date, sale_name, sales_order_lines(count)")
      .eq("shop_id", String(s.id)).neq("status", "draft").order("order_date", { ascending: false }).limit(60),
    supabaseClient.rpc("so_coord_claims", { p_since: since }),
    supabaseClient.rpc("so_shop_history", { p_shop_id: String(s.id) }),
  ]);
  if (cur !== s) return;
  const orders = ord.data || [];
  const ids = orders.filter((o) => o.status !== "cancelled").slice(0, 20).map((o) => o.id);
  const ln = ids.length ? await supabaseClient.from("sales_order_lines").select("order_id, product_name, variant_label, express_code, qty, unit").in("order_id", ids) : { data: [] };
  if (cur !== s) return;
  const nm = norm(s.shop_name).trim();
  detail = {
    info: info.data || null,
    orders,
    lines: ln.data || [],
    claims: (cl.data || []).filter((c) => norm(c.customer).trim() === nm || String(c.shop_id || "") === String(s.id)),
    hist: hi.error ? null : (hi.data || []),
  };
  renderDetail();
}

function renderDetail() {
  const s = cur; const d = detail;
  const det = d.info?.details || {}; const sh = d.info?.shop || s;
  const ship = Array.isArray(det.shipping) ? det.shipping : (det.shipping ? [det.shipping] : []);
  const sale = team.byId.get(String(s.sale_id));
  const live = d.orders.filter((o) => o.status !== "cancelled");
  const last = live[0];
  const n90 = live.filter((o) => o.order_date >= new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10)).length;
  const groups = new Set(d.claims.map((c) => c.claim_group_id || c.id)).size;
  const dl = (rows) => `<dl>${rows.filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
  $("csDet").innerHTML = `
    <div class="cs-hd">
      <div><h2>${soEsc(s.shop_name)}</h2><div class="muted" style="font-size:13px">${soEsc([s.shop_code, s.province, sale ? "เซล " + czName(sale) : ""].filter(Boolean).join(" · "))}</div></div>
      <span class="sp"></span>
      <a class="btn g big" href="/pages/orders/coord-claims.html?q=${encodeURIComponent(s.shop_name)}&s=all">ดูเคลมร้านนี้</a>
      <a class="btn p big" href="/pages/orders/coord-entry.html?shop=${encodeURIComponent(s.id)}">+ คีย์ใบให้ร้านนี้</a>
    </div>
    <div class="cs-kv">
      ${dl([["ที่อยู่ส่ง", soEsc(det.address || sh.address || sh.shop_address || "-")], ["ผู้ติดต่อ", soEsc([det.contact_name, det.phone].filter(Boolean).join(" · "))], ["LINE", soEsc(det.line_id || "")]])}
      ${dl([["ขนส่งประจำ", soEsc(ship.join(", ") || "รถบริษัท")], ["สั่งล่าสุด", last ? `${soDate(last.order_date)} <span class="muted">(${soEsc(last.order_no)})</span>` : "ยังไม่มี"], ["3 เดือนล่าสุด", `สั่ง ${n90} ใบ · เคลม ${groups} ครั้ง (1 ปี)`]])}
    </div>
    <div class="cs-tabs" id="csTabs">
      <button type="button" data-t="orders">ประวัติการสั่ง ${live.length}</button>
      <button type="button" data-t="often">สินค้าที่สั่งบ่อย</button>
      <button type="button" data-t="claims">เคลม ${groups}</button>
      <button type="button" data-t="hist">ประวัติแก้ข้อมูลร้าน</button>
    </div>
    <div id="csTab"></div>`;
  renderTab();
}

function renderTab() {
  document.querySelectorAll("#csTabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === tab));
  const d = detail; const box = $("csTab");
  if (tab === "orders") {
    box.innerHTML = d.orders.length ? `<table class="kb-t"><thead><tr><th>วันที่</th><th>เลขใบ</th><th class="r">รายการ</th><th>บิล</th><th>นัดส่ง</th><th></th></tr></thead><tbody>${d.orders.map((o) => `
      <tr><td>${soDate(o.order_date)}</td><td class="no">${soEsc(o.order_no)}</td><td class="r">${o.sales_order_lines?.[0]?.count ?? 0}</td>
      <td>${o.status === "keyed" ? `<span class="mono" style="font-size:12.5px">${soEsc(o.express_doc_no || "")}</span>` : o.status === "cancelled" ? `<span class="ke-st cx">ยกเลิก</span>` : `<span class="ke-st wait">รอเปิดบิล</span>`}</td>
      <td class="muted">${o.delivery_date ? soDate(o.delivery_date) : ""}</td>
      <td>${o.status === "cancelled" ? "" : `<a class="kb-open" href="/pages/orders/coord-entry.html?id=${o.id}">ดูใบ</a>`}</td></tr>`).join("")}</tbody></table>` : `<div class="ke-empty">ร้านนี้ยังไม่มีใบสั่งขายในระบบ</div>`;
  } else if (tab === "often") {
    const m = new Map();
    d.lines.forEach((l) => {
      const k = `${l.express_code || ""}|${l.product_name}|${l.variant_label || ""}`;
      const x = m.get(k) || { ...l, times: 0, total: 0, orders: new Set() };
      x.orders.add(l.order_id); x.times = x.orders.size; x.total += Number(l.qty) || 0; m.set(k, x);
    });
    const list = [...m.values()].sort((a, b) => b.times - a.times || b.total - a.total).slice(0, 30);
    box.innerHTML = list.length ? `<table class="kb-t"><thead><tr><th>รหัส Express</th><th>สินค้า</th><th class="r">สั่ง (ครั้ง)</th><th class="r">รวม</th></tr></thead><tbody>${list.map((x) => `
      <tr><td>${x.express_code ? `<span class="ke-code">${soEsc(x.express_code)}</span>` : `<span class="muted">-</span>`}</td><td>${soEsc(x.product_name || "-")}${x.variant_label ? ` <span class="muted">· ${soEsc(x.variant_label)}</span>` : ""}</td><td class="r">${x.times}</td><td class="r">${soQty(x.total)} ${soEsc(x.unit || "")}</td></tr>`).join("")}</tbody></table>
      <div class="kb-foot" style="margin-top:8px">นับจาก ${Math.min(20, d.orders.length)} ใบล่าสุด</div>` : `<div class="ke-empty">ยังไม่มีข้อมูล</div>`;
  } else if (tab === "claims") {
    box.innerHTML = d.claims.length ? `<table class="kb-t"><thead><tr><th>วันที่แจ้ง</th><th>สินค้า</th><th>จำนวน</th><th>สถานะ QC</th></tr></thead><tbody>${d.claims.map((c) => `
      <tr><td>${soDate(c.claim_date || c.created_at)}</td><td>${soEsc(c.product || "-")}</td><td>${soEsc(c.qty || "")}</td><td>${clBadge(c)}</td></tr>`).join("")}</tbody></table>` : `<div class="ke-empty">ไม่มีเคลมใน 1 ปีที่ผ่านมา</div>`;
  } else {
    if (d.hist === null) { box.innerHTML = `<div class="ke-empty">ยังเปิดดูไม่ได้ (ต้องรัน SQL 004 และ 014)</div>`; return; }
    const lbl = { address: "ที่อยู่", phone: "โทร", contact_name: "ผู้ติดต่อ", line_id: "LINE", shipping: "ขนส่ง" };
    const v = (x) => Array.isArray(x) ? x.join(", ") : (x ?? "-");
    box.innerHTML = d.hist.length ? `<div class="cs-hist">${d.hist.map((h) => `<div><b style="font-weight:500">${soDateTime(h.changed_at)}</b> <span class="muted">· ${soEsc(h.changed_by_name || "")}</span>
      ${Object.entries(h.changes || {}).map(([k, c]) => `<div class="muted" style="padding:2px 0;border:0">${soEsc(lbl[k] || k)}: ${soEsc(v(c?.old))} → <span style="color:#0F172A">${soEsc(v(c?.new))}</span></div>`).join("")}</div>`).join("")}</div>`
      : `<div class="ke-empty">ยังไม่มีการแก้ข้อมูลร้าน</div>`;
  }
}

// สถานะ QC ของเคลม (ใช้ร่วมกับหน้าสินค้าส่งเคลม)
function clBadge(c) {
  const s = c.qc_status || c.status || "pending";
  const m = {
    pending: ["wait", "รอรับเรื่อง"], submitted: ["wait", "รอรับเรื่อง"],
    checking: ["blue", "กำลังตรวจสอบ"], in_progress: ["blue", "กำลังตรวจสอบ"], waiting_ceo: ["blue", "รออนุมัติ"],
    approved: ["ok", "อนุมัติแล้ว"], exec_approved: ["ok", "อนุมัติแล้ว"],
    rejected: ["cx", "ไม่อนุมัติ"], exec_rejected: ["cx", "ไม่อนุมัติ"],
  }[s] || ["wait", s];
  return `<span class="ke-st ${m[0]}">${soEsc(m[1])}</span>`;
}

function bind() {
  $("czSearch").addEventListener("input", renderList);
  $("csScope").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; scope = b.dataset.s; [...$("csScope").children].forEach((x) => x.classList.toggle("on", x === b)); renderList(); });
  $("csList").addEventListener("click", (e) => { const it = e.target.closest(".cs-it"); if (it) openShop(shops.find((s) => String(s.id) === it.dataset.id)); });
  $("csDet").addEventListener("click", (e) => { const b = e.target.closest("#csTabs button"); if (b) { tab = b.dataset.t; renderTab(); } });
  $("czSearch").addEventListener("keydown", (e) => { if (e.key === "Enter") { const f = $("csList").querySelector(".cs-it"); if (f) f.click(); } });
  document.addEventListener("keydown", (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
    if (e.key === "/") { e.preventDefault(); $("czSearch").focus(); }
  });
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "salesCoordinator"]);
  me = await soLoadMe();
  if (!me) return;
  czInitShell(me);
  team = await czLoadTeam(me);
  scope = "all";
  $("csScope").hidden = true;
  await loadShops();
  bind();
  renderList();
  const id = params.get("id");
  const s = id && shops.find((x) => String(x.id) === id);
  if (s) openShop(s); else $("czSearch").focus();
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
