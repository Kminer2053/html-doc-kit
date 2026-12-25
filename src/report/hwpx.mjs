// 보고서 모델 → 한글 파일(.hwpx). 노드와 브라우저가 같이 쓴다.
// 글과 표의 뼈대는 kordoc이 만들고, 화면과 다르게 나오는 곳만 뒤에서 고친다
import {markdownToHwpx} from 'kordoc';
import JSZip from 'jszip';
import {decisionSign, decisionText, noTags, ownTitle, ROMAN, shortDate, signs} from './spec.mjs';

const PARA = /<hp:p (?:(?!<\/?hp:p[ >])[\s\S])*<\/hp:p>/g; // 안에 다른 문단이 없는 문단
// 뒤에서 찾아 고칠 자리에 남기는 표시. 마지막에 모두 지운다
const M = {att: '㉾붙임쪽', one: '㉾홀로', two: '㉾홀둘', band: '㉾장', unit: '㉾단위', name: '㉾이름', cap: '㉾표제', toc: '㉾차례', dec: '㉾결정', sum: '㉾요약', by: '㉾부서', lead: '㉾첫글'};
const num = (sign) => (sign ? `㉾번${sign}㉾` : ''); // 이 문단에 붙일 기호. kordoc이 센 번호는 표 뒤에서 처음부터 다시 시작한다

