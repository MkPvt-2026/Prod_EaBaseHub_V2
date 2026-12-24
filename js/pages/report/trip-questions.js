// =====================================================
// trip-questions.js — คำถามจากหัวหน้าเรื่องทริป (ฝั่งเซล) · 24 ธ.ค. 69
// เปิดจากกระดิ่ง: /pages/reports/trip-questions.html?id=<คำถาม> · เห็นเฉพาะคำถามของตัวเอง
// ตาราง + trip_reply() อยู่ใน sql/migrations/026_trip_questions.sql
// =====================================================
(function () {
  "use strict";
  const box = document.getElementById("tq");
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const local = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const dDay = (s) => local(s).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" });
  const dShort = (s) => local(s).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
  const dTime = (v) => new Date(v).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  let me = null, list = [], msgs = [], cur = new URLSearchParams(location.search).get("id") || "", open = !!cur;
  const draft = {};

  async function load() {
    const { data, error } = await supabaseClient.from("trip_questions").select("*").eq("sale_id", me.id).order("last_at", { ascending: false }).limit(100);
    if (error) throw error;
    list = data || [];
    if (cur && !list.some((q) => q.id === cur)) { // คำถามเก่ากว่า 100 เรื่องล่าสุด
      const { data: one } = await supabaseClient.from("trip_questions").select("*").eq("id", cur).eq("sale_id", me.id).maybeSingle();
      if (one) list.push(one); else { cur = ""; open = false; }
    }
    msgs = [];
    if (list.length) {
      for (let i = 0; ; i += 1000) {
        const r = await supabaseClient.from("trip_question_messages").select("*").in("question_id", list.map((q) => q.id)).order("id").range(i, i + 999);
        if (r.error) throw r.error;
        msgs.push(...(r.data || []));
        if (!r.data || r.data.length < 1000) break;
      }
    }
    cur ||= (list.find((q) => q.status === "open" && q.last_side === "lead") || list[0] || {}).id || "";
  }
  const title = (q) => (q.topic === "cost" ? "ทริปและค่าใช้จ่าย" : q.shop_name || "ร้าน");
  const when = (q) => (q.topic === "cost" || !q.visit_date ? `ทริป ${dShort(q.trip_start)} – ${dShort(q.trip_end)}` : dDay(q.visit_date));
  const tag = (q) => (q.status === "resolved" ? '<span class="tq-tag is-ok">แก้ไขแล้ว</span>' : q.last_side === "lead" ? '<span class="tq-tag is-new">รอคุณตอบ</span>' : '<span class="tq-tag">ตอบแล้ว</span>');

  function render() {
    const old = box.querySelector("textarea");
    if (old) draft[old.dataset.k] = old.value;
    if (!list.length) { box.innerHTML = '<p class="ex-msg">ยังไม่มีคำถามจากหัวหน้า</p>'; return; }
    const item = (q) => `<button type="button" data-q="${q.id}" aria-current="${q.id === cur}"><b><span>${esc(title(q))}</span>${tag(q)}</b><small>${esc(when(q))} · ${esc(msgs.filter((m) => m.question_id === q.id).pop()?.body || "")}</small></button>`;
    const now = list.filter((q) => q.status === "open"), done = list.filter((q) => q.status !== "open");
    const q = list.find((x) => x.id === cur);
    box.classList.toggle("is-open", open);
    box.innerHTML = `<section class="tq-list">${now.map(item).join("")}${done.length ? `<h2>แก้ไขแล้ว</h2>${done.map(item).join("")}` : ""}</section>
      <section class="tq-one"><header><button type="button" class="tq-btn tq-back" data-back aria-label="กลับไปรายการ"><span class="material-symbols-outlined">arrow_back</span></button><div><h2>${esc(title(q))}</h2><p>${esc(when(q))}</p></div>${q.topic === "cost" ? "" : `<a class="tq-btn" href="/pages/reports/report.html${q.shop_id ? `?shop=${encodeURIComponent(q.shop_id)}` : ""}">ส่งรายงานย้อนหลัง</a>`}</header>
      <div class="tq-talk">${msgs.filter((m) => m.question_id === q.id).map((m) => `<div class="${m.side === "sale" ? "me" : ""}"><small>${esc(m.author_name)} · ${dTime(m.created_at)}</small><p>${esc(m.body)}</p></div>`).join("")}</div>
      <div class="tq-send"><textarea rows="1" maxlength="2000" data-k="${q.id}" placeholder="พิมพ์คำตอบ" aria-label="พิมพ์คำตอบ"></textarea><button type="button" class="tq-btn is-main" data-send>ส่งคำตอบ</button></div></section>`;
    const x = box.querySelector("textarea");
    x.value = draft[q.id] || ""; grow(x);
    const talk = box.querySelector(".tq-talk"); talk.scrollTop = talk.scrollHeight;
  }
  const grow = (x) => { x.style.height = "48px"; if (x.value) x.style.height = Math.min(130, x.scrollHeight + 2) + "px"; };
  const fail = (e) => {
    console.error("trip-questions:", e);
    const noSql = ["42P01", "PGRST205"].includes(e?.code);
    box.innerHTML = `<p class="ex-msg">${noSql ? "ระบบถาม-ตอบยังไม่เปิดใช้งาน" : "โหลดไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่"}<button type="button" class="tq-btn" data-reload>ลองใหม่</button></p>`;
  };
  const start = () => load().then(render).catch(fail);

  box.addEventListener("input", (e) => { if (e.target.matches("textarea")) grow(e.target); });
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.q) { cur = b.dataset.q; open = true; return render(); }
    if ("back" in b.dataset) { open = false; return render(); }
    if ("reload" in b.dataset) return start();
    if (!("send" in b.dataset)) return;
    const x = box.querySelector("textarea"), text = x.value.trim();
    if (!text) return x.focus();
    eaBusy.run(b, "กำลังส่ง...", async () => {
      const { error } = await supabaseClient.rpc("trip_reply", { p_id: cur, p_body: text });
      if (error) { console.error("trip_reply:", error); return eaAlert("ส่งคำตอบไม่สำเร็จ\n" + error.message); }
      x.value = ""; delete draft[cur];
      await start();
    });
  });

  (async () => {
    const { profile } = await eaGetMyProfile();
    if (!profile) return;
    me = profile;
    await load(); render();
  })().catch(fail);
})();
