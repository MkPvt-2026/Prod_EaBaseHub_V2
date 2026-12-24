// ===============================
// SUPABASE CLIENT SETUP / supabaseClient.js
// รองรับ Production และ Development Environment
// ===============================

// ===== 1. CONFIG: ใส่ค่าจาก Supabase Projects =====
const SUPABASE_CONFIG = {
  // 🏪 Production - ใช้งานจริง
  production: {
    url: "https://kdgmilagtpizwnhwapgl.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtkZ21pbGFndHBpenduaHdhcGdsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ4NTYzMjgsImV4cCI6MjA5MDQzMjMyOH0.v-TtDtF7RfwxA-qxpvIBquTI8lBaTkiHQ-M7Maf5jeU"
  },
  // 🧪 Development - ทดสอบ (แอคเคาท์ส่วนตัว)
  development: {
    url: "https://vhazgytcfvjhhikiqpwm.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZoYXpneXRjZnZqaGhpa2lxcHdtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA2NjA1MjgsImV4cCI6MjA4NjIzNjUyOH0.wHHUPop0xMrUgX6X8Jkk-fahVfIMW-iYx4NT0zg5lxM"
  }
};

// ===== 2. DETECT ENVIRONMENT อัตโนมัติ =====
// ใช้ฐานข้อมูลจริง (Main) เฉพาะโดเมนในรายการนี้เท่านั้น เว็บอื่นทั้งหมดใช้ฐาน Dev
// ⚠️ ถ้าเว็บจริงมีโดเมนใหม่ ต้องเพิ่มที่นี่ก่อน และแก้ js/services/appConfig.js ให้ตรงกัน
// แต่ละคู่ = เว็บหลัก (เซล/ทุกฝ่าย) + เว็บสำนักงาน · โค้ดชุดเดียวกัน แต่คนละโดเมน จึงติดตั้งเป็นแอปแยกกันได้
const EA_SITES = [
  { main: 'prod-eabasehub-v2.pages.dev', office: 'prod-eabasehub-office.pages.dev', env: 'production' },
  { main: 'dav-eabasehub-v2.pages.dev', office: 'dav-eabasehub-office.pages.dev', env: 'development' },
];
const PRODUCTION_HOSTS = EA_SITES.filter((s) => s.env === 'production').flatMap((s) => [s.main, s.office]);

// ใช้ร่วมกันทุกหน้า: ตอนนี้อยู่เว็บไหน และที่อยู่ของเว็บหลัก/เว็บสำนักงานที่คู่กัน
window.EA_SITE = (() => {
  const host = window.location.hostname;
  const pair = EA_SITES.find((s) => s.main === host || s.office === host);
  return {
    isOffice: !!pair && pair.office === host,
    mainOrigin: pair ? `https://${pair.main}` : window.location.origin,
    officeOrigin: pair ? `https://${pair.office}` : null,
  };
})();

// มีเว็บสำนักงานคู่กับเว็บนี้และเปิดได้ไหม (ลองโหลดไอคอน) · ยังไม่ได้สร้างเว็บนั้น → false
window.eaOfficeSiteUp = () => new Promise((resolve) => {
  if (EA_SITE.isOffice || !EA_SITE.officeOrigin) { resolve(false); return; }
  const probe = new Image();
  const timer = setTimeout(() => resolve(false), 3000);
  probe.onerror = () => { clearTimeout(timer); resolve(false); };
  probe.onload = () => { clearTimeout(timer); resolve(true); };
  probe.src = EA_SITE.officeOrigin + '/assets/icons/ea-office-32.png?t=' + Date.now();
});

// เว็บสำนักงานใช้หน้า login สำนักงานหน้าเดียว (ลิงก์ "กลับไปเข้าสู่ระบบ" / ออกจากระบบ ในหลายหน้าชี้ไป login.html)
if (EA_SITE.isOffice && /^\/pages\/auth\/login(\.html)?$/i.test(window.location.pathname)) {
  window.location.replace('/pages/auth/login-office.html');
}
// ทุกหน้าในเว็บสำนักงาน ถ้ากดติดตั้ง ให้ได้แอป "EABaseHub"
if (EA_SITE.isOffice) {
  document.querySelectorAll('link[rel="manifest"]').forEach((l) => { l.href = '/manifest-office.json'; });
}

