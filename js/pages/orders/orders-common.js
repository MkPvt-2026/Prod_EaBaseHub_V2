// =====================================================
// orders-common.js — ของที่หน้าใบสั่งซื้อทุกหน้าใช้ร่วมกัน
// โหลดหลัง supabaseClient.js / roleConfig.js / auth.js
// =====================================================

const SO_STATUS = {
  draft:      { label: "ร่าง",                 cls: "st-draft" },
  submitted:  { label: "ส่งแล้ว รอคีย์",        cls: "st-submitted" },
  processing: { label: "กำลังคีย์",             cls: "st-processing" },
  returned:   { label: "ตีกลับให้แก้",          cls: "st-returned" },
  keyed:      { label: "คีย์เข้า Express แล้ว", cls: "st-keyed" },
  cancelled:  { label: "ยกเลิก",               cls: "st-cancelled" },
};

function soStatusBadge(status) {
  const s = SO_STATUS[status] || { label: status, cls: "" };
  return `<span class="so-badge ${s.cls}">${s.label}</span>`;
}

function soEsc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function soDate(d) {
  if (!d) return "-";
  const dt = new Date(d);
  if (isNaN(dt)) return "-";
  return dt.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
}

function soDateTime(d) {
  if (!d) return "-";
  const dt = new Date(d);
  if (isNaN(dt)) return "-";
  return dt.toLocaleString("th-TH", {
    day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

function soQty(n) {
  const v = Number(n);
  return Number.isFinite(v) ? v.toLocaleString("th-TH", { maximumFractionDigits: 3 }) : "-";
}

function soToday() {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d - off).toISOString().slice(0, 10);
}

async function soWaitForSupabase(maxMs = 5000) {
  const start = Date.now();
  while (typeof supabaseClient === "undefined") {
    if (Date.now() - start > maxMs) throw new Error("Supabase ยังไม่โหลด");
    await new Promise((r) => setTimeout(r, 100));
  }
}

// โหลด session + profile ของผู้ใช้ปัจจุบัน
async function soLoadMe() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) {
    window.location.href = "/pages/auth/login.html";
    return null;
  }
  const { data: profile } = await supabaseClient
    .from("profiles")
    .select("*")
    .eq("id", session.user.id)
    .single();

  const me = {
    id: session.user.id,
    email: session.user.email,
    role: profile?.role || "user",
    area: profile?.area || null,
    name: profile?.display_name || profile?.username || session.user.email,
  };

  const nameEl = document.getElementById("userName");
  if (nameEl) nameEl.textContent = me.name;
  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn && typeof logout === "function") logoutBtn.addEventListener("click", logout);

  return me;
}

// ข้อความแจ้งสั้นๆ มุมจอ
function soToast(msg, type = "ok") {
  let box = document.getElementById("soToast");
  if (!box) {
    box = document.createElement("div");
    box.id = "soToast";
    box.className = "so-toast";
    document.body.appendChild(box);
  }
  box.textContent = msg;
  box.className = `so-toast show ${type}`;
  clearTimeout(box._t);
  box._t = setTimeout(() => (box.className = "so-toast"), 2600);
}

async function soCopy(text, okMsg = "คัดลอกแล้ว") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // สำรองสำหรับ browser ที่ไม่ให้ใช้ clipboard API
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  soToast(okMsg);
}

// เรียกฟังก์ชันเปลี่ยนสถานะใน DB
async function soChangeStatus(orderId, to, comment = null, expressDocNo = null) {
  const { data, error } = await supabaseClient.rpc("so_change_status", {
    p_order_id: orderId,
    p_to: to,
    p_comment: comment,
    p_express_doc_no: expressDocNo,
  });
  if (error) throw new Error(error.message);
  return data;
}

// ข้อความสำหรับวางลง Express: รหัส <Tab> จำนวน <Tab> หน่วย ทีละบรรทัด
function soExpressText(lines, withQty = true) {
  return lines
    .map((l) => (withQty
      ? [l.express_code || "", l.qty ?? "", l.unit || ""].join("\t")
      : (l.express_code || "")))
    .join("\n");
}

