"use strict";
/* ───────── 도우미 ───────── */
const $ = (s) => document.querySelector(s);
const COLORS = ["#FF7A59", "#F5B82E", "#5CC08A", "#5AB0F2", "#9A9BF7", "#F58CB8", "#C79A6B", "#9AA5B4"];
const COLOR_NAMES = ["주황", "노랑", "초록", "하늘", "보라", "분홍", "갈색", "회색"];
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // 월요일부터
const pad = (n) => String(n).padStart(2, "0");
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const shift = (k, n) => { const d = toDate(k); d.setDate(d.getDate() + n); return key(d); };
const today = () => key(new Date());
const fmt = (k, year) => { const d = toDate(k); return `${year ? d.getFullYear() + "년 " : ""}${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// 화면 요소 만들기. 글자는 항상 텍스트로만 넣어서 엑셀 내용이 코드로 실행될 일이 없음
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "style") n.style.cssText = v;
    else if (k === "value") n.value = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false));
  if (tag === "select" && props && props.value != null) n.value = props.value;
  return n;
}
const ICONS = {
  check: "M5 12.5l4.5 4.5L19 7.5", plus: "M12 5v14M5 12h14", left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", up: "M5 15l7-7 7 7", down: "M5 9l7 7 7-7",
  next: "M5 12h14M13 6l6 6-6 6", jump: "M19 7H9a4.5 4.5 0 0 0 0 9h9M14.5 12.5L18 16l-3.5 3.5", subs: "M5 5v12h4M5 9h4M13 9h6M13 17h6", note: "M7 6h10M7 10.5h10M7 15h6",
  edit: "M5 19l1-4L16 5l3 3L9 18z", trash: "M5 7h14M9.5 7V4.5h5V7M7 7l1 12.5h8L17 7", close: "M6 6l12 12M18 6L6 18",
};
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v);
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", ICONS[name]);
  s.append(p);
  return s;
}
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2600);
}
const pref = {
  get(k, d) { try { return localStorage.getItem("haru." + k) ?? d; } catch { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem("haru." + k) : localStorage.setItem("haru." + k, v); } catch {} },
};

// 어두운 카테고리 색 위에서는 글자를 희게, 어두운 화면에서는 색을 조금 밝게
const lum = (c) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function tone(c) {
  if (document.documentElement.dataset.theme !== "dark" || lum(c) > 0.12) return c;
  return "#" + [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16); return Math.round(v + (255 - v) * 0.42).toString(16).padStart(2, "0"); }).join("");
}
const inkOn = (c) => (lum(tone(c)) < 0.18 ? "#FFFFFF" : "#1B2130");
function ask(msg, yes) { // 확인 창
  return new Promise((ok) => {
    const d = el("dialog", { class: "ask", "aria-label": msg }, el("p", {}, msg));
    const end = (v) => { d.close(); d.remove(); ok(v); };
    d.append(el("div", { class: "acts" }, el("button", { class: "btn", onclick: () => end(false) }, "취소"), el("button", { class: "btn main", onclick: () => end(true) }, yes)));
    d.addEventListener("cancel", (e) => { e.preventDefault(); e.stopPropagation(); end(false); });
    document.body.append(d); d.showModal();
  });
}

/* ───────── 저장소 (이 기기) ───────── */
// 모든 자료는 {id, kind, data, updated_at, deleted, dirty} 한 가지 모양
// kind: category | todo | diary | routine
const items = new Map();
let db = null, indexStale = true, byDate = new Map();

const openDB = () => new Promise((ok, no) => {
  const r = indexedDB.open("haruzip", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("items", { keyPath: "id" });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
function persist(list) {
  if (!db) return Promise.resolve();
  return new Promise((ok, no) => {
    const tx = db.transaction("items", "readwrite"), st = tx.objectStore("items");
    list.forEach((i) => st.put(i));
    tx.oncomplete = ok;
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
async function wipe() {
  items.clear(); indexStale = true;
  if (db) await new Promise((ok) => { const tx = db.transaction("items", "readwrite"); tx.objectStore("items").clear(); tx.oncomplete = ok; });
}
function make(id, kind, data, deleted = false) {
  const old = items.get(id);
  const it = { id, kind, data, deleted, updated_at: Math.max(Date.now(), (old?.updated_at || 0) + 1), dirty: 1 };
  items.set(id, it);
  indexStale = true;
  return it;
}
function save(list) {
  persist(list).catch(() => toast("이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요."));
  Sync.soon();
}
const put = (id, kind, data) => save([make(id, kind, data)]);
const patch = (it, change) => put(it.id, it.kind, { ...it.data, ...change });
const remove = (it) => save([make(it.id, it.kind, it.data, true)]);

const live = (kind) => [...items.values()].filter((i) => i.kind === kind && !i.deleted);
const cats = () => live("category").sort((a, b) => a.data.order - b.data.order || (a.id < b.id ? -1 : 1));
const catOf = (id) => { const c = items.get(id); return c && !c.deleted ? c : null; };
const NOCAT = { id: "", data: { name: "카테고리 없음", color: "#9AA5B4" } };

function dateIndex() {
  if (indexStale) {
    byDate = new Map();
    for (const i of items.values()) if (i.kind === "todo" && !i.deleted) {
      const d = i.data.date || "";
      byDate.has(d) ? byDate.get(d).push(i) : byDate.set(d, [i]);
    }
    indexStale = false;
  }
  return byDate;
}
// 루틴은 날짜마다 미리 만들지 않고, 체크하거나 고칠 때 실제 할 일로 저장
function routineHits(r, k) {
  const { start, end, days, monthDay } = r.data;
  if (k < start || (end && k > end)) return false;
  const d = toDate(k);
  if (monthDay) return d.getDate() === Math.min(monthDay, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
  return days.includes(d.getDay());
}
function todosOn(k, routines = live("routine")) {
  const list = [...(dateIndex().get(k) || [])];
  for (const r of routines) {
    const id = `r_${r.id}_${k}`;
    if (!items.has(id) && routineHits(r, k))
      list.push({ id, kind: "todo", virtual: true, data: { date: k, title: r.data.title, time: r.data.time || "", cat: r.data.cat, done: false, order: r.data.order, routine: r.id } });
  }
  return list.sort((a, b) => (a.data.order || 0) - (b.data.order || 0) || (a.id < b.id ? -1 : 1));
}

function seed() {
  // 기기마다 같은 id 를 쓰므로 연동해도 기본 카테고리가 두 벌이 되지 않음
  const list = [["일", 0], ["개인", 3], ["집", 2]].map(([name, c], i) =>
    ({ id: "cat_base_" + i, kind: "category", data: { name, color: COLORS[c], order: i }, deleted: false, updated_at: 1, dirty: 1 }));
  list.forEach((i) => items.set(i.id, i));
  return persist(list).catch(() => {});
}

/* ───────── 기기 간 연동 (Supabase) ───────── */
const Sync = {
  on: false, client: null, user: null, state: "off", busy: false, again: false, timer: 0,
  async init() {
    const c = window.HARU_CONFIG || {};
    if (c.preview) this.state = "preview";
    if (c.preview || !c.supabaseUrl || !c.supabaseKey) return this.paint();
    this.on = true;
    try {
      await loadScript("supabase.js");
      this.client = supabase.createClient(c.supabaseUrl, c.supabaseKey, { auth: { storageKey: "haru.auth" } });
      const { data } = await this.client.auth.getSession();
      this.user = data.session?.user || null;
    } catch { this.state = "error"; return this.paint(); }
    this.client.auth.onAuthStateChange((ev, s) => {
      if (ev === "SIGNED_OUT") { this.user = null; this.state = "login"; this.paint(); }
      else if (s) this.user = s.user;
    });
    if (this.user) this.begin(); else { this.state = "login"; this.paint(); }
    addEventListener("online", () => this.run());
    addEventListener("offline", () => { if (this.user) { this.state = "offline"; this.paint(); } });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.run(); });
    setInterval(() => { if (!document.hidden) this.run(); }, 60000);
  },
  async login(email, password) {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    // 다른 계정이 쓰던 기기라면 섞이지 않게 비우고 시작
    const last = pref.get("owner");
    if (last && last !== data.user.id) { await wipe(); pref.set("cursor", null); await seed(); }
    this.user = data.user;
    this.begin();
  },
  begin() {
    pref.set("owner", this.user.id);
    this.channel = this.client.channel("haru")
      .on("postgres_changes", { event: "*", schema: "public", table: "haru_items", filter: "user_id=eq." + this.user.id }, () => this.soon(400))
      .subscribe();
    return this.run();
  },
  async logout() {
    await this.run();
    if ([...items.values()].some((i) => i.dirty)) { toast("아직 서버에 올라가지 않은 내용이 있어요. 인터넷 연결 후 다시 시도해 주세요."); return; }
    await this.client.auth.signOut({ scope: "local" });
    if (this.channel) this.client.removeChannel(this.channel);
    this.user = null; this.state = "login"; tab = "day";
    await wipe(); pref.set("cursor", null); pref.set("owner", null);
    await seed(); this.paint(); render();
  },
  soon(ms = 800) { if (!this.user) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), ms); },
  async run() {
    if (!this.user) return;
    if (this.busy) { this.again = true; return this.busy; }
    this.busy = this.work();
    await this.busy;
    this.busy = false;
    if (this.again) { this.again = false; return this.run(); }
  },
  async work() {
    this.state = "busy"; this.paint();
    try { await this.pull(); await this.push(); this.state = this.user ? "ok" : "login"; }
    catch (e) { console.error(e); this.state = navigator.onLine ? "error" : "offline"; this.message = e?.message; }
    this.paint();
  },
  async pull() {
    const me = this.user.id; // 받는 도중 로그아웃하면 남기지 않고 멈춤
    let cursor = pref.get("cursor", "1970-01-01T00:00:00+00:00"), changed = false;
    // 동시에 저장된 내용을 놓치지 않게 조금 겹쳐서 받음
    let from = cursor.startsWith("1970") ? cursor : new Date(Date.parse(cursor) - 30000).toISOString();
    const seen = new Set();
    for (;;) {
      const { data, error } = await this.client.from("haru_items").select("id,kind,data,updated_at,deleted,synced_at")
        .gte("synced_at", from).order("synced_at").order("id").limit(1000);
      if (this.user?.id !== me) return;
      if (error) throw error;
      const fresh = data.filter((r) => !seen.has(r.id + r.synced_at));
      if (!fresh.length) break;
      const list = [];
      for (const r of fresh) {
        seen.add(r.id + r.synced_at);
        const mine = items.get(r.id);
        if (mine && mine.updated_at >= Number(r.updated_at)) continue;
        const it = { id: r.id, kind: r.kind, data: r.data, deleted: r.deleted, updated_at: Number(r.updated_at), dirty: 0 };
        items.set(it.id, it); list.push(it);
      }
      if (list.length) { indexStale = true; changed = true; await persist(list); if (this.user?.id !== me) return; }
      from = cursor = data[data.length - 1].synced_at;
    }
    pref.set("cursor", cursor);
    if (changed) renderSoft();
  },
  async push() {
    const me = this.user?.id, dirty = me ? [...items.values()].filter((i) => i.dirty) : [];
    for (let n = 0; n < dirty.length; n += 500) {
      const part = dirty.slice(n, n + 500);
      const { error } = await this.client.from("haru_items").upsert(
        part.map(({ id, kind, data, deleted, updated_at }) => ({ user_id: me, id, kind, data, deleted, updated_at })), { onConflict: "user_id,id" });
      if (this.user?.id !== me) return;
      if (error) throw error;
      const clean = part.filter((i) => items.get(i.id) === i); // 올리는 동안 또 고친 건 다음에
      clean.forEach((i) => (i.dirty = 0));
      await persist(clean);
    }
  },
  label() { return { preview: "미리보기", off: "이 기기에만 저장", login: "로그인 필요", busy: "연동 중", ok: "연동됨", offline: "오프라인", error: "연동 오류" }[this.state]; },
  paint() { $("#sync").textContent = this.label(); if (locked()) { if (!$("#tab-set").contains(document.activeElement)) render(); } else if (tab === "set" && !$("#tab-set").contains(document.activeElement)) renderSet(); },
};
if (window.HARU_CONFIG?.store === "claude") Object.assign(Sync, window.HaruStore);
const scripts = {};
const loadScript = (src) => (scripts[src] ||= new Promise((ok, no) => {
  document.head.append(el("script", { src, onload: ok, onerror: () => { delete scripts[src]; no(new Error("load")); } }));
}));

/* ───────── 화면 상태 ───────── */
let tab = "day", sel = today(), month = sel.slice(0, 7), adding = null, pendingRender = false;

// 이 기기에서 한 번도 로그인하지 않았으면 로그인 화면만 보여줌
const locked = () => Sync.on && !Sync.user && !pref.get("owner");
function render() {
  document.body.classList.toggle("locked", locked());
  if (locked()) {
    for (const t of ["day", "log", "set"]) $("#tab-" + t).hidden = t !== "set";
    $("#tab-set").replaceChildren(el("div", { class: "panel login" }, el("h3", {}, "로그인"), syncPanel()));
    return;
  }
  document.querySelectorAll(".top nav button").forEach((b) => (b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  for (const t of ["day", "log", "set"]) $("#tab-" + t).hidden = t !== tab;
  if (tab === "day") { renderCal(); renderList(); }
  if (tab === "log") renderLog();
  if (tab === "set") renderSet();
}
// 다른 기기에서 내용이 들어왔을 때: 입력 중이면 끝날 때까지 기다림
function renderSoft() {
  if (drag) { pendingRender = true; return; } // 끄는 중에는 목록을 다시 그리지 않음
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && !$("#dlg").contains(a)) { pendingRender = true; if (tab === "day") renderCal(); return; }
  pendingRender = false; render();
}
document.addEventListener("focusout", () => setTimeout(() => { if (pendingRender) renderSoft(); }, 200));
function go(k) { sel = k; month = k.slice(0, 7); adding = null; tab = "day"; render(); }

/* ───────── 달력 ───────── */
function houseFill(list) {
  const total = list.length, done = list.filter((t) => t.data.done);
  if (!total) return ["", ""];
  const per = new Map();
  done.forEach((t) => { const c = (catOf(t.data.cat) || NOCAT).data.color; per.set(c, (per.get(c) || 0) + 1); });
  let at = 0, ink = ""; const stops = [];
  for (const [c, n] of per) { const to = at + (n / total) * 100; stops.push(`${tone(c)} ${at}% ${to}%`); if (at <= 42 && to > 42) ink = inkOn(c); at = to; }
  if (at < 99.9) stops.push(`var(--empty) ${at}% 100%`);
  return [`background:linear-gradient(to top, ${stops.join(",")})`, ink && `color:${ink}`];
}
function renderCal() {
  const now = today(), base = toDate(month + "-01"), before = (base.getDay() + 6) % 7;
  const start = new Date(base); start.setDate(1 - before);
  const cells = Math.ceil((before + new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()) / 7) * 7;
  const routines = live("routine"), grid = el("div", { class: "grid" }, WEEK.map((d) => el("div", { class: "dow" }, DOW[d])));
  for (let i = 0; i < cells; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const k = key(d), list = todosOn(k, routines), left = list.filter((t) => !t.data.done).length, [style, ink] = houseFill(list);
    grid.append(el("button", {
      class: "cell" + (k.slice(0, 7) !== month ? " off" : "") + (k === now ? " today" : "") + (list.length ? " has" : ""),
      "aria-pressed": String(k === sel), "aria-label": `${fmt(k)}, ${list.length ? `할 일 ${list.length}개 중 ${left}개 남음` : "할 일 없음"}`,
      onclick: () => { sel = k; month = k.slice(0, 7); adding = null; render(); },
    }, el("span", { class: "box" }, el("span", { class: "house", style }),
      el("span", { class: "n", style: ink }, list.length ? (left ? String(left) : icon("check")) : "")),
      el("span", { class: "d" }, String(d.getDate()))));
  }
  const move = (n) => { const d = toDate(month + "-01"); d.setMonth(d.getMonth() + n); month = key(d).slice(0, 7); renderCal(); };
  const [y, m] = month.split("-");
  $("#cal").replaceChildren(
    el("div", { class: "cal-head" }, el("h2", {}, `${y}년 ${+m}월`),
      el("button", { class: "icon", "aria-label": "지난달", onclick: () => move(-1) }, icon("left")),
      el("button", { class: "icon", "aria-label": "다음 달", onclick: () => move(1) }, icon("right"))),
    grid);
}

/* ───────── 하루 목록 ───────── */
const SUB = /^([✓☐])\s*(.*)$/; // 메모에서 ✓ / ☐ 로 시작하는 줄은 세부 할 일
function todoRow(t) {
  const c = catOf(t.data.cat) || NOCAT, done = t.data.done, lines = (t.data.memo || "").split("\n");
  const plain = lines.filter((l) => l && !SUB.test(l)).join("\n");
  const flip = (n) => { patch(t, { memo: lines.map((l, i) => (i === n ? l.replace(SUB, (_, m, x) => (m === "✓" ? "☐ " : "✓ ") + x) : l)).join("\n") }); renderList(); };
  const li = el("li", { class: "todo" + (done ? " done" : "") },
    el("button", { class: "check", role: "checkbox", "aria-checked": String(!!done), "aria-label": t.data.title, onclick: () => { patch(t, { done: !done }); renderCal(); renderList(); } },
      el("span", { class: "house", style: done ? `background:${tone(c.data.color)}` : "" }), done && el("span", { class: "tickmark", style: `color:${inkOn(c.data.color)}` }, icon("check"))),
    el("div", { class: "main-col" },
      el("button", { class: "body", onclick: () => editTodo(t) },
        el("span", { class: "t" }, t.data.title),
        (t.data.time || t.data.routine) && el("span", { class: "meta" }, [t.data.time, t.data.routine && "루틴"].filter(Boolean).join(" · ")),
        plain && el("span", { class: "meta" }, plain)),
      lines.map((l, i) => { const m = l.match(SUB); return m && el("button", { class: "sub", role: "checkbox", "aria-checked": String(m[1] === "✓"), onclick: () => flip(i) }, el("span", { class: "tick-box" }, m[1] === "✓" && icon("check")), el("span", {}, m[2])); })));  li.todo = t;
  return li;
}

/* ───────── 끌어서 순서 바꾸기 (같은 카테고리 안에서) ───────── */
function reorder(list, from, to) {
  if (from === to) return;
  list = list.map((t) => items.get(t.id) || t); // 끄는 동안 다른 기기에서 고친 내용이 있으면 그것을 씀
  const [t] = list.splice(from, 1); list.splice(to, 0, t);
  const at = (i) => list[i]?.data.order || 0, last = to === list.length - 1;
  const order = to === 0 ? at(1) - 1 : last ? at(to - 1) + 1 : (at(to - 1) + at(to + 1)) / 2;
  // 앞뒤 사이에 끼울 자리가 있으면 옮긴 것만, 없으면 묶음 전체에 번호를 새로 매김
  if ((to === 0 || order > at(to - 1)) && (last || order < at(to + 1))) save([make(t.id, "todo", { ...t.data, order })]);
  else { const base = at(0); save(list.map((x, i) => make(x.id, "todo", { ...x.data, order: base + i }))); }
}
let drag = null, dragEnd = 0;
(() => {
  const box = $("#list");
  const begin = () => {
    const { li } = drag, ul = li.parentElement;
    if (!li.isConnected) { drag = null; return; }
    drag.rows = [...ul.children]; drag.from = drag.to = drag.rows.indexOf(li); drag.scroll = scrollY;
    drag.tops = drag.rows.map((x) => { const b = x.getBoundingClientRect(); return { mid: b.top + b.height / 2, h: b.height }; });
    drag.on = true; ul.classList.add("sorting"); li.classList.add("dragging");
    if (drag.touch) navigator.vibrate?.(15);
    drag.frame = requestAnimationFrame(follow);
  };
  const place = () => {
    const { rows, tops, from, li } = drag, dy = drag.y - drag.y0 + scrollY - drag.scroll, mid = tops[from].mid + dy, h = tops[from].h;
    let to = from;
    while (to < rows.length - 1 && mid > tops[to + 1].mid) to++;
    while (to > 0 && mid < tops[to - 1].mid) to--;
    drag.to = to; li.style.transform = `translateY(${dy}px)`;
    rows.forEach((x, i) => { if (x !== li) x.style.transform = i > from && i <= to ? `translateY(${-h}px)` : i < from && i >= to ? `translateY(${h}px)` : ""; });
  };
  const follow = () => { // 화면 끝에 가까이 끌면 천천히 스크롤
    if (!drag?.on) return;
    const low = innerHeight - (innerWidth <= 800 ? 130 : 60);
    if (drag.y < 70) scrollBy(0, -7); else if (drag.y > low) scrollBy(0, 7);
    place(); drag.frame = requestAnimationFrame(follow);
  };
  const finish = (ok) => {
    if (!drag) return;
    const d = drag; drag = null; clearTimeout(d.timer);
    if (!d.on) return;
    cancelAnimationFrame(d.frame); dragEnd = Date.now();
    if (ok) reorder(d.rows.map((x) => x.todo), d.from, d.to);
    pendingRender = false; renderCal(); renderList();
  };
  box.addEventListener("pointerdown", (e) => {
    const li = e.target.closest(".todo");
    if (drag || !li || e.button || !e.isPrimary || li.parentElement.children.length < 2) return;
    drag = { li, id: e.pointerId, touch: e.pointerType !== "mouse", x0: e.clientX, y0: e.clientY, y: e.clientY, on: false };
    if (drag.touch) drag.timer = setTimeout(() => drag && begin(), 320); // 휴대폰은 길게 눌러야 시작해서 스크롤과 섞이지 않음
  });
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.y = e.clientY;
    if (drag.on) return;
    const far = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
    if (drag.touch) { if (far > 9) finish(false); } else if (far > 5) begin();
  });
  addEventListener("pointerup", (e) => { if (drag?.id === e.pointerId) finish(true); });
  addEventListener("pointercancel", (e) => { if (drag?.id === e.pointerId) finish(false); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && drag?.on) finish(false); });
  box.addEventListener("touchmove", (e) => { if (drag?.on) e.preventDefault(); }, { passive: false });
  box.addEventListener("contextmenu", (e) => { if (e.target.closest(".todo") && (drag?.touch || Date.now() - dragEnd < 500)) e.preventDefault(); });
  document.addEventListener("click", (e) => { if (Date.now() - dragEnd < 350) { e.preventDefault(); e.stopPropagation(); } }, true); // 놓는 순간 메뉴가 열리지 않게
  box.addEventListener("keydown", (e) => { // 키보드: Alt + 위/아래
    const li = e.target.closest(".todo"), step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!li || !step || !e.altKey) return;
    e.preventDefault();
    const rows = [...li.parentElement.children], from = rows.indexOf(li), to = from + step;
    if (to < 0 || to >= rows.length) return;
    reorder(rows.map((x) => x.todo), from, to); renderList();
    [...document.querySelectorAll(".todo")].find((x) => x.todo.id === li.todo.id)?.querySelector(".body").focus();
  });
})();

function renderList() {
  if (Sync.loading) { $("#list").replaceChildren(el("p", { class: "sum", style: "margin-top:20px" }, Sync.message || "기록을 불러오는 중이에요.")); return; }
  const list = todosOn(sel), diary = items.get("diary_" + sel), hasDiary = diary && !diary.deleted;
  const known = cats(), groups = known.filter((c) => !c.data.archived || list.some((t) => t.data.cat === c.id) || adding === c.id);
  const lost = list.filter((t) => !catOf(t.data.cat));
  const head = el("div", { class: "list-head" }, el("h2", {}, fmt(sel, sel.slice(0, 4) !== today().slice(0, 4))),
    sel !== today() && el("button", { class: "chip", onclick: () => go(today()) }, "오늘로"));
  const undone = list.filter((t) => !t.data.done && !t.virtual && !t.data.routine);
  if (sel < today() && undone.length && undone.length <= 30) head.append(el("button", {
    class: "chip", onclick: () => { save(undone.map((t) => make(t.id, "todo", { ...t.data, date: today() }))); toast(`${undone.length}개를 오늘로 옮겼어요.`); go(today()); },
  }, "남은 일 오늘로"));
  const busy = (c) => adding === c.id || list.some((t) => t.data.cat === c.id);
  const head1 = (c) => el("button", { class: "cat-head", "aria-label": `${c.data.name}에 할 일 추가`, onclick: () => { adding = adding === c.id ? null : c.id; renderList(); $(".add input")?.focus(); } },
    el("span", { class: "dot", style: `background:${tone(c.data.color)}` }), c.data.name, icon("plus"));
  const box = (c, rows) => {
    const ul = el("ul", {}, rows.map(todoRow));
    const sec = el("section", { class: "cat" }, c.id ? head1(c)
      : el("div", { class: "cat-head" }, el("span", { class: "dot", style: `background:${c.data.color}` }), c.data.name), ul);
    if (c.id && adding === c.id) sec.append(addForm(c, ul));
    return sec;
  };
  $("#list").replaceChildren(head,
    // 일기 쓰기는 없음. todo mate에서 가져온 옛 일기만 그 날짜에 보여줌
    ...(hasDiary ? [el("div", { class: "diary" }, diary.data.emoji && el("span", {}, diary.data.emoji), el("p", {}, diary.data.text))] : []),
    ...groups.filter(busy).map((c) => box(c, list.filter((t) => t.data.cat === c.id))),
    ...(lost.length ? [box(NOCAT, lost)] : []),
    el("div", { class: "empties" }, groups.filter((c) => !busy(c)).map(head1)),
    ...(!known.length ? [el("button", { class: "btn main", onclick: () => editCat() }, "카테고리 만들기")] : []));
}
function addForm(c, ul) {
  const input = el("input", { placeholder: "할 일 입력", "aria-label": "할 일 입력", enterkeyhint: "done", maxlength: 500, autocomplete: "off" });
  return el("form", {
    class: "add", style: `--c:${c.data.color}`,
    onsubmit: (e) => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) { adding = null; renderList(); return; }
      const it = make(uid(), "todo", { date: sel, title, cat: c.id, done: false, order: Date.now() });
      save([it]); ul.append(todoRow(it)); input.value = ""; input.focus(); renderCal(); // 키보드가 닫히지 않게 목록에만 덧붙임
    },
  }, el("span", { class: "house" }), input, el("button", {}, "추가"));
}

/* ───────── 팝업 ───────── */
const dlg = $("#dlg");
function open(title, kids, wide) {
  touched = false;
  dlg.className = wide ? "wide" : "";
  dlg.replaceChildren(el("h3", {}, title), ...[kids].flat().filter(Boolean));
  dlg.setAttribute("aria-label", title);
  if (!dlg.open) dlg.showModal();
}
const close = () => dlg.close();
let touched = false; // 쓰던 내용이 있으면 바깥을 눌러도 바로 닫지 않음
dlg.addEventListener("input", () => (touched = true));
const tryClose = async () => { if (!touched || await ask("저장하지 않고 닫을까요?", "닫기")) close(); };
dlg.addEventListener("mousedown", (e) => { if (e.target === dlg) tryClose(); });
dlg.addEventListener("cancel", (e) => { if (e.target === dlg) { e.preventDefault(); tryClose(); } });
const field = (label, node) => el("label", { class: "field" }, el("span", {}, label), node);
const options = (list) => list.map(([v, t]) => el("option", { value: v }, t));
const catSelect = (value) => {
  const list = cats().filter((c) => !c.data.archived || c.id === value).map((c) => [c.id, c.data.name]);
  if (!catOf(value)) list.unshift(["", NOCAT.data.name]);
  return el("select", { class: "input", value: catOf(value) ? value : "" }, options(list));
};
const acts = (...b) => el("div", { class: "acts" }, b);

// 할 일을 누르면 아래에서 올라오는 메뉴
function editTodo(t) {
  const lines = (t.data.memo || "").split("\n").filter((l) => l.trim());
  const subs = lines.filter((l) => SUB.test(l)), plain = lines.filter((l) => !SUB.test(l)).join("\n");
  const past = !t.data.date || t.data.date < today();
  const store = (extra, msg) => {
    const next = { ...t.data, ...extra };
    if (t.data.routine && next.date !== t.data.date) { // 루틴 항목을 옮기면 원래 날짜 것은 지우고 일반 할 일로
      delete next.routine;
      save([make(t.id, "todo", t.data, true), make(uid(), "todo", next)]);
    } else put(t.id, "todo", next);
    close(); render(); if (msg) toast(msg);
  };
  const moveTo = (k) => store({ date: k }, k === t.data.date ? "" : `${fmt(k)}로 옮겼어요.`);
  const act = (name, color, label, fn) => el("button", { class: "act", onclick: fn }, el("span", { class: "act-icon", style: `background:${color}` }, icon(name)), label);
  sheet(t.data.title, [
    el("div", { class: "act-grid" },
      act("next", "#7274F3", past ? "오늘 하기" : "내일 하기", () => moveTo(past ? today() : shift(t.data.date, 1))),
      act("jump", "#7274F3", "다른 날 하기", () => pickDay(t.data.date || today(), moveTo)),
      act("subs", "#3BA58B", "하위 할 일", () => editSubs(t, subs, (list) => store({ memo: [plain, ...list].filter(Boolean).join("\n") }))),
      act("note", "#F2B21B", "메모", () => {
        const memo = el("textarea", { class: "input", rows: 5, "aria-label": "메모" }); memo.value = plain;
        sheet("메모", [memo, wideSave(() => store({ memo: [memo.value.trim(), ...subs].filter(Boolean).join("\n") }))]); memo.focus();
      })),
    el("div", { class: "pills" },
      el("button", { class: "pill", onclick: () => {
        const title = el("textarea", { class: "input", rows: 2, maxlength: 500 }), cat = catSelect(t.data.cat); title.value = t.data.title;
        const time = t.data.time ? el("input", { class: "input", type: "time", value: t.data.time }) : null;
        sheet("수정하기", [field("할 일", title), field("카테고리", cat), time && field("시간", time),
          wideSave(() => { const v = title.value.trim(); if (!v) return title.focus(); store({ title: v, cat: cat.value, ...(time ? { time: time.value } : {}) }); })]);
        title.focus();
      } }, el("span", { style: "color:#5B8DF6" }, icon("edit")), "수정하기"),
      el("button", { class: "pill", onclick: () => { remove(t); close(); render(); toast("삭제했어요."); } }, el("span", { style: "color:#F0605A" }, icon("trash")), "삭제하기"))]);
}
const wideSave = (fn) => el("button", { class: "btn main wide-btn", onclick: fn }, "저장");
function sheet(title, kids) { open(title, kids); dlg.className = "sheet-up"; dlg.prepend(el("div", { class: "grip", "aria-hidden": "true" })); dlg.scrollTop = 0; }
// 손잡이나 제목을 아래로 끌면 닫힘
let pull = null;
dlg.addEventListener("touchstart", (e) => { pull = dlg.classList.contains("sheet-up") && dlg.scrollTop <= 0 && !e.target.closest("textarea,input,select") ? e.touches[0].clientY : null; }, { passive: true });
dlg.addEventListener("touchmove", (e) => { if (pull != null) dlg.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - pull)}px)`; }, { passive: true });
for (const n of ["touchend", "touchcancel"]) dlg.addEventListener(n, (e) => { if (pull == null) return; const far = e.changedTouches[0].clientY - pull; pull = null; dlg.style.transform = ""; if (n === "touchend" && far > 90) tryClose(); });

