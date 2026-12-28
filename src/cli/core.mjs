// 본문 → 완성 문서. 뷰어·편집기는 여기서 넣으며 모델이 관여하지 않는다
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {marked} from 'marked';
import markedAlert from 'marked-alert';
import markedFootnote from 'marked-footnote';
import {addClass, attr, bodyOf, byId, classes, delAttr, find, findAll, findOuter, hasAttr, headOf, htmlOf, inner, isEl, isScriptAnimation, isScriptAttr, parse, readHtml, remove, serialize, setAttr, textOf, walk} from './html.mjs';
import {fixViewportUnits, scopeCss} from './css.mjs';
import {BASE_CSS, FONT_LITE_CSS, KIT_CSS, KIT_JS, VERSION} from './assets.gen.mjs';
import {fontCss} from './font.mjs';
import {isStill, still} from './still.mjs';
import {isReportSource, nearlyReport, readReport, REPORT_IDS, reportFromMarkdown, reportParts, reportText} from '../report/build.mjs';

export const SIZES = {
  slide: {w: 1920, h: 1080},
  a4: {w: 794, h: 1123},
  'a4-landscape': {w: 1123, h: 794},
  auto: {w: 794, h: 0},
  report: {w: 794, h: 0}, // 의사결정 보고서의 화면형 쪽(1.9.0)
};
const DROP = new Set(['script', 'iframe', 'object', 'embed', 'base', 'noscript', 'frame', 'frameset', 'applet']);
const MIME = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.bmp': 'image/bmp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg', '.mov': 'video/quicktime', '.vtt': 'text/vtt'};
// 음성·영상은 커서 문서가 무거워진다. 이보다 크면 담되 알린다
const BIG_MEDIA = 20 * 1024 * 1024;
// 굵게(**)를 닫은 바로 뒤에 한글·한자·가나가 붙으면(예: **12.7%**로) CommonMark 규칙상 굵게가 되지 않고 별표가 그대로 남는다.
// 한국어 본문에서 흔하므로, 닫는 ** 뒤가 그런 글자일 때만 굵게로 읽는다. 나머지는 marked 기본 규칙을 따른다
const CJK = '\\u1100-\\u11ff\\u3040-\\u30ff\\u3130-\\u318f\\u3400-\\u4dbf\\u4e00-\\u9fff\\uac00-\\ud7af';
// 안쪽에는 이스케이프(\\*)와 별표 하나짜리 기울임(*…*)을 허용하고, 끝 글자가 역슬래시이면(닫는 별표를 이스케이프함) 굵게로 보지 않는다
const STRONG_IN = '(?:\\\\.|\\*[^*\\n]+\\*|[^*\\\\\\n])';
const STRONG_END = '(?:\\\\.|\\*[^*\\n]+\\*|[^\\s*\\\\])';
const CJK_STRONG = new RegExp(`^\\*\\*(?=[^\\s*])(${STRONG_IN}*?${STRONG_END})\\*\\*(?=[${CJK}])`);
const CJK_STRONG_EM = new RegExp(`^\\*\\*\\*(?=[^\\s*])(${STRONG_IN}*?${STRONG_END})\\*\\*\\*(?=[${CJK}])`);
marked.use({
  extensions: [{
    name: 'cjkStrong',
    level: 'inline',
    start: (src) => {
      const i = src.indexOf('**');
      return i < 0 ? undefined : i;
    },
    tokenizer(src) {
      const t = CJK_STRONG_EM.exec(src);
      if (t) return {type: 'strong', raw: t[0], text: t[1], tokens: [{type: 'em', raw: `*${t[1]}*`, text: t[1], tokens: this.lexer.inlineTokens(t[1])}]};
      const m = CJK_STRONG.exec(src);
      if (m) return {type: 'strong', raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1])};
    },
  }],
});
// GitHub 문법의 알림 상자(> [!NOTE] 등)와 각주([^1]). 에이전트가 흔히 쓰는데 그대로 두면 글자로 남는다. 제목은 한국어로 바꾸고, 아이콘 대신 색 있는 제목만 둔다(변형을 바꾸면 기본 아이콘이 함께 빠진다)
marked.use(
  markedAlert({
    variants: [
      {type: 'note', title: '참고', icon: ''},
      {type: 'tip', title: '도움말', icon: ''},
      {type: 'important', title: '중요', icon: ''},
      {type: 'warning', title: '주의', icon: ''},
      {type: 'caution', title: '경고', icon: ''},
    ],
  }),
);
marked.use(markedFootnote({description: '각주', refMarkers: false}));
// 물결표 하나는 취소선으로 읽지 않는다. '오전(07~09시), 오후(17~19시)'처럼 범위가 두 번 나오면 그 사이가 통째로 그어진다. 취소선은 ~~글~~만 쓴다
marked.use({tokenizer: {del: (src) => (src.startsWith('~~') ? false : undefined)}});
// 날짜로 시작하는 줄('2026. 12. 26.', '3. 4.(화) 개강')은 번호 목록이 아니다. 마크다운 규칙대로 두면 목록으로 읽혀
// 둘째 줄의 2026이 2027로, 목록 뒤의 서명 날짜가 '3. 12. 26.'으로 바뀐다. 첫 점을 잠시 다른 글자로 바꿔 두었다가 되돌린다
const DOT = '\uE000';
const DATE_LINE = /^([ \t]*(?:>[ \t]*|[-*+][ \t]+|\d{1,3}[.)][ \t]+)*)((?:19|20)\d\d(?=\.(?:[ \t]|$))|(?:1[0-2]|0?[1-9])(?=\.[ \t]?(?:3[01]|[12]\d|0?[1-9])\.(?:[ \t(~]|$)))\./;
// 본문에 직접 쓴 HTML 안의 빈 줄. 마크다운에서 HTML은 빈 줄에서 끝나므로, 막대마다 빈 줄로 나눠 쓴 <svg>는 첫 막대만 남고 나머지가 문단으로 떨어지고,
// 들여 쓴 표의 행이나 카드는 코드 블록이 된다. SVG 안의 빈 줄은 빼고, 열린 HTML 안에서 빈 줄 뒤에 오는 들여 쓴 태그는 들여쓰기를 없앤다.
// 빈 줄로 띄워 쓴 마크다운(<td> 안의 **굵게** 등)은 그대로 읽힌다
const HTML_OPEN = /<(table|div|section|article|figure|ul|ol|dl|main|header|footer|aside|nav|details|form|fieldset)\b/gi;
const HTML_CLOSE = /<\/(table|div|section|article|figure|ul|ol|dl|main|header|footer|aside|nav|details|form|fieldset)\s*>/gi;
const countOf = (s, re) => (s.match(re) || []).length;
function joinHtml(lines, fenced) {
  let depth = 0;
  let svg = 0;
  let blank = false;
  const lastSvg = lines.findLastIndex((l) => /<\/svg\s*>/i.test(l));
  return lines.flatMap((line, i) => {
    if (fenced[i]) return ((blank = false), [line]);
    if (!line.trim()) return ((blank = true), svg ? [] : [line]);
    const tag = /^[ \t]*<[a-z/!]/i.test(line);
    const out = depth && blank && /^(?: {4}|\t| +\t)/.test(line) && tag ? line.trimStart() : line;
    blank = false;
    // 문장 속의 `<svg>` 같은 글은 세지 않는다. 태그로 시작하는 줄부터 센다
    if (svg || depth || tag) {
      depth = Math.max(0, depth + countOf(line, HTML_OPEN) - countOf(line, HTML_CLOSE));
      svg = Math.max(0, svg + (i < lastSvg || svg ? countOf(line, /<svg\b(?![^>]*\/>)/gi) : 0) - countOf(line, /<\/svg\s*>/gi));
    }
    return [out];
  });
}
const LIST_LINE = /^[ \t]*(?:>[ \t]*)*(?:[-*+]|\d{1,9}[.)])[ \t]+\S/;
export function markdown(md) {
  let fence = '';
  let above = false; // 바로 윗줄이 날짜 줄이거나 목록이면 줄을 나눠 둔다. 그냥 두면 한 줄로 붙는다
  const out = [];
  const fenced = [];
  for (const line of md.split('\n')) {
    const f = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})/.exec(line)?.[1];
    fenced.push(!!(fence || f));
    if (f && (!fence || f.startsWith(fence))) fence = fence ? '' : f;
    const date = !fence && !f && DATE_LINE.test(line);
    if (date && above && !/^[ \t]*(?:>[ \t]*)*(?:[-*+]|\d{1,3}[.)])[ \t]/.test(line.replace(DATE_LINE, `$1$2${DOT}`))) out[out.length - 1] += '  ';
    out.push(date ? line.replace(DATE_LINE, `$1$2${DOT}`) : line);
    above = date || (!fence && !f && LIST_LINE.test(line));
  }
  return marked.parse(joinHtml(out, fenced).join('\n')).replaceAll(DOT, '.');
}
// SVG 안의 <style>(차트 글자 모양 등)은 문서 전체 모양이 아니다. 문서 스타일로 옮기지 않고 그 자리에서 범위만 씌운다.
// 그래야 이것만 있는 문서가 기본 모양을 쓰고, 본문을 꺼내 고쳐 되돌려도 어느 스타일이 SVG 몫인지 잃지 않는다
const inSvg = (n) => {
  for (let p = n.parentNode; p; p = p.parentNode) {
    if (p.tagName === 'foreignObject') return false;
    if (p.tagName === 'svg') return true;
  }
  return false;
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 주소 글자에서 실제 파일을 찾는다. 경로가 이상하거나 폴더이면 null이다
function localFile(ref, baseDir) {
  const clean = ref.trim().split(/[?#]/)[0];
  if (!clean || !baseDir) return null;
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {} // 파일 이름의 %는 그대로 쓴다
  // .doc-kit/ 안의 본문 파일에서 쓴 경로는 문서 폴더 기준으로도 찾는다
  const dirs = path.basename(path.resolve(baseDir)) === '.doc-kit' ? [baseDir, path.dirname(path.resolve(baseDir))] : [baseDir];
  for (const dir of dirs) {
    for (const name of [decoded, clean]) {
      const file = path.resolve(dir, name);
      try {
        if (fs.statSync(file).isFile()) return file;
      } catch {}
    }
  }
  return null;
}
// 로컬 그림·글꼴을 data URI로 바꾼다. 못 하면 경고하고 원래 값을 둔다. 파일 하나 때문에 문서 전체가 실패하지 않게 한다
// 알림에 쓸 이름. 주소로 바뀐 한글(%EA…)을 사람이 읽게 되돌린다
export const nameOf = (ref) => {
  try {
    return decodeURIComponent(ref);
  } catch {
    return ref;
  }
};
function inlineRef(ref, baseDir, warn, kind = '그림') {
  if (!ref || /^\s*(data:|#|about:|blob:)/i.test(ref)) return ref;
  if (/^\s*(https?:)?\/\//i.test(ref)) {
    warn(`인터넷 ${kind}은 파일 안에 넣지 못했습니다: ${ref} (문서를 열 때마다 이 주소에 연결됩니다. 내려받아 파일로 넣으면 연결하지 않습니다)`);
    return ref;
  }
  if (!baseDir) return ref;
  const file = localFile(ref, baseDir);
  if (!file) {
    warn(`${kind}을 찾지 못했습니다: ${nameOf(ref)}`);
    return ref;
  }
  try {
    const mime = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const data = fs.readFileSync(file);
    if (data.length > BIG_MEDIA) warn(`${kind} 파일이 ${Math.round(data.length / 1048576)}MB라 문서가 그만큼 무거워집니다: ${ref}`);
    return `data:${mime};base64,${data.toString('base64')}`;
  } catch (e) {
    warn(`${kind}을 읽지 못했습니다: ${ref} (${e.message})`);
    return ref;
  }
}
// CSS의 url(...)을 파일 안으로 넣는다. @import는 어차피 빠지므로 읽지 않는다
export function inlineCssUrls(css, baseDir, warn) {
  if (!/url\(/i.test(css)) return css;
  return css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(@import\s+)?url\(\s*(?:"([^"]*)"|'([^']*)'|([^'")\s]+))\s*\)/gi, (all, imp, a, b, c) => {
    if (imp) return all;
    const ref = a ?? b ?? c;
    const to = inlineRef(ref, baseDir, warn);
    return to === ref ? all : `url("${to}")`;
  });
}

