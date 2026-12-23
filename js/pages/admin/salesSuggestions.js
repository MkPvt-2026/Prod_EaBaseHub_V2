/* ==========================================================
   salesSuggestions.js — ตัวเลือกที่เซลเสนอ (Admin)
   ค่าที่เซลพิมพ์เองตอนเขียนรายงาน (ตาราง sales_suggestions)
   - ขนาด / สี / ตัวเลือก: อนุมัติ (เพิ่มเข้า attribute_options) · รวมกับค่าเดิม (แก้รายงานให้) · ไม่ใช้
   - สินค้าใหม่: เพิ่มสินค้า (products) · เป็นสินค้าเดิม · ไม่ใช้ → รายงานผูกกับสินค้าให้
   ค่าเดียวกัน (ไม่สนช่องว่าง/ตัวพิมพ์) ของคุณสมบัติเดียวกันรวมเป็นแถวเดียว
   ========================================================== */

let S = []; // sales_suggestions ทั้งหมด
let G = []; // กลุ่ม
const N = { prod: {}, attr: {}, cat: {}, user: {}, shop: {} };
let OPTS = {}; // attribute_id → [value]
let PRODS = []; // [{id,name,category_id,sku}]
let CATS = [];
let _st = "pending";
let _kind = "";
let _q = "";
let _cur = null; // กลุ่มที่เปิดหน้าต่างอยู่
let _pick = null; // ค่าที่เลือกในหน้าต่างรวม

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (v) => String(v ?? "").toLowerCase().replace(/\s+/g, "");
const ic = (n) => `<span class="material-symbols-outlined">${n}</span>`;

function toast(msg, type = "ok") {
  const t = $("atToast");
  if (!t) return;
  t.textContent = msg;
  t.className = `as-toast${type === "ok" ? "" : " is-bad"} is-show`;
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("is-show"), 2800);
}
function when(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  if (diff === 0) return "วันนี้";
  if (diff === 1) return "เมื่อวาน";
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
}
async function fetchAll(table, cols, build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let q = supabaseClient.from(table).select(cols).range(from, from + 999);
    if (build) q = build(q);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// ============================================================
// เริ่มต้น
// ============================================================
document.addEventListener("DOMContentLoaded", async () => {
  if (typeof supabaseClient === "undefined") {
    eaAlert("ระบบยังไม่พร้อม กรุณารีเฟรชหน้า");
    return;
  }
  if (typeof protectPage === "function") await protectPage(["admin"]);
  if (!window.currentUser?.id && typeof loadCurrentUser === "function") await loadCurrentUser();
  const me = window.currentUser;
  const name = me?.display_name || me?.username || me?.email || "Admin";
  $("userName").textContent = name;
  $("userAvatar").textContent = name.trim().charAt(0).toUpperCase();

  $("statusSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-st]");
    if (!b) return;
    _st = b.dataset.st;
    $("statusSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("is-on", x === b));
    render();
  });
  $("kindSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-kind]");
    if (!b) return;
    _kind = b.dataset.kind;
    $("kindSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("is-on", x === b));
    render();
  });
  $("sgSearch").addEventListener("input", (e) => {
    _q = norm(e.target.value);
    render();
  });
  $("sgRefresh").addEventListener("click", load);
  $("sgList").addEventListener("click", onRowClick);
  document.querySelectorAll(".at3-modal").forEach((m) =>
    m.addEventListener("click", (e) => {
      if (e.target === m || e.target.closest("[data-close]")) m.hidden = true;
    }),
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") document.querySelectorAll(".at3-modal").forEach((m) => (m.hidden = true));
  });
  $("mergePick").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    _pick = b.dataset.v;
    $("mergePick").querySelectorAll("button").forEach((x) => x.classList.toggle("is-on", x === b));
    updateMergeNote();
  });
  $("mergePick").addEventListener("input", (e) => {
    if (e.target.id === "mergeSearch") filterPick(e.target.value);
  });
  $("mergeBtn").addEventListener("click", doMerge);
  $("prodBtn").addEventListener("click", doAddProduct);

  await load();
});