// ชื่อระบบ: เซลเห็น "EAConnect" ทุกหน้า · ตำแหน่งอื่นเห็น "EABaseHub" ตามที่เขียนในหน้า (auth.js เรียกหลังรู้ตำแหน่ง)
// เปลี่ยนเฉพาะชื่อระบบ (ชื่อแท็บ · โลโก้ · หัวเมนู · ท้ายหน้า) ไม่แตะข้อความที่ผู้ใช้พิมพ์
window.eaUseSalesName = () => {
  if (window.__eaSalesName) return;
  window.__eaSalesName = true;
  const OLD = 'EABaseHub', NEW = 'EAConnect';
  const fixText = (t) => {
    if (!t.data.includes(OLD)) return;
    if (t.data.trim() === OLD || t.parentElement?.closest('title, footer, .footer')) t.data = t.data.replaceAll(OLD, NEW);
  };
  const fix = (n) => {
    if (n.nodeType === 3) { fixText(n); return; }
    if (n.nodeType !== 1) return;
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) fixText(w.currentNode);
    [n, ...n.querySelectorAll(`img[alt*="${OLD}"]`)].forEach((el) => {
      if (el.tagName === 'IMG' && el.alt.includes(OLD)) el.alt = el.alt.replaceAll(OLD, NEW);
    });
  };
  fix(document.documentElement);
  // เมนูที่โหลดทีหลัง และชื่อแท็บที่เปลี่ยนระหว่างใช้งาน
  new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach(fix)))
    .observe(document.documentElement, { childList: true, subtree: true });
};
// หน้าก่อนเข้าระบบ (ลืม/ตั้งรหัสผ่าน · รออนุมัติ) ยังไม่รู้ตำแหน่ง → ใช้ชื่อตามเว็บ
if (!EA_SITE.isOffice && /^\/pages\/auth\/(forgotPassword|resetPassword|update-password|pending-approval)(\.html)?$/i.test(window.location.pathname)) {
  eaUseSalesName();
}

const IS_LOCAL_HOST = ['localhost', '127.0.0.1'].includes(window.location.hostname);

function detectEnvironment() {
  // 🔧 บังคับ environment เองได้ เฉพาะตอนทดสอบบนเครื่อง (localhost / 127.0.0.1):
  //    เปิด  http://127.0.0.1:5500/pages/auth/login.html?env=production  → ใช้ PROD
  //    เปิด  ...?env=development → กลับมาใช้ DEV   |  ...?env=auto → ล้างค่าที่บังคับไว้
  if (IS_LOCAL_HOST) {
    try {
      const q = new URLSearchParams(window.location.search).get('env');
      if (q === 'production' || q === 'development') localStorage.setItem('EA_ENV', q);
      if (q === 'auto') localStorage.removeItem('EA_ENV');
      const forced = localStorage.getItem('EA_ENV');
      if (forced === 'production' || forced === 'development') return forced;
    } catch (e) { /* localStorage ใช้ไม่ได้ → ใช้ค่าอัตโนมัติ */ }
  }

  return PRODUCTION_HOSTS.includes(window.location.hostname) ? 'production' : 'development';
}

// ===== 3. สร้าง CLIENT =====
const ENV = detectEnvironment();
const config = SUPABASE_CONFIG[ENV];

// ตรวจสอบ Supabase library
if (typeof supabase === 'undefined') {
  console.error('❌ Supabase library ยังไม่ถูกโหลด!');
  throw new Error('Supabase library is not loaded');
}

// สร้าง client
const supabaseClient = supabase.createClient(config.url, config.anonKey);

// ===== 4. LOG และ BADGE =====
const envEmoji = ENV === 'production' ? '🏪' : '🧪';
const envLabel = ENV === 'production' ? 'PRODUCTION' : 'DEVELOPMENT';

console.log(`${envEmoji} Environment: ${envLabel}`);
console.log(`📡 Supabase URL: ${config.url}`);

// แสดง Badge มุมจอ (เฉพาะ Dev)
if (ENV === 'development' || IS_LOCAL_HOST) {
  document.addEventListener('DOMContentLoaded', () => {
    const badge = document.createElement('div');
    badge.innerHTML = ENV === 'development' ? '🧪 DEV' : '🏪 PROD (local)';
    badge.style.cssText = `
      position: fixed;
      top: 8px;
      right: 8px;
      background: ${ENV === 'development' ? '#f59e0b' : '#dc2626'};
      color: white;
      padding: 4px 12px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: bold;
      z-index: 99999;
      font-family: sans-serif;
    `;
    document.body.appendChild(badge);
  });
}

// ===== 5. EXPORT =====
window.supabaseClient = supabaseClient;
window.APP_ENV = ENV;

console.log('✅ Supabase client initialized');
// ===== 5. โปรไฟล์ของผู้ใช้ปัจจุบัน — ดึงครั้งเดียวต่อหน้า แล้วใช้ร่วมกัน =====
// เดิมแต่ละสคริปต์ (ตรวจสิทธิ์, userService, sidebar, ธีม) ดึง profiles ของตัวเองซ้ำกัน 4–5 ครั้งต่อหน้า
// → ใช้ eaGetMyProfile() แทน: ทุกที่ได้ผลลัพธ์เดียวกันจากการดึงครั้งเดียว
// คืนค่า { session, profile, error } (profile = แถวเต็มจาก profiles หรือ null)
let _eaProfilePromise = null;
function eaGetMyProfile(force) {
  if (_eaProfilePromise && !force) return _eaProfilePromise;
  _eaProfilePromise = (async () => {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) return { session: null, profile: null, error: null };
    const { data: profile, error } = await supabaseClient.from("profiles").select("*").eq("id", session.user.id).single();
    return { session, profile: profile || null, error: error || null };
  })();
  // ดึงไม่สำเร็จ (เช่นเน็ตหลุด) → ครั้งต่อไปลองใหม่
  _eaProfilePromise.then((r) => { if (r.error && r.error.code !== "PGRST116") _eaProfilePromise = null; }, () => { _eaProfilePromise = null; });
  return _eaProfilePromise;
}
window.eaGetMyProfile = eaGetMyProfile;

