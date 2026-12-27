// 편집을 끈 채 열기, 두 번 눌러 고치기, 켠 채로 열리게 고르기(1.9.0). 실행: node test/edit.mjs
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'skill/html-doc-kit/scripts/doc-kit.mjs');
const out = path.join(here, 'out/edit');
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
let bad = 0;
const check = (name, ok, got) => {
  if (!ok) bad++;
  console.log(`${ok ? '통과' : 'FAIL'} ${name}${ok || got === undefined ? '' : `  → ${JSON.stringify(got).slice(0, 400)}`}`);
};
const at = (f) => path.join(out, f);
const kit = (...a) => spawnSync('node', [cli, ...a], {encoding: 'utf-8', cwd: out, env: {...process.env, DOC_KIT_NO_UPDATE: '1'}});
const say = (r) => (r.stdout || '') + (r.stderr || '');
const isOn = (f) => /<script id="dk-book"[^>]*>[^<]*"edit":"on"/.test(fs.readFileSync(at(f), 'utf-8'));

// ── 1. 고르기: 만들기·꺼내기·되돌리기·바꾸기를 거쳐도 이어진다 ──
const body = '# 안내문\n\n첫째 문단의 가운데 낱말을 고칩니다.\n';
const md = (name, front) => fs.writeFileSync(at(`${name}.md`), `---\n${front}\n---\n${body}`);
md('off', 'title: 안내');
md('on', 'title: 안내\nedit: on');
md('ko', '편집: 켬');
md('odd', 'title: 안내\n편집: 아마도');
for (const n of ['off', 'on', 'ko', 'odd']) {
  const r = kit('build', `${n}.md`, '-o', `${n}.html`);
  if (n === 'odd') check('모르는 값은 끈 채로 만들고 알림', !isOn('odd.html') && /편집 값 "아마도"/.test(say(r)), say(r));
}
check('고르지 않으면 표시가 없음', !isOn('off.html'));
check('앞머리 edit: on', isOn('on.html'));
check('앞머리 편집: 켬만 적어도 됨', isOn('ko.html') && !fs.readFileSync(at('ko.html'), 'utf-8').includes('<p>편집: 켬'));
kit('extract', 'on.html', '-o', 'on.body.html');
kit('apply', 'on.body.html', 'on.html', '--no-browser');
check('꺼내고 되돌려도 켠 채', isOn('on.html'));
fs.writeFileSync(at('on.body.html'), fs.readFileSync(at('on.body.html'), 'utf-8').replace(/<meta name="doc-edit"[^>]*>/, ''));
kit('apply', 'on.body.html', 'on.html', '--no-browser');
check('본문 파일에서 표시가 빠져도 원래 파일을 따름', isOn('on.html'));
kit('apply', 'on.body.html', 'on.html', '--edit', 'off', '--no-browser');
check('되돌리면서 끄기', !isOn('on.html'));
let r = kit('ensure', 'on.html', '--edit', 'on', '--no-browser');
check('완성된 파일도 ensure로 바꿈', isOn('on.html') && !/noscript/.test(say(r)), say(r));
fs.copyFileSync(at('on.html'), at('again.html'));
kit('ensure', 'again.html', '--edit', 'on', '--no-browser');
check('이미 같으면 건드리지 않음', fs.readFileSync(at('again.html')).equals(fs.readFileSync(at('on.html'))));
r = kit('build', 'off.md', '-o', 'x.html', '--edit', '켬');
check('잘못 적은 값은 만들기 전에 멈춤', r.status !== 0 && /on, off/.test(say(r)) && !fs.existsSync(at('x.html')), say(r));

