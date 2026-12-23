document.addEventListener("DOMContentLoaded", async () => {

  await protectPage(["admin","sales","manager","user","salesCoordinator"]);

  await loadUserHeader();

  setupLogout();

});

// =====================================================
// 👤 LOAD USER HEADER
// =====================================================
async function loadUserHeader() {

  try {

    // ดึง session
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      console.error("Session error:", error);
      return;
    }

    const session = data.session;

    if (!session) {
      console.warn("No session found");
      return;
    }

    const userId = session.user.id;

    // ดึง profile
    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles")
      .select("display_name, role")
      .eq("id", userId)
      .single();

    if (profileError) {
      console.error("Profile error:", profileError);
    }

    const name = profile?.display_name || session.user.email;
    const role = profile?.role || "user";

    // ===== แสดงบนหน้าเว็บ =====
    const userName = document.getElementById("userName");
    const userRole = document.getElementById("userRole");
    const userAvatar = document.getElementById("userAvatar");

    if (userName) userName.textContent = name;
    if (userRole) userRole.textContent = role;

    // Avatar ตัวอักษรแรก
    if (userAvatar) {
      userAvatar.textContent = name.charAt(0).toUpperCase();
    }

  } catch (err) {
    console.error("loadUserHeader error:", err);
  }

}


// =====================================================
// 🚪 LOGOUT
// =====================================================
function setupLogout() {

  const logoutBtn = document.getElementById("logoutBtn");

  if (!logoutBtn) return;

  logoutBtn.addEventListener("click", async () => {

    await supabaseClient.auth.signOut();

    window.location.href = "/pages/auth/login.html";

  });

}


let currentUserId = null;
let realtimeChannel = null;
let isLoading = false;

