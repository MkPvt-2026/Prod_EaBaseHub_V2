// ======================================================
// waste-entry.js — หน้าบันทึกของเสีย (โรงงาน) · ย้ายจาก EA Factory (form-department) ธ.ค. 2569
//
// เปิดได้ 2 แบบ
//   1) QR แผนก : ?t=<รหัส QR>[&m=<เครื่อง>] → ไม่ต้องล็อกอิน · พิมพ์ชื่อผู้บันทึกครั้งแรก (จำไว้ในเครื่อง)
//   2) ล็อกอิน : พนักงานโรงงาน / หัวหน้างานโรงงาน / Admin → เลือกแผนกที่ดูแลได้ · ชื่อผู้บันทึก = ชื่อบัญชี
// ข้อมูลทั้งหมดผ่านฟังก์ชันใน Supabase (sql/migrations/010_factory_waste.sql)
//   factory_entry_context(p_token, p_dept) · factory_submit_waste(p_token, p_report)
// ไม่มีเน็ต → เก็บไว้ในคิวของเครื่อง (localStorage) แล้วส่งให้เองเมื่อกลับมาออนไลน์ (client_id กันส่งซ้ำ)
// ======================================================
"use strict";

const FX = {
  token: null,       // รหัส QR ที่ใช้ (โหมด QR)
  mode: null,        // "qr" | "login"
  ctx: null,         // ผลจาก factory_entry_context
  role: null,
  profile: null,     // โปรไฟล์ของคนที่ล็อกอิน (ใช้ตรวจสิทธิ์รายคนของเมนู)
  shift: "",
};
const LS = {
  token: "fxToken", reporter: "fxReporter", shift: "fxShift", queue: "fxQueue",
  machine: (d) => "fxMachine:" + d, ctx: (k) => "fxCtx:" + k,
};
const OTHER = "อื่นๆ";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lsGet = (k, d = null) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* เต็ม / โหมดส่วนตัว */ } };
const lsJson = (k, d) => { try { return JSON.parse(lsGet(k)) ?? d; } catch (e) { return d; } };
const fmtKg = (n) => (Number(n) || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

function sb() {
  if (typeof supabaseClient === "undefined") throw new Error("ระบบยังไม่พร้อม");
  return supabaseClient;
}

// ข้อผิดพลาดจากเน็ต (ส่งไม่ถึงเซิร์ฟเวอร์) → เข้าคิว · ข้อผิดพลาดจากฟังก์ชัน (P0001) → แจ้งผู้ใช้
function isNetError(err) {
  if (!navigator.onLine) return true;
  if (!err) return false;
  if (err.code && err.code !== "") return false;
  return /fetch|network|load failed|timeout/i.test(String(err.message || err));
}
function errText(err) {
  if (!err) return "เกิดข้อผิดพลาด";
  return err.hint || ({
    QR_INVALID: "QR นี้ใช้ไม่ได้แล้ว", NO_ACCESS: "บัญชีนี้ไม่มีสิทธิ์บันทึกของเสีย", NO_DEPT: "ยังไม่ได้กำหนดแผนกให้บัญชีนี้",
  })[err.message] || err.message || "เกิดข้อผิดพลาด";
}

let toastTimer = null;
function toast(msg, kind = "") {
  const t = $("fxToast");
  t.textContent = msg;
  t.className = "fx-toast " + kind;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, kind === "bad" ? 5000 : 2800);
}

// ---------------- โหลดข้อมูลแผนก ----------------
async function fetchContext(token, dept) {
  const key = LS.ctx((token || "login") + ":" + (dept || ""));
  try {
    const { data, error } = await sb().rpc("factory_entry_context", { p_token: token || null, p_dept: dept || null });
    if (error) throw error;
    lsSet(key, JSON.stringify(data));
    lsSet(LS.ctx((token || "login") + ":" + data.dept), JSON.stringify(data));
    return data;
  } catch (e) {
    if (isNetError(e)) {
      const cached = lsJson(key, null);
      if (cached) return cached;
    }
    throw e;
  }
}

