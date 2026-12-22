// =====================================================
// coord-common.js — ของที่หน้าประสานงานขายใช้ร่วมกัน (หน้าแรก + คิว)
// โหลดหลัง orders-common.js
//
// การแบ่งงาน: profiles.coordinator_id ของเซล = ประสานงานขายที่ดูแล (Admin ตั้งที่หน้า "ทีม Sales")
//  - ใบของเซลที่ฉันดูแล = คิวของฉัน
//  - เซลที่ยังไม่มีผู้ดูแล (หรือผู้ดูแลถูกระงับ/ไม่ใช่ประสานงานแล้ว) = "ยังไม่มีผู้ดูแล" ทุกคนช่วยกันได้
//  - ถ้ายังไม่ได้รัน SQL (ไม่มีคอลัมน์ coordinator_id) → ทุกใบเป็นคิวของทุกคนเหมือนเดิม
// =====================================================

const CZ_STATUSES = ["submitted", "processing", "returned", "keyed"];

const czRoleKey = (r) => { const k = String(r || "").trim().toLowerCase().replace(/\s/g, ""); return k === "sale" ? "sales" : k === "salescoordinator" ? "salesCoordinator" : k; };
const czActive = (u) => String(u?.status || "active").trim().toLowerCase() === "active";
const czName = (u) => u?.display_name || u?.username || u?.email || "-";
const czFirst = (s) => String(s || "").trim().split(/\s+/)[0] || "-";
const czInitial = (s) => soEsc(String(s || "?").trim().charAt(0) || "?");