// ============================================================
// โหลดข้อมูล
// ============================================================
async function load() {
  $("sgList").innerHTML = `<div class="as-empty">กำลังโหลด...</div>`;
  try {
    S = await fetchAll("sales_suggestions", "*", (q) => q.order("created_at", { ascending: false }));
  } catch (e) {
    console.error("load sales_suggestions", e);
    const missing = /sales_suggestions|relation|schema cache/i.test(e?.message || "");
    $("sgList").innerHTML = `<div class="as-empty is-error">${
      missing ? "ยังไม่มีตาราง sales_suggestions — รัน SQL ใน CHANGELOG-FIXES.md ก่อน" : "โหลดไม่สำเร็จ: " + esc(e?.message || e)
    }</div>`;
    return;
  }
  try {
    const ids = (k) => [...new Set(S.map((s) => s[k]).filter((v) => v != null && v !== ""))];
    const attrIds = ids("attribute_id");
    const [prods, cats, attrs, opts, users, shops] = await Promise.all([
      fetchAll("products", "id,name,category_id,sku"),
      supabaseClient.from("categories").select("id,name").order("name").then((r) => r.data || []),
      attrIds.length ? supabaseClient.from("attributes").select("id,name,product_id").in("id", attrIds).then((r) => r.data || []) : [],
      attrIds.length ? fetchAll("attribute_options", "id,attribute_id,value", (q) => q.in("attribute_id", attrIds)) : [],
      ids("suggested_by").length ? supabaseClient.from("profiles").select("id,display_name,username").in("id", ids("suggested_by")).then((r) => r.data || []) : [],
      ids("shop_id").length ? supabaseClient.from("shops").select("id,shop_name").in("id", ids("shop_id")).then((r) => r.data || []) : [],
    ]);
    PRODS = prods;
    CATS = cats;
    prods.forEach((p) => (N.prod[p.id] = p.name));
    cats.forEach((c) => (N.cat[c.id] = c.name));
    attrs.forEach((a) => (N.attr[a.id] = a.name));
    users.forEach((u) => (N.user[u.id] = u.display_name || u.username || "-"));
    shops.forEach((s) => (N.shop[s.id] = s.shop_name));
    OPTS = {};
    opts.forEach((o) => (OPTS[o.attribute_id] = OPTS[o.attribute_id] || []).push(o.value));
    Object.values(OPTS).forEach((a) => a.sort((x, y) => String(x).localeCompare(String(y), "th", { numeric: true })));
  } catch (e) {
    console.warn("load names", e);
  }
  group();
  render();
}

// รวมค่าที่เหมือนกันเป็นกลุ่มเดียว
function group() {
  const map = new Map();
  S.forEach((s) => {
    const key = [s.status, s.kind, s.kind === "product" ? s.category_id : s.attribute_id, norm(s.value)].join("|");
    if (!map.has(key)) map.set(key, { key, kind: s.kind, status: s.status, items: [] });
    map.get(key).items.push(s);
  });
  G = [...map.values()].map((g) => {
    const f = g.items[0];
    return {
      ...g,
      value: f.value,
      product_id: f.product_id,
      attribute_id: f.attribute_id,
      category_id: f.category_id,
      detail: g.items.map((i) => i.detail).filter(Boolean),
      created_at: g.items.reduce((m, i) => (i.created_at > m ? i.created_at : m), f.created_at),
      reportIds: [...new Set(g.items.map((i) => i.report_id).filter(Boolean))],
      users: [...new Set(g.items.map((i) => i.suggested_by).filter(Boolean))],
      shops: [...new Set(g.items.map((i) => i.shop_id).filter(Boolean))],
    };
  });
  const pending = G.filter((g) => g.status === "pending").length;
  $("cntPending").textContent = pending;
  $("cntDone").textContent = G.length - pending;
  window.AdminShell?.setBadge?.("pendingSuggest", pending);
}

function existingOf(g) {
  if (g.kind === "product") return PRODS.filter((p) => String(p.category_id) === String(g.category_id)).map((p) => p.name);
  return OPTS[g.attribute_id] || [];
}
function matchOf(g) {
  return existingOf(g).find((v) => norm(v) === norm(g.value)) || null;
}

