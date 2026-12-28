// 휴대폰 시험(1.9.0): 줄여 그린 글자가 따로 커지지 않는다, 눕히면 장표가 화면에 꽉 찬다, 밀어 넘긴다, 사파리에서도 쪽 단위로 인쇄된다
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, SAFARI, sleep} from './lib/cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'phone');
fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(OUT, {recursive: true});
const CLI = path.join(here, '../skill/html-doc-kit/scripts/doc-kit.mjs');
let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fails++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== '' ? '  → ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
};
const build = (name, src, ext = 'md') => {
  const from = path.join(OUT, `${name}.${ext}`);
  fs.writeFileSync(from, src);
  const to = path.join(OUT, `${name}.out.html`);
  execFileSync('node', [CLI, 'build', from, '-o', to, '--no-browser'], {stdio: 'ignore'});
  return to;
};
const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#c33"/></svg>')}`;
const slide = (n) => `<section class="s"><h1>${n}번째 장표</h1><p class="t">작은 글자로 적은 설명입니다. 줄이 바뀌면 아래 표와 겹칩니다.</p>${n === 1 ? `<img src="${PIC}" style="position:absolute;left:900px;top:300px;width:300px;height:200px">` : ''}<footer>꼬리말 ${n}</footer></section>`;
const deck = build('deck', `<!doctype html><meta charset="utf-8"><title>폰 장표</title><style>.s{width:1920px;height:1080px;position:relative;padding:60px;box-sizing:border-box;background:#fff}.s h1{font-size:90px;margin:0}.s .t{font-size:13px;width:460px;margin:20px 0}.s footer{position:absolute;left:60px;bottom:30px;font-size:12px}</style>${[1, 2, 3].map(slide).join('')}`, 'html');
const cells = (a) => `| ${a.join(' | ')} |`;
const wide = Array.from({length: 16}, (_, i) => `아주넓은칸${i}`);
const doc = build('doc', `# 안내문\n\n${'작은 화면에서도 종이에 인쇄한 것과 줄이 같아야 합니다. '.repeat(6)}\n\n${cells(wide)}\n${cells(wide.map(() => '---'))}\n${cells(wide)}\n\n[둘째로](#two)\n\n<details><summary>더 보기</summary><p>${'펼친 글입니다. '.repeat(60)}</p></details>\n\n<!-- page -->\n\n# 둘째 쪽\n\n<span id="two"></span>\n\n${'둘째 쪽 글입니다. '.repeat(20)}\n`);
const report = build('report', fs.readFileSync(path.join(here, 'fixtures/report/one.md'), 'utf-8'));

const LOOK = `JSON.stringify((()=>{const p=document.querySelector('.dk-page.dk-active');const r=p.getBoundingClientRect();const i=p.querySelector('.dk-page-inner');const t=p.querySelector('.t,p');const g=document.createRange();g.selectNodeContents(t);const b=g.getBoundingClientRect();const k=parseFloat(p.style.getPropertyValue('--dk-scale'));return {k,whole:p.classList.contains('dk-whole'),w:r.width,h:r.height,tw:b.width,th:b.height,inner:i.offsetHeight,x:r.x,y:r.y}})())`;
const make = async (W, H, touch) => {
  const b = await open(W, H);
  b.look = async () => JSON.parse(await b.ev(LOOK));
  b.st = async () => JSON.parse(await b.ev(`JSON.stringify({...dkKit.state(),low:document.body.classList.contains('dk-low'),bar:document.querySelector('.dk-controls').getBoundingClientRect().bottom>5,foot:getComputedStyle(document.querySelector('.dk-foot')).display!=='none',iw:innerWidth,ih:innerHeight})`));
  b.go = async (f) => {
    const moved = b.nav(f);
    await sleep(200);
    await b.send('Page.handleJavaScriptDialog', {accept: true}).catch(() => {}); // 고친 채 떠나느냐고 물으면 그렇다고 한다
    await moved;
    for (let i = 0; i < 100 && !(await b.ev(`document.documentElement.dataset.dkReady==='1'`)); i++) await sleep(50);
    await sleep(150);
  };
  b.size = async (w, h) => {
    await b.send('Emulation.setDeviceMetricsOverride', {width: w, height: h, deviceScaleFactor: 2, mobile: true, screenOrientation: w > h ? {type: 'landscapePrimary', angle: 90} : {type: 'portraitPrimary', angle: 0}});
    await sleep(350);
  };
  b.touch = async (x, y, x2 = x, y2 = y) => {
    await b.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
    if (x !== x2 || y !== y2) for (let i = 1; i <= 5; i++) await b.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x + ((x2 - x) * i) / 5, y: y + ((y2 - y) * i) / 5}]});
    await b.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await sleep(350);
  };
  // 아래로 down만큼 움직인 뒤 손을 떼지 않고 옆으로 x2까지 민다
  b.bend = async (x, y, down, x2) => {
    const at = (type, x, y) => b.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
    await at('touchStart', x, y);
    for (let i = 1; i <= 3; i++) await at('touchMove', x, y + (down * i) / 3);
    for (let i = 1; i <= 5; i++) await at('touchMove', x + ((x2 - x) * i) / 5, y + down);
    await at('touchEnd');
    await sleep(350);
  };
  if (touch) {
    await b.send('Emulation.setTouchEmulationEnabled', {enabled: true});
    await b.send('Emulation.setEmulatedMedia', {features: [{name: 'pointer', value: 'coarse'}, {name: 'hover', value: 'none'}]});
    await b.size(W, H);
  }
  return b;
};

