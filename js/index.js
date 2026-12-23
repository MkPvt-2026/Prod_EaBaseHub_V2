/*************************************************
 * index.js (Production Ready - Fixed)
 * ------------------------------------------------
 * - Protect page (Supabase session)
 * - Load data from Supabase
 * - Render Dashboard summary
 * - Render My Reports list
 * - Weekly report progress
 * - Dynamic calendar
 * - UI controls (menu / sidebar)
 * - Announcements module integration
 * - ★ Role-based dashboard buttons (Manager/Executive/AdminQc/Admin)
 *************************************************/

/* =================================================
   1️⃣ Utilities
================================================= */

function getStorageArray(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.warn("Storage error:", key);
    return [];
  }
}

function formatDate(date) {
  return date.toISOString().split("T")[0];
}

/* =================================================
   2️⃣ Global State
================================================= */

let reports = [];
let areas = [];
let claims = [];

let currentDate = new Date();

/* =================================================
   3️⃣ Notifications Helpers
================================================= */

async function createNotification(userId, type, title, message) {
  try {
    const isDup = await isDuplicate(type, userId);
    if (isDup) return;

    await supabaseClient.from("notifications").insert([
      { user_id: userId, type, title, message },
    ]);
  } catch (err) {
    console.error("createNotification error:", err);
  }
}

// ✅ กันซ้ำ "ทั้งวัน" — เดิมกันเฉพาะที่ยังไม่อ่าน → อ่านแล้วเปิดหน้าแรกใหม่ ระบบสร้างแจ้งเตือนเดิมซ้ำ ตัวเลขกลับมาเท่าเดิม
async function isDuplicate(type, userId) {
  try {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const { data, error } = await supabaseClient
      .from("notifications")
      .select("id")
      .eq("user_id", userId)
      .eq("type", type)
      .gte("created_at", start.toISOString())
      .limit(1);

    if (error) throw error;
    return data && data.length > 0;
  } catch (err) {
    console.error("isDuplicate error:", err);
    return false;
  }
}

/* =================================================
   4️⃣ Load Data
================================================= */

async function loadData() {
  const {
    data: { user },
  } = await supabaseClient.auth.getUser();
  if (!user) return;

  const { data: reportData, error: reportError } = await supabaseClient
    .from("reports")
    .select("*")
    .eq("sale_id", user.id)
    .order("created_at", { ascending: false });

  if (reportError) {
    console.error("โหลด reports ไม่ได้:", reportError.message);
  }

  const { data: claimData, error: claimError } = await supabaseClient
    .from("claims")
    .select("*");

  if (claimError) {
    console.error("โหลด claims ไม่ได้:", claimError.message);
  }

  reports = reportData || [];
  claims = claimData || [];

  if (reports.length > 0) {
    console.log("📋 Report columns:", Object.keys(reports[0]));
  }
}

/* =================================================
   5️⃣ Render Dashboard Summary
================================================= */

function renderSummary() {
  const claimCountEl = document.getElementById("claimCount");
  if (claimCountEl) claimCountEl.textContent = claims.length;
}

/* =================================================
   6️⃣ Render My Reports
================================================= */

function renderReportList() {
  const listEl = document.getElementById("myReportList");
  if (!listEl) return;

  listEl.innerHTML = "";

  const items = reports.map((r) => ({
    type: "report",
    title: r.title || "รายงาน (ยังไม่ตั้งชื่อ)",
    date: r.report_date,
    link: `/pages/reports/report.html?id=${r.id}`,
    id: r.id,
  }));

  if (!items.length) {
    listEl.innerHTML = `<p style="color:#999">ยังไม่มีข้อมูล</p>`;
    return;
  }

  items
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
    .forEach((item) => {
      const div = document.createElement("div");
      div.className = "report-item";
      div.innerHTML = `
        <div class="report-left">
          📄 <a href="${item.link}">${item.title}</a>
        </div>
        <div class="report-actions">
          <button onclick="location.href='${item.link}'">✏️</button>
          <button onclick="deleteItem('${item.type}','${item.id}')">🗑️</button>
        </div>
      `;
      listEl.appendChild(div);
    });
}

