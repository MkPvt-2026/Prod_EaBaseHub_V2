// ============================================================
// express-sales-parser.js — อ่านไฟล์ Express (22 ธ.ค. 69)
// ────────────────────────────────────────────────────────────
// รายงาน "สรุปยอดขาย แยกตามพนักงานขาย ลูกค้า" (.CSV ภาษาไทย Windows-874)
//   พนักงานขาย (เว้นหน้า 2 ช่อง)  "  คุณกิตติพงษ์0818093946 /ก-02"
//     ลูกค้า (เว้นหน้า 4 ช่อง)     "    พีพี โกรท ... (นครนายก) /พ138"
//       สินค้า (หลายคอลัมน์)       " ตาข่าย 80% ... /3-6-11308010030", ..., ตัวเลข
//   บรรทัดรวม: "รวมลูกค้า ..." · "รวมยอดของ <เซล> /รหัส" · "รวมทั้งสิ้น ..."
//
// ✔ อ่านคอลัมน์ตาม "ชื่อหัวตาราง" ไม่ใช่ตามตำแหน่ง
//   (Express บางรายงานมีคอลัมน์ "เพิ่มหนี้" บางรายงานไม่มี → ตัวเลขเคยเลื่อนไป 1 ช่อง)
// ✔ เทียบยอดกับบรรทัด "รวมยอดของ" ของแต่ละเซล และ "รวมทั้งสิ้น"
// ✔ ช่วงวันที่ในหัวรายงานต้องเป็นวันเดียว (ไฟล์หลายวันบันทึกไม่ได้)
// ✔ ชื่อสินค้าที่มีเครื่องหมายนิ้ว " ข้างใน (เช่น 4"x8") อ่านได้ถูก
//
// ใช้ได้ทั้งในเบราว์เซอร์ (window.ExpressSalesParser) และ Node (ทดสอบ)
// ============================================================
(function (root) {
  "use strict";

  const TH_MONTH = { "ม.ค.": 1, "ก.พ.": 2, "มี.ค.": 3, "เม.ย.": 4, "พ.ค.": 5, "มิ.ย.": 6, "ก.ค.": 7, "ส.ค.": 8, "ก.ย.": 9, "ต.ค.": 10, "พ.ย.": 11, "ธ.ค.": 12 };
  const TOL = 0.05; // ยอมให้ต่างจากการปัดเศษได้ไม่เกิน 5 สตางค์

  // ---------- ถอดรหัสไฟล์ ----------
  // UTF-8 (ถ้าเปิดแล้วบันทึกใหม่) หรือ Windows-874 / TIS-620 (ไฟล์จาก Express โดยตรง)
  function decode(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(u8).replace(/^\uFEFF/, ""); }
    catch (e) { return new TextDecoder("windows-874").decode(u8); }
  }

  const clean = (s) => String(s == null ? "" : s).replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, " ");
  const toNum = (s) => {
    const v = parseFloat(clean(s).replace(/,/g, "").replace(/\s+/g, ""));
    return Number.isFinite(v) ? v : 0;
  };
  const r2 = (v) => Math.round(v * 100) / 100;

  // แยกช่องของบรรทัด CSV — ช่องแรกเป็นชื่อที่อาจมี " อยู่ข้างใน จึงตัดที่ "," ตัวแรก
  function splitLine(line) {
    const m = /^"(.*?)",(.*)$/.exec(line);
    if (!m) return [line.replace(/^"|"$/g, "")];
    return [m[1]].concat(splitCsv(m[2]));
  }
  function splitCsv(s) {
    const out = []; let cur = "", q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === '"' && s[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }

  // "13 ต.ค. 2569" → "2026-10-13"
  function thaiDate(s) {
    const m = /(\d{1,2})\s*([ก-ฮ]{1,2}\.[ก-ฮ]\.)\s*(\d{4})/.exec(s);
    if (!m || !TH_MONTH[m[2]]) return null;
    let y = +m[3]; if (y > 2400) y -= 543;
    return `${y}-${String(TH_MONTH[m[2]]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }

  // หัวตาราง → ตำแหน่งคอลัมน์ (จำนวนอยู่ก่อน "หน่วยนับ" · มูลค่าอยู่หลัง)
  function mapHeader(h) {
    const H = h.map((x) => clean(x).replace(/\s+/g, " ").trim());
    const u = H.indexOf("หน่วยนับ");
    if (u < 0) return null;
    const before = (name) => { for (let i = 1; i < u; i++) if (H[i] === name) return i; return -1; };
    const after = (test) => { for (let i = u + 1; i < H.length; i++) if (test(H[i])) return i; return -1; };
    const col = {
      qty_cash: before("ขายสด"), qty_credit: before("ขายเชื่อ"), qty_free: before("ของแถม"),
      qty_return: before("รับคืน"), qty_net: before("ขายสุทธิ"), unit: u,
      amount_cash: after((x) => x === "ขายสด"), amount_credit: after((x) => x === "ขายเชื่อ"),
      amount_add: after((x) => x === "เพิ่มหนี้"), amount_return: after((x) => /^ลดหนี้/.test(x)),
      amount_net: after((x) => x === "ขายสุทธิ"),
      cost: after((x) => /ต้นทุนขาย/.test(x)), cost_return: after((x) => /ต้นทุนรับคืน/.test(x)),
      profit: after((x) => /กำไร/.test(x)), profit_percent: after((x) => x === "(%)"),
    };
    if (col.qty_net < 0 || col.amount_net < 0) return null;
    return col;
  }

  // ชื่อเซล "คุณกิตติพงษ์0818093946" → ชื่อ + เบอร์
  function splitSales(raw) {
    const s = clean(raw).replace(/\s+/g, " ").trim();
    const m = /^(.*?)\s*(\d[\d-]{7,12}\d)$/.exec(s);
    return m ? { name: m[1].trim() || s, phone: m[2].replace(/-/g, "") } : { name: s, phone: "" };
  }
  // "ชื่อ /รหัส" → [ชื่อ, รหัส]
  function nameCode(s) {
    const t = clean(s).replace(/\s+$/, "");
    const i = t.lastIndexOf("/");
    if (i < 0) return [t.trim(), ""];
    return [t.slice(0, i).replace(/\s+/g, " ").trim(), t.slice(i + 1).trim()];
  }

  // ---------- อ่านทั้งไฟล์ ----------
  function parse(text) {
    const res = {
      ok: false, errors: [], warnings: [],
      dateFrom: null, dateTo: null, reportDate: null,
      rows: [], sales: [], total: null, totalReport: null, cols: null,
    };
    const lines = String(text).split(/\r?\n/);
    let col = null, sales = null, cust = null;
    const bySales = new Map();
    const salesInfo = (code) => {
      if (!bySales.has(code)) bySales.set(code, { code, name: "", phone: "", lines: 0, shops: new Set(), cash: 0, credit: 0, amount: 0, report: null });
      return bySales.get(code);
    };

    for (const line of lines) {
      if (!line.trim()) continue;
      const c = splitLine(line);
      const first = clean(c[0]);
      const t = first.trim();

      // หัวรายงาน
      if (!res.dateFrom && /^วันที่จาก/.test(t)) {
        const parts = t.split(/ถึง/);
        res.dateFrom = thaiDate(parts[0] || "");
        res.dateTo = thaiDate(parts[1] || "") || res.dateFrom;
        continue;
      }
      if (t.startsWith("รายการสินค้า/รหัส")) { col = col || mapHeader(c); continue; }

      if (c.length === 1) {
        if (/^[-=<>\s]*$/.test(t) || /^Ea\s/.test(t) || !t.includes("/")) continue;
        const ind = first.match(/^ */)[0].length;
        if (ind === 2 && !/^รายงาน/.test(t)) { // พนักงานขาย
          const [n, code] = nameCode(t);
          const sp = splitSales(n);
          sales = salesInfo(code); sales.name = sp.name; sales.phone = sp.phone; cust = null;
        } else if (ind >= 4 && sales) { // ลูกค้า
          const [n, code] = nameCode(t);
          cust = { name: n, code };
        }
        continue;
      }

      if (!col) { res.errors.push("ไม่พบหัวตาราง \"รายการสินค้า/รหัส\" ไฟล์นี้อาจไม่ใช่รายงานสรุปยอดขายแยกตามพนักงานขาย ลูกค้า"); break; }

      // บรรทัดรวม
      if (/^รวมทั้งสิ้น/.test(t)) { res.totalReport = toNum(c[col.amount_net]); continue; }
      if (/^รวมยอดของ/.test(t)) {
        const code = nameCode(t)[1];
        if (code) salesInfo(code).report = toNum(c[col.amount_net]);
        continue;
      }
      if (/^รวม/.test(t)) continue; // รวมลูกค้า

      // บรรทัดสินค้า
      if (!sales || !cust) { res.warnings.push(`ข้ามบรรทัดที่ไม่รู้ว่าเป็นของเซล/ร้านไหน: ${t.slice(0, 40)}`); continue; }
      const [pn, pc] = nameCode(t);
      const g = (k) => (col[k] >= 0 ? toNum(c[col[k]]) : 0);
      const row = {
        sales_name: sales.name, sales_phone: sales.phone, sales_code: sales.code,
        customer_name: cust.name, customer_code: cust.code,
        product_name: pn, product_code: pc,
        qty_cash: g("qty_cash"), qty_credit: g("qty_credit"), qty_free: g("qty_free"), qty_return: g("qty_return"), qty_net: g("qty_net"),
        unit: clean(c[col.unit]).trim(),
        amount_cash: g("amount_cash"), amount_credit: g("amount_credit"), amount_net: g("amount_net"),
        cost: r2(g("cost") - g("cost_return")), profit: g("profit"), profit_percent: g("profit_percent"),
      };
      res.rows.push(row);
      sales.lines++; sales.shops.add(cust.code);
      sales.cash += row.amount_cash; sales.credit += row.amount_credit; sales.amount += row.amount_net;
    }
    res.cols = col;

    // ---------- ตรวจ ----------
    res.reportDate = res.dateFrom;
    if (!res.errors.length) {
      if (!res.dateFrom) res.errors.push("ไม่พบช่วงวันที่ในหัวรายงาน (บรรทัด \"วันที่จาก ... ถึง ...\")");
      else if (res.dateTo && res.dateTo !== res.dateFrom) res.errors.push("ไฟล์นี้มีหลายวัน กรุณาส่งออกจาก Express ทีละวัน (วันที่จาก กับ ถึง ต้องเป็นวันเดียวกัน)");
      if (!res.rows.length) res.errors.push("ไม่พบบรรทัดสินค้าในไฟล์");
      if (res.totalReport === null) res.errors.push("ไม่พบบรรทัด \"รวมทั้งสิ้น\" ไฟล์อาจไม่ครบ ลองส่งออกจาก Express ใหม่");
    }

    res.sales = [...bySales.values()].filter((s) => s.lines || s.report !== null).map((s) => ({
      code: s.code, name: s.name, phone: s.phone, lines: s.lines, shops: s.shops.size,
      cash: r2(s.cash), credit: r2(s.credit), amount: r2(s.amount), report: s.report,
      match: s.report === null ? null : Math.abs(s.amount - s.report) <= TOL,
    }));
    res.total = r2(res.rows.reduce((a, r) => a + r.amount_net, 0));
    res.cash = r2(res.rows.reduce((a, r) => a + r.amount_cash, 0));
    res.credit = r2(res.rows.reduce((a, r) => a + r.amount_credit, 0));
    res.shopCount = new Set(res.rows.map((r) => r.customer_code)).size;
    res.productCount = new Set(res.rows.map((r) => r.product_code)).size;
    res.totalMatch = res.totalReport !== null && Math.abs(res.total - res.totalReport) <= TOL;

    if (!res.errors.length && res.totalReport !== null && !res.totalMatch) {
      const bad = res.sales.filter((s) => s.match === false).map((s) => s.code);
      const f2 = (v) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      res.errors.push(`อ่านได้ ${f2(res.total)} บาท แต่บรรทัด "รวมทั้งสิ้น" ในไฟล์คือ ${f2(res.totalReport)} บาท (ต่างกัน ${f2(Math.abs(res.total - res.totalReport))})` +
        (bad.length ? ` ต่างที่เซล ${bad.join(", ")}` : "") + " · ลองส่งออกไฟล์จาก Express ใหม่ หรือส่งไฟล์นี้ให้ผู้ดูแลระบบตรวจ");
    }
    res.sales.filter((s) => s.match === false && res.totalMatch).forEach((s) => res.warnings.push(`ยอดของเซล ${s.code} ไม่ตรงกับบรรทัดรวมของเซล`));
    res.ok = !res.errors.length;
    return res;
  }

  // รวมบรรทัดซ้ำ (เซล + ร้าน + สินค้า เดียวกัน) เป็นบรรทัดเดียว — ไม่ทิ้งยอด
  // byName = true: รุ่นต่างกันที่ใช้รหัสเดียวกัน (เช่น ดำเงิน เจาะ 40 / เจาะ 60) เก็บแยกบรรทัด
  function mergeDuplicates(rows, byName) {
    const m = new Map();
    const SUM = ["qty_cash", "qty_credit", "qty_free", "qty_return", "qty_net", "amount_cash", "amount_credit", "amount_net", "cost", "profit"];
    rows.forEach((r) => {
      const k = `${r.sales_code}|${r.customer_code}|${r.product_code}` + (byName ? `|${r.product_name}|${r.unit}` : "");
      if (!m.has(k)) { m.set(k, Object.assign({}, r)); return; }
      const o = m.get(k);
      SUM.forEach((f) => { o[f] = r2(o[f] + r[f]); });
      o.profit_percent = o.amount_net ? r2((o.profit / o.amount_net) * 100) : 0;
    });
    return [...m.values()];
  }

  const api = { decode, parse, mergeDuplicates, thaiDate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ExpressSalesParser = api;
})(typeof window !== "undefined" ? window : globalThis);
