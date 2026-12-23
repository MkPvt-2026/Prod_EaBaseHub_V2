// =====================================================
// coord-book.js — สมุดใบสั่งขาย (ประสานงานขาย) · 21 ธ.ค. 69
//   ดูใบที่คีย์ไว้ตามช่วงวัน · ไล่ใส่เลขบิล Express ทีละหลายใบ (Enter = บันทึก + ไปแถวถัดไป)
//   ใบรอเลขบิลที่ค้างจากวันก่อน แสดงแยกด้านล่างเสมอเมื่อดู "รอเลขบิล" หรือ "ทั้งหมด"
// =====================================================

let me = null;
let team = null;
const $ = (id) => document.getElementById(id);
// 22 ธ.ค. 69: ช่วงวันที่ = ดรอปดาวน์ วันนี้ / เดือนนี้ / เลือกวันที่ / เลือกเดือน / เลือกปี (ย้อนหลังได้)
let period = "today";
let truncated = false;   // โหลดไม่ครบ (เกิน MAX_ROWS)
const PAGE = 1000, MAX_ROWS = 10000;
let stFilter = "all";
let orders = [];      // ใบในช่วงวันที่เลือก
let backlog = [];     // รอเลขบิล ค้างจากก่อนช่วงวันที่เลือก
let stats = null;

const norm = (s) => String(s ?? "").toLowerCase();
const isoDay = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const COLS = "id, order_no, sale_id, sale_name, shop_name, province, status, express_doc_no, return_reason, order_date, created_at, coordinator_id, coordinator_name, sales_order_lines(count)";

const TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
function fillDays() {
  const y = Number($("kbYear").value), m = Number($("kbMonth").value), sel = $("kbDay"), keep = sel.value;
  const n = m ? new Date(y, m, 0).getDate() : 0;
  sel.innerHTML = `<option value="">ทั้งเดือน</option>` + Array.from({ length: n }, (_, i) => `<option value="${i + 1}">วันที่ ${i + 1}</option>`).join("");
  sel.disabled = !m;
  if (keep && Number(keep) <= n) sel.value = keep;
}

function range() {
  const t = new Date();
  // เลือกเอง: ปี → เดือน (ทั้งปีได้) → วัน (ทั้งเดือนได้)
  if (period === "custom") {
    const y = Number($("kbYear").value) || t.getFullYear();
    const m = Number($("kbMonth").value);
    const d = Number($("kbDay").value);
    if (!m) return [`${y}-01-01`, `${y}-12-31`];
    if (!d) return [isoDay(new Date(y, m - 1, 1)), isoDay(new Date(y, m, 0))];
    const one = isoDay(new Date(y, m - 1, d));
    return [one, one];
  }
  if (period === "month") return [isoDay(new Date(t.getFullYear(), t.getMonth(), 1)), isoDay(t)];
  return [isoDay(t), isoDay(t)];
}

const saleSel = () => $("kbSale").value;     // "" | sale id
function scoped(q) {
  // 22 ธ.ค. 69: เอาตัวเลือก "ใบที่ฉันคีย์" ออก · เห็นใบของเซลที่ฉันดูแล + เซลที่ยังไม่มีผู้ดูแล (สิทธิ์ใน SQL 015)
  if (saleSel()) q = q.eq("sale_id", saleSel());
  return q;
}

async function load() {
  const [from, to] = range();
  // โหลดทีละ 1,000 แถวจนครบ (ดูทั้งปีได้) · เกิน 10,000 ใบ แจ้งให้เลือกช่วงสั้นลง
  const page = (i) => scoped(supabaseClient.from("sales_orders").select(COLS)
      .in("status", ["processing", "keyed", "cancelled"]).gte("order_date", from).lte("order_date", to))
      .order("order_date", { ascending: false }).order("created_at", { ascending: false }).range(i, i + PAGE - 1);
  const oldP = scoped(supabaseClient.from("sales_orders").select(COLS)
      .eq("status", "processing").lt("order_date", from))
      .order("order_date", { ascending: true }).limit(500);
  const all = [];
  truncated = false;
  for (let i = 0; ; i += PAGE) {
    const r = await page(i);
    if (r.error) throw r.error;
    all.push(...(r.data || []));
    if ((r.data || []).length < PAGE) break;
    if (all.length >= MAX_ROWS) { truncated = true; break; }
  }
  const oldRes = await oldP;
  orders = all;
  backlog = oldRes.data || [];
  await loadStats();
  render();
}

