// ==========================================================
// activityLog.js — หน้า Admin: บันทึกการใช้งาน
//   แท็บ "การแก้ไข"       = audit_log  (ฐานข้อมูลจับเอง ใครแก้อะไร ค่าเดิม → ค่าใหม่)
//   แท็บ "เข้า-ออกระบบ"   = access_log (1 แถวต่อเครื่องต่อวัน)
// ต้องรัน sql/migrations/018_activity_log.sql ก่อน
// ==========================================================
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PAGE = 100, EXPORT_MAX = 10000, TZ = "Asia/Bangkok";
  const EDIT_COLS = "id,at,actor_id,actor_name,actor_role,action,table_name,kind,row_id,title,changed,lines";

  const ROLE = { admin: "Admin", adminqc: "QC", executive: "ผู้บริหาร", manager: "ผู้จัดการ", marketing: "การตลาด", accounting: "บัญชี", sales: "เซลล์", salescoordinator: "ประสานงานขาย", user: "รอกำหนดสิทธิ์" };
  const TOPIC = {
    profiles: ["ผู้ใช้งาน", ["profiles"]], shops: ["ร้านค้า", ["shops", "shop_details"]], products: ["สินค้า", ["products", "product_variants"]],
    sales_orders: ["ใบสั่งขาย", ["sales_orders"]], claims: ["เคลม", ["claims"]], approval_requests: ["คำขออนุมัติ", ["approval_requests"]],
  };
  const THING = { profiles: "ผู้ใช้งาน", shops: "ร้านค้า", shop_details: "ข้อมูลร้าน", products: "สินค้า", product_variants: "ตัวเลือกสินค้า", sales_orders: "ใบสั่งขาย", claims: "เคลม", approval_requests: "คำขออนุมัติ" };
  const KIND = { special_price: "คำขอราคาพิเศษ", credit_limit_temp: "คำขอเพิ่มวงเงิน", temporary_credit_limit: "คำขอเพิ่มวงเงิน", credit_limit: "คำขอเพิ่มวงเงิน", new_area_shop: "คำขอเปิดร้าน", claim: "คำขออนุมัติเคลม" };
  const FIELD = {
    display_name: "ชื่อ", username: "Username", email: "อีเมล", role: "สิทธิ์", status: "สถานะ", area: "พื้นที่", phone: "เบอร์โทร", manager_id: "หัวหน้าทีม",
    coordinator_id: "ประสานงานที่ดูแล", avatar_url: "รูปโปรไฟล์", position: "ตำแหน่ง", department: "แผนก", factory_apps: "แอปโรงงาน", factory_depts: "แผนกโรงงาน", acc_apps: "แอปบัญชี",
    shop_name: "ชื่อร้าน", shop_code: "รหัสร้าน", province: "จังหวัด", sale_id: "เซลล์ผู้ดูแล", address: "ที่อยู่", contact_name: "ผู้ติดต่อ", line_id: "LINE", shipping: "การส่งของ", images: "รูปร้าน", shop_id: "ร้าน",
    name: "ชื่อ", category_id: "หมวดหมู่", sku: "SKU", description: "รายละเอียด", express_code: "รหัส Express", unit: "หน่วย", color: "สี", brand: "ยี่ห้อ", length: "ความยาว", width: "ความกว้าง", thickness: "ความหนา", feature: "คุณสมบัติ", product_id: "สินค้า", price: "ราคา",
    order_no: "เลขใบ", sale_name: "เซลล์", ship_address: "ที่อยู่ส่ง", order_date: "วันที่สั่ง", delivery_date: "วันส่ง", ship_by: "ส่งโดย", wait_mfg: "รอผลิต", note: "หมายเหตุ", coordinator_name: "ประสานงาน", express_doc_no: "เลขบิล Express", return_reason: "เหตุผลที่ตีกลับ/ยกเลิก",
    customer: "ร้าน/ลูกค้า", product: "สินค้า", qty: "จำนวน", claim_date: "วันที่แจ้งเคลม", claim_types: "ประเภทเคลม", detail: "รายละเอียด", media_urls: "รูป/วิดีโอ", emp_name: "ผู้แจ้ง", qc_status: "สถานะ QC", qc_result: "ผลตรวจ QC", qc_comment: "ความเห็น QC", qc_signature: "ลายเซ็น QC", qc_by: "ผู้ตรวจ QC", exec_status: "สถานะผู้บริหาร", picked_at: "วันที่รับสินค้า", sent_to_ceo_at: "เวลาส่งผู้บริหาร",
    request_type: "ประเภทคำขอ", request_title: "หัวข้อ", request_detail: "รายละเอียด", request_status: "สถานะคำขอ", accounting_status: "สถานะบัญชี", request_amount: "ยอดที่ขอ", reason: "เหตุผล", payload: "รายละเอียดคำขอ", request_by: "ผู้ขอ", created_by: "ผู้สร้าง", approved_by: "ผู้อนุมัติ", approved_at: "เวลาอนุมัติ", approval_comment: "ความเห็นผู้อนุมัติ", approval_signature: "ลายเซ็นผู้อนุมัติ",
  };
  const STATUS = {
    active: "ใช้งานได้", inactive: "ปิดใช้งาน", draft: "ร่าง", submitted: "ส่งแล้ว", processing: "รอเปิดบิล", returned: "ตีกลับให้แก้", keyed: "เปิดบิลแล้ว", cancelled: "ยกเลิก",
    pending: "รออนุมัติ", approved: "อนุมัติ", rejected: "ไม่อนุมัติ", completed: "เสร็จแล้ว", checking: "กำลังตรวจสอบ", in_progress: "กำลังตรวจสอบ", waiting_ceo: "รอผู้บริหารอนุมัติ", waiting_manager: "รอผู้จัดการ",
    request_more_info: "ขอข้อมูลเพิ่ม", manager_more_info: "ขอข้อมูลเพิ่ม", manager_review: "รอผู้จัดการ", executive_review: "รอผู้บริหาร", manager_rejected: "ผู้จัดการไม่อนุมัติ", accounting_review: "บัญชีกำลังตรวจ",
    revision_required: "ส่งกลับให้แก้", sent_back_to_sale: "ส่งกลับให้เซลล์", resubmitted: "ส่งใหม่แล้ว", forwarded_to_manager: "ส่งต่อผู้จัดการ", exec_approved: "ผู้บริหารอนุมัติ", exec_rejected: "ผู้บริหารไม่อนุมัติ",
  };
  // ช่องที่ไม่ต้องโชว์ตอน "เพิ่มใหม่ / ลบ" (มีในหัวข้อแล้ว หรือไม่ช่วยให้เข้าใจ)
  const HIDE_FULL = new Set(["order_no", "shop_id", "user_id", "claim_group_id", "wait_mfg", "source_id", "source_table"]);

  let tab = "edit", rows = [], sel = null, more = false, seq = 0, timer = 0;

  // ---------- วันที่ (เวลาไทยเสมอ) ----------
  const dayKey = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d));
  const today = () => dayKey(Date.now());
  const addDays = (k, n) => new Date(Date.parse(k + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const hm = (d) => new Date(d).toLocaleTimeString("th-TH", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const thDay = (k) => new Date(k + "T12:00:00+07:00").toLocaleDateString("th-TH-u-ca-buddhist", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
  function range() {
    const t = today(), v = $("fRange").value;
    if (v === "yesterday") return [addDays(t, -1), addDays(t, -1)];
    if (v === "7") return [addDays(t, -6), t];
    if (v === "month") return [t.slice(0, 8) + "01", t];
    if (v === "pick") {
      const a = $("fFrom").value || t, b = $("fTo").value || a;
      return a <= b ? [a, b] : [b, a];
    }
    return [t, t];
  }

  // ---------- ข้อความ ----------
  const roleKey = (r) => { const k = String(r || "").toLowerCase().replace(/\s/g, ""); return k === "sale" ? "sales" : k; };
  const roleText = (r) => ROLE[roleKey(r)] || r || "";
  const isEmpty = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);
  function val(key, v) {
    if (isEmpty(v)) return "ว่าง";
    if (v === true) return "ใช่";
    if (v === false) return "ไม่";
    if (key === "role") return roleText(v);
    if (key === "request_type") return KIND[v] || v;
    if (/status$/.test(key)) return STATUS[String(v).toLowerCase()] || v;
    if (/(_url|^images|^media_urls)$/.test(key)) return Array.isArray(v) ? `${v.length} ไฟล์` : "มีไฟล์";
    if (Array.isArray(v)) return v.every((x) => typeof x !== "object") ? v.join(", ") : `${v.length} รายการ`;
    if (typeof v === "object") return "มีข้อมูล";
    const s = String(v);
    if (/^\d{4}-\d\d-\d\d$/.test(s)) return thDay(s);
    if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s)) return `${thDay(dayKey(s))} ${hm(s)} น.`;
    return typeof v === "number" ? v.toLocaleString("th-TH") : s;
  }
  const k0 = (k) => k === "form_version" || k === "id";
  const label = (k) => FIELD[k] || k;
  // ข้อมูลซ้อน (เช่นรายละเอียดคำขอ) → แตกเป็นช่องย่อยที่ต่างกันจริง
  function leaves(key, a, b, out, depth) {
    const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
    if (depth < 4 && (obj(a) || obj(b)) && (obj(a) || isEmpty(a)) && (obj(b) || isEmpty(b))) {
      new Set([...Object.keys(a || {}), ...Object.keys(b || {})]).forEach((k) => leaves(k, a?.[k], b?.[k], out, depth + 1));
    } else if (k0(key)) { /* ข้อมูลภายในโปรแกรม ไม่แสดง */
    } else if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null) && !(isEmpty(a) && isEmpty(b))) out.push([key, a, b]);
    return out;
  }
  function changes(r) {
    const full = r.action !== "update";
    return Object.entries(r.changed || {}).filter(([k]) => !(full && HIDE_FULL.has(k))).flatMap(([k, v]) => leaves(k, v[0], v[1], [], 0));
  }
  function verb(r) {
    const thing = r.table_name === "approval_requests" ? KIND[r.kind] || THING.approval_requests : THING[r.table_name] || r.table_name;
    if (r.action === "password") return "ตั้งรหัสผ่านใหม่";
    if (r.action === "insert") return "เพิ่ม" + thing;
    if (r.action === "delete") return "ลบ" + thing;
    const c = r.changed || {}, to = String((c.status || c.request_status || c.exec_status || [])[1] || "").toLowerCase();
    if (r.table_name === "sales_orders" && to) {
      if (to === "cancelled") return "ยกเลิกใบสั่งขาย";
      if (to === "submitted") return "ส่งใบสั่งขาย";
      if (to === "keyed") return "เปิดบิลใบสั่งขาย";
      if (to === "returned") return "ตีกลับใบสั่งขาย";
    }
    if (r.table_name === "approval_requests" || r.table_name === "claims") {
      if (/reject/.test(to)) return "ไม่อนุมัติ" + thing;
      if (/^(exec_)?approved$/.test(to) || to === "executive_review") return "อนุมัติ" + thing;
    }
    return "แก้ไข" + thing;
  }
  function summary(r) {
    if (r.action === "password") return "ไม่เก็บรหัสผ่านไว้ในบันทึก";
    const n = (r.lines || []).length;
    if (r.action === "delete") return "ลบออกจากระบบ";
    if (r.action === "insert") return n ? `สินค้า ${n} รายการ` : "รายการใหม่";
    const c = r.changed || {}, st = c.status || c.request_status;
    const names = Object.keys(c).filter((k) => c[k] !== st || !st);
    const out = [];
    if (st) out.push(`${val("status", st[0])} → ${val("status", st[1])}`);
    if (n) out.push(`สินค้า ${n} รายการ`);
    out.push(...[...new Set(names.filter((k) => !(st && /status$/.test(k))).map(label))]);
    return out.length > 4 ? out.slice(0, 4).join(", ") + ` และอีก ${out.length - 4} ช่อง` : out.join(", ");
  }

  // ---------- โหลด ----------
  const cleanQ = () => $("fSearch").value.trim().replace(/[,()"\\%*]/g, " ").trim();
  function query(from, to) {
    const [a, b] = range(), q = cleanQ();
    if (tab === "edit") {
      let x = supabaseClient.from("audit_log").select(EDIT_COLS).gte("at", a + "T00:00:00+07:00").lt("at", addDays(b, 1) + "T00:00:00+07:00");
      const who = $("fActor").value, tp = $("fTopic").value;
      if (who === "_sys") x = x.is("actor_id", null); else if (who) x = x.eq("actor_id", who);
      if (tp) x = x.in("table_name", TOPIC[tp][1]);
      if (q) x = x.or(`title.ilike."%${q}%",actor_name.ilike."%${q}%"`);
      return x.order("at", { ascending: false }).order("id", { ascending: false }).range(from, to);
    }
    let x = supabaseClient.from("access_log").select("*").gte("day", a).lte("day", b);
    const role = $("fRole").value;
    if (role === "sales") x = x.or("user_role.ilike.sales,user_role.ilike.sale"); else if (role) x = x.ilike("user_role", role);
    if (q) x = x.ilike("user_name", `%${q}%`);
    return x.order("day", { ascending: false }).order("first_at", { ascending: false }).order("session_id").range(from, to);
  }
  function errText(e) {
    return /audit_log|access_log|schema cache|does not exist/i.test(e.message || "") && /PGRST205|42P01/.test(e.code || "")
      ? "ยังไม่ได้ติดตั้งฐานข้อมูลของหน้านี้ — รันไฟล์ sql/migrations/018_activity_log.sql ใน Supabase ก่อน"
      : "โหลดข้อมูลไม่สำเร็จ: " + (e.message || e);
  }
  async function load(append) {
    const my = ++seq, start = append ? rows.length : 0;
    $("btnMore").disabled = true;
    if (!append) { closeDetail(); $("alBody").innerHTML = `<tr><td colspan="5" class="as-empty">กำลังโหลด...</td></tr>`; $("alNote").textContent = ""; $("btnMore").hidden = true; }
    try {
      const { data, error } = await query(start, start + PAGE); // ขอเกิน 1 แถว เพื่อรู้ว่ายังมีต่อไหม
      if (my !== seq) return;
      if (error) throw error;
      more = data.length > PAGE;
      rows = (append ? rows : []).concat(data.slice(0, PAGE));
      render();
    } catch (e) {
      if (my !== seq) return;
      console.error("activityLog:", e);
      if (append) toast(errText(e), true);
      else $("alBody").innerHTML = `<tr><td colspan="5" class="as-empty is-error">${esc(errText(e))}</td></tr>`;
    } finally { if (my === seq) $("btnMore").disabled = false; }
  }

  // ---------- ตาราง ----------
  const dayRow = (k, n) => `<tr class="day"><td colspan="${n}">${k === today() ? "วันนี้ · " : ""}${esc(thDay(k))}</td></tr>`;
  function status(r) {
    if (r.logout_at) return "ออกแล้ว";
    if (Date.now() - new Date(r.last_at) < 10 * 60 * 1000) return "ใช้งานอยู่";
    return "ใช้งานล่าสุด " + hm(r.last_at);
  }
  const stale = (r) => dayKey(r.login_at) !== r.day; // เข้าระบบค้างไว้จากวันก่อน
  function render() {
    let last = "", html = "";
    const edit = tab === "edit";
    rows.forEach((r) => {
      const k = edit ? dayKey(r.at) : r.day;
      if (k !== last) { html += dayRow(k, edit ? 4 : 5); last = k; }
      if (edit) {
        html += `<tr data-id="${r.id}" tabindex="0"${sel === r.id ? ' class="is-sel"' : ""}><td class="num">${hm(r.at)}</td>
          <td><b>${esc(r.actor_name)}</b><small>${esc(roleText(r.actor_role))}</small></td>
          <td class="${r.action === "delete" ? "del" : ""}">${esc(verb(r))}</td>
          <td class="w"><b>${esc(r.title)}</b><small>${esc(summary(r))}</small></td></tr>`;
      } else {
        const s = status(r);
        html += `<tr><td><b>${esc(r.user_name)}</b><small>${esc(roleText(r.user_role))}</small></td>
          <td class="num">${hm(stale(r) ? r.first_at : r.login_at)}${stale(r) ? `<br><small>เข้าค้างไว้ตั้งแต่ ${esc(thDay(dayKey(r.login_at)))}</small>` : ""}</td>
          <td class="num">${r.logout_at ? hm(r.logout_at) : "–"}</td>
          <td>${s === "ใช้งานอยู่" ? `<span class="as-pill">${s}</span>` : `<span class="dim">${s}</span>`}</td>
          <td class="hide-s">${esc(r.device || "-")}</td></tr>`;
      }
    });
    $("alBody").innerHTML = html || `<tr><td colspan="5" class="as-empty">ไม่มีบันทึกในช่วงที่เลือก</td></tr>`;
    $("btnMore").hidden = !more;
    $("alNote").textContent = (rows.length ? `แสดง ${rows.length.toLocaleString("th-TH")} รายการ${more ? " (ยังมีต่อ)" : ""}` : "")
      + (edit ? "" : `${rows.length ? " · " : ""}ปิดหน้าจอโดยไม่กดออกจากระบบ จะแสดงเวลาที่ใช้งานล่าสุดแทน`);
  }

  // ---------- รายละเอียด ----------
  function lineHtml(l) {
    const u = l.u ? " " + l.u : "", num = (x) => Number(x).toLocaleString("th-TH");
    const out = [], [q0, q1] = l.q || [];
    if (q0 === null) out.push(`เพิ่ม ${esc(num(q1) + u)}`);
    else if (q1 === null) out.push(`<s>${esc(num(q0) + u)}</s><i>→</i>เอาออก`);
    else {
      if (q0 !== q1) out.push(`<s>${esc(num(q0))}</s><i>→</i>${esc(num(q1) + u)}`);
      [["m", "หมายเหตุ"], ["c", "รหัส Express"]].forEach(([k, t]) => { const [a, b] = l[k] || []; if ((a || "") !== (b || "")) out.push(`${t}: <s>${esc(a || "ว่าง")}</s><i>→</i>${esc(b || "ว่าง")}`); });
    }
    return `<div class="al-ch"><small>${esc(l.n || "สินค้า")}</small>${out.join("<br>")}</div>`;
  }
  function openDetail(id) {
    const r = rows.find((x) => x.id === id);
    if (!r) return;
    sel = id;
    const pair = ([k, a, b]) => {
      const body = r.action === "insert" ? esc(val(k, b)) : r.action === "delete" ? `<s>${esc(val(k, a))}</s>` : `<s>${esc(val(k, a))}</s><i>→</i>${esc(val(k, b))}`;
      return `<div class="al-ch"><small>${esc(label(k))}</small>${body}</div>`;
    };
    const open = r.table_name === "sales_orders" && r.action !== "delete" ? `/pages/orders/my-orders.html?id=${encodeURIComponent(r.row_id)}` : "";
    $("alDetail").innerHTML = `<div class="as-hd"><h3>${esc(verb(r))}</h3><button type="button" class="as-btn sm ic" id="btnClose" aria-label="ปิด"><span class="material-symbols-outlined">close</span></button></div>
      <div class="al-dt"><dl><dt>รายการ</dt><dd>${esc(r.title)}</dd><dt>โดย</dt><dd>${esc(r.actor_name)}</dd><dt>เวลา</dt><dd>${esc(thDay(dayKey(r.at)))} ${hm(r.at)} น.</dd></dl>
      ${(r.lines || []).map(lineHtml).join("")}${changes(r).map(pair).join("")}
      ${open ? `<a class="as-btn" href="${open}">เปิดใบนี้</a>` : ""}</div>`;
    $("alDetail").hidden = false;
    $("alDetail").scrollTop = 0;
    $("alGrid").classList.add("has-detail");
    $("btnClose").addEventListener("click", closeDetail);
    markSel();
  }
  function closeDetail() {
    sel = null;
    $("alDetail").hidden = true;
    $("alGrid").classList.remove("has-detail");
    markSel();
  }
  function markSel() { document.querySelectorAll("#alBody tr[data-id]").forEach((t) => t.classList.toggle("is-sel", Number(t.dataset.id) === sel)); }

  // ---------- Excel ----------
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
      s.onload = ok; s.onerror = () => no(new Error("โหลดตัวสร้าง Excel ไม่ได้ ตรวจอินเทอร์เน็ต"));
      document.head.appendChild(s);
    });
  }
  function lineText(l) {
    const [a, b] = l.q || [];
    return `${l.n}: ${a === null ? "เพิ่ม " + b : b === null ? a + " → เอาออก" : a !== b ? `${a} → ${b}` : "แก้หมายเหตุ/รหัส"}`;
  }
  async function exportExcel() {
    const btn = $("btnExcel"), t = tab, [a, b] = range();
    btn.disabled = true; btn.textContent = "กำลังทำ...";
    try {
      await loadXlsx();
      const all = [];
      for (let i = 0; i < EXPORT_MAX; i += 1000) {
        const { data, error } = await query(i, i + 999);
        if (error) throw error;
        if (tab !== t) return;
        all.push(...data);
        if (data.length < 1000) break;
      }
      if (!all.length) { toast("ไม่มีบันทึกในช่วงที่เลือก", true); return; }
      const out = t === "edit"
        ? all.map((r) => ({ วันที่: thDay(dayKey(r.at)), เวลา: hm(r.at), ใคร: r.actor_name, ตำแหน่ง: roleText(r.actor_role), ทำอะไร: verb(r), รายการ: r.title,
            รายละเอียด: [...(r.lines || []).map(lineText), ...changes(r).map(([k, x, y]) => `${label(k)}: ${r.action === "insert" ? val(k, y) : r.action === "delete" ? val(k, x) : `${val(k, x)} → ${val(k, y)}`}`)].join("\n").slice(0, 32000) }))
        : all.map((r) => ({ วันที่: thDay(r.day), ผู้ใช้: r.user_name, ตำแหน่ง: roleText(r.user_role), เข้าระบบ: hm(stale(r) ? r.first_at : r.login_at), เข้าค้างไว้ตั้งแต่: stale(r) ? thDay(dayKey(r.login_at)) : "", ออกจากระบบ: r.logout_at ? hm(r.logout_at) : "", ใช้งานล่าสุด: hm(r.last_at), อุปกรณ์: r.device || "" }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(out), t === "edit" ? "การแก้ไข" : "เข้า-ออกระบบ");
      XLSX.writeFile(wb, `${t === "edit" ? "edit-log" : "login-log"}_${a}${a === b ? "" : "_" + b}.xlsx`);
      if (all.length >= EXPORT_MAX) toast(`ได้ ${EXPORT_MAX.toLocaleString("th-TH")} แถวแรก — เลือกช่วงวันที่สั้นลงเพื่อให้ครบ`, true);
    } catch (e) { toast(errText(e), true); }
    finally { btn.disabled = false; btn.textContent = "Excel"; }
  }

  function toast(msg, bad) {
    const el = $("asToast");
    el.textContent = msg; el.classList.toggle("is-bad", !!bad); el.classList.add("is-show");
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("is-show"), 4000);
  }

  // ---------- เริ่ม ----------
  function setTab(t) {
    tab = t;
    const edit = t === "edit";
    $("tabEdit").setAttribute("aria-selected", edit); $("tabAccess").setAttribute("aria-selected", !edit);
    $("fActor").hidden = $("fTopic").hidden = !edit; $("fRole").hidden = edit;
    $("fSearch").value = "";
    $("fSearch").placeholder = edit ? "ค้นหาชื่อคน เลขใบ ชื่อร้าน" : "ค้นหาชื่อผู้ใช้";
    $("alHead").innerHTML = edit ? "<tr><th>เวลา</th><th>ใคร</th><th>ทำอะไร</th><th>รายการ</th></tr>"
      : `<tr><th>ผู้ใช้</th><th>เข้าระบบ</th><th>ออกจากระบบ</th><th>สถานะ</th><th class="hide-s">อุปกรณ์</th></tr>`;
    load();
  }
  async function loadPeople() {
    const { data } = await supabaseClient.from("profiles").select("id, display_name, username, email");
    const nm = (u) => u.display_name || u.username || u.email || "-";
    $("fActor").innerHTML = `<option value="">ทุกคน</option>` + (data || []).sort((a, b) => nm(a).localeCompare(nm(b), "th")).map((u) => `<option value="${esc(u.id)}">${esc(nm(u))}</option>`).join("") + `<option value="_sys">ระบบ / SQL</option>`;
  }
  function init() {
    $("fTopic").innerHTML = `<option value="">ทุกเรื่อง</option>` + Object.entries(TOPIC).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("");
    $("fRole").innerHTML = `<option value="">ทุกตำแหน่ง</option>` + Object.entries(ROLE).filter(([k]) => k !== "user").map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
    document.querySelectorAll(".al-tabs button").forEach((b) => b.addEventListener("click", () => { if (tab !== b.dataset.tab) setTab(b.dataset.tab); }));
    $("fRange").addEventListener("change", () => {
      const pick = $("fRange").value === "pick";
      $("dateBox").hidden = !pick;
      if (pick && !$("fFrom").value) $("fFrom").value = $("fTo").value = today();
      load();
    });
    ["fFrom", "fTo", "fActor", "fTopic", "fRole"].forEach((id) => $(id).addEventListener("change", () => load()));
    $("fSearch").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => load(), 350); });
    $("btnMore").addEventListener("click", () => load(true));
    $("btnExcel").addEventListener("click", exportExcel);
    $("alBody").addEventListener("click", (e) => { const t = e.target.closest("tr[data-id]"); if (t) { const id = Number(t.dataset.id); if (sel === id) closeDetail(); else openDetail(id); } });
    $("alBody").addEventListener("keydown", (e) => { const t = e.target.closest("tr[data-id]"); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDetail(Number(t.dataset.id)); } });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sel !== null) closeDetail(); });
    if (typeof eaGetMyProfile === "function") eaGetMyProfile().then(({ profile: p }) => { $("userAvatar").textContent = String(p?.display_name || p?.username || "?").trim().charAt(0); }, () => {});
    loadPeople().catch(() => {});
    setTab("edit");
  }
  init();
})();
