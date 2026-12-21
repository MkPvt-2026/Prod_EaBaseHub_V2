// =====================================================
// coord-book.js — สมุดใบสั่งขาย (ประสานงานขาย) · 21 ธ.ค. 69
//   ดูใบที่คีย์ไว้ตามช่วงวัน · ไล่ใส่เลขบิล Express ทีละหลายใบ (Enter = บันทึก + ไปแถวถัดไป)
//   ใบรอเลขบิลที่ค้างจากวันก่อน แสดงแยกด้านล่างเสมอเมื่อดู "รอเลขบิล" หรือ "ทั้งหมด"
// =====================================================

let me = null;
let team = null;
const $ = (id) => document.getElementById(id);
let period = "today";
let stFilter = "all";
let orders = [];      // ใบในช่วงวันที่เลือก
let backlog = [];     // รอเลขบิล ค้างจากก่อนช่วงวันที่เลือก
let stats = null;

const norm = (s) => String(s ?? "").toLowerCase();
const isoDay = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const COLS = "id, order_no, sale_id, sale_name, shop_name, province, status, express_doc_no, return_reason, order_date, created_at, coordinator_id, coordinator_name, sales_order_lines(count)";

function range() {
  const t = new Date();
  if (period === "yesterday") { const y = new Date(t); y.setDate(y.getDate() - 1); return [isoDay(y), isoDay(y)]; }
  if (period === "week") { const w = new Date(t); w.setDate(w.getDate() - 6); return [isoDay(w), isoDay(t)]; }
  if (period === "month") return [isoDay(new Date(t.getFullYear(), t.getMonth(), 1)), isoDay(t)];
  return [isoDay(t), isoDay(t)];
}

const who = () => $("kbWho").value;          // mine | all
const saleSel = () => $("kbSale").value;     // "" | sale id
function scoped(q) {
  if (who() === "mine") q = q.eq("coordinator_id", me.id);
  if (saleSel()) q = q.eq("sale_id", saleSel());
  return q;
}

async function load() {
  const [from, to] = range();
  const [inRes, oldRes] = await Promise.all([
    scoped(supabaseClient.from("sales_orders").select(COLS)
      .in("status", ["processing", "keyed", "cancelled"]).gte("order_date", from).lte("order_date", to))
      .order("order_date", { ascending: false }).order("created_at", { ascending: false }).limit(1000),
    scoped(supabaseClient.from("sales_orders").select(COLS)
      .eq("status", "processing").lt("order_date", from))
      .order("order_date", { ascending: true }).limit(500),
  ]);
  if (inRes.error) throw inRes.error;
  orders = inRes.data || [];
  backlog = oldRes.data || [];
  await loadStats();
  render();
}

// การ์ดสรุป: วันนี้เสมอ ไม่ขึ้นกับช่วงวันที่เลือก
async function loadStats() {
  const today = isoDay(new Date());
  const head = { count: "exact", head: true };
  const [a, b, c, d] = await Promise.all([
    scoped(supabaseClient.from("sales_orders").select("id", head).in("status", ["processing", "keyed"]).eq("order_date", today)),
    scoped(supabaseClient.from("sales_orders").select("id", head).eq("status", "processing")),
    scoped(supabaseClient.from("sales_orders").select("id", head).eq("status", "keyed").gte("keyed_at", new Date(today + "T00:00:00").toISOString())),
    scoped(supabaseClient.from("sales_orders").select("id", head).eq("status", "processing").lt("order_date", today)),
  ]);
  stats = { today: a.count || 0, wait: b.count || 0, billed: c.count || 0, late: d.count || 0 };
  $("kbSum").innerHTML = `
    <button type="button" class="k" data-go="today-all"><small>คีย์วันนี้</small><b>${stats.today}</b></button>
    <button type="button" class="k ${stats.wait ? "w" : ""}" data-go="wait"><small>รอใส่เลขบิล Express</small><b>${stats.wait}</b></button>
    <button type="button" class="k" data-go="today-ok"><small>เปิดบิลแล้ววันนี้</small><b>${stats.billed}</b></button>
    <button type="button" class="k ${stats.late ? "w" : ""}" data-go="wait"><small>รอเลขบิล ค้างข้ามวัน</small><b>${stats.late}</b></button>`;
  document.querySelector('[data-n="wait"]').textContent = stats.wait || "";
}