async function deleteItem(type, id) {
  if (!(await eaConfirm("ต้องการลบใช่หรือไม่?", { type: "danger", okText: "ลบ" }))) return;

  const table =
    type === "report" ? "reports" : type === "trip" ? "trips" : "claims";

  const { error } = await supabaseClient.from(table).delete().eq("id", id);

  if (error) {
    console.error("ลบไม่สำเร็จ:", error);
  } else {
    await init();
  }
}

/* =================================================
   7️⃣ Weekly Report Progress
================================================= */

function renderWeeklyProgress() {
  const reportDaysEl = document.getElementById("reportDays");
  const progressFill = document.getElementById("progressFill");

  if (!reports.length) {
    if (reportDaysEl) reportDaysEl.textContent = "0";
    if (progressFill) progressFill.style.width = "0%";
    return;
  }

  const latestReport = [...reports].sort(
    (a, b) => new Date(b.report_date || b.created_at) - new Date(a.report_date || a.created_at)
  )[0];

  const lastDate = new Date(latestReport.report_date || latestReport.created_at);
  const now = new Date();

  const diffDays = Math.floor((now - lastDate) / (1000 * 60 * 60 * 24));

  if (reportDaysEl) reportDaysEl.textContent = diffDays;

  const percent = Math.min((diffDays / 7) * 100, 100);
  if (progressFill) progressFill.style.width = percent + "%";
}

/* =================================================
   8️⃣ Calendar
================================================= */

function getReportDates() {
  return reports
    .map((r) => r.report_date)
    .filter(Boolean)
    .map((d) => d.split("T")[0]);
}

function renderCalendar() {
  const grid = document.getElementById("calendarGrid");
  const title = document.getElementById("calendarTitle");
  if (!grid || !title) return;

  grid.innerHTML = "";

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const today = new Date();

  const monthNames = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน",
    "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม",
    "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
  ];

  title.textContent = `${monthNames[month]} ${year + 543}`;

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const reportDates = getReportDates();

  const dayHeaders = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
  dayHeaders.forEach((d) => {
    const el = document.createElement("div");
    el.className = "calendar-day-header";
    el.textContent = d;
    grid.appendChild(el);
  });

  for (let i = 0; i < firstDay; i++) {
    grid.appendChild(document.createElement("div"));
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateEl = document.createElement("div");
    dateEl.className = "calendar-day";
    dateEl.textContent = day;

    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    if (reportDates.includes(dateStr)) dateEl.classList.add("has-report");

    if (
      day === today.getDate() &&
      month === today.getMonth() &&
      year === today.getFullYear()
    ) {
      dateEl.classList.add("today");
    }

    grid.appendChild(dateEl);
  }
}

function prevMonth() {
  currentDate.setMonth(currentDate.getMonth() - 1);
  renderCalendar();
}

function nextMonth() {
  currentDate.setMonth(currentDate.getMonth() + 1);
  renderCalendar();
}

/* =================================================
   9️⃣ UI Controls
================================================= */

function toggleMenu() {
  document.querySelector(".menu")?.classList.toggle("show");
}

/* เมนูซ้าย: เปิดหน้ามาเป็นแบบย่อทุกครั้ง กดปุ่มล่างสุดเพื่อขยาย
   - แท็บเล็ตและโน้ตบุ๊ก (≥768): ย่อ = แถบไอคอน + ชื่อสั้น, ขยาย = เมนูชื่อเต็มลอยทับหน้า (แตะนอกเมนูเพื่อปิด)
   - มือถือ (≤767): ใช้ปุ่มเมนูด้านบนแบบเดิม */
const isRailScreen = () => window.innerWidth >= 768;

function setSidebarLabel(expanded) {
  const btn = document.querySelector("#sidebar .toggle-btn");
  if (!btn) return;
  const text = btn.querySelector(".menu-text");
  if (text) text.textContent = expanded ? "ย่อเมนู" : "ขยายเมนู";
  btn.setAttribute("aria-label", expanded ? "ย่อเมนู" : "ขยายเมนู");
  btn.title = expanded ? "ย่อเมนู" : "ขยายเมนู";
  btn.setAttribute("aria-expanded", String(expanded));
}

function closeSidebarOverlay() {
  document.getElementById("sidebar")?.classList.remove("expanded");
  document.querySelector(".ea-dim")?.remove();
  setSidebarLabel(false);
}

