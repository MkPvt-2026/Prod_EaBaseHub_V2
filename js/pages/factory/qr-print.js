// ======================================================
// qr-print.js — พิมพ์ QR หน้าบันทึกของเสีย (Admin / หัวหน้างานโรงงาน)
//   QR แผนก   : /pages/factory/waste-entry.html?t=<token>
//   QR เครื่อง : /pages/factory/waste-entry.html?t=<token>&m=<เครื่อง>
//   Admin / สิทธิ์ "ตั้งค่าโรงงาน" กด "สร้าง QR ใหม่" → ปิด QR เดิมของแผนกนั้น (ต้องพิมพ์ติดใหม่)
//   หัวหน้างาน (สิทธิ์ "ตรวจรายวัน") เห็นเฉพาะ QR ของแผนกที่ดูแล
// ======================================================
"use strict";

const $q = (id) => document.getElementById(id);
const qEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const FQ = { depts: [], tokens: {}, machines: {}, isAdmin: false };

function qToast(msg, kind = "") {
  const t = $q("fxToast");
  t.textContent = msg; t.className = "fx-toast " + kind; t.hidden = false;
  clearTimeout(qToast._t); qToast._t = setTimeout(() => { t.hidden = true; }, 3000);
}

function entryUrl(token, machine) {
  // QR ชี้ไปเว็บหลักเสมอ แม้พิมพ์จากเว็บสำนักงาน (พนักงานโรงงาน login ที่เว็บสำนักงานไม่ได้)
  return EA_SITE.mainOrigin + "/pages/factory/waste-entry.html?t=" + encodeURIComponent(token) + (machine ? "&m=" + encodeURIComponent(machine) : "");
}

function qrSvg(text) {
  if (typeof qrcode === "undefined") return `<div class="fq-state">โหลดตัวสร้าง QR ไม่สำเร็จ</div>`;
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

async function load() {
  for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
  const sb = supabaseClient;
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;
  const { data: me } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
  const role = typeof normalizeRole === "function" ? normalizeRole(me && me.role) : me && me.role;
  // สร้าง QR ใหม่ได้: Admin หรือคนที่มีสิทธิ์ "ตั้งค่าโรงงาน" (รอบ 2)
  FQ.isAdmin = typeof factoryAppsOf === "function" ? factoryAppsOf(me).includes("settings") : role === "admin";
  $q("fqHome").href = typeof getDefaultPage === "function" ? getDefaultPage(role) : "/index.html";

  const [d, t, m] = await Promise.all([
    sb.from("factory_departments").select("code, name, sort_order, is_active").order("sort_order"),
    sb.from("factory_qr_tokens").select("token, department_code, is_active, created_at").eq("is_active", true).order("created_at"),
    sb.from("factory_machines").select("department_code, machine_no, sort_order, is_active").eq("is_active", true).order("sort_order").order("machine_no"),
  ]);
  const err = d.error || t.error || m.error;
  if (err) { $q("fqGrid").innerHTML = `<div class="fq-state">โหลดไม่สำเร็จ: ${qEsc(err.message)}</div>`; return; }

  FQ.tokens = {};
  (t.data || []).forEach((x) => { FQ.tokens[x.department_code] = x.token; });
  FQ.machines = {};
  (m.data || []).forEach((x) => { (FQ.machines[x.department_code] ||= []).push(x.machine_no); });
  // หัวหน้างานเห็นเฉพาะแผนกที่มี QR ให้อ่าน (RLS กรองตามแผนกที่ดูแล)
  FQ.depts = (d.data || []).filter((x) => x.is_active && (FQ.isAdmin || FQ.tokens[x.code]));

  $q("fqDept").innerHTML = `<option value="">ทุกแผนก</option>` + FQ.depts.map((x) => `<option value="${qEsc(x.code)}">${qEsc(x.name)}</option>`).join("");
  render();
}

function render() {
  const pick = $q("fqDept").value;
  const perMachine = $q("fqMachines").checked;
  const list = FQ.depts.filter((x) => !pick || x.code === pick);
  if (!list.length) { $q("fqGrid").innerHTML = `<div class="fq-state">ไม่มีแผนกที่คุณดูแล</div>`; return; }
  const cards = [];
  list.forEach((d) => {
    const tk = FQ.tokens[d.code];
    if (!tk) {
      cards.push(`<div class="fq-card"><h3>${qEsc(d.name)}</h3><p>ยังไม่มี QR</p>
        ${FQ.isAdmin ? `<button type="button" class="fx-btn fx-btn-sm" data-new="${qEsc(d.code)}">สร้าง QR</button>` : ""}</div>`);
      return;
    }
    if (!perMachine) {
      cards.push(`<div class="fq-card"><h3>${qEsc(d.name)}</h3>${qrSvg(entryUrl(tk))}
        <p>สแกนเพื่อบันทึกของเสีย · เลือกเครื่องในหน้าบันทึก</p>
        ${FQ.isAdmin ? `<button type="button" class="fx-btn fx-btn-sm" data-new="${qEsc(d.code)}">สร้าง QR ใหม่</button>` : ""}</div>`);
    } else {
      (FQ.machines[d.code] || []).forEach((mc) => {
        cards.push(`<div class="fq-card"><h3>${qEsc(mc)}</h3>${qrSvg(entryUrl(tk, mc))}<p>${qEsc(d.name)} · สแกนเพื่อบันทึกของเสีย</p></div>`);
      });
    }
  });
  $q("fqGrid").innerHTML = cards.join("") || `<div class="fq-state">ยังไม่มีเครื่องในแผนกนี้</div>`;
}

async function newToken(code) {
  const d = FQ.depts.find((x) => x.code === code);
  if (!(await eaConfirm(`สร้าง QR ใหม่ของแผนก "${d ? d.name : code}"?\nQR เดิมที่ติดไว้จะใช้ไม่ได้ทันที ต้องพิมพ์ติดใหม่ทุกจุด`, { type: "warning", okText: "สร้าง QR ใหม่" }))) return;
  const sb = supabaseClient;
  const off = await sb.from("factory_qr_tokens").update({ is_active: false }).eq("department_code", code).eq("is_active", true);
  if (off.error) { qToast("สร้างไม่สำเร็จ: " + off.error.message, "bad"); return; }
  const ins = await sb.from("factory_qr_tokens").insert({ department_code: code }).select("token").single();
  if (ins.error) { qToast("สร้างไม่สำเร็จ: " + ins.error.message, "bad"); return; }
  FQ.tokens[code] = ins.data.token;
  render();
  qToast("สร้าง QR ใหม่แล้ว", "ok");
}

document.addEventListener("DOMContentLoaded", () => {
  $q("fqDept").addEventListener("change", render);
  $q("fqMachines").addEventListener("change", render);
  $q("fqGrid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-new]");
    if (b) newToken(b.dataset.new);
  });
  load().catch((e) => { $q("fqGrid").innerHTML = `<div class="fq-state">โหลดไม่สำเร็จ: ${qEsc(e.message)}</div>`; });
});