function stBadge(o) {
  if (o.status === "keyed") return `<span class="ke-st ok">เปิดบิลแล้ว</span>`;
  if (o.status === "cancelled") return `<span class="ke-st cx" title="${soEsc(o.return_reason || "")}">ยกเลิก</span>`;
  const days = Math.floor((new Date(isoDay(new Date())) - new Date(o.order_date)) / 864e5);
  return days >= 1 ? `<span class="ke-st late">ค้าง ${days} วัน</span>` : `<span class="ke-st wait">รอเปิดบิล</span>`;
}

function rowHtml(o) {
  const date = isoDay(new Date()) === o.order_date
    ? new Date(o.created_at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })
    : soDate(o.order_date);
  const bill = o.status === "cancelled"
    ? `<span class="muted" style="font-size:12.5px">${soEsc(o.return_reason || "")}</span>`
    : `<input class="kb-bill ${o.express_doc_no ? "saved" : ""}" data-id="${o.id}" value="${soEsc(o.express_doc_no || "")}" placeholder="เลขบิล" autocomplete="off" />`;
  return `<tr data-id="${o.id}">
    <td class="muted">${date}</td>
    <td class="no">${soEsc(o.order_no)}</td>
    <td class="shop"><b>${soEsc(o.shop_name || "-")}</b> <span class="muted">· ${soEsc(o.province || "")}</span></td>
    <td>${soEsc(czFirst(o.sale_name))}</td>
    <td class="r">${o.sales_order_lines?.[0]?.count ?? 0}</td>
    <td>${stBadge(o)}</td>
    <td>${bill}</td>
    <td>${o.status === "cancelled" ? "" : `<a class="kb-open" href="/pages/orders/coord-entry.html?id=${o.id}">ดู / แก้ใบ</a>`}</td>
  </tr>`;
}

function render() {
  const q = norm($("czSearch").value.trim());
  const hit = (o) => !q || norm(`${o.order_no} ${o.shop_name} ${o.sale_name} ${o.express_doc_no || ""} ${o.province || ""}`).includes(q);
  const pass = (o) => stFilter === "all" ? true
    : stFilter === "wait" ? o.status === "processing"
    : stFilter === "ok" ? o.status === "keyed" : o.status === "cancelled";
  const main = orders.filter(pass).filter(hit);
  const old = stFilter === "all" || stFilter === "wait" ? backlog.filter(hit) : [];
  let html = main.map(rowHtml).join("");
  if (old.length) html += `<tr class="sec"><td colspan="8">รอเลขบิล ค้างจากก่อนหน้า ${old.length} ใบ</td></tr>` + old.map(rowHtml).join("");
  $("kbRows").innerHTML = html || `<tr><td colspan="8" class="ke-empty">ไม่มีใบในช่วงนี้</td></tr>`;
}

