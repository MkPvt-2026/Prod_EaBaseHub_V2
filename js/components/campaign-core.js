// =====================================================
// campaign-core.js — กติกาแคมเปญสะสมยอดที่ทุกหน้าใช้ร่วมกัน (25 ธ.ค. 69)
//   ผู้จัดการ (mk-campaigns.js) · ประสานงานขาย (coord-campaigns.js · coord-entry.js) · เซล (products/campaigns.js)
//   ข้อมูลมาจาก sql/migrations/031_campaigns.sql · หน้าตาอยู่ที่ css/components/campaign.css
// =====================================================
window.EaCampaign = (() => {
  "use strict";
  const MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const ZONE = { bkk: "กทม.", up: "ต่างจังหวัด" };
  const APPLY = { first: "ลดให้ตั้งแต่ชิ้นแรก", after: "ลดเฉพาะชิ้นหลังครบขั้น" };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const norm = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const isKg = (u) => ["กก", "กิโล", "กิโลกรัม", "kg"].includes(norm(u).replace(/\./g, ""));

  const day = (v) => { const [y, m, d] = String(v || "").slice(0, 10).split("-").map(Number); return d ? `${d} ${MONTH[m - 1]} ${String(y + 543).slice(-2)}` : "-"; };
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });
  const period = (c) => `${day(c.start_date)} – ${day(c.end_date)}`;
  function left(c) {
    if (c.ended) return "จบแล้ว";
    if (c.start_date > today()) return "ยังไม่เริ่ม";
    const n = Math.round((new Date(c.end_date) - new Date(today())) / 864e5);
    return n ? `เหลืออีก ${n} วัน` : "วันสุดท้าย";
  }

  // สิ่งที่ได้ในแต่ละขั้น เช่น "ลด 3%" · "ลด 20 บาท/ม้วน" · "แถม 1 ม้วน" · "ราคา 65 บาท/ม้วน"
  function reward(s, unit) {
    const v = num(s.value), per = s.per || unit;
    if (s.kind === "pct") return `ลด ${v}%`;
    if (s.kind === "baht") return `ลด ${v} บาท/${per}`;
    if (s.kind === "free") return `แถม ${v} ${per}`;
    return `ราคา ${v} บาท/${per}`;
  }

  // ขั้นที่ใช้กับร้านนี้ เรียงจากน้อยไปมาก [{min, text}] · null = ยังไม่รู้เขตของร้าน
  function stepsFor(c, zone, oldPct) {
    const rule = oldPct ? (c.old_rules || []).find((r) => Number(r.old) === Number(oldPct)) : null;
    if (rule) return [{ min: Number(rule.min), text: `ลด ${num(rule.pct)}%` }];
    if (c.split_zone && !zone) return null;
    const by = new Map();
    (c.steps || []).filter((s) => !c.split_zone || s.zone === zone).forEach((s) => {
      const k = Number(s.min);
      by.set(k, [...(by.get(k) || []), reward(s, c.unit)]);
    });
    return [...by].sort((a, b) => a[0] - b[0]).map(([min, t]) => ({ min, text: t.join(" + ") }));
  }

  // ยอดนี้อยู่ขั้นไหน → {now, next, need}
  function level(steps, qty) {
    const done = steps.filter((s) => qty >= s.min);
    const next = steps[done.length] || null;
    return { n: done.length, now: done[done.length - 1] || null, next, need: next ? Math.round((next.min - qty) * 100) / 100 : 0 };
  }

  function track(steps, qty) {
    return `<div class="cm-tk" style="grid-template-columns:repeat(${steps.length},1fr)">${steps.map((s, i) => {
      const lo = i ? steps[i - 1].min : 0;
      const f = Math.max(0, Math.min(1, (qty - lo) / (s.min - lo || 1)));
      return `<div class="${qty >= s.min ? "is-done" : ""}"><i><u style="width:${(f * 100).toFixed(1)}%"></u></i><small>${num(s.min)}</small></div>`;
    }).join("")}</div>`;
  }
  const nowPill = (steps, lv) => (lv.now
    ? `<span class="cm-pill${lv.next ? "" : " is-top"}${lv.now.text.length > 14 ? " is-long" : ""}">ขั้น ${num(lv.now.min)} · ${esc(lv.now.text)}</span>`
    : '<span class="cm-mut">ยังไม่ถึงขั้น</span>');
  const nextText = (lv, unit) => (lv.next ? `อีก ${num(lv.need)} ${esc(unit)}<small>ถึงขั้น ${num(lv.next.min)}</small>` : "ครบทุกขั้น");

  const qtyHead = (c) => (c.count_mode === "order" ? `มากสุดใน 1 วัน (${esc(c.unit)})` : `สะสม (${esc(c.unit)})`);
  const zoneOk = (r, z) => !z || r.zone === z;
  const first = (name) => String(name || "").trim().split(/\s+/)[0]; // ชื่อเซลสั้น ๆ ในตาราง
  const place = (r) => [r.province || "ไม่ระบุจังหวัด", first(r.sale)].filter(Boolean).join(" · ");
  // เหตุผลที่ยอดอาจไม่ครบ ให้คนดูรู้แทนที่จะเห็นเป็น 0 เฉย ๆ
  const warn = (r) => (!r.code ? "ยังไม่มีรหัส Express" : r.other ? `มี ${r.other} รายการหน่วยไม่ตรง ยังไม่ได้นับ` : "");

  // ตารางร้านที่เข้าแล้ว (ผู้จัดการ + ประสานงานขาย) · action(r) = ปุ่มท้ายแถว
  function table(c, rows, action) {
    return `<table class="cm-t"><thead><tr><th>ร้านที่เข้าแคมเปญ</th><th class="r">${qtyHead(c)}</th><th class="cm-w">ขั้น</th><th>ได้ตอนนี้</th><th class="r">ขั้นถัดไป</th>${action ? "<th></th>" : ""}</tr></thead><tbody>${rows.map((r) => {
      const steps = stepsFor(c, r.zone, r.old_pct), w = warn(r);
      const lv = steps && level(steps, Number(r.qty));
      return `<tr data-id="${esc(r.id)}"><td class="cm-s"><b>${esc(r.name)}</b><span>${esc(place(r))}${r.old_pct ? ` · ส่วนลดเดิม ${num(r.old_pct)}%` : ""}</span>${w ? `<em>${w}</em>` : ""}</td><td class="r"><b>${num(r.qty)}</b></td>${steps && steps.length
        ? `<td>${track(steps, Number(r.qty))}</td><td>${nowPill(steps, lv)}</td><td class="r cm-nx">${nextText(lv, c.unit)}</td>`
        : `<td colspan="3" class="cm-mut">${steps ? "ไม่มีขั้นสำหรับเขตนี้" : "ไม่รู้ว่าอยู่เขตไหน ใส่จังหวัดให้ร้านก่อน"}</td>`}${action ? `<td class="r">${action(r)}</td>` : ""}</tr>`;
    }).join("")}</tbody></table>`;
  }

  // กรอง: ขั้น ("" ทุกขั้น · "0" ยังไม่ถึงขั้น · เลข = ขั้นที่ถึงแล้ว) · เขต · คำค้น
  function filter(c, rows, { step = "", zone = "", q = "" } = {}) {
    const words = norm(q).split(" ").filter(Boolean);
    return rows.filter((r) => {
      if (!zoneOk(r, zone) || !words.every((w) => norm(`${r.name} ${r.code} ${r.province} ${r.sale}`).includes(w))) return false;
      if (step === "") return true;
      const lv = level(stepsFor(c, r.zone, r.old_pct) || [], Number(r.qty));
      return (lv.now ? lv.now.min : 0) === Number(step);
    });
  }
  const stepOptions = (c) => {
    const mins = [...new Set([...(c.steps || []), ...(c.old_rules || [])].map((s) => Number(s.min)))].sort((a, b) => a - b);
    return '<option value="">ทุกขั้น</option>' + mins.map((m) => `<option value="${m}">ถึงขั้น ${num(m)}</option>`).join("") + '<option value="0">ยังไม่ถึงขั้น</option>';
  };

  // เงื่อนไขแบบเต็ม (พับไว้ กดดูได้)
  function rules(c) {
    const set = (z) => stepsFor({ ...c, old_rules: [] }, z).map((s) => `<li>ครบ ${num(s.min)} ${esc(c.unit)} · ${esc(s.text)}</li>`).join("");
    const names = (l) => l.map((p) => esc(p.name)).join(" · ");
    return `<details class="cm-rule"><summary>ดูเงื่อนไขและสินค้าที่ร่วม</summary><div>
      ${c.split_zone ? Object.keys(ZONE).map((z) => `<p><b>${ZONE[z]}${z === "bkk" && c.bkk_metro ? " และปริมณฑล" : ""}</b></p><ul>${set(z)}</ul>`).join("") : `<ul>${set(null)}</ul>`}
      ${(c.old_rules || []).length ? `<p><b>ร้านที่มีส่วนลดอยู่แล้ว</b></p><ul>${c.old_rules.map((r) => `<li>มีอยู่ ${num(r.old)}% · ครบ ${num(r.min)} ${esc(c.unit)} ลดเพิ่ม ${num(r.pct)}%</li>`).join("")}</ul>` : ""}
      <p>${c.count_mode === "order" ? "นับทีละใบสั่ง ไม่สะสมข้ามใบ" : "สะสมทุกบิลตั้งแต่วันเริ่มแคมเปญ"} · ${APPLY[c.apply_from] || "ผู้จัดการยังไม่กำหนดว่าลดให้ชิ้นไหน"}</p>
      <p><b>สินค้าที่ได้ส่วนลด ${c.products.length} รายการ</b><br>${names(c.products)}</p>
      ${c.also_products.length ? `<p><b>นับยอดรวมได้ แต่ไม่ลด ${c.also_products.length} รายการ</b><br>${names(c.also_products)}</p>` : ""}</div></details>`;
  }

  // จำนวนจากรายการในใบสั่งขายที่นับเข้าแคมเปญ (coord-entry.js)
  function qtyOfLines(c, lines) {
    const all = [...c.products, ...c.also_products];
    const codes = new Set(all.map((p) => p.code).filter(Boolean)), names = new Set(all.map((p) => norm(p.name)));
    return lines.reduce((sum, l) => {
      if (!codes.has(String(l.express_code || "").trim()) && !names.has(norm(l.product_name))) return sum;
      const q = Number(l.qty) || 0, u = String(l.unit || "").trim();
      if (!u || u === c.unit) return sum + q;
      return isKg(u) && c.kg_per_unit ? sum + q / c.kg_per_unit : sum;
    }, 0);
  }

  async function rpc(name, args) {
    const { data, error } = await supabaseClient.rpc(name, args);
    if (error) throw new Error(/could not find|does not exist|schema cache/i.test(error.message || "") ? "ฐานข้อมูลยังไม่พร้อม ต้องรัน 031_campaigns.sql ก่อน" : error.message);
    return data;
  }

  return { esc, num, norm, isKg, day, today, period, left, reward, stepsFor, level, track, nowPill, nextText, qtyHead, first, place, warn, table, filter, stepOptions, rules, qtyOfLines, rpc };
})();
