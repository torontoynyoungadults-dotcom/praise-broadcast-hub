/**
 * 폐회송 — 축도 직전에 부르는 곡. 보통 1년에 한 번 정도만 바뀝니다.
 * 찬양팀마다 '설정' 시트에 한 줄('폐회송:<팀명>', 값은 JSON) — "관리"에서 바꿉니다.
 * 저장해 두면, 그 뒤로 여는 모든 주(행사 제외)의 예배콘티에 '구분'=폐회송 곡으로 자동으로 들어갑니다
 * (routes/conti.js 의 ensureClosingHymn — 이미 그 주에 들어가 있으면 다시 넣지 않아, 그 주만 따로 고쳐도 됩니다).
 * 기본 악보(파일 · 링크)도 여기 함께 저장해 두면(getSheets/addSheets/removeSheet), 매주 만들어지는 폐회송 곡에
 * 그대로 복사돼 붙습니다 (routes/conti.js 의 ensureClosingHymn).
 *
 * 2026-12 — 연도별: 연도마다 따로 정함. 2026년(BASE_YEAR)은 예전 키 '폐회송:<팀명>' 그대로, 그 밖의 해는 '폐회송:<팀명>:<연도>'.
 * 어떤 해를 아직 정하지 않았으면 그 앞 해 중 가장 가까운(정해 둔) 해 것을 씁니다 (2027년을 정하기 전엔 2026년 곡).
 * 모든 함수의 마지막 인자 year — 연도(2027) 또는 날짜('2027-01-03'). 비우면 오늘(토론토) 연도.
 */
const sheetsDb = require('./sheetsDb');

