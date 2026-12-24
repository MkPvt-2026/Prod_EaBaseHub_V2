// =====================================================
// mk-announce.js — ประชาสัมพันธ์ ฝั่ง Manager / การตลาด (24 ธ.ค. 69)
// ─────────────────────────────────────────────────────
// • ใช้กับ pages/marketing/announcements.html · หน้าของ Admin ใช้ js/pages/admin/Adminannouncements.js
// • ตาราง announcements + storage "announcements" ชุดเดียวกัน → ประกาศที่เผยแพร่ขึ้นที่หน้าแรกของเซล
// • สถานะ: published = เซลเห็น · draft = แบบร่าง · archived = เก็บถาวร (เซลไม่เห็น นำกลับมาได้)
// =====================================================
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICON = {
    pin: svg('<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>'),
    pen: svg('<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>'),
    arch: svg('<path d="M4 5h16v4H4zM5.5 9v11h13V9M10 13h4"/>'),
    trash: svg('<path d="M5 7h14M10 4h4M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5"/>'),
    clip: svg('<path d="m19 11-7.5 7.5a4.5 4.5 0 0 1-6.4-6.4L13 4.3a3 3 0 0 1 4.2 4.2L9.6 16a1.5 1.5 0 0 1-2.1-2.1L14 7.5"/>'),
  };
  const CAT = {
    general: ["ทั่วไป", svg('<path d="M4 10v4h3l7 4V6l-7 4zM17.5 9.5a3.5 3.5 0 0 1 0 5"/>')],
    important: ["สำคัญ", svg('<path d="M12 9v4.5M12 16.5h.01M12 3.5 21 19.5H3z"/>')],
    update: ["อัปเดต", svg('<path d="M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4.5V9h4.5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 19.5V15h-4.5"/>')],
    event: ["กิจกรรม", svg('<path d="M4 6h16v14H4zM4 10h16M8 3.5V7M16 3.5V7"/>')],
  };
  const STATUS = { published: "เผยแพร่", draft: "แบบร่าง", archived: "เก็บถาวร" };
  const MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const MAX_COVER = 5 * 1024 * 1024;

  let list = [], filter = "all", query = "", loaded = false;
  let editing = null;                    // ประกาศที่กำลังแก้ (null = สร้างใหม่)
  let coverUrl = null, fileUrl = null, fileName = null; // ของเดิมที่ยังเก็บไว้
  let coverFile = null, attachFile = null;              // ไฟล์ที่เพิ่งเลือก
  let blobUrl = null, before = "", opener = null, saving = false;

  const catOf = (x) => CAT[x.category] || CAT.general;
  const thDate = (v) => { const d = new Date(v); return !v || isNaN(d) ? "-" : `${d.getDate()} ${MONTH[d.getMonth()]} ${String(d.getFullYear() + 543).slice(-2)}`; };

  let toastTimer = 0;
  function toast(text, bad) {
    document.querySelector(".ma-toast")?.remove();
    const el = document.createElement("div");
    el.className = "ma-toast" + (bad ? " is-error" : "");
    el.setAttribute("role", bad ? "alert" : "status");
    el.textContent = text;
    document.body.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), bad ? 6000 : 3000);
  }

  // ---------- รายการ ----------
  async function load() {
    try {
      const { data, error } = await supabaseClient.from("announcements").select("*")
        .order("is_pinned", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      list = data || [];
      loaded = true;
      draw();
    } catch (e) {
      console.error("announcements:", e);
      if (loaded) { toast("โหลดรายการล่าสุดไม่สำเร็จ ลองรีเฟรชหน้า", true); return; }
      $("maTable").hidden = true;
      $("maMsg").hidden = false;
      $("maMsg").innerHTML = 'โหลดประกาศไม่สำเร็จ<br><button type="button" class="ma-btn" data-retry>ลองใหม่</button>';
    }
  }

  function row(x) {
    const [cat, icon] = catOf(x);
    const arch = x.status === "archived";
    const act = (k, ic, tip, on) => `<button type="button" class="ma-ib" data-act="${k}" title="${tip}" aria-label="${tip}"${on === undefined ? "" : ` aria-pressed="${on}"`}>${ic}</button>`;
    return `<tr data-id="${esc(x.id)}">
      <td><button type="button" class="ma-t" data-act="edit">
        <span class="ma-th">${x.cover_image_url ? `<img src="${esc(x.cover_image_url)}" alt="" loading="lazy">` : icon}</span>
        <span class="ma-tx"><b>${esc(x.title || "ไม่มีหัวข้อ")}</b><small>${x.attachment_url || x.external_link ? ICON.clip : ""}<span>${esc((x.content || "").replace(/\s+/g, " ").slice(0, 160))}</span></small></span>
      </button></td>
      <td class="ma-c1">${cat}</td>
      <td class="ma-c2"><span class="ma-st is-${STATUS[x.status] ? x.status : "none"}">${STATUS[x.status] || "ไม่ระบุ"}</span></td>
      <td class="ma-c3">${thDate(x.published_at || x.created_at)}</td>
      <td class="ma-c4">${esc(x.created_by_name || "-")}</td>
      <td class="ma-c5">${act("pin", ICON.pin, x.is_pinned ? "เลิกปักหมุด" : "ปักหมุด", !!x.is_pinned)}${act("edit", ICON.pen, "แก้ไข")}${act("arch", ICON.arch, arch ? "นำกลับมา" : "เก็บถาวร", arch)}${act("del", ICON.trash, "ลบ")}</td>
    </tr>`;
  }

  function draw() {
    document.querySelectorAll("[data-count]").forEach((el) => {
      const k = el.dataset.count;
      el.textContent = k === "all" ? list.length : list.filter((x) => x.status === k).length;
    });
    const q = query.toLowerCase();
    const show = list.filter((x) => (filter === "all" || x.status === filter) && (!q || `${x.title || ""}\n${x.content || ""}`.toLowerCase().includes(q)));
    $("maRows").innerHTML = show.map(row).join("");
    // รูปเปิดไม่ได้ → ใช้ไอคอนหมวดแทน
    $("maRows").querySelectorAll(".ma-th img").forEach((im) => {
      im.onerror = () => { im.parentElement.innerHTML = catOf(byId(im.closest("tr").dataset.id) || {})[1]; };
    });
    $("maTable").hidden = !show.length;
    $("maMsg").hidden = !!show.length;
    $("maMsg").textContent = q ? "ไม่พบประกาศที่ค้นหา" : "ยังไม่มีประกาศ";
  }
  const byId = (id) => list.find((x) => String(x.id) === id);

  // แก้ / ลบ แล้วไม่มีแถวกลับมา = ไม่มีสิทธิ์ หรือถูกลบไปแล้ว
  function mustHit({ data, error }) {
    if (error) throw error;
    if (!data || !data.length) throw new Error("ไม่มีสิทธิ์ หรือประกาศถูกลบไปแล้ว");
  }
  const patch = async (id, v) => mustHit(await supabaseClient.from("announcements").update({ ...v, updated_at: new Date().toISOString() }).eq("id", id).select("id"));

  async function act(kind, x, btn) {
    if (kind === "edit") { openForm(x); return; }
    if (kind === "del" && !(await eaConfirm(`ลบประกาศนี้?\n${x.title || ""}\nลบแล้วกู้คืนไม่ได้`, { type: "danger", okText: "ลบ" }))) return;
    await eaBusy.run(btn, "", async () => {
      try {
        let done;
        if (kind === "pin") { await patch(x.id, { is_pinned: !x.is_pinned }); done = x.is_pinned ? "เลิกปักหมุดแล้ว" : "ปักหมุดแล้ว"; }
        if (kind === "arch") {
          const to = x.status !== "archived" ? "archived" : x.published_at ? "published" : "draft";
          await patch(x.id, { status: to });
          done = to === "archived" ? "เก็บถาวรแล้ว เซลจะไม่เห็นประกาศนี้" : to === "published" ? "นำกลับมาเผยแพร่แล้ว" : "นำกลับมาเป็นแบบร่างแล้ว";
        }
        if (kind === "del") { mustHit(await supabaseClient.from("announcements").delete().eq("id", x.id).select("id")); done = "ลบประกาศแล้ว"; }
        toast(done);
        await load();
      } catch (e) {
        console.error("announcements:", kind, e);
        toast("ทำรายการไม่สำเร็จ: " + (e.message || ""), true);
      }
    });
  }

  // ---------- ฟอร์ม ----------
  const cat = () => document.querySelector('input[name="cat"]:checked')?.value || "general";
  const snapshot = () => JSON.stringify([$("maTitle").value, cat(), $("maContent").value, $("maLink").value, $("maPin").checked, coverUrl, fileUrl, !!coverFile, !!attachFile]);

  function drawFiles() {
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
    if (coverFile) blobUrl = URL.createObjectURL(coverFile);
    const src = blobUrl || coverUrl;
    if (src) $("maCoverImg").src = src; else $("maCoverImg").removeAttribute("src");
    $("maCoverImg").hidden = $("maCoverX").hidden = !src;
    $("maCoverBox").classList.toggle("has-img", !!src);
    const name = attachFile ? attachFile.name : fileUrl ? fileName || "ไฟล์แนบ" : "";
    $("maFileN").textContent = name || "เลือกไฟล์";
    $("maFileX").hidden = !name;
    $("maFileBox").classList.toggle("has-file", !!name);
  }

  function openForm(x) {
    editing = x || null;
    const v = x || {};
    opener = document.activeElement;
    coverFile = attachFile = null; // ไม่ให้ไฟล์จากครั้งก่อนติดมา
    $("maCover").value = $("maFile").value = "";
    coverUrl = v.cover_image_url || null;
    fileUrl = v.attachment_url || null;
    fileName = v.attachment_name || null;
    $("maTitle").value = v.title || "";
    $("maContent").value = v.content || "";
    $("maLink").value = v.external_link || "";
    $("maPin").checked = !!v.is_pinned;
    document.querySelector(`input[name="cat"][value="${CAT[v.category] ? v.category : "general"}"]`).checked = true;
    const live = v.status === "published";
    $("maFormT").textContent = x ? "แก้ไขประกาศ" : "สร้างประกาศใหม่";
    $("maDraft").textContent = live ? "เปลี่ยนเป็นแบบร่าง" : "บันทึกแบบร่าง";
    $("maPublish").textContent = live ? "บันทึก" : "เผยแพร่";
    drawFiles();
    before = snapshot();
    $("maOv").hidden = false;
    behind(true);
    $("maForm").querySelector(".ma-bd").scrollTop = 0;
    if (!x) $("maTitle").focus(); else $("maForm").querySelector("[data-close]").focus();
  }
  // หน้าด้านหลังกดไม่ได้และไม่เลื่อนตาม ระหว่างเปิดฟอร์ม
  function behind(on) {
    $("maMain").inert = on;
    const shell = document.querySelector(".mkx");
    if (shell) shell.inert = on;
    document.body.style.overflow = on ? "hidden" : "";
  }
  function shut() {
    $("maOv").hidden = true;
    behind(false);
    coverFile = attachFile = null;
    drawFiles();
    editing = null;
    if (opener && opener.isConnected) opener.focus();
  }
  async function closeForm() {
    if (saving || $("maOv").hidden) return;
    if (snapshot() !== before && !(await eaConfirm("ปิดโดยไม่บันทึก?\nข้อมูลที่แก้ไว้จะหายไป", { type: "warning", okText: "ปิด", cancelText: "แก้ต่อ" }))) return;
    shut();
  }

  async function upload(file, folder) {
    const ext = (/\.([a-z0-9]{1,8})$/i.exec(file.name) || [, "bin"])[1].toLowerCase();
    const path = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
    const box = supabaseClient.storage.from("announcements");
    const { error } = await box.upload(path, file, { cacheControl: "3600", upsert: false });
    if (error) throw error;
    return box.getPublicUrl(path).data.publicUrl;
  }

  function readLink() {
    let s = $("maLink").value.trim();
    if (!s) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
    try { const u = new URL(s); if (/^https?:$/.test(u.protocol) && u.hostname.includes(".")) return s; } catch (e) { /* ไม่ใช่ลิงก์ */ }
    return undefined;
  }

  async function save(status, btn) {
    if (saving) return;
    const title = $("maTitle").value.trim();
    if (!title) { await eaAlert("ยังไม่ได้ใส่หัวข้อ"); $("maTitle").focus(); return; }
    const link = readLink();
    if (link === undefined) { await eaAlert("ลิงก์ไม่ถูกต้อง\nตัวอย่าง: https://www.example.com"); $("maLink").focus(); return; }
    saving = true;
    $("maForm").inert = true;
    try {
      await eaBusy.run(btn, "กำลังบันทึก...", async () => {
        // อัปโหลดเสร็จแล้วจำ URL ไว้ → ถ้าบันทึกไม่ผ่าน กดซ้ำได้โดยไม่อัปโหลดใหม่
        if (coverFile) { coverUrl = await upload(coverFile, "covers"); coverFile = null; }
        if (attachFile) { fileUrl = await upload(attachFile, "attachments"); fileName = attachFile.name; attachFile = null; }
        const now = new Date().toISOString();
        const v = {
          title, status, category: cat(), content: $("maContent").value.trim(), external_link: link, is_pinned: $("maPin").checked,
          cover_image_url: coverUrl, attachment_url: fileUrl, attachment_name: fileUrl ? fileName : null,
        };
        if (status === "published" && editing?.status !== "published") v.published_at = now;
        if (editing) await patch(editing.id, v);
        else {
          const me = typeof eaGetMyProfile === "function" ? (await eaGetMyProfile())?.profile : null;
          v.created_by = me?.id || null;
          v.created_by_name = me?.display_name || me?.full_name || me?.username || "-";
          v.updated_at = now;
          const { error } = await supabaseClient.from("announcements").insert(v);
          if (error) throw error;
        }
      });
      const live = editing?.status === "published";
      toast(status === "draft" ? "บันทึกแบบร่างแล้ว" : live ? "บันทึกแล้ว" : "เผยแพร่แล้ว");
      $("maForm").inert = false;
      shut();
      await load();
    } catch (e) {
      console.error("announcements: save", e);
      drawFiles();
      eaAlert("บันทึกไม่สำเร็จ\n" + (e.message || "ลองใหม่อีกครั้ง"), { type: "danger" });
    } finally {
      saving = false;
      $("maForm").inert = false;
    }
  }

  // ---------- เหตุการณ์ ----------
  document.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    filter = b.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((o) => o.setAttribute("aria-pressed", o === b));
    if (loaded) draw();
  }));
  $("maSearch").addEventListener("input", (e) => { query = e.target.value.trim(); if (loaded) draw(); });
  $("maNew").addEventListener("click", () => openForm());
  $("maRows").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    const x = b && byId(b.closest("tr").dataset.id);
    if (x) act(b.dataset.act, x, b);
  });
  $("maMsg").addEventListener("click", (e) => { const b = e.target.closest("[data-retry]"); if (b) eaBusy.run(b, "", load); });
  $("maCover").addEventListener("change", (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) { eaAlert("ไฟล์นี้ไม่ใช่รูปภาพ"); return; }
    if (f.size > MAX_COVER) { eaAlert("รูปใหญ่เกินไป\nใช้รูปขนาดไม่เกิน 5MB"); return; }
    coverFile = f; drawFiles();
  });
  $("maFile").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) { attachFile = f; drawFiles(); } });
  $("maCoverX").addEventListener("click", () => { coverFile = coverUrl = null; drawFiles(); });
  $("maFileX").addEventListener("click", () => { attachFile = fileUrl = fileName = null; drawFiles(); });
  document.querySelectorAll("#maForm [data-close]").forEach((b) => b.addEventListener("click", closeForm));
  $("maForm").addEventListener("submit", (e) => e.preventDefault()); // Enter ในช่องกรอกไม่เผยแพร่เอง
  $("maDraft").addEventListener("click", (e) => save("draft", e.currentTarget));
  $("maPublish").addEventListener("click", (e) => save("published", e.currentTarget));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector(".ead")) closeForm(); });

  (async () => {
    for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
    load();
  })();
})();
