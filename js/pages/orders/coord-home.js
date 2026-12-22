// =====================================================
// coord-home.js — หน้าแรกประสานงานขาย
//   เซลที่ฉันดูแล (การ์ดละคน) · ตัวเลขงานวันนี้ · ช่วยดูแทนเพื่อน · ข้อความล่าสุดจากเซล
// =====================================================

let me = null;
let team = null;
let orders = [];
const $ = (id) => document.getElementById(id);
const Q = "/pages/orders/order-queue.html";

function countBy(list) {
  const c = { submitted: 0, processing: 0, returned: 0, keyedToday: 0 };
  list.forEach((o) => {
    if (o.status === "keyed") { if (czIsToday(o.keyed_at)) c.keyedToday++; }
    else if (c[o.status] != null) c[o.status]++;
  });
  return c;
}

function render() {
  const mineScope = { kind: "mine" };
  const mine = orders.filter((o) => team.inScope(o, mineScope));
  const c = countBy(mine);
  const waiting = mine.filter((o) => o.status === "submitted");
  const oldest = waiting[0]; // เรียงตามเวลาส่งอยู่แล้ว

  $("hello").textContent = `สวัสดี ${czFirst(me.name)}`;
  const day = new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "short", year: "numeric" });
  $("helloSub").textContent = team.isAdmin
    ? `ผู้ดูแลระบบ · เห็นคิวทุกคน · ${day}`
    : team.noCol ? `ประสานงานขาย · ${day}` : `ประสานงานขาย · ดูแลเซล ${team.mySales.length} คน · ${day}`;
  $("noColNotice").hidden = !team.noCol;

  $("sWait").textContent = c.submitted;
  const apq = $("apQueue");
  if (apq) { apq.textContent = c.submitted; apq.hidden = !c.submitted; }
  $("sMine").textContent = orders.filter((o) => o.status === "processing" && o.coordinator_id === me.id).length;
  $("sRet").textContent = c.returned;
  $("sDone").textContent = c.keyedToday;
  $("sOld").textContent = oldest ? czWait(oldest.submitted_at) : "-";
  $("sOldBox").classList.toggle("o", !!oldest && czWaitLong(oldest.submitted_at));

  // ---------- เซลที่ฉันดูแล ----------
  let cards = team.mySales;
  if (team.isAdmin || team.noCol) {
    // Admin / ยังไม่แบ่ง: แสดงเซลที่มีใบค้างอยู่
    const ids = new Set(orders.filter((o) => ["submitted", "processing"].includes(o.status)).map((o) => o.sale_id));
    cards = team.sales.filter((s) => ids.has(s.id));
    $("mySalesTitle").textContent = "เซลที่มีใบค้าง";
    $("mySalesSub").textContent = "";
  } else {
    $("mySalesTitle").textContent = "เซลที่ฉันดูแล";
    $("mySalesSub").textContent = cards.length ? `ใบสั่งซื้อของ ${cards.length} คนนี้เข้าคิวของคุณ` : "";
  }
  if (!cards.length) {
    $("salesCards").innerHTML = `<div class="help"><div class="empty">${team.isAdmin || team.noCol
      ? "ไม่มีใบค้าง"
      : "ยังไม่มีเซลในความดูแลของคุณ ให้ Admin กำหนดที่หน้า “ทีม Sales” · ระหว่างนี้ช่วยดูคิว “ยังไม่มีผู้ดูแล” ด้านล่างได้"}</div></div>`;
  } else {
    $("salesCards").innerHTML = cards.map((s) => {
      const list = orders.filter((o) => o.sale_id === s.id);
      const k = countBy(list);
      const open = list.filter((o) => ["submitted", "processing"].includes(o.status)).slice(0, 3);
      const cell = (label, n, cls) => `<div class="${n ? cls : "z"}"><small>${label}</small><b>${n}</b></div>`;
      return `<div class="sc">
        <div class="hd"><div class="av">${czInitial(czName(s))}</div>
          <div><div class="nm">${soEsc(czName(s))}</div><div class="sub">${soEsc([s.username, s.area].filter(Boolean).join(" · ") || "-")}</div></div></div>
        <div class="cnt">${cell("รอคีย์", k.submitted, "hot")}${cell("กำลังคีย์", k.processing, "")}${cell("ตีกลับ", k.returned, "")}${cell("เสร็จวันนี้", k.keyedToday, "")}</div>
        <div class="mini">${open.length ? open.map((o) => `
          <a href="${Q}?id=${o.id}"><span class="no mono">${soEsc(o.order_no)}</span><span class="nm2">${soEsc(o.shop_name || "-")}</span><span class="sp"></span>
          ${o.status === "processing"
            ? `<span class="w">${o.coordinator_id === me.id ? "คุณกำลังคีย์" : soEsc(czFirst(o.coordinator_name)) + " กำลังคีย์"}</span>`
            : `<span class="${czWaitLong(o.submitted_at) ? "o" : "w"}">${czWait(o.submitted_at)}</span>`}</a>`).join("")
          : `<div class="none">ไม่มีใบค้าง</div>`}</div>
        <a class="btn go" href="${Q}?sale=${encodeURIComponent(s.id)}">ดูคิวของ ${soEsc(czFirst(czName(s)))}</a>
      </div>`;
    }).join("");
  }

  // ---------- ช่วยดูแทนเพื่อน ----------
  if (team.noCol) {
    $("helpList").innerHTML = `<div class="empty">ยังไม่ได้แบ่งเซล ทุกคนใช้คิวเดียวกัน</div>`;
  } else {
    // ประสานงานเห็นเฉพาะเซลของตัวเอง (SQL 015) → ไม่แสดงคิวของเพื่อน เหลือแค่เซลที่ยังไม่มีผู้ดูแล
    const rows = team.coords.filter((c2) => c2.id !== me.id && team.isAdmin).map((c2) => {
      const ss = team.salesOf(c2.id);
      const k = countBy(orders.filter((o) => team.inScope(o, { kind: "coord", id: c2.id })));
      return `<div class="r"><div class="av">${czInitial(czName(c2))}</div><b>${soEsc(czName(c2))}</b>
        <span class="muted">${ss.length ? "ดูแล " + soEsc(ss.map((s) => czFirst(czName(s))).join(", ")) : "ยังไม่มีเซลในความดูแล"}</span>
        <span class="sp"></span><span class="muted">รอคีย์ ${k.submitted} · กำลังคีย์ ${k.processing}</span>
        <a class="btn g sm" href="${Q}?coord=${encodeURIComponent(c2.id)}">เปิดคิว</a></div>`;
    });
    const un = team.unassigned;
    const kUn = countBy(orders.filter((o) => team.inScope(o, { kind: "none" })));
    if (un.length || kUn.submitted || kUn.processing) {
      rows.push(`<div class="r"><div class="av y">!</div><b>เซลที่ยังไม่มีผู้ดูแล</b>
        <span class="muted">${un.length ? soEsc(un.map((s) => czFirst(czName(s))).join(", ")) + " · Admin ยังไม่ได้กำหนด" : "-"}</span>
        <span class="sp"></span><span class="muted">รอคีย์ ${kUn.submitted} · กำลังคีย์ ${kUn.processing}</span>
        <a class="btn g sm" href="${Q}?coord=none">เปิดคิว</a></div>`);
    }
    $("helpList").innerHTML = rows.join("") || `<div class="empty">${team.isAdmin ? "ยังไม่มีประสานงานขายคนอื่น" : "ไม่มี"}</div>`;
    if (!team.isAdmin) {
      $("helpHead").innerHTML = `<h3>เซลที่ยังไม่มีผู้ดูแล</h3><span class="muted">ประสานงานทุกคนช่วยกันได้ จนกว่า Admin จะกำหนดผู้ดูแล</span>`;
      $("helpHead").hidden = $("helpList").hidden = !rows.length;
    }
  }
}