const MEDIA = {audio: '음성', video: '영상', source: true, track: '자막'};
// 위험 요소를 빼고, 스타일을 모으고, 로컬 그림·음성·영상을 파일 안에 넣는다
export function sanitize(root, baseDir, warn) {
  const css = [];
  let scripts = 0;
  const dropped = new Map(); // 스크립트 밖에 지운 요소와 개수. 말없이 지우지 않고 알린다
  walk(root, (n) => {
    if (!isEl(n)) return true;
    if (n.tagName === 'plaintext') {
      // plaintext는 닫히지 않아 뒤에 붙는 키트 전체를 글자로 만든다
      n.tagName = 'pre';
      n.nodeName = 'pre';
    }
    const tag = n.tagName;
    if (isScriptAnimation(n)) {
      remove(n);
      return false;
    }
    if (DROP.has(tag)) {
      if (tag === 'script' && !(attr(n, 'id') || '').startsWith('dk-')) scripts++;
      if (tag !== 'script') dropped.set(tag, (dropped.get(tag) || 0) + 1);
      remove(n);
      return false;
    }
    if (tag === 'meta' && (attr(n, 'http-equiv') || '').toLowerCase() === 'refresh') {
      remove(n);
      return false;
    }
    if (tag === 'style') {
      const text = inlineCssUrls(n.childNodes.map((c) => c.value || '').join(''), baseDir, warn);
      if (inSvg(n)) {
        const scoped = scopeCss(text).replace(/<\//g, '<\\/');
        n.childNodes = scoped ? [{nodeName: '#text', value: scoped, parentNode: n}] : [];
        return false;
      }
      css.push(text);
      remove(n);
      return false;
    }
    if (tag === 'link') {
      const href = attr(n, 'href') || '';
      if ((attr(n, 'rel') || '').toLowerCase().includes('stylesheet')) {
        const file = !/^\s*(https?:)?\/\//i.test(href) ? localFile(href, baseDir) : null;
        let text = null;
        try {
          if (file) text = readHtml(file, {sniff: false});
        } catch (e) {
          warn(`스타일 파일을 읽지 못했습니다: ${href} (${e.message})`);
        }
        if (text !== null) css.push(inlineCssUrls(text, path.dirname(file), warn));
        else warn(`외부 스타일을 뺐습니다: ${href}`);
      }
      remove(n);
      return false;
    }
    n.attrs = (n.attrs || []).filter((a) => {
      const k = a.name.toLowerCase();
      if (k.startsWith('on')) return false;
      if (isScriptAttr(k, a.value)) return false;
      // 이름 붙은 img·form은 document.body, document.createElement 같은 값을 가려 키트를 망가뜨린다
      if (k === 'name' && (tag === 'img' || tag === 'form')) return false;
      // 그림 번호는 키트가 새로 매긴다. 남기면 끼워 넣은 그림과 번호가 겹쳐 임시 저장에서 옛 그림으로 바뀐다
      return !['contenteditable', 'data-dk-host', 'data-dk-deco', 'data-dk-img', 'spellcheck'].includes(k);
    });
    const inlineStyle = attr(n, 'style');
    if (inlineStyle) setAttr(n, 'style', fixViewportUnits(inlineCssUrls(inlineStyle, baseDir, warn)));
    if (tag === 'image') {
      for (const a of n.attrs) if (a.name === 'href' || a.name === 'xlink:href') a.value = inlineRef(a.value, baseDir, warn);
    }
    const id = attr(n, 'id');
    if (id && id.startsWith('dk-')) setAttr(n, 'id', 'x-' + id);
    if (hasAttr(n, 'class')) {
      const cs = classes(n).filter((c) => !['dk-over', 'dk-bad', 'dk-active'].includes(c));
      if (cs.length) setAttr(n, 'class', cs.join(' '));
      else delAttr(n, 'class');
    }
    if (tag === 'img') {
      const src = attr(n, 'src') || '';
      delAttr(n, 'srcset');
      if (src) setAttr(n, 'src', inlineRef(src, baseDir, warn));
      else warn('src가 없는 그림이 있습니다');
    }
    // 음성·영상도 그림처럼 문서 안에 담는다. 담지 않으면 파일만 옮겼을 때 소리와 화면이 사라진다
    if (MEDIA[tag]) {
      const up = n.parentNode?.tagName, kind = tag === 'source' ? MEDIA[up] : MEDIA[tag];
      if (kind && hasAttr(n, 'src')) setAttr(n, 'src', inlineRef(attr(n, 'src'), baseDir, warn, kind));
      if (tag === 'video' && hasAttr(n, 'poster')) setAttr(n, 'poster', inlineRef(attr(n, 'poster'), baseDir, warn));
    }
    return true;
  });
  if (scripts) warn(`스크립트 ${scripts}개를 뺐습니다. 차트는 SVG나 표로 넣어 주세요`);
  if (dropped.size) warn(`지운 요소: ${[...dropped].map(([t, k]) => `${t} ${k}개`).join(', ')}(뷰어 안에서 외부 내용을 띄우지 않습니다)`);
  return css.join('\n');
}

function metaOf(head, name) {
  const m = head && find(head, (c) => c.tagName === 'meta' && attr(c, 'name') === name);
  return m ? attr(m, 'content') : undefined;
}

// 페이지 후보: data-page → .slide/.page → 맨 위 section 2개 이상 → 전체 한 쪽
function pickPages(body) {
  let found = findOuter(body, (c) => hasAttr(c, 'data-page'));
  if (found.length) return {nodes: found, how: 'mark'};
  found = findOuter(body, (c) => ['slide', 'page'].some((x) => classes(c).includes(x)));
  if (found.length) return {nodes: found, how: classes(found[0]).includes('slide') ? 'slide' : 'page'};
  const top = find(body, (c) => c.tagName === 'main') || body;
  found = top.childNodes.filter((c) => c.tagName === 'section' || c.tagName === 'article');
  if (found.length < 2) return {nodes: [], how: 'whole'};
  // 구획 밖에 글자·표·그림(머리말, 안내문 등)이 있으면 한 줄로 이어 읽는 보고서다.
  // 쪽으로 떼면 머리말이 맨 끝 쪽으로 밀리고 바깥 틀(main)의 여백·바탕을 잃으므로 통째로 한 쪽에 둔다
  const own = new Set(found);
  let outside = false;
  walk(body, (c) => {
    if (outside || own.has(c) || ['nav', 'button', 'select', 'style', 'script', 'template'].includes(c.tagName)) return false;
    if ((c.nodeName === '#text' && c.value.trim()) || ['img', 'svg', 'table', 'video', 'canvas'].includes(c.tagName)) outside = true;
    return true;
  });
  if (outside) return {nodes: [], how: 'whole'};
  // 구획만 있으면 한 구획이 한 쪽이다. main 같은 바깥 틀은 쪽마다 그대로 둘러 원래 여백·바탕을 지킨다
  const frame = [];
  for (let n = top; n && n !== body; n = n.parentNode) frame.unshift(n);
  return {nodes: found, how: 'section', frame};
}
const openTag = (n) => `<${n.tagName}${(n.attrs || []).map((a) => ` ${a.name}="${esc(a.value)}"`).join('')}>`;

function notesOf(node) {
  let notes = attr(node, 'data-notes') || '';
  const aside = find(node, (c) => hasAttr(c, 'data-notes-block') || (c.tagName === 'aside' && (classes(c).includes('notes') || hasAttr(c, 'data-notes'))));
  if (aside) {
    notes = notes || textOf(aside).trim();
    remove(aside);
  }
  return notes;
}

function markTitle(fragmentRoot) {
  if (find(fragmentRoot, (c) => hasAttr(c, 'data-dk-title'))) return;
  const h = find(fragmentRoot, (c) => ['h1', 'h2'].includes(c.tagName));
  if (h) setAttr(h, 'data-dk-title', '');
}
const titleText = (root) => findAll(root, (c) => hasAttr(c, 'data-dk-title')).map((t) => textOf(t).replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');
// 쪽 본문의 제목 글자(h1·h2)
const headingOf = (html) => {
  const b = bodyOf(parse(`<body>${html}</body>`));
  markTitle(b);
  return titleText(b);
};
export const pageTitleOf = (p) => p.title || headingOf(p.html);

// 스타일에 적힌 장표 크기. .slide{width:1280px;height:720px}를 1920×1080 쪽에 놓으면 왼쪽 위 일부만 채운다.
// 맨 바깥 규칙만 본다(@media 안의 인쇄용 크기 등은 쓰지 않는다). 높이를 모르면 정하지 않는다
// 크기는 변수(--page-w)·계산식(calc)·인쇄 단위(mm)로도 적는다. rem은 뷰어의 기본 글자 크기(16px)로 읽는다
const UNIT = {px: 1, '': 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72, pc: 16, rem: 16};
function withVars(v, vars, deep = 0) {
  const at = v.search(/var\(/i);
  if (at < 0 || deep > 12) return v;
  let end = at + 4;
  for (let d = 1; end < v.length && d; end++) d += v[end] === '(' ? 1 : v[end] === ')' ? -1 : 0;
  const [, name, spare = ''] = /^\s*(--[^\s,]+)\s*(?:,([\s\S]*))?$/.exec(v.slice(at + 4, end - 1)) || [];
  return withVars(v.slice(0, at) + (vars[name] ?? spare) + v.slice(end), vars, deep + 1);
}
// 숫자와 + - * / 괄호만 있는 식을 계산한다. 창 크기나 %처럼 여기서 알 수 없는 값이 있으면 0이다
function amount(v) {
  const known = v.replace(/!important/i, '').replace(/calc(?=\()/gi, '').replace(/(\d+(?:\.\d+)?|\.\d+)([a-z%]*)/gi, (all, n, u) => (u.toLowerCase() in UNIT ? `${Number(n) * UNIT[u.toLowerCase()]}` : '?'));
  const t = known.match(/\d+(?:\.\d+)?(?:e-?\d+)?|\S/gi) || [];
  let i = 0;
  const one = () => {
    if (t[i] === '(') {
      i++;
      const x = sum();
      return t[i++] === ')' ? x : NaN;
    }
    if (t[i] === '-') return i++, -one();
    return Number(t[i++] ?? NaN);
  };
  const times = () => {
    let x = one();
    while (t[i] === '*' || t[i] === '/') x = t[i++] === '*' ? x * one() : x / one();
    return x;
  };
  const sum = () => {
    let x = times();
    while (t[i] === '+' || t[i] === '-') x = t[i++] === '+' ? x + times() : x - times();
    return x;
  };
  const x = sum();
  return i === t.length && Number.isFinite(x) && x > 0 ? x : 0;
}
const customProps = (decl) => Object.fromEntries([...decl.matchAll(/(?:^|[;\s])(--[\w\u0080-\uffff-]+)\s*:\s*([^;]*)/g)].map((m) => [m[1], m[2].trim()]));
function boxOf(decl, vars = {}) {
  const all = {...vars, ...customProps(decl)};
  const pxOf = (name) => amount(withVars(new RegExp(`(?:^|[;\\s])${name}\\s*:\\s*([^;]+)`, 'i').exec(decl)?.[1] || '', all));
  const w = pxOf('width');
  const h = pxOf('height') || pxOf('min-height') || w / pxOf('aspect-ratio') || 0;
  // 최소 높이만 적은 쪽은 내용만큼 길어진다
  return w >= 400 && h >= 300 && w / h < 3 && h / w < 2 ? {w: Math.round(w), h: Math.round(h), ...(pxOf('height') ? {} : {grows: true})} : null;
}
const classRule = (name) => new RegExp(`(?:^|[\\s>+~])[a-z]*\\.${name}$`, 'i');
// slide·page라는 이름이 없는 쪽(<section data-page>, 맨 위 <section>)의 규칙: 태그, [data-page], 모든 쪽이 함께 쓰는 클래스
function pageRule(nodes) {
  const tag = nodes.every((n) => n.tagName === nodes[0].tagName) && ['section', 'article'].includes(nodes[0].tagName) ? `${nodes[0].tagName}|` : '';
  const shared = classes(nodes[0]).filter((c) => /^[\w-]+$/.test(c) && nodes.every((n) => classes(n).includes(c)));
  return new RegExp(`(?:^|[\\s>+~])(?:${tag}[a-z]*\\[data-page\\]${shared.length ? `|[a-z]*\\.(?:${shared.join('|')})` : ''})$`, 'i');
}
// 맨 바깥 규칙을 하나씩 넘긴다(@media 등의 안은 보지 않는다)
function topRules(css, each) {
  const s = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let i = 0, from = 0, depth = 0, open = 0; i < s.length; i++) {
    if (s[i] === '{' && !depth++) open = i;
    else if (s[i] === '}' && depth && !--depth) {
      const sel = s.slice(from, open).trim();
      if (!sel.startsWith('@')) each(sel.split(',').map((x) => x.trim()), s.slice(open + 1, i));
      from = i + 1;
    } else if (s[i] === ';' && !depth) from = i + 1;
  }
}
function rootVars(css) {
  const vars = {};
  topRules(css, (sels, decl) => sels.some((x) => /^(?::root|html|body|\*)$/i.test(x)) && Object.assign(vars, customProps(decl)));
  return vars;
}
function boxInCss(css, own, vars) {
  let box = null;
  topRules(css, (sels, decl) => sels.some((x) => own.test(x)) && (box = boxOf(decl, vars) || box));
  return box;
}
// 쪽 요소를 스스로 flex나 grid로 놓는 문서인지. 이름으로 찾은 쪽은 그 클래스가 든 모든 규칙(.slide.active 등)을 본다
function laysOut(css, nodes, own) {
  const set = /(?:^|[;\s])display\s*:\s*(?:inline-)?(?:flex|grid|table|flow-root)/i;
  const names = [...new Set(nodes.flatMap(classes))].filter((c) => /^[\w-]+$/.test(c) && c !== 'active' && c !== 'dk-source-page');
  const last = names.length ? new RegExp(`(?:^|[\\s>+~])[^\\s>+~]*\\.(?:${names.join('|')})(?![\\w-])[^\\s>+~]*$`, 'i') : null;
  let hit = nodes.some((n) => set.test(attr(n, 'style') || ''));
  topRules(css, (sels, decl) => (hit ||= set.test(decl) && sels.some((x) => own.test(x) || last?.test(x))));
  return hit;
}

// HTML 입력을 쪽 목록으로 바꾼다
export function pagesFromHtml(source, baseDir, opts, warn) {
  const tree = parse(source);
  const head = headOf(tree);
  const body = bodyOf(tree);
  let css = sanitize(tree, baseDir, warn);
  const type = opts.type || metaOf(head, 'doc-type');
  const titleTag = head && find(head, (c) => c.tagName === 'title');
  let docTitle = opts.title || (titleTag ? textOf(titleTag).trim() : '');
  const {nodes, how, frame = []} = pickPages(body);
  const framed = (html) => frame.map(openTag).join('') + html + frame.map((n) => `</${n.tagName}>`).reverse().join('');
  const out = [];
  const kind = type || (how === 'slide' ? 'slide' : 'auto');
  const drawn = {};
  const vars = rootVars(css);
  let boxed = 0;
  // 최소 높이만 적은 세로 쪽은 폭만 정하고 내용만큼 길어지게 둔다
  const sheet = (x, fixed) => (x.grows && !fixed && x.h > x.w ? {w: x.w} : {w: x.w, h: x.h});
  // 종류를 적지 않고 이름도 없는 쪽은 스타일에 적힌 크기로 알아본다. 가로로 긴 쪽이면 장표다.
  // auto로 보면 1280px 장표가 A4 폭에 갇혀 양옆이 잘리고, 끝내 문서 스타일을 버리게 된다
  const plainBox = !type && (how === 'mark' || how === 'section') && !nodes.some((n) => hasAttr(n, 'data-dk-src') || ['slide', 'page'].some((x) => classes(n).includes(x))) ? boxInCss(css, pageRule(nodes), vars) : null;
  if (how === 'whole') {
    if (!textOf(body).trim() && !find(body, (c) => ['img', 'svg', 'table'].includes(c.tagName))) warn('본문이 비어 있습니다');
    out.push({html: inner(body), kind, notes: '', key: '', fromSource: false});
  } else {
    for (const n of nodes) {
      const notes = notesOf(n);
      const key = attr(n, 'data-key') || '';
      const seconds = Number(attr(n, 'data-seconds')) || undefined;
      const title = attr(n, 'data-title');
      const w = Number(attr(n, 'data-w')) || undefined;
      const h = Number(attr(n, 'data-h')) || undefined;
      const own = attr(n, 'data-type');
      const name = ['slide', 'page'].find((x) => classes(n).includes(x));
      const box = !w && name && (own || kind) === (name === 'slide' ? 'slide' : 'auto') ? boxOf(attr(n, 'style') || '', vars) || (drawn[name] ??= boxInCss(css, classRule(name), vars) || 0) : 0;
      const std = SIZES[name === 'slide' ? 'slide' : 'auto'];
      const size = box && !(box.w === std.w && (!std.h || box.h === std.h)) ? sheet(box) : {w, h};
      const wrapper = hasAttr(n, 'data-dk-src');
      const seen = !type && !own && !w && !name && !wrapper ? boxOf(attr(n, 'style') || '', vars) || plainBox : null;
      const wide = !!seen && seen.w / seen.h >= 1.2;
      if (seen || box) boxed++;
      if (!wrapper) addClass(n, 'dk-source-page', 'active');
      remove(n);
      out.push({html: wrapper ? inner(n) : framed(serialize({nodeName: '#document-fragment', childNodes: [n]})), kind: own || (wide ? 'slide' : kind), notes, key, seconds, title, ...(seen ? ((wide ? seen.w === SIZES.slide.w && seen.h === SIZES.slide.h : seen.grows && seen.w === SIZES.auto.w) ? {} : sheet(seen, wide)) : size), fromSource: !wrapper});
    }
    // 크기가 적힌 쪽에서 body의 여백과 쪽 자신의 바깥 여백은 쪽을 세로로 늘어놓을 때 띄우는 간격이다.
    // 두면 쪽이 그만큼 눌리거나 밀려 바닥글과 오른쪽 끝이 잘리고, A4는 인쇄할 때 빈 쪽이 하나씩 더 나온다.
    // flow-root는 첫 제목의 위 여백이 쪽 밖으로 새는 것을 막는다(kit.css의 같은 규칙은 display를 적지 않은 문서에만 닿는다).
    // 크기를 모르는 장표도 쪽 높이가 정해져 있어 바깥 여백만큼 밀려난다.
    // box-sizing을 빠뜨리고 width:210mm;padding:20mm로 적은 쪽은 250mm가 되어 오른쪽이 잘린다. 적은 크기는 여백을 포함한 용지 크기로 본다
    const sized = boxed && boxed === nodes.length;
    if (css && (sized || (kind === 'slide' && out.every((p) => p.fromSource)))) css += `\nbody{margin:0${sized ? ';padding:0;gap:0' : ''}}.dk-source-page{margin:0!important${sized ? ';box-sizing:border-box' : ''}${laysOut(css, nodes, pageRule(nodes)) ? '' : ';display:flow-root!important'}}`;
    // 쪽 밖에 남은 글자는 버리지 않고 마지막 쪽으로 둔다
    findAll(body, (c) => ['nav', 'button', 'select'].includes(c.tagName)).forEach(remove);
    if (textOf(body).trim()) {
      warn('쪽 밖에 있던 내용을 마지막 쪽에 모았습니다');
      out.push({html: inner(body), kind: 'auto', notes: '', key: '', fromSource: false});
    }
  }
  // extract가 마크다운 출신 문서에 남기는 표식. 덧붙인 스타일이 있어도 기본 모양을 지킨다
  return {pages: out, css, docTitle, ...(metaOf(head, 'doc-style') === 'plain' ? {plain: true} : {}), ...fontChoice(opts.font || metaOf(head, 'doc-font')), ...editChoice(opts.edit || metaOf(head, 'doc-edit'), warn)};
}

// 마크다운: 앞머리(--- title/type ---), 쪽 구분(--- 줄), 쪽 끝의 "Notes:" 이후는 메모
export function pagesFromMarkdown(source, baseDir, opts, warn) {
  let text = source.replace(/\r\n?/g, '\n');
  const meta = {};
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (fm && /^(?:\w[\w-]*|편집):/m.test(fm[1])) {
    fm[1].split('\n').forEach((l) => {
      const m = /^([\w가-힣][\w가-힣-]*):\s*(.*)$/.exec(l);
      if (m) meta[m[1]] = m[2].trim();
    });
    text = text.slice(fm[0].length);
  }
  // --- 는 수평선으로도 흔히 쓴다. 장표는 type: slide나 --type slide로만 정한다.
  // 쪽이 정해진 형태(slide, a4)에서만 --- 를 쪽 구분으로 읽는다. auto 문서에서는 가로줄이고, 쪽을 나누려면 <!-- page -->를 쓴다
  const kind = opts.type || meta.type || 'auto';
  const splitter = kind === 'auto' ? /^\s*<!--\s*page\s*-->\s*$/m : /^\s*(?:---|<!--\s*page\s*-->)\s*$/m;
  const chunks = text.split(splitter).map((c) => c.trim()).filter(Boolean);
  const parts = [];
  const trees = [];
  let cssAll = '';
  for (const chunk of chunks.length ? chunks : ['']) {
    const nm = /^(?:Notes|메모):\s*$/m.exec(chunk);
    const bodyMd = nm ? chunk.slice(0, nm.index) : chunk;
    const notes = nm ? chunk.slice(nm.index + nm[0].length).trim() : '';
    const tree = parse(`<body>${markdown(bodyMd)}</body>`);
    cssAll += sanitize(tree, baseDir, warn);
    trees.push(tree);
    parts.push({kind, notes, key: '', fromSource: false});
  }
  joinPages(trees);
  trees.forEach((t, i) => (parts[i].html = inner(bodyOf(t))));
  // 마크다운은 기본 모양을 바탕으로 쓴다. 본문에 넣은 <style>은 그 위에 덧붙이는 조정으로 본다
  // 글꼴: 쪽 길이가 자유로운 auto 문서는 싣지 않는다(PC 글꼴로 줄이 바뀌어도 넘치지 않는다). 쪽이 정해진 장표·A4는 한글 전체를 싣는다
  return {pages: parts, css: cssAll, docTitle: opts.title || meta.title || '', plain: true, ...fontChoice(opts.font || meta.font || (kind === 'auto' ? 'system' : 'full')), ...editChoice(opts.edit || meta.edit || meta['편집'], warn)};
}

// 쪽마다 따로 렌더한 마크다운을 한 문서로 잇는다.
// 각주: 번호를 앞 쪽에서 이어 매기고, 다른 쪽과 겹치는 id(footnote-1, footnote-label 등)는 뒤에 -2, -3을 붙인다.
// 제목: id가 없는 h1~h6에 제목 글자로 만든 id를 붙인다(GitHub 방식). [가는 말](#제목-글자)로 이어진다
const FN_KEEP = (n) => isEl(n) && (hasAttr(n, 'data-footnote-ref') || hasAttr(n, 'data-footnote-backref'));
export function slugOf(text) {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
}
function joinPages(trees) {
  const taken = new Set();
  const notesOf = (t) => findAll(t, (c) => c.tagName === 'section' && hasAttr(c, 'data-footnotes'));
  const fnEls = (t) => {
    const out = findAll(t, (c) => c.tagName === 'a' && hasAttr(c, 'data-footnote-ref'));
    notesOf(t).forEach((s) => out.push(...findAll(s, (c) => !!attr(c, 'id'))));
    return out;
  };
  // 사람이 직접 쓴 id를 먼저 잡아 둔다. 자동으로 붙이는 id는 이것을 피한다
  trees.forEach((t) => {
    const made = new Set(fnEls(t));
    findAll(t, (c) => !!attr(c, 'id') && !made.has(c)).forEach((c) => taken.add(attr(c, 'id')));
  });
  const uniq = (base) => {
    let id = base || '제목';
    for (let k = 2; taken.has(id); k++) id = `${base || '제목'}-${k}`;
    taken.add(id);
    return id;
  };
  let offset = 0;
  trees.forEach((t) => {
    const rename = new Map();
    fnEls(t).forEach((c) => {
      const id = attr(c, 'id');
      const next = uniq(id);
      if (next !== id) rename.set(id, next);
      setAttr(c, 'id', next);
    });
    findAll(t, FN_KEEP).forEach((a) => {
      const href = attr(a, 'href') || '';
      if (rename.has(href.slice(1))) setAttr(a, 'href', '#' + rename.get(href.slice(1)));
      const by = attr(a, 'aria-describedby');
      if (by && rename.has(by)) setAttr(a, 'aria-describedby', rename.get(by));
      if (hasAttr(a, 'data-footnote-backref')) setAttr(a, 'aria-label', '본문으로 돌아가기');
      // 쪽 안 번호(1, 2…)에 앞 쪽까지의 각주 수를 더한다
      if (hasAttr(a, 'data-footnote-ref') && offset) {
        const tx = (a.childNodes || []).find((c) => c.nodeName === '#text' && /^\d+$/.test(c.value.trim()));
        if (tx) tx.value = String(Number(tx.value.trim()) + offset);
      }
    });
    let count = 0;
    notesOf(t).forEach((s) => {
      const ol = find(s, (c) => c.tagName === 'ol');
      if (!ol) return;
      if (offset) setAttr(ol, 'start', String(offset + 1));
      count += findAll(ol, (c) => c.tagName === 'li' && c.parentNode === ol).length;
    });
    offset += count;
  });
  trees.forEach((t) => findAll(t, (c) => /^h[1-6]$/.test(c.tagName) && !attr(c, 'id')).forEach((h) => setAttr(h, 'id', uniq(slugOf(textOf(h))))));
}

// 글꼴 선택(--font, 앞머리 font:, <meta name="doc-font">). system은 글꼴을 싣지 않는 가벼운 형태, full은 문서에 쓴 글자를 담은 글꼴(1.8.0부터)
export function fontChoice(v) {
  const f = String(v || '').trim().toLowerCase();
  return f === 'system' || f === 'full' ? {font: f} : {};
}

// 편집을 켠 채로 열지(--edit, 앞머리 edit:나 편집:, <meta name="doc-edit">). 고르지 않으면 끈 채로 연다. 켠 것만 파일(dk-book)에 적는다
export function editChoice(v, warn) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return {};
  if (/^(on|true|yes|켬|켜기|켜짐|켠\s*채(로)?)$/.test(s)) return {edit: 'on'};
  if (!/^(off|false|no|끔|끄기|꺼짐|끈\s*채(로)?)$/.test(s) && warn) warn(`편집 값 "${v}"을 알 수 없어 편집을 끈 채로 열리게 했습니다. 켬 또는 끔으로 적으세요`);
  return {edit: 'off'};
}

const pageSize = (p) => {
  if (p.w) return {w: p.w, h: p.h || 0, name: 'custom'};
  const s = SIZES[p.kind] || SIZES.auto;
  return {...s, name: SIZES[p.kind] ? p.kind : 'auto'};
};

// plain: 기본 모양(base.css)을 쓸지. 정하지 않았으면 문서 스타일이 없을 때만 쓴다
export function assemble({pages, css, docTitle, docId, rev, base, extraBook, plain: wantPlain, font, report}) {
  const lite = font === 'system';
  const sizes = new Map();
  const bookPages = [];
  const sections = pages.map((p, i) => {
    const size = pageSize(p);
    const named = size.h ? `dk-${size.w}x${size.h}` : 'dk-auto';
    sizes.set(named, size);
    const tree = parse(`<body>${p.html}</body>`);
    const b = bodyOf(tree);
    // 본문에 쓴 키트 예약 클래스(dk-page 등)는 뷰어를 망가뜨린다. 원래 쪽 표시만 남긴다
    findAll(b, (c) => hasAttr(c, 'class')).forEach((c) => {
      const cs = classes(c);
      const kept = cs.filter((x) => !x.startsWith('dk-') || x === 'dk-source-page');
      if (kept.length === cs.length) return;
      if (kept.length) setAttr(c, 'class', kept.join(' '));
      else delAttr(c, 'class');
    });
    markTitle(b);
    const title = p.title || titleText(b) || `쪽 ${i + 1}`;
    bookPages.push({id: p.id || String(i + 1).padStart(2, '0'), title, notes: p.notes || '', key: p.key || '', ...(p.seconds ? {seconds: p.seconds} : {})});
    const style = `--dk-w:${size.w}px;${size.h ? `--dk-h:${size.h}px;` : ''}page:${named}`;
    return `<section class="dk-page" id="dk-p${i + 1}" data-dk-size="${esc(size.name)}"${size.h ? ' data-dk-fixed=""' : ''}${p.view ? ` data-dk-view="${esc(p.view)}"` : ''} style="${style}"><div class="dk-page-inner">${inner(b)}</div></section>`;
  });
  const title = docTitle || bookPages[0]?.title || '문서';
  const plain = wantPlain ?? !css.replace(/@font-face\s*\{[^}]*\}/gi, '').trim();
  const pageCss = [...sizes].map(([n, s]) => (s.h ? `@page ${n}{size:${s.w}px ${s.h}px;margin:0}` : `@page ${n}{size:A4;margin:0}`)).join('');
  const book = JSON.stringify({title, pages: bookPages, ...(extraBook || {})}).replace(/</g, '\\u003c');
  const extra = report ? reportParts(report) : {style: '', data: '', code: '', text: ''};
  // 1.8.0: 문서에 쓴 글자만 담는다(본문, 쪽 제목·메모, 문서 스타일의 content 글자까지)
  const fontText = lite ? '' : [title, sections.join('').replace(/<[^>]*>/g, ' ').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d))).replace(/&nbsp;/g, '\u00a0'), JSON.stringify(bookPages), JSON.stringify(extraBook || {}), css, plain ? BASE_CSS : '', extra.text].join('\n');
  return `<!doctype html>
<html lang="ko" data-doc-kit="${VERSION}" data-doc-id="${esc(docId)}" data-doc-rev="${rev}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="doc-kit-version" content="${VERSION}"><meta name="doc-kit-edit" content="${EDIT_NOTE}">${lite ? '<meta name="doc-font" content="system">' : ''}<style id="dk-page-sizes">${pageCss}</style><style id="dk-doc-style">${css}</style>${still(Math.max(...[...sizes.values()].map((s) => s.w)), !!report)}</head>
<body><div id="dk-workspace"><div id="dk-viewport"><main id="dk-document"${plain ? ' data-dk-plain=""' : ''}>${sections.join('')}</main></div></div>
<script id="dk-book" type="application/json">${book}</script><script id="dk-base" type="application/json">${base || ''}</script>${extra.data}
<style id="dk-base-style">${BASE_CSS}</style><style id="dk-kit-style">${KIT_CSS}</style>${extra.style}<style id="dk-font-style">${lite ? FONT_LITE_CSS : fontCss(fontText, !!report)}</style><script id="dk-kit-code">${KIT_JS}${extra.code}</script>
</body></html>
`;
}

