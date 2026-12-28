// 보고서 모델 → 한글 파일(.hwpx). 노드와 브라우저가 같이 쓴다.
// 글과 표의 뼈대는 kordoc이 만들고, 화면과 다르게 나오는 곳만 뒤에서 고친다
import {markdownToHwpx} from 'kordoc';
import JSZip from 'jszip';
import {decisionSign, decisionText, MARGIN, noTags, ownTitle, padOf, ROMAN, shortDate, signs, tableNote, valuesOf, wordy} from './spec.mjs';
import {HWP_FACE, HWP_RATIO, wide} from './face.mjs';
import {glue, glued} from './keep.mjs';

const PARA = /<hp:p (?:(?!<\/?hp:p[ >])[\s\S])*<\/hp:p>/g; // 안에 다른 문단이 없는 문단
// 뒤에서 찾아 고칠 자리에 남기는 표시. 마지막에 모두 지운다. 앞뒤를 원고에 나올 수 없는 글자로 감싼다.
// 여는 글자만 두면 표시 바로 뒤에 온 '장부에', '절차를' 같은 글이 다른 표시로 읽히고, 보이는 기호를 쓰면 원고의 같은 기호와 섞인다
const [ON, OFF] = ['\ue030', '\ue031'];
const mark = (name) => ON + name + OFF;
const M = {att: mark('붙임쪽'), band: mark('장'), unit: mark('단위'), name: mark('이름'), cap: mark('표제'), toc: mark('차례'), toc1: mark('목차'), toc2: mark('차절'), toc3: mark('차붙'), toc4: mark('차첫붙'), sec: mark('절'), end: mark('매듭'), turn: mark('새쪽'), long: mark('긴표'), day: mark('표지날'), org: mark('표지처'), org2: mark('둘째처'), far: mark('오른끝'), sub: mark('표지부'), blank: mark('빈줄'), dec: mark('결정'), sum: mark('요약'), by: mark('부서'), lead: mark('첫글'), app: mark('붙임줄'), app2: mark('붙임뒤'), ah: mark('붙임이름'), tocf: mark('차첫'), ul: mark('밑줄')};
// 이 문단의 종류(0 주석, 1·2 항목, 3 절 제목, 4 장 바로 아래 절 제목), 글이 시작하는 자리(px), 붙일 기호.
// kordoc이 센 번호는 표 뒤에서 처음부터 다시 시작하고 들여쓰기도 화면과 달라서 쓰지 않는다
const SPOT = /\ue030자리(\d)(\d+),([^\ue031]*)\ue031/;
const spot = (kind, pad, sign) => mark(`자리${kind}${pad},${sign}`);

const MARKS = new RegExp(Object.values(M).sort((a, b) => b.length - a.length).join('|'), 'g');

