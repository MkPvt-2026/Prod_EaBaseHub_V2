// =====================================================
// salesDashboard.js — ยอดขายของฉัน (22 ธ.ค. 2569)
// • ข้อมูลชุดเดียวกับที่ Manager นำเข้าทุกวัน ผ่านฟังก์ชัน my_sales_report (sql/migrations/021)
//   ฐานข้อมูลส่งมาเฉพาะยอดของรหัสเซลที่ผูกกับบัญชีนี้ ไม่มีต้นทุน/กำไร
// • ผูกรหัสเซลที่หน้า Admin → ผู้ใช้งาน → แก้ไข
// • แตะร้าน/กลุ่มสินค้าในกราฟ → รายละเอียด ผ่าน my_sales_lines (sql/migrations/022)
// • กลุ่มสินค้าแยกจากคำขึ้นต้นของชื่อสินค้า → เพิ่ม/แก้ที่ GROUPS
// =====================================================
(function () {
  "use strict";

  // [ชื่อกลุ่ม, ชื่อสินค้าขึ้นต้นด้วย, แยกตามหน่วยไหม] · ตรวจจากบนลงล่าง
  const GROUPS = [
    ["ถุงเพาะชำ", /^ถุงเพาะ/], ["ถุงขยะ", /^ถุงขยะ/], ["ถุงอเนกประสงค์", /^ถุงอเนก/], ["ถุงห่อฝรั่ง", /^ถุงห่อ/],
    ["ถาดเพาะชำ", /^ถาดเพาะ/], ["ตาข่ายแข็ง", /^ตาข่ายแข็ง/], ["ตาข่าย", /^ตาข่าย/, true],
    ["ดำเงิน", /^ดำเงิน/], ["ผ้าปูพื้น", /^ผ้าปู/, true], ["กรีนเฮ้าส์", /^กรีนเฮ/],
    ["พีอี", /^พีอี/], ["ท่อ", /^ท่อ/], ["เทปน้ำพุ่ง", /^เทปน้ำพุ่ง/], ["เทปน้ำหยด", /^เทปน้ำหยด/], ["สายยาง PVC", /^สายยาง/], ["บัวรดน้ำ", /^บัวรด/],
  ];
  const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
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

  let R = null;          // ผลล่าสุดจากฐานข้อมูล
  let groups = [];       // [{name, unit, qty, amount}]
  let pickYear = null;
  let reqNo = 0;
  let views = [];        // กล่องรายละเอียดที่เปิดซ้อนกัน (ปุ่มกลับ)
  const cache = new Map(); // my_sales_lines ของช่วงวันที่ปัจจุบัน

  // ---------- โหลด ----------
  async function load(from, to) {
    const my = ++reqNo;
    $("sdDate").disabled = true;
    try {
      const { data, error } = await supabaseClient.rpc("my_sales_report", { p_from: from || null, p_to: to || null });
      if (my !== reqNo) return;
      if (error) throw error;
      R = data;
      cache.clear();
      render();
    } catch (e) {
      if (my !== reqNo) return;
      console.error("my_sales_report:", e);
      const noSql = e.code === "PGRST202" || e.code === "42883";
      message(noSql ? "หน้านี้ยังเปิดใช้ไม่ได้" : "โหลดยอดขายไม่สำเร็จ",
        noSql ? "ให้ผู้ดูแลระบบรัน sql/migrations/021_sales_own_report.sql ใน Supabase" : "ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง", () => load(from, to));
      $("sdDate").disabled = !(R && R.first_date);
    }
  }

  // ร้านทั้งหมดที่เซลคนนี้ดูแล (นับแบบเดียวกับหน้า "ร้านของฉัน") · ไม่ขึ้นกับช่วงวันที่
  async function loadShopCount() {
    try {
      const { data: { user } } = await supabaseClient.auth.getUser();
      const { count, error } = await supabaseClient.from("shops").select("id", { count: "exact", head: true }).eq("sale_id", user.id);
      if (error) throw error;
      $("sdCust").textContent = num(count || 0);
    } catch (e) { console.warn("shops:", e); }
  }

  function message(title, text, retry) {
    ["sdNet", "sdMonth"].forEach((id) => { $(id).textContent = "–"; });
    $("sdBuy").textContent = "";
    $("sdCharts").hidden = true;
    const m = $("sdMsg");
    m.hidden = false;
    m.innerHTML = `<b>${esc(title)}</b><p>${esc(text)}</p>${retry ? '<button type="button">ลองใหม่</button>' : ""}`;
    if (retry) m.querySelector("button").onclick = retry;
    if (!R || !R.from) $("sdDateTx").textContent = "เลือกช่วงวันที่";
  }

  const groupOf = (p) => GROUPS.find((x) => x[1].test(String(p.name || "").trim()));
  const groupKey = (p) => { const g = groupOf(p); return (g ? g[0] : "อื่นๆ") + "|" + p.unit; }; // หน่วยต่างกันบวกกันไม่ได้
  function groupProducts(items) {
    const map = new Map();
    items.forEach((p) => {
      const g = groupOf(p), key = groupKey(p), base = key.split("|")[0];
      const x = map.get(key) || { key, base, split: !!(g && g[2]), unit: p.unit, qty: 0, amount: 0 };
      x.qty += Number(p.qty); x.amount += Number(p.amount);
      map.set(key, x);
    });
    const list = [...map.values()];
    list.forEach((x) => {
      const multi = list.filter((y) => y.base === x.base).length > 1;
      x.name = (x.split || multi) && x.unit ? `${x.base} (${x.unit})` : x.base;
    });
    return list.sort((a, b) => b.amount - a.amount);
  }

  function render() {
    $("sdAsof").textContent = R.last_date ? `ข้อมูลถึง ${thDate(R.last_date)}` : "\u00a0";
    if (!R.code) return message("บัญชีนี้ยังไม่ได้ผูกรหัสเซล", "แจ้งแอดมินให้ใส่รหัสเซลใน Express ที่หน้าจัดการผู้ใช้");
    if (!R.first_date) return message("ยังไม่มียอดขายของรหัส " + R.code, "ยอดจะขึ้นหลังจาก Manager นำเข้าข้อมูลจาก Express");
    $("sdDate").disabled = false;
    $("sdDateTx").textContent = thRange(R.from, R.to);
    const shops = R.shops.map((s) => ({ key: String(s.code || ""), name: String(s.name || s.code || "ไม่ระบุร้าน").trim(), amount: Number(s.amount) }));
    R.shopRows = shops;
    groups = groupProducts(R.products);
    const [my, mm] = parts(R.to);
    $("sdMonthLb").textContent = `ยอดขายสะสมเดือน ${MONTHS[mm - 1]} ${yy(my)} (บาท)`;
    if (!shops.length) {
      message("ไม่มียอดขายในช่วงนี้", `ข้อมูลของคุณมีตั้งแต่ ${thDate(R.first_date)} เลือกช่วงวันที่อื่นได้`);
      $("sdNet").textContent = money(0); $("sdBuy").textContent = " · ซื้อช่วงนี้ 0 ร้าน"; $("sdMonth").textContent = money(R.month_total);
      return;
    }
    $("sdMsg").hidden = true;
    $("sdCharts").hidden = false;
    $("sdNet").textContent = money(sum(shops));
    $("sdBuy").textContent = ` · ซื้อช่วงนี้ ${num(shops.length)} ร้าน`;
    $("sdMonth").textContent = money(R.month_total);
    pie("sdShops", "sdShopsLeg", shops, "ร้าน", 54, "shop");
    pie("sdProds", "sdProdsLeg", groups, "กลุ่ม", 0, "group");
    combo();
  }

  // ---------- วงกลม ----------
  function pie(id, legId, rows, word, hole, type) {
    const pos = rows.filter((r) => r.amount > 0); // ยอดติดลบ (รับคืน) วาดเป็นชิ้นไม่ได้ ดูได้ในรายการทั้งหมด
    const max = 7;
    const list = pos.length > max + 1
      ? pos.slice(0, max).concat({ name: `อื่นๆ ${pos.length - max} ${word}`, amount: sum(pos.slice(max)), rest: true })
      : pos;
    const go = (r) => r.rest ? `data-go="${type}s" data-skip="${max}"` : `data-go="${type}" data-k="${esc(r.key)}"`;
    const total = sum(list);
    const C = 95, RAD = 93;
    const pt = (r, t) => `${(C + r * Math.sin(t)).toFixed(2)} ${(C - r * Math.cos(t)).toFixed(2)}`;
    let a = 0;
    const slices = list.map((r, i) => {
      const share = r.amount / total, w = Math.min(share * 2 * Math.PI, 2 * Math.PI - 0.0001), e = a + w, big = w > Math.PI ? 1 : 0;
      const color = r.rest ? REST : COLORS[i];
      const d = hole
        ? `M${pt(RAD, a)}A${RAD} ${RAD} 0 ${big} 1 ${pt(RAD, e)}L${pt(hole, e)}A${hole} ${hole} 0 ${big} 0 ${pt(hole, a)}Z`
        : `M${C} ${C}L${pt(RAD, a)}A${RAD} ${RAD} 0 ${big} 1 ${pt(RAD, e)}Z`;
      const [x, y] = pt(hole ? 73.5 : 64, (a + e) / 2).split(" ").map(Number);
      a = e;
      const dark = r.rest || color === "#f2a600";
      const pct = (share * 100).toFixed(1) + "%";
      return `<g ${go(r)} data-tip="${esc(`${r.name}\n${money(r.amount)} บาท · ${pct}`)}"><path d="${d}" fill="${color}" stroke="#fff" stroke-width="2"/>` +
        (share >= 0.08 ? `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12.5" font-weight="500" fill="${dark ? "#0b0b0b" : "#fff"}">${pct}</text>` : "") + "</g>";
    });
    $(id).innerHTML = total > 0 ? `<svg viewBox="0 0 190 190" role="img" aria-label="${esc(list.map((r) => `${r.name} ${(r.amount / total * 100).toFixed(1)}%`).join(", "))}">${slices.join("")}</svg>` : "";
    $(legId).innerHTML = list.map((r, i) => `<button type="button" ${go(r)} title="${esc(r.name)}"><i style="background:${r.rest ? REST : COLORS[i]}"></i><span>${esc(r.name)}</span></button>`).join("");
  }

  // ---------- เส้นยอดขาย + แท่งจำนวน ----------
  // แกนละ 4 ช่วงเลขกลม ๆ
  function niceMax(v) {
    if (!(v > 0)) return 4;
    const step = v / 4, p = Math.pow(10, Math.floor(Math.log10(step)));
    return [1, 2, 2.5, 5, 10].find((k) => k * p >= step - 1e-9) * p * 4;
  }
  const short = (v) => v >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : `${+v.toFixed(2)}`;
  function combo() {
    const box = $("sdCombo");
    const W = Math.max(280, box.clientWidth), H = box.clientHeight;
    const x0 = 42, x1 = W - 36, yT = 10, yB = H - 92, n = groups.length, st = (x1 - x0) / n;
    const mA = niceMax(Math.max(...groups.map((g) => g.amount))), mQ = niceMax(Math.max(...groups.map((g) => g.qty)));
    const Y = (v, m) => yB - Math.max(0, v) / m * (yB - yT);
    let s = "";
    for (let i = 0; i <= 4; i++) {
      const y = yB - (yB - yT) * i / 4;
      s += `<path d="M${x0} ${y}H${x1}" stroke="${i ? "#e7e7e7" : "#c2c2c2"}"/>` +
        `<text x="${x0 - 6}" y="${y + 4}" font-size="11" text-anchor="end" fill="#566070">${short(mA * i / 4)}</text>` +
        `<text x="${x1 + 6}" y="${y + 4}" font-size="11" fill="#566070">${short(mQ * i / 4)}</text>`;
    }
    const bw = Math.min(16, st * 0.6);
    groups.forEach((g, i) => {
      const cx = x0 + st * (i + 0.5), h = yB - Y(g.qty, mQ), r = Math.min(3, h);
      if (h > 0) s += `<path d="M${cx - bw / 2} ${yB}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}Z" fill="#f47230"/>`;
      const label = g.name.endsWith(")") || !g.unit ? g.name : `${g.name} (${g.unit})`;
      s += `<text transform="translate(${cx + 4} ${yB + 14}) rotate(-45)" text-anchor="end" font-size="11" fill="#374151">${esc(label)}</text>`;
    });
    s += `<polyline fill="none" stroke="#257de0" stroke-width="2" stroke-linejoin="round" points="${groups.map((g, i) => `${x0 + st * (i + 0.5)},${Y(g.amount, mA)}`).join(" ")}"/>`;
    groups.forEach((g, i) => {
      const cx = x0 + st * (i + 0.5);
      s += `<circle cx="${cx}" cy="${Y(g.amount, mA)}" r="4" fill="#257de0" stroke="#fff" stroke-width="2"/>` +
        `<rect data-go="group" data-k="${esc(g.key)}" data-tip="${esc(`${g.name}\n${money(g.amount)} บาท\n${num(g.qty)} ${g.unit}`)}" x="${x0 + st * i}" y="${yT}" width="${st}" height="${H - yT}" fill="transparent"/>`;
    });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="ยอดขายและจำนวนตามกลุ่มสินค้า">${s}</svg>`;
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
  // views = [{t: "shops"|"groups"|"items", skip} | {t: "shop"|"group", k}] · ตัวท้าย = ที่แสดงอยู่
  async function lines(shop) {
    const key = shop === undefined ? "*" : "s" + shop;
    if (cache.has(key)) return cache.get(key);
    const mine = R; // เปลี่ยนช่วงวันที่ระหว่างโหลด → ไม่เก็บของช่วงเก่า
    const { data, error } = await supabaseClient.rpc("my_sales_lines", { p_from: R.from, p_to: R.to, p_shop: shop === undefined ? null : shop });
    if (error) throw error;
    const rows = data.map((x) => ({ ...x, qty: Number(x.qty), amount: Number(x.amount) }));
    if (mine === R) cache.set(key, rows);
    return rows;
  }
  // รวมแถวที่ key เดียวกัน
  function rollup(rows, keyOf, nameOf) {
    const m = new Map();
    rows.forEach((x) => {
      const k = keyOf(x), o = m.get(k) || { key: k, name: nameOf(x), unit: x.unit, qty: 0, amount: 0, n: 0 };
      o.qty += x.qty; o.amount += x.amount; o.n += 1;
      m.set(k, o);
    });
    return [...m.values()].sort((a, b) => b.amount - a.amount);
  }
  // cols = [[หัว, ค่าของแถว], …] · go = ชนิดรายละเอียดเมื่อแตะแถว
  function table(cols, rows, go) {
    return `<table><thead><tr>${cols.map((c, i) => `<th${i ? ' class="n"' : ""}>${c[0]}</th>`).join("")}${go ? "<th></th>" : ""}</tr></thead><tbody>` +
      rows.map((r) => `<tr${go ? ` data-go="${go}" data-k="${esc(r.key)}"` : ""}>${cols.map((c, i) => `<td${i ? ' class="n"' : ""}>${i || !go ? esc(c[1](r)) : `<button type="button">${esc(c[1](r))}</button>`}</td>`).join("")}${go ? '<td class="go" aria-hidden="true">›</td>' : ""}</tr>`).join("") + "</tbody></table>";
  }
  const pct = (v) => { const t = sum(R.shopRows); return t > 0 ? (v / t * 100).toFixed(1) + "%" : "–"; };
  const cQty = ["จำนวน", (r) => `${num(r.qty)} ${r.unit}`], cAmt = ["บาท", (r) => money(r.amount)], cPct = ["%", (r) => pct(r.amount).replace("%", "")];
  const boxes = (list) => `<div class="sd-kv">${list.map((x, i) => `<div class="${["is-blue", "is-yellow", "is-pink"][i]}"><span>${x[0]}</span><b>${esc(x[1])}</b></div>`).join("")}</div>`;
  const cols2 = (t1, a, t2, b) => `<div class="sd-two"><section><h4>${t1}</h4>${a}</section><section><h4>${t2}</h4>${b}</section></div>`;

  function openView(v) { views = $("sdDlg").open ? views.concat(v) : [v]; drawView(); }
  async function drawView() {
    const v = views[views.length - 1], dlg = $("sdDlg");
    const put = (title, html) => { $("sdDlgT").textContent = title; $("sdDlgB").innerHTML = html; dlg.scrollTop = 0; };
    $("sdDlgR").textContent = thRange(R.from, R.to);
    $("sdDlgBack").hidden = views.length < 2;
    dlg.classList.toggle("is-wide", v.t === "shop" || v.t === "group");
    if (!dlg.open) dlg.showModal();

    if (v.t === "shops") return put(v.skip ? "ร้านอื่นๆ" : "ยอดขายตามร้าน", table([["ร้าน", (r) => r.name], cAmt, cPct], v.skip ? restOf(R.shopRows, v.skip) : R.shopRows, "shop"));
    if (v.t === "groups") return put(v.skip ? "กลุ่มสินค้าอื่นๆ" : "ยอดขายตามกลุ่มสินค้า", table([["สินค้า", (r) => r.name], cQty, cAmt, cPct], v.skip ? restOf(groups, v.skip) : groups, "group"));
    if (v.t === "items") return put("ยอดขายตามสินค้า", table([["สินค้า", (r) => r.name], cQty, cAmt, cPct], R.products.map((p) => ({ ...p, qty: Number(p.qty), amount: Number(p.amount) }))));

    const shop = v.t === "shop" && R.shopRows.find((x) => x.key === v.k), group = v.t === "group" && groups.find((x) => x.key === v.k);
    const head = shop || group;
    put(head.name, '<p class="sd-wait">กำลังโหลด</p>');
    let rows;
    try { rows = await lines(shop ? v.k : undefined); }
    catch (e) {
      console.error("my_sales_lines:", e);
      if (views[views.length - 1] !== v || !dlg.open) return;
      const noSql = e.code === "PGRST202" || e.code === "42883";
      put(head.name, `<p class="sd-wait">${noSql ? "ให้ผู้ดูแลระบบรัน sql/migrations/022_sales_own_detail.sql ใน Supabase" : "โหลดรายละเอียดไม่สำเร็จ ปิดแล้วแตะอีกครั้ง"}</p>`);
      return;
    }
    if (views[views.length - 1] !== v || !dlg.open) return; // ปิดหรือกดไปหน้าอื่นระหว่างโหลด
    const byItem = (list) => rollup(list, (x) => x.name + "|" + x.unit, (x) => x.name);
    if (shop) {
      const days = rollup(rows, (x) => x.date, (x) => thDate(x.date)).sort((a, b) => (a.key < b.key ? 1 : -1));
      put(shop.name, boxes([["ยอดซื้อ (บาท)", money(shop.amount)], ["สัดส่วนของยอดทั้งหมด", pct(shop.amount)], ["วันที่ซื้อ", `${days.length} วัน`]]) +
        cols2("สินค้าที่ซื้อ", table([["สินค้า", (r) => r.name], cQty, cAmt], byItem(rows)),
          "ซื้อวันไหน", table([["วันที่", (r) => r.name], ["รายการ", (r) => num(r.n)], cAmt], days)));
    } else {
      const mine = rows.filter((x) => groupKey(x) === v.k);
      put(group.name, boxes([["ยอดขาย (บาท)", money(group.amount)], ["สัดส่วนของยอดทั้งหมด", pct(group.amount)], ["จำนวน", `${num(group.qty)} ${group.unit}`]]) +
        cols2("ขายรุ่นไหน", table([["สินค้า", (r) => r.name], cQty, cAmt], byItem(mine)),
          "ร้านที่ซื้อ", table([["ร้าน", (r) => r.name], cAmt], rollup(mine, (x) => x.shop, (x) => String(x.shop_name || x.shop || "ไม่ระบุร้าน").trim()), "shop")));
    }
  }
  // "อื่นๆ" ในวงกลม = ร้าน/กลุ่มที่ไม่ได้มีชิ้นของตัวเอง (รวมยอดติดลบ)
  function restOf(rows, skip) { const top = rows.filter((r) => r.amount > 0).slice(0, skip); return rows.filter((r) => !top.includes(r)); }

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
  function togglePop(open) {
    $("sdPop").hidden = !open;
    $("sdDate").setAttribute("aria-expanded", String(open));
    if (open) { pickYear = Math.max(parts(R.first_date)[0], Math.min(parts(R.to)[0], parts(R.last_date)[0])); drawPop(); }
  }

  function bind() {
    $("sdDate").addEventListener("click", () => togglePop($("sdPop").hidden));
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
      $("sdTip").hidden = true;
      const g = e.target.closest("[data-go]");
      if (g) openView({ t: g.dataset.go, k: g.dataset.k, skip: Number(g.dataset.skip) || 0 });
    });
    document.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") tip(e); });
    document.addEventListener("scroll", () => { $("sdTip").hidden = true; }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") togglePop(false); });
    $("sdDlgBack").addEventListener("click", () => { views.pop(); drawView(); });
    $("sdDlgX").addEventListener("click", () => $("sdDlg").close());
    $("sdDlg").addEventListener("click", (e) => { if (e.target === $("sdDlg")) $("sdDlg").close(); });
    let t;
    window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => { if (!$("sdCharts").hidden) combo(); }, 150); });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    bind();
    if (typeof protectPage === "function") await protectPage(["admin", "manager", "marketing", "sales"]);
    try {
      const { profile } = await eaGetMyProfile();
      const name = (profile && (profile.display_name || profile.username)) || "";
      $("sdName").textContent = name;
      $("sdAv").textContent = name.trim().charAt(0).toUpperCase() || "?";
    } catch (e) { console.warn("profile:", e); }
    loadShopCount();
    load();
  });
})();
