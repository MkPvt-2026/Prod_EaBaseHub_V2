// =====================================================
// coord-ship.js — นัดส่ง (ประสานงานขาย) · 21 ธ.ค. 69
//   มีแค่ "วันนัดส่ง" (คอลัมน์ delivery_date เดิม) + ส่งโดย (ว่าง = รถบริษัท)
//   เปลี่ยนแล้วบันทึกทันทีผ่าน rpc so_set_ship (sql/migrations/014_coord_ship_claims.sql)
//   22 ธ.ค. 69: เห็นคิวนัดส่งของทุกคน (rpc so_ship_board · SQL 015) จะได้ไม่นัดชนกัน
//               แก้ได้เฉพาะใบของเซลที่ตัวเองดูแล ใบของคนอื่นดูอย่างเดียว
// =====================================================

let me = null;
let team = null;
let orders = [];
let when = "all";        // เปิดหน้ามาแสดง "ทั้งหมด" ก่อนเสมอ
const $ = (id) => document.getElementById(id);
const norm = (s) => String(s ?? "").toLowerCase();
const isoDay = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDay(d); };
const OTHER = "__other";

function thDay(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  const wd = d.toLocaleDateString("th-TH", { weekday: "short" });
  return `${wd} ${soDate(iso)}`;
}

async function load() {
  const since = addDays(-45);
  const board = await supabaseClient.rpc("so_ship_board", { p_since: since });
  if (!board.error) {
    orders = (board.data || []).map((o) => ({ ...o, mine: team.isAdmin || o.mine }));
    render();
    return;
  }
  if (!/so_ship_board/.test(board.error.message || "")) { soToast("โหลดคิวรวมไม่สำเร็จ: " + board.error.message, "err"); }
  // ยังไม่ได้รัน SQL 015 → อ่านตรงจากตาราง (เห็นเท่าที่สิทธิ์อนุญาต)
  const { data, error } = await supabaseClient.from("sales_orders")
    .select("id, order_no, sale_id, sale_name, shop_name, province, status, express_doc_no, order_date, created_at, delivery_date, ship_by, sales_order_lines(count)")
    .in("status", ["processing", "keyed", "submitted"])
    .or(`order_date.gte.${since},delivery_date.gte.${addDays(-1)}`)
    .order("order_date", { ascending: false }).limit(1500);
  if (error) {
    const hint = /ship_by/.test(error.message) ? " (ยังไม่ได้รัน SQL 014)" : "";
    $("spRows").innerHTML = `<tr><td colspan="7" class="ke-empty">โหลดไม่สำเร็จ: ${soEsc(error.message)}${hint}</td></tr>`;
    return;
  }
  orders = (data || []).map((o) => ({ ...o, line_count: o.sales_order_lines?.[0]?.count ?? 0, mine: team.canSee(o.sale_id) }));
  render();
}

// ตัวกรอง "เซล" (ดรอปดาวน์หลังแท็บ) · ทุกส่วนของหน้าแสดงตามนี้: ตัวเลขในแท็บ แถบคิวส่ง 7 วัน และตาราง
function scopeOk(o) {
  const v = String($("spScope").value || "all");
  if (v === "all") return true;
  return czScopeOk(team, v, o.sale_id);
}
const scopeLabel = () => { const sel = $("spScope"); return sel.options[sel.selectedIndex]?.textContent || ""; };

function bucket(o) {
  const t = addDays(0), tm = addDays(1), wk = addDays(7);
  if (o.wait_mfg) return "wait";
  if (!o.delivery_date) return "none";
  if (o.delivery_date < t) return "past";
  if (o.delivery_date === t) return "today";
  if (o.delivery_date === tm) return "tomorrow";
  if (o.delivery_date <= wk) return "next";
  return "later";
}

// เลขใบ + เลขบิล Express ตัวเล็กข้างใต้ (ถ้าเปิดบิลแล้ว) · สถานะบิลดูที่สมุดใบสั่งขาย
const noCell = (o) => `${soEsc(o.order_no)}${o.express_doc_no ? `<small class="sp-bill">${soEsc(o.express_doc_no)}</small>` : ""}`;

