// 잘라 낸 키트 글꼴(TTF)의 글자 폭을 한글 파일의 글꼴에 맞춘다. 글자는 새 폭의 가운데에 놓고, 새 폭보다 넓은 글자는 옆으로 조금 좁힌다
import {emOf} from './face.mjs';

const tablesOf = (b) => {
  const out = new Map();
  for (let i = 0; i < b.readUInt16BE(4); i++) {
    const o = 12 + i * 16;
    out.set(b.toString('latin1', o, o + 4), b.subarray(b.readUInt32BE(o + 8), b.readUInt32BE(o + 8) + b.readUInt32BE(o + 12)));
  }
  return out;
};
const pack = (flavor, tables) => {
  const names = [...tables.keys()].sort();
  const n = names.length;
  const top = 2 ** Math.floor(Math.log2(n));
  const head = Buffer.alloc(12 + n * 16);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(n, 4);
  head.writeUInt16BE(top * 16, 6);
  head.writeUInt16BE(Math.log2(top), 8);
  head.writeUInt16BE((n - top) * 16, 10);
  const body = [];
  let at = head.length;
  names.forEach((k, i) => {
    const t = tables.get(k);
    const full = Buffer.concat([t, Buffer.alloc((4 - (t.length % 4)) % 4)]);
    let sum = 0;
    for (let j = 0; j < full.length; j += 4) sum = (sum + full.readUInt32BE(j)) >>> 0;
    head.write(k, 12 + i * 16, 'latin1');
    head.writeUInt32BE(sum, 16 + i * 16);
    head.writeUInt32BE(at, 20 + i * 16);
    head.writeUInt32BE(t.length, 24 + i * 16);
    body.push(full);
    at += full.length;
  });
  return Buffer.concat([head, ...body]);
};
// 글자 번호 → 글리프 번호
export function charMap(cmap) {
  const map = new Map();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const s = cmap.readUInt32BE(8 + i * 8);
    const f = cmap.readUInt16BE(s);
    if (f === 12) {
      for (let j = 0; j < cmap.readUInt32BE(s + 12); j++) {
        const g = s + 16 + j * 12;
        for (let c = cmap.readUInt32BE(g); c <= cmap.readUInt32BE(g + 4); c++) map.set(c, cmap.readUInt32BE(g + 8) + c - cmap.readUInt32BE(g));
      }
    } else if (f === 4) {
      const n = cmap.readUInt16BE(s + 6) / 2;
      for (let j = 0; j < n; j++) {
        const [end, start, delta] = [14, 16 + n * 2, 16 + n * 4].map((o) => cmap.readUInt16BE(s + o + j * 2));
        const ro = s + 16 + n * 6 + j * 2;
        const r = cmap.readUInt16BE(ro);
        for (let c = start; c <= end && c < 0xffff; c++) {
          const g = r ? cmap.readUInt16BE(ro + r + (c - start) * 2) : c;
          if (g) map.set(c, (g + delta) & 0xffff);
        }
      }
    }
  }
  return map;
}
// 글자 번호 → 글리프 번호를 cmap으로. 형식 4(기본 글자)와 12(모든 글자)를 함께 적는다
function cmapOf(map) {
  const runs = [];
  for (const [c, g] of [...map].sort((a, b) => a[0] - b[0])) {
    const r = runs[runs.length - 1];
    if (r && c === r[1] + 1 && g === r[2] + c - r[0] && c !== 0x10000) r[1] = c;
    else runs.push([c, c, g]);
  }
  const low = [...runs.filter((r) => r[1] < 0xffff), [0xffff, 0xffff, 0]];
  const n = low.length;
  const top = 2 ** Math.floor(Math.log2(n));
  const four = Buffer.alloc(16 + n * 8);
  [4, four.length, 0, n * 2, top * 2, Math.log2(top), (n - top) * 2].forEach((v, i) => four.writeUInt16BE(v, i * 2));
  low.forEach(([a, b, g], i) => {
    four.writeUInt16BE(b, 14 + i * 2);
    four.writeUInt16BE(a, 16 + (n + i) * 2);
    four.writeUInt16BE(a === 0xffff ? 1 : (g - a) & 0xffff, 16 + (n * 2 + i) * 2);
  });
  const all = Buffer.alloc(16 + runs.length * 12);
  all.writeUInt16BE(12, 0);
  all.writeUInt32BE(all.length, 4);
  all.writeUInt32BE(runs.length, 12);
  runs.forEach((r, i) => r.forEach((v, j) => all.writeUInt32BE(v, 16 + i * 12 + j * 4)));
  const head = Buffer.alloc(36);
  head.writeUInt16BE(4, 2);
  [[0, 3, 36], [0, 4, 36 + four.length], [3, 1, 36], [3, 10, 36 + four.length]].forEach(([p, e, o], i) => {
    head.writeUInt16BE(p, 4 + i * 8);
    head.writeUInt16BE(e, 6 + i * 8);
    head.writeUInt32BE(o, 8 + i * 8);
  });
  return Buffer.concat([head, four, all]);
}
// 단순 글리프의 가로 좌표를 k배로 좁히고 dx만큼 옮긴다. 좌표는 모두 두 바이트로 다시 적는다
function squeeze(g, k, dx) {
  const rings = g.readInt16BE(0);
  if (rings <= 0) return null;
  const points = g.readUInt16BE(10 + (rings - 1) * 2) + 1;
  let o = 10 + rings * 2;
  o += 2 + g.readUInt16BE(o);
  const start = o;
  const flags = [];
  while (flags.length < points) {
    const f = g[o++];
    flags.push(f);
    if (f & 8) for (let n = g[o++]; n; n--) flags.push(f);
  }
  const xs = [];
  let x = 0;
  for (const f of flags) {
    if (f & 2) x += f & 16 ? g[o++] : -g[o++];
    else if (!(f & 16)) {
      x += g.readInt16BE(o);
      o += 2;
    }
    xs.push(Math.round(x * k + dx));
  }
  const wide = Buffer.alloc(points * 2);
  xs.forEach((v, i) => wide.writeInt16BE(v - (i ? xs[i - 1] : 0), i * 2));
  const out = Buffer.concat([g.subarray(0, start), Buffer.from(flags.map((f) => f & ~(2 | 8 | 16))), wide, g.subarray(o)]);
  out.writeInt16BE(Math.min(...xs), 2);
  out.writeInt16BE(Math.max(...xs), 6);
  return out;
}

