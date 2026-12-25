// ============================================================
// mk-approvals.js — หน้า "งานอนุมัติ" (18 ธ.ค. 69)
// ────────────────────────────────────────────────────────────
// ผู้บริหาร        : คิวขั้นผู้บริหาร (รอผู้บริหาร / รอ Manager / ปิดแล้ว) · อนุมัติผ่านหน้าเอกสารผู้บริหารเดิม (executive-ApprovalDoc)
// Manager / admin : คิวคำขอ (ราคาพิเศษ + เปิดร้านใหม่) · แท็บ รออนุมัติ / ส่งผู้บริหารแล้ว / ปิดแล้ว
//                   รายละเอียด + ข้อมูลช่วยตัดสินใจ · ไม่อนุมัติ / ขอข้อมูลเพิ่ม / อนุมัติและเซ็น
// การตลาด          : คำขอของฉัน · ติดตามขั้นตอน · แก้แล้วส่งใหม่
//
// วงเงินเฉพาะบิล   : เข้าคิว Manager หลังฝ่ายบัญชีตรวจแล้ว (ลำดับสถานะดูที่ credit-limit-common.js)
//
// ใช้ข้อมูลและลำดับอนุมัติชุดเดิมทั้งหมด (ตาราง approval_requests · ไม่ต้องแก้ฐานข้อมูล)
//   Manager อนุมัติ    → request_status "pending"           status "executive_review"
//   Manager ไม่อนุมัติ → "rejected" / "manager_rejected" · ขอข้อมูลเพิ่ม → "request_more_info" / "manager_more_info"
//   ผล Manager เก็บใน payload.manager = { decision, comment, signature, by, name, at } (เหมือนหน้า *-manager-doc)
// ต้องโหลดก่อน: special-price-common.js · credit-limit-common.js · new-shop-common.js · approval-notify.js · mk-core.js
// ============================================================
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const { esc, num } = MK;
  const TYPES = [SP_TYPE, NS_TYPE];
  const CL_TYPES = [CL_TYPE, "temporary_credit_limit", "credit_limit"];
  const CL_RISK = { low: "ต่ำ", medium: "ปานกลาง", high: "สูง" };
  const DEC = {
    approved: { request_status: "pending", status: "executive_review", word: "อนุมัติและส่งต่อผู้บริหาร", short: "อนุมัติ" },
    rejected: { request_status: "rejected", status: "manager_rejected", word: "ไม่อนุมัติ", short: "ไม่อนุมัติ" },
    request_more_info: { request_status: "request_more_info", status: "manager_more_info", word: "ขอข้อมูลเพิ่ม", short: "ขอข้อมูลเพิ่ม" },
  };
  // วงเงินเฉพาะบิล: หน้าบัญชี/เซลล์ติดตามจากคอลัมน์ status
  const DEC_CL = {
    approved: { ...DEC.approved, request_status: "executive_review" },
    rejected: { ...DEC.rejected, status: "rejected" },
    request_more_info: { request_status: "revision_required", status: "revision_required", word: "ส่งกลับให้เซลแก้", short: "ส่งกลับให้แก้ไข" },
  };
  const decOf = (r) => (isCL(r) ? DEC_CL : DEC);
  // คิว: ดึงแบบเบา (ไม่ดึงลายเซ็น/รูปที่เก็บใน payload) · เปิดรายการค่อยดึงเต็ม
  const COLS = "id, request_type, request_status, status, shop_name, shop_code, province, sale_name, request_by, created_at, updated_at, approved_at, " +
    "pl_items:payload->items, pl_shop_code:payload->shop->>shop_code, pl_m_decision:payload->manager->>decision, pl_m_name:payload->manager->>name, " +
    "pl_m_comment:payload->manager->>comment, pl_m_at:payload->manager->>at, pl_pay:payload->shop_new->>pay_term, pl_climit:payload->shop_new->>credit_limit, " +
    "pl_sc_at:payload->shop_created->>at";
  const COLS_CL = "id, request_type, request_status, status, accounting_status, shop_name, shop_code, province, sale_name, request_by, created_at, updated_at, approved_at, " +
    "request_amount, current_credit_limit, accounting_verified_credit_limit, credit_remaining, accounting_checked_at, " +
    "pl_outstanding:financial_analysis->total_outstanding, pl_m_decision:payload->manager->>decision, pl_m_name:payload->manager->>name, " +
    "pl_m_comment:payload->manager->>comment, pl_m_at:payload->manager->>at";

  let me = { id: null, name: "", role: "" };
  let mode = "manager";       // manager | exec | mine
  let _all = [];
  let _team = null;           // null = ไม่จำกัด
  let _tab = "waiting", _type = "all", _q = "";
  let _sel = null;            // id ที่เลือก
  const _full = new Map();    // id → แถวเต็ม
  let _saving = false;

  // ======================================================
  // เริ่มหน้า
  // ======================================================
  document.addEventListener("DOMContentLoaded", async () => {
    const u = await MK.shell("check");
    me = { id: u.id, name: u.name, role: u.role || window.EA_ROLE || "" };
    if (!me.id) {
      try { const { data: { session } } = await supabaseClient.auth.getSession(); me.id = session && session.user.id; } catch (e) { /* ignore */ }
    }
    mode = me.role === "manager" || me.role === "admin" ? "manager" : me.role === "executive" ? "exec" : "mine";
    setupSearch();
    if (mode !== "mine") await initManager();
    else await initMine();
  });

  function setupSearch() {
    const input = document.querySelector("#apSearch input");
    if (!input) return;
    input.placeholder = mode !== "mine" ? "ค้นหาร้าน ผู้ขอ สินค้า" : "ค้นหาร้าน เลขที่";
    let t = null;
    input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { _q = input.value.trim().toLowerCase(); mode !== "mine" ? renderQueue() : renderMine(); }, 150); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
      if (e.key === "Escape") { closeDlg(); closeDrawer(); }
    });
  }

  // ======================================================
  // ตัวช่วย
  // ======================================================
  function lift(r) {
    if (!("pl_m_decision" in r)) return r;
    if ("pl_outstanding" in r) r.financial_analysis = { total_outstanding: r.pl_outstanding };
    r.payload = {
      items: Array.isArray(r.pl_items) ? r.pl_items : [],
      shop: r.pl_shop_code ? { shop_code: r.pl_shop_code } : null,
      manager: r.pl_m_decision ? { decision: r.pl_m_decision, name: r.pl_m_name, comment: r.pl_m_comment, at: r.pl_m_at } : null,
      shop_new: { pay_term: r.pl_pay, credit_limit: r.pl_climit },
      shop_created: r.pl_sc_at ? { at: r.pl_sc_at } : null,
    };
    Object.keys(r).filter((k) => k.startsWith("pl_")).forEach((k) => delete r[k]);
    r._light = true;
    return r;
  }
  async function loadRows(build, cols = COLS) {
    let { data, error } = await build(cols);
    if (error) { console.warn("approval_requests (เบา):", error.message); ({ data, error } = await build("*")); if (error) throw error; }
    return (data || []).map(lift);
  }
  const isSP = (r) => r.request_type === SP_TYPE;
  const isCL = (r) => CL_TYPES.includes(r.request_type);
  const typeKey = (r) => (isCL(r) ? CL_TYPE : r.request_type);
  // สถานะแบบเดียวกันทั้ง 3 ประเภท: waiting_manager · pending (รอผู้บริหาร) · approved · rejected · request_more_info
  function stOf(r) {
    if (!isCL(r)) return spStatus(r);
    const s = clStatus(r);
    return { ...s, key: { manager: "waiting_manager", executive: "pending", revision: "request_more_info" }[s.key] || s.key };
  }
  function reachedExec(r) {
    if (!isCL(r)) return spReachedExec(r);
    return ["pending", "approved"].includes(stOf(r).key) || (stOf(r).key === "rejected" && !clMgrRejected(r));
  }
  // วงเงิน: เคยถึง Manager แล้วหรือยัง (ที่ยังอยู่กับบัญชี หรือบัญชีส่งกลับเอง ไม่ต้องขึ้นที่นี่)
  const clReachedManager = (r) => { const k = stOf(r).key; return k === "request_more_info" ? clSendBack(r).by === "Manager" : ["waiting_manager", "pending", "approved", "rejected"].includes(k); };
  // เวลาที่คำขอมาถึง Manager (วงเงินนับหลังบัญชีตรวจเสร็จ)
  const arrivedAt = (r) => (isCL(r) && r.accounting_checked_at) || r.created_at;
  function clFigures(r) {
    const fa = r.financial_analysis || {};
    const n = (...v) => { const x = v.find((y) => y !== null && y !== undefined && y !== ""); return x === undefined || !isFinite(Number(x)) ? null : Number(x); };
    const ask = n(r.request_amount) || 0;
    const limit = n(r.accounting_verified_credit_limit, fa.verified_credit_limit, r.current_credit_limit);
    const owed = n(fa.total_outstanding);
    const left = n(r.credit_remaining, fa.credit_remaining, limit !== null && owed !== null ? limit - owed : null);
    return { ask, limit, owed, left, over: left === null ? null : ask - left };
  }
  const docNo = (r) => (isCL(r) ? clDocNo(r) : isSP(r) ? spDocNo(r) : nsDocNo(r));
  const shortNo = (r) => (isCL(r) ? "CL-" : isSP(r) ? "SP-" : "NS-") + String(r.id || "").slice(0, 8).toUpperCase();
  const typeTag = (r) => (isCL(r) ? '<span class="ty cl">วงเงิน</span>' : isSP(r) ? '<span class="ty spc">ราคาพิเศษ</span>' : '<span class="ty ns">เปิดร้านใหม่</span>');
  const shopCodeOf = (r) => r.shop_code || r.payload?.shop?.shop_code || "";
  function bucketOf(r) {
    if (mode === "exec") { // ผู้บริหาร: รอผู้บริหาร = waiting · ยังอยู่ขั้น Manager = forwarded (แท็บ "รอ Manager")
      const k = stOf(r).key;
      return k === "pending" ? "waiting" : k === "waiting_manager" ? "forwarded" : "closed";
    }
    if (isCL(r)) { const k = stOf(r).key; return k === "waiting_manager" ? "waiting" : k === "pending" ? "forwarded" : "closed"; }
    const m = spManager(r), rs = r.request_status || "waiting_manager";
    if (rs === "waiting_manager" && !m) return "waiting";
    if (m?.decision === "approved") return "forwarded";
    if (m) return "closed";
    return reachedExec(r) ? (rs === "pending" ? "forwarded" : "closed") : "waiting";
  }
  function waitText(iso) {
    const h = (Date.now() - new Date(iso).getTime()) / 3600000;
    if (!isFinite(h)) return { t: "", o: false };
    if (h < 1) return { t: "เพิ่งส่ง", o: false };
    if (h < 24) return { t: `${Math.floor(h)} ชม.`, o: false };
    const d = Math.floor(h / 24);
    return { t: `รอ ${d} วัน`, o: d >= 2 };
  }
  function stChip(r) {
    const s = stOf(r);
    const cls = { waiting_manager: "w", pending: "e", approved: "ok", rejected: "bad", request_more_info: "info" }[s.key] || "w";
    let label = s.label;
    if (!isSP(r) && !isCL(r) && s.key === "approved") label = r.payload?.shop_created ? "เปิดร้านในระบบแล้ว" : "อนุมัติแล้ว · รอสร้างร้าน";
    return `<span class="st2 ${cls}">${esc(label)}</span>`;
  }
  // ขั้นตอน: ส่ง · Manager · ผู้บริหาร · เสร็จ/สร้างร้าน
  function stepsHTML(r, sm) {
    const s = stOf(r), m = spManager(r);
    if (isCL(r)) return clStepsHTML(r, sm);
    const mgr = m ? ({ approved: "done", rejected: "bad", request_more_info: "warn" })[m.decision] || "done"
      : s.key === "waiting_manager" ? "now" : reachedExec(r) ? "done" : "";
    let ex = "";
    if (reachedExec(r)) ex = ({ pending: "now", approved: "done", rejected: "bad", request_more_info: "warn" })[s.key] || "";
    let fin = s.key === "approved" ? "done" : "";
    if (!isSP(r) && s.key === "approved") fin = r.payload?.shop_created ? "done" : "now";
    const L = sm ? ["ส่ง", "Manager", "ผู้บริหาร", isSP(r) ? "เสร็จ" : "สร้างร้าน"] : ["ส่งคำขอ", "Manager", "ผู้บริหาร", isSP(r) ? "เสร็จ" : "สร้างร้านในระบบ"];
    return `<div class="steps${sm ? " sm" : ""}">${[["done", L[0]], [mgr, L[1]], [ex, L[2]], [fin, L[3]]].map(([c, t]) => `<span class="${c}">${t}${!sm && c === "done" ? " ✓" : ""}</span>`).join("")}</div>`;
  }
  // วงเงิน: ส่ง · บัญชี · Manager · ผู้บริหาร
  function clStepsHTML(r, sm) {
    const k = stOf(r).key, back = clSendBack(r).by;
    const acc = k === "accounting" ? "now" : k === "request_more_info" && back !== "Manager" ? "warn" : "done";
    const mgr = clMgrRejected(r) ? "bad" : k === "waiting_manager" ? "now" : k === "request_more_info" ? (back === "Manager" ? "warn" : "") : reachedExec(r) ? "done" : "";
    const ex = reachedExec(r) ? { pending: "now", approved: "done", rejected: "bad" }[k] || "" : "";
    return `<div class="steps${sm ? " sm" : ""}">${[["done", "ส่งคำขอ"], [acc, "บัญชีตรวจ"], [mgr, "Manager"], [ex, "ผู้บริหาร"]].map(([c, t]) => `<span class="${c}">${t}${!sm && c === "done" ? " ✓" : ""}</span>`).join("")}</div>`;
  }
  function summaryOf(r) {
    if (isCL(r)) { const f = clFigures(r); return { txt: `ขอ ${MK.int(f.ask)}${f.over > 0 ? ` · เกิน ${MK.int(f.over)}` : ""}`, hi: f.over > 0 }; }
    if (isSP(r)) { const t = totalsOf(itemsOf(r)); return { txt: `${t.count} รายการ · ลด ${t.pct.toFixed(1)}%`, hi: t.pct > SP_HIGH_DISCOUNT_PCT }; }
    const s = nsShop(r);
    const pay = s.pay_term === "credit" ? (Number(s.credit_limit) ? `วงเงิน ${MK.int(s.credit_limit)}` : "เครดิต") : s.pay_term === "cash" ? "เงินสด" : "";
    return { txt: [r.province, pay].filter(Boolean).join(" · ") || "-", hi: false };
  }
  let _toastT = null;
  function toast(msg, bad) {
    const el = $("apToast"); if (!el) return;
    el.textContent = msg; el.classList.toggle("bad", !!bad); el.hidden = false;
    clearTimeout(_toastT); _toastT = setTimeout(() => { el.hidden = true; }, 3200);
  }
  async function fullRow(id) {
    if (_full.has(id)) return _full.get(id);
    const { data, error } = await supabaseClient.from("approval_requests").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("ไม่พบคำขอนี้ หรือไม่มีสิทธิ์เปิด");
    _full.set(id, data);
    return data;
  }

  // ======================================================
  // Manager: คิว
  // ======================================================
  async function initManager() {
    $("apMain").className = "ap-work";
    $("apMain").innerHTML = `
      <aside class="ap-list">
        <div class="ap-tabs">
          <button type="button" class="ap-tab on" data-tab="waiting"><b id="cWaiting">–</b>${mode === "exec" ? "รอผู้บริหาร" : "รออนุมัติ"}</button>
          <button type="button" class="ap-tab" data-tab="forwarded"><b id="cForwarded">–</b>${mode === "exec" ? "รอ Manager" : "ส่งผู้บริหารแล้ว"}</button>
          <button type="button" class="ap-tab" data-tab="closed"><b id="cClosed">–</b>ปิดแล้ว</button>
        </div>
        <div class="ap-f" id="apTypes"></div>
        <div class="ap-scope" id="apScope">กำลังโหลด...</div>
        <div class="ap-rows" id="apRows"><div class="ap-empty">กำลังโหลด...</div></div>
      </aside>
      <section class="ap-d" id="apDetail"><div class="ap-blank" style="grid-row:1/4">เลือกคำขอในรายการเพื่อดูรายละเอียด</div></section>`;
    document.querySelectorAll(".ap-tab").forEach((b) => b.addEventListener("click", () => {
      _tab = b.dataset.tab;
      document.querySelectorAll(".ap-tab").forEach((x) => x.classList.toggle("on", x === b));
      renderQueue();
    }));
    $("apTypes").addEventListener("click", (e) => { const b = e.target.closest(".chipb"); if (!b) return; _type = b.dataset.type; renderQueue(); });
    $("apRows").addEventListener("click", (e) => { const b = e.target.closest(".ap-row"); if (b) select(b.dataset.id); });

    await loadTeam();
    await loadQueue();
    const params = new URLSearchParams(location.search), q = params.get("id");
    if ([...TYPES, CL_TYPE].includes(params.get("type"))) { _type = params.get("type"); renderQueue(); }
    if (q) {
      const r = _all.find((x) => String(x.id) === q);
      if (r) { _tab = bucketOf(r); document.querySelectorAll(".ap-tab").forEach((x) => x.classList.toggle("on", x.dataset.tab === _tab)); renderQueue(); }
      select(q);
    } else {
      const first = document.querySelector("#apRows .ap-row");
      if (first && window.innerWidth > 720) select(first.dataset.id);
    }
  }

  async function loadTeam() {
    let text = "แสดงคำขอทั้งหมด";
    if (me.role === "manager") {
      try {
        const { data, error } = await supabaseClient.from("profiles").select("id").eq("manager_id", me.id);
        if (error) throw error;
        const ids = (data || []).map((p) => p.id);
        if (ids.length) { _team = new Set(ids); text = `คำขอจากทีมของคุณ ${ids.length} คน`; }
        else text = "ยังไม่มีพนักงานที่ผูกกับคุณในระบบ — แสดงคำขอทั้งหมด";
      } catch (e) { console.warn("loadTeam:", e); text = "โหลดรายชื่อทีมไม่สำเร็จ — แสดงคำขอทั้งหมด"; }
    }
    $("apScope").textContent = text;
  }

  async function loadQueue() {
    try {
      const rows = await loadRows((sel) => supabaseClient.from("approval_requests").select(sel)
        .in("request_type", TYPES).order("created_at", { ascending: false }).limit(400));
      const credit = await loadRows((sel) => supabaseClient.from("approval_requests").select(sel)
        .in("request_type", CL_TYPES).order("created_at", { ascending: false }).limit(400), COLS_CL);
      rows.push(...credit.filter(clReachedManager));
      _all = rows.filter((r) => !_team || _team.has(r.request_by) || r.request_by === me.id);
      renderQueue();
    } catch (e) {
      console.error("loadQueue:", e);
      $("apRows").innerHTML = `<div class="ap-empty">โหลดไม่สำเร็จ: ${esc(e.message || e)}<br><a href="javascript:location.reload()">ลองใหม่</a></div>`;
    }
  }

  function renderQueue() {
    const cnt = { waiting: 0, forwarded: 0, closed: 0 };
    _all.forEach((r) => { cnt[bucketOf(r)]++; });
    $("cWaiting").textContent = cnt.waiting; $("cForwarded").textContent = cnt.forwarded; $("cClosed").textContent = cnt.closed;
    window.EaBadges?.set?.("/pages/marketing/mk-approvals.html", _all.filter((r) => bucketOf(r) === "waiting" && r.request_by !== me.id).length);

    const inTab = _all.filter((r) => bucketOf(r) === _tab);
    const nSP = inTab.filter(isSP).length, nCL = inTab.filter(isCL).length, nNS = inTab.length - nSP - nCL;
    $("apTypes").innerHTML = [["all", "ทั้งหมด", inTab.length], [SP_TYPE, "ราคาพิเศษ", nSP], [NS_TYPE, "เปิดร้านใหม่", nNS], [CL_TYPE, "วงเงิน", nCL]]
      .map(([k, l, n]) => `<button type="button" class="chipb${_type === k ? " on" : ""}" data-type="${k}">${l}${k === "all" ? "" : " " + n}</button>`).join("");

    const rows = inTab.filter((r) => _type === "all" || typeKey(r) === _type).filter((r) => {
      if (!_q) return true;
      return [r.shop_name, r.shop_code, r.sale_name, r.province, shortNo(r), ...(r.payload?.items || []).map((i) => i.name)].join(" ").toLowerCase().includes(_q);
    });
    if (_tab === "waiting") rows.sort((a, b) => new Date(arrivedAt(a)) - new Date(arrivedAt(b))); // มาก่อนพิจารณาก่อน
    else rows.sort((a, b) => new Date(b.payload?.manager?.at || b.updated_at || b.created_at) - new Date(a.payload?.manager?.at || a.updated_at || a.created_at));

    if (!rows.length) {
      $("apRows").innerHTML = `<div class="ap-empty">${_q ? "ไม่พบรายการที่ค้นหา" : _tab === "waiting" ? "ไม่มีคำขอรออนุมัติ" : "ยังไม่มีรายการ"}</div>`;
      return;
    }
    $("apRows").innerHTML = rows.map((r) => {
      const w = _tab === "waiting" ? waitText(arrivedAt(r)) : { t: MK.thD(new Date(r.payload?.manager?.at || r.updated_at || r.created_at)), o: false };
      const s = summaryOf(r);
      return `<button type="button" class="ap-row${String(r.id) === String(_sel) ? " on" : ""}" data-id="${esc(r.id)}">
        <span class="no">${esc(shortNo(r))} ${typeTag(r)}${_tab !== "waiting" ? " " + stChip(r) : ""}</span><span class="w${w.o ? " o" : ""}">${esc(w.t)}</span>
        <span class="shop">${esc(r.shop_name || "-")}</span>
        <span class="meta"><span>${esc(r.sale_name || "-")}${r.request_by === me.id ? " (คุณ)" : ""}</span><span class="sp"></span><span class="${s.hi ? "hi" : ""}">${esc(s.txt)}</span></span>
      </button>`;
    }).join("");
  }

  async function select(id) {
    _sel = id;
    document.querySelectorAll("#apRows .ap-row").forEach((b) => b.classList.toggle("on", b.dataset.id === String(id)));
    try { const u = new URL(location.href); u.searchParams.set("id", id); history.replaceState(null, "", u); } catch (e) { /* ignore */ }
    const box = $("apDetail");
    box.innerHTML = `<div class="ap-blank" style="grid-row:1/4">กำลังโหลด...</div>`;
    try {
      const r = await fullRow(id);
      if (String(_sel) !== String(id)) return;
      renderDetail(box, r, { canDecide: mode === "manager" && bucketOf(r) === "waiting" && r.request_by !== me.id, own: r.request_by === me.id });
    } catch (e) {
      box.innerHTML = `<div class="ap-blank" style="grid-row:1/4">โหลดไม่สำเร็จ: ${esc(e.message || e)}</div>`;
    }
  }

  // ======================================================
  // รายละเอียด (ใช้ทั้ง Manager และลิ้นชักของการตลาด)
  // ======================================================
  function renderDetail(box, r, opt = {}) {
    const sp = isSP(r), cl = isCL(r);
    const docHref = mode === "exec" ? `/pages/executive/executive-ApprovalDoc.html?id=${encodeURIComponent(r.id)}` : mode === "manager" && !cl ? (sp ? `/pages/forms/special-price-manager-doc.html?id=${encodeURIComponent(r.id)}` : `/pages/forms/new-shop-manager-doc.html?id=${encodeURIComponent(r.id)}`) : "";
    const sent = r.created_at ? formatDateTimeTH(r.created_at) : "-";
    const l2 = [`ผู้ขอ ${esc(r.sale_name || r.payload?.requester?.name || "-")}`, `ส่งเมื่อ ${esc(sent)}`];
    if ((sp || cl) && shopCodeOf(r)) l2.push(`รหัสร้าน ${esc(shopCodeOf(r))}`);
    if (r.province) l2.push(`จ.${esc(r.province)}`);

    box.innerHTML = `
      <div class="ap-dh">
        <div class="l1"><h2>${esc(docNo(r))}</h2>${typeTag(r)}<span class="shopn">${esc(r.shop_name || "-")}</span><span class="sp"></span>${stChip(r)}${opt.drawer ? '<button type="button" class="ap-x" data-close aria-label="ปิด">×</button>' : ""}</div>
        <div class="l2">${l2.join(" · ")}</div>
        <div class="l3">${stepsHTML(r)}${docHref ? `<a href="${docHref}">เปิดเอกสารเต็ม / พิมพ์ ›</a>` : cl ? '<a href="#" data-cl-print>เปิดเอกสารเต็ม / พิมพ์ ›</a>' : ""}</div>
      </div>
      <div class="ap-db">${cl ? clBody(r) : sp ? spBody(r) : nsBody(r)}${historyHTML(r)}</div>
      ${actBar(r, opt)}`;

    box.querySelector("[data-close]")?.addEventListener("click", closeDrawer);
    box.querySelectorAll("[data-dec]").forEach((b) => b.addEventListener("click", () => openDlg(r, b.dataset.dec)));
    box.querySelector("[data-cl-print]")?.addEventListener("click", (e) => { e.preventDefault(); spOpenPrint(clPrintPage(clBuildDocHTML(clDocFromRow(r)))); });
    box.querySelector("[data-cl-pdf]")?.addEventListener("click", (e) => { e.preventDefault(); openClPdf(r); });
    if (cl) { loadShopSales(r); loadPrevCL(r); }
    else if (sp) { loadShopSales(r); loadPrevSP(r); } else { loadNsContext(r); }
  }

  function actBar(r, opt) {
    if (mode === "exec" && bucketOf(r) === "waiting") {
      return `<div class="ap-act"><span class="muted">Manager อนุมัติแล้ว — รอผู้บริหารพิจารณา</span><span class="sp"></span>
        <a class="btn p" href="/pages/executive/executive-ApprovalDoc.html?id=${encodeURIComponent(r.id)}">${MK.icon("pen")}เปิดเอกสารเพื่ออนุมัติและเซ็น</a></div>`;
    }
    if (opt.canDecide) {
      return `<div class="ap-act"><button type="button" class="btn r" data-dec="rejected">ไม่อนุมัติ</button><button type="button" class="btn g" data-dec="request_more_info">${isCL(r) ? "ส่งกลับให้เซลแก้" : "ขอข้อมูลเพิ่ม"}</button>
        <span class="sp"></span><span class="muted">อนุมัติแล้วส่งต่อผู้บริหาร</span><button type="button" class="btn p" data-dec="approved">${MK.icon("pen")}อนุมัติและเซ็น</button></div>`;
    }
    if (mode === "manager" && opt.own && bucketOf(r) === "waiting") return `<div class="ap-act"><span class="muted">คำขอของคุณเอง — ให้ Manager ท่านอื่นหรือผู้บริหารเป็นผู้พิจารณา</span></div>`;
    if (mode === "mine" && stOf(r).key === "request_more_info") {
      const href = reviseHref(r);
      return `<div class="ap-act"><span class="muted">ถูกขอข้อมูลเพิ่ม — แก้ไขแล้วส่งใหม่ได้</span><span class="sp"></span>${href ? `<a class="btn p" href="${href}">แก้แล้วส่งใหม่</a>` : ""}</div>`;
    }
    return "<div></div>";
  }

  function spBody(r) {
    const items = itemsOf(r), t = totalsOf(items), p = r.payload || {};
    const rows = items.map((i) => `<tr><td class="t">${esc(i.name || "-")}${i.code ? `<div class="m">${esc(i.code)}</div>` : ""}</td><td class="r nw">${fmtQty(i.qty)} ${esc(i.unit || "")}</td>
      <td class="r">${fmtMoney(i.normal_price)}</td><td class="r">${fmtMoney(i.request_price)}</td><td class="r${i.discount_pct > SP_HIGH_DISCOUNT_PCT ? " hi" : ""}">${fmtPct(i.discount_pct)}</td><td class="r">${fmtMoney(i.diff_total)}</td></tr>`).join("");
    const reason = [p.reason_type, p.reason_text].filter(Boolean).map(esc).join(" · ") || "-";
    const high = items.filter((i) => i.discount_pct > SP_HIGH_DISCOUNT_PCT).length;
    return `
      <div class="kv"><div><small>มูลค่าราคาปกติ</small><b>${fmtMoney(t.normal)}</b></div><div><small>มูลค่าราคาที่ขอ</small><b>${fmtMoney(t.request)}</b></div>
        <div><small>ส่วนลดรวม</small><b class="dn">${fmtMoney(t.diff)} · ${t.pct.toFixed(1)}%</b></div><div><small>จำนวนสินค้า</small><b>${t.count} รายการ</b></div></div>
      ${high ? `<div class="note warn">มี ${high} รายการที่ลดเกิน ${SP_HIGH_DISCOUNT_PCT}% — ตรวจราคาทุนก่อนอนุมัติ</div>` : ""}
      <section class="box"><table class="tb"><thead><tr><th>สินค้า</th><th class="r">จำนวน</th><th class="r">ราคาปกติ</th><th class="r">ราคาที่ขอ</th><th class="r">ส่วนลด</th><th class="r">ส่วนต่าง</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="empty">ไม่มีรายการสินค้า</td></tr>'}</tbody></table></section>
      <div class="note"><small>เหตุผลที่ขอ</small>${reason}${r.sale_order_no ? `<div class="m muted" style="font-size:12.5px;margin-top:4px">เลขที่ใบเสนอราคา ${esc(r.sale_order_no)}</div>` : ""}</div>
      <div class="ctx"><div class="note" id="ctxSales"><small>ยอดซื้อร้านนี้ 6 เดือน (จากยอดขายที่นำเข้า)</small><span class="muted">กำลังโหลด...</span></div>
        <div class="note" id="ctxPrev"><small>ราคาพิเศษที่เคยขอให้ร้านนี้</small><span class="muted">กำลังโหลด...</span></div></div>`;
  }

  function clBody(r) {
    const f = clFigures(r), fa = r.financial_analysis || {};
    const money = (n) => (n === null ? "-" : fmtMoney(n));
    const row = (k, v) => (v ? `<tr><td>${k}</td><td>${v}</td></tr>` : "");
    const risk = CL_RISK[r.accounting_risk_level || fa.risk_level];
    const after = f.owed === null ? "" : `ถ้าเปิดบิลนี้ ยอดค้างจะเป็น <b>${fmtMoney(f.owed + f.ask)}</b> บาท `;
    const note = f.over === null ? '<div class="note warn">บัญชียังไม่ได้กรอกยอดค้างชำระ จึงคำนวณยอดที่เกินวงเงินไม่ได้</div>'
      : f.over > 0 ? `<div class="note warn">${after}เกินวงเงิน <b>${fmtMoney(f.over)}</b> บาท</div>`
        : `<div class="note">${after}ยังอยู่ในวงเงิน</div>`;
    const checked = [risk ? `ความเสี่ยง${risk}` : "", r.accounting_checked_at ? `ตรวจเมื่อ ${formatDateTimeTH(r.accounting_checked_at)}` : "", fa.accounting_name ? `โดย ${fa.accounting_name}` : ""].filter(Boolean).join(" · ");
    return `
      <div class="kv"><div><small>ยอดบิลที่ขอเปิด</small><b>${money(f.ask)}</b></div><div><small>วงเงินที่บัญชียืนยัน</small><b>${money(f.limit)}</b></div>
        <div><small>ยอดค้างชำระ</small><b>${money(f.owed)}</b></div><div><small>วงเงินคงเหลือ</small><b>${money(f.left)}</b></div></div>
      ${note}
      <section class="box"><table class="tb kvt"><tbody>
        ${row("ผลตรวจจากบัญชี", esc(checked))}
        ${row("สรุปผลตรวจ", esc(r.accounting_summary || fa.summary || ""))}
        ${row("ความเห็นบัญชีถึง Manager", esc(r.accounting_recommendation || fa.recommendation || ""))}
        ${row("เหตุผลที่ขอ", esc(r.reason || r.request_detail || ""))}
        ${row("เครดิต / ชำระ", esc([r.credit_term ? `${r.credit_term}${/^\d+$/.test(String(r.credit_term).trim()) ? " วัน" : ""}` : "", clPayments(r).join(", ")].filter(Boolean).join(" · ")))}
        ${row("เลขที่ใบสั่งขาย / ใบกำกับ", esc(r.sale_order_no || ""))}
        ${r.financial_pdf_url ? row("ไฟล์จากบัญชี", `<a href="#" data-cl-pdf>${esc(r.financial_pdf_name || "เปิดไฟล์ PDF")}</a>`) : ""}
      </tbody></table></section>
      <div class="ctx"><div class="note" id="ctxSales"><small>ยอดซื้อร้านนี้ 6 เดือน (จากยอดขายที่นำเข้า)</small><span class="muted">กำลังโหลด...</span></div>
        <div class="note" id="ctxPrev"><small>วงเงินชั่วคราวที่เคยขอ</small><span class="muted">กำลังโหลด...</span></div></div>`;
  }
  // PDF รายงานลูกหนี้ของบัญชี (bucket ส่วนตัว → เปิดด้วยลิงก์ชั่วคราว)
  async function openClPdf(r) {
    const w = window.open("", "_blank");
    let url = r.financial_pdf_url;
    if (!/^https?:\/\//i.test(url)) {
      const { data, error } = await supabaseClient.storage.from("approval-financial-docs").createSignedUrl(url, 60 * 60);
      if (error) console.warn("signed url:", error.message);
      url = data?.signedUrl || "";
    }
    if (!url) { w?.close(); toast("เปิดไฟล์ไม่ได้ ให้ฝ่ายบัญชีส่งไฟล์ให้แทน", true); return; }
    if (w) w.location.href = url; else window.open(url, "_blank", "noopener");
  }

  function nsBody(r) {
    const s = nsShop(r);
    const credit = s.pay_term === "credit";
    const pay = credit ? `เครดิต${s.credit_days ? " " + s.credit_days + " วัน" : ""}` : NS_PAY[s.pay_term] || "-";
    const row = (k, v) => (v ? `<tr><td>${k}</td><td>${v}</td></tr>` : "");
    const map = nsMapUrl(s);
    const addr = nsAddress(s);
    const photos = nsPhotos(r);
    return `
      <div class="kv"><div><small>จังหวัด</small><b>${esc(s.province || r.province || "-")}</b></div><div><small>ประเภทการชำระ</small><b>${esc(pay)}</b></div>
        <div><small>วงเงินที่ขอ</small><b>${credit && Number(s.credit_limit) ? fmtMoney(s.credit_limit) : "-"}</b></div><div><small>ยอดคาดการณ์ / เดือน</small><b>${Number(s.est_monthly) ? fmtMoney(s.est_monthly) : "-"}</b></div></div>
      <section class="box"><table class="tb kvt"><tbody>
        ${row("ชื่อร้าน / ประเภท", esc([s.shop_name || r.shop_name, s.shop_type].filter(Boolean).join(" · ")))}
        ${row("ผู้ติดต่อ", esc(s.contact_name || ""))}
        ${row("โทร / LINE", esc([s.phone, s.line_id ? "LINE " + s.line_id : ""].filter(Boolean).join(" · ")))}
        ${row("ที่อยู่", esc(addr) + (map ? ` · <a href="${map}" target="_blank" rel="noopener">ดูแผนที่</a>` : ""))}
        ${row("เลขผู้เสียภาษี", esc(s.tax_id || ""))}
        ${row("สินค้าที่สนใจ", esc(s.products || ""))}
        ${row("เหตุผล", esc(s.reason || r.request_detail || ""))}
      </tbody></table></section>
      ${photos.length ? `<div class="note"><small>รูปร้าน ${photos.length} รูป</small><div class="ph" id="nsPhotos">${photos.map(() => '<a><img alt=""></a>').join("")}</div></div>` : ""}
      <div class="note warn" id="nsFlags" hidden></div>
      <div class="ctx"><div class="note" id="ctxDup"><small>ร้านในระบบที่ชื่อคล้ายกัน</small><span class="muted">กำลังตรวจ...</span></div>
        <div class="note" id="ctxProv"><small>ร้านของเราในจังหวัด${esc(s.province || r.province || "นี้")}</small><span class="muted">กำลังโหลด...</span></div></div>`;
  }

  function historyHTML(r) {
    const p = r.payload || {}, out = [];
    const m = p.manager;
    if (m && m.decision) out.push(`<div>Manager ${esc(m.name || "")} · ${esc(decOf(r)[m.decision]?.short || m.decision)} · ${esc(formatDateTimeTH(m.at))}${m.comment ? `<br>“${esc(m.comment)}”` : ""}</div>`);
    const ex = r.approval_comment || r.exec_comment;
    if (ex) out.push(`<div>ผู้บริหาร: “${esc(ex)}”</div>`);
    (Array.isArray(p.history) ? p.history : []).slice(-3).reverse().forEach((h) => {
      const hm = h && (h.manager || h);
      if (hm && (hm.comment || hm.decision)) out.push(`<div class="hist">รอบก่อน · ${esc(hm.name || "")} ${esc(DEC[hm.decision]?.short || hm.decision || "")}${hm.comment ? ` — “${esc(hm.comment)}”` : ""}</div>`);
    });
    return out.length ? `<div class="note"><small>ความเห็นผู้พิจารณา</small>${out.join("")}</div>` : "";
  }

  // ---- ข้อมูลช่วยตัดสินใจ: ราคาพิเศษ ----
  async function loadShopSales(r) {
    const el = $("ctxSales"); if (!el) return;
    const code = shopCodeOf(r);
    const head = "<small>ยอดซื้อร้านนี้ 6 เดือน (จากยอดขายที่นำเข้า)</small>";
    if (!code) { el.innerHTML = head + '<span class="muted">คำขอนี้ไม่ได้ผูกรหัสร้าน — ดูยอดย้อนหลังไม่ได้</span>'; return; }
    try {
      const end = await MK.latestDate();
      const start = MK.addM(end, -5);
      const rows = await MK.fetchAll(() => supabaseClient.from("sales_data").select("report_date, amount_net").eq("customer_code", code).gte("report_date", MK.ymd(start)).lte("report_date", MK.ymd(end)).order("report_date"));
      if (!el.isConnected) return;
      const months = Array.from({ length: 6 }, (_, i) => MK.ymd(MK.addM(start, i)).slice(0, 7));
      const by = Object.fromEntries(months.map((m) => [m, 0]));
      rows.forEach((x) => { const m = String(x.report_date).slice(0, 7); if (m in by) by[m] += num(x.amount_net); });
      const vals = months.map((m) => by[m]);
      const tot = vals.reduce((a, b) => a + b, 0);
      if (!tot) { el.innerHTML = head + '<span class="muted">ไม่มียอดซื้อในช่วงนี้</span>'; return; }
      const last3 = vals.slice(3).reduce((a, b) => a + b, 0), prev3 = vals.slice(0, 3).reduce((a, b) => a + b, 0);
      el.innerHTML = head + `<span class="big">${MK.baht(tot)}</span> ${MK.spark(vals, { w: 140, h: 28 })} <span style="font-size:12.5px">${MK.delta(last3, prev3, { none: "" })}</span>
        <div class="muted" style="font-size:12px">${MK.thMY(start)} – ${MK.thMY(end)} · 3 เดือนล่าสุด ${MK.baht(last3)}</div>`;
      el.title = months.map((m, i) => `${MK.thMY(MK.fromYmd(m + "-01"))}: ${MK.int(vals[i])} บาท`).join("\n");
    } catch (e) { el.innerHTML = head + `<span class="muted">โหลดไม่สำเร็จ (${esc(e.message || e)})</span>`; }
  }
  async function loadPrevSP(r) {
    const el = $("ctxPrev"); if (!el) return;
    const head = "<small>ราคาพิเศษที่เคยขอให้ร้านนี้</small>";
    try {
      const rows = (await loadRows((sel) => supabaseClient.from("approval_requests").select(sel).eq("request_type", SP_TYPE)
        .eq("shop_name", r.shop_name || "").neq("id", r.id).order("created_at", { ascending: false }).limit(20)));
      if (!el.isConnected) return;
      if (!rows.length) { el.innerHTML = head + "ยังไม่เคยขอราคาพิเศษให้ร้านนี้"; return; }
      const ok = rows.filter((x) => stOf(x).key === "approved");
      const last = rows[0], lt = totalsOf(itemsOf(last));
      el.innerHTML = head + `${rows.length} ครั้ง · อนุมัติแล้ว ${ok.length} ครั้ง
        <div style="font-size:12.5px;margin-top:2px">ล่าสุด ${esc(MK.thDY(new Date(last.created_at)))} · ลด ${lt.pct.toFixed(1)}% · ${stChip(last)}</div>`;
    } catch (e) { el.innerHTML = head + `<span class="muted">โหลดไม่สำเร็จ (${esc(e.message || e)})</span>`; }
  }

  async function loadPrevCL(r) {
    const el = $("ctxPrev"); if (!el) return;
    const head = "<small>วงเงินชั่วคราวที่เคยขอ</small>";
    try {
      const rows = await loadRows((sel) => supabaseClient.from("approval_requests").select(sel).in("request_type", CL_TYPES)
        .eq("shop_name", r.shop_name || "").neq("id", r.id).order("created_at", { ascending: false }).limit(20), COLS_CL);
      if (!el.isConnected) return;
      if (!rows.length) { el.innerHTML = head + "ร้านนี้ยังไม่เคยขอวงเงินชั่วคราว"; return; }
      const ok = rows.filter((x) => stOf(x).key === "approved").length;
      el.innerHTML = head + `${rows.length} ครั้ง · อนุมัติแล้ว ${ok} ครั้ง
        <div style="font-size:12.5px;margin-top:2px">ล่าสุด ${esc(MK.thDY(new Date(rows[0].created_at)))} · ${fmtMoney(rows[0].request_amount)} บาท · ${stChip(rows[0])}</div>`;
    } catch (e) { el.innerHTML = head + `<span class="muted">โหลดไม่สำเร็จ (${esc(e.message || e)})</span>`; }
  }

  // ---- ข้อมูลช่วยตัดสินใจ: เปิดร้านใหม่ ----
  async function loadNsContext(r) {
    const s = nsShop(r);
    // รูป
    const ph = $("nsPhotos");
    if (ph) {
      const list = nsPhotos(r);
      nsResolvePhotos(list).then(() => {
        if (!ph.isConnected) return;
        ph.querySelectorAll("a").forEach((a, i) => { const src = nsPhotoSrc(list[i]); if (src) { a.href = src; a.target = "_blank"; a.rel = "noopener"; a.querySelector("img").src = src; } });
      });
    }
    // ร้านซ้ำ + ข้อควรตรวจ
    nsFindSimilarShops(s.shop_name || r.shop_name).then((dup) => {
      const d = $("ctxDup");
      if (d) d.innerHTML = "<small>ร้านในระบบที่ชื่อคล้ายกัน</small>" + (dup.length ? `<ul>${dup.slice(0, 4).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "ไม่พบร้านซ้ำ");
      const f = $("nsFlags"), flags = nsFlags(r, dup);
      if (f && flags.length) { f.hidden = false; f.innerHTML = `<small>ข้อควรตรวจ</small><ul>${flags.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`; }
    });
    // ร้านในจังหวัดเดียวกัน
    const el = $("ctxProv"); const prov = s.province || r.province;
    if (!el) return;
    const head = `<small>ร้านของเราในจังหวัด${esc(prov || "นี้")}</small>`;
    if (!prov) { el.innerHTML = head + '<span class="muted">ไม่ได้ระบุจังหวัด</span>'; return; }
    try {
      const M = await MK.master();
      if (!el.isConnected) return;
      const norm = (v) => String(v || "").replace(/^จ(\.|ังหวัด)\s*/, "").trim();
      const list = M.shops.filter((x) => norm(x.province) === norm(prov));
      if (!list.length) { el.innerHTML = head + "ยังไม่มีร้านในจังหวัดนี้ — เป็นพื้นที่ใหม่"; return; }
      const bySale = new Map();
      list.forEach((x) => { if (x.sale_id) bySale.set(x.sale_id, (bySale.get(x.sale_id) || 0) + 1); });
      const top = [...bySale.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)
        .map(([id, n]) => `${esc(MK.personName(M.people.get(String(id))) || "-")} ${n} ร้าน`);
      el.innerHTML = head + `<span class="big">${MK.int(list.length)}</span> ร้าน${top.length ? `<div class="muted" style="font-size:12.5px;margin-top:2px">เซลที่ดูแล: ${top.join(" · ")}</div>` : ""}`;
    } catch (e) { el.innerHTML = head + `<span class="muted">โหลดไม่สำเร็จ (${esc(e.message || e)})</span>`; }
  }

  // ======================================================
  // กล่องยืนยันผล + ลายเซ็น
  // ======================================================
  let _dlgR = null, _dec = null, _pad = null;
  function openDlg(r, decision) {
    _dlgR = r; _dec = decision;
    const d = decOf(r)[decision];
    const ov = $("apDlg");
    const sp = isSP(r);
    const t = sp ? totalsOf(itemsOf(r)) : null;
    $("dlgTitle").textContent = d.word;
    $("dlgSum").textContent = isCL(r) ? `${r.shop_name || "-"} · ${summaryOf(r).txt} บาท` : sp ? `${r.shop_name || "-"} · ${t.count} รายการ · ส่วนลดรวม ${fmtMoney(t.diff)} บาท (${t.pct.toFixed(1)}%)` : `${r.shop_name || "-"} · ${r.province || ""}`;
    $("dlgCmtLabel").textContent = decision === "approved" ? "ความเห็น (ไม่บังคับ)" : decision === "rejected" ? "เหตุผลที่ไม่อนุมัติ" : isCL(r) ? "สิ่งที่ต้องแก้ (แก้แล้วจะผ่านบัญชีตรวจอีกรอบ)" : "ต้องการข้อมูลอะไรเพิ่ม";
    $("dlgCmt").placeholder = decision === "approved" ? isCL(r) ? "เช่น อนุมัติเฉพาะบิลนี้" : "เช่น อนุมัติเฉพาะล็อตนี้" : "อย่างน้อย 5 ตัวอักษร — ผู้ขอจะเห็นข้อความนี้";
    $("dlgCmt").value = "";
    $("dlgErr").textContent = "";
    $("dlgSigBox").hidden = decision === "request_more_info";
    const ok = $("dlgOk");
    ok.textContent = decision === "approved" ? "ยืนยันอนุมัติ" : decision === "rejected" ? "ยืนยันไม่อนุมัติ" : "ส่งกลับให้แก้ไข";
    ok.className = "btn " + (decision === "rejected" ? "r" : "p");
    ov.hidden = false;
    if (decision !== "request_more_info") {
      if (!_pad) _pad = createSignaturePad("dlgSig", "dlgSigWrap", "dlgSigHint", () => { $("dlgErr").textContent = ""; });
      else _pad.refit();
      _pad.clear();
    }
    setTimeout(() => $("dlgCmt").focus(), 50);
  }
  function closeDlg() { const ov = $("apDlg"); if (ov && !_saving) ov.hidden = true; }

  async function save() {
    if (_saving || !_dlgR) return;
    const R = _dlgR, decision = _dec, d = decOf(R)[decision], cl = isCL(R);
    const comment = $("dlgCmt").value.trim();
    const signature = decision === "request_more_info" ? null : _pad && _pad.get();
    const err = (m) => { $("dlgErr").textContent = m; };
    if (R.request_by === me.id) return err("ไม่สามารถพิจารณาคำขอของตัวเองได้");
    if (decision !== "approved" && comment.length < 5) { $("dlgCmt").focus(); return err("กรุณาเขียนความเห็นอย่างน้อย 5 ตัวอักษร เพื่อให้ผู้ขอรู้ว่าต้องแก้อะไร"); }
    if (decision !== "request_more_info" && !signature) return err("กรุณาเซ็นชื่อก่อนยืนยัน");

    _saving = true; $("dlgOk").disabled = true; err("");
    try {
      const now = new Date().toISOString();
      const manager = { decision, comment, signature: signature || null, by: me.id, name: me.name, at: now };
      const update = {
        request_status: d.request_status,
        status: d.status,
        payload: { ...(R.payload || {}), manager },
        // วงเงิน: request_detail คือเหตุผลของเซลล์ (ใช้ในเอกสาร) จึงไม่ต่อท้าย · ความเห็นอยู่ใน payload.manager แล้ว
        ...(cl ? {} : { request_detail: `${R.request_detail || ""}\n\nความเห็น Manager (${me.name}): ${d.short}${comment ? " — " + comment : ""}`.trim() }),
        updated_at: now,
      };
      const write = supabaseClient.from("approval_requests").update(update).eq("id", R.id);
      const { data, error } = await (cl ? write.in("status", ["manager_review", "waiting_manager"]) : write.eq("request_status", "waiting_manager")).select();
      if (error) throw error;
      if (!data || !data.length) throw new Error("คำขอนี้ถูกพิจารณาไปแล้ว หรือไม่มีสิทธิ์แก้ไข — กรุณารีเฟรช");
      const fresh = data[0].payload ? data[0] : { ...R, ...update };
      _full.set(R.id, fresh);
      window.eaApprovalNotify?.notifyDecision({ type: R.request_type, requesterId: R.request_by, shopName: R.shop_name, decision: decision === "approved" ? "forwarded" : cl && decision === "request_more_info" ? "revision" : decision, by: `Manager ${me.name || ""}`.trim(), comment });
      // อัปเดตคิว (แถวเบา)
      const q = _all.find((x) => String(x.id) === String(R.id));
      if (q) { q.request_status = d.request_status; q.status = d.status; q.updated_at = now; q.payload = { ...(q.payload || {}), manager: { decision, comment, name: me.name, at: now } }; }
      _saving = false; closeDlg();
      // เลือกรายการถัดไปที่รออยู่
      const next = _all.filter((x) => bucketOf(x) === "waiting" && x.request_by !== me.id).sort((a, b) => new Date(arrivedAt(a)) - new Date(arrivedAt(b)))[0];
      renderQueue();
      if (next && _tab === "waiting") select(next.id); else select(R.id);
      window.EaBadges?.refresh?.();
      toast(decision === "approved" ? "อนุมัติแล้ว — ส่งต่อผู้บริหารเรียบร้อย" : `บันทึก "${d.short}" แล้ว — แจ้งผู้ขอแล้ว`);
    } catch (e) {
      console.error("save:", e);
      err("บันทึกไม่สำเร็จ: " + (e.message || e));
    } finally {
      _saving = false; $("dlgOk").disabled = false;
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    $("dlgOk")?.addEventListener("click", save);
    $("dlgCancel")?.addEventListener("click", closeDlg);
    $("dlgClear")?.addEventListener("click", () => _pad && _pad.clear());
    $("apDlg")?.addEventListener("click", (e) => { if (e.target.id === "apDlg") closeDlg(); });
    $("apDrawer")?.addEventListener("click", (e) => { if (e.target.id === "apDrawer") closeDrawer(); });
  });

  // ======================================================
  // การตลาด: คำขอของฉัน
  // ======================================================
  let _mineTab = "all";
  async function initMine() {
    $("apMain").className = "pg";
    const canSP = MK.canOpen("/pages/forms/special-price-sale.html");
    $("apMain").innerHTML = `
      <div class="fbar"><div class="pills" id="mineTabs"></div><span class="sp"></span>
        ${canSP ? `<a class="btn p" href="/pages/forms/special-price-sale.html">${MK.icon("plus")}ขอราคาพิเศษ</a>` : ""}</div>
      <div class="k4" id="mineKpi">${'<div class="kp"><div class="sk"></div><div class="sk" style="width:60%"></div></div>'.repeat(4)}</div>
      <section class="box"><table class="tb"><thead><tr><th>เลขที่</th><th>ร้านค้า</th><th>รายการ</th><th>ขั้นตอน</th><th>สถานะ</th><th></th></tr></thead>
        <tbody id="mineRows"><tr><td colspan="6" class="empty">กำลังโหลด...</td></tr></tbody></table></section>`;
    $("mineTabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; _mineTab = b.dataset.t; renderMine(); });
    $("mineRows").addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const tr = e.target.closest("tr[data-id]"); if (tr) openDrawer(tr.dataset.id);
    });
    try {
      _all = await loadRows((sel) => supabaseClient.from("approval_requests").select(sel).in("request_type", TYPES)
        .eq("request_by", me.id).order("created_at", { ascending: false }).limit(300));
      renderMine();
      const q = new URLSearchParams(location.search).get("id");
      if (q) openDrawer(q);
    } catch (e) {
      console.error("initMine:", e);
      $("mineRows").innerHTML = `<tr><td colspan="6" class="empty">โหลดไม่สำเร็จ: ${esc(e.message || e)} · <a href="javascript:location.reload()">ลองใหม่</a></td></tr>`;
      $("mineKpi").innerHTML = "";
    }
  }
  const mineGroup = (r) => { const k = stOf(r).key; return k === "waiting_manager" || k === "pending" ? "wait" : k === "request_more_info" ? "fix" : "closed"; };
  function reviseHref(r) {
    const href = isSP(r) ? `/pages/forms/special-price-sale.html?copy=${encodeURIComponent(r.id)}` : `/pages/forms/new-shop-sale.html?revise=${encodeURIComponent(r.id)}`;
    return MK.canOpen(href.split("?")[0]) ? href : "";
  }
  function renderMine() {
    const g = { wait: 0, fix: 0, closed: 0 };
    _all.forEach((r) => { g[mineGroup(r)]++; });
    window.EaBadges?.set?.("/pages/marketing/mk-approvals.html", g.fix);
    $("mineTabs").innerHTML = [["all", `ทั้งหมด ${_all.length}`], ["wait", `กำลังรอ ${g.wait}`], ["fix", `ต้องแก้ไข ${g.fix}`], ["closed", `ปิดแล้ว ${g.closed}`]]
      .map(([k, l]) => `<button type="button" data-t="${k}" class="${_mineTab === k ? "on" : ""}">${l}</button>`).join("");

    // ตัวเลข
    const waitM = _all.filter((r) => stOf(r).key === "waiting_manager").length, waitE = _all.filter((r) => stOf(r).key === "pending").length;
    const d90 = Date.now() - 90 * 864e5;
    const recent = _all.filter((r) => new Date(r.created_at).getTime() >= d90);
    const ok90 = recent.filter((r) => stOf(r).key === "approved").length, bad90 = recent.filter((r) => stOf(r).key === "rejected").length;
    const spans = _all.filter((r) => stOf(r).key === "approved" && r.approved_at).map((r) => (new Date(r.approved_at) - new Date(r.created_at)) / 864e5).filter((x) => x >= 0 && isFinite(x));
    const avg = spans.length ? spans.reduce((a, b) => a + b, 0) / spans.length : null;
    $("mineKpi").innerHTML = `
      <div class="kp"><small>กำลังรออนุมัติ</small><b style="color:var(--c)">${waitM + waitE}</b><i>Manager ${waitM} · ผู้บริหาร ${waitE}</i></div>
      <div class="kp"><small>ขอข้อมูลเพิ่ม</small><b${g.fix ? ' style="color:var(--warn)"' : ""}>${g.fix}</b><i>${g.fix ? "ต้องแก้แล้วส่งใหม่" : "ไม่มีคำขอที่ต้องแก้"}</i></div>
      <div class="kp"><small>อนุมัติแล้ว (90 วัน)</small><b>${ok90}</b><i>${ok90 + bad90 ? `อัตราอนุมัติ ${Math.round((ok90 / (ok90 + bad90)) * 100)}%` : "ยังไม่มีคำขอที่ปิดแล้ว"}</i></div>
      <div class="kp"><small>ใช้เวลาอนุมัติเฉลี่ย</small><b>${avg == null ? "–" : avg < 1 ? Math.max(1, Math.round(avg * 24)) + " ชม." : avg.toFixed(1) + " วัน"}</b><i>ส่งคำขอ → ผู้บริหารอนุมัติ</i></div>`;

    const rows = _all.filter((r) => _mineTab === "all" || mineGroup(r) === _mineTab).filter((r) => {
      if (!_q) return true;
      return [r.shop_name, r.shop_code, r.province, shortNo(r), docNo(r)].join(" ").toLowerCase().includes(_q);
    });
    if (_mineTab === "fix") rows.sort((a, b) => new Date(a.updated_at || a.created_at) - new Date(b.updated_at || b.created_at));
    if (!rows.length) {
      const msg = _q ? "ไม่พบรายการที่ค้นหา" : !_all.length ? "ยังไม่มีคำขอ — กด “ขอราคาพิเศษ” เพื่อเริ่ม" : "ไม่มีรายการในหมวดนี้";
      $("mineRows").innerHTML = `<tr><td colspan="6" class="empty">${msg}</td></tr>`;
      return;
    }
    $("mineRows").innerHTML = rows.map((r) => {
      const s = summaryOf(r), fix = stOf(r).key === "request_more_info", href = fix ? reviseHref(r) : "";
      return `<tr class="clk" data-id="${esc(r.id)}"><td class="nw"><div class="t">${esc(shortNo(r))}</div><div class="m">${esc(MK.thDY(new Date(r.created_at)))} · ${isSP(r) ? "ราคาพิเศษ" : "เปิดร้านใหม่"}</div></td>
        <td>${esc(r.shop_name || "-")}</td><td class="m${s.hi ? " dn" : ""}">${esc(s.txt)}</td><td>${stepsHTML(r, true)}</td><td>${stChip(r)}</td>
        <td class="r nw">${href ? `<a class="btn sm p" href="${href}">แก้แล้วส่งใหม่</a>` : '<button type="button" class="btn sm g">เปิดดู</button>'}</td></tr>`;
    }).join("");
  }
  async function openDrawer(id) {
    const dr = $("apDrawer"), box = $("apDrawerBox");
    dr.hidden = false;
    box.innerHTML = `<div class="ap-blank" style="grid-row:1/4">กำลังโหลด...</div>`;
    try {
      const r = await fullRow(id);
      renderDetail(box, r, { drawer: true });
    } catch (e) { box.innerHTML = `<div class="ap-blank" style="grid-row:1/4">โหลดไม่สำเร็จ: ${esc(e.message || e)}<br><button type="button" class="btn g" data-close>ปิด</button></div>`; box.querySelector("[data-close]").addEventListener("click", closeDrawer); }
  }
  function closeDrawer() { const dr = $("apDrawer"); if (dr) dr.hidden = true; }
})();
