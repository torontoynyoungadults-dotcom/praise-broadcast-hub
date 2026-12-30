/** 스케줄표 기간 — 오늘 ~ 다음 주일 사이의 주일 외 예배가 빠지지 않는지.  node scripts/test-sched-range.js */
const path = require('path'), ROOT = path.join(__dirname, '..');
const T = 'Kairos', ev = (ID, 날짜) => ({ ID, 팀ID: T, 이름: ID, 날짜 });
const DB = { '특별예배': [ev('past', '2026-12-28'), ev('today', '2026-12-30'), ev('nye', '2026-12-31'), ev('sat', '2027-01-02'), ev('later', '2027-01-06'), ev('far', '2028-01-01')] };
const p = require.resolve(path.join(ROOT, 'lib/sheetsDb'));
require.cache[p] = { id: p, filename: p, loaded: true, exports: new Proxy({ readAll: async (t) => DB[t] || [], getSetting: async (k, f) => f }, { get: (t, k) => (k in t ? t[k] : async () => null) }) };
const week = require(path.join(ROOT, 'lib/weekUtil')); let now = '2026-12-30';
week.todayStr = () => now; week.normalizeDate = () => { const d = new Date(now + 'T12:00:00'); d.setDate(d.getDate() + (7 - d.getDay()) % 7); return d.toISOString().slice(0, 10); };
const { FNS } = require(path.join(ROOT, 'lib/hubApi'));
let bad = 0; const eq = (n, a, b) => { const o = a.join() === b.join(); if (!o) bad++; console.log((o ? '  ✓ ' : '  ✗ ') + n + (o ? '' : ' → ' + a.join())); };
(async () => {
  const get = async (r) => { const d = await FNS.worshipSchedule({ team: T, name: 'x' }, r); return d.rows; }, evs = async (r) => (await get(r)).filter((x) => x.event).map((x) => x.event.name);
  eq('앞으로 3개월: 오늘부터', await evs('next3'), ['today', 'nye', 'sat', 'later']); eq('앞으로 6개월', await evs('next6'), ['today', 'nye', 'sat', 'later']);
  eq('날짜 순서: 주일보다 앞에', (await get('next3')).slice(0, 5).map((x) => x.date), ['2026-12-30', '2026-12-31', '2027-01-02', '2027-01-03', '2027-01-06']);
  eq('지난 3개월: 어제까지', await evs('past3'), ['past']); eq('앞뒤 3개월', await evs('around'), ['past', 'today', 'nye', 'sat', 'later']);
  now = '2027-01-03'; eq('오늘이 주일이면 지난 것은 안 나옴', await evs('next3'), ['later']);
  console.log(bad ? '실패 ' + bad : '통과'); process.exit(bad ? 1 : 0);
})();
