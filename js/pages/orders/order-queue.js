// =====================================================
// order-queue.js — คิวใบสั่งซื้อของประสานงานขาย
//   /pages/orders/order-queue.html?id=...  → เปิดใบนั้นทันที (ลิงก์จากแจ้งเตือน)
// =====================================================

let me = null;
let orders = [];
let currentTab = "submitted";
let openOrder = null;
let openLines = [];

const $ = (id) => document.getElementById(id);

// -----------------------------------------------------
// โหลดคิว
// -----------------------------------------------------
async function loadQueue() {
  // ใบที่คีย์แล้ว / ตีกลับ ดึงย้อนหลัง 60 วัน ส่วนใบที่ยังค้างดึงทั้งหมด
  const since = new Date(Date.now() - 60 * 864e5).toISOString();

  const [openRes, doneRes] = await Promise.all([
    supabaseClient.from("sales_orders")
      .select("*, sales_order_lines(count)")
      .in("status", ["submitted", "processing"])
      .order("submitted_at", { ascending: true }),
    supabaseClient.from("sales_orders")
      .select("*, sales_order_lines(count)")
      .in("status", ["returned", "keyed"])
      .gte("updated_at", since)
      .order("updated_at", { ascending: false })
      .limit(500),
  ]);

  if (openRes.error) throw openRes.error;
  orders = [...(openRes.data || []), ...(doneRes.data || [])];
  fillFilters();
  renderCounts();
  if (window.EaBadges) EaBadges.refresh(); // ตัวเลขเมนู "คิวใบสั่งซื้อ"
  renderQueue();
}