async function getSessionRole() {
  try {
    const { data: { session } } = await sb().auth.getSession();
    if (!session) return null;
    if (typeof eaGetMyProfile === "function") {
      const r = await eaGetMyProfile();
      FX.profile = (r && r.profile) || null;
    } else {
      const { data } = await sb().from("profiles").select("*").eq("id", session.user.id).single();
      FX.profile = data || null;
    }
    return FX.profile ? FX.profile.role : null;
  } catch (e) { return null; }
}

function showGate(title, text) {
  $("fxForm").hidden = true;
  $("fxGate").hidden = false;
  $("fxSub").textContent = "ยังไม่ได้เลือกแผนก";
  if (title) $("fxGateTitle").textContent = title;
  if (text) $("fxGateText").textContent = text;
}

async function init() {
  for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
  const qs = new URLSearchParams(location.search);
  const urlToken = (qs.get("t") || "").trim();
  const urlMachine = (qs.get("m") || "").trim();
  const urlDept = (qs.get("d") || "").trim();
  if (urlToken) lsSet(LS.token, urlToken);

  const rawRole = await getSessionRole();
  FX.role = typeof normalizeRole === "function" ? normalizeRole(rawRole) : rawRole;
  setupRail();

  // ลำดับ: QR ในลิงก์ → บัญชีที่ล็อกอิน → QR ที่เคยสแกนในเครื่องนี้
  const tries = [];
  if (urlToken) tries.push(urlToken);
  else {
    if (FX.role) tries.push(null);
    const saved = lsGet(LS.token);
    if (saved) tries.push(saved);
  }
  if (!tries.length) { showGate(); return; }

  let lastErr = null;
  for (const tk of tries) {
    try {
      const ctx = await fetchContext(tk, urlDept || null);
      FX.token = tk;
      FX.mode = ctx.mode;
      applyContext(ctx, urlMachine);
      $("fxGate").hidden = true;
      $("fxForm").hidden = false;
      if (FX.mode === "qr" && !lsGet(LS.reporter)) openNameModal();
      flushQueue();
      return;
    } catch (e) {
      lastErr = e;
      if (e && e.message === "QR_INVALID" && tk === lsGet(LS.token)) localStorage.removeItem(LS.token);
    }
  }
  if (lastErr && isNetError(lastErr)) showGate("ยังโหลดข้อมูลแผนกไม่ได้", "ตรวจการเชื่อมต่ออินเทอร์เน็ต แล้วลองใหม่อีกครั้ง");
  else showGate(lastErr && lastErr.message === "QR_INVALID" ? "QR นี้ใช้ไม่ได้แล้ว" : "สแกน QR ของแผนกเพื่อเริ่มบันทึก", errText(lastErr));
}

function setupRail() {
  const loggedIn = !!FX.role;
  const home = loggedIn && typeof getDefaultPage === "function" ? getDefaultPage(FX.role) : "/pages/factory/waste-entry.html";
  $("fxHome").href = home;
  const can = (p) => (typeof canAccessPage !== "function" || canAccessPage(FX.role, p))
    && (typeof factoryPageAllowed !== "function" || factoryPageAllowed(FX.profile, p));
  $("fxRailQr").hidden = !loggedIn || !can("/pages/factory/qr-print.html");
  $("fxRailReview").hidden = !loggedIn || !can("/pages/factory/daily-review.html");
  $("fxRailOut").hidden = !loggedIn;
  $("fxRailOut").onclick = () => (typeof logout === "function" ? logout() : (location.href = "/pages/auth/login.html"));
}

