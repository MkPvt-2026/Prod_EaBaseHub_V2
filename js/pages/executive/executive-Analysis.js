// ============================================================
// executive-Analysis.js — วิเคราะห์ธุรกิจ (25 ธ.ค. 69 · ผู้บริหาร)
// ────────────────────────────────────────────────────────────
// 5 เรื่องในหน้าเดียว (TOPICS) โหลดเฉพาะเรื่องที่เปิด แล้วจำไว้จนกว่าจะรีเฟรชหน้า
//   change ยอดขึ้น–ลง      ← shop_analysis       (sql/migrations/028)
//   key    ลูกค้าหลัก       ← exec_key_customers   (029)
//   cost   ค่าออกตลาด      ← exec_field_cost      (029)
//   price  ราคาพิเศษ       ← exec_special_price   (029)
//   waste  ของเสียโรงงาน    ← exec_factory_waste   (029)
//   กราฟเส้น (ยอดสะสมทั้งปี · แนวโน้ม 12 เดือน) ← exec_trends (030) · ถ้ายังไม่รัน 030 หน้านี้ใช้ได้ แต่เป็นกราฟแท่ง 6 เดือน
// แต่ละเรื่อง = ประโยคสรุป + ตัวเลข 4 ช่อง + การ์ด 2 ใบ → ฟังก์ชันใน VIEW คืน { say, kpis, left, right, warn }
// เดือนที่ยังไม่จบ เทียบเดือนก่อนถึงวันที่เดียวกัน · เกณฑ์ต่าง ๆ แก้ที่ค่าคงที่ด้านล่าง
// ?t=<เรื่อง> เปิดเรื่องนั้นให้เลย
// ============================================================
(function () {
  "use strict";
  const { $, esc, int, normName } = MK;
  const TOP_SHOPS = 10;    // "ร้านใหญ่" = กี่อันดับแรก
  const DROP = 10;         // ร้านใหญ่ที่ซื้อน้อยลง = ลดเกินกี่ %
  const COST_HIGH = 1.5;   // ค่าออกตลาดต่อยอดขาย สูงกว่าทั้งทีมกี่เท่าจึงเป็นสีส้ม
  const WAIT_BUY = 7;      // ได้ราคาพิเศษแล้วกี่วันยังไม่ซื้อ จึงเตือน
  const QUIET = 30;        // ร้านใหญ่ไม่ซื้อเกินกี่วัน วันที่ซื้อล่าสุดเป็นสีส้ม

  const TOPICS = [
    ["change", "ยอดขึ้น–ลง", "shop_analysis", "028_shop_analysis"],
    ["key", "ลูกค้าหลัก", "exec_key_customers", "029_exec_analysis"],
    ["cost", "ค่าออกตลาด", "exec_field_cost", "029_exec_analysis"],
    ["price", "ราคาพิเศษ", "exec_special_price", "029_exec_analysis"],
    ["waste", "ของเสียโรงงาน", "exec_factory_waste", "029_exec_analysis"],
  ];
  const TREND = { change: "sales", cost: "cost", waste: "waste" }; // เรื่องที่มีกราฟเส้น
  const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

  // ---------- วันที่ (สตริง YYYY-MM-DD ล้วน ไม่มีเรื่องเขตเวลา) ----------
  const parts = (s) => s.split("-").map(Number);
  const ymd = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const yy = (y) => String(y + 543).slice(-2);
  const thMonth = (s) => { const [y, m] = parts(s); return `${MONTHS[m - 1]} ${yy(y)}`; };
  const thDay = (s) => { const [, m, d] = parts(s); return `${d} ${MONTHS[m - 1]}`; };
  const day = (s, ref) => (s ? thDay(s) + (ref && s.slice(0, 4) !== ref.slice(0, 4) ? ` ${yy(parts(s)[0])}` : "") : "–");
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const monthAt = (R, i) => { const [y, m] = parts(R.month); return ymd(y, m - 5 + i, 1); }; // เดือนที่ 0–5 (5 = เดือนที่เลือก)
  const monthEnd = (s) => { const [y, m] = parts(s); return ymd(y, m + 1, 0); };
  const partial = (R) => R.cut < 31 && R.to !== monthEnd(R.month);
  // "1–24 พ.ย." หรือ "พ.ย. 69"
  function span(R, i) {
    const s = monthAt(R, i), [, m] = parts(s);
    return partial(R) ? `1–${Math.min(R.cut, parts(monthEnd(s))[2])} ${MONTHS[m - 1]}` : thMonth(s);
  }

  // ---------- ตัวเลข ----------
  const num = Number;
  const sum = (list, f) => Math.round((list.reduce((t, x) => t + f(x), 0)) * 1e4) / 1e4;
  const short = (v) => { const a = Math.abs(v); return a >= 1e6 ? `${(v / 1e6).toFixed(2)} ล.` : a >= 1e4 ? `${Math.round(v / 1e3).toLocaleString("th-TH")}K` : int(v); };
  const f1 = (v) => v.toFixed(1);
  const signed = (v) => (Math.round(v) > 0 ? "+" : Math.round(v) < 0 ? "−" : "") + int(Math.abs(v));
  const money = (v) => Number(num(v).toFixed(2));
  // ▲ 6.0% จาก… · good = "up" (เพิ่มแล้วดี) | "dn" (ลดแล้วดี) | "" (ไม่ใส่สี)
  function change(cur, prev, tail, good) {
    if (!(prev > 0)) return ["ไม่มีข้อมูลช่วงก่อน"];
    const p = (cur - prev) / prev * 100;
    if (Math.abs(p) < 0.05) return [`เท่ากับ${tail}`];
    return [`${p > 0 ? "▲" : "▼"} ${f1(Math.abs(p))}% จาก${tail}`, !good ? "" : (p > 0) === (good === "up") ? "up" : "dn"];
  }
  const groupBy = (list, key) => { const m = new Map(); list.forEach((x) => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; };
  const shopLink = (k) => `/pages/marketing/mk-shops.html?shop=${encodeURIComponent(k)}`;

  // จังหวัด = วงเล็บท้ายชื่อร้านใน Express (ถ้าตรงกับที่บันทึกในระบบ หรือระบบไม่มี)
  const PROVINCES = new Set("กระบี่|กรุงเทพมหานคร|กาญจนบุรี|กาฬสินธุ์|กำแพงเพชร|ขอนแก่น|จันทบุรี|ฉะเชิงเทรา|ชลบุรี|ชัยนาท|ชัยภูมิ|ชุมพร|เชียงราย|เชียงใหม่|ตรัง|ตราด|ตาก|นครนายก|นครปฐม|นครพนม|นครราชสีมา|นครศรีธรรมราช|นครสวรรค์|นนทบุรี|นราธิวาส|น่าน|บึงกาฬ|บุรีรัมย์|ปทุมธานี|ประจวบคีรีขันธ์|ปราจีนบุรี|ปัตตานี|พระนครศรีอยุธยา|พะเยา|พังงา|พัทลุง|พิจิตร|พิษณุโลก|เพชรบุรี|เพชรบูรณ์|แพร่|ภูเก็ต|มหาสารคาม|มุกดาหาร|แม่ฮ่องสอน|ยโสธร|ยะลา|ร้อยเอ็ด|ระนอง|ระยอง|ราชบุรี|ลพบุรี|ลำปาง|ลำพูน|เลย|ศรีสะเกษ|สกลนคร|สงขลา|สตูล|สมุทรปราการ|สมุทรสงคราม|สมุทรสาคร|สระแก้ว|สระบุรี|สิงห์บุรี|สุโขทัย|สุพรรณบุรี|สุราษฎร์ธานี|สุรินทร์|หนองคาย|หนองบัวลำภู|อ่างทอง|อำนาจเจริญ|อุดรธานี|อุตรดิตถ์|อุทัยธานี|อุบลราชธานี".split("|"));
  function shopOf(name, fallback) {
    const inName = [...String(name || "").matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim()).reverse().find((t) => PROVINCES.has(t));
    const v = inName || String(fallback || "").trim() || "ไม่ระบุจังหวัด";
    return { name: String(name || "").replace(/\s*\(([^()]*)\)\s*$/, (all, p) => (p.trim() === v ? "" : all)) || "ไม่ระบุร้าน", v };
  }
  const personName = (name, code) => String(name || "").replace(/\s*\d[\d-]{7,12}\d$/, "") || code || "ไม่ระบุเซล"; // ตัดเบอร์โทรท้ายชื่อ

  let topic = "change", month = null;          // month = วันสิ้นเดือนที่เลือก (null = ล่าสุด) ใช้ร่วมกันทุกเรื่อง
  let R = null, reqNo = 0, popYear = null;
  const cache = new Map();
  const mode = { change: "shop", price: "shop", waste: "dept" }; // ปุ่มสลับในการ์ด
  let chart = "why";                            // ยอดขึ้น–ลง: why = ยอดเปลี่ยนจากอะไร | ytd = สะสมทั้งปี
  let dialogs = {};                             // คีย์ → () => { title, table | html, csv }
  let csvNow = null, drawLater = [];

  // ======================================================
  // โหลด
  // ======================================================
  async function load() {
    const my = ++reqNo, [, , fn, sql] = TOPICS.find((t) => t[0] === topic), key = `${topic}|${month || ""}`;
    drawTabs();
    if (cache.has(key)) { R = cache.get(key); return render(); }
    skeleton();
    try {
      const [{ data, error }, line] = await Promise.all([supabaseClient.rpc(fn, { p_to: month }), loadTrend(TREND[topic], month)]);
      if (my !== reqNo) return;
      if (error) throw error;
      data.trend = line;
      cache.set(key, data);
      R = data;
      render();
    } catch (e) {
      if (my !== reqNo) return;
      R = null;
      console.error(fn, e);
      const noSql = e.code === "PGRST202" || e.code === "42883", denied = e.code === "42501";
      message(noSql ? "เรื่องนี้ยังเปิดใช้ไม่ได้" : denied ? "บัญชีนี้ไม่มีสิทธิ์ดูหน้านี้" : "โหลดข้อมูลไม่สำเร็จ",
        noSql ? `ให้ผู้ดูแลระบบรัน sql/migrations/${sql}.sql ใน Supabase` : denied ? "ดูได้เฉพาะผู้บริหาร และ Admin" : "ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง", true);
    }
  }
  // กราฟเส้นโหลดไม่ได้ (เช่น ยังไม่รัน 030) → ส่วนอื่นของหน้ายังใช้ได้
  async function loadTrend(kind, to) {
    if (!kind) return null;
    try {
      const { data, error } = await supabaseClient.rpc("exec_trends", { p_kind: kind, p_to: to });
      if (error) throw error;
      return data && data.first_date ? data : null;
    } catch (e) { console.warn("exec_trends", e); return null; }
  }
  const EMPTY = {
    price: ["ยังไม่มีคำขอราคาพิเศษที่พิจารณาแล้ว", "ข้อมูลจะขึ้นหลังจากอนุมัติคำขอแรก"],
    waste: ["ยังไม่มีรายงานของเสียจากโรงงาน", "ข้อมูลจะขึ้นหลังจากโรงงานบันทึกของเสีย"],
  };

  // ======================================================
  // โครงหน้า
  // ======================================================
  const DOWN = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>';
  const bone = (w, h = 12) => `<i class="sk" style="width:${w};height:${h}px"></i>`;
  function drawTabs() {
    $("bzTabs").innerHTML = TOPICS.map(([k, name]) => `<button type="button" role="tab" data-topic="${k}" aria-selected="${k === topic}">${name}</button>`).join("");
    const on = $("bzTabs").querySelector('[aria-selected="true"]'), box = $("bzTabs");
    box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }
  function skeleton() {
    closePop();
    $("bzMonth").disabled = true; $("bzWarn").hidden = true; $("bzMsg").hidden = true; $("bzBody").hidden = false;
    $("mkPage").setAttribute("aria-busy", "true");
    $("bzSay").innerHTML = bone("52%", 16);
    $("bzKpis").innerHTML = Array.from({ length: 4 }, () => `<div class="kp">${bone("60%")}${bone("42%", 20)}${bone("70%")}</div>`).join("");
    const card = (n) => `<section class="cb">${bone("40%", 16)}${Array.from({ length: n }, (_, i) => `<div class="bz-sk">${bone([64, 52, 70, 46, 58, 66][i % 6] + "%")}${bone("60px")}</div>`).join("")}</section>`;
    $("bzCards").className = "bz-cards " + topic; $("bzCards").innerHTML = card(6) + card(6);
  }
  function message(title, text, retry) {
    $("mkPage").removeAttribute("aria-busy");
    $("bzBody").hidden = true; $("bzWarn").hidden = true; $("bzMonth").disabled = !R || !R.first_date;
    const m = $("bzMsg"); m.hidden = false;
    m.innerHTML = `<b>${esc(title)}</b>${esc(text)}${retry ? '<br><button type="button">ลองใหม่</button>' : ""}`;
    if (retry) m.querySelector("button").onclick = load;
  }
  function render() {
    if (!R.first_date) {
      $("bzAsof").textContent = ""; $("bzMonth").innerHTML = "<span>เลือกเดือน</span>" + DOWN;
      return message(...(EMPTY[topic] || ["ยังไม่มียอดขายในระบบ", "ข้อมูลจะขึ้นหลังจากนำเข้ายอดขายจาก Express"]));
    }
    $("mkPage").removeAttribute("aria-busy");
    const [ly] = parts(R.last_date);
    $("bzAsof").textContent = `ข้อมูลถึง ${thDay(R.last_date)} ${yy(ly)}`;
    const year = topic === "key" ? parts(R.to)[0] + 543 : 0;
    $("bzMonth").disabled = false;
    $("bzMonth").innerHTML = `<span>${year ? `<b>ปี ${year}</b><small>เทียบปี ${year - 1}</small>` : `<b>${thMonth(R.month)}</b><small>เทียบ ${span(R, 4)}</small>`}</span>${DOWN}`;
    dialogs = {}; drawLater = [];
    $("bzMsg").hidden = true; $("bzBody").hidden = false;
    // คำเตือนกินที่ 1 แถว → ใส่ก่อนคำนวณจำนวนแถวที่พอดีจอ
    const warn = warnText();
    $("bzWarn").hidden = !warn; $("bzWarn").textContent = warn;
    const v = VIEW[topic]();
    $("bzSay").textContent = v.say;
    $("bzKpis").innerHTML = v.kpis.map(([label, value, note, cls]) => `<div class="kp"><small>${esc(label)}</small><b>${esc(value)}</b><i class="${cls || ""}">${esc(note || "\u00a0")}</i></div>`).join("");
    $("bzCards").className = "bz-cards " + topic;
    $("bzCards").innerHTML = v.left + v.right;
    drawLater.forEach((fn) => fn());
  }
  // นำเข้ายอดขายไม่ครบวัน → การเทียบคลาดเคลื่อน
  function warnText() {
    if (!R.days) return "";
    const [now, prev] = R.days, b = topic === "key" ? "ช่วงเดียวกันปีก่อน" : span(R, 4);
    if (!prev) return `ยังไม่มียอดขายของ${b}ในระบบ จึงยังเทียบไม่ได้`;
    return Math.min(now, prev) < Math.max(now, prev) * 0.7 ? `ช่วงนี้มียอดขายในระบบ ${int(now)} วัน แต่${b} มี ${int(prev)} วัน การเทียบอาจคลาดเคลื่อน` : "";
  }

  // จำนวนแถวเท่าที่พอดีจอ (จอหลัก 1138×590 = base แถว) · จอแคบวางซ้อนกัน เลื่อนดู
  const stacked = () => innerWidth <= 900;
  const rowsFit = (base) => (stacked() ? 8 : Math.max(3, base + Math.min(12, Math.floor((innerHeight - 590 - ($("bzWarn").hidden ? 0 : 46)) / 40))));

  const card = (title, right, body, end = "") => `<section class="cb"><div class="hd"><h4>${esc(title)}</h4><span class="sp"></span>${right}</div>${body}${end ? `<div class="bz-end">${end}</div>` : ""}</section>`;
  const unit = (t) => `<span class="unit">${esc(t)}</span>`;
  const foot = (t) => (t ? `<p class="bz-ft">${esc(t)}</p>` : "");
  const more = (key, text) => `<button type="button" class="pa-more" data-dlg="${key}">${esc(text)}</button>`;
  const none = (t) => `<div class="pa-none">${esc(t)}</div>`;
  const switcher = (list) => `<div class="pa-sw">${list.map(([k, n]) => `<button type="button" data-mode="${k}" aria-pressed="${mode[topic] === k}">${n}</button>`).join("")}</div>`;
  // หัวตาราง = [ชื่อ, ความกว้าง %, ซ่อนบนมือถือ] · เซลล์เป็น HTML ที่ esc แล้ว
  function table(head, rows) {
    const cls = (i) => (i ? `n${head[i][2] ? " opt" : ""}` : "");
    return `<table class="pa-t"><colgroup>${head.map((h) => `<col style="width:${h[1]}%"${h[2] ? ' class="opt"' : ""}>`).join("")}</colgroup>
      <thead><tr>${head.map((h, i) => `<th class="${cls(i)}">${esc(h[0])}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${cls(i)}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  const shopCell = (s) => { const t = `${esc(s.name)}<small>${esc(s.v)}</small>`; return s.k ? `<a href="${shopLink(s.k)}" title="${esc(s.name)}">${t}</a>` : `<span title="${esc(s.name)}">${t}</span>`; };

  // ---------- กราฟแท่ง 6 เดือน ----------
  function columns(id, vals, fmt, tipUnit) {
    drawLater.push(() => {
      const box = $(id); if (!box) return;
      const W = Math.max(240, box.clientWidth), H = Math.max(150, Math.min(300, box.clientHeight || 200)), st = W / 6, yB = H - 24, max = Math.max(...vals.map((v) => v || 0), 1e-9);
      let s = `<path d="M0 ${yB + 0.5}H${W}" stroke="#CBD5E1"/>`;
      vals.forEach((v, i) => {
        const x = st * (i + 0.5), h = v > 0 ? v / max * (yB - 24) : 0, r = Math.min(4, h), name = MONTHS[parts(monthAt(R, i))[1] - 1] + (i === 5 && partial(R) ? "*" : "");
        if (h > 0) s += `<path d="M${x - 14} ${yB}v${-(h - r)}q0 ${-r} ${r} ${-r}h${28 - 2 * r}q${r} 0 ${r} ${r}v${h - r}Z" fill="${i === 5 ? "#3B6FE0" : "#B9CBF3"}"/>`;
        s += `<text class="v" x="${x}" y="${yB - h - 6}" text-anchor="middle">${v == null ? "–" : fmt(v)}</text><text x="${x}" y="${H - 6}" text-anchor="middle">${name}</text>
          <rect x="${st * i}" y="0" width="${st}" height="${H}" fill="transparent" data-tip="${esc(`${thMonth(monthAt(R, i))}\n${v == null ? "ไม่มีข้อมูล" : tipUnit(v)}`)}"/>`;
      });
      box.innerHTML = `<svg class="ch" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(vals.map((v, i) => `${thMonth(monthAt(R, i))} ${v == null ? "ไม่มีข้อมูล" : fmt(v)}`).join(", "))}">${s}</svg>`;
    });
    return `<div class="bz-ch" id="${id}"></div>`;
  }
  // ---------- กราฟเส้น 12 เดือน (null = ไม่มีข้อมูล เส้นขาดช่วง) · limit = เส้นเกณฑ์ {v, name} ----------
  function trend(id, vals, fmt, tipUnit, limit) {
    drawLater.push(() => {
      const box = $(id); if (!box) return;
      const n = vals.length, at = (i) => monthAt(R, i - n + 6), name = (i) => MONTHS[parts(at(i))[1] - 1] + (i === n - 1 && partial(R) ? "*" : "");
      const W = Math.max(240, box.clientWidth), H = Math.max(150, Math.min(340, box.clientHeight || 200)), yB = H - 24, yT = 26;
      const has = vals.map((v, i) => i).filter((i) => vals[i] !== null), top = Math.max(...has.map((i) => vals[i]), limit ? limit.v : 0, 1e-9) * 1.12;
      const st = (W - 34) / (n - 1), X = (i) => 16 + st * i, Y = (v) => yB - (yB - yT) * v / top;
      let s = `<path d="M0 ${yB + 0.5}H${W}" stroke="#CBD5E1"/>`;
      if (limit) s += `<path d="M0 ${Y(limit.v)}H${W}" stroke="#C2410C" stroke-width="1.5" stroke-dasharray="5 4"/><text class="lim" x="0" y="${Y(limit.v) + 17}">${esc(limit.name)}</text>`;
      let d = ""; has.forEach((i) => { d += `${i && vals[i - 1] !== null ? "L" : "M"}${X(i).toFixed(1)} ${Y(vals[i]).toFixed(1)}`; });
      s += `<path d="${d}" fill="none" stroke="#2563EB" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
      const last = has[has.length - 1], hi = has.reduce((a, i) => (vals[i] > vals[a] ? i : a), has[0]);
      vals.forEach((v, i) => {
        const key = i === last || (i === hi && last - hi > 1), edge = i === n - 1;
        if (v !== null) s += `<circle cx="${X(i)}" cy="${Y(v)}" r="${key ? 4.5 : 3}" fill="#2563EB" stroke="#fff" stroke-width="${key ? 2 : 1}"/>`;
        if (key) {
          const under = i === last && ((i && vals[i - 1] !== null && v < vals[i - 1]) || (limit && v < limit.v)) && Y(v) + 21 < yB;
          s += `<text class="v" x="${edge ? X(i) + 8 : Math.max(X(i), 16)}" y="${Y(v) + (under ? 21 : -11)}" text-anchor="${edge ? "end" : "middle"}">${fmt(v)}</text>`;
        }
        if ((n - 1 - i) % 2 === 0) s += `<text x="${edge ? X(i) + 14 : X(i)}" y="${H - 6}" text-anchor="${edge ? "end" : "middle"}">${name(i)}</text>`;
        s += `<rect x="${X(i) - st / 2}" y="0" width="${st}" height="${H}" fill="transparent" data-tip="${esc(`${thMonth(at(i))}\n${v === null ? "ไม่มีข้อมูล" : tipUnit(v)}`)}"/>`;
      });
      box.innerHTML = `<svg class="ch" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(vals.map((v, i) => `${thMonth(at(i))} ${v === null ? "ไม่มีข้อมูล" : fmt(v)}`).join(", "))}">${s}</svg>`;
    });
    return `<div class="bz-ch" id="${id}"></div>`;
  }
  // การ์ดแนวโน้ม: มีข้อมูล 12 เดือน = เส้น · ไม่มี = แท่ง 6 เดือน
  const trendCard = (title, note, vals12, vals6, fmt, tipUnit, limit) => (vals12 && vals12.some((v) => v !== null)
    ? card(`${title} 12 เดือน`, untilNote(note), trend("bzCol", vals12, fmt, tipUnit, limit))
    : card(`${title} 6 เดือน`, untilNote(note), columns("bzCol", vals6, fmt, tipUnit)));
  const untilNote = (u) => unit([u, partial(R) ? `*ถึงวันที่ ${R.cut}` : ""].filter(Boolean).join(" · "));

  // ======================================================
  // 5 เรื่อง
  // ======================================================
  const VIEW = {
    // ---------- 1) ยอดขึ้น–ลง ----------
    change() {
      const canCmp = R.days[1] > 0, shops = new Map(), info = new Map();
      Object.entries(R.shops).forEach(([k, [name, prov, first]]) => info.set(k, { k, ...shopOf(name || k, prov), first }));
      const rows = [];
      R.rows.forEach(([m, k, i, n, a, ac]) => {
        const cur = m === 5 ? num(a) : 0, prev = m === 4 ? num(ac) : 0;
        if (m < 4 || (!cur && !prev)) return;
        rows.push({ k, p: R.products[i][0].replace(/\s+/g, " "), n, cur, prev });
        const s = shops.get(k) || { ...info.get(k), cur: 0, prev: 0, n };
        s.cur += cur; s.prev += prev; if (cur) s.n = n;
        shops.set(k, s);
      });
      const list = [...shops.values()].map((s) => ({ ...s, diff: s.cur - s.prev }));
      const cur = sum(list, (s) => s.cur), prev = sum(list, (s) => s.prev), diff = cur - prev;
      const buy = list.filter((s) => s.cur > 0), buyP = list.filter((s) => s.prev > 0);
      // ทุกร้านที่ยอดเปลี่ยนอยู่ได้กลุ่มเดียว ผลรวมทุกกลุ่ม = ส่วนต่างของยอดรวมพอดี
      const kind = (s) => (s.prev > 0 && s.cur <= 0 ? "gone" : s.prev <= 0 && s.cur > 0 ? (R.first_date < R.month && s.first >= R.month ? "fresh" : "back") : s.diff > 0 ? "more" : "less");
      const g = groupBy(list.filter((s) => Math.abs(s.diff) >= 0.005), kind);
      const goneName = partial(R) ? "ยังไม่ซื้อ" : "ไม่ซื้อ";
      const KIND = [["fresh", "ร้านใหม่", "ซื้อครั้งแรกเดือนนี้"], ["back", "กลับมาซื้อ", "เดือนก่อนไม่ซื้อ"], ["more", "ซื้อเพิ่ม", "ซื้อทั้งสองเดือน ยอดเพิ่ม"], ["less", "ซื้อลดลง", "ซื้อทั้งสองเดือน ยอดลด"], ["gone", goneName, "ซื้อเดือนก่อน แต่เดือนนี้ไม่มียอด"]]
        .map(([k, name, note]) => { const l = (g.get(k) || []).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)); return { k, name, note, list: l, sum: sum(l, (s) => s.diff) }; });
      KIND.forEach((x) => { dialogs["kind-" + x.k] = () => shopDialog(`${x.name} ${int(x.list.length)} ร้าน`, x.list); });

      // เปลี่ยนมากสุด: ร้าน / สินค้า / จังหวัด / เซล
      const label = { shop: (r) => r.k, item: (r) => r.p, prov: (r) => info.get(r.k).v, sale: (r) => r.n }[mode.change];
      const NAME = { shop: "ร้าน", item: "สินค้า", prov: "จังหวัด", sale: "คน" }[mode.change];
      const movers = [...groupBy(rows, label)].map(([k, l]) => {
        const s = mode.change === "shop" ? info.get(k) : null, c = sum(l, (r) => r.cur), p = sum(l, (r) => r.prev);
        return { k: s ? k : "", name: s ? s.name : mode.change === "sale" ? personName(R.people[k], k) : k || "ไม่ระบุ", v: s ? s.v : "", cur: c, prev: p, diff: c - p };
      }).filter((x) => Math.abs(x.diff) >= 0.5).sort((a, b) => b.diff - a.diff);
      const n = rowsFit(6), ups = movers.filter((x) => x.diff > 0), dns = movers.filter((x) => x.diff < 0).reverse();
      let nu = Math.min(ups.length, Math.ceil(n / 2)); const nd = Math.min(dns.length, n - nu); nu = Math.min(ups.length, n - nd);
      const shown = ups.slice(0, nu).concat(dns.slice(0, nd)), max = Math.max(...shown.map((x) => Math.abs(x.diff)), 1);
      dialogs.movers = () => ({
        title: `ยอดเปลี่ยนตาม${NAME === "คน" ? "เซล" : NAME} ${int(movers.length)} ${mode.change === "item" ? "รายการ" : NAME}`,
        html: diffTable([...movers].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)), NAME === "คน" ? "เซล" : NAME),
        csv: ["ยอดเปลี่ยน", [NAME === "คน" ? "เซล" : NAME, "จังหวัด", `ยอด ${span(R, 5)}`, `ยอด ${span(R, 4)}`, "เปลี่ยน"], movers.map((x) => [x.name, x.v, money(x.cur), money(x.prev), money(x.diff)])],
      });

      const gone = KIND[4], avg = buy.length ? cur / buy.length : 0, avgP = buyP.length ? prev / buyP.length : 0;
      const top = [...KIND].filter((x) => (diff < 0 ? x.sum < 0 : x.sum > 0)).sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum))[0];
      const why = { fresh: "มีร้านใหม่", back: "มีร้านกลับมาซื้อ", more: "ร้านเดิมซื้อเพิ่ม", less: "ร้านเดิมซื้อน้อยลง", gone: partial(R) ? "บางร้านยังไม่ซื้อ" : "บางร้านไม่ซื้อ" };
      const say = !canCmp ? `ยอดขาย${span(R, 5)} รวม ${short(cur)}${cur >= 1e6 ? "" : " บาท"}`
        : Math.abs(diff) < 0.5 || !top ? "ยอดขายเท่ากับช่วงเดียวกันเดือนก่อน"
        : `ยอดขาย${diff < 0 ? "ลดลง" : "เพิ่มขึ้น"} ${int(Math.abs(diff))} บาท สาเหตุหลักคือ${why[top.k]} (${signed(top.sum)} บาท จาก ${int(top.list.length)} ร้าน)`;
      const dShop = buy.length - buyP.length;
      const Y = R.trend && ytd(R.trend), showY = Y && chart === "ytd";
      const seg = !Y ? null : `<div class="pa-sw">${[["why", "ยอดเปลี่ยนจากอะไร"], ["ytd", "สะสมทั้งปี"]].map(([k, t]) => `<button type="button" data-chart="${k}" aria-pressed="${chart === k}">${t}</button>`).join("")}</div>`;
      const why1 = canCmp ? waterfall(prev, cur, buyP.length, buy.length, KIND) : none("ยังไม่มียอดขายของช่วงเดียวกันเดือนก่อนให้เทียบ");
      return {
        say: showY ? Y.say : say,
        kpis: [
          [`ยอดขาย ${span(R, 5)}`, short(cur), ...change(cur, prev, "เดือนก่อน", "up")],
          ["ร้านที่ซื้อ", `${int(buy.length)} ร้าน`, !canCmp ? "" : dShop ? `${dShop > 0 ? "▲" : "▼"} ${int(Math.abs(dShop))} ร้านจากเดือนก่อน` : "เท่ากับเดือนก่อน", dShop > 0 ? "up" : dShop < 0 ? "dn" : ""],
          ["ยอดเฉลี่ยต่อร้าน", int(avg), ...change(avg, avgP, "เดือนก่อน", "up")],
          [`ร้านที่${goneName}เดือนนี้`, canCmp ? `${int(gone.list.length)} ร้าน` : "–", canCmp ? `เดือนก่อนซื้อรวม ${int(sum(gone.list, (s) => s.prev))}` : "ไม่มีข้อมูลช่วงก่อน"],
        ],
        left: seg ? `<section class="cb"><div class="hd">${seg}<span class="sp"></span>${unit(showY ? "ล้านบาท" : "บาท · แตะแท่งดูร้าน")}</div>${showY ? cumulative(Y) : why1}</section>`
          : card("ยอดเปลี่ยนจากอะไร", unit("บาท · แตะแท่งเพื่อดูรายชื่อร้าน"), why1),
        right: card("เปลี่ยนมากสุด", unit("บาท"), switcher([["shop", "ร้าน"], ["item", "สินค้า"], ["prov", "จังหวัด"], ["sale", "เซล"]])
          + (canCmp && shown.length ? `<div class="bz-dv">${shown.map((x) => {
            const inner = `<span title="${esc(x.name)}">${esc(x.name)}${x.v ? `<small>${esc(x.v)}</small>` : ""}</span><u><i class="${x.diff > 0 ? "p" : "q"}" style="width:${(Math.abs(x.diff) / max * 50).toFixed(1)}%"></i></u><b>${signed(x.diff)}</b>`;
            const tip = `data-tip="${esc(`${x.name}\n${span(R, 5)} ${int(x.cur)}\n${span(R, 4)} ${int(x.prev)}`)}"`;
            return x.k ? `<a href="${shopLink(x.k)}" ${tip}>${inner}</a>` : `<div ${tip}>${inner}</div>`;
          }).join("")}</div>` : none("ไม่มีรายการที่ยอดเปลี่ยน")), canCmp && movers.length > shown.length ? more("movers", `ดูทั้งหมด ${int(movers.length)} ${mode.change === "item" ? "รายการ" : NAME}`) : ""),
      };
    },

    // ---------- 2) ลูกค้าหลัก ----------
    key() {
      const Y = parts(R.to)[0], canCmp = R.days[1] > 0;
      const list = R.shops.map(([k, name, prov, cur, prev, last]) => ({ k, ...shopOf(name || k, prov), cur: num(cur), prev: num(prev), last }));
      const walkin = (s) => /^เงินสด/.test(s.name); // ลูกค้าหน้าร้าน ไม่ใช่ร้านเดียว จึงไม่นับเป็นร้านใหญ่ (แต่ยังอยู่ในยอดรวม)
      const rank = (f) => list.filter((s) => f(s) > 0 && !walkin(s)).sort((a, b) => f(b) - f(a));
      const now = rank((s) => s.cur), old = rank((s) => s.prev);
      const total = sum(list, (s) => s.cur), totalP = sum(list, (s) => s.prev);
      const share = (v, t) => (t > 0 ? v / t * 100 : 0);
      const big = now.slice(0, TOP_SHOPS), bigSum = sum(big, (s) => s.cur), bigP = sum(old.slice(0, TOP_SHOPS), (s) => s.prev);
      const p = share(bigSum, total), pp = share(bigP, totalP);
      let acc = 0, n80 = 0; for (const s of now) { if (acc >= total * 0.8) break; acc += s.cur; n80++; }
      const pctOf = (s) => (s.prev > 0 ? (s.cur - s.prev) / s.prev * 100 : null);
      const drop = big.filter((s) => pctOf(s) !== null && pctOf(s) <= -DROP);
      const seg = (y, l, f, t) => {
        const a = share(sum(l.slice(0, TOP_SHOPS), f), t), b = share(sum(l.slice(TOP_SHOPS, 50), f), t), c = Math.max(0, 100 - a - b);
        const cells = [[a, `${TOP_SHOPS} ร้านใหญ่`], [b, `อันดับ ${TOP_SHOPS + 1}–50`], [c, "ร้านที่เหลือ"]];
        return `<div class="bz-sg"><span>${y + 543}<small>${short(t)}</small></span><div role="img" aria-label="${esc(cells.map((x) => `${x[1]} ${Math.round(x[0])}%`).join(", "))}">${cells.map(([v, name], i) => (v > 0 ? `<i class="s${i}" style="flex:${v.toFixed(2)}" data-tip="${esc(`${name}\n${f1(v)}% · ${int(v / 100 * t)} บาท`)}">${v >= 8 ? Math.round(v) + "%" : ""}</i>` : "")).join("")}</div></div>`;
      };
      const head = [["ร้านค้า", 38], ["ยอดปีนี้", 18], ["สัดส่วน", 12], ["เทียบปีก่อน", 17, 1], ["ซื้อล่าสุด", 15]];
      const row = (s) => { const c = pctOf(s); return [shopCell(s), int(s.cur), f1(share(s.cur, total)) + "%", !canCmp ? "–" : c === null ? "ปีก่อนไม่ซื้อ" : Math.abs(c) < 0.5 ? "0%" : `<span class="${c > 0 ? "up" : "dn"}">${c > 0 ? "▲" : "▼"} ${int(Math.abs(Math.max(-100, c)))}%</span>`,
        s.last ? (daysBetween(s.last, R.to) > QUIET ? `<span class="wn">${day(s.last, R.to)}</span>` : day(s.last, R.to)) : "–"]; };
      dialogs.big = () => ({
        title: `ร้านค้าเรียงตามยอด ปี ${Y + 543}`, html: table(head, now.slice(0, 50).map(row)) + (now.length > 50 ? `<p class="bz-ft in">แสดง 50 อันดับแรก ไฟล์ Excel มีครบ ${int(now.length)} ร้าน</p>` : ""),
        csv: [`ลูกค้าหลัก_${Y + 543}`, ["อันดับ", "ร้าน", "รหัสร้าน", "จังหวัด", "ยอดปีนี้", "สัดส่วน (%)", "ยอดปีก่อนช่วงเดียวกัน", "เปลี่ยน (%)", "ซื้อล่าสุด"],
          now.map((s, i) => [i + 1, s.name, s.k, s.v, money(s.cur), money(share(s.cur, total)), money(s.prev), pctOf(s) === null ? "" : money(pctOf(s)), s.last || ""])],
      });
      const n = rowsFit(5);
      const say = !big.length ? "ปีนี้ยังไม่มียอดขาย" : `${big.length} ร้านใหญ่ทำยอด ${Math.round(p)}% ของทั้งบริษัท` + (!canCmp ? "" : Math.round(p) === Math.round(pp) ? " เท่ากับปีก่อน" : ` ${p > pp ? "เพิ่ม" : "ลดลง"}จาก ${Math.round(pp)}% เมื่อปีก่อน`);
      return {
        say,
        kpis: [
          [`${TOP_SHOPS} ร้านใหญ่`, `${Math.round(p)}%`, `${short(bigSum)} จาก ${short(total)}`],
          ["ร้านใหญ่ที่สุด", big[0] ? f1(share(big[0].cur, total)) + "%" : "–", big[0] ? `${big[0].name} ${short(big[0].cur)}` : ""],
          ["ร้านที่รวมกันได้ 80% ของยอด", `${int(n80)} ร้าน`, `จากทั้งหมด ${int(now.length)} ร้าน`],
          ["ร้านใหญ่ที่ซื้อน้อยลง", canCmp ? `${drop.length} ร้าน` : "–", canCmp ? `ลดเกิน ${DROP}% จากปีก่อน` : "ไม่มีข้อมูลปีก่อน", drop.length ? "wn" : ""],
        ],
        left: card("สัดส่วนยอดขาย", unit(`1 ม.ค.–${thDay(R.to)}`), `<div class="bz-sgs">${canCmp ? seg(Y - 1, old, (s) => s.prev, totalP) : ""}${total > 0 ? seg(Y, now, (s) => s.cur, total) : ""}
          <div class="lg"><span><i class="sq s0"></i>${TOP_SHOPS} ร้านใหญ่</span><span><i class="sq s1"></i>อันดับ ${TOP_SHOPS + 1}–50</span><span><i class="sq s2"></i>ร้านที่เหลือ</span></div></div>`),
        right: card(`${TOP_SHOPS} ร้านใหญ่`, unit("บาท"), big.length ? table(head, big.slice(0, n).map(row)) : none("ยังไม่มียอดขาย"), now.length > n ? more("big", "ดูทั้งหมด") : ""),
      };
    },

    // ---------- 3) ค่าออกตลาด ----------
    cost() {
      const sales = R.sales.map(([m, n, nn, a, ac]) => ({ m, n, nn, a: num(a), ac: num(ac) })), costs = R.costs.map(([m, uid, name, c, cc]) => ({ m, uid, name, c: num(c), cc: num(cc) }));
      const at = (l, m) => l.filter((x) => x.m === m);
      const C = sum(at(costs, 5), (x) => x.c), CP = sum(at(costs, 4), (x) => x.cc), S = sum(at(sales, 5), (x) => x.a), SP = sum(at(sales, 4), (x) => x.ac);
      const per = (c, s) => (s > 0 ? c / s * 100 : null);
      // รหัสเซลใน Express → บัญชีผู้ใช้: รหัสที่ผูกไว้ก่อน ถ้าไม่มีใช้ชื่อ (วิธีเดียวกับหน้าผลงานเซล)
      const byCode = new Map(), byName = new Map(), nameOf = new Map();
      R.people.forEach(([id, name, user, code]) => { nameOf.set(id, name); if (code) byCode.set(code, id); [name, user].forEach((x) => { const k = normName(x); if (k) byName.set(k, id); }); });
      const uidOf = (n, nn) => {
        if (byCode.has(n)) return byCode.get(n);
        const k = normName(personName(nn, "")); if (!k) return null;
        if (byName.has(k)) return byName.get(k);
        if (k.length >= 3) for (const [x, id] of byName) if (x.length >= 3 && (x.startsWith(k) || k.startsWith(x))) return id;
        return null;
      };
      const people = new Map(), get = (id, name) => { if (!people.has(id)) people.set(id, { id, name: nameOf.get(id) || name || "ไม่ระบุชื่อ", c: 0, s: null, codes: new Set(), visits: 0, shops: new Set() }); return people.get(id); };
      at(costs, 5).forEach((x) => { get(x.uid, x.name).c += x.c; });
      R.visits.forEach(([uid, cc, k]) => { const p = get(uid); p.visits += num(k); if (cc) p.shops.add(cc); });
      new Set(sales.map((x) => x.n)).forEach((n) => { const l = sales.filter((x) => x.n === n), id = uidOf(n, l[0].nn); if (id && people.has(id)) { const p = people.get(id); p.codes.add(n); p.s = (p.s || 0) + sum(at(l, 5), (x) => x.a); } });
      const buys = new Set(R.buys.map(([n, cc]) => `${n}|${cc}`));
      const rows = [...people.values()].map((p) => ({ ...p, seen: p.codes.size ? p.shops.size : 0, hit: [...p.shops].filter((cc) => [...p.codes].some((n) => buys.has(`${n}|${cc}`))).length, rate: p.s === null ? null : per(p.c, p.s) })).filter((p) => p.c > 0 || p.visits > 0)
        .sort((a, b) => (b.s || 0) - (a.s || 0) || b.c - a.c);
      const visits = sum(rows, (p) => p.visits), seen = sum(rows, (p) => p.seen), hit = sum(rows, (p) => (p.codes.size ? p.hit : 0));
      const rate = per(C, S), rateP = per(CP, SP), top = rows.filter((p) => p.c > 0 && p.rate !== null).sort((a, b) => b.rate - a.rate)[0];
      const high = (p) => p.rate !== null && rate && p.c > 0 && p.rate >= rate * COST_HIGH;
      const head = [["เซล", 23], ["ค่าออกตลาด", 17], ["เข้าร้าน", 12, 1], ["เข้าแล้วซื้อ", 15, 1], ["ยอดขาย", 16], ["ต่อยอด 100", 17]];
      const row = (p) => [esc(p.name), p.c ? int(p.c) : "–", int(p.visits), p.seen ? `${Math.round(p.hit / p.seen * 100)}%` : "–", p.s === null ? '<span class="muted" title="ยังไม่ได้ผูกรหัสเซล Express กับบัญชีนี้">–</span>' : int(p.s), p.c > 0 && p.rate !== null ? `<b class="${high(p) ? "wn" : ""}">${f1(p.rate)}</b>` : "–"];
      dialogs.people = () => ({ title: `ค่าออกตลาด ${span(R, 5)} · ${rows.length} คน`, html: table(head, rows.map(row)),
        csv: [`ค่าออกตลาด_${R.month.slice(0, 7)}`, ["เซล", "ค่าออกตลาด", "เข้าร้าน (ครั้ง)", "ร้านที่เข้า", "ร้านที่เข้าแล้วซื้อ", "ยอดขาย", "ค่าออกตลาดต่อยอดขาย 100 บาท"], rows.map((p) => [p.name, money(p.c), p.visits, p.seen, p.hit, p.s === null ? "" : money(p.s), p.rate === null ? "" : money(p.rate)])] });
      const open = [...new Set(R.open_trips.map(([uid, name]) => nameOf.get(uid) || name))], noCode = rows.filter((p) => p.s === null).length;
      const notes = [open.length ? `ยังไม่รวม ${int(R.open_trips.length)} ทริปที่ยังไม่ส่งใบเคลียร์ (${open.slice(0, 2).join(", ")}${open.length > 2 ? ` และอีก ${open.length - 2} คน` : ""})` : "", noCode ? `${noCode} คนยังไม่ผูกรหัสเซล Express` : ""].filter(Boolean).join(" · ");
      const n = rowsFit(5);
      return {
        say: !C ? `${span(R, 5)} ยังไม่มีใบเคลียร์ค่าใช้จ่ายในระบบ` : rate === null ? `ค่าออกตลาด ${int(C)} บาท แต่ยังไม่มียอดขายให้เทียบ`
          : `ทุกยอดขาย 100 บาท ใช้ค่าออกตลาด ${f1(rate)} บาท` + (top && rows.length > 1 ? ` ${top.name}ใช้มากสุดที่ ${f1(top.rate)} บาท` : ""),
        kpis: [
          ["ค่าออกตลาด (ใช้จริง)", int(C), ...change(C, CP, "เดือนก่อน", "")],
          ["ต่อยอดขาย 100 บาท", rate === null ? "–" : `${f1(rate)} บาท`, rateP ? `เดือนก่อน ${f1(rateP)} บาท` : "ไม่มีข้อมูลช่วงก่อน"],
          ["เข้าร้าน", `${int(visits)} ครั้ง`, visits && C ? `เฉลี่ยครั้งละ ${int(C / visits)} บาท` : "จากรายงานเข้าร้าน"],
          ["เข้าแล้วซื้อ", seen ? `${Math.round(hit / seen * 100)}%` : "–", seen ? `${int(hit)} จาก ${int(seen)} ร้าน` : "ยังจับคู่ร้านไม่ได้"],
        ],
        left: card("เทียบรายเซล", unit("บาท"), rows.length ? table(head, rows.slice(0, n).map(row)) : none("เดือนนี้ยังไม่มีใบเคลียร์และรายงานเข้าร้าน"), foot(notes) + (rows.length > n ? more("people", `ดูทั้งหมด ${int(rows.length)} คน`) : "")),
        right: trendCard("ต่อยอดขาย 100 บาท", "บาท", R.trend && R.trend.months.map(([c, s]) => (num(c) > 0 ? per(num(c), num(s)) : null)),
          [0, 1, 2, 3, 4, 5].map((m) => { const c = sum(at(costs, m), (x) => x.c), s = sum(at(sales, m), (x) => x.a); return c > 0 ? per(c, s) : null; }), f1, (v) => `${v.toFixed(2)} บาท`),
      };
    },

    // ---------- 4) ราคาพิเศษ ----------
    price() {
      const all = R.requests.map(([m, d, id, st, k, name, v, who, bought, items]) => ({
        m, d, id, st, k, ...shopOf(name, v), who: who || "ไม่ระบุเซล", bought: num(bought || 0),
        items: items.map(([n, u, q, np, disc]) => ({ name: n || "ไม่ระบุสินค้า", u, q: num(q), np: num(np), disc: num(disc) })),
      })).map((r) => ({ ...r, np: sum(r.items, (x) => x.np), disc: sum(r.items, (x) => x.disc) }));
      const ok = all.filter((r) => r.st === "approved"), cur = ok.filter((r) => r.m === 5), prev = ok.filter((r) => r.m === 4 && parts(r.d)[2] <= R.cut);
      const no = all.filter((r) => r.st === "rejected" && r.m === 5).length;
      const D = sum(cur, (r) => r.disc), DP = sum(prev, (r) => r.disc), NP = sum(cur, (r) => r.np);
      // รวมคำขอของร้านเดียวกัน: ยอดซื้อนับจากวันที่อนุมัติครั้งแรกของเดือน
      const shops = [...groupBy(cur, (r) => r.k || `${normName(r.name)}|${r.v}`)].map(([, l]) => {
        const f = l.reduce((a, b) => (b.d < a.d ? b : a));
        const wait = f.k && R.sales_to && f.bought <= 0 ? daysBetween(f.d, R.sales_to) : null;
        return { k: f.k, name: f.name, v: f.v, count: l.length, disc: sum(l, (r) => r.disc), np: sum(l, (r) => r.np), bought: f.k ? f.bought : null, late: wait !== null && wait >= WAIT_BUY };
      }).sort((a, b) => b.disc - a.disc);
      const late = shops.filter((s) => s.late).length;
      const off = (x) => (x.np > 0 ? f1(x.disc / x.np * 100) + "%" : "–");
      const lines = cur.flatMap((r) => r.items.map((x) => ({ ...x, who: r.who, id: r.id })));
      const pack = (key) => [...groupBy(lines, key)].map(([name, l]) => ({ name, count: new Set(l.map((x) => x.id)).size, disc: sum(l, (x) => x.disc), np: sum(l, (x) => x.np) })).sort((a, b) => b.disc - a.disc);
      const V = {
        shop: { t: "ร้าน", rows: shops, head: [["ร้านค้า", 40], ["ขอ", 12, 1], ["ส่วนลด", 15], ["ลดเฉลี่ย", 15, 1], ["ซื้อหลังอนุมัติ", 18]],
          row: (s) => [shopCell(s), `${s.count} ครั้ง`, int(s.disc), off(s), s.bought === null ? '<span class="muted" title="จับคู่ร้านกับยอดขาย Express ไม่ได้">–</span>' : s.bought > 0 ? int(s.bought) : `<span class="${s.late ? "wn" : "muted"}">ยังไม่ซื้อ</span>`] },
        item: { t: "รายการ", rows: pack((x) => x.name), head: [["สินค้า", 49], ["ขอ", 13], ["ส่วนลด", 19], ["ลดเฉลี่ย", 19]], row: (s) => [`<span title="${esc(s.name)}">${esc(s.name)}</span>`, `${s.count} ครั้ง`, int(s.disc), off(s)] },
        sale: { t: "คน", rows: pack((x) => x.who), head: [["เซล", 49], ["ขอ", 13], ["ส่วนลด", 19], ["ลดเฉลี่ย", 19]], row: (s) => [esc(s.name), `${s.count} ครั้ง`, int(s.disc), off(s)] },
      }[mode.price];
      const title = `ส่วนลดตาม${{ shop: "ร้าน", item: "สินค้า", sale: "เซล" }[mode.price]}`;
      dialogs.list = () => ({ title: `${title} ${int(V.rows.length)} ${V.t}`, html: table(V.head, V.rows.map(V.row)),
        csv: [`${title}_${R.month.slice(0, 7)}`, ["ชื่อ", "จังหวัด", "จำนวนคำขอ", "ส่วนลด (บาท)", "ราคาปกติรวม", "ลดเฉลี่ย (%)", "ยอดซื้อหลังอนุมัติ"], V.rows.map((s) => [s.name, s.v || "", s.count, money(s.disc), money(s.np), s.np > 0 ? money(s.disc / s.np * 100) : "", s.bought == null ? "" : money(s.bought)])] });
      const n = rowsFit(5), blank = cur.filter((r) => !(r.np > 0)).length;
      const notes = [mode.price === "shop" && R.sales_to ? `ยอดซื้อนับทุกสินค้า ถึง ${day(R.sales_to, R.to)}` : "", blank ? `${blank} คำขอไม่มีราคาในระบบ` : ""].filter(Boolean).join(" · ");
      return {
        say: !cur.length ? `${span(R, 5)} ยังไม่มีราคาพิเศษที่อนุมัติ` : `อนุมัติส่วนลดไป ${int(D)} บาท` + (late ? ` และ ${late} ร้านที่ได้ราคาพิเศษยังไม่สั่งซื้อ` : shops.some((s) => s.bought > 0) ? " ให้ " + int(shops.length) + " ร้าน" : ""),
        kpis: [
          ["ส่วนลดที่อนุมัติ", int(D), ...change(D, DP, "เดือนก่อน", "")],
          ["ลดเฉลี่ย", NP > 0 ? f1(D / NP * 100) + "%" : "–", NP > 0 ? `จากราคาปกติ ${short(NP)}` : ""],
          ["คำขอที่อนุมัติ", `${int(cur.length)} จาก ${int(cur.length + no)}`, no ? `ไม่อนุมัติ ${int(no)} คำขอ` : "อนุมัติทุกคำขอ"],
          ["ได้ราคาแล้วยังไม่ซื้อ", `${int(late)} ร้าน`, `เกิน ${WAIT_BUY} วันหลังอนุมัติ`, late ? "wn" : ""],
        ],
        left: card(title, switcher([["shop", "ร้าน"], ["item", "สินค้า"], ["sale", "เซล"]]), V.rows.length ? table(V.head, V.rows.slice(0, n).map(V.row)) : none("เดือนนี้ยังไม่มีราคาพิเศษที่อนุมัติ"), foot(notes) + (V.rows.length > n ? more("list", `ดูทั้งหมด ${int(V.rows.length)} ${V.t}`) : "")),
        right: card("ส่วนลดที่อนุมัติ 6 เดือน", untilNote("บาท"), columns("bzCol", [0, 1, 2, 3, 4, 5].map((m) => (monthEnd(monthAt(R, m)) < R.first_date ? null : sum(ok.filter((r) => r.m === m), (r) => r.disc))), short, (v) => `${int(v)} บาท`)),
      };
    },

    // ---------- 5) ของเสียโรงงาน ----------
    waste() {
      const rows = R.rows.map(([m, c, dep, mc, kg, okg, good]) => ({ m, c, dep, mc, kg: num(kg), okg: num(okg), good: num(good) }));
      const cur = rows.filter((x) => x.m === 5), prev = rows.filter((x) => x.m === 4 && x.c);
      const dep = (k) => (R.depts[k] || [k])[0], maxOf = (k) => num((R.depts[k] || [])[1]) || null;
      const add = (l) => ({ kg: sum(l, (x) => x.kg), okg: sum(l, (x) => x.okg), good: sum(l, (x) => x.good) });
      const pct = (x) => (x.good > 0 ? x.okg / (x.good + x.okg) * 100 : null);
      const A = add(cur), B = add(prev), p = pct(A), pp = pct(B), p1 = (v) => (v === null ? "–" : f1(v) + "%");
      const pack = (key) => {
        const now = groupBy(cur, key), old = groupBy(prev, key);
        return [...now].map(([k, l]) => { const a = add(l); return { k, dep: l[0].dep, mc: l[0].mc, ...a, p: pct(a), pp: pct(add(old.get(k) || [])) }; }).sort((a, b) => b.kg - a.kg);
      };
      const arrow = (x) => (x.pp === null ? "–" : p1(x.pp) + (x.p === null || f1(x.p) === f1(x.pp) ? "" : x.p < x.pp ? ' <span class="up" title="ดีขึ้น">▼</span>' : ' <span class="dn" title="แย่ลง">▲</span>'));
      const rateCols = [["ของเสีย (กก.)", 19], ["ผลิตดี (กก.)", 20, 1], ["ของเสีย %", 15], ["เดือนก่อน", 16]];
      const rateCells = (x) => { const m = maxOf(x.dep), hi = x.p !== null && m && x.p > m; return [int(x.kg), x.good ? int(x.good) : "–", `<b class="${hi ? "wn" : ""}"${hi ? ` title="เกินเกณฑ์ ${m}%"` : ""}>${p1(x.p)}</b>`, arrow(x)]; };
      const probs = [...groupBy(R.problems.map(([m, d, name, kg]) => ({ m, d, name: name || "ไม่ระบุ", kg: num(kg) })), (x) => `${x.d}|${x.name}`)]
        .map(([, l]) => ({ name: l[0].name, dep: l[0].d, kg: sum(l.filter((x) => x.m === 5), (x) => x.kg), old: sum(l.filter((x) => x.m === 4), (x) => x.kg) })).filter((x) => x.kg > 0).sort((a, b) => b.kg - a.kg);
      const V = {
        dept: { t: "แผนก", rows: pack((x) => x.dep), head: [["แผนก", 30], ...rateCols], row: (x) => [esc(dep(x.dep)), ...rateCells(x)] },
        prob: { t: "ปัญหา", rows: probs, head: [["ปัญหา", 46], ["ของเสีย (กก.)", 20], ["สัดส่วน", 16], ["เดือนก่อน", 18]], row: (x) => [`${esc(x.name)}<small>${esc(dep(x.dep))}</small>`, int(x.kg), A.kg > 0 ? Math.round(x.kg / A.kg * 100) + "%" : "–", x.old ? int(x.old) : "–"] },
        mach: { t: "เครื่อง", rows: pack((x) => `${x.dep}|${x.mc}`), head: [["เครื่อง", 30], ...rateCols], row: (x) => [`${esc(x.mc)}<small>${esc(dep(x.dep))}</small>`, ...rateCells(x)] },
      }[mode.waste];
      dialogs.list = () => ({ title: `ของเสียตาม${V.t} ${int(V.rows.length)} รายการ`, html: table(V.head, V.rows.map(V.row)),
        csv: [`ของเสียตาม${V.t}_${R.month.slice(0, 7)}`, mode.waste === "prob" ? ["ปัญหา", "แผนก", "ของเสีย (กก.)", "เดือนก่อน (กก.)"] : ["แผนก", "เครื่อง", "ของเสีย (กก.)", "ของเสียที่ตรวจแล้ว (กก.)", "ผลิตดี (กก.)", "ของเสีย %", "เดือนก่อน %"],
          V.rows.map((x) => (mode.waste === "prob" ? [x.name, dep(x.dep), money(x.kg), money(x.old)] : [dep(x.dep), mode.waste === "mach" ? x.mc : "", money(x.kg), money(x.okg), money(x.good), x.p === null ? "" : money(x.p), x.pp === null ? "" : money(x.pp)]))] });
      // เส้นเกณฑ์: ทุกแผนกเกณฑ์เท่ากัน = ค่านั้น · ไม่เท่ากัน = เฉลี่ยถ่วงน้ำหนักตามการผลิตของเดือนที่เลือก
      const limitLine = () => {
        const l = pack((x) => x.dep).filter((x) => maxOf(x.dep) && x.good + x.okg > 0); if (!l.length) return null;
        const v = sum(l, (x) => maxOf(x.dep) * (x.good + x.okg)) / sum(l, (x) => x.good + x.okg), same = l.every((x) => maxOf(x.dep) === maxOf(l[0].dep));
        return { v, name: `เกณฑ์${same ? "" : "เฉลี่ย"} ${f1(v)}%` };
      };
      const worst = pack((x) => x.dep).filter((x) => x.p !== null).sort((a, b) => b.p - a.p)[0], n = rowsFit(5), [cl, clp] = R.claims.map(num);
      return {
        say: !A.kg ? `${span(R, 5)} ยังไม่มีรายงานของเสีย` : p === null ? `ของเสีย ${int(A.kg)} กก. ยังคิดเป็น % ไม่ได้ เพราะบัญชียังไม่กรอกยอดผลิต`
          : `ของเสีย ${f1(p)}% ของการผลิต` + (pp === null ? "" : f1(p) === f1(pp) ? " เท่ากับเดือนก่อน" : ` ${p < pp ? "ดีขึ้น" : "แย่ลง"}จาก ${f1(pp)}%`) + (worst ? ` แผนกที่สูงสุดคือ${dep(worst.dep)} ${f1(worst.p)}%` : ""),
        kpis: [
          ["ของเสีย", `${int(A.kg)} กก.`, ...change(A.kg, B.kg, "เดือนก่อน", "dn")],
          ["ของเสียต่อการผลิต", p1(p), pp === null ? "ไม่มีข้อมูลช่วงก่อน" : `เดือนก่อน ${f1(pp)}%`],
          ["ผลิตดี", A.good ? `${int(A.good)} กก.` : "–", ...(A.good ? change(A.good, B.good, "เดือนก่อน", "") : ["รอบัญชีกรอกยอดผลิต"])],
          ["ลูกค้าแจ้งเคลม", `${int(cl)} ใบ`, `เดือนก่อน ${int(clp)} ใบ`],
        ],
        left: card(`ของเสียตาม${V.t}`, switcher([["dept", "แผนก"], ["prob", "ปัญหา"], ["mach", "เครื่อง"]]), V.rows.length ? table(V.head, V.rows.slice(0, n).map(V.row)) : none("เดือนนี้ยังไม่มีรายงานของเสีย"),
          foot(A.kg && mode.waste !== "prob" ? `คิด % จากของเสียที่บัญชีตรวจแล้ว ${int(A.okg)} จาก ${int(A.kg)} กก.` : "") + (V.rows.length > n ? more("list", `ดูทั้งหมด ${int(V.rows.length)} รายการ`) : "")),
        right: trendCard("ของเสียต่อการผลิต", "", R.trend && R.trend.months.map(([okg, good]) => pct({ okg: num(okg), good: num(good) })),
          [0, 1, 2, 3, 4, 5].map((m) => pct(add(rows.filter((x) => x.m === m)))), (v) => f1(v) + "%", (v) => `${v.toFixed(2)}%`, limitLine()),
      };
    },
  };

  // ---------- ยอดขายสะสมทั้งปี เทียบปีก่อน ----------
  function ytd(T) {
    const fix = (l) => l.map(([d, v]) => [d, num(v)]), now = fix(T.now); if (!now.length) return null;
    const y = parts(T.to)[0], jan = T.first_date < ymd(y - 1, 2, 1); // ปีก่อนต้องมียอดตั้งแต่ ม.ค. ยอดสะสมจึงเทียบกันได้
    const old = jan ? fix(T.prev) : [], upTo = (l, d) => { let v = 0; for (const [k, a] of l) { if (k > d) break; v = a; } return v; };
    const cur = now[now.length - 1][1], prev = upTo(old, T.prev_to), diff = cur - prev, baht = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(2)} ล้านบาท` : `${int(v)} บาท`);
    const say = `ยอดสะสมปี ${y + 543} ถึง ${thDay(T.to)} ${baht(cur)}` + (!(prev > 0) ? " ยังไม่มียอดปีก่อนตั้งแต่ ม.ค. ให้เทียบ"
      : Math.abs(diff) < 0.5 ? " เท่ากับช่วงเดียวกันปีก่อน" : ` ${diff > 0 ? "นำ" : "ตาม"}ปีก่อน ${baht(Math.abs(diff))} (${diff > 0 ? "+" : "−"}${f1(Math.abs(diff) / prev * 100)}%)`);
    return { y, now, old, to: T.to, upTo, say };
  }
  function cumulative({ y, now, old, to, upTo }) {
    drawLater.push(() => {
      const box = $("bzCum"); if (!box) return;
      const W = Math.max(300, box.clientWidth), H = Math.max(200, Math.min(400, box.clientHeight || 240)), L = 32, Rt = 74, yB = H - 24, yT = 14, w = W - L - Rt;
      const end = now[now.length - 1], endP = old[old.length - 1], max = Math.max(...now.map((p) => p[1]), ...old.map((p) => p[1]), 1) * 1.06;
      const pow = 10 ** Math.floor(Math.log10(max / 3)), step = [1, 2, 5, 10].map((k) => k * pow).find((k) => max / k <= 4);
      const X = (s) => { const [, m, d] = parts(s); return L + w * (m - 1 + d / parts(monthEnd(s))[2]) / 12; }, Y = (v) => yB - (yB - yT) * Math.max(v, 0) / max;
      let s = "";
      for (let v = 0; v <= max; v += step) s += `<path d="M${L} ${Math.round(Y(v)) + 0.5}H${W - Rt}" stroke="${v ? "#EEF0F3" : "#CBD5E1"}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${Number((v / 1e6).toFixed(3))}</text>`;
      const line = (l, c, sw) => `<path d="M${L} ${yB}${l.map((p) => `L${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("")}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round"/>`;
      const dot = (p, c) => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4.5" fill="${c}" stroke="#fff" stroke-width="2"/>`;
      // ป้ายท้ายเส้นห่างกันอย่างน้อย 36px ไม่ให้ทับกัน
      let a = Y(end[1]), b = endP ? Y(endP[1]) : 0;
      const mid = X(end[0]) < W - Rt - 60; // เส้นปีนี้จบกลางกราฟ → ป้ายอยู่ข้างจุดปลายเส้น
      if (!mid && endP && Math.abs(a - b) < 36) { if (a <= b) b = a + 36; else a = b + 36; }
      const over = Math.max(mid ? 0 : a, b) + 17 - yB; if (over > 0) { a -= over; b -= over; }
      if (mid) a = Math.min(a + 16, yB - 20);
      const label = (py, year, v, px = W - Rt + 12) => `<text class="v" x="${px}" y="${py}">ปี ${year + 543}</text><text x="${px}" y="${py + 15}">${(v / 1e6).toFixed(1)} ล.</text>`;
      if (endP) s += line(old, "#94A3B8", 2) + dot(endP, "#94A3B8") + label(b, y - 1, endP[1]);
      s += line(now, "#2563EB", 2.5) + dot(end, "#2563EB") + label(a, y, end[1], mid ? X(end[0]) + 12 : undefined);
      const skip = w / 12 < 27 ? 2 : 1;
      MONTHS.forEach((name, i) => {
        const e = ymd(y, i + 1 + 1, 0), eP = ymd(y - 1, i + 2, 0), cut = e < to ? e : to, run = ymd(y, i + 1, 1) <= to;
        if (i % skip === 0) s += `<text x="${L + w * (i + 0.5) / 12}" y="${H - 6}" text-anchor="middle">${name}</text>`;
        const tip = [`สะสมถึง ${thDay(run ? cut : e)}`, run ? `ปี ${y + 543}: ${int(upTo(now, cut))}` : "", endP ? `ปี ${y + 542}: ${int(upTo(old, run && cut === to ? sameDay(to) : eP))}` : ""].filter(Boolean).join("\n");
        if (run || endP) s += `<rect x="${L + w * i / 12}" y="0" width="${w / 12}" height="${H}" fill="transparent" data-tip="${esc(tip)}"/>`;
      });
      box.innerHTML = `<svg class="ch" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`ยอดสะสม ปี ${y + 543} ${int(end[1])} บาท${endP ? ` ปี ${y + 542} ทั้งปี ${int(endP[1])} บาท` : ""}`)}">${s}</svg>`;
    });
    return '<div class="bz-ch" id="bzCum"></div>';
  }
  // วันเดียวกันของปีก่อน (29 ก.พ. → 28 ก.พ.)
  const sameDay = (s) => { const [y, m, d] = parts(s); return ymd(y - 1, m, Math.min(d, parts(monthEnd(ymd(y - 1, m, 1)))[2])); };

  // ---------- กราฟขั้นบันได: เดือนก่อน → กลุ่มร้าน → เดือนนี้ ----------
  function waterfall(prev, cur, nPrev, nCur, kinds) {
    drawLater.push(() => {
      const box = $("bzFall"); if (!box) return;
      const W = Math.max(330, box.clientWidth), H = Math.max(220, Math.min(380, box.clientHeight || 260)), yB = H - 42, yT = 24, st = W / 7, bw = Math.min(52, st * 0.62);
      let run = prev, hi = Math.max(prev, cur, 1), lo = Math.min(0, cur, prev);
      kinds.forEach((k) => { run += k.sum; hi = Math.max(hi, run); lo = Math.min(lo, run); });
      const y = (v) => yB - (v - lo) / (hi - lo) * (yB - yT);
      const steps = [{ name: span(R, 4), n: nPrev, from: 0, to: prev, total: 1 }];
      run = prev; kinds.forEach((k) => { steps.push({ name: k.name, n: k.list.length, from: run, to: run + k.sum, v: k.sum, key: k.k, note: k.note }); run += k.sum; });
      steps.push({ name: span(R, 5), n: nCur, from: 0, to: cur, total: 1 });
      let s = `<path d="M0 ${y(0) + 0.5}H${W}" stroke="#CBD5E1"/>`;
      steps.forEach((a, i) => {
        const x = st * (i + 0.5), top = y(Math.max(a.from, a.to)), h = Math.max(a.total || a.v ? 2 : 0, y(Math.min(a.from, a.to)) - top), up = a.total || a.v >= 0;
        const text = a.total ? short(a.to) : a.v ? (a.v > 0 ? "+" : "−") + short(Math.abs(a.v)) : "0";
        s += `<g${a.key && a.n ? ` class="tap" tabindex="0" role="button" data-dlg="kind-${a.key}" aria-label="${esc(`${a.name} ${a.n} ร้าน ${text} ดูรายชื่อ`)}"` : ""} data-tip="${esc(`${a.name} ${int(a.n)} ร้าน\n${a.total ? int(a.to) : signed(a.v)} บาท${a.note ? `\n${a.note}` : ""}`)}">
          <rect class="hit" x="${st * i + 1}" y="0" width="${st - 2}" height="${H}" rx="8"/>
          <rect x="${x - bw / 2}" y="${top}" width="${bw}" height="${h}" rx="${Math.min(3, h / 2)}" fill="${a.total ? "#3B6FE0" : a.v >= 0 ? "#3D9A74" : "#D96A6A"}"/>
          <text class="v" x="${x}" y="${up ? top - 7 : top + h + 16}" text-anchor="middle">${text}</text>
          <text class="nm" x="${x}" y="${yB + 18}" text-anchor="middle">${esc(a.name)}</text><text x="${x}" y="${yB + 34}" text-anchor="middle">${int(a.n)} ร้าน</text></g>`;
        if (i < steps.length - 1) s += `<path d="M${x + bw / 2 + 2} ${y(a.to)}H${x + st - bw / 2 - 2}" stroke="#CBD5E1"/>`;
      });
      box.innerHTML = `<svg class="ch" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
    });
    return '<div class="bz-ch" id="bzFall"></div>';
  }

  // ======================================================
  // ดูทั้งหมด + ดาวน์โหลด
  // ======================================================
  const diffTable = (list, name) => table([[name, 40], [span(R, 5), 20], [span(R, 4), 20, 1], ["เปลี่ยน", 20]],
    list.map((x) => [x.v !== "" ? shopCell(x) : esc(x.name), int(x.cur), int(x.prev), `<span class="${x.diff > 0 ? "up" : "dn"}">${signed(x.diff)}</span>`]));
  const shopDialog = (title, list) => ({ title, html: diffTable(list, "ร้าน"),
    csv: [title.replace(/\s[\d,]+ ร้าน$/, ""), ["ร้าน", "รหัสร้าน", "จังหวัด", "เซล", `ยอด ${span(R, 5)}`, `ยอด ${span(R, 4)}`, "เปลี่ยน"], list.map((s) => [s.name, s.k, s.v, personName(R.people[s.n], s.n), money(s.cur), money(s.prev), money(s.diff)])] });
  function openDialog(key) {
    if (!dialogs[key]) return;
    const d = dialogs[key]();
    $("bzDlgT").textContent = d.title; $("bzDlgB").innerHTML = d.html; csvNow = d.csv;
    $("bzDlg").showModal(); $("bzDlg").scrollTop = 0;
  }
  // กันสูตรในไฟล์ Excel จากข้อความที่ผู้ใช้พิมพ์เอง
  const safeCell = (v) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);

  // ======================================================
  // เลือกเดือน / ปี
  // ======================================================
  function closePop() { $("bzPop").hidden = true; $("bzMonth").setAttribute("aria-expanded", "false"); $("bzMonth").classList.remove("on"); }
  function drawPop() {
    const fy = parts(R.first_date)[0], ly = parts(R.last_date)[0], onlyYear = topic === "key"; let years = "";
    for (let y = Math.max(fy, ly - 7); y <= ly; y++) years += `<button type="button" data-y="${y}" class="${y === popYear ? "on" : ""}">${y + 543}</button>`;
    $("bzPop").innerHTML = `<div class="yr">${years}</div>` + (onlyYear ? "" : `<div class="mo">${MONTHS.map((t, i) => {
      const a = ymd(popYear, i + 1, 1), b = monthEnd(a);
      return `<button type="button" data-to="${b}" class="${a === R.month ? "on" : ""}" ${b < R.first_date || a > R.last_date ? "disabled" : ""}>${t}</button>`;
    }).join("")}</div>`);
  }
  // เดือน/ปีล่าสุด = null เพื่อให้แต่ละเรื่องใช้วันล่าสุดของตัวเอง
  function pickMonth(to) { month = to >= R.last_date ? null : to; closePop(); load(); }

  function tip(e) {
    const t = e.target.closest && e.target.closest("[data-tip]"), box = $("bzTip");
    if (!t) { box.hidden = true; return; }
    box.textContent = t.dataset.tip; box.hidden = false;
    const w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = Math.max(8, Math.min(e.clientX - w / 2, innerWidth - w - 8)) + "px";
    box.style.top = (e.clientY - h - 14 < 8 ? e.clientY + 18 : e.clientY - h - 14) + "px";
  }
  function bind() {
    document.addEventListener("click", (e) => {
      $("bzTip").hidden = true;
      const at = (sel) => e.target.closest(sel);
      if (at("#bzMonth")) {
        if (!$("bzPop").hidden) return closePop();
        popYear = parts(R.to)[0]; drawPop();
        $("bzPop").hidden = false; $("bzMonth").setAttribute("aria-expanded", "true"); $("bzMonth").classList.add("on");
        return;
      }
      if (at("#bzPop")) {
        const b = at("button"); if (!b) return;
        if (b.dataset.to) return pickMonth(b.dataset.to);
        popYear = num(b.dataset.y);
        return topic === "key" ? pickMonth(ymd(popYear, 12, 31)) : drawPop();
      }
      closePop();
      const t = at("[data-topic]");
      if (t) {
        topic = t.dataset.topic;
        history.replaceState(null, "", `?t=${topic}`);
        load();
        return $("bzTabs").querySelector('[aria-selected="true"]').focus({ preventScroll: true });
      }
      const m = at("[data-mode]"); if (m) { mode[topic] = m.dataset.mode; render(); return document.querySelector(`[data-mode="${mode[topic]}"]`).focus({ preventScroll: true }); }
      const c = at("[data-chart]"); if (c) { chart = c.dataset.chart; render(); return document.querySelector(`[data-chart="${chart}"]`).focus({ preventScroll: true }); }
      const d = at("[data-dlg]"); if (d) return openDialog(d.dataset.dlg);
      if (!window.matchMedia("(hover: hover)").matches && at("[data-tip]:not(a)")) tip(e); // จอสัมผัส: แตะแท่งเพื่อดูตัวเลข
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePop();
      const g = (e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("g[data-dlg]");
      if (g) { e.preventDefault(); openDialog(g.dataset.dlg); }
    });
    document.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") tip(e); });
    $("mkPage").addEventListener("scroll", () => { $("bzTip").hidden = true; });
    $("bzDlgX").addEventListener("click", () => $("bzDlg").close());
    $("bzDlg").addEventListener("click", (e) => { if (e.target === $("bzDlg")) $("bzDlg").close(); });
    $("bzCsv").addEventListener("click", () => { const [name, head, rows] = csvNow; MK.csv(name.replace(/[\\/:*?"<>|]/g, "-"), head, rows.map((r) => r.map(safeCell))); });
    let rz; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (R && R.first_date && !$("mkPage").hasAttribute("aria-busy")) render(); }, 150); });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    const want = new URLSearchParams(location.search).get("t");
    if (TOPICS.some((t) => t[0] === want)) topic = want;
    bind(); drawTabs(); skeleton();
    await MK.shell("insight");
    load();
  });
})();
