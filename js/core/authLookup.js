// ============================================================
// authLookup.js — ค้นหาบัญชีจากหน้าที่ยังไม่ได้ล็อกอิน (ล็อกอิน · สมัคร · ลืมรหัสผ่าน · รออนุมัติ)
// ถามผ่านฟังก์ชันใน 032_profile_guard.sql แทนการอ่านตาราง profiles ตรงๆ
// ถ้าฐานข้อมูลยังไม่ได้รัน 032 จะใช้วิธีเดิมให้เอง
// ============================================================
(function () {
  // PGRST202 = ฐานข้อมูลยังไม่มีฟังก์ชันนี้
  async function ask(fn, args, oldWay) {
    const { data, error } = await supabaseClient.rpc(fn, args);
    if (!error) return data;
    if (error.code === "PGRST202") return oldWay();
    throw error;
  }

  async function findProfile(column, value, fields) {
    const { data, error } = await supabaseClient
      .from("profiles").select(fields).eq(column, value).maybeSingle();
    if (error) throw error;
    return data;
  }

  /** Username → อีเมลที่ใช้ล็อกอิน (ไม่พบ = null) */
  function loginEmail(username) {
    return ask("auth_login_email", { p_username: username }, async () => {
      let p = await findProfile("username", username, "email");
      // บัญชีไม่มีอีเมลเก็บ username เป็นตัวพิมพ์เล็ก → ลองตัวพิมพ์เล็กอีกครั้ง
      if (!p && username !== username.toLowerCase()) {
        p = await findProfile("username", username.toLowerCase(), "email");
      }
      return p?.email || null;
    });
  }

  /** สมัครสมาชิก: { username_taken, email_taken } */
  function signupCheck(username, email) {
    return ask("auth_signup_check", { p_username: username, p_email: email }, async () => ({
      username_taken: !!(await findProfile("username", username, "id")),
      email_taken: !!(await findProfile("email", email, "id")),
    }));
  }

  /** สถานะบัญชี: none | inactive (รออนุมัติ) | norole (รอกำหนดตำแหน่ง) | active */
  function accountState(email) {
    return ask("auth_account_state", { p_email: email }, async () => {
      const p = await findProfile("email", email, "role, status");
      if (!p) return "none";
      if (String(p.status || "").toLowerCase() !== "active") return "inactive";
      return String(p.role || "user").toLowerCase() === "user" ? "norole" : "active";
    });
  }

  window.eaAuthLookup = { loginEmail, signupCheck, accountState };
})();
