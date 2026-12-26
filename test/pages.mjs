// 쪽 나누기 시험(1.7.1): <main> 안의 <section>을 쪽으로 뗄 때 머리말과 바깥 틀(여백·바탕)을 잃지 않는다
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'pages');
fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(OUT, {recursive: true});
const CLI = path.join(here, '../skill/html-doc-kit/scripts/doc-kit.mjs');
let fails = 0;
let passes = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fails++;
  else passes++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== '' ? '  → ' + extra : ''));
};
const STYLE = '<style>main{max-width:800px;margin:20px auto;padding:40px;background:#fff}</style>';
const ensure = (name, body) => {
  const f = path.join(OUT, name + '.html');
  fs.writeFileSync(f, `<!doctype html><html><head><title>${name}</title>${STYLE}</head><body>${body}</body></html>`);
  execFileSync('node', [CLI, 'ensure', f], {stdio: 'ignore'});
  const out = execFileSync('node', [CLI, 'check', f], {encoding: 'utf8'});
  const html = fs.readFileSync(f, 'utf8');
  const pages = [...html.matchAll(/<section class="dk-page"[\s\S]*?(?=<section class="dk-page"|<\/main>\s*<script|$)/g)].map((m) => m[0]);
  return {out, html, pages, n: Number((/\((\d+)쪽\)/.exec(out) || [])[1])};
};

// 1. 에이전트가 흔히 쓰는 보고서: main 안에 머리말 + 구획 여럿
const r1 = ensure('report', '<main class="paper"><header><h1>3분기 실적 보고서</h1><p>작성: 경영기획팀</p></header><div class="notice">예시 수치입니다</div><section><h2>1. 요약</h2><p>매출</p></section><section><h2>2. 손익</h2><p>이익</p></section><section><h2>3. 계획</h2><p>다음</p></section></main>');
check('머리말이 있는 보고서는 한 쪽으로 둔다', r1.n === 1, r1.out.trim());
check('제목이 첫 쪽 맨 앞에 남는다', r1.pages[0] && r1.pages[0].indexOf('3분기 실적 보고서') < r1.pages[0].indexOf('1. 요약'));
check('바깥 틀(main.paper)이 그대로 남는다', /<main class="paper">/.test(r1.html));

// 2. 구획만 있는 main: 쪽으로 나누되 쪽마다 main 틀을 두른다
const r2 = ensure('sections', '<main class="paper" data-x="1"><section><h1>가</h1><p>일</p></section><section><h1>나</h1><p>이</p></section></main>');
check('구획만 있으면 쪽으로 나눈다', r2.n === 2, r2.out.trim());
check('쪽마다 main 틀(속성까지)을 두른다', (r2.html.match(/<main class="paper" data-x="1"><section/g) || []).length === 2);

// 3. body 바로 아래 구획: 예전처럼 틀 없이 쪽으로
const r3 = ensure('bare', '<section><h1>첫</h1></section><section><h1>둘</h1></section><section><h1>셋</h1></section>');
check('body 바로 아래 구획은 그대로 쪽이 된다', r3.n === 3 && !/<main class/.test(r3.html), r3.out.trim());

// 4. 다시 ensure해도 쪽 수가 그대로(틀을 두른 쪽을 또 두르지 않음)
execFileSync('node', [CLI, 'ensure', path.join(OUT, 'sections.html')], {stdio: 'ignore'});
const again = fs.readFileSync(path.join(OUT, 'sections.html'), 'utf8');
check('다시 ensure해도 틀이 겹치지 않는다', (again.match(/<main class="paper" data-x="1">/g) || []).length === 2);