function toggleSidebar() {
  const sb = document.getElementById("sidebar");
  if (!sb) return;

  if (isRailScreen()) {
    if (sb.classList.contains("expanded")) return closeSidebarOverlay();
    sb.classList.add("expanded");
    const dim = document.createElement("div");
    dim.className = "ea-dim";
    dim.addEventListener("click", closeSidebarOverlay);
    document.body.appendChild(dim);
    setSidebarLabel(true);
    return;
  }

  const collapsed = sb.classList.toggle("collapsed");
  setSidebarLabel(!collapsed);
}

function initSidebarCollapsed() {
  const sb = document.getElementById("sidebar");
  if (!sb) return;
  setSidebarLabel(false);
}

document.addEventListener("DOMContentLoaded", initSidebarCollapsed);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSidebarOverlay();
});
window.addEventListener("resize", () => {
  if (!isRailScreen()) closeSidebarOverlay();
});

async function logout() {
  await supabaseClient.auth.signOut();
  window.location.href = "/pages/auth/login.html";
}

/* =================================================
   🔟 INIT
================================================= */

async function init() {
  const {
    data: { session },
  } = await supabaseClient.auth.getSession();
  if (!session) {
    window.location.href = "/pages/auth/login.html";
    return;
  }

  const [profileResult, reportsResult, claimsResult, storeResult] =
    await Promise.all([
      supabaseClient
        .from("profiles")
        .select("display_name, username, role, area")
        .eq("id", session.user.id)
        .single(),

      supabaseClient
        .from("reports")
        .select("*")
        .eq("sale_id", session.user.id)
        .order("created_at", { ascending: false }),

      supabaseClient.from("claims").select("id"),

      supabaseClient
        .from("shops")
        .select("*", { count: "exact", head: true })
        .eq("sale_id", session.user.id),
    ]);

  const profile = profileResult.data;
  reports = reportsResult.data || [];
  claims = claimsResult.data || [];
  const storeCount = storeResult.count ?? 0;

  const fullName =
    profile?.display_name || profile?.username || session.user.email;

  const userNameEl = document.getElementById("userName");
  const displayNameEl = document.getElementById("displayName");
  const userEmailEl = document.getElementById("userEmail");
  const userRoleEl = document.getElementById("userRole");
  const areaCountEl = document.getElementById("areaCount");
  const storeCountEl = document.getElementById("storeCount");
  const claimCountEl = document.getElementById("claimCount");

  if (userNameEl) userNameEl.textContent = fullName;
  if (displayNameEl) displayNameEl.textContent = fullName;
  if (userEmailEl) userEmailEl.textContent = session.user.email;
  if (userRoleEl) userRoleEl.textContent = roleLabel(profile?.role);
  if (areaCountEl) areaCountEl.textContent = profile?.area || "-";
  if (storeCountEl) storeCountEl.textContent = storeCount;
  if (claimCountEl) claimCountEl.textContent = claims.length;

  if (profile?.role === "admin") document.body.classList.add("is-admin");

  // ★★★ แสดงปุ่ม dashboard ตาม role ★★★
  showRoleButtons(profile?.role);

  const currentUser = {
    id: session.user.id,
    email: session.user.email,
    role: profile?.role || "user",
    display_name: fullName,
  };

  window.currentUser = currentUser;

  initAvatarUpload();
  renderSummary();
  renderReportList();
  renderWeeklyProgress();
  renderCalendar();
  renderHomeStatus(profile?.role);

  await checkNotifications(currentUser, profile);

  setupNotificationRealtime(currentUser.id);

  console.log("🔍 Checking AnnouncementsModule:", typeof AnnouncementsModule);
  if (typeof AnnouncementsModule !== "undefined") {
    try {
      await AnnouncementsModule.init(currentUser);
      console.log("✅ AnnouncementsModule initialized");
    } catch (err) {
      console.error("❌ AnnouncementsModule init error:", err);
    }
  } else {
    console.warn("⚠️ AnnouncementsModule not loaded");
  }
}

/* =================================================
   🏠 หน้าแรก: วันที่ + สถานะรายงานวันนี้ + จุดวันในสัปดาห์
================================================= */

