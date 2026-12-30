// 숫자와 읽는 글. 노드(만들기·검사)와 브라우저(편집)가 같이 쓴다
import {noTags} from './spec.mjs';

// ── 적는 꼴 맞추기 ──
// "4천4백만", "3백5십만", "5천200만"처럼 자리마다 말을 붙인 수를 4400만, 350만, 5200만으로 합친다. "4천만"은 그대로 둔다
export const joinDigits = (text) => String(text ?? '').replace(/(?<![\d.,])(?:(\d{1,2})천)?(?:\s?(\d)백)?(?:\s?(\d{1,2})십)?(?:\s?(\d{1,3})(?=\s?[조억만]))?/g, (m, a, b, c, d, at, all) => {
  const n = [a, b, c].filter(Boolean).length;
  if (!n || (n === 1 && !d && !(c && /^\s?[조억만]/.test(all.slice(at + m.length))))) return m;
  return `${/^\s/.test(m) ? ' ' : ''}${(a || 0) * 1000 + (b || 0) * 100 + (c || 0) * 10 + Number(d || 0)}`;
});
// 날짜와 시각: '26. 9. 1.~9. 30. → 2026년 9월 1일~9월 30일, 09:00 → 9시
const real = (m, d = 1) => m >= 1 && m <= 12 && d >= 1 && d <= 31;
export const spell = (text) => String(text ?? '')
  .replace(/['’‘](\d\d)(?=\s*(?:[.년~∼～),/·]|$)|\s+(?!['’]))/g, (m, y) => (y >= 70 ? '19' : '20') + y)
  .replace(/((?:19|20)\d\d)\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})(?:\s*\.|(?![\d.]))/g, (m, y, a, b) => (real(a, b) ? `${y}년 ${+a}월 ${+b}일` : m))
  .replace(/((?:19|20)\d\d)\s*\.\s*(?=\d{1,2}\s*월)/g, '$1년 ')
  .replace(/((?:19|20)\d\d)\s*\.\s*(\d{1,2})\s*\.(?!\d)/g, (m, y, a) => (real(a) ? `${y}년 ${+a}월` : m))
  .replace(/((?:19|20)\d\d)\s*\.(?=\s*(?:[~∼～)]|[가-힣]))/g, '$1년')
  .replace(/(?<![\d.])(\d{1,2})\s?\.\s?(\d{1,2})\s?\.(?!\d)/g, (m, a, b) => (real(a, b) ? `${+a}월 ${+b}일` : m))
  .replace(/([월일])(\s*[~∼～]\s*)(\d{1,2})\s?\.(?!\d)/g, '$1$2$3$1')
  .replace(/(?<![\d:])([01]?\d|2[0-4]):([0-5]\d)(?![\d:])/g, (m, h, n) => `${+h}시${+n ? ` ${+n}분` : ''}`);

// '1안'의 1은 세는 수가 아니라 이름이다. "1·2안"은 1안과 2안이다
const PLAN = /(?<!\d)제?\d{1,2}안(?!팎|쪽)/g;
const pairs = (s) => s.replace(/(?<!\d)(\d{1,2})\s*[·,]\s*(?=\d{1,2}안(?!팎|쪽))/g, '$1안, ');
export const plans = (text) => [...new Set((pairs(String(text || '')).match(PLAN) || []).map((x) => x.replace('제', '')))];

