/**
 * 악기별 악보 (2026-12) — 관리의 폐회송 악보에 악기를 정해 두면 그 악기를 맡은 사람에게만 기본 악보 뒤에 이어서 보입니다.
 *  · 악보저장소 '악기' 칸 = '베이스' 또는 '피아노,신디'. 비어 있으면 모두가 보는 기본 악보
 *  · 내 악기 = 그날 편성에서 맡은 자리. 그날 편성에 없으면 회원 정보의 역할(건반 → 피아노 · 신디)
 *  · 모두가 같이 받는 것(인쇄용 PDF · 메일 · 방송팀 화면 · 공유 링크)에는 기본 악보만
 */
const sheetsDb = require('./sheetsDb');
const liveStore = require('./liveStore');
const { canonicalPosition, POSITION_ROLE_HINT } = require('./positions');

const INS = ['피아노', '신디', '드럼', '베이스', '일렉', '어쿠기타'];
/** 폼 값(글 · 배열) → 아는 악기만 정해진 순서로 '피아노,신디' */
function clean(v) {
  const has = new Set([].concat(v == null ? [] : v).join(',').split(',').map((x) => canonicalPosition(x.trim())));
  return INS.filter((x) => has.has(x)).join(',');
}
const of = (row) => clean(row && row['악기']);
const label = (v) => clean(v).split(',').filter(Boolean).join(' · ');
/** mine(악기 배열)인 사람에게 보이는 악보인가 */
function sees(row, mine) { const t = of(row); return !t || t.split(',').some((x) => (mine || []).includes(x)); }
/** 모두가 보는 기본 악보만 */
const common = (rows) => (rows || []).filter((r) => !of(r));

/** 이 예배에서 이 사람의 악기들 */
async function mineOf(team, scope, name) {
  name = String(name || '').trim(); if (!name) return [];
  try {
    const here = (await sheetsDb.readAll('찬양편성')).filter((r) => r['팀ID'] === team && String(r['이름'] || '').trim() === name && liveStore.inScope(r, scope)).map((r) => canonicalPosition(String(r['포지션'] || '').trim()));
    if (here.length) return INS.filter((x) => here.includes(x));
    const split = (v) => String(v || '').split(/[,·/]/).map((x) => x.trim());
    const m = (await sheetsDb.readAll('회원')).find((r) => String(r['이름'] || '').trim() === name && split(r['소속팀']).includes(team));
    const roles = split(m && m['역할']);
    return INS.filter((x) => roles.includes(x) || (POSITION_ROLE_HINT[x] || []).some((h) => roles.includes(h)));
  } catch (e) { console.error('[악기별 악보 — 내 악기 찾기 실패]', e && e.message); return []; }
}
module.exports = { INS, clean, of, label, sees, common, mineOf };
