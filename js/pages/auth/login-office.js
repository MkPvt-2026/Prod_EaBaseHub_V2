// =====================================================
// login-office.js — หน้า login ฝ่ายสำนักงาน (17 ธ.ค. 69)
//   ใช้บัญชีเดียวกับหน้า login ปกติ
//   เข้าได้เฉพาะ: ประสานงานขาย · บัญชี · แอดมิน
//   ตำแหน่งอื่น → ออกจากระบบทันที + แนะนำให้ใช้หน้า login ปกติ
//   Enter = ตกลง · Esc = ยกเลิก (ล้างช่อง)
// =====================================================

const OFFICE_ROLES = ["salesCoordinator", "accounting", "admin"];
const ROLE_TH = {
  sales: "เซล", manager: "ผู้จัดการ", executive: "ผู้บริหาร", marketing: "การตลาด",
  adminQc: "QC", user: "ยังไม่กำหนดตำแหน่ง", salesCoordinator: "ประสานงานขาย", accounting: "บัญชี", admin: "แอดมิน",
};
const REMEMBER_KEY = "eaOfficeUser";
const $ = (id) => document.getElementById(id);

const roleOf = (r) => (typeof normalizeRole === "function" ? normalizeRole(r) : r);
const isOffice = (r) => OFFICE_ROLES.includes(roleOf(r));
const isActive = (s) => String(s || "").toLowerCase() === "active";

function homeOf(role) {
  const p = typeof getDefaultPage === "function" ? getDefaultPage(role) : "";
  return p && !p.includes("/auth/") ? p : null;
}

function showErr(html) {
  const box = $("loErr");
  box.innerHTML = html;
  box.hidden = !html;
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function isNetworkError(err) {
  const msg = String(err?.message || err || "");
  return /Failed to fetch|NetworkError|AuthRetryableFetchError|Load failed|ERR_NAME_NOT_RESOLVED/i.test(msg);
}

function setBusy(on, text) {
  $("loOk").disabled = on;
  $("loStatus").textContent = text || (on ? "กำลังเข้าสู่ระบบ..." : "พร้อมใช้งาน");
}

function goHome(role) {
  try { localStorage.setItem("eaLoginPage", "office"); } catch (e) { /* ignore */ }
  const home = homeOf(role);
  if (home) location.href = home;
}

// เปิดจากเว็บหลัก → ย้ายไปเว็บสำนักงาน (คนละโดเมน) เพื่อให้ติดตั้งเป็นแอปแยกได้
//   ลองโหลดไอคอนจากเว็บสำนักงานก่อน ถ้ายังไม่ได้สร้างเว็บนั้น จะใช้หน้านี้ต่อตามเดิม
//   เปิดจากแอปที่ติดตั้งไว้แล้ว หรือเริ่มพิมพ์แล้ว → ไม่ย้าย
//   คืนค่า true เมื่อกำลังย้าย
function moveToOfficeSite() {
  const site = window.EA_SITE;
  if (!site || site.isOffice || !site.officeOrigin) return Promise.resolve(false);
  if (matchMedia("(display-mode: standalone)").matches) return Promise.resolve(false);
  return new Promise((resolve) => {
    const probe = new Image();
    const stay = setTimeout(() => { probe.onload = null; resolve(false); }, 3000);
    probe.onerror = () => { clearTimeout(stay); resolve(false); };
    probe.onload = () => {
      clearTimeout(stay);
      if ($("loPass").value || $("loOk").disabled) { resolve(false); return; }
      location.replace(site.officeOrigin + "/pages/auth/login-office");
      resolve(true);
    };
    probe.src = site.officeOrigin + "/assets/icons/ea-office-32.png?t=" + Date.now();
  });
}

// เข้าระบบค้างอยู่แล้ว + เป็นฝ่ายสำนักงาน → ไปหน้าแรกเลย
async function redirectIfLoggedIn() {
  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) return;
    const { data: profile } = await supabaseClient.from("profiles").select("role, status").eq("id", session.user.id).single();
    if (profile && isActive(profile.status) && isOffice(profile.role)) goHome(roleOf(profile.role));
  } catch (e) { /* อยู่หน้า login ต่อ */ }
}

