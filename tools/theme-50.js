/**
 * 50주년 테마 "네이비 · 하늘 · 금" — V13 흑녹 · 금 색을 2027 주보 색으로 옮기는 도구.
 *   node tools/theme-50.js <css 파일 …>   (제자리에서 고침 · 다시 돌려도 결과는 같음)
 *   · 흑녹 계열 → 네이비 · 따뜻한 회색/상아 → 하늘빛 회색 · 진한 황동 글씨 → 파랑. 밝은 금은 그대로 둡니다(선 · 강조).
 *   · 성공(초록) · 주의(적갈) · 오류(빨강) · 순수 회색 · 필기 색(js)은 건드리지 않습니다.
 *   · 머리 모자이크 · 제목 모양 같은 "모양" 은 public/css/theme50.css 가 맡습니다.
 */
const fs = require('fs');
const KEEP = new Set(['#2E6A4F', '#86E0B0', '#15803D', '#7FCFA5', '#8FE0BF', '#F7EEE2', '#CFE0D8']);
const hex = (c) => '#' + c.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase();
function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn), l];
}
function rgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
const P = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const EXACT = { '#0F1A16': '#0B1B3F', '#17201C': '#0B1B3F', '#5C6660': '#4A5A7A', '#4C5650': '#3F5072', '#E4E3DF': '#CFD9EA', '#EEEDEA': '#DCE4F0', '#DEDDD8': '#CFD9EA', '#CFCDC6': '#B9C7DF', '#FBF7EC': '#EDF1F9', '#F3E9CF': '#DDE7F6', '#C6A664': '#D9B56A', '#E2CC97': '#F0D79C', '#F3F3F1': '#FFFFFF' };
/** kind: ink 글씨 · bd 테두리 · bg 나머지 · var 변수 */
function map(c, kind, live) {
  const H = hex(c); if (KEEP.has(H)) return c;
  const [h, s, l] = hsl(c);
  if (s === 0) return c;
  const gold = s >= 0.25 && h >= 33 && h <= 56;
  if (gold && l < 0.82) {
    if ((kind === 'ink' || kind === 'var') && l < 0.45) return P('#1F4E9E');
    if (kind === 'bd' && !live) return P(l < 0.45 ? '#8FA6CC' : '#B9C7DF');
    return EXACT[H] ? P(EXACT[H]) : c;
  }
  if (kind === 'ink' && l >= 0.74 && (gold || h < 60) && h >= 30) return H === '#E2CC97' ? P('#F0D79C') : gold && l < 0.87 && s > 0.45 ? c : P(l > 0.85 ? '#F3F6FC' : '#DCE4F4');
  if (EXACT[H]) return P(EXACT[H]);
  if (h >= 88 && h <= 205) {                                   // 흑녹 · 상록 · 푸른 회색
    if (s > 0.35 && l > 0.3) return c;
    if (l < 0.3) return rgb(221, 0.66, 0.085 + l * 0.8);
    if (l < 0.7) return rgb(219, 0.24, l);
    return rgb(216, 0.42, l);
  }
  if (h >= 30 && h < 88) {                                     // 상아 · 스톤 · 먹
    if (l < 0.32 && s < 0.35) return rgb(221, 0.66, 0.085 + l * 0.8);
    if (l >= 0.82) return rgb(216, 0.5, Math.min(0.975, l));
    if (s < 0.3) return rgb(218, 0.26, l);
  }
  return c;
}
function css(text, live) {
  return text.replace(/([\w-]+)(\s*:\s*)([^;{}]*)/g, (all, prop, sep, val) => {
    const kind = prop.startsWith('--') ? 'var' : /^(color|fill|stroke|caret-color|-webkit-text-fill-color)$/.test(prop) ? 'ink' : /^(border|outline)/.test(prop) ? 'bd' : 'bg';
    val = val.replace(/#[0-9a-fA-F]{6}(?![0-9a-fA-F])/g, (x) => { const o = hex(map(P(x), kind, live)); return o === x.toUpperCase() ? x : o; })
      .replace(/(rgba?\(\s*)(\d+)(\s*,\s*)(\d+)(\s*,\s*)(\d+)/g, (m, a, r, c1, g, c2, b) => { const o = map([+r, +g, +b], kind, live).map(Math.round); return a + o[0] + c1 + o[1] + c2 + o[2]; });
    if (/^--[\w-]*rgb$/.test(prop)) val = val.replace(/^(\d+)(\s*,\s*)(\d+)(\s*,\s*)(\d+)/, (m, r, c1, g, c2, b) => { const o = map([+r, +g, +b], 'var', live).map(Math.round); return o[0] + c1 + o[1] + c2 + o[2]; });
    return prop + sep + val;
  });
}
module.exports = { css, map };
if (require.main === module) process.argv.slice(2).forEach((f) => { const a = fs.readFileSync(f, 'utf8'), b = css(a, /worship/.test(f)); if (a !== b) fs.writeFileSync(f, b); console.log((a === b ? '그대로 ' : '바꿈 ') + f); });