const ROLE_LABELS = {
  admin: "ผู้ดูแลระบบ",
  manager: "Marketing Manager",
  executive: "ผู้บริหาร",
  adminqc: "Admin QC",
  sales: "พนักงานขาย",
  sale: "พนักงานขาย",
  accounting: "ฝ่ายบัญชี",
  marketing: "ฝ่ายการตลาด",
  user: "ผู้ใช้ (รอกำหนดสิทธิ์)",
};

function roleLabel(role) {
  const key = String(role || "").toLowerCase().replace(/[_-]/g, "");
  return ROLE_LABELS[key] || role || "ผู้ใช้";
}

function localDayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function reportDayKey(r) {
  const raw = r.report_date || r.submitted_at || r.created_at;
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) return String(raw);
  return localDayKey(new Date(raw));
}

function renderHomeStatus(role) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dateEl = document.getElementById("homeDate");
  if (dateEl) {
    dateEl.textContent = today.toLocaleDateString("th-TH", {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
    });
  }

  // วันที่มีรายงาน + จำนวนร้านต่อวัน
  const shopsByDay = {};
  reports.forEach((r) => {
    const k = reportDayKey(r);
    if (!k) return;
    (shopsByDay[k] ||= new Set()).add(r.shop_id || r.id);
  });

  // จันทร์–เสาร์ของสัปดาห์นี้
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const names = ["จ", "อ", "พ", "พฤ", "ศ", "ส"];
  let done = 0;
  let missed = 0;
  const dots = names.map((n, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const k = localDayKey(d);
    let st = "future";
    if (shopsByDay[k]) { st = "done"; done++; }
    else if (d < today) { st = "missed"; missed++; }
    else if (d.getTime() === today.getTime()) st = "today";
    const tip = { done: "ส่งแล้ว", missed: "ไม่ได้ส่ง", today: "วันนี้", future: "ยังไม่ถึง" }[st];
    const mark = { done: "✓", missed: "✕", today: "วันนี้", future: "–" }[st];
    return `<span class="nd ${st}" title="${n} ${d.getDate()}/${d.getMonth() + 1} · ${tip}"><i>${mark}</i>${n}.</span>`;
  }).join("");

  const weekDaysEl = document.getElementById("weekDays");
  if (weekDaysEl) weekDaysEl.textContent = done;
  const dotsEl = document.getElementById("weekDots");
  if (dotsEl) dotsEl.innerHTML = dots;

  // กล่อง "ขั้นต่อไป" (ด้านขวา ใต้โปรไฟล์) — แสดงเฉพาะพนักงานขาย
  const card = document.getElementById("nextCard");
  if (!card) return;

  const key = String(role || "").toLowerCase();
  const isFieldUser = ["sales", "sale", "user", ""].includes(key);
  card.hidden = !isFieldUser;
  if (!isFieldUser) return;

  const todayShops = shopsByDay[localDayKey(today)]?.size || 0;
  const isSunday = today.getDay() === 0;
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const tagIcon = card.querySelector(".next-tag .material-symbols-outlined");

  if (todayShops > 0) {
    card.className = "next-card is-done";
    if (tagIcon) tagIcon.textContent = "check_circle";
    set("nextTagText", "ส่งรายงานวันนี้แล้ว");
    set("nextTitle", `วันนี้เยี่ยมไปแล้ว ${todayShops} ร้าน`);
    set("nextSub", "ไปร้านเพิ่ม กดปุ่มด้านล่างได้เลย");
    set("homeCtaIcon", "add");
    set("homeCtaText", "เขียนรายงานร้านต่อไป");
  } else if (isSunday) {
    card.className = "next-card is-info";
    if (tagIcon) tagIcon.textContent = "weekend";
    set("nextTagText", "วันหยุด");
    set("nextTitle", "วันนี้วันอาทิตย์ ไม่ต้องส่งรายงาน");
    set("nextSub", "ถ้าไปเยี่ยมร้านมา ก็บันทึกได้ตามปกติ");
    set("homeCtaIcon", "edit_document");
    set("homeCtaText", "เขียนรายงาน");
  } else {
    card.className = "next-card is-todo";
    if (tagIcon) tagIcon.textContent = "flag";
    set("nextTagText", "ขั้นต่อไปของคุณ");
    set("nextTitle", "วันนี้ยังไม่ได้ส่งรายงานเยี่ยมร้าน");
    set(
      "nextSub",
      "เยี่ยมร้านเสร็จแล้ว กดปุ่มด้านล่างเพื่อบันทึกได้เลย" +
        (missed ? ` (สัปดาห์นี้ขาดไปแล้ว ${missed} วัน)` : "")
    );
    set("homeCtaIcon", "edit_document");
    set("homeCtaText", "เริ่มเขียนรายงาน");
  }
}