// ============================================================
// แสดงผล
// ============================================================
function render() {
  const list = G.filter((g) => (_st === "pending" ? g.status === "pending" : g.status !== "pending"))
    .filter((g) => !_kind || g.kind === _kind)
    .filter((g) => {
      if (!_q) return true;
      const hay = [g.value, N.prod[g.product_id], N.attr[g.attribute_id], N.cat[g.category_id], ...g.users.map((u) => N.user[u]), ...g.detail].join(" ");
      return norm(hay).includes(_q);
    })
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  if (!list.length) {
    $("sgList").innerHTML = `<div class="as-empty">${
      _st === "pending" ? "ไม่มีรายการรอตรวจ — เมื่อเซลพิมพ์ค่าเองตอนเขียนรายงาน จะขึ้นที่นี่" : "ยังไม่มีรายการที่ตรวจแล้ว"
    }</div>`;
    return;
  }
  $("sgList").innerHTML = list.map(rowHtml).join("");
}

function rowHtml(g) {
  const isProd = g.kind === "product";
  const sub = isProd
    ? `หมวด ${esc(N.cat[g.category_id] || "ไม่ระบุ")}`
    : `${esc(N.prod[g.product_id] || "สินค้า")} · ${esc(N.attr[g.attribute_id] || "คุณสมบัติ")}`;
  const pending = g.status === "pending";
  const match = pending ? matchOf(g) : null;
  const ex = existingOf(g);
  let ctx;
  if (isProd) {
    ctx = g.detail.length
      ? `<div class="sg-ctx-h">รายละเอียดที่เซลกรอก</div><div>${esc([...new Set(g.detail)].join(" · "))}</div>`
      : `<div class="sg-ctx-h">รายละเอียดที่เซลกรอก</div><div class="as-muted">—</div>`;
    if (match) ctx += hint(`มีสินค้า “${match}” ในหมวดนี้แล้ว แนะนำให้เลือก “เป็นสินค้าเดิม”`);
  } else {
    const shown = ex.slice(0, 8);
    ctx = `<div class="sg-ctx-h">ค่าที่มีอยู่</div>${
      ex.length
        ? `<div class="sg-chips">${shown.map((v) => `<span class="sg-chip${v === match ? " is-match" : ""}">${esc(v)}</span>`).join("")}${
            ex.length > shown.length ? `<span class="sg-chip">+${ex.length - shown.length}</span>` : ""
          }</div>`
        : `<div class="as-muted">ยังไม่มีตัวเลือก</div>`
    }`;
    if (match) ctx += hint(`เหมือน “${match}” ที่มีอยู่แล้ว แนะนำให้รวม`);
  }
  const u = g.users.map((x) => N.user[x] || "เซล");
  const nRep = g.reportIds.length;
  const who = `<b>${esc(u[0] || "เซล")}</b>${u.length > 1 ? ` และอีก ${u.length - 1} คน` : ""}${nRep > 1 ? `<span class="sg-n">${nRep} รายงาน</span>` : ""}<br>${
    g.shops.length > 1 ? `${g.shops.length} ร้าน` : esc(N.shop[g.shops[0]] || "")
  }${g.shops.length ? " · " : ""}${when(g.created_at)}`;

  let right;
  if (g.status !== "pending") {
    const it = g.items.reduce((m, i) => (String(i.resolved_at || "") > String(m.resolved_at || "") ? i : m), g.items[0]);
    const lb = { approved: "อนุมัติแล้ว", merged: "รวมกับค่าเดิม", rejected: "ไม่ใช้" }[g.status] || g.status;
    const pill = g.status === "rejected" ? "as-pill off" : "as-pill";
    const to = g.status === "merged" || (g.status === "approved" && isProd) ? it.resolved_value : "";
    right = `<div class="sg-res"><span class="${pill}">${esc(lb)}</span>${to ? `<br><b>→ ${esc(to)}</b>` : ""}<small>${when(it.resolved_at)}</small></div>`;
  } else {
    const b = (act, cls, icon, lb) =>
      `<button type="button" class="as-btn sm ${cls}" data-act="${act}" data-key="${esc(g.key)}" title="${esc(lb)}">${ic(icon)}<span class="sg-lb">${esc(lb)}</span></button>`;
    right = isProd
      ? `<div class="sg-act">${b("addprod", match ? "" : "pri", "add", "เพิ่มสินค้า")}${b("mergeprod", match ? "pri" : "", "merge", "เป็นสินค้าเดิม")}${b("reject", "", "block", "ไม่ใช้")}</div>`
      : `<div class="sg-act">${b("approve", match ? "" : "pri", "check", "อนุมัติ")}${b("merge", match ? "pri" : "", "merge", "รวมกับค่าเดิม")}${b("reject", "", "block", "ไม่ใช้")}</div>`;
  }
  return `<div class="sg-row${g.status !== "pending" ? " is-done" : ""}">
    <div class="sg-v"><b>${esc(g.value)}${isProd ? `<span class="as-pill w">สินค้าใหม่</span>` : ""}</b><small>${sub}</small></div>
    <div class="sg-ctx">${ctx}</div>
    <div class="sg-who">${who}</div>
    ${right}
  </div>`;
}
const hint = (t) => `<div class="sg-hint">${ic("lightbulb")}${esc(t)}</div>`;