// ── 숫자 뽑기 ──
// 숫자 하나: {show 보이는 글, n 적힌 수, v 자리말까지 푼 값, u 단위 갈래, big 조·억·만·천이 붙었는가, step 마지막 자리의 크기, neg △, soft 말로 적은 수}
// 견줄 때는 값과 단위를 함께 본다. 240백만 원과 2억 4천만 원은 같고, 240억 원이나 240명은 다르다
const UP = {조: 1e12, 천억: 1e11, 백억: 1e10, 십억: 1e9, 억: 1e8, 천만: 1e7, 백만: 1e6, 십만: 1e5, 만: 1e4, 천: 1e3, 백: 100, 십: 10};
const PIECE = /(\d+(?:\.\d+)?)(?:(\s?)(조|[천백십]?억|[천백십]?만|천|백|십))?/g;
const COUNT = '원|명|건|개|대|톤|㎡|곳|호|가구|세대|인|면|회|석|동|실|필지|km|kW|kg';
const HARD = new RegExp(`^\\s?(?:여\\s?)?(?:${COUNT})`);
const UNITS = [
  ['%p', /^(?:%p|%\s?포인트|퍼센트\s?포인트)/], ['%', /^(?:%|퍼센트|프로(?![가-힣]))/],
  ['원', /^원(?![칙안장인래형활료본년])/], ['명', /^(?:명(?![령칭])|사람|인(?=[^가-힣]|$|[이은을의당과가]))/],
  ['년', /^(?:개년|년)/], ['개월', /^(?:개월|달(?!러))/], ['월', /^월/], ['주', /^주(?=[^가-힣]|$|[간에])/], ['시간', /^시간/],
  ['시', /^시(?=[^가-힣]|$|[에부까를는가로와의]|이후|이전)/], ['분기', /^분기/], ['분', /^분(?![야의할석산류담과])/], ['초', /^초(?=[^가-힣]|$|[에가를의])/],
  ['일', /^일(?![부정반괄치원])/], ['세', /^(?:세(?!대|입|출|무|금|부|종|션)|살)/], ['배', /^배(?![정분치포])/],
  ['톤', /^톤/], ['㎡', /^(?:㎡|제곱미터|m²)/], ['㎢', /^(?:㎢|제곱킬로미터)/], ['km', /^(?:km|킬로미터)/], ['kg', /^(?:kg|킬로그램)/],
  // 세는 말이 달라도(180면, 180자리) 같은 수로 본다
  ['개', /^(?:개소|개(?![선편발최인정통시설])|건|대|면|곳|군데|가지|종(?=[^가-힣]|$|[의을은이])|석|자리|실|동|호|가구|세대|회|번|차례|층|쪽|장|권|팀|필지)/],
];
const unitAt = (s) => {
  const lead = /^\s?(?:여\s?)?/.exec(s)[0].length;
  for (const [u, re] of UNITS) {
    const m = re.exec(s.slice(lead));
    if (m) return [u, lead + m[0].length];
  }
  return ['', 0];
};
function fits(s, at, gap, sc, end) {
  const after = s.slice(end);
  if (sc === '조' && (s[at - 1] === '제' || /^\s*\d+\s*교대/.test(after))) return false;
  if (gap) return /^\s?원/.test(after);
  return !/^[천백십]$/.test(sc) || HARD.test(after) || !/^[가-힣]/.test(after);
}
// 안내에 보일 때는 뗐던 쉼표를 되돌린다(2400000원 → 2,400,000원). 연도에는 붙이지 않는다
const comma = (t) => t.replace(/(?<![\d.])\d{4,}(?!\s?년)/g, (n) => n.replace(/\B(?=(\d{3})+$)/g, ','));
// 다듬은 글에서 숫자를 차례로 읽는다. 조·억·만이 이어지는 수(1조 2천억, 6억 3천만, 3만 5천)는 하나로 본다
function scan(s) {
  const raw = [...s.matchAll(PIECE)].map((m) => {
    const end = m.index + m[0].length;
    const sc = m[3] && fits(s, m.index, m[2], m[3], end) ? m[3] : '';
    return {n: Number(m[1]), dec: (m[1].split('.')[1] || '').length, k: UP[sc] || 1, sc, at: m.index, end: sc ? end : m.index + m[1].length};
  });
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    let {end, k, dec} = p;
    let v = p.n * k;
    let more = false;
    while (k >= 1000 && !dec && raw[i + 1]) {
      const q = raw[i + 1];
      if (!/^\s?$/.test(s.slice(end, q.at)) || q.n * q.k >= k || (!q.sc && (q.n < 100 || !HARD.test(s.slice(q.end))))) break;
      v += q.n * q.k;
      ({end, k, dec} = q);
      more = true;
      i++;
    }
    v = Number(v.toPrecision(14));
    let [u, len] = unitAt(s.slice(end));
    // "7할"은 70%, "7할 5푼"은 75%다
    const tenth = !p.sc && /^할(?![인당부증])(?:\s?(\d)푼)?/.exec(s.slice(end));
    if (tenth) {
      v = v * 10 + Number(tenth[1] || 0);
      [u, len] = ['%', tenth[0].length];
      if (tenth[1]) i++;
    }
    out.push({show: comma(s.slice(p.at, end + len).trim()), n: more || tenth ? v : p.n, v, u, w: s.slice(end, end + len).trim(), big: !!p.sc, step: k * 10 ** -dec, neg: /(?:[△▲]|(?:^|[\s(])-)\s?$/.test(s.slice(0, p.at)), at: p.at, end: end + len});
  }
  // "25~30분"의 25에도 단위를 준다
  out.forEach((x, i) => {
    const y = out[i + 1];
    if (y && !x.u && !x.big && !y.big && /^\s*[~∼～]\s*$/.test(s.slice(x.end, y.at))) x.u = y.u;
  });
  return out;
}
const strip = (text) => noTags(text).replace(/\*\*/g, '');
const tidy = (text) => joinDigits(spell(strip(text)).replace(/(\d),(?=\d{3}(?!\d))/g, '$1'));
export const amounts = (text) => scan(tidy(text));
// 말로 적은 수(하루, 두 시간)는 "1일", "2시간"의 짝이 되지만, 짝이 없다고 탓하지는 않는다
const DAYS = {하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 열흘: 10};
const ONES = {한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10};
export function figures(text) {
  const s = tidy(pairs(strip(text)).replace(PLAN, ' '));
  const soft = [...s.matchAll(/(?<![가-힣])(하루|이틀|사흘|나흘|열흘)/g)].map((m) => ({show: m[1], n: DAYS[m[1]], u: '일'}));
  for (const m of s.matchAll(/(?<![가-힣])(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?(명|사람|달|시간|해|개|곳|군데|번(?!째)|가지|차례|건|대|배|층)(?![가-힣]*안)/g)) soft.push({show: m[0], n: ONES[m[1]], u: m[2] === '해' ? '년' : unitAt(m[2])[0]});
  return [...scan(s), ...soft.map((x) => ({...x, v: x.n, big: false, step: 1, soft: true}))];
}
// 표의 단위 글("분, 백만 원", "단위: 천 원")과 머리 칸의 괄호("비용(억 원)") → [{k 곱할 수, u}]
export function unitsOf(text) {
  const out = [];
  for (const t of String(text || '').replace(/^\s*단위\s*[:：]?\s*/, '').split(/[,·/]\s*/)) {
    const [x, y] = scan(tidy(`1${t.trim()}`));
    if (!x || y || /^\s*\d/.test(t) || !(x.u || x.big) || x.end !== tidy(`1${t.trim()}`).length) continue;
    out.push({k: x.v, u: x.u || '원', w: x.w});
  }
  return out;
}
const eq = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
export const blank = (x) => !x.u && !x.big;
export const isMoney = (x) => x.u === '원' || (x.big && !x.u);
// as: 맨숫자(표의 칸)가 가질 수 있는 단위. own은 그 줄이나 그 칸의 머리에 적힌 것이라 꼭 지킨다
export function same(a, b) {
  if (!blank(a) && !blank(b)) return (!a.u || !b.u || a.u === b.u) && eq(a.v, b.v);
  const [m, c] = blank(b) ? [a, b] : [b, a];
  if (blank(m)) return eq(m.n, c.n);
  const as = (c.as || []).filter((x) => (isMoney(m) ? x.u === '원' : x.u === m.u));
  if (as.length || (c.own && c.as?.length)) return as.some((x) => eq(c.n * x.k, m.v));
  return eq(c.n, m.v) || (isMoney(m) || m.big ? [1e3, 1e4, 1e6, 1e8, 1e12].some((k) => eq(c.n * k, m.v)) : false);
}
// a에는 있는데 b에는 없는 숫자(보이는 글자로)
export const missingIn = (a, b) => [...new Set(a.filter((x) => !x.soft && !b.some((y) => same(x, y))).map((x) => x.show))];
export const differ = (a, b) => [...new Set([...missingIn(a, b), ...missingIn(b, a)])];

// ── 뜻이 뒤집힌 짝 ──
const RISE = /증가|상승|인상|늘어|늘[리린려림릴렸]/;
const DROP = /감소|하락|인하|절감|줄어|줄[이인여임일였]/;
// 화면 문장과 서면 문장에서 방향(증가↔감소)이나 안과 숫자의 짝(1안 6분·2안 8분)이 서로 뒤바뀌었으면 그 까닭을 돌려준다
export function flipped(a, b) {
  const way = (s) => (RISE.test(s) ? 1 : 0) - (DROP.test(s) ? 1 : 0);
  const [x, y] = [way(a), way(b)];
  if (x * y < 0) return x > 0 ? '화면은 늘어난다고, 서면은 줄어든다고 적었습니다' : '화면은 줄어든다고, 서면은 늘어난다고 적었습니다';
  const sign = (s) => figures(s).filter((f) => !f.soft);
  for (const [p, q, t] of [[sign(a), sign(b), b], [sign(b), sign(a), a]]) {
    const f = p.find((v) => v.neg && q.some((w) => same(v, w) && !w.neg) && !q.some((w) => same(v, w) && w.neg));
    if (f && !DROP.test(t) && !/마이너스|적자|부족|미달|낮|적[다게은]/.test(t)) return `△${f.show}이 한쪽에는 줄었다는 말 없이 적혀 있습니다`;
  }
  const owns = (s) => {
    const t = pairs(strip(s));
    const at = [...t.matchAll(PLAN)];
    const out = new Map();
    at.forEach((m, i) => {
      const k = m[0].replace('제', '');
      out.set(k, [...(out.get(k) || []), ...figures(t.slice(m.index + m[0].length, at[i + 1]?.index)).filter((f) => !f.soft)]);
    });
    return out;
  };
  const [p, q] = [owns(a), owns(b)];
  if (p.size < 2 || [...p.keys()].some((k) => !p.get(k).length || !q.get(k)?.length)) return '';
  const has = (l, m) => l.some((f) => m.some((g) => same(f, g)));
  const k = [...p.keys()].find((i) => !has(p.get(i), q.get(i)) && [...q.keys()].some((j) => j !== i && has(p.get(i), q.get(j))));
  return k ? `${k}의 숫자가 화면과 서면에서 다른 안의 숫자와 바뀌어 있습니다` : '';
}

// ── 한글로 읽기 ──
const D = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const ONE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const TEN = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
function under(v) {
  let r = '';
  for (const [u, k] of [['천', 1000], ['백', 100], ['십', 10], ['', 1]]) {
    const d = Math.floor(v / k) % 10;
    if (d) r += (d === 1 && u ? '' : D[d]) + u;
  }
  return r;
}
export function sino(n) {
  let v = Math.round(Number(n));
  if (!v) return '영';
  const parts = [];
  for (const u of ['', '만', '억', '조']) {
    const q = v % 10000;
    if (q) parts.unshift((u === '만' && q === 1 ? '' : under(q)) + u);
    v = Math.floor(v / 10000);
    if (!v) break;
  }
  return parts.join(' ');
}
const native = (n) => (n === 20 ? '스무' : TEN[Math.floor(n / 10)] + ONE[n % 10]);
const point = (b) => ` 점 ${[...b].map((x) => D[+x] || '영').join('')}`;
const NATIVE = '명|사람|개소|개(?!월|년|소)|군데|곳|살|번(?!\\s?(?:창구|출구|게이트|문항|버스|국도|홈|승강장))|가지|차례|건|장|권|달|시간|시(?=까지|부터|에|는|가|를|쯤|반|와|로|의|[^가-힣]|$)|마리|배|쌍|그루|채|대(?!\\s?(?:보험|과제|전략|분야|중점|핵심|원칙|목표|권역|추진|정책|사업|강국))';
const ORDER = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const SPAN = '%p|%|[천백십]?[조억만]?\\s?원|명|개년|년|개월|월|일|시간|시|분|초|건|대|개|면|층|쪽|회|배|주|호|인|곳|세|살|번|가지|차례|km|kg|㎡|톤|점';

// 자막 → 읽는 글. 숫자와 기호를 소리 나는 대로 푼다. 고친 자막도 같은 규칙으로 다시 읽는다.
// digits: 숫자를 남긴다. 키트 목소리는 숫자가 든 글을 받아야 3.5%를 [삼쩌모 퍼센트], 1안은을 [이라는]으로 이어 읽는다
export function sayOf(text, {digits = false} = {}) {
  let s = joinDigits(pairs(spell(String(text || '').replace(/\*\*/g, ''))));
  // 3월 2일(월) → 3월 2일 월요일, 1/4분기 → 일사분기, 3·1절 → 삼일절, (주)한결 → 주식회사 한결
  s = s.replace(/(\d일)\s*\(([월화수목금토일])\)/g, '$1 $2요일').replace(/(?<![\d/·])([1-4])\s*[/·]\s*4\s*분기/g, (m, a) => `${sino(a)}사분기`);
  s = s.replace(/(?<!\d)(3·1|4·19|5·18|6·25|8·15)(?!\d)/g, (m) => [...m.replace('·', '')].map((d) => sino(d)).join('')).replace(/\(주\)\s*|㈜\s*/g, '주식회사 ');
  // 30대 직원, 10대 청소년은 나이다. 20 이상은 물건을 세는 말이어도 한자말로 읽어 틀리지 않는다
  s = s.replace(/(?<![\d,.])10대(?=\s*(?:청소년|학생|남녀|남성|여성|자녀|초반|후반|인구|이용자|응답자|층))/g, '십 대').replace(/(?<![\d,.])10대(?=\s*중\s*\d+대)/g, '열 대');
  if (digits) s = s.replace(/(?<![\d,.])(\d{2,3})\s?대(?![비상응책출표])/g, (m, a) => (+a >= 20 ? `${sino(a)} 대` : m));
  if (!digits) s = s.replace(/제?(\d{1,2})안(?=$|[^가-힣]|은|는|이|가|을|를|으로|도|의|과|와|보다|만|부터|까지|(?:입|에 |에서))/g, (m, n) => (ORDER[n] ? `${ORDER[n]} 번째 안` : m));
  // 2~3명 → 2명에서 3명, 9시~18시 → 9시에서 18시, 2026년~ → 2026년부터
  s = s.replace(new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*[~∼～]\\s*(\\d[\\d,]*(?:\\.\\d+)?)(\\s?)(${SPAN})`, 'g'), (m, a, b, gap, u) => `${a}${gap}${u}에서 ${b}${gap}${u}`);
  s = s.replace(/([\d%가-힣a-z㎡])\s*[~∼～]\s*(?=\d)/g, '$1에서 ').replace(/([\d%가-힣])\s*[~∼～](?=\s|$|[),.])/g, '$1부터');
  s = s.replace(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, (m, a, b) => (+a < +b && +b <= 10 ? `${sino(b)}분의 ${sino(a)}` : m));
  s = s.replace(/(^|[\s(])-(?=\d)/g, '$1마이너스 ');
  // 235.1백만 원 → 2억 3,510만 원, 378.7억 원 → 378억 7천만 원, 12천 명 → 1만 2천 명. 사람이 말하는 단위로 읽는다
  s = s.replace(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*(백만|천만|억|조|천)(?=\s*(원|명|건|대|개|톤))/g, (m, a, u, w) => {
    const v = Number(a.replace(/,/g, '')) * {조: 1e12, 억: 1e8, 천만: 1e7, 백만: 1e6, 천: 1e3}[u];
    if (Math.abs(v - Math.round(v)) > 1e-3 || (/^[억조]$/.test(u) && !a.includes('.')) || (w !== '원' && v < 1e4)) return m;
    const n = Math.round(v);
    return [[1e12, '조'], [1e8, '억'], [1e4, '만'], [1, '']].map(([k, x]) => {
      const q = Math.floor(n / k) % 10000;
      return q ? q + x : '';
    }).filter(Boolean).join(' ');
  });
  s = s.replace(/△|▲/g, '마이너스 ').replace(/×/g, ' 곱하기 ').replace(/·/g, ', ');
  if (!digits) s = s.replace(/(\d+(?:,\d{3})*)(?:\.(\d+))?(\s*)(%p|%|㎡|㎢|km|kg|조|억|천억|백억|천만|백만|만|천|년생|개월|월|[가-힣]*)/g, (m, a, b, gap, u, at, all) => {
    const n = Number(a.replace(/,/g, ''));
    const unit = {'%p': '퍼센트포인트', '%': '퍼센트', '㎡': '제곱미터', '㎢': '제곱킬로미터', km: '킬로미터', kg: '킬로그램'}[u] ?? u;
    if (b) return `${sino(n)}${point(b)}${/^(조|억|만|천|백)/.test(u) ? ' ' : gap || ' '}${unit}`;
    if (u === '월' && (n === 6 || n === 10)) return n === 6 ? '유월' : '시월';
    if (/^(만|천|백)/.test(u) && n === 1) return u;
    if (n > 0 && n < 100 && new RegExp(`^(?:${NATIVE})`).test(u + all.slice(at + m.length)) && !(/^건/.test(u) && n > 20) && !(/^대/.test(u) && n >= 20) && !(/^시(?!간)/.test(u) && n > 12) && !(/^배/.test(u) && n > 10)) return `${native(n)} ${unit}`;
    const word = sino(n);
    // 큰 단위와 월·일은 붙여 읽고, 그 밖의 단위는 한 칸 띄운다
    return word + (/^(조|억|만|천|백|월|일(?![가-힣]*[^부까에서은는이가을를과와의로도만터지]))/.test(u) ? unit : unit ? (gap || (/^(은|는|이|가|을|를|과|와|의|에|로|도|만|까지|부터|보다)/.test(u) ? '' : ' ')) + unit : gap);
  });
  return s.replace(/[()[\]"“”'‘’]/g, ' ').replace(/[ \t]+/g, ' ').replace(/ ([,.])/g, '$1').trim();
}

// 읽는 글의 말로 된 수를 숫자로 되돌린다. "이억 사천만 원" → 240000000 원, "삼십일 점 구 퍼센트" → 31.9 퍼센트, "스물다섯 명" → 25 명
const KO = Object.fromEntries(D.map((x, i) => [x, i]).filter(([x]) => x).concat([['영', 0], ['공', 0]]));
const TALL = {십: 10, 백: 100, 천: 1000};
const HUGE = {만: 1e4, 억: 1e8, 조: 1e12};
function koNumber(t) {
  const [head, tail] = t.split('점');
  const read = (x) => {
    let sum = 0;
    let part = 0;
    let digit = null;
    for (const ch of x) {
      if (ch in KO) digit = (digit || 0) * (digit === null ? 1 : 10) + KO[ch];
      else if (ch in TALL) {
        part += (digit ?? 1) * TALL[ch];
        digit = null;
      } else if (ch in HUGE) {
        sum += (part + (digit ?? 0) || 1) * HUGE[ch];
        part = 0;
        digit = null;
      }
    }
    return sum + part + (digit ?? 0);
  };
  if (tail === undefined) return read(head);
  const m = /^\s*([영공일이삼사오육칠팔구]+)([십백천만억조\s]*)$/.exec(tail);
  if (!m) return null;
  const k = [...m[2].trim()].reduce((a, ch) => a * (TALL[ch] || HUGE[ch] || 1), 1);
  return Number(((read(head) + Number(`0.${[...m[1]].map((c) => KO[c]).join('')}`)) * k).toPrecision(14));
}
const COUNTER = '명|사람|개|곳|군데|살|번(?!째)|가지|차례|건|장|권|달|시간|시|마리|배|대|층|자리|쪽|채|쌍|해|면|동|호';
export function digitsOf(say) {
  // "이 사이 오 년"의 '사이'와 '공백'은 수가 아니다. 보이지 않는 글자로 끊어 두고 끝에 되돌린다
  let s = String(say || '').replace(/유월/g, '6월').replace(/시월/g, '10월').replace(/(?<![가-힣])사이(?=[\s에의])|공백/g, (m) => `${m[0]}\u200b${m[1]}\u200b`);
  s = s.replace(/(월\s?)([이삼]?십?[일이삼사오육칠팔구]?)\s?일(?![월십])/g, (m, a, d) => (d ? `${a}${koNumber(d)}일` : m));
  s = s.replace(/([이삼사오육칠팔구십])\s?분의\s?([일이삼사오육칠팔구])/g, (m, a, b) => `${koNumber(b)}/${koNumber(a)}`);
  s = s.replace(new RegExp(`(?<![가-힣])((?:[이삼사오육칠팔구]?천\\s?)?(?:[이삼사오육칠팔구]?백\\s?)?)(열|스물|스무|서른|마흔|쉰|예순|일흔|여든|아흔)?\\s?(하나|한|둘|두|셋|세|넷|네|다섯|여섯|일곱|여덟|아홉)?(?=\\s?(?:${COUNTER}))`, 'g'), (m, big, t, o) => {
    if (!t && !o) return m;
    const ten = t === '스무' ? 20 : TEN.indexOf(t || '') * 10;
    const one = o ? {하나: 1, 둘: 2, 셋: 3, 넷: 4}[o] || ONE.indexOf(o) : 0;
    return String((big ? koNumber(big.replace(/\s/g, '')) : 0) + ten + one);
  });
  return s.replace(/(?<![가-힣]|\d[\d,.]*\s?)[영공일이삼사오육칠팔구십백천만억조](?:\s?[영공일이삼사오육칠팔구십백천만억조])*(?:\s?점\s?[영공일이삼사오육칠팔구]+(?:\s?[십백천만억조]+)?)?/g, (m, at, all) => {
    const next = all.slice(at + m.length);
    if (!unitAt(next)[0] && !(m.length > 1 && /[십백천만억조점]/.test(m) && !/^[가-힣]/.test(next))) return m;
    // "이 오 년 동안"처럼 띄어 쓴 한 자리 숫자가 잇따르면 앞은 수가 아니라 말이다
    const from = [...m.split('점')[0].matchAll(/[일이삼사오육칠팔구]\s+(?=[일이삼사오육칠팔구])/g)].at(-1);
    const cut = from ? from.index + from[0].length : 0;
    const v = koNumber(m.slice(cut));
    return v === null ? m : m.slice(0, cut) + v;
  }).replace(/\u200b/g, '');
}

// ── 조사 ──
const NUM_END = {0: 1, 1: 8, 2: 0, 3: 1, 4: 0, 5: 0, 6: 1, 7: 8, 8: 8, 9: 0}; // 받침: 0 없음, 8 ㄹ, 1 그 밖
export function batchim(word) {
  const w = String(word).replace(/[^가-힣0-9A-Za-z%]+$/, '');
  const c = w[w.length - 1] || '';
  if (/\d/.test(c)) return NUM_END[c];
  if (c === '%') return 0;
  const k = c.charCodeAt(0) - 0xac00;
  return k >= 0 && k < 11172 ? k % 28 : /[lmnr]/i.test(c) ? 1 : 0;
}
// josa('재고용', '은는') → '재고용은'
export const josa = (word, pair) => {
  const b = batchim(word);
  if (pair === '으로로') return word + (b && b !== 8 ? '으로' : '로');
  return word + (b ? pair[0] : pair[1]);
};

// ── 셈 검산 ──
// "739명 × 31.9% × 3,415만 원 = 80.5억 원"처럼 곱셈·덧셈과 답이 있는 식을 계산해 본다. 읽을 수 없는 식은 null
// 'n의 단가' 앞에 붙은 "1인당", "2031년까지" 같은 수는 이름이다. 마지막 수와 그 단위만 값으로 본다
const worth = (x) => x && {...x, w: x.u === '%' ? x.v / 100 : x.v, s: x.u === '%' ? x.step / 100 : x.step};
// 한 줄에 식이 여럿이면(…, …, 합계 …) 하나씩 본다
export function checkSum(text) {
  const parts = strip(text).replace(/^\s*계산\s*:\s*/, '').split(/,\s+|;|→|⇒/).map(sumOf).filter(Boolean);
  return parts.find((r) => !r.ok) || parts[0] || null;
}
// 답은 마지막 자리 하나까지 어긋나도 된다. 한두 자리로 어림한 답(3억)은 반올림한 만큼만 봐준다
export const close = (want, got, step) => Math.abs(want - got) <= step * (Math.abs(got) / step >= 99.5 ? 1.01 : 0.501);
function sumOf(line) {
  line = line.replace(/(?<=\s)[−–](?=\s)/g, '-');
  const i = line.lastIndexOf('=');
  if (i < 0) return null;
  let left = line.slice(0, i);
  if (left.includes('=')) left = left.slice(left.lastIndexOf('=') + 1);
  left = left.replace(/^[^:]*:\s*/, '');
  if (!/[×*÷/+]|\s-\s/.test(left)) return null;
  // 답 뒤의 괄호나 견주는 말(= 10억 원(예산의 83%), = 240백만 원 < 예산 300백만 원)은 답이 아니다
  const rights = amounts(line.slice(i + 1).split(/[(（<>≤≥〈]/)[0]).map(worth);
  if (!rights.length) return null;
  let plainLeft = true;
  const held = []; // 먼저 셈한 괄호. 글에는 ⟦몇째⟧만 남긴다
  const value = (text) => {
    let total = 0;
    for (const [sign, term] of text.split(/(?<=\s)([+-])(?=\s)/).reduce((a, x, n, all) => (n % 2 ? a : [...a, [n ? all[n - 1] : '+', x]]), [])) {
      let v = null;
      for (const [op, f] of term.split(/([×*÷/])/).reduce((a, x, n, all) => (n % 2 ? a : [...a, [n ? all[n - 1] : '×', x]]), [])) {
        const h = /⟦(\d+)⟧/.exec(f);
        const q = h ? {w: held[h[1]]} : worth(amounts(f).at(-1));
        if (!q) return null;
        if (q.big || q.u === '원' || q.u === '%') plainLeft = false;
        v = v === null ? q.w : /[×*]/.test(op) ? v * q.w : v / q.w;
      }
      total += sign === '-' ? -v : v;
    }
    return total;
  };
  for (let m; (m = /[(（]([^()（）]*)[)）]/.exec(left)); ) {
    const v = /\d.*[×*÷/+].*\d|\d.*\s-\s.*\d/.test(m[1]) ? value(m[1]) : null;
    if (v === null) return null; // 셈이 아닌 말이 든 괄호는 읽지 않는다
    held.push(v);
    left = `${left.slice(0, m.index)} ⟦${held.length - 1}⟧ ${left.slice(m.index + m[0].length)}`;
  }
  const total = value(left);
  if (total === null || !Number.isFinite(total)) return null;
  const by100 = /[×*]\s*100(?![\d.,])/.test(left);
  const fine = (r) => close(total, r.w, r.s) || (r.u === '%' && by100 && close(total / 100, r.w, r.s)) || (plainLeft && r.big && close(total, r.n, r.step / (r.v / r.n)));
  const right = rights.find(fine) || rights.at(-1);
  return {ok: fine(right), got: right.w, want: total, step: right.s, u: right.u};
}
