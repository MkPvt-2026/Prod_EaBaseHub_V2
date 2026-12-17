// =====================================================
// my-orders.js — รายการใบสั่งซื้อของเซล
// =====================================================

let myOrders = [];
let currentTab = "all";

function matchTab(o) {
  if (currentTab === "all") return o.status !== "cancelled";
  if (currentTab === "waiting") return o.status === "submitted" || o.status === "processing";
  return o.status === currentTab;
}

function renderCounts() {
  const c = { all: 0, draft: 0, returned: 0, waiting: 0, keyed: 0 };
  myOrders.forEach((o) => {
    if (o.status !== "cancelled") c.all++;
    if (o.status === "draft") c.draft++;
    if (o.status === "returned") c.returned++;
    if (o.status === "submitted" || o.status === "processing") c.waiting++;
    if (o.status === "keyed") c.keyed++;
  });
  Object.entries(c).forEach(([k, v]) => {
    const el = document.querySelector(`[data-cnt="${k}"]`);
    if (el) el.textContent = v;
  });
}

function renderTable() {
  const tbody = document.getElementById("orderTableBody");
  const kw = (document.getElementById("searchInput").value || "").trim().toLowerCase();

  const rows = myOrders.filter(matchTab).filter((o) =>
    !kw || `${o.order_no} ${o.shop_name}`.toLowerCase().includes(kw));

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="so-empty">ยังไม่มีใบสั่งซื้อ</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((o) => {
    const editable = o.status === "draft" || o.status === "returned";
    return `
      <tr data-id="${o.id}">
        <td><span class="so-code">${soEsc(o.order_no)}</span></td>
        <td>${soDate(o.order_date)}</td>
        <td>
          <div class="so-strong">${soEsc(o.shop_name)}</div>
          <div class="so-muted">${soEsc(o.province || "")}</div>
        </td>
        <td class="num">${o.sales_order_lines?.[0]?.count ?? 0}</td>
        <td>${soStatusBadge(o.status)}
          ${o.status === "returned" && o.return_reason
            ? `<div class="so-muted so-warn-text">${soEsc(o.return_reason)}</div>` : ""}</td>
        <td>${soEsc(o.express_doc_no || "-")}</td>
        <td class="so-actions">
          <a class="so-btn small" href="/pages/orders/order-form.html?id=${o.id}">${editable ? "แก้ไข" : "ดู"}</a>
          <a class="so-btn small ghost" href="/pages/orders/order-form.html?reorder=${o.id}">สั่งซ้ำ</a>
        </td>
      </tr>`;
  }).join("");
}

async function loadOrders(me) {
  const { data, error } = await supabaseClient
    .from("sales_orders")
    .select("id, order_no, order_date, shop_name, province, status, express_doc_no, return_reason, created_at, sales_order_lines(count)")
    .eq("sale_id", me.id)
    .order("created_at", { ascending: false })
    .limit(300);

  if (error) {
    console.error(error);
    document.getElementById("orderTableBody").innerHTML =
      `<tr><td colspan="7" class="so-empty">โหลดไม่สำเร็จ: ${soEsc(error.message)}</td></tr>`;
    return;
  }
  myOrders = data || [];
  renderCounts();
  renderTable();
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") {
    await protectPage(["admin", "sales", "manager", "user"]);
  }
  const me = await soLoadMe();
  if (!me) return;

  document.querySelectorAll("#statusTabs .so-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#statusTabs .so-tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentTab = btn.dataset.status;
      renderTable();
    });
  });
  document.getElementById("searchInput").addEventListener("input", renderTable);

  await loadOrders(me);
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
