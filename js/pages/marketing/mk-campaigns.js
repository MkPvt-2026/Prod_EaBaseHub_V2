// =====================================================
// mk-campaigns.js — แคมเปญสะสมยอด ฝั่งผู้จัดการ (25 ธ.ค. 69)
//   รายการ · สร้าง/แก้ (สินค้า ขั้น เขต ร้านที่มีส่วนลดเดิม) · ดูยอดทุกร้าน
//   บันทึกผ่าน camp_save (sql/migrations/031) · กติกาขั้นอยู่ที่ js/components/campaign-core.js
// =====================================================
(function () {
  "use strict";
  const C = EaCampaign, $ = (id) => document.getElementById(id), { esc, num } = C;
  const UNITS = ["ม้วน", "กระสอบ", "ผืน", "ใบ", "เส้น", "ชิ้น", "กก."];
  const KIND = { pct: "ลดเพิ่ม %", baht: "ลดเพิ่ม บาท", free: "แถม", price: "ราคาพิเศษ" };
  const STATUS = { draft: ["แบบร่าง", "draft"], open: ["เปิดอยู่", "open"], wait: ["รอวันเริ่ม", "none"], ended: ["จบแล้ว", "none"] };
  const FILTER = { all: "ทั้งหมด", open: "เปิดอยู่", draft: "แบบร่าง", ended: "จบแล้ว" };
  const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  let list = [], last = null, filter = "all";
  let f = null, before = "", editing = null;  // f = ค่าในฟอร์ม · before = ค่าตอนเปิดฟอร์ม
  let catalog = null, picking = null, chosen = new Map();

  const stateOf = (c) => (c.status === "draft" ? "draft" : c.ended ? "ended" : c.start_date > C.today() ? "wait" : "open");
  const inFilter = (c, k) => k === "all" || stateOf(c) === k || (k === "open" && stateOf(c) === "wait");
  const keyOf = (p) => `${p.code}|${C.norm(p.name)}`;

  let toastTimer = 0;
  function toast(text, bad) {
    document.querySelector(".ma-toast")?.remove();
    const el = document.createElement("div");
    el.className = "ma-toast" + (bad ? " is-error" : "");
    el.setAttribute("role", bad ? "alert" : "status");
    el.textContent = text;
    document.body.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), bad ? 6000 : 3000);
  }
  function show(id) { ["mcList", "mcView", "mcForm"].forEach((k) => { $(k).hidden = k !== id; }); window.scrollTo(0, 0); }

  // ---------- รายการ ----------
  async function load() {
    try {
      const d = await C.rpc("camp_list");
      list = d.items; last = d.last;
      draw();
    } catch (e) {
      console.error(e);
      $("mcTable").hidden = true; $("mcMsg").hidden = false;
      $("mcMsg").innerHTML = `โหลดไม่สำเร็จ: ${esc(e.message)}<br><button type="button" class="ma-btn" data-retry>ลองใหม่</button>`;
    }
  }
  function draw() {
    $("mcSeg").innerHTML = Object.entries(FILTER).map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${k === filter}">${t} <small>${list.filter((c) => inFilter(c, k)).length}</small></button>`).join("");
    const rows = list.filter((c) => inFilter(c, filter));
    $("mcRows").innerHTML = rows.map((c) => {
      const st = stateOf(c), [t, cls] = STATUS[st];
      return `<tr data-id="${c.id}"><td><div class="ma-tx"><b>${esc(c.name)}</b><small>${C.period(c)}${st === "open" ? ` · ${C.left(c)}` : ""}</small></div></td>
        <td class="mc-c1"><span class="ma-st is-${cls}">${t}</span></td><td class="mc-c2">${st === "draft" ? "-" : `${c.joined} ร้าน`}</td>
        <td class="mc-c3">${st === "draft" ? '<button type="button" class="ma-btn" data-act="del">ลบ</button>' : '<button type="button" class="ma-btn" data-act="view">ดูยอด</button>'} ${st === "open" || st === "wait" ? '<button type="button" class="ma-btn" data-act="close">ปิด</button> ' : ""}<button type="button" class="ma-btn" data-act="edit">แก้</button></td></tr>`;
    }).join("");
    $("mcTable").hidden = !rows.length;
    $("mcMsg").hidden = !!rows.length;
    $("mcMsg").textContent = list.length ? "ไม่มีแคมเปญในกลุ่มนี้" : "ยังไม่มีแคมเปญ กด \"สร้างแคมเปญ\" เพื่อเริ่ม";
  }
  async function act(kind, c, btn) {
    if (kind === "edit") return openForm(c);
    if (kind === "view") return view(c);
    const del = kind === "del";
    if (!(await eaConfirm(del ? `ลบแบบร่างนี้?\n${c.name}\nลบแล้วกู้คืนไม่ได้` : `ปิดแคมเปญนี้?\n${c.name}\nประสานงานขายจะเพิ่มร้านไม่ได้ และแถบในหน้าคีย์ใบจะหายไป เปิดใหม่ได้จากปุ่มแก้`, { type: del ? "danger" : "warning", okText: del ? "ลบ" : "ปิดแคมเปญ" }))) return;
    await eaBusy.run(btn, "", async () => {
      try {
        if (del) await C.rpc("camp_delete", { p_id: c.id });
        else await C.rpc("camp_save", { p_id: c.id, p: { ...c, status: "closed" } });
        toast(del ? "ลบแบบร่างแล้ว" : "ปิดแคมเปญแล้ว");
        await load();
      } catch (e) { console.error(e); toast("ทำรายการไม่สำเร็จ: " + e.message, true); }
    });
  }

  // ---------- ดูยอดทุกร้าน ----------
  async function view(c) {
    show("mcView");
    $("mcViewT").textContent = c.name;
    const box = $("mcViewBox");
    box.innerHTML = '<div class="ma-msg">กำลังโหลด...</div>';
    try {
      const d = await C.rpc("camp_shops", { p_id: c.id });
      const rows = d.rows.filter((r) => r.status === "joined"), no = d.rows.filter((r) => r.status === "declined").length;
      box.innerHTML = `<header>${C.period(c)} (${C.left(c)})${last ? ` · นับจากบิล Express ถึง ${C.day(last)}` : ""}<br>เข้าแล้ว ${rows.length} ร้าน · ไม่เข้า ${no} ร้าน · ยังไม่เลือก ${d.rows.length - rows.length - no} ร้าน${C.rules(c)}</header>`
        + (rows.length ? C.table(c, rows) : '<div class="ma-msg">ยังไม่มีร้านที่เข้าแคมเปญ</div>');
    } catch (e) { console.error(e); box.innerHTML = `<div class="ma-msg">โหลดไม่สำเร็จ: ${esc(e.message)}</div>`; }
  }

  // ---------- ฟอร์ม ----------
  const radio = (n, v) => { const el = document.querySelector(`input[name="${n}"][value="${v}"]`); if (el) el.checked = true; };
  const newStep = (zone) => ({ zone, min: "", kind: "pct", value: "", per: "" });

  function openForm(c) {
    editing = c || null;
    const v = c || {};
    f = {
      products: v.products || [], also: v.also_products || [],
      steps: (v.steps || []).map((s) => ({ ...s })), old: (v.old_rules || []).map((r) => ({ ...r })),
    };
    if (!f.steps.length) f.steps = [newStep("all"), newStep("all")];
    $("mcFormT").textContent = c ? "แก้แคมเปญ" : "สร้างแคมเปญ";
    const live = c && c.status === "open";
    $("mcDraft").hidden = !!c && c.status !== "draft"; // เปิดไปแล้วไม่กลับเป็นแบบร่าง ใช้ "ปิด" แทน
    $("mcOpen").textContent = live ? "บันทึก" : c && c.status === "closed" ? "เปิดอีกครั้ง" : "เปิดแคมเปญ";
    $("mcName").value = v.name || "";
    $("mcStart").value = v.start_date || C.today();
    $("mcEnd").value = v.end_date || "";
    const unit = v.unit || UNITS[0];
    $("mcUnit").innerHTML = [...new Set([...UNITS, unit])].map((u) => `<option>${esc(u)}</option>`).join("");
    $("mcUnit").value = unit;
    $("mcKg").value = v.kg_per_unit ?? "";
    $("mcMetro").checked = !!v.bkk_metro;
    radio("mode", v.count_mode || "sum"); radio("apply", v.apply_from || ""); radio("zone", v.split_zone ? "split" : "all");
    document.querySelectorAll("#mcForm .is-bad").forEach((el) => el.classList.remove("is-bad"));
    drawForm();
    before = JSON.stringify(collect());
    show("mcForm");
    if (!c) $("mcName").focus();
  }
  const val = (n) => document.querySelector(`input[name="${n}"]:checked`)?.value ?? "";

  function drawForm() {
    const unit = $("mcUnit").value, split = val("zone") === "split";
    $("mcKg").closest("label").hidden = C.isKg(unit);
    $("mcKgT").textContent = `1 ${unit} หนักกี่ กก.`;
    $("mcMetroBox").hidden = !split;
    $("mcModeHint").hidden = val("mode") !== "order";
    [["products", f.products, "เลือกสินค้า"], ["also", f.also, "ไม่มี"]].forEach(([k, l, none]) => {
      const b = document.querySelector(`[data-pick="${k}"]`);
      b.classList.toggle("is-none", !l.length);
      b.firstElementChild.textContent = l.length ? `${l.length} รายการ · ${l.map((p) => p.name).join(", ")}` : none;
    });
    const zones = split ? [["bkk", "กทม."], ["up", "ต่างจังหวัด"]] : [["all", "ขั้นส่วนลด"]];
    $("mcSteps").innerHTML = zones.map(([z, t]) => `<div class="mc-set"><h3>${t}</h3>
      <div class="mc-r is-h"><span>ครบ (${esc(unit)})</span><span>ได้</span><span>เท่าไร</span><span>หน่วย</span></div>
      ${f.steps.map((s, i) => (s.zone !== z ? "" : `<div class="mc-r" data-i="${i}">
        <input type="number" class="ma-in" data-k="min" min="0" step="any" inputmode="decimal" aria-label="ครบกี่${esc(unit)}" value="${esc(s.min)}" />
        <select class="ma-in" data-k="kind" aria-label="ได้">${Object.entries(KIND).map(([k, n]) => `<option value="${k}"${k === s.kind ? " selected" : ""}>${n}</option>`).join("")}</select>
        <input type="number" class="ma-in" data-k="value" min="0" step="any" inputmode="decimal" aria-label="เท่าไร" value="${esc(s.value)}" />
        ${perField(s, unit)}
        <button type="button" class="ma-ib" data-rm aria-label="ลบขั้น">${X}</button></div>`)).join("")}
      <button type="button" class="mc-add" data-add="${z}">+ เพิ่มขั้น</button></div>`).join("");
    const mins = [...new Set(f.steps.map((s) => Number(s.min)).filter(Boolean))].sort((a, b) => a - b);
    $("mcOld").innerHTML = (f.old.length ? '<div class="mc-r is-old is-h"><span>มีอยู่ (%)</span><span>ได้เฉพาะ</span><span>ลดเพิ่ม (%)</span></div>' : "") + f.old.map((r, i) => {
      const opts = [...new Set([...mins, Number(r.min)].filter(Boolean))].sort((a, b) => a - b);
      return `<div class="mc-r is-old" data-o="${i}">
        <input type="number" class="ma-in" data-k="old" min="0" step="any" inputmode="decimal" aria-label="มีส่วนลดอยู่กี่ %" value="${esc(r.old)}" />
        <select class="ma-in" data-k="min" aria-label="ได้เฉพาะขั้น"><option value="">เลือกขั้น</option>${opts.map((m) => `<option value="${m}"${m === Number(r.min) ? " selected" : ""}>ขั้น ${num(m)}</option>`).join("")}</select>
        <input type="number" class="ma-in" data-k="pct" min="0" step="any" inputmode="decimal" aria-label="ลดเพิ่มกี่ %" value="${esc(r.pct)}" />
        <button type="button" class="ma-ib" data-rm aria-label="ลบเงื่อนไข">${X}</button></div>`;
    }).join("");
  }
  // หน่วยของสิ่งที่ได้: % ไม่ต้องใส่ · ลดบาทเลือกต่อหน่วยหรือต่อ กก. · แถม/ราคาพิเศษ พิมพ์เองได้ เช่น "ม้วน 50% ดำ"
  function perField(s, unit) {
    if (s.kind === "pct") return '<input type="text" class="ma-in" value="%" disabled aria-label="หน่วย" />';
    if (s.kind === "baht") return `<select class="ma-in" data-k="per" aria-label="หน่วย">${[...new Set([unit, "กก."])].map((u) => `<option value="${u === unit ? "" : u}"${(s.per || "") === (u === unit ? "" : u) ? " selected" : ""}>บาท / ${esc(u)}</option>`).join("")}</select>`;
    return `<input type="text" class="ma-in" data-k="per" maxlength="40" aria-label="หน่วย" placeholder="${s.kind === "price" ? "บาท / " : ""}${esc(unit)}" value="${esc(s.per)}" />`;
  }

  function collect() {
    const split = val("zone") === "split", n = (v) => (v === "" || v == null ? null : Number(v));
    return {
      name: $("mcName").value.trim(), start_date: $("mcStart").value, end_date: $("mcEnd").value,
      count_mode: val("mode"), apply_from: val("apply"), unit: $("mcUnit").value, kg_per_unit: C.isKg($("mcUnit").value) ? "" : $("mcKg").value,
      split_zone: split, bkk_metro: split && $("mcMetro").checked, products: f.products, also_products: f.also,
      steps: f.steps.filter((s) => (split ? s.zone !== "all" : s.zone === "all") && (s.min !== "" || s.value !== ""))
        .map((s) => ({ zone: s.zone, min: n(s.min), kind: s.kind, value: n(s.value), per: s.kind === "pct" ? "" : String(s.per || "").trim() })),
      old_rules: f.old.filter((r) => r.old !== "" || r.min !== "" || r.pct !== "").map((r) => ({ old: n(r.old), min: n(r.min), pct: n(r.pct) })),
    };
  }

  // ตรวจก่อนบันทึก → ข้อความแรกที่ต้องแก้ (แบบร่างต้องมีแค่ชื่อกับวันที่)
  function problem(d, draft) {
    const bad = (el, msg) => { if (el) { el.classList.add("is-bad"); el.focus(); } return msg; };
    document.querySelectorAll("#mcForm .is-bad").forEach((el) => el.classList.remove("is-bad"));
    if (!d.name) return bad($("mcName"), "ใส่ชื่อแคมเปญก่อน");
    if (!d.start_date) return bad($("mcStart"), "เลือกวันเริ่มก่อน");
    if (!d.end_date) return bad($("mcEnd"), "เลือกวันสิ้นสุดก่อน");
    if (d.end_date < d.start_date) return bad($("mcEnd"), "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม");
    if (d.kg_per_unit !== "" && !(Number(d.kg_per_unit) > 0)) return bad($("mcKg"), "น้ำหนักต้องมากกว่า 0");
    if (draft) return "";
    if (!d.products.length) return bad(document.querySelector('[data-pick="products"]'), "เลือกสินค้าที่ได้ส่วนลดก่อน");
    for (const z of d.split_zone ? ["bkk", "up"] : ["all"]) {
      if (!d.steps.some((s) => s.zone === z)) return bad(document.querySelector(`[data-add="${z}"]`).parentElement.querySelector("input"), z === "all" ? "ใส่ขั้นส่วนลดอย่างน้อย 1 ขั้น" : `ใส่ขั้นของ ${z === "bkk" ? "กทม." : "ต่างจังหวัด"} อย่างน้อย 1 ขั้น`);
    }
    const i = f.steps.findIndex((s) => (d.split_zone ? s.zone !== "all" : s.zone === "all") && (s.min !== "" || s.value !== "") && !(Number(s.min) > 0 && Number(s.value) > 0));
    if (i >= 0) return bad(document.querySelector(`[data-i="${i}"] [data-k="${Number(f.steps[i].min) > 0 ? "value" : "min"}"]`), "ขั้นนี้ยังใส่ไม่ครบ");
    if (d.old_rules.some((r) => !(r.old > 0 && r.min > 0 && r.pct > 0))) return bad($("mcOld").querySelector("input"), "เงื่อนไขร้านที่มีส่วนลดอยู่แล้วยังใส่ไม่ครบ");
    return "";
  }

  async function save(status, btn) {
    const d = collect(), msg = problem(d, status === "draft");
    if (msg) { toast(msg, true); return; }
    // สินค้าที่ Express ขายเป็น กก. แต่ยังไม่ใส่น้ำหนัก → ยอดจะเป็น 0
    const kg = [...d.products, ...d.also_products].filter((p) => C.isKg(p.unit)).length;
    if (status !== "draft" && kg && !C.isKg(d.unit) && d.kg_per_unit === "" && !(await eaConfirm(`ยังไม่ได้ใส่ว่า 1 ${d.unit} หนักกี่ กก.\nมีสินค้า ${kg} รายการที่ Express ขายเป็น กก. ยอดของสินค้าเหล่านี้จะยังไม่ถูกนับ ใส่ทีหลังได้`, { type: "warning", okText: "เปิดเลย", cancelText: "กลับไปใส่" }))) { $("mcKg").focus(); return; }
    await eaBusy.run(btn, "กำลังบันทึก...", async () => {
      try {
        await C.rpc("camp_save", { p_id: editing ? editing.id : null, p: { ...d, status } });
        toast(status === "draft" ? "บันทึกแบบร่างแล้ว" : editing && editing.status === "open" ? "บันทึกแล้ว" : "เปิดแคมเปญแล้ว ประสานงานขายเลือกร้านได้เลย");
        f = null;
        show("mcList");
        await load();
      } catch (e) { console.error(e); toast("บันทึกไม่สำเร็จ: " + e.message, true); }
    });
  }
  async function cancel() {
    if (JSON.stringify(collect()) !== before && !(await eaConfirm("ออกโดยไม่บันทึก?\nข้อมูลที่แก้ไว้จะหายไป", { type: "warning", okText: "ออกเลย", cancelText: "กลับไปแก้" }))) return;
    f = null;
    show("mcList");
  }

  // ---------- เลือกสินค้า ----------
  async function openPicker(k) {
    picking = k;
    document.querySelector(".ma-toast")?.remove();
    chosen = new Map(f[k].map((p) => [keyOf(p), p]));
    $("mcPickT").textContent = k === "products" ? "สินค้าที่ได้ส่วนลด" : "สินค้าอื่นที่นับยอดรวมได้ แต่ไม่ลด";
    $("mcQ").value = "";
    $("mcItems").innerHTML = '<div class="ma-msg">กำลังโหลดสินค้า...</div>';
    $("mcAll").hidden = true; $("mcPickN").textContent = "";
    $("mcOv").hidden = false; $("mcMain").inert = true;
    $("mcQ").focus();
    try {
      catalog = catalog || await C.rpc("camp_products");
      drawPicker();
    } catch (e) { console.error(e); $("mcItems").innerHTML = `<div class="ma-msg">โหลดสินค้าไม่สำเร็จ: ${esc(e.message)}</div>`; }
  }
  function found() {
    const words = C.norm($("mcQ").value).split(" ").filter(Boolean);
    const other = new Set(f[picking === "products" ? "also" : "products"].map(keyOf)); // เลือกไว้อีกช่องแล้ว
    const have = new Set(catalog.map(keyOf));
    return [...[...chosen.values()].filter((p) => !have.has(keyOf(p))), ...catalog]
      .filter((p) => !other.has(keyOf(p)) && words.every((w) => C.norm(`${p.name} ${p.code}`).includes(w)));
  }
  function drawPicker() {
    const hit = found(), on = (p) => chosen.has(keyOf(p));
    if (!$("mcQ").value.trim()) hit.sort((a, b) => on(b) - on(a)); // ยังไม่ค้น: ที่เลือกแล้วขึ้นก่อน
    $("mcItems").innerHTML = hit.slice(0, 300).map((p) => `<label><input type="checkbox" data-key="${esc(keyOf(p))}"${on(p) ? " checked" : ""} /><span>${esc(p.name)}<br><small>${esc(p.code)}</small></span><small>${esc(p.unit || "")}</small></label>`).join("")
      + (hit.length > 300 ? `<div class="ma-msg">แสดง 300 จาก ${num(hit.length)} รายการ พิมพ์ค้นหาเพื่อกรอง</div>` : hit.length ? "" : `<div class="ma-msg">${catalog.length ? "ไม่พบสินค้าที่ค้นหา" : "ยังไม่มียอดขายที่นำเข้าจาก Express"}</div>`);
    pickCount(hit);
  }
  function pickCount(hit = found()) {
    const all = hit.length && hit.every((p) => chosen.has(keyOf(p)));
    $("mcAll").hidden = !hit.length || !$("mcQ").value.trim();
    $("mcAll").textContent = all ? "เอาออกทั้งหมดที่ค้นเจอ" : `เลือกทั้ง ${num(hit.length)} รายการ`;
    $("mcPickN").textContent = `เลือกแล้ว ${chosen.size} รายการ`;
  }
  function closePicker() { $("mcOv").hidden = true; $("mcMain").inert = false; document.querySelector(`[data-pick="${picking}"]`)?.focus(); }

  // ---------- ปุ่ม ----------
  $("mcNew").addEventListener("click", () => openForm(null));
  $("mcList").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.f) { filter = b.dataset.f; draw(); }
    if ("retry" in b.dataset) load();
    if (b.dataset.act) act(b.dataset.act, list.find((c) => c.id === b.closest("tr").dataset.id), b);
  });
  document.querySelector("[data-back]").addEventListener("click", () => show("mcList"));
  $("mcCancel").addEventListener("click", cancel);
  $("mcDraft").addEventListener("click", (e) => save("draft", e.currentTarget));
  $("mcOpen").addEventListener("click", (e) => save("open", e.currentTarget));
  $("mcForm").addEventListener("submit", (e) => e.preventDefault());
  $("mcForm").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.pick) return openPicker(b.dataset.pick);
    if (b.dataset.add) f.steps.push(newStep(b.dataset.add));
    else if ("addOld" in b.dataset) f.old.push({ old: "", min: "", pct: "" });
    else if ("rm" in b.dataset) {
      const r = b.closest(".mc-r");
      if (r.dataset.i) f.steps.splice(Number(r.dataset.i), 1); else f.old.splice(Number(r.dataset.o), 1);
    } else return;
    drawForm();
    if (b.dataset.add) [...document.querySelectorAll(`[data-add="${b.dataset.add}"]`)].pop().parentElement.querySelector(".mc-r:last-of-type input").focus();
  });
  const onField = (e) => {
    e.target.classList.remove("is-bad");
    const r = e.target.closest(".mc-r"), k = e.target.dataset.k;
    if (r && k) (r.dataset.i ? f.steps[Number(r.dataset.i)] : f.old[Number(r.dataset.o)])[k] = e.target.value;
  };
  $("mcForm").addEventListener("input", onField);
  $("mcForm").addEventListener("change", (e) => {
    onField(e);
    if (e.target.name === "zone") { // สลับแยกเขต: ยกขั้นที่ใส่ไว้ไปให้ ไม่ต้องพิมพ์ใหม่
      const split = e.target.value === "split";
      if (split && !f.steps.some((s) => s.zone !== "all")) ["bkk", "up"].forEach((z) => f.steps.filter((s) => s.zone === "all").forEach((s) => f.steps.push({ ...s, zone: z })));
      if (!split && !f.steps.some((s) => s.zone === "all")) f.steps.filter((s) => s.zone === "bkk").forEach((s) => f.steps.push({ ...s, zone: "all" }));
    }
    if (e.target.dataset.k === "kind") f.steps[Number(e.target.closest(".mc-r").dataset.i)].per = "";
    if (["zone", "mode"].includes(e.target.name) || e.target.id === "mcUnit" || ["kind", "min"].includes(e.target.dataset.k)) {
      // วาดใหม่แล้วคงตำแหน่งที่พิมพ์อยู่ (กด Tab จากช่อง "ครบ" ไปช่องถัดไป)
      setTimeout(() => {
        const a = document.activeElement, r = a && a.closest(".mc-r");
        const at = r && a.dataset.k ? `[data-${r.dataset.i ? "i" : "o"}="${r.dataset.i || r.dataset.o}"] [data-k="${a.dataset.k}"]` : "";
        if (!f) return;
        drawForm();
        if (at) document.querySelector(at)?.focus();
      });
    }
  });
  $("mcQ").addEventListener("input", () => catalog && drawPicker());
  $("mcItems").addEventListener("change", (e) => {
    const k = e.target.dataset.key; if (!k) return;
    if (e.target.checked) chosen.set(k, found().find((p) => keyOf(p) === k)); else chosen.delete(k);
    pickCount();
  });
  $("mcAll").addEventListener("click", () => {
    const hit = found(), all = hit.every((p) => chosen.has(keyOf(p)));
    hit.forEach((p) => (all ? chosen.delete(keyOf(p)) : chosen.set(keyOf(p), p)));
    drawPicker();
  });
  $("mcPickOk").addEventListener("click", () => { document.querySelector(`[data-pick="${picking}"]`).classList.remove("is-bad"); f[picking] = [...chosen.values()].map(({ code, name, unit }) => ({ code, name, unit })); drawForm(); closePicker(); });
  $("mcOv").addEventListener("click", (e) => { if (e.target === $("mcOv") || e.target.closest("[data-close]")) closePicker(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("mcOv").hidden) closePicker(); });
  window.addEventListener("beforeunload", (e) => { if (f && JSON.stringify(collect()) !== before) e.preventDefault(); });

  load();
})();