function pickDay(from, done) {
  let m = from.slice(0, 7);
  const box = el("div");
  const draw = () => {
    const base = toDate(m + "-01"), before = (base.getDay() + 6) % 7, last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const go1 = (n) => { base.setMonth(base.getMonth() + n); m = key(base).slice(0, 7); draw(); };
    box.replaceChildren(el("div", { class: "cal-head" }, el("h2", {}, `${base.getFullYear()}년 ${base.getMonth() + 1}월`),
      el("button", { class: "icon", "aria-label": "지난달", onclick: () => go1(-1) }, icon("left")), el("button", { class: "icon", "aria-label": "다음 달", onclick: () => go1(1) }, icon("right"))),
      el("div", { class: "grid pick" }, WEEK.map((d) => el("div", { class: "dow" }, DOW[d])), Array.from({ length: before }, () => el("span")),
        Array.from({ length: last }, (_, i) => { const k = `${m}-${pad(i + 1)}`; return el("button", { class: k === today() ? "now" : "", "aria-label": fmt(k), "aria-pressed": String(k === from), onclick: () => done(k) }, String(i + 1)); })));
  };
  draw(); sheet("다른 날 하기", [box]);
}
function editSubs(t, subs, done) {
  let list = [...subs];
  const ul = el("ul", { class: "sub-list" }), input = el("input", { class: "input", placeholder: "하위 할 일 입력", "aria-label": "하위 할 일 입력", maxlength: 300, autocomplete: "off", enterkeyhint: "done" });
  const draw = () => ul.replaceChildren(...list.map((l, i) => { const m = l.match(SUB); return el("li", {}, el("span", { class: "tick-box" }, m[1] === "✓" && icon("check")), el("span", { class: "name" }, m[2]),
    el("button", { class: "icon", "aria-label": m[2] + " 지우기", onclick: () => { list.splice(i, 1); touched = true; draw(); } }, icon("close"))); }));
  const add = () => { const v = input.value.trim(); if (v) { list.push("☐ " + v); input.value = ""; draw(); } input.focus(); };
  draw();
  sheet("하위 할 일", [ul, el("form", { class: "sub-add", onsubmit: (e) => { e.preventDefault(); add(); } }, input, el("button", { class: "btn" }, "추가")),
    wideSave(() => { const v = input.value.trim(); if (v) list.push("☐ " + v); done(list); })]);
  input.focus();
}
function editCat(c) {
  let color = c?.data.color || COLORS[cats().length % COLORS.length];
  const name = el("input", { class: "input", value: c?.data.name || "", maxlength: 40 });
  const pal = el("div", { class: "colors", role: "group", "aria-label": "색" });
  const choices = COLORS.includes(color) ? COLORS : [...COLORS, color];
  const draw = () => pal.replaceChildren(...choices.map((x, i) => el("button", { type: "button", style: `background:${x}`, "aria-label": COLOR_NAMES[i] || "지금 색", "aria-pressed": String(x === color), onclick: () => { color = x; draw(); } })));
  draw();
  open(c ? "카테고리 고치기" : "새 카테고리", [field("이름", name), pal,
    acts(c && el("button", { class: "btn", onclick: () => { patch(c, { archived: !c.data.archived }); close(); render(); } }, c.data.archived ? "다시 쓰기" : "그만 쓰기"),
      el("button", { class: "btn main", onclick: () => {
        if (!name.value.trim()) return name.focus();
        put(c?.id || uid(), "category", { ...(c?.data || { order: Math.max(-1, ...cats().map((x) => x.data.order)) + 1 }), name: name.value.trim(), color });
        close(); render();
      } }, "저장"))]);
}
function editRoutine(r) {
  let days = new Set(r?.data.days || [1, 2, 3, 4, 5]);
  const title = el("input", { class: "input", value: r?.data.title || "", maxlength: 500 }), cat = catSelect(r?.data.cat || cats().find((c) => !c.data.archived)?.id);
  const time = el("input", { class: "input", type: "time", value: r?.data.time || "" });
  const mode = el("select", { class: "input", value: r?.data.monthDay ? "m" : "w", onchange: () => draw() }, options([["w", "매주"], ["m", "매월"]]));
  const md = el("input", { class: "input", type: "number", min: 1, max: 31, value: r?.data.monthDay || new Date().getDate() });
  const how = el("div");
  const draw = () => how.replaceChildren(mode.value === "m" ? field("날짜 (일)", md) : el("div", { class: "days", role: "group", "aria-label": "요일" }, WEEK.map((i) =>
    el("button", { type: "button", "aria-pressed": String(days.has(i)), onclick: () => { days.has(i) ? days.delete(i) : days.add(i); draw(); } }, DOW[i]))));
  draw();
  const stop = () => make(r.id, "routine", { ...r.data, end: shift(today(), -1) }, r.data.start >= today()); // 지난 기록은 남김
  open(r ? "루틴 고치기" : "새 루틴", [field("할 일", title), el("div", { class: "two" }, field("카테고리", cat), field("시간", time)), field("반복", mode), how,
    acts(r && el("button", { class: "btn bad", onclick: () => { save([stop()]); close(); render(); toast("오늘부터 이 루틴을 멈췄어요."); } }, "그만하기"),
      el("button", { class: "btn main", onclick: () => {
        const monthly = mode.value === "m";
        if (!title.value.trim()) return title.focus();
        if (!monthly && !days.size) return toast("요일을 하나 이상 골라 주세요.");
        const next = { title: title.value.trim(), cat: cat.value, time: time.value, days: monthly ? [] : [...days], monthDay: monthly ? Math.min(31, Math.max(1, +md.value || 1)) : null, start: today(), end: null, order: r?.data.order || Date.now() };
        save(r ? [stop(), make(uid(), "routine", next)] : [make(uid(), "routine", next)]);
        close(); render();
      } }, "저장"))]);
}