function applyContext(ctx, preferMachine) {
  FX.ctx = ctx;
  const dept = (ctx.depts || []).find((d) => d.code === ctx.dept) || { code: ctx.dept, name: ctx.dept };

  // แผนก (โหมดล็อกอินที่ดูแลหลายแผนก)
  const multi = FX.mode === "login" && (ctx.depts || []).length > 1;
  $("fxDeptWrap").hidden = !multi;
  if (multi) {
    $("fxDept").innerHTML = ctx.depts.map((d) => `<option value="${esc(d.code)}"${d.code === ctx.dept ? " selected" : ""}>${esc(d.name)}</option>`).join("");
  }

  // กะ
  const savedShift = lsGet(LS.shift, "");
  FX.shift = (ctx.shifts || []).includes(FX.shift) ? FX.shift : ((ctx.shifts || []).includes(savedShift) ? savedShift : "");
  $("fxShifts").innerHTML = (ctx.shifts || []).map((s) =>
    `<button type="button" class="fx-chip${s === FX.shift ? " on" : ""}" role="radio" aria-checked="${s === FX.shift}" data-shift="${esc(s)}">${esc(s.replace(/^กะ/, ""))}</button>`).join("");

  // เครื่อง
  const machines = ctx.machines || [];
  const pick = [preferMachine, lsGet(LS.machine(ctx.dept))].find((m) => m && machines.includes(m)) || "";
  $("fxMachine").innerHTML = `<option value="">— เลือกเครื่อง —</option>` +
    machines.map((m) => `<option value="${esc(m)}"${m === pick ? " selected" : ""}>${esc(m)}</option>`).join("");
  if (preferMachine && !machines.includes(preferMachine)) toast(`ไม่พบเครื่อง "${preferMachine}" ในแผนกนี้`, "bad");

  // รายการปัญหา: ล้างแล้วเริ่มใหม่ 1 แถว (อาการเปลี่ยนตามแผนก)
  $("fxItems").innerHTML = "";
  addItem();
  if (!$("fxTime").value) setNow();

  updateHeader();
}

function updateHeader() {
  const ctx = FX.ctx;
  if (!ctx) return;
  const dept = (ctx.depts || []).find((d) => d.code === ctx.dept);
  const m = $("fxMachine").value;
  $("fxSub").textContent = [dept ? "แผนก" + dept.name : ctx.dept, m ? "เครื่อง " + m : "", FX.mode === "qr" ? "(QR)" : ""].filter(Boolean).join(" · ");
  const name = reporterName();
  $("fxWho").hidden = false;
  ["", "2"].forEach((n) => {
    $("fxWhoName" + n).textContent = name || "ยังไม่ได้ระบุชื่อ";
    $("fxWhoChange" + n).hidden = FX.mode !== "qr";
    $("fxWho" + n).disabled = FX.mode !== "qr";
  });
}

function reporterName() {
  return FX.mode === "login" ? (FX.ctx && FX.ctx.user_name) || "" : lsGet(LS.reporter, "");
}

function setNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  $("fxTime").value = d.toISOString().slice(0, 16);
}

// ---------------- รายการปัญหา ----------------
function addItem(focus) {
  const box = $("fxItems");
  const problems = (FX.ctx && FX.ctx.problems) || [];
  const row = document.createElement("div");
  row.className = "fx-item";
  row.innerHTML = `
    <span class="fx-no"></span>
    <select class="fx-prob" aria-label="อาการเสีย">
      <option value="">— เลือกอาการ —</option>
      ${problems.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}
    </select>
    <input class="fx-kg" type="text" inputmode="decimal" placeholder="kg" aria-label="น้ำหนัก (kg)" autocomplete="off" />
    <button type="button" class="fx-del" aria-label="ลบรายการ"><span class="material-symbols-outlined">close</span></button>
    <input class="fx-detail" type="text" maxlength="300" placeholder='รายละเอียดอาการ "อื่นๆ" *' hidden />`;
  box.appendChild(row);
  renumber();
  if (focus) row.querySelector(".fx-prob").focus();
}

function renumber() {
  const rows = [...$("fxItems").children];
  rows.forEach((r, i) => { r.querySelector(".fx-no").textContent = i + 1; });
  rows.forEach((r) => { r.querySelector(".fx-del").style.visibility = rows.length > 1 ? "" : "hidden"; });
  updateTotal();
}

