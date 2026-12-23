// =====================================================
// confirm-dialog.js — กล่องยืนยัน / แจ้งเตือนของโปรแกรมเอง ใช้แทน confirm() alert() prompt() ของเบราว์เซอร์
//
// ⚠️ ต้องมี await เสมอ (และฟังก์ชันที่เรียกต้องเป็น async) ไม่อย่างนั้นโค้ดจะทำงานต่อโดยไม่รอคำตอบ
//   if (!(await eaConfirm("ส่งรายงาน 2 รายการ?\nส่งแล้วจะแก้ไขไม่ได้"))) return;
//   if (!(await eaConfirm("ลบร่างนี้?\nลบแล้วกู้คืนไม่ได้", { type: "danger", okText: "ลบ" }))) return;
//   const why = await eaPrompt("เหตุผลที่ตีกลับ", "ค่าเริ่มต้น");      // กดยกเลิก = null
//   eaAlert("ยังส่งไม่ได้:\n• ยังไม่ได้เลือกร้าน"); return;             // ไม่ต้องรอ → ไม่ต้องใส่ await ได้
//   await eaAlert("บันทึกแล้ว"); location.href = "...";              // จะเปลี่ยนหน้าต่อ → ต้อง await
//
// บรรทัดแรกของข้อความ = หัวข้อ · บรรทัดต่อไป = รายละเอียด · บรรทัดที่ขึ้นต้นด้วย • = รายการ (จัดกลางทีละบรรทัด)
// ตัวเลือก: type "info" | "success" | "warning" | "danger" · okText · cancelText · title
//   eaAlert ไม่ใส่ type = เลือกสีให้จากข้อความ (ไม่สำเร็จ → แดง · สำเร็จ/แล้ว → เขียว · อื่น ๆ → เหลือง)
// Enter = ปุ่มหลัก · Esc = ยกเลิก · เรียกซ้อนกันได้ จะขึ้นทีละกล่อง
// ของเดิม ConfirmDialog.show() / ConfirmDialog.alert() ยังใช้ได้เหมือนเดิม
// =====================================================
const ConfirmDialog = (() => {
  "use strict";
  const style = document.createElement("style");
  style.textContent = `
    .ead { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; background: rgba(15, 23, 42, .45); font-family: "Kanit", "Segoe UI", sans-serif; animation: eadIn .14s ease-out; }
    .ead * { box-sizing: border-box; }
    .ead-box { display: flex; flex-direction: column; width: 100%; max-width: 420px; max-height: 100%; padding: 28px 28px 24px; text-align: center; border-radius: 18px; background: #fff; box-shadow: 0 20px 50px rgba(15, 23, 42, .25); outline: none; }
    .ead-h { flex: none; display: flex; flex-direction: column; align-items: center; gap: 14px; }
    .ead-ic { flex: none; display: grid; place-items: center; width: 56px; height: 56px; border-radius: 50%; background: #dcfce7; color: #15803d; }
    .ead-ic svg { width: 30px; height: 30px; }
    .ead.is-warning .ead-ic { background: #fef3c7; color: #b45309; }
    .ead.is-danger .ead-ic { background: #fee2e2; color: #dc2626; }
    .ead-t { margin: 0; color: #1f2937; font-size: 18px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; text-wrap: balance; }
    .ead-m { min-height: 0; margin: 8px 0 0; overflow-y: auto; color: #4b5563; font-size: 16px; line-height: 1.6; overflow-wrap: anywhere; }
    .ead-m p { margin: 0; min-height: .5em; }
    .ead-m p { text-wrap: balance; }
    .ead-m ul { margin: 0; padding: 0; list-style: none; }
    .ead-m li { text-wrap: balance; }
    .ead-m li + li { margin-top: 4px; }
    .ead-in { width: 100%; height: 48px; margin-top: 16px; padding: 0 14px; border: 1px solid #cbd5e1; border-radius: 12px; background: #fff; color: #1f2937; font: inherit; font-size: 16px; text-align: center; }
    .ead-in:focus { outline: 3px solid #bbf7d0; border-color: #15803d; }
    .ead-f { flex: none; display: flex; justify-content: center; gap: 12px; margin-top: 24px; }
    .ead-f button { flex: 1 1 0; min-width: 0; min-height: 48px; margin: 0; padding: 6px 12px; border: 1px solid transparent; border-radius: 12px; font: inherit; font-size: 16px; font-weight: 500; cursor: pointer; }
    .is-tell .ead-f button { flex: 0 1 176px; }
    .ead-no { background: #fff; border-color: #d1d5db !important; color: #374151; }
    .ead-ok { background: #15803d; color: #fff; }
    .ead.is-danger.is-ask .ead-ok { background: #dc2626; }
    .ead-f button:focus-visible { outline: 3px solid #86efac; outline-offset: 2px; }
    @keyframes eadIn { from { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .ead { animation: none; } }
    @media print { .ead { display: none; } }`;
  document.head.appendChild(style);

  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    ask: svg('<path d="M9.2 9a2.9 2.9 0 1 1 4.3 2.6c-1 .6-1.5 1.1-1.5 2.4"/><path d="M12 17.5v.01"/>'),
    info: svg('<path d="M12 11v6"/><path d="M12 7v.01"/>'),
    success: svg('<path d="m6 12.5 4 4 8-9"/>'),
    warning: svg('<path d="M12 6.5v7"/><path d="M12 17.5v.01"/>'),
    danger: svg('<path d="M12 6.5v7"/><path d="M12 17.5v.01"/>'),
    del: svg('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 11v4.5M13.5 11v4.5"/>'),
  };

  // หัวข้อ = บรรทัดแรก · ที่เหลือ = รายละเอียด (ใส่เป็นข้อความล้วน ไม่ตีความเป็น HTML)
  // ข้อความบรรทัดเดียวแบบ "ลบร่างนี้? (กู้คืนไม่ได้)" หรือ "บันทึกไม่สำเร็จ: สาเหตุ" → แยกหัวข้อกับรายละเอียดให้
  function fillText(box, title, message) {
    let text = String(message ?? "").trim().replace(/^[⚠❌✅]\uFE0F?\s*/u, "");
    if (!title && !text.includes("\n")) {
      const m = /^(.{3,70}?\?)\s+(.+)$/.exec(text) || /^(.{3,60}?):\s+(.+)$/.exec(text);
      if (m) text = m[1] + "\n" + m[2];
    }
    const lines = text.split("\n").map((l) => l.replace(/^\s*\((.*)\)\s*$/, "$1"));
    if (!title) title = (lines.shift() || "").trim().replace(/[:：]$/, "");
    while (lines.length && !lines[0].trim()) lines.shift();
    box.querySelector(".ead-t").textContent = title;
    const m = box.querySelector(".ead-m");
    let ul = null;
    lines.forEach((line) => {
      const li = /^\s*•\s*(.*)$/.exec(line);
      if (li) {
        if (!ul) { ul = document.createElement("ul"); m.appendChild(ul); }
        const el = document.createElement("li"); el.textContent = li[1]; ul.appendChild(el);
      } else {
        ul = null;
        const el = document.createElement("p"); el.textContent = line; m.appendChild(el);
      }
    });
    m.hidden = !lines.length;
  }

  // kind: "ask" (2 ปุ่ม) | "tell" (ปุ่มเดียว) | "input" (ช่องพิมพ์) | "auto" (หายเอง)
  function open(kind, o, ms) {
    return new Promise((resolve) => {
      const type = o.type || "info";
      const el = document.createElement("div");
      el.className = `ead is-${type} is-${kind}`;
      const icon = o.icon || (type === "danger" && kind === "ask" ? "del" : type === "info" && kind !== "tell" && kind !== "auto" ? "ask" : type);
      el.innerHTML = `<div class="ead-box" role="${kind === "tell" || kind === "auto" ? "alertdialog" : "dialog"}" aria-modal="true" aria-labelledby="eadT" aria-describedby="eadM" tabindex="-1">
        <div class="ead-h"><span class="ead-ic">${ICON[icon] || ICON.info}</span><h2 class="ead-t" id="eadT"></h2></div>
        <div class="ead-m" id="eadM"></div>
        ${kind === "input" ? '<input class="ead-in" type="text" autocomplete="off">' : ""}
        ${kind === "auto" ? "" : `<div class="ead-f">${kind === "tell" ? "" : '<button type="button" class="ead-no"></button>'}<button type="button" class="ead-ok"></button></div>`}
      </div>`;
      const $ = (s) => el.querySelector(s);
      fillText(el, o.title, o.message);
      const input = $(".ead-in"), ok = $(".ead-ok"), no = $(".ead-no");
      if (input) input.value = o.value ?? "";
      if (ok) ok.textContent = o.okText || (kind === "tell" ? "รับทราบ" : "ตกลง");
      if (no) no.textContent = o.cancelText || "ยกเลิก";

      const before = document.activeElement;
      const yes = () => done(kind === "input" ? input.value : true);
      const cancel = () => done(kind === "input" ? null : kind === "ask" ? false : true);
      function done(v) {
        document.removeEventListener("keydown", onKey, true);
        el.remove();
        if (before && before.isConnected) before.focus?.({ preventScroll: true });
        resolve(v);
      }
      function onKey(e) {
        if (e.isComposing) return;
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
        else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) (document.activeElement === no ? cancel : yes)(); }
        else if (e.key === "Tab") { // วนอยู่ในกล่อง
          const f = [input, no, ok].filter(Boolean);
          e.preventDefault(); e.stopPropagation();
          if (f.length) f[(f.indexOf(document.activeElement) + (e.shiftKey ? f.length - 1 : 1) + f.length) % f.length].focus();
        } else e.stopPropagation(); // ปุ่มลัดของหน้าด้านหลังไม่ทำงานระหว่างรอคำตอบ
      }
      document.addEventListener("keydown", onKey, true);
      ok?.addEventListener("click", yes);
      no?.addEventListener("click", cancel);
      // ถ้าหน้ากำลังเปิด <dialog> แบบ modal อยู่ ต้องวางข้างในนั้น ไม่อย่างนั้นกล่องจะถูกบัง
      ([...document.querySelectorAll("dialog:modal")].pop() || document.body).appendChild(el);
      // ลบ/ทำแล้วย้อนไม่ได้ → เริ่มที่ปุ่มยกเลิก กันกด Enter พลาด
      (input || (type === "danger" && no) || ok || $(".ead-box")).focus({ preventScroll: true });
      if (kind === "auto") setTimeout(() => done(true), ms);
    });
  }

  let queue = Promise.resolve();
  const next = (...a) => (queue = queue.then(() => open(...a)));
  const opt = (o, more) => ({ ...(o && typeof o === "object" ? o : { message: o }), ...more });
  const guess = (o) => {
    const t = `${o.title || ""} ${o.message ?? ""}`;
    if (/ไม่สำเร็จ|ผิดพลาด|ล้มเหลว|❌/.test(t)) return "danger";
    return /^\s*(✅|(บันทึก|เพิ่ม|ตั้ง|ส่ง|แชร์|เปลี่ยน|Merge)[^?]{0,30}(สำเร็จ|แล้ว|เรียบร้อย))/.test(t) ? "success" : "warning";
  };

  window.eaConfirm = (o, more) => next("ask", opt(o, more));
  window.eaAlert = (o, more) => { const v = opt(o, more); return next("tell", { ...v, type: v.type || guess(v) }); };
  window.eaPrompt = (o, value, more) => next("input", { value, ...opt(o, more) });

  return {
    show: (o = {}) => next("ask", { title: "ยืนยัน", message: "คุณต้องการดำเนินการต่อใช่ไหม?", type: "success", ...opt(o) }),
    alert: (o = {}, ms = 2000) => next("auto", { title: "แจ้งเตือน", type: "success", ...opt(o) }, ms),
  };
})();
