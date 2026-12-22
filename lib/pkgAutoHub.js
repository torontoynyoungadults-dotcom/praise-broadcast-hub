/**
 * 악보 PDF 자동 저장 — 허브 쪽 연결 (시계는 lib/pkgAuto.js, 만들기 · 저장은 routes/conti.js autoPackage)
 *  key = 팀|예배(날짜 또는 ev-행사ID). 서버가 다시 켜져도 이어지게 '설정' 탭 한 줄(키 「악보PDF자동대기」)에 마지막 저장 시각을 적어 둠
 */
const sheetsDb = require('./sheetsDb');
const liveStore = require('./liveStore');
const KEY = '악보PDF자동대기';

function create({ app, rt, conti, delayMs }) {
  let wait = Promise.resolve();
  const read = (row) => { try { const v = JSON.parse(String((row && row['값']) || '{}')); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
  const mark = (key, at) => {                                       // 한 번에 하나씩 (같은 줄을 고치므로)
    wait = wait.catch(() => {}).then(async () => {
      const row = await sheetsDb.findOne('설정', '키', KEY), v = read(row);
      if (at) v[key] = at; else { if (!(key in v)) return; delete v[key]; }
      const next = { '키': KEY, '값': JSON.stringify(v), '설명': '라이브 악보 마지막 저장 2시간 뒤 악보 PDF 를 새로 저장할 콘티 (앱이 씀 — 지우지 마세요)' };
      if (row) await sheetsDb.updateRow('설정', row.__row, next); else await sheetsDb.appendRow('설정', next);
    });
    return wait;
  };
  const auto = require('./pkgAuto').create(Object.assign({
    log: (...a) => console.error(...a), mark,
    pending: async () => Object.entries(read(await sheetsDb.findOne('설정', '키', KEY))).map(([key, at]) => ({ key, at: Number(at) })),
    busy: (key) => { const [team, room] = key.split('|'); return !!(rt && rt.peopleIn && rt.peopleIn(room, team) >= 2); },
    run: async (key) => {
      const i = key.indexOf('|'), team = key.slice(0, i), room = key.slice(i + 1);
      const r = await conti.autoPackage(app, team, liveStore.scopeOfRoom(room));
      if (r.saved) console.log('[악보 PDF 자동 저장]', key, r.name, r.drive ? '· 드라이브도 새것으로' : '');
      return r;
    },
  }, delayMs ? { delayMs } : {}));
  return Object.assign(auto, { touchRoom: (team, room) => {
    const k = String(room || '').split('|').pop().replace(/~.*$/, '');      // 방 이름은 '팀|예배(~세션)' — 예배 부분만
    if (team && k) auto.touch(String(team).trim() + '|' + k);
  } });
}
module.exports = { create, KEY };
