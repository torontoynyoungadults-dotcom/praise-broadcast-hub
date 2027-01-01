/** 앱 아이콘 배경 — 2027 주보 모자이크(스테인드글라스)를 벡터로. node scripts/icon-mosaic.js → public/icons/icon*.svg 의 <g id="mosaic"> 를 새로 씀 */
const fs = require('fs'), path = require('path'), D = path.join(__dirname, '../public/icons/');
let seed = 50; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const wave = (k) => (x) => -8 + k * 33 + Math.sin(x / 31 + k * 1.15) * 6.5 + Math.sin(x / 67 + k * 2.1) * 5;
const BLUE = ['#1B3F8C', '#16357A', '#244E9F', '#2F62B8', '#122B66', '#1D4796', '#3A6FC2', '#183A82'];
function mosaic() {
  let tiles = '', lines = '';
  for (let r = 0; r < 7; r++) {
    const a = wave(r), b = wave(r + 1); let x = -12 - R() * 14, t = 0;
    while (x < 205) {
      const w = 21 + R() * 19, n = x + w, nt = (R() - .5) * 11, mid = (p, q) => (p + q) / 2, f = (v) => v.toFixed(1);
      tiles += `<path fill="${BLUE[Math.floor(R() * BLUE.length)]}" d="M${f(x)} ${f(a(x))}L${f(mid(x, n))} ${f(a(mid(x, n)))}L${f(n)} ${f(a(n))}L${f(n + nt)} ${f(b(n + nt))}L${f(mid(x + t, n + nt))} ${f(b(mid(x + t, n + nt)))}L${f(x + t)} ${f(b(x + t))}Z"/>`;
      lines += `M${f(n)} ${f(a(n))}L${f(n + nt)} ${f(b(n + nt))}`; x = n; t = nt;
    }
    lines += 'M' + Array.from({ length: 33 }, (_, i) => `${i * 6 - 6} ${b(i * 6 - 6).toFixed(1)}`).join('L');
  }
  return `<g id="mosaic"><rect width="180" height="180" fill="#16357A"/>${tiles}<path fill="none" stroke="#D9B56A" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" d="${lines}"/><ellipse cx="90" cy="96" rx="132" ry="146" fill="url(#mv)"/></g>`;
}
const DEF = '<radialGradient id="mv"><stop offset="0" stop-color="#0B1B3F" stop-opacity=".97"/><stop offset=".46" stop-color="#0B1B3F" stop-opacity=".93"/><stop offset=".68" stop-color="#0B1B3F" stop-opacity=".3"/><stop offset="1" stop-color="#0B1B3F" stop-opacity=".1"/></radialGradient>';
const M = mosaic();
['icon.svg', 'icon-apple.svg', 'icon-maskable.svg'].forEach((f) => {
  let s = fs.readFileSync(D + f, 'utf8');
  if (s.includes('id="mosaic"')) s = s.replace(/<g id="mosaic">[\s\S]*?<\/g>/, M);
  else s = s.replace('</defs>', DEF + '</defs>').replace(/<rect width="180" height="180"[^>]*fill="#0B1B3F"\/>\s*<path d="M0 150[^>]*\/>/, M)
    .replace(/(<circle cx="90" cy="78" r="30" fill=)"#D9B56A"/, '$1"#FFFFFF"').replace('stroke="#D9B56A" stroke-width="3"', 'stroke="#F0D79C" stroke-width="3.4"').replace(/(<path d="M[^"]*" fill=)"#F0D79C"/g, '$1"#FFFFFF"');
  fs.writeFileSync(D + f, s);
});