const EDGE = 0.02; // 좁힌 글자의 양옆에 남길 자리(em)
export function fitWidths(ttf) {
  const T = tablesOf(ttf);
  const em = T.get('head').readUInt16BE(18);
  const long = T.get('head').readInt16BE(50);
  const had = T.get('maxp').readUInt16BE(4);
  const many = T.get('hhea').readUInt16BE(34);
  const loca = (i) => (long ? T.get('loca').readUInt32BE(i * 4) : T.get('loca').readUInt16BE(i * 2) * 2);
  const old = T.get('hmtx');
  const metric = Array.from({length: had}, (_, i) => (i < many ? [old.readUInt16BE(i * 4), old.readInt16BE(i * 4 + 2)] : [old.readUInt16BE((many - 1) * 4), old.readInt16BE(many * 4 + (i - many) * 2)]));
  const glyphs = Array.from({length: had}, (_, i) => T.get('glyf').subarray(loca(i), loca(i + 1)));
  const chars = charMap(T.get('cmap'));
  // 원래 글꼴은 여러 글자가 한 글리프를 함께 쓴다(ㄱ과 반각 ㄱ, 빈칸과 넓은 빈칸 …). 맞출 폭이 서로 다르면 글리프를 나눈다
  const homes = new Map();
  const used = new Set();
  for (const [c, g] of [...chars]) {
    const to = emOf(c);
    const w = to === null ? metric[g][0] : Math.round(to * em);
    const key = `${g}/${w}`;
    if (!homes.has(key)) {
      homes.set(key, {g: used.has(g) ? glyphs.push(glyphs[g]) - 1 : g, w});
      if (used.has(g)) metric.push(metric[g]);
      used.add(g);
    }
    chars.set(c, homes.get(key).g);
  }
  const n = glyphs.length;
  for (const {g, w} of homes.values()) {
    if (metric[g][0] === w) continue;
    const box = glyphs[g];
    if (box.length) {
      const [a, b] = [box.readInt16BE(2), box.readInt16BE(6)];
      const room = w - 2 * EDGE * em;
      const k = b - a > room && room > 0 ? room / (b - a) : 1;
      const next = squeeze(box, k, (w - (b - a) * k) / 2 - a * k);
      if (next) glyphs[g] = next;
      metric[g] = [w, next ? next.readInt16BE(2) : metric[g][1] + Math.round((w - metric[g][0]) / 2)];
    } else metric[g] = [w, 0];
  }
  const padded = glyphs.map((g) => (g.length % 4 ? Buffer.concat([g, Buffer.alloc(4 - (g.length % 4))]) : g));
  const where = Buffer.alloc((n + 1) * 4);
  padded.reduce((at, g, i) => (where.writeUInt32BE(at + g.length, (i + 1) * 4), at + g.length), 0);
  const hmtx = Buffer.alloc(n * 4);
  metric.forEach(([w, l], i) => (hmtx.writeUInt16BE(w, i * 4), hmtx.writeInt16BE(l, i * 4 + 2)));
  const head = Buffer.from(T.get('head'));
  head.writeInt16BE(1, 50);
  const hhea = Buffer.from(T.get('hhea'));
  hhea.writeUInt16BE(n, 34);
  T.set('glyf', Buffer.concat(padded)).set('loca', where).set('hmtx', hmtx).set('head', head).set('hhea', hhea);
  const maxp = Buffer.from(T.get('maxp'));
  maxp.writeUInt16BE(n, 4);
  T.set('maxp', maxp).set('cmap', cmapOf(chars));
  // 글자 사이를 다시 좁히거나, 빈칸·마침표·괄호를 폭이 다른 글리프로 바꾸는 표는 뺀다. 옛한글은 자모를 모으는 데 GSUB가 있어야 하므로 그 기능만 남긴다
  if ([...chars.keys()].some((c) => c >= 0x1100 && c <= 0x11ff) && T.has('GSUB')) {
    const gsub = Buffer.from(T.get('GSUB'));
    const list = gsub.readUInt16BE(6);
    for (let i = 0; i < gsub.readUInt16BE(list); i++) if (!/^[lvt]jmo$/.test(gsub.toString('latin1', list + 2 + i * 6, list + 6 + i * 6))) gsub.write('0', list + 5 + i * 6, 'latin1');
    T.set('GSUB', gsub);
  } else T.delete('GSUB');
  for (const t of ['GPOS', 'kern', 'hdmx', 'LTSH', 'VDMX', 'vhea', 'vmtx', 'VORG']) T.delete(t);
  return pack(ttf.readUInt32BE(0), T);
}