// ── 1. 줄여 그린 글자 ── 사파리는 9px보다 작아진 글자를 9px로 키운다. 크롬에는 그 한계가 없어, 한계가 있다고 답하게 하고 쪽을 통째로 줄여 그리는지와 그린 결과를 본다
{
  const plain = await make(393, 612, true);
  const nine = await make(393, 612, true);
  await nine.send('Page.addScriptToEvaluateOnNewDocument', {source: SAFARI});
  for (const [n, f] of [['장표', deck], ['문서', doc]]) {
    await plain.go(f);
    await nine.go(f);
    const a = await plain.look();
    await nine.ev('dkKit.setEditing(true)');
    const on = await nine.look();
    await nine.ev('dkKit.setEditing(false)');
    const off = await nine.look();
    check(`${n}: 글자를 키우는 브라우저에서는 쪽을 통째로 줄여 그림`, on.whole && !a.whole, [on.whole, a.whole]);
    // 줄 수와 폭이 1배로 앉힌 것과 같아야 한다
    const full = JSON.parse(await nine.ev(`JSON.stringify((()=>{const d=document.querySelector('#dk-document');d.classList.add('dk-measuring');const p=document.querySelector('.dk-page.dk-active');const g=document.createRange();g.selectNodeContents(p.querySelector('.t,p'));const b=g.getBoundingClientRect();const r=[b.width,b.height,p.getBoundingClientRect().height];d.classList.remove('dk-measuring');return r})())`));
    const same = (v) => Math.abs(v.tw / v.k - full[0]) < 2 && Math.abs(v.th / v.k - full[1]) < 2 && Math.abs(v.h / v.k - full[2]) < 3;
    check(`${n}: 편집을 켜고 본 글이 1배로 앉힌 글과 같은 자리`, same(on), [on, full]);
    check(`${n}: 편집을 꺼도 글자와 줄이 그대로`, same(off) && off.tw === on.tw && off.th === on.th, [off, full]);
  }
  // 고치면 쪽 높이가 따라 늘고, 저장본에는 흔적이 남지 않는다
  await nine.go(doc);
  await nine.ev('dkKit.setEditing(true)');
  const was = await nine.look();
  await nine.ev(`(()=>{const p=document.querySelector('.dk-page.dk-active p');p.focus();getSelection().selectAllChildren(p);getSelection().collapseToEnd();document.execCommand('insertText',false,' 덧붙인 글입니다.'.repeat(60))})()`);
  await sleep(400);
  const now = await nine.look();
  check('통째로 줄인 쪽도 글을 더하면 높이가 따라 늚', now.inner > was.inner + 50 && Math.abs(now.h - now.inner * now.k) < 2, [was.h, now.h, now.inner * now.k]);
  await nine.ev(`document.querySelector('.dk-page.dk-active summary').click()`);
  await sleep(400);
  const more = await nine.look();
  check('통째로 줄인 쪽에서 접힌 글을 펼쳐도 높이가 따라 늚', more.inner > now.inner + 50 && Math.abs(more.h - more.inner * more.k) < 2, [now.h, more.h, more.inner * more.k]);
  const saved = await nine.ev('dkKit.cleanHtml()');
  check('저장본에 화면 배율의 흔적이 없음', !/<section[^>]*(dk-whole|--dk-tall|--dk-scale)/.test(saved));
  await nine.ev(`document.querySelector('.dk-page.dk-active a[href="#two"]').click()`);
  await sleep(200);
  check('통째로 줄인 쪽의 링크도 옮겨 감', (await nine.st()).index === 1);
  // 그림을 끈 만큼 옮긴다
  await nine.go(deck);
  const edge = JSON.parse(await nine.ev(`JSON.stringify((()=>{const p=document.querySelector('.dk-active');const i=getComputedStyle(p.querySelector('.dk-page-inner'));return [getComputedStyle(p).backgroundColor,i.backgroundSize,i.backgroundImage]})())`));
  check('통째로 줄인 장표의 가장자리에 흰 바탕이 비치지 않음', edge[0] === 'rgba(0, 0, 0, 0)' && /calc\(100% - 8px\)/.test(edge[1]) && /255, 255, 255/.test(edge[2]), edge);
  const drag = JSON.parse(await nine.ev(`(async()=>{dkKit.setEditing(true);const m=document.querySelector('.dk-active img');const a=m.getBoundingClientRect();const f=(t,x,y)=>(t==='mousedown'?m:document).dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y}));f('mousedown',a.x+5,a.y+5);f('mousemove',a.x+15,a.y+5);f('mousemove',a.x+35,a.y+25);f('mouseup',a.x+35,a.y+25);const b=m.getBoundingClientRect();return JSON.stringify([b.x-a.x,b.y-a.y])})()`));
  check('통째로 줄인 쪽에서 그림이 끈 만큼 옮겨짐', Math.abs(drag[0] - 30) < 1 && Math.abs(drag[1] - 20) < 1, drag);
  await nine.close();
  await plain.close();
}