function escapeHtml(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTime(dateStr) {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return "";
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return "เมื่อสักครู่";
  if (diff < 3600) return `${Math.floor(diff / 60)} นาทีที่แล้ว`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ชั่วโมงที่แล้ว`;
  if (diff < 604800) return `${Math.floor(diff / 86400)} วันที่แล้ว`;
  return date.toLocaleString("th-TH");
}

// icon ตามประเภทแจ้งเตือน
function getIcon(type) {
  const icons = {
    comment: "💬",
    reply: "↩️",
    like: "❤️",
    follow: "👤",
    mention: "@",
    general: "🔔",
    // งานอนุมัติ (approval-notify.js)
    approval: "📄",
    approval_new: "📥",
    approval_ok: "✅",
    approval_bad: "⛔",
    approval_info: "📝"
  };
  return icons[type] || "🔔";
}

// ไอคอน + สีของหน้าเซล (html.sr-on) — ชุดเดียวกับหน้าอื่นของเซล
const NT_ICONS = {
  comment: ["chat", "nt-blue"],
  reply: ["reply", "nt-blue"],
  mention: ["alternate_email", "nt-blue"],
  approval: ["description", "nt-blue"],
  approval_new: ["inbox", "nt-blue"],
  approval_ok: ["check_circle", "nt-green"],
  approval_bad: ["block", "nt-red"],
  approval_info: ["edit_note", "nt-amber"],
  missing_report: ["schedule", "nt-amber"],
  weekly_reminder: ["schedule", "nt-amber"],
};

// กลุ่มวัน: วันนี้ / เมื่อวาน / ก่อนหน้านี้
function dayGroup(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "ก่อนหน้านี้";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  return d >= today ? "วันนี้" : d >= yesterday ? "เมื่อวาน" : "ก่อนหน้านี้";
}

// เวลาแบบสั้นของหน้าเซล: วันนี้/เมื่อวาน = เวลา · เก่ากว่านั้น = วันที่ + เวลา
function shortTime(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
  if (dayGroup(dateStr) !== "ก่อนหน้านี้") return `${time} น.`;
  return `${d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" })} ${time} น.`;
}

let ntList = [];
let ntFilter = "all";

// ตัวเลขบนแท็บ + ปุ่มอ่านทั้งหมด (หน้าเซล)
function paintTabs() {
  const unread = ntList.filter((n) => !n.is_read).length;
  const all = document.getElementById("ntAll");
  const un = document.getElementById("ntUnread");
  const readAll = document.getElementById("ntReadAllBtn");
  if (all) all.textContent = ntList.length;
  if (un) un.textContent = unread;
  if (readAll) readAll.disabled = !unread;
}

// สร้าง link จากข้อมูล notification
function buildLink(item) {
  if (item.link) return item.link;
  if (item.post_id) {
    const base = `/pages/reports/report.html?id=${encodeURIComponent(item.post_id)}`;
    return item.comment_id
      ? `${base}#comment-${encodeURIComponent(item.comment_id)}`
      : base;
  }
  return null;
}

async function loadNotifications() {
  if (isLoading) return;
  isLoading = true;

  const container = document.getElementById("notificationList");
  if (!container) {
    isLoading = false;
    return;
  }

  try {
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
    if (authError) throw authError;
    if (!user) {
      container.innerHTML = `<div class="notif-error">กรุณาเข้าสู่ระบบก่อน</div>`;
      return;
    }
    currentUserId = user.id;

    const { data, error } = await supabaseClient
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    const list = data || [];
    ntList = list;
    renderNotifications(list);
    updateUnreadBadge(list);

    if (!realtimeChannel) setupRealtime(user.id);
  } catch (err) {
    console.error("โหลดแจ้งเตือนไม่สำเร็จ:", err);
    container.innerHTML = `<div class="notif-error">เกิดข้อผิดพลาด: ${escapeHtml(err.message)}</div>`;
  } finally {
    isLoading = false;
  }
}

function renderNotifications(list) {
  const container = document.getElementById("notificationList");
  if (!container) return;
  container.innerHTML = "";
  paintTabs();
  if (ntFilter === "unread") list = list.filter((n) => !n.is_read);

  if (!list.length) {
    container.innerHTML = `<div class="notif-empty">${ntFilter === "unread" ? "อ่านครบทุกรายการแล้ว" : "ไม่มีแจ้งเตือน"}<span class="nt-old"> 🎉</span></div>`;
    return;
  }

  const frag = document.createDocumentFragment();
  let group = null, groupName = "";

  list.forEach(item => {
    const day = dayGroup(item.created_at);
    if (!group || day !== groupName) {
      groupName = day;
      group = document.createElement("section");
      group.className = "nt-group";
      group.innerHTML = `<h2 class="nt-day">${day}</h2>`;
      frag.appendChild(group);
    }
    const div = document.createElement("div");
    div.className = `notif-item ${item.is_read ? "" : "unread"}`;
    div.dataset.id = item.id;

    const link = buildLink(item);
    const icon = getIcon(item.type);
    const [ntIcon, ntTone] = NT_ICONS[item.type] || ["notifications", "nt-gray"];
    if (link) div.classList.add("has-link");
    div.tabIndex = 0;
    div.setAttribute("role", link ? "link" : "button");
    div.addEventListener("keydown", (e) => { if (e.key === "Enter") div.click(); });

    div.innerHTML = `
      <div class="notif-row">
        <div class="notif-icon">${icon}</div>
        <span class="nt-ic ${ntTone} material-symbols-outlined" aria-hidden="true">${ntIcon}</span>
        <div class="notif-body">
          <div class="notif-title">${escapeHtml(item.title)}</div>
          <div class="notif-message">${escapeHtml(item.message)}</div>
          <div class="notif-time">${escapeHtml(formatTime(item.created_at))}</div>
        </div>
        <span class="nt-time">${escapeHtml(shortTime(item.created_at))}</span>
        <span class="nt-dot" title="ยังไม่อ่าน"></span>
        <span class="nt-go material-symbols-outlined" aria-hidden="true">chevron_right</span>
      </div>
    `;

    div.addEventListener("click", async () => {
      // ✅ รอให้บันทึก "อ่านแล้ว" เสร็จก่อนเปลี่ยนหน้า
      //    (เดิมไม่รอ → เปลี่ยนหน้าทันที คำสั่งบันทึกถูกยกเลิกกลางทาง → กลับมาตัวเลขเท่าเดิม)
      if (!item.is_read) {
        item.is_read = true;
        div.classList.remove("unread");
        decrementUnreadBadge();
        paintTabs();
        const save = markAsRead(item.id, false);
        if (link) await Promise.race([save, new Promise((r) => setTimeout(r, 2500))]);
      }
      if (link) {
        window.location.href = link;
      }
    });

    group.appendChild(div);
  });

  container.appendChild(frag);
}

function updateUnreadBadge(list) {
  const badge = document.getElementById("unreadBadge");
  if (!badge) return;
  const unread = list.filter(n => !n.is_read).length;
  if (window.EaBadges) { EaBadges.paint(badge, unread, EaBadges.TOTAL); return; }
  if (unread > 0) {
    badge.textContent = unread > 99 ? "99+" : unread;
    badge.style.display = "inline-block";
  } else {
    badge.style.display = "none";
  }
}

function decrementUnreadBadge() {
  const badge = document.getElementById("unreadBadge");
  if (window.EaBadges && badge) { EaBadges.paint(badge, Math.max(0, (parseInt(badge.dataset.eaN ?? badge.textContent, 10) || 0) - 1), EaBadges.TOTAL); return; }
  if (!badge || badge.style.display === "none") return;
  const current = parseInt(badge.textContent, 10);
  if (isNaN(current) || current <= 1) {
    badge.style.display = "none";
    badge.textContent = "0";
  } else {
    badge.textContent = current - 1;
  }
}

async function markAsRead(id, reload = true) {
  try {
    // ใช้ตัวกลาง (ลดตัวเลขทุกที่ทันที + ตรวจว่าบันทึกได้จริง)
    if (window.EaBadges) {
      await EaBadges.markRead(id);
      if (reload) await loadNotifications();
      return;
    }
    const { error } = await supabaseClient
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id)
      .eq("user_id", currentUserId);
    if (error) throw error;
    if (reload) await loadNotifications();
  } catch (err) {
    console.error("อัปเดตสถานะไม่สำเร็จ:", err);
  }
}

async function markAllAsRead() {
  const btn = document.getElementById("markAllBtn");
  if (!btn || !currentUserId) return;

  const tapped = eaBusy.pressed() || btn; // หน้าเซลใช้ปุ่ม #ntReadAllBtn
  eaBusy.on(tapped, "กำลังบันทึก...");
  try {
    const { data: done, error } = await supabaseClient
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", currentUserId)
      .eq("is_read", false)
      .select("id");
    if (error) throw error;
    if (!done || !done.length) console.warn("อ่านทั้งหมด: ไม่มีแถวถูกบันทึก — ตรวจ RLS policy update ของตาราง notifications");
    await loadNotifications();
    if (window.EaBadges) EaBadges.refresh();
  } catch (err) {
    console.error("อัปเดตทั้งหมดไม่สำเร็จ:", err);
    const container = document.getElementById("notificationList");
    if (container) {
      const errDiv = document.createElement("div");
      errDiv.className = "notif-error";
      errDiv.textContent = "ไม่สามารถอัปเดตได้: " + err.message;
      container.prepend(errDiv);
      setTimeout(() => errDiv.remove(), 4000);
    }
  } finally {
    eaBusy.off(tapped);
  }
}

function setupRealtime(userId) {
  // กัน channel ซ้อน
  if (realtimeChannel) {
    supabaseClient.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }

  realtimeChannel = supabaseClient
    .channel("notifications-" + userId)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`
      },
      () => loadNotifications()
    )
    .subscribe();
}

window.addEventListener("beforeunload", () => {
  if (realtimeChannel) {
    supabaseClient.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
});

document.addEventListener("DOMContentLoaded", () => {
  loadNotifications();

  const markAllBtn = document.getElementById("markAllBtn");
  const refreshBtn = document.getElementById("refreshBtn");
  const backBtn = document.getElementById("backBtn");

  if (markAllBtn) markAllBtn.addEventListener("click", markAllAsRead);
  // ปุ่มของหน้าเซล
  document.getElementById("ntReadAllBtn")?.addEventListener("click", markAllAsRead);
  document.getElementById("ntRefreshBtn")?.addEventListener("click", (e) => eaBusy.run(e.currentTarget, "", loadNotifications));
  document.getElementById("ntLogoutBtn")?.addEventListener("click", () => document.getElementById("logoutBtn")?.click());
  document.querySelectorAll("[data-nt-filter]").forEach((b) => b.addEventListener("click", () => {
    ntFilter = b.dataset.ntFilter;
    document.querySelectorAll("[data-nt-filter]").forEach((x) => {
      x.classList.toggle("is-on", x === b);
      x.setAttribute("aria-pressed", String(x === b));
    });
    renderNotifications(ntList);
  }));

  if (refreshBtn) refreshBtn.addEventListener("click", () => eaBusy.run(refreshBtn, "", loadNotifications));
  if (backBtn) {
    backBtn.addEventListener("click", () => {
      if (document.referrer && document.referrer !== window.location.href) {
        history.back();
      } else {
        window.location.href = "/index.html";
      }
    });
  }
});