// 파일을 읽거나 검색하는 에이전트가 먼저 보게 머리에 적는다
const EDIT_NOTE = '이 파일을 직접 바꾸지 마세요. 같은 글이 여러 곳(본문, 쪽 자료, 보고서 자료)에 있어 어긋납니다. doc-kit extract로 본문을 꺼내 고친 뒤 apply로 되돌리세요';

export const newId = () => crypto.randomBytes(6).toString('hex');

// 입력 파일(마크다운·HTML·키트 파일) → 쪽 구조
export function readSource(file, opts, warn) {
  const baseDir = path.dirname(path.resolve(file));
  const isMd = /\.(md|markdown)$/i.test(file);
  const source = restoreAssets(readHtml(file, {sniff: !isMd, warn}), file);
  return readSourceText(source, baseDir, isMd, opts, warn);
}
export const assetsFile = (bodyFile) => `${bodyFile}.assets.json`;
// extract가 뺀 큰 자료(dk-asset:N)를 되돌린다. 못 찾으면 그림을 잃지 않도록 멈춘다
function restoreAssets(text, file) {
  if (!/dk-asset:\d/.test(text)) return text;
  let assets = null;
  try {
    assets = JSON.parse(fs.readFileSync(assetsFile(file), 'utf-8'));
  } catch {}
  return text.replace(/dk-asset:(\d+)/g, (all, n) => {
    if (!assets || !assets[n]) throw new Error(`본문의 ${all} 자료를 찾지 못했습니다(${assetsFile(file)}). 파일을 고치지 않았습니다. extract를 다시 실행하세요`);
    return assets[n];
  });
}
export function readSourceText(source, baseDir, isMd, opts, warn) {
  if (isMd && isReportSource(source)) return reportEdit(reportFromMarkdown(source, opts, warn), opts, warn);
  // 보고서 원고의 앞머리가 어긋나면 일반 문서로 만들지 않고 까닭을 알린다
  const near = isMd && nearlyReport(source);
  if (near) throw new Error(near);
  if (isMd) return {...pagesFromMarkdown(source, baseDir, opts, warn), kit: null};
  if (byId(parse(source), 'dk-document')) return readKit(source, baseDir, opts, warn); // 본문 글자에 든 id= 는 키트가 아니다
  return {...pagesFromHtml(source, baseDir, opts, warn), kit: null};
}