function onRowClick(e) {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const g = G.find((x) => x.key === b.dataset.key);
  if (!g) return;
  ({ approve: doApprove, merge: openMerge, reject: doReject, addprod: openAddProduct, mergeprod: openMerge })[b.dataset.act]?.(g, b);
}

// ============================================================
// บันทึกผล
// ============================================================
async function markDone(g, status, extra = {}) {
  const row = {
    status,
    resolved_by: window.currentUser?.id || null,
    resolved_at: new Date().toISOString(),
    ...extra,
  };
  const { error } = await supabaseClient.from("sales_suggestions").update(row).in("id", g.items.map((i) => i.id));
  if (error) throw error;
  g.items.forEach((i) => Object.assign(i, row));
}

// แก้รายงานที่ใช้ค่านี้
async function patchReports(g, fn) {
  if (!g.reportIds.length) return 0;
  const { data, error } = await supabaseClient.from("reports").select("id,product_id,attributes").in("id", g.reportIds);
  if (error) throw error;
  let n = 0;
  for (const r of data || []) {
    const upd = fn(r);
    if (!upd) continue;
    const res = await supabaseClient.from("reports").update(upd).eq("id", r.id);
    if (res.error) throw res.error;
    n++;
  }
  return n;
}

async function busy(btn, fn) {
  const all = btn?.closest(".sg-act")?.querySelectorAll("button") || [btn];
  all.forEach((x) => x && (x.disabled = true));
  try {
    await fn();
  } catch (e) {
    console.error(e);
    toast("ทำไม่สำเร็จ: " + (e?.message || e), "bad");
  } finally {
    all.forEach((x) => x && (x.disabled = false));
  }
}

// อนุมัติตัวเลือก → เพิ่มเข้ารายการ
function doApprove(g, btn) {
  busy(btn, async () => {
    const match = matchOf(g);
    if (!match) {
      const { error } = await supabaseClient.from("attribute_options").insert({ attribute_id: g.attribute_id, value: g.value });
      if (error) throw error;
      (OPTS[g.attribute_id] = OPTS[g.attribute_id] || []).push(g.value);
    }
    const val = match || g.value;
    // รายงานที่พิมพ์ต่างกันเล็กน้อย (เช่น "150ม.") → ให้ตรงกับค่าที่อนุมัติ
    if (g.items.some((i) => i.value !== val)) {
      await patchReports(g, (r) => {
        const a = { ...(r.attributes || {}) };
        if (a[g.attribute_id] === val || norm(a[g.attribute_id]) !== norm(val)) return null;
        a[g.attribute_id] = val;
        return { attributes: a };
      });
    }
    await markDone(g, "approved", { resolved_value: val });
    group();
    render();
    toast(`เพิ่ม “${g.value}” ใน${N.attr[g.attribute_id] || "ตัวเลือก"}แล้ว — เซลทุกคนเลือกได้แล้ว`);
  });
}

async function doReject(g, btn) {
  if (!(await eaConfirm(`ไม่ใช้ “${g.value}”?\nรายงานที่ส่งแล้วยังเก็บค่าที่เซลพิมพ์ไว้เหมือนเดิม`, { type: "warning", okText: "ไม่ใช้" }))) return;
  busy(btn, async () => {
    await markDone(g, "rejected");
    group();
    render();
    toast(`ไม่ใช้ “${g.value}” แล้ว`);
  });
}

