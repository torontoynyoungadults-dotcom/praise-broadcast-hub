/**
 * 폐회송 필기 이어 쓰기 — 폐회송 악보는 예배마다 새 파일(그 주 머리말 · 쪽 번호)이라, 같은 악보의 지난 예배 필기를 다음 예배로 이어 줍니다.
 *  · 같은 악보 = 원본 · 쪽 · 자르기가 같음 (관리에서 악보를 새로 올리면 처음부터)
 *  · 팀 필기는 팀에게, 나만 보기는 그 사람에게만. 「이 날만」(범위 = 예배키) 필기는 이어지지 않음
 *  · 지난 예배(오늘 이전)의 필기는 절대 바꾸지 않음. 앞으로의 예배만 채움
 *  · 이어받은 것을 '#이어<소유>' 층에 { 항목ID: 지문 } 으로 적어 둠 → 앞 예배에서 더 쓴 것은 또 이어지고, 이 예배에서 지운 것은 다시 안 생김
 */
const crypto = require('crypto');
const sheetsDb = require('./sheetsDb');
const liveStore = require('./liveStore');
const week = require('./weekUtil');

const BASE = '#이어';
let live = () => null;                                    // routes/live.js 가 실시간 서버를 알려 줌
function setLive(fn) { live = fn; }

const idOf = (it) => String((it && it.id) || '_');
function hash(it) {
  const o = {}; Object.keys(it || {}).sort().forEach((k) => { if (k !== 'ts' && k !== 'by' && k !== 'at') o[k] = it[k]; });
  return crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 10);
}
/** 앞 예배(src) → 이 예배(cur) 로 합침. base = 전에 이어받은 { id: 지문 }. 순수 계산 */
function merge(src, cur, base) {
  const out = cur.slice(), next = {}, at = new Map(out.map((it, i) => [idOf(it), i])), ids = new Set(); let changed = false;
  src.forEach((s) => {
    const id = idOf(s), h = hash(s), i = at.get(id); ids.add(id); next[id] = h;
    if (!(id in base)) { if (i === undefined) { out.push(s); changed = true; } }
    else if (base[id] !== h && i !== undefined && hash(out[i]) === base[id]) { out[i] = s; changed = true; }      // 앞에서 고친 것 — 여기서 손대지 않았으면 같이
  });
  const drop = new Set(Object.keys(base).filter((id) => !ids.has(id) && at.has(id) && hash(out[at.get(id)]) === base[id]));   // 앞에서 지운 것
  if (drop.size) changed = true;
  return { items: drop.size ? out.filter((it) => !drop.has(idOf(it))) : out, base: next, changed, baseChanged: JSON.stringify(next) !== JSON.stringify(base) };
}

/** 지금 이 악보를 열어 둔 화면이 있으면 건드리지 않음 (열린 화면이 가진 것으로 덮어써질 수 있어서) */
function isOpen(team, file) {
  const rt = live(); if (!rt || !rt.rooms) return false;
  for (const room of rt.rooms.values()) if (String(room.team || '') === String(team) && Array.from(room.layers.values()).some((l) => l.file === file)) return true;
  return false;
}
function step(team, a, b) {
  if (a.file === b.file) return 0;
  const owners = new Set(['*'].concat(liveStore.ownersOf(team, a.file), liveStore.ownersOf(team, b.file).filter((o) => o.startsWith(BASE)).map((o) => o.slice(BASE.length))).filter((o) => !o.startsWith(BASE)));
  let n = 0;
  owners.forEach((o) => {
    const raw = liveStore.readLayer(team, a.file, 'song', o), rec = liveStore.readLayer(team, b.file, 'song', BASE + o)[0], base = (rec && rec.h) || {};
    if (!raw.length && !Object.keys(base).length) return;
    const m = merge(o.startsWith('#') ? raw : liveStore.moveItems(raw, a.m, b.m), liveStore.readLayer(team, b.file, 'song', o), base);
    if (m.changed) { liveStore.writeLayer(team, b.file, 'song', o, m.items, '지난 예배 필기'); n++; }
    if (m.changed || m.baseChanged) liveStore.writeLayer(team, b.file, 'song', BASE + o, [{ id: '_', h: m.base }], '지난 예배 필기');
  });
  return n;
}

/** 이 예배의 폐회송 악보에 지난 예배 필기를 이어 붙임. 실패해도 조용히 (악보는 열려야 하니까) */
async function inherit(team, scope) {
  try {
    const [songs, sheets] = await Promise.all([sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('악보저장소')]);
    const closing = new Map(songs.filter((r) => r['팀ID'] === team && r['구분'] === '폐회송').map((r) => [String(r['ID']), r]));
    const parse = require('./sheetHeaders').parse, all = [];
    sheets.forEach((f) => {
      const song = f['팀ID'] === team && f['파일링크'] && closing.get(String(f['곡ID'])); if (!song) return;
      const how = parse(f); if (!how || (how.header && !how.sig)) return;                                          // 메모 없음 = 매주 같은 파일이라 이미 이어짐 · 지문 없음 = 이 주 머리말을 아직 만드는 중
      all.push({ date: String(song['날짜'] || ''), here: liveStore.inScope(song, scope), file: liveStore.sheetIdOf(team, f['파일링크']), m: how.m, from: [how.src, how.spec, how.crop, how.cont ? 1 : 0].join('|') });
    });
    const mine = all.filter((x) => x.here); if (!mine.length) return 0;
    const today = week.todayStr(); if (!mine.some((x) => x.date >= today)) return 0;
    await liveStore.loadAnnos();
    const rt = live(); if (rt && rt.flushAll) rt.flushAll();
    let n = 0;
    mine.forEach((t) => {
      const chain = all.filter((x) => x.from === t.from && x.date && (x === t || x.date < t.date)).sort((a, b) => a.date.localeCompare(b.date));
      chain.forEach((cur, i) => {
        if (cur.date < today || isOpen(team, cur.file)) return;
        for (let j = i - 1; j >= 0; j--) if (chain[j].date < cur.date && (liveStore.ownersOf(team, chain[j].file).length || liveStore.readLayer(team, chain[j].file, 'song', '*').length)) { n += step(team, chain[j], cur); break; }
      });
    });
    return n;
  } catch (e) { console.error('[폐회송 필기 이어 쓰기 실패]', e && e.message); return 0; }
}
module.exports = { inherit, merge, setLive, BASE };
