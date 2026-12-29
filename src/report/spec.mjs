// 보고서 조판의 정본. 묶을 때(CSS)와 쪽을 나눌 때(measure)가 같은 값을 쓴다
// 글자 크기와 간격의 정본(px). 화면형(scr), 서면형(ppr). CSS 변수와 쪽 나누기가 같은 값을 쓴다
import {emOf} from './face.mjs';

const PT = 4 / 3;
const MM = 96 / 25.4;
export const SPEC = {
  scr: {tt: 18 * PT, by: 12 * PT, sum: 13 * PT, band: 16 * PT, h2: 15 * PT, o: 13 * PT, d: 12.5 * PT, nt: 11.5 * PT, un: 11 * PT, tb: 12 * PT, lh: 1.62, lt: 1.45, cell: 6.5, gs: 18, go: 1, gt: 9, gb: 12, fig: 262, ap: 13 * PT},
  ppr: {tt: 20 * PT, by: 12 * PT, sum: 13 * PT, band: 16 * PT, h2: 14 * PT, o: 13 * PT, d: 13 * PT, nt: 11.5 * PT, un: 12 * PT, tb: 12 * PT, lh: 1.62, lt: 1.45, cell: 5, ct: 15, gs: 13, go: 3, gt: 9, gb: 8, fig: 262, ap: 13 * PT},
  full: {lh: 1.7, gs: 22, go: 3, gt: 11}, // 풀버전 화면형은 줄을 더 띄운다(scr에 덮어쓴다)
  fullp: {ct: 20, gs: 17, go: 5, gt: 11, gb: 11, fig: 240}, // 풀버전 서면형도 항목 사이를 더 띄운다(ppr에 덮어쓴다)
  snug: {lh: 1.5, gs: 12, cell: 5, gt: 7, gb: 8}, // 1쪽이 조금 넘칠 때 화면형에 덮어쓴다
  snugp: {lh: 1.5, ct: 10, gs: 7, go: 0, cell: 3, gt: 5, gb: 4}, // 1쪽이 조금 넘칠 때 서면형에 덮어쓴다
  // 결정을 기록해 한 쪽을 넘칠 때 차례로 덮어쓴다(viewer.js의 overPrint). 3단계는 위아래 여백도 5mm씩 줄인다
  t1: {lh: 1.5, gs: 12, cell: 5, gt: 7, gb: 8},
  t2: {lh: 1.45, gs: 9, cell: 4, gt: 6, gb: 6, go: 0},
  t3: {lh: 1.4, gs: 7, cell: 3, gt: 5, gb: 5, go: 0},
  t1p: {lh: 1.52, ct: 10, gs: 7, go: 0, gt: 6, gb: 5, cell: 3},
  t2p: {lh: 1.46, ct: 8, gs: 6, go: 0, gt: 5, gb: 4, cell: 2.5},
  t3p: {lh: 1.4, ct: 7, gs: 5, go: 0, gt: 4, gb: 3, cell: 2},
};
export const TIGHT = [[1, 0], [2, 0], [3, 10 * MM]]; // 단계, 늘어나는 높이(px)
// A4(210×297mm)의 여백(mm): 위 오른쪽 아래 왼쪽. 보고서 규격(문서지능)의 값이고 화면, 인쇄, 한글 파일이 같이 쓴다
export const MARGIN = {one: [25, 25, 20, 25], full: [25, 20, 25, 20]};
// 종이 한 장에서 글이 들어가는 폭과 높이(px)
export const sheet = (form) => {
  const [t, r, b, l] = MARGIN[form === 'full' ? 'full' : 'one'];
  return {w: (210 - l - r) * MM, room: Math.floor((296.5 - t - b) * MM)};
};
// 한 모양에서 쓰는 값 한 벌
export const valuesOf = (paper, full, snug, tight = 0) => ({...SPEC[paper ? 'ppr' : 'scr'], ...(full ? SPEC[paper ? 'fullp' : 'full'] : {}), ...(snug ? SPEC[paper ? 'snugp' : 'snug'] : {}), ...(tight ? SPEC[`t${tight}${paper ? 'p' : ''}`] : {})});
// 항목의 글이 시작하는 자리(px). 서면형은 단계마다 26px씩 들이고, 기호가 없으면(하나뿐인 항목) 한 단계 덜 들인다
export const padOf = (paper, lv, depth, sign) => (paper ? (lv === 0 ? 40 : Math.max(sign ? 26 : 0, 20 + 26 * (depth - 1) + (sign ? 26 : 0))) : lv === 1 ? 26 : 44);
export const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'];
// 편집기가 남기는 글자 모양 태그만 지운다. "<AI 기본계획>"처럼 꺾쇠로 묶은 글은 그대로 둔다
export const noTags = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/?(?:span|b|strong|i|em|u|s|sub|sup|a|font|mark|small)(?:\s[^<>]*)?\/?>/gi, '');
// 서면형의 항목 기호: 1. → 가. → 1) → 가). 같은 묶음에 하나뿐인 항목에는 붙이지 않는다
const GA = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허'; // 하 다음은 거(행정업무운영규정 시행규칙)
export const mark = (depth, i) => [`${i + 1}.`, `${GA[i] || i + 1}.`, `${i + 1})`, `${GA[i] || i + 1})`][depth];
// 표 이름 옆의 괄호: (2026년 11월, 단위: 개소)
export const tableNote = (x) => [x.base, x.unit && (/^\s*단위/.test(x.unit) ? x.unit : `단위: ${x.unit}`)].filter(Boolean).join(', ');
export function signs(items, depth) {
  const ones = items.filter((x) => x.t === 'item' && x.lv === 1).length;
  let a = 0;
  let b = 0;
  return items.map((x, i) => {
    if (x.t !== 'item' || !x.lv) return '';
    if (x.lv === 1) {
      b = 0;
      return ones > 1 ? mark(depth, a++) : '';
    }
    let k = i;
    while (k && items[k].lv !== 1) k--;
    let e = i;
    while (items[e + 1] && items[e + 1].lv !== 1) e++;
    return items.slice(k, e + 1).filter((y) => y.lv === 2).length > 1 ? mark(depth + 1, b++) : '';
  });
}
export const shortDate = (d) => String(d || '').replace(/^20(\d\d)/, "'$1");
export const decisionText = (d) => (d?.pick ? [d.pick, d.cond && `조건: ${d.cond}`].filter(Boolean).join(' / ') : '');
export const decisionSign = (d) => [d?.date, d?.who].filter(Boolean).join(' ');
// 붙임의 표에 제목을 따로 보여 줄지: 표가 여럿이거나 붙임 제목과 다를 때
export const ownTitle = (att, x) => !!x.title && (att.items.filter((y) => y.t === 'table').length > 1 || x.title !== att.title);
export const varsCss = (m) => Object.entries(SPEC[m]).map(([k, v]) => `--${k}:${Math.round(v * 1e4) / 1e4}${/^(lh|lt)$/.test(k) ? '' : 'px'}`).join(';');