function row(o) {
  const other = !!o.ship_by;
  if (!o.mine) {
    return `<tr class="ro" data-ro="1" title="ใบของประสานงานคนอื่น · ดูอย่างเดียว">
    <td class="muted">${soDate(o.order_date)}</td>
    <td class="no">${noCell(o)}</td>
    <td class="shop"><b>${soEsc(o.shop_name || "-")}</b> <span class="muted">· ${soEsc(o.province || "")}</span></td>
    <td class="c-sale">${soEsc(czFirst(o.sale_name))}</td>
    <td class="r c-n">${o.line_count ?? 0}</td>
    <td>${o.wait_mfg ? `<span class="ke-st wait">รอผลิต</span>${o.delivery_date ? ` <span class="muted">ประมาณ ${soEsc(thDay(o.delivery_date))}</span>` : ""}` : o.delivery_date ? `<b>${soEsc(thDay(o.delivery_date))}</b>` : `<span class="muted">ยังไม่นัด</span>`}</td>
    <td>${soEsc(o.ship_by || "รถบริษัท")}</td>
  </tr>`;
  }
  return `<tr data-id="${o.id}">
    <td class="muted">${soDate(o.order_date)}</td>
    <td class="no">${noCell(o)}</td>
    <td class="shop"><b>${soEsc(o.shop_name || "-")}</b> <span class="muted">· ${soEsc(o.province || "")}</span></td>
    <td class="c-sale">${soEsc(czFirst(o.sale_name))}</td>
    <td class="r c-n">${o.line_count ?? 0}</td>
    <td style="white-space:nowrap"><input type="date" class="sp-date ${o.delivery_date ? (o.wait_mfg ? "approx" : "set") : ""}" value="${soEsc(o.delivery_date || "")}" title="${o.wait_mfg ? "วันส่งประมาณ (ยังรอผลิต)" : "วันนัดส่ง"}" /><button type="button" class="sp-wait ${o.wait_mfg ? "on" : ""}" data-wait="1" title="${o.wait_mfg ? "ผลิตเสร็จแล้ว กดเพื่อยกเลิกรอผลิต (วันที่ใส่ไว้จะเป็นวันส่งจริง)" : "ยังไม่มีของ รอผลิตก่อน (ใส่วันประมาณได้)"}">รอผลิต</button>${o.wait_mfg && o.delivery_date ? `<span class="sp-approx">ประมาณ</span>` : ""}</td>
    <td style="white-space:nowrap"><select class="sp-by"><option value="">รถบริษัท</option><option value="${OTHER}" ${other ? "selected" : ""}>ขนส่งอื่น</option></select>${other ? `<input class="sp-other" value="${soEsc(o.ship_by)}" placeholder="ชื่อขนส่ง" />` : ""}</td>
  </tr>`;
}

function render() {
  const q = norm($("czSearch").value.trim());
  const list = orders.filter(scopeOk).filter((o) => !q || norm(`${o.order_no} ${o.shop_name} ${o.sale_name} ${o.express_doc_no || ""} ${o.province || ""}`).includes(q));
  const cnt = { none: 0, wait: 0, today: 0, tomorrow: 0, next: 0 };
  list.forEach((o) => { const b = bucket(o); if (cnt[b] !== undefined) cnt[b]++; });
  Object.entries(cnt).forEach(([k, v]) => { const el = document.querySelector(`[data-n="${k}"]`); if (el) el.textContent = v || ""; });

  let html = "";
  const sec = (title, rows) => { if (rows.length) html += `<tr class="sec"><td colspan="7">${title} · ${rows.length} ใบ</td></tr>` + rows.map(row).join(""); };
  const byDate = (a, b) => String(a.delivery_date).localeCompare(String(b.delivery_date)) || String(a.shop_name).localeCompare(String(b.shop_name), "th");
  const byOrder = (a, b) => String(a.order_date).localeCompare(String(b.order_date));
  if (when === "none" || when === "all") sec("ยังไม่นัดวันส่ง", list.filter((o) => bucket(o) === "none").sort(byOrder));
  if (when === "wait" || when === "all") sec("รอผลิต", list.filter((o) => bucket(o) === "wait")
    .sort((a, b) => String(a.delivery_date || "9999").localeCompare(String(b.delivery_date || "9999")) || byOrder(a, b)));
  if (when === "today" || when === "all") sec(`วันนี้ ${thDay(addDays(0))}`, list.filter((o) => bucket(o) === "today"));
  if (when === "tomorrow" || when === "all" || when === "next") sec(`พรุ่งนี้ ${thDay(addDays(1))}`, list.filter((o) => bucket(o) === "tomorrow"));
  if (when === "next" || when === "all") {
    const days = [...new Set(list.filter((o) => ["next", "later"].includes(bucket(o)) && (when === "all" || bucket(o) === "next")).map((o) => o.delivery_date))].sort();
    days.forEach((d) => sec(thDay(d), list.filter((o) => o.delivery_date === d).sort(byDate)));
  }
  if (when === "all") sec("ส่งไปแล้ว (ตามวันนัด)", list.filter((o) => bucket(o) === "past").sort(byDate).reverse());
  renderDays();
  $("spCount").textContent = `${scopeLabel()} · ${list.length} ใบ`;
  $("spRows").innerHTML = html || `<tr><td colspan="7" class="ke-empty">${czMineEmptyHint(team, $("spScope").value) || (when === "none" ? "ทุกใบนัดวันส่งแล้ว" : when === "wait" ? "ไม่มีใบรอผลิต" : "ไม่มีใบในช่วงนี้")}</td></tr>`;
}