// 마크다운과 kordoc이 다르게 읽거나 바꾸는 글자(꺾쇠, 별표, 따옴표 …)는 쓰지 않는 글자로 바꿔 넘기고, 만든 뒤에 되돌린다
const ODD = [...'<>*\'"‘’“”`_~[]$|\\&'];
const HIDE = 0xe010;
const hold = (s) => String(s ?? '').replace(/[<>*'"‘’“”`_~[\]$|\\&]/g, (c) => String.fromCharCode(HIDE + ODD.indexOf(c)));
const free = (s, xml = true) => s.replace(/[\ue010-\ue02f]/g, (c) => (xml ? esc : same)(ODD[c.charCodeAt(0) - HIDE] ?? ''));
const lead = (s) => s.replace(/^(\s*)(\d+)([.)]) /, '$1$2\\$3 ').replace(/^(\s*)([-+#※□○ㅇ·]) /, '$1\\$2 ');
const safe = (s) => lead(noTags(s).split('**').map(hold).join('**'));
const plain = (s) => lead(hold(noTags(s).replace(/\*\*/g, '')));
const row = (r) => `| ${r.map((c) => noTags(c).split('**').map(hold).join('**').trim() || ' ').join(' | ')} |`;
const table = (rows) => [row(rows[0]), `|${rows[0].map(() => '---').join('|')}|`, ...rows.slice(1).map(row)].join('\n');
const unitOf = (x) => [x.base, x.unit].filter(Boolean).map(plain).join(', ');

// 항목은 이어진 목록으로 묶고, 표·그림·주석이 나오면 끊는다
function listing(out, each) {
  let run = [];
  const flush = () => {
    if (run.length) out.push(run.join('\n'));
    run = [];
  };
  return {add: (depth, text) => run.push(`${'  '.repeat(depth)}- ${text}`), block: (...b) => (flush(), out.push(...b)), flush, each};
}

const toc = (m) => [`${M.toc}차례`, ...m.chapters.map((c, i) => `${M.toc}${ROMAN[i] || i + 1}. ${plain(c.title)}`), ...m.atts.map((a, i) => `${M.toc}붙임${m.atts.length > 1 ? ` ${i + 1}` : ''}. ${plain(a.title)}`)];
function screenMd(m, pics) {
  const out = [`# ${plain(m.title)}`, `> ${M.sum}`];
  const items = (list, att) => {
    const L = listing(out);
    for (const x of list) {
      if (x.t === 'table') {
        const u = unitOf(x);
        if (x.title && !x.badges?.length && (!att || ownTitle(att, x))) L.block(`${M.name}${plain(x.title)}${u ? ` (${u})` : ''}`);
        else if (u) L.block(`${M.unit}(${u})`);
        L.block(table(x.rows));
      } else if (x.t === 'fig') L.block(`${M.name}${plain(x.title)}`, pics[x.id] ? `![${plain(x.title)}](fig:${x.id})` : table(x.rows?.length ? x.rows : [[plain(x.title)]]));
      else if (!x.s) continue; // 화면에서 글을 지운 항목
      else if (x.lv === 0) L.block(`※ ${safe(x.s)}`);
      else L.add(x.lv - 1, safe(x.s));
    }
    L.flush();
  };
  if (m.form === 'full') out.push(...toc(m));
  for (const c of m.chapters) {
    if (c.title) out.push(`## ${plain(c.title)}`);
    for (const s of c.sections) {
      if (s.title) out.push(`### ${plain(s.title)}`);
      items(s.items);
    }
  }
  if (m.decision?.pick) out.push(`${M.dec}**결정** ${hold(decisionText(m.decision))}${decisionSign(m.decision) ? ` (${hold(decisionSign(m.decision))})` : ''}`);
  const no = (i) => (m.atts.length > 1 ? ` ${i + 1}` : '');
  m.atts.forEach((a, i) => out.push(`**붙임${no(i)}** ${plain(a.title)} 1부.`));
  m.atts.forEach((a, i) => {
    out.push(`${M.att}**붙임${no(i)}** ${plain(a.title)}`);
    items(a.items, a);
  });
  return out.join('\n\n');
}

function paperMd(m, pics) {
  const out = [`# ${plain(m.title)}`, `${M.by}${plain(m.meta['부서'])}, ${plain(m.meta['날짜'])}`, `${M.lead}${plain(m.sum.w)}`];
  let tn = 0;
  let fn = 0;
  // deep: 항목이 `1.`에서 시작하는지(붙임, 절 제목이 없는 글) `가.`에서 시작하는지
  const items = (every, deep, keepOne) => {
    const L = listing(out);
    const list = every.filter((x) => x.t !== 'item' || x.w);
    const sign = signs(list, deep ? 0 : 1, keepOne);
    list.forEach((x, i) => {
      if (x.t === 'table') {
        const u = unitOf(x);
        return L.block(`${M.cap}표 ${++tn}.${x.title ? ` ${plain(x.title)}` : ''}${u ? `(${u})` : ''}`, table(x.rows));
      }
      if (x.t === 'fig') return L.block(pics[x.id] ? `![${plain(x.title)}](fig:${x.id})` : table(x.rows?.length ? x.rows : [[plain(x.title)]]), `그림 ${++fn}. ${plain(x.title)}`);
      if (x.lv === 0) return L.block(`※ ${plain(x.w)}`);
      const t = `${sign[i] ? num(sign[i]) : x.lv === 2 ? M.two : M.one}${plain(x.w)}`;
      if (deep && x.lv === 1) L.block(`## ${t}`);
      else L.add(x.lv - (deep ? 2 : 1), t);
    });
    L.flush();
  };
  if (m.form === 'full') out.push(...toc(m));
  m.chapters.forEach((c, i) => {
    if (c.title) out.push(`${M.band}${ROMAN[i] || i + 1}. ${plain(c.title)}`);
    let k = 0;
    for (const s of c.sections) {
      if (s.title) out.push(`## ${num(`${++k}.`)}${plain(s.title)}`);
      items(s.items, !s.title);
    }
  });
  if (m.decision?.pick) out.push(`${M.dec}결정: ${hold(decisionText(m.decision))}${decisionSign(m.decision) ? ` (${hold(decisionSign(m.decision))})` : ''}`);
  const many = m.atts.length > 1;
  m.atts.forEach((a, i) => out.push(`붙임  ${many ? `${i + 1}\\. ` : ''}${plain(a.title)} 1부.${i === m.atts.length - 1 ? '  끝.' : ''}`));
  if (!m.atts.length) out.push('끝.');
  m.atts.forEach((a, i) => {
    out.push(`${M.att}붙임${many ? ` ${i + 1}` : ''}  ${plain(a.title)}`);
    items(a.items, true, true);
  });
  return out.join('\n\n');
}

// 머리글(header.xml)의 모양 하나를 베껴 조금 바꾼 새 모양을 더하고 번호를 돌려준다
function shapes(head) {
  let h = head;
  const made = new Map();
  const clone = (tag, list, id, edit) => {
    const from = h.match(new RegExp(`<hh:${tag} id="${id}"[\\s\\S]*?</hh:${tag}>`));
    if (!from) throw new Error(`${tag} ${id} 모양이 없습니다`);
    const next = Math.max(...[...h.matchAll(new RegExp(`<hh:${tag} id="(\\d+)"`, 'g'))].map((m) => +m[1])) + 1;
    const body = edit(from[0]);
    const key = tag + body;
    if (made.has(key)) return made.get(key);
    made.set(key, next);
    h = h.replace(new RegExp(`(<hh:${list} itemCnt=")(\\d+)(")([\\s\\S]*?)(</hh:${list}>)`), (_, a, n, b, c, z) => a + (+n + 1) + b + c + body.replace(`id="${id}"`, `id="${next}"`) + z);
    return next;
  };
  return {
    para: (id, edit) => clone('paraPr', 'paraProperties', id, edit),
    char: (id, edit) => clone('charPr', 'charProperties', id, edit),
    fill(id, edit) {
      h = h.replace(new RegExp(`<hh:borderFill id="${id}"[\\s\\S]*?</hh:borderFill>`), edit);
    },
    all(edit) {
      h = edit(h);
    },
    get text() {
      return h;
    },
  };
}
const to = (way) => (p) => p.replace(/horizontal="\w+"/, `horizontal="${way}"`);
const right = to('RIGHT');
const left = to('LEFT');
const gap = (prev, next) => (p) => p.replace(/(<hc:prev value=")-?\d+/, `$1${prev}`).replace(/(<hc:next value=")-?\d+/, `$1${next}`);
const flat = (n) => (p) => p.replace(/<hc:intent value="(-?\d+)"/g, '<hc:intent value="0"').replace(/<hc:left value="(-?\d+)"/g, `<hc:left value="${n}"`);
const stick = (p) => p.replace('keepWithNext="0"', 'keepWithNext="1"');
const size = (n) => (c) => c.replace(/height="\d+"/, `height="${n}"`);
const thin = (c) => c.replace(' bold="1"', '').replace(/<hh:bold\/>/g, '');
const bold = (c) => thin(c).replace(/(<hh:charPr [^>]*)>/, '$1 bold="1">').replace(/<hh:offset [^>]*\/>/, '$&<hh:bold/>');
const line = (side, type, mm, color) => (b) => b.replace(new RegExp(`<hh:${side}Border [^>]*/>`), `<hh:${side}Border type="${type}" width="${mm} mm" color="${color}"/>`);
const paint = (color) => (b) => b.replace(/faceColor="[^"]*"/, `faceColor="${color}"`);
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const chain = (...f) => (x) => f.reduce((a, g) => g(a), x);
const same = (x) => x;

export async function make(m, view = 'screen', pics = {}) {
  const paper = view === 'paper';
  const full = m.form === 'full';
  const images = Object.fromEntries(Object.entries(pics).map(([k, v]) => [`fig:${k}`, v]));
  const common = {pageNumbers: full, totalRow: 'keep', bodyPt: 14};
  const made = await markdownToHwpx(paper ? paperMd(m, pics) : screenMd(m, pics), {
    images,
    gongmun: paper
      ? {preset: 'official', numbering: 'standard', lineSpacing: 160, endMark: false, margins: {top: 20, bottom: 15, left: 20, right: 20}, ...common}
      : {preset: '보고서', agency: '공통', reportInfo: `<${hold(m.meta['부서'])}, ${hold(shortDate(m.meta['날짜']))}>`, lineSpacing: 170, margins: {top: 15, bottom: 15, left: 20, right: 20}, bandColor: '#22384C', cover: false, toc: false, ...common},
  });
  const zip = await JSZip.loadAsync(made);
  const S = shapes(await zip.file('Contents/header.xml').async('string'));
  let s = free(await zip.file('Contents/section0.xml').async('string'));
  const ref = (p, k) => p.match(new RegExp(`${k}PrIDRef="(\\d+)"`))[1];
  const all = () => s.match(PARA) || [];
  const find = (re) => {
    const p = all().find((x) => re.test(x) && !x.includes('<hp:tbl'));
    if (!p) throw new Error(`한글 파일에서 자리를 찾지 못했습니다: ${re}`);
    return p;
  };
  // 표시가 든 문단마다 모양을 바꾸고 표시를 지운다
  const dress = (mark, para, char = null) => {
    s = s.replace(PARA, (p) => {
      if (!p.includes(mark)) return p;
      let q = para ? p.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${S.para(ref(p, 'para'), para)}"`) : p;
      if (char) q = q.replace(/charPrIDRef="(\d+)"/g, (_, id) => `charPrIDRef="${S.char(id, char)}"`);
      return q.replace(mark, '');
    });
  };

  if (paper) {
    // 장식 없이: 표의 바탕색을 지우고, 표 제목은 표에 붙이고, 장마다 번호를 다시 매긴다
    S.all((h) => h.replace(/<hc:fillBrush>[\s\S]*?<\/hc:fillBrush>/g, ''));
    dress(M.cap, chain(gap(500, 100), stick), size(1200));
    const MARK = '(?:[가-힣]\\.|[가-힣]\\)|\\d+[.)])';
    s = s.replace(PARA, (p) => {
      const sign = /㉾번([^㉾]+)㉾/.exec(p);
      if (!sign) return p;
      const q = p.replace(sign[0], '').replace(new RegExp(`(<hp:t>)${MARK}(?=\\s*<hp:tab)`), `$1${sign[1]}`);
      if (!q.includes(`<hp:t>${sign[1]}`)) throw new Error(`항목 기호 ${sign[1]}을 넣지 못했습니다`);
      return q;
    });
    // 하나뿐인 항목은 기호와 내어쓰기를 없앤다. 하나뿐인 세부는 위 항목의 글이 시작하는 자리에 맞춘다
    let above = null;
    s = s.replace(PARA, (p) => {
      const two = p.includes(M.two) && above;
      const mark = p.includes(M.two) ? M.two : M.one;
      if (!p.includes(mark)) {
        if (/<hp:t>(?:[가-힣][.)]|\d+[.)])\s*<hp:tab/.test(p)) above = ref(p, 'para');
        return p;
      }
      const id = two ? S.para(above, (x) => x.replace(/<hc:intent value="(-?\d+)"([^>]*)>([\s\S]*?)<hc:left value="(\d+)"/g, (_, i, a, b, l) => `<hc:intent value="0"${a}>${b}<hc:left value="${+l - Math.min(0, +i)}"`)) : S.para(ref(p, 'para'), (x) => x.replace(/<hc:intent value="(-?\d+)"([^>]*)>([\s\S]*?)<hc:left value="(\d+)"/g, (_, i, a, b, l) => `<hc:intent value="0"${a}>${b}<hc:left value="${Math.max(0, +l + Math.min(0, +i))}"`));
      const q = p.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${id}"`).replace(/<hp:run [^>]*><hp:t>(?:[가-힣][.)]|\d+[.)])\s*(?:<hp:tab [^>]*\/>)?<\/hp:t><\/hp:run>|(?<=<hp:t>)(?:[가-힣][.)]|\d+[.)])\s*(?:<hp:tab [^>]*\/>)?/, '').replace(mark, '');
      if (!two) above = id;
      if (q.includes(mark)) throw new Error('하나뿐인 항목의 기호를 지우지 못했습니다');
      return q;
    });
    const h2 = all().find((x) => /<hp:t>1\.<hp:tab/.test(x) && !x.includes('<hp:tbl'));
    if (h2) S.all((h) => h.replace(new RegExp(`<hh:paraPr id="${ref(h2, 'para')}"[\\s\\S]*?</hh:paraPr>`), gap(300, 0)));
    dress(M.band, chain(left, flat(0), gap(900, 200), stick), chain(bold, size(1600)));
    dress(M.by, null);
    dress(M.lead, null);
  } else {
    const BLUE = '#0277BD';
    // 제목: 위아래 파란 띠, 부서와 날짜는 오른쪽 아래에
    const tt = s.match(/name="__kordoc_h1"[\s\S]*?borderFillIDRef="(\d+)"/)[1];
    const by = s.match(/name="__kordoc_h1"[\s\S]*?<\/hp:tr>[\s\S]*?borderFillIDRef="(\d+)"/)[1];
    S.fill(tt, chain(line('top', 'SOLID', '1.5', BLUE), line('bottom', 'SOLID', '1.5', BLUE)));
    S.fill(by, chain(line('top', 'SOLID', '1.5', BLUE), line('bottom', 'NONE', '0.1', '#000000')));
    const dept = esc(`<${m.meta['부서']},`);
    const info = all().find((x) => x.includes(dept) && !x.includes('<hp:tbl'));
    if (info) s = s.replace(info, () => info.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${S.para(ref(info, 'para'), right)}"`));
    // 요약 상자는 화면처럼 회색 바탕에 가는 테두리
    const box = s.match(/name="__kordoc_summary"[\s\S]*?borderFillIDRef="(\d+)"/)[1];
    const sp = find(new RegExp(M.sum));
    const sc = ref(sp, 'char');
    const one = S.char(sc, chain(thin, size(1300)));
    const two = S.char(sc, chain(bold, size(1300)));
    const words = noTags(m.sum.s).split('**').map((t, i) => t && `<hp:run charPrIDRef="${i % 2 ? two : one}"><hp:t>${esc(t)}</hp:t></hp:run>`).join('');
    const wide = S.para(ref(sp, 'para'), chain(left, (p) => p.replace(/(<hc:(?:left|right) value=")1000/g, (_, a) => `${a}500`)));
    s = s.replace(sp, () => sp.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${wide}"`).replace(/<hp:run [\s\S]*<\/hp:run>/, () => words));
    S.fill(box, chain(paint('#EEEEEE'), ...['left', 'right', 'top', 'bottom'].map((x) => line(x, 'SOLID', '0.25', '#333333'))));
    // 큰 항목은 굵게, 위를 조금 띄운다
    s = s.replace(PARA, (p) => (/<hp:t>□<hp:tab/.test(p) ? p.replace(/paraPrIDRef="(\d+)"/, (_, id) => `paraPrIDRef="${S.para(id, chain(gap(900, 0), stick))}"`).replace(/charPrIDRef="(\d+)"/g, (_, id) => `charPrIDRef="${S.char(id, bold)}"`) : p));
    // 단위 줄은 작게 오른쪽으로, 표·그림 이름은 왼쪽에
    dress(M.unit, chain(right, stick), size(1100));
    dress(M.name, chain(left, flat(0), gap(500, 100), stick), size(1200));
  }
  dress(M.toc, chain(left, flat(paper ? 0 : 600), gap(0, 0)), size(1300));
  dress(M.dec, chain(left, flat(0), gap(700, 300)), same);
  // 글머리 뒤는 탭 대신 한 칸(탭은 프로그램마다 폭이 다르다). 둘째 줄은 글머리 폭만큼 들여 맞춘다
  s = s.replace(/<hp:t>ㅇ(?=<hp:tab)/g, '<hp:t>○').replace(/<hp:tab width="\d+" leader="0" type="1"\/>/g, ' ');
  // 어절을 쪼개지 않으므로 양쪽 맞춤이면 글자 사이가 벌어진다. 왼쪽 맞춤으로 둔다
  S.all((h) => h.replace(/<hh:paraPr [\s\S]*?<\/hh:paraPr>/g, (p) => (/horizontal="JUSTIFY"/.test(p) && /BREAK_WORD/.test(p) ? left(p) : p)));
  // 요약 상자는 안쪽 여백을 둔다
  s = s.replace(/(name="__kordoc_summary"[\s\S]*?)hasMargin="0"([\s\S]*?)<hp:cellMargin [^>]*\/>/, '$1hasMargin="1"$2<hp:cellMargin left="300" right="300" top="500" bottom="500"/>');
  // 자료 표는 본문 폭에 꽉 채운다
  const pg = s.match(/<hp:pagePr [^>]*width="(\d+)"[\s\S]*?left="(\d+)" right="(\d+)"/);
  const whole = pg[1] - pg[2] - pg[3];
  s = s.replace(/<hp:tbl [\s\S]*?<\/hp:tbl>/g, (t) => {
    const w = +t.match(/<hp:sz width="(\d+)"/)[1];
    if (/__kordoc_(h1|summary)/.test(t)) return t.replaceAll(`width="${w}"`, `width="${whole}"`);
    if (t.includes('__kordoc_')) return t;
    return t.replace(`<hp:sz width="${w}"`, `<hp:sz width="${whole}"`).replace(/(<hp:cellSz width=")(\d+)/g, (_, a, c) => a + Math.round((c * whole) / w)).replace(/(<hp:outMargin [^>]*bottom=")\d+/, (_, a) => `${a}1300`);
  });
  // 붙임은 새 쪽에서
  s = s.replace(PARA, (p) => (p.includes(M.att) ? p.replace('<hp:p ', '<hp:p pageBreak="1" ').replace(M.att, '') : p));
  if (s.includes('㉾')) throw new Error('한글 파일에 정리하지 못한 표시가 남았습니다');
  s = s.replace(/<hp:run charPrIDRef="\d+"><hp:t><\/hp:t><\/hp:run>/g, '');

  const out = new JSZip();
  out.file('mimetype', await zip.file('mimetype').async('string'), {compression: 'STORE'});
  for (const f of Object.values(zip.files)) {
    if (f.dir || f.name === 'mimetype') continue;
    let body = f.name === 'Contents/header.xml' ? S.text : f.name === 'Contents/section0.xml' ? s : await f.async('uint8array');
    if (f.name === 'Preview/PrvText.txt') body = free((await f.async('string')).replace(/(\S+\s*)?㉾번([^㉾]*)㉾/g, '$2 '), false).replace(/㉾(붙임쪽|홀로|홀둘|장|단위|이름|표제|차례|결정|요약|부서|첫글)/g, '');
    out.file(f.name, body, {createFolders: false});
  }
  return out.generateAsync({type: 'uint8array', compression: 'DEFLATE', compressionOptions: {level: 6}});
}