// ---------- รวมกับค่าเดิม / เป็นสินค้าเดิม ----------
function openMerge(g) {
  _cur = g;
  const isProd = g.kind === "product";
  const ex = isProd
    ? PRODS.filter((p) => String(p.category_id) === String(g.category_id)).map((p) => ({ v: String(p.id), t: p.name }))
    : existingOf(g).map((v) => ({ v, t: v }));
  const match = matchOf(g);
  const matchV = isProd ? ex.find((x) => x.t === match)?.v : match;
  _pick = matchV || null;
  $("mergeTitle").textContent = isProd ? "เป็นสินค้าที่มีอยู่แล้ว" : "รวมกับค่าที่มีอยู่";
  $("mergePickH").textContent = isProd ? `เลือกสินค้าในหมวด ${N.cat[g.category_id] || ""}` : "เลือกค่าที่ถูกต้อง";
  $("mergeFrom").innerHTML = `<small>เซลพิมพ์ว่า</small><b>${esc(g.value)}</b>${
    isProd ? `หมวด ${esc(N.cat[g.category_id] || "ไม่ระบุ")}` : `${esc(N.prod[g.product_id] || "")} · ${esc(N.attr[g.attribute_id] || "")}`
  } · ใช้ใน ${g.reportIds.length} รายงาน`;
  $("mergePick").innerHTML =
    (ex.length > 12 ? `<label class="at3-f sg-pick-s"><input type="search" id="mergeSearch" placeholder="ค้นหา" autocomplete="off" /></label>` : "") +
    (ex.length
      ? ex
          .map(
            (x) =>
              `<button type="button" data-v="${esc(x.v)}" data-t="${esc(x.t)}" class="${x.v === _pick ? "is-on" : ""}${x.t === match ? " is-match" : ""}">${esc(x.t)}</button>`,
          )
          .join("")
      : `<div class="as-muted">${isProd ? "หมวดนี้ยังไม่มีสินค้า" : "ยังไม่มีตัวเลือกให้รวม — ใช้ “อนุมัติ” แทน"}</div>`);
  $("mergeErr").hidden = true;
  updateMergeNote();
  $("mergeModal").hidden = false;
}
function filterPick(q) {
  const n = norm(q);
  $("mergePick").querySelectorAll("button[data-v]").forEach((b) => (b.hidden = n && !norm(b.dataset.t).includes(n)));
}
function updateMergeNote() {
  const g = _cur;
  if (!g) return;
  const t = _pick ? $("mergePick").querySelector(`button[data-v="${CSS.escape(_pick)}"]`)?.dataset.t : null;
  $("mergeBtn").disabled = !_pick;
  $("mergeNoteText").textContent = !t
    ? "เลือกค่าที่ถูกต้องด้านบน"
    : g.kind === "product"
      ? `รายงาน ${g.reportIds.length} รายการที่ใส่ “${g.value}” จะผูกกับสินค้า “${t}” ให้อัตโนมัติ`
      : `รายงาน ${g.reportIds.length} รายการที่ใช้ “${g.value}” จะเปลี่ยนเป็น “${t}” ให้อัตโนมัติ ตัวเลือกในรายการไม่เพิ่ม`;
}
async function doMerge() {
  const g = _cur;
  if (!g || !_pick) return;
  const btn = $("mergeBtn");
  btn.disabled = true;
  $("mergeErr").hidden = true;
  try {
    if (g.kind === "product") {
      const target = PRODS.find((p) => String(p.id) === String(_pick));
      await linkReportsToProduct(g, target.id);
      await markDone(g, "merged", { resolved_value: target.name, resolved_product_id: String(target.id) });
      toast(`ผูกรายงานกับ “${target.name}” แล้ว`);
    } else {
      const to = _pick;
      const n = await patchReports(g, (r) => {
        const a = { ...(r.attributes || {}) };
        if (norm(a[g.attribute_id]) !== norm(g.value)) return null;
        a[g.attribute_id] = to;
        return { attributes: a };
      });
      await markDone(g, "merged", { resolved_value: to });
      toast(`รวม “${g.value}” เป็น “${to}” แล้ว (แก้รายงาน ${n} รายการ)`);
    }
    $("mergeModal").hidden = true;
    group();
    render();
  } catch (e) {
    console.error(e);
    $("mergeErr").textContent = "ทำไม่สำเร็จ: " + (e?.message || e);
    $("mergeErr").hidden = false;
  } finally {
    btn.disabled = !_pick;
  }
}

