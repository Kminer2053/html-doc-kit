// 도식 여섯 가지. 자료와 이름만 받아 SVG 글자를 돌려주는 순수 함수다(만들 때와 브라우저에서 같은 코드가 그린다).
// 화면은 언제나 '지금 몇 초인가'로만 그린다. 그래서 멈추고 옮겨도 어긋나지 않고, 인쇄와 움직임 끄기에서는 마지막 모습이 나온다
//
// env: rows(표 id) 보고서의 표(고친 값 그대로) · own 조각에 적은 자료 표 · w(글, 크기, 굵기) 글자 폭 · p(표시, 걸리는 시간, 표시가 없을 때 자리 0~1) 0~1
//      gap(앞 표시, 뒤 표시, 기본 시간) 두 표시 사이 시간 · nth(표시, 몇 번째) 그 표시의 시각(p에 이름 대신 넣는다) · W 폭(없으면 732, 휴대폰은 470) · H 높이 · done 마지막 모습 · still 본문에 넣는 정지 그림 · st {r 바꾼 값, L 바꾼 한도, k 고른 값}
import {glue} from './keep.mjs';
import {amounts, batchim, josa} from './text.mjs';

export const WIDE = 732;
export const NARROW = 470; // 휴대폰에서 글자가 읽히는 폭
export const C = {ink: '#22384C', blue: '#1F5FA8', gray: '#8FA0B0', red: '#C9252B', redT: '#B0181E', grn: '#0B7A5D', grnT: '#0B6A51', pale: '#DDE4EA', soft: '#EFF4F9', line: '#B9CCDD'};
const esc = (s) => String(s ?? '').replace(/\*\*/g, '').replace(/<[^>]*>/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const out3 = (x) => 1 - (1 - x) ** 3;
export const io = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const r1 = (v) => Math.round(v * 10) / 10;
// 바탕이 흰 글자에는 테두리를 두르지 않는다. 나머지는 선 위에 놓여도 읽히게 흰 테두리를 두른다
export const T = (x, y, t, z, w, f, a = 'middle', o = 1) => (o <= 0 || t === '' ? '' : `<text x="${r1(x)}" y="${r1(y)}" font-size="${r1(z)}" font-weight="${w}" fill="${f}" text-anchor="${a}"${o < 1 ? ` opacity="${o.toFixed(3)}"` : ''}${f === '#fff' ? '' : ' paint-order="stroke" stroke="#fff" stroke-width="4" stroke-linejoin="round"'}>${esc(t)}</text>`);
const G = (o, s, x = '') => (o <= 0 ? '' : `<g${o < 1 ? ` opacity="${o.toFixed(3)}"` : ''}${x}>${s}</g>`);
const topR = (x, y, w, h, c) => (h <= 0 ? '' : `<path d="M${r1(x)} ${r1(y + h)}V${r1(y + Math.min(4, h))}q0-4 4-4h${r1(w - 8)}q4 0 4 4V${r1(y + h)}z" fill="${c}"/>`);

export const numOf = (s) => {
  const m = /-?\d[\d,]*(?:\.\d+)?/.exec(String(s ?? '').replace(/△/g, '-'));
  return m ? Number(m[0].replace(/,/g, '')) : NaN;
};
// 칸이나 속성에 "8억 1천만 원", "300백만 원", "3천 명"처럼 적었으면 도식의 단위(억, 백만 원, 명 …)로 바꿔 읽는다
const SCALES = {조: 1e12, 억: 1e8, 천만: 1e7, 백만: 1e6, 만: 1e4, 천: 1e3, 원: 1};
export const scaleOf = (u) => SCALES[(/^(조|억|천만|백만|만|천|원)/.exec(String(u || '').trim()) || [])[1]] || 0;
const scaled = (s) => !!amounts(bare(s))[0]?.big;
const inUnit = (s, unit) => {
  const t = amounts(bare(s))[0];
  if (!t) return NaN;
  const k = scaleOf(unit);
  const money = t.u === '원' || !t.u;
  const v = !t.big && !(t.u === '원' && k) ? t.n : money && !k ? NaN : Number((t.v / (k || 1)).toPrecision(10));
  return t.neg ? -v : v;
};
const limitOf = (spec) => inUnit(spec['한도'] ?? spec['목표'], spec['단위']);
// 한도나 목표를 적지 않았으면 undefined, 적었는데 읽지 못하면 NaN
export const limitIn = (spec) => ((spec['한도'] ?? spec['목표']) === undefined ? undefined : limitOf(spec));
// 목표는 많을수록 좋은 것(이용률)과 적을수록 좋은 것(걸리는 시간)이 있다. "10분 이내", "80% 이상"처럼 적었으면 그대로 따르고,
// 숫자만 적었으면 지금(현행)이 목표보다 큰지로 안다. 둘 다 없으면 많을수록 좋은 목표로 본다
export const NOW = /현행|현재|기존|지금/;
export const goalSide = (spec) => (/이내|이하|미만|까지|안쪽|넘지/.test(spec['목표'] ?? '') ? 'down' : /이상|초과|넘게/.test(spec['목표'] ?? '') ? 'up' : '');
export function goalUp(spec, d) {
  if (spec['목표'] === undefined) return false;
  const now = d.names.findIndex((x) => NOW.test(x));
  return goalSide(spec) ? goalSide(spec) === 'up' : !(now >= 0 && d.v[now] > limitOf(spec));
}
const isAim = (spec) => spec['목표'] !== undefined || /목표/.test(spec['한도이름'] || '');
// 화면에 보이는 값끼리 뺀 차이. 91.3과 한도 150의 차이는 언제나 58.7로 적힌다
const gapTo = (v, L, dec) => {
  const d = Math.min(3, Math.max(dec, decOf(String(L))));
  return [Number((Number(v.toFixed(dec)) - L).toFixed(d)) + 0, d];
};
const decOf = (s) => (/\d\.(\d+)/.exec(String(s)) || ['', ''])[1].length;
// 12.0건 대신 12건. 정수로 떨어지면 소수 자리를 쓰지 않는다
export const atMost = (v, d) => (Math.abs(v - Math.round(v)) < 1e-6 ? 0 : d);
export const fmt = (v, d = 0) => (Object.is(Math.round(v * 10 ** d) / 10 ** d, -0) ? 0 : Math.round(v * 10 ** d) / 10 ** d).toLocaleString('ko-KR', {minimumFractionDigits: d, maximumFractionDigits: d});
const bare = (s) => String(s ?? '').replace(/\*\*/g, '').replace(/\s*\([^)]*\)/g, '').trim();
export const pickAt = (list, want) => {
  const f = (x) => String(x ?? '').replace(/\*\*|\s/g, '');
  const w = f(want);
  let i = list.findIndex((x) => f(x) === w);
  if (i < 0) {
    const some = list.map((x, k) => (f(x).includes(w) ? k : -1)).filter((k) => k >= 0);
    i = some.length === 1 || (some.length && f(list[some[0]]).startsWith(w)) ? some[0] : -1;
  }
  return i;
};
const rangeIn = (s, unit) => {
  const m = /^\s*(.*?\d.*?)\s*[~∼～]\s*(.*?\d.*?)\s*$/.exec(String(s ?? ''));
  return m ? [inUnit(m[1], unit), inUnit(m[2], unit)] : range(s);
};
export const range = (s) => {
  const m = /^\s*(-?[\d.,]+)\s*[~∼～-]\s*(-?[\d.,]+)/.exec(String(s ?? ''));
  return m ? [numOf(m[1]), numOf(m[2])] : null;
};