// ตัวเลขบนแท็บ "รอเลขบิล" = ใบที่ยังไม่มีเลขบิลทั้งหมด (ไม่ขึ้นกับช่วงวันที่) · 22 ธ.ค. 69 เอาการ์ดสรุปด้านบนออก
async function loadStats() {
  const { count } = await scoped(supabaseClient.from("sales_orders").select("id", { count: "exact", head: true }).eq("status", "processing"));
  stats = { wait: count || 0 };
  // ตัวเลขรอเลขบิล แสดงในตัวเลือกสถานะ
  const opt = $("kbStatus").querySelector('option[value="wait"]');
  if (opt) opt.textContent = stats.wait ? `รอเลขบิล (${stats.wait})` : "รอเลขบิล";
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
  $("kbFoot").textContent = truncated
    ? `แสดง ${orders.length.toLocaleString()} ใบล่าสุดเท่านั้น · ช่วงนี้มีใบเยอะมาก ลองเลือกเป็นเดือนหรือเลือกเซล`
    : "ลบเลขบิลออกแล้วกด Enter = กลับเป็นรอเปิดบิล · เซลกับหัวหน้าเห็นสถานะเปลี่ยนทันที";
}

// กล่องยืนยันทำให้ช่องหลุดโฟกัส (focusout) → ใช้งานเดิมที่รออยู่ ไม่ถามซ้ำ
function saveBill(inp) {
  inp._saving ??= doSaveBill(inp).finally(() => { inp._saving = null; });
  return inp._saving;
}
async function doSaveBill(inp) {
  const id = inp.dataset.id;
  const o = [...orders, ...backlog].find((x) => x.id === id);
  if (!o) return;
  const v = inp.value.trim();
  if (v === (o.express_doc_no || "")) return true;
  if (v) {
    const { data: dup } = await supabaseClient.from("sales_orders").select("order_no").eq("express_doc_no", v).neq("id", id).limit(1);
    if (dup?.length && !(await eaConfirm(`เลขบิล ${v} ใช้กับใบ ${dup[0].order_no} แล้ว ยังจะบันทึกไหม?`, { type: "warning", okText: "บันทึกต่อ" }))) { inp.value = o.express_doc_no || ""; return false; }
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
  $("kbStatus").addEventListener("change", () => setStatus($("kbStatus").value));
  $("kbPeriod").addEventListener("change", () => {
    period = $("kbPeriod").value;
    $("kbCustom").hidden = period !== "custom";
    load();
  });
  // ปี/เดือน/วัน เปลี่ยนเมื่อไร กรองทันที · วันเลือกได้เมื่อเลือกเดือนแล้ว
  $("kbYear").addEventListener("change", () => { fillDays(); load(); });
  $("kbMonth").addEventListener("change", () => { fillDays(); load(); });
  $("kbDay").addEventListener("change", load);
  $("kbSale").addEventListener("change", load);
  $("czSearch").addEventListener("input", render);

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
  $("kbStatus").value = s;
  render();
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "salesCoordinator"]);
  me = await soLoadMe();
  if (!me) return;
  czInitShell(me);
  team = await czLoadTeam(me);
  $("kbSale").innerHTML = `<option value="">${team.isAdmin ? "เซล: ทุกคน" : "เซล: ทุกคนที่ฉันดูแล"}</option>` + team.visibleSales.map((s) => `<option value="${soEsc(s.id)}">${soEsc(czName(s))}</option>`).join("");
  const p = new URLSearchParams(location.search);
  if (p.get("status")) setStatus(p.get("status"));
  const now = new Date();
  $("kbYear").innerHTML = [0, 1, 2, 3, 4].map((i) => now.getFullYear() - i).map((y) => `<option value="${y}">ปี ${y + 543}</option>`).join("");
  $("kbMonth").innerHTML = `<option value="">ทั้งปี</option>` + TH_MONTHS.map((n, i) => `<option value="${i + 1}">${n}</option>`).join("");
  fillDays();
  bind();
  await load();
  const first = $("kbRows").querySelector(".kb-bill:not(.saved)");
  if (first && stFilter === "wait") first.focus();
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