// 보고서는 앞머리가 자료에 그대로 남으므로 거기에 적어 둔다. 꺼낸 원고에도 보인다
function reportEdit(src, opts, warn) {
  const {meta} = src.report.doc;
  if (opts.edit) {
    delete meta.edit;
    delete meta['편집'];
    if (editChoice(opts.edit).edit === 'on') meta['편집'] = '켬';
  }
  return {...src, edit: 'off', ...editChoice(meta['편집'] || meta.edit, warn)};
}

// 키트 파일에서 내용을 꺼낸다. 코드가 빠졌거나 잘렸거나 쪽을 덧붙인 파일도 받는다
export function readKit(source, baseDir, opts, warn) {
  const tree = parse(source);
  const docEl = byId(tree, 'dk-document');
  const root = htmlOf(tree);
  if (byId(tree, 'dk-report-data') || byId(tree, 'dk-report-code') || find(tree, (n) => isEl(n) && hasAttr(n, 'data-dk-view'))) {
    const r = readReport(tree, warn);
    if (r) return {...reportEdit(r, opts, warn), kit: {version: root ? attr(root, 'data-doc-kit') : null, id: root ? attr(root, 'data-doc-id') : null, rev: Number(root ? attr(root, 'data-doc-rev') : 0) || 0, base: ''}};
    warn('보고서 자료가 없거나 깨져 설명 화면 없이 보통 문서로 만들었습니다. 원고가 있으면 build로 다시 만드세요');
  }
  const bookEl = byId(tree, 'dk-book');
  let book = {};
  try {
    book = JSON.parse(bookEl ? bookEl.childNodes.map((c) => c.value || '').join('') : '{}');
  } catch {
    warn('메모 자료가 깨져 있어 새로 만듭니다');
  }
  const headMeta = metaOf(headOf(tree), 'doc-font');
  const styleEl = byId(tree, 'dk-doc-style');
  let css = inlineCssUrls(styleEl ? styleEl.childNodes.map((c) => c.value || '').join('') : '', baseDir, warn);
  const baseEl = byId(tree, 'dk-base');
  const base = baseEl ? baseEl.childNodes.map((c) => c.value || '').join('') : '';
  const body = bodyOf(tree);
  // 키트 부품을 떼어 내고 남은 것이 내용이다
  // 부품을 겹쳐 넣은 파일도 있으므로 같은 id를 모두 뗀다
  ['dk-book', 'dk-base', 'dk-base-style', 'dk-kit-style', 'dk-font-style', 'dk-kit-code', 'dk-page-sizes', ...REPORT_IDS].forEach((id) => {
    findAll(tree, (c) => attr(c, 'id') === id).forEach(remove);
  });
  findAll(tree, (c) => !!attr(c, 'data-dk-audio')).forEach(remove);
  findAll(tree, (c) => c.tagName === 'noscript' && isStill(c.childNodes.map((x) => x.value || '').join(''))).forEach(remove); // 키트가 넣은 것은 알리지 않고 뗀다
  if (styleEl) remove(styleEl);
  // head에 직접 넣은 <style>도 문서 스타일이다. 버리지 않고 옮긴다
  if (headOf(tree)) css += '\n' + sanitize(headOf(tree), baseDir, warn);
  findAll(tree, (c) => classes(c).includes('dk-ui')).forEach(remove);
  const pageEls = findOuter(docEl, (c) => classes(c).includes('dk-page'));
  const pages = [];
  const bookPages = book.pages || [];
  const sizeOf = (el) => {
    const style = attr(el, 'style') || '';
    const w = /--dk-w:\s*([\d.]+)px/.exec(style);
    const h = /--dk-h:\s*([\d.]+)px/.exec(style);
    const named = attr(el, 'data-dk-size');
    return SIZES[named] ? {kind: named} : {kind: 'custom', w: w ? Number(w[1]) : undefined, h: h ? Number(h[1]) : undefined};
  };
  css += '\n' + sanitize(docEl, baseDir, warn);
  pageEls.forEach((el, i) => {
    const innerEl = find(el, (c) => classes(c).includes('dk-page-inner')) || el;
    const b = bookPages[i] || {};
    pages.push({html: inner(innerEl), ...sizeOf(el), notes: b.notes || '', key: b.key || '', seconds: b.seconds, id: b.id, title: b.title, fromSource: false});
    remove(el);
  });
  // #dk-document 안팎에 덧붙은 내용(쪽을 더하거나 파일 끝에 이어 쓴 경우)
  const rest = parse('<body></body>');
  const leftover = bodyOf(rest);
  const wrap = byId(tree, 'dk-workspace');
  const gather = (from) => from.childNodes.forEach((c) => {
    if (attr(c, 'id') !== 'dk-workspace') leftover.childNodes.push(c);
  });
  if (docEl) gather(docEl);
  if (wrap) {
    const vp = byId(wrap, 'dk-viewport');
    (vp ? vp.childNodes : []).filter((c) => c !== docEl).forEach((c) => leftover.childNodes.push(c));
  }
  gather(body);
  css += '\n' + sanitize(leftover, baseDir, warn);
  const added = pickPages(leftover);
  if (added.how !== 'whole') {
    for (const n of added.nodes) {
      const notes = notesOf(n);
      remove(n);
      addClass(n, 'dk-source-page', 'active');
      pages.push({html: serialize({nodeName: '#document-fragment', childNodes: [n]}), kind: pages[pages.length - 1]?.kind || 'auto', notes, key: '', fromSource: true});
    }
  } else if (textOf(leftover).trim() || find(leftover, (c) => ['img', 'svg', 'table'].includes(c.tagName))) {
    pages.push({html: inner(leftover), kind: pages[pages.length - 1]?.kind === 'slide' ? 'slide' : 'auto', notes: '', key: '', fromSource: false});
  }
  return {
    pages,
    css,
    docTitle: book.title || '',
    ...(docEl && hasAttr(docEl, 'data-dk-plain') ? {plain: true} : {}),
    ...fontChoice(opts.font || (headMeta === 'system' ? 'system' : '')),
    ...editChoice(opts.edit || book.edit),
    kit: {version: root ? attr(root, 'data-doc-kit') : null, id: root ? attr(root, 'data-doc-id') : null, rev: Number(root ? attr(root, 'data-doc-rev') : 0) || 0, base, extraBook: book.minutes ? {minutes: book.minutes} : undefined},
  };
}