const PREFIX = '폐회송:';
const BASE_YEAR = 2026;                                   // 예전(연도 없는) 키가 이 해의 값
function yearOf(y) {
  const m = /^(\d{4})/.exec(String(y == null ? '' : y));
  if (m) return Number(m[1]);
  return Number(new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto', year: 'numeric' }));
}
const keyOf = (team, year) => (year <= BASE_YEAR ? PREFIX + team : PREFIX + team + ':' + year);
const FIELDS = ['제목', '팀', 'Key', 'BPM', '송폼', '유튜브', '비고'];
const MAX = { 제목: 80, 팀: 60, Key: 8, BPM: 4, 송폼: 120, 유튜브: 300, 비고: 300 };
const DESC = '폐회송(축도 직전 찬양) 기본값 — 관리에서 바꿈. 매주 콘티에 자동으로 들어가요.';

function clean(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }

/** 저장된 전체 값(제목 등 + 악보) 그대로 — 내부용. 읽기 실패하면 빈 값. */
/** 그 해에 저장된 값 그대로 (없으면 {}) — 앞 해로 넘어가지 않음 */
async function load(team, year, opts) {
  try {
    const k = keyOf(team, yearOf(year));
    const r = (await sheetsDb.readAll('설정', opts)).find((x) => x['키'] === k);
    return (r && r['값']) ? JSON.parse(r['값']) : {};
  } catch (e) { return {}; }
}
async function store(team, year, v) {
  const y = yearOf(year), k = keyOf(team, y);
  const row = { '키': k, '값': JSON.stringify(v), '설명': DESC + (y > BASE_YEAR ? ` (${y}년)` : ` (${BASE_YEAR}년)`) };
  const ex = (await sheetsDb.readAll('설정', { fresh: true })).find((x) => x['키'] === k);
  if (ex) await sheetsDb.updateRow('설정', ex.__row, row); else await sheetsDb.appendRow('설정', row);
}
/** 정해 둔 해들 (제목이 있는 해) — 오름차순 */
async function yearsSet(team) {
  try {
    const rows = await sheetsDb.readAll('설정');
    const out = [];
    rows.forEach((r) => {
      const k = String(r['키'] || ''); let y = 0;
      if (k === PREFIX + team) y = BASE_YEAR; else if (k.indexOf(PREFIX + team + ':') === 0) y = Number(k.slice((PREFIX + team + ':').length)) || 0;
      if (!y) return;
      try { if (clean(JSON.parse(r['값'] || '{}')['제목'], 80)) out.push(y); } catch (e) { /* 깨진 값 */ }
    });
    return Array.from(new Set(out)).sort((a, b) => a - b);
  } catch (e) { return []; }
}
/** 그 해에 실제로 쓰는 해 — 그 해를 정했으면 그 해, 아니면 그 앞 해 중 가장 가까운 정한 해 (없으면 0) */
async function resolveYear(team, year) {
  const y = yearOf(year), set = await yearsSet(team);
  const prev = set.filter((x) => x <= y);
  return prev.length ? prev[prev.length - 1] : 0;
}

/** 그 해(또는 날짜)의 기본값 — 정한 해가 없으면 null */
async function get(team, year) {
  const ry = await resolveYear(team, year);
  if (!ry) return null;
  const v = await load(team, ry);
  const out = {}; FIELDS.forEach((k) => { out[k] = clean(v[k], MAX[k]); });
  return out['제목'] ? out : null;
}

/** 제목 · 팀 · Key 등 글 칸만 바꿉니다 — 악보(getSheets)는 그대로 둡니다. */
async function save(team, input, year) {
  input = input || {};
  const prev = await load(team, year, { fresh: true });
  const next = Object.assign({}, prev);
  FIELDS.forEach((k) => { next[k] = clean(input[k], MAX[k]); });
  await store(team, year, next);
  const out = {}; FIELDS.forEach((k) => { out[k] = next[k]; });
  return out;
}

/** 기본 악보 목록 — [{제목, 링크}] · exact=true 면 그 해에 올린 것만 (관리 화면), 아니면 실제로 쓰는 해의 것 (콘티에 넣을 때) */
async function getSheets(team, year, exact) {
  const ry = exact ? yearOf(year) : await resolveYear(team, year);
  if (!ry) return [];
  const v = await load(team, ry);
  return Array.isArray(v['악보']) ? v['악보'].filter((x) => x && x['링크']).map((x) => ({ 제목: clean(x['제목'], 80) || '악보', 링크: clean(x['링크'], 500), 원본: clean(x['원본'], 500), 자르기: clean(x['자르기'], 2000), 머리말: String(x['머리말'] || ''), 악기: clean(x['악기'], 60) })) : [];
}

/** 기본 악보 더하기 — items: [{제목, 링크}] (링크 없는 건 무시) */
async function addSheets(team, items, year) {
  const v = await load(team, year, { fresh: true });
  const list = Array.isArray(v['악보']) ? v['악보'].slice() : [];
  ([].concat(items || [])).forEach((it) => {
    const link = clean(it && it['링크'], 500);
    if (link) list.push(Object.assign({ 제목: clean(it['제목'], 80) || '악보', 링크: link }, it['원본'] ? { 원본: clean(it['원본'], 500), 자르기: clean(it['자르기'], 2000) } : {}, it['악기'] ? { 악기: clean(it['악기'], 60) } : {}));   // 원본 — 머리말 없는 원래 파일 (매주 그 주 곡 정보로 머리말을 다시 달 때)
  });
  v['악보'] = list;
  await store(team, year, v);
  return list;
}

/** 기본 악보 목록을 통째로 바꿈 (머리말을 새로 만든 뒤) */
async function setSheets(team, list, year) {
  const v = await load(team, year, { fresh: true });
  v['악보'] = list.map((x) => { const o = { 제목: x['제목'], 링크: x['링크'] }; ['원본', '자르기', '머리말', '악기'].forEach((k) => { if (x[k]) o[k] = x[k]; }); return o; });
  await store(team, year, v);
}

/** 기본 악보 하나 지우기 (idx = getSheets가 돌려준 배열의 자리) */
async function removeSheet(team, idx, year) {
  const v = await load(team, year, { fresh: true });
  const list = Array.isArray(v['악보']) ? v['악보'].slice() : [];
  idx = Number(idx);
  if (Number.isInteger(idx) && idx >= 0 && idx < list.length) list.splice(idx, 1);
  v['악보'] = list;
  await store(team, year, v);
  return list;
}

/* ---------------------------------------------------------------- 참고 음원(MP3) — 2026-12. 악보와 같은 방식 ('음원' 목록 [{제목, 링크}])
 * 매주 폐회송 곡이 들어갈 때 그 주의 녹음 탭에 '구분'=참고 · 제목=폐회송 제목 으로 같이 들어가요 (routes/conti.js 의 ensureClosingHymn) */
async function getAudio(team, year, exact) {
  const ry = exact ? yearOf(year) : await resolveYear(team, year);
  if (!ry) return [];
  const v = await load(team, ry);
  return Array.isArray(v['음원']) ? v['음원'].filter((x) => x && x['링크']).map((x) => ({ 제목: clean(x['제목'], 80) || '참고 음원', 링크: clean(x['링크'], 500) })) : [];
}
async function addAudio(team, items, year) {
  const v = await load(team, year, { fresh: true });
  const list = Array.isArray(v['음원']) ? v['음원'].slice() : [];
  ([].concat(items || [])).forEach((it) => { const link = clean(it && it['링크'], 500); if (link) list.push({ 제목: clean(it['제목'], 80) || '참고 음원', 링크: link }); });
  v['음원'] = list;
  await store(team, year, v);
  return list;
}
async function removeAudio(team, idx, year) {
  const v = await load(team, year, { fresh: true });
  const list = Array.isArray(v['음원']) ? v['음원'].slice() : [];
  idx = Number(idx);
  const gone = Number.isInteger(idx) && idx >= 0 && idx < list.length ? list.splice(idx, 1)[0] : null;
  v['음원'] = list;
  await store(team, year, v);
  return gone;
}

/** 추가해 둔 해를 통째로 지움 (2026년 = 처음 값은 지우지 않음) — 그 해에는 다시 앞 해 곡이 들어감 */
async function removeYear(team, year) {
  const y = Number(year); if (!(y > BASE_YEAR)) return false;
  const row = (await sheetsDb.readAll('설정', { fresh: true })).find((x) => x['키'] === keyOf(team, y));
  if (row) await sheetsDb.deleteRow('설정', row.__row);
  return !!row;
}

module.exports = { removeYear, get, save, getSheets, addSheets, setSheets, removeSheet, getAudio, addAudio, removeAudio, yearsSet, resolveYear, yearOf, FIELDS, BASE_YEAR };
