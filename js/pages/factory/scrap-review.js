// ======================================================
// scrap-review.js — ตรวจรับของเสีย (ฝ่ายบัญชี) · 21 ธ.ค. 69
//   1 แถว = 1 เครื่อง-วัน (รวมทุกรายงานที่หัวหน้าส่งบัญชีของเครื่องนั้นในวันนั้น)
//   บัญชีกรอก "ผลิตดี (kg)" (ไม่รวมของเสีย) → factory_acc_check → รายงานทั้งหมดของเครื่อง-วันนั้นเป็น "บัญชีตรวจแล้ว"
//   ตีกลับ → factory_acc_return (กลับไปรอตรวจที่หัวหน้า พร้อมเหตุผล)
//   % ของเสีย = ของเสีย ÷ (ผลิตดี + ของเสีย) × 100 · ทั้งเดือน = รวมยอดก่อนแล้วค่อยหาร (สูตรเดียวกับ EA Factory)
//   ฟังก์ชันอยู่ใน sql/migrations/012_accounting_home_scrap.sql
// ======================================================
"use strict";

const SR = { depts: [], deptMap: {}, tab: "wait", pending: [], month: [], prod: [], groups: [], dirty: new Map() };
const $s = (id) => document.getElementById(id);
const sEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sKg = (n) => (Number(n) || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sNum = (v) => { const n = Number(String(v ?? "").replace(/,/g, "").trim()); return Number.isFinite(n) ? n : NaN; };
const sPct = (w, g) => (g > 0 ? (w / (g + w)) * 100 : null);
const sErr = (e) => (e && (e.hint || e.message)) || "เกิดข้อผิดพลาด";
const gKey = (d, dept, m) => `${d}|${dept}|${m}`;

function sToast(msg, kind = "") {
  const t = $s("fxToast");
  t.textContent = msg; t.className = "fx-toast " + kind; t.hidden = false;
  clearTimeout(sToast._t); sToast._t = setTimeout(() => { t.hidden = true; }, kind === "bad" ? 5000 : 2800);
}
function monthNow() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function monthRange(ym) {
  const [y, m] = ym.split("-").map(Number);
  return [`${ym}-01`, `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`];
}
const dayLabel = (d) => new Date(d + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short" });
const shortShift = (s) => String(s || "").replace(/^กะ/, "");
const deptName = (c) => (SR.deptMap[c] || {}).name || c;
const deptMax = (c) => Number((SR.deptMap[c] || {}).max_waste_percent) || 2;
const deptWarn = (c) => Number((SR.deptMap[c] || {}).warning_percent) || 1.5;

// ---------------- โหลด ----------------
async function srInit() {
  for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
  try {
    const [dp, my] = await Promise.all([
      supabaseClient.from("factory_departments").select("code, name, sort_order, is_active, max_waste_percent, warning_percent").order("sort_order"),
      supabaseClient.rpc("factory_my_depts"),
    ]);
    if (dp.error || my.error) throw dp.error || my.error;
    const mine = my.data || [];
    SR.deptMap = Object.fromEntries((dp.data || []).map((d) => [d.code, d]));
    SR.depts = (dp.data || []).filter((d) => mine.includes(d.code));
    if (!SR.depts.length) {
      $s("srRows").innerHTML = `<tr><td colspan="8" class="fq-state">บัญชีนี้ยังไม่มีแผนกที่ดูแล — ให้ Admin ตั้งในหน้าผู้ใช้งาน</td></tr>`;
      return;
    }
    $s("srDept").innerHTML = (SR.depts.length > 1 ? `<option value="">ทุกแผนก</option>` : "") +
      SR.depts.map((d) => `<option value="${sEsc(d.code)}">${sEsc(d.name)}</option>`).join("");
    const qs = new URLSearchParams(location.search);
    const want = qs.get("d") || localStorage.getItem("srDept") || "";
    if ([...$s("srDept").options].some((o) => o.value === want)) $s("srDept").value = want;
    $s("srDept").hidden = SR.depts.length < 2;
    $s("srMonth").value = qs.get("m") || monthNow();
    await srLoad();
  } catch (e) {
    console.error("ตรวจรับของเสีย:", e);
    $s("srRows").innerHTML = `<tr><td colspan="8" class="fq-state">โหลดไม่สำเร็จ: ${sEsc(sErr(e))} <button type="button" class="fx-btn fx-btn-sm" onclick="location.reload()">ลองใหม่</button></td></tr>`;
  }
}

async function srLoad() {
  const dept = $s("srDept").value;
  localStorage.setItem("srDept", dept);
  const ym = $s("srMonth").value || monthNow();
  const [from, to] = monthRange(ym);
  const codes = dept ? [dept] : SR.depts.map((d) => d.code);
  const sel = "id, report_date, work_shift, department_code, machine_no, status, total_waste_kg, supervisor_name, sent_at, factory_waste_items(problem_type)";
  const [pend, mon, prod] = await Promise.all([
    supabaseClient.from("factory_waste_reports").select(sel).eq("status", "sent_accounting").in("department_code", codes).order("report_date").limit(3000),
    supabaseClient.from("factory_waste_reports").select(sel).in("status", ["sent_accounting", "accounting_checked"]).in("department_code", codes)
      .gte("report_date", from).lte("report_date", to).order("report_date").limit(5000),
    supabaseClient.from("factory_production").select("work_date, department_code, machine_no, production_kg, entered_name").in("department_code", codes)
      .gte("work_date", from).lte("work_date", to).limit(5000),
  ]);
  if (pend.error || mon.error || prod.error) throw pend.error || mon.error || prod.error;
  SR.pending = pend.data || [];
  SR.month = mon.data || [];
  SR.prod = prod.data || [];
  SR.dirty.clear();
  srRender();
  if (window.accRailBadge) accRailBadge("scrap", SR.pending.length);
}

// รวมรายงานเป็นแถว เครื่อง-วัน
function groupRows(reports) {
  const m = new Map();
  reports.forEach((r) => {
    const k = gKey(r.report_date, r.department_code, r.machine_no);
    const g = m.get(k) || { key: k, date: r.report_date, dept: r.department_code, machine: r.machine_no, ids: [], waste: 0, shifts: new Set(), problems: new Set(), status: new Set(), who: new Set() };
    g.ids.push(r.id); g.waste += Number(r.total_waste_kg || 0);
    if (r.work_shift) g.shifts.add(shortShift(r.work_shift));
    (r.factory_waste_items || []).forEach((it) => it.problem_type && g.problems.add(it.problem_type));
    g.status.add(r.status); if (r.supervisor_name) g.who.add(r.supervisor_name);
    m.set(k, g);
  });
  return [...m.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.dept.localeCompare(b.dept) || a.machine.localeCompare(b.machine, "th", { numeric: true })));
}

function prodOf(g) {
  const p = SR.prod.find((x) => x.work_date === g.date && x.department_code === g.dept && x.machine_no === g.machine);
  return p ? Number(p.production_kg) : null;
}
// % ทั้งเดือนของเครื่อง (เฉพาะที่ตรวจแล้ว + ค่าที่กำลังกรอก)
function machineMonthPct(dept, machine) {
  let w = 0, g = 0;
  const checked = groupRows(SR.month.filter((r) => r.department_code === dept && r.machine_no === machine));
  checked.forEach((x) => {
    const typed = SR.dirty.get(x.key);
    const prod = typed != null ? typed : x.status.has("accounting_checked") ? prodOf(x) : null;
    if (prod > 0) { w += x.waste; g += prod; }
  });
  return sPct(w, g);
}

function pctCell(p, dept) {
  if (p == null) return "–";
  const cls = p > deptMax(dept) ? "bad" : p >= deptWarn(dept) ? "wait" : "";
  return cls ? `<span class="pill ${cls}">${p.toFixed(2)}%</span>` : `${p.toFixed(2)}%`;
}

function srRender() {
  const pendGroups = groupRows(SR.pending);
  const doneGroups = groupRows(SR.month.filter((r) => r.status === "accounting_checked"));
  $s("srTabs").innerHTML = [["wait", `รอตรวจ ${SR.pending.length}`], ["done", `ตรวจแล้ว (เดือนนี้) ${doneGroups.length}`]]
    .map(([k, l]) => `<button type="button" class="fx-chip fr-tab${SR.tab === k ? " on" : ""}" role="tab" aria-selected="${SR.tab === k}" data-tab="${k}">${l}</button>`).join("");
  SR.groups = SR.tab === "wait" ? pendGroups : doneGroups;
  $s("srListTitle").textContent = SR.tab === "wait" ? "รอตรวจ · กรอกยอดผลิตดี (ไม่รวมของเสีย)" : "ตรวจแล้ว · แก้ยอดผลิตได้";

  // KPI ทั้งเดือน (ตรวจแล้ว)
  let W = 0, G = 0;
  doneGroups.forEach((g) => { const p = prodOf(g); if (p > 0) { W += g.waste; G += p; } });
  $s("kWait").textContent = SR.pending.length;
  $s("kWaste").textContent = sKg(W);
  $s("kGood").textContent = sKg(G);
  const P = sPct(W, G);
  const dsel = $s("srDept").value;
  const lim = dsel ? deptMax(dsel) : 2;
  $s("kPct").innerHTML = P == null ? "–" : `${P.toFixed(2)}<small>%</small>`;
  $s("kPctSub").innerHTML = P == null ? "ยังไม่มียอดผลิตดี" : P > lim ? `<span class="pill bad">เกินเกณฑ์ ${lim.toFixed(2)}%</span>` : `<span class="pill ok">ผ่านเกณฑ์ ${lim.toFixed(2)}%</span>`;

  if (!SR.groups.length) {
    $s("srRows").innerHTML = `<tr><td colspan="8" class="fq-state">${SR.tab === "wait" ? "ไม่มีรายการรอตรวจ" : "ยังไม่มีรายการที่ตรวจแล้วในเดือนนี้"}</td></tr>`;
  } else {
    $s("srRows").innerHTML = SR.groups.map((g) => {
      const saved = prodOf(g);
      const typed = SR.dirty.get(g.key);
      const val = typed != null ? typed : SR.tab === "done" ? saved : null;
      const pDay = val > 0 ? sPct(g.waste, val) : null;
      return `<tr data-key="${sEsc(g.key)}">
        <td>${sEsc(dayLabel(g.date))}${g.shifts.size ? " · " + sEsc([...g.shifts].join(", ")) : ""}<small class="fr-sub">${g.ids.length} รายงาน${g.who.size ? " · " + sEsc([...g.who].join(", ")) : ""}</small></td>
        <td><small class="fr-sub">${sEsc(deptName(g.dept))}</small>${sEsc(g.machine)}</td>
        <td>${sEsc([...g.problems].join(", ") || "-")}</td>
        <td class="num">${sKg(g.waste)}</td>
        <td class="num"><input class="sr-in" type="text" inputmode="decimal" placeholder="${saved && SR.tab === "wait" ? sEsc(saved) : "ใส่ยอด"}" value="${val != null ? sEsc(val) : ""}" aria-label="ผลิตดี (kg) ${sEsc(g.machine)}" /></td>
        <td class="num sr-pday">${pctCell(pDay, g.dept)}</td>
        <td class="num sr-pmon">${pctCell(machineMonthPct(g.dept, g.machine), g.dept)}</td>
        <td class="fr-act">${SR.tab === "wait" ? `<button type="button" class="fr-link" data-return>ตีกลับ</button>` : ""}</td>
      </tr>`;
    }).join("");
  }
  srCount();
}

function srCount() {
  const n = [...SR.dirty.values()].filter((v) => v > 0).length;
  $s("srSave").textContent = `บันทึกและตรวจแล้ว (${n})`;
  $s("srSave").disabled = !n;
}

function srInput(inp) {
  const tr = inp.closest("tr");
  const g = SR.groups.find((x) => x.key === tr.dataset.key);
  const raw = inp.value.trim();
  const v = sNum(raw);
  const saved = prodOf(g);
  inp.classList.toggle("bad", raw !== "" && !(v > 0));
  if (raw === "" || !(v > 0) || (SR.tab === "done" && v === saved)) SR.dirty.delete(g.key);
  else SR.dirty.set(g.key, Math.round(v * 100) / 100);
  tr.querySelector(".sr-pday").innerHTML = pctCell(v > 0 ? sPct(g.waste, v) : null, g.dept);
  // อัปเดต % ทั้งเดือนของเครื่องเดียวกัน
  document.querySelectorAll("#srRows tr").forEach((row) => {
    const x = SR.groups.find((y) => y.key === row.dataset.key);
    if (x && x.dept === g.dept && x.machine === g.machine) row.querySelector(".sr-pmon").innerHTML = pctCell(machineMonthPct(x.dept, x.machine), x.dept);
  });
  srCount();
}

async function srSave() {
  const rows = [...SR.dirty.entries()].filter(([, v]) => v > 0).map(([k, v]) => {
    const [date, dept, machine] = k.split("|");
    return { date, dept, machine, production_kg: v };
  });
  if (!rows.length) return;
  const btn = $s("srSave");
  btn.disabled = true; btn.textContent = "กำลังบันทึก…";
  try {
    const { data, error } = await supabaseClient.rpc("factory_acc_check", { p_rows: rows });
    if (error) throw error;
    sToast(`ตรวจรับแล้ว ${data.machines} เครื่อง (${data.reports} รายงาน)`, "ok");
    await srLoad();
  } catch (e) {
    console.error(e);
    sToast("บันทึกไม่สำเร็จ: " + sErr(e), "bad");
    srCount();
  }
}

async function srReturn(tr) {
  const g = SR.groups.find((x) => x.key === tr.dataset.key);
  const reason = await eaPrompt(`ตีกลับ ${g.machine} (${dayLabel(g.date)}) ${g.ids.length} รายงาน ให้หัวหน้าแก้ — เหตุผล:`);
  if (reason == null) return;
  if (!reason.trim()) { sToast("กรุณาใส่เหตุผลที่ตีกลับ", "bad"); return; }
  try {
    const { data, error } = await supabaseClient.rpc("factory_acc_return", { p_ids: g.ids, p_reason: reason.trim() });
    if (error) throw error;
    sToast(`ตีกลับแล้ว ${data} รายงาน`, "ok");
    await srLoad();
  } catch (e) {
    console.error(e);
    sToast("ตีกลับไม่สำเร็จ: " + sErr(e), "bad");
  }
}

function srExcel() {
  if (typeof XLSX === "undefined") { sToast("โหลดตัวส่งออก Excel ไม่สำเร็จ ลองรีเฟรชหน้า", "bad"); return; }
  const ym = $s("srMonth").value || monthNow();
  const rows = groupRows(SR.month).map((g) => {
    const p = g.status.has("accounting_checked") ? prodOf(g) : null;
    const pct = p > 0 ? sPct(g.waste, p) : null;
    return {
      "วันที่": g.date, "กะ": [...g.shifts].join(", "), "แผนก": deptName(g.dept), "เครื่อง": g.machine,
      "ปัญหา": [...g.problems].join(", "), "ของเสีย (kg)": Math.round(g.waste * 100) / 100,
      "ผลิตดี (kg)": p ?? "", "% ของเสีย": pct == null ? "" : Math.round(pct * 100) / 100,
      "สถานะ": g.status.has("sent_accounting") ? "รอตรวจ" : "ตรวจแล้ว", "จำนวนรายงาน": g.ids.length,
    };
  });
  if (!rows.length) { sToast("ไม่มีข้อมูลในเดือนนี้"); return; }
  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [{ wch: 11 }, { wch: 10 }, { wch: 18 }, { wch: 10 }, { wch: 30 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "ของเสีย " + ym);
  XLSX.writeFile(wb, `scrap-${ym}${$s("srDept").value ? "-" + $s("srDept").value : ""}.xlsx`);
}

document.addEventListener("DOMContentLoaded", () => {
  srInit();
  $s("srMonth").addEventListener("change", () => srLoad().catch((e) => sToast("โหลดไม่สำเร็จ: " + sErr(e), "bad")));
  $s("srDept").addEventListener("change", () => srLoad().catch((e) => sToast("โหลดไม่สำเร็จ: " + sErr(e), "bad")));
  $s("srTabs").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b || b.dataset.tab === SR.tab) return;
    if (SR.dirty.size && !(await eaConfirm("มียอดที่กรอกแต่ยังไม่บันทึก ต้องการทิ้งหรือไม่?", { type: "danger", okText: "ทิ้ง" }))) return;
    SR.tab = b.dataset.tab; SR.dirty.clear(); srRender();
  });
  $s("srRows").addEventListener("input", (e) => { if (e.target.classList.contains("sr-in")) srInput(e.target); });
  $s("srRows").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.classList.contains("sr-in")) return;
    e.preventDefault();
    const all = [...document.querySelectorAll("#srRows .sr-in")];
    const next = all[all.indexOf(e.target) + 1];
    if (next) next.focus(); else $s("srSave").focus();
  });
  $s("srRows").addEventListener("click", (e) => { if (e.target.closest("[data-return]")) srReturn(e.target.closest("tr")); });
  $s("srSave").addEventListener("click", srSave);
  $s("srExcel").addEventListener("click", srExcel);
});
// ดึงจอลงเพื่อรีเฟรช: มีข้อมูลที่ยังไม่ได้บันทึก → ถามก่อน (js/core/pull-refresh.js)
window.eaUnsaved = () => SR.dirty.size > 0;
window.addEventListener("beforeunload", (e) => { if (SR.dirty.size) { e.preventDefault(); e.returnValue = ""; } });
