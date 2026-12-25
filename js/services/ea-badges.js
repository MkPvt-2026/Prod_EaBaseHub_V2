/* ==========================================================
   ea-badges.js — ตัวเลขแจ้งเตือน (badge) ชุดเดียวของทั้งแอป
   โหลดอัตโนมัติจาก js/core/roleConfig.js (ไม่ต้องใส่ <script> เองในแต่ละหน้า)

   ทำอะไรบ้าง
   1) นับ "แจ้งเตือนที่ยังไม่อ่าน" แยกตามหน้าที่ลิงก์ไป + "งานที่รอคุณ" ของแต่ละตำแหน่ง
   2) วาดตัวเลขบนเมนูข้าง (aside / nav) ไอคอนแอป กระดิ่ง และชื่อแท็บ — หน้าตาเดียวกันทุกหน้า
   3) ตัวเลขเพิ่ม → เด้งเบาๆ 1 ครั้ง (ลดลงไม่เด้ง · เครื่องที่ตั้ง "ลดการเคลื่อนไหว" ไม่เด้ง)
   4) อัปเดตเอง: ทันทีที่มีแจ้งเตือนใหม่ (realtime) + ทุก 1 นาที + ตอนกลับมาที่แอป
   5) เปิดหน้าไหน → แจ้งเตือนที่ลิงก์มาหน้านั้นถือว่า "อ่านแล้ว" ตัวเลขหายเอง

   ใช้จากหน้าอื่น
   - EaBadges.set("/pages/xxx.html", n)   หน้าที่นับงานค้างได้แม่นกว่า ส่งตัวเลขมาให้ (จำไว้ให้หน้าอื่นด้วย)
   - EaBadges.get("/pages/xxx.html")      ตัวเลขของหน้านั้น
   - EaBadges.paint(el, n, key)           วาดตัวเลขลง element ที่มีอยู่แล้ว (+ เด้งถ้าเพิ่ม)
   - EaBadges.refresh()                   โหลดใหม่ทันที (เช่น หลังกดอนุมัติ)
   - EaBadges.markRead(ids)               ทำเครื่องหมายว่าอ่านแล้ว (รอให้บันทึกเสร็จก่อนค่อยเปลี่ยนหน้า)
   - EaBadges.onChange(fn)                เรียก fn ทุกครั้งที่ตัวเลขเปลี่ยน
   ========================================================== */
