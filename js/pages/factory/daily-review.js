// ======================================================
// daily-review.js — ตรวจรายวัน (หัวหน้างาน) · ระบบบันทึกของเสีย รอบ 2 (ธ.ค. 2569)
//   อ่าน : factory_waste_reports + factory_waste_items (RLS เห็นเฉพาะแผนกที่ดูแล)
//   ทำ   : factory_review_save (แก้ไข) · factory_review_cancel (ยกเลิก) · factory_send_accounting (ส่งบัญชี)
//   ทุกฟังก์ชันอยู่ใน sql/migrations/011_factory_access_review.sql
// ======================================================
"use strict";

const FR = {
  depts: [],          // [{code,name}] แผนกที่ดูแล
  rows: [],           // รายงานของวัน/แผนกที่เลือก
  tab: "pending",
  sel: new Set(),
  master: {},         // dept → { machines, problems }
  shifts: [],
  edit: null,         // รายงานที่กำลังแก้
  editShift: "",
};
const OTHER_FR = "อื่นๆ";
const STATUS = {
  pending: { label: "รอตรวจ", cls: "wait" },
  sent_accounting: { label: "ส่งบัญชีแล้ว", cls: "sent" },
  accounting_checked: { label: "บัญชีตรวจแล้ว", cls: "ok" },
  cancelled: { label: "ยกเลิก", cls: "bad" },
};