// ---------- สินค้าใหม่ ----------
function linkReportsToProduct(g, productId) {
  return patchReports(g, (r) => {
    const a = { ...(r.attributes || {}) };
    if (r.product_id || norm(a._other_product) !== norm(g.value)) return null;
    delete a._other_product;
    delete a._other_category;
    return { product_id: productId, attributes: a };
  });
}
function openAddProduct(g) {
  _cur = g;
  $("prodFrom").innerHTML = `<small>เซลพิมพ์ว่า</small><b>${esc(g.value)}</b>${
    g.detail.length ? `รายละเอียด: ${esc([...new Set(g.detail)].join(" · "))} · ` : ""
  }ใช้ใน ${g.reportIds.length} รายงาน`;
  $("prodName").value = g.value;
  $("prodCat").innerHTML =
    `<option value="">— เลือก —</option>` +
    CATS.map((c) => `<option value="${esc(c.id)}"${String(c.id) === String(g.category_id) ? " selected" : ""}>${esc(c.name)}</option>`).join("");
  $("prodNoteText").textContent = `รายงาน ${g.reportIds.length} รายการจะผูกกับสินค้านี้ให้อัตโนมัติ · ตั้งขนาด/สีเพิ่มได้ที่หน้า “สินค้า”`;
  $("prodErr").hidden = true;
  $("prodModal").hidden = false;
  setTimeout(() => $("prodName").focus(), 50);
}
function newSku(cid) {
  // รูปแบบเดียวกับหน้า "สินค้า": P-ลำดับหมวด(2)-ลำดับสินค้า(3)
  const ci = Math.max(0, CATS.findIndex((c) => String(c.id) === String(cid))) + 1;
  const prefix = `P${String(ci).padStart(2, "0")}-`;
  let n = PRODS.filter((p) => String(p.sku || "").startsWith(prefix)).length + 1;
  while (PRODS.some((p) => p.sku === prefix + String(n).padStart(3, "0"))) n++;
  return prefix + String(n).padStart(3, "0");
}
async function doAddProduct() {
  const g = _cur;
  if (!g) return;
  const name = $("prodName").value.trim().replace(/\s+/g, " ");
  const cid = $("prodCat").value;
  const err = (m) => {
    $("prodErr").textContent = m;
    $("prodErr").hidden = false;
  };
  if (!name) return err("กรุณาใส่ชื่อสินค้า");
  if (!cid) return err("กรุณาเลือกหมวดหมู่");
  const dup = PRODS.find((p) => String(p.category_id) === String(cid) && norm(p.name) === norm(name));
  if (dup) return err(`มีสินค้า “${dup.name}” ในหมวดนี้แล้ว — ใช้ “เป็นสินค้าเดิม” แทน`);
  const btn = $("prodBtn");
  btn.disabled = true;
  try {
    const { data, error } = await supabaseClient.from("products").insert({ name, category_id: cid, sku: newSku(cid) }).select("*");
    if (error) throw error;
    const p = data?.[0];
    if (!p) throw new Error("ไม่ได้รับข้อมูลสินค้าที่เพิ่ม");
    PRODS.push(p);
    N.prod[p.id] = p.name;
    const n = await linkReportsToProduct(g, p.id);
    await markDone(g, "approved", { resolved_value: p.name, resolved_product_id: String(p.id) });
    $("prodModal").hidden = true;
    group();
    render();
    toast(`เพิ่มสินค้า “${p.name}” แล้ว (ผูกรายงาน ${n} รายการ)`);
  } catch (e) {
    console.error(e);
    err("เพิ่มไม่สำเร็จ: " + (e?.message || e));
  } finally {
    btn.disabled = false;
  }
}