function parseKg(v) {
  const n = Number(String(v || "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

function updateTotal() {
  const sum = [...document.querySelectorAll("#fxItems .fx-kg")].reduce((s, el) => {
    const n = parseKg(el.value);
    return s + (n > 0 ? n : 0);
  }, 0);
  $("fxTotal").textContent = fmtKg(sum);
}

// ---------------- ตรวจ + บันทึก ----------------
function mark(el, bad) { if (el) el.classList.toggle("fx-bad", !!bad); }

function collect() {
  let first = null;
  const fail = (el) => { mark(el, true); if (!first) first = el; };
  document.querySelectorAll(".fx-bad").forEach((el) => el.classList.remove("fx-bad"));

  const timeEl = $("fxTime");
  const at = timeEl.value ? new Date(timeEl.value) : null;
  if (!at || isNaN(at)) fail(timeEl);
  else if (at.getTime() > Date.now() + 60 * 60 * 1000) fail(timeEl);
  if (!FX.shift) fail($("fxShifts"));
  if (!$("fxMachine").value) fail($("fxMachine"));

  const items = [];
  [...$("fxItems").children].forEach((row) => {
    const p = row.querySelector(".fx-prob");
    const k = row.querySelector(".fx-kg");
    const d = row.querySelector(".fx-detail");
    const kg = parseKg(k.value);
    if (!p.value && !k.value.trim()) return; // แถวว่าง ข้ามไป
    if (!p.value) fail(p);
    if (!(kg > 0) || kg > 10000) fail(k);
    if (p.value === OTHER && !d.value.trim()) fail(d);
    items.push({ problem_type: p.value, waste_kg: kg, detail: p.value === OTHER ? d.value.trim() : "" });
  });
  if (!items.length) {
    const p = $("fxItems").querySelector(".fx-prob");
    fail(p);
    return { error: "กรุณาเพิ่มรายการปัญหาอย่างน้อย 1 รายการ", el: first };
  }
  if (first) return { error: first === timeEl ? "วัน-เวลาที่พบปัญหาไม่ถูกต้อง" : "กรุณากรอกช่องที่มีกรอบแดงให้ครบ", el: first };

  return {
    payload: {
      client_id: uuid(),
      dept: FX.ctx.dept,
      machine_no: $("fxMachine").value,
      work_shift: FX.shift,
      incident_at: at.toISOString(),
      reporter_name: reporterName(),
      note: $("fxNote").value.trim(),
      items,
    },
  };
}

async function onSubmit(e) {
  e.preventDefault();
  if (!FX.ctx) return;
  if (FX.mode === "qr" && !reporterName()) { openNameModal(); return; }
  const r = collect();
  if (r.error) {
    toast(r.error, "bad");
    if (r.el && r.el.focus) r.el.focus({ preventScroll: false });
    return;
  }
  const btn = $("fxSave");
  btn.disabled = true;
  btn.textContent = "กำลังบันทึก…";
  try {
    const { data, error } = await sb().rpc("factory_submit_waste", { p_token: FX.token || null, p_report: r.payload });
    if (error) throw error;
    afterSaved(`บันทึกแล้ว · ${fmtKg(data && data.total_waste_kg)} kg`);
  } catch (err) {
    if (isNetError(err)) {
      enqueue(r.payload);
      afterSaved("ไม่มีเน็ต · เก็บไว้ในเครื่องแล้ว จะส่งให้เองเมื่อออนไลน์", "");
    } else {
      toast("บันทึกไม่สำเร็จ: " + errText(err), "bad");
    }
  } finally {
    btn.disabled = false;
    btn.textContent = "บันทึก";
  }
}

function afterSaved(msg, kind = "ok") {
  lsSet(LS.shift, FX.shift);
  lsSet(LS.machine(FX.ctx.dept), $("fxMachine").value);
  $("fxItems").innerHTML = "";
  addItem();
  $("fxNote").value = "";
  setNow();
  toast(msg, kind);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function clearForm() {
  if (!(await eaConfirm("ล้างรายการปัญหาที่กรอกไว้?", { type: "danger", okText: "ล้าง" }))) return;
  $("fxItems").innerHTML = "";
  addItem();
  $("fxNote").value = "";
  setNow();
}

// ---------------- คิวออฟไลน์ ----------------
function getQueue() { return lsJson(LS.queue, []); }
function setQueue(q) { lsSet(LS.queue, JSON.stringify(q)); renderQueue(); }

function enqueue(payload) {
  const q = getQueue();
  q.push({ token: FX.token || null, payload, error: null, at: Date.now() });
  setQueue(q);
}

function renderQueue() {
  const q = getQueue();
  const bad = q.filter((x) => x.error);
  $("fxQueue").hidden = !q.length;
  if (!q.length) return;
  const wait = q.length - bad.length;
  $("fxQueueText").textContent = [
    wait ? `รอส่ง ${wait} รายการ` : "",
    bad.length ? `ส่งไม่ได้ ${bad.length} รายการ (${bad[0].error})` : "",
  ].filter(Boolean).join(" · ");
  $("fxQueueSend").textContent = wait ? "ส่งตอนนี้" : "ลบรายการที่ส่งไม่ได้";
}

let flushing = false;
async function flushQueue(manual) {
  if (flushing) return;
  let q = getQueue();
  if (!q.length) { renderQueue(); return; }
  if (manual && q.every((x) => x.error)) {
    if (await eaConfirm(`ลบ ${q.length} รายการที่ส่งไม่ได้ออกจากเครื่องนี้?`, { type: "danger", okText: "ลบ" })) setQueue([]);
    return;
  }
  if (!navigator.onLine) { renderQueue(); return; }
  flushing = true;
  let sent = 0;
  try {
    for (const item of [...q]) {
      if (item.error && !manual) continue;
      const { error } = await sb().rpc("factory_submit_waste", { p_token: item.token, p_report: item.payload });
      if (error && isNetError(error)) break;          // เน็ตยังไม่มา → ไว้รอบหน้า
      q = getQueue();
      const idx = q.findIndex((x) => x.payload.client_id === item.payload.client_id);
      if (idx < 0) continue;
      if (error) q[idx].error = errText(error);         // ข้อมูลไม่ผ่าน → ค้างไว้ให้เห็น
      else { q.splice(idx, 1); sent++; }
      setQueue(q);
    }
  } catch (e) {
    console.warn("ส่งคิวไม่สำเร็จ", e);
  } finally {
    flushing = false;
    renderQueue();
    if (sent) toast(`ส่งรายการที่ค้างไว้แล้ว ${sent} รายการ`, "ok");
  }
}

function updateNet() {
  const on = navigator.onLine;
  $("fxNet").textContent = on ? "ออนไลน์" : "ออฟไลน์";
  $("fxNet").classList.toggle("off", !on);
  if (on) flushQueue();
}

// ---------------- ชื่อผู้บันทึก ----------------
function openNameModal() {
  $("fxNameInput").value = lsGet(LS.reporter, "");
  $("fxNameModal").hidden = false;
  setTimeout(() => $("fxNameInput").focus(), 50);
}
function saveName() {
  const v = $("fxNameInput").value.trim();
  if (!v) { mark($("fxNameInput"), true); $("fxNameInput").focus(); return; }
  lsSet(LS.reporter, v.slice(0, 80));
  $("fxNameModal").hidden = true;
  updateHeader();
}

// ---------------- สแกน QR ----------------
let scanner = null;
async function openScan() {
  $("fxScanModal").hidden = false;
  $("fxScanMsg").textContent = "หันกล้องไปที่ QR";
  if (typeof Html5Qrcode === "undefined") { $("fxScanMsg").textContent = "โหลดตัวสแกนไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่"; return; }
  try {
    scanner = new Html5Qrcode("fxReader");
    await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: 220 }, onScan, () => {});
  } catch (e) {
    $("fxScanMsg").textContent = "เปิดกล้องไม่ได้ — อนุญาตให้เบราว์เซอร์ใช้กล้อง แล้วลองใหม่";
  }
}
async function closeScan() {
  $("fxScanModal").hidden = true;
  if (scanner) {
    try { await scanner.stop(); } catch (e) { /* ignore */ }
    try { scanner.clear(); } catch (e) { /* ignore */ }
    scanner = null;
  }
}
function onScan(text) {
  let u;
  try { u = new URL(text, location.origin); } catch (e) { u = null; }
  const t = u && u.searchParams.get("t");
  const m = u && u.searchParams.get("m");
  if (!u || !/\/pages\/factory\/waste-entry(\.html)?$/i.test(u.pathname) || (!t && !m)) {
    $("fxScanMsg").textContent = "QR นี้ไม่ใช่ QR ของระบบบันทึกของเสีย";
    return;
  }
  closeScan();
  // QR แผนก (หรือ QR เครื่องของแผนกอื่น) → เปิดหน้าใหม่ตาม QR · QR เครื่องของแผนกเดิม → เลือกเครื่องให้
  if (t && t !== FX.token) {
    location.href = "/pages/factory/waste-entry.html?t=" + encodeURIComponent(t) + (m ? "&m=" + encodeURIComponent(m) : "");
    return;
  }
  if (m && FX.ctx && FX.ctx.machines.includes(m)) {
    $("fxMachine").value = m;
    mark($("fxMachine"), false);
    updateHeader();
    toast("เลือกเครื่อง " + m, "ok");
  } else if (m) {
    toast(`ไม่พบเครื่อง "${m}" ในแผนกนี้`, "bad");
  }
}

// ---------------- ผูกปุ่ม ----------------
document.addEventListener("DOMContentLoaded", () => {
  $("fxForm").addEventListener("submit", onSubmit);
  $("fxAdd").addEventListener("click", () => addItem(true));
  $("fxClear").addEventListener("click", clearForm);
  $("fxItems").addEventListener("click", (e) => {
    const del = e.target.closest(".fx-del");
    if (!del) return;
    del.closest(".fx-item").remove();
    if (!$("fxItems").children.length) addItem();
    renumber();
  });
  $("fxItems").addEventListener("change", (e) => {
    const sel = e.target.closest(".fx-prob");
    if (!sel) return;
    const row = sel.closest(".fx-item");
    const d = row.querySelector(".fx-detail");
    d.hidden = sel.value !== OTHER;
    mark(sel, false);
    if (sel.value === OTHER) d.focus();
    else if (sel.value && !row.querySelector(".fx-kg").value) row.querySelector(".fx-kg").focus();
  });
  $("fxItems").addEventListener("input", (e) => {
    if (e.target.matches(".fx-kg")) { mark(e.target, false); updateTotal(); }
    if (e.target.matches(".fx-detail")) mark(e.target, false);
  });
  // Enter ในช่องน้ำหนักของแถวสุดท้าย → เพิ่มแถวใหม่ (ไม่ส่งฟอร์ม)
  $("fxItems").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.matches(".fx-kg")) return;
    e.preventDefault();
    const row = e.target.closest(".fx-item");
    if (row === $("fxItems").lastElementChild) addItem(true);
    else row.nextElementSibling.querySelector(".fx-prob").focus();
  });
  $("fxShifts").addEventListener("click", (e) => {
    const b = e.target.closest(".fx-chip");
    if (!b) return;
    FX.shift = b.dataset.shift;
    document.querySelectorAll("#fxShifts .fx-chip").forEach((x) => {
      x.classList.toggle("on", x === b);
      x.setAttribute("aria-checked", x === b);
    });
    mark($("fxShifts"), false);
  });
  $("fxMachine").addEventListener("change", () => { mark($("fxMachine"), false); updateHeader(); });
  $("fxTime").addEventListener("input", () => mark($("fxTime"), false));
  $("fxDept").addEventListener("change", async () => {
    const code = $("fxDept").value;
    try {
      const ctx = await fetchContext(null, code);
      applyContext(ctx, null);
    } catch (err) {
      toast("โหลดข้อมูลแผนกไม่สำเร็จ: " + errText(err), "bad");
      $("fxDept").value = FX.ctx.dept;
    }
  });
  ["fxWho", "fxWho2"].forEach((id) => $(id).addEventListener("click", () => { if (FX.mode === "qr") openNameModal(); }));
  $("fxNameOk").addEventListener("click", saveName);
  $("fxNameInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); saveName(); } });
  document.querySelectorAll("[data-scan]").forEach((b) => b.addEventListener("click", openScan));
  $("fxScanClose").addEventListener("click", closeScan);
  $("fxQueueSend").addEventListener("click", () => flushQueue(true));

  window.addEventListener("online", updateNet);
  window.addEventListener("offline", updateNet);
  setInterval(() => { if (navigator.onLine && getQueue().some((x) => !x.error)) flushQueue(); }, 60000);
  updateNet();
  renderQueue();
  init();
});
