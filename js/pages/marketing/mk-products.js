// ============================================================
// mk-products.js — วิเคราะห์สินค้า (24 ธ.ค. 69 · แบบใหม่)
// ────────────────────────────────────────────────────────────
// ข้อมูลทั้งหมดมาจากฟังก์ชัน product_analysis (sql/migrations/027) ครั้งเดียวต่อเดือนที่เลือก แล้วกรอง/นับในหน้านี้
// 6 เรื่อง (TABS): ขายดี · ขายเพิ่มขึ้น · ขายลดลง · ไม่มีใครซื้อ · ร้านสนใจ · ถูกเคลม
//   เทียบเดือนก่อน = ถึงวันที่เดียวกัน · เปลี่ยน 10% ขึ้นไปจึงนับว่าเพิ่ม/ลด (CHANGE)
//   ไม่มีใครซื้อ = เคยขายใน 6 เดือน แต่ไม่มีรายการเกิน 30 วัน (QUIET_DAYS)
//   ร้านที่หายไป = ซื้ออย่างน้อย 2 ใน 3 เดือนก่อน แต่เดือนนี้ยังไม่ซื้อ
//   ร้านสนใจ / ถูกเคลม ใช้ชื่อสินค้าจากรายงานและใบเคลม ซึ่งไม่ตรงกับชื่อใน Express → ดู matchSold()
// ?product=<รหัสสินค้า> → เปิดสินค้านั้นให้เลย (ลิงก์จากหน้าภาพรวมการขาย)
// ============================================================
(function () {
  "use strict";
  const { $, esc, int, normName } = MK;
  const CHANGE = 10, QUIET_DAYS = 30;

  // [ชื่อหมวด, รูปแบบชื่อสินค้า] · ชื่อหมวดชุดเดียวกับหน้า "ยอดขายรวม" (salesDashboard.js) + ชื่อที่ใช้ในรายงาน/ใบเคลม
  const GROUPS = [
    ["ถุงเพาะชำ", /^ถุงเพาะ/], ["ถุงขยะ", /^ถุงขยะ/], ["ถุงอเนกประสงค์", /^ถุงอเนก/], ["ถุงห่อฝรั่ง", /^ถุงห่อ/],
    ["ถาดเพาะชำ", /^ถาดเพาะ/], ["ตาข่ายแข็ง", /^ตาข่ายแข็ง/], ["ตาข่าย", /^(ตาข่าย|สแลน)/],
    ["ดำเงิน", /^(ดำเงิน|พลาสติกคลุมดิน)/], ["ผ้าปูพื้น", /^ผ้าปู/], ["กรีนเฮ้าส์", /^(กรีนเฮ|พลาสติกโรงเรือน)/],
    ["พีอี", /^(พีอี|พลาสติก ?PE|พลาสติกปูบ่อ)/i], ["ท่อ", /^ท่อ/], ["เทปน้ำพุ่ง", /^เทปน้ำพุ่ง/], ["เทปน้ำหยด", /^เทปน้ำหยด/], ["สายยาง PVC", /^สายยาง/], ["บัวรดน้ำ", /^บัวรด/],
  ];
  const groupOf = (...names) => { for (const n of names) { const g = GROUPS.find((x) => x[1].test(n || "")); if (g) return g[0]; } return "อื่นๆ"; };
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

  // [คีย์, ชื่อ, คำอธิบาย, หัวรายการ, แบบกราฟที่เลือกได้ของรายการ, หัวตารางต่อจากชื่อสินค้า]
  // เพิ่มขึ้น/ลดลง ไม่มีวงกลม เพราะส่วนต่างไม่ใช่สัดส่วนของยอดรวม
  const TABS = [
    ["best", "ขายดี", "ยอดสูงสุดของเดือนนี้", "สินค้าขายดี", ["table", "bar", "donut", "pie"], ["ยอดขาย (บาท)", "เทียบเดือนก่อน", "ร้านที่ซื้อ"]],
    ["up", "ขายเพิ่มขึ้น", `ยอดเพิ่ม ${CHANGE}% ขึ้นไป`, "สินค้าที่ขายเพิ่มขึ้น", ["table", "bar"], ["ยอดขาย (บาท)", "เทียบเดือนก่อน", "ร้านที่ซื้อ"]],
    ["down", "ขายลดลง", `ยอดลด ${CHANGE}% ขึ้นไป`, "สินค้าที่ขายลดลง", ["table", "bar"], ["ยอดขาย (บาท)", "เทียบเดือนก่อน", "ร้านที่ซื้อ"]],
    ["stop", "ไม่มีใครซื้อ", `เงียบเกิน ${QUIET_DAYS} วัน`, "สินค้าที่ไม่มีใครซื้อ", ["table", "bar", "donut", "pie"], ["เคยขาย/เดือน", "ขายล่าสุด", "ร้านที่เคยซื้อ"]],
    ["want", "ร้านสนใจ", "จากรายงานเข้าร้าน", "สินค้าที่ร้านสนใจ", ["table", "bar", "donut", "pie"], ["ร้านที่สนใจ", "ซื้อแล้ว", "ยังไม่ซื้อ"]],
    ["claim", "ถูกเคลม", "จากใบแจ้งเคลม", "สินค้าที่ถูกเคลม", ["table", "bar", "donut", "pie"], ["เคลม (ครั้ง)", "เดือนก่อน", "ร้าน"]],
  ];
  const BAR_UNIT = { best: "บาท", up: "บาทที่เพิ่ม", down: "บาทที่ลด", stop: "บาท/เดือน", want: "ร้าน", claim: "ครั้ง" };
  const TYPE_NAME = { table: "ตาราง", bar: "แท่ง", donut: "โดนัท", pie: "พาย", col: "แท่ง", line: "เส้น" };
  const TYPE_ICON = {
    table: '<path d="M2.5 4h13M2.5 9h13M2.5 14h13"/>', bar: '<path d="M3 2.5v13M3 5h11M3 9h7.5M3 13h4.5"/>',
    donut: '<circle cx="9" cy="9" r="6.5"/><circle cx="9" cy="9" r="2.6"/>', pie: '<path d="M9 2.5a6.5 6.5 0 1 0 6.5 6.5H9z"/><path d="M11.8 2.2a6.5 6.5 0 0 1 4 4h-4z"/>',
    col: '<path d="M3.5 15V8M9 15V3M14.5 15V6"/>', line: '<path d="M2.5 13 7 7l4 3 4.5-6"/>',
  };
  const TYPE_KEY = "ea-product-chart-types"; // จำแบบกราฟไว้ในเครื่อง {l: รายการ, r: รายเดือน}
  const svgIcon = (t) => `<svg class="i" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${TYPE_ICON[t]}</svg>`;
  const DOWN = '<svg class="i" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>';
  const CLAIM_STATUS = {
    checking: "กำลังตรวจ", in_progress: "กำลังตรวจ", draft: "กำลังตรวจ", waiting_ceo: "รอผู้บริหาร",
    approved: "อนุมัติแล้ว", exec_approved: "อนุมัติแล้ว", rejected: "ปฏิเสธ", exec_rejected: "ปฏิเสธ",
  };
  const FILTER_NAME = { n: "เซล", g: "หมวด", v: "จังหวัด" };

  let R = null, reqNo = 0;
  let sold = [], wants = [], claims = [];       // รายการทั้งหมด (ยังไม่กรอง) ทุกแถวมี n = เซล · g = หมวด · v = จังหวัด
  let people = {};                              // รหัสเซล → ชื่อ
  let lists = {}, products = new Map();         // ผลหลังกรอง: เรื่อง → รายการ · คีย์สินค้า → สินค้า
  const pick = { n: new Set(), g: new Set(), v: new Set() };
  let tab = "best", selKey = null, side = 0, query = "";
  let type = { l: "table", r: "col" };
  let openPop = null, draft = null, popYear = null;
  let csvRows = null, loading = false;
  let wantCode = new URLSearchParams(location.search).get("product");

  // ======================================================
  // โหลด + แปลงข้อมูล
  // ======================================================
  async function load(to) {
    const my = ++reqNo, btn = document.querySelector('.pa-f[data-f="m"]');
    if (R) eaBusy.on(btn, "กำลังโหลด...");
    skeleton();
    try {
      const { data, error } = await supabaseClient.rpc("product_analysis", { p_to: to || null });
      if (my !== reqNo) return;
      if (error) throw error;
      R = data;
      if (R.first_date) read();
      eaBusy.off(btn);
      render();
    } catch (e) {
      if (my !== reqNo) return;
      eaBusy.off(btn);
      console.error("product_analysis:", e);
      const noSql = e.code === "PGRST202" || e.code === "42883";
      message(noSql ? "หน้านี้ยังเปิดใช้ไม่ได้" : e.code === "42501" ? "บัญชีนี้ไม่มีสิทธิ์ดูหน้านี้" : "โหลดข้อมูลไม่สำเร็จ",
        noSql ? "ให้ผู้ดูแลระบบรัน sql/migrations/027_product_analysis.sql ใน Supabase" : e.code === "42501" ? "ดูได้เฉพาะ Admin, Manager, ผู้บริหาร และการตลาด" : "ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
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
    const byName = Object.entries(people).map(([code, name]) => [normName(name), code]).filter((x) => x[0].length >= 3);
    // เซลในรายงาน/ใบเคลม → รหัสเดียวกับยอดขาย: รหัส Express ที่ผูกไว้ → ชื่อตรงกัน → ไม่พบก็ใช้ชื่อของเขาเอง
    const seller = (code, name, id) => {
      if (code) { if (!(code in people)) people[code] = name || code; return code; }
      const k = normName(name), hit = k.length >= 3 && byName.find((x) => x[0].startsWith(k) || k.startsWith(x[0]));
      if (hit) return hit[1];
      const key = "u:" + (id || name || "");
      people[key] = name || "ไม่ระบุเซล";
      return key;
    };
    const shops = {};
    Object.entries(R.shops).forEach(([k, [name, prov]]) => { const v = provinceOf(name, prov); shops[k] = { v, shop: shopName(name || k, v) }; });
    const items = R.products.map(([name, code, u]) => ({ p: name + "|" + u, name, code, u, g: groupOf(name) }));
    sold = R.rows.map(([m, s, i, n, a, ac, q, last]) => ({ m, s, ...shops[s], ...items[i], n, a: Number(a), ac: Number(ac), q: Number(q), last }));
    wants = R.interest.map(([d, s, name, prov, item, cat, code, who, id]) => {
      const sh = shops[s] || { v: provinceOf(name, prov), shop: shopName(name, provinceOf(name, prov)) };
      return { d, s, ...sh, name: item, g: groupOf(item, cat), n: seller(code, who, id) };
    });
    const [ty, tm] = parts(R.to);
    claims = R.claims.map(([d, item, shop, prov, types, status, code, who, id]) => {
      const [y, m, day] = parts(d), v = provinceOf(shop, prov), name = item.replace(/\s+/g, " ").trim();
      return { d, day, m: 5 - ((ty - y) * 12 + tm - m), name, shop: shopName(shop, v), v, s: shop, g: groupOf(name), n: seller(code, who, id),
        types: Array.isArray(types) ? types : types ? [types] : [], status: CLAIM_STATUS[status] || "รอตรวจ" };
    });
  }

  // ======================================================
  // คำนวณตามตัวกรอง
  // ======================================================
  const pass = (x) => ["n", "g", "v"].every((k) => !pick[k].size || pick[k].has(x[k]));
  const byKey = (list, key) => { const m = new Map(); list.forEach((x) => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; };
  const sum = (list, k) => list.reduce((t, x) => t + x[k], 0);
  const monthly = (list, f) => [0, 1, 2, 3, 4, 5].map((m) => f(list.filter((x) => x.m === m)));
  const canCompare = () => R.days[1] > 0;

  function compute() {
    const q = query.trim().toLowerCase(), nq = normName(q);
    const found = (x) => !q || x.name.toLowerCase().includes(q) || (nq && normName(x.name).includes(nq)) || (x.code || "").toLowerCase().includes(q);
    const mine = sold.filter(pass);
    products = new Map();
    byKey(mine, (x) => x.p).forEach((rows, key) => {
      const cur = sum(rows.filter((x) => x.m === 5), "a"), prev = sum(rows.filter((x) => x.m === 4), "ac");
      const last = rows.reduce((t, x) => (x.last > t ? x.last : t), "");
      const shops = [...byKey(rows, (x) => x.s)].map(([s, rs]) => {
        const past = [2, 3, 4].map((m) => sum(rs.filter((x) => x.m === m), "a"));
        return { s, shop: rs[0].shop, v: rs[0].v, n: rs[rs.length - 1].n, now: rs.some((x) => x.m === 5), cur: sum(rs.filter((x) => x.m === 5), "a"), times: past.filter((a) => a > 0).length, avg: past.reduce((a, b) => a + b, 0) / 3 };
      });
      const active = Math.max(1, 5 - Math.min(...rows.map((x) => x.m)));
      products.set(key, {
        kind: "sold", key, name: rows[0].name, code: rows[0].code, u: rows[0].u, cur, prev, diff: cur - prev, last,
        pct: prev > 0 ? (cur - prev) / prev * 100 : null, mon: monthly(rows, (r) => sum(r, "a")), avg: sum(rows.filter((x) => x.m < 5), "a") / active,
        qty: sum(rows.filter((x) => x.m === 5), "q"), shops: shops.length,
        buy: shops.filter((x) => x.now).sort((a, b) => b.cur - a.cur), lost: shops.filter((x) => !x.now && x.times >= 2).sort((a, b) => b.avg - a.avg),
      });
    });
    const all = [...products.values()].filter(found);
    const quiet = (x) => daysBetween(x.last, R.to) > QUIET_DAYS;
    const cmp = canCompare();
    lists = {
      best: all.filter((x) => x.cur > 0).sort((a, b) => b.cur - a.cur),
      up: cmp ? all.filter((x) => x.diff > 0 && (x.pct === null || x.pct >= CHANGE)).sort((a, b) => b.diff - a.diff) : [],
      down: cmp ? all.filter((x) => x.prev > 0 && x.pct <= -CHANGE && !quiet(x)).sort((a, b) => a.diff - b.diff) : [],
      stop: all.filter((x) => quiet(x) && x.avg > 0).sort((a, b) => b.avg - a.avg),
      want: wantList(mine).filter(found),
      claim: claimList().filter(found),
    };
  }

  // สินค้าในรายงาน → สินค้าใน Express: ชื่อตรงกันก่อน ถ้าไม่ตรงใช้ทั้งหมวด · ไม่รู้หมวด = จับคู่ไม่ได้
  function matchSold(name, g, mine) {
    const k = normName(name);
    const hit = k.length >= 4 ? mine.filter((x) => { const n = normName(x.name); return n.includes(k) || (n.length >= 6 && k.includes(n)); }) : [];
    if (hit.length) return { how: "name", rows: hit };
    return g === "อื่นๆ" ? null : { how: "group", rows: mine.filter((x) => x.g === g) };
  }
  function wantList(mine) {
    return [...byKey(wants.filter(pass), (x) => x.name)].map(([name, rows]) => {
      const m = matchSold(name, rows[0].g, mine), bought = new Set(m ? m.rows.filter((x) => x.m === 5).map((x) => x.s) : []);
      const shops = [...byKey(rows, (x) => x.s)].map(([s, rs]) => { const x = rs.reduce((a, b) => (b.d > a.d ? b : a)); return { ...x, bought: bought.has(s) }; }).sort((a, b) => (a.d < b.d ? 1 : -1));
      return { kind: "want", key: "w:" + name, name, g: rows[0].g, how: m && m.how, shops, yes: shops.filter((x) => x.bought), no: shops.filter((x) => !x.bought), mon: monthly(m ? m.rows : [], (r) => sum(r, "a")) };
    }).sort((a, b) => b.shops.length - a.shops.length || b.no.length - a.no.length);
  }
  function claimList() {
    return [...byKey(claims.filter(pass), (x) => x.name)].map(([name, rows]) => {
      const now = rows.filter((x) => x.m === 5);
      const why = [...byKey(now.flatMap((x) => x.types.map((t) => ({ t }))), (x) => x.t)].map(([t, l]) => [t, l.length]).sort((a, b) => b[1] - a[1]);
      return { kind: "claim", key: "c:" + name, name, now: now.length, prev: rows.filter((x) => x.m === 4 && x.day <= R.cut).length, why, mon: monthly(rows, (r) => r.length),
        shops: [...byKey(now, (x) => x.s)].map(([, l]) => ({ ...l[0], times: l.length })) };
    }).filter((x) => x.now).sort((a, b) => b.now - a.now || b.shops.length - a.shops.length);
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
  function drawSkeleton() {
    const t = TABS.find((x) => x[0] === tab), lt = listType(), n = rowsFit(), wide = [62, 48, 70, 55, 44, 66, 52, 58];
    const rows = (count, row) => Array.from({ length: count }, (_, i) => row(wide[i % 8], i)).join("");
    let body;
    if (lt === "table") body = `<table class="pa-t"><colgroup><col><col style="width:106px"><col class="opt" style="width:106px"><col style="width:80px"></colgroup>
      <thead><tr><th>สินค้า</th>${t[5].map((h, i) => `<th class="n${i === 1 ? " opt" : ""}">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows(n, (w) => `<tr><td>${bone(w + "%")}</td><td class="n">${bone("54px")}</td><td class="n opt">${bone("44px")}</td><td class="n">${bone("24px")}</td></tr>`)}</tbody></table>`;
    else if (lt === "bar") body = rows(n + 1, (w, i) => `<div class="pa-hb"><span>${bone(w + "%")}</span><i>${bone(Math.max(12, 92 - i * 12) + "%", 18)}</i><b>${bone("50px")}</b></div>`);
    else body = `<div class="pa-pie"><i class="sk ring${lt === "donut" ? " hole" : ""}"></i><div class="pa-lg">${rows(7, (w) => `<div><i class="sk"></i><span>${bone(w + "%")}</span><b>${bone("46px")}</b></div>`)}</div></div>`;
    $("paList").innerHTML = `<div class="pa-hd"><h2>${t[3]}</h2>${bone("64px")}</div><div aria-hidden="true">${body}</div><div class="pa-more"></div>`;
    $("paDetail").innerHTML = `<div aria-hidden="true"><div class="t skh">${bone("58%", 16)}</div><p>${bone("78%")}</p>
      ${tab === "want" ? "" : `<div class="pa-ch skc">${[46, 62, 38, 70, 56, 84].map((h) => `<i class="sk" style="height:${h}%"></i>`).join("")}</div>`}
      <div class="pa-sw skh">${bone("92px", 16)}${bone("76px", 16)}</div>
      ${rows(3, (w) => `<div class="pa-sh"><span>${bone(w + "%")}</span><span>${bone("70px")}</span></div>`)}</div>`;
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
  // สินค้าที่เลือกไว้ไม่อยู่ในรายการแล้ว → กลับไปตัวแรก
  function dropLostPick() { if (!lists[tab].some((x) => x.key === selKey)) selKey = null; }
  function openByLink() {
    if (!wantCode) return;
    const x = [...products.values()].filter((p) => p.code === wantCode).sort((a, b) => b.cur - a.cur)[0];
    wantCode = null;
    if (x) { selKey = x.key; tab = ["best", "down", "stop"].find((t) => lists[t].includes(x)) || "best"; }
  }
  // นำเข้ายอดขายไม่ครบวัน → เตือนว่าเทียบเดือนอาจคลาดเคลื่อน
  function drawWarn() {
    const [now, prev] = R.days, [y, m] = parts(R.month), pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    const text = !prev ? `ยังไม่มียอดขายของ ${thMonth(py, pm)} ในระบบ จึงยังบอกไม่ได้ว่าสินค้าไหนขายเพิ่มขึ้นหรือลดลง`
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
  const selected = () => { const l = lists[tab]; return l.find((x) => x.key === selKey) || (products.get(selKey) && tab !== "want" && tab !== "claim" ? products.get(selKey) : null) || l[0]; };
  const value = (x) => (tab === "want" ? x.shops.length : tab === "claim" ? x.now : tab === "stop" ? x.avg : tab === "best" ? x.cur : Math.abs(x.diff));
  const change = (x) => (!canCompare() ? "–" : x.pct === null ? (x.mon.slice(0, 5).some((v) => v > 0) ? "เดือนก่อน 0" : "ใหม่") : Math.round(x.pct) === 0 ? "0%" : `<span class="${x.pct > 0 ? "up" : "dn"}">${x.pct > 0 ? "▲" : "▼"} ${int(Math.abs(x.pct))}%</span>`);
  function cells(x) {
    if (tab === "claim") return [x.now, x.prev, x.shops.length];
    if (tab === "want") return x.how ? [x.shops.length, x.yes.length, x.no.length] : [x.shops.length, "–", "–"];
    if (tab === "stop") return [int(x.avg), thDay(x.last), x.shops];
    return [int(x.cur), change(x), x.buy.length];
  }
  function table(list, sel) {
    const t = TABS.find((x) => x[0] === tab);
    return `<table class="pa-t"><colgroup><col><col style="width:106px"><col class="opt" style="width:106px"><col style="width:${tab === "stop" ? 104 : 80}px"></colgroup>
      <thead><tr><th>${tab === "claim" ? "สินค้า (ตามใบเคลม)" : tab === "want" ? "สินค้า (ตามรายงาน)" : "สินค้า"}</th>${t[5].map((h, i) => `<th class="n${i === 1 ? " opt" : ""}">${h}</th>`).join("")}</tr></thead>
      <tbody>${list.map((x) => `<tr data-k="${esc(x.key)}" class="${x === sel ? "on" : ""}"><td><button type="button" title="${esc(x.name + (x.code ? " / " + x.code : ""))}"${x === sel ? ' aria-current="true"' : ""}>${esc(x.name)}</button></td>${cells(x).map((c, i) => `<td class="n${i === 1 ? " opt" : ""}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  const typeBtn = (side, t) => `<button type="button" class="pa-ty" data-type-of="${side}" aria-haspopup="menu" aria-expanded="false" aria-label="แบบกราฟ: ${TYPE_NAME[t]}">${svgIcon(t)}${TYPE_NAME[t]}${DOWN}</button>`;
  const listType = () => { const ok = TABS.find((x) => x[0] === tab)[4]; return ok.includes(type.l) ? type.l : ok[0]; };

  function drawList() {
    const t = TABS.find((x) => x[0] === tab), list = lists[tab], lt = listType(), n = rowsFit(), sel = selected();
    const head = `<div class="pa-hd"><h2>${t[3]}${lt === "table" ? "" : ` (${BAR_UNIT[tab]})`}</h2>${typeBtn("l", lt)}</div>`;
    if (!list.length) { $("paList").innerHTML = head + `<div class="pa-none">${emptyText()}</div>`; return; }
    let body, more = list.length > n;
    if (lt === "table") body = table(list.slice(0, n), sel);
    else if (lt === "bar") {
      const max = Math.max(...list.map(value));
      body = list.slice(0, n + 1).map((x) => `<button type="button" class="pa-hb${x === sel ? " on" : ""}" data-k="${esc(x.key)}" data-tip="${esc(`${x.name}\n${int(value(x))} ${BAR_UNIT[tab]}`)}"><span>${esc(x.name)}</span><i><u style="width:${(value(x) / max * 100).toFixed(1)}%"></u></i><b>${int(value(x))}</b></button>`).join("");
      more = list.length > n + 1;
    } else body = pie(list, lt === "donut" ? 54 : 0, sel);
    $("paList").innerHTML = head + body + (more ? `<button type="button" class="pa-more" data-all="list">ดูทั้งหมด ${int(list.length)} รายการ</button>` : "");
  }
  function emptyText() {
    if (query.trim() || Object.values(pick).some((s) => s.size)) return "ไม่พบสินค้าตามตัวกรองหรือคำค้นหา";
    if ((tab === "up" || tab === "down") && !canCompare()) return "ยังไม่มีข้อมูลเดือนก่อนให้เทียบ";
    return { best: "ยังไม่มียอดขายในเดือนนี้", up: "เดือนนี้ไม่มีสินค้าที่ยอดเพิ่มขึ้นถึงเกณฑ์", down: "เดือนนี้ไม่มีสินค้าที่ยอดลดลงถึงเกณฑ์", stop: `สินค้าทุกตัวมีคนซื้อใน ${QUIET_DAYS} วันที่ผ่านมา`, want: "เดือนนี้ยังไม่มีรายงานเข้าร้านที่ระบุสินค้า", claim: "เดือนนี้ไม่มีสินค้าที่ถูกเคลม" }[tab];
  }

  function pie(list, hole, sel) {
    const top = list.length > TOP + 1 ? list.slice(0, TOP) : list.slice(0, TOP + 1), rest = list.slice(top.length);
    const items = top.map((x, i) => ({ name: x.name, v: value(x), key: x.key, on: x === sel, c: COLORS[i] || "#8d5a2b" }));
    if (rest.length) items.push({ name: `อื่นๆ ${int(rest.length)} รายการ`, v: rest.reduce((t, x) => t + value(x), 0), c: REST });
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

  // ---------- รายละเอียดสินค้าที่เลือก ----------
  const shopRow = (x, right) => `<div class="pa-sh"><span title="${esc(x.shop)}">${esc(x.shop)}<small>${esc(x.v)} · ${esc(people[x.n] || "ไม่ระบุเซล")}</small></span><span>${right}</span></div>`;
  function info(x) {
    if (x.kind === "claim") return {
      text: `เคลม ${int(x.now)} ครั้ง จาก ${int(x.shops.length)} ร้าน${x.why.length ? ` สาเหตุหลัก: ${x.why[0][0]}` : ""}`, unit: "ครั้ง",
      sides: [["ร้านที่เคลม", x.shops, (s) => shopRow(s, `${thDay(s.d)} · ${s.status}${s.times > 1 ? ` · ${s.times} ครั้ง` : ""}`)],
        ["สาเหตุ", x.why, ([t, n]) => `<div class="pa-sh"><span>${esc(t)}</span><span>${int(n)} ครั้ง</span></div>`]],
    };
    if (x.kind === "want") {
      const row = (s) => shopRow(s, `สนใจ ${thDay(s.d)}`);
      return x.how
        ? { text: `${int(x.shops.length)} ร้านสนใจ ยังไม่ซื้อ ${int(x.no.length)} ร้าน${x.how === "group" ? ` · เทียบยอดขายทั้งหมวด${x.g}` : ""}`, unit: "บาท", sides: [["ยังไม่ซื้อ", x.no, row], ["ซื้อแล้ว", x.yes, row]] }
        : { text: `${int(x.shops.length)} ร้านสนใจ · จับคู่กับสินค้าใน Express ไม่ได้`, unit: null, sides: [["ร้านที่สนใจ", x.shops, row]] };
    }
    const buy = ["ร้านที่ซื้อ", x.buy, (s) => shopRow(s, int(s.cur))], lost = ["ร้านที่หายไป", x.lost, (s) => shopRow(s, `เคยซื้อเดือนละ ${int(s.avg)}`)];
    if (tab === "stop") return { text: `ขายล่าสุด ${thDay(x.last)}${x.lost.length ? " ร้านด้านล่างเคยซื้อประจำ" : ""}`, unit: "บาท", sides: [lost] };
    const cmp = !canCompare() ? `ยอด ${int(x.cur)} บาท` : x.pct === null ? "เดือนก่อนไม่มียอดของสินค้านี้" : `${x.diff >= 0 ? "เพิ่มขึ้น" : "ลดลง"} ${int(Math.abs(x.diff))} บาท`;
    return { text: cmp + (x.lost.length ? ` · มี ${int(x.lost.length)} ร้านประจำที่เดือนนี้ยังไม่ซื้อ` : ""), unit: "บาท", sides: tab === "down" ? [lost, buy] : [buy, lost] };
  }
  function drawDetail() {
    const x = selected(), box = $("paDetail");
    if (!x) { box.innerHTML = '<div class="pa-none">เลือกสินค้าเพื่อดูรายละเอียด</div>'; return; }
    const f = info(x), i = Math.min(side, f.sides.length - 1), [name, list, row] = f.sides[i], n = stacked() ? 5 : 3 + Math.max(0, extra() - (innerHeight >= 760 ? 2 : 0)); // จอสูงกราฟสูงขึ้น 2 แถว
    box.innerHTML = `<div class="t"><h2 title="${esc(x.name + (x.code ? " / " + x.code : ""))}">${esc(x.name)}</h2>${f.unit ? typeBtn("r", type.r) : ""}</div><p>${esc(f.text)}</p>
      ${f.unit ? '<div class="pa-ch" id="paChart"></div>' : ""}
      <div class="pa-sw">${f.sides.map((s, j) => `<button type="button" data-side="${j}" aria-pressed="${j === i}">${s[0]} ${s[0] === "สาเหตุ" ? "" : int(s[1].length)}</button>`).join("")}</div>
      ${list.slice(0, n).map(row).join("") || `<div class="pa-none">${name === "ร้านที่หายไป" ? "ไม่มีร้านประจำที่หายไป" : "ยังไม่มีรายการ"}</div>`}
      ${list.length > n ? `<button type="button" class="pa-more" data-all="side">ดูทั้งหมด ${int(list.length)} ${name === "สาเหตุ" ? "สาเหตุ" : "ร้าน"}</button>` : ""}`;
    if (f.unit) trend(x.mon, f.unit);
  }

  // ---------- ดูทั้งหมด + ดาวน์โหลด ----------
  function openAll(what) {
    const x = selected(), t = TABS.find((y) => y[0] === tab);
    if (what === "list") {
      $("paDlgT").textContent = `${t[3]} ${int(lists[tab].length)} รายการ`;
      $("paDlgB").className = "b"; $("paDlgB").innerHTML = table(lists[tab], x);
      csvRows = () => {
        const isSold = tab !== "want" && tab !== "claim";
        return [t[3], ["สินค้า"].concat(isSold ? ["รหัสสินค้า", "หน่วย", "จำนวน"] : [], t[5].map((h) => (h === "เทียบเดือนก่อน" ? h + " (%)" : h)), isSold && tab !== "stop" ? ["ยอดเดือนก่อน (ช่วงเดียวกัน)"] : []),
          lists[tab].map((y) => [y.name].concat(isSold ? [y.code, y.u, y.qty] : [],
            tab === "best" || tab === "up" || tab === "down" ? [money(y.cur), y.pct === null || !canCompare() ? "" : Number(y.pct.toFixed(1)), y.buy.length, money(y.prev)] : tab === "stop" ? [money(y.avg), y.last, y.shops] : cells(y)))];
      };
    } else {
      const s = info(x).sides, [name, list, row] = s[Math.min(side, s.length - 1)];
      $("paDlgT").textContent = `${name} · ${x.name}`;
      $("paDlgB").className = "b sh"; $("paDlgB").innerHTML = list.map(row).join("");
      csvRows = () => name === "สาเหตุ" ? [`${name}_${x.name}`, ["สาเหตุ", "ครั้ง"], list]
        : [`${name}_${x.name}`, ["ร้าน", "จังหวัด", "เซล", x.kind === "sold" ? (name === "ร้านที่ซื้อ" ? "ยอดเดือนนี้" : "เคยซื้อเฉลี่ยต่อเดือน") : "วันที่"].concat(x.kind === "claim" ? ["สถานะ", "ครั้ง"] : []),
          list.map((y) => [y.shop, y.v, people[y.n] || "", x.kind === "sold" ? money(name === "ร้านที่ซื้อ" ? y.cur : y.avg) : y.d].concat(x.kind === "claim" ? [y.status, y.times] : []))];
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
    wants.concat(claims).forEach((x) => { if (!m.has(x[k])) m.set(x[k], 0); });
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
      if (["table", "bar", "donut", "pie"].includes(x.l)) type.l = x.l;
      if (["col", "line"].includes(x.r)) type.r = x.r;
    } catch (e) { /* อ่านไม่ได้ = ใช้แบบเริ่มต้น */ }
  }

  function choose(key) {
    selKey = key; side = 0;
    if ($("paDlg").open) $("paDlg").close();
    drawList(); drawDetail();
    if (stacked()) $("paDetail").scrollIntoView({ behavior: "smooth", block: "start" });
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
    await MK.shell("box");
    load();
  });
})();