const one = fs.readFileSync(path.join(here, 'fixtures/report/one.md'), 'utf-8');
fs.writeFileSync(at('report.md'), one);
fs.writeFileSync(at('reportOn.md'), one.replace('---\n', '---\n편집: 켬\n'));
kit('build', 'report.md', '-o', 'report.html');
r = kit('build', 'reportOn.md', '-o', 'reportOn.html');
check('보고서도 앞머리로 고름', !isOn('report.html') && isOn('reportOn.html'), say(r));
kit('extract', 'reportOn.html', '-o', 'reportOn2.md');
check('꺼낸 원고에 그대로 적힘', /^편집: 켬$/m.test(fs.readFileSync(at('reportOn2.md'), 'utf-8')));
fs.copyFileSync(at('reportOn.html'), at('reportOff.html'));
fs.writeFileSync(at('reportOn2.md'), fs.readFileSync(at('reportOn2.md'), 'utf-8').replace('편집: 켬\n', ''));
kit('apply', 'reportOn2.md', 'reportOff.html', '--no-browser');
check('원고에서 지우면 끈 채로 돌아감', !isOn('reportOff.html'));

// ── 2. 화면 ──
const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#c33"/></svg>')}`;
fs.writeFileSync(at('deck.src.html'), `<!doctype html><meta charset="utf-8"><title>장표</title><style>.slide{width:1920px;height:1080px;position:relative;padding:60px;box-sizing:border-box;background:#fff}.slide h1{font-size:80px;margin:0 0 40px}.slide p{font-size:40px;margin:0 0 30px}</style>
<section class="slide"><h1>두 번 눌러 고치기</h1><p id="t">가나다라마바사아자차카타파하</p><p><a id="in" href="#z">둘째 쪽으로</a></p><details><summary id="sm">접힌 글</summary><p>펼친 글</p></details><label id="lb"><input type="checkbox" id="ck"> 확인함</label><img id="im" src="${PIC}" style="position:absolute;left:1400px;top:300px;width:300px;height:200px"></section>
<section class="slide"><h1 id="z">둘째 쪽</h1><p>끝</p></section>`);
kit('build', 'deck.src.html', '-o', 'deck.html');

const b = await open(1100, 760);
const st = async () => JSON.parse(await b.ev(`JSON.stringify({on:dkKit.state().editing,cls:document.body.classList.contains('dk-editing'),hosts:document.querySelectorAll('[contenteditable=true]').length,btn:document.querySelector('#dk-edit').textContent,pressed:document.querySelector('#dk-edit').getAttribute('aria-pressed'),foot:document.querySelector('.dk-foot').textContent,tip:document.querySelector('.dk-tip')?.textContent||'',index:dkKit.state().index,dirty:dkKit.state().dirty})`));
const go = async (f, clear = true) => {
  const left = b.nav('about:blank');
  await sleep(200);
  await b.send('Page.handleJavaScriptDialog', {accept: true}).catch(() => {}); // 고친 채 떠나느냐고 물으면 그렇다고 한다
  await left;
  await b.nav(at(f));
  if (clear) {
    await b.ev('localStorage.clear();1');
    await b.nav('about:blank');
    await b.nav(at(f));
  }
  await b.until(`document.documentElement.dataset.dkReady==='1'`);
};
const spot = async (sel, dx = 0.5, dy = 0.5) => JSON.parse(await b.ev(`JSON.stringify((()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width*${dx},r.y+r.height*${dy}]})())`));
const twice = async (x, y) => {
  await b.send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
  for (const n of [1, 2]) {
    await b.send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: n});
    await b.send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: n});
  }
  await sleep(120);
};
const off = () => b.ev('dkKit.setEditing(false);1');