async function saveBill(inp) {
  const id = inp.dataset.id;
  const o = [...orders, ...backlog].find((x) => x.id === id);
  if (!o) return;
  const v = inp.value.trim();
  if (v === (o.express_doc_no || "")) return true;
  if (v) {
    const { data: dup } = await supabaseClient.from("sales_orders").select("order_no").eq("express_doc_no", v).neq("id", id).limit(1);
    if (dup?.length && !confirm(`เลขบิล ${v} ใช้กับใบ ${dup[0].order_no} แล้ว ยังจะบันทึกไหม?`)) { inp.value = o.express_doc_no || ""; return false; }
  }
  const { data, error } = await supabaseClient.rpc("so_set_bill", { p_order_id: id, p_bill_no: v });
  if (error) { soToast("บันทึกไม่สำเร็จ: " + error.message, "err"); return false; }
  const n = Array.isArray(data) ? data[0] : data;
  Object.assign(o, { status: n.status, express_doc_no: n.express_doc_no });
  inp.classList.toggle("saved", !!n.express_doc_no);
  const tr = inp.closest("tr");
  tr.children[5].innerHTML = stBadge(o);
  soToast(v ? `${o.order_no} · บิล ${v}` : `${o.order_no} · ลบเลขบิลแล้ว`);
  loadStats();
  return true;
}

function bind() {
  $("kbPeriod").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; period = b.dataset.p; [...$("kbPeriod").children].forEach((x) => x.classList.toggle("on", x === b)); load(); });
  $("kbStatus").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; setStatus(b.dataset.s); });
  $("kbWho").addEventListener("change", load);
  $("kbSale").addEventListener("change", load);
  $("czSearch").addEventListener("input", render);
  $("kbSum").addEventListener("click", (e) => {
    const k = e.target.closest("[data-go]"); if (!k) return;
    const [p, s] = k.dataset.go === "wait" ? [period, "wait"] : ["today", k.dataset.go.split("-")[1]];
    if (p !== period) { period = p; [...$("kbPeriod").children].forEach((x) => x.classList.toggle("on", x.dataset.p === p)); }
    setStatus(s); load();
  });

  const rows = $("kbRows");
  rows.addEventListener("focusin", (e) => { if (e.target.matches(".kb-bill")) { rows.querySelectorAll("tr.f").forEach((x) => x.classList.remove("f")); e.target.closest("tr").classList.add("f"); } });
  rows.addEventListener("keydown", async (e) => {
    if (!e.target.matches(".kb-bill")) return;
    const all = [...rows.querySelectorAll(".kb-bill")];
    const i = all.indexOf(e.target);
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      if (e.key === "Enter" && !(await saveBill(e.target))) return;
      // ไปช่องว่างถัดไป (ข้ามช่องที่มีเลขแล้ว ถ้ากด Enter)
      const next = all.slice(i + 1).find((x) => e.key === "ArrowDown" || !x.value.trim());
      if (next) { next.focus(); next.select(); } else e.target.blur();
    }
    if (e.key === "ArrowUp") { e.preventDefault(); const p = all[i - 1]; if (p) { p.focus(); p.select(); } }
  });
  rows.addEventListener("focusout", (e) => { if (e.target.matches(".kb-bill")) saveBill(e.target); });

  document.addEventListener("keydown", (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
    if (typing) return;
    if (e.key === "/") { e.preventDefault(); $("czSearch").focus(); }
    if (e.key === "n" || e.key === "N") location.href = "/pages/orders/coord-entry.html";
  });
}

function setStatus(s) {
  stFilter = s;
  [...$("kbStatus").children].forEach((x) => x.classList.toggle("on", x.dataset.s === s));
  render();
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "salesCoordinator"]);
  me = await soLoadMe();
  if (!me) return;
  czInitShell(me);
  team = await czLoadTeam(me);
  $("kbWho").innerHTML = (team.isAdmin ? "" : `<option value="mine">ใบที่ฉันคีย์</option>`) + `<option value="all">ประสานงานทุกคน</option>`;
  $("kbSale").innerHTML = `<option value="">เซล: ทุกคน</option>` + team.sales.map((s) => `<option value="${soEsc(s.id)}">${soEsc(czName(s))}</option>`).join("");
  const p = new URLSearchParams(location.search);
  if (p.get("status")) setStatus(p.get("status"));
  bind();
  await load();
  const first = $("kbRows").querySelector(".kb-bill:not(.saved)");
  if (first && stFilter === "wait") first.focus();
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
