// 글꼴(1.8.0): 문서에 쓴 글자만 잘라 woff2로 담는다.
// - 원본은 키트에 든 DocKit Sans KR(Noto Sans KR에서 한글 11,172자와 문장부호를 뽑은 것). 설치 때 PC 글꼴 폴더에도 들어간다
// - 담긴 글꼴은 unicode-range로 자기 글자만 맡고, 그 밖의 글자(브라우저에서 새로 친 글자)는 PC에 설치된 같은 글꼴(local)이 맡는다
// - 자르기는 HarfBuzz(hb-subset, wasm)로 한다. 외부 연결 없음
import zlib from 'node:zlib';
import {FONT_TTF, HB_WASM} from './assets.gen.mjs';
import {fitWidths} from '../report/fit.mjs';

export const FAMILY = 'DocKitFull';
export const LOCAL = {400: ['DocKit Sans KR Regular', 'DocKitSansKR-Regular'], 700: ['DocKit Sans KR Bold', 'DocKitSansKR-Bold']};
export const STYLE_NAME = {400: 'Regular', 700: 'Bold'};
// 키트 글꼴이 가진 글자 범위(tools/make_fonts.py의 RANGES와 같다)
export const RANGES = [
  [0x20, 0x7e], [0xa0, 0x17f], [0x1100, 0x11ff], [0x2000, 0x206f], [0x2070, 0x209f], [0x20a0, 0x20cf], [0x2100, 0x218f], [0x2190, 0x21ff],
  [0x2200, 0x22ff], [0x2460, 0x24ff], [0x2500, 0x257f], [0x25a0, 0x26ff], [0x2700, 0x27bf], [0x3000, 0x303f], [0x3130, 0x318f],
  [0x3200, 0x33ff], [0xac00, 0xd7a3], [0xff00, 0xffef],
];
export const inKit = (cp) => RANGES.some(([a, b]) => cp >= a && cp <= b);
const ALWAYS = (() => {
  const s = new Set();
  for (let c = 0x20; c <= 0x7e; c++) s.add(c);
  return s;
})();

const unb64 = (s) => Buffer.from(s, 'base64');
const ttfCache = {};
export const ttfOf = (weight) => (ttfCache[weight] ||= zlib.brotliDecompressSync(unb64(FONT_TTF[weight])));

let hb;
function harfbuzz() {
  if (hb) return hb;
  const mod = new WebAssembly.Module(zlib.brotliDecompressSync(unb64(HB_WASM)));
  hb = new WebAssembly.Instance(mod, {}).exports;
  return hb;
}

const tag = (s) => s.split('').reduce((a, c) => (a << 8) | c.charCodeAt(0), 0) >>> 0;

// 글꼴(TTF 바이트)에서 codepoints만 남긴 TTF를 만든다
export function subsetTtf(ttf, codepoints) {
  const x = harfbuzz();
  const ptr = x.malloc(ttf.length);
  new Uint8Array(x.memory.buffer).set(ttf, ptr);
  const blob = x.hb_blob_create(ptr, ttf.length, 2 /* 쓰기 가능 */, 0, 0);
  const face = x.hb_face_create(blob, 0);
  x.hb_blob_destroy(blob);
  const input = x.hb_subset_input_create_or_fail();
  const uni = x.hb_subset_input_unicode_set(input);
  for (const cp of codepoints) x.hb_set_add(uni, cp);
  // 글꼴 사용 허가(OFL) 문구를 남긴다
  const names = x.hb_subset_input_set(input, 4 /* NAME_ID */);
  for (const id of [0, 1, 2, 3, 4, 5, 6, 13, 14]) x.hb_set_add(names, id);
  // 세로쓰기·축 정보는 쓰지 않는다
  const drop = x.hb_subset_input_set(input, 3 /* DROP_TABLE_TAG */);
  for (const t of ['vhea', 'vmtx', 'VORG', 'STAT', 'BASE']) x.hb_set_add(drop, tag(t));
  const sub = x.hb_subset_or_fail(face, input);
  x.hb_subset_input_destroy(input);
  if (!sub) {
    x.hb_face_destroy?.(face);
    x.free(ptr);
    throw new Error('글꼴을 자르지 못했습니다');
  }
  const out = x.hb_face_reference_blob(sub);
  const data = x.hb_blob_get_data(out, 0);
  const len = x.hb_blob_get_length(out);
  const bytes = Buffer.from(new Uint8Array(x.memory.buffer, data, len));
  x.hb_blob_destroy(out);
  x.hb_face_destroy?.(sub);
  x.hb_face_destroy?.(face);
  x.free(ptr);
  return bytes;
}