// report.css의 @scr@ 자리를 값으로, @pad-one@ 자리를 여백으로, @em-ga@ 자리를 글자 폭으로 바꾸고, @printlike 묶음을 인쇄용과 재기용(.r-asprint) 두 벌로 편다
export function reportCss(text) {
  const css = text.replace(/@(scr|ppr|fullp?|snugp?|t[123]p?)@/g, (m, k) => varsCss(k)).replace(/@em-(ga|sp|comma|0)@/g, (m, k) => emOf({ga: 0xac00, sp: 0x20, comma: 0x2c, 0: 0x30}[k]).toFixed(5)).replace(/@pad-(one|full)@/g, (m, k) => `padding:${MARGIN[k].map((v) => `${v}mm`).join(' ')}`).replace(/^\/\*[\s\S]*?\*\/\n?/gm, '');
  return css.replace(/@printlike\{([\s\S]*?)\n\}/, (m, body) => {
    const twin = body.trim().split('\n').map((l) => l.replace(/\.r-scr/, '.r-scr.r-asprint')).join('\n');
    return `@media print{${body}\n}\n${twin}`;
  }).trim() + '\n';
}

// 표에서 글이 긴 열인가. 긴 열은 왼쪽에 맞춘다(화면과 한글 파일이 함께 쓴다)
export const isNum = (t) => /^[△▲+-]?[\d,]+(\.\d+)?\s*(%|%p)?$/.test(t.trim());
export const wordy = (cells) => cells.some((t) => t.length > 13 && !isNum(t));