function fillFilters() {
  const keep = (sel, values, label) => {
    const cur = sel.value;
    sel.innerHTML = `<option value="">${label}</option>` +
      values.map((v) => `<option value="${soEsc(v)}">${soEsc(v)}</option>`).join("");
    sel.value = values.includes(cur) ? cur : "";
  };
  const uniq = (f) => [...new Set(orders.map(f).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
  keep($("saleFilter"), uniq((o) => o.sale_name), "เซลทุกคน");
  keep($("provinceFilter"), uniq((o) => o.province), "ทุกจังหวัด");
}

function filtered(status) {
  const kw = $("searchInput").value.trim().toLowerCase();
  const sale = $("saleFilter").value;
  const prov = $("provinceFilter").value;
  const from = $("dateFrom").value;
  const to = $("dateTo").value;
  const mine = $("mineOnly").checked;

  return orders.filter((o) => {
    if (status && o.status !== status) return false;
    if (kw && !`${o.order_no} ${o.shop_name}`.toLowerCase().includes(kw)) return false;
    if (sale && o.sale_name !== sale) return false;
    if (prov && o.province !== prov) return false;
    const day = (o.submitted_at || o.created_at || "").slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (mine && o.coordinator_id !== me.id) return false;
    return true;
  });
}

function renderCounts() {
  ["submitted", "processing", "returned", "keyed"].forEach((s) => {
    const el = document.querySelector(`[data-cnt="${s}"]`);
    if (el) el.textContent = filtered(s).length;
  });
}

function renderQueue() {
  const rows = filtered(currentTab);
  const body = $("queueBody");
  if (rows.length === 0) {
    body.innerHTML = `<tr><td colspan="8" class="so-empty">ไม่มีใบในสถานะนี้</td></tr>`;
    return;
  }
  body.innerHTML = rows.map((o) => `
    <tr class="so-row-link" data-id="${o.id}">
      <td><span class="so-code">${soEsc(o.order_no)}</span></td>
      <td>${soDateTime(o.submitted_at)}</td>
      <td class="so-strong">${soEsc(o.shop_name)}</td>
      <td>${soEsc(o.province || "-")}</td>
      <td>${soEsc(o.sale_name || "-")}</td>
      <td class="num">${o.sales_order_lines?.[0]?.count ?? 0}</td>
      <td>${soStatusBadge(o.status)}</td>
      <td>${soEsc(o.coordinator_name || "-")}</td>
    </tr>`).join("");
}

// -----------------------------------------------------
// รายละเอียดใบ
// -----------------------------------------------------
async function openDetail(id) {
  const { data: o, error } = await supabaseClient.from("sales_orders").select("*").eq("id", id).single();
  if (error || !o) return soToast("ไม่พบใบสั่งซื้อนี้", "err");
  const lineRes = await supabaseClient.from("sales_order_lines").select("*").eq("order_id", id).order("sort_order");
  openOrder = o;
  openLines = lineRes.data || [];

  $("dTitle").textContent = o.order_no;
  $("dStatus").innerHTML = soStatusBar(o.status);

  const info = [
    ["ร้านค้า", o.shop_name],
    ["จังหวัด", o.province],
    ["เซล", o.sale_name],
    ["วันที่สั่ง", soDate(o.order_date)],
    ["ต้องการรับของ", o.delivery_date ? soDate(o.delivery_date) : "-"],
    ["ส่งเมื่อ", soDateTime(o.submitted_at)],
    ["ที่อยู่จัดส่ง", o.ship_address],
    o.extra?.shop_contact?.contact_name ? ["ผู้ติดต่อร้าน", o.extra.shop_contact.contact_name] : null,
    o.extra?.shop_contact?.phone ? ["เบอร์โทรร้าน", o.extra.shop_contact.phone] : null,
    o.extra?.shop_contact?.line_id ? ["LINE ร้าน", o.extra.shop_contact.line_id] : null,
    (o.extra?.shop_contact?.shipping || []).length ? ["ขนส่งประจำ", o.extra.shop_contact.shipping.join(", ")] : null,
    ["หมายเหตุ", o.note],
    o.express_doc_no ? ["เลขที่ Express", o.express_doc_no] : null,
    o.return_reason && o.status === "returned" ? ["เหตุผลที่ตีกลับ", o.return_reason] : null,
  ].filter(Boolean);
  $("dInfo").innerHTML = info.map(([k, v]) => `<dt>${k}</dt><dd>${soEsc(v || "-")}</dd>`).join("");

  renderDetailLines();

  soMountChatter($("dChatter"), o, { toLabel: "เซล" });

  renderActions();

  $("drawer").hidden = false;
  $("drawerBackdrop").hidden = false;
  history.replaceState(null, "", `?id=${o.id}`);
}

function canEditCodes() {
  return openOrder && ["submitted", "processing"].includes(openOrder.status);
}

function renderDetailLines() {
  const editCodes = canEditCodes();
  const missing = openLines.filter((l) => !l.express_code).length;
  $("missingNote").hidden = missing === 0;
  $("missingNote").textContent = missing
    ? `มี ${missing} รายการที่ยังไม่มีรหัส Express${editCodes ? " พิมพ์รหัสในช่องแล้วกด Enter เพื่อบันทึก" : ""}`
    : "";

  $("dLines").innerHTML = openLines.map((l, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>
        ${l.express_code
          ? `<button class="so-copy-code" data-copy="${soEsc(l.express_code)}" type="button" title="คัดลอกรหัส">
               <span class="so-code">${soEsc(l.express_code)}</span><span class="so-copy-ico">⧉</span></button>`
          : editCodes
            ? `<input class="so-input sm" data-code-line="${l.id}" placeholder="ใส่รหัส Express" />`
            : `<span class="so-muted">ไม่มีรหัส</span>`}
      </td>
      <td>
        <div class="so-strong">${soEsc(l.product_name || "-")}</div>
        <div class="so-muted">${soEsc([l.category_name, l.variant_label].filter(Boolean).join(" · "))}</div>
      </td>
      <td class="num so-strong">${soQty(l.qty)}</td>
      <td>${soEsc(l.unit || "")}</td>
      <td>${soEsc(l.note || "")}</td>
    </tr>`).join("") || `<tr><td colspan="6" class="so-empty">ไม่มีรายการ</td></tr>`;
}

function renderActions() {
  const o = openOrder;
  const box = $("dActions");
  const mineNow = o.coordinator_id === me.id;
  let html = "";

  if (o.status === "submitted") {
    html = `
      <button class="so-btn danger-ghost" data-act="return" type="button">ตีกลับ</button>
      <span class="so-spacer"></span>
      <button class="so-btn primary" data-act="processing" type="button">รับงาน</button>`;
  } else if (o.status === "processing") {
    html = `
      <button class="so-btn danger-ghost" data-act="return" type="button">ตีกลับ</button>
      <button class="so-btn ghost" data-act="release" type="button">คืนเข้าคิว</button>
      <span class="so-spacer"></span>
      <input id="expressDocNo" class="so-input" placeholder="เลขที่เอกสาร Express" />
      <button class="so-btn primary" data-act="keyed" type="button">คีย์เสร็จแล้ว</button>`;
    if (!mineNow) {
      html = `<span class="so-muted">${soEsc(o.coordinator_name || "คนอื่น")} กำลังคีย์ใบนี้อยู่</span><span class="so-spacer"></span>` + html;
    }
  } else if (o.status === "keyed") {
    html = `<span class="so-muted">คีย์แล้ว เลขที่ ${soEsc(o.express_doc_no || "-")}</span>`;
  } else if (o.status === "returned") {
    html = `<span class="so-muted">รอเซลแก้ไขแล้วส่งใหม่</span>`;
  }
  box.innerHTML = html;
  box.hidden = !html;
}

async function act(kind) {
  const o = openOrder;
  try {
    if (kind === "processing") {
      await soChangeStatus(o.id, "processing");
      soToast("รับงานแล้ว");
    } else if (kind === "release") {
      await soChangeStatus(o.id, "submitted", "คืนเข้าคิว");
      soToast("คืนเข้าคิวแล้ว");
    } else if (kind === "return") {
      const reason = prompt("เหตุผลที่ตีกลับ (เซลจะเห็นข้อความนี้)");
      if (reason === null) return;
      if (!reason.trim()) return soToast("กรุณาใส่เหตุผล", "err");
      await soChangeStatus(o.id, "returned", reason.trim());
      soToast("ตีกลับให้เซลแล้ว");
    } else if (kind === "keyed") {
      const docNo = ($("expressDocNo")?.value || "").trim();
      if (!docNo) return soToast("กรุณาใส่เลขที่เอกสาร Express", "err");
      await soChangeStatus(o.id, "keyed", null, docNo);
      soToast(`บันทึก ${o.order_no} เป็นคีย์แล้ว`);
    }
    await loadQueue();
    await openDetail(o.id);
  } catch (err) {
    console.error(err);
    soToast(err.message, "err");
  }
}

async function saveLineCode(lineId, code) {
  const { error } = await supabaseClient
    .from("sales_order_lines").update({ express_code: code }).eq("id", lineId);
  if (error) return soToast("บันทึกรหัสไม่สำเร็จ: " + error.message, "err");
  const l = openLines.find((x) => x.id === lineId);
  if (l) l.express_code = code;
  renderDetailLines();
  soToast("บันทึกรหัสแล้ว");
}

function closeDetail() {
  $("drawer").hidden = true;
  $("drawerBackdrop").hidden = true;
  openOrder = null;
  history.replaceState(null, "", location.pathname);
}

async function loadBell() {
  if (window.EaBadges) { EaBadges.refresh(); return; } // ตัวกลางวาดกระดิ่ง + เมนู + เด้ง
  const { count } = await supabaseClient
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .eq("user_id", me.id)
    .eq("is_read", false);
  const b = $("bellBadge");
  b.hidden = !count;
  b.textContent = count > 99 ? "99+" : count;
}

// -----------------------------------------------------
// INIT
// -----------------------------------------------------
async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") {
    await protectPage(["admin", "salesCoordinator"]);
  }
  me = await soLoadMe();
  if (!me) return;

  document.querySelectorAll("#statusTabs .so-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#statusTabs .so-tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentTab = btn.dataset.status;
      renderQueue();
    });
  });
  ["searchInput", "saleFilter", "provinceFilter", "dateFrom", "dateTo", "mineOnly"].forEach((id) =>
    $(id).addEventListener(id === "searchInput" ? "input" : "change", () => { renderCounts(); renderQueue(); }));

  $("queueBody").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-id]");
    if (tr) openDetail(tr.dataset.id);
  });
  $("drawerClose").addEventListener("click", closeDetail);
  $("drawerBackdrop").addEventListener("click", closeDetail);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openOrder) closeDetail(); });

  $("dActions").addEventListener("click", (e) => {
    const a = e.target.dataset.act;
    if (a) act(a);
  });
  $("dLines").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-copy]");
    if (btn) soCopy(btn.dataset.copy, `คัดลอก ${btn.dataset.copy} แล้ว`);
  });
  $("dLines").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.dataset.codeLine) {
      const v = e.target.value.trim();
      if (v) saveLineCode(e.target.dataset.codeLine, v);
    }
  });
  $("copyAllBtn").addEventListener("click", () => {
    if (!openLines.length) return;
    soCopy(soExpressText(openLines, true), `คัดลอก ${openLines.length} รายการแล้ว (รหัส จำนวน หน่วย)`);
  });
  $("copyCodesBtn").addEventListener("click", () => {
    if (!openLines.length) return;
    soCopy(soExpressText(openLines, false), `คัดลอก ${openLines.length} รหัสแล้ว`);
  });
  $("refreshBtn").addEventListener("click", () => loadQueue().catch((e) => soToast(e.message, "err")));

  await loadQueue();
  loadBell();

  const idParam = new URLSearchParams(location.search).get("id");
  if (idParam) openDetail(idParam);

  // รีเฟรชคิวทุก 1 นาที เผื่อมีใบใหม่เข้ามา
  setInterval(() => {
    if (!openOrder) loadQueue().catch(() => {});
    loadBell().catch(() => {});
  }, 60000);
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