/* =================================================
   👥 Role-based Dashboard Buttons
   ─────────────────────────────────────────────────
   Permission Matrix:
   ┌─────────────┬─────────┬───────────┬──────────┬───────┐
   │  role       │ Manager │ Executive │ AdminQC  │ Admin │
   ├─────────────┼─────────┼───────────┼──────────┼───────┤
   │ admin       │   ✅    │    ✅     │    ✅    │  ✅   │
   │ manager     │   ✅    │    ✅     │    ✅    │  ❌   │
   │ executive   │   ❌    │    ✅     │    ❌    │  ❌   │
   │ adminQc     │   ❌    │    ❌     │    ✅    │  ❌   │
   │ sales/user  │   ❌    │    ❌     │    ❌    │  ❌   │
   └─────────────┴─────────┴───────────┴──────────┴───────┘
================================================= */

function showRoleButtons(role) {
  if (!role) return;

  // normalize: ตัด _ - และทำเป็นพิมพ์เล็ก
  // เช่น "Admin_QC" → "adminqc", "ADMIN" → "admin"
  const r = String(role).trim().toLowerCase().replace(/[_-]/g, "");

  const isAdmin     = (r === "admin");
  const isManager   = (r === "manager");
  const isExecutive = (r === "executive");
  const isAdminQc   = (r === "adminqc");

  // Manager Dashboard: manager + admin
  if (isManager || isAdmin) {
    showButton("managerDashboardBtn");
  }

  // Executive Dashboard: executive + manager + admin
  if (isExecutive ||isAdmin) {
    showButton("executiveDashboardBtn");
  }

  // Admin QC Dashboard: adminQc + manager + admin
  if (isAdminQc || isAdmin) {
    showButton("adminQcDashboardBtn");
  }

  // Admin Hub: admin เท่านั้น
  if (isAdmin) {
    showButton("adminDashboardBtn");
  }
}

function showButton(id) {
  const btn = document.getElementById(id);
  if (btn) btn.style.display = "flex";
  const box = document.getElementById("hubLinks");
  if (box) box.classList.add("has-links"); // แสดงกล่อง "ไปยังระบบอื่น" เมื่อมีปุ่มอย่างน้อย 1 ปุ่ม
}

/* =================================================
   📷 Avatar Upload
================================================= */

async function initAvatarUpload() {
  const uploadInput = document.getElementById("uploadAvatar");
  const profileImage = document.getElementById("profileImage");
  const avatarWrapper = document.querySelector(".avatar-wrapper");

  if (!uploadInput || !profileImage || !avatarWrapper) return;

  await loadCurrentAvatar(profileImage);

  avatarWrapper.addEventListener("click", () => {
    uploadInput.click();
  });

  uploadInput.addEventListener("change", async function () {
    const file = this.files[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      eaAlert("กรุณาเลือกไฟล์รูปภาพเท่านั้น");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      eaAlert("ไฟล์ใหญ่เกินไป (ไม่เกิน 2MB)");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      profileImage.src = e.target.result;
    };
    reader.readAsDataURL(file);

    await uploadAvatar(file, profileImage, avatarWrapper);
  });
}

async function loadCurrentAvatar(imgElement) {
  try {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return;

    const { data: profile } = await supabaseClient
      .from("profiles")
      .select("avatar_url")
      .eq("id", user.id)
      .single();

    if (profile?.avatar_url) {
      imgElement.src = profile.avatar_url;
    }
  } catch (err) {
    console.error("โหลดรูปโปรไฟล์ไม่สำเร็จ:", err);
  }
}