/* ───────── 기록: 검색과 지난 자료 조회 ───────── */
const F = { q: "", year: "", cat: "", state: "", kind: "", max: 200 };
function renderLog() {
  const all = [...live("todo"), ...live("diary")];
  const years = [...new Set(all.map((i) => (i.data.date || "").slice(0, 4)).filter(Boolean))].sort().reverse();
  const out = el("div");
  const sel1 = (k, label, list) => el("select", { class: "input", "aria-label": label, value: F[k], onchange: (e) => { F[k] = e.target.value; F.max = 200; draw(); } }, options([["", label + " 전체"], ...list]));
  const draw = () => {
    const q = F.q.trim().toLowerCase();
    const hit = all.filter((i) => {
      const d = i.data;
      if (F.year && (d.date || "").slice(0, 4) !== F.year) return false;
      if (F.kind === "import" ? !d.batch : F.kind && i.kind !== F.kind) return false;
      if (F.cat && d.cat !== F.cat) return false;
      if (F.state && (i.kind !== "todo" || !!d.done !== (F.state === "done"))) return false;
      return !q || `${d.title || ""} ${d.text || ""} ${d.memo || ""}`.toLowerCase().includes(q);
    }).sort((a, b) => ((b.data.date || "") > (a.data.date || "") ? 1 : (b.data.date || "") < (a.data.date || "") ? -1 : (a.data.order || 0) - (b.data.order || 0)));
    const todos = hit.filter((i) => i.kind === "todo"), done = todos.filter((i) => i.data.done).length;
    const days = new Map();
    hit.slice(0, F.max).forEach((i) => { const k = i.data.date || ""; days.has(k) ? days.get(k).push(i) : days.set(k, [i]); });
    out.replaceChildren(
      el("p", { class: "sum" }, !all.length ? "아직 기록이 없어요. 설정에서 이전 엑셀 파일을 가져올 수 있어요."
        : !hit.length ? "조건에 맞는 기록이 없어요. 검색어나 조건을 바꿔 보세요."
        : `할 일 ${todos.length.toLocaleString()}개 (완료 ${done.toLocaleString()}개)${hit.length > todos.length ? `, 일기 ${hit.length - todos.length}개` : ""}`),
      ...[...days].map(([k, list]) => el("div", { class: "log-day" },
        k ? el("button", { onclick: () => { go(k); scrollTo(0, 0); } }, fmt(k, true)) : el("strong", {}, "날짜 없음"),
        list.map((i) => {
          if (i.kind === "diary") return el("div", { class: "log-row" }, el("span", {}, i.data.emoji || "📖"), el("p", {}, mark(i.data.text, q)));
          const c = catOf(i.data.cat) || NOCAT;
          return el("div", { class: "log-row" }, el("span", { class: "house", role: "img", "aria-label": i.data.done ? "완료" : "미완료", style: i.data.done ? `background:${tone(c.data.color)}` : "" }),
            el("button", { style: "text-align:left", onclick: () => editTodo(i) }, mark(i.data.title, q), " ", el("span", { class: "meta" }, [c.data.name, i.data.memo && i.data.memo.slice(0, 80)].filter(Boolean).join(" · "))));
        }))),
      hit.length > F.max && el("button", { class: "btn", onclick: () => { F.max += 400; draw(); } }, "더 보기") || "");
  };
  let wait;
  $("#tab-log").replaceChildren(el("h2", {}, "기록"),
    el("input", { class: "input", type: "search", placeholder: "할 일, 메모 검색", "aria-label": "기록 검색", value: F.q, oninput: (e) => { F.q = e.target.value; F.max = 200; clearTimeout(wait); wait = setTimeout(draw, 120); } }),
    el("div", { class: "filters" }, sel1("year", "연도", years.map((y) => [y, y + "년"])), sel1("cat", "카테고리", cats().map((c) => [c.id, c.data.name])),
      sel1("state", "완료", [["done", "완료한 일"], ["left", "못 한 일"]]), sel1("kind", "종류", [["todo", "할 일"], ["diary", "지난 일기"], ["import", "엑셀에서 가져온 기록"]])), out);
  draw();
}
function mark(text, q) {
  text = String(text || "");
  const at = q ? text.toLowerCase().indexOf(q) : -1;
  return at < 0 ? [text] : [text.slice(0, at), el("mark", {}, text.slice(at, at + q.length)), text.slice(at + q.length)];
}

