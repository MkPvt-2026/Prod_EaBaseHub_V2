// =====================================================
// rt-team.js — รายงานเข้าร้าน: ติดตามทริป + อ่านรายงาน (24 ธ.ค. 69)
// ใช้กับ pages/reports/reportTracker.html · โหลดหลัง reportTracker.js
//   reportTracker.js = โหลดรายงาน/ชื่อเซล/ร้าน/รอบทริป และหน้าต่างเอกสารเดิม
//   ไฟล์นี้          = วาดหน้าจอทั้งหมดใน #rx + รวมใบแผน (trips) · ใบเคลียร์ (actuals) · รายงาน (reports) เป็นทริปเดียว
// ลิงก์เข้าหน้านี้: ?sale=<id>  ?filter=unread  (เปิดแท็บอ่านรายงาน) · ?q=<id คำถาม> (เปิดทริปที่ถาม)
// สอบถาม / ตรวจแล้ว ต้องรัน sql/migrations/026_trip_questions.sql ก่อน (ยังไม่รัน = ส่วนอื่นใช้ได้ปกติ)
// =====================================================
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const db = () => supabaseClient;

  // ---------- ตัวช่วย ----------
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const IC = {
    down: svg('<path d="m7 10 5 5 5-5"/>'), check: svg('<path d="m5 12 5 5 9-10"/>'), back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
    chat: svg('<path d="M5 5h14v10H10l-5 4z"/>'), find: svg('<circle cx="11" cy="11" r="6"/><path d="m20 20-4-4"/>'), x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  };
  const YES = `<span class="ok" role="img" aria-label="มี">${IC.check}</span>`, NO = '<span class="no">–</span>';
  const DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
  const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const day = (v) => String(v || "").slice(0, 10);
  const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const iso = (d) => formatDateForInput(d);
  const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); return iso(new Date(y, m - 1, d + n)); };
  const dParts = (s) => { const [y, m, d] = s.split("-").map(Number); return { y, m, d, w: DOW[new Date(y, m - 1, d).getDay()] }; };
  const dShort = (s) => { if (!isDay(s)) return "-"; const p = dParts(s); return `${p.w} ${p.d} ${MON[p.m - 1]}`; };
  const dFull = (s) => { if (!isDay(s)) return "-"; const p = dParts(s); return `${p.d} ${MON[p.m - 1]} ${String(p.y + 543).slice(2)}`; };
  const dRange = (a, b) => {
    if (a === b) return dFull(a);
    const p = dParts(a), q = dParts(b);
    if (p.y !== q.y) return `${dFull(a)} – ${dFull(b)}`;
    return p.m === q.m ? `${p.d}–${dFull(b)}` : `${p.d} ${MON[p.m - 1]} – ${dFull(b)}`;
  };
  const dTime = (v) => { const d = new Date(v); return isNaN(d) ? "" : `${dFull(iso(d))} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const money = (n) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
  const today = () => iso(new Date());
  // ชื่อร้านแบบเทียบกันได้: "บริษัท ก้าวหน้า จำกัด" = "ร้านก้าวหน้า"
  const norm = (t) => String(t || "").toLowerCase().replace(/บริษัท|ห้างหุ้นส่วนจำกัด|หจก\.?|บจก\.?|จำกัด|\(มหาชน\)|^\s*(ร้าน|บ\.)/g, "").replace(/[\s.\-–_()"']/g, "");
  const realShop = (t) => { const s = String(t || "").trim(); return !!s && !["-", "–", "ชื่อร้าน", "— ไม่ระบุ —"].includes(s); };
  const shopName = (id) => shopsMap[id]?.name || "ไม่พบชื่อร้าน";
  const shopProv = (id) => shopsMap[id]?.province || "";
  const saleName = (id) => profilesMap[id]?.display_name || S.names[id] || "ไม่ทราบชื่อ";
  const groupDay = (g) => day(g.report_date) || (g.submitted_at ? iso(new Date(g.submitted_at)) : "");

  // ---------- สถานะหน้าจอ ----------
  const S = {
    mode: "trip", view: "sale", status: "all", label: "สัปดาห์นี้", menu: "", loading: true, error: "", ready: false, booted: false,
    names: {}, inactive: new Set(), from: "", to: "", trips: [], tripGroups: [],
    questions: [], messages: [], reviews: [], sqlOk: true,
    trip: "", row: "", open: false, // ทริปที่เปิดอยู่ · แถวที่เลือก ("cost" = ค่าใช้จ่าย) · จอแคบ: เปิดฝั่งรายละเอียด
    find: "", read: { sale: "", filter: "all", q: "", key: "", limit: 80, open: false }, draft: {}, talk: null,
  };
  let seq = 0;

  // =====================================================
  // โหลดข้อมูลทริป
  // =====================================================
  async function pages(build) { // Supabase ให้ครั้งละไม่เกิน 1,000 แถว
    const out = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await build().range(i, i + 999);
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < 1000) return out;
    }
  }
  const missingSql = (e) => ["42P01", "PGRST205", "PGRST202", "42883"].includes(e?.code);

  async function loadTrips() {
    const my = ++seq;
    const from = iso(dateStart), to = iso(dateEnd);
    const overlap = (table) => pages(() => db().from(table).select("*").lte("start_date", to).gte("end_date", from).order("start_date").order("id"));
    let [plans, actuals] = await Promise.all([overlap("trips"), overlap("actuals")]);
    plans = plans.filter((p) => p.is_latest !== false && p.start_date && p.end_date);
    // ใบเคลียร์ที่อ้างอิงแผนในช่วงนี้ แต่ลงวันที่นอกช่วง
    const have = new Set(actuals.map((a) => a.id));
    for (let i = 0; i < plans.length; i += 100) {
      const more = await pages(() => db().from("actuals").select("*").in("ref_plan_id", plans.slice(i, i + 100).map((p) => p.id)).order("id"));
      more.forEach((a) => { if (!have.has(a.id)) { have.add(a.id); actuals.push(a); } });
    }
    actuals = actuals.filter((a) => a.start_date && a.end_date);
    if (activeTripRound) {
      const inRound = (x) => getTripRoundKey(x.start_date, x.end_date) === activeTripRound.key;
      plans = plans.filter(inRound);
      const ids = new Set(plans.map((p) => p.id));
      actuals = actuals.filter((a) => ids.has(a.ref_plan_id) || inRound(a));
    }
    const mine = ["manager", "marketing"].includes(String(localUser?.role || "").toLowerCase()) ? String(localUser.id) : "";
    plans = plans.filter((p) => String(p.user_id) !== mine);
    actuals = actuals.filter((a) => String(a.user_id) !== mine);

    // รายงานของทั้งทริป (ทริปอาจเริ่มก่อน / จบหลังช่วงที่เลือก)
    const ends = [...plans, ...actuals];
    const min = ends.reduce((m, x) => (day(x.start_date) < m ? day(x.start_date) : m), from);
    const max = ends.reduce((m, x) => (day(x.end_date) > m ? day(x.end_date) : m), to);
    const lo = addDays(min, -2), hi = addDays(max, 2);
    const reports = await pages(() => db().from("reports").select("*").gte("report_date", lo).lte("report_date", hi).order("submitted_at", { ascending: false }).order("id"));

    // คำถาม + ตรวจแล้ว (ถ้ายังไม่รัน SQL 026 → ใช้ส่วนอื่นได้ตามปกติ)
    let questions = [], messages = [], reviews = [], sqlOk = true;
    try {
      const span = (t) => pages(() => db().from(t).select("*").lte("trip_start", hi).gte("trip_end", lo).order("trip_start").order(t === "trip_reviews" ? "sale_id" : "id"));
      [questions, reviews] = await Promise.all([span("trip_questions"), span("trip_reviews")]);
      messages = await loadMessages(questions.map((q) => q.id));
    } catch (e) {
      if (!missingSql(e)) throw e;
      sqlOk = false;
    }
    if (!S.booted) {
      const { data } = await db().from("profiles").select("id, status").eq("role", "sales");
      S.inactive = new Set((data || []).filter((p) => p.status && String(p.status).toLowerCase() !== "active").map((p) => p.id));
    }
    if (my !== seq) return false;

    [...plans, ...actuals].forEach((x) => { if (x.user_name) S.names[x.user_id] ||= x.user_name; });
    const groups = groupReportRows(reports.filter((r) => String(r.sale_id) !== mine));
    Object.assign(S, { from, to, questions, messages, reviews, sqlOk, tripGroups: groups });
    S.trips = buildTrips({
      plans, actuals, groups, questions, reviews, from, to, today: today(),
      people: Object.values(profilesMap).filter((p) => p.role === "sales" && !S.inactive.has(p.id) && String(p.id) !== mine).map((p) => p.id),
    });
    return true;
  }
  async function loadMessages(ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) out.push(...(await pages(() => db().from("trip_question_messages").select("*").in("question_id", ids.slice(i, i + 100)).order("id"))));
    return out;
  }

  // =====================================================
  // รวม 3 เอกสารเป็นทริปเดียว
  // =====================================================
  function planParts(p) {
    const t = p.trips;
    return Array.isArray(t) ? { rows: t, cost: null } : { rows: t?.rows || [], cost: t?.expense || null };
  }
  function costOf(c) {
    if (!c) return null;
    const n = (k) => Number(c[k]) || 0;
    const allow = n("allowance_rate") * n("allowance_days"), hotel = n("hotel_rate") * n("hotel_nights"), other = n("other_cost");
    return { allow, hotel, other, days: n("allowance_days"), nights: n("hotel_nights"), total: n("grand_total") || allow + hotel + other };
  }
  const sumCost = (list) => list.filter(Boolean).reduce((a, c) => (a ? Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + c[k]])) : c), null);

  function buildTrips({ plans, actuals, groups, questions, reviews, from, to, today, people }) {
    const trips = [], byKey = new Map();
    const get = (sale, start, end, none = false) => {
      const key = `${sale}|${start}|${end}`;
      if (!byKey.has(key)) { const t = { key, sale: String(sale), start, end, none, plans: [], actuals: [], groups: [], questions: [] }; byKey.set(key, t); trips.push(t); }
      return byKey.get(key);
    };
    const planTrip = new Map();
    plans.forEach((p) => { const t = get(p.user_id, day(p.start_date), day(p.end_date)); t.plans.push(p); planTrip.set(p.id, t); });
    const ofSale = (id) => trips.filter((t) => t.sale === String(id) && !t.none);
    actuals.forEach((a) => {
      const s = day(a.start_date), e = day(a.end_date);
      const t = planTrip.get(a.ref_plan_id) || ofSale(a.user_id).find((x) => x.start <= e && x.end >= s) || get(a.user_id, s, e);
      t.actuals.push(a);
    });
    // รายงาน → ทริปที่ครอบวันนั้น · ห่างไม่เกิน 2 วันนับเป็นทริปเดียวกัน · นอกนั้น = ไม่มีแผน
    groups.forEach((g) => {
      const d = groupDay(g), list = ofSale(g.sale_id);
      const t = list.find((x) => x.start <= d && x.end >= d)
        || list.find((x) => addDays(x.start, -2) <= d && addDays(x.end, 2) >= d)
        || (d >= from && d <= to ? get(g.sale_id, from, to, true) : null);
      t?.groups.push(g);
    });
    people.forEach((id) => { if (!trips.some((t) => t.sale === String(id))) get(id, from, to, true); });
    questions.forEach((q) => {
      const list = trips.filter((t) => t.sale === String(q.sale_id));
      const t = q.topic === "cost"
        ? list.find((x) => x.start === q.trip_start && x.end === q.trip_end) || list.find((x) => !x.none && x.start <= q.trip_end && x.end >= q.trip_start)
        : list.find((x) => x.start <= q.visit_date && x.end >= q.visit_date) || list.find((x) => x.start <= q.trip_end && x.end >= q.trip_start);
      t?.questions.push(q);
    });
    trips.forEach((t) => finishTrip(t, reviews, today));
    const rank = { answered: 0, todo: 1, wait: 2, going: 3, done: 4 };
    return trips.sort((a, b) => rank[a.status] - rank[b.status] || saleName(a.sale).localeCompare(saleName(b.sale), "th") || (a.start < b.start ? -1 : 1));
  }

  function finishTrip(t, reviews, now) {
    const rows = [], add = (r) => { rows.push({ plan: false, clear: false, group: null, moved: "", note: "", prov: "", shopId: "", name: "", q: null, ...r }); return rows[rows.length - 1]; };
    const same = (r, id, name) => (r.shopId && id ? String(r.shopId) === String(id) : !!r.name && norm(r.name) === norm(name));
    // 1) ใบแผน
    t.planRows = t.plans.flatMap((p) => planParts(p).rows).map((r) => ({ ...r, date: day(r.date) })).filter((r) => isDay(r.date));
    t.planRows.forEach((r) => {
      let n = 0;
      [1, 2, 3].forEach((i) => {
        const id = r[`shop${i}Id`] || "", raw = r[`shop${i}`];
        if (!id && !realShop(raw)) return;
        n++;
        const name = shopsMap[id]?.name || raw;
        if (!rows.some((x) => x.date === r.date && same(x, id, name))) add({ date: r.date, shopId: id, name, prov: shopProv(id) || r.to || "", plan: true, note: r.note || "" });
      });
      if (!n) add({ date: r.date, prov: r.to || "", plan: true, note: r.note || "" }); // วันเดินทาง / ไม่ได้เลือกร้าน
    });
    // 2) รายงาน: ตรงวันก่อน แล้วค่อยหาร้านเดียวกันที่ย้ายวัน
    const left = [];
    t.groups.forEach((g) => {
      const r = rows.find((x) => !x.group && x.date === groupDay(g) && same(x, g.shop_id, shopName(g.shop_id)));
      if (r) r.group = g; else left.push(g);
    });
    left.forEach((g) => {
      const d = groupDay(g), r = rows.find((x) => x.plan && !x.group && same(x, g.shop_id, shopName(g.shop_id)));
      if (r) { r.group = g; r.moved = d; } else add({ date: d, shopId: g.shop_id, name: shopName(g.shop_id), prov: shopProv(g.shop_id), group: g });
    });
    // 3) ใบเคลียร์: ชื่อร้านเป็นข้อความที่เซลพิมพ์ ("A → B : ร้าน ก, ร้าน ข")
    t.clearRows = t.actuals.flatMap((a) => a.rows || []).map((r) => ({ ...r, date: day(r.date) })).filter((r) => isDay(r.date));
    t.clearRows.forEach((c) => {
      const text = norm(c.route), at = rows.filter((r) => r.name && (r.moved || r.date) === c.date);
      at.forEach((r) => { const n = norm(r.name); if (n.length > 1 && text.includes(n)) r.clear = true; });
      const i = String(c.route || "").search(/[:：]/);
      if (i < 0) return;
      c.route.slice(i + 1).split(/[,，/\n]+/).map((x) => x.trim()).filter(realShop).forEach((name) => {
        const n = norm(name);
        if (n.length < 2) return;
        const hit = at.find((r) => norm(r.name).includes(n) || n.includes(norm(r.name)));
        if (hit) hit.clear = true;
        else if (!rows.some((r) => r.date === c.date && same(r, "", name))) add({ date: c.date, name, clear: true });
      });
    });
    // 4) คำถามของร้าน (ร้านถูกเอาออกจากแผนแล้ว → ยังแสดงคำถามไว้)
    t.costQ = t.questions.find((q) => q.topic === "cost") || null;
    t.questions.filter((q) => q.topic !== "cost").forEach((q) => {
      const r = rows.find((x) => x.date === q.visit_date && same(x, q.shop_id, q.shop_name)) || add({ date: q.visit_date, shopId: q.shop_id || "", name: q.shop_name, prov: shopProv(q.shop_id) });
      r.q = q;
    });

    rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    rows.forEach((r) => {
      r.key = `${r.date}|${r.shopId || norm(r.name) || "-"}`;
      r.miss = !!r.name && !r.group && (r.plan || r.clear) && r.date < now;
    });
    t.rows = rows;
    t.hasPlan = t.plans.length > 0; t.hasClear = t.actuals.length > 0;
    t.done = rows.filter((r) => r.group).length;
    t.missing = rows.filter((r) => r.miss).length;
    t.need = t.done + t.missing;
    t.planCost = sumCost(t.plans.map((p) => costOf(planParts(p).cost)));
    t.realCost = sumCost(t.actuals.map(costOf));
    t.over = t.planCost && t.realCost ? t.realCost.total - t.planCost.total : 0;

    const ended = t.end < now, empty = !t.hasPlan && !t.hasClear && !t.groups.length;
    t.issues = [];
    if (empty) { if (ended) t.issues.push("ไม่มีแผนและรายงาน"); }
    else if (!t.hasPlan) t.issues.push("ไม่มีใบแผน");
    const miss = rows.filter((r) => r.miss && r.q?.status !== "resolved").length; // ร้านที่ปิดเรื่องแล้วไม่นับซ้ำ
    if (miss) t.issues.push(`${miss} ร้านไม่มีรายงาน`);
    if (ended && t.hasPlan && !t.hasClear) t.issues.push("ยังไม่ส่งใบเคลียร์");
    if (t.over > 0) t.issues.push(`ใช้เกินที่เบิก ${money(t.over)}`);
    t.empty = empty;
    t.review = reviews.find((r) => String(r.sale_id) === t.sale && r.trip_start === t.start && r.trip_end === t.end) || null;
    const openQ = t.questions.filter((q) => q.status === "open");
    const news = openQ.some((q) => q.last_side === "sale" && (!t.review || q.last_at > t.review.reviewed_at));
    t.status = news ? "answered" : t.review ? "done" : openQ.some((q) => q.last_side === "lead") ? "wait" : !ended ? "going" : "todo";
  }
  const STATUS = { answered: ["เซลตอบแล้ว", "is-todo"], todo: ["ต้องตรวจ", "is-todo"], wait: ["รอเซลตอบ", "is-wait"], going: ["อยู่ระหว่างทริป", ""], done: ["ตรวจแล้ว", "is-done"] };
  const statusTag = (t) => { const [n, c] = t.none && t.status === "going" ? ["ยังไม่มีแผน", ""] : STATUS[t.status]; return `<span class="rx-tag ${c}">${n}</span>`; };
  const inStatus = (t, s) => s === "all" || (s === "todo" ? ["todo", "answered"].includes(t.status) : t.status === s);
  const inPeriod = (r) => { const d = r.moved || r.date; return d >= S.from && d <= S.to; };
  const curTrip = () => S.trips.find((t) => t.key === S.trip);
  const curRow = () => curTrip()?.rows.find((r) => r.key === S.row);
  const msgsOf = (q) => (q ? S.messages.filter((m) => m.question_id === q.id) : []);

  // =====================================================
  // วาดหน้าจอ
  // =====================================================
  function render() {
    const root = $("rx");
    if (!root) return;
    root.querySelectorAll("textarea[data-k]").forEach((x) => { S.draft[x.dataset.k] = x.value; });
    const pos = {};
    root.querySelectorAll("[data-keep]").forEach((x) => { pos[x.dataset.keep] = [x.scrollTop, x.scrollLeft]; });
    document.querySelectorAll('.rx-mode [data-act="mode"]').forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.mode)));

    let h;
    if (S.error) h = `<div class="rx-msg">โหลดข้อมูลไม่สำเร็จ<br>${esc(S.error)}<br><br><button type="button" class="rx-btn" data-act="reload">ลองใหม่</button></div>`;
    else if (S.mode === "read") h = readHTML();
    else h = S.trip && !S.loading && curTrip() ? tripHTML(curTrip()) : teamHTML();
    root.innerHTML = h;
    root.querySelectorAll("[data-keep]").forEach((x) => { const p = pos[x.dataset.keep]; if (p) [x.scrollTop, x.scrollLeft] = p; });
    root.querySelectorAll("textarea[data-k]").forEach((x) => { x.value = S.draft[x.dataset.k] || ""; grow(x); });
    drawTalk();
  }
  const grow = (x) => { x.style.height = "44px"; if (x.value) x.style.height = Math.min(130, x.scrollHeight + 2) + "px"; };
  const loadingHTML = '<div class="rx-msg" role="status">กำลังโหลด...</div>';
  const seg = (act, list, cur, cls = "") => `<div class="rx-seg ${cls}" role="group">${list.map(([v, n, c]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${v === cur}">${n}${c === undefined ? "" : ` <small>${c}</small>`}</button>`).join("")}</div>`;
  const menuBtn = (name, label, body, right = false) => `<div class="rx-dd"><button type="button" class="rx-btn" data-act="menu" data-v="${name}" aria-expanded="${S.menu === name}"><span>${esc(label)}</span>${IC.down}</button>${S.menu === name ? `<div class="rx-pop${right ? " is-right" : ""}">${body()}</div>` : ""}</div>`;
  const PRESET = [["today", "วันนี้"], ["7days", "7 วัน"], ["thisWeek", "สัปดาห์นี้"], ["lastWeek", "สัปดาห์ก่อน"], ["thisMonth", "เดือนนี้"], ["lastMonth", "เดือนก่อน"]];

  function periodMenu() {
    return menuBtn("period", S.label, () => `<div class="g2">${PRESET.map(([v, n]) => `<button type="button" data-act="preset" data-v="${v}" class="${S.label === n ? "on" : ""}">${n}</button>`).join("")}</div>
      <div class="l">เลือกวันที่เอง</div>
      <div class="rx-dates"><input type="date" id="rxFrom" value="${iso(dateStart)}" aria-label="จากวันที่">ถึง<input type="date" id="rxTo" value="${iso(dateEnd)}" aria-label="ถึงวันที่"></div>
      <div class="rx-dates"><button type="button" class="rx-btn is-sm" style="justify-content:center" data-act="dates">ใช้ช่วงวันที่นี้</button></div>
      <div class="l">รอบทริป</div>
      <div class="rx-dates"><select id="rxRound" aria-label="รอบทริป"><option value="">ไม่เลือก</option>${allTripRoundsList.map((r) => `<option value="${esc(r.key)}"${activeTripRound?.key === r.key ? " selected" : ""}>${esc(`${tripRoundLabel(r.key)} · ${r.userIds.size} คน`)}</option>`).join("")}</select></div>`);
  }
  const findBox = (ph, v) => `<label class="rx-q">${IC.find}<input type="search" id="rxFind" placeholder="${ph}" aria-label="${ph}" value="${esc(v)}" autocomplete="off"></label>`;

  // ---------- ติดตามทริป: ภาพรวมทีม ----------
  function teamHTML() {
    const n = (s) => S.trips.filter((t) => inStatus(t, s)).length;
    const bar = `<div class="rx-bar">${periodMenu()}${seg("view", [["sale", "ตามเซล"], ["day", "รายวัน"], ["shop", "ตามร้าน"]], S.view)}
      ${S.view === "sale" ? seg("status", [["all", "ทั้งหมด", n("all")], ["todo", "ต้องตรวจ", n("todo")], ["wait", "รอเซลตอบ", n("wait")], ["done", "ตรวจแล้ว", n("done")]], S.status, "is-status") : ""}
      ${S.view === "shop" ? findBox("ค้นหาร้าน จังหวัด เซล", S.find) : '<span class="sp"></span>'}
      ${menuBtn("export", "Export", () => `<button type="button" data-act="xlsx" data-v="all"><span>Excel ทุกมุมมอง</span><small>6 ชีต</small></button><button type="button" data-act="xlsx" data-v="view"><span>Excel เฉพาะมุมมองนี้</span></button><button type="button" data-act="print"><span>พิมพ์ / PDF มุมมองนี้</span></button>`, true)}</div>`;
    const note = S.sqlOk || S.loading ? "" : '<div class="rx-note">ยังใช้การสอบถามและ "ตรวจแล้ว" ไม่ได้ ต้องรันไฟล์ sql/migrations/026_trip_questions.sql ใน Supabase ก่อน</div>';
    const body = S.loading ? loadingHTML : S.view === "sale" ? saleTable() : S.view === "day" ? dayTable() : `<div class="rx-scroll" data-keep="shop" id="rxList">${shopTable()}</div>`;
    const foot = S.loading ? "" : { sale: "แตะชื่อเซลเพื่อตรวจทริปและสอบถาม", day: "แตะช่องเพื่อเปิดทริปของวันนั้น", shop: "แตะร้านเพื่อดูว่าใครเข้าวันไหน" }[S.view];
    return `${bar}${note}<section class="rx-card">${body}${foot ? `<div class="rx-foot">${foot}</div>` : ""}</section>`;
  }
  const openAttr = (act, v) => `data-act="${act}" data-v="${esc(v)}" tabindex="0" role="button"`;

  function saleTable() {
    const list = S.trips.filter((t) => inStatus(t, S.status));
    if (!list.length) return `<div class="rx-msg">${S.trips.length ? "ไม่มีทริปในสถานะนี้" : "ไม่มีข้อมูลในช่วงนี้"}</div>`;
    const sent = (ok, need) => (ok ? YES : need ? '<span class="am">ยังไม่ส่ง</span>' : NO);
    return `<div class="rx-scroll" data-keep="sale"><table class="rx-t rx-ov"><colgroup><col style="width:17%"><col class="o2" style="width:9%"><col class="o2" style="width:9%"><col style="width:12%"><col class="o3" style="width:12%"><col class="o3" style="width:9%"><col><col style="width:14%"></colgroup>
      <thead><tr><th>เซล</th><th class="o2">ใบแผน</th><th class="o2">ใบเคลียร์</th><th class="num">รายงาน / ร้าน</th><th class="num o3">เบิกล่วงหน้า</th><th class="num o3">ใช้จริง</th><th class="gap">เรื่องที่ต้องดู</th><th>สถานะ</th></tr></thead><tbody>${list.map((t) => `<tr ${openAttr("trip", t.key)}>
        <td><b>${esc(saleName(t.sale))}</b><small>${t.none ? "ไม่มีทริป" : `ทริป ${dRange(t.start, t.end)}`}</small></td>
        <td class="o2">${sent(t.hasPlan, true)}</td><td class="o2">${sent(t.hasClear, t.hasPlan && t.end < today())}</td>
        <td class="num${t.missing ? " am" : ""}">${t.need ? `${t.done} / ${t.need}` : NO}</td>
        <td class="num o3">${t.planCost ? money(t.planCost.total) : NO}</td><td class="num o3">${t.realCost ? money(t.realCost.total) : NO}</td>
        <td class="gap">${t.issues.length ? `${esc(t.issues[0])}${t.issues.length > 1 ? `<small>${esc(t.issues.slice(1).join(" · "))}</small>` : ""}` : NO}</td><td>${statusTag(t)}</td></tr>`).join("")}</tbody></table></div>`;
  }

  // ---------- รายวัน ----------
  const periodDays = () => { const out = []; for (let d = S.from; d <= S.to && out.length < 100; d = addDays(d, 1)) out.push(d); return out; };
  function dayMatrix() {
    const sales = [...new Set(S.trips.map((t) => t.sale))].sort((a, b) => saleName(a).localeCompare(saleName(b), "th"));
    const cells = new Map();
    S.trips.forEach((t) => t.rows.forEach((r) => {
      if (!inPeriod(r)) return;
      const d = r.group ? r.moved || r.date : r.date, k = `${t.sale}|${d}`;
      if (!cells.has(k)) cells.set(k, { trip: t.key, row: r.key, prov: [], went: [], miss: [], plan: [] });
      const c = cells.get(k);
      if (r.prov && !c.prov.includes(r.prov)) c.prov.push(r.prov);
      if (r.name) (r.group ? c.went : r.miss ? c.miss : c.plan).push(r.name);
    }));
    return { sales, days: periodDays(), cell: (s, d) => cells.get(`${s}|${d}`) };
  }
  function dayTable() {
    const { sales, days, cell } = dayMatrix();
    if (!sales.length) return '<div class="rx-msg">ไม่มีข้อมูลในช่วงนี้</div>';
    return `<div class="rx-scroll" data-keep="day"><table class="rx-t rx-day" style="width:${150 + days.length * 124}px"><thead><tr><th>เซล</th>${days.map((d) => `<th>${dShort(d)}</th>`).join("")}</tr></thead><tbody>${sales.map((s) => `<tr><td><b>${esc(saleName(s))}</b></td>${days.map((d) => {
      const c = cell(s, d);
      if (!c) return `<td>${NO}</td>`;
      const names = [...c.went, ...c.miss.map((x) => x + " (ไม่มีรายงาน)"), ...c.plan.map((x) => x + " (ตามแผน)")].join("\n");
      return `<td><button type="button" data-act="cell" data-v="${esc(c.trip)}" data-r="${esc(c.row)}" title="${esc(names)}">${esc(c.prov[0] || "ไม่ระบุจังหวัด")}${c.prov.length > 1 ? ` +${c.prov.length - 1}` : ""}<small class="${c.miss.length ? "am" : ""}">${c.miss.length ? `${c.went.length} / ${c.went.length + c.miss.length} ร้าน` : c.went.length ? `${c.went.length} ร้าน` : c.plan.length ? `แผน ${c.plan.length} ร้าน` : "ไม่มีร้าน"}</small></button></td>`;
    }).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  // ---------- ตามร้าน ----------
  function shopRows() {
    const map = new Map();
    S.trips.forEach((t) => t.rows.forEach((r) => {
      if (!r.name || !inPeriod(r) || !(r.group || r.miss)) return;
      const k = r.shopId ? String(r.shopId) : norm(r.name);
      if (!map.has(k)) map.set(k, { key: k, name: r.name, prov: r.prov, visits: [], miss: 0 });
      const s = map.get(k);
      s.visits.push({ date: r.group ? r.moved || r.date : r.date, sale: t.sale, trip: t.key, row: r.key, ok: !!r.group });
      if (r.miss) s.miss++;
    }));
    const list = [...map.values()];
    list.forEach((s) => { s.visits.sort((a, b) => (a.date < b.date ? -1 : 1)); s.went = s.visits.filter((v) => v.ok); s.sales = [...new Set(s.visits.map((v) => saleName(v.sale)))]; });
    return list.sort((a, b) => b.went.length - a.went.length || a.name.localeCompare(b.name, "th"));
  }
  function shopTable() {
    const q = S.find.trim().toLowerCase();
    const list = shopRows().filter((s) => !q || `${s.name} ${s.prov} ${s.sales.join(" ")}`.toLowerCase().includes(q));
    if (!list.length) return `<div class="rx-msg">${q ? "ไม่พบร้านที่ค้นหา" : "ไม่มีร้านในช่วงนี้"}</div>`;
    return `<table class="rx-t rx-sh"><colgroup><col style="width:30%"><col style="width:12%"><col class="o2"><col style="width:26%"><col class="o2" style="width:14%"></colgroup><thead><tr><th>ร้าน</th><th class="num">เข้า (ครั้ง)</th><th class="gap o2">เซล</th><th class="gap">วันที่เข้า</th><th class="o2">ไม่มีรายงาน</th></tr></thead><tbody>${list.map((s) => `<tr ${openAttr("shop", s.key)}><td><b>${esc(s.name)}</b><small>${esc(s.prov)}</small></td><td class="num">${s.went.length || NO}</td><td class="gap o2">${esc(s.sales.join(", "))}</td><td class="gap">${s.went.length ? esc([...new Set(s.went.map((v) => dShort(v.date)))].join(", ")) : NO}</td><td class="o2">${s.miss ? `<span class="am">${s.miss} ครั้ง</span>` : NO}</td></tr>`).join("")}</tbody></table>`;
  }
  function dialog(title, sub, body) {
    const d = document.createElement("dialog");
    d.className = "rx-dlg";
    d.innerHTML = `<header><div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ""}</div><button type="button" class="x" data-x aria-label="ปิด">${IC.x}</button></header><div class="in">${body}</div>`;
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.closest("[data-x]")) return d.close();
      const b = e.target.closest("[data-act]");
      if (b) { d.close(); act(b.dataset.act, b.dataset.v, b); }
    });
    d.addEventListener("close", () => d.remove());
    document.body.append(d);
    d.showModal();
  }

  // ---------- ตรวจทริป ----------
  function tripHTML(t) {
    const cost = S.row === "cost";
    if (!cost && !curRow()) S.row = (t.rows.find((r) => r.q?.status === "open" && r.q.last_side === "sale") || t.rows.find((r) => r.miss && r.q?.status !== "resolved") || t.rows.find((r) => r.name) || {}).key || "";
    let prev = "";
    const body = t.rows.map((r) => {
      const first = r.date !== prev; prev = r.date;
      const q = r.q?.status === "open" ? `<span class="ask" title="${r.q.last_side === "sale" ? "เซลตอบแล้ว" : "รอเซลตอบ"}">${IC.chat}</span>` : "";
      const rep = r.group ? (r.moved ? `<span title="เข้าจริง ${dShort(r.moved)}">${dShort(r.moved)}</span>` : YES) : r.miss ? '<span class="am">ไม่มี</span>' : NO;
      const cls = `${first ? "first " : ""}${r.key === S.row ? "is-sel" : ""}`;
      return `<tr class="${cls}" ${r.name ? openAttr("row", r.key) : ""}><td class="d">${first ? dShort(r.date) : ""}</td><td class="shop">${r.name ? esc(r.name) + q : `<span class="no">${esc(r.note || "ไม่ได้ระบุร้าน")}</span>`}</td><td class="o2">${esc(r.prov)}</td><td class="c">${r.plan ? YES : NO}</td><td class="c">${r.clear ? YES : NO}</td><td class="c">${rep}</td></tr>`;
    }).join("");
    const doc = (type, list, name) => (list.length ? `<button type="button" class="rx-btn" data-act="doc" data-v="${type}">${name}</button>` : "");
    const c = [t.planCost && `เบิกล่วงหน้า ${money(t.planCost.total)}`, t.realCost && `ใช้จริง ${money(t.realCost.total)}`, t.planCost && t.realCost && (t.over > 0 ? `<span class="am">เกิน ${money(t.over)}</span>` : t.over < 0 ? `เหลือ ${money(-t.over)}` : "พอดี")].filter(Boolean).join(" · ");
    return `<div class="rx-bar is-trip"><button type="button" class="rx-btn is-ic" data-act="back" aria-label="กลับไปภาพรวมทีม">${IC.back}</button>
      <div class="rx-ti"><h2>${esc(saleName(t.sale))}</h2><p>${t.none ? `ไม่มีใบแผน · ${dRange(t.start, t.end)}` : `ทริป ${dRange(t.start, t.end)}`}${t.review ? ` · ตรวจแล้วโดย ${esc(t.review.reviewed_name)}` : ""}</p></div><span class="sp"></span>
      ${doc("plan", t.plans, "ดูใบแผน")}${doc("actual", t.actuals, "ดูใบเคลียร์")}
      ${t.review ? '<button type="button" class="rx-btn" data-act="review" data-v="0">ยกเลิกตรวจแล้ว</button>' : `<button type="button" class="rx-btn is-main" data-act="review" data-v="1"${S.sqlOk ? "" : " disabled"}>${IC.check}ตรวจแล้ว</button>`}</div>
      <div class="rx-2${S.open ? " is-open" : ""}"><section class="rx-card rx-main">${t.rows.length ? `<div class="rx-scroll" data-keep="trip"><table class="rx-t rx-m"><colgroup><col style="width:15%"><col><col class="o2" style="width:17%"><col style="width:12%"><col style="width:13%"><col style="width:15%"></colgroup><thead><tr><th>วันที่</th><th>ร้าน</th><th class="o2">จังหวัด</th><th class="c">ใบแผน</th><th class="c">ใบเคลียร์</th><th class="c">รายงาน</th></tr></thead><tbody>${body}</tbody></table></div>` : '<div class="rx-scroll"><div class="rx-msg">ไม่มีใบแผน ใบเคลียร์ และรายงานในช่วงนี้</div></div>'}
        <div class="rx-foot"><span>${c || "ไม่มีข้อมูลค่าใช้จ่าย"}</span><span class="sp"></span>${c || !t.rows.length ? `<button type="button" class="rx-link" data-act="cost">${c ? "ดูค่าใช้จ่าย" : "สอบถามเซล"}</button>` : ""}</div></section>
      <section class="rx-card rx-side">${cost || !t.rows.length ? costPanel(t) : curRow() ? rowPanel(t, curRow()) : '<div class="rx-msg">แตะร้านเพื่อดูรายละเอียด</div>'}</section></div>`;
  }
  const narrowBack = '<button type="button" class="rx-btn is-ic only-narrow" data-act="close-side" aria-label="กลับไปรายการ">' + IC.back + "</button>";
  const askBox = (k, ph, actName, main) => `<div class="rx-pf"><textarea rows="1" maxlength="2000" data-k="${esc(k)}" placeholder="${esc(ph)}" aria-label="${esc(ph)}"></textarea><button type="button" class="rx-btn${main ? " is-main" : ""}" data-act="${actName}">ส่ง</button></div>`;
  const chips = (list) => `<div class="rx-f"><span>คำถามที่ใช้บ่อย</span><div class="rx-chips">${list.map((x) => `<button type="button" data-act="chip" data-v="${esc(x)}">${esc(x)}</button>`).join("")}</div></div>`;
  const solved = (q) => (q ? (q.status === "open" ? `<button type="button" class="rx-btn is-sm" data-act="resolve" data-v="${q.id}">แก้ไขแล้ว</button>` : '<span class="rx-tag is-done">แก้ไขแล้ว</span>') : "");

  function rowPanel(t, r) {
    const g = r.group, clear = t.clearRows.filter((c) => c.date === (r.moved || r.date) && c.route);
    const where = [r.plan && "ใบแผน", r.clear && "ใบเคลียร์"].filter(Boolean).join("และ");
    const why = r.date >= today() ? "ยังไม่ถึงวันเข้าร้าน หรือเซลยังไม่ได้ส่งรายงาน" : where ? `อยู่ใน${where} แต่ไม่มีรายงานเข้าร้าน` : "ไม่มีรายงานเข้าร้าน";
    const info = [r.moved && ["เข้าจริงคนละวันกับแผน", `แผน ${dShort(r.date)} · เข้าจริง ${dShort(r.moved)}`], r.note && ["หมายเหตุในใบแผน", r.note], !g && clear.length && ["ใบเคลียร์วันนี้เขียนว่า", clear.map((c) => c.route + (c.note ? ` (${c.note})` : "")).join("\n")]].filter(Boolean);
    return `<div class="rx-ph">${narrowBack}<div class="rx-ti"><h2>${esc(r.name)}</h2><p>${esc([r.prov, dShort(r.moved || r.date)].filter(Boolean).join(" · "))}${g?.submitted_at ? ` · ส่ง ${dTime(g.submitted_at)}` : ""}</p></div>${solved(r.q)}${g && !g.manager_acknowledged ? '<button type="button" class="rx-btn is-sm" data-act="ack-row">อ่านแล้ว</button>' : ""}</div>
      <div class="rx-pb" data-keep="side-${esc(r.key)}">${g ? reportBody(g) : `<div class="rx-f"><p>${why}</p></div>`}
      ${info.map(([a, b]) => `<div class="rx-f"><span>${a}</span><p>${esc(b)}</p></div>`).join("")}
      <div id="rxTalk"></div>${!g && !r.q && S.sqlOk ? chips(["ได้เข้าร้านนี้ไหม", "ช่วยส่งรายงานย้อนหลัง", "เปลี่ยนแผนเพราะอะไร"]) : ""}</div>
      ${g && r.q?.status !== "open" ? askBox(`c-${g.key}`, `เขียนความเห็นถึง${saleName(t.sale)}`, "comment-row") : S.sqlOk ? askBox(`q-${t.key}-${r.key}`, r.q ? "ตอบกลับ" : `ถาม${saleName(t.sale)}เรื่องร้านนี้`, "ask", !r.q) : ""}`;
  }
  function costPanel(t) {
    const p = t.planCost, a = t.realCost, v = (c, k) => (c ? money(c[k]) : "–");
    const line = (n, k, u, unit) => `<tr><td>${n}${u ? `<small>แผน ${p ? money(p[u]) : "–"} · จริง ${a ? money(a[u]) : "–"} ${unit}</small>` : ""}</td><td>${v(p, k)}</td><td>${v(a, k)}</td></tr>`;
    const sum = !p || !a ? (t.hasPlan && !a ? "ยังไม่มีใบเคลียร์" : "") : t.over > 0 ? `ใช้เกินที่เบิก ${money(t.over)} บาท` : t.over < 0 ? `เหลือคืนบริษัท ${money(-t.over)} บาท` : "ใช้พอดีกับที่เบิก";
    return `<div class="rx-ph">${narrowBack}<div class="rx-ti"><h2>${p || a ? "ค่าใช้จ่ายทริป" : "สอบถามเรื่องทริป"}</h2><p>${sum || "ไม่มีข้อมูลค่าใช้จ่าย"}</p></div>${solved(t.costQ)}</div>
      <div class="rx-pb" data-keep="cost">${p || a ? `<table class="rx-cost"><thead><tr><th>รายการ</th><th>เบิกล่วงหน้า</th><th>ใช้จริง</th></tr></thead><tbody>${line("เบี้ยเลี้ยง", "allow", "days", "วัน")}${line("ที่พัก", "hotel", "nights", "คืน")}${line("อื่น ๆ", "other")}${line("รวม", "total")}</tbody></table>` : ""}
      <div id="rxTalk"></div>${!t.costQ && S.sqlOk ? chips(t.empty ? ["ช่วยส่งใบแผนการเดินทาง", "ช่วงนี้ไปที่ไหนบ้าง"] : !a ? ["ช่วยส่งใบเคลียร์ค่าใช้จ่าย"] : ["ใช้เกินเพราะอะไร", "ช่วยแนบใบเสร็จเพิ่ม"]) : ""}</div>
      ${S.sqlOk ? askBox(`q-${t.key}-cost`, t.costQ ? "ตอบกลับ" : `ถาม${saleName(t.sale)}`, "ask", !t.costQ) : ""}`;
  }
  function reportBody(g) {
    const prod = g.products.map((p) => {
      const a = Object.values(p.attributes || {}).filter(Boolean).concat(p.quantity ? [`${money(p.quantity)} ชิ้น`] : []);
      return `<p>${esc(productsMap[p.product_id] || "ไม่พบชื่อสินค้า")}${a.length ? ` <i>${esc(a.join(" · "))}</i>` : ""}</p>`;
    }).join("");
    return `<div class="rx-f"><span>รายละเอียดการเข้าพบ</span><p>${g.note ? esc(g.note) : "ไม่ได้เขียนรายละเอียด"}</p></div>
      ${prod || g.product_interest ? `<div class="rx-f2">${prod ? `<div class="rx-f"><span>สินค้าที่ร้านขาย</span>${prod}</div>` : ""}${g.product_interest ? `<div class="rx-f"><span>สินค้าที่ร้านอยากได้</span><p>${esc(g.product_interest)}</p></div>` : ""}</div>` : ""}`;
  }

  // ---------- ความเห็นในรายงาน + ถาม-ตอบ ----------
  function drawTalk() {
    const box = $("rxTalk");
    if (!box) return;
    let g = null, q = null, sale = "";
    if (S.mode === "read") { g = curGroup(); sale = g?.sale_id; }
    else { const t = curTrip(), r = S.row === "cost" ? null : curRow(); sale = t.sale; g = r?.group; q = r ? r.q : t.costQ; }
    const key = g?.key || "";
    const put = (cs) => {
      const all = [
        ...cs.map((c) => ({ at: c.created_at, lead: String(c.manager_id) !== String(sale), name: c.profiles?.display_name || "ผู้ใช้", text: c.comment || "", id: c.id, mine: localUser && (localUser.id === c.manager_id || ["admin", "executive"].includes(localUser.role)) })),
        ...msgsOf(q).map((m) => ({ at: m.created_at, lead: m.side === "lead", name: m.author_name, text: m.body })),
      ].sort((a, b) => new Date(a.at) - new Date(b.at));
      box.innerHTML = all.map((m) => {
        const re = /^↳ ตอบกลับ [^\n]*\n/.exec(m.text);
        return `<div class="rx-say${m.lead ? " is-lead" : ""}"><small>${esc(m.name)} · ${dTime(m.at)}</small>${re ? `<em>${esc(re[0].trim())}</em>` : ""}<p>${esc(re ? m.text.slice(re[0].length) : m.text)}</p>${m.id && m.mine ? `<div class="act"><button type="button" data-act="c-edit" data-v="${esc(m.id)}">แก้ไข</button><button type="button" data-act="c-del" data-v="${esc(m.id)}">ลบ</button></div>` : ""}</div>`;
      }).join("");
      box.style.cssText = all.length ? "display:flex;flex-direction:column;gap:10px" : "display:none";
    };
    put(S.talk?.key === key && key ? S.talk.list : []);
    if (!g || S.talk?.key === key) return;
    S.talk = { key, list: [] };
    db().from("report_comments").select("id, comment, created_at, report_id, manager_id, profiles(display_name, role)").in("report_id", g.reportIds).order("created_at", { ascending: true }).then(({ data, error }) => {
      if (S.talk?.key !== key) return;
      if (error) { console.error("report_comments:", error); S.talk = null; showToast("โหลดความเห็นไม่สำเร็จ"); return; }
      const seen = new Set();
      S.talk.list = (data || []).filter((c) => { const k = `${c.created_at}__${c.comment}`; return !seen.has(k) && seen.add(k); });
      if (S.talk.list.length) { drawTalk(); }
    });
  }

  // =====================================================
  // อ่านรายงาน
  // =====================================================
  const readBase = () => groupedReports.filter((g) => !S.read.sale || String(g.sale_id) === S.read.sale);
  function readList() {
    const f = S.read.filter, q = S.read.q.trim().toLowerCase();
    return readBase().filter((g) => {
      if (f === "unread" && g.manager_acknowledged && g.key !== S.read.key) return false; // เพิ่งกดอ่าน → ยังไม่หายไปจากตา
      if (f === "comment" && !getGroupCommentCount(g)) return false;
      return !q || [shopName(g.shop_id), shopProv(g.shop_id), saleName(g.sale_id), g.note, g.product_interest, ...g.products.map((p) => productsMap[p.product_id])].join(" ").toLowerCase().includes(q);
    }).sort((a, b) => { const x = groupDay(a), y = groupDay(b); return x === y ? new Date(b.submitted_at || 0) - new Date(a.submitted_at || 0) : x < y ? 1 : -1; });
  }
  const curGroup = () => groupedReports.find((g) => g.key === S.read.key);

  function readHTML() {
    const base = readBase(), list = S.loading ? [] : readList();
    if (!S.loading && !list.some((g) => g.key === S.read.key)) { S.read.key = list[0]?.key || ""; S.read.open = false; }
    const people = () => {
      const m = new Map(Object.values(profilesMap).filter((p) => p.role === "sales" && !S.inactive.has(p.id)).map((p) => [String(p.id), { n: 0, un: 0 }]));
      groupedReports.forEach((g) => { const k = String(g.sale_id), x = m.get(k) || { n: 0, un: 0 }; x.n++; if (!g.manager_acknowledged) x.un++; m.set(k, x); });
      return [...m].sort((a, b) => !!b[1].n - !!a[1].n || saleName(a[0]).localeCompare(saleName(b[0]), "th"));
    };
    const salePop = () => `<button type="button" data-act="r-sale" data-v="" class="${S.read.sale ? "" : "on"}"><span>ทุกคน</span><small>${groupedReports.length} รายงาน</small></button>${people().map(([id, x]) => `<button type="button" data-act="r-sale" data-v="${esc(id)}" class="${S.read.sale === id ? "on" : x.n ? "" : "dim"}"><span>${esc(saleName(id))}</span>${x.un ? `<small class="n">ยังไม่อ่าน ${x.un}</small>` : ""}<small>${x.n} รายงาน</small></button>`).join("")}`;
    const docs = () => [["table", "ตารางรายงานรายเซล"], ["round", "เอกสารที่เซลส่งบัญชี"], ["plans", "แผนเดินทางของทีม"], ["costs", "เคลียร์ค่าใช้จ่ายของทีม"], ["csv", "ส่งออก Excel (CSV)"]].map(([v, n]) => `<button type="button" data-act="docs" data-v="${v}"><span>${n}</span></button>`).join("");
    const g = curGroup();
    return `<div class="rx-bar">${periodMenu()}${menuBtn("sale", S.read.sale ? saleName(S.read.sale) : "เซลทุกคน", salePop)}
      ${seg("r-filter", [["all", "ทั้งหมด", base.length], ["unread", "ยังไม่อ่าน", base.filter((x) => !x.manager_acknowledged).length], ["comment", "มีความเห็น", base.filter((x) => getGroupCommentCount(x)).length]], S.read.filter, "is-status")}
      ${findBox("ค้นหาร้าน จังหวัด สินค้า", S.read.q)}${menuBtn("docs", "เอกสาร", docs, true)}</div>
      <div class="rx-2 is-read${S.read.open ? " is-open" : ""}"><section class="rx-card rx-main"><div class="rx-scroll" data-keep="read" id="rxList">${S.loading ? loadingHTML : readItems(list)}</div></section>
      <section class="rx-card rx-side" id="rxSide">${!S.loading && g ? readPanel(g) : `<div class="rx-msg">${S.loading ? "" : "ไม่มีรายงานให้อ่าน"}</div>`}</section></div>`;
  }
  function readItems(list) {
    if (!list.length) return `<div class="rx-msg">${groupedReports.length ? "ไม่พบรายงานที่ตรงกับตัวกรอง" : "ไม่มีรายงานในช่วงนี้"}</div>`;
    let prev = "";
    return list.slice(0, S.read.limit).map((g) => {
      const d = groupDay(g), n = getGroupCommentCount(g), at = g.submitted_at ? new Date(g.submitted_at) : null;
      const head = d === prev ? "" : `<div class="rx-dayh">${d === today() ? "วันนี้ " : d === addDays(today(), -1) ? "เมื่อวาน " : ""}${dShort(d)}</div>`;
      prev = d;
      const end = getGroupUnreadReplyCount(g) ? '<em class="new">เซลตอบกลับ</em>' : n ? `<em>${IC.chat}${n}</em>` : `<em>${at ? (iso(at) === d ? dTime(at).slice(-5) : "ส่ง " + dShort(iso(at)).replace(/^\S+ /, "")) : ""}</em>`;
      return `${head}<button type="button" class="rx-r${g.manager_acknowledged ? "" : " un"}${g.key === S.read.key ? " is-sel" : ""}" data-act="r-open" data-v="${esc(g.key)}"><i${g.manager_acknowledged ? "" : ' role="img" aria-label="ยังไม่อ่าน"'}></i><span style="min-width:0"><b>${esc(shopName(g.shop_id))}</b><small>${esc([saleName(g.sale_id), shopProv(g.shop_id)].filter(Boolean).join(" · "))}</small></span>${end}</button>`;
    }).join("") + (list.length > S.read.limit ? `<button type="button" class="rx-btn rx-more" data-act="r-more">แสดงเพิ่ม (เหลือ ${list.length - S.read.limit})</button>` : "");
  }
  function readPanel(g) {
    return `<div class="rx-ph">${narrowBack}<div class="rx-ti"><h2>${esc(shopName(g.shop_id))}</h2><p>${esc([saleName(g.sale_id), shopProv(g.shop_id), dShort(groupDay(g))].filter(Boolean).join(" · "))}${g.submitted_at ? ` · ส่ง ${dTime(g.submitted_at)}` : ""}</p></div></div>
      <div class="rx-pb" data-keep="rp-${esc(g.key)}">${reportBody(g)}<div id="rxTalk"></div></div>
      <div class="rx-pf"><textarea rows="1" maxlength="2000" data-k="c-${esc(g.key)}" placeholder="เขียนความเห็นถึง${esc(saleName(g.sale_id))}" aria-label="เขียนความเห็น"></textarea><button type="button" class="rx-btn" data-act="comment">ส่ง</button><button type="button" class="rx-btn is-main" data-act="next">${IC.check}${g.manager_acknowledged ? "ไปร้านถัดไป" : "อ่านแล้ว ไปร้านถัดไป"}</button></div>`;
  }
  function openGroup(key, show = true) {
    S.read.key = key; S.read.open = show;
    const g = curGroup();
    if (g && getGroupUnreadReplyCount(g)) markRepliesAsRead(g.reportIds);
    render();
    document.querySelector(".rx-r.is-sel")?.scrollIntoView({ block: "nearest" });
  }

  // =====================================================
  // บันทึก
  // =====================================================
  async function ack(g) {
    const { error } = await db().from("reports").update({ manager_acknowledged: true, acknowledged_by: localUser.id, acknowledged_at: new Date().toISOString() }).in("id", g.reportIds);
    if (error) throw error;
    [...groupedReports, ...S.tripGroups].forEach((x) => { if (x.key === g.key) x.manager_acknowledged = true; });
    allReports.forEach((r) => { if (g.reportIds.includes(r.id)) r.manager_acknowledged = true; });
  }
  const textOf = () => document.querySelector("#rx textarea[data-k]");
  async function sendComment(g) {
    const x = textOf(), text = x.value.trim();
    if (!text) { showToast("ยังไม่ได้พิมพ์ข้อความ"); x.focus(); return false; }
    const { error } = await db().from("report_comments").insert([{ report_id: g.reportIds[0], manager_id: localUser.id, comment: text, created_at: new Date().toISOString() }]);
    if (error) throw error;
    commentCountsMap[g.reportIds[0]] = (commentCountsMap[g.reportIds[0]] || 0) + 1;
    x.value = ""; delete S.draft[x.dataset.k]; S.talk = null;
    return true;
  }
  async function rpc(name, args) {
    const { data, error } = await db().rpc(name, args);
    if (error) throw missingSql(error) ? new Error("ต้องรันไฟล์ 026_trip_questions.sql ใน Supabase ก่อน") : error;
    return data;
  }
  async function refreshTrips() { if (await loadTrips()) render(); }
  async function sendAsk() {
    const t = curTrip(), cost = S.row === "cost" || !t.rows.length, r = cost ? null : curRow(), x = textOf(), text = x.value.trim();
    if (!text) { showToast("ยังไม่ได้พิมพ์ข้อความ"); x.focus(); return; }
    await rpc("trip_ask", { p_sale: t.sale, p_start: t.start, p_end: t.end, p_topic: cost ? "cost" : "shop", p_date: r?.date || null, p_shop_id: r?.shopId ? String(r.shopId) : null, p_shop_name: r?.name || "", p_body: text });
    x.value = ""; delete S.draft[x.dataset.k];
    showToast(`ส่งถึง${saleName(t.sale)}แล้ว`);
    await refreshTrips();
  }

  // =====================================================
  // Export
  // =====================================================
  const yn = (v) => (v ? "มี" : "–");
  const SHEETS = {
    day() {
      const { sales, days, cell } = dayMatrix();
      return { name: "รายวัน", cols: [["เซล", 20], ...days.map((d) => [dShort(d), 24])], rows: sales.map((s) => [saleName(s), ...days.map((d) => { const c = cell(s, d); return c ? [c.prov.join(", "), ...c.went, ...c.miss.map((x) => `${x} (ไม่มีรายงาน)`), ...c.plan.map((x) => `${x} (ตามแผน)`)].filter(Boolean).join("\n") : ""; })]) };
    },
    trip() {
      const rows = [];
      S.trips.forEach((t) => {
        const days = [...new Set([...t.rows.map((r) => r.date), ...t.rows.map((r) => r.moved).filter(Boolean), ...t.clearRows.map((r) => r.date)])].sort();
        days.forEach((d) => {
          const p = t.planRows.filter((r) => r.date === d), c = t.clearRows.filter((r) => r.date === d), at = t.rows.filter((r) => r.date === d);
          const j = (a, s = "\n") => a.filter(Boolean).join(s);
          rows.push([saleName(t.sale), dRange(t.start, t.end), dShort(d), j(p.map((r) => r.from), ", "), j(p.map((r) => r.to), ", "), j(at.filter((r) => r.plan && r.name).map((r) => r.name)), j(p.map((r) => r.note)), j(c.map((r) => r.route)), j(c.map((r) => r.note)), j(t.rows.filter((r) => r.group && (r.moved || r.date) === d).map((r) => r.name)), j(at.filter((r) => r.miss).map((r) => r.name))]);
        });
      });
      return { name: "เปิด–ปิดทริป", cols: [["เซล", 18], ["ทริป", 18], ["วันที่", 12], ["แผน: จาก", 14], ["แผน: ไป", 14], ["แผน: ร้าน", 26], ["แผน: หมายเหตุ", 22], ["ใบเคลียร์: เส้นทาง / ร้าน", 36], ["ใบเคลียร์: หมายเหตุ", 22], ["ร้านที่มีรายงาน", 26], ["ร้านที่ไม่มีรายงาน", 26]], rows };
    },
    cost() {
      const v = (c, k) => (c ? c[k] : "");
      return { name: "ค่าใช้จ่าย", cols: [["เซล", 18], ["ทริป", 18], ["แผน: เบี้ยเลี้ยง", 14, 1], ["แผน: ที่พัก", 12, 1], ["แผน: อื่น ๆ", 12, 1], ["เบิกล่วงหน้ารวม", 15, 1], ["จริง: เบี้ยเลี้ยง", 14, 1], ["จริง: ที่พัก", 12, 1], ["จริง: อื่น ๆ", 12, 1], ["ใช้จริงรวม", 13, 1], ["ส่วนต่าง (จริง − เบิก)", 18, 1], ["สรุป", 22]],
        rows: S.trips.filter((t) => !t.none).map((t) => { const p = t.planCost, a = t.realCost; return [saleName(t.sale), dRange(t.start, t.end), v(p, "allow"), v(p, "hotel"), v(p, "other"), v(p, "total"), v(a, "allow"), v(a, "hotel"), v(a, "other"), v(a, "total"), p && a ? t.over : "", !a ? "ยังไม่ส่งใบเคลียร์" : !p ? "ไม่มียอดเบิกล่วงหน้า" : t.over > 0 ? "ต้องเบิกเพิ่ม" : t.over < 0 ? "ต้องคืนบริษัท" : "พอดี"]; }) };
    },
    sale(list = S.trips) {
      return { name: "เทียบเซล", cols: [["เซล", 18], ["ทริป", 18], ["ใบแผน", 9], ["ใบเคลียร์", 10], ["วันที่ออกตลาด", 13, 1], ["มีรายงาน (ร้าน)", 14, 1], ["ไม่มีรายงาน (ร้าน)", 16, 1], ["เข้านอกแผน (ร้าน)", 16, 1], ["เบิกล่วงหน้า", 13, 1], ["ใช้จริง", 13, 1], ["เรื่องที่ต้องดู", 34], ["สถานะ", 15]],
        rows: list.map((t) => [saleName(t.sale), t.none ? "ไม่มีทริป" : dRange(t.start, t.end), yn(t.hasPlan), yn(t.hasClear), new Set(t.rows.filter((r) => r.group).map((r) => r.moved || r.date)).size, t.done, t.missing, t.hasPlan ? t.rows.filter((r) => r.group && !r.plan).length : "", t.planCost ? t.planCost.total : "", t.realCost ? t.realCost.total : "", t.issues.join(" · "), t.none && t.status === "going" ? "ยังไม่มีแผน" : STATUS[t.status][0]]) };
    },
    shop() {
      const q = S.view === "shop" ? S.find.trim().toLowerCase() : "";
      return { name: "ตามร้าน", cols: [["ร้าน", 30], ["จังหวัด", 16], ["เข้า (ครั้ง)", 11, 1], ["ไม่มีรายงาน (ครั้ง)", 16, 1], ["เซล", 26], ["ใครเข้าวันไหน", 40]], rows: shopRows().filter((s) => !q || `${s.name} ${s.prov} ${s.sales.join(" ")}`.toLowerCase().includes(q)).map((s) => [s.name, s.prov, s.went.length, s.miss, s.sales.join(", "), s.went.map((v) => `${dShort(v.date)} ${saleName(v.sale)}`).join("\n")]) };
    },
    all() {
      const rows = [];
      S.trips.forEach((t) => t.rows.forEach((r) => {
        if (!r.name) return;
        const g = r.group;
        rows.push([dFull(r.date), saleName(t.sale), r.name, r.prov, yn(r.plan), yn(r.clear), g ? "มี" : r.miss ? "ไม่มี" : "–", g ? dFull(r.moved || r.date) : "", g?.note || "", g ? g.products.map((p) => productsMap[p.product_id]).filter(Boolean).join(", ") : "", g?.product_interest || "", g ? (g.manager_acknowledged ? "อ่านแล้ว" : "ยังไม่อ่าน") : "", msgsOf(r.q).map((m) => `${m.author_name}: ${m.body}`).join("\n")]);
      }));
      return { name: "รายการทั้งหมด", cols: [["วันที่", 12], ["เซล", 18], ["ร้าน", 28], ["จังหวัด", 15], ["ใบแผน", 9], ["ใบเคลียร์", 10], ["รายงาน", 10], ["วันที่เข้าจริง", 13], ["รายละเอียดการเข้าพบ", 44], ["สินค้าที่ร้านขาย", 28], ["สินค้าที่ร้านอยากได้", 26], ["หัวหน้าอ่าน", 12], ["ถาม-ตอบ", 36]], rows };
    },
  };
  const viewSheet = () => (S.view === "sale" ? SHEETS.sale(S.trips.filter((t) => inStatus(t, S.status))) : SHEETS[S.view]());
  const periodText = () => (activeTripRound ? `รอบทริป ${tripRoundLabel(activeTripRound.key)}` : dRange(S.from, S.to));

  function loadExcel() {
    if (window.ExcelJS) return Promise.resolve();
    return new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
      s.onload = ok; s.onerror = () => { s.remove(); no(new Error("โหลดตัวสร้าง Excel ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่")); };
      document.head.append(s);
    });
  }
  async function exportXlsx(which) {
    const sheets = which === "all" ? ["day", "trip", "cost", "sale", "shop", "all"].map((k) => SHEETS[k]()) : [viewSheet()];
    if (!sheets.some((s) => s.rows.length)) return showToast("ไม่มีข้อมูลในช่วงนี้");
    await loadExcel();
    const wb = new ExcelJS.Workbook();
    sheets.forEach((s) => {
      const ws = wb.addWorksheet(s.name, { views: [{ state: "frozen", xSplit: 1, ySplit: 2 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
      ws.columns = s.cols.map(([, width]) => ({ width }));
      ws.addRow([`${s.name} · ${periodText()}`]).font = { bold: true, size: 13 };
      const head = ws.addRow(s.cols.map((c) => c[0]));
      head.eachCell((c, i) => { c.font = { bold: true }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } }; c.border = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } }; c.alignment = { vertical: "middle", wrapText: true, horizontal: s.cols[i - 1][2] ? "right" : "left" }; });
      s.rows.forEach((r) => {
        ws.addRow(r).eachCell({ includeEmpty: true }, (c, i) => {
          c.alignment = { vertical: "top", wrapText: true, horizontal: s.cols[i - 1]?.[2] ? "right" : "left" };
          c.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
          if (typeof c.value === "number") c.numFmt = "#,##0.##".replace(/\.##$/, Number.isInteger(c.value) ? "" : ".00");
        });
      });
      if (s.rows.length) ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: s.cols.length } };
    });
    const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url; a.download = `visit-report_${S.from}_${S.to}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showToast("ดาวน์โหลด Excel แล้ว");
  }
  function printView() {
    const s = viewSheet();
    if (!s.rows.length) return showToast("ไม่มีข้อมูลในช่วงนี้");
    const w = window.open("", "_blank");
    if (!w) return showToast("เบราว์เซอร์กันหน้าต่างใหม่ไว้ อนุญาตแล้วลองอีกครั้ง");
    const table = (idx) => `<table><thead><tr>${idx.map((i) => `<th class="${s.cols[i][2] ? "n" : ""}">${esc(s.cols[i][0])}</th>`).join("")}</tr></thead><tbody>${s.rows.map((r) => `<tr>${idx.map((i) => `<td class="${s.cols[i][2] ? "n" : ""}">${esc(typeof r[i] === "number" ? money(r[i]) : r[i])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    const all = s.cols.map((_, i) => i), parts = [];
    if (S.view === "day") for (let i = 1; i < all.length; i += 7) parts.push([0, ...all.slice(i, i + 7)]); else parts.push(all); // รายวัน: หน้าละ 7 วัน
    w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(s.name)} ${esc(periodText())}</title><link href="https://fonts.googleapis.com/css2?family=Kanit:wght@400;500&display=swap" rel="stylesheet"><style>
      @page{size:A4 landscape;margin:10mm}body{font:11px/1.45 Kanit,sans-serif;color:#0F172A;margin:0}h1{font-size:15px;font-weight:500;margin:0 0 8px}
      table{width:100%;border-collapse:collapse}section+section{break-before:page}th,td{border:1px solid #CBD5E1;padding:4px 6px;text-align:left;vertical-align:top;white-space:pre-line}th{background:#F1F5F9;font-weight:500}.n{text-align:right}tr{break-inside:avoid}</style></head>
      <body>${parts.map((p) => `<section><h1>รายงานเข้าร้าน · ${esc(s.name)} · ${esc(periodText())}</h1>${table(p)}</section>`).join("")}</body></html>`);
    w.document.close();
    const go = () => { w.focus(); w.print(); };
    (w.document.fonts?.ready || Promise.resolve()).then(() => setTimeout(go, 300));
  }

  // =====================================================
  // การกด
  // =====================================================
  const busy = (btn, fn) => {
    if (btn?.classList.contains("ea-busy")) return;
    window.eaBusy?.on(btn);
    return Promise.resolve().then(fn).catch((e) => { console.error(e); showToast("ไม่สำเร็จ: " + (e.message || e)); }).finally(() => window.eaBusy?.off(btn));
  };
  function reload(fn) { S.loading = true; S.error = ""; S.menu = ""; S.trip = ""; S.row = ""; S.open = false; S.talk = null; S.read.limit = 80; fn(); render(); }

  const ACT = {
    mode: (v) => { S.mode = v; S.menu = ""; S.talk = null; render(); },
    menu: (v) => { S.menu = S.menu === v ? "" : v; render(); if (S.menu) document.querySelector(".rx-pop button")?.focus({ preventScroll: true }); },
    reload: () => reload(loadReports),
    preset: (v) => reload(() => { clearTripRound(); S.label = PRESET.find((p) => p[0] === v)[1]; setQuickRange(v); }),
    dates: () => {
      let a = $("rxFrom").value, b = $("rxTo").value;
      if (!a || !b) return showToast("เลือกวันที่ให้ครบก่อน");
      if (a > b) [a, b] = [b, a];
      if (addDays(a, 99) < b) return showToast("เลือกได้ไม่เกิน 100 วัน");
      reload(() => setDates(a, b));
    },
    view: (v) => { S.view = v; S.menu = ""; render(); },
    status: (v) => { S.status = v; render(); },
    trip: (v) => { S.trip = v; S.row = ""; S.open = false; S.talk = null; render(); },
    cell: (v, b) => { S.trip = v; S.row = b.dataset.r; S.open = true; S.talk = null; if (!curRow()?.name) { S.row = ""; S.open = false; } render(); document.querySelector(".rx-m tr.is-sel")?.scrollIntoView({ block: "nearest" }); },
    shop: (v) => {
      const s = shopRows().find((x) => x.key === v);
      if (s) dialog(s.name, s.prov, s.visits.map((x) => `<button type="button" data-act="cell" data-v="${esc(x.trip)}" data-r="${esc(x.row)}"><span>${dShort(x.date)} · ${esc(saleName(x.sale))}</span><small class="${x.ok ? "" : "am"}">${x.ok ? "มีรายงาน" : "ไม่มีรายงาน"}</small></button>`).join(""));
    },
    back: () => { S.trip = ""; S.open = false; S.talk = null; render(); },
    "close-side": () => { S.open = S.read.open = false; render(); },
    row: (v) => { S.row = v; S.open = true; S.talk = null; render(); },
    cost: () => { S.row = "cost"; S.open = true; S.talk = null; render(); },
    doc: (v) => {
      const list = v === "plan" ? curTrip().plans : curTrip().actuals;
      if (list.length === 1) return viewFormDetail(v, list[0].id);
      dialog(v === "plan" ? "ใบแผนการเดินทาง" : "ใบเคลียร์ค่าใช้จ่าย", "", list.map((x) => `<button type="button" data-act="doc1" data-v="${v}|${esc(x.id)}"><span>${esc(x.doc_no || dRange(day(x.start_date), day(x.end_date)))}</span></button>`).join(""));
    },
    doc1: (v) => viewFormDetail(...v.split("|")),
    chip: (v) => { const x = textOf(); x.value = v; grow(x); x.focus(); },
    ask: (v, b) => busy(b, sendAsk),
    resolve: (v, b) => busy(b, async () => { await rpc("trip_resolve", { p_id: v, p_done: true }); showToast("ปิดเรื่องแล้ว"); await refreshTrips(); }),
    review: (v, b) => busy(b, async () => {
      const t = curTrip();
      await rpc("trip_review", { p_sale: t.sale, p_start: t.start, p_end: t.end, p_done: v === "1" });
      showToast(v === "1" ? "ตรวจทริปแล้ว" : "ยกเลิกตรวจแล้ว");
      if (v === "1") { S.trip = ""; S.open = false; S.talk = null; }
      await refreshTrips();
    }),
    "ack-row": (v, b) => busy(b, async () => { await ack(curRow().group); showToast("อ่านแล้ว"); render(); }),
    "comment-row": (v, b) => busy(b, async () => { if (await sendComment(curRow().group)) { showToast("ส่งความเห็นแล้ว"); render(); } }),
    "c-edit": (v) => editComment(v),
    "c-del": (v) => deleteComment(v),
    xlsx: (v, b) => busy(b, () => exportXlsx(v)).then(() => { S.menu = ""; render(); }),
    print: () => { S.menu = ""; render(); printView(); },
    "r-sale": (v) => { S.read.sale = v; S.read.key = ""; S.read.limit = 80; S.menu = ""; S.talk = null; render(); },
    "r-filter": (v) => { S.read.filter = v; S.read.key = ""; S.read.limit = 80; S.talk = null; render(); },
    "r-open": (v) => { S.talk = null; openGroup(v); },
    "r-more": () => { S.read.limit += 80; render(); },
    comment: (v, b) => busy(b, async () => { if (await sendComment(curGroup())) { showToast("ส่งความเห็นแล้ว"); render(); } }),
    next: (v, b) => busy(b, async () => {
      const g = curGroup(), x = textOf();
      const list = readList(), i = list.findIndex((y) => y.key === g.key);
      if (x.value.trim()) await sendComment(g);
      if (!g.manager_acknowledged) await ack(g);
      const n = list[i + 1];
      S.talk = null;
      if (n) { if (i + 1 >= S.read.limit) S.read.limit += 80; openGroup(n.key); } else { showToast("ถึงรายงานสุดท้ายแล้ว"); S.read.open = false; render(); }
    }),
    docs: (v) => {
      S.menu = ""; render();
      if (v === "round") return activeTripRound ? openTripRoundDocsModal() : (S.menu = "period", render(), showToast("เลือกรอบทริปก่อน แล้วเปิดเอกสารอีกครั้ง"));
      if (v === "plans") return openFormPlanOverviewModal();
      if (v === "costs") return openFormActualOverviewModal();
      if (v === "csv") { filteredGroups = readList(); return exportCSV(); }
      if (S.read.sale) return openSalesTableModal(S.read.sale);
      const ids = [...new Set(groupedReports.map((g) => String(g.sale_id)))].filter((id) => profilesMap[id]).sort((a, b) => saleName(a).localeCompare(saleName(b), "th"));
      if (!ids.length) return showToast("ไม่มีรายงานในช่วงนี้");
      dialog("ตารางรายงานรายเซล", "เลือกเซล", ids.map((id) => `<button type="button" data-act="table" data-v="${esc(id)}"><span>${esc(saleName(id))}</span><small>${groupedReports.filter((g) => String(g.sale_id) === id).length} รายงาน</small></button>`).join(""));
    },
    table: (v) => openSalesTableModal(v),
  };
  const act = (a, v, el) => ACT[a]?.(v, el);
  function setDates(a, b) {
    clearTripRound();
    dateStart = parseLocalDate(a); dateEnd = parseLocalDate(b, true);
    S.label = dRange(a, b);
    loadReports();
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("#rx [data-act], .rx-mode [data-act]");
    if (b && !b.disabled) return act(b.dataset.act, b.dataset.v, b);
    if (S.menu && !e.target.closest(".rx-pop") && e.target.isConnected) { S.menu = ""; render(); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && S.menu) { const m = S.menu; S.menu = ""; render(); document.querySelector(`[data-act="menu"][data-v="${m}"]`)?.focus(); }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("#rx tr[data-act]")) { e.preventDefault(); act(e.target.dataset.act, e.target.dataset.v, e.target); }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id !== "rxRound") return;
    const v = e.target.value;
    if (v) reload(() => { S.label = `รอบ ${tripRoundLabel(v, "short")}`; selectTripRound(v); });
    else ACT.preset("thisWeek");
  });
  let timer = 0;
  document.addEventListener("input", (e) => {
    if (e.target.matches("#rx textarea")) return grow(e.target);
    if (e.target.id !== "rxFind") return;
    const v = e.target.value;
    if (S.mode === "read") { S.read.q = v; S.read.limit = 80; } else S.find = v;
    clearTimeout(timer);
    timer = setTimeout(() => { // วาดเฉพาะรายการ ช่องค้นหาไม่ถูกแทนที่ (พิมพ์ไทยไม่หลุด)
      if (!$("rxList")) return;
      if (S.mode !== "read") { $("rxList").innerHTML = shopTable(); return; }
      const list = readList();
      if (!list.some((g) => g.key === S.read.key)) { S.read.key = list[0]?.key || ""; S.talk = null; }
      $("rxList").innerHTML = readItems(list);
      const g = curGroup();
      $("rxSide").innerHTML = g ? readPanel(g) : '<div class="rx-msg">ไม่มีรายงานให้อ่าน</div>';
      drawTalk();
    }, 200);
  });

  // =====================================================
  // จุดที่ reportTracker.js เรียก
  // =====================================================
  async function openFromLink() {
    const p = new URLSearchParams(location.search);
    if (p.get("sale") || p.get("filter")) {
      S.mode = "read"; S.read.sale = p.get("sale") || "";
      if (p.get("filter") === "unread") S.read.filter = "unread";
      return false;
    }
    if (!p.get("q")) return false;
    const { data } = await db().from("trip_questions").select("*").eq("id", p.get("q")).maybeSingle();
    if (!data) { showToast("ไม่พบคำถามนี้"); return false; }
    S.want = data;
    if (data.trip_start >= iso(dateStart) && data.trip_end <= iso(dateEnd)) return false;
    setDates(data.trip_start, data.trip_end);
    return true;
  }
  window.RtTeam = {
    ready() { S.ready = true; render(); },
    failed(e) { S.loading = false; S.error = e.message || String(e); render(); },
    async reportsLoaded() {
      try {
        if (!S.booted && !S.linked) { S.linked = true; if (await openFromLink()) return; }
        if (!(await loadTrips())) return;
        S.booted = true; S.loading = false; S.error = "";
        if (S.want) {
          const q = S.want, t = S.trips.find((x) => x.questions.some((y) => y.id === q.id));
          S.want = null;
          if (t) { S.mode = "trip"; S.trip = t.key; S.row = q.topic === "cost" ? "cost" : t.rows.find((r) => r.q?.id === q.id)?.key || ""; S.open = true; }
        }
        render();
      } catch (e) { console.error("rt-team:", e); this.failed(e); }
    },
    commentsChanged() { S.talk = null; render(); },
    build: buildTrips,
  };
  render();
})();
