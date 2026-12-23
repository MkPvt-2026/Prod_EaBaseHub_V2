// ============================================================
// importData.js — นำเข้ายอดขายจาก Express (22 ธ.ค. 69 · เขียนใหม่)
// ────────────────────────────────────────────────────────────
// 3 ขั้น: เลือกไฟล์ → ตรวจยอด → บันทึก
//   • อ่านไฟล์ด้วย express-sales-parser.js (อ่านคอลัมน์ตามหัวตาราง · เทียบยอดกับบรรทัดรวม)
//   • รับเฉพาะไฟล์ 1 วัน · ยอดไม่ตรงกับ "รวมทั้งสิ้น" = บันทึกไม่ได้
//   • อัปโหลดวันเดิมซ้ำ (เช่น ส่งออกใหม่หลังแก้บิลใน Express) → แทนที่ข้อมูลของวันนั้นทั้งวัน ยอดไม่ซ้ำ
//     ลบของเดิมก่อนแล้วนับว่าลบหมดจริง (ถ้าไม่มีสิทธิ์ลบ → หยุด ไม่บันทึก) จากนั้นบันทึกของใหม่
//   • ต้นทุน/กำไรเก็บลง sales_data ตามเดิม แต่ไม่แสดงบนหน้าจอ
// ตาราง: sales_data (ชุดคอลัมน์เดิม ไม่ต้องแก้ฐานข้อมูล) · shops (ดูว่ารหัสร้านรู้จักไหม)
// ============================================================
(function () {
  "use strict";
  const { $, esc, ymd, fromYmd, addD } = MK;
  const P = window.ExpressSalesParser;
  const TABLE = "sales_data";
  // กันบรรทัดซ้ำ: แยกตามชื่อสินค้าด้วย (sql/migrations/023) · ยังไม่ได้รัน 023 → ใช้กติกาเดิม ไม่ให้บันทึกพลาด
  const CONFLICT_OLD = "sales_code,customer_code,product_code,report_date";
  const CONFLICT_NAME = "sales_code,customer_code,product_code,product_name,unit,report_date";
  async function canSplitByName() {
    const { data, error } = await sb().rpc("sd_import_by_name");
    if (!error) return data === true;
    if (error.code === "PGRST202" || error.code === "42883") return false; // ยังไม่ได้รัน 023
    throw error;
  }
  const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const TH_WD = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
  const TH_WD_FULL = ["วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"];

  const sb = () => window.supabaseClient || window.supabase;
  const money = (v) => Number(v || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const int = (v) => Number(v || 0).toLocaleString("th-TH");
  const thDate = (s, wd) => { const d = fromYmd(s); return `${wd ? TH_WD[d.getDay()] + " " : ""}${d.getDate()} ${TH_M[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`; };
  const thDateLong = (s) => { const d = fromYmd(s); return `${d.getDate()} ${TH_M[d.getMonth()]} ${d.getFullYear() + 543}`; };
  const icon = (n) => `<span class="material-symbols-outlined">${n}</span>`;
  const pill = (cls, ic, text) => `<span class="im-pill ${cls}">${ic ? icon(ic) : ""}${esc(text)}</span>`;

  let file = null, parsed = null, existing = 0, saving = false;

  // ---------- กล่องแจ้งเตือนของระบบ (กลางจอ แทน confirm/alert ของเบราว์เซอร์) ----------
  function dialog({ icon: ic = "help", tone = "blue", title, html = "", ok = "ตกลง", cancel = "" }) {
    return new Promise((resolve) => {
      const d = document.createElement("dialog");
      d.className = "im-dlg";
      d.innerHTML = `<div class="ic ${tone}">${icon(ic)}</div><h3>${esc(title)}</h3>${html ? `<div class="msg">${html}</div>` : ""}` +
        `<div class="act">${cancel ? `<button type="button" class="btn g" data-v="0">${esc(cancel)}</button>` : ""}<button type="button" class="btn p" data-v="1">${esc(ok)}</button></div>`;
      document.body.appendChild(d);
      const done = (v) => { d.close(); d.remove(); resolve(v); };
      d.addEventListener("click", (e) => { const b = e.target.closest("button[data-v]"); if (b) done(b.dataset.v === "1"); });
      d.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
      d.showModal();
      d.querySelector('button[data-v="1"]').focus();
    });
  }

  // ---------- ขั้นตอน / มุมมอง ----------
  function show(step) {
    $("vPick").hidden = step !== 1;
    $("vCheck").hidden = step !== 2;
    $("vDone").hidden = step !== 3;
    $("bar").hidden = step !== 2;
    document.querySelectorAll("#imSteps li[data-s]").forEach((li) => {
      const s = +li.dataset.s;
      li.className = s < step || step === 3 ? "done" : s === step ? "on" : "";
      li.querySelector(".n").textContent = s < step || step === 3 ? "✓" : String(s);
    });
  }

  // ---------- 1) นำเข้าล่าสุด 14 วัน ----------
  async function loadRecent() {
    const tb = $("recent");
    const today = new Date();
    const from = ymd(addD(today, -13));
    try {
      const rows = await MK.fetchAll(() => sb().from(TABLE).select("report_date, amount_net, cost").gte("report_date", from).order("id", { ascending: true }));
      const by = new Map();
      rows.forEach((r) => {
        const d = String(r.report_date).slice(0, 10);
        const o = by.get(d) || { n: 0, amt: 0, cost: 0 };
        o.n++; o.amt += Number(r.amount_net) || 0; o.cost += Number(r.cost) || 0;
        by.set(d, o);
      });
      let html = "";
      for (let i = 0; i < 14; i++) {
        const d = ymd(addD(today, -i));
        const o = by.get(d);
        let st;
        if (!o) st = pill("gray", "", "ยังไม่นำเข้า");
        else if (Math.abs(o.amt) < 0.005 && o.cost > 0) st = pill("warn", "", "ยอดสุทธิเป็น 0 · นำเข้าใหม่");
        else st = pill("ok", "check", "นำเข้าแล้ว");
        html += `<tr><td class="nw">${thDate(d, true)}</td><td class="r">${o ? money(o.amt) : '<span class="muted">–</span>'}</td><td class="r">${o ? int(o.n) : '<span class="muted">–</span>'}</td><td>${st}</td></tr>`;
      }
      tb.innerHTML = html;
    } catch (e) {
      console.error("recent:", e);
      tb.innerHTML = `<tr><td colspan="4" class="empty">โหลดรายการไม่สำเร็จ: ${esc(e.message || e)}</td></tr>`;
    }
  }

  // ---------- เลือกไฟล์ ----------
  function setupPick() {
    const drop = $("drop"), input = $("fileInput");
    input.addEventListener("change", () => { if (input.files[0]) handleFile(input.files[0]); input.value = ""; });
    drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) handleFile(f); });
    $("btnChange").addEventListener("click", reset);
    $("btnCancel").addEventListener("click", reset);
    $("btnNext").addEventListener("click", reset);
    $("btnSave").addEventListener("click", save);
  }

  function reset() {
    if (saving) return;
    file = null; parsed = null; existing = 0;
    show(1);
    loadRecent();
  }

  async function handleFile(f) {
    file = f;
    if (!/\.csv$/i.test(f.name)) {
      parsed = { ok: false, errors: ["รองรับเฉพาะไฟล์ .CSV ที่ส่งออกจาก Express (ไม่รับ Excel)"], warnings: [], rows: [], sales: [] };
      renderCheck();
      return;
    }
    try {
      parsed = P.parse(P.decode(await f.arrayBuffer()));
    } catch (e) {
      console.error(e);
      parsed = { ok: false, errors: ["อ่านไฟล์ไม่สำเร็จ: " + (e.message || e)], warnings: [], rows: [], sales: [] };
    }
    existing = 0;
    renderCheck();
    if (parsed.ok) {
      await Promise.all([checkExisting(), checkShops()]);
    }
  }

  // ---------- 2) ตรวจยอด ----------
  function renderCheck() {
    const r = parsed;
    show(2);
    $("fName").textContent = file ? file.name : "-";
    $("fSub").textContent = (r.reportDate ? `รายงานวันที่ ${thDateLong(r.reportDate)}${r.dateTo && r.dateTo !== r.dateFrom ? " ถึง " + thDateLong(r.dateTo) : ""}` : "ไม่พบวันที่ในไฟล์") +
      (r.rows.length ? ` · อ่านได้ ${int(r.rows.length)} บรรทัดสินค้า` : "");

    const err = $("errBox");
    if (r.errors.length) {
      err.hidden = false;
      err.innerHTML = `${icon("error")}<div><b>${r.totalReport != null && !r.totalMatch && r.rows.length ? "ยอดที่อ่านได้ไม่ตรงกับรายงาน ยังบันทึกไม่ได้" : "ไฟล์นี้ยังบันทึกไม่ได้"}</b>${r.errors.map((x) => `<div>${esc(x)}</div>`).join("")}</div>`;
    } else err.hidden = true;

    // ตัวเลขสรุป (แสดงเมื่ออ่านได้ครบ)
    const okish = r.ok;
    $("kpis").hidden = !okish;
    if (okish) {
      const d = fromYmd(r.reportDate);
      $("kpis").innerHTML =
        `<div class="kp"><small>วันที่ขาย</small><b>${thDate(r.reportDate)}</b><i>${TH_WD_FULL[d.getDay()]} · 1 วัน</i></div>` +
        `<div class="kp"><small>ยอดขายสุทธิ</small><b>${money(r.total)}</b><i class="up">✓ ตรงกับ "รวมทั้งสิ้น" ในไฟล์</i></div>` +
        `<div class="kp"><small>ขายสด / เชื่อ</small><b>${int(Math.round(r.cash))} / ${int(Math.round(r.credit))}</b><i>บาท</i></div>` +
        `<div class="kp"><small>เซล · ร้าน · สินค้า</small><b>${r.sales.length} · ${r.shopCount} · ${r.productCount}</b><i id="kpShopNote">&nbsp;</i></div>`;
    }

    // ตารางเซล
    const showReport = !okish; // ตอนยอดไม่ตรง แสดงคอลัมน์ "ในรายงาน" ด้วย
    $("salesHead").innerHTML = `<tr><th>รหัส</th><th>เซล</th>${showReport ? "" : '<th class="r">ร้าน</th>'}<th class="r">บรรทัด</th><th class="r">${showReport ? "อ่านได้" : "ยอดขายสุทธิ"}</th>${showReport ? '<th class="r">ในรายงาน</th>' : ""}<th>ตรวจยอด</th></tr>`;
    $("salesBody").innerHTML = r.sales.length ? r.sales.map((s) => {
      const chk = s.match === null ? pill("gray", "", "ไม่มีบรรทัดรวม")
        : s.match ? pill("ok", "check", "ตรง") : pill("bad", "close", `ต่าง ${money(Math.abs(s.amount - s.report))}`);
      const nm = s.name === "บริษัท" ? "บริษัท (ขายหน้าร้าน)" : s.name;
      return `<tr><td class="nw">${esc(s.code)}</td><td>${esc(nm)}</td>${showReport ? "" : `<td class="r">${s.shops}</td>`}<td class="r">${s.lines}</td><td class="r">${money(s.amount)}</td>${showReport ? `<td class="r">${s.report == null ? "–" : money(s.report)}</td>` : ""}<td>${chk}</td></tr>`;
    }).join("") : `<tr><td colspan="6" class="empty">ไม่มีข้อมูลเซลในไฟล์</td></tr>`;

    // กล่องข้อความด้านขวา
    const notes = [];
    if (okish) notes.push(note("blue", "visibility_off", "ต้นทุนและกำไรเก็บไว้ในระบบ แต่ไม่แสดงบนหน้าจอ"));
    r.warnings.slice(0, 3).forEach((w) => notes.push(note("amber", "info", esc(w))));
    $("notes").innerHTML = notes.join("");
    $("notes").hidden = !notes.length;
    $("checkGrid").classList.toggle("one", !notes.length);

    // แถบล่าง
    const btn = $("btnSave");
    btn.disabled = !okish;
    btn.innerHTML = `${icon("save")}บันทึกยอดขาย`;
    $("barText").innerHTML = okish
      ? `พร้อมบันทึก <b>${int(r.rows.length)} บรรทัด</b> ของวันที่ <b>${thDate(r.reportDate)}</b> · ยอด <b>${money(r.total)}</b> บาท`
      : `<span class="dn">แก้ไขไฟล์ก่อนจึงจะบันทึกได้</span>`;
  }
  const note = (cls, ic, html) => `<div class="im-alert ${cls}">${icon(ic)}<div>${html}</div></div>`;
  function addNote(cls, ic, html, first) {
    const el = $("notes");
    el.hidden = false; $("checkGrid").classList.remove("one");
    el.insertAdjacentHTML(first ? "afterbegin" : "beforeend", note(cls, ic, html));
  }

  // วันนี้มีข้อมูลอยู่แล้วไหม
  async function checkExisting() {
    const my = parsed;
    try {
      const old = await MK.fetchAll(() => sb().from(TABLE).select("amount_net").eq("report_date", my.reportDate).order("id", { ascending: true }));
      if (my !== parsed) return;
      existing = old.length;
      const oldSum = old.reduce((a, x) => a + (Number(x.amount_net) || 0), 0);
      if (existing) addNote("amber", "event_repeat", `วันที่ ${thDate(my.reportDate)} นำเข้าไว้แล้ว ${int(existing)} บรรทัด ยอด ${money(oldSum)} บาท · บันทึกไฟล์นี้จะแทนที่ทั้งวัน (ยอดใหม่ ${money(my.total)} บาท) ยอดไม่ซ้ำ`, true);
    } catch (e) { console.warn("existing:", e); }
  }

  // รหัสร้านที่แอปยังไม่รู้จัก (shops.shop_code) — แจ้งให้รู้ ไม่บังคับ
  async function checkShops() {
    const my = parsed;
    try {
      const codes = [...new Set(my.rows.map((r) => r.customer_code).filter(Boolean))];
      if (!codes.length) return;
      const { data, error } = await sb().from("shops").select("shop_code").in("shop_code", codes);
      if (error) throw error;
      if (my !== parsed) return;
      const known = new Set((data || []).map((x) => String(x.shop_code || "").trim()));
      const unknown = codes.filter((c) => !known.has(c));
      const kp = $("kpShopNote");
      if (kp) kp.textContent = unknown.length ? `ร้านที่แอปยังไม่รู้จัก ${unknown.length} ร้าน` : "รู้จักทุกร้าน";
      if (unknown.length) {
        const nameOf = new Map(my.rows.map((r) => [r.customer_code, r.customer_name]));
        const list = unknown.slice(0, 4).map((c) => `${esc(c)} ${esc(nameOf.get(c) || "")}`).join(", ") + (unknown.length > 4 ? ` และอีก ${unknown.length - 4} ร้าน` : "");
        addNote("blue", "storefront", `ร้านที่แอปยังไม่รู้จัก ${unknown.length} ร้าน: ${list} · บันทึกยอดได้ตามปกติ ผูกร้านทีหลังได้`);
      }
    } catch (e) { console.warn("shops:", e); }
  }

  // ---------- 3) บันทึก ----------
  async function save() {
    if (!parsed || !parsed.ok || saving) return;
    const r = parsed, date = r.reportDate;
    if (existing && !(await dialog({
      icon: "event_repeat", tone: "amber", title: `แทนที่ข้อมูลวันที่ ${thDate(date)}?`,
      html: `วันนี้นำเข้าไว้แล้ว ${int(existing)} บรรทัด<br>ข้อมูลเดิมจะถูกแทนที่ด้วยไฟล์นี้ทั้งวัน ยอดไม่ซ้ำ<br><b>ยอดใหม่ ${money(r.total)} บาท</b>`,
      ok: "แทนที่ข้อมูล", cancel: "ยกเลิก",
    }))) return;
    saving = true;
    const btn = $("btnSave");
    btn.disabled = true; $("btnCancel").disabled = true; $("btnChange").disabled = true;
    const prog = (t) => { btn.innerHTML = `${icon("hourglass_empty")}${esc(t)}`; };

    const stamp = new Date();
    const base = file.name.replace(/\.[^.]+$/, ""), ext = (file.name.match(/\.([^.]+)$/) || [, "csv"])[1];
    const fname = `${base}_${date}.${ext} · ${stamp.toISOString()}`; // ไม่ซ้ำกันทุกครั้ง → ใช้แยกข้อมูลเดิมออก
    const by = (MK.user && MK.user.name) || "Unknown";
    let byName;
    try { byName = await canSplitByName(); }
    catch (e) {
      console.error("sd_import_by_name:", e);
      await dialog({ icon: "error", tone: "red", title: "บันทึกไม่สำเร็จ", html: "เชื่อมต่อฐานข้อมูลไม่ได้ ยังไม่มีข้อมูลเปลี่ยน ลองอีกครั้ง", ok: "ตกลง" });
      saving = false;
      btn.disabled = false; $("btnCancel").disabled = false; $("btnChange").disabled = false;
      return;
    }
    const CONFLICT = byName ? CONFLICT_NAME : CONFLICT_OLD;
    const rows = P.mergeDuplicates(r.rows, byName).map((x) => ({
      sales_name: x.sales_name, sales_phone: x.sales_phone, sales_code: x.sales_code,
      customer_name: x.customer_name, customer_code: x.customer_code,
      product_name: x.product_name, product_code: x.product_code,
      qty_cash: x.qty_cash, qty_credit: x.qty_credit, qty_free: x.qty_free, qty_return: x.qty_return, qty_net: x.qty_net,
      unit: x.unit,
      amount_cash: x.amount_cash, amount_credit: x.amount_credit, amount_net: x.amount_net,
      cost: x.cost, profit: x.profit, profit_percent: x.profit_percent,
      report_date: date, import_by: by, import_filename: fname,
    }));

    let deleted = false;
    try {
      // 1) ลบข้อมูลเดิมของวันนี้ก่อน แล้วตรวจว่าลบหมดจริง
      //    (ถ้าบัญชีไม่มีสิทธิ์ลบ Supabase จะไม่แจ้ง error → นับดู ถ้ายังเหลือ หยุดทันที ไม่บันทึกซ้ำ)
      prog("กำลังลบข้อมูลเดิมของวันนี้");
      const del = await sb().from(TABLE).delete().eq("report_date", date);
      if (del.error) throw del.error;
      const left = await sb().from(TABLE).select("id", { count: "exact", head: true }).eq("report_date", date);
      if (left.error) throw left.error;
      if (left.count > 0) {
        throw new Error(`ลบข้อมูลเดิมของวันที่ ${thDate(date)} ไม่ได้ (${left.count} บรรทัด) จึงยังไม่บันทึก เพื่อไม่ให้ยอดซ้ำ บัญชีนี้อาจไม่มีสิทธิ์ลบในตาราง sales_data แจ้งผู้ดูแลระบบ`);
      }
      deleted = true;
      // 2) บันทึกของใหม่ (upsert key เดิม · ถ้าตารางไม่มี unique key → insert)
      let useUpsert = true;
      const size = 500;
      for (let i = 0; i < rows.length; i += size) {
        prog(`กำลังบันทึก ${Math.min(i + size, rows.length)}/${rows.length}`);
        const batch = rows.slice(i, i + size);
        let { error } = useUpsert ? await sb().from(TABLE).upsert(batch, { onConflict: CONFLICT }) : await sb().from(TABLE).insert(batch);
        if (error && useUpsert && /42P10|ON CONFLICT|unique or exclusion/i.test(`${error.code} ${error.message}`)) {
          useUpsert = false;
          ({ error } = await sb().from(TABLE).insert(batch));
        }
        if (error) throw error;
      }
      // 3) ตรวจยอดในระบบอีกรอบ
      prog("กำลังตรวจยอดในระบบ");
      const back = await MK.fetchAll(() => sb().from(TABLE).select("amount_net").eq("report_date", date).order("id", { ascending: true }));
      const inDb = Math.round(back.reduce((a, x) => a + (Number(x.amount_net) || 0), 0) * 100) / 100;
      const same = Math.abs(inDb - r.total) <= 0.05;
      $("doneTitle").textContent = same ? `บันทึกยอดขายวันที่ ${thDate(date)} แล้ว` : `บันทึกแล้ว แต่ยอดในระบบไม่ตรงกับไฟล์`;
      $("doneSub").innerHTML = `${int(rows.length)} บรรทัด · ยอดในระบบ ${money(inDb)} บาท` + (same ? " ตรงกับรายงาน Express" + (rows.length < r.rows.length && !byName ? " · บางรุ่นที่ใช้รหัสเดียวกันถูกรวมบรรทัด (ยังไม่ได้รัน SQL 023)" : "") : ` (ไฟล์ ${money(r.total)} บาท) ลองนำเข้าไฟล์นี้อีกครั้ง หรือแจ้งผู้ดูแลระบบ`);
      document.querySelector(".im-done .ic").classList.toggle("bad", !same);
      show(3);
    } catch (e) {
      console.error("save:", e);
      await dialog({
        icon: "error", tone: "red", title: "บันทึกไม่สำเร็จ",
        html: esc(e.message || e) + (deleted ? "<br><br>ข้อมูลของวันนี้ยังไม่ครบ กดบันทึกอีกครั้ง ระบบจะลบแล้วบันทึกใหม่ทั้งวัน" : ""),
        ok: "ตกลง",
      });
      btn.disabled = false;
      btn.innerHTML = `${icon("save")}บันทึกยอดขาย`;
    } finally {
      saving = false;
      $("btnCancel").disabled = false; $("btnChange").disabled = false;
    }
  }

  // ---------- เริ่ม ----------
  setupPick();
  show(1);
  MK.shell("upload").then(loadRecent).catch((e) => { console.error(e); loadRecent(); });
})();