/* ───────── 설정 ───────── */
function renderSet() {
  const move = (list, i, n) => { const a = [...list]; [a[i], a[i + n]] = [a[i + n], a[i]]; save(a.map((c, o) => make(c.id, "category", { ...c.data, order: o }))); renderSet(); };
  const cs = cats(), rs = live("routine").filter((r) => !r.data.end || r.data.end >= today());
  const batches = new Map();
  for (const i of items.values()) if (!i.deleted && i.data.batch) { const b = batches.get(i.data.batch) || { name: i.data.file, n: 0 }; b.n++; batches.set(i.data.batch, b); }

  $("#tab-set").replaceChildren(el("h2", {}, "설정"),
    el("div", { class: "panel" }, el("h3", {}, "이전 기록 가져오기"),
      el("p", {}, "todo mate에서 받은 엑셀 파일을 여러 달 한꺼번에 골라 넣을 수 있어요. 같은 파일을 다시 넣어도 중복되지 않아요."),
      el("div", { class: "row" }, el("button", { class: "btn main", onclick: pickFile }, "파일 고르기"),
        items.size > 3 && el("button", { class: "btn", onclick: exportXlsx }, "내 기록을 엑셀로 저장")),
      batches.size > 0 && el("ul", { class: "cats", style: "margin-top:14px" }, [...batches].map(([id, b]) => el("li", {}, el("span", { class: "name" }, b.name, " ", el("small", {}, `${b.n.toLocaleString()}개`)),
        el("button", { class: "chip", onclick: async () => {
          if (!await ask(`'${b.name}'에서 가져온 ${b.n}개를 모두 지울까요?`, "지우기")) return;
          save([...items.values()].filter((i) => !i.deleted && i.data.batch === id).map((i) => make(i.id, i.kind, i.data, true))); renderSet(); toast("가져온 기록을 지웠어요.");
        } }, "지우기"))))),
    el("div", { class: "panel" }, el("h3", {}, "기기 간 연동"), syncPanel()),
    el("div", { class: "panel" }, el("h3", {}, "카테고리"),
      el("ul", { class: "cats" }, cs.map((c, i) => el("li", {}, el("span", { class: "dot", style: `background:${tone(c.data.color)}` }),
        el("button", { class: "name", onclick: () => editCat(c) }, c.data.name, " ", c.data.archived && el("small", {}, "그만 씀")),
        i > 0 && el("button", { class: "icon", "aria-label": c.data.name + " 위로", onclick: () => move(cs, i, -1) }, icon("up")),
        i < cs.length - 1 && el("button", { class: "icon", "aria-label": c.data.name + " 아래로", onclick: () => move(cs, i, 1) }, icon("down"))))),
      el("div", { class: "row", style: "margin-top:10px" }, el("button", { class: "btn", onclick: () => editCat() }, "카테고리 추가"))),
    el("div", { class: "panel" }, el("h3", {}, "루틴"),
      rs.length ? el("ul", { class: "cats" }, rs.map((r) => el("li", {}, el("button", { class: "name", onclick: () => editRoutine(r) }, r.data.title, " ",
        el("small", {}, r.data.monthDay ? `매월 ${r.data.monthDay}일` : r.data.days.length === 7 ? "매일" : "매주 " + WEEK.filter((d) => r.data.days.includes(d)).map((d) => DOW[d]).join(", ")))))) : el("p", {}, "반복하는 일을 등록하면 해당 날짜에 자동으로 나와요."),
      el("div", { class: "row", style: "margin-top:10px" }, el("button", { class: "btn", onclick: () => editRoutine() }, "루틴 추가"))),
    el("div", { class: "panel" }, el("h3", {}, "화면"), el("div", { class: "row" },
      el("select", { class: "input", "aria-label": "화면 밝기", value: pref.get("theme", ""), onchange: (e) => { pref.set("theme", e.target.value || null); theme(); } }, options([["", "기기 설정 따르기"], ["light", "밝게"], ["dark", "어둡게"]])))));
}
function syncPanel() {
  if (window.HARU_CONFIG?.store) return el("div", {}, el("p", {}, "이 페이지는 나만 볼 수 있어요. 휴대폰과 컴퓨터에서 같은 Claude 계정으로 열면 같은 기록이 나와요."), Sync.message && el("p", { class: "err" }, Sync.message));
  if (!Sync.on) return el("p", {}, "지금은 이 기기에만 저장돼요. config.js에 Supabase 주소와 키를 넣으면 휴대폰과 컴퓨터에서 같은 내용을 볼 수 있어요. 순서는 README.md에 적어 두었어요.");
  if (Sync.state === "off") return el("p", {}, "연결하는 중이에요.");
  if (!Sync.client) return el("p", { class: "err" }, "연동을 시작하지 못했어요. config.js의 주소와 키를 확인하고 새로고침해 주세요.");
  if (Sync.user) return [el("p", {}, `${Sync.user.email} 계정으로 ${Sync.label()}`),
    Sync.state === "error" && el("p", { class: "err" }, `서버에 저장하지 못했어요. 내용은 이 기기에 안전하게 있어요. (${Sync.message || "알 수 없는 오류"})`),
    el("div", { class: "row" }, el("button", { class: "btn", onclick: () => Sync.run() }, "지금 연동"),
      el("button", { class: "btn", onclick: async () => { if (await ask("로그아웃하면 이 기기에 저장된 내용은 지워지고, 서버에는 그대로 남아요.", "로그아웃")) Sync.logout(); } }, "로그아웃"))].filter(Boolean).reduce((f, n) => (f.append(n), f), document.createElement("div"));
  const email = el("input", { class: "input", type: "email", autocomplete: "username", required: true }), pw = el("input", { class: "input", type: "password", autocomplete: "current-password", required: true });
  const err = el("p", { class: "err" }), btn = el("button", { class: "btn main" }, "로그인");
  return el("form", { onsubmit: async (e) => {
    e.preventDefault(); btn.disabled = true; err.textContent = "";
    try { await Sync.login(email.value.trim(), pw.value); document.activeElement?.blur(); if (tab === "set") tab = "day"; render(); toast("이제 이 기기도 함께 연동돼요."); }
    catch (x) { err.textContent = /invalid/i.test(x.message) ? "이메일이나 비밀번호가 맞지 않아요." : "로그인하지 못했어요. " + x.message; }
    btn.disabled = false;
  } }, el("p", { style: "margin-bottom:14px" }, "기기마다 한 번만 로그인하면 돼요."), field("이메일", email), field("비밀번호", pw), err, btn);
}