// 어절 단위로 줄을 나눈다. 정한 줄 수를 넘으면 글자를 줄여 본다
function lines(env, text, z, weight, max) {
  const out = [];
  let cur = '';
  for (const word of glue(esc(text), max / z).split(/[^\S\u00a0]+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && env.w(next, z, weight) > max) {
      out.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
function fitLines(env, text, z, weight, max, count, min = 13) {
  for (let s = z; ; s -= 1) {
    const l = lines(env, text, s, weight, max);
    if (s <= min || (l.length <= count && l.every((x) => env.w(x, s, weight) <= max))) return {z: s, l};
  }
}
// 큰 문장은 줄 길이를 고르게 나눈다. 마지막 줄에 한 낱말만 남지 않는다
function evenLines(env, text, z, weight, max, count, min) {
  const f = fitLines(env, text, z, weight, max, count, min);
  for (let w = max; f.l.length > 1; w -= 12) {
    const l = lines(env, text, f.z, weight, w);
    if (l.length > f.l.length || l.some((x) => env.w(x, f.z, weight) > w)) break;
    f.l = l;
  }
  return f;
}
const raw = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const block = (x, y, f, weight, color, a = 'middle', o = 1, gap = 1.32) => f.l.map((s, i) => T(x, y + i * f.z * gap, raw(s), f.z, weight, color, a, o)).join('');

// ── 1. 막대: 얼마나 크고, 한도를 넘는가 ──
const SUM = /^(?:합계|총계|소계|총합|총액|계)$/;
export function barData(spec, env) {
  const t = spec.rows?.length ? spec.rows : env.rows(spec['자료']);
  // 화면에서 표를 고치다 보면 행이나 칸이 없어지기도 한다. 멈추지 않고 까닭을 돌려준다
  const none = (broken) => ({names: [], v: [], cols: [], line: 0, title: '', dec: 0, rough: false, side: null, sideDec: 0, hi: -1, broken});
  if (!t?.[0]) return none('자료로 쓴 표를 찾지 못했습니다');
  const line = spec['행'] ? pickAt(t.slice(1).map((r) => r[0]), spec['행']) : 0;
  const row = t.slice(1)[line];
  if (!row) return none(`표에서 "${spec['행'] || '첫째'}" 행을 찾지 못했습니다`);
  // 합계 칸은 나머지를 더한 값이라 나란히 세우면 하나만 우뚝하다. 강조할 때만 그린다
  const every = row.slice(1).map((_, i) => i + 1);
  const parts = every.filter((j) => !SUM.test(bare(t[0][j])) || (spec['강조'] && pickAt([t[0][j]], spec['강조']) === 0));
  const cols = parts.length > 1 ? parts : every;
  const names = cols.map((j) => t[0][j] ?? '');
  const side = spec['곁'] ? t.slice(1)[pickAt(t.slice(1).map((r) => r[0]), spec['곁'])] : null;
  const k = scaleOf(spec['단위']);
  const v = cols.map((j) => inUnit(row[j], spec['단위']));
  const deep = cols.map((j, i) => (scaled(row[j]) ? decOf(v[i]) : decOf(bare(row[j]))));
  const hi = spec['강조'] ? pickAt(names, spec['강조']) : -1;
  const lost = v.findIndex((x) => !Number.isFinite(x));
  const broken = spec['강조'] && hi < 0 ? `표에서 "${spec['강조']}" 칸을 찾지 못했습니다` : lost >= 0 ? `표의 "${bare(row[0])}" 행 "${bare(names[lost])}" 칸에 숫자가 없습니다` : '';
  return {names, v, line: line + 1, title: bare(row[0]), dec: Math.min(2, Math.max(0, ...deep)), rough: cols.some((j, i) => scaled(row[j]) && Number.isNaN(v[i])) && !k, side: side ? cols.map((j) => numOf(side[j])) : null, sideDec: side ? Math.max(0, ...cols.map((j) => decOf(side[j]))) : 0, hi, cols, broken};
}
// 강조한 안을 말한 뒤에 다음 안도 이어 말하는 조각: 그 안의 칸을 짚거나 [!솟음]이 다시 나올 때 솟는다
export function laterOf(spec, d, nth) {
  const from = nth('!솟음') ?? 0;
  return d.v.map((v, i) => {
    if (d.hi < 0 || i <= d.hi || spec['바꿀값']) return undefined;
    const cell = nth(`@${spec['자료']}-${d.line}-${d.cols[i]}`);
    return cell > from ? cell : nth('!솟음', i - d.hi);
  });
}
// 어림한 간격을 1, 2, 5, 10, 20, 50 … 가운데 그보다 크지 않은 값으로
const stepOf = (v) => [5, 2, 1].map((x) => x * 10 ** Math.floor(Math.log10(v))).find((x) => x <= v * 1.0001);
export function knobOf(spec, env) {
  if (!spec['바꿀값']) return null;
  const d = barData(spec, env);
  if (d.broken || d.hi < 0) return null;
  const [lo, hi] = rangeIn(spec['범위'], spec['바꿀단위']) || [0, 100];
  const base = inUnit(spec['기준'], spec['바꿀단위']);
  const fix = Number.isFinite(inUnit(spec['고정분'], spec['단위'])) ? inUnit(spec['고정분'], spec['단위']) : 0;
  const L = limitOf(spec);
  const at = (r) => fix + (d.v[d.hi] - fix) * (r / base);
  // 사람이나 물건은 4.2명처럼 나뉘지 않는다
  const whole = /^(명|인|대|개|건|회|곳|권|석|팀|층|번|쌍|벌|채|마리|자리|교실|일|개월|주)$/.test(spec['바꿀단위'] || '') && Number.isInteger(base) && !/평균/.test(spec['바꿀값']);
  const e = ((L - fix) / (d.v[d.hi] - fix)) * base;
  // 경계가 9.6건처럼 정수 사이에 있으면 그 자리까지 밀어 볼 수 있어야 한다
  const between = !whole && e > lo && e < hi && Math.abs(e - Math.round(e)) > 0.02;
  // 기준값이 눈금 위에 있게 한다
  const on = (step, span) => [1, 2, 5, 10, 20, 50, 100].map((k) => step / k).find((x) => Math.abs(span / x - Math.round(span / x)) < 1e-6) || step;
  const rough = hi - lo <= (between ? 40 : 5) ? (whole ? 1 : 0.1) : hi - lo > 400 ? 10 ** Math.floor(Math.log10((hi - lo) / 100)) : 1;
  const step = whole ? rough : on(rough, base - lo);
  const nice = 10 ** Math.floor(Math.log10(Math.max(L, 1e-9))) / 20;
  const lr = /없음/.test(spec['한도범위'] || '') || !Number.isFinite(L) ? null : rangeIn(spec['한도범위'], spec['단위']) || [Math.round((L * 0.6) / nice) * nice, Math.round((L * 2) / nice) * nice];
  return {name: spec['바꿀값'], unit: spec['바꿀단위'] || '%', base, lo, hi, step, fix, at, limit: L, goal: goalUp(spec, d), aim: isAim(spec), limitName: limitName(spec), limitRange: lr, limitStep: lr ? on(Math.min(nice, stepOf((lr[1] - lr[0]) / 40)), L - lr[0]) : nice, edge: (x) => (((x ?? L) - fix) / (d.v[d.hi] - fix)) * base, d};
}
const limitName = (spec) => spec['한도이름'] || (spec['목표'] !== undefined ? '목표' : '한도');
const unitOf = (spec) => spec['단위'] || '';
function bars(spec, env) {
  const d = barData(spec, env);
  const n = d.v.length;
  const {H, st, W} = env;
  const nar = W < WIDE;
  const [x0, x1] = nar ? [16, W - 12] : [44, W - 36];
  const knob = knobOf(spec, env);
  const goal = goalUp(spec, d);
  const aim = isAim(spec);
  const L = st.L ?? limitOf(spec);
  const hasL = Number.isFinite(L);
  const u = unitOf(spec);
  const du = u === '%' ? '%p' : u;
  const name = limitName(spec);
  const val = (v) => (Math.abs(v) < 1e-9 ? (scaleOf(u) > 1 ? '0' : `0${u}`) : `${fmt(v, dec)}${u}`); // '0백만 원'이라고 쓰지 않는다
  const hi = d.hi;
  // 첫 막대가 한도 선보다 높으면 선 이름이 막대에 묻힌다. 이름 자리만큼 막대를 오른쪽으로 민다
  const tag = hasL ? `${name} ${fmt(L, decOf(String(L)))}${u}` : '';
  const tuck = hasL && d.v[0] > limitOf(spec) ? Math.max(0, env.w(tag, 18, 700) + 12 - ((x1 - x0) / n) * 0.21) : 0;
  const xb = (x1 - x0 - tuck) / n >= 64 ? x0 + tuck : x0;
  const slot = (x1 - xb) / n;
  const bw = Math.min(124, slot * 0.58);
  const X = (i) => xb + slot * (i + 0.5) - bw / 2;
  const base = H - (d.side ? 74 : 50);
  const most = Math.max(...d.v, hasL ? L : 0, knob ? Math.max(knob.at(knob.lo), knob.at(knob.hi)) : 0) || 1;
  const r = knob ? st.r ?? knob.base : null;
  const amount = d.v.map((v, i) => (knob && i === hi ? knob.at(r) : v));
  const dec = Math.max(d.dec, 0);
  const later = env.still ? [] : laterOf(spec, d, env.nth);
  const grow = d.v.map((v, i) => {
    if (knob || env.still) return 1;
    if (hi < 0) return io(env.p('!솟음', 0.9, 0.12 + (0.5 * i) / n));
    return i < hi ? 1 : i === hi ? io(env.p('!솟음', env.gap('!솟음', '!한도', 1.7), 0.35)) : later[i] === undefined ? 0 : io(env.p(later[i], 1.2));
  });
  const alpha = d.v.map((v, i) => (hi < 0 ? 1 : i === hi ? 1 : i < hi || knob || env.still ? (env.still ? 0.8 : 0.5) : 0.3 + 0.7 * Math.min(1, grow[i] * 4)));
  const fz = n > 4 ? 0.82 : 1;
  const plain = env.still || knob; // 솟는 움직임 없이 한꺼번에 보이는 그림
  // 값 a인 막대 i의 글을 어디에 어떤 크기로 놓을지. K는 값 1의 높이(px), g는 솟은 정도
  const spot = (i, a, K, g = 1) => {
    const h = a * g;
    const ly = base - L * K;
    const y = base - h * K;
    const end = base - a * K;
    const over = hasL && !goal && h > L;
    const big = i === hi;
    const [dif, dd] = gapTo(a, hasL ? L : 0, dec);
    const bad = goal ? dif < 0 : dif > 0;
    const told = hasL && (hi < 0 ? over || (goal && a < L) : big);
    const say = dif === 0 ? `${josa(name, '과와')} 같음` : goal ? (bad ? `${name}보다 ${fmt(-dif, dd)}${du} 모자람` : `${name}보다 ${fmt(dif, dd)}${du} 많음`) : bad ? `${name}보다 ${fmt(dif, dd)}${du} 많음` : aim ? `${name}보다 ${fmt(-dif, dd)}${du} 적음` : `${name}까지 ${fmt(-dif, dd)}${du} 남음`;
    // 높이가 비슷한 이웃 막대가 있으면 그 막대의 값과 글이 한 줄에 놓인다. 맞붙지 않게 폭을 줄인다
    const beside = [i - 1, i + 1].filter((j) => amount[j] !== undefined && Math.abs(base - amount[j] * K - (goal ? (bad ? ly : end) : bad ? end : ly)) < 34);
    const room = beside.length ? 2 * (slot - 7) - Math.max(...beside.map((j) => Math.min(env.w(val(amount[j]), 21 * fz, 700), nar ? slot * 0.86 : 999))) : slot + (nar ? 0 : 26);
    const slim = hi >= 0 && env.w(say, 18, 700) > room; // 칸이 좁으면 두 줄로 나눈다. 강조가 없는 그림은 '초과'만 적으니 한 줄이다
    const more = slim ? 20 : 0;
    const right = big && !plain && bad && !goal && i < n - 1 && later[i + 1] === undefined && slot > 190;
    const inside = hasL && h <= L && y - ly < 46 && h * K > 52;
    const z = (big ? 32 : 21) * fz;
    const vz = nar ? Math.min(z, (z * slot * (beside.length ? 0.86 : big ? 1.2 : 0.96)) / Math.max(1, env.w(val(h), z, 700))) : z;
    let at = y - (told && !right && (over || (goal && !bad)) ? 36 + more : 12);
    // 낮은 막대의 숫자가 한도 선에 걸리면, 막대가 솟는 동안 선 위로 옮긴다. 선 위에 이미 쓸 글이 있으면 그 위에 둔다
    if (hasL && !inside && a <= L && end - ly < vz * 0.8 + 18) at += (ly - 12 - (big || i === 0 ? 26 + (big ? more : 0) : 0) - at) * (base - ly < 90 ? 1 : clamp((g - 0.85) / 0.15));
    const above = goal ? (bad ? ly - 12 : y - 11) : bad ? y - 11 : ly - 12;
    return {h, y, over, big, bad, told, say, dif, dd, room, slim, right, inside, vz, at, above, top: Math.min(inside ? 999 : at - vz * 0.8, told && !right && hi >= 0 ? above - more - 14 : 999)};
  };
  // 가장 높이 놓이는 글도 그림 안에 들게 막대를 낮춘다. 본문의 그림은 제목과도 떨어뜨린다
  const free = env.still ? 32 : 6;
  let K = (base - 72) / (most * 1.02);
  const tops = () => Math.min(...d.v.flatMap((v, i) => (knob && i === hi ? [knob.at(knob.lo), v, knob.at(knob.hi)] : [v]).map((a) => spot(i, a, K).top)));
  for (let k = 0; k < 8 && tops() < free - 0.5; k++) K *= Math.max(0.5, 1 - (free - tops()) / (most * K));
  const ly = base - L * K;
  const near = (i) => (knob || env.still ? 1 : hi < 0 || i === hi ? env.p('!한도', 0.5, 0.72) : 0);
  const pre = knob || env.still ? 1 : io(env.p('시작', 1, 0.02));
  let s = `<line x1="${x0}" y1="${base}" x2="${x1}" y2="${base}" stroke="${C.ink}" stroke-width="2"/>`;
  const lab = [];
  const was = knob && Math.abs(r - knob.base) > (knob.hi - knob.lo) * 0.03 ? base - d.v[hi] * K : null;
  amount.forEach((a, i) => {
    const {h, y, over, big, bad, told, say, dif, dd, room, slim, right, inside, vz, at, above} = spot(i, a, K, grow[i]);
    const x = X(i);
    const mid = x + bw / 2;
    const c = NOW.test(d.names[i]) ? C.gray : C.blue;
    const body = over ? `<rect x="${r1(x)}" y="${r1(ly + 1)}" width="${r1(bw)}" height="${r1(L * K - 1)}" fill="${c}"/>${topR(x, y, bw, (h - L) * K - 1, C.red)}` : topR(x, y, bw, h * K, c);
    s += G(alpha[i], body);
    const op = Math.max(alpha[i], 0.8);
    const show = told ? near(i) : 0;
    const iz = big ? 27 * fz : vz;
    if (grow[i] > 0.02) {
      const nz = Math.min(iz, (iz * (bw - 18)) / Math.max(1, env.w(val(h), iz, 700)));
      const ty = y + 32 * fz;
      // 보고서 기준을 나타내는 점선이 값을 가로지르면 값을 점선 아래로 내린다
      const drop = i === hi && was !== null && was > ty - nz * 0.8 - 5 && was < ty + 7 ? was + nz * 0.8 + 8 : ty;
      if (inside) lab.push(T(mid, Math.min(drop, base - 8), val(h), nz, 700, c === C.gray || alpha[i] < 0.6 ? C.ink : '#fff', 'middle', op));
      else lab.push(T(mid, at, val(h), vz, 700, over ? C.redT : C.ink, 'middle', op));
    }
    if (show > 0 && right) lab.push(G(show, `<path d="M${r1(x + bw + 8)} ${r1(ly - 2)}h12M${r1(x + bw + 14)} ${r1(ly - 2)}V${r1(y + 1)}M${r1(x + bw + 8)} ${r1(y + 1)}h12" stroke="${C.redT}" stroke-width="2" fill="none"/>${T(x + bw + 28, Math.min((ly + y) / 2, ly - 34) - 4, `${name}보다`, 18, 700, C.redT, 'start')}${T(x + bw + 28, Math.min((ly + y) / 2, ly - 34) + 20, `${fmt(dif, dec)}${du} 많음`, 20, 700, C.redT, 'start')}`));
    else if (show > 0 && hi < 0) lab.push(T(mid, over ? y - 12 : at - 23 * fz, goal ? `${name} 미달` : `${name} 초과`, 16 * fz, 700, C.redT, 'middle', show));
    else if (show > 0) {
      const ink = bad ? C.redT : C.grnT;
      // 두 줄의 폭이 가장 고른 자리에서 나눈다('2안'만 홀로 남지 않게)
      const wide = (k) => Math.max(env.w(say.slice(0, k), 16, 700), env.w(say.slice(k + 1), 16, 700));
      const cut = [...say.matchAll(/ /g)].map((m) => m.index).reduce((a, b) => (wide(b) < wide(a) ? b : a), say.indexOf(' '));
      const sz = Math.min(16, Math.max(12.5, (16 * room) / Math.max(1, wide(cut))));
      if (slim) lab.push(T(mid, above - 20, say.slice(0, cut), sz, 700, ink, 'middle', show), T(mid, above, say.slice(cut + 1), sz, 700, ink, 'middle', show));
      else lab.push(T(clamp(mid, 110, W - 110), above, say, 18, 700, ink, 'middle', show));
    }
    const nm = fitLines(env, bare(d.names[i]) || d.names[i], 19 * fz, 700, slot - 10, 1, 13);
    s += block(mid, base + 28, nm, 700, C.ink, 'middle', op);
    if (d.side) {
      const v = knob && i === hi ? (d.side[i] * r) / knob.base : d.side[i];
      const side = `${fmt(v, d.sideDec)}${spec['곁말'] ?? ''}`;
      const p = knob || env.still || (hi >= 0 && i < hi) ? 1 : hi < 0 || i === hi ? env.p('!곁', 0.5, 0.2) : 0;
      if (Number.isFinite(v)) s += T(mid, base + 53, side, nar ? Math.min(15.5, (15.5 * (slot - 6)) / env.w(side, 15.5, 400)) : 16.5 * fz, 400, C.ink, 'middle', p * op);
    }
  });
  if (was !== null) {
    s += `<path d="M${r1(X(hi) + 2)} ${r1(was)}h${r1(bw - 4)}" stroke="#fff" stroke-width="2.5" stroke-dasharray="7 5" opacity=".9"/>`;
  }
  if (hasL) {
    const hit = env.done || env.still ? 0 : env.p(knob ? '!넘음' : '!한도', 0.7, 0.72);
    const wob = hit > 0 && hit < 1 && (hi < 0 || amount[hi] > L) ? Math.sin(hit * 22) * 3 * (1 - hit) : 0;
    s += `<g${wob ? ` transform="translate(0 ${wob.toFixed(1)})"` : ''}><line x1="${x0}" y1="${r1(ly)}" x2="${r1(x0 + (x1 - x0) * pre)}" y2="${r1(ly)}" stroke="${C.grn}" stroke-width="3"/>${T(x0 + 2, ly - 10, tag, 18, 700, C.grnT, 'start', pre)}</g>`;
  }
  return s + lab.join('');
}
// 바꿔 보기를 말로 보여 줄 때의 값: 기준에서 뒤집히는 지점까지 갔다가 넘고, 되돌아온다
export function knobPath(spec, env) {
  const k = knobOf(spec, env);
  if (!k) return 0;
  const e = clamp(k.edge(), k.lo, k.hi);
  const dir = e >= k.base ? 1 : -1;
  const top = clamp(e + dir * (k.hi - k.lo) * 0.12, k.lo, k.hi);
  const up = env.p('!올림', env.gap('!올림', '!넘음', 1.8), 0.1);
  return k.base + (e - k.base) * io(up) + (top - e) * out3(env.p('!넘음', 0.9, 0.45)) - (top - k.base) * io(env.p('!되돌림', 1.6, 0.75));
}
export function verdict(spec, env) {
  if (spec['고르기']) {
    const {name, v} = spec['고르기'][env.st.pick ?? spec['고르기'].length - 1] || {};
    const rows = axisRows(spec);
    const gap = v - rows[0].b;
    const u = spec['단위'] || '';
    return `${josa(name, '은는')} ${fmt(v)}${u}부터 ${bare(rows[1].name)}입니다. ${gap > 0 ? `빈 기간이 ${fmt(gap)}${gapUnit(u)} 생깁니다.` : '빈 기간이 없습니다.'}`;
  }
  const k = knobOf(spec, env);
  if (!k) return `${troubleOf(spec, env) || '값을 읽지 못했습니다'}.`;
  const r = env.st.r ?? k.base;
  const L = env.st.L ?? k.limit;
  const u = unitOf(spec);
  const v = k.at(r);
  const [dif, dd] = gapTo(v, L, k.d.dec);
  const won = /^(조|억|천만|백만|만|천)$/.test(u) ? `${u} 원` : u;
  const rs = `${k.name} ${fmt(r, atMost(r, k.step < 1 ? 1 : 0))}${k.unit}`;
  return `${rs}${batchim(rs) ? '이면' : '면'} ${bare(k.d.names[k.d.hi])}의 ${josa(k.d.title, '은는')} ${josa(fmt(v, k.d.dec) + won, '으로로')}, ${dif ? `${k.limitName}보다 ${fmt(Math.abs(dif), dd)}${won} ${dif > 0 ? '많습니다' : '적습니다'}` : `${josa(k.limitName, '과와')} 같습니다`}.`;
}

// ── 2. 시간축: 언제부터 언제까지 비는가 ──
const toAxis = (s, month) => {
  const t = String(s);
  if (!month) return numOf(t);
  const m = /(\d{2,4})\s*[.년-]\s*(\d{1,2})/.exec(t.replace(/['’‘](\d\d)/, '20$1'));
  return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : numOf(t) * 12;
};
export const isMonth = (spec) => /월/.test(spec['단위'] || '');
export function axisRows(spec) {
  const mo = isMonth(spec);
  return spec.rows.slice(1).map((r) => {
    const half = (s) => String(s).split(/→|->|⇒/).map((x) => toAxis(x, mo));
    const a = half(r[1]);
    const b = half(r[2]);
    return {name: r[0], a: a[0], a2: a[1] ?? a[0], b: b[0], b2: b[1] ?? b[0], moves: a.length > 1 || b.length > 1, note: r[3] || ''};
  });
}
const gapUnit = (u, mo) => (mo ? '개월' : /세/.test(u) ? '년' : u === '시' ? '시간' : u);
function axis(spec, env) {
  const {H, st, W} = env;
  const nar = W < WIDE;
  const mo = isMonth(spec);
  const u = mo ? '' : spec['단위'] || '';
  const rows = axisRows(spec);
  const marks = String(spec['선'] || '').split(',').map((x) => x.split('=')).filter((x) => x.length === 2).map(([v, t]) => ({v: toAxis(v, mo), t: t.trim()}));
  const own = spec['축'] ? String(spec['축']).split(/[~∼～]/).map((x) => toAxis(x, mo)) : null;
  const all = rows.flatMap((r) => [r.a, r.a2, r.b, r.b2]).concat(marks.map((m) => m.v));
  const [lo, hi] = own || [Math.min(...all), Math.max(...all)];
  const mx = nar ? 30 : 62;
  const x = (v) => mx + ((v - lo) / Math.max(1e-6, hi - lo)) * (W - 2 * mx);
  const picks = spec['고르기'];
  const hole = spec['빈틈'] || (picks ? '빈 기간' : ''); // 골라 가며 보는 까닭이 빈 기간이므로 이름이 없어도 보여 준다
  const move = picks && env.done ? 1 : io(env.p('!옮김', env.gap('!옮김', '!빈틈', 1.8), 0.45));
  const m = rows.length;
  const gapY = Math.min(H * 0.22, (H * 0.5) / m);
  const y0 = m > 2 ? H * 0.27 : H * 0.36;
  const h = Math.min(58, gapY * 0.7);
  const top = y0 - 30;
  let s = '';
  const span = hi - lo;
  const step = (mo ? [1, 2, 3, 6, 12, 24, 60] : [1, 2, 5, 10, 20, 50, 100]).find((k) => span / k <= (nar ? 7 : 11)) || span;
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-6; v += step) {
    const lb = mo ? (step >= 12 ? `${Math.floor(v / 12)}년` : `${String(Math.floor(v / 12)).slice(2)}. ${(v % 12) + 1}월`) : `${fmt(v)}${u}`;
    s += `<line x1="${r1(x(v))}" y1="${r1(top)}" x2="${r1(x(v))}" y2="${H - 62}" stroke="#E3E8ED" stroke-width="1"/>${T(x(v), H - 36, lb, mo ? 14.5 : 16.5, marks.some((k) => k.v === v) ? 700 : 400, C.ink)}`;
  }
  const color = [C.blue, C.grn, '#64778A', '#7A5BA8', '#B0701E']; // 모두 흰 글자가 읽히는 짙기
  const at = rows.map((r, i) => {
    const pk = picks && i === 1 && env.done ? st.k ?? picks[st.pick ?? picks.length - 1].v : null;
    const a = pk ?? r.a + (r.a2 - r.a) * move;
    return {a, b: r.b + (r.b2 - r.b) * move, y: y0 + i * gapY};
  });
  rows.forEach((r, i) => {
    const g = io(env.p(`!${r.name}`, 1, 0.04 + (0.34 * i) / m));
    const wd = (x(at[i].b) - x(at[i].a)) * g;
    if (wd <= 0) return;
    s += `<rect x="${r1(x(at[i].a))}" y="${r1(at[i].y)}" width="${r1(wd)}" height="${r1(h)}" fill="${color[i % 5]}" rx="3"/>`;
    const nw = env.w(r.name, 20, 700);
    const full = x(at[i].b) - x(at[i].a);
    const nz = nar ? clamp((20 * (full - 18)) / nw, 0, 20) : nw + 22 < full ? 20 : 0; // 좁은 화면에서는 글자를 조금 줄여서라도 막대 안에 쓴다
    if (nz >= 13.5) s += T(x(at[i].a) + (nar ? 9 : 13), at[i].y + h / 2 + 7, r.name, nz, 700, '#fff', 'start', g);
    else if (x(at[i].b) + nw + 12 < W - 12) s += T(x(at[i].b) + 9, at[i].y + h / 2 + 6, r.name, 17, 700, C.ink, 'start', g);
    else s += T(x(at[i].a) - 9, at[i].y + h / 2 + 6, r.name, 17, 700, C.ink, 'end', g);
  });
  if (hole && m > 1) {
    const a = at[0].b;
    const b = at[1].a;
    if (b - a > 0.02) {
      const big = env.p('!빈틈', 0.6, 0.72);
      const y2 = at[1].y + h;
      s += `<g opacity="${(0.35 + 0.65 * big).toFixed(2)}">${hatch(x(a), at[0].y, x(b), y2)}</g>`;
      const n = Math.round(b - a);
      const my = (at[0].y + y2) / 2;
      const cx = (x(a) + x(b)) / 2;
      const gu = gapUnit(u, mo);
      if (n > 0 && b - a > 0.6) {
        const room = x(b) - x(a);
        const wide = env.w(hole, 19, 700) < room + 30;
        // 빈 구간이 좁으면 숫자까지 아래 설명 줄에 적는다
        if (env.w(`${n}${gu}`, 30, 700) > room - 6) {
          const say = `${hole} ${n}${gu}`;
          const tw = env.w(say, 19, 700) / 2 + 8;
          const cut = marks.map((k) => x(k.v)).find((v) => Math.abs(v - cx) < tw); // 세로선이 글을 가르면 선 옆으로 비킨다
          s += T(cut === undefined ? clamp(cx, 120, W - 120) : cut + tw * 2 < W - 8 ? cut + tw : cut - tw, y2 + 26, say, 19, 700, C.redT, 'middle', big);
        }
        else s += T(cx, my + (big > 0.5 && wide ? 4 : 12), `${n}${gu}`, Math.min(30 + 24 * big, (x(b) - x(a)) / 1.6 + 14), 700, C.redT) + T(cx, wide ? my + 34 : y2 + 26, hole, 19, 700, C.redT, 'middle', big);
      }
    }
  }
  marks.forEach((k, i) => {
    const o = env.p(rows[0] ? `!${rows[0].name}` : '시작', 0.8, 0.04);
    s += `<line x1="${r1(x(k.v))}" y1="${r1(top)}" x2="${r1(x(k.v))}" y2="${H - 62}" stroke="${C.ink}" stroke-width="2.5" opacity="${o.toFixed(2)}"/>${T(clamp(x(k.v), 70, W - 70), top - 10 - (i % 2) * 20, k.t, 18, 700, C.ink, 'middle', o)}`;
  });
  if (picks) {
    const j = env.done ? st.pick ?? picks.length - 1 : Math.round(move * (picks.length - 1));
    s += T(W / 2, Math.min(H * 0.12, top - 44), picks[j].name, nar ? 22 : 28, 700, C.ink, 'middle', env.p(`!${rows[1]?.name}`, 0.5, 0.2));
  }
  return s;
}

// ── 3. 사람 수: 몇 명 가운데 몇 명인가 ──
function people(spec, env) {
  const {H, W} = env;
  const nar = W < WIDE;
  const u = spec['단위'] || '명';
  const folk = /^(명|인|사람|분)$/.test(u); // 사람이 아닌 것(차, 건, 곳)은 칸으로 그린다
  const all = numOf(env.ref(spec['전체']));
  const stay = numOf(env.ref(spec['남음']));
  const band = spec['묶음'] ? env.band(spec['묶음']) : null; // [[이름, 수]…]
  const per = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 5000, 10000, 100000].find((k) => all / k <= 320) || Math.ceil(all / 320);
  const list = (band && band.length ? band : [['', all]]).map(([n, c]) => ({n, c, k: Math.max(1, Math.round(c / per))}));
  const total = list.reduce((a, b) => a + b.k, 0);
  const keepAll = Math.round((total * stay) / all);
  const keep = list.map((g) => Math.floor((g.k * keepAll) / total));
  list.map((g, i) => [(g.k * keepAll) / total - keep[i], i]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, keepAll - keep.reduce((a, b) => a + b, 0))).forEach(([, i]) => keep[i]++);
  const come = env.p('!모임', env.gap('!모임', '!전체', 2.4), 0.06);
  const known = env.p('!전체', 0.5, 0.35);
  const gone = env.p('!남음', 1.5, 0.62);
  const y0 = nar ? 112 : 98;
  const n = list.length;
  const colW = (W - 64) / n;
  // 칸 폭과 높이에 맞춰 한 줄에 몇 명을 둘지 고른다
  const most = Math.max(...list.map((g) => g.k));
  const hh = H - y0 - (list[0].n ? 50 : 20);
  let cols = 1;
  let z = 0;
  for (let c = 1; c <= 60; c++) {
    const gx = Math.min(22, (colW - 18) / c);
    const gy = Math.min(38, hh / Math.ceil(most / c));
    const s = Math.min(1.25, gx / 17, gy / 27);
    if (s > z + 0.001) [cols, z] = [c, s];
  }
  const gx = Math.min((colW - 18) / cols, 17 * z * 1.18);
  const gy = Math.min(hh / Math.ceil(most / cols), 27 * z * 1.35);
  let s = '';
  let seen = 0;
  list.forEach((g, j) => {
    const cx = 32 + colW * (j + 0.5) - ((cols - 1) * gx) / 2;
    for (let i = 0; i < g.k; i++) {
      const born = clamp((come * (n + 0.6) - j) * 1.4 - (i / g.k) * 0.5);
      if (born <= 0) continue;
      seen++;
      const on = i < keep[j];
      const go = on ? 0 : out3(clamp(gone * 1.5 - (i / g.k) * 0.5));
      const py = y0 + Math.floor(i / cols) * gy + (1 - out3(born)) * -26 + go * 5;
      s += `<g transform="translate(${r1(cx + (i % cols) * gx)} ${r1(py)}) scale(${z.toFixed(2)})" opacity="${(born * (1 - go * 0.78)).toFixed(2)}" fill="${on && gone > 0.1 ? C.blue : go > 0.5 ? C.gray : C.ink}">${folk ? '<circle cy="4" r="4.3"/><path d="M-6 21v-5.5a6 6 0 0 1 12 0V21z"/>' : '<rect x="-7" y="2" width="14" height="19" rx="2.5"/>'}</g>`;
    }
    const name = `${g.n} ${fmt(g.c)}${u}`;
    if (g.n) s += T(32 + colW * (j + 0.5), H - 18, name, Math.min(16.5, (16.5 * (colW - 4)) / env.w(name, 16.5, 400)), 400, C.ink, 'middle', clamp((come * (n + 0.6) - j) * 2));
  });
  const num = come >= 1 ? all : Math.min(all, seen * per);
  const nw = env.w(`${fmt(all)}${u}`, 42, 700);
  const stays = `${fmt(stay)}${u}${spec['남음말'] ? ` ${spec['남음말']}` : ''}`;
  const rest = `${fmt(all - stay)}${u}${spec['나머지말'] ? ` ${spec['나머지말']}` : ''}`;
  // 앞의 수가 다 사라진 뒤에 새 수가 나온다. 함께 바꾸면 두 수가 겹쳐 읽히지 않는다
  s += G(clamp(1 - gone * 2.2), T(34, 58, `${fmt(num)}${u}`, 42, 700, C.ink, 'start', clamp(come * 8)) + (nar ? T(34, 88, spec['전체말'] || '', 18, 400, C.ink, 'start', known) : T(48 + nw, 56, spec['전체말'] || '', 19, 400, C.ink, 'start', known)));
  s += G(clamp(gone * 2.2 - 1.2), T(34, 58, stays, nar ? Math.min(32, (32 * (W - 60)) / env.w(stays, 32, 700)) : 34, 700, C.blue, 'start') + (nar ? T(34, 88, rest, 19, 700, '#5b6975', 'start') : T(W - 34, 56, rest, 21, 700, '#5b6975', 'end')));
  if (per > 1) s += T(W - 34, nar ? 104 : 82, `${folk ? '사람 하나는' : '한 칸은'} ${fmt(per)}${u}`, 14, 400, '#4d5a66', 'end');
  return s;
}

// ── 4. 바뀐 것만: 앞뒤에서 실제로 달라진 낱말 ──
export function wordDiff(a, b) {
  const x = esc(a).split(/\s+/).filter(Boolean);
  const y = esc(b).split(/\s+/).filter(Boolean);
  const m = Array.from({length: x.length + 1}, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) m[i][j] = x[i] === y[j] ? m[i + 1][j + 1] + 1 : Math.max(m[i + 1][j], m[i][j + 1]);
  const A = [];
  const B = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      A.push([x[i++], 0]);
      B.push([y[j++], 0]);
    } else if (j >= y.length || (i < x.length && m[i + 1][j] >= m[i][j + 1])) A.push([x[i++], 1]);
    else B.push([y[j++], 1]);
  }
  return [A, B];
}
function words(env, list, x, y, z, max, style) {
  // 낱말마다 자리를 잡아 줄을 나눈다. 바뀐 낱말만 style이 칠한다
  let s = '';
  let cx = x;
  let cy = y;
  const sp = env.w(' ', z, 400);
  for (const [w, ch] of list) {
    const ww = env.w(raw(w), z, ch ? 700 : 400);
    if (cx > x && cx + ww > x + max) {
      cx = x;
      cy += z * 1.5;
    }
    s += style(raw(w), cx, cy, ww, ch);
    cx += ww + sp;
  }
  return {s, y: cy};
}
function changes(spec, env) {
  const {H, W} = env;
  const nar = W < WIDE; // 좁으면 이름을 상자 위에 둔다
  const rows = spec.rows.slice(1);
  const head = spec.rows[0];
  const n = rows.length;
  const lw = nar ? 0 : Math.min(118, Math.max(...rows.map((r) => env.w(raw(esc(r[0])), 17, 700))) + 14);
  const mx = nar ? 12 : 28;
  const gx = nar ? 28 : 34;
  const up = nar ? 24 : 0;
  const cw = (W - 2 * mx - lw - gx) / 2;
  const x1 = mx + lw;
  const x2 = x1 + cw + gx;
  const old = env.p('!이전', 0.6, 0.04);
  const chg = env.p('!바뀜', 1.1, 0.42);
  // 글자 크기는 모든 줄이 한 화면에 들어올 때까지 줄인다
  let z = 21;
  let hs = [];
  for (; z >= 13; z--) {
    hs = rows.map((r) => Math.max(...[r[1], r[2]].map((t) => words(env, wordDiff(t, '')[0].map(([w]) => [w, 1]), 0, 0, z, cw - 24, () => '').y)) + z * 1.5 + 22 + up);
    if (hs.reduce((a, b) => a + b + 10, 0) <= H - 66) break;
  }
  const free = Math.max(0, H - 66 - hs.reduce((a, b) => a + b + 10, 0)) / (n + 1);
  let y = 54 + Math.min(free, 26);
  let s = T(x1 + cw / 2, 36, head[1] || '지금', 18, 700, '#4d5a66', 'middle', old) + T(x2 + cw / 2, 36, head[2] || '바뀐 뒤', 18, 700, C.blue, 'middle', chg);
  rows.forEach((r, i) => {
    const [a, b] = wordDiff(r[1], r[2]);
    const h = hs[i] - up;
    y += up;
    const p = env.done || env.still ? 1 : clamp(chg * (1 + (n - 1) * 0.35) - i * 0.35);
    const lb = nar ? fitLines(env, r[0], 16, 700, W - 40, 1, 13) : fitLines(env, r[0], 17, 700, lw - 10, 2, 13);
    s += G(old, `<rect x="${r1(x1)}" y="${r1(y)}" width="${r1(cw)}" height="${r1(h)}" rx="5" fill="#F4F6F8" stroke="${C.pale}"/>${block(mx, nar ? y - 8 : y + h / 2 + 6 - ((lb.l.length - 1) * lb.z * 1.32) / 2, lb, 700, C.ink, 'start')}`);
    s += G(old, words(env, a, x1 + 12, y + z + 10, z, cw - 24, (w, x, yy, ww, c) => T(x, yy, w, z, c && p > 0.3 ? 700 : 400, c ? (p > 0.3 ? C.redT : C.ink) : p > 0.3 ? '#6b7884' : C.ink, 'start').replace(/ paint-order.*?round"/, '') + (c && p > 0.3 ? `<line x1="${r1(x)}" y1="${r1(yy - z * 0.32)}" x2="${r1(x + ww * clamp((p - 0.3) / 0.4))}" y2="${r1(yy - z * 0.32)}" stroke="${C.redT}" stroke-width="2"/>` : '')).s);
    s += G(p, `<path d="M${r1(x1 + cw + gx / 2 - 8)} ${r1(y + h / 2)}h14m-6-6l6 6l-6 6" stroke="${C.blue}" stroke-width="3" fill="none"/><rect x="${r1(x2)}" y="${r1(y)}" width="${r1(cw)}" height="${r1(h)}" rx="5" fill="${C.soft}" stroke="${C.line}"/>` + words(env, b, x2 + 12, y + z + 10, z, cw - 24, (w, x, yy, ww, c) => (c ? `<rect x="${r1(x - 3)}" y="${r1(yy - z * 0.95)}" width="${r1(ww + 6)}" height="${r1(z * 1.3)}" rx="3" fill="#CFE0F2"/>` : '') + T(x, yy, w, z, c ? 700 : 400, c ? '#123F73' : '#4d5a66', 'start').replace(/ paint-order.*?round"/, '')).s);
    y += h + 10 + Math.min(free, 26) * 0.6;
  });
  return s;
}

// ── 5. 흐름: 누가 무엇을 언제 하는가 ──
function flow(spec, env) {
  const {H, W} = env;
  const head = spec.rows[0];
  const rows = spec.rows.slice(1);
  const n = rows.length;
  const who = head.length > 2;
  const say = spec['말'];
  const slot = Math.min(200, (W - (W < WIDE ? 16 : 56)) / n);
  const x = (i) => W / 2 + (i - (n - 1) / 2) * slot;
  const y = say ? H * (W < WIDE ? 0.52 : 0.62) : H * (W < WIDE ? 0.3 : 0.36);
  const seen = rows.map((r, i) => {
    for (const k of [r[0], r[1], bare(r[1])]) if (env.has(`!${k}`)) return env.p(`!${k}`, 0.5);
    return env.p('', 0.5, say ? 0.3 + (0.6 * i) / n : 0.06 + (0.85 * i) / n);
  });
  let s = '';
  if (say) {
    const f = evenLines(env, say, W < WIDE ? 28 : 36, 700, W - 92 + (W < WIDE ? 50 : 0), 2, 20);
    s += block(W / 2, H * (W < WIDE ? 0.22 : 0.27) - ((f.l.length - 2) * f.z * 1.32) / 2, f, 700, C.ink, 'middle', env.p('!말', 0.6, 0.02));
  }
  const reach = seen.reduce((a, p, i) => (i && p > 0 ? i - 1 + io(p) : a), 0);
  s += `<line x1="${r1(x(0))}" y1="${r1(y)}" x2="${r1(x(n - 1))}" y2="${r1(y)}" stroke="${C.pale}" stroke-width="5"/><line x1="${r1(x(0))}" y1="${r1(y)}" x2="${r1(x(0) + (x(n - 1) - x(0)) * (n > 1 ? reach / (n - 1) : 0))}" y2="${r1(y)}" stroke="${C.blue}" stroke-width="5"/>`;
  rows.forEach((r, i) => {
    const p = seen[i];
    const on = p > 0.4;
    const f1 = fitLines(env, r[0], 21, 700, slot - 8, 1, 14);
    const f2 = fitLines(env, r[1], say ? 18 : 20, say ? 400 : 700, slot - 14, 3, 13);
    const f3 = who ? fitLines(env, r[2], 16.5, 400, slot - 14, 2, 13) : null;
    s += `<circle cx="${r1(x(i))}" cy="${r1(y)}" r="${on ? 13 : 10}" fill="${on ? (i === 0 && say ? C.red : C.blue) : '#fff'}" stroke="${i === 0 && say ? C.red : on ? C.blue : C.gray}" stroke-width="4"/>`;
    s += G(0.35 + 0.65 * p, block(x(i), y - 28, f1, 700, C.ink) + block(x(i), y + 44, f2, say ? 400 : 700, C.ink) + (f3 ? block(x(i), y + 44 + f2.l.length * f2.z * 1.32 + 6, f3, 400, '#4d5a66') : ''));
  });
  return s;
}

// ── 6. 핵심 문장: 한 줄로 남길 말 ──
function key(spec, env) {
  const {H, W} = env;
  const nar = W < WIDE;
  const u = spec['단위'] || '';
  const opts = spec['안'] ? env.options(spec['안']).map((o) => (/\d$/.test(o.note) ? {...o, note: o.note + u} : o)) : null; // [{name, note}]
  const num = spec['큰수'];
  const f = evenLines(env, spec['말'] || spec['제목'] || '', (opts || num ? 30 : 40) * (nar ? 0.86 : 1), 700, nar ? W - 36 : 640, num || opts ? 2 : 3, 20);
  let s = '';
  const room = opts ? H * (nar ? 0.44 : 0.52) : H;
  let y = num ? room * 0.36 : room * 0.5 - ((f.l.length - 1) * f.z * 1.32) / 2 + 8;
  if (num) {
    const p = env.p('!큰수', 0.7, 0.3);
    s += T(W / 2, y + (1 - out3(p)) * 18, num, Math.min(92, H * 0.2), 700, C.redT, 'middle', p);
    y += Math.min(56, H * 0.13);
  }
  // 낱말이 말의 속도로 차례로 나타난다
  const say = env.p('!말', num ? 0.6 : 1.4, num ? 0.04 : 0.02);
  let k = 0;
  const total = f.l.join(' ').split(' ').length;
  f.l.forEach((ln, i) => {
    const wd = env.w(raw(ln), f.z, 700);
    let x = W / 2 - wd / 2;
    ln.split(' ').forEach((w) => {
      const o = env.still || env.done ? 1 : clamp(say * (total + 3) - k++, 0, 1);
      s += T(x, y + i * f.z * 1.32, raw(w), f.z, 700, C.ink, 'start', o);
      x += env.w(`${raw(w)} `, f.z, 700);
    });
  });
  if (opts && nar) {
    // 좁은 화면에서는 안을 위아래로 쌓는다
    const n = opts.length;
    const top = H * 0.42;
    const step = Math.min(84, (H - top - 10) / n);
    const p = env.p('!안', 0.9 + 0.3 * n, 0.55);
    const wide = W - 32;
    const low = (get, z, max) => Math.min(...opts.map((o) => Math.min(z, (z * max) / Math.max(1, env.w(raw(esc(get(o))), z, 700)))));
    const both = opts.some((o) => o.note);
    const side = both ? Math.min(wide * 0.45, Math.max(...opts.map((o) => env.w(raw(esc(o.note || '')), 17, 400))) + 8) : 0;
    const nz = low((o) => o.name, 21, wide - 32 - side);
    const tz = both ? low((o) => o.note || '', 17, side) : 0;
    opts.forEach((o, i) => {
      const q = clamp(p * (1 + (n - 1) * 0.6) - i * 0.6);
      const y1 = top + i * step;
      const h = step - 10;
      s += G(q, `<rect x="16" y="${r1(y1)}" width="${wide}" height="${r1(h)}" rx="5" fill="${C.soft}" stroke="${C.line}"/>${T(both ? 32 : W / 2, y1 + h / 2 + nz * 0.36, o.name, nz, 700, C.ink, both ? 'start' : 'middle')}${o.note ? T(W - 32, y1 + h / 2 + tz * 0.36, o.note, tz, 400, C.ink, 'end') : ''}`, ` transform="translate(0 ${r1((1 - out3(q)) * 24)})"`);
    });
  } else if (opts) {
    const n = opts.length;
    const cw = Math.min(288, (W - 60 - (n - 1) * 20) / n);
    const ch = Math.min(122, H * 0.28);
    const y1 = H * 0.6;
    const p = env.p('!안', 0.9 + 0.3 * n, 0.55);
    // 안마다 글자 크기가 다르면 큰 쪽을 권하는 것처럼 보인다. 가장 작은 쪽에 맞춘다
    const fit = (get, z, weight, count, min) => {
      const all = opts.map((o) => fitLines(env, get(o), z, weight, cw - 20, count, min));
      const low = Math.min(...all.map((x) => x.z));
      return opts.map((o) => fitLines(env, get(o), low, weight, cw - 20, count, low));
    };
    const noted = opts.some((o) => o.note);
    const names = fit((o) => o.name, 23, 700, noted ? 1 : 2, 14);
    const notes = noted ? fit((o) => o.note || '', 18, 400, 2, 13) : [];
    const two = notes.some((x) => x.l.length > 1);
    opts.forEach((o, i) => {
      const q = clamp(p * (1 + (n - 1) * 0.6) - i * 0.6);
      const cx = W / 2 + (i - (n - 1) / 2) * (cw + 20);
      s += G(q, `<rect x="${r1(cx - cw / 2)}" y="${r1(y1)}" width="${r1(cw)}" height="${r1(ch)}" rx="5" fill="${C.soft}" stroke="${C.line}"/>${block(cx, y1 + ch * (o.note ? (two ? 0.34 : 0.44) : 0.58) - (o.note ? 0 : (names[i].l.length - 1) * names[i].z * 0.6), names[i], 700, C.ink)}${o.note ? block(cx, y1 + ch * (two ? 0.6 : 0.76), notes[i], 400, C.ink) : ''}`, ` transform="translate(0 ${r1((1 - out3(q)) * 24)})"`);
    });
  }
  return s;
}

const DRAW = {막대: bars, 시간축: axis, 사람: people, 바뀐것: changes, 흐름: flow, 핵심: key};
// 줄마다 뜻이 있는 도식(시간축·바뀐것·흐름)은 바로 뒤의 표나, 자료=로 부른 보고서의 표를 그린다
export const withRows = (spec, env) => (KINDS[spec.kind].rows && !spec.rows?.length && spec['자료'] ? {...spec, rows: env.rows(spec['자료']) || []} : spec);
// 그릴 수 없으면 그 까닭. 화면에서 표를 고친 뒤에도 나머지는 계속 움직이게 한다
export function troubleOf(spec, env) {
  const full = withRows(spec, env);
  if (spec.kind === '막대') return barData(full, env).broken || (spec['바꿀값'] && !(Number.isFinite(limitOf(spec)) && Number.isFinite(inUnit(spec['기준'], spec['바꿀단위']))) ? '바꿀값에 쓸 기준이나 한도가 없습니다' : '');
  if (spec.kind === '사람') return numOf(env.ref(spec['전체'])) > 0 && numOf(env.ref(spec['남음'])) >= 0 ? '' : '표에서 전체나 남음에 쓸 숫자를 찾지 못했습니다';
  if (KINDS[spec.kind].rows && !(full.rows?.length > 1)) return '그릴 자료 표를 찾지 못했습니다';
  if (spec.kind === '시간축' && axisRows(full).some((r) => !Number.isFinite(r.a + r.a2 + r.b + r.b2))) return '시간축의 시작이나 끝에 숫자가 없습니다';
  return '';
}
const sorry = (why, {H = 440, W = WIDE}) => T(W / 2, H / 2 - 8, '그림을 그리지 못했습니다', 24, 700, C.ink) + T(W / 2, H / 2 + 26, why, W < WIDE ? 15 : 18, 400, C.ink);
export function draw(spec, given) {
  const env = {W: WIDE, ...given};
  try {
    const why = troubleOf(spec, env);
    return why ? sorry(why, env) : DRAW[spec.kind](withRows(spec, env), env);
  } catch (e) {
    console.error(e); // 그림 하나 때문에 보고서 전체가 멈추지 않게 한다
    return sorry('자료 표를 확인해 주세요', env);
  }
}
// 빗금 칠. 무늬(pattern)는 id가 있어야 해서 같은 도식이 여러 번 들어가는 문서에서 겹친다. 선으로 그린다
function hatch(x0, y0, x1, y1) {
  let d = '';
  for (let c = x0 + y0 + 6; c < x1 + y1 - 2; c += 12.7) {
    const [ax, ay] = c - y0 > x1 ? [x1, c - x1] : [c - y0, y0];
    const [bx, by] = c - y1 < x0 ? [x0, c - x0] : [c - y1, y1];
    d += `M${r1(ax)} ${r1(ay)}L${r1(bx)} ${r1(by)}`;
  }
  return `<rect x="${r1(x0)}" y="${r1(y0)}" width="${r1(x1 - x0)}" height="${r1(y1 - y0)}" fill="#FCEBEB"/><path d="${d}" stroke="#F0B9BB" stroke-width="3" fill="none"/>`;
}
export const svg = (inner, H, label, W = WIDE) => `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"${label ? ` role="img" aria-label="${esc(label).replace(/"/g, '&quot;')}"` : ''}>${inner}</svg>`;

// 본문에 넣을 때의 높이 비율. 내용이 적은 도식은 자리를 덜 차지한다
export const tall = (spec, rows = spec.rows) => ({흐름: spec['말'] ? 1 : 0.68, 시간축: Math.min(1, 0.5 + 0.14 * ((rows?.length || 3) - 1)), 핵심: spec['안'] ? 1 : 0.56, 바뀐것: Math.min(1.6, Math.max(0.6, 0.24 + 0.27 * ((rows?.length || 2) - 1)))}[spec.kind] || 1);

// ── 도식 규격 ──
export const KINDS = {
  막대: {alias: ['솟는막대', '막대그래프'], opts: ['자료', '행', '강조', '한도', '목표', '한도이름', '단위', '곁', '곁말', '바꿀값', '기준', '범위', '바꿀단위', '고정분', '한도범위'], marks: ['솟음', '한도', '곁', '올림', '넘음', '되돌림']},
  시간축: {alias: ['시간', '기간'], opts: ['자료', '단위', '빈틈', '선', '축', '고르기'], marks: ['옮김', '빈틈'], rows: 3},
  사람: {alias: ['사람수', '인원'], opts: ['전체', '남음', '묶음', '단위', '전체말', '남음말', '나머지말'], marks: ['모임', '전체', '남음']},
  바뀐것: {alias: ['바뀐것만', '신구대비'], opts: ['자료'], marks: ['이전', '바뀜'], rows: 3},
  흐름: {alias: ['절차', '일정'], opts: ['자료', '말'], marks: ['말'], rows: 2},
  핵심: {alias: ['핵심문장', '문장'], opts: ['말', '큰수', '안', '단위'], marks: ['말', '큰수', '안']},
};
export const kindOf = (name) => {
  const k = String(name || '').replace(/\s/g, '');
  return Object.keys(KINDS).find((x) => x === k || KINDS[x].alias.includes(k)) || null;
};