// 마크다운과 kordoc이 다르게 읽거나 바꾸는 글자(꺾쇠, 별표, 따옴표 …)는 쓰지 않는 글자로 바꿔 넘기고, 만든 뒤에 되돌린다
const ODD = [...'<>*\'"‘’“”`_~[]$|\\& -+#※□○ㅇ·'];
const HIDE = 0xe010;
const GAP = String.fromCharCode(HIDE + ODD.indexOf(' ')); // 한 칸 더 띄우는 자리("붙임  ", "1부.  끝."). 빈칸 둘을 그대로 넘기면 kordoc이 하나로 줄인다
const hold = (s) => String(s ?? '').replace(/[<>*'"‘’“”`_~[\]$|\\&]/g, (c) => String.fromCharCode(HIDE + ODD.indexOf(c)));
const free = (s, xml = true) => s.replace(/[\ue010-\ue02f]/g, (c) => (xml ? esc : same)(ODD[c.charCodeAt(0) - HIDE] ?? ''));
// 글머리로 읽힐 첫 기호도 숨겨서 넘긴다. 역슬래시로 막으면 kordoc이 모르는 기호(·, ※)에는 역슬래시가 그대로 찍힌다
const lead = (s) => s.replace(/^(\s*)(\d+)([.)]) /, '$1$2\\$3 ').replace(/^(\s*)([-+#※□○ㅇ·])(?= )/, (m, a, c) => a + String.fromCharCode(HIDE + ODD.indexOf(c)));
const safe = (s) => lead(noTags(s).split('**').map(hold).join('**'));
const plain = (s) => lead(hold(noTags(s).replace(/\*\*/g, '')));
const row = (r) => `| ${r.map((c) => noTags(c).split('**').map(hold).join('**').trim() || ' ').join(' | ')} |`;
const table = (rows) => [row(rows[0]), `|${rows[0].map(() => '---').join('|')}|`, ...rows.slice(1).map(row)].join('\n');
const picture = (x, pics, tabs) => {
  if (pics[x.id]) return `![${plain(x.title)}](fig:${x.id})`;
  tabs.push(null);
  return table(x.rows?.length ? x.rows : [[plain(x.title)]]);
};

// 항목은 이어진 목록으로 묶고, 표·그림·주석이 나오면 끊는다
function listing(out, each) {
  let run = [];
  const flush = () => {
    if (run.length) out.push(run.join('\n'));
    run = [];
  };
  return {add: (depth, text) => run.push(`${'  '.repeat(depth)}- ${text}`), block: (...b) => (flush(), out.push(...b)), flush, each};
}

// 풀버전의 표지와 목차. 목차에 쪽 번호는 적지 않는다. 한글에서 글을 고치면 번호가 따라 바뀌지 않아 틀린 번호로 남는다
const front = (m, paper, deep = true) => [
  ...['부제'].filter((k) => m.meta[k]).map((k) => `${M.sub}${plain(m.meta[k])}`),
  `${M.day}${plain(m.meta['날짜'])}`,
  ...['기관', '부서'].filter((k) => m.meta[k]).map((k, i) => `${i ? M.org2 : M.org}${plain(m.meta[k])}`),
  `${M.toc1}목 ${GAP}차`,
  ...m.chapters.flatMap((c, i) => [`${i ? M.toc : M.tocf}${ROMAN[i] || i + 1}. ${plain(c.title)}`, ...(paper && deep ? c.sections.filter((s) => s.title).map((s, k) => `${M.toc2}${k + 1}\\. ${plain(s.title)}`) : [])]),
  ...m.atts.map((a, i) => `${i ? M.toc3 : M.toc4}붙임${m.atts.length > 1 ? ` ${i + 1}` : ''}. ${plain(a.title)}`),
];
// tabs: 나오는 차례대로 표의 이름표를 적어 둔다. 그림을 대신한 표는 null
function screenMd(m, pics, tabs, turn) {
  const out = [`# ${plain(m.title)}`, ...(m.sum ? [`> ${M.sum}`] : [])];
  const items = (list, att) => {
    const L = listing(out);
    for (const x of list) {
      if (x.t === 'table') {
        const u = plain(tableNote(x));
        if (x.title && (!att || ownTitle(att, x))) L.block(`${turn(x)}${M.name}**${plain(x.title)}**${u ? ` ${M.far}(${u})` : ''}`);
        else if (u) L.block(`${turn(x)}${M.unit}(${u})`);
        tabs.push(x.id);
        L.block(table(x.rows));
      } else if (x.t === 'fig') L.block(`${turn(x)}${M.name}**${plain(x.title)}**`, picture(x, pics, tabs));
      else if (!x.s) continue; // 화면에서 글을 지운 항목
      else if (x.lv === 0) L.block(`※ ${spot(0, padOf(false, 0), '※')}${turn(x)}${safe(x.s)}`);
      else L.add(x.lv - 1, `${spot(x.lv, padOf(false, x.lv), x.lv === 1 ? '○' : '-')}${turn(x)}${safe(x.s)}`);
    }
    L.flush();
  };
  if (m.form === 'full') out.push(...front(m, false));
  for (const c of m.chapters) {
    if (c.title) out.push(`## ${plain(c.title)}`);
    for (const s of c.sections) {
      if (s.title) out.push(`### ${spot(3, 23, '□')}${turn(s)}${plain(s.title)}`);
      items(s.items);
    }
  }
  if (m.decision?.pick) out.push(`${M.dec}**결정** ${hold(decisionText(m.decision))}${decisionSign(m.decision) ? ` (${hold(decisionSign(m.decision))})` : ''}`);
  const no = (i) => (m.atts.length > 1 ? ` ${i + 1}` : '');
  m.atts.forEach((a, i) => out.push(`${i ? M.app2 : `${M.app}**붙임** `}${m.atts.length > 1 ? `${i + 1}\\. ` : ''}${plain(a.title)} 1부.`));
  m.atts.forEach((a, i) => {
    out.push(`## ${M.ah}${plain(a.title)}`);
    items(a.items, a);
  });
  return out.join('\n\n');
}

function paperMd(m, pics, tabs, turn, deep) {
  const full = m.form === 'full';
  const out = [`# ${plain(m.title)}`, ...(full ? front(m, true, deep) : [`${M.by}${plain(m.meta['부서'])}, ${plain(m.meta['날짜'])}`]), ...(m.sum ? [`${M.lead}${safe(m.sum.w)}`] : [])];
  let tn = 0;
  let fn = 0;
  // deep: 항목이 `1.`에서 시작하는지(붙임, 절 제목이 없는 글) `가.`에서 시작하는지
  const items = (every, deep) => {
    const L = listing(out);
    const list = every.filter((x) => x.t !== 'item' || x.w);
    const sign = signs(list, deep ? 0 : 1);
    list.forEach((x, i) => {
      if (x.t === 'table') {
        const u = plain(tableNote(x));
        tabs.push(x.id);
        return L.block(`${turn(x)}${M.cap}**표 ${++tn}.${x.title ? ` ${plain(x.title)}` : ''}**${u ? ` (${u})` : ''}`, table(x.rows));
      }
      if (x.t === 'fig') return L.block(`${turn(x)}${M.cap}**그림 ${++fn}. ${plain(x.title)}**`, picture(x, pics, tabs));
      const at = spot(x.lv, padOf(true, x.lv, (deep ? 0 : 1) + (x.lv === 2 ? 1 : 0), sign[i]), x.lv ? sign[i] : '※');
      if (x.lv === 0) return L.block(`※ ${at}${turn(x)}${safe(x.w)}`);
      L.add(x.lv - 1, `${at}${turn(x)}${safe(x.w)}`);
    });
    L.flush();
  };
  m.chapters.forEach((c, i) => {
    if (c.title) out.push(`${M.band}${ROMAN[i] || i + 1}. ${plain(c.title)}`);
    let k = 0;
    for (const s of c.sections) {
      if (s.title) out.push(`## ${spot(c.title && !k ? 4 : 3, 0, `${++k}.`)}${turn(s)}${plain(s.title)}`);
      items(s.items, !s.title);
    }
  });
  if (m.decision?.pick) out.push(`${M.dec}결정: ${hold(decisionText(m.decision))}${decisionSign(m.decision) ? ` (${hold(decisionSign(m.decision))})` : ''}`);
  const many = m.atts.length > 1;
  m.atts.forEach((a, i) => out.push(`${i ? M.app2 : `${M.app}붙임 ${GAP}`}${many ? `${i + 1}\\. ` : ''}${plain(a.title)} 1부.${i === m.atts.length - 1 ? ` ${GAP}끝.` : ''}`));
  if (!m.atts.length) out.push(`${M.app}끝.`);
  m.atts.forEach((a, i) => {
    out.push(`${M.att}${M.band}붙임${many ? ` ${i + 1}` : ''} ${GAP}${plain(a.title)}`);
    items(a.items, true);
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
    edge: (id, edit) => clone('borderFill', 'borderFills', id, edit),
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
const center = to('CENTER');
const gap = (prev, next) => (p) => p.replace(/(<hc:prev value=")-?\d+/, `$1${prev}`).replace(/(<hc:next value=")-?\d+/, `$1${next}`);
const flat = (n) => (p) => p.replace(/<hc:intent value="(-?\d+)"/g, '<hc:intent value="0"').replace(/<hc:left value="(-?\d+)"/g, `<hc:left value="${n}"`);
const stick = (p) => p.replace('keepWithNext="0"', 'keepWithNext="1"');
const ink = (color) => (c) => c.replace(/textColor="[^"]*"/, `textColor="${color}"`);
const LOOSE = [14, 15, 18, 30]; // 화면이 자간을 벌린 세 곳(표지의 기관, 부서, '목 차'). 나머지는 모두 0으로 둔다
const loose = (n) => (c) => c.replace(/<hh:spacing [^>]*\/>/, (x) => x.replace(/="-?\d+"/g, `="${n}"`));
const size = (n) => (c) => c.replace(/height="\d+"/, `height="${Math.round(n)}"`);
const tall = (n) => (p) => p.replace(/(<hh:lineSpacing [^>]*?value=")\d+/g, `$1${Math.round(n * 100)}`); // 줄 간격(글자 크기의 배수)
const hang = (from, by) => (p) => p.replace(/(<hc:intent value=")-?\d+/g, `$1${-by}`).replace(/(<hc:left value=")-?\d+/g, `$1${from}`);
const thin = (c) => c.replace(' bold="1"', '').replace(/<hh:bold\/>/g, '');
const bold = (c) => thin(c).replace(/(<hh:charPr [^>]*)>/, '$1 bold="1">').replace(/<hh:offset [^>]*\/>/, '$&<hh:bold/>');
// 한글이 저장하는 꼴로 맞춘다: 굵게는 <hh:bold/>로만 적고, 밑줄·취소선·외곽선·그림자 칸을 채운다
const native = (c) => {
  const has = (k) => c.includes(`<hh:${k}`);
  const rest = [['underline', 'type="NONE" shape="SOLID" color="#000000"'], ['strikeout', 'shape="NONE" color="#000000"'], ['outline', 'type="NONE"'], ['shadow', 'type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"']];
  const tail = rest.some(([k]) => has(k)) ? '' : rest.map(([k, v]) => `<hh:${k} ${v}/>`).join('');
  return c.replace(/(<hh:charPr [^>]*?) bold="1"/, '$1').replace(/\s*<\/hh:charPr>/, `${tail}</hh:charPr>`);
};
const line = (side, type, mm, color) => (b) => b.replace(new RegExp(`<hh:${side}Border [^>]*/>`), `<hh:${side}Border type="${type}" width="${mm} mm" color="${color}"/>`);
const fillIn = (color) => (b) => b.replace(/<hc:fillBrush>[\s\S]*?<\/hc:fillBrush>/g, '').replace('</hh:borderFill>', `<hc:fillBrush><hc:winBrush faceColor="${color}" hatchColor="#000000" alpha="0"/></hc:fillBrush></hh:borderFill>`);
const paint = (color) => (b) => b.replace(/faceColor="[^"]*"/, `faceColor="${color}"`);
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// 글이 몇 줄이 되는지 어절 단위로 센다. room은 줄의 폭(글자 크기의 배수)
const linesOf = (xml, room) => {
  let k = 1;
  let cur = 0;
  for (const word of glue(free(xml.replace(/<[^>]+>/g, ''), false).trim(), Math.min(28, room)).split(/[^\S\u00a0]+/)) {
    const len = wide(word);
    if (cur && cur + wide(' ') + len > room) (k++, (cur = len));
    else cur += (cur ? wide(' ') : 0) + len;
  }
  return k;
};
// 금액과 '원' 사이를 화면에서 묶은 자리마다 떨어지지 않는 빈칸(U+00A0)으로 바꾼다(keep.mjs). 굵기가 바뀌어 조각이 나뉜 곳도 본다.
// 한컴 뷰어는 <hp:nbSpace/>를 언제나 반각으로 그려 줄이 길어진다. 글자로 넣으면 보통 빈칸과 폭이 같고 떨어지지도 않는다
const TAGS = '(?:</?hp:(?:t|run)(?: [^>]*)?>)*';
const tieSums = (xml, room) => {
  const ok = glued(free(xml.replace(/<\/hp:p>/g, '\n').replace(/<[^>]+>/g, ''), false), room);
  return xml.replace(new RegExp(`(\\d[\\d,.]*[십백천만억조]+${TAGS}) (?=${TAGS}원)`, 'g'), (m, a) => (ok.shift() ? `${a}\u00a0` : m));
};
const chain = (...f) => (x) => f.reduce((a, g) => g(a), x);
const same = (x) => x;

// 맨 바깥 문단만 나눈다. 표 안의 문단은 그 표가 든 문단에 딸려 온다
const tops = (x) => {
  const out = [];
  let deep = 0;
  let from = 0;
  for (const t of x.matchAll(/<hp:p [^>]*>|<\/hp:p>/g)) {
    if (t[0] !== '</hp:p>') {
      if (!deep++) from = t.index;
    } else if (!--deep) out.push(x.slice(from, t.index + t[0].length));
  }
  return out;
};
const fresh = (p) => p.replace('<hp:p ', '<hp:p pageBreak="1" ');

const PX = 75; // 1px은 75HWPUNIT

// look: 지금 화면의 모양. starts는 새 쪽을 여는 장, 절, 항목의 이름표, vars는 글자 크기와 간격(px), cols는 표의 열 폭(%), cells는 줄인 칸 여백(px), cuts는 표가 쪽마다 끊긴 줄, deep은 목차에 절까지 적었는지
export async function make(m, view = 'screen', pics = {}, look = {}) {
  const paper = view === 'paper';
  const full = m.form === 'full';
  const {starts = [], cols = {}, cells: tight = {}, cuts = {}} = look;
  const V = {...valuesOf(paper, full), ...look.vars};
  const tabs = [];
  const images = Object.fromEntries(Object.entries(pics).map(([k, v]) => [`fig:${k}`, v]));
  const common = {pageNumbers: full, totalRow: 'keep', bodyPt: 13, lineSpacing: Math.round(V.lh * 100), fonts: {body: HWP_FACE}};
  const turn = (x) => (full && x.id && starts.includes(x.id) ? M.turn : '');
  const made = await markdownToHwpx((paper ? paperMd : screenMd)(m, pics, tabs, turn, look.deep), {
    images,
    gongmun: paper
      ? {preset: 'official', numbering: 'standard', endMark: false, ...common}
      : {preset: '보고서', agency: '공통', reportInfo: full ? M.blank : `<${hold(m.meta['부서'])}, ${hold(shortDate(m.meta['날짜']))}>`, bandColor: '#22384C', cover: false, toc: false, ...common},
  });
  const zip = await JSZip.loadAsync(made);
  const S = shapes(await zip.file('Contents/header.xml').async('string'));
  let s = free(await zip.file('Contents/section0.xml').async('string'));
  // 여백은 화면, 인쇄와 같은 값이다. 한글은 머리말·꼬리말 여백을 위아래 여백에 더하므로 그만큼 뺀다
  const mm = (n) => Math.round((n * 7200) / 25.4);
  const [mt, mr, mb, ml] = MARGIN[full ? 'full' : 'one'];
  const foot = full ? 10 : 0; // 쪽 번호가 놓일 자리
  s = s.replace(/<hp:margin [^>]*\/>/, `<hp:margin header="0" footer="${mm(foot)}" gutter="0" left="${mm(ml)}" right="${mm(mr)}" top="${mm(mt)}" bottom="${mm(mb - foot)}"/>`);
  if (full) {
    // 표지, 목차, 본문을 새 쪽에서 시작한다. 쪽 번호는 본문 첫 쪽부터 1로 매긴다
    const list = tops(s);
    const setup = /<hp:secPr [\s\S]*?<\/hp:secPr>(?:<hp:ctrl>[\s\S]*?<\/hp:ctrl>)*/.exec(list[0])[0];
    const no = /<hp:ctrl><hp:pageNum [^>]*\/><\/hp:ctrl>/.exec(setup)[0];
    const has = (...k) => list.filter((p) => k.some((x) => p.includes(M[x])) && !p.includes('<hp:tbl'));
    const lines = has('toc1', 'tocf', 'toc', 'toc2', 'toc3', 'toc4');
    let first = true;
    // 쪽 설정은 맨 앞의 1포인트짜리 줄에 둔다. 표지의 자리는 빈 줄이 아니라 문단 간격으로 잡는다
    const top = has('day')[0].replace(/<hp:t>[\s\S]*?<\/hp:t>/g, () => (first ? ((first = false), `<hp:t>${M.blank} </hp:t>`) : '<hp:t></hp:t>')).replace(/(<hp:run [^>]*>)/, `$1${setup.replace(no, '')}`);
    const cover = [top, ...has('sub'), list[0].replace(setup, ''), ...has('day', 'org', 'org2')];
    const rest = list.slice(1).filter((p) => !lines.includes(p) && !has('sub', 'day', 'org', 'org2').includes(p));
    rest[0] = fresh(rest[0]);
    // 쪽 번호 표시는 첫 글 문단에 둔다. 장 제목 표와 한 문단에 두면 표가 한 줄 아래로 밀린다
    const line1 = Math.max(0, rest.findIndex((p) => !p.includes('<hp:tbl')));
    rest[line1] = rest[line1].replace(/(<hp:run [^>]*>)/, `$1${no}<hp:ctrl><hp:newNum num="1" numType="PAGE"/></hp:ctrl>`);
    const from = s.indexOf(list[0]);
    const to = s.lastIndexOf(list.at(-1)) + list.at(-1).length;
    s = s.slice(0, from) + [...cover, fresh(lines[0]), ...lines.slice(1), ...rest].join('\n  ') + s.slice(to);
    // 장도 화면과 같은 곳에서 새 쪽으로 넘긴다
    const heads = tops(s).filter((p) => (paper ? p.includes(M.band) : p.includes('__kordoc_h2')));
    m.chapters.filter((c) => c.title).forEach((c, i) => starts.includes(c.id) && heads[i] && !heads[i].startsWith('<hp:p pageBreak') && (s = s.replace(heads[i], () => fresh(heads[i]))));
  }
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

  // 문단 위아래의 선. at은 글에서 선까지의 거리다. 한글은 문단 위아래 간격까지 선 안쪽에 넣으므로, 선 바깥의 간격은 이웃한 문단에 준다
  const rule = (color, at, mm = '0.4') => {
    const id = S.edge(1, chain(...Object.keys(at).map((x) => line(x, 'SOLID', mm, color))));
    return (p) => p.replace(/<hh:border borderFillIDRef="\d+" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0"/, `<hh:border borderFillIDRef="${id}" offsetLeft="0" offsetRight="0" offsetTop="${at.top || 0}" offsetBottom="${at.bottom || 0}"`);
  };
  // 항목과 절 제목: 기호, 들여쓰기, 간격, 크기를 화면과 같게 둔다. 둘째 줄은 글이 시작하는 자리에 맞춘다
  const KIND = [
    [V.go, 0, V.lh, V.nt],
    [V.go, 0, V.lh, V.o],
    [V.go, 0, V.lh, V.d],
    [V.gs, 2, 1.45, V.h2],
    [V.gs * 0.6, 2, 1.45, V.h2],
  ];
  s = s.replace(PARA, (p) => {
    const k = SPOT.exec(p);
    if (!k) return p;
    const [, kind, pad, sign] = k;
    const [up, down, lh, px] = KIND[kind];
    const title = kind > 2;
    const w = sign ? Math.round(wide(`${sign} `) * px * PX) : 0;
    const from = Math.max(0, pad * PX - w);
    const para = S.para(ref(p, 'para'), chain(left, hang(from, w), gap(Math.round(up * PX), down * PX), tall(lh), title ? stick : same));
    const q = p.replace(k[0], '').replace(/(<hp:run [^>]*>)((?:<hp:ctrl>(?:(?!<\/hp:ctrl>)[\s\S])*<\/hp:ctrl>)*)<hp:t>[^<]*<hp:tab [^>]*\/><\/hp:t>(<\/hp:run>)/, (_, a, c, z) => (c ? a + c + z : '')).replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${para}"`).replace(/charPrIDRef="(\d+)"/g, (_, id) => `charPrIDRef="${S.char(id, chain(title ? bold : same, size(px * PX)))}"`);
    if (title) return q.replace('<hp:t>', () => `<hp:t>${M.sec}`).replace(/<hp:run charPrIDRef="(\d+)"[^>]*>/, (r) => (sign ? `${r}<hp:t>${sign} </hp:t></hp:run>${r}` : r));
    return sign ? q.replace(/<hp:run charPrIDRef="(\d+)"[^>]*>/, (r, id) => `<hp:run charPrIDRef="${title ? id : S.char(id, thin)}"><hp:t>${sign} </hp:t></hp:run>${r}`) : q;
  });
  for (const x of [M.app, M.dec]) s = s.replaceAll(x, x + M.end);
  // 화면형의 목차: 테두리 상자와, 윗선에 걸친 남색 칸. 윗선이 남색 칸의 가운데를 지나도록 세 줄짜리 표로 짠다
  const tocBox = (x) => {
    const list = tops(x);
    const from = list.findIndex((p) => p.startsWith('<hp:p pageBreak'));
    const to = list.findIndex((p, i) => i > from && p.startsWith('<hp:p pageBreak'));
    const [head, ...items] = list.slice(from, to);
    const NAVY = '#22384C';
    const px = (n) => Math.round(n * PX);
    const pr = (p, k, key) => +new RegExp(key).exec(new RegExp(`<hh:${k}Pr id="${ref(p, k)}"[\\s\\S]*?</hh:${k}Pr>`).exec(S.text)[0])[1];
    const tab = mm(52);
    const side = Math.round((whole - tab) / 2);
    const [pl, pt, pb] = [px(35), px(35.3), px(49)];
    const tallest = items.reduce((a, p) => {
      const h = pr(p, 'char', 'height="(\\d+)"');
      return a + pr(p, 'para', '<hc:prev value="(\\d+)') + h * 1.5 * linesOf(p, (whole - pl * 2) / h);
    }, 0);
    const [h1, h2, h3] = [px(21.7), px(23.6), Math.round(tallest) + pt + pb];
    const none = `<hp:p paraPrIDRef="${S.para(ref(head, 'para'), tall(1))}" styleIDRef="0"><hp:run charPrIDRef="${S.char(ref(head, 'char'), size(100))}"/></hp:p>`;
    const cell = (col, row, cols, rows, w, h, sides, inside, look = same, pad = [0, 0, 0]) => `<hp:tc name="${row === 2 ? '__kordoc_toc' : ''}" header="0" hasMargin="1" protect="0" editable="1" dirty="0" borderFillIDRef="${S.edge(1, chain(...sides.map((k) => line(k, 'SOLID', '0.4', NAVY)), look))}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${row === 2 ? 'TOP' : 'CENTER'}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${inside}</hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${cols}" rowSpan="${rows}"/><hp:cellSz width="${w}" height="${h}"/><hp:cellMargin left="${pad[0]}" right="${pad[0]}" top="${pad[1]}" bottom="${pad[2]}"/></hp:tc>`;
    const rest = whole - tab - side;
    const table_ = `<hp:tbl id="9300499" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="3" colCnt="3" cellSpacing="0" borderFillIDRef="1" noAdjust="1"><hp:sz width="${whole}" widthRelTo="ABSOLUTE" height="${h1 + h2 + h3}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="0" right="0" top="0" bottom="0"/>`
      + `<hp:tr>${cell(0, 0, 1, 1, side, h1, [], none)}${cell(1, 0, 1, 2, tab, h1 + h2, ['left', 'right', 'top', 'bottom'], head.replace(' pageBreak="1"', ''), fillIn(NAVY))}${cell(2, 0, 1, 1, rest, h1, [], none)}</hp:tr>`
      + `<hp:tr>${cell(0, 1, 1, 1, side, h2, ['left', 'top'], none)}${cell(2, 1, 1, 1, rest, h2, ['right', 'top'], none)}</hp:tr>`
      + `<hp:tr>${cell(0, 2, 3, 1, whole, h3, ['left', 'right', 'bottom'], items.join(''), same, [pl, pt, pb])}</hp:tr></hp:tbl>`;
    const a = x.indexOf(head);
    const b = x.indexOf(items.at(-1), a) + items.at(-1).length;
    return `${x.slice(0, a)}<hp:p pageBreak="1" paraPrIDRef="${S.para(ref(head, 'para'), chain(left, gap(px(12.4), 0), tall(1)))}" styleIDRef="0"><hp:run charPrIDRef="${S.char(ref(head, 'char'), size(100))}">${table_}</hp:run></hp:p>${x.slice(b)}`;
  };
  const body = chain(left, flat(0), tall(V.lh));
  const pg = s.match(/<hp:pagePr [^>]*width="(\d+)"[\s\S]*?left="(\d+)" right="(\d+)"/);
  const whole = pg[1] - pg[2] - pg[3];
  const deep = Math.max(1, Math.ceil((wide(m.title) * 2800) / whole)); // 표지 제목의 줄 수
  if (paper) {
    // 색과 음영 없이 굵기, 크기, 간격, 가는 검정 선으로 층을 드러낸다
    // 표는 좌우를 트고, 안쪽 선은 회색으로 가늘게 둔다
    S.all((h) => h.replace(/<hc:fillBrush>[\s\S]*?<\/hc:fillBrush>/g, '').replace(/(<hh:(?:left|right)Border type=")SOLID(" width="0\.4 mm")/g, '$1NONE$2').replace(/(<hh:\w+Border type="SOLID" width="0\.12 mm" color=")#000000/g, '$1#999999').replace(/type="DOUBLE_SLIM" width="0\.5 mm"/g, 'type="SOLID" width="0.4 mm"'));
    const black = '#000000';
    dress(M.cap, chain(left, flat(0), gap(V.gt * PX, 300), tall(1.6), stick), size(V.un * PX));
    s = s.replaceAll(M.band, M.band + M.end + M.ul);
    dress(M.band, chain(left, flat(0), gap(V.ct * PX, 0), tall(1.4), stick, rule(black, {bottom: 0})), chain(bold, size(V.band * PX)));
    dress(M.by, chain(right, gap(1070, V.gb * PX), tall(1.5)), size(V.by * PX));
    dress(M.lead, chain(body, gap(0, 0)), size(V.o * PX));
    dress(M.app, chain(body, gap(14 * PX, 0)), size(V.o * PX));
    dress(M.app2, chain(body, flat(Math.round(wide('붙임  ') * V.o * PX)), gap(0, 0)), size(V.o * PX));
    const h1 = find(new RegExp(`<hp:t>${esc(m.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<`));
    s = s.replace(h1, () => h1.replace(/paraPrIDRef="(\d+)"/, (_, id) => `paraPrIDRef="${S.para(id, full ? rule(black, {...(m.meta['부제'] ? {} : {top: 3788}), bottom: 2663}, '0.5') : chain(gap(0, 30), tall(1.4), rule(black, {bottom: 200})))}"`).replace(/charPrIDRef="(\d+)"/g, (_, id) => `charPrIDRef="${S.char(id, chain(bold, size(full ? 2800 : V.tt * PX)))}"`));
  } else {
    const BLUE = '#0277BD';
    // 표는 화면처럼 세로선 없이 위아래만 굵게, 사이는 가는 회색 선으로 둔다
    S.all((h) => h.replace(/<hh:(left|right)Border type="SOLID" width="0\.(?:4|12) mm"/g, '<hh:$1Border type="NONE" width="0.1 mm"').replace(/type="(?:DOUBLE_SLIM" width="0\.5|SOLID" width="0\.12) mm" color="#000000"/g, 'type="SOLID" width="0.12 mm" color="#777777"'));
    // 제목: 위아래 파란 띠, 부서와 날짜는 오른쪽 아래에
    const [tt, by] = [...s.match(/name="__kordoc_h1"[\s\S]*?<\/hp:tbl>/)[0].matchAll(/borderFillIDRef="(\d+)"/g)].map((x) => x[1]);
    const [thick, color] = full ? ['4.0', '#0080C0'] : ['1.5', BLUE]; // 표지의 제목 칸은 띠를 굵게, 글자를 크게 둔다
    S.fill(tt, chain(line('top', 'SOLID', thick, color), line('bottom', 'SOLID', thick, color)));
    S.fill(by, chain(line('top', 'SOLID', thick, color), line('bottom', 'NONE', '0.1', '#000000')));
    s = s.replace(/name="__kordoc_h1"[\s\S]*?<\/hp:tc>/, (t) => t.replace(/charPrIDRef="(\d+)"/g, (_, id) => `charPrIDRef="${S.char(id, chain(bold, size(full ? 2800 : V.tt * PX)))}"`).replace(/paraPrIDRef="(\d+)"/g, (_, id) => `paraPrIDRef="${S.para(id, tall(1.4))}"`).replace(/(<hp:cellSz width="\d+" height=")\d+/, (_, a) => a + Math.round((full ? 111.8 + 52.2 * deep : V.tt * 1.4 + 23.5) * PX)));
    const dept = esc(`<${m.meta['부서']},`);
    const info = all().find((x) => x.includes(dept) && !x.includes('<hp:tbl'));
    // 한글은 칸 마지막 문단의 아래 간격을 셈에 넣지 않으므로, 부서 줄 위아래의 빈 자리는 칸 높이로 준다
    if (info) s = s.replace(info, () => info.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${S.para(ref(info, 'para'), chain(right, gap(9 * PX, 0), tall(1.5)))}"`).replace(/charPrIDRef="(\d+)"/g, (_, id) => `charPrIDRef="${S.char(id, size(V.by * PX))}"`));
    if (info) s = s.slice(0, s.indexOf(dept)) + s.slice(s.indexOf(dept)).replace(/(<hp:cellSz width="\d+" height=")\d+/, (_, a) => a + Math.round((V.gb * 2 + V.by * 1.5 - 5) * PX)); // 표 바깥 여백만큼 뺀다
    // 요약 상자는 화면처럼 회색 바탕에 가는 테두리
    if (m.sum) {
      const box = s.match(/name="__kordoc_summary"[\s\S]*?borderFillIDRef="(\d+)"/)[1];
      const sp = find(new RegExp(M.sum));
      const sc = ref(sp, 'char');
      const one = S.char(sc, chain(thin, size(V.sum * PX)));
      const two = S.char(sc, chain(bold, size(V.sum * PX)));
      const words = noTags(m.sum.s).split('**').map((t, i) => t && `<hp:run charPrIDRef="${i % 2 ? two : one}"><hp:t>${esc(t)}</hp:t></hp:run>`).join('');
      const para = S.para(ref(sp, 'para'), chain(left, tall(1.5), (p) => p.replace(/(<hc:(?:left|right) value=")\d+/g, '$10')));
      s = s.replace(sp, () => sp.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${para}"`).replace(/<hp:run [\s\S]*<\/hp:run>/, () => words));
      S.fill(box, chain(paint('#EFEFEF'), ...['left', 'right', 'top', 'bottom'].map((x) => line(x, 'SOLID', '0.25', '#333333'))));
      // 상자 안쪽 여백
      s = s.replace(/(name="__kordoc_summary"[\s\S]*?)hasMargin="0"([\s\S]*?)<hp:cellMargin [^>]*\/>/, '$1hasMargin="1"$2<hp:cellMargin left="975" right="975" top="975" bottom="975"/>');
    }
    // 장 제목 띠의 글자
    s = s.replace(/<hp:tbl (?:(?!<\/hp:tbl>)[\s\S])*?name="__kordoc_h2"[\s\S]*?<\/hp:tbl>/g, (t) => t.replace(/charPrIDRef="(\d+)"/g, (_, id) => `charPrIDRef="${S.char(id, chain(bold, size(V.band * PX)))}"`));
    // 단위 줄은 작게 오른쪽으로, 표·그림 이름은 왼쪽에
    dress(M.unit, chain(right, gap(V.gt * PX, 300), tall(1.5), stick), size(V.un * PX));
    dress(M.name, chain(left, flat(0), gap(V.gt * PX, 300), tall(1.5), stick), size(V.un * PX));
    dress(M.app, chain(body, gap(V.gs * PX, 0), tall(1.5)), size(V.ap * PX));
    dress(M.app2, chain(body, flat(Math.round(wide('붙임 ') * V.ap * PX)), gap(0, 0), tall(1.5)), size(V.ap * PX));
    // 붙임 제목: 장 제목 띠를 화면의 상자(왼쪽 남색 칸에 번호)로 바꾼다
    tops(s).filter((p) => p.includes(M.ah)).forEach((p, i) => {
      const label = `붙임${m.atts.length > 1 ? ` ${i + 1}` : ''}`;
      const w = +p.match(/<hp:sz width="(\d+)"/)[1];
      const wide_ = [Math.round((wide(label) * 20 + 36) * PX), 14 * PX];
      wide_.push(w - wide_[0] - wide_[1]);
      const sides = [['left', 'right', 'top', 'bottom'], ['top', 'bottom'], ['right', 'top', 'bottom']];
      let k = 0;
      const box = p.replace(/<hp:tc [\s\S]*?<\/hp:tc>/g, (c) => {
        const at = k++;
        return (at ? c : c.replace(/<hp:t>[^<]*/, `<hp:t>${label}`))
          .replace(/borderFillIDRef="(\d+)"/, (_, id) => `borderFillIDRef="${S.edge(at ? 1 : id, chain(...sides[at].map((x) => line(x, 'SOLID', '0.4', '#22384C'))))}"`)
          .replace(/<hp:cellSz [^>]*\/>/, `<hp:cellSz width="${wide_[at]}" height="${46 * PX}"/>`)
          .replace(/charPrIDRef="(\d+)"/g, (_, id) => `charPrIDRef="${S.char(id, chain(bold, size(1500)))}"`)
          // 이름 칸의 오른쪽 여백도 화면과 같게 둔다. 좁으면 긴 이름의 줄이 다른 곳에서 바뀐다
          .replace(at === 2 ? /hasMargin="\d"([\s\S]*?<hp:cellMargin [^>]*right=")\d+/ : /$^/, (_, x) => `hasMargin="1"${x}${Math.round(17.5 * PX)}`);
      }).replace(/(<hp:sz [^>]*height=")\d+/, `$1${46 * PX}`);
      s = s.replace(p, () => fresh(box));
    });
    // 표 이름 옆의 단위는 오른쪽 끝에 둔다
    S.all((h) => h.replace(/(<hh:tabProperties itemCnt=")\d+(">[\s\S]*?)(\s*<\/hh:tabProperties>)/, '$13$2<hh:tabPr id="2" autoTabLeft="0" autoTabRight="1"/>$3'));
    s = s.replace(PARA, (p) => {
      if (!p.includes(M.far)) return p;
      const said = p.replace(/<[^>]+>/g, '').replace(MARKS, '');
      const rest = Math.max(1000, Math.round(whole - (wide(said) + 0.6) * V.un * PX));
      return p.replace(/paraPrIDRef="(\d+)"/, (_, id) => `paraPrIDRef="${S.para(id, (x) => x.replace(/tabPrIDRef="\d+"/, 'tabPrIDRef="2"'))}"`)
        .replace(new RegExp(`(<hp:run [^>]*>)<hp:t>\\s*${M.far}`), (_, r) => `${r}<hp:t><hp:tab width="${rest}" leader="0" type="2"/></hp:t></hp:run>${r}<hp:t>`);
    });
  }
  // 표: 글자 크기, 줄 간격, 칸 여백, 열 폭을 화면과 같게 둔다
  let nth = 0;
  s = s.replace(/<hp:tbl (?:(?!<\/hp:tbl>)[\s\S])*?__kordoc_[\s\S]*?<\/hp:tbl>/g, (t) => {
    const w = +t.match(/<hp:sz width="(\d+)"/)[1];
    if (/__kordoc_(h1|summary)/.test(t)) return t.replaceAll(`width="${w}"`, `width="${whole}"`);
    return t.replace(`<hp:sz width="${w}"`, `<hp:sz width="${whole}"`).replace(/([\s\S]*<hp:cellSz width=")(\d+)/, (_, a, c) => a + (+c + whole - w));
  });
  s = s.replace(/(<hp:p [^>]*paraPrIDRef=")(\d+)("[^>]*><hp:run charPrIDRef=")(\d+)("[^>]*>)(<hp:tbl [\s\S]*?<\/hp:tbl>)/g, (all_, a, pid, b, cid, c, t) => {
    if (t.includes('__kordoc_')) return all_;
    const w = +t.match(/<hp:sz width="(\d+)"/)[1];
    const id = tabs[nth++];
    const pad = Math.round((tight[id] || V.cell) * PX);
    const rows = t.match(/<hp:tr>[\s\S]*?<\/hp:tr>/g);
    const n = rows[0].match(/<hp:tc /g).length;
    const share = cols[id]?.length === n ? cols[id] : [...rows[0].matchAll(/<hp:cellSz width="(\d+)"/g)].map((x) => (x[1] / w) * 100);
    const at = share.map((x) => Math.round((x * whole) / 100));
    at[n - 1] = whole - at.slice(0, -1).reduce((x, y) => x + y, 0);
    let high = 0;
    let tallest = 0;
    // 글이 긴 열은 화면처럼 왼쪽에 맞춘다
    const said = rows.map((r) => r.match(/<hp:tc [\s\S]*?<\/hp:tc>/g).map((x) => free(x.replace(/<[^>]+>/g, ''), false).trim()));
    const long = at.map((_, j) => wordy(said.slice(1).map((r) => r[j])));
    const out = rows.map((r, i) => {
      const cells = r.match(/<hp:tc [\s\S]*?<\/hp:tc>/g);
      // 칸마다 몇 줄이 되는지 어절 단위로 세어 줄 높이를 잡는다
      const lines = Math.max(...cells.map((x, j) => linesOf(x, (at[j] - 12 * PX) / (V.tb * PX))));
      // 1px은 줄 사이의 선. 한글의 종이는 화면의 쪽보다 0.5mm 높다. 표가 끊긴 줄을 그만큼 높여, 화면에서 넘어간 다음 줄이 앞쪽에 들지 않게 한다
      const h = Math.round((lines * V.tb * V.lt + 1) * PX + pad * 2 + (cuts[id]?.slice(0, -1).includes(i) ? mm(0.5) : 0));
      high += h;
      tallest = Math.max(tallest, h);
      return `<hp:tr>${cells.map((x, j) => x
        .replace(/borderFillIDRef="(\d+)"/, (y, id) => (i && !j && !paper ? `borderFillIDRef="${S.edge(id, (b) => b.replace('</hh:borderFill>', '<hc:fillBrush><hc:winBrush faceColor="#F2F2F2" hatchColor="#000000" alpha="0"/></hc:fillBrush></hh:borderFill>'))}"` : y))
        .replace('hasMargin="0"', 'hasMargin="1"')
        .replace(/<hp:cellMargin [^>]*\/>/, `<hp:cellMargin left="450" right="450" top="${pad}" bottom="${pad}"/>`)
        .replace(/<hp:cellSz [^>]*\/>/, `<hp:cellSz width="${at[j]}" height="${h}"/>`)
        .replace(/paraPrIDRef="(\d+)"/g, (_, y) => `paraPrIDRef="${S.para(y, chain(i && long[j] ? left : center, tall(V.lt), hang(0, 0)))}"`)
        .replace(/charPrIDRef="(\d+)"/g, (_, y) => `charPrIDRef="${S.char(y, chain(!i || !j ? bold : same, size(V.tb * PX)))}"`)).join('')}</hp:tr>`;
    });
    const first = t.indexOf('<hp:tr>');
    // 표는 줄 사이에서만 나뉜다(TABLE). 줄 하나가 한 쪽보다 길 때만 칸 안에서도 나뉘게 한다(CELL)
    const table_ = (t.slice(0, first) + out.join('') + t.slice(t.lastIndexOf('</hp:tr>') + 8)).replace('pageBreak="CELL"', tallest > mm(297 - mt - mb) ? 'pageBreak="CELL"' : 'pageBreak="TABLE"').replace(/<hp:sz width="\d+"([^>]*?)height="\d+"/, `<hp:sz width="${whole}"$1height="${high}"`).replace(/(<hp:outMargin [^>]*bottom=")\d+/, '$10');
    // 표가 매달린 빈 줄은 1포인트로 줄인다. 표 아래 간격은 뒤에 이어지는 것을 보고 맨 끝에서 준다
    return `${a}${S.para(pid, chain(gap(0, 0), tall(1)))}${b}${S.char(cid, size(100))}${c}${table_}${cuts[id]?.length > 1 ? M.long : ''}`;
  });
  if (full) {
    const mid = chain(center, flat(0));
    // 표지의 자리(px, 본문 맨 위에서): 제목 띠 143.6, 날짜는 띠에서 26mm 아래, 부서는 쪽 아래에 붙인다
    const put = (mark, up, px, look, down = 0) => dress(mark, chain(mid, gap(Math.round(up * PX), 0), tall(1), lift(down)), chain(look, size(px * PX)));
    const sub = m.meta['부제'] ? 48.9 : 0; // 부제 줄 30, 제목과의 사이 18.9
    const orgs = ['기관', '부서'].filter((k) => m.meta[k]);
    const [org, dept] = [paper ? 26 : 30, 24]; // 기관이 없으면 부서를 기관의 크기로 쓴다
    const last = org * 1.5 + (orgs.length > 1 ? dept * 1.5 : 0);
    const box = (paper ? 86 : 127) + 52.2 * deep + sub;
    // 한글은 문단 위 간격까지 테두리 안에 넣는다. 서면형 제목 위의 간격은 앞 문단의 아래에 둔다
    const lift = (n) => (p) => (paper ? p.replace(/(<hc:next value=")-?\d+/, `$1${Math.round(n * PX)}`) : p);
    put(M.blank, 0, 4 / 3, thin, sub ? 190.9 : 192.7);
    put(M.day, 98.3 + 5.5 + (paper ? 35.5 : 7.6), 22, thin);
    put(M.org, 903.5 - last + org / 4 - (143.6 + box + 98.3 + 27.5), org, chain(bold, loose(14)));
    // 화면의 부서 줄은 기관 줄의 간격(px)을 물려받는다. 글자가 작으니 비율로는 더 벌어진다(화면형 18%, 서면형 15%)
    put(M.org2, (org + dept) / 4, dept, chain(bold, loose(Math.round((14 * org) / dept))));
    const name = tops(s).find((p) => p.includes(esc(m.title)) && !p.includes(M.sub));
    const place = gap(paper ? 0 : Math.round((142.3 + 7.6) * PX), 0);
    s = s.replace(name, () => name.replace(/paraPrIDRef="(\d+)"/, (_, id) => `paraPrIDRef="${S.para(id, paper ? chain(place, tall(1.4)) : chain(place, tall(1)))}"`).replace(/charPrIDRef="(\d+)"/, (_, id) => `charPrIDRef="${paper ? id : S.char(id, size(100))}"`)
      .replace(/(<hp:outMargin [^>]*bottom=")\d+/, '$10')
      // 부서 줄이 놓이던 아래 칸은 표지에서 비어 있으므로 뺀다
      .replace(/<hp:tr>(?:(?!<hp:tr>)[\s\S])*<\/hp:tr>(?=<\/hp:tbl>)/, '').replace('rowCnt="2"', 'rowCnt="1"').replace(/(<hp:(?:sz|cellSz) [^>]*height=")\d+/g, `$1${Math.round((box - 15.2) * PX)}`));
    // 부제는 화면처럼 두 띠(선) 사이, 제목 바로 위에 둔다
    if (sub && !paper) {
      const said = tops(s).find((p) => p.includes(M.sub));
      s = s.replace(said, '').replace(/name="__kordoc_h1"[\s\S]*?(?=<hp:p )/, (t) => t + said);
    }
    dress(M.sub, chain(mid, gap(0, 21.4 * PX), tall(1.5), paper ? chain(stick, rule('#000000', {top: 3645}, '0.5')) : same), chain(bold, size(1500), paper ? same : ink('#005FA3')));
    dress(M.toc1, paper ? chain(mid, gap(3360, 0), tall(1), rule('#000000', {bottom: 1650}, '0.5')) : chain(mid, gap(0, 0), tall(1)), chain(bold, size(1800), loose(30), paper ? same : ink('#FFFFFF')));
    for (const [k, up] of [['tocf', paper ? 4130 : 0], ['toc', paper ? 1350 : 1950]]) dress(M[k], chain(left, flat(0), gap(up, 0), tall(1.5)), chain(bold, size(paper ? 1400 : 1500)));
    for (const [k, up] of [['toc3', paper ? 600 : 900], ['toc4', 1950]]) dress(M[k], chain(left, flat(0), gap(up, 0), tall(1.5)), chain(thin, size(paper ? 1300 : 1388)));
    dress(M.toc2, chain(left, flat(2250), gap(525, 0), tall(1.5)), chain(thin, size(1300)));
    if (!paper) s = tocBox(s);
  }
  dress(M.dec, chain(left, flat(0), gap(700, 300)), same);
  // 세로 간격. 한글과 화면은 셈이 셋 다르다. 어느 프로그램에서나 화면과 같은 값이 되게 큰 쪽 하나만 골라 한곳에 적는다
  // 1. 화면은 위아래 간격 가운데 큰 쪽만 쓰는데, 한글은 둘을 더하고 표(자리 차지) 아래에서는 다음 문단의 간격을 없앤다
  // 2. 한글은 새 쪽 맨 위에서도 문단 위 간격을 띄운다
  // 3. 줄 간격을 화면은 글자 위아래로 나누고 한글은 아래에 몰아 준다. 글과 글 사이는 같지만 표·그림·쪽 끝과 만나는 곳은 그 절반만큼 다르다
  const shape = (p, k) => new RegExp(`<hh:${k}Pr id="${ref(p, k)}"[\\s\\S]*?</hh:${k}Pr>`).exec(S.text)[0];
  const upOf = (p) => +(/<hc:prev value="(-?\d+)/.exec(shape(p, 'para'))?.[1] || 0);
  const half = (p) => (/<hp:(?:tbl|pic) /.test(p) ? 0 : Math.round(((/<hh:lineSpacing [^>]*?value="(\d+)/.exec(shape(p, 'para'))[1] / 100 - 1) / 2) * /height="(\d+)"/.exec(shape(p, 'char'))[1]));
  const repara = (p, edit) => p.replace(/paraPrIDRef="(\d+)"/, (_, id) => `paraPrIDRef="${S.para(id, edit)}"`);
  const above = (n) => (p) => p.replace(/(<hc:prev value=")-?\d+/, `$1${Math.max(0, Math.round(n))}`);
  const below = (n) => (p) => p.replace(/(<hc:next value=")-?\d+/, `$1${n}`);
  const outer = (t, n) => t.replace(/(<hp:outMargin [^>]*bottom=")\d+/, `$1${Math.max(0, Math.round(n))}`);
  const kindOf = (p) => (p.includes('__kordoc_h2') ? 'band' : p.includes('__kordoc_') ? '' : p.includes('<hp:tbl ') ? 'table' : p.includes('<hp:pic ') ? 'pic' : '');
  const was = tops(s);
  const flow = [...was];
  // 쪽 나누기도 화면과 같게: 한 문단은 쪽 사이에서 가르지 않고, 짧은 절은 통째로 넘긴다(pages.mjs와 같은 기준)
  const page = +/<hp:pagePr [^>]*height="(\d+)"/.exec(s)[1] - mm(mt + mb);
  const rise = (p) => upOf(p) + (half(p)
    ? Math.ceil((wide(free(p.replace(/<[^>]+>/g, '').replace(MARKS, ''), false)) * +/height="(\d+)"/.exec(shape(p, 'char'))[1]) / (whole - /<hc:left value="(-?\d+)/.exec(shape(p, 'para'))[1])) * (2 * half(p) + +/height="(\d+)"/.exec(shape(p, 'char'))[1])
    : +(/<hp:sz [^>]*height="(\d+)"/.exec(p)?.[1] || 0));
  const cut = (p) => !p || [M.sec, M.end, M.att].some((x) => p.includes(x)) || p.startsWith('<hp:p pageBreak') || kindOf(p) === 'band';
  was.forEach((p, i) => {
    if (half(p)) flow[i] = repara(flow[i], (x) => x.replace('keepLines="0"', 'keepLines="1"'));
    if (!p.includes(M.sec)) return;
    let z = i + 1;
    while (!cut(was[z])) z++;
    if (was.slice(i, z).reduce((a, x) => a + rise(x), 0) < page * 0.25) for (let k = i; k < z - 1; k++) flow[k] = repara(flow[k], stick);
  });
  flow.forEach((p, i) => (flow[i] = (p.includes(M.turn) ? fresh(p).replace(M.turn, '') : p).replace(M.sec, '').replace(M.end, '').replace(M.ul, '').replace(M.long, '')));
  const day = flow.findIndex((p) => p.startsWith('<hp:p pageBreak')); // 풀버전은 목차까지 따로 짠다
  flow.forEach((_, i) => {
    if (full && i <= day) return;
    const kind = kindOf(flow[i]);
    const next = flow[i + 1];
    // 서면형 장·붙임 제목의 밑줄 아래. 한글은 이 문단의 아래 간격을 밑줄 안쪽에 넣으므로 다음 문단의 위 간격으로 준다
    if (was[i].includes(M.ul) && next && !next.startsWith('<hp:p pageBreak')) flow[i + 1] = repara(next, above(1.2 * PX + Math.max(6 * PX, upOf(next)) + half(next)));
    if (!i || flow[i].startsWith('<hp:p pageBreak') || flow[i].includes(M.att)) flow[i] = repara(flow[i], above(half(flow[i])));
    if (!next) return;
    // 다음 문단이 새 쪽을 열면 '다음 문단과 함께'를 푼다. 두 가지가 부딪히면 이 문단만 한 쪽을 차지한다
    if (next.startsWith('<hp:p pageBreak') || next.includes(M.att)) flow[i] = repara(flow[i], (x) => x.replace('keepWithNext="1"', 'keepWithNext="0"'));
    if (['table', 'pic'].includes(kindOf(next)) && half(flow[i])) {
      const letter = +/height="(\d+)"/.exec(shape(flow[i], 'char'))[1];
      flow[i] = repara(flow[i], chain(below(0), tall(1 + (half(flow[i]) + (paper ? 0 : 5 * PX)) / letter)));
    }
    if (next.startsWith('<hp:p pageBreak') || next.includes(M.att)) return;
    if (flow[i].includes('__kordoc_summary')) flow[i] = outer(flow[i], 75);
    if (!kind && flow[i].includes('<hp:tbl ')) flow[i + 1] = repara(next, above(upOf(next) + half(next))); // 제목 띠와 요약 상자 아래
    if (!kind) return;
    const room = Math.max((kind === 'band' ? (flow[i].includes(M.ah) ? 14 : 6) : V.gb) * PX, upOf(next)) + half(next);
    // 표 아래 간격은 표의 바깥 여백으로 둔다. 다만 한글은 표가 나뉘는 쪽마다 그 여백을 비워 화면보다 한 줄 먼저 넘긴다.
    // 두 쪽에 걸친 표는 여백을 두지 않고, 아래에 그만큼 높은 빈 줄을 넣는다(다음 문단의 위 간격은 표 바로 아래에서만 사라진다)
    if (kind === 'table' && was[i].includes(M.long)) flow[i] += `<hp:p paraPrIDRef="${ref(flow[i], 'para')}" styleIDRef="0"><hp:run charPrIDRef="${S.char(ref(flow[i], 'char'), size(Math.max(100, room - upOf(next))))}"/></hp:p>`;
    else if (kind === 'table') flow[i] = outer(flow[i], room - 100);
    else flow[i] = kind === 'band' ? outer(flow[i], 0) : repara(flow[i], chain(gap(0, 0), tall(1)));
    flow[i + 1] = repara(next, above(kind === 'table' ? 0 : room));
  });
  let at = 0;
  s = flow.reduce((a, p, i) => {
    const from = s.indexOf(was[i], at);
    const out = a + s.slice(at, from) + p;
    at = from + was[i].length;
    return out;
  }, '') + s.slice(at);
  // 글머리 뒤는 탭 대신 한 칸(탭은 프로그램마다 폭이 다르다)
  // 숫자와 단위를 붙여 두는 빈칸도 보통 빈칸으로 바꾼다. 화면과 줄이 달라진다
  s = s.replace(/<hp:tab width="\d+" leader="0" type="1"\/>|<hp:nbSpace\/>/g, ' ');
  // 어절을 쪼개지 않으므로 양쪽 맞춤이면 글자 사이가 벌어진다. 왼쪽 맞춤으로 둔다
  S.all((h) => h.replace(/<hh:paraPr [\s\S]*?<\/hh:paraPr>/g, (p) => (/horizontal="JUSTIFY"/.test(p) && /BREAK_WORD/.test(p) ? left(p) : p)));
  // 모든 글자를 함초롬돋움 하나로 쓰고, 장평을 문서에 담은 키트 글꼴의 폭에 맞춘다(face.mjs). 빈칸도 글꼴의 폭을 쓴다
  S.all((h) => h
    .replace(/(<hh:fontface lang="\w+" fontCnt=")\d+("[^>]*>)[\s\S]*?(<\/hh:fontface>)/g, `$11$2<hh:font id="0" face="${HWP_FACE}" type="TTF" isEmbedded="0"/>$3`)
    .replace(/<hh:charPr [\s\S]*?<\/hh:charPr>/g, (c) => c
      .replace('useFontSpace="0"', 'useFontSpace="1"')
      .replace(/<hh:fontRef [^>]*\/>/, (x) => x.replace(/="\d+"/g, '="0"'))
      .replace(/<hh:ratio [^>]*\/>/, (x) => x.replace(/(\w+)="\d+"/g, (_, k) => `${k}="${HWP_RATIO[k]}"`))
      .replace(/<hh:spacing [^>]*\/>/, (x) => (LOOSE.some((n) => x.includes(`="${n}"`)) ? x : x.replace(/="-?\d+"/g, '="0"')))));
  // 붙임은 새 쪽에서
  s = s.replace(PARA, (p) => (p.includes(M.att) ? p.replace('<hp:p ', '<hp:p pageBreak="1" ').replace(M.att, '') : p));
  s = s.replaceAll(M.ah, '');
  if (s.includes(ON)) throw new Error('한글 파일에 정리하지 못한 표시가 남았습니다');
  s = s.replace(/<hp:run charPrIDRef="\d+"><hp:t><\/hp:t><\/hp:run>/g, '');
  s = s.split(/(<hp:tc [\s\S]*?<\/hp:tc>)/).map((x, i) => tieSums(x, i % 2 ? Math.min(28, (Number(/<hp:cellSz width="(\d+)"/.exec(x)?.[1]) / PX - 12) / V.tb) : 28)).join('');

  const out = new JSZip();
  out.file('mimetype', await zip.file('mimetype').async('string'), {compression: 'STORE'});
  for (const f of Object.values(zip.files)) {
    if (f.dir || f.name === 'mimetype') continue;
    let body = f.name === 'Contents/header.xml' ? S.text.replace(/<hh:charPr [\s\S]*?<\/hh:charPr>/g, native) : f.name === 'Contents/section0.xml' ? s : await f.async('uint8array');
    if (f.name === 'Preview/PrvText.txt') body = free((await f.async('string')).replace(/(\S+\s*)?\ue030자리\d+,([^\ue031]*)\ue031/g, '$2 '), false).replace(MARKS, '');
    out.file(f.name, body, {createFolders: false});
  }
  return out.generateAsync({type: 'uint8array', compression: 'DEFLATE', compressionOptions: {level: 6}});
}