const $r = (id) => document.getElementById(id);
const rEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const kg = (n) => (Number(n) || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sbr = () => supabaseClient;

function rToast(msg, kind = "") {
  const t = $r("fxToast");
  t.textContent = msg; t.className = "fx-toast " + kind; t.hidden = false;
  clearTimeout(rToast._t); rToast._t = setTimeout(() => { t.hidden = true; }, kind === "bad" ? 5000 : 2800);
}
const rErr = (e) => (e && (e.hint || e.message)) || "เกิดข้อผิดพลาด";

function todayLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
function timeOf(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "-" : d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false });
}
function toLocalInput(iso) {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

// ---------------- โหลด ----------------
async function frInit() {
  for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
  try {
    const { profile } = await eaGetMyProfile();
    if (profile) $r("frHome").href = getDefaultPage(normalizeRole(profile.role));
    const [dp, sh, my] = await Promise.all([
      sbr().from("factory_departments").select("code, name, sort_order, is_active").order("sort_order"),
      sbr().from("factory_shifts").select("name, sort_order, is_active").order("sort_order"),
      sbr().rpc("factory_my_depts"),
    ]);
    if (dp.error || sh.error || my.error) throw dp.error || sh.error || my.error;
    const mine = my.data || [];
    FR.depts = (dp.data || []).filter((d) => d.is_active && mine.includes(d.code));
    FR.shifts = (sh.data || []).filter((s) => s.is_active).map((s) => s.name);
    if (!FR.depts.length) {
      $r("frSub").textContent = "ยังไม่ได้กำหนดแผนกที่ดูแล";
      $r("frRows").innerHTML = `<tr><td colspan="8" class="fq-state">บัญชีนี้ยังไม่มีแผนกที่ดูแล — ให้ Admin ตั้งในหน้าผู้ใช้งาน</td></tr>`;
      return;
    }
    const qs = new URLSearchParams(location.search);
    const savedDept = localStorage.getItem("frDept");
    $r("frDept").innerHTML = (FR.depts.length > 1 ? `<option value="">ทุกแผนกที่ดูแล</option>` : "") +
      FR.depts.map((d) => `<option value="${rEsc(d.code)}">${rEsc(d.name)}</option>`).join("");
    const want = qs.get("d") || savedDept || "";
    if ([...$r("frDept").options].some((o) => o.value === want)) $r("frDept").value = want;
    $r("frDept").hidden = FR.depts.length < 2;
    $r("frDate").value = qs.get("date") || todayLocal();
    await load();
  } catch (e) {
    console.error("ตรวจรายวัน:", e);
    $r("frRows").innerHTML = `<tr><td colspan="8" class="fq-state">โหลดไม่สำเร็จ: ${rEsc(rErr(e))} <button type="button" class="fx-btn fx-btn-sm" onclick="location.reload()">ลองใหม่</button></td></tr>`;
  }
}

async function load() {
  const date = $r("frDate").value;
  const dept = $r("frDept").value;
  localStorage.setItem("frDept", dept);
  $r("frSub").textContent = dept ? "แผนก" + ((FR.depts.find((d) => d.code === dept) || {}).name || dept) : "ทุกแผนกที่ดูแล";
  let q = sbr().from("factory_waste_reports")
    .select("*, factory_waste_items(item_no, problem_type, waste_kg, detail)")
    .eq("report_date", date)
    .order("incident_at", { ascending: false });
  if (dept) q = q.eq("department_code", dept);
  else q = q.in("department_code", FR.depts.map((d) => d.code));
  const { data, error } = await q;
  if (error) throw error;
  FR.rows = (data || []).map((r) => ({ ...r, items: (r.factory_waste_items || []).sort((a, b) => a.item_no - b.item_no) }));
  FR.sel = new Set([...FR.sel].filter((id) => FR.rows.some((r) => r.id === id && r.status === "pending")));
  render();
}

// ---------------- แสดงผล ----------------
function render() {
  const count = (s) => FR.rows.filter((r) => r.status === s).length;
  $r("frTabs").innerHTML = Object.entries(STATUS).map(([k, v]) =>
    `<button type="button" class="fx-chip fr-tab${FR.tab === k ? " on" : ""}" role="tab" aria-selected="${FR.tab === k}" data-tab="${k}">${v.label} ${count(k)}</button>`).join("");

  const live = FR.rows.filter((r) => r.status !== "cancelled");
  $r("kPending").textContent = count("pending");
  $r("kTotal").textContent = kg(live.reduce((s, r) => s + Number(r.total_waste_kg || 0), 0));
  const byMachine = {};
  live.forEach((r) => {
    const k = r.department_code + "|" + r.machine_no;
    byMachine[k] = byMachine[k] || { m: r.machine_no, kg: 0, prob: {} };
    byMachine[k].kg += Number(r.total_waste_kg || 0);
    r.items.forEach((it) => { byMachine[k].prob[it.problem_type] = (byMachine[k].prob[it.problem_type] || 0) + Number(it.waste_kg || 0); });
  });
  const top = Object.values(byMachine).sort((a, b) => b.kg - a.kg)[0];
  $r("kTop").textContent = top ? top.m : "-";
  $r("kTopSub").textContent = top ? `${kg(top.kg)} kg · ${Object.entries(top.prob).sort((a, b) => b[1] - a[1])[0][0]}` : "";

  const pendingTab = FR.tab === "pending";
  $r("frListTitle").textContent = { pending: "รายการรอตรวจสอบ", sent_accounting: "ส่งบัญชีแล้ว", accounting_checked: "บัญชีตรวจแล้ว", cancelled: "ยกเลิกแล้ว" }[FR.tab];
  $r("frListHint").textContent = pendingTab ? "แก้ไขหรือยกเลิกได้ก่อนส่งบัญชี" : "ดูย้อนหลังได้อย่างเดียว";
  $r("frSend").hidden = !pendingTab;
  $r("frCancelSel").hidden = !pendingTab;
  $r("frAll").closest("th").style.visibility = pendingTab ? "" : "hidden";

  const list = FR.rows.filter((r) => r.status === FR.tab);
  const deptName = (c) => (FR.depts.find((d) => d.code === c) || {}).name || c;
  const multi = !$r("frDept").value && FR.depts.length > 1;
  $r("frRows").innerHTML = list.length ? list.map((r) => {
    const st = STATUS[r.status] || STATUS.pending;
    const probs = r.items.map((it) => it.problem_type === OTHER_FR && it.detail ? `อื่นๆ: ${it.detail}` : it.problem_type);
    const probText = probs.slice(0, 2).join(", ") + (probs.length > 2 ? ` +${probs.length - 2}` : "");
    const extra = r.status === "cancelled" && r.cancel_reason ? `<small class="fr-sub">เหตุผล: ${rEsc(r.cancel_reason)}</small>`
      : r.status === "pending" && r.returned_reason ? `<small class="fr-back">บัญชีตีกลับ${r.returned_name ? " (" + rEsc(r.returned_name) + ")" : ""}: ${rEsc(r.returned_reason)}</small>`
      : r.edited_name ? `<small class="fr-sub">แก้โดย ${rEsc(r.edited_name)}</small>`
      : r.note ? `<small class="fr-sub">${rEsc(r.note)}</small>` : "";
    return `<tr data-id="${rEsc(r.id)}">
      <td class="fr-ck">${r.status === "pending" ? `<input type="checkbox" class="fr-pick" ${FR.sel.has(r.id) ? "checked" : ""} aria-label="เลือก" />` : ""}</td>
      <td>${timeOf(r.incident_at)} · ${rEsc(String(r.work_shift).replace(/^กะ/, ""))}</td>
      <td>${multi ? `<small class="fr-sub">${rEsc(deptName(r.department_code))}</small>` : ""}${rEsc(r.machine_no)}</td>
      <td>${rEsc(r.reporter_name)}${r.source === "qr" ? ` <small class="fr-sub">QR</small>` : ""}</td>
      <td title="${rEsc(probs.join(", "))}">${rEsc(probText)}${extra}</td>
      <td class="num">${kg(r.total_waste_kg)}</td>
      <td><span class="pill ${st.cls}">${st.label}</span></td>
      <td class="fr-act">${r.status === "pending" ? `<button type="button" class="fr-link" data-edit>แก้ไข</button>` : `<button type="button" class="fr-link" data-view>ดู</button>`}</td>
    </tr>`;
  }).join("") : `<tr><td colspan="8" class="fq-state">${pendingTab ? "ไม่มีรายการรอตรวจของวันนี้" : "ไม่มีรายการ"}</td></tr>`;
  syncSel();
}

function syncSel() {
  const pend = FR.rows.filter((r) => r.status === "pending");
  $r("frSend").textContent = `ส่งบัญชีที่เลือก (${FR.sel.size})`;
  $r("frSend").disabled = !FR.sel.size;
  $r("frCancelSel").disabled = !FR.sel.size;
  $r("frAll").checked = pend.length > 0 && FR.sel.size === pend.length;
  $r("frAll").indeterminate = FR.sel.size > 0 && FR.sel.size < pend.length;
}

// ---------------- ส่งบัญชี / ยกเลิก ----------------
async function sendSelected() {
  const ids = [...FR.sel];
  if (!ids.length) return;
  const sum = FR.rows.filter((r) => FR.sel.has(r.id)).reduce((s, r) => s + Number(r.total_waste_kg || 0), 0);
  if (!(await eaConfirm(`ส่งบัญชี ${ids.length} รายการ (${kg(sum)} kg)?\nส่งแล้วแก้ไขไม่ได้`, { okText: "ส่งบัญชี" }))) return;
  $r("frSend").disabled = true;
  const { data, error } = await sbr().rpc("factory_send_accounting", { p_ids: ids });
  if (error) { rToast("ส่งไม่สำเร็จ: " + rErr(error), "bad"); syncSel(); return; }
  FR.sel.clear();
  rToast(`ส่งบัญชีแล้ว ${data} รายการ`, "ok");
  await load();
}

async function cancelSelected() {
  const ids = [...FR.sel];
  if (!ids.length) return;
  const reason = await eaPrompt(`ยกเลิก ${ids.length} รายการ — เหตุผล (เช่น บันทึกซ้ำ / กรอกผิดเครื่อง)`);
  if (reason === null) return;
  if (!reason.trim()) { rToast("กรุณาใส่เหตุผลที่ยกเลิก", "bad"); return; }
  const { data, error } = await sbr().rpc("factory_review_cancel", { p_ids: ids, p_reason: reason.trim() });
  if (error) { rToast("ยกเลิกไม่สำเร็จ: " + rErr(error), "bad"); return; }
  FR.sel.clear();
  rToast(`ยกเลิกแล้ว ${data} รายการ`, "ok");
  await load();
}

// ---------------- แก้ไข ----------------
async function masterOf(dept) {
  if (FR.master[dept]) return FR.master[dept];
  const [m, p] = await Promise.all([
    sbr().from("factory_machines").select("machine_no, sort_order, is_active").eq("department_code", dept).order("sort_order").order("machine_no"),
    sbr().from("factory_problems").select("problem_type, sort_order, is_active").eq("department_code", dept).order("sort_order").order("problem_type"),
  ]);
  if (m.error || p.error) throw m.error || p.error;
  FR.master[dept] = {
    machines: (m.data || []).filter((x) => x.is_active).map((x) => x.machine_no),
    problems: (p.data || []).filter((x) => x.is_active).map((x) => x.problem_type),
  };
  return FR.master[dept];
}

async function openEdit(id, readOnly) {
  const r = FR.rows.find((x) => x.id === id);
  if (!r) return;
  let ms;
  try { ms = await masterOf(r.department_code); } catch (e) { rToast("โหลดข้อมูลแผนกไม่สำเร็จ: " + rErr(e), "bad"); return; }
  FR.edit = { ...r, readOnly };
  FR.editShift = r.work_shift;
  $r("frEditTitle").textContent = readOnly ? "รายละเอียดรายการ" : "แก้ไขรายการ";
  const st = STATUS[r.status] || {};
  $r("frEditWho").textContent = [`บันทึกโดย ${r.reporter_name}`, r.status !== "pending" && r.supervisor_name ? `ส่งบัญชีโดย ${r.supervisor_name}` : "", readOnly ? st.label : ""].filter(Boolean).join(" · ");
  $r("feTime").value = toLocalInput(r.incident_at);
  const machines = ms.machines.includes(r.machine_no) ? ms.machines : [r.machine_no, ...ms.machines];
  $r("feMachine").innerHTML = machines.map((m) => `<option value="${rEsc(m)}"${m === r.machine_no ? " selected" : ""}>${rEsc(m)}</option>`).join("");
  $r("feShifts").innerHTML = FR.shifts.map((s) => `<button type="button" class="fx-chip${s === r.work_shift ? " on" : ""}" data-shift="${rEsc(s)}">${rEsc(s.replace(/^กะ/, ""))}</button>`).join("");
  $r("feItems").innerHTML = "";
  r.items.forEach((it) => addEditItem(it, ms.problems));
  if (!r.items.length) addEditItem(null, ms.problems);
  $r("feNote").value = r.note || "";
  ["feTime", "feMachine", "feNote"].forEach((k) => { $r(k).disabled = readOnly; });
  $r("feAdd").hidden = readOnly;
  $r("feSave").hidden = readOnly;
  $r("frEdit").querySelectorAll("#feItems select, #feItems input, #feItems button, #feShifts button").forEach((el) => { el.disabled = readOnly; });
  feTotal();
  $r("frEdit").hidden = false;
}

function addEditItem(it, problems) {
  problems = problems || (FR.master[FR.edit.department_code] || {}).problems || [];
  const list = it && it.problem_type && !problems.includes(it.problem_type) ? [it.problem_type, ...problems] : problems;
  const row = document.createElement("div");
  row.className = "fx-item";
  row.innerHTML = `
    <span class="fx-no"></span>
    <select class="fx-prob" aria-label="อาการเสีย"><option value="">— เลือกอาการ —</option>
      ${list.map((p) => `<option value="${rEsc(p)}"${it && it.problem_type === p ? " selected" : ""}>${rEsc(p)}</option>`).join("")}</select>
    <input class="fx-kg" type="text" inputmode="decimal" placeholder="kg" value="${it ? rEsc(it.waste_kg) : ""}" aria-label="น้ำหนัก (kg)" />
    <button type="button" class="fx-del" aria-label="ลบรายการ"><span class="material-symbols-outlined">close</span></button>
    <input class="fx-detail" type="text" maxlength="300" placeholder='รายละเอียดอาการ "อื่นๆ" *' value="${it ? rEsc(it.detail || "") : ""}" ${it && it.problem_type === OTHER_FR ? "" : "hidden"} />`;
  $r("feItems").appendChild(row);
  [...$r("feItems").children].forEach((x, i) => { x.querySelector(".fx-no").textContent = i + 1; });
}

function feTotal() {
  const s = [...document.querySelectorAll("#feItems .fx-kg")].reduce((a, el) => a + (Number(String(el.value).replace(/,/g, "")) || 0), 0);
  $r("feTotal").textContent = kg(s);
}

async function saveEdit() {
  const r = FR.edit;
  if (!r || r.readOnly) return;
  document.querySelectorAll("#frEdit .fx-bad").forEach((el) => el.classList.remove("fx-bad"));
  let bad = null;
  const fail = (el) => { el.classList.add("fx-bad"); bad = bad || el; };
  const at = new Date($r("feTime").value);
  if (isNaN(at)) fail($r("feTime"));
  if (!FR.editShift) fail($r("feShifts"));
  const items = [];
  [...$r("feItems").children].forEach((row) => {
    const p = row.querySelector(".fx-prob"), k = row.querySelector(".fx-kg"), d = row.querySelector(".fx-detail");
    if (!p.value && !k.value.trim()) return;
    const w = Math.round(Number(String(k.value).replace(/,/g, "")) * 100) / 100;
    if (!p.value) fail(p);
    if (!(w > 0) || w > 10000) fail(k);
    if (p.value === OTHER_FR && !d.value.trim()) fail(d);
    items.push({ problem_type: p.value, waste_kg: w, detail: p.value === OTHER_FR ? d.value.trim() : "" });
  });
  if (!items.length) fail($r("feItems").querySelector(".fx-prob") || $r("feAdd"));
  if (bad) { rToast("กรุณากรอกช่องที่มีกรอบแดงให้ครบ", "bad"); if (bad.focus) bad.focus(); return; }
  $r("feSave").disabled = true;
  const { error } = await sbr().rpc("factory_review_save", {
    p_id: r.id,
    p_report: { incident_at: at.toISOString(), work_shift: FR.editShift, machine_no: $r("feMachine").value, note: $r("feNote").value.trim(), items },
  });
  $r("feSave").disabled = false;
  if (error) { rToast("บันทึกไม่สำเร็จ: " + rErr(error), "bad"); return; }
  $r("frEdit").hidden = true;
  rToast("บันทึกการแก้ไขแล้ว", "ok");
  // วันที่เปลี่ยน → รายการอาจย้ายไปวันอื่น
  await load();
}

// ---------------- ผูกปุ่ม ----------------
document.addEventListener("DOMContentLoaded", () => {
  $r("frDate").addEventListener("change", () => { FR.sel.clear(); load().catch((e) => rToast(rErr(e), "bad")); });
  $r("frDept").addEventListener("change", () => { FR.sel.clear(); load().catch((e) => rToast(rErr(e), "bad")); });
  $r("frTabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    FR.tab = b.dataset.tab;
    render();
  });
  $r("frRows").addEventListener("change", (e) => {
    if (!e.target.matches(".fr-pick")) return;
    const id = e.target.closest("tr").dataset.id;
    if (e.target.checked) FR.sel.add(id); else FR.sel.delete(id);
    syncSel();
  });
  $r("frRows").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-id]");
    if (!tr) return;
    if (e.target.closest("[data-edit]")) openEdit(tr.dataset.id, false);
    else if (e.target.closest("[data-view]")) openEdit(tr.dataset.id, true);
  });
  $r("frAll").addEventListener("change", () => {
    const pend = FR.rows.filter((r) => r.status === "pending");
    FR.sel = new Set($r("frAll").checked ? pend.map((r) => r.id) : []);
    render();
  });
  $r("frSend").addEventListener("click", sendSelected);
  $r("frCancelSel").addEventListener("click", cancelSelected);

  $r("feAdd").addEventListener("click", () => addEditItem(null));
  $r("feClose").addEventListener("click", () => { $r("frEdit").hidden = true; });
  $r("feSave").addEventListener("click", saveEdit);
  $r("feShifts").addEventListener("click", (e) => {
    const b = e.target.closest("[data-shift]");
    if (!b || b.disabled) return;
    FR.editShift = b.dataset.shift;
    $r("feShifts").querySelectorAll(".fx-chip").forEach((x) => x.classList.toggle("on", x === b));
    $r("feShifts").classList.remove("fx-bad");
  });
  $r("feItems").addEventListener("click", (e) => {
    const del = e.target.closest(".fx-del");
    if (!del) return;
    del.closest(".fx-item").remove();
    [...$r("feItems").children].forEach((x, i) => { x.querySelector(".fx-no").textContent = i + 1; });
    feTotal();
  });
  $r("feItems").addEventListener("change", (e) => {
    const sel = e.target.closest(".fx-prob");
    if (!sel) return;
    const d = sel.closest(".fx-item").querySelector(".fx-detail");
    d.hidden = sel.value !== OTHER_FR;
    sel.classList.remove("fx-bad");
  });
  $r("feItems").addEventListener("input", (e) => { e.target.classList.remove("fx-bad"); feTotal(); });

  frInit();
});