// ===== 6. บันทึกเข้า-ออกระบบ (หน้า Admin → บันทึกการใช้งาน · sql/migrations/018_activity_log.sql) =====
// - เปิดหน้าไหนก็ได้หลังเข้าระบบ → แจ้งว่ากำลังใช้งาน ไม่เกิน 1 ครั้งต่อ 5 นาที (รวมทุกแท็บ)
// - กดออกจากระบบจากหน้าไหนก็ได้ → จดเวลาออกก่อน (รอไม่เกิน 1.5 วินาที เน็ตช้าก็ยังออกได้)
// - บันทึกไม่สำเร็จ (เช่นยังไม่ได้รัน SQL 018) → ข้ามเงียบ ๆ ไม่กระทบการใช้งาน
(function eaAccessLog() {
  const KEY = "eaAccessTouch", EVERY = 5 * 60 * 1000;

  function deviceName() {
    const u = navigator.userAgent;
    const app = /Edg\//.test(u) ? "Edge" : /SamsungBrowser/.test(u) ? "Samsung Internet" : /Line\//.test(u) ? "LINE"
      : /Firefox|FxiOS/.test(u) ? "Firefox" : /Chrome|CriOS/.test(u) ? "Chrome" : /Safari/.test(u) ? "Safari" : "เบราว์เซอร์อื่น";
    const touch = navigator.maxTouchPoints > 1;
    const os = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) || (/Macintosh/.test(u) && touch) ? "iPad"
      : /Android/.test(u) ? (/Mobile/.test(u) ? "Android (มือถือ)" : "Android (แท็บเล็ต)")
      : /Windows/.test(u) ? "Windows" : /Macintosh/.test(u) ? "Mac"
      : /Linux/.test(u) && touch ? "Android (แท็บเล็ต)" // Chrome บนแท็บเล็ตที่เปิดโหมดเว็บไซต์เดสก์ท็อป
      : /Linux|CrOS/.test(u) ? "Linux" : "อุปกรณ์อื่น";
    return `${app} · ${os}`;
  }
  // รหัสการเข้าระบบครั้งนี้ (อยู่ใน token) — เข้าใหม่หรือขึ้นวันใหม่ = จดใหม่ทันที
  function sessionKey(session) {
    let sid = session.user.id;
    try { sid = JSON.parse(atob(session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).session_id || sid; } catch (e) { /* ใช้รหัสผู้ใช้แทน */ }
    return sid + "|" + new Date().toDateString();
  }
  async function touch() {
    try {
      if (document.visibilityState === "hidden" || location.pathname.includes("/pages/auth/")) return;
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (!session) return;
      const k = sessionKey(session);
      let last = {};
      try { last = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { /* ignore */ }
      if (last.k === k && Date.now() - last.t < EVERY - 5000) return;
      try { localStorage.setItem(KEY, JSON.stringify({ k, t: Date.now() })); } catch (e) { /* ignore */ }
      await supabaseClient.rpc("access_touch", { p_device: deviceName() });
    } catch (e) { /* ไม่ให้กระทบหน้าเว็บ */ }
  }

  const signOut = supabaseClient.auth.signOut.bind(supabaseClient.auth);
  supabaseClient.auth.signOut = async function (opts) {
    try {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (session && opts?.scope !== "others") {
        await Promise.race([
          supabaseClient.rpc("access_logout", { p_all: opts?.scope !== "local" }),
          new Promise((r) => setTimeout(r, 1500)),
        ]);
      }
      localStorage.removeItem(KEY);
    } catch (e) { /* ออกจากระบบต่อได้เสมอ */ }
    return signOut(opts);
  };

  setTimeout(touch, 1500); // ให้หน้าโหลดข้อมูลหลักก่อน
  setInterval(touch, EVERY);
  document.addEventListener("visibilitychange", touch);
})();

// ===== 7. ดึงจอลงเพื่อรีเฟรช — โหลดให้ทุกหน้าที่ใช้ไฟล์นี้ (รายละเอียดใน pull-refresh.js) =====
(function () {
  // ถามก่อนรีเฟรชไปแล้ว → ไม่ให้เบราว์เซอร์ถามซ้ำ (ต้องอยู่ก่อน beforeunload ของแต่ละหน้า)
  window.addEventListener("beforeunload", (e) => { if (window.eaSkipLeaveAsk) e.stopImmediatePropagation(); });
  const s = document.createElement("script");
  s.src = "/js/core/pull-refresh.js";
  document.head.appendChild(s);
})();
