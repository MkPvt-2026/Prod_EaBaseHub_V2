// ============================================================
// QcDashboard.js — หน้าแรก QC (V4 · 18 ธ.ค. 69)
// ────────────────────────────────────────────────────────────
// โครงเดียวกับหน้าแรกประสานงานขาย (coord.css):
//   ตัวเลข 5 ช่อง · แอป · เคลมใหม่รอรับเรื่อง · ภาพรวม (กราฟแบบเรียบ ไม่ใช้ Chart.js) · แผงขวาเคลมล่าสุด
// ✅ "เคลมใหม่" นับเฉพาะ pending ที่ยังไม่กดรับ (picked_at ว่าง) — เหมือนเดิม
// ✅ Realtime: มีเคลมใหม่ → เสียงเตือน + toast + โหลดตัวเลขใหม่
// ✅ ลิงก์ไปหน้าจัดการเคลมส่งตัวกรองไปด้วย (?filter= · ?q= · ?id=)
// ============================================================

const QC_PAGE = '/pages/Qc-claim/adminQc.html';
const STATUS = {
  pending:     { label: 'รอรับเรื่อง', cls: 'wait', color: 'var(--qc-wait)', filter: 'pending' },
  in_progress: { label: 'กำลังตรวจ',  cls: 'prog', color: 'var(--qc-prog)', filter: 'in-progress' },
  approved:    { label: 'อนุมัติ',     cls: 'ok',   color: 'var(--qc-ok)',   filter: 'approved' },
  rejected:    { label: 'ปฏิเสธ',      cls: 'bad',  color: 'var(--qc-bad)',  filter: 'rejected' },
};

let allClaims = [];
let realtimeChannel = null;
let reloadTimer = null;
const $ = (id) => document.getElementById(id);

/* ---------- สถานะ ---------- */
function getEffectiveStatus(claim) {
  const raw = String(claim?.qc_status || claim?.status || '').toLowerCase();
  if (raw === 'draft') return 'draft';
  if (raw === 'approved' || raw === 'exec_approved') return 'approved';
  if (raw === 'rejected' || raw === 'exec_rejected') return 'rejected';
  if (['checking', 'in_progress', 'reviewing', 'waiting_ceo'].includes(raw)) return 'in_progress';
  return 'pending';
}
function isUnpickedNewClaim(claim) {
  return getEffectiveStatus(claim) === 'pending' && !claim?.picked_at;
}
const isDraft = (c) => String(c.status || '').toLowerCase() === 'draft' || String(c.qc_status || '').toLowerCase() === 'draft';

