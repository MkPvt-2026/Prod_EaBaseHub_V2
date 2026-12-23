// =====================================================
// salesDashboard.js — ยอดขายของฉัน / ยอดขายรวม (23 ธ.ค. 2569)
// ใช้ 2 หน้า: salesDashboard.html = ยอดของตัวเอง · marketing/mk-total.html (<body data-team>) = รวมทุกเซล
//   หน้ารวมใช้ฟังก์ชัน team_sales_rows (sql/migrations/025) จัดวาง 3 คอลัมน์ และเพิ่มตัวกรอง/กราฟ/คอลัมน์ "เซล"
// • ข้อมูลชุดเดียวกับที่ Manager นำเข้าทุกวัน ผ่านฟังก์ชัน my_sales_rows (sql/migrations/024)
//   ฐานข้อมูลส่งมาเฉพาะรายการของรหัสเซลที่ผูกกับบัญชีนี้ ไม่มีต้นทุน/กำไร
// • ผูกรหัสเซลที่หน้า Admin → ผู้ใช้งาน → แก้ไข
// • ทุกช่อง กราฟ และตาราง แสดงตามช่วงวันที่และตัวกรอง · ยกเว้น "ยอดขายเดือนปัจจุบัน" ที่ใช้เดือนตามปฏิทินเสมอ
// • หมวดแยกจากคำขึ้นต้นของชื่อสินค้า → เพิ่ม/แก้ที่ GROUPS
// =====================================================
(function () {
  "use strict";

  const TEAM = document.body.hasAttribute("data-team"); // true = หน้ายอดขายรวม

  // [ชื่อหมวด, ชื่อสินค้าขึ้นต้นด้วย] · ตรวจจากบนลงล่าง
  const GROUPS = [
    ["ถุงเพาะชำ", /^ถุงเพาะ/], ["ถุงขยะ", /^ถุงขยะ/], ["ถุงอเนกประสงค์", /^ถุงอเนก/], ["ถุงห่อฝรั่ง", /^ถุงห่อ/],
    ["ถาดเพาะชำ", /^ถาดเพาะ/], ["ตาข่ายแข็ง", /^ตาข่ายแข็ง/], ["ตาข่าย", /^ตาข่าย/],
    ["ดำเงิน", /^ดำเงิน/], ["ผ้าปูพื้น", /^ผ้าปู/], ["กรีนเฮ้าส์", /^กรีนเฮ/],
    ["พีอี", /^พีอี/], ["ท่อ", /^ท่อ/], ["เทปน้ำพุ่ง", /^เทปน้ำพุ่ง/], ["เทปน้ำหยด", /^เทปน้ำหยด/], ["สายยาง PVC", /^สายยาง/], ["บัวรดน้ำ", /^บัวรด/],
  ];
  const PROVINCES = new Set("กระบี่|กรุงเทพมหานคร|กาญจนบุรี|กาฬสินธุ์|กำแพงเพชร|ขอนแก่น|จันทบุรี|ฉะเชิงเทรา|ชลบุรี|ชัยนาท|ชัยภูมิ|ชุมพร|เชียงราย|เชียงใหม่|ตรัง|ตราด|ตาก|นครนายก|นครปฐม|นครพนม|นครราชสีมา|นครศรีธรรมราช|นครสวรรค์|นนทบุรี|นราธิวาส|น่าน|บึงกาฬ|บุรีรัมย์|ปทุมธานี|ประจวบคีรีขันธ์|ปราจีนบุรี|ปัตตานี|พระนครศรีอยุธยา|พะเยา|พังงา|พัทลุง|พิจิตร|พิษณุโลก|เพชรบุรี|เพชรบูรณ์|แพร่|ภูเก็ต|มหาสารคาม|มุกดาหาร|แม่ฮ่องสอน|ยโสธร|ยะลา|ร้อยเอ็ด|ระนอง|ระยอง|ราชบุรี|ลพบุรี|ลำปาง|ลำพูน|เลย|ศรีสะเกษ|สกลนคร|สงขลา|สตูล|สมุทรปราการ|สมุทรสงคราม|สมุทรสาคร|สระแก้ว|สระบุรี|สิงห์บุรี|สุโขทัย|สุพรรณบุรี|สุราษฎร์ธานี|สุรินทร์|หนองคาย|หนองบัวลำภู|อ่างทอง|อำนาจเจริญ|อุดรธานี|อุตรดิตถ์|อุทัยธานี|อุบลราชธานี".split("|"));
  const COLORS = TEAM
    ? ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a1c", "#6a4ce2", "#8d5a2b"]
    : ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"];
  const REST = "#b4bcc8";
  const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const sum = (a) => a.reduce((s, x) => s + x.amount, 0);

  // ---------- วันที่ (สตริง YYYY-MM-DD ล้วน ไม่มีเรื่องเขตเวลา) ----------
  const ymd = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const parts = (s) => s.split("-").map(Number);
  const addDays = (s, n) => { const [y, m, d] = parts(s); return ymd(y, m, d + n); };
  const monthEnd = (y, m) => ymd(y, m + 1, 0);
  const yy = (y) => String(y + 543).slice(-2);
  const thDate = (s) => { const [y, m, d] = parts(s); return `${d} ${MONTHS[m - 1]} ${yy(y)}`; };
  function thRange(a, b) {
    if (a === b) return thDate(a);
    const [y1, m1, d1] = parts(a), [y2, m2] = parts(b);
    if (y1 === y2 && m1 === m2) return `${d1} – ${thDate(b)}`;
    return y1 === y2 ? `${d1} ${MONTHS[m1 - 1]} – ${thDate(b)}` : `${thDate(a)} – ${thDate(b)}`;
  }

  // มุมมองของรายการ: n = เซล (หน้ารวม) · g = หมวด · v = จังหวัด · s = ร้าน · p = สินค้า · d = วันที่ · u = หน่วย · c = หมวดแยกตามหน่วย (หน้ารวม)
  const DIM = {
    n: { label: "เซล", name: (x) => x.sale },
    g: { label: "หมวด", name: (x) => x.g },
    v: { label: "จังหวัด", name: (x) => x.v },
    s: { label: "ลูกค้า", name: (x) => x.shop },
    p: { label: "รายการสินค้า/รหัส", name: (x) => (x.code ? `${x.item} / ${x.code}` : x.item) },
    d: { label: "วันที่", name: (x) => thDate(x.d) },
    u: { label: "หน่วย", name: (x) => x.u || "ไม่ระบุหน่วย" },
    c: { label: "หมวด", name: (x) => (x.u ? `${x.g} (${x.u})` : x.g) },
  };
  const FILTERS = TEAM ? ["n", "g", "v", "s", "p"] : ["g", "v", "s", "p"];
  const TOP = TEAM ? 7 : 6; // จำนวนชิ้นในวงกลม ที่เหลือรวมเป็น "อื่นๆ"

  // แบบกราฟที่เลือกได้ในแต่ละช่องของหน้ารวม (ตัวแรก = แบบเริ่มต้น) · จำไว้ในเครื่อง
  const TYPES = { n: ["donut", "pie", "bar"], g: ["pie", "donut", "bar"], c: ["combo", "bars", "lines"] };
  const TYPE_NAME = { pie: "พาย", donut: "โดนัท", bar: "แท่ง", combo: "เส้น + แท่ง", bars: "แท่งคู่", lines: "เส้นคู่" };
  const TYPE_ICON = {
    pie: '<path d="M9 2.5a6.5 6.5 0 1 0 6.5 6.5H9z"/><path d="M11.8 2.2a6.5 6.5 0 0 1 4 4h-4z"/>',
    donut: '<circle cx="9" cy="9" r="6.5"/><circle cx="9" cy="9" r="2.6"/>',
    bar: '<path d="M3 2.5v13M3 5h11M3 9h7.5M3 13h4.5"/>',
    combo: '<path d="M4 15.5v-4M9 15.5V9M14 15.5v-5M2.5 7 7 3.5l4 2.5 4.5-3.5"/>',
    bars: '<path d="M3.5 15.5v-9M6.5 15.5v-5M11.5 15.5V3M14.5 15.5V8"/>',
    lines: '<path d="M2.5 11 7 5l4 3 4.5-5M2.5 15l4.5-3 4 2 4.5-4"/>',
  };
  const TYPE_KEY = "ea-total-chart-types";
  const icon = (t) => `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${TYPE_ICON[t]}</svg>`;
  const chart = {};      // {n, g, c} = แบบที่ใช้อยู่

  let R = null;          // ผลล่าสุดจากฐานข้อมูล
  let all = [], monthAll = [];   // รายการของช่วงที่เลือก / เดือนปัจจุบัน (ยังไม่กรอง)
  let rows = [], monthRows = []; // หลังกรอง
  const pick = { n: new Set(), g: new Set(), v: new Set(), s: new Set(), p: new Set() };
  let openF = null, draft = null; // ตัวกรองที่เปิดอยู่ และค่าที่ติ๊กไว้แต่ยังไม่กด "ดูผล"
  let shopTotal = 0;
  let ownShops = null;   // ร้านทั้งหมดที่รับผิดชอบ (โหลดเมื่อกดดู)
  let page = 0, per = 6;
  let pickYear = null;
  let reqNo = 0;
  let views = [];        // กล่องรายละเอียดที่เปิดซ้อนกัน (ปุ่มกลับ)

  // ---------- โหลด ----------
  async function load(from, to) {
    const my = ++reqNo;
    $("sdDate").disabled = true;
    if (TEAM) eaBusy.on($("sdDate"), "กำลังโหลด...");
    try {
      const { data, error } = await supabaseClient.rpc(TEAM ? "team_sales_rows" : "my_sales_rows", { p_from: from || null, p_to: to || null });
      if (my !== reqNo) return;
      if (error) throw error;
      R = data;
      readRows();
      render();
    } catch (e) {
      if (my !== reqNo) return;
      console.error("sales rows:", e);
      const noSql = e.code === "PGRST202" || e.code === "42883";
      message(noSql ? "หน้านี้ยังเปิดใช้ไม่ได้" : "โหลดยอดขายไม่สำเร็จ",
        noSql ? `ให้ผู้ดูแลระบบรัน sql/migrations/${TEAM ? "025_team_sales_rows" : "024_sales_own_rows"}.sql ใน Supabase` : "ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง", "ลองใหม่", () => load(from, to));
      $("sdDate").disabled = !(R && R.first_date);
    } finally {
      if (TEAM && my === reqNo) eaBusy.off($("sdDate"));
    }
  }

  // จังหวัด = วงเล็บท้ายชื่อร้านใน Express · ไม่มี → จังหวัดของร้านในระบบ
  function provinceOf(name, fallback) {
    const inName = [...name.matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim()).reverse().find((t) => PROVINCES.has(t));
    return inName || String(fallback || "").trim() || "ไม่ระบุจังหวัด";
  }
  function readRows() {
    all = []; monthAll = [];
    if (!R.rows) return;
    const shops = {};
    Object.entries(R.shops).forEach(([k, [name, prov]]) => { shops[k] = { name: name || k || "ไม่ระบุร้าน", v: provinceOf(name || "", prov) }; });
    const mEnd = monthEnd(...parts(R.month).slice(0, 2));
    const people = TEAM ? readPeople() : {};
    const product = (item, code, u) => { const g = GROUPS.find((x) => x[1].test(item)); return { item, code, u, p: item + "|" + u, g: g ? g[0] : "อื่นๆ", c: (g ? g[0] : "อื่นๆ") + "|" + u }; };
    const products = TEAM ? R.products.map((x) => product(...x)) : [];
    R.rows.forEach((r) => {
      const [d, s] = r;
      const x = TEAM
        ? { d, s, shop: shops[s].name, v: shops[s].v, ...products[r[2]], qty: Number(r[3]), amount: Number(r[4]), n: r[5], sale: people[r[5]] }
        : { d, s, shop: shops[s].name, v: shops[s].v, ...product(r[2], r[3], r[4]), qty: Number(r[5]), amount: Number(r[6]) };
      if (d >= R.from && d <= R.to) all.push(x);
      if (d >= R.month && d <= mEnd) monthAll.push(x);
    });
  }
  // รหัสเซล → ชื่อ (ตัดเบอร์โทรท้ายชื่อที่มากับ Express) · ชื่อซ้ำกันใส่รหัสต่อท้าย
  function readPeople() {
    const list = Object.entries(R.people).map(([code, name]) => [code, name.replace(/\s*\d[\d-]{7,12}\d$/, "") || code || "ไม่ระบุเซล"]);
    return Object.fromEntries(list.map(([code, name]) => [code, list.filter((x) => x[1] === name).length > 1 ? `${name} (${code || "ไม่มีรหัส"})` : name]));
  }
  const pass = (x, skip) => FILTERS.every((k) => k === skip || !pick[k].size || pick[k].has(x[k]));

  // ร้านทั้งหมดที่เซลคนนี้ดูแล (นับแบบเดียวกับหน้า "ร้านของฉัน")
  async function loadShopCount() {
    try {
      const { data: { user } } = await supabaseClient.auth.getUser();
      const { count, error } = await supabaseClient.from("shops").select("id", { count: "exact", head: true }).eq("sale_id", user.id);
      if (error) throw error;
      shopTotal = count || 0;
      $("sdOwnN").textContent = num(shopTotal);
      $("sdOwn").hidden = false;
      drawShopCount();
    } catch (e) { console.warn("shops:", e); }
  }
  async function loadOwnShops() {
    const { data: { user } } = await supabaseClient.auth.getUser();
    const list = [];
    for (let i = 0; ; i += 1000) { // Supabase ให้ครั้งละ 1,000 แถว
      const { data, error } = await supabaseClient.from("shops").select("id, shop_name, shop_code, province").eq("sale_id", user.id).order("shop_name").order("id").range(i, i + 999);
      if (error) throw error;
      list.push(...data);
      if (data.length < 1000) break;
    }
    ownShops = list.map((x) => ({ key: String(x.shop_code || "").trim(), name: String(x.shop_name || x.shop_code || "ไม่ระบุชื่อ").trim(), v: String(x.province || "").trim() || "–" }));
  }
  async function loadBell() {
    try {
      const { data: { user } } = await supabaseClient.auth.getUser();
      const { count, error } = await supabaseClient.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_read", false);
      if (error) throw error;
      $("sdBell").textContent = count > 99 ? "99+" : count;
      $("sdBell").hidden = !count;
    } catch (e) { console.warn("notifications:", e); }
  }
  function drawShopCount() {
    if (!R || !R.first_date) return;
    const n = new Set(rows.map((x) => x.s)).size;
    if (TEAM) { $("sdCust").textContent = num(n); return; }
    $("sdCust").innerHTML = num(n) + (shopTotal >= n && shopTotal ? ` <small>จาก ${num(shopTotal)} ร้าน</small>` : " <small>ร้าน</small>");
  }

  function message(title, text, btn, fn) {
    if (!R || !R.first_date) ["sdCust", "sdNet", "sdMonth"].concat(TEAM ? [] : "sdQty").forEach((id) => { $(id).textContent = "–"; });
    $("sdCharts").hidden = $("sdTable").hidden = true;
    const m = $("sdMsg");
    m.hidden = false;
    m.innerHTML = `<b>${esc(title)}</b><p>${esc(text)}</p>${btn ? `<button type="button">${esc(btn)}</button>` : ""}`;
    if (btn) m.querySelector("button").onclick = fn;
    if (!R || !R.from) $("sdDateTx").textContent = "เลือกช่วงวันที่";
  }

  // รวมรายการตามมุมมอง k เรียงยอดมากไปน้อย
  function rollup(list, k) {
    const m = new Map();
    list.forEach((x) => {
      const o = m.get(x[k]) || { key: x[k], name: DIM[k].name(x), amount: 0, rows: [] };
      o.amount += x.amount; o.rows.push(x);
      m.set(x[k], o);
    });
    return [...m.values()].sort((a, b) => b.amount - a.amount);
  }
  // จำนวน: หน่วยต่างกันบวกกันไม่ได้ → แสดงหน่วยที่มีรายการมากสุด
  function units(list) {
    const m = new Map();
    list.forEach((x) => { const o = m.get(x.u) || { u: x.u, qty: 0, n: 0 }; o.qty += x.qty; o.n++; m.set(x.u, o); });
    return [...m.values()].sort((a, b) => b.n - a.n);
  }
  const qtyText = (list) => { const u = units(list); return u.length ? `${num(u[0].qty)} ${u[0].u}${u.length > 1 ? ` · อีก ${u.length - 1} หน่วย` : ""}` : "0"; };

  // ---------- วาดหน้า ----------
  function render() {
    if (!TEAM && !R.code) return message("บัญชีนี้ยังไม่ได้ผูกรหัสเซล", "แจ้งแอดมินให้ใส่รหัสเซลใน Express ที่หน้าจัดการผู้ใช้");
    if (!R.first_date) return message(TEAM ? "ยังไม่มียอดขายในระบบ" : "ยังไม่มียอดขายของรหัส " + R.code, "ยอดจะขึ้นหลังจาก Manager นำเข้าข้อมูลจาก Express");
    rows = all.filter((x) => pass(x));
    monthRows = monthAll.filter((x) => pass(x));
    page = 0;
    $("sdDate").disabled = false;
    if (!TEAM) $("sdOwn").disabled = false;
    $("sdDateTx").textContent = thRange(R.from, R.to);
    const [my, mm] = parts(R.month), u = units(rows);
    drawShopCount();
    if (!TEAM) $("sdQty").innerHTML = u.length ? `${num(u[0].qty)} <small>${esc(u[0].u)}${u.length > 1 ? ` · อีก ${u.length - 1} หน่วย` : ""}</small>` : "0";
    $("sdNet").textContent = money(sum(rows));
    $("sdMonthLb").textContent = `ยอดขายเดือนปัจจุบัน ${TEAM ? `${MONTHS[mm - 1]} ${yy(my)} (บาท)` : `(${MONTHS[mm - 1]} ${yy(my)})`}`;
    if (TEAM) drawAsof();
    $("sdMonth").textContent = money(sum(monthRows));
    drawFilters();
    if (!all.length) return message("ไม่มียอดขายในช่วงนี้", `${TEAM ? "ข้อมูล" : "ข้อมูลของคุณ"}มีตั้งแต่ ${thDate(R.first_date)} เลือกช่วงวันที่อื่นได้`);
    if (!rows.length) return message("ไม่มีรายการตามตัวกรอง", "ลองเปลี่ยนตัวกรองหรือช่วงวันที่", "ล้างตัวกรองทั้งหมด", () => { FILTERS.forEach((k) => pick[k].clear()); render(); });
    $("sdMsg").hidden = true;
    $("sdCharts").hidden = $("sdTable").hidden = false;
    if (TEAM) drawPies();
    else { pie("sdPieG", "g", 0); pie("sdPieV", "v", 32); pie("sdPieS", "s", 0); }
    fit();
  }
  // "ข้อมูลถึง ..." ข้างชื่อหน้าบนแถบบนของ mk-shell.js
  function drawAsof() {
    const h = document.querySelector(".mkx-top h1"); if (!h) return;
    if (!$("sdTop")) h.insertAdjacentHTML("beforeend", '<small id="sdTop"></small>');
    $("sdTop").textContent = `ข้อมูลถึง ${thDate(R.last_date)}`;
  }

  // ---------- เลือกแบบกราฟ (หน้ารวม) ----------
  const HOLE = { pie: 0, donut: 38, bar: "bar" };
  function readTypes() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(TYPE_KEY)) || {}; } catch (e) { /* อ่านไม่ได้ = ใช้แบบเริ่มต้น */ }
    Object.keys(TYPES).forEach((k) => { chart[k] = TYPES[k].includes(saved[k]) ? saved[k] : TYPES[k][0]; });
  }
  function drawTypes() {
    document.querySelectorAll(".sd-type").forEach((b) => {
      b.innerHTML = icon(chart[b.dataset.typeOf]) + '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6" /></svg>';
    });
  }
  function closeTypes() {
    const m = document.querySelector(".sd-types"); if (m) m.remove();
    document.querySelectorAll(".sd-type").forEach((b) => b.setAttribute("aria-expanded", "false"));
  }
  function openTypes(b) {
    const k = b.dataset.typeOf;
    b.setAttribute("aria-expanded", "true");
    b.insertAdjacentHTML("afterend", `<div class="sd-types" role="menu">${TYPES[k].map((t) => `<button type="button" role="menuitemradio" aria-checked="${t === chart[k]}" data-type="${t}" data-of="${k}">${icon(t)}<span>${TYPE_NAME[t]}</span></button>`).join("")}</div>`);
  }
  function setType(k, t) {
    chart[k] = t;
    try { localStorage.setItem(TYPE_KEY, JSON.stringify(chart)); } catch (e) { /* จำไม่ได้ก็ยังเปลี่ยนได้ */ }
    drawPies(); drawCombo();
    document.querySelector(`.sd-type[data-type-of="${k}"]`).focus();
  }
  function drawPies() { drawTypes(); pie("sdPieN", "n", HOLE[chart.n]); pie("sdPieG", "g", HOLE[chart.g]); }

  // ---------- วงกลม ----------
  function pie(id, k, hole) {
    const pos = rollup(rows, k).filter((r) => r.amount > 0); // ยอดติดลบ (รับคืน) วาดเป็นชิ้นไม่ได้ ดูได้ในรายการทั้งหมด
    const list = pos.length > TOP + 1
      ? pos.slice(0, TOP).concat({ name: `อื่นๆ ${pos.length - TOP}${TEAM ? (k === "n" ? " คน" : " หมวด") : ""}`, amount: sum(pos.slice(TOP)), rest: true })
      : pos;
    const go = (r) => r.rest ? `data-go="${k}*" data-skip="${TOP}"` : `data-go="${k}" data-k="${esc(r.key)}"`;
    const color = (r, i) => r.rest ? REST : COLORS[i % COLORS.length];
    const total = sum(list), C = 68, RAD = 66;
    if (hole === "bar") { // แท่งแนวนอน (หน้ารวม)
      const max = Math.max(...list.map((r) => r.amount));
      $(id).innerHTML = `<div class="sd-bars">${list.map((r, i) => `<button type="button" ${go(r)} data-tip="${esc(`${r.name}\n${money(r.amount)} บาท`)}"><span>${esc(r.name)}</span><i><u style="width:${(r.amount / max * 100).toFixed(1)}%;background:${color(r, i)}"></u></i><b>${(r.amount / total * 100).toFixed(1)}%</b></button>`).join("")}</div>`;
      return;
    }
    const pt = (r, t) => `${(C + r * Math.sin(t)).toFixed(2)} ${(C - r * Math.cos(t)).toFixed(2)}`;
    let a = 0;
    const slices = list.map((r, i) => {
      const share = r.amount / total, e = a + share * 2 * Math.PI, big = share > 0.5 ? 1 : 0, c = color(r, i);
      let shape;
      if (list.length === 1) shape = hole ? `<circle cx="${C}" cy="${C}" r="${(RAD + hole) / 2}" fill="none" stroke="${c}" stroke-width="${RAD - hole}"/>` : `<circle cx="${C}" cy="${C}" r="${RAD}" fill="${c}"/>`;
      else shape = `<path fill="${c}" stroke="#fff" stroke-width="1.5" d="` + (hole
        ? `M${pt(RAD, a)}A${RAD} ${RAD} 0 ${big} 1 ${pt(RAD, e)}L${pt(hole, e)}A${hole} ${hole} 0 ${big} 0 ${pt(hole, a)}Z`
        : `M${C} ${C}L${pt(RAD, a)}A${RAD} ${RAD} 0 ${big} 1 ${pt(RAD, e)}Z`) + '"/>';
      const [x, y] = list.length === 1 ? [C, hole ? C - (RAD + hole) / 2 : C] : pt(hole ? (RAD + hole) / 2 : 44, (a + e) / 2).split(" ").map(Number);
      a = e;
      const pct = (share * 100).toFixed(1) + "%", white = TEAM ? c !== "#f2a600" && !r.rest : c === "#257de0" || c === "#6a4ce2";
      return `<g ${go(r)} data-tip="${esc(`${r.name}\n${money(r.amount)} บาท · ${pct}`)}">${shape}` +
        (share >= 0.07 ? `<text x="${x}" y="${y + 3}" text-anchor="middle" font-size="8.5" font-weight="500" fill="${white ? "#fff" : "#0b0b0b"}">${pct}</text>` : "") + "</g>";
    });
    $(id).innerHTML = (total > 0 ? `<svg viewBox="0 0 136 136" role="img" aria-label="${esc(list.map((r) => `${r.name} ${(r.amount / total * 100).toFixed(1)}%`).join(", "))}">${slices.join("")}</svg>` : "<span></span>") +
      `<div class="sd-leg">${list.map((r, i) => `<button type="button" ${go(r)} title="${esc(r.name)}"><i style="background:${color(r, i)}"></i><span>${esc(r.name)}</span></button>`).join("")}</div>`;
  }

  // ---------- ยอดขาย (เส้น) + จำนวน (แท่ง) ตามหมวด แยกตามหน่วย (หน้ารวม) ----------
  function niceMax(v) {
    if (!(v > 0)) return 4;
    const step = v / 4, p = Math.pow(10, Math.floor(Math.log10(step)));
    return [1, 2, 2.5, 5, 10].find((k) => k * p >= step - 1e-9) * p * 4;
  }
  const short = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : `${+v.toFixed(2)}`);
  function drawCombo() {
    const box = $("sdCombo"), W = Math.max(260, box.clientWidth), H = box.clientHeight;
    const x0 = 42, x1 = W - 36, yT = 10, yB = H - 92;
    const list = rollup(rows, "c").slice(0, Math.floor((x1 - x0) / 21)); // แสดงเท่าที่ชื่อไม่ชนกัน ที่เหลือดูได้ที่หัวกราฟ
    list.forEach((g) => { g.qty = g.rows.reduce((s, x) => s + x.qty, 0); });
    const st = (x1 - x0) / list.length, bw = Math.min(16, st * 0.6), X = (i) => x0 + st * (i + 0.5);
    const mA = niceMax(Math.max(...list.map((g) => g.amount))), mQ = niceMax(Math.max(...list.map((g) => g.qty)));
    const Y = (v, m) => yB - Math.max(0, v) / m * (yB - yT);
    let s = "";
    for (let i = 0; i <= 4; i++) {
      const y = yB - (yB - yT) * i / 4;
      s += `<path d="M${x0} ${y}H${x1}" stroke="${i ? "#e7e7e7" : "#c2c2c2"}"/>` +
        `<text x="${x0 - 6}" y="${y + 4}" text-anchor="end">${short(mA * i / 4)}</text><text x="${x1 + 6}" y="${y + 4}">${short(mQ * i / 4)}</text>`;
    }
    const SALE = "#257de0", QTY = "#f47230", type = chart.c;
    const bar = (x, w, y, c) => {
      const h = yB - y, r = Math.min(3, h, w / 2);
      return h > 0 ? `<path d="M${x} ${yB}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}Z" fill="${c}"/>` : "";
    };
    const line = (y, c) => `<polyline fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" points="${list.map((g, i) => `${X(i)},${y(g)}`).join(" ")}"/>` +
      list.map((g, i) => `<circle cx="${X(i)}" cy="${y(g)}" r="4" fill="${c}" stroke="#fff" stroke-width="2"/>`).join("");
    const yA = (g) => Y(g.amount, mA), yQ = (g) => Y(g.qty, mQ), half = Math.min(11, st * 0.38);
    list.forEach((g, i) => {
      if (type === "combo") s += bar(X(i) - bw / 2, bw, yQ(g), QTY);
      if (type === "bars") s += bar(X(i) - half - 0.5, half, yA(g), SALE) + bar(X(i) + 0.5, half, yQ(g), QTY);
      s += `<text transform="translate(${X(i) + 4} ${yB + 14}) rotate(-45)" text-anchor="end">${esc(g.name)}</text>`;
    });
    if (type === "lines") s += line(yQ, QTY);
    if (type !== "bars") s += line(yA, SALE);
    list.forEach((g, i) => {
      s += `<rect data-go="c" data-k="${esc(g.key)}" data-tip="${esc(`${g.name}\n${money(g.amount)} บาท\n${num(g.qty)} ${g.rows[0].u}`)}" x="${x0 + st * i}" y="${yT}" width="${st}" height="${H - yT}" fill="transparent"/>`;
    });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="ยอดขายและจำนวนตามหมวด">${s}</svg>`;
    $("sdKey").innerHTML = `<span><i class="${type === "bars" ? "br" : "ln"}" style="background:${SALE}"></i>ยอดขาย (แกนซ้าย)</span><span><i class="${type === "lines" ? "ln" : "br"}" style="background:${QTY}"></i>จำนวน (แกนขวา)</span>`;
  }

  // ---------- ตารางรายการ ----------
  // จำนวนแถวต่อหน้า = เท่าที่พอดีจอ 7–15 (จอเตี้ยเลื่อนลงดูตาราง)
  function fit() {
    if ($("sdTable").hidden) return;
    if (TEAM) drawCombo();
    const top = $("sdTable").getBoundingClientRect().top + scrollY;
    per = Math.max(7, Math.min(15, Math.floor((innerHeight - top - 31 - 38 - 10) / 31)));
    drawTable();
  }
  function drawTable() {
    const last = Math.max(0, Math.ceil(rows.length / per) - 1);
    page = Math.min(page, last);
    const from = page * per;
    const cell = (k, x, text) => `<td><button type="button" data-go="${k}" data-k="${esc(x[k])}" title="${esc(text)}">${esc(text)}</button></td>`;
    $("sdRows").innerHTML = rows.slice(from, from + per).map((x) => `<tr data-go="p" data-k="${esc(x.p)}">` +
      cell("d", x, thDate(x.d)) + (TEAM ? cell("n", x, x.sale) : "") + cell("s", x, x.shop) + cell("p", x, DIM.p.name(x)) +
      `<td class="n">${money(x.amount)}</td><td class="n">${x.qty ? money(x.amount / x.qty) : "–"}</td><td>${esc(x.u)}</td><td class="n">${num(x.qty)}</td></tr>`).join("");
    $("sdPage").textContent = `${num(from + 1)} – ${num(Math.min(from + per, rows.length))} / ${num(rows.length)}`;
    $("sdPrev").disabled = page === 0;
    $("sdNext").disabled = page === last;
    $("sdAsof").textContent = `ข้อมูลถึง ${thDate(R.last_date)}`;
  }

  // ---------- ตัวกรอง ----------
  function drawFilters() {
    FILTERS.forEach((k) => {
      const b = document.querySelector(`.sd-f[data-f="${k}"]`), n = pick[k].size;
      const names = [...pick[k]].map((v) => { const x = all.find((r) => r[k] === v) || monthAll.find((r) => r[k] === v); return x ? DIM[k].name(x) : String(v).split("|")[0]; });
      b.disabled = false;
      b.classList.toggle("on", n > 0);
      b.innerHTML = `<span>${DIM[k].label}${n ? ": " + esc(names.join(", ")) : ""}</span>${n ? `<em>(${n})</em>` : ""}<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6" /></svg>`;
    });
  }
  function openFilter(k) {
    openF = k; draft = new Set(pick[k]);
    const btn = document.querySelector(`.sd-f[data-f="${k}"]`), box = $("sdFil");
    box.innerHTML = `<input type="search" id="sdFq" placeholder="ค้นหา${DIM[k].label}" aria-label="ค้นหา${DIM[k].label}" autocomplete="off" /><div class="ls" id="sdFl"></div>
      <div class="ac"><button type="button" data-act="clear">ล้าง</button><button type="button" class="go" data-act="ok">ดูผล</button></div>`;
    box.classList.toggle("is-wide", k === "s" || k === "p");
    box.hidden = false;
    drawOptions("");
    // วางใต้ปุ่ม แต่ไม่ให้เลยขอบล่างของจอ
    const host = box.offsetParent.getBoundingClientRect(), r = btn.getBoundingClientRect();
    box.style.top = Math.max(8 - host.top, Math.min(r.bottom + 6, innerHeight - box.offsetHeight - 8) - host.top) + "px";
    box.style.left = Math.max(0, Math.min(r.left - host.left, host.width - box.offsetWidth)) + "px";
    document.querySelectorAll(".sd-f").forEach((b) => b.setAttribute("aria-expanded", String(b === btn)));
  }
  function drawOptions(q) {
    const k = openF, t = q.trim().toLowerCase();
    // ตัวเลือก = ที่มีในช่วงนี้และผ่านตัวกรองอื่น + ที่ติ๊กไว้แล้ว
    const list = rollup(all.filter((x) => pass(x, k)), k);
    draft.forEach((v) => { if (!list.some((r) => r.key === v)) { const x = monthAll.concat(all).find((r) => r[k] === v); list.push({ key: v, name: x ? DIM[k].name(x) : String(v).split("|")[0], amount: 0 }); } });
    const show = list.filter((r) => r.name.toLowerCase().includes(t));
    $("sdFl").innerHTML = show.map((r) => `<label title="${esc(r.name)}"><input type="checkbox" value="${esc(r.key)}"${draft.has(r.key) ? " checked" : ""} /><span>${esc(r.name)}</span><small>${money(r.amount)}</small></label>`).join("") || '<p class="sd-wait">ไม่พบ</p>';
  }
  function closeFilter() {
    openF = null; $("sdFil").hidden = true;
    document.querySelectorAll(".sd-f").forEach((b) => b.setAttribute("aria-expanded", "false"));
  }

  // ---------- เมาส์ชี้ดูตัวเลข ----------
  function tip(e) {
    const t = e.target.closest && e.target.closest("[data-tip]");
    const box = $("sdTip");
    if (!t) { box.hidden = true; return; }
    box.textContent = t.dataset.tip;
    box.hidden = false;
    const w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = Math.max(8, Math.min(e.clientX - w / 2, innerWidth - w - 8)) + "px";
    box.style.top = (e.clientY - h - 14 < 8 ? e.clientY + 18 : e.clientY - h - 14) + "px";
  }

  // ---------- กล่องรายละเอียด ----------
  // views = [{t: มุมมอง เช่น "s" + k: ค่า | t: "s*" = รายการทั้งหมด (skip = เฉพาะ "อื่นๆ"), m: true = เดือนปัจจุบัน}] · ตัวท้าย = ที่แสดงอยู่
  const LIST_TITLE = { n: "ยอดขายตามเซล", g: "ยอดขายตามหมวด", v: "ยอดขายตามจังหวัด", s: "ร้านที่ซื้อ", p: "ยอดขายตามสินค้า", d: "ยอดขายรายวัน", u: "จำนวนแยกตามหน่วย", c: "ยอดขายและจำนวนตามหมวด" };
  const cQty = ["จำนวน", (r) => qtyText(r.rows)], cAmt = ["บาท", (r) => money(r.amount)];
  const scope = (v) => (v.m ? monthRows : rows);
  const share = (v, amount) => { const t = sum(scope(v)); return t > 0 ? (amount / t * 100).toFixed(1) : "–"; };
  // แถวแตะได้ → เปิดรายละเอียดมุมมอง k
  function table(k, list, cols) {
    return `<table><thead><tr><th>${k === "p" ? "สินค้า" : k === "s" ? "ร้าน" : DIM[k].label}</th>${cols.map((c) => `<th class="n">${c[0]}</th>`).join("")}<th></th></tr></thead><tbody>` +
      list.map((r) => `<tr data-go="${k}" data-k="${esc(r.key)}"><td><button type="button">${esc(k === "p" ? r.rows[0].item : r.name)}</button></td>${cols.map((c) => `<td class="n">${esc(c[1](r))}</td>`).join("")}<td class="go" aria-hidden="true">›</td></tr>`).join("") + "</tbody></table>";
  }
  const boxes = (list) => `<div class="sd-kv">${list.map((x, i) => `<div class="${["is-blue", "is-yellow", "is-pink"][i]}"><span>${x[0]}</span><b>${esc(x[1])}</b></div>`).join("")}</div>`;
  const byDay = (list) => rollup(list, "d").sort((a, b) => (a.key < b.key ? 1 : -1));
  // แต่ละมุมมองแสดงตารางไหนคู่กัน
  const PAIR = { n: ["s", "p"], g: ["p", "s"], v: ["s", "g"], s: ["p", "d"], p: ["s", "d"], d: ["p", "s"], u: ["p", "s"], c: ["p", "s"] };
  const PAIR_TITLE = { g: "หมวดที่ขาย", s: "ร้านที่ซื้อ", p: "สินค้าที่ขาย", d: "ขายวันไหน" };

  function openView(v) {
    const cur = $("sdDlg").open ? views[views.length - 1] : null;
    if (cur && cur.m) v.m = true;
    views = cur ? views.concat(v) : [v];
    drawView();
  }
  // ร้านที่รับผิดชอบ: ร้านที่ซื้อในช่วงนี้ขึ้นก่อน กดดูต่อได้
  function ownTable() {
    const got = new Map(rollup(rows, "s").map((r) => [r.key, r.amount]));
    const list = ownShops.map((x) => ({ ...x, amount: x.key && got.has(x.key) ? got.get(x.key) : null }))
      .sort((a, b) => (b.amount !== null) - (a.amount !== null) || (b.amount || 0) - (a.amount || 0));
    if (!list.length) return '<p class="sd-wait">ยังไม่มีร้านที่ผูกกับบัญชีนี้</p>';
    return `<table><thead><tr><th>ร้าน</th><th>จังหวัด</th><th class="n">ยอดช่วงที่เลือก (บาท)</th><th></th></tr></thead><tbody>` + list.map((x) => {
      const on = x.amount !== null;
      return `<tr${on ? ` data-go="s" data-k="${esc(x.key)}"` : ""}><td>${on ? `<button type="button">${esc(x.name)}</button>` : esc(x.name)}</td><td>${esc(x.v)}</td><td class="n">${on ? money(x.amount) : "–"}</td><td class="go" aria-hidden="true">${on ? "›" : ""}</td></tr>`;
    }).join("") + "</tbody></table>";
  }
  function drawView() {
    const v = views[views.length - 1], k = v.t[0], isList = v.t[1] === "*", dlg = $("sdDlg");
    let title, html;
    if (k === "a") {
      title = `ร้านที่รับผิดชอบทั้งหมด ${num(ownShops ? ownShops.length : shopTotal)} ร้าน`;
      html = ownShops ? ownTable() : `<p class="sd-wait">${v.fail ? "โหลดรายชื่อร้านไม่สำเร็จ ปิดแล้วกดอีกครั้ง" : "กำลังโหลด"}</p>`;
      if (!ownShops && !v.fail) loadOwnShops().catch((e) => { console.error("shops:", e); v.fail = true; }).then(() => { if (dlg.open && views[views.length - 1] === v) drawView(); });
    } else if (isList) {
      let list = k === "d" ? byDay(scope(v)) : rollup(scope(v), k);
      if (v.skip) { const top = list.filter((r) => r.amount > 0).slice(0, v.skip); list = list.filter((r) => !top.includes(r)); }
      title = LIST_TITLE[k] + (v.skip ? " (อื่นๆ)" : "");
      const cPct = ["%", (r) => share(v, r.amount)];
      html = list.length ? table(k, list, "nsvd".includes(k) ? [cAmt, cPct] : [cQty, cAmt, cPct]) : '<p class="sd-wait">ยังไม่มีรายการ</p>';
    } else {
      const mine = scope(v).filter((x) => String(x[k]) === v.k), amount = sum(mine), [a, b] = PAIR[k];
      title = mine.length ? DIM[k].name(mine[0]) : "";
      const third = k === "s" ? ["วันที่ซื้อ", `${new Set(mine.map((x) => x.d)).size} วัน`] : "nvd".includes(k) ? ["ร้านที่ซื้อ", `${new Set(mine.map((x) => x.s)).size} ร้าน`] : ["จำนวน", qtyText(mine)];
      const part = (q) => `<section><h4>${PAIR_TITLE[q]}</h4>${table(q, q === "d" ? byDay(mine) : rollup(mine, q), q === "p" ? [cQty, cAmt] : [cAmt])}</section>`;
      html = boxes([["ยอดขายสุทธิ (บาท)", money(amount)], ["สัดส่วนของยอดทั้งหมด", share(v, amount) + "%"], third]) + `<div class="sd-two">${part(a)}${part(b)}</div>`;
    }
    const filtered = FILTERS.some((f) => pick[f].size);
    $("sdDlgT").textContent = title;
    $("sdDlgR").textContent = (v.m ? `${MONTHS[parts(R.month)[1] - 1]} ${yy(parts(R.month)[0])}` : thRange(R.from, R.to)) + (filtered ? " · ตามตัวกรอง" : "");
    $("sdDlgB").innerHTML = html;
    $("sdDlgBack").hidden = views.length < 2;
    dlg.classList.toggle("is-wide", !isList);
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  }

  // ---------- เลือกช่วงวันที่ ----------
  function presets() {
    const L = R.last_date, [y, m] = parts(L);
    const pm = m === 1 ? [y - 1, 12] : [y, m - 1];
    return [
      ["วันล่าสุด", L, L], ["7 วันล่าสุด", addDays(L, -6), L], ["เดือนล่าสุด", ymd(y, m, 1), L],
      ["เดือนก่อนหน้า", ymd(pm[0], pm[1], 1), monthEnd(pm[0], pm[1])], ["ปีนี้", ymd(y, 1, 1), L], ["ทั้งหมด", R.first_date < L ? R.first_date : L, L],
    ];
  }
  function drawPop() {
    const F = R.first_date, L = R.last_date, fy = parts(F)[0], ly = parts(L)[0];
    let hit = false;
    const pre = presets().map(([t, a, b]) => {
      const on = !hit && a === R.from && b === R.to; if (on) hit = true;
      return `<button type="button" data-a="${a}" data-b="${b}" class="${on ? "on" : ""}">${t}</button>`;
    }).join("");
    let years = "";
    for (let y = fy; y <= ly; y++) years += `<button type="button" data-y="${y}" class="${y === pickYear ? "on" : ""}">${y + 543}</button>`;
    const months = MONTHS.map((t, i) => {
      const a = ymd(pickYear, i + 1, 1), e = monthEnd(pickYear, i + 1), b = e > L && a <= L ? L : e;
      return `<button type="button" data-a="${a}" data-b="${b}" class="${a === R.from && b === R.to ? "on" : ""}" ${e < F || a > L ? "disabled" : ""}>${t}</button>`;
    }).join("");
    $("sdPop").innerHTML = `<div class="l">${pre}</div><div class="r"><div class="y">${years}</div><div class="m">${months}</div>
      <div class="c"><input type="date" id="sdA" aria-label="ตั้งแต่วันที่" min="${F}" max="${L}" value="${R.from}" /><span>ถึง</span><input type="date" id="sdB" aria-label="ถึงวันที่" min="${F}" max="${L}" value="${R.to}" /><button type="button" id="sdGo">ดูยอด</button></div></div>`;
  }
  // วางใต้ปุ่ม แต่ไม่ให้เลยขอบล่างของจอ
  function placePop() {
    const box = $("sdPop"), r = $("sdDate").getBoundingClientRect();
    box.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - box.offsetHeight - 8)) - r.top + "px";
  }
  function togglePop(open) {
    $("sdPop").hidden = !open;
    $("sdDate").setAttribute("aria-expanded", String(open));
    if (open) { pickYear = Math.max(parts(R.first_date)[0], Math.min(parts(R.to)[0], parts(R.last_date)[0])); drawPop(); placePop(); }
  }

  function bind() {
    $("sdDate").addEventListener("click", () => togglePop($("sdPop").hidden));
    document.querySelectorAll(".sd-f").forEach((b) => b.addEventListener("click", () => (openF === b.dataset.f ? closeFilter() : openFilter(b.dataset.f))));
    $("sdFil").addEventListener("input", (e) => {
      if (e.target.id === "sdFq") drawOptions(e.target.value);
      else if (e.target.checked) draft.add(e.target.value);
      else draft.delete(e.target.value);
    });
    $("sdFil").addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      pick[openF] = b.dataset.act === "ok" ? draft : new Set();
      closeFilter();
      render();
    });
    if (!TEAM) $("sdLogout").addEventListener("click", () => logout());
    $("sdPrev").addEventListener("click", () => { page--; drawTable(); });
    $("sdNext").addEventListener("click", () => { page++; drawTable(); });
    $("sdPop").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      e.stopPropagation(); // drawPop วาดปุ่มใหม่ → กันตัวปิดเมนูเข้าใจว่าแตะนอกกล่อง
      if (b.dataset.y) { pickYear = Number(b.dataset.y); drawPop(); return; }
      let from = b.dataset.a, to = b.dataset.b;
      if (b.id === "sdGo") {
        from = $("sdA").value; to = $("sdB").value;
        if (!from || !to) return;
        if (from > to) [from, to] = [to, from];
      }
      togglePop(false);
      load(from, to);
    });
    document.addEventListener("click", (e) => {
      if (!$("sdPop").hidden && !e.target.closest(".sd-pick")) togglePop(false);
      if (openF && e.target.isConnected && !e.target.closest(".sd-f, .sd-fil")) closeFilter();
      $("sdTip").hidden = true;
      if (TEAM) {
        const b = e.target.closest(".sd-type"), t = e.target.closest("[data-type]"), wasOpen = b && b.getAttribute("aria-expanded") === "true";
        closeTypes();
        if (t) setType(t.dataset.of, t.dataset.type);
        else if (b && !wasOpen) openTypes(b);
      }
      const g = e.target.closest("[data-go]");
      if (g && R && R.first_date) openView({ t: g.dataset.go, k: g.dataset.k, skip: Number(g.dataset.skip) || 0, m: g.dataset.m === "1" });
    });
    document.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") tip(e); });
    document.addEventListener("scroll", () => { $("sdTip").hidden = true; }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { togglePop(false); if (openF) closeFilter(); closeTypes(); } });
    $("sdDlgBack").addEventListener("click", () => { views.pop(); drawView(); });
    $("sdDlgX").addEventListener("click", () => $("sdDlg").close());
    $("sdDlg").addEventListener("click", (e) => { if (e.target === $("sdDlg")) $("sdDlg").close(); });
    let t;
    window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(fit, 150); });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    bind();
    if (TEAM) readTypes();
    if (typeof protectPage === "function") await protectPage(TEAM ? ["admin", "manager", "marketing"] : ["admin", "manager", "marketing", "sales"]);
    if (!TEAM) { loadBell(); loadShopCount(); }
    load();
  });
})();