async function uploadAvatar(file, imgElement, wrapperElement) {
  try {
    wrapperElement.classList.add("uploading");

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) throw new Error("ไม่พบ user");

    const fileExt = file.name.split(".").pop().toLowerCase();
    const fileName = `${user.id}-${Date.now()}.${fileExt}`;

    try {
      const { data: oldProfile } = await supabaseClient
        .from("profiles")
        .select("avatar_url")
        .eq("id", user.id)
        .single();

      if (oldProfile?.avatar_url) {
        const oldFileName = oldProfile.avatar_url.split("/").pop();
        if (oldFileName && !oldFileName.includes("default")) {
          await supabaseClient.storage.from("avatars").remove([oldFileName]);
        }
      }
    } catch (e) {
      console.log("ไม่มีรูปเก่าหรือลบไม่ได้:", e);
    }

    const { error: uploadError } = await supabaseClient.storage
      .from("avatars")
      .upload(fileName, file, { cacheControl: "3600", upsert: true });

    if (uploadError) throw uploadError;

    const { data: urlData } = supabaseClient.storage
      .from("avatars")
      .getPublicUrl(fileName);

    const publicUrl = urlData.publicUrl;

    const { error: updateError } = await supabaseClient
      .from("profiles")
      .update({ avatar_url: publicUrl })
      .eq("id", user.id);

    if (updateError) throw updateError;

    imgElement.src = publicUrl + "?t=" + Date.now();
    console.log("✅ อัปโหลดรูปโปรไฟล์สำเร็จ");
  } catch (err) {
    console.error("❌ อัปโหลดรูปไม่สำเร็จ:", err);
    eaAlert("อัปโหลดรูปไม่สำเร็จ: " + err.message);
  } finally {
    wrapperElement.classList.remove("uploading");
  }
}

/* =================================================
   🏪 Load Store Count
================================================= */

async function loadStoreCount() {
  try {
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError) throw userError;
    if (!user) return;

    const { count, error } = await supabaseClient
      .from("shops")
      .select("*", { count: "exact", head: true })
      .eq("sale_id", user.id);

    if (error) throw error;

    const el = document.getElementById("storeCount");
    if (el) el.textContent = count ?? 0;
  } catch (err) {
    console.error("โหลดจำนวนร้านไม่สำเร็จ:", err.message);
    const el = document.getElementById("storeCount");
    if (el) el.textContent = 0;
  }
}

/* =================================================
   Spinner + Loading State
================================================= */

function handleManagerClick(btn) {
  btn.classList.add("loading");
  setTimeout(() => goToManagerDashboard(), 500);
}

function handleAdminClick(btn) {
  btn.classList.add("loading");
  setTimeout(() => goToAdmin(), 500);
}

function handleExecutiveClick(btn) {
  btn.classList.add("loading");
  setTimeout(() => goToExecutiveDashboard(), 500);
}

function handleAdminQcClick(btn) {
  btn.classList.add("loading");
  setTimeout(() => goToAdminQcDashboard(), 500);
}

/* =================================================
   🔔 Check Notifications
================================================= */

async function checkNotifications(currentUser, profile) {
  if (!currentUser || !profile) {
    console.warn("checkNotifications: currentUser หรือ profile เป็น null");
    return;
  }

  let notificationCount = 0;
  const today = new Date();
  const isSaturday = today.getDay() === 6;

  const start = new Date(today);
  start.setDate(today.getDate() - today.getDay() + 1);

  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const startStr = start.toISOString();
  const endStr = end.toISOString();

  const { data: weeklyReports } = await supabaseClient
    .from("reports")
    .select("*")
    .gte("created_at", startStr)
    .lte("created_at", endStr);

  const reportsData = weeklyReports || [];

  // 🟢 SALES
  if (currentUser.role === "sales") {
    const myReports = reportsData.filter((r) => r.sale_id === currentUser.id);
    const REQUIRED = 5;

    if (isSaturday && myReports.length < REQUIRED) {
      notificationCount++;
      showToast("⚠️ คุณยังส่งรายงานประจำสัปดาห์ไม่ครบ");

      await createNotification(
        currentUser.id,
        "missing_report",
        "ยังส่งรายงานไม่ครบ",
        "คุณยังส่งรายงานประจำสัปดาห์ไม่ครบ"
      );
    }
  }

  // 🔵 MANAGER
  if (currentUser.role === "manager") {
    const { data: team } = await supabaseClient
      .from("profiles")
      .select("id")
      .eq("manager_id", currentUser.id);

    const teamIds = (team || []).map((u) => u.id);

    const teamReports = reportsData.filter((r) => teamIds.includes(r.sale_id));
    const submittedIds = [...new Set(teamReports.map((r) => r.sale_id))];
    const missingUsers = teamIds.filter((id) => !submittedIds.includes(id));

    if (missingUsers.length > 0) {
      notificationCount += missingUsers.length;
      showToast(`⚠️ มี ${missingUsers.length} คน ยังไม่ส่งรายงาน`);

      await createNotification(
        currentUser.id,
        "team_missing",
        "ลูกทีมยังไม่ส่งรายงาน",
        `มี ${missingUsers.length} คน ยังไม่ส่งรายงาน`
      );
    }

    const unread = teamReports.filter((r) => !r.is_read);

    if (unread.length > 0) {
      notificationCount += unread.length;
      showToast(`📄 มีรายงานใหม่ ${unread.length} รายการ`);

      await createNotification(
        currentUser.id,
        "unread_report",
        "มีรายงานใหม่",
        `มีรายงานใหม่ ${unread.length} รายการ`
      );
    }
  }

  const dbUnreadCount = await loadUnreadNotificationCount();
  updateNotificationUI(dbUnreadCount);
}

