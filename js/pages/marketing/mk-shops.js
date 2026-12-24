// ============================================================
// mk-shops.js — วิเคราะห์ร้านค้า (24 ธ.ค. 69 · แบบใหม่ ชุดเดียวกับหน้าวิเคราะห์สินค้า)
// ────────────────────────────────────────────────────────────
// ข้อมูลทั้งหมดมาจากฟังก์ชัน shop_analysis (sql/migrations/028) ครั้งเดียวต่อเดือนที่เลือก แล้วกรอง/นับในหน้านี้
// 6 เรื่อง (TABS): ยอดสูงสุด · ซื้อเพิ่มขึ้น · ซื้อลดลง · หยุดซื้อ · ร้านใหม่ · ไม่ได้เข้าเยี่ยม
//   เทียบเดือนก่อน = ถึงวันที่เดียวกัน · เปลี่ยน 10% ขึ้นไปจึงนับว่าเพิ่ม/ลด (CHANGE)
//   หยุดซื้อ = เคยซื้อใน 6 เดือน แต่ไม่ซื้อเกิน 60 วัน (STOP_DAYS)
//   ไม่ได้เข้าเยี่ยม = ยังไม่หยุดซื้อ แต่ไม่มีรายงานเข้าร้านเกิน 60 วัน (VISIT_DAYS)
//   สินค้าที่เลิกซื้อ = ร้านซื้ออย่างน้อย 2 ใน 3 เดือนก่อน แต่ไม่ซื้อเกิน 30 วัน (QUIET_DAYS)
//   "เงินสด" ไม่ใช่ร้านจริง จึงไม่นับในหยุดซื้อ / ร้านใหม่ / ไม่ได้เข้าเยี่ยม
// รายงานและใบเคลมจับคู่กับร้านด้วยรหัสร้านก่อน ถ้าไม่ได้ใช้ชื่อ+จังหวัด → ดู shopKey()
// ?shop=<รหัสร้าน> → เปิดร้านนั้นให้เลย (ลิงก์จากหน้าภาพรวมการขาย)
// ============================================================
(function () {
  "use strict";
  const { $, esc, int, normName } = MK;
  const CHANGE = 10, STOP_DAYS = 60, VISIT_DAYS = 60, QUIET_DAYS = 30;

  const PROVINCES = new Set("กระบี่|กรุงเทพมหานคร|กาญจนบุรี|กาฬสินธุ์|กำแพงเพชร|ขอนแก่น|จันทบุรี|ฉะเชิงเทรา|ชลบุรี|ชัยนาท|ชัยภูมิ|ชุมพร|เชียงราย|เชียงใหม่|ตรัง|ตราด|ตาก|นครนายก|นครปฐม|นครพนม|นครราชสีมา|นครศรีธรรมราช|นครสวรรค์|นนทบุรี|นราธิวาส|น่าน|บึงกาฬ|บุรีรัมย์|ปทุมธานี|ประจวบคีรีขันธ์|ปราจีนบุรี|ปัตตานี|พระนครศรีอยุธยา|พะเยา|พังงา|พัทลุง|พิจิตร|พิษณุโลก|เพชรบุรี|เพชรบูรณ์|แพร่|ภูเก็ต|มหาสารคาม|มุกดาหาร|แม่ฮ่องสอน|ยโสธร|ยะลา|ร้อยเอ็ด|ระนอง|ระยอง|ราชบุรี|ลพบุรี|ลำปาง|ลำพูน|เลย|ศรีสะเกษ|สกลนคร|สงขลา|สตูล|สมุทรปราการ|สมุทรสงคราม|สมุทรสาคร|สระแก้ว|สระบุรี|สิงห์บุรี|สุโขทัย|สุพรรณบุรี|สุราษฎร์ธานี|สุรินทร์|หนองคาย|หนองบัวลำภู|อ่างทอง|อำนาจเจริญ|อุดรธานี|อุตรดิตถ์|อุทัยธานี|อุบลราชธานี".split("|"));
  const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"], REST = "#b4bcc8", TOP = 6;
  const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

  // ---------- วันที่ (สตริง YYYY-MM-DD ล้วน ไม่มีเรื่องเขตเวลา) ----------
  const parts = (s) => s.split("-").map(Number);
  const ymd = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const yy = (y) => String(y + 543).slice(-2);
  const thDay = (s) => { const [, m, d] = parts(s); return `${d} ${MONTHS[m - 1]}`; };
  const thMonth = (y, m) => `${MONTHS[m - 1]} ${yy(y)}`;
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

  // [คีย์, ชื่อ, คำอธิบาย, หัวรายการ, แบบกราฟที่เลือกได้ของรายการ, หัวตารางต่อจากชื่อร้าน]
  // เพิ่มขึ้น/ลดลง ไม่มีวงกลม เพราะส่วนต่างไม่ใช่สัดส่วนของยอดรวม
  const TABS = [
    ["best", "ยอดสูงสุด", "ร้านที่ซื้อเดือนนี้", "ร้านที่ยอดสูงสุด", ["table", "bar", "donut", "pie", "prov"], ["ยอดซื้อ (บาท)", "เทียบเดือนก่อน", "ซื้อล่าสุด"]],
    ["up", "ซื้อเพิ่มขึ้น", `ยอดเพิ่ม ${CHANGE}% ขึ้นไป`, "ร้านที่ซื้อเพิ่มขึ้น", ["table", "bar", "prov"], ["ยอดซื้อ (บาท)", "เทียบเดือนก่อน", "ซื้อล่าสุด"]],
    ["down", "ซื้อลดลง", `ยอดลด ${CHANGE}% ขึ้นไป`, "ร้านที่ซื้อลดลง", ["table", "bar", "prov"], ["ยอดหายไป (บาท)", "เทียบเดือนก่อน", "ซื้อล่าสุด"]],
    ["stop", "หยุดซื้อ", `ไม่ซื้อเกิน ${STOP_DAYS} วัน`, "ร้านที่หยุดซื้อ", ["table", "bar", "donut", "pie", "prov"], ["เคยซื้อเดือนละ", "ซื้อล่าสุด", "เข้าเยี่ยมล่าสุด"]],
    ["fresh", "ร้านใหม่", "ซื้อครั้งแรกเดือนนี้", "ร้านใหม่", ["table", "bar", "donut", "pie", "prov"], ["ยอดซื้อ (บาท)", "ซื้อครั้งแรก", "เข้าเยี่ยมล่าสุด"]],
    ["visit", "ไม่ได้เข้าเยี่ยม", `เกิน ${VISIT_DAYS} วัน แต่ยังซื้อ`, "ร้านที่ยังซื้อ แต่เซลไม่ได้เข้าเยี่ยม", ["table", "bar", "donut", "pie", "prov"], ["ยอดซื้อ (บาท)", "เข้าเยี่ยมล่าสุด", "ซื้อล่าสุด"]],
  ];
  const BAR_UNIT = { best: "บาท", up: "บาทที่เพิ่ม", down: "บาทที่ลด", stop: "บาท/เดือน", fresh: "บาท", visit: "บาท" };
  const TYPE_NAME = { table: "ตาราง", bar: "แท่ง", donut: "โดนัท", pie: "พาย", prov: "ตามจังหวัด", col: "แท่ง", line: "เส้น" };
  const TYPE_ICON = {
    table: '<path d="M2.5 4h13M2.5 9h13M2.5 14h13"/>', bar: '<path d="M3 2.5v13M3 5h11M3 9h7.5M3 13h4.5"/>',
    donut: '<circle cx="9" cy="9" r="6.5"/><circle cx="9" cy="9" r="2.6"/>', pie: '<path d="M9 2.5a6.5 6.5 0 1 0 6.5 6.5H9z"/><path d="M11.8 2.2a6.5 6.5 0 0 1 4 4h-4z"/>',
    prov: '<path d="M9 16s5-4.6 5-8.6a5 5 0 0 0-10 0C4 11.4 9 16 9 16z"/><circle cx="9" cy="7.4" r="1.7"/>',
    col: '<path d="M3.5 15V8M9 15V3M14.5 15V6"/>', line: '<path d="M2.5 13 7 7l4 3 4.5-6"/>',
  };
  const TYPE_KEY = "ea-shop-chart-types"; // จำแบบกราฟไว้ในเครื่อง {l: รายการ, r: รายเดือน}
  const svgIcon = (t) => `<svg class="i" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${TYPE_ICON[t]}</svg>`;
  const DOWN = '<svg class="i" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>';
  const CLAIM_STATUS = {
    checking: "กำลังตรวจ", in_progress: "กำลังตรวจ", draft: "กำลังตรวจ", waiting_ceo: "รอผู้บริหาร",
    approved: "อนุมัติแล้ว", exec_approved: "อนุมัติแล้ว", rejected: "ปฏิเสธ", exec_rejected: "ปฏิเสธ",
  };
  const FILTER_NAME = { n: "เซล", v: "จังหวัด" };

  let R = null, reqNo = 0;
  let sold = [], info = new Map();              // แถวขายทั้งหมด (ยังไม่กรอง) · รหัสร้าน → ข้อมูลร้านที่ไม่ขึ้นกับตัวกรอง
  let people = {};                              // รหัสเซล → ชื่อ
  let lists = {}, shops = new Map();            // ผลหลังกรอง: เรื่อง → รายการ · รหัสร้าน → ร้าน
  const pick = { n: new Set(), v: new Set() };
  let tab = "best", selKey = null, side = 0, query = "";
  let type = { l: "table", r: "col" };
  let openPop = null, draft = null, popYear = null;
  let csvRows = null, loading = false;
  let wantCode = (new URLSearchParams(location.search).get("shop") || "").trim() || null;

  // ======================================================
  // โหลด + แปลงข้อมูล
  // ======================================================
  async function load(to) {
    const my = ++reqNo, btn = document.querySelector('.pa-f[data-f="m"]');
    if (R) eaBusy.on(btn, "กำลังโหลด...");
    skeleton();
    try {
      const { data, error } = await supabaseClient.rpc("shop_analysis", { p_to: to || null });
      if (my !== reqNo) return;
      if (error) throw error;
      R = data;
      if (R.first_date) read();
      eaBusy.off(btn);
      render();
    } catch (e) {
      if (my !== reqNo) return;
      eaBusy.off(btn);
      console.error("shop_analysis:", e);
      const noSql = e.code === "PGRST202" || e.code === "42883";
      message(noSql ? "หน้านี้ยังเปิดใช้ไม่ได้" : e.code === "42501" ? "บัญชีนี้ไม่มีสิทธิ์ดูหน้านี้" : "โหลดข้อมูลไม่สำเร็จ",
        noSql ? "ให้ผู้ดูแลระบบรัน sql/migrations/028_shop_analysis.sql ใน Supabase" : e.code === "42501" ? "ดูได้เฉพาะ Admin, Manager, ผู้บริหาร และการตลาด" : "ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
        "ลองใหม่", () => load(to));
    }
  }

  // จังหวัด = วงเล็บท้ายชื่อร้านใน Express · ไม่มี → จังหวัดของร้านในระบบ
  function provinceOf(name, fallback) {
    const inName = [...String(name || "").matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim()).reverse().find((t) => PROVINCES.has(t));
    return inName || String(fallback || "").trim() || "ไม่ระบุจังหวัด";
  }
  const shopName = (name, prov) => String(name || "").replace(new RegExp(`\\s*\\(${prov}\\)\\s*$`), "") || "ไม่ระบุร้าน";

  function read() {
    people = {};
    Object.entries(R.people).forEach(([code, name]) => { people[code] = name.replace(/\s*\d[\d-]{7,12}\d$/, "") || code || "ไม่ระบุเซล"; });
    info = new Map();
    const byName = new Map(), nameKey = (name, v) => normName(name) + "|" + v;
    Object.entries(R.shops).forEach(([k, [name, prov, first, last]]) => {
      const v = provinceOf(name, prov), shop = shopName(name || k, v), nk = nameKey(shop, v);
      info.set(k, { v, name: shop, first, last, walkin: /^เงินสด/.test(shop), seen: "", visits: [], claims: [] });
      byName.set(nk, byName.has(nk) ? null : k); // ชื่อซ้ำในจังหวัดเดียวกัน = ไม่เดา
    });
    // ร้านในรายงาน/ใบเคลม → ร้านในยอดขาย: รหัสร้านก่อน ถ้าไม่ได้ใช้ชื่อ+จังหวัด
    const shopKey = (code, name, prov) => {
      if (code && info.has(code)) return info.get(code);
      const v = provinceOf(name, prov), k = byName.get(nameKey(shopName(name, v), v));
      return k ? info.get(k) : null;
    };
    R.seen.forEach(([code, name, prov, d]) => { const s = shopKey(code, name, prov); if (s && d > s.seen) s.seen = d; });
    R.visits.forEach(([d, code, name, prov, who, st, items, note]) => { const s = shopKey(code, name, prov); if (s) s.visits.push({ d, who: who || "ไม่ระบุเซล", st: st || "", text: items ? "สนใจ " + items : note || "" }); });
    R.claims.forEach(([d, code, name, prov, item, types, status]) => {
      const s = shopKey(code, name, prov);
      if (s) s.claims.push({ d, item: item.replace(/\s+/g, " ").trim() || "ไม่ระบุสินค้า", why: (Array.isArray(types) ? types : types ? [types] : []).join(", "), st: CLAIM_STATUS[status] || "รอตรวจ" });
    });
    const items = R.products.map(([name, code, u]) => ({ p: name + "|" + u, item: name, code, u }));
    sold = R.rows.map(([m, s, i, n, a, ac, q, last]) => ({ m, s, v: info.get(s).v, ...items[i], n, a: Number(a), ac: Number(ac), q: Number(q), last }));
  }

  // ======================================================
  // คำนวณตามตัวกรอง
  // ======================================================
  const pass = (x) => ["n", "v"].every((k) => !pick[k].size || pick[k].has(x[k]));
  const byKey = (list, key) => { const m = new Map(); list.forEach((x) => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; };
  const sum = (list, k) => list.reduce((t, x) => t + x[k], 0);
  const monthly = (list, f) => [0, 1, 2, 3, 4, 5].map((m) => f(list.filter((x) => x.m === m)));
  const canCompare = () => R.days[1] > 0;

  // เฉลี่ยต่อเดือนของช่วงที่ยังซื้ออยู่ (เดือนแรกถึงเดือนสุดท้ายที่ซื้อใน 6 เดือน)
  const perMonth = (mon) => { const on = mon.map((a, i) => (a > 0 ? i : -1)).filter((i) => i >= 0); return on.length ? mon.reduce((a, b) => a + b, 0) / (on[on.length - 1] - on[0] + 1) : 0; };

  function compute() {
    const q = query.trim().toLowerCase(), nq = normName(q);
    const found = (x) => !q || x.name.toLowerCase().includes(q) || (nq && normName(x.name).includes(nq)) || x.key.toLowerCase().includes(q);
    shops = new Map();
    byKey(sold.filter(pass), (x) => x.s).forEach((rows, key) => {
      const s = info.get(key), cur = sum(rows.filter((x) => x.m === 5), "a"), prev = sum(rows.filter((x) => x.m === 4), "ac");
      const mon = monthly(rows, (r) => sum(r, "a")), last = s.last || rows.reduce((t, x) => (x.last > t ? x.last : t), "");
      const stopped = daysBetween(last, R.to) > STOP_DAYS;
      const goods = [...byKey(rows, (x) => x.p)].map(([, rs]) => {
        const past = [2, 3, 4].map((m) => sum(rs.filter((x) => x.m === m), "a")), gm = monthly(rs, (r) => sum(r, "a")), gl = rs.reduce((t, x) => (x.last > t ? x.last : t), "");
        return { item: rs[0].item, code: rs[0].code, u: rs[0].u, cur: gm[5], qty: sum(rs.filter((x) => x.m === 5), "q"), last: gl,
          avg: stopped ? perMonth(gm) : past.reduce((a, b) => a + b, 0) / 3, gone: stopped || (past.filter((a) => a > 0).length >= 2 && daysBetween(gl, R.to) > QUIET_DAYS) };
      });
      shops.set(key, {
        key, name: s.name, v: s.v, n: rows.reduce((a, b) => (b.last > a.last ? b : a)).n, cur, prev, diff: cur - prev, mon, last, stopped,
        pct: prev > 0 ? (cur - prev) / prev * 100 : null, avg: perMonth(mon), first: s.first, walkin: s.walkin, seen: s.seen, visits: s.visits, claims: s.claims,
        fresh: R.first_date < R.month && !!s.first && s.first >= R.month,
        buy: goods.filter((x) => x.cur > 0).sort((a, b) => b.cur - a.cur), lost: goods.filter((x) => x.gone && x.avg > 0).sort((a, b) => b.avg - a.avg),
      });
    });
    const all = [...shops.values()].filter(found), cmp = canCompare(), real = all.filter((x) => !x.walkin);
    lists = {
      best: all.filter((x) => x.cur > 0).sort((a, b) => b.cur - a.cur),
      up: cmp ? all.filter((x) => x.diff > 0 && !x.fresh && (x.pct === null || x.pct >= CHANGE)).sort((a, b) => b.diff - a.diff) : [],
      down: cmp ? all.filter((x) => x.prev > 0 && x.pct <= -CHANGE && !x.stopped).sort((a, b) => a.diff - b.diff) : [],
      stop: real.filter((x) => x.stopped && x.avg > 0).sort((a, b) => b.avg - a.avg),
      fresh: real.filter((x) => x.fresh && x.cur > 0).sort((a, b) => b.cur - a.cur),
      visit: real.filter((x) => !x.stopped && (!x.seen || daysBetween(x.seen, R.to) > VISIT_DAYS)).sort((a, b) => b.cur - a.cur || b.avg - a.avg),
    };
  }

  // ======================================================
  // วาดหน้า
  // ======================================================
  // โครงหน้าระหว่างโหลด: ใช้คลาสเดียวกับของจริง ขนาดจึงเท่ากัน หน้าไม่ขยับตอนข้อมูลมา
  const bone = (w, h = 12) => `<i class="sk" style="width:${w};height:${h}px"></i>`;
  function lockFilters() {
    document.querySelectorAll('.pa-f:not([data-f="m"])').forEach((b) => { b.disabled = true; });
    $("paQ").disabled = true;
  }
  function skeleton() {
    loading = true;
    closePop(); lockFilters();
    $("mkPage").setAttribute("aria-busy", "true");
    const m = $("paMsg"); m.hidden = false; m.className = "pa-msg wait"; m.textContent = "กำลังโหลด";
    $("paWarn").hidden = true; $("paTwo").hidden = false;
    $("paTabs").innerHTML = TABS.map(([k, name, note]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}" disabled><b>${name}</b><em>${bone("34px", 16)}</em><small>${note}</small></button>`).join("");
    drawSkeleton();
  }
  const COLS = '<col style="width:118px"><col class="opt" style="width:112px"><col style="width:110px">';
  const title = (t, lt) => (lt === "prov" ? "ยอดตามจังหวัด" : t[3]) + (lt === "table" ? "" : ` (${BAR_UNIT[t[0]]})`);
  function drawSkeleton() {
    const t = TABS.find((x) => x[0] === tab), lt = listType(), n = rowsFit(), wide = [62, 48, 70, 55, 44, 66, 52, 58];
    const rows = (count, row) => Array.from({ length: count }, (_, i) => row(wide[i % 8], i)).join("");
    let body;
    if (lt === "table") body = `<table class="pa-t"><colgroup><col>${COLS}</colgroup>
      <thead><tr><th>ร้านค้า</th>${t[5].map((h, i) => `<th class="n${i === 1 ? " opt" : ""}">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows(n, (w) => `<tr><td>${bone(w + "%")}</td><td class="n">${bone("54px")}</td><td class="n opt">${bone("44px")}</td><td class="n">${bone("48px")}</td></tr>`)}</tbody></table>`;
    else if (lt === "bar" || lt === "prov") body = rows(n + 1, (w, i) => `<div class="pa-hb"><span>${bone(w + "%")}</span><i>${bone(Math.max(12, 92 - i * 12) + "%", 18)}</i><b>${bone("50px")}</b></div>`);
    else body = `<div class="pa-pie"><i class="sk ring${lt === "donut" ? " hole" : ""}"></i><div class="pa-lg">${rows(7, (w) => `<div><i class="sk"></i><span>${bone(w + "%")}</span><b>${bone("46px")}</b></div>`)}</div></div>`;
    $("paList").innerHTML = `<div class="pa-hd"><h2>${title(t, lt)}</h2>${bone("64px")}</div><div aria-hidden="true">${body}</div><div class="pa-more"></div>`;
    $("paDetail").innerHTML = `<div aria-hidden="true"><div class="t skh">${bone("58%", 16)}</div><p class="who">${bone("52%")}</p><p>${bone("78%")}</p>
      <div class="pa-ch skc">${[46, 62, 38, 70, 56, 84].map((h) => `<i class="sk" style="height:${h}%"></i>`).join("")}</div>
      <div class="pa-sw skh">${bone("92px", 16)}${bone("76px", 16)}</div>
      ${rows(3, (w) => `<div class="pa-sh"><span>${bone(w + "%")}</span><span>${bone("70px")}</span></div>`)}</div><div class="pa-more"></div>`;
  }
  function loaded() { loading = false; $("mkPage").removeAttribute("aria-busy"); $("paMsg").className = "pa-msg"; }

  function message(title, text, btn, fn) {
    loaded(); lockFilters();
    ["paTabs", "paList", "paDetail"].forEach((id) => { $(id).innerHTML = ""; });
    $("paTwo").hidden = true;
    const m = $("paMsg"); m.hidden = false;
    m.innerHTML = `<b>${esc(title)}</b>${esc(text)}${btn ? `<br><button type="button">${esc(btn)}</button>` : ""}`;
    if (btn) m.querySelector("button").onclick = fn;
  }
  function render() {
    if (!R.first_date) return message("ยังไม่มียอดขายในระบบ", "ข้อมูลจะขึ้นหลังจากนำเข้ายอดขายจาก Express");
    loaded();
    const [ly, lm, ld] = parts(R.last_date);
    $("paAsof").textContent = `ข้อมูลถึง ${ld} ${thMonth(ly, lm)}`;
    compute();
    dropLostPick();
    openByLink();
    drawFilters(); drawWarn();
    $("paQ").disabled = false;
    $("paMsg").hidden = true; $("paTwo").hidden = false;
    draw();
  }
  // ร้านที่เลือกไว้ไม่อยู่ในรายการแล้ว → กลับไปตัวแรก
  function dropLostPick() { if (!lists[tab].some((x) => x.key === selKey)) selKey = null; }
  function openByLink() {
    if (!wantCode) return;
    const x = shops.get(wantCode); wantCode = null;
    if (x) { selKey = x.key; tab = ["best", "stop", "visit", "down"].find((t) => lists[t].includes(x)) || "best"; }
  }
  // นำเข้ายอดขายไม่ครบวัน → เตือนว่าเทียบเดือนอาจคลาดเคลื่อน
  function drawWarn() {
    const [now, prev] = R.days, [y, m] = parts(R.month), pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    const text = !prev ? `ยังไม่มียอดขายของ ${thMonth(py, pm)} ในระบบ จึงยังบอกไม่ได้ว่าร้านไหนซื้อเพิ่มขึ้นหรือลดลง`
      : Math.min(now, prev) < Math.max(now, prev) * 0.7 ? `${thMonth(y, m)} มียอดขายในระบบ ${now} วัน แต่ ${thMonth(py, pm)} มี ${prev} วัน การเทียบเดือนอาจคลาดเคลื่อน` : "";
    $("paWarn").hidden = !text; $("paWarn").textContent = text;
  }
  function drawFilters() {
    const [y, m] = parts(R.month), pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    document.querySelectorAll(".pa-f").forEach((b) => {
      const k = b.dataset.f; let html;
      if (k === "m") html = `<b>${thMonth(y, m)}</b><small>เทียบ ${R.cut < 31 ? `1–${Math.min(R.cut, new Date(Date.UTC(py, pm, 0)).getUTCDate())} ` : ""}${thMonth(py, pm)}</small>`;
      else { const names = [...pick[k]].map((v) => (k === "n" ? people[v] || v : v)); html = FILTER_NAME[k] + (names.length ? `: ${esc(names.join(", "))}` : ""); b.classList.toggle("on", names.length > 0); }
      b.disabled = false;
      b.innerHTML = `<span>${html}</span>${DOWN}`;
    });
  }
  function draw() {
    if (loading) return; // ค้นหาค้างไว้ตอนเปลี่ยนเดือน: อย่าวาดข้อมูลเก่าทับโครง
    $("paTabs").innerHTML = TABS.map(([k, name, note]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}"><b>${name}</b><em>${int(lists[k].length)}</em><small>${note}</small></button>`).join("");
    drawList(); drawDetail();
  }

  // จำนวนแถวเท่าที่พอดีจอ (จอหลัก 590px = 6 แถว) · จอแคบวางซ้อนกัน เลื่อนดู
  const stacked = () => innerWidth <= 1000;
  const extra = () => Math.max(0, Math.min(8, Math.floor((innerHeight - 590 - ($("paWarn").hidden ? 0 : 46)) / 43)));
  const rowsFit = () => (stacked() ? 8 : 6 + extra());
  const selected = () => { const l = lists[tab]; return l.find((x) => x.key === selKey) || shops.get(selKey) || l[0]; };
  const value = (x) => (tab === "stop" ? x.avg : tab === "up" || tab === "down" ? Math.abs(x.diff) : Math.max(0, x.cur));
  // คืนสินค้ามากกว่าซื้อ ยอดติดลบ → แสดงลดลงไม่เกิน 100%
  const change = (x) => (!canCompare() ? "–" : x.fresh ? "ร้านใหม่" : x.pct === null ? "เดือนก่อน 0" : Math.round(x.pct) === 0 ? "0%" : `<span class="${x.pct > 0 ? "up" : "dn"}">${x.pct > 0 ? "▲" : "▼"} ${int(Math.abs(Math.max(-100, x.pct)))}%</span>`);
  // วันที่คนละปีกับเดือนที่ดู → ใส่ปีด้วย
  const day = (d) => (d ? thDay(d) + (d.slice(0, 4) === R.to.slice(0, 4) ? "" : ` ${yy(parts(d)[0])}`) : "ไม่เคย");
  function cells(x) {
    if (tab === "stop") return [int(x.avg), day(x.last), day(x.seen)];
    if (tab === "fresh") return [int(x.cur), day(x.first), day(x.seen)];
    if (tab === "visit") return [int(x.cur), day(x.seen), day(x.last)];
    return [int(tab === "down" ? -x.diff : x.cur), change(x), day(x.last)];
  }
  function table(list, sel) {
    const t = TABS.find((x) => x[0] === tab);
    return `<table class="pa-t"><colgroup><col>${COLS}</colgroup>
      <thead><tr><th>ร้านค้า</th>${t[5].map((h, i) => `<th class="n${i === 1 ? " opt" : ""}">${h}</th>`).join("")}</tr></thead>
      <tbody>${list.map((x) => `<tr data-k="${esc(x.key)}" class="${x === sel ? "on" : ""}"><td><button type="button" title="${esc(`${x.name} / ${x.key}`)}"${x === sel ? ' aria-current="true"' : ""}>${esc(x.name)}<small>${esc(x.v)}</small></button></td>${cells(x).map((c, i) => `<td class="n${i === 1 ? " opt" : ""}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  const provinces = () => [...byKey(lists[tab], (x) => x.v)].map(([v, l]) => ({ v, count: l.length, sum: l.reduce((t, x) => t + value(x), 0) })).sort((a, b) => b.sum - a.sum || b.count - a.count);
  const provRow = (x, max) => `<button type="button" class="pa-hb" data-prov="${esc(x.v)}" data-tip="${esc(`${x.v} ${int(x.count)} ร้าน\n${int(x.sum)} ${BAR_UNIT[tab]}`)}"><span>${esc(x.v)}<small>${int(x.count)} ร้าน</small></span><i><u style="width:${max > 0 ? (x.sum / max * 100).toFixed(1) : 0}%"></u></i><b>${int(x.sum)}</b></button>`;
  const typeBtn = (side, t) => `<button type="button" class="pa-ty" data-type-of="${side}" aria-haspopup="menu" aria-expanded="false" aria-label="แบบกราฟ: ${TYPE_NAME[t]}">${svgIcon(t)}${TYPE_NAME[t]}${DOWN}</button>`;
  const listType = () => { const ok = TABS.find((x) => x[0] === tab)[4]; return ok.includes(type.l) ? type.l : ok[0]; };

  function drawList() {
    const t = TABS.find((x) => x[0] === tab), list = lists[tab], lt = listType(), n = rowsFit(), sel = selected();
    const head = `<div class="pa-hd"><h2>${title(t, lt)}</h2>${typeBtn("l", lt)}</div>`;
    if (!list.length) { $("paList").innerHTML = head + `<div class="pa-none">${emptyText()}</div>`; return; }
    let body, more = list.length > n, all = `ดูทั้งหมด ${int(list.length)} ร้าน`;
    if (lt === "table") body = table(list.slice(0, n), sel);
    else if (lt === "bar") {
      const max = Math.max(...list.map(value));
      body = list.slice(0, n + 1).map((x) => `<button type="button" class="pa-hb${x === sel ? " on" : ""}" data-k="${esc(x.key)}" data-tip="${esc(`${x.name}\n${int(value(x))} ${BAR_UNIT[tab]}`)}"><span>${esc(x.name)}</span><i><u style="width:${max > 0 ? (value(x) / max * 100).toFixed(1) : 0}%"></u></i><b>${int(value(x))}</b></button>`).join("");
      more = list.length > n + 1;
    } else if (lt === "prov") {
      const l = provinces();
      body = l.slice(0, n + 1).map((x) => provRow(x, l[0].sum)).join("");
      more = l.length > n + 1; all = `ดูทั้งหมด ${int(l.length)} จังหวัด`;
    } else if (!list.some((x) => value(x) > 0)) body = '<div class="pa-none">ยังไม่มียอดให้แสดงเป็นกราฟ เลือกแบบตารางแทน</div>';
    else body = pie(list, lt === "donut" ? 54 : 0, sel);
    $("paList").innerHTML = head + body + (more ? `<button type="button" class="pa-more" data-all="list">${all}</button>` : "");
  }
  function emptyText() {
    if (query.trim() || Object.values(pick).some((s) => s.size)) return "ไม่พบร้านตามตัวกรองหรือคำค้นหา";
    if ((tab === "up" || tab === "down") && !canCompare()) return "ยังไม่มีข้อมูลเดือนก่อนให้เทียบ";
    if (tab === "fresh" && R.first_date >= R.month) return "ยังบอกไม่ได้ว่าร้านไหนใหม่ เพราะไม่มียอดขายก่อนเดือนนี้ในระบบ";
    return { best: "ยังไม่มียอดขายในเดือนนี้", up: "เดือนนี้ไม่มีร้านที่ยอดเพิ่มขึ้นถึงเกณฑ์", down: "เดือนนี้ไม่มีร้านที่ยอดลดลงถึงเกณฑ์", stop: `ไม่มีร้านที่หยุดซื้อเกิน ${STOP_DAYS} วัน`, fresh: "เดือนนี้ยังไม่มีร้านใหม่", visit: `ร้านที่ซื้ออยู่ เซลเข้าเยี่ยมครบทุกร้านใน ${VISIT_DAYS} วัน` }[tab];
  }

  function pie(list, hole, sel) {
    list = list.filter((x) => value(x) > 0);
    const top = list.length > TOP + 1 ? list.slice(0, TOP) : list.slice(0, TOP + 1), rest = list.slice(top.length);
    const items = top.map((x, i) => ({ name: x.name, v: value(x), key: x.key, on: x === sel, c: COLORS[i] || "#8d5a2b" }));
    if (rest.length) items.push({ name: `อื่นๆ ${int(rest.length)} ร้าน`, v: rest.reduce((t, x) => t + value(x), 0), c: REST });
    const total = items.reduce((t, x) => t + x.v, 0), C = 100, RAD = 97;
    const pt = (r, a) => `${(C + r * Math.sin(a)).toFixed(2)} ${(C - r * Math.cos(a)).toFixed(2)}`;
    let a = 0;
    const slices = items.map((x) => {
      const share = x.v / total, e = a + share * 2 * Math.PI, big = share > 0.5 ? 1 : 0, mid = pt(hole ? (RAD + hole) / 2 : 66, (a + e) / 2).split(" ");
      const shape = items.length === 1 ? (hole ? `<circle cx="${C}" cy="${C}" r="${(RAD + hole) / 2}" fill="none" stroke="${x.c}" stroke-width="${RAD - hole}"/>` : `<circle cx="${C}" cy="${C}" r="${RAD}" fill="${x.c}"/>`)
        : `<path fill="${x.c}" stroke="#fff" stroke-width="2" d="` + (hole ? `M${pt(RAD, a)}A${RAD} ${RAD} 0 ${big} 1 ${pt(RAD, e)}L${pt(hole, e)}A${hole} ${hole} 0 ${big} 0 ${pt(hole, a)}Z` : `M${C} ${C}L${pt(RAD, a)}A${RAD} ${RAD} 0 ${big} 1 ${pt(RAD, e)}Z`) + '"/>';
      a = e;
      const dark = x.c === "#f2a600" || x.c === REST || x.c === "#ee7fac" || x.c === "#00b894";
      return `<g ${x.key ? `data-k="${esc(x.key)}"` : 'data-all="list"'} data-tip="${esc(`${x.name}\n${int(x.v)} ${BAR_UNIT[tab]} · ${(share * 100).toFixed(1)}%`)}">${shape}${share >= 0.06 ? `<text x="${mid[0]}" y="${+mid[1] + 4}" text-anchor="middle" fill="${dark ? "#0b0b0b" : "#fff"}">${Math.round(share * 100)}%</text>` : ""}</g>`;
    }).join("");
    return `<div class="pa-pie"><svg viewBox="0 0 200 200" role="img" aria-label="${esc(items.map((x) => `${x.name} ${Math.round(x.v / total * 100)}%`).join(", "))}">${slices}</svg>
      <div class="pa-lg">${items.map((x) => `<button type="button" class="${x.on ? "on" : ""}" ${x.key ? `data-k="${esc(x.key)}"` : 'data-all="list"'} title="${esc(x.name)}"><i style="background:${x.c}"></i><span>${esc(x.name)}</span><b>${int(x.v)}</b></button>`).join("")}</div></div>`;
  }

  // ---------- ยอดรายเดือน 6 เดือน ----------
  const short = (v) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1e3)}K` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : int(v));
  function trend(mon, unit) {
    const box = $("paChart"); if (!box) return;
    const W = Math.max(240, box.clientWidth), H = box.clientHeight, st = W / 6, yB = H - 21, yT = 20, max = Math.max(...mon, 1);
    const X = (i) => st * (i + 0.5), Y = (v) => yB - Math.max(0, v) / max * (yB - yT), [y, m] = parts(R.month);
    const label = mon.map((_, i) => { const d = new Date(Date.UTC(y, m - 6 + i, 1)); return MONTHS[d.getUTCMonth()] + (i === 5 && R.cut < 31 && st > 62 ? ` (1–${R.cut})` : ""); });
    const beforeData = mon.map((_, i) => ymd(y, m - 5 + i + 1, 0) < R.first_date); // เดือนก่อนเริ่มมีข้อมูล ≠ ขายได้ 0
    let s = `<path d="M0 ${yB + 0.5}H${W}" stroke="#cbd2db"/>`;
    if (type.r === "line") s += `<polyline fill="none" stroke="#2563EB" stroke-width="2" stroke-linejoin="round" points="${mon.map((v, i) => (beforeData[i] ? "" : `${X(i)},${Y(v)}`)).filter(Boolean).join(" ")}"/>`;
    mon.forEach((v, i) => {
      const h = yB - Y(v), r = Math.min(4, h);
      if (!beforeData[i]) {
        if (type.r === "line") s += `<circle cx="${X(i)}" cy="${Y(v)}" r="4" fill="#2563EB" stroke="#fff" stroke-width="2"/>`;
        else if (h > 0) s += `<path d="M${X(i) - 14} ${yB}v${-(h - r)}q0 ${-r} ${r} ${-r}h${28 - 2 * r}q${r} 0 ${r} ${r}v${h - r}Z" fill="${i === 5 ? "#2563EB" : "#B9CCF3"}"/>`;
      }
      s += `<text class="v" x="${X(i)}" y="${Y(beforeData[i] ? 0 : v) - (type.r === "line" ? 9 : 5)}" text-anchor="middle">${beforeData[i] ? "–" : short(v)}</text><text x="${X(i)}" y="${H - 5}" text-anchor="middle">${label[i]}</text>
        <rect x="${st * i}" y="0" width="${st}" height="${H}" fill="transparent" data-tip="${esc(`${label[i]}\n${beforeData[i] ? "ยังไม่มีข้อมูล" : `${int(v)} ${unit}`}`)}"/>`;
    });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label.map((l, i) => `${l} ${int(mon[i])} ${unit}`).join(", "))}">${s}</svg>`;
  }

  // ---------- รายละเอียดร้านที่เลือก ----------
  const line = (main, sub, right) => `<div class="pa-sh"><span title="${esc(main + (sub ? " " + sub : ""))}">${esc(main)}${sub ? `<small>${esc(sub)}</small>` : ""}</span><span>${esc(right)}</span></div>`;
  // [คีย์, ชื่อแท็บ, รายการ, วาดแถว, ข้อความเมื่อว่าง, หัวคอลัมน์ในไฟล์ Excel, ค่าในไฟล์ Excel]
  function sidesOf(x) {
    const buy = ["buy", "สินค้าที่ซื้อ", x.buy, (s) => line(s.item, "", int(s.cur)), "เดือนนี้ยังไม่ซื้อ", ["สินค้า", "รหัสสินค้า", "จำนวน", "หน่วย", "ยอดเดือนนี้"], (s) => [s.item, s.code, s.qty, s.u, money(s.cur)]];
    const lost = ["lost", "เลิกซื้อ", x.lost, (s) => line(s.item, `ซื้อล่าสุด ${day(s.last)}`, `เดือนละ ${int(s.avg)}`), "ไม่มีสินค้าที่เลิกซื้อ", ["สินค้า", "รหัสสินค้า", "ซื้อล่าสุด", "เคยซื้อเฉลี่ยต่อเดือน"], (s) => [s.item, s.code, s.last, money(s.avg)]];
    const visit = ["visit", "เข้าเยี่ยม", x.visits, (s) => line(day(s.d), [s.who, s.text].filter(Boolean).join(" · "), s.st), "ไม่มีรายงานเข้าร้านใน 6 เดือน", ["วันที่", "เซล", "ผลการเยี่ยม", "รายละเอียด"], (s) => [s.d, s.who, s.st, s.text]];
    const claim = ["claim", "เคลม", x.claims, (s) => line(s.item, s.why, `${day(s.d)} · ${s.st}`), "ไม่มีเคลมใน 6 เดือน", ["วันที่", "สินค้า", "สาเหตุ", "สถานะ"], (s) => [s.d, s.item, s.why, s.st]];
    // แท็บแรก = เรื่องที่ควรดูก่อนของช่องนั้น ถ้าไม่มีรายการเริ่มที่สินค้าที่ซื้อ
    return x.stopped ? [lost, visit, claim] : tab === "visit" && x.visits.length ? [visit, buy, lost, claim] : tab === "down" && x.lost.length ? [lost, buy, visit, claim] : [buy, lost, visit, claim];
  }
  function summary(x) {
    const seen = x.seen ? `เข้าเยี่ยม ${day(x.seen)}` : "ไม่เคยเข้าเยี่ยม";
    if (x.stopped) return `หยุดซื้อมา ${int(daysBetween(x.last, R.to))} วัน · ${seen}`;
    if (x.fresh) return `ซื้อครั้งแรก ${day(x.first)} · ${seen}`;
    const cmp = !canCompare() ? `ยอด ${int(x.cur)} บาท` : x.pct === null ? "เดือนก่อนไม่มียอด" : `${x.diff >= 0 ? "เพิ่มขึ้น" : "ลดลง"} ${int(Math.abs(x.diff))} บาท`;
    return `${cmp} · ซื้อ ${day(x.last)} · ${seen}`;
  }
  function drawDetail() {
    const x = selected(), box = $("paDetail");
    if (!x) { box.innerHTML = '<div class="pa-none">เลือกร้านเพื่อดูรายละเอียด</div>'; return; }
    const sides = sidesOf(x), i = Math.min(side, sides.length - 1), [, , list, row, none] = sides[i], n = stacked() ? 5 : 3 + Math.max(0, extra() - (innerHeight >= 760 ? 3 : 0)); // จอสูงกราฟสูงขึ้น 3 แถว
    box.innerHTML = `<div class="t"><h2 title="${esc(x.name)}">${esc(x.name)}</h2>${typeBtn("r", type.r)}</div>
      <p class="who">${esc(x.v)} · ${esc(people[x.n] || "ไม่ระบุเซล")} · รหัส ${esc(x.key)}</p><p>${esc(summary(x))}</p>
      <div class="pa-ch" id="paChart"></div>
      <div class="pa-sw">${sides.map((s, j) => `<button type="button" data-side="${j}" aria-pressed="${j === i}">${s[1]} ${int(s[2].length)}</button>`).join("")}</div>
      ${list.slice(0, n).map(row).join("") || `<div class="pa-none">${none}</div>`}
      ${list.length > n ? `<button type="button" class="pa-more" data-all="side">ดูทั้งหมด ${int(list.length)} รายการ</button>` : ""}`;
    trend(x.mon, "บาท");
  }

  // ---------- ดูทั้งหมด + ดาวน์โหลด ----------
  function openAll(what) {
    const x = selected(), t = TABS.find((y) => y[0] === tab), list = lists[tab];
    if (what === "list" && listType() === "prov") {
      const l = provinces();
      $("paDlgT").textContent = `${title(t, "prov")} ${int(l.length)} จังหวัด`;
      $("paDlgB").className = "b"; $("paDlgB").innerHTML = l.map((y) => provRow(y, l[0].sum)).join("");
      csvRows = () => [`${t[1]}_ตามจังหวัด`, ["จังหวัด", "จำนวนร้าน", BAR_UNIT[tab]], l.map((y) => [y.v, y.count, money(y.sum)])];
    } else if (what === "list") {
      $("paDlgT").textContent = `${t[3]} ${int(list.length)} ร้าน`;
      $("paDlgB").className = "b"; $("paDlgB").innerHTML = table(list, x);
      csvRows = () => [t[3], ["ร้าน", "รหัสร้าน", "จังหวัด", "เซล", "ยอดเดือนนี้", "ยอดเดือนก่อน (ช่วงเดียวกัน)", "เปลี่ยนแปลง (%)", "เฉลี่ยต่อเดือน", "ซื้อครั้งแรก", "ซื้อล่าสุด", "เข้าเยี่ยมล่าสุด"],
        list.map((y) => [y.name, y.key, y.v, people[y.n] || "", money(y.cur), money(y.prev), y.pct === null || !canCompare() ? "" : Number(y.pct.toFixed(1)), money(y.avg), y.first || "", y.last, y.seen])];
    } else {
      const s = sidesOf(x), [, name, l, row, , head, cols] = s[Math.min(side, s.length - 1)];
      $("paDlgT").textContent = `${name} · ${x.name}`;
      $("paDlgB").className = "b sh"; $("paDlgB").innerHTML = l.map(row).join("");
      csvRows = () => [`${name}_${x.name}`, head, l.map(cols)];
    }
    $("paDlg").showModal(); $("paDlg").scrollTop = 0;
  }
  const money = (v) => Number(v.toFixed(2));
  // กันสูตรในไฟล์ Excel จากข้อความที่ผู้ใช้พิมพ์เอง
  const safeCell = (v) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);

  // ======================================================
  // ตัวกรอง / เลือกเดือน
  // ======================================================
  function closePop() {
    openPop = null; $("paPop").hidden = true;
    document.querySelectorAll(".pa-f").forEach((b) => b.setAttribute("aria-expanded", "false"));
  }
  function showPop(k) {
    openPop = k;
    const btn = document.querySelector(`.pa-f[data-f="${k}"]`), box = $("paPop");
    if (k === "m") { popYear = parts(R.month)[0]; drawMonths(); } else { draft = new Set(pick[k]); drawOptions(k); }
    box.setAttribute("aria-label", k === "m" ? "เลือกเดือน" : "ตัวกรอง" + FILTER_NAME[k]);
    box.hidden = false;
    box.style.left = Math.max(0, Math.min(btn.offsetLeft, box.offsetParent.clientWidth - box.offsetWidth)) + "px";
    box.style.top = btn.offsetTop + btn.offsetHeight + 6 + "px";
    document.querySelectorAll(".pa-f").forEach((b) => b.setAttribute("aria-expanded", String(b === btn)));
  }
  function drawMonths() {
    const fy = parts(R.first_date)[0], ly = parts(R.last_date)[0]; let years = "";
    for (let y = Math.max(fy, ly - 7); y <= ly; y++) years += `<button type="button" data-y="${y}" class="${y === popYear ? "on" : ""}">${y + 543}</button>`;
    $("paPop").innerHTML = `<div class="yr">${years}</div><div class="mo">${MONTHS.map((t, i) => {
      const a = ymd(popYear, i + 1, 1), b = ymd(popYear, i + 2, 0);
      return `<button type="button" data-to="${b}" class="${a === R.month ? "on" : ""}" ${b < R.first_date || a > R.last_date ? "disabled" : ""}>${t}</button>`;
    }).join("")}</div>`;
  }
  function drawOptions(k) {
    const m = new Map();
    sold.forEach((x) => m.set(x[k], (m.get(x[k]) || 0) + x.a));
    pick[k].forEach((v) => { if (!m.has(v)) m.set(v, 0); });
    const list = [...m].sort((a, b) => b[1] - a[1]);
    $("paPop").innerHTML = `<div class="ls">${list.map(([v]) => `<label><input type="checkbox" value="${esc(v)}"${draft.has(v) ? " checked" : ""} /><span>${esc(k === "n" ? people[v] || v : v)}</span></label>`).join("")}</div>
      <div class="ac"><button type="button" data-act="clear">ล้าง</button><button type="button" class="go" data-act="ok">ดูผล</button></div>`;
  }

  // ---------- แบบกราฟ ----------
  function closeMenu() {
    document.querySelectorAll(".pa-menu").forEach((m) => m.remove());
    document.querySelectorAll(".pa-ty").forEach((b) => b.setAttribute("aria-expanded", "false"));
  }
  function openMenu(b) {
    const s = b.dataset.typeOf, now = s === "l" ? listType() : type.r, opts = s === "l" ? TABS.find((x) => x[0] === tab)[4] : ["col", "line"];
    b.setAttribute("aria-expanded", "true");
    b.closest(".pa-card").insertAdjacentHTML("beforeend", `<div class="pa-menu" role="menu">${opts.map((t) => `<button type="button" role="menuitemradio" aria-checked="${t === now}" data-type="${t}" data-of="${s}">${svgIcon(t)}${TYPE_NAME[t]}</button>`).join("")}</div>`);
  }
  function setType(s, t) {
    type[s] = t;
    try { localStorage.setItem(TYPE_KEY, JSON.stringify(type)); } catch (e) { /* จำไม่ได้ก็ยังเปลี่ยนได้ */ }
    if (s === "l") drawList(); else drawDetail();
    document.querySelector(`.pa-ty[data-type-of="${s}"]`)?.focus();
  }
  function readTypes() {
    try {
      const x = JSON.parse(localStorage.getItem(TYPE_KEY)) || {};
      if (["table", "bar", "donut", "pie", "prov"].includes(x.l)) type.l = x.l;
      if (["col", "line"].includes(x.r)) type.r = x.r;
    } catch (e) { /* อ่านไม่ได้ = ใช้แบบเริ่มต้น */ }
  }

  function choose(key) {
    selKey = key; side = 0;
    if ($("paDlg").open) $("paDlg").close();
    drawList(); drawDetail();
    if (stacked()) $("paDetail").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  // แตะจังหวัดในกราฟ → กรองจังหวัดนั้น แล้วแสดงรายชื่อร้าน
  function onlyProvince(v) {
    if ($("paDlg").open) $("paDlg").close();
    pick.v = new Set([v]); type.l = "table"; selKey = null; side = 0;
    compute(); drawFilters(); draw();
  }
  function tip(e) {
    const t = e.target.closest && e.target.closest("[data-tip]"), box = $("paTip");
    if (!t) { box.hidden = true; return; }
    box.textContent = t.dataset.tip; box.hidden = false;
    const w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = Math.max(8, Math.min(e.clientX - w / 2, innerWidth - w - 8)) + "px";
    box.style.top = (e.clientY - h - 14 < 8 ? e.clientY + 18 : e.clientY - h - 14) + "px";
  }

  function bind() {
    document.addEventListener("click", (e) => {
      $("paTip").hidden = true;
      const at = (sel) => e.target.closest(sel);
      const ty = at(".pa-ty"), pickType = at("[data-type]"), wasOpen = ty && ty.getAttribute("aria-expanded") === "true";
      closeMenu();
      if (pickType) return setType(pickType.dataset.of, pickType.dataset.type);
      if (ty) { closePop(); if (!wasOpen) openMenu(ty); return; }
      const f = at(".pa-f");
      if (f) { const k = f.dataset.f; return openPop === k ? closePop() : showPop(k); }
      if (at("#paPop")) {
        const b = at("button"); if (!b) return;
        if (b.dataset.y) { popYear = Number(b.dataset.y); return drawMonths(); }
        if (b.dataset.to) { closePop(); return load(b.dataset.to); }
        pick[openPop] = b.dataset.act === "ok" ? draft : new Set();
        closePop(); compute(); dropLostPick(); drawFilters(); return draw();
      }
      if (openPop) closePop();
      const t = at("[data-tab]");
      if (t) { tab = t.dataset.tab; side = 0; dropLostPick(); draw(); return document.querySelector(`[data-tab="${tab}"]`).focus(); }
      const s = at("[data-side]"); if (s) { side = Number(s.dataset.side); return drawDetail(); }
      const all = at("[data-all]"); if (all) return openAll(all.dataset.all);
      const pv = at("[data-prov]"); if (pv) return onlyProvince(pv.dataset.prov);
      const row = at("[data-k]"); if (row) choose(row.dataset.k);
    });
    $("paPop").addEventListener("change", (e) => { if (e.target.checked) draft.add(e.target.value); else draft.delete(e.target.value); });
    let qt, rz;
    $("paQ").addEventListener("input", (e) => { clearTimeout(qt); qt = setTimeout(() => { query = e.target.value; selKey = null; compute(); draw(); }, 200); });
    $("paDlgX").addEventListener("click", () => $("paDlg").close());
    $("paDlg").addEventListener("click", (e) => { if (e.target === $("paDlg")) $("paDlg").close(); });
    $("paCsv").addEventListener("click", () => { const [name, head, rows] = csvRows(); MK.csv(`${name}_${R.month.slice(0, 7)}`.replace(/[\\/:*?"<>|]/g, "-"), head, rows.map((r) => r.map(safeCell))); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closePop(); closeMenu(); } });
    document.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") tip(e); });
    $("mkPage").addEventListener("scroll", () => { $("paTip").hidden = true; });
    window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (loading) drawSkeleton(); else if (R && R.first_date && !$("paTwo").hidden) { drawList(); drawDetail(); } }, 150); });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    readTypes(); bind(); skeleton();
    await MK.shell("store");
    load();
  });
})();
