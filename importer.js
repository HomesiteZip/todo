// 엑셀/CSV 를 읽어서 할 일·일기로 바꾸는 부분 (화면과 분리된 순수 함수들)
(function () {
  const FIELDS = {
    date: ["날짜", "일자", "date", "day", "일시", "예정일", "시작일", "작성일"],
    title: ["할일", "내용", "제목", "투두", "todo", "task", "title", "content", "text", "일기", "diary"],
    category: ["카테고리", "분류", "category", "목표", "goal", "그룹", "group"],
    done: ["완료여부", "완료", "상태", "done", "status", "체크", "completed", "달성", "iscompleted"],
    time: ["시간", "알림", "time", "시각"],
    memo: ["메모", "memo", "note", "비고", "설명"],
    emoji: ["이모지", "기분", "emoji", "mood"],
  };
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[\s_\-()[\]:·]/g, "");
  const pad = (n) => String(n).padStart(2, "0");

  function ymd(y, m, d) {
    y = +y; m = +m; d = +d;
    if (y < 100) y += 2000;
    const t = new Date(y, m - 1, d);
    if (y < 1990 || y > 2100 || t.getMonth() !== m - 1 || t.getDate() !== d) return null;
    return `${y}-${pad(m)}-${pad(d)}`;
  }

  function parseDate(v, yearHint) {
    if (v == null || v === "" || typeof v === "boolean") return null;
    const s = String(v).trim();
    let m;
    if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return ymd(m[1], m[2], m[3]);
    if (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 80000) { // 엑셀 날짜 숫자
      const t = new Date(Math.floor(+s) * 864e5 - 25569 * 864e5);
      return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
    }
    if (/^1\d{12}$/.test(s)) { const t = new Date(+s); return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
    if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) { // 표준시 표기는 내 시간대로
      const t = new Date(s);
      if (!isNaN(t)) return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate());
    }
    if ((m = s.match(/^(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)/))) return ymd(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)/))) return ymd(m[1], m[2], m[3]);
    if (yearHint && (m = s.match(/^(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/))) return ymd(yearHint, m[1], m[2]);
    return null;
  }

  function parseDone(v) {
    if (typeof v === "boolean") return v;
    const s = String(v ?? "").trim().toLowerCase();
    if (!s) return false;
    if (/^(x|✗|✕|❌|n|no|false|f|0|0%|-|☐|□|○ ?아님|todo|to do|open)$/.test(s)) return false;
    if (/미완|미달성|안 ?함|안됨|않|진행|예정|대기|실패|not|incomplete|pending/.test(s)) return false;
    return true;
  }

  function parseTime(v) {
    if (v == null || v === "") return "";
    if (typeof v === "number") {
      const f = v % 1;
      if (!f) return "";
      const min = Math.round(f * 1440) % 1440;
      return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
    }
    const m = String(v).match(/(오전|오후|am|pm)?\s*(\d{1,2})\s*[:시]\s*(\d{1,2})?\s*분?(?::\d{2})?\s*(am|pm)?/i);
    if (!m) return "";
    let h = +m[2];
    const ap = (m[1] || m[4] || "").toLowerCase();
    if ((ap === "오후" || ap === "pm") && h < 12) h += 12;
    if ((ap === "오전" || ap === "am") && h === 12) h = 0;
    return h < 24 && +(m[3] || 0) < 60 ? `${pad(h)}:${pad(m[3] || 0)}` : "";
  }

  function headerMatch(cells) {
    const cand = [];
    cells.forEach((c, i) => {
      const n = norm(c);
      if (!n || n.length > 20) return;
      for (const f in FIELDS) FIELDS[f].forEach((w, rank) => {
        if (n === w) cand.push([100 - rank, f, i]);
        else if (w.length > 1 && n.includes(w)) cand.push([50 - rank, f, i]);
      });
    });
    cand.sort((a, b) => b[0] - a[0]);
    const map = {}, used = new Set();
    for (const [, f, i] of cand) if (!(f in map) && !used.has(i)) { map[f] = i; used.add(i); }
    return map;
  }

  function guess(sheet) {
    const { rows, name } = sheet;
    let best = { score: 0, row: -1, map: {} };
    rows.slice(0, 15).forEach((r, i) => {
      const map = headerMatch(r), score = Object.keys(map).length;
      const looksData = r.some((c) => parseDate(c));
      if (!looksData && score > best.score) best = { score, row: i, map };
    });
    const map = Object.assign({}, best.map);
    const body = rows.slice(best.row + 1, best.row + 201);
    const width = Math.max(0, ...rows.slice(0, 200).map((r) => r.length));
    // 제목 줄로 못 찾은 칸은 내용을 보고 추측
    const used = () => new Set(Object.values(map));
    const ratio = (i, fn) => {
      const v = body.map((r) => r[i]).filter((c) => c !== "" && c != null);
      return v.length ? v.filter(fn).length / v.length : 0;
    };
    const pick = (score, min) => {
      let bi = -1, bs = min;
      for (let i = 0; i < width; i++) if (!used().has(i)) { const s = score(i); if (s > bs) { bs = s; bi = i; } }
      return bi;
    };
    if (!("date" in map)) { const i = pick((c) => ratio(c, (v) => !!parseDate(v, sheet.year)), 0.6); if (i >= 0) map.date = i; }
    if (!("title" in map)) {
      const i = pick((c) => {
        const v = body.map((r) => r[c]).filter((x) => typeof x === "string" && x.trim());
        return v.length ? new Set(v).size + v.reduce((a, x) => a + Math.min(x.length, 60), 0) / v.length : 0;
      }, 1);
      if (i >= 0) map.title = i;
    }
    if (!("done" in map)) {
      const i = pick((c) => ratio(c, (v) => typeof v === "boolean" || /^(o|x|✓|✔|✅|❌|완료|미완료|true|false|y|n|☑|☐)$/i.test(String(v).trim())), 0.8);
      if (i >= 0) map.done = i;
    }
    const heads = best.row >= 0 ? rows[best.row].map(norm) : [];
    const diary = /일기|diary/i.test(name) || (heads.some((h) => /일기|diary/.test(h)) && !heads.some((h) => /할일|todo|투두/.test(h)));
    const type = map.title == null || !rows.length ? "skip" : diary ? "diary" : "todo";
    return { headerRow: best.row, map, type, width, fill: true };
  }

  // todo mate 내보내기: 시트 = 카테고리, 한 줄 = 하루, 할 일은 옆 칸으로 늘어남
  function todomate(sheet, ws) {
    const h = sheet.rows.findIndex((r) => norm(r[0]) === "날짜" && /^(할일|일기)$/.test(norm(r[1])));
    if (h < 1 || !sheet.year || sheet.rows[h].slice(2).some((c) => c !== "" && norm(c) !== norm(sheet.rows[h][1]))) return null;
    const base = XLSX.utils.decode_range(ws["!ref"]).s;
    const rgb = ws[XLSX.utils.encode_cell({ r: base.r + h + 1, c: base.c })]?.s?.fgColor?.rgb;
    const category = String(sheet.rows.slice(0, h).flat().find((c) => String(c).trim()) || sheet.name).trim();
    const diary = norm(sheet.rows[h][1]) === "일기", out = [], missed = [];
    for (const r of sheet.rows.slice(h + 1)) {
      const date = parseDate(r[0], sheet.year);
      if (diary) { // 이모지 칸, 본문 칸
        const v = r.slice(1).map((c) => String(c).trim()), emoji = v.length > 1 && [...v[0]].length <= 8 && !/[가-힣a-z0-9]/i.test(v[0]) ? v.shift() : "";
        const text = v.filter(Boolean).join("\n");
        if (text || emoji) out.push({ type: "diary", date, title: text, category: "", emoji });
        continue;
      }
      r.slice(1).forEach((c) => {
        const [title, ...rest] = String(c).trim().split(/\r?\n/);
        if (!title) return;
        if (!date) missed.push(title);
        out.push({ type: "todo", date, title: title.trim(), memo: rest.join("\n").trim(), category, time: "", emoji: "" });
      });
    }
    return { diary, category, color: rgb ? "#" + rgb.slice(-6).toUpperCase() : null, out, undated: missed.length };
  }

  async function readFile(file) {
    const buf = await file.arrayBuffer();
    let wb;
    if (/\.(csv|tsv|txt)$/i.test(file.name)) {
      let text;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
      catch { text = new TextDecoder("euc-kr").decode(buf); }
      wb = XLSX.read(text.replace(/^\uFEFF/, ""), { type: "string", raw: true });
    } else {
      wb = XLSX.read(buf, { type: "array", cellStyles: true });
    }
    return wb.SheetNames.map((name) => {
      const ws = wb.Sheets[name];
      const rows = ws["!ref"] ? XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "", blankrows: true }) : [];
      const base = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).s : { r: 0, c: 0 };
      (ws["!merges"] || []).forEach((m) => { // 합쳐진 칸은 모두 같은 값으로
        const v = rows[m.s.r - base.r]?.[m.s.c - base.c];
        for (let r = m.s.r; r <= m.e.r; r++) for (let c = m.s.c; c <= m.e.c; c++)
          if (rows[r - base.r]) rows[r - base.r][c - base.c] = v ?? "";
      });
      const y = (name.match(/20\d{2}/) || file.name.match(/20\d{2}/) || [])[0];
      const sheet = { name, rows, year: y ? +y : null };
      const mate = sheet.rows.length ? todomate(sheet, ws) : null;
      if (mate) return Object.assign(sheet, { mate, type: "todo" });
      return Object.assign(sheet, guess(sheet));
    });
  }

  // 시트 하나를 기록 목록으로 변환
  function convert(sheet) {
    const out = [], { map } = sheet;
    let last = null, filled = 0, undated = 0;
    if (sheet.type === "skip" || map.title == null) return { out, filled, undated };
    const get = (r, f) => (map[f] == null ? "" : r[map[f]] ?? "");
    for (const r of sheet.rows.slice(sheet.headerRow + 1)) {
      const rawDate = get(r, "date");
      let date = parseDate(rawDate, sheet.year);
      if (date) last = date;
      const title = String(get(r, "title")).trim();
      if (!title) continue;
      if (!date && String(rawDate).trim() === "" && sheet.fill && last) { date = last; filled++; }
      if (!date) undated++;
      out.push({
        type: sheet.type, date, title,
        category: String(get(r, "category")).trim(),
        done: map.done == null ? true : parseDone(get(r, "done")),
        time: parseTime(get(r, "time")),
        memo: String(get(r, "memo")).trim(),
        emoji: String(get(r, "emoji")).trim(),
      });
    }
    return { out, filled, undated };
  }

  window.HaruImport = { readFile, convert, parseDate, parseDone, parseTime, FIELDS };
})();