// TTF → WOFF2(표를 변형하지 않는 형태, brotli 압축). 브라우저가 모두 읽는다
const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
const base128 = (n) => {
  const out = [n & 0x7f];
  for (n = Math.floor(n / 128); n > 0; n = Math.floor(n / 128)) out.unshift((n & 0x7f) | 0x80);
  return out;
};
export function toWoff2(ttf) {
  const flavor = ttf.readUInt32BE(0);
  const n = ttf.readUInt16BE(4);
  let tables = [];
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    tables.push({tag: ttf.toString('latin1', o, o + 4), off: ttf.readUInt32BE(o + 8), len: ttf.readUInt32BE(o + 12)});
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  // loca는 glyf 바로 뒤에 둔다
  const loca = tables.find((t) => t.tag === 'loca');
  if (loca) {
    tables = tables.filter((t) => t !== loca);
    tables.splice(tables.findIndex((t) => t.tag === 'glyf') + 1, 0, loca);
  }
  const dir = [];
  for (const t of tables) {
    const k = KNOWN.indexOf(t.tag);
    // glyf·loca는 변형 3(변형 없음), 나머지는 변형 0(변형 없음)
    const version = t.tag === 'glyf' || t.tag === 'loca' ? 3 : 0;
    dir.push(((k < 0 ? 63 : k) | (version << 6)) & 0xff);
    if (k < 0) dir.push(...Buffer.from(t.tag, 'latin1'));
    dir.push(...base128(t.len));
  }
  const stream = Buffer.concat(tables.map((t) => ttf.subarray(t.off, t.off + t.len)));
  const comp = zlib.brotliCompressSync(stream, {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_FONT, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: stream.length}});
  const sfntSize = 12 + 16 * n + tables.reduce((a, t) => a + Math.ceil(t.len / 4) * 4, 0);
  const headerLen = 48 + dir.length;
  const total = Math.ceil((headerLen + comp.length) / 4) * 4;
  const out = Buffer.alloc(total);
  out.write('wOF2', 0, 'latin1');
  out.writeUInt32BE(flavor, 4);
  out.writeUInt32BE(total, 8);
  out.writeUInt16BE(n, 12);
  out.writeUInt16BE(0, 14);
  out.writeUInt32BE(sfntSize, 16);
  out.writeUInt32BE(comp.length, 20);
  out.writeUInt16BE(1, 24);
  out.writeUInt16BE(0, 26);
  Buffer.from(dir).copy(out, 48);
  comp.copy(out, headerLen);
  return out;
}

// 글자 집합 → unicode-range 글자(U+AC00-AC02,U+B620 …)
export function unicodeRange(cps) {
  const s = [...new Set(cps)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    const h = (c) => c.toString(16).toUpperCase();
    out.push(i === j ? `U+${h(s[i])}` : `U+${h(s[i])}-${h(s[j])}`);
    i = j;
  }
  return out.join(',');
}
export function parseRange(text) {
  const set = new Set();
  for (const part of String(text || '').split(',')) {
    const m = /U\+([0-9A-F]+)(?:-([0-9A-F]+))?/i.exec(part.trim());
    if (!m) continue;
    const a = parseInt(m[1], 16);
    const b = m[2] ? parseInt(m[2], 16) : a;
    for (let c = a; c <= b && c - a < 70000; c++) set.add(c);
  }
  return set;
}

// 글 → 키트 글꼴이 맡을 글자들
export function codepointsOf(text) {
  const set = new Set(ALWAYS);
  for (const ch of String(text || '')) {
    const cp = ch.codePointAt(0);
    if (inKit(cp)) set.add(cp);
  }
  return set;
}

const COMMENT = '/* html-doc-kit 글꼴: Noto Sans KR(DocKit Sans KR), SIL Open Font License 1.1 (scripts.sil.org/OFL). 문서에 쓴 글자만 담고, 그 밖의 글자는 PC에 설치된 같은 글꼴로 보입니다 */';
const localFace = (w) => `@font-face{font-family:${FAMILY};src:${LOCAL[w].map((n) => `local("${n}")`).join(',')};font-weight:${w};font-display:block}`;
const dataFace = (w, b64, range) => `@font-face{font-family:${FAMILY};src:url(data:font/woff2;base64,${b64}) format("woff2");font-weight:${w};font-display:block;unicode-range:${range}}`;

