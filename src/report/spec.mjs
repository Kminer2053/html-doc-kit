// 보고서 조판의 정본. 묶을 때(CSS)와 쪽을 나눌 때(measure)가 같은 값을 쓴다
// 글자 크기와 간격의 정본(px). 화면에 볼 때(scr), 화면형을 인쇄할 때(prt), 서면형(ppr). CSS 변수와 쪽 나누기가 같은 값을 쓴다
const PT = 4 / 3;
export const SPEC = {
  scr: {w: 584, tt: 27, by: 14.5, sum: 16.5, band: 21, h2: 19, o: 16.5, d: 15.5, nt: 14.5, un: 14, tb: 15.5, lh: 1.56, lt: 1.45, cell: 4, gs: 9, go: 0, gt: 6, gb: 7, fig: 250, ap: 15.5},
  prt: {w: 620, tt: 18 * PT, by: 12 * PT, sum: 13 * PT, band: 16 * PT, h2: 15 * PT, o: 13 * PT, d: 12.5 * PT, nt: 11.5 * PT, un: 11 * PT, tb: 12 * PT, lh: 1.62, lt: 1.45, cell: 6.5, gs: 18, go: 1, gt: 9, gb: 12, fig: 262, ap: 13 * PT},
  ppr: {w: 642, tt: 25, by: 17.3, sum: 17.3, band: 20, h2: 17.6, o: 17.3, d: 17.3, nt: 15.5, un: 16.5, tb: 16, lh: 1.68, lt: 1.45, cell: 4, gs: 9, go: 0, gt: 6, gb: 4, fig: 270, ap: 17.3},
};
export const ROOM = {prt: 980, ppr: 985}; // 종이 한 장에서 글이 들어가는 높이
export const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'];
// 편집기가 남기는 글자 모양 태그만 지운다. "<AI 기본계획>"처럼 꺾쇠로 묶은 글은 그대로 둔다
export const noTags = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/?(?:span|b|strong|i|em|u|s|sub|sup|a|font|mark|small)(?:\s[^<>]*)?\/?>/gi, '');
// 서면형의 항목 기호: 1. → 가. → 1) → 가). 같은 묶음에 하나뿐인 항목에는 붙이지 않는다
const GA = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허'; // 하 다음은 거(행정업무운영규정 시행규칙)
export const mark = (depth, i) => [`${i + 1}.`, `${GA[i] || i + 1}.`, `${i + 1})`, `${GA[i] || i + 1})`][depth];
export function signs(items, depth, asList) {
  const ones = items.filter((x) => x.t === 'item' && x.lv === 1).length;
  let a = 0;
  let b = 0;
  return items.map((x, i) => {
    if (x.t !== 'item' || !x.lv) return '';
    if (x.lv === 1) {
      b = 0;
      return ones > 1 || asList ? mark(depth, a++) : '';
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
export const varsCss = (m) => Object.entries(SPEC[m]).filter(([k]) => k !== 'w').map(([k, v]) => `--${k}:${Math.round(v * 100) / 100}${/^(lh|lt)$/.test(k) ? '' : 'px'}`).join(';');

// report.css의 @scr@ 자리를 값으로 바꾸고, @printlike 묶음을 인쇄용과 재기용(.r-asprint) 두 벌로 편다
export function reportCss(text) {
  const css = text.replace(/@(scr|prt|ppr)@/g, (m, k) => varsCss(k)).replace(/^\/\*[\s\S]*?\*\/\n?/gm, '');
  return css.replace(/@printlike\{([\s\S]*?)\n\}/, (m, body) => {
    const twin = body.trim().split('\n').map((l) => l.replace(/\.r-scr/, '.r-scr.r-asprint')).join('\n');
    return `@media print{${body}\n}\n${twin}`;
  }).trim() + '\n';
}