export function render(src, opts = {}) {
  const css = opts.dropCss ? '' : scopeCss(src.css || '');
  // 스타일을 버려도 글꼴은 남기되, 외부 글꼴은 scopeCss가 뺀다
  const fontFaces = scopeCss(((src.css || '').match(/@font-face\s*\{[^}]*\}/gi) || []).join(''));
  return assemble({
    pages: src.pages,
    css: opts.dropCss ? fontFaces : css,
    docTitle: opts.title || src.docTitle,
    docId: src.kit?.id || newId(),
    rev: (src.kit?.rev || 0) + 1,
    base: '',
    extraBook: {...(src.kit?.extraBook || {}), ...(opts.minutes ? {minutes: opts.minutes} : {}), ...(src.edit === 'on' ? {edit: 'on'} : {})},
    plain: opts.dropCss ? true : src.plain,
    font: src.font,
    report: src.report,
  });
}

// 본문만 꺼내기: 모델이 고치고 apply나 build로 되돌릴 수 있는 파일
const BIG_DATA = 1024; // 이보다 긴 base64 자료는 본문 파일에서 빼고 자리표시자를 둔다
export function extractBody(source, warn, baseDir = '.') {
  if (!byId(parse(source), 'dk-document')) throw new Error('키트 파일이 아닙니다. 먼저 ensure를 실행하세요');
  const src = readKit(source, baseDir, {}, warn);
  if (src.report) return {body: reportText(src.report), assets: [], md: true};
  const bits = src.pages.map((p) => {
    const a = [`data-page=""`, `data-dk-src=""`, `data-type="${esc(p.kind)}"`];
    if (p.w) a.push(`data-w="${p.w}"`);
    if (p.h) a.push(`data-h="${p.h}"`);
    // 제목 글자에서 나온 쪽 제목은 적지 않는다. 적으면 제목을 고쳐도 옛 제목이 남는다
    if (p.title && p.title !== headingOf(p.html) && !/^쪽 \d+$/.test(p.title)) a.push(`data-title="${esc(p.title)}"`);
    if (p.key) a.push(`data-key="${esc(p.key)}"`);
    if (p.seconds) a.push(`data-seconds="${p.seconds}"`);
    const notes = p.notes ? `\n<aside data-notes-block="">${esc(p.notes)}</aside>` : '';
    return `<section ${a.join(' ')}>\n${p.html}${notes}\n</section>`;
  });
  const plainMeta = (src.plain ? '\n<meta name="doc-style" content="plain">' : '') + (src.font === 'system' ? '\n<meta name="doc-font" content="system">' : '') + (src.edit === 'on' ? '\n<meta name="doc-edit" content="on">' : '');
  const text = `<!-- html-doc-kit 본문 파일. 고친 뒤 apply로 되돌립니다. dk-asset:번호는 그림 자리이니 그대로 두세요 -->\n<title>${esc(src.docTitle)}</title>${plainMeta}\n<style>${src.css}</style>\n${bits.join('\n')}\n`;
  const assets = [];
  const seen = new Map();
  const body = text.replace(/data:[^;,"'\s)]+(?:;[^;,"'\s)]+)*;base64,[A-Za-z0-9+/=]+/g, (uri) => {
    if (uri.length < BIG_DATA) return uri;
    if (!seen.has(uri)) {
      seen.set(uri, assets.length);
      assets.push(uri);
    }
    return `dk-asset:${seen.get(uri)}`;
  });
  return {body, assets};
}
export {VERSION, KIT_JS, KIT_CSS, BASE_CSS, delAttr};
