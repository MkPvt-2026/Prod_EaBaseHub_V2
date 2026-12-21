// ======================================================
// acc-home.js — หน้าแรกฝ่ายบัญชี (21 ธ.ค. 69)
//   แอปแสดงตามสิทธิ์รายคน: accAppsOf() / factoryAppsOf() ใน roleConfig.js
//   (ตั้งในหน้าผู้ใช้งาน → กล่อง "สิทธิ์แอปบัญชีและโรงงาน")
//   ไม่มีสิทธิ์ = สีเทา + กุญแจ → กดแล้วขึ้น "คุณไม่มีสิทธิ์เข้าถึง"
//   Coming soon = ยังไม่เปิดใช้ → กดแล้วขึ้นข้อความแจ้ง
// ======================================================
"use strict";

const CL_TYPES_AH = ["credit_limit_temp", "temporary_credit_limit", "credit_limit"];
const $h = (id) => document.getElementById(id);
const hEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hKg = (n) => (Number(n) || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// need: "acc:credit" / "fx:accounting" / "page" (ตามสิทธิ์หน้า) / "soon"
const AH_GROUPS = [
  { name: "การเงินและเครดิต", color: "#0284c7", apps: [
    { name: "ตรวจวงเงินเฉพาะบิล", en: "Temporary Credit", icon: "credit_score", bg: "#e0f2fe", fg: "#0369a1", href: "/pages/Accounting/credit-limit-finance.html", need: "acc:credit", badge: "credit" },
  ] },
  { name: "ของเสียจากการผลิต", color: "#c2410c", apps: [
    { name: "ตรวจรับของเสีย", en: "Scrap Review", icon: "fact_check", bg: "#ffedd5", fg: "#c2410c", href: "/pages/factory/scrap-review.html", need: "fx:accounting", badge: "scrap" },
    { name: "รายงานของเสีย", en: "Scrap Report", icon: "bar_chart", bg: "#fef3c7", fg: "#b45309", need: "fx:summary", soon: "รายงานของเสียกำลังพัฒนา · เปิดใช้รอบถัดไป" },
  ] },
  { name: "คลังสินค้า", color: "#a1a1aa", apps: [
    { name: "คลังสินค้า", en: "Inventory", icon: "inventory_2", need: "soon", soon: "คลังสินค้า (Inventory) กำลังพัฒนา · เร็ว ๆ นี้" },
  ] },
  { name: "สื่อสาร", color: "#7c3aed", apps: [
    { name: "แจ้งเตือน", en: "Notifications", icon: "notifications", bg: "#ede9fe", fg: "#6d28d9", href: "/pages/components/notifications.html", need: "page" },
    { name: "ข้อความ", en: "Messages", icon: "chat", bg: "#fce7f3", fg: "#be185d", href: "/pages/dashboard/messages-New.html", need: "page" },
  ] },
];

const AH = { profile: null, role: "", acc: [], fx: [], badge: {} };

function ahHas(need) {
  if (need === "soon") return true;
  if (need === "page") return true;
  const [kind, key] = need.split(":");
  return (kind === "acc" ? AH.acc : AH.fx).includes(key);
}

function ahToast(msg) {
  const t = $h("ahToast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(ahToast._t); ahToast._t = setTimeout(() => (t.hidden = true), 2800);
}
function ahDeny(name) {
  $h("ahDenyP").innerHTML = `แอป “${hEsc(name)}” ยังไม่ได้เปิดสิทธิ์ให้บัญชีของคุณ<br>ติดต่อแอดมินเพื่อขอสิทธิ์`;
  $h("ahDeny").hidden = false;
  $h("ahDenyOk").focus();
}

function ahRenderApps() {
  const visible = (a) => a.need !== "page" || (typeof canAccessPage !== "function" || canAccessPage(AH.role, a.href));
  $h("ahApps").innerHTML = AH_GROUPS.map((g) => {
    const apps = g.apps.filter(visible);
    if (!apps.length) return "";
    return `<div class="ah-grp"><h3><i style="background:${g.color}"></i>${hEsc(g.name)}</h3><div class="ah-apps">${apps.map((a) => {
      const ok = ahHas(a.need);
      const soon = ok && a.soon;
      const cls = !ok ? " lock" : soon ? " soon" : "";
      const n = ok && !soon && a.badge ? AH.badge[a.badge] || 0 : 0;
      const inner = `<span class="ah-ic" style="background:${a.bg || "#f4f4f5"};color:${a.fg || "#71717a"}"><span class="material-symbols-outlined">${a.icon}</span>${n ? `<span class="ah-badge">${n > 99 ? "99+" : n}</span>` : ""}${!ok ? `<span class="ah-lockm"><span class="material-symbols-outlined">lock</span></span>` : ""}</span><b>${hEsc(a.name)}</b><small>${hEsc(a.en)}</small>${soon ? `<span class="ah-tag">Coming soon</span>` : ""}`;
      if (ok && !soon) return `<a class="ah-ap" href="${hEsc(a.href)}">${inner}</a>`;
      return `<button type="button" class="ah-ap${cls}" data-name="${hEsc(a.name)}" ${soon ? `data-soon="${hEsc(a.soon)}"` : "data-deny"}>${inner}</button>`;
    }).join("")}</div></div>`;
  }).join("");
}

async function ahLoadScrap() {
  const fxAcc = AH.fx.includes("accounting");
  const fxSum = AH.fx.includes("summary");
  if (!fxAcc) { $h("kScrap").classList.add("off"); $h("kScrapN").textContent = "–"; $h("kScrapS").textContent = "คุณไม่มีสิทธิ์แอปนี้"; $h("kScrap").removeAttribute("href"); }
  if (!fxAcc && !fxSum) { $h("kPct").classList.add("off"); $h("kPctS").textContent = "คุณไม่มีสิทธิ์แอปนี้"; $h("ahDept").innerHTML = `<p class="ah-empty">คุณไม่มีสิทธิ์ดูข้อมูลของเสีย</p>`; return []; }

  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const [dp, rp, pr] = await Promise.all([
    supabaseClient.from("factory_departments").select("code, name, sort_order, max_waste_percent"),
    supabaseClient.from("factory_waste_reports").select("id, report_date, department_code, machine_no, status, total_waste_kg, supervisor_name, sent_at")
      .in("status", ["sent_accounting", "accounting_checked"]).gte("report_date", `${ym}-01`).lte("report_date", `${ym}-${last}`).limit(5000),
    supabaseClient.from("factory_production").select("work_date, department_code, machine_no, production_kg")
      .gte("work_date", `${ym}-01`).lte("work_date", `${ym}-${last}`).limit(5000),
  ]);
  if (dp.error || rp.error) throw dp.error || rp.error;
  const depts = Object.fromEntries((dp.data || []).map((d) => [d.code, d]));
  const rows = rp.data || [];
  const prod = pr.error ? [] : pr.data || [];

  // ของเสียรอตรวจรับ (ทุกวันที่ ไม่จำกัดเดือน)
  let pending = rows.filter((r) => r.status === "sent_accounting");
  if (fxAcc) {
    const all = await supabaseClient.from("factory_waste_reports").select("id, report_date, department_code, total_waste_kg, supervisor_name, sent_at").eq("status", "sent_accounting").limit(2000);
    if (!all.error) pending = all.data || [];
    const kgSum = pending.reduce((s, r) => s + Number(r.total_waste_kg || 0), 0);
    $h("kScrapN").textContent = pending.length;
    $h("kScrapKg").textContent = pending.length ? `รายการ · ${hKg(kgSum)} kg` : "รายการ";
    AH.badge.scrap = pending.length;
  }

  // % เดือนนี้ = ของเสียที่ตรวจแล้ว ÷ (ผลิตดี + ของเสียที่ตรวจแล้ว)
  const checked = rows.filter((r) => r.status === "accounting_checked");
  const by = {};
  checked.forEach((r) => { (by[r.department_code] ||= { w: 0, g: 0 }).w += Number(r.total_waste_kg || 0); });
  // นับยอดผลิตเฉพาะเครื่อง-วันที่มีรายการตรวจแล้ว (สูตรเดียวกับหน้าตรวจรับของเสีย)
  const done = new Set(checked.map((r) => `${r.report_date}|${r.department_code}|${r.machine_no}`));
  prod.filter((p) => done.has(`${p.work_date}|${p.department_code}|${p.machine_no}`))
    .forEach((p) => { (by[p.department_code] ||= { w: 0, g: 0 }).g += Number(p.production_kg || 0); });
  const W = Object.values(by).reduce((s, x) => s + x.w, 0);
  const G = Object.values(by).reduce((s, x) => s + x.g, 0);
  if (G > 0) {
    const pct = (W / (G + W)) * 100;
    $h("kPctN").textContent = pct.toFixed(2);
    $h("kPctS").textContent = `ของเสีย ${hKg(W)} kg · ผลิตดี ${hKg(G)} kg`;
  } else {
    $h("kPctN").textContent = "–";
    $h("kPctS").textContent = "ยังไม่มียอดผลิตดีของเดือนนี้";
  }

  const list = Object.entries(by).filter(([, x]) => x.g > 0)
    .map(([code, x]) => ({ code, name: (depts[code] || {}).name || code, pct: (x.w / (x.g + x.w)) * 100, w: x.w, max: Number((depts[code] || {}).max_waste_percent) || 2 }))
    .sort((a, b) => b.pct - a.pct).slice(0, 5);
  $h("ahDept").innerHTML = list.length
    ? list.map((d) => `<div class="ah-li">${hEsc(d.name)} <span class="${d.pct > d.max ? "over" : ""}">${d.pct.toFixed(2)}% · ${hKg(d.w)} kg</span></div>`).join("")
    : `<p class="ah-empty">ยังไม่มีรายการที่บัญชีตรวจแล้วในเดือนนี้</p>`;
  return fxAcc ? pending.map((r) => ({ ...r, deptName: (depts[r.department_code] || {}).name || r.department_code })) : [];
}

async function ahLoadCredit() {
  if (!AH.acc.includes("credit")) {
    $h("kCredit").classList.add("off"); $h("kCreditN").textContent = "–"; $h("kCreditN").nextElementSibling.hidden = true; $h("kCreditS").textContent = "คุณไม่มีสิทธิ์แอปนี้"; $h("kCredit").removeAttribute("href");
    return 0;
  }
  const { count, error } = await supabaseClient.from("approval_requests").select("id", { count: "exact", head: true })
    .in("request_type", CL_TYPES_AH).eq("status", "accounting_review");
  if (error) { $h("kCreditN").textContent = "–"; return 0; }
  $h("kCreditN").textContent = count || 0;
  AH.badge.credit = count || 0;
  return count || 0;
}

function ahTodo(scrap, credit) {
  const groups = {};
  scrap.forEach((r) => {
    const k = r.department_code;
    const g = (groups[k] ||= { name: r.deptName, n: 0, kg: 0, who: r.supervisor_name, at: r.sent_at });
    g.n++; g.kg += Number(r.total_waste_kg || 0);
    if (r.sent_at && (!g.at || r.sent_at > g.at)) { g.at = r.sent_at; g.who = r.supervisor_name; }
  });
  const time = (iso) => iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const items = Object.entries(groups).map(([code, g]) =>
    `<a class="ah-li" href="/pages/factory/scrap-review.html?d=${encodeURIComponent(code)}">ของเสีย แผนก${hEsc(g.name)} · ${g.n} รายการ (${hKg(g.kg)} kg) <span>${g.who ? "ส่งโดย " + hEsc(g.who) + " · " : ""}${hEsc(time(g.at))}</span></a>`);
  if (credit) items.unshift(`<a class="ah-li" href="/pages/Accounting/credit-limit-finance.html">ขอวงเงินเฉพาะบิล · ${credit} รายการ <span>รอบัญชีตรวจ</span></a>`);
  $h("ahTodo").innerHTML = items.length ? items.join("") : `<p class="ah-empty">ไม่มีงานค้าง</p>`;
}

async function ahInit() {
  for (let i = 0; i < 50 && typeof supabaseClient === "undefined"; i++) await new Promise((r) => setTimeout(r, 100));
  try {
    const { profile } = await eaGetMyProfile();
    AH.profile = profile || {};
    AH.role = normalizeRole(AH.profile.role);
    AH.acc = accAppsOf(AH.profile);
    AH.fx = factoryAppsOf(AH.profile);
    const name = AH.profile.display_name || AH.profile.full_name || AH.profile.username || "";
    $h("ahName").textContent = name || "ฝ่ายบัญชี";
    $h("ahAv").textContent = (name || "บ").trim().charAt(0);
    $h("ahHello").textContent = name ? `สวัสดี คุณ${name}` : "สวัสดี";
    $h("ahSub").textContent = "ฝ่ายบัญชี · " + new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "short", year: "numeric" });
    ahRenderApps();
    const [scrap, credit] = await Promise.all([
      ahLoadScrap().catch((e) => { console.error("ของเสีย:", e); $h("ahDept").innerHTML = `<p class="ah-empty">โหลดข้อมูลของเสียไม่สำเร็จ</p>`; return []; }),
      ahLoadCredit().catch((e) => { console.error("วงเงิน:", e); return 0; }),
    ]);
    ahTodo(scrap, credit);
    ahRenderApps(); // ใส่ตัวเลขบนไอคอน
    if (window.accRailBadge) { accRailBadge("scrap", AH.badge.scrap || 0); accRailBadge("credit", AH.badge.credit || 0); }
  } catch (e) {
    console.error("หน้าแรกบัญชี:", e);
    $h("ahSub").textContent = "โหลดไม่สำเร็จ — ลองรีเฟรชหน้า";
  }
}

document.addEventListener("click", (e) => {
  const b = e.target.closest(".ah-ap[data-deny], .ah-ap[data-soon]");
  if (b) { if (b.dataset.soon) ahToast(b.dataset.soon); else ahDeny(b.dataset.name); return; }
  if (e.target.id === "ahDenyOk" || e.target.id === "ahDeny") $h("ahDeny").hidden = true;
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $h("ahDeny").hidden = true; });
document.addEventListener("DOMContentLoaded", ahInit);
