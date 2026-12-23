// =====================================================
// trip-docs.js — เอกสาร A4 ของแผนการเดินทาง และใบเดินทางจริง (23 ธ.ค. 69)
// ใช้ร่วมกัน 3 หน้า: formPlan · formActual · tripHistory → แก้หน้าตาเอกสารที่นี่ที่เดียว
//
//   TripDocs.plan(trip)            HTML แผนการเดินทาง (แถวจากตาราง trips)
//   TripDocs.actual(actual, trip)  HTML ใบเดินทางจริง (แถวจากตาราง actuals + แผนที่อ้างอิง ถ้ามี)
//   TripDocs.print([html, ...], { title, auto })  เปิดหน้าพิมพ์ เอกสารละ 1 หน้า
// =====================================================
window.TripDocs = (() => {
"use strict";

function escHtml(t) {
  return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const fmtMoney = (n) => (Number(n) || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function formatDateTH(ds) { if (!ds) return "-"; const p = String(ds).slice(0, 10).split("-"); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ds; }
function isRealShopName(t) {
  const s = String(t || "").trim();
  return !!s && s !== "-" && s !== "ชื่อร้าน" && s !== "— ไม่ระบุ —";
}
function distinctTripDays(rows) { return new Set((rows || []).map((t) => t.date).filter(Boolean)).size; }
function planRowsOf(plan) {
  if (Array.isArray(plan.trips)) return { rows: plan.trips, expense: {} };
  if (plan.trips && typeof plan.trips === "object") return { rows: Array.isArray(plan.trips.rows) ? plan.trips.rows : [], expense: plan.trips.expense || {} };
  return { rows: [], expense: {} };
}
function periodOf(rows) {
  const dates = [...new Set(rows.map((r) => r.date).filter(Boolean))].sort();
  return { start: dates[0] || "", end: dates[dates.length - 1] || "", days: dates.length };
}
function expenseTotal(e) {
  e = e || {};
  return (Number(e.allowance_rate) || 0) * (Number(e.allowance_days) || 0) + (Number(e.hotel_rate) || 0) * (Number(e.hotel_nights) || 0) + (Number(e.other_cost) || 0);
}
const planAdvance = (plan) => expenseTotal(planRowsOf(plan).expense);
function planLabel(plan) { return plan ? `${plan.doc_no || "แผน"}${plan.version ? " v" + plan.version : ""}` : ""; }

// CSS ของแต่ละเอกสารใช้เฉพาะในเอกสารนั้น (พิมพ์แผนกับใบจริงรวมกันแล้วไม่ทับกัน)
function scope(root, css) {
  return css.replace(/([^{}]+)\{/g, (m, sel) => sel.split(",").map((s) => `${root} ${s.trim()}`).join(",") + "{");
}

function planDoc(plan) {
  const { rows, expense } = planRowsOf(plan);
  const fd = (d) => formatDateTH(d);
  const cell = (v) => escHtml(isRealShopName(v) ? v : "-");
  let tRows = rows.map((t, i) => `<tr${i % 2 ? ' style="background:#f7f9fb"' : ""}><td>${fd(t.date)}</td><td>${escHtml(t.from && t.from !== "จังหวัด" ? t.from : "-")}</td><td>${escHtml(t.to && t.to !== "จังหวัด" ? t.to : "-")}</td><td>${cell(t.shop1)}</td><td>${cell(t.shop2)}</td><td>${cell(t.shop3)}</td><td style="text-align:left;padding-left:4px">${escHtml(t.note || "")}</td></tr>`).join("");
  if (!tRows) tRows = `<tr><td colspan="7" style="text-align:center;color:#999;padding:10px">ไม่มีข้อมูล</td></tr>`;
  const ar = expense.allowance_rate || 0, ad = expense.allowance_days || 0, hr = expense.hotel_rate || 0, hn = expense.hotel_nights || 0, oc = expense.other_cost || 0;
  const ta = ar * ad, th = hr * hn, gt = ta + th + oc;
  const emp = escHtml(plan.user_name || "-"), area = escHtml(plan.area || "-");
  const pd = new Date().toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric" });
  return `<div class="td-plan">
<style>${scope(".td-plan", `
.dw{font-family:'Kanit',sans-serif;font-size:11px;color:#1a1a1a;line-height:1.35}
.dc{text-align:center;margin-bottom:2px}.dc .cn{font-size:18px;font-weight:700}.dc .tt{font-size:14px;font-weight:600;margin-top:1px}
hr.dv{border:none;border-top:1.5px solid #1a1a1a;margin:4px 0 8px}
.dm{display:grid;grid-template-columns:1fr 1fr;border:1px solid #999;border-radius:3px;margin-bottom:8px;overflow:hidden}
.dmc{padding:4px 10px;font-size:14px;line-height:1.6}.dmc:first-child{border-right:1px solid #999}
.ml{font-weight:700;color:#444;margin-right:3px}
.dt{width:100%;border-collapse:collapse;margin-bottom:8px;table-layout:fixed}
.dt th{background:#e8f5f4;color:#1a5550;padding:4px 2px;text-align:center;font-weight:700;font-size:13px;border:1px solid #b2d8d5}
.dt td{padding:3px 4px;text-align:center;border:1px solid #ccc;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st{font-size:12px;font-weight:700;margin-bottom:3px;padding-bottom:2px;border-bottom:1.5px solid #b2d8d5}
.ct{width:55%;margin-left:auto;margin-bottom:10px;border-collapse:collapse;font-size:13px}
.ct td,.ct th{border:1px solid #ccc;padding:2px 6px}.ct td:first-child{font-weight:600;color:#333}.ct td:nth-child(2){text-align:center;color:#555}.ct td:last-child{text-align:right}
.ct .tr th{background:#e8f5f4;color:#1a5550;text-align:right;padding:3px 6px;font-size:14px;border:1px solid #b2d8d5;font-weight:700}
.sg{margin-top:16px;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;text-align:center}
.sb{font-size:12.5px;line-height:1.5}.sl{border-top:1px solid #555;padding-top:24px;margin-top:40px}.sn{font-weight:600}.sr{color:#555}
.dpd{text-align:right;font-size:9px;color:#777;margin-bottom:3px}
`)}</style>
<div class="dw">
  <div class="dpd">วันที่พิมพ์: ${pd}</div>
  <div style="text-align:right;font-size:12px;margin-bottom:4px">เลขที่เอกสาร: ${escHtml(plan.doc_no || "(ยังไม่ออกเลข)")}<br>Version: v${plan.version || 1}</div>
  <hr style="margin:4px 0;">
  <div class="dc"><div class="cn">บริษัท เอิร์นนี่ แอดวานซ์ จำกัด</div><div class="tt">แผนการเดินทางและเบิกทดลองจ่าย ๑</div></div>
  <hr class="dv">
  <div class="dm">
    <div class="dmc"><div><span class="ml">พนักงานขาย :</span>${emp}</div><div><span class="ml">เขตการขาย :</span>${area}</div></div>
    <div class="dmc"><div><span class="ml">ระหว่างวันที่ :</span>${fd(plan.start_date)}</div><div><span class="ml">ถึงวันที่ :</span>${fd(plan.end_date)}</div><div><span class="ml">จำนวน :</span>${distinctTripDays(rows)} วัน</div></div>
  </div>
  <table class="dt"><thead><tr><th style="width:11%">ว/ด/ป</th><th style="width:13%">จากจังหวัด</th><th style="width:13%">ไปจังหวัด</th><th style="width:18%">ร้านค้า 1</th><th style="width:18%">ร้านค้า 2</th><th style="width:15%">ร้านค้า 3</th><th style="width:12%">หมายเหตุ</th></tr></thead><tbody>${tRows}</tbody></table>
  <div class="st">สรุปค่าใช้จ่าย</div>
  <table class="ct">
    <tr><td>เบี้ยเลี้ยง</td><td>${fmtMoney(ar)} × ${ad} วัน</td><td>${fmtMoney(ta)} บาท</td></tr>
    <tr><td>ค่าที่พัก</td><td>${fmtMoney(hr)} × ${hn} คืน</td><td>${fmtMoney(th)} บาท</td></tr>
    <tr><td>อื่น ๆ</td><td>–</td><td>${fmtMoney(oc)} บาท</td></tr>
    <tr class="tr"><th colspan="2">รวมเบิกทั้งหมด</th><th>${fmtMoney(gt)} บาท</th></tr>
  </table>
  <div class="sg">
    <div class="sb"><div class="sl"><div class="sn">(${emp})</div><div class="sr">พนักงานขาย</div></div></div>
    <div class="sb"><div class="sl"><div class="sn">(.............................................)</div><div class="sr">ผจก.ฝ่ายขาย</div></div></div>
    <div class="sb"><div class="sl"><div class="sn">(.............................................)</div><div class="sr">ฝ่ายบัญชี</div></div></div>
    <div class="sb"><div class="sl"><div class="sn">(.............................................)</div><div class="sr">ผู้อนุมัติ</div></div></div>
  </div>
</div></div>`;
}

function actualDoc(d, plan) {
  const rows = (Array.isArray(d.rows) ? d.rows : []).slice().sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));
  const p = periodOf(rows);
  const ar = Number(d.allowance_rate) || 0, ad = Number(d.allowance_days) || 0, hr = Number(d.hotel_rate) || 0, hn = Number(d.hotel_nights) || 0, oc = Number(d.other_cost) || 0;
  const ta = ar * ad, th = hr * hn, gt = ta + th + oc;
  const today = new Date().toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric" });
  const planRef = d.ref_plan_id ? `<div><span class="ml">อ้างอิงแผน :</span>${plan ? escHtml(planLabel(plan)) : escHtml(String(d.ref_plan_id).slice(0, 8)) + "…"}</div>` : "";
  let cmp = "";
  if (plan) {
    const adv = planAdvance(plan), diff = adv - gt;
    cmp = `<tr><td>เบิกล่วงหน้า (ตามแผน)</td><td>–</td><td>${fmtMoney(adv)} บาท</td></tr>
    <tr class="tr"><th colspan="2">${diff > 0 ? "คืนบริษัท" : diff < 0 ? "เบิกเพิ่ม" : "ส่วนต่าง"}</th><th>${fmtMoney(Math.abs(diff))} บาท</th></tr>`;
  }
  const tRows = rows.map((r, i) => `<tr${i % 2 ? ' style="background:#f7f9fb"' : ""}><td>${formatDateTH(r.date)}</td><td style="text-align:left;padding-left:6px">${escHtml(r.route || "-")}</td><td style="text-align:left;padding-left:4px">${escHtml(r.note || "")}</td></tr>`).join("");
  return `<div class="td-actual">
<style>${scope(".td-actual", `
.dw{font-family:'Kanit',sans-serif;font-size:11px;color:#1a1a1a;line-height:1.35}
.dc{text-align:center;margin-bottom:2px}.dc .cn{font-size:18px;font-weight:700}.dc .tt{font-size:14px;font-weight:600;margin-top:1px}
hr.dv{border:none;border-top:1.5px solid #1a1a1a;margin:4px 0 8px}
.dpd{text-align:right;font-size:9px;color:#777;margin-bottom:3px}
.dm{display:grid;grid-template-columns:1fr 1fr;border:1px solid #999;border-radius:3px;margin-bottom:8px;overflow:hidden}
.dmc{padding:4px 10px;font-size:14px;line-height:1.6}.dmc:first-child{border-right:1px solid #999}
.ml{font-weight:700;color:#444;margin-right:3px}
.dt{width:100%;border-collapse:collapse;margin-bottom:8px;font-size:10px;table-layout:fixed}
.dt th{background:#e8f5f4;color:#1a5550;padding:4px 4px;text-align:center;border:1px solid #b2d8d5;font-size:14px;font-weight:700}
.dt td{padding:3px 4px;border:1px solid #ccc;text-align:center;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st{font-size:11px;font-weight:700;margin-bottom:3px;padding-bottom:2px;border-bottom:1.5px solid #1a6b64;display:flex;align-items:center;gap:4px}
.st::before{content:'';display:inline-block;width:3px;height:12px;background:#3FB7AE;border-radius:2px}
.ct{width:50%;margin-left:auto;margin-bottom:10px;border-collapse:collapse;font-size:14px}
.ct td,.ct th{border:1px solid #ccc;padding:2px 6px}.ct td:first-child{font-weight:600;color:#333}.ct td:nth-child(2){text-align:center;color:#555}.ct td:last-child{text-align:right}
.ct .tr th{background:#e8f5f4;color:#1a5550;text-align:right;padding:3px 6px;font-size:14px;border:1px solid #b2d8d5;font-weight:700}
.sg{margin-top:16px;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;text-align:center}
.sb{font-size:12.5px;line-height:1.5}.sl{border-top:1px solid #555;padding-top:24px;margin-top:40px}
.sn{font-weight:600}.sr{color:#555}
`)}</style>
<div class="dw">
  <div class="dpd">วันที่พิมพ์: ${today}</div>
  <div class="dc"><div class="cn">บริษัท เอิร์นนี่ แอดวานซ์ จำกัด</div><div class="tt">ใบเดินทางจริงและเคลียร์ค่าใช้จ่าย ๒</div></div>
  <hr class="dv">
  <div class="dm"><div class="dmc"><div><span class="ml">พนักงานขาย :</span>${escHtml(d.user_name || "-")}</div><div><span class="ml">เขตการขาย :</span>${escHtml(d.zone || "-")}</div>${planRef}</div><div class="dmc"><div><span class="ml">ระหว่างวันที่ :</span>${formatDateTH(p.start || d.start_date)}</div><div><span class="ml">ถึงวันที่ :</span>${formatDateTH(p.end || d.end_date)}</div><div><span class="ml">จำนวน :</span>${p.days} วัน</div></div></div>
  <table class="dt"><thead><tr><th style="width:15%">ว/ด/ป</th><th style="width:65%">เส้นทางจริง</th><th style="width:20%">หมายเหตุ</th></tr></thead><tbody>${tRows || '<tr><td colspan="3" style="text-align:center;color:#999;padding:10px">ไม่มีข้อมูล</td></tr>'}</tbody></table>
  <div class="st">สรุปค่าใช้จ่าย</div>
  <table class="ct">
    <tr><td>เบี้ยเลี้ยง</td><td>${fmtMoney(ar)} × ${ad} วัน</td><td>${fmtMoney(ta)} บาท</td></tr>
    <tr><td>ค่าที่พัก</td><td>${fmtMoney(hr)} × ${hn} คืน</td><td>${fmtMoney(th)} บาท</td></tr>
    <tr><td>อื่นๆ</td><td style="text-align:center">–</td><td>${fmtMoney(oc)} บาท</td></tr>
    <tr class="tr"><th colspan="2">รวมค่าใช้จ่ายจริง</th><th style="font-size:14px">${fmtMoney(gt)} บาท</th></tr>
    ${cmp}
  </table>
  <div class="sg">
    <div class="sb"><div class="sl"><div class="sn">(${escHtml(d.user_name || " - ")})</div><div class="sr">พนักงานขาย</div></div></div>
    <div class="sb"><div class="sl"><div class="sn">(...............................................................)</div><div class="sr">ผจก.ฝ่ายขาย</div></div></div>
    <div class="sb"><div class="sl"><div class="sn">(...............................................................)</div><div class="sr">ฝ่ายบัญชี</div></div></div>
    <div class="sb"><div class="sl"><div class="sn">(...............................................................)</div><div class="sr">ผู้อนุมัติ</div></div></div>
  </div>
</div></div>`;
}

function printPage(body, title, autoPrint) {
  return `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${escHtml(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Kanit:wght@300;400;500;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}html,body{width:100%;background:#fff;font-family:'Kanit',sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.print-wrap{width:190mm;margin:0 auto;padding:10mm 0}
.no-print{text-align:center;padding:12px;background:#f8fafc;border-bottom:1px solid #e2e8f0}
.no-print button{font-family:'Kanit',sans-serif;font-size:15px;font-weight:600;padding:12px 28px;margin:4px;border-radius:10px;cursor:pointer;border:none;color:#fff;min-width:150px}
.no-print p{font-size:12px;color:#64748b;margin-top:6px}
.b1{background:#15803d}.b2{background:#64748b}.page-break{break-after:page;page-break-after:always}
@media print{@page{size:A4 portrait;margin:10mm}html,body{width:210mm}.print-wrap{padding:0}.no-print{display:none!important}}
.dt th,.ct .tr th{-webkit-print-color-adjust:exact;print-color-adjust:exact}
</style></head><body>
<div class="no-print"><button class="b1" onclick="window.print()">พิมพ์ / Save as PDF</button><button class="b2" onclick="window.close()">ปิด</button><p>เลือก "Save as PDF" ในหน้าพิมพ์ เพื่อเก็บเป็นไฟล์ PDF</p></div>
${body}
${autoPrint ? `<script>document.fonts.ready.then(function(){setTimeout(function(){window.print()},400)});<\/script>` : ""}
</body></html>`;
}
function openPrintWindow(html) {
  const w = window.open("", "_blank");
  if (w) { w.document.open(); w.document.write(html); w.document.close(); return; }
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

function print(docs, opt = {}) {
  const list = docs.filter(Boolean);
  const body = list.map((h, i) => `<div class="print-wrap${i < list.length - 1 ? " page-break" : ""}">${h}</div>`).join("");
  openPrintWindow(printPage(body, opt.title || "เอกสาร", !!opt.auto));
}

return { plan: planDoc, actual: actualDoc, print, escHtml, fmtMoney, planRowsOf, planAdvance, expenseTotal, planLabel };
})();