// ── 2. 눕힌 휴대폰 ──
{
  const b = await make(393, 700, true);
  await b.go(deck);
  check('편집을 끈 채 열림', !(await b.st()).editing);
  await b.ev('dkKit.setEditing(true)');
  let s = await b.st();
  check('세워 보면 막대가 그대로 있고 편집도 그대로', !s.low && s.bar && s.editing, s);
  await b.size(740, 320);
  s = await b.st();
  let v = await b.look();
  check('눕히면 장표가 화면 높이를 꽉 채움', s.low && Math.abs(v.h - s.ih) < 1 && v.y >= -0.5, [v.h, s.ih, v.y]);
  check('눕힌 직후에는 막대와 안내가 겹쳐 보이고 편집은 꺼짐', s.bar && s.foot && !s.editing, s);
  check('안내 글이 휴대폰에 맞음', /누르면/.test(await b.ev(`document.querySelector('.dk-foot').textContent`)));
  await sleep(3700);
  s = await b.st();
  check('막대가 저절로 숨음', !s.bar && !s.foot, s);
  // 옆으로 미는 손짓을 브라우저가 받으면 앞 기록이 있을 때 문서를 떠난다. 윈도의 크롬·엣지는 정말로 떠나 아래에서 걸리고, 그 동작이 없는 맥에서는 막아 두었는지를 본다
  const STAY = `[document.documentElement,document.body].every((e)=>getComputedStyle(e).overscrollBehaviorX==='none')`;
  check('손짓을 하기 전부터 문서를 떠나지 않게 해 둠', await b.ev(STAY));
  await b.touch(500, 160, 250, 165);
  check('왼쪽으로 밀면 다음 쪽', (await b.st()).index === 1);
  await b.touch(250, 160, 500, 165);
  check('오른쪽으로 밀면 이전 쪽', (await b.st()).index === 0);
  await b.touch(400, 100, 420, 250);
  await b.touch(735, 160, 500, 160);
  check('위아래로 밀거나 화면 끝에서 밀면 넘기지 않음', (await b.st()).index === 0);
  await b.ev('dkKit.go(1)');
  await b.touch(5, 160, 250, 160);
  const gone = !(await b.ev('!!window.dkKit'));
  check('화면 왼쪽 끝에서 미는 것은 브라우저의 뒤로 가기로 둠', gone || ((await b.st()).index === 1 && !(await b.ev(STAY))), gone ? '뒤로 감' : '');
  if (gone) {
    // 눕히기 전에 편집을 켜 둔 자리로 되돌린다
    await b.size(393, 700);
    await b.go(deck);
    await b.ev('dkKit.setEditing(true)');
    await b.size(740, 320);
    await sleep(3700);
  }
  await b.ev('dkKit.go(1)');
  await b.bend(250, 100, 24, 500);
  check('아래로 조금 움직인 뒤 오른쪽으로 밀어도 문서에 남음', (await b.ev('!!window.dkKit')) && (await b.ev(STAY)));
  await b.ev('dkKit.toggleRead()');
  await b.touch(250, 160, 500, 165);
  check('이어 읽기에서 오른쪽으로 밀어도 문서에 남음', (await b.ev('!!window.dkKit')) && (await b.ev(STAY)));
  await b.ev('dkKit.toggleRead()');
  await b.ev('dkKit.go(0)');
  if ((await b.st()).bar) await b.touch(370, 160);
  await b.touch(370, 160);
  s = await b.st();
  v = await b.look();
  check('화면을 누르면 막대가 나오고 장표 크기는 그대로', s.bar && Math.abs(v.h - s.ih) < 1, [s.bar, v.h]);
  await b.touch(370, 160);
  check('다시 누르면 숨음', !(await b.st()).bar);
  await b.ev(`document.querySelector('#dk-edit').click()`);
  await sleep(300);
  s = await b.st();
  v = await b.look();
  check('편집을 켜면 막대가 붙박이고 장표가 그 아래에 다 보임', s.editing && s.bar && v.y >= 45 && v.y + v.h <= s.ih + 0.5, v);
  await sleep(4200);
  check('편집하는 동안에는 막대가 숨지 않음', (await b.st()).bar);
  await b.touch(500, 160, 250, 165);
  await b.touch(250, 160, 500, 165);
  check('편집하는 동안에는 밀어도 넘기지 않고 문서에 남음', (await b.st()).index === 0 && (await b.ev(STAY)));
  await b.ev(`dkKit.setEditing(false)`);
  await b.size(393, 700);
  s = await b.st();
  check('세우면 막대와 눕히기 전 편집 상태로 돌아옴', !s.low && s.bar && s.editing, s);
  check('저장본에 눕힌 화면의 흔적이 없음', !/<body[^>]*dk-/.test(await b.ev('dkKit.cleanHtml()')));

  await b.size(740, 320);
  await b.go(doc);
  await sleep(3700);
  s = await b.st();
  check('문서도 눕히면 막대가 숨음', s.low && !s.bar, s);
  const at = JSON.parse(await b.ev(`JSON.stringify((()=>{const t=document.querySelector('.dk-active table').getBoundingClientRect();const p=document.querySelector('.dk-active p').getBoundingClientRect();return [t.y+t.height/2,p.y+p.height/2]})())`));
  const over = await b.ev(`(()=>{const i=document.querySelector('.dk-active .dk-page-inner');return i.scrollWidth-i.clientWidth})()`);
  check('시험 조건: 쪽보다 넓은 표', over > 20, over);
  await b.touch(500, Math.min(at[0], 300), 250, Math.min(at[0], 300));
  check('옆으로 밀어 보는 넓은 표에서는 쪽을 넘기지 않음', (await b.st()).index === 0);
  await b.go(report);
  s = await b.st();
  await b.touch(250, 160, 500, 165);
  check('의사결정 보고서도 오른쪽으로 밀 때 문서에 남음', (await b.ev('!!window.dkKit')) && (await b.ev(STAY)));
  check('의사결정 보고서는 제 배치를 씀', !s.low && !(await b.ev(`document.body.classList.contains('dk-low')`)), s);
  await b.close();

  const pc = await make(740, 320, false);
  await pc.go(deck);
  s = await pc.st();
  check('PC의 낮은 창은 그대로', !s.low && s.bar, s);
  await pc.close();
}