await go('deck.html');
let s = await st();
check('편집을 끈 채 열림', !s.on && !s.cls && s.hosts === 0, s);
check('단추와 안내가 켜는 법을 알림', s.btn === '편집 E' && s.pressed === 'false' && /두 번 누르면/.test(s.foot) && /E 편집 켜기/.test(s.foot), s);
check('처음 열 때 고칠 수 있다고 알림', s.tip === '글자를 두 번 누르면 고칠 수 있습니다', s.tip);
check('알림이 누르기를 가로막지 않음', await b.ev(`(()=>{const r=document.querySelector('.dk-tip').getBoundingClientRect();const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !e.closest('.dk-tip')})()`));
check('알림이 저장 파일에 남지 않음', !/class="dk-ui dk-tip|두 번 누르면 고칠 수 있습니다<\/div>/.test(await b.evText('dkKit.cleanHtml()')));
await sleep(5600);
check('알림이 스스로 사라짐', !(await st()).tip);
await go('deck.html', false);
check('다시 열면 알리지 않음', !(await st()).tip);

const clean = await b.evText('dkKit.cleanHtml()');
// 누른 글자 사이에 커서가 놓이는지: '바'의 왼쪽 가장자리 조금 안쪽
const mid = JSON.parse(await b.ev(`JSON.stringify((()=>{const t=document.querySelector('#t').firstChild;const n=t.nodeType===3?t:t.firstChild;const g=document.createRange();g.setStart(n,5);g.setEnd(n,6);const r=g.getBoundingClientRect();return [r.x+r.width*0.2,r.y+r.height/2]})())`));
await twice(...mid);
s = await st();
check('글자를 두 번 누르면 편집이 켜짐', s.on && s.cls && s.hosts > 3 && s.btn === '편집 켜짐 E' && s.pressed === 'true', s);
check('누른 칸에 커서가 있고 낱말이 골라지지 않음', await b.ev(`!!document.activeElement.closest('#t')&&getSelection().isCollapsed`));
await b.type('★');
check('누른 자리에 글자가 들어감', (await b.ev(`document.querySelector('#t').textContent`)) === '가나다라마★바사아자차카타파하', await b.ev(`document.querySelector('#t').textContent`));

await go('deck.html');
await b.ev('dkKit.setEditing(true);dkKit.setEditing(false);1');
check('켰다 끄기만 한 것은 저장 파일에 흔적이 없음', (await b.evText('dkKit.cleanHtml()')) === clean);
await twice(...(await spot('#im')));
s = await st();
check('그림을 두 번 누르면 그림 막대가 나옴', s.on && (await b.ev(`[...document.querySelectorAll('.dk-float button')].some((x)=>x.textContent==='그림 바꾸기'&&x.getClientRects().length>0)`)), s);
await off();
for (const [name, sel] of [['접힌 글 제목', '#sm'], ['입력칸', '#ck'], ['입력칸의 이름', '#lb']]) {
  await twice(...(await spot(sel)));
  check(`${name}을 두 번 눌러도 편집이 켜지지 않음`, !(await st()).on);
}
await twice(...(await spot('.dk-page.dk-active', 0.97, 0.95)));
check('빈 곳을 두 번 눌러도 편집이 켜지지 않음', !(await st()).on);
await twice(...(await spot('#in')));
s = await st();
check('링크는 그대로 옮겨 가고 편집은 꺼진 채', s.index === 1 && !s.on, s);

await go('on.html');
s = await st();
check('켠 채로 고른 문서는 켜진 채 열리고 알리지 않음', s.on && s.hosts > 0 && !s.tip, s);
check('저장해도 고른 것이 남음', /"edit":"on"/.test(await b.evText('dkKit.cleanHtml()')));

// ── 3. 의사결정 보고서 ──
await go('report.html');
s = await st();
check('보고서도 끈 채 열리고 알림', !s.on && /두 번 누르면/.test(s.tip), s);
check('보고서에서도 알림 글자가 흰색', (await b.ev(`getComputedStyle(document.querySelector('.dk-tip')).color`)) === 'rgb(255, 255, 255)');
await twice(...(await spot('.dk-page.dk-active .r-o [data-dk-text]', 0.3)));
s = await st();
check('보고서 글을 두 번 눌러 고침', s.on && (await b.ev(`!!document.activeElement.closest('.r-o,[data-dk-host]')&&getSelection().isCollapsed`)), s);
check('편집을 켜면 알림이 바로 사라짐', !s.tip, s.tip);
await b.type('★');
check('보고서에 친 글이 들어감', (await b.ev(`document.querySelector('.dk-page.dk-active .r-o').textContent.includes('★')`)) && (await st()).dirty);
await go('report.html');
await b.ev(`document.querySelector('.r-bd').click();1`);
await sleep(300);
await b.ev('dkReport.pause();1');
await sleep(100);
await twice(...(await spot('.r-cpt', 0.4)));
await sleep(100);
check('자막을 두 번 눌러 고침', (await st()).on && (await b.ev(`document.activeElement.matches('.r-cpt')&&document.activeElement.isContentEditable`)));
await go('report.html');
await b.ev(`document.querySelector('#r-auto').click();1`);
await sleep(400);
const playing = await b.ev('dkReport.P.on&&dkReport.P.mode==="auto"');
await twice(...(await spot('.dk-page.dk-active .r-o [data-dk-text]', 0.3)));
s = [playing, (await st()).on, await b.ev('dkReport.P.on'), await b.ev('dkReport.P.mode'), await b.ev(`document.querySelector('.r-toast').textContent`)];
check('자동 설명이 도는 동안 두 번 누르면 멈추기만 함', s[0] && !s[1] && !s[2], s);
await sleep(800);
await twice(...(await spot('.dk-page.dk-active .r-o [data-dk-text]', 0.3)));
check('멈춘 뒤 다시 두 번 누르면 고침', (await st()).on);
await go('reportOn.html');
s = await st();
await b.ev(`document.querySelector('.r-bd').click();1`);
await sleep(300);
check('켠 채로 고른 보고서: 설명을 열면 멈춘 채 자막을 고칠 수 있음', s.on && !(await b.ev('dkReport.P.on')) && (await b.ev(`document.querySelector('.r-cpt').isContentEditable`)), s);

// ── 4. 휴대폰 ──
await b.send('Emulation.setTouchEmulationEnabled', {enabled: true});
await b.send('Emulation.setEmulatedMedia', {features: [{name: 'pointer', value: 'coarse'}, {name: 'hover', value: 'none'}]});
await b.send('Emulation.setDeviceMetricsOverride', {width: 393, height: 700, deviceScaleFactor: 2, mobile: true});
await go('off.html');
s = await st();
check('휴대폰에서는 단추를 알림', !s.on && s.tip === "'편집'을 누르면 글자를 고칠 수 있습니다" && /'편집'을 누르면/.test(s.foot), s);
check('알림이 화면 안에 들어옴', await b.ev(`(()=>{const r=document.querySelector('.dk-tip').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height<60})()`));
// 윈도와 안드로이드의 글꼴은 맥보다 넓다(같은 글이 325px와 382px). 맥에서는 두 할 넓게 쳐서 잰다
const foot = JSON.parse(await b.ev(`(()=>{const f=document.querySelector('.dk-foot');const r=document.createRange();r.selectNodeContents(f);return JSON.stringify([r.getBoundingClientRect().width*${process.platform === 'darwin' ? 1.2 : 1},360-32])})()`));
check('좁은 휴대폰에서도 맨 아래 안내 글이 잘리지 않음', foot[0] > 0 && foot[0] <= foot[1], foot);
check("휴대폰 막대의 처음 화면에 '편집'과 '저장'이 보임", await b.ev(`['dk-edit','dk-save'].every((i)=>{const r=document.getElementById(i).getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})`));
await b.ev(`document.querySelector('.dk-page.dk-active p').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));1`);
check('휴대폰에서는 두 번 눌러도 편집이 켜지지 않음', !(await st()).on);
await b.ev(`document.querySelector('#dk-edit').click();1`);
check('휴대폰에서 단추로 켬', (await st()).on);
await b.send('Emulation.setDeviceMetricsOverride', {width: 360, height: 700, deviceScaleFactor: 2, mobile: true});
await go('report.html');
check("휴대폰 보고서는 '더 보기'의 단추를 알림", /'더 보기'의 '편집'을/.test((await st()).tip), await st());
const lines = JSON.parse(await b.ev(`(()=>{const t=document.querySelector('.dk-tip').firstChild;const top=(a,z)=>{const r=document.createRange();r.setStart(t,a);r.setEnd(t,z);return [...new Set([...r.getClientRects()].map((c)=>Math.round(c.top)))]};return JSON.stringify([top(0,t.data.length).length,[...t.data.matchAll(/[^ ]+/g)].filter((m)=>top(m.index,m.index+m[0].length).length>1).map((m)=>m[0])])})()`));
check('두 줄이 되어도 알림이 낱말 가운데서 끊기지 않음', lines[0] === 2 && !lines[1].length, lines);
await b.close();

console.log(bad ? `\n실패 ${bad}개` : '\n모두 통과');
process.exitCode = bad ? 1 : 0;