async function renderMessages() {
  const mineIds = orders.filter((o) => team.inScope(o, { kind: "mine" }) || o.coordinator_id === me.id).map((o) => o.id);
  const msgs = await czRecentMessages(me, mineIds, 12);
  const byId = new Map(orders.map((o) => [o.id, o]));
  $("msgList").innerHTML = msgs.length ? msgs.map((m) => {
    const o = byId.get(m.order_id);
    return `<a class="msg" href="${Q}?id=${m.order_id}">
      <div class="av g">${czInitial(m.author_name)}</div>
      <div><div class="m"><b>${soEsc(czFirst(m.author_name))}</b> · <span class="mono">${soEsc(o?.order_no || "")}</span> · ${czTime(m.created_at)}</div>
      <div class="t">${soEsc(m.body).slice(0, 160)}</div></div></a>`;
  }).join("") : `<div class="muted">ยังไม่มีข้อความ</div>`;
}

async function load() {
  [team, orders] = await Promise.all([czLoadTeam(me), czLoadOrders()]);
  render();
  renderMessages().catch(() => {});
}

async function init() {
  await soWaitForSupabase();
  if (typeof protectPage === "function") await protectPage(["admin", "salesCoordinator"]);
  me = await soLoadMe();
  if (!me) return;
  czInitShell(me);

  $("czSearch").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.value.trim()) location.href = `${Q}?q=${encodeURIComponent(e.target.value.trim())}`;
  });
  document.addEventListener("keydown", (e) => {
    if (/input|textarea|select/i.test(document.activeElement?.tagName || "") || e.ctrlKey || e.metaKey || e.altKey) return;
    // ใช้ e.code → ใช้ได้ทั้งแป้นไทย/อังกฤษ
    if (e.code === "Slash") { e.preventDefault(); $("czSearch").focus(); }
    if (e.code === "KeyQ") location.href = Q;
  });

  await load();
  setInterval(() => { if (!document.hidden) load().catch(() => {}); }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load().catch(() => {}); });
}

init().catch((err) => {
  console.error(err);
  soToast("โหลดไม่สำเร็จ: " + err.message, "err");
});