// ── 3. 사파리 인쇄 ── 사파리에만 거는 규칙이라 조건을 풀고 쪽 크기 지정을 뺀 사본을 크롬에서 종이 폭으로 앉혀 본다
{
  const html = fs.readFileSync(deck, 'utf-8');
  check('사파리 인쇄 규칙이 들어 있음', html.includes('@supports (font:-apple-system-body) and (width:1cqw)'));
  const f = path.join(OUT, 'safari.html');
  fs.writeFileSync(f, html.replace('@supports (font:-apple-system-body) and (width:1cqw)', '@supports (width:1cqw)').replace(/<style id="dk-page-sizes">.*?<\/style>/, '<style id="dk-page-sizes"></style>'));
  const b = await make(699, 990, false);
  await b.go(f);
  await b.send('Emulation.setEmulatedMedia', {media: 'print'});
  const paper = async (w) => {
    await b.send('Emulation.setDeviceMetricsOverride', {width: w, height: 900, deviceScaleFactor: 1, mobile: false});
    await sleep(200);
    return JSON.parse(await b.ev(`JSON.stringify([...document.querySelectorAll('.dk-page')].map(p=>{const r=p.getBoundingClientRect();const h=p.querySelector('h1').getBoundingClientRect();const f=p.querySelector('footer').getBoundingClientRect();return [r.width,r.height,h.height,f.bottom-r.top].map(Math.round)}))`));
  };
  const up = await paper(699);
  check('세로 종이: 장표가 종이 폭에 맞게 통째로 줄어듦', up.length === 3 && up.every((r) => r[0] === 699 && r[1] === 393 && r[3] < 393), up);
  const side = await paper(1007);
  check('가로 종이: 장표가 종이 폭에 맞음', side.every((r) => r[0] === 1007 && r[1] === 566), side);
  const pdf = await b.send('Page.printToPDF', {printBackground: true, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.25, marginBottom: 0.25, marginLeft: 0.25, marginRight: 0.25});
  const pages = (Buffer.from(pdf.data, 'base64').toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  check('장표 하나가 종이 한 장', pages === 3, pages);
  await b.close();
}

// ── 4. 다른 사이트 안에서 인쇄 ── 아이폰은 바깥 사이트까지 찍으므로 새 탭에서 열게 한다. 크롬이 아이폰인 척하게 해 본다
{
  const b = await make(393, 700, true);
  await b.send('Page.addScriptToEvaluateOnNewDocument', {source: `const s=CSS.supports.bind(CSS);CSS.supports=(...a)=>a[0]==='-webkit-touch-callout'||s(...a);window.print=()=>{window.printed=(window.printed||0)+1}`});
  await b.go(deck);
  const d = await b.look();
  check('아이폰에서는 줄인 쪽을 언제나 통째로 줄여 그림', d.whole, d);
  await b.ev(`document.querySelector('#dk-print').click()`);
  check('직접 연 문서는 바로 인쇄', (await b.ev('window.printed')) === 1);
  await b.ev(`document.querySelector('#dk-pdf').click()`);
  check('아이폰의 PDF 안내는 공유 단추를 알려 줌', /공유 단추/.test(await b.ev(`document.querySelector('.dk-banner').textContent`)));
  const host = path.join(OUT, 'host.html');
  fs.writeFileSync(host, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><iframe style="width:100%;height:600px;border:0" srcdoc="${fs.readFileSync(deck, 'utf-8').replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe>`);
  await b.nav(host);
  for (let i = 0; i < 100 && !(await b.ev(`document.querySelector('iframe').contentDocument?.documentElement.dataset.dkReady==='1'`)); i++) await sleep(50);
  const IN = `const f=document.querySelector('iframe').contentWindow,d=f.document;`;
  check('주소에 이름이 없으면 문서 제목이 파일 이름', (await b.ev(`(()=>{${IN}return f.dkKit.fileName})()`)) === '폰 장표.html', await b.ev(`(()=>{${IN}return f.dkKit.fileName})()`));
  await b.ev(`(()=>{${IN}f.open=()=>{const t=document.createElement('iframe');t.id='tab';document.body.append(t);return Object.assign(t.contentWindow,{})};d.querySelector('#dk-print').click()})()`);
  await sleep(200);
  check('다른 사이트 안에서는 인쇄하지 않고 새 탭을 권함', /새 탭에서 연 뒤/.test(await b.ev(`(()=>{${IN}return d.querySelector('.dk-banner').textContent})()`)) && !(await b.ev(`(()=>{${IN}return f.printed})()`)));
  const box = JSON.parse(await b.ev(`(()=>{${IN}const r=d.querySelector('.dk-banner').getBoundingClientRect();return JSON.stringify([r.left,r.right,f.innerWidth,...[...d.querySelectorAll('.dk-banner button')].map(e=>e.getBoundingClientRect().right)])})()`));
  check('좁은 화면에서도 안내와 단추가 다 보임', box[0] >= 0 && [box[1], ...box.slice(3)].every((x) => x <= box[2] + 0.5), box);
  await b.ev(`(()=>{${IN}d.querySelector('.dk-modal [data-a=go]').click()})()`);
  await sleep(1200);
  check('새 탭에 문서만 열림', (await b.ev(`document.querySelector('#tab').contentDocument.querySelectorAll('.dk-page').length`)) === 3);
  await b.ev(`(()=>{${IN}f.open=()=>null;d.querySelector('#dk-print').click();d.querySelector('.dk-modal [data-a=go]').click()})()`);
  await sleep(200);
  check('새 탭을 막은 사이트에서는 저장해서 인쇄하라고 알림', /저장/.test(await b.ev(`(()=>{${IN}return d.querySelector('.dk-banner').textContent})()`)));
  await b.close();
}

console.log(fails ? `\n실패 ${fails}개` : '\n모두 통과');
process.exit(fails ? 1 : 0);