(function () {
  "use strict";
  if (window.EaBadges) return;

  const NOTIF_RAW = "/pages/components/notifications.html";
  let NOTIF_PAGE = NOTIF_RAW; // ปรับเป็นรูปแบบเดียวกับ normalizePath ตอนเริ่ม
  const TOTAL = "__notif";            // จำนวนแจ้งเตือนที่ยังไม่อ่านทั้งหมด (กระดิ่ง)
  const POLL_MS = 60 * 1000;
  const BUMP_WINDOW = 2500;           // เด้งเฉพาะตัวเลขที่เพิ่งเพิ่มภายในเวลานี้

  // หน้า → ชื่อเล่น (ใช้กับ AdminShell.setBadge เดิม)
  const ALIAS = {
    pendingUsers: "/pages/admin/admintor.html",
    pendingSuggest: "/pages/admin/salesSuggestions.html",
    newShopTodo: "/pages/admin/newShopRequests.html",
  };

  // กระดิ่งในแต่ละหน้า (มีอยู่แล้ว) → ใช้ตัวเลขรวม
  const BELL_IDS = ["notifyBadge", "bellBadge", "unreadBadge"];

  // งานค้างที่ส่งมาจากหน้าเฉพาะ (set) จะถูกจำไว้นานเท่านี้ ถ้าไม่มีการนับกลางมาแทน
  const PAGE_SET_TTL = 12 * 60 * 60 * 1000;

  let uid = null, role = null;
  let notifByPath = {}, notifTotal = 0, unreadRows = [];
  let work = {};          // path → n (นับกลาง)
  let pageSet = {};       // path → { n, at } (หน้าเฉพาะส่งมา)
  let shown = {};         // key → ตัวเลขที่แสดงล่าสุด
  let bumpUntil = {};     // key → เวลาที่ยังเด้งได้
  let listeners = [];
  let loading = null, timer = null, started = false, baseTitle = null;

  const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const norm = (p) => {
    let s = String(p || "");
    try { s = new URL(s, location.origin).pathname; } catch (e) { /* ignore */ }
    s = s.replace(/\/+$/, "") || "/";
    if (s === "/") s = "/index.html";
    return typeof normalizePath === "function" ? normalizePath(s) : s;
  };
  const fmt = (n) => (n > 99 ? "99+" : String(n));
  const cacheKey = () => "eaBadges:" + (uid || "x");

  // ---------- CSS ----------
  function ensureCss() {
    if (document.getElementById("eaBadgesCss")) return;
    const l = document.createElement("link");
    l.id = "eaBadgesCss"; l.rel = "stylesheet"; l.href = "/css/components/ea-badges.css";
    (document.head || document.documentElement).appendChild(l);
  }

  // ---------- จำค่าไว้ในเครื่อง (เปิดหน้าใหม่เห็นตัวเลขทันที ไม่ต้องรอโหลด) ----------
  function loadCache() {
    try {
      const c = JSON.parse(localStorage.getItem(cacheKey()) || "null");
      if (!c) return;
      notifByPath = c.notifByPath || {}; notifTotal = c.notifTotal || 0;
      work = c.work || {}; pageSet = c.pageSet || {};
      shown = Object.assign({}, c.shown || {});
    } catch (e) { /* ignore */ }
  }
  function saveCache() {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({ notifByPath, notifTotal, work, pageSet, shown, at: Date.now() }));
    } catch (e) { /* ignore */ }
  }

  // ---------- ตัวเลขของแต่ละหน้า ----------
  function workOf(path) {
    const ps = pageSet[path];
    const fresh = ps && Date.now() - ps.at < PAGE_SET_TTL ? ps.n : null;
    if (fresh != null) return fresh;
    return work[path] != null ? work[path] : null;
  }
  function get(key) {
    if (key === TOTAL) return notifTotal;
    const path = norm(key);
    if (path === NOTIF_PAGE) return notifTotal;
    const n = notifByPath[path] || 0;
    const w = workOf(path);
    return w != null ? Math.max(w, n) : n;
  }
  function allKeys() {
    const s = new Set([...Object.keys(notifByPath), ...Object.keys(work), ...Object.keys(pageSet)]);
    s.delete(NOTIF_PAGE);
    return [...s];
  }
  // รวมทั้งหมด (ชื่อแท็บ / ไอคอนแอปบนเครื่อง)
  function total() {
    const pageSum = allKeys().reduce((s, k) => s + get(k), 0);
    return pageSum + (notifByPath[NOTIF_PAGE] || 0); // แจ้งเตือนที่ไม่มีลิงก์
  }

  // ---------- วาดตัวเลข ----------
  function paint(el, n, key) {
    if (!el) return;
    n = Math.max(0, Number(n) || 0);
    el.classList.add("ea-b");
    const was = el.dataset.eaN != null ? Number(el.dataset.eaN) : null;
    el.textContent = fmt(n);
    el.dataset.eaN = n;
    el.hidden = !n;
    el.style.display = n ? "" : "none";
    if (n) el.setAttribute("aria-label", `${n} รายการใหม่`); else el.removeAttribute("aria-label");
    const k = key || el.dataset.eaKey;
    const recent = k && String(k).split("|").some((x) => bumpUntil[x] && Date.now() < bumpUntil[x]);
    if (n && !reduceMotion() && ((was != null && n > was) || (was == null && recent))) {
      el.classList.remove("ea-bump");
      void el.offsetWidth; // เริ่มแอนิเมชันใหม่
      el.classList.add("ea-bump");
    }
  }

  const LINK_SCOPE = "aside a[href], nav a[href], .as-side a[href]";
  const SKIP = "#homeApps, .home-apps-grid, .follow-item, .so-drawer, .ap-groups, #apGroups";
  const EXISTING = ".ed-nav-badge, [data-as-badge], .ea-badge, .ap-dot, .home-dot, .so-bell-badge, .notif-badge";

  function paintLinks(root) {
    (root || document).querySelectorAll(LINK_SCOPE).forEach((a) => {
      if (a.closest(SKIP)) return;
      const raw = a.getAttribute("href") || "";
      if (!raw || raw.startsWith("#") || raw.startsWith("javascript") || /[?#]/.test(raw)) return;
      const key = norm(raw);
      const n = get(key);
      let el = a.querySelector(EXISTING);
      if (!el) {
        if (!n) return;
        el = document.createElement("b");
        el.className = "ea-badge";
        // ไอคอนอยู่ใน wrapper → ติดมุมไอคอน · ไม่มีก็ติดที่ลิงก์
        const host = a.querySelector(".nav-icon-wrap") || a;
        host.classList.add("ea-host");
        host.appendChild(el);
      }
      el.dataset.eaKey = key;
      paint(el, n, key);
      a.classList.toggle("ea-has", !!n);
      layout(a);
    });
  }
  // เมนูกว้าง (มีชื่อ) → ตัวเลขชิดขวาในแถว · เมนูย่อเหลือไอคอน → ติดมุมขวาบนของไอคอน
  function layout(a) {
    const el = a.querySelector(":scope > .ea-badge");
    if (!el) return;
    // แท็บตัวหนังสือ (ไม่มีไอคอน) → ต่อท้ายข้อความ ไม่ทับตัวหนังสือ
    const inline = !a.querySelector(".material-symbols-outlined, .material-icons, svg, img, .menu-icon");
    el.classList.toggle("ea-inline", inline);
    const w = a.getBoundingClientRect().width;
    el.classList.toggle("ea-row", !inline && w >= 120);
  }

  function paintBells() {
    BELL_IDS.forEach((id) => { const el = document.getElementById(id); if (el) paint(el, notifTotal, TOTAL); });
    const cnt = document.getElementById("notificationCount");
    if (cnt) cnt.textContent = fmt(notifTotal);
    const tile = document.getElementById("notifyTileBadge");
    if (tile) tile.style.display = notifTotal ? "inline-flex" : "none";
  }

  // ไอคอนแอป (หน้าแรก / แอปทั้งหมด) วาดตัวเองแล้วใส่ data-ea-key → เติมเด้งให้
  function paintKeyed(root) {
    (root || document).querySelectorAll("[data-ea-key]:not(.ea-badge)").forEach((el) => {
      if (el.closest(LINK_SCOPE) && el.matches(EXISTING)) return;
      // หลายหน้า (แอปเดียวมีหลายหน้า) → "p1|p2" รวมกัน
      const keys = el.dataset.eaKey.split("|").map(norm);
      paint(el, keys.reduce((s, k) => s + get(k), 0), keys.join("|"));
    });
  }

  function paintTitle() {
    const t = total();
    if (baseTitle == null) baseTitle = document.title.replace(/^\(\d+\+?\)\s*(🔔\s*)?/, "");
    const want = t ? `(${fmt(t)}) ${baseTitle}` : baseTitle;
    if (document.title !== want) document.title = want;
    try {
      if (navigator.setAppBadge) (t ? navigator.setAppBadge(t) : navigator.clearAppBadge()).catch(() => {});
    } catch (e) { /* ignore */ }
  }

  function paintAll() {
    if (!document.body) return;
    paintLinks();
    paintBells();
    paintKeyed();
    paintTitle();
  }

  // ---------- เปลี่ยนค่า + เด้ง ----------
  function commit() {
    const keys = new Set([TOTAL, ...allKeys(), NOTIF_PAGE]);
    const now = Date.now();
    keys.forEach((k) => {
      const n = get(k);
      if (shown[k] != null && n > shown[k]) bumpUntil[k] = now + BUMP_WINDOW;
      shown[k] = n;
    });
    saveCache();
    paintAll();
    listeners.forEach((fn) => { try { fn(api); } catch (e) { console.warn("EaBadges listener:", e); } });
  }

  function set(key, n) {
    const path = norm(ALIAS[key] || key);
    pageSet[path] = { n: Math.max(0, Number(n) || 0), at: Date.now() };
    commit();
  }

  // ---------- โหลดจากฐานข้อมูล ----------
  const sb = () => (typeof supabaseClient !== "undefined" ? supabaseClient : null);

  async function loadNotifications() {
    let res = await sb().from("notifications").select("id, link, post_id, comment_id, type")
      .eq("user_id", uid).eq("is_read", false).order("created_at", { ascending: false }).limit(500);
    if (res.error) { // ยังไม่มีคอลัมน์ link
      res = await sb().from("notifications").select("id, post_id, type")
        .eq("user_id", uid).eq("is_read", false).limit(500);
      if (res.error) throw res.error;
    }
    unreadRows = res.data || [];
    const by = {};
    unreadRows.forEach((r) => {
      const p = norm(linkOf(r) || NOTIF_PAGE);
      by[p] = (by[p] || 0) + 1;
    });
    notifByPath = by;
    notifTotal = unreadRows.length;
  }

  function linkOf(r) {
    if (r.link) return r.link;
    if (r.post_id) return `/pages/reports/report.html?id=${encodeURIComponent(r.post_id)}`;
    return "";
  }

  const head = (q) => q.then(({ count, error }) => { if (error) throw error; return count || 0; });

  // งานที่รอคุณ — นับแบบเบา (หน้าเฉพาะส่งตัวเลขที่แม่นกว่ามาทับได้ด้วย set)
  async function loadWork() {
    const c = sb(), w = {};
    const safe = async (path, fn) => { try { w[norm(path)] = await fn(); } catch (e) { /* ไม่มีสิทธิ์/ไม่มีตาราง → ไม่แสดง */ } };
    const jobs = [];

    if (role === "admin") {
      jobs.push(safe("/pages/orders/order-queue.html", () =>
        head(c.from("sales_orders").select("id", { count: "exact", head: true }).eq("status", "submitted"))));
    }
    if (role === "salesCoordinator") {
      // นับเฉพาะใบของเซลที่ฉันดูแล + เซลที่ยังไม่มีผู้ดูแล (profiles.coordinator_id)
      jobs.push(safe("/pages/orders/order-queue.html", async () => {
        const pr = await c.from("profiles").select("id, role, status, coordinator_id");
        if (pr.error) {
          return head(c.from("sales_orders").select("id", { count: "exact", head: true }).eq("status", "submitted"));
        }
        const ps = pr.data || [];
        const lc = (v) => String(v || "").trim().toLowerCase();
        const coordOk = new Set(ps.filter((p) => lc(p.role) === "salescoordinator" && lc(p.status || "active") === "active").map((p) => p.id));
        const owner = new Map(ps.map((p) => [p.id, coordOk.has(p.coordinator_id) ? p.coordinator_id : ""]));
        const { data, error } = await c.from("sales_orders").select("sale_id").eq("status", "submitted").limit(2000);
        if (error) throw error;
        return (data || []).filter((o) => { const ow = owner.get(o.sale_id) || ""; return ow === uid || !ow; }).length;
      }));
    }
    if (role === "adminQc") {
      jobs.push(safe("/pages/Qc-claim/adminQc.html", () =>
        head(c.from("claims").select("id", { count: "exact", head: true }).is("picked_at", null))));
    }
    if (role === "admin") {
      jobs.push(safe(ALIAS.pendingUsers, async () => {
        const { data, error } = await c.from("profiles").select("role, status");
        if (error) throw error;
        return (data || []).filter((u) => String(u.status || "").trim().toLowerCase() !== "active" && String(u.role || "").trim().toLowerCase() === "user").length;
      }));
      jobs.push(safe(ALIAS.pendingSuggest, async () => {
        const { data, error } = await c.from("sales_suggestions").select("kind, attribute_id, category_id, value").eq("status", "pending");
        if (error) throw error;
        const n2 = (v) => String(v ?? "").toLowerCase().replace(/\s+/g, "");
        return new Set((data || []).map((s) => [s.kind, s.kind === "product" ? s.category_id : s.attribute_id, n2(s.value)].join("|"))).size;
      }));
      jobs.push(safe(ALIAS.newShopTodo, async () => {
        const { data, error } = await c.from("approval_requests").select("id, created:payload->shop_created")
          .eq("request_type", "new_area_shop").eq("request_status", "approved").limit(500);
        if (error) throw error;
        return (data || []).filter((r) => !r.created).length;
      }));
    }
    if (role === "manager") {
      jobs.push((async () => {
        try {
          const { data: team } = await c.from("profiles").select("id").eq("manager_id", uid);
          const ids = new Set((team || []).map((p) => p.id));
          const { data, error } = await c.from("approval_requests").select("request_type, request_by, m:payload->manager->>decision")
            .in("request_type", ["special_price", "new_area_shop"]).eq("request_status", "waiting_manager").limit(500);
          if (error) throw error;
          const rows = (data || []).filter((r) => !r.m && (!ids.size || ids.has(r.request_by)));
          w[norm("/pages/forms/special-price-manager.html")] = rows.filter((r) => r.request_type === "special_price").length;
          w[norm("/pages/forms/new-shop-manager.html")] = rows.filter((r) => r.request_type === "new_area_shop").length;
          // วงเงินเฉพาะบิล: ถึง Manager หลังบัญชีตรวจแล้ว
          const cl = await c.from("approval_requests").select("request_by")
            .in("request_type", ["credit_limit_temp", "temporary_credit_limit", "credit_limit"]).in("status", ["manager_review", "waiting_manager"]).limit(500);
          const nCredit = (cl.data || []).filter((r) => r.request_by !== uid && (!ids.size || ids.has(r.request_by))).length;
          w[norm("/pages/forms/credit-limit-approval.html")] = nCredit;
          w[norm("/pages/marketing/mk-approvals.html")] = rows.length + nCredit; // งานอนุมัติ (รวม 3 ประเภท)
        } catch (e) { /* ignore */ }
      })());
    }
    if (role === "executive") {
      // อนุมัติงาน: ใช้กติกาเดียวกับหน้าผู้บริหาร (executive-rules.js) ถ้าหน้านั้นโหลดไว้ · หน้าอื่นใช้ตัวเลขที่หน้าผู้บริหารส่งมาล่าสุด
      if (typeof loadExecApprovals === "function") {
        jobs.push(safe("/pages/executive/executive-Approval.html", async () => (await loadExecApprovals()).pending.length));
      }
    }
    if (role === "marketing") {
      // คำขอของฉันที่ถูกขอข้อมูลเพิ่ม (ต้องแก้แล้วส่งใหม่)
      jobs.push(safe("/pages/marketing/mk-approvals.html", () =>
        head(c.from("approval_requests").select("id", { count: "exact", head: true })
          .in("request_type", ["special_price", "new_area_shop"]).eq("request_by", uid).eq("request_status", "request_more_info"))));
    }
    await Promise.all(jobs);
    // ค่าที่นับกลางได้ใหม่ → ใช้แทนค่าที่หน้าเฉพาะเคยส่งมา (ค่าไหนนับกลางไม่ได้ ใช้ของหน้าเฉพาะต่อ)
    Object.keys(w).forEach((p) => { if (pageSet[p] && Date.now() - pageSet[p].at > 5000) delete pageSet[p]; });
    work = w;
  }

  async function refresh() {
    if (!uid) return;
    if (loading) return loading;
    loading = (async () => {
      try { await loadNotifications(); } catch (e) { console.warn("EaBadges แจ้งเตือน:", e.message || e); }
      try { await loadWork(); } catch (e) { console.warn("EaBadges งานค้าง:", e.message || e); }
      commit();
      autoMarkRead();
    })().finally(() => { loading = null; });
    return loading;
  }

  // ---------- อ่านแล้ว ----------
  async function markRead(ids) {
    ids = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    if (!ids.length || !sb()) return true;
    if (!uid) { try { uid = (await sb().auth.getSession()).data.session?.user?.id || null; } catch (e) { /* ignore */ } }
    if (!uid) return false;
    // ลดตัวเลขทันที (ไม่ต้องรอ network)
    const gone = new Set(ids.map(String));
    unreadRows = unreadRows.filter((r) => !gone.has(String(r.id)));
    const by = {};
    unreadRows.forEach((r) => { const p = norm(linkOf(r) || NOTIF_PAGE); by[p] = (by[p] || 0) + 1; });
    notifByPath = by; notifTotal = unreadRows.length;
    commit();
    try {
      const { data, error } = await sb().from("notifications").update({ is_read: true })
        .in("id", ids).eq("user_id", uid).select("id");
      if (error) throw error;
      if (!data || !data.length) {
        console.warn("EaBadges: บันทึก 'อ่านแล้ว' ไม่สำเร็จ — ตรวจ RLS policy update ของตาราง notifications (ดู CHANGELOG-FIXES.md)");
        return false;
      }
      return true;
    } catch (e) {
      console.warn("EaBadges markRead:", e.message || e);
      return false;
    }
  }

  // เปิดหน้าที่แจ้งเตือนลิงก์มา → ถือว่าอ่านแล้ว
  //   ลิงก์ไม่มี ?query → แค่เปิดหน้านั้น · มี ?id=... → ต้องเปิดรายการนั้น (query ตรงกัน)
  let markTimer = null;
  function autoMarkRead() {
    clearTimeout(markTimer);
    markTimer = setTimeout(() => {
      if (!unreadRows.length) return;
      const here = norm(location.pathname);
      if (here === NOTIF_PAGE) return;
      const cur = new URLSearchParams(location.search);
      const ids = unreadRows.filter((r) => {
        const l = linkOf(r);
        if (!l) return false;
        let u;
        try { u = new URL(l, location.origin); } catch (e) { return false; }
        if (norm(u.pathname) !== here) return false;
        for (const [k, v] of u.searchParams) if (cur.get(k) !== v) return false;
        return true;
      }).map((r) => r.id);
      if (ids.length) markRead(ids);
    }, 800);
  }
  // หน้าที่เปิดรายการด้วย history.pushState / replaceState (เช่น ลิ้นชักใบสั่งซื้อ)
  function watchUrl() {
    ["pushState", "replaceState"].forEach((m) => {
      const orig = history[m];
      history[m] = function () { const r = orig.apply(this, arguments); autoMarkRead(); return r; };
    });
    window.addEventListener("popstate", autoMarkRead);
  }

  // ---------- realtime + รอบอัปเดต ----------
  let rtDebounce = null;
  function realtime() {
    try {
      sb().channel("ea-badges-" + uid + "-" + Math.random().toString(36).slice(2, 7))
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, () => {
          clearTimeout(rtDebounce);
          rtDebounce = setTimeout(refresh, 400);
        })
        .subscribe();
    } catch (e) { /* ไม่มี realtime → ใช้รอบ 1 นาที */ }
  }
  function schedule() {
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
    window.addEventListener("focus", () => refresh());
  }

  // เมนูที่สร้างทีหลัง / ย่อ-ขยายเมนู → วาดใหม่
  function observe() {
    let t = null;
    const again = () => { clearTimeout(t); t = setTimeout(() => { paintLinks(); paintKeyed(); }, 120); };
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "attributes") { if (!m.target.matches?.(".ea-b, .ea-badge, .ea-host, .ea-has")) { again(); return; } continue; }
        for (const n of m.addedNodes) {
          if (n.nodeType === 1 && !n.classList?.contains("ea-badge") && (n.matches?.("a, aside, nav") || n.querySelector?.("a[href]"))) { again(); return; }
        }
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", again);
  }

  async function start() {
    if (started) return;
    started = true;
    NOTIF_PAGE = norm(NOTIF_RAW);
    ensureCss();
    for (let i = 0; i < 60 && !sb(); i++) await new Promise((r) => setTimeout(r, 100));
    if (!sb()) return;
    try {
      let profile = null, session = null;
      if (typeof eaGetMyProfile === "function") ({ session, profile } = await eaGetMyProfile());
      else {
        ({ data: { session } } = await sb().auth.getSession());
        if (session) ({ data: profile } = await sb().from("profiles").select("role").eq("id", session.user.id).single());
      }
      if (!session) return;
      uid = session.user.id;
      role = typeof normalizeRole === "function" ? normalizeRole(profile?.role) : profile?.role;
    } catch (e) { return; }

    loadCache();
    paintAll();          // ค่าที่จำไว้ → เห็นทันที
    observe();
    watchUrl();
    realtime();
    schedule();
    refresh();
  }

  const api = {
    get, set, paint, refresh, markRead, total,
    repaint: paintAll,
    onChange(fn) { if (typeof fn === "function") listeners.push(fn); },
    norm,
    TOTAL,
  };
  window.EaBadges = api;

  const isPublic = typeof isPublicPage === "function" && isPublicPage(location.pathname);
  if (!isPublic) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})();
