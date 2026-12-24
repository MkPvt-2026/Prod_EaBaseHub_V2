// ============================================================
// mk-home-side.js — หน้าแรก Manager / การตลาด: คอลัมน์ขวา (24 ธ.ค. 69)
// ────────────────────────────────────────────────────────────
// 1) โปรไฟล์: รูป (กดเพื่อเปลี่ยน) · ชื่อ · อีเมล · ตำแหน่ง
// 2) ปฏิทิน: วันนี้ + วันที่ "ฉัน" ส่งรายงานเยี่ยมร้าน (ตาราง reports · sale_id = ฉัน) ดึงทีละเดือน
// เรียกจาก marketingHome.js: MK.homeSide() หลัง MK.shell() เสร็จ
// ผู้บริหาร และหน้า "ยอดขายของฉัน" (?scope=mine) ไม่แสดงคอลัมน์นี้
// ============================================================
(function () {
  "use strict";
  const { $, esc, ymd, addD } = MK;
  const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
  const DAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
  const ROLE_NAME = { manager: "Marketing Manager", marketing: "ฝ่ายการตลาด" };
  const MAX_MB = 2;

  // ---------- โปรไฟล์ ----------
  function showPhoto(url) {
    const box = $("mkPhoto");
    box.querySelector("img")?.remove();
    if (!url) return;
    const img = new Image();
    img.alt = "";
    img.onerror = () => img.remove(); // โหลดรูปไม่ได้ → เห็นอักษรแรกของชื่อแทน
    img.src = url;
    $("mkPhotoAv").after(img);
  }

  async function changePhoto(file, me) {
    if (!file.type.startsWith("image/")) { eaAlert("กรุณาเลือกไฟล์รูปภาพเท่านั้น"); return; }
    if (file.size > MAX_MB * 1024 * 1024) { eaAlert(`ไฟล์ใหญ่เกินไป\nใช้รูปขนาดไม่เกิน ${MAX_MB} MB`); return; }
    const btn = $("mkPhoto"), ic = btn.querySelector(".cam .material-symbols-outlined");
    btn.disabled = true; ic.textContent = "progress_activity";
    try {
      const store = supabaseClient.storage.from("avatars");
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const name = `${me.id}-${Date.now()}.${ext}`;
      const up = await store.upload(name, file, { cacheControl: "3600", upsert: true });
      if (up.error) throw up.error;
      const url = store.getPublicUrl(name).data.publicUrl;
      const { error } = await supabaseClient.from("profiles").update({ avatar_url: url }).eq("id", me.id);
      if (error) throw error;
      showPhoto(url);
      // ลบรูปเก่าหลังบันทึกรูปใหม่สำเร็จแล้วเท่านั้น (เฉพาะไฟล์ของตัวเอง) · ลบไม่ได้ก็ไม่กระทบ
      const old = String(me.photo || "").split("?")[0].split("/").pop();
      me.photo = url;
      if (old && old !== name && old.startsWith(me.id)) store.remove([old]).catch(() => {});
    } catch (e) {
      console.error("เปลี่ยนรูปโปรไฟล์:", e);
      eaAlert(`เปลี่ยนรูปไม่สำเร็จ\n${e.message || "ลองใหม่อีกครั้ง"}`, { type: "danger" });
    } finally {
      btn.disabled = false; ic.textContent = "photo_camera";
    }
  }

  function profile(session, p) {
    const me = { id: session.user.id, photo: p.avatar_url || "" };
    $("mkPhotoAv").textContent = $("mkMeAv").textContent;
    $("mkProfName").textContent = MK.user.name || session.user.email || "";
    $("mkProfMail").textContent = $("mkProfMail").title = session.user.email || "";
    $("mkProfRole").textContent = ROLE_NAME[MK.user.role] || MK.user.role || "";
    showPhoto(me.photo);
    const input = $("mkPhotoFile");
    $("mkPhoto").addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
      const f = input.files[0];
      input.value = ""; // เลือกไฟล์เดิมซ้ำได้
      if (f) changePhoto(f, me);
    });
  }

  // ---------- ปฏิทิน ----------
  const cache = new Map(); // "ปี-เดือน" → Promise<Set วันที่ส่งรายงาน>
  let view = null, myId = null;

  function reportDays(y, m) {
    const key = `${y}-${m}`;
    if (cache.has(key)) return cache.get(key);
    const from = new Date(y, m, 1), to = new Date(y, m + 1, 0);
    // รายงานเก่าที่ไม่มี report_date → ใช้วันที่กดส่งแทน
    const job = MK.fetchAll(() => supabaseClient.from("reports").select("id, report_date, submitted_at")
      .eq("sale_id", myId)
      .or(`and(report_date.gte.${ymd(from)},report_date.lte.${ymd(to)}),and(report_date.is.null,submitted_at.gte.${from.toISOString()},submitted_at.lt.${addD(to, 1).toISOString()})`)
      .order("id", { ascending: true }))
      .then((rows) => new Set(rows.map((r) => (r.report_date ? String(r.report_date).slice(0, 10) : ymd(new Date(r.submitted_at))))));
    cache.set(key, job);
    job.catch(() => cache.delete(key)); // เปิดเดือนนี้ใหม่ = ลองดึงใหม่
    return job;
  }

  function drawDays(sent) {
    const y = view.getFullYear(), m = view.getMonth(), today = ymd(new Date());
    let h = DAYS.map((d) => `<span class="w">${d}</span>`).join("") + "<span></span>".repeat(view.getDay());
    for (let d = 1, n = new Date(y, m + 1, 0).getDate(); d <= n; d++) {
      const k = ymd(new Date(y, m, d)), t = k === today, r = sent.has(k);
      const tip = [t && "วันนี้", r && "ส่งรายงานแล้ว"].filter(Boolean).join(" · ");
      h += `<span class="${t ? "t" : ""}${r ? " r" : ""}"${tip ? ` title="${esc(tip)}"` : ""}><i>${d}</i></span>`;
    }
    $("mkCalDays").innerHTML = h;
  }

  async function showMonth() {
    const at = view;
    $("mkCalTitle").textContent = `${MONTHS[at.getMonth()]} ${at.getFullYear() + 543}`;
    $("mkCalErr").hidden = true;
    drawDays(new Set());
    if (!myId) return;
    try {
      const sent = await reportDays(at.getFullYear(), at.getMonth());
      if (at === view) drawDays(sent); // ระหว่างรออาจเลื่อนไปเดือนอื่นแล้ว
    } catch (e) {
      console.warn("ปฏิทิน:", e);
      if (at === view) $("mkCalErr").hidden = false;
    }
  }

  function calendar() {
    const move = (n) => { view = new Date(view.getFullYear(), view.getMonth() + n, 1); showMonth(); };
    const now = new Date();
    view = new Date(now.getFullYear(), now.getMonth(), 1);
    $("mkCalPrev").addEventListener("click", () => move(-1));
    $("mkCalNext").addEventListener("click", () => move(1));
    showMonth();
  }

  MK.homeSide = async function () {
    const { session, profile: p } = await eaGetMyProfile();
    if (!session || !p) return;
    myId = session.user.id;
    $("mkSide").hidden = false;
    $("mkSide").parentElement.classList.add("has-side");
    profile(session, p);
    calendar();
  };
})();
