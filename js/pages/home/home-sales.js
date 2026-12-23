// ======================================================
// home-sales.js — การ์ด "ยอดขายของฉัน" บนหน้าแรกของเซล (23 ธ.ค. 2569)
//
// - ซ้าย: ยอดขายเดือนนี้ (บาท) + % เทียบช่วงวันเดียวกันของเดือนก่อน
//   (เช่น 1–22 ธ.ค. เทียบ 1–22 พ.ย. · เดือนก่อนไม่มีข้อมูล = ไม่แสดง %)
// - ขวา: กราฟเส้นยอดขายรายเดือนของปีนี้ + ยอดรวมทั้งปี
// - ข้อมูลจากฟังก์ชัน my_sales_rows (sql/migrations/024) ตัวเดียวกับหน้า "ยอดขายของฉัน"
//   ฐานข้อมูลส่งมาเฉพาะยอดของรหัสเซลที่ผูกกับบัญชีนี้ · ตัวเลขจึงตรงกับหน้านั้น
// - เห็นเฉพาะตำแหน่งเซล · กดการ์ดเพื่อเปิดหน้า "ยอดขายของฉัน"
// ======================================================
(function () {
  "use strict";
  const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const $ = (id) => document.getElementById(id);
  const baht = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
  const ymd = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const parts = (s) => String(s).slice(0, 10).split("-").map(Number);

  function bangkokToday() {
    const d = new Date(Date.now() + 7 * 3600 * 1000);
    return [d.getUTCFullYear(), d.getUTCMonth() + 1];
  }

  function draw(R) {
    const [y, m] = R && R.month ? parts(R.month) : bangkokToday();
    const monthly = Array(12).fill(0);
    const mStart = ymd(y, m, 1), mEnd = ymd(y, m + 1, 0);
    const last = R && R.last_date ? String(R.last_date).slice(0, 10) : null;

    // ช่วงเปรียบเทียบ: วันที่ 1 ถึงวันล่าสุดที่มีข้อมูลของเดือนนี้ เทียบวันเดียวกันของเดือนก่อน
    const hasThisMonth = last && last >= mStart && last <= mEnd;
    const dayN = hasThisMonth ? parts(last)[2] : 0;
    const pStart = ymd(y, m - 1, 1);
    const pEnd = dayN ? (ymd(y, m - 1, dayN) < mStart ? ymd(y, m - 1, dayN) : ymd(y, m, 0)) : null;

    let thisMonth = 0, prevSame = 0, prevAny = false;
    (R && R.rows || []).forEach(([d, , , , , , amount]) => {
      const a = Number(amount) || 0;
      const [dy, dm] = parts(d);
      if (dy === y) monthly[dm - 1] += a;
      if (d >= mStart && d <= mEnd) thisMonth += a;
      if (pEnd && d >= pStart && d <= pEnd) { prevSame += a; prevAny = true; }
    });

    $("scMonth").textContent = baht(thisMonth);
    const upto = last ? `ข้อมูลถึง ${parts(last)[2]} ${MONTHS[parts(last)[1] - 1]}` : "ยังไม่มีข้อมูลยอดขาย";
    if (prevAny && prevSame > 0 && dayN) {
      const pct = Math.round(((thisMonth - prevSame) / prevSame) * 100);
      const up = pct >= 0;
      const pm = MONTHS[parts(pStart)[1] - 1];
      $("scSub").innerHTML = `<b class="${up ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(pct)}%</b> เทียบ 1–${parts(pEnd)[2]} ${pm}`;
    } else {
      $("scSub").textContent = upto;
    }

    $("scYearLbl").textContent = `ยอดขายทั้งปี ${y + 543}`;
    $("scYear").textContent = `${baht(monthly.reduce((s, x) => s + x, 0))} บาท`;

    // กราฟเส้น: แสดงเดือนที่มีข้อมูล (ตั้งแต่เดือนแรกที่มียอดจนถึงเดือนนี้)
    const firstIdx = monthly.findIndex((v) => v > 0);
    const from = firstIdx < 0 ? m - 1 : Math.min(firstIdx, m - 1);
    const max = Math.max(...monthly, 1);
    const pts = monthly.map((v, i) => [((i + 0.5) / 12) * 100, 100 - (v / max) * 88 - 4]).slice(from, m);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(" ");
    const area = pts.length > 1 ? `${line} L${pts[pts.length - 1][0].toFixed(2)} 100 L${pts[0][0].toFixed(2)} 100 Z` : "";
    const grid = [25, 50, 75].map((g) => `<line x1="0" x2="100" y1="${g}" y2="${g}" class="g"/>`).join("");
    const few = pts.length <= 1;
    $("scLine").innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${grid}${area ? `<path d="${area}" class="a"/>` : ""}${pts.length > 1 ? `<path d="${line}" class="l"/>` : ""}</svg>`
      + pts.map((p, i) => `<i class="${i === pts.length - 1 ? "now" : ""}" style="left:${p[0]}%;top:${p[1]}%" title="${MONTHS[from + i]} ${baht(monthly[from + i])} บาท"></i>`).join("")
      + (few ? `<span class="sc-note">ยังมีข้อมูลน้อย กราฟจะเต็มขึ้นเมื่อนำเข้ายอดขายเพิ่ม</span>` : "");
    $("scAx").innerHTML = MONTHS.map((t, i) => `<span class="${i === m - 1 ? "now" : ""}">${t}</span>`).join("");
  }

  async function init() {
    const card = $("homeSales");
    if (!card) return;
    for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
    try {
      const { session, profile } = typeof eaGetMyProfile === "function" ? await eaGetMyProfile() : {};
      if (!session || !profile) return;
      const role = typeof normalizeRole === "function" ? normalizeRole(profile.role) : profile.role;
      if (role !== "sales") return; // ตำแหน่งอื่นไม่แสดงการ์ดนี้

      // ดึงตั้งแต่ 1 ม.ค. ของปีนี้ (หรือ 1 วันของเดือนก่อน ถ้าเป็นเดือน ม.ค.) ถึงวันล่าสุดที่มีข้อมูล
      const [y, m] = bangkokToday();
      const from = m === 1 ? ymd(y - 1, 12, 1) : ymd(y, 1, 1);
      const { data, error } = await supabaseClient.rpc("my_sales_rows", { p_from: from, p_to: null });
      if (error) throw error;
      if (!data || !data.code) return; // ยังไม่ได้ผูกรหัสเซล → ไม่แสดงการ์ด
      draw(data);
      card.hidden = false;
    } catch (e) {
      console.warn("ยอดขายบนหน้าแรก:", e); // ยังไม่ได้รัน SQL 024 หรือโหลดไม่สำเร็จ → ไม่แสดงการ์ด
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
