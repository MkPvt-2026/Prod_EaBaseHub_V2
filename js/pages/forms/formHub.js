// =====================================================
// formHub.js — หน้าเบิกค่าใช้จ่าย (3 ปุ่ม)
// =====================================================
document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
    window.location.href = "/pages/auth/login.html";
  });
  await protectPage(["admin", "sales", "manager", "user"]);
  await loadWaitingTrips();
});

// ป้าย "รอทำ n ทริป" บนปุ่มใบเดินทางจริง = แผนของตัวเองที่ถึงวันกลับแล้ว แต่ยังไม่มีใบเดินทางจริงที่ส่งเข้าระบบ
async function loadWaitingTrips() {
  const badge = document.getElementById("waitBadge");
  if (!badge) return;
  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) return;
    const mine = (table) => supabaseClient.from(table).select("*").eq("user_id", session.user.id);
    const [t, a] = await Promise.all([mine("trips"), mine("actuals")]);
    if (t.error) throw t.error;
    if (a.error) throw a.error;
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const done = new Set((a.data || []).filter((x) => x.status !== "draft").map((x) => String(x.ref_plan_id)));
    const n = (t.data || []).filter((p) => p.is_latest !== false && p.end_date && String(p.end_date).slice(0, 10) <= today && !done.has(String(p.id))).length;
    badge.textContent = `รอทำ ${n} ทริป`;
    badge.hidden = !n;
  } catch (e) {
    console.warn("โหลดจำนวนทริปที่รอทำไม่สำเร็จ:", e.message); // ปุ่มยังใช้งานได้ตามปกติ
  }
}