/* ---------- ตัวช่วย ---------- */
function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
function waitText(fromIso) {
  if (!fromIso) return '-';
  const min = Math.max(0, Math.floor((Date.now() - new Date(fromIso).getTime()) / 60000));
  if (min < 1) return 'เพิ่งส่ง';
  if (min < 60) return `${min} นาที`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ชม.${min % 60 ? ` ${min % 60} น.` : ''}`;
  return `${Math.floor(h / 24)} วัน`;
}
const waitLong = (iso) => !!iso && Date.now() - new Date(iso).getTime() > 60 * 60000; // เกิน 1 ชม.
function shortDate(v) {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '-';
  const today = new Date().toDateString() === d.toDateString();
  if (today) return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}
function claimTypes(c) {
  const v = c.claim_types;
  if (Array.isArray(v)) return v.filter(Boolean);
  if (typeof v === 'string' && v.trim()) {
    try { const p = JSON.parse(v); if (Array.isArray(p)) return p.filter(Boolean); } catch (_) { /* ไม่ใช่ JSON */ }
    return v.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}
const isInternal = (c) => /internal|ภายใน/i.test(String(c.claim_scope || ''));
const claimTime = (c) => c.created_at || c.claim_date;
const pct = (n, t) => (t > 0 ? Math.round((n / t) * 100) : 0);

async function waitForSupabase(maxMs = 5000) {
  const start = Date.now();
  while (typeof supabaseClient === 'undefined') {
    if (Date.now() - start > maxMs) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
  return true;
}

/* =================================================
   เริ่มต้น
================================================= */
document.addEventListener('DOMContentLoaded', async () => {
  initShell();
  const ready = await waitForSupabase();
  if (!ready) { showError(); return; }

  if (typeof protectPage === 'function') {
    await protectPage(['admin', 'adminQc', 'manager', 'executive']);
  }

  await loadMe();
  await loadDashboardData();
  setupClaimsRealtime();
  setInterval(() => render(), 60 * 1000); // อัปเดต "รอนานสุด" ทุกนาที

  window.addEventListener('beforeunload', () => {
    if (realtimeChannel) { try { supabaseClient.removeChannel(realtimeChannel); } catch (_) { /* ignore */ } }
  });
});

function initShell() {
  const lo = $('czLogout');
  if (lo) lo.addEventListener('click', logout);

  const q = $('qcSearch');
  if (q) {
    q.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && q.value.trim()) location.href = `${QC_PAGE}?q=${encodeURIComponent(q.value.trim())}`;
    });
    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (e.key === '/' && !['input', 'textarea', 'select'].includes(tag)) { e.preventDefault(); q.focus(); }
    });
  }
}

async function loadMe() {
  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) { location.href = '/pages/auth/login.html'; return; }
    const { data: profile } = await supabaseClient
      .from('profiles').select('display_name, username, role').eq('id', session.user.id).single();
    const name = profile?.display_name || profile?.username || session.user.email || '-';
    const first = String(name).trim().split(/\s+/)[0] || name;
    if ($('czMeName')) $('czMeName').textContent = first;
    if ($('czMeAv')) $('czMeAv').textContent = String(name).trim().charAt(0) || '?';
    if ($('hello')) $('hello').textContent = `สวัสดี ${first}`;
    window.currentUser = { id: session.user.id, email: session.user.email, role: profile?.role || 'adminQc', display_name: name };
  } catch (err) {
    console.error('โหลดโปรไฟล์ไม่สำเร็จ:', err);
  }
}

/* =================================================
   โหลดข้อมูล
================================================= */
async function loadDashboardData() {
  try {
    const { data, error } = await supabaseClient
      .from('claims')
      .select('id,status,qc_status,claim_date,created_at,emp_name,area,customer,product,qty,claim_types,picked_at,claim_scope')
      .order('created_at', { ascending: false });
    if (error) throw error;
    allClaims = (data || []).filter((c) => !isDraft(c));
    render();
  } catch (err) {
    console.error('❌ loadDashboardData error:', err);
    showError();
  }
}

function render() {
  renderHello();
  renderStats();
  renderNewList();
  renderStatusDonut();
  renderTrend();
  renderTypes();
  renderProducts();
  renderRecent();
}

/* ---------- หัวหน้า + ตัวเลข ---------- */
function renderHello() {
  const day = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  const ym = new Date().toISOString().slice(0, 7);
  const month = allClaims.filter((c) => String(c.claim_date || c.created_at || '').startsWith(ym)).length;
  if ($('helloSub')) $('helloSub').textContent = `QC · เคลมเดือนนี้ ${month.toLocaleString()} รายการ · ${day}`;
}

function renderStats() {
  const count = { pending: 0, in_progress: 0, approved: 0, rejected: 0 };
  allClaims.forEach((c) => { const s = getEffectiveStatus(c); if (count[s] != null) count[s]++; });
  const fresh = allClaims.filter(isUnpickedNewClaim);
  const oldest = fresh.reduce((a, c) => (!a || new Date(claimTime(c)) < new Date(claimTime(a)) ? c : a), null);

  $('sNew').textContent = fresh.length.toLocaleString();
  $('sNewBox').classList.toggle('hot', fresh.length > 0);
  $('sProg').textContent = count.in_progress.toLocaleString();
  $('sOk').textContent = count.approved.toLocaleString();
  $('sBad').textContent = count.rejected.toLocaleString();
  $('sOld').textContent = oldest ? waitText(claimTime(oldest)) : '-';
  $('sOldBox').classList.toggle('o', !!oldest && waitLong(claimTime(oldest)));

  const ap = $('apQc');
  if (ap) { ap.textContent = fresh.length > 99 ? '99+' : fresh.length; ap.hidden = !fresh.length; }
  // ตัวเลขบนเมนูซ้าย (ea-badges.js นับชุดเดียวกัน: picked_at ว่าง)
  if (window.EaBadges) EaBadges.set(QC_PAGE, fresh.length);
  document.title = fresh.length ? `(${fresh.length}) หน้าแรก QC · EABaseHub` : 'หน้าแรก QC · EABaseHub';
}

/* ---------- เคลมใหม่รอรับเรื่อง ---------- */
function renderNewList() {
  const box = $('newList');
  if (!box) return;
  const fresh = allClaims.filter(isUnpickedNewClaim)
    .sort((a, b) => new Date(claimTime(a)) - new Date(claimTime(b))); // รอนานสุดก่อน
  $('newSub').textContent = fresh.length ? `${fresh.length} รายการ · เรียงจากรอนานสุด` : '';
  box.classList.add('qc-new');
  if (!fresh.length) {
    box.innerHTML = '<div class="empty">ไม่มีเคลมใหม่ค้าง รับเรื่องครบแล้ว</div>';
    return;
  }
  const show = fresh.slice(0, 6);
  box.innerHTML = show.map((c) => {
    const types = claimTypes(c).join(', ');
    const meta = [c.emp_name, types, c.qty ? `${c.qty} ชิ้น` : ''].filter(Boolean).map(escapeHtml).join(' · ');
    const t = claimTime(c);
    return `<div class="r">
      <div class="tx">
        <div class="t">${escapeHtml(c.customer || 'ไม่ระบุร้าน')} · ${escapeHtml(c.product || 'ไม่ระบุสินค้า')}${isInternal(c) ? '<span class="qc-tag">ภายใน</span>' : ''}</div>
        <div class="m">${meta || '-'}</div>
      </div>
      <span class="w${waitLong(t) ? ' o' : ''}">${waitText(t)}</span>
      <a class="btn sm" href="${QC_PAGE}?id=${encodeURIComponent(c.id)}">เปิดดู</a>
    </div>`;
  }).join('') + (fresh.length > show.length
    ? `<a class="qc-more" href="${QC_PAGE}?filter=pending">ดูอีก ${fresh.length - show.length} รายการ ›</a>` : '');
}

/* ---------- สถานะ (โดนัท) ---------- */
function renderStatusDonut() {
  const total = allClaims.length;
  const order = ['approved', 'rejected', 'in_progress', 'pending'];
  const n = {};
  order.forEach((k) => { n[k] = allClaims.filter((c) => getEffectiveStatus(c) === k).length; });
  $('stTotal').textContent = total.toLocaleString();

  let acc = 0;
  const parts = order.filter((k) => n[k] > 0).map((k) => {
    const from = acc; acc += (n[k] / total) * 100;
    return `${STATUS[k].color} ${from}% ${acc}%`;
  });
  $('stDonut').style.background = parts.length ? `conic-gradient(${parts.join(',')})` : '';

  $('stLegend').innerHTML = order.map((k) => `
    <a href="${QC_PAGE}?filter=${STATUS[k].filter}">
      <span class="d" style="background:${STATUS[k].color}"></span>${STATUS[k].label}
      <span class="sp"></span><b>${n[k].toLocaleString()}</b><i>${pct(n[k], total)}%</i>
    </a>`).join('');
}

/* ---------- แนวโน้ม 6 เดือน (แท่งซ้อน) ---------- */
function renderTrend() {
  const box = $('trend');
  if (!box) return;
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ ym: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('th-TH', { month: 'short' }) });
  }
  const stackOrder = ['pending', 'in_progress', 'rejected', 'approved']; // บนลงล่าง
  const rows = months.map((m) => {
    const list = allClaims.filter((c) => String(c.claim_date || c.created_at || '').startsWith(m.ym));
    const n = {};
    stackOrder.forEach((k) => { n[k] = list.filter((c) => getEffectiveStatus(c) === k).length; });
    return { ...m, total: list.length, n };
  });
  const max = Math.max(1, ...rows.map((r) => r.total));
  const H = 96; // ความสูงแท่งสูงสุด (px)
  box.innerHTML = rows.map((r) => `
    <div class="col" title="${r.label}: ${r.total} รายการ">
      <em>${r.total || ''}</em>
      <div class="stk">${stackOrder.map((k) => r.n[k]
        ? `<span style="height:${Math.max(3, Math.round((r.n[k] / max) * H))}px;background:${STATUS[k].color}"></span>` : '').join('')}</div>
      <small>${r.label}</small>
    </div>`).join('');
}

/* ---------- ประเภทปัญหา ---------- */
function renderTypes() {
  const box = $('types');
  if (!box) return;
  const map = {};
  allClaims.forEach((c) => claimTypes(c).forEach((t) => { map[t] = (map[t] || 0) + 1; }));
  const list = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (!list.length) { box.innerHTML = '<div class="none">ยังไม่มีข้อมูล</div>'; return; }
  const max = list[0][1];
  box.innerHTML = list.map(([name, n]) => `
    <div class="r"><span title="${escapeHtml(name)}">${escapeHtml(name)}</span>
      <div class="tr"><i style="width:${pct(n, max)}%;background:var(--qc-bar)"></i></div><b>${n}</b></div>`).join('');
}

/* ---------- สินค้าที่เคลมบ่อย ---------- */
function renderProducts() {
  const box = $('products');
  if (!box) return;
  const map = {};
  allClaims.forEach((c) => {
    if (!c.product) return;
    const m = map[c.product] || (map[c.product] = { total: 0, ok: 0, bad: 0, wait: 0 });
    const s = getEffectiveStatus(c);
    m.total++;
    if (s === 'approved') m.ok++; else if (s === 'rejected') m.bad++; else m.wait++;
  });
  const list = Object.entries(map).sort((a, b) => b[1].total - a[1].total).slice(0, 6);
  if (!list.length) { box.innerHTML = '<div class="none">ยังไม่มีข้อมูล</div>'; return; }
  const max = list[0][1].total;
  box.innerHTML = list.map(([name, v]) => `
    <div class="r"><span title="${escapeHtml(name)}">${escapeHtml(name)}</span>
      <div class="tr">
        <i style="width:${(v.ok / max) * 100}%;background:var(--qc-ok)"></i>
        <i style="width:${(v.bad / max) * 100}%;background:var(--qc-bad)"></i>
        <i style="width:${(v.wait / max) * 100}%;background:var(--qc-wait)"></i>
      </div><b>${v.total}</b></div>`).join('');
}

/* ---------- แผงขวา: เคลมล่าสุด ---------- */
function renderRecent() {
  const box = $('recentList');
  if (!box) return;
  const list = allClaims.slice(0, 10);
  if (!list.length) { box.innerHTML = '<div class="muted">ยังไม่มีเคลม</div>'; return; }
  box.innerHTML = list.map((c) => {
    const s = STATUS[getEffectiveStatus(c)] || STATUS.pending;
    return `<a class="qc-rc" href="${QC_PAGE}?id=${encodeURIComponent(c.id)}">
      <div class="m"><b>${escapeHtml(c.emp_name || '-')}</b> · ${shortDate(claimTime(c))}<span class="sp"></span><span class="qc-st ${s.cls}">${s.label}</span></div>
      <div class="t">${escapeHtml(c.customer || 'ไม่ระบุร้าน')} · ${escapeHtml(c.product || '-')}</div>
    </a>`;
  }).join('');
}

/* =================================================
   Realtime — เคลมใหม่เข้ามา
================================================= */
function setupClaimsRealtime() {
  if (typeof supabaseClient === 'undefined' || !supabaseClient.channel) return;
  let ready = false;
  realtimeChannel = supabaseClient
    .channel('qc-dashboard-claims')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'claims' }, (payload) => {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => loadDashboardData(), 400); // รวมหลายการเปลี่ยนแปลงเป็นโหลดครั้งเดียว
      const c = payload?.new || {};
      if (ready && payload?.eventType === 'INSERT' && !isDraft(c) && isUnpickedNewClaim(c)) {
        playAlertSound();
        showQcToast(`เคลมใหม่: ${c.customer || ''} ${c.product || ''}`.trim());
      }
    })
    .subscribe(() => { setTimeout(() => { ready = true; }, 2000); });
}

function playAlertSound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
    osc.start(ctx.currentTime);
    osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.1);
    osc.stop(ctx.currentTime + 0.25);
  } catch (_) { /* เครื่องไม่รองรับเสียง */ }
}

function showQcToast(message) {
  const div = document.createElement('div');
  div.className = 'qc-toast';
  div.textContent = message;
  document.body.appendChild(div);
  requestAnimationFrame(() => div.classList.add('show'));
  setTimeout(() => { div.classList.remove('show'); setTimeout(() => div.remove(), 300); }, 3500);
}

/* ---------- ออกจากระบบ / error ---------- */
async function logout() {
  try { if (typeof supabaseClient !== 'undefined') await supabaseClient.auth.signOut(); }
  catch (err) { console.error('logout error:', err); }
  finally { location.href = '/pages/auth/login.html'; }
}

function showError() {
  const nl = $('newList');
  if (nl) nl.innerHTML = '<div class="empty">โหลดข้อมูลไม่สำเร็จ ลองรีเฟรชหน้า</div>';
  const rl = $('recentList');
  if (rl) rl.innerHTML = '<div class="muted">โหลดข้อมูลไม่สำเร็จ</div>';
}