const cache = new Map();
// 의사결정 보고서에 늘 담는 기호. 화면에서 새로 쳐도 폭을 맞춘 글꼴로 보이게, 공문서에 자주 쓰는 것을 미리 넣는다
const SIGNS = '·ㆍ※□■○●◎◇◆△▲▽▼▷▶◁◀☆★→←↑↓↔⇒⇔「」『』《》〈〉【】〔〕‘’“”…‥–—～〜°′″℃㎜㎝㎞㎡㎢㎥㎏㎖ℓ㏊‰×÷±≤≥≠≒∼√∑∞§¶†½⅓⅔¼¾²³¹₩€£¥¢㈜㈔℡№ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅰⅱⅲⅳⅴ①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉠㉡㉢㉣㉤㉮㉯㉰㉱㉲✓✔☐☑µ';
// 글 → dk-font-style 내용. fit: 글자 폭을 한글 파일의 글꼴에 맞춘다(의사결정 보고서)
export function fontCss(text, fit = false) {
  const cps = [...codepointsOf(fit ? text + SIGNS : text)].sort((a, b) => a - b);
  const key = `${fit}${cps.join(',')}`;
  if (cache.has(key)) return cache.get(key);
  const range = unicodeRange(cps);
  const faces = [400, 700].map((w) => dataFace(w, toWoff2((fit ? fitWidths : (x) => x)(subsetTtf(ttfOf(w), cps))).toString('base64'), range));
  const css = COMMENT + localFace(400) + localFace(700) + faces.join('');
  cache.set(key, css);
  return css;
}

// dk-font-style 내용이 이 키트가 만든 모양인지(1.8.0부터는 문서마다 내용이 달라 해시로 볼 수 없다).
// 허용: 주석, local(DocKit Sans KR) 면, data: woff2 면(키트가 담은 것과 편집기가 받아 넣은 조각). 그 밖은 없어야 한다
const FACE_LOCAL = new RegExp(`^font-family:${FAMILY};src:local\\("[^"()\\\\]+"\\)(?:,local\\("[^"()\\\\]+"\\))*;font-weight:(?:400|700);font-display:block$`);
const FACE_DATA = new RegExp(`^font-family:${FAMILY};src:url\\(data:font/woff2;base64,[A-Za-z0-9+/=]+\\) format\\("woff2"\\);font-weight:(?:400|700);font-display:(?:block|swap);unicode-range:U\\+[0-9A-Fa-f]+(?:-[0-9A-Fa-f]+)?(?:,\\s*U\\+[0-9A-Fa-f]+(?:-[0-9A-Fa-f]+)?)*$`);
export function isKitFontCss(text) {
  const body = String(text).replace(/\/\*[\s\S]*?\*\//g, '').trim();
  if (!body) return false;
  const rest = body.replace(/@font-face\{([^{}]*)\}/g, (m, decl) => (FACE_LOCAL.test(decl) || FACE_DATA.test(decl) ? '' : m));
  return rest.trim() === '';
}

// dk-font-style에 담긴 글자(data 면의 unicode-range를 모은 것). 글꼴을 담지 않은 형태면 null
export function coveredOf(text) {
  const faces = String(text || '').match(/@font-face\{[^{}]*url\(data:[^{}]*\}/g);
  if (!faces) return null;
  // 1.7.x까지의 파일은 한글 전체를 unicode-range 없이 담았다: 모든 글자가 있다
  if (faces.some((f) => !/unicode-range:/.test(f))) return {has: () => true};
  const set = new Set();
  for (const f of faces) for (const c of parseRange((/unicode-range:([^;}]*)/.exec(f) || [])[1])) set.add(c);
  return set;
}
// 글 중에 담긴 글꼴에 없는 글자(키트 글꼴이 가진 글자만 센다)
export function missingOf(text, fontText) {
  const covered = coveredOf(fontText);
  if (!covered) return [];
  const miss = new Set();
  for (const ch of String(text || '')) {
    const cp = ch.codePointAt(0);
    if (inKit(cp) && !covered.has(cp)) miss.add(ch);
  }
  return [...miss];
}