// 5. 이름(slide·page) 없이 크기만 적은 장표(1.9.0): 쪽 크기로 장표를 알아보고 스타일을 지킨다
const deck = (css, attrs = '') => {
  const f = path.join(OUT, 'deck.html');
  const one = (n) => `<section data-page data-title="쪽${n}"${attrs}><h1>제목 ${n}</h1><table><tr><td>왼쪽 칸</td><td>오른쪽 칸</td></tr></table><footer>바닥글 ${n}</footer></section>`;
  fs.writeFileSync(f, `<!doctype html><html><head><title>장표</title><style>${css}</style></head><body>${one(1)}${one(2)}</body></html>`);
  const log = execFileSync('node', [CLI, 'ensure', f], {encoding: 'utf8'});
  execFileSync('node', [CLI, 'check', f], {stdio: 'ignore'});
  const html = fs.readFileSync(f, 'utf8');
  return {log, html, tag: /<section class="dk-page[^>]*>/.exec(html)[0]};
};
const outer = 'body{background:#1e293b;display:flex;flex-direction:column;align-items:center;gap:28px;padding:28px 0}h1{color:#0a5}table{width:100%}footer{margin-top:auto}';
const box = 'background:#fff;display:flex;flex-direction:column;overflow:hidden;padding:40px';
const d1 = deck(`${outer}section[data-page]{width:1280px;height:720px;${box}}`);
check('크기를 스타일에 적은 장표를 알아본다', /--dk-w:1280px;--dk-h:720px/.test(d1.tag) && !d1.log.includes('스타일을 버리고'), d1.tag);
check('장표에서는 쪽 사이를 띄우던 body 여백을 없앤다', /margin:\s*0;\s*padding:\s*0;\s*gap:\s*0/.test(d1.html));
const d2 = deck(`${outer}section{${box}}`, ' style="width:1280px;height:720px"');
check('크기를 태그에 적은 장표도 알아본다', /--dk-w:1280px;--dk-h:720px/.test(d2.tag) && !d2.log.includes('경고'), d2.log.trim());
const d3 = deck(`${outer}section[data-page]{width:794px;height:1123px;${box}}`);
check('세로로 긴 쪽은 적힌 크기 그대로 둔다', /--dk-w:794px;--dk-h:1123px/.test(d3.tag) && !d3.log.includes('스타일을 버리고'), d3.tag);
const d4 = deck('body{padding:28px 0}section{max-width:900px}');
check('크기를 적지 않은 구획은 예전과 같다', /data-dk-size="auto"/.test(d4.tag) && !/margin:\s*0;\s*padding:\s*0;\s*gap:\s*0/.test(d4.html), d4.tag);

// 6. 쪽 크기를 변수·계산식·인쇄 단위로 적은 문서와 바깥 여백을 둔 문서(1.9.0): 오른쪽도 바닥글도 잘리지 않는다
const b = await open(1440, 900);
const shown = async (name, css, body) => {
  const f = path.join(OUT, `${name}.html`);
  fs.writeFileSync(f, `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title><style>${css}</style></head><body>${body}</body></html>`);
  const log = execFileSync('node', [CLI, 'ensure', f], {encoding: 'utf8'});
  await b.nav(f);
  await sleep(500);
  const r = await b.ev(`(()=>{const p=document.querySelector('.dk-page');const q=p.getBoundingClientRect(),k=q.width/p.offsetWidth;
    const all=[...p.querySelectorAll('.dk-page-inner,.dk-page-inner *')].filter(x=>x.tagName!=='STYLE').map(x=>x.getBoundingClientRect());
    return {w:p.offsetWidth,h:p.offsetHeight,fixed:p.hasAttribute('data-dk-fixed'),right:Math.round(Math.max(...all.map(x=>x.right-q.right))/k),bottom:Math.round(Math.max(...all.map(x=>x.bottom-q.bottom))/k)}})()`);
  const pdf = await b.send('Page.printToPDF', {preferCSSPageSize: true, printBackground: true});
  const sheets = (Buffer.from(pdf.data, 'base64').toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  return {...r, sheets, log};
};
const two = (tag) => [1, 2].map((n) => `<${tag}><h1>제목 ${n}</h1><p class="r">오른쪽 끝</p><footer>바닥글</footer></${tag.split(' ')[0]}>`).join('');
const parts = '.r{position:absolute;right:20px;top:20px;margin:0}footer{position:absolute;left:20px;bottom:0}';
const fits = (r, w, h) => r.w === w && r.h === h && r.right <= 0 && r.bottom <= 0 && r.sheets === 2 && !/경고/.test(r.log);
const page = 'box-sizing:border-box;position:relative;background:#fff';
for (const [name, css, tag, w, h] of [
  ['변수', `:root{--page-w:1280px;--page-h:720px}body{margin:0}.page{width:var(--page-w);height:var(--page-h);${page}}`, 'section class="page"', 1280, 720],
  ['변수안계산', `:root{--u:16px;--w:calc(80*var(--u));--h:calc(var(--w)/16*9)}.slide{width:var(--w);height:var(--h);${page}}`, 'div class="slide"', 1280, 720],
  ['없는변수의기본값', `.page{width:var(--none, 1280px);height:var(--none,calc(700px + 20px));${page}}`, 'section class="page"', 1280, 720],
  ['가로세로비', `section{--w:80rem;width:var(--w);aspect-ratio:16/9;${page}}`, 'section', 1280, 720],
  ['가로A4', `body{margin:0}.page{width:297mm;height:210mm;${page}}`, 'section class="page"', 1123, 794],
  ['세로A4', `body{margin:20px;padding:20px;background:#ccc}.page{width:210mm;min-height:297mm;margin:24px auto;${page}}`, 'section class="page"', 794, 1123],
  ['세로A4구획', `body{margin:0}section{width:210mm;min-height:297mm;margin:0 auto 20px;${page}}`, 'section', 794, 1123],
  ['여백둔장표', `body{margin:28px;background:#ccc}.slide{width:1280px;height:720px;margin:24px auto;${page}}`, 'div class="slide"', 1280, 720],
  ['화면크기장표', `body{margin:20px}.slide{width:100vw;height:100vh;margin:10px 0;${page}}`, 'div class="slide"', 1920, 1080],
]) {
  const r = await shown(name, css + parts, two(tag));
  check(`쪽 크기와 여백: ${name}`, fits(r, w, h), JSON.stringify(r));
}
// box-sizing을 적지 않아 안쪽 여백이 폭에 더해지는 문서. 적은 크기를 여백까지 포함한 용지 크기로 본다
const plainBox = 'position:relative;background:#fff';
for (const [name, css, tag, w, h] of [
  ['여백이더해지는A4', `.page{width:210mm;height:297mm;padding:20mm;${plainBox}}`, 'section class="page"', 794, 1123],
  ['여백이더해지는장표', `body{margin:0}.slide{width:1280px;height:720px;padding:60px 40px;${plainBox}}`, 'div class="slide"', 1280, 720],
  ['여백이더해지는최소높이', `:root{--pad:20mm}section{width:210mm;min-height:297mm;padding:var(--pad) calc(var(--pad) / 2);${plainBox}}`, 'section', 794, 1123],
  ['상속으로정한크기', `html{box-sizing:border-box}*{box-sizing:inherit}.page{width:210mm;height:297mm;padding:20mm;${plainBox}}`, 'section class="page"', 794, 1123],
]) {
  const r = await shown(name, css + parts, two(tag));
  check(`쪽 크기와 여백: ${name}`, fits({...r, w: Math.abs(r.w - w) < 2 ? w : r.w, h: Math.abs(r.h - h) < 2 ? h : r.h}, w, h), JSON.stringify(r));
}
// 가로·격자로 놓는 쪽은 그 배치를 지키고, 넘친 내용은 그대로 알린다
const row = await shown('가로배치', `.page{width:1280px;height:720px;display:flex;gap:40px;${page}}.page>div{flex:1}`, '<section class="page"><div><h1>왼쪽</h1></div><div><h1>오른쪽</h1></div></section>');
const side = await b.ev(`(()=>{const [a,c]=[...document.querySelectorAll('.dk-page h1')].map(x=>x.getBoundingClientRect());return Math.abs(a.top-c.top)<2&&c.left>a.right})()`);
check('flex로 놓은 쪽의 가로 배치를 지킨다', row.w === 1280 && side === true, JSON.stringify({row, side}));
const spill = await shown('넘치는쪽', `.page{width:210mm;height:297mm;padding:20mm;${page}}`, `<section class="page"><h1>긴 쪽</h1>${'<p>줄</p>'.repeat(60)}</section>`);
check('높이를 정한 쪽에서 넘친 내용은 넘쳤다고 알린다', /넘/.test(spill.log), spill.log);
// 줄 높이를 정해 둔다. PC마다 기본 글꼴의 높이가 달라 종이 수가 바뀐다
const grown = await shown('길어지는구획', `section{width:210mm;min-height:297mm;${page}}p{margin:0;line-height:30px}`, `<section><h1>긴 쪽</h1>${'<p>줄</p>'.repeat(60)}</section><section><h1>둘째</h1></section>`);
check('최소 높이만 적은 A4 구획은 내용만큼 길어지고 인쇄에 빈 쪽이 없다', !grown.fixed && grown.h > 1200 && grown.bottom <= 0 && grown.sheets === 3, JSON.stringify(grown));
for (const [name, css] of [['바깥여백', 'body{margin:28px}'], ['한쪽여백', 'body{margin:0 0 0 5%;display:flex;flex-direction:column}']]) {
  const r = await shown(name, `${css}.box{border:2px solid #333;padding:16px}`, '<div class="box"><h1>회의 결과</h1><p>본문</p></div>');
  check(`body의 바깥 여백이 있어도 오른쪽이 잘리지 않는다: ${name}`, r.w === 794 && r.right <= 0 && r.bottom <= 0, JSON.stringify(r));
}
await b.close();

console.log(fails ? `\n실패 ${fails}건 / 통과 ${passes}건` : `\n모두 통과 (${passes}건)`);
process.exit(fails ? 1 : 0);