// =====================================================
// แถบสถานะ (แบบ Odoo): ร่าง > ส่งแล้ว > กำลังคีย์ > คีย์แล้ว
// =====================================================
function soStatusBar(status) {
  const steps = [
    ["draft", "ร่าง"],
    ["submitted", "ส่งแล้ว รอคีย์"],
    ["processing", "กำลังคีย์"],
    ["keyed", "คีย์เข้า Express แล้ว"],
  ];
  if (status === "cancelled") {
    return `<div class="so-statusbar is-cancelled"><span class="so-step current">ยกเลิกแล้ว</span></div>`;
  }
  // ใบที่ถูกตีกลับ: แสดงขั้นตีกลับแทน "กำลังคีย์"
  if (status === "returned") steps[2] = ["returned", "ตีกลับให้แก้"];
  const idx = steps.findIndex(([k]) => k === status);
  return `<div class="so-statusbar">${steps.map(([k, label], i) => `
    <span class="so-step ${i < idx ? "done" : ""} ${i === idx ? "current" : ""} ${k === "returned" ? "warn" : ""}">${label}</span>`).join("")}
  </div>`;
}

// =====================================================
// ช่องคุย + ประวัติในใบ (แบบ chatter ของ Odoo)
//   soMountChatter(el, order, { canWrite })
// =====================================================
async function soMountChatter(el, order, opts = {}) {
  const canWrite = opts.canWrite !== false;
  el.innerHTML = `
    <div class="so-chatter">
      ${canWrite ? `
      <div class="so-chat-compose">
        <textarea class="so-input" rows="2" placeholder="พิมพ์ข้อความถึง${opts.toLabel || "อีกฝั่ง"}... (Ctrl+Enter เพื่อส่ง)"></textarea>
        <button class="so-btn primary small" type="button">ส่งข้อความ</button>
      </div>` : ""}
      <ul class="so-chat-list"><li class="so-muted">กำลังโหลด...</li></ul>
    </div>`;

  const list = el.querySelector(".so-chat-list");

  async function load() {
    const [evRes, cmRes] = await Promise.all([
      supabaseClient.from("sales_order_events").select("*").eq("order_id", order.id).order("created_at"),
      supabaseClient.from("sales_order_comments").select("*").eq("order_id", order.id).order("created_at"),
    ]);
    const items = [
      ...(evRes.data || []).map((e) => ({ kind: "event", at: e.created_at, who: e.actor_name, e })),
      ...(cmRes.data || []).map((c) => ({ kind: "comment", at: c.created_at, who: c.author_name, c })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1)); // ล่าสุดอยู่บน

    list.innerHTML = items.length ? items.map((it) => {
      const initial = soEsc((it.who || "?").trim().charAt(0));
      if (it.kind === "comment") {
        return `<li class="so-chat-item">
          <span class="so-chat-avatar">${initial}</span>
          <div class="so-chat-body">
            <div class="so-chat-meta"><b>${soEsc(it.who || "-")}</b> <span class="so-muted">${soDateTime(it.at)}</span></div>
            <div class="so-chat-text">${soEsc(it.c.body).replace(/\n/g, "<br/>")}</div>
          </div></li>`;
      }
      const e = it.e;
      return `<li class="so-chat-item is-log">
        <span class="so-chat-avatar log">•</span>
        <div class="so-chat-body">
          <div class="so-chat-meta"><b>${soEsc(it.who || "-")}</b> <span class="so-muted">${soDateTime(it.at)}</span></div>
          <div class="so-chat-text">
            ${e.from_status ? `${soStatusBadge(e.from_status)} → ` : ""}${soStatusBadge(e.to_status)}
            ${e.comment ? `<span class="so-muted">· ${soEsc(e.comment)}</span>` : ""}
          </div>
        </div></li>`;
    }).join("") : `<li class="so-muted">ยังไม่มีความเคลื่อนไหว</li>`;
  }

  if (canWrite) {
    const ta = el.querySelector("textarea");
    const btn = el.querySelector(".so-chat-compose button");
    const send = async () => {
      const body = ta.value.trim();
      if (!body) return;
      btn.disabled = true;
      const { error } = await supabaseClient.rpc("so_add_comment", { p_order_id: order.id, p_body: body });
      btn.disabled = false;
      if (error) return soToast(error.message, "err");
      ta.value = "";
      soToast("ส่งข้อความแล้ว");
      load();
    };
    btn.addEventListener("click", send);
    ta.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) send(); });
  }

  await load();
  return { reload: load };
}
