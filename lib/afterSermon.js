/**
 * 설교 후 찬양 안내 — 곡을 따로 올리지 않은 주에 「설교 후」 자리에 보이는 말.
 * 기본: 찬송가를 부르고, 기도 반주는 콘티 마지막 곡. 그 주만 다르면 콘티의 「바꾸기」 에서 고침.
 * '설정' 시트에 고친 주만 한 줄 — 키 '설교후:<팀>:<날짜 | ev-행사ID>', 값 {"m":"last"} | {"m":"text","t":"…"}. 기본으로 되돌리면 줄을 지움.
 */
const sheetsDb = require('./sheetsDb');

const MAX = 80;
const keyOf = (team, scope) => `설교후:${team}:${scope && scope.event ? 'ev-' + scope.event : (scope && scope.date) || ''}`;
const clean = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX);

/** 고르고 적은 값 → 저장할 모양 (기본 = m:'') */
function norm(mode, text) {
  if (mode === 'last') return { m: 'last', t: '' };
  const t = clean(text);
  return mode === 'text' && t ? { m: 'text', t } : { m: '', t: '' };
}
function parse(v) { try { const o = JSON.parse(v || '{}'); return norm(o.m, o.t); } catch (e) { return norm(''); } }

async function get(team, scope, opts) {
  try { const k = keyOf(team, scope), r = (await sheetsDb.readAll('설정', opts)).find((x) => x['키'] === k); return parse(r && r['값']); }
  catch (e) { return norm(''); }
}
/** 저장 — 돌려줌: { before, after } */
async function set(team, scope, mode, text) {
  const k = keyOf(team, scope), after = norm(mode, text);
  const ex = (await sheetsDb.readAll('설정', { fresh: true })).find((x) => x['키'] === k), before = parse(ex && ex['값']);
  if (!after.m) { if (ex) await sheetsDb.deleteRow('설정', ex.__row); }
  else {
    const row = { '키': k, '값': JSON.stringify(after.m === 'text' ? after : { m: after.m }), '설명': '설교 후 찬양 안내 — 이 예배만 기본(찬송가 · 기도 반주는 마지막 곡)과 다름' };
    if (ex) await sheetsDb.updateRow('설정', ex.__row, row); else await sheetsDb.appendRow('설정', row);
  }
  return { before, after };
}

/** 화면에 보일 말 { main, sub } — last: 콘티 마지막 곡 제목(없으면 제목 없이) */
function words(note, last) {
  const t = clean(last), song = '마지막 곡' + (t ? ` 「${t}」` : '');
  if (note && note.m === 'last') return { main: song, sub: '부른 뒤 기도' };
  if (note && note.m === 'text') return { main: note.t, sub: '' };
  return { main: '찬송가', sub: '기도 반주는 ' + song };
}
const text = (note, last) => { const w = words(note, last); return [w.main, w.sub].filter(Boolean).join(' · '); };
/** 설교 후 곡을 따로 올렸으면 기본 안내는 맞지 않으니 숨김 (그 주에 일부러 적은 말은 보임) */
const visible = (note, hasSong) => !hasSong || !!(note && note.m);

module.exports = { get, set, words, text, visible, keyOf, MAX };