// คิวรถ 7 วันข้างหน้าของทุกคน (ไม่ขึ้นกับตัวกรอง) จะได้เห็นว่าวันไหนแน่น
function renderDays() {
  const box = $("spDays");
  if (!box) return;
  const cells = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(i);
    const all = orders.filter((o) => o.delivery_date === d && scopeOk(o));
    const approx = all.filter((o) => o.wait_mfg).length;      // รอผลิต วันประมาณ ไม่นับรวมกับวันจริง
    const list = all.filter((o) => !o.wait_mfg);
    const truck = list.filter((o) => !o.ship_by).length;
    const mine = list.filter((o) => czScopeOk(team, "mine", o.sale_id)).length;
    cells.push(`<div class="sp-day ${i === 0 ? "today" : ""}" title="${list.length} ใบ (รถบริษัท ${truck} · ขนส่งอื่น ${list.length - truck})">
      <small>${i === 0 ? "วันนี้" : i === 1 ? "พรุ่งนี้" : soEsc(thDay(d))}</small>
      <b>${truck}</b><span>รถบริษัท${list.length - truck ? ` · อื่น ${list.length - truck}` : ""}${approx ? ` · <i class="sp-ap">ประมาณ ${approx}</i>` : ""}</span>
      <em>${mine && $("spScope").value === "all" ? `ของฉัน ${mine}` : "&nbsp;"}</em></div>`);
  }
  box.innerHTML = `<div class="sp-days-lb">คิวส่ง 7 วัน<br /><span class="muted">${soEsc(scopeLabel())}</span></div>` + cells.join("");
}

async function save(tr, patch) {
  const o = orders.find((x) => x.id === tr.dataset.id);
  if (!o) return;
  const date = patch.date !== undefined ? patch.date : o.delivery_date;
  const by = patch.by !== undefined ? patch.by : o.ship_by;
  const args = { p_order_id: o.id, p_date: date || null, p_ship_by: by || null };
  if (patch.wait !== undefined) args.p_wait = patch.wait;
  const { data, error } = await supabaseClient.rpc("so_set_ship", args);
  if (error) { soToast("บันทึกไม่สำเร็จ: " + error.message + (args.p_wait !== undefined && /p_wait|so_set_ship/.test(error.message) ? " (ยังไม่ได้รัน SQL 016)" : ""), "err"); render(); return; }
  const n = Array.isArray(data) ? data[0] : data;
  o.delivery_date = n ? n.delivery_date : (date || null);
  o.ship_by = n ? n.ship_by : (by || null);
  o.wait_mfg = n ? !!n.wait_mfg : !!patch.wait;
  soToast(o.wait_mfg ? `${o.shop_name} · รอผลิต` : o.delivery_date ? `${o.shop_name} · นัดส่ง ${thDay(o.delivery_date)} · ${o.ship_by || "รถบริษัท"}` : `${o.shop_name} · ${patch.wait === false ? "ยกเลิกรอผลิตแล้ว" : "ลบวันนัดส่งแล้ว"}`);
}

function bind() {
  $("spWhen").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; when = b.dataset.w; [...$("spWhen").children].forEach((x) => x.classList.toggle("on", x === b)); render(); });
  $("spScope").addEventListener("change", render);
  $("spScope").addEventListener("input", render);
  $("czSearch").addEventListener("input", render);
  const rows = $("spRows");
  rows.addEventListener("change", async (e) => {
    const tr = e.target.closest("tr[data-id]"); if (!tr) return;
    if (e.target.matches(".sp-date")) { await save(tr, { date: e.target.value || null }); e.target.classList.toggle("set", !!e.target.value); }
    if (e.target.matches(".sp-by")) {
      if (e.target.value === OTHER) {
        if (!tr.querySelector(".sp-other")) e.target.insertAdjacentHTML("afterend", `<input class="sp-other" placeholder="ชื่อขนส่ง แล้ว Enter" />`);
        tr.querySelector(".sp-other").focus();
      } else { tr.querySelector(".sp-other")?.remove(); await save(tr, { by: null }); }
    }
    if (e.target.matches(".sp-other")) await save(tr, { by: e.target.value.trim() || null });
  });
  rows.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches(".sp-other")) e.target.blur(); });
  rows.addEventListener("click", async (e) => {
    const w = e.target.closest("[data-wait]");
    if (w) { const tr = w.closest("tr[data-id]"); const o = orders.find((x) => x.id === tr.dataset.id); await save(tr, { wait: !o?.wait_mfg }); render(); return; }
    const b = e.target.closest("[data-q]"); if (!b) return;
    const tr = b.closest("tr[data-id]");
    await save(tr, { date: addDays(Number(b.dataset.q)) });
    render();
  });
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
  // เปิดมาเห็นคิวของทุกคนก่อน · แก้ได้เฉพาะใบของเซลที่ฉันดูแล + เซลที่ยังไม่มีผู้ดูแล (ใบคนอื่นเป็นสีเทา)
  $("spScope").innerHTML = czScopeOptions(team, { allLabel: "คิวของทุกคน", withOthers: true });
  bind();
  await load();
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