/* =================================================
   Toast
================================================= */

function showToast(message) {
  const div = document.createElement("div");
  div.className = "toast-notification";
  div.innerText = message;

  Object.assign(div.style, {
    position: "fixed",
    top: "20px",
    right: "20px",
    background: "#333",
    color: "#fff",
    padding: "10px 16px",
    borderRadius: "8px",
    zIndex: "9999",
    fontSize: "13px",
    animation: "slideIn 0.3s ease",
  });

  document.body.appendChild(div);

  setTimeout(() => {
    div.style.animation = "slideOut 0.3s ease";
    setTimeout(() => div.remove(), 300);
  }, 4000);
}

/* =================================================
   Update Notification Badge
================================================= */

function updateNotificationUI(count) {
  // ตัวกลาง (js/services/ea-badges.js) วาดกระดิ่ง / ไอคอนแอป / ชื่อแท็บ ให้ทั้งหมด
  if (window.EaBadges) {
    EaBadges.refresh();
    loadFollowUps();
    return;
  }
  const text = count > 99 ? "99+" : String(count);

  // จุดแดงบนปุ่มกระดิ่ง (มุมขวาบน)
  const badge = document.getElementById("notifyBadge");
  if (badge) {
    badge.textContent = text;
    badge.style.display = count > 0 ? "inline-flex" : "none";
  }

  // ป้าย "x ใหม่" บนปุ่มแจ้งเตือน
  const number = document.getElementById("notificationCount");
  if (number) number.textContent = text;
  const tileBadge = document.getElementById("notifyTileBadge");
  if (tileBadge) tileBadge.style.display = count > 0 ? "inline-flex" : "none";

  updateDocumentTitle(count);
  loadFollowUps();
  if (typeof refreshHomeAppBadges === "function") refreshHomeAppBadges();
}

/* =================================================
   📌 งานที่รอคุณทำต่อ — แจ้งเตือนที่ยังไม่อ่าน (ล่าสุด 4 รายการ)
================================================= */

const FOLLOW_ICONS = {
  sales_order: ["shopping_cart", "t-blue"],
  comment: ["forum", "t-blue"],
  reply: ["forum", "t-blue"],
  mention: ["alternate_email", "t-blue"],
  approval: ["description", "t-amber"],
  approval_new: ["inbox", "t-amber"],
  approval_ok: ["check_circle", "t-green"],
  approval_bad: ["block", "t-red"],
  approval_info: ["edit_note", "t-amber"],
  unread_report: ["edit_document", "t-green"],
  weekly_reminder: ["schedule", "t-amber"],
};

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function followLink(item) {
  if (item.link) return item.link;
  if (item.post_id) {
    const base = `/pages/reports/report.html?id=${encodeURIComponent(item.post_id)}`;
    return item.comment_id ? `${base}#comment-${encodeURIComponent(item.comment_id)}` : base;
  }
  return "/pages/components/notifications.html";
}