// เวลารอ เช่น "9 นาที" "2 ชม. 10 น." "3 วัน"
function czWait(fromIso) {
  if (!fromIso) return "-";
  const min = Math.max(0, Math.floor((Date.now() - new Date(fromIso).getTime()) / 60000));
  if (min < 1) return "เพิ่งส่ง";
  if (min < 60) return `${min} นาที`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ชม.${min % 60 ? ` ${min % 60} น.` : ""}`;
  return `${Math.floor(h / 24)} วัน`;
}
const czWaitLong = (fromIso) => fromIso && Date.now() - new Date(fromIso).getTime() > 60 * 60000; // รอเกิน 1 ชม.
function czTime(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const t = d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
  if (today) return `${t} น.`;
  const y = new Date(Date.now() - 864e5).toDateString() === d.toDateString();
  return y ? `เมื่อวาน ${t}` : `${soDate(iso)} ${t}`;
}
const czIsToday = (iso) => !!iso && new Date(iso).toDateString() === new Date().toDateString();

// -----------------------------------------------------
// ทีม: เซล + ประสานงานขาย + ใครดูแลใคร
// -----------------------------------------------------
async function czLoadTeam(me) {
  let res = await supabaseClient.from("profiles")
    .select("id, email, username, display_name, role, status, area, coordinator_id");
  let noCol = false;
  if (res.error && /coordinator_id/.test(res.error.message || "")) {
    noCol = true;
    res = await supabaseClient.from("profiles").select("id, email, username, display_name, role, status, area");
  }
  const all = res.error ? [] : (res.data || []);
  const byId = new Map(all.map((u) => [u.id, u]));
  const coords = all.filter((u) => czRoleKey(u.role) === "salesCoordinator" && czActive(u))
    .sort((a, b) => czName(a).localeCompare(czName(b), "th"));
  const coordIds = new Set(coords.map((c) => c.id));
  const sales = all.filter((u) => czRoleKey(u.role) === "sales")
    .sort((a, b) => czName(a).localeCompare(czName(b), "th"));

  // ผู้ดูแลจริงของเซล ("" = ยังไม่มี)
  const ownerOf = (saleId) => {
    if (noCol) return "";
    const s = byId.get(saleId);
    return s && coordIds.has(s.coordinator_id) ? s.coordinator_id : "";
  };
  const salesOf = (coordId) => sales.filter((s) => ownerOf(s.id) === coordId);
  const isAdmin = czRoleKey(me.role) === "admin";

  return {
    all, byId, coords, sales, noCol, ownerOf, salesOf, isAdmin, meId: me.id,
    mySales: isAdmin || noCol ? [] : salesOf(me.id),
    unassigned: sales.filter((s) => czActive(s) && !ownerOf(s.id)),
    // 22 ธ.ค. 69: ประสานงานเห็นเฉพาะเซลที่ตัวเองดูแล + เซลที่ยังไม่มีผู้ดูแล (SQL 015) · Admin เห็นทุกคน
    canSee(saleId) {
      if (isAdmin || noCol) return true;
      const o = ownerOf(String(saleId || ""));
      return !o || o === me.id;
    },
    visibleSales: isAdmin || noCol ? sales : sales.filter((s) => { const o = ownerOf(s.id); return !o || o === me.id; }),
    // ใบนี้อยู่ในขอบเขตไหน
    inScope(order, scope) {
      if (noCol || !scope || scope.kind === "all") return true;
      const owner = ownerOf(order.sale_id);
      if (scope.kind === "mine") return isAdmin ? true : owner === me.id;
      if (scope.kind === "sale") return order.sale_id === scope.id;
      if (scope.kind === "coord") return owner === scope.id;
      if (scope.kind === "none") return !owner;
      return true;
    },
  };
}

// -----------------------------------------------------
// ตัวกรอง "เซล" ที่ใช้ร่วมกันหลายหน้า (22 ธ.ค. 69)
//   all  = ทั้งหมด (allLabel)
//   mine = เซลที่ฉันดูแลจริงๆ (profiles.coordinator_id = ฉัน) · ไม่รวมเซลที่ยังไม่มีผู้ดูแล
//   none = เซลที่ยังไม่มีผู้ดูแล
//   sale:<id> = รายคน
// -----------------------------------------------------
function czScopeOptions(team, opt = {}) {
  const o = (v, t) => `<option value="${soEsc(v)}">${soEsc(t)}</option>`;
  const saleOpt = (s) => o("sale:" + s.id, czName(s));
  if (team.isAdmin || team.noCol) return o("all", opt.allLabel || "เซลทุกคน") + team.sales.map(saleOpt).join("");
  const mine = team.mySales;
  const un = team.sales.filter((s) => !team.ownerOf(s.id));
  const others = opt.withOthers ? team.sales.filter((s) => team.ownerOf(s.id) && !mine.includes(s)) : [];
  return o("all", opt.allLabel || "ทั้งหมด") + o("mine", `เซลที่ฉันดูแล (${mine.length})`)
    + (un.length ? o("none", `ยังไม่มีผู้ดูแล (${un.length})`) : "")
    + (mine.length ? `<optgroup label="เซลที่ฉันดูแล">${mine.map(saleOpt).join("")}</optgroup>` : "")
    + (un.length ? `<optgroup label="ยังไม่มีผู้ดูแล">${un.map(saleOpt).join("")}</optgroup>` : "")
    + (others.length ? `<optgroup label="เซลคนอื่น (ดูอย่างเดียว)">${others.map(saleOpt).join("")}</optgroup>` : "");
}
function czScopeOk(team, v, saleId) {
  v = String(v || "all");
  const id = String(saleId || "");
  if (v === "all") return true;
  if (v === "mine") return !team.noCol && team.ownerOf(id) === team.meId;
  if (v === "none") return !team.ownerOf(id);
  return v.toLowerCase() === "sale:" + id.toLowerCase();
}
// ข้อความตอนตารางว่าง ถ้าเลือก "เซลที่ฉันดูแล" แต่ยังไม่มีใครถูกกำหนดให้
const czMineEmptyHint = (team, v) => v === "mine" && !team.mySales.length
  ? "ยังไม่มีเซลที่คุณดูแล · ให้ Admin กำหนดผู้ดูแลในหน้า \"ทีม Sales\"" : "";

// -----------------------------------------------------
// ใบสั่งซื้อ: ค้าง (ทั้งหมด) + ตีกลับ/คีย์แล้ว 60 วันล่าสุด
// -----------------------------------------------------
const CZ_ORDER_COLS = "id, order_no, sale_id, sale_name, shop_id, shop_name, province, status, coordinator_id, coordinator_name, submitted_at, keyed_at, updated_at, delivery_date, express_doc_no, sales_order_lines(count)";

async function czLoadOrders() {
  const since = new Date(Date.now() - 60 * 864e5).toISOString();
  const [openRes, doneRes] = await Promise.all([
    supabaseClient.from("sales_orders").select(CZ_ORDER_COLS)
      .in("status", ["submitted", "processing"]).order("submitted_at", { ascending: true }),
    supabaseClient.from("sales_orders").select(CZ_ORDER_COLS)
      .in("status", ["returned", "keyed"]).gte("updated_at", since)
      .order("updated_at", { ascending: false }).limit(1000),
  ]);
  if (openRes.error) throw openRes.error;
  return [...(openRes.data || []), ...(doneRes.data || [])];
}
const czLineCount = (o) => o.sales_order_lines?.[0]?.count ?? 0;

// ข้อความล่าสุดจากเซล (ไม่นับข้อความของตัวเอง)
async function czRecentMessages(me, orderIds, limit = 12) {
  if (!orderIds.length) return [];
  const { data, error } = await supabaseClient.from("sales_order_comments")
    .select("id, order_id, author_id, author_name, body, created_at")
    .in("order_id", orderIds.slice(0, 300))
    .neq("author_id", me.id)
    .order("created_at", { ascending: false }).limit(limit);
  return error ? [] : (data || []);
}

// -----------------------------------------------------
// โครงหน้า: ชื่อ ออกจากระบบ
// -----------------------------------------------------
function czInitShell(me) {
  const nm = document.getElementById("czMeName");
  if (nm) nm.textContent = czFirst(me.name);
  const av = document.getElementById("czMeAv");
  if (av) av.textContent = String(me.name || "?").trim().charAt(0);
  const lo = document.getElementById("czLogout");
  if (lo) lo.addEventListener("click", () => (typeof logout === "function" ? logout() : (location.href = "/pages/auth/login.html")));
  if (window.EaBadges) EaBadges.refresh();
}