/* ───────── 엑셀 가져오기 / 내보내기 ───────── */
function pickFile() {
  const f = el("input", { type: "file", accept: ".xlsx,.xls,.xlsm,.csv,.tsv,.json", multiple: true, style: "display:none", onchange: () => { if (f.files.length) importFiles([...f.files]); f.remove(); } });
  document.body.append(f); f.click();
}
// 다른 하루집에서 옮겨 온 기록(.json): 색, 완료 표시, 순서까지 그대로
async function restore(file) {
  let list;
  try { const j = JSON.parse(await file.text()); if (j.app !== "haruzip") throw 0; list = j.items; } catch { return toast("하루집 기록 파일이 아니에요."); }
  list = list.filter((r) => !(items.get(r.id)?.updated_at >= r.updated_at)).map((r) => ({ ...r, dirty: 1 }));
  if (!list.length) return toast("모두 이미 들어 있는 기록이에요.");
  const n = list.filter((i) => i.kind !== "category").length;
  if (!await ask(`기록 ${n.toLocaleString()}개를 옮겨 올까요?`, "옮기기")) return;
  list.forEach((i) => items.set(i.id, i));
  // 한 번도 안 쓴 기본 카테고리는 숨김
  if (list.some((i) => i.kind === "category")) cats().filter((c) => c.updated_at === 1).forEach((c) => list.push(make(c.id, "category", { ...c.data, archived: true })));
  indexStale = true; save(list); render(); toast(`${n.toLocaleString()}개를 옮겨 왔어요.`);
}
async function importFiles(files) {
  if (/\.json$/i.test(files[0].name)) return restore(files[0]);
  toast("파일을 읽는 중이에요.");
  let sheets, bad = "";
  try { await loadScript("xlsx.min.js"); sheets = []; for (const f of files) { bad = f.name; sheets.push(...(await HaruImport.readFile(f)).filter((s) => s.rows.length)); } if (!sheets.length) throw 0; }
  catch (e) { console.error(e); toast(`${bad} 파일을 읽지 못했어요. 엑셀에서 .xlsx로 다시 저장해 넣어 보세요.`); return; }
  const col = (i) => { let s = ""; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
  const LABEL = { date: "날짜", title: "내용", category: "카테고리", done: "완료", time: "시간", memo: "메모", emoji: "이모지" };
  const mates = sheets.filter((s) => s.mate), others = sheets.filter((s) => !s.mate), groups = new Map(), opt = { done: "past", skip: new Set() };
  mates.forEach(({ mate: m }) => { const g = groups.get(m.category) || { n: 0, color: m.color }; g.n += m.out.length; groups.set(m.category, g); });
  const mateBox = () => {
    const dates = mates.flatMap((s) => s.mate.out.map((o) => o.date)).filter(Boolean).sort();
    return el("div", { class: "sheet" }, el("div", { class: "sheet-head" }, el("strong", {}, `todo mate 기록${dates.length ? ` (${dates[0]}부터 ${dates[dates.length - 1]}까지)` : ""}`)),
      [...groups].map(([name, g]) => el("label", { class: "tick" }, el("input", { type: "checkbox", checked: !opt.skip.has(name), onchange: (e) => { e.target.checked ? opt.skip.delete(name) : opt.skip.add(name); draw(); } }),
        el("span", { class: "dot", style: `background:${tone(g.color || NOCAT.data.color)}` }), name, el("span", { class: "meta" }, `${g.n.toLocaleString()}개`))),
      el("div", { style: "margin-top:14px" }, field("todo mate 파일에는 완료 표시가 없어요. 어떻게 넣을까요?",
        el("select", { class: "input", value: opt.done, onchange: (e) => (opt.done = e.target.value) }, options([["past", "지난 날짜는 완료, 오늘부터는 미완료"], ["all", "모두 완료"], ["none", "모두 미완료"]])))));
  };
  const goBtn = el("button", { class: "btn main" }), boxes = el("div");
  const draw = () => {
    let total = 0;
    groups.forEach((g, name) => { if (!opt.skip.has(name)) total += g.n; });
    boxes.replaceChildren(...(mates.length ? [mateBox()] : []), ...others.map((s) => {
      const r = HaruImport.convert(s); total += r.out.length;
      const heads = s.headerRow >= 0 ? s.rows[s.headerRow] : [];
      const opts = [["", "없음"], ...Array.from({ length: s.width }, (_, i) => [i, heads[i] !== "" && heads[i] != null ? String(heads[i]).slice(0, 20) : col(i) + "열"])];
      const fields = s.type === "diary" ? ["date", "title", "emoji"] : ["date", "title", "category", "done", "time", "memo"];
      const dates = r.out.map((o) => o.date).filter(Boolean).sort();
      return el("div", { class: "sheet" },
        el("div", { class: "sheet-head" }, el("strong", {}, s.name), el("select", { class: "input", "aria-label": s.name + " 종류", value: s.type, onchange: (e) => { s.type = e.target.value; draw(); } }, options([["todo", "할 일"], ["diary", "일기"], ["skip", "가져오지 않기"]]))),
        s.type !== "skip" && [
          el("div", { class: "maps" }, fields.map((f) => field(LABEL[f], el("select", { class: "input", value: s.map[f] ?? "", onchange: (e) => { e.target.value === "" ? delete s.map[f] : (s.map[f] = +e.target.value); draw(); } }, options(opts))))),
          (r.filled > 0 || !s.fill) && el("label", { class: "tick" }, el("input", { type: "checkbox", checked: s.fill, onchange: (e) => { s.fill = e.target.checked; draw(); } }), s.fill ? `날짜가 빈 ${r.filled}줄은 바로 위 날짜로 채우기` : "빈 날짜를 바로 위 날짜로 채우기"),
          el("p", { class: "sum", style: "margin-top:12px" }, r.out.length ? `${r.out.length.toLocaleString()}개${dates.length ? `, ${dates[0]}부터 ${dates[dates.length - 1]}까지` : ""}${r.undated ? `. 날짜를 알 수 없는 ${r.undated}개는 기록의 '날짜 없음'에 들어가요.` : ""}` : "가져올 내용이 없어요. 위에서 '내용' 칸을 골라 주세요."),
          s.type === "todo" && s.map.done == null && r.out.length > 0 && el("p", { class: "err" }, "완료 칸을 찾지 못해 모두 완료한 일로 들어가요."),
          r.out.length > 0 && el("div", { class: "scroll" }, el("table", {}, el("tr", {}, fields.map((f) => el("th", {}, LABEL[f]))),
            r.out.slice(0, 4).map((o) => el("tr", {}, fields.map((f) => el("td", {}, f === "done" ? (o.done ? "완료" : "미완료") : String(o[f] || "").slice(0, 60))))))),
        ]);
    }));
    goBtn.textContent = total ? `${total.toLocaleString()}개 가져오기` : "가져올 내용 없음";
    goBtn.disabled = !total;
  };
  goBtn.onclick = async () => { goBtn.disabled = true; goBtn.textContent = "가져오는 중"; const n = await commitImport(files.length > 1 ? `${mates.length ? "todo mate 기록" : files[0].name} ${mates.length ? "" : "외 "}(파일 ${files.length}개)` : files[0].name, others, mates.map((s) => s.mate).filter((m) => !opt.skip.has(m.category)), opt.done); close(); render(); toast(n ? `${n.toLocaleString()}개를 가져왔어요.` : "모두 이미 가져온 기록이에요."); };
  draw();
  open("이렇게 가져올까요?", [el("p", { class: "sum" }, others.length ? "칸이 맞게 연결됐는지 미리보기로 확인해 주세요." : "가져올 카테고리를 확인해 주세요."), boxes, acts(el("button", { class: "btn", onclick: close }, "취소"), goBtn)], true);
}
// 내용이 같으면 id 도 같아져서, 같은 파일을 두 번 넣거나 두 기기에서 넣어도 한 번만 들어감
function hash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}
async function commitImport(file, sheets, mates = [], how = "past") {
  const now = today(), state = (d) => how === "all" || (how === "past" && !!d && d < now);
  const rows = [...sheets.flatMap((s) => HaruImport.convert(s).out), ...mates.flatMap((m) => m.out.map((o) => ({ ...o, done: state(o.date) })))], batch = "b" + Date.now().toString(36), list = [], count = {};
  const names = new Map(cats().map((c) => [c.data.name, c.id]));
  let order = Math.max(-1, ...cats().map((c) => c.data.order));
  const latest = rows.reduce((m, r) => (r.date && r.date > m ? r.date : m), ""), recent = latest ? shift(latest, -60) : "";
  const active = new Set(rows.filter((r) => !recent || (r.date && r.date >= recent)).map((r) => r.category));
  // 새 카테고리는 가장 덜 쓰인 색부터
  const usage = COLORS.map((c) => cats().filter((x) => x.data.color === c && x.updated_at > 1).length);
  const nextColor = () => { const i = usage.indexOf(Math.min(...usage)); usage[i]++; return COLORS[i]; };
  // todo mate 카테고리는 순서와 색을 그대로, 비어 있어도 만들어 둠
  for (const m of mates) if (!m.diary && !names.has(m.category)) {
    const id = "cat_" + hash(m.category); names.set(m.category, id);
    list.push(make(id, "category", { name: m.category, color: m.color || nextColor(), order: ++order, archived: false }));
  }
  const isNew = (id) => { const o = items.get(id); return !o || o.deleted; };
  const diaries = new Map();
  rows.forEach((r, n) => {
    if (r.type === "diary" && r.date) { const d = diaries.get(r.date) || { emoji: "", text: [] }; d.emoji ||= r.emoji; d.text.push(r.title); diaries.set(r.date, d); return; }
    let cat = "";
    if (r.category) {
      if (!names.has(r.category)) {
        const id = "cat_" + hash(r.category); order++;
        names.set(r.category, id);
        // 최근 두 달 동안 안 쓴 카테고리는 '그만 씀'으로 들어와 하루 화면이 복잡해지지 않음
        list.push(make(id, "category", { name: r.category, color: nextColor(), order, archived: !active.has(r.category) }));
      }
      cat = names.get(r.category);
    }
    const sig = [r.date, r.category, r.title, r.time].join("\u0001"); count[sig] = (count[sig] || 0) + 1;
    const id = "im_" + hash(sig + "\u0001" + count[sig]);
    if (isNew(id)) list.push(make(id, "todo", { date: r.date, title: r.title, cat, done: r.done, time: r.time, memo: r.memo, order: n, batch, file }));
  });
  for (const [date, d] of diaries) {
    const id = "diary_" + date, old = items.get(id), text = d.text.join("\n\n");
    if (isNew(id)) list.push(make(id, "diary", { date, emoji: d.emoji, text, batch, file }));
    else if (!old.data.text.includes(text)) list.push(make(id, "diary", { ...old.data, text: old.data.text + "\n\n" + text })); // 이미 쓴 일기는 지우지 않고 덧붙임
  }
  // 한 번도 안 쓴 기본 카테고리는 가져온 카테고리에 자리를 내줌
  if (list.some((i) => i.kind === "category" && !i.data.archived)) {
    const used = new Set(live("todo").map((i) => i.data.cat).concat(live("routine").map((i) => i.data.cat)));
    cats().filter((c) => c.updated_at === 1 && !used.has(c.id)).forEach((c) => list.push(make(c.id, "category", { ...c.data, archived: true })));
  }
  await persist(list).catch(() => toast("이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요."));
  Sync.soon(100);
  return list.filter((i) => i.kind !== "category").length;
}
async function exportXlsx() {
  try { await loadScript("xlsx.min.js"); } catch { return toast("엑셀 기능을 불러오지 못했어요. 새로고침해 주세요."); }
  const by = (a, b) => ((a.data.date || "") < (b.data.date || "") ? -1 : (a.data.date || "") > (b.data.date || "") ? 1 : (a.data.order || 0) - (b.data.order || 0));
  const cut = (s) => String(s || "").slice(0, 32000);
  const wb = XLSX.utils.book_new();
  const t = [["날짜", "카테고리", "할 일", "완료", "시간", "메모"], ...live("todo").sort(by).map(({ data: d }) => [d.date || "", catOf(d.cat)?.data.name || "", cut(d.title), d.done ? "O" : "X", d.time || "", cut(d.memo)])];
  const y = [["날짜", "이모지", "일기"], ...live("diary").sort(by).map(({ data: d }) => [d.date, d.emoji || "", cut(d.text)])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(t), "할 일");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(y), "일기");
  const name = `haruzip-${today()}.xlsx`;
  if (!window.HARU_CONFIG?.store) return XLSX.writeFile(wb, name);
  const dl = await window.claude?.use?.("downloads");
  if (!dl) return toast("여기서는 파일을 저장할 수 없어요. 브라우저에서 열어 주세요.");
  try { await dl.save({ filename: name, data: new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }) }); } catch { toast("파일을 저장하지 않았어요."); }
}