let followLoading = null;
function loadFollowUps() {
  if (followLoading) return followLoading;
  followLoading = (async () => {
    const list = document.getElementById("followList");
    const countEl = document.getElementById("followCount");
    if (!list) return;
    try {
      const { data: { user } } = await supabaseClient.auth.getUser();
      if (!user) return;
      const { data, error } = await supabaseClient
        .from("notifications")
        .select("*")
        .eq("user_id", user.id)
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(4);
      if (error) throw error;

      const items = data || [];
      if (countEl) countEl.textContent = items.length ? `(${items.length}${items.length === 4 ? "+" : ""})` : "";

      if (!items.length) {
        list.innerHTML = `<p class="follow-empty"><span class="material-symbols-outlined">task_alt</span> ไม่มีงานค้าง เยี่ยมมาก!</p>`;
        return;
      }

      list.innerHTML = items.map((n) => {
        const [icon, tone] = FOLLOW_ICONS[n.type] || ["notifications", "t-violet"];
        return `
          <a class="follow-item" href="${escapeHtml(followLink(n))}" data-id="${escapeHtml(n.id)}">
            <span class="fi-icon ${tone}"><span class="material-symbols-outlined">${icon}</span></span>
            <span class="fi-text">
              <b>${escapeHtml(n.title || "แจ้งเตือน")}</b>
              <small>${escapeHtml(n.message || "")}</small>
            </span>
            <span class="fi-btn">เปิดดู</span>
          </a>`;
      }).join("");

      // กดแล้วถือว่าอ่านแล้ว
      list.querySelectorAll(".follow-item").forEach((a) => {
        a.addEventListener("click", async (e) => {
          e.preventDefault();
          const href = a.getAttribute("href");
          try {
            if (window.EaBadges) await Promise.race([EaBadges.markRead(a.dataset.id), new Promise((r) => setTimeout(r, 2500))]);
            else await supabaseClient.from("notifications").update({ is_read: true }).eq("id", a.dataset.id);
          } catch (err) { /* ไม่เป็นไร ไปต่อ */ }
          window.location.href = href;
        });
      });
    } catch (err) {
      console.error("โหลดงานที่รอทำต่อไม่สำเร็จ:", err);
      list.innerHTML = `<p class="follow-empty">โหลดไม่สำเร็จ ลองรีเฟรชหน้าอีกครั้ง</p>`;
    }
  })().finally(() => { followLoading = null; });
  return followLoading;
}

/* =================================================
   🔔 Update Document Title + Favicon
================================================= */
function updateDocumentTitle(count) {
  const baseTitle = "Home - EABaseHub";
  if (count > 0) {
    document.title = `(${count}) 🔔 ${baseTitle}`;
  } else {
    document.title = baseTitle;
  }
}

/* =================================================
   Navigation
================================================= */

function goToNotifications() {
  window.location.href = "/pages/components/notifications.html";
}

/* =================================================
   DOMContentLoaded
================================================= */

document.addEventListener("DOMContentLoaded", init);

console.log("Home loaded (Production Ready) 🚀");


/* =================================================
   🔔 Load Unread Notifications Count (จาก DB)
================================================= */
async function loadUnreadNotificationCount() {
  try {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return 0;

    const { count, error } = await supabaseClient
      .from("notifications")
      .select("*", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (error) throw error;
    return count || 0;
  } catch (err) {
    console.error("โหลดจำนวนแจ้งเตือนไม่สำเร็จ:", err);
    return 0;
  }
}

/* =================================================
   🔔 Realtime Notification Badge
================================================= */
function setupNotificationRealtime(userId) {
  let isFirstLoad = true;

  supabaseClient
    .channel("home-notifications-" + userId)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`
      },
      async (payload) => {
        const count = await loadUnreadNotificationCount();
        updateNotificationUI(count);

        if (!isFirstLoad) {
          playNotificationSound();
          showToast("🔔 " + (payload.new.title || "มีแจ้งเตือนใหม่"));
        }
      }
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`
      },
      async () => {
        const count = await loadUnreadNotificationCount();
        updateNotificationUI(count);
      }
    )
    .subscribe(() => {
      setTimeout(() => { isFirstLoad = false; }, 2000);
    });
}

/* =================================================
   🔊 Notification Sound
================================================= */
function playNotificationSound() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
    osc.start(ctx.currentTime);
    osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.1);
    osc.stop(ctx.currentTime + 0.25);
  } catch (err) {
    console.log("ไม่สามารถเล่นเสียงได้:", err);
  }
}