async function submit(e) {
  e.preventDefault();
  const id = $("loUser").value.trim();
  const pw = $("loPass").value;
  showErr("");
  if (!id || !pw) {
    showErr("กรุณากรอกรหัสผู้ใช้และรหัสผ่าน");
    (id ? $("loPass") : $("loUser")).focus();
    return;
  }
  setBusy(true);
  try {
    // รหัสผู้ใช้ไม่มี @ = username → หา email จาก profiles
    let email = id;
    if (!id.includes("@")) {
      let { data, error } = await supabaseClient.from("profiles").select("email").eq("username", id).maybeSingle();
      if (!error && !data && id !== id.toLowerCase()) {
        ({ data, error } = await supabaseClient.from("profiles").select("email").eq("username", id.toLowerCase()).maybeSingle());
      }
      if (error) throw error;
      if (!data?.email) throw new Error("ไม่พบรหัสผู้ใช้นี้ในระบบ");
      email = data.email;
    }
    const { data: auth, error: loginErr } = await supabaseClient.auth.signInWithPassword({ email, password: pw });
    if (loginErr) throw loginErr;

    const { data: profile, error: pErr } = await supabaseClient.from("profiles")
      .select("role, status").eq("id", auth.user.id).single();
    if (pErr || !profile) throw new Error("ตรวจสอบสิทธิ์ไม่สำเร็จ");

    if (!isActive(profile.status)) {
      await supabaseClient.auth.signOut();
      throw new Error("บัญชีนี้ยังไม่ได้รับอนุมัติหรือถูกระงับ\nติดต่อแอดมิน");
    }
    const role = roleOf(profile.role);
    if (!isOffice(role)) {
      await supabaseClient.auth.signOut();
      setBusy(false);
      showErr(`<b>บัญชีนี้ไม่ได้อยู่ในฝ่ายสำนักงาน</b> (ตำแหน่ง: ${esc(ROLE_TH[role] || role || "-")})\nกรุณาเข้าจากแอปหรือลิงก์ของฝ่ายคุณ`);
      return;
    }

    try {
      if ($("loRemember").checked) localStorage.setItem(REMEMBER_KEY, id);
      else localStorage.removeItem(REMEMBER_KEY);
    } catch (e2) { /* ignore */ }
    setBusy(true, "เข้าสู่ระบบแล้ว กำลังเปิดหน้าแรก...");
    goHome(role);
  } catch (err) {
    console.error("login-office:", err);
    let msg = err?.message || "เข้าสู่ระบบไม่สำเร็จ";
    if (/Invalid login credentials/i.test(msg)) msg = "รหัสผู้ใช้หรือรหัสผ่านไม่ถูกต้อง";
    else if (isNetworkError(err)) msg = "เชื่อมต่อฐานข้อมูลไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่";
    showErr(esc(msg));
    setBusy(false);
    $("loPass").select();
  }
}

function cancel() {
  $("loUser").value = "";
  $("loPass").value = "";
  showErr("");
  $("loUser").focus();
}

document.addEventListener("DOMContentLoaded", () => {
  $("loDate").textContent = new Date().toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "numeric" });
  try {
    const saved = localStorage.getItem(REMEMBER_KEY);
    if (saved) { $("loUser").value = saved; $("loRemember").checked = true; $("loPass").focus(); }
  } catch (e) { /* ignore */ }

  $("loForm").addEventListener("submit", submit);
  $("loCancel").addEventListener("click", cancel);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cancel(); });
  // ช่องรหัสผู้ใช้ กด Enter → ไปช่องรหัสผ่าน (เหมือนโปรแกรมบัญชี) ถ้ายังว่าง
  $("loUser").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !$("loPass").value) { e.preventDefault(); $("loPass").focus(); }
  });

  moveToOfficeSite().then((moving) => { if (!moving) redirectIfLoggedIn(); });
});