/* ───────── 시작 ───────── */
function theme() {
  const t = pref.get("theme", "") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = t;
  if (items.size) renderSoft();
}
theme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);
document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { if (tab !== b.dataset.tab) { tab = b.dataset.tab; scrollTo(0, 0); } render(); }));
let lastDay = today();
document.addEventListener("visibilitychange", () => { // 자정이 지나면 오늘로
  if (!document.hidden && today() !== lastDay) { if (sel === lastDay && !dlg.open) go(today()); else renderSoft(); lastDay = today(); }
});

(async () => {
  const remote = window.HARU_CONFIG?.store; // 비공개 페이지에서는 브라우저가 아니라 페이지 저장소에 저장
  if (!remote) try {
    db = await openDB();
    await new Promise((ok, no) => { const r = db.transaction("items").objectStore("items").getAll(); r.onsuccess = () => { r.result.forEach((i) => items.set(i.id, i)); ok(); }; r.onerror = () => no(r.error); });
  } catch { toast("이 브라우저에서는 저장이 안 돼요. 시크릿 모드라면 일반 창에서 열어 주세요."); }
  if (!items.size && !remote) await seed();
  Sync.on = !remote && !!(window.HARU_CONFIG?.supabaseUrl && window.HARU_CONFIG?.supabaseKey);
  render();
  Sync.init();
  navigator.storage?.persist?.().catch(() => {});
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
