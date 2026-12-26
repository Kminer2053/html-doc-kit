// 쪽을 나누려면 글이 몇 줄이 되는지 알아야 한다. 키트 글꼴의 글자 폭 표를 읽어 브라우저 없이 잰다
import {ttfOf} from '../cli/font.mjs';
import {emOf, isFar} from './face.mjs';
import {glue} from './keep.mjs';

const fonts = {};
function load(weight) {
  if (fonts[weight]) return fonts[weight];
  const b = ttfOf(weight);
  const at = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) at[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(at.head + 18);
  const many = b.readUInt16BE(at.hhea + 34);
  const adv = (g) => b.readUInt16BE(at.hmtx + Math.min(g, many - 1) * 4) / em;
  let sub = null;
  for (let i = 0; i < b.readUInt16BE(at.cmap + 2); i++) {
    const o = at.cmap + b.readUInt32BE(at.cmap + 8 + i * 8);
    const f = b.readUInt16BE(o);
    if (f === 12) sub = {f, o};
    else if (f === 4 && !sub) sub = {f, o};
  }
  const glyph = (cp) => {
    const {f, o} = sub;
    if (f === 12) {
      let lo = 0;
      let hi = b.readUInt32BE(o + 12) - 1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        const g = o + 16 + m * 12;
        if (cp < b.readUInt32BE(g)) hi = m - 1;
        else if (cp > b.readUInt32BE(g + 4)) lo = m + 1;
        else return b.readUInt32BE(g + 8) + cp - b.readUInt32BE(g);
      }
      return 0;
    }
    const n = b.readUInt16BE(o + 6) / 2;
    for (let i = 0; i < n; i++) {
      if (cp > b.readUInt16BE(o + 14 + i * 2)) continue;
      const s = b.readUInt16BE(o + 16 + n * 2 + i * 2);
      if (cp < s) return 0;
      const d = b.readUInt16BE(o + 16 + n * 4 + i * 2);
      const ro = o + 16 + n * 6 + i * 2;
      const r = b.readUInt16BE(ro);
      if (!r) return (cp + d) & 0xffff;
      const g = b.readUInt16BE(ro + r + (cp - s) * 2);
      return g ? (g + d) & 0xffff : 0;
    }
    return 0;
  };
  const cache = new Map();
  fonts[weight] = (cp) => {
    if (!cache.has(cp)) {
      const g = glyph(cp);
      cache.set(cp, g || isFar(cp) ? emOf(cp) ?? (g ? adv(g) : 1) : cp > 0x2e7f ? 1 : 0.6);
    }
    return cache.get(cp);
  };
  fonts[weight].has = (cp) => glyph(cp) > 0;
  return fonts[weight];
}
// 글 가운데 화면과 한글 파일의 폭을 맞출 수 없는 글자(둘 중 한 글꼴에 없다)
export const strays = (text) => [...new Set(String(text))].filter((c) => {
  const cp = c.codePointAt(0);
  return cp > 0x20 && !(isFar(cp) ? emOf(cp) : load(400).has(cp) && emOf(cp) !== null);
});
export function width(text, px, weight = 400) {
  const f = load(weight >= 600 ? 700 : 400);
  let w = 0;
  for (const c of String(text)) w += f(c.codePointAt(0));
  return w * px;
}

// 어절 단위로 줄을 나눈 줄 수. 굵은 글(**)은 굵은 폭으로 잰다. 여유를 3% 둔다(slack).
// tail은 글 끝에 붙는 배지들이 차지하는 폭이다. 배지는 줄 끝에 들지 않으면 통째로 다음 줄로 간다
export function lineCount(text, px, max, {weight = 400, spacing = 0, slack = 0.03, tail = []} = {}) {
  const room = max * (1 - slack);
  const words = [];
  let bold = false;
  for (const part of glue(text, Math.min(28, max / px)).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').split(/(\*\*)/)) {
    if (part === '**') {
      bold = !bold;
      continue;
    }
    part.split(/([^\S\u00a0]+)/).forEach((w) => {
      if (!w) return;
      if (/\n/.test(w)) words.push({br: 1});
      else if (/^[^\S\u00a0]+$/.test(w)) words.push({sp: 1});
      else words.push({w: width(w, px, bold ? 700 : weight) + spacing * [...w].length});
    });
  }
  const sp = width(' ', px, weight) + spacing;
  let lines = 1;
  let x = 0;
  let gap = 0;
  let run = 0;
  const flush = () => {
    if (!run) return;
    if (x && x + gap + run > room) {
      lines++;
      x = 0;
      gap = 0;
    }
    x += gap + run;
    while (x > room) {
      lines++;
      x -= room;
    }
    gap = 0;
    run = 0;
  };
  for (const w of words) {
    if (w.br) {
      flush();
      lines++;
      x = 0;
      gap = 0;
    } else if (w.sp) {
      flush();
      gap = sp;
    } else run += w.w;
  }
  flush();
  for (const w of tail) {
    if (x + w > room) {
      lines++;
      x = 0;
    }
    x += w;
  }
  return lines;
}
