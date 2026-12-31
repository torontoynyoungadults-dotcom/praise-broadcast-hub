/** 시간 고르기 · 연습 메모 나누기.  node scripts/test-time-pick.js */
const fs = require('fs'), path = require('path'), t = require('../lib/timeSettings'); let bad = 0;
const eq = (n, a, b) => { a = JSON.stringify(a); b = JSON.stringify(b); if (a !== b) bad++; console.log((a === b ? '  ✓ ' : '  ✗ ') + n + (a === b ? '' : ' → ' + a)); };
eq('저장된 새벽', t.parse('05:30'), '05:30'); eq('5:30 은 예전처럼 오후', t.parse('5:30'), '17:30'); eq('18:30', t.parse('18:30'), '18:30');
eq('고른 값', [t.from({ a_h: '05', a_m: '30' }, 'a'), t.from({ a_h: '', a_m: '30' }, 'a'), t.from({ a_h: '23' }, 'a'), t.from({ a: '오후 5시' }, 'a'), t.from({ a_h: '99', a_m: '00' }, 'a')], ['05:30', '', '23:00', '17:00', '']);
eq('5분 단위가 아닌 값도 그대로', /value="13" selected/.test(t.pick('a', '11:13')), true);
const src = fs.readFileSync(path.join(__dirname, '../public/hub/hubshim.js'), 'utf8'), prSplit = new Function(src.slice(src.indexOf('function prFmt'), src.indexOf('function prPick')) + ';return prSplit;')();
[['오후 6시 30분 본당', '18:30', '본당'], ['저녁 7시 반 소예배실', '19:30', '소예배실'], ['오전 5시 30분', '05:30', ''], ['오후 7시 · 본당', '19:00', '본당'], ['본당', '', '본당'], ['', '', ''], ['19:00 본당', '19:00', '본당'], ['낮 12시 친교실', '12:00', '친교실'], ['7시 본당', '07:00', '본당'], ['6시 본당', '18:00', '본당']]
  .forEach(([n, time, place]) => { eq('메모 「' + n + '」', t.splitNote(n), { time, place }); eq('  화면도 같게', prSplit(n), { time, place }); });
console.log(bad ? '실패 ' + bad : '통과'); process.exit(bad ? 1 : 0);
