// 화면과 한글 파일의 줄이 같은 자리에서 바뀌게 글을 손본다. 원고를 읽을 때(clean), 쪽을 짤 때와 화면에서 고친 뒤(keep) 쓴다
import {emOf, isFar, wide} from './face.mjs';

// 눈에 보이지 않지만 폭이나 줄 바꿈이 달라지는 글자를 정리한다: 폭 없는 글자, 특수한 빈칸, 풀어 쓴 자모(맥의 파일 이름 등), 그리스 문자 뮤(단위 기호로)
export const clean = (s) => String(s)
  .replace(/[\u00ad\u200b\u200e\u200f\u2060\ufeff]/g, '')
  .replace(/&nbsp;|[\u00a0\u2000-\u200a\u202f\u205f]/g, ' ')
  .replace(/[\u1100-\u1112][\u1161-\u1175][\u11a8-\u11c2]?/g, (m) => m.normalize('NFC'))
  .replace(/\u03bc/g, '\u00b5');

// "40백만 원씩"은 금액과 '원'이 두 줄로 갈리지 않게 한 어절로 본다(줄보다 길면 두고 본다). 화면은 묶고(keep), 쪽을 셀 때는 붙은 빈칸으로 세고(glue),
// 한글 파일에는 묶음 빈칸을 쓴다(hwpx). 세 곳이 같아야 줄이 같은 자리에서 바뀐다
const AMOUNT = /\d[\d,.]*[십백천만억조]+$/;
const bare = (s) => s.replace(/\*\*|<[^>]*>/g, '');
const joins = (a, b, room) => AMOUNT.test(a) && /^원/.test(b) && wide(`${a} ${b}`) <= room;
export const glue = (s, room = 28) => {
  const bits = String(s).split(/(\s+)/);
  let cur = bare(bits[0]);
  return bits.reduce((out, gap, i) => {
    if (i % 2 === 0) return out;
    const next = bare(bits[i + 1]);
    const one = gap === ' ' && joins(cur, next, room);
    cur = one ? `${cur} ${next}` : next;
    return out + (one ? '\u00a0' : gap) + bits[i + 1];
  }, bits[0]);
};
// 묶을 수 있는 자리마다 묶었는지. 한글 파일의 빈칸을 같은 차례로 바꾼다
export const glued = (s, room) => [...glue(s, room).matchAll(/\d[\d,.]*[십백천만억조]+([ \u00a0])(?=원)/g)].map((m) => m[1] !== ' ');

// 한글은 빈칸에서만 줄을 바꾸는데 브라우저는 "확대(안)|으로", "70%|로"처럼 기호 옆에서도 바꾼다. 사파리는 "3,|415만"처럼 숫자 가운데서도 바꾼다.
// 그럴 수 있는 어절인지 본다
const WORD = /[\p{L}\p{N}]/u;
const OPEN = /[([{“‘「『《〈【]/;
const CLOSE = /[.,)\]}”’!?:;%、。」』》〉】…]/;
const splits = (w) => {
  const c = [...w];
  return c.some((b, i) => b === ' ' || (i && !CLOSE.test(b) && !(WORD.test(b) && (WORD.test(c[i - 1]) || OPEN.test(c[i - 1]))) && !(OPEN.test(b) && OPEN.test(c[i - 1]))));
};
const far = (w) => [...w].some((c) => isFar(c.codePointAt(0)));
const box = (t) => [...t].map((c) => (isFar(c.codePointAt(0)) ? `<span class="r-x" style="width:${Math.round(emOf(c.codePointAt(0)) * 1000) / 1000}em">${c}</span>` : c)).join('');
const text = (t) => t.replace(/&(lt|gt|amp|quot);/g, (m, k) => ({lt: '<', gt: '>', amp: '&', quot: '"'})[k]);
const MARK = /^<span(?: class="(?:r-w|r-x)?"[^>]*)?>/; // 전에 묶은 것과, 편집기가 묶음을 풀고 남긴 빈 span

// 글자 칸 하나의 HTML → 그런 어절을 <span class="r-w">로 묶은 HTML. room(em)보다 긴 어절은 한글도 중간에서 끊으므로 두고 본다.
// 이미 묶은 것은 풀고 다시 묶는다. 굵게 같은 태그가 어절 중간에서 시작하거나 끝나면 어절의 경계에서 나눈다
export function keep(html, room = 28) {
  let open = []; // 지금 열려 있는 태그들. 전에 묶은 span은 {t: ''}
  let word = []; // 지금 어절의 조각: {s: 글} 또는 {s: 태그, on: 연 태그} 또는 {s: 닫는 태그, off: 닫힌 태그}
  let from = []; // 어절이 시작할 때 열려 있던 태그들
  const out = [];
  const alone = !/\s/.test(html.replace(/<[^>]*>/g, '')); // 어절이 하나뿐이고 칸에 들어가면 줄이 바뀔 일이 없다
  const live = () => open.filter((o) => o.t);
  const shut = (list) => list.map((o) => `</${/^<([a-z]+)/i.exec(o.t)[1]}>`).reverse().join('');
  const start = (list) => list.map((o) => o.t).join('');
  const said = () => text(word.filter((x) => !x.on && !x.off).map((x) => x.s).join(''));
  const end = () => {
    let now = live();
    const w = said();
    if (w && ((!alone && splits(w)) || far(w)) && wide(w) <= room) {
      // 어절 앞에서 열려 뒤까지 이어지는 태그와, 어절 끝에서 닫히는 앞선 태그는 묶음 밖에 둔다
      const tail = [];
      while (word[0].on && now.includes(word[0].on)) {
        from = [...from, word[0].on];
        out.push(word.shift().s);
      }
      while (word[word.length - 1].off && from.includes(word[word.length - 1].off)) {
        now = [...now, word[word.length - 1].off];
        tail.unshift(word.pop().s);
      }
      const body = word.map((x) => (x.on || x.off || !far(text(x.s)) ? x.s : box(x.s))).join('');
      const whole = from.length === now.length && from.every((o) => now.includes(o));
      out.push(whole ? `<span class="r-w">${body}</span>` : `${shut(from)}<span class="r-w">${start(from)}${body}${shut(now)}</span>${start(now)}`, ...tail);
    } else out.push(...word.map((x) => x.s));
    word = [];
    from = live();
  };
  const bits = String(html).split(/(<[^>]*>|\s+)/).filter(Boolean);
  const next = (i) => {
    const rest = bits.slice(i + 1);
    const stop = rest.findIndex((x) => /^\s|^<br/i.test(x));
    return text(rest.slice(0, stop < 0 ? undefined : stop).filter((x) => x[0] !== '<').join(''));
  };
  bits.forEach((t, i) => {
    if (t === ' ' && joins(said(), next(i), room)) word.push({s: t});
    else if (/^\s|^<br/i.test(t)) {
      end();
      out.push(t);
    } else if (t[0] !== '<') word.push({s: t});
    else if (t[1] === '/') {
      const off = open[open.length - 1];
      open = open.slice(0, -1);
      if (off?.t) word.push({s: t, off});
    } else {
      const on = {t: MARK.test(t) ? '' : t};
      open = [...open, on];
      if (on.t) word.push({s: t, on});
    }
  });
  end();
  // 나누면서 생긴 빈 태그를 지운다
  let s = out.join('');
  for (let was = ''; was !== s; ) {
    was = s;
    s = s.replace(/<(b|strong|em|i|u|s|sub|sup|a|span)(?: [^>]*)?><\/\1>/g, '');
  }
  return s;
}
