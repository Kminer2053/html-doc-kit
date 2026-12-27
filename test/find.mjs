// 찾기 시험(1.5.0): ⌘F/Ctrl+F로 열고, 모든 쪽에서 찾아 칠하고, 쪽을 넘나들며 옮기고, 편집·저장에 흔적을 남기지 않는다
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'find');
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
const build = (name, md, ...args) => {
  fs.writeFileSync(path.join(OUT, name + '.md'), md);
  execFileSync('node', [CLI, 'build', path.join(OUT, name + '.md'), '-o', path.join(OUT, name + '.html'), '--no-browser', ...args], {stdio: 'ignore'});
  return path.join(OUT, name + '.html');
};
// 세 쪽 장표: 1쪽에 1번, 2쪽에 굵게로 쪼개진 낱말 1번, 3쪽에 2번(대문자 섞임)
const deck = build('deck', '---\ntype: slide\n---\n# 첫 쪽\n\n물류 통합을 시작합니다.\n\n---\n# 둘째 쪽\n\n**물류** 통합 결과입니다.\n\n---\n# 셋째 쪽\n\n물류 통합 다음 단계. Logistics 물류 통합.\n\nNotes:\n메모의 물류 통합은 찾지 않는다\n');
const ctrl = 2;
const b = await open(1400, 900, {edit: true});
const ev = b.ev;
// 고친 뒤 다른 문서로 갈 때 뜨는 '나가시겠습니까' 창을 넘긴다
const autoDialog = setInterval(async () => {
  const hit = b.events.findLast((e) => e.method === 'Page.javascriptDialogOpening' && !e.done);
  if (hit) {
    hit.done = true;
    await b.send('Page.handleJavaScriptDialog', {accept: true}).catch(() => {});
  }
}, 50);
const ready = async () => {
  for (let i = 0; i < 100 && !(await ev(`document.documentElement.dataset.dkReady==='1'`)); i++) await sleep(50);
};
const count = () => ev(`document.querySelector('#dk-find-count').textContent`);
const hl = (name) => ev(`CSS.highlights.has('${name}')?CSS.highlights.get('${name}').size:0`);
const idx = () => ev('dkKit.state().index');

await b.nav(deck);
await ready();
check('막대에 찾기 단추', await ev(`!!document.querySelector('#dk-find')&&document.querySelector('#dk-find').textContent==='찾기'`));
await b.key('f', 'KeyF', 70, ctrl);
check('Ctrl+F로 찾기 상자가 열리고 입력칸에 커서', await ev(`!document.querySelector('.dk-find').hidden&&document.activeElement.id==='dk-find-input'`));
await b.type('물류 통합');
await sleep(300);
check('모든 쪽에서 찾음(굵게로 쪼개진 낱말 포함, 메모는 뺌)', (await count()) === '1 / 4' && (await hl('dk-find')) === 4, await count());
check('지금 찾은 곳은 따로 칠함', (await hl('dk-find-now')) === 1);
await b.key('Enter', 'Enter', 13);
check('Enter로 다음 → 다음 쪽으로 넘어감', (await count()) === '2 / 4' && (await idx()) === 1, `${await count()} 쪽 ${await idx()}`);
await b.key('Enter', 'Enter', 13);
await b.key('Enter', 'Enter', 13);
check('셋째 쪽의 두 곳', (await count()) === '4 / 4' && (await idx()) === 2);
await b.key('Enter', 'Enter', 13);
check('끝에서 Enter는 처음으로 돌아감', (await count()) === '1 / 4' && (await idx()) === 0);
await b.key('Enter', 'Enter', 13, 8);
check('Shift+Enter는 거꾸로(처음에서 끝으로)', (await count()) === '4 / 4' && (await idx()) === 2);
await ev(`document.querySelector('.dk-find [data-f=prev]').click()`);
check('↑ 단추도 이전으로', (await count()) === '3 / 4');
check('입력칸에서 친 글자는 단축키가 되지 않음(N 메모·R 읽기)', await (async () => {
  await b.key('n', 'KeyN', 78, 0, 'n');
  await b.key('r', 'KeyR', 82, 0, 'r');
  return !(await ev('dkKit.state().reading')) && (await ev(`document.querySelector('.dk-speaker').hidden`));
})());
await ev(`(()=>{const i=document.querySelector('#dk-find-input');i.value='logistics';i.dispatchEvent(new Event('input'));return 1})()`);
await sleep(300);
check('대소문자를 가리지 않음', (await count()) === '1 / 1');
await ev(`(()=>{const i=document.querySelector('#dk-find-input');i.value='없는낱말';i.dispatchEvent(new Event('input'));return 1})()`);
await sleep(300);
check('없으면 "없음"과 빨간 입력칸', (await count()) === '없음' && (await ev(`document.querySelector('.dk-find').classList.contains('dk-none')`)) && (await hl('dk-find')) === 0);
await ev(`(()=>{const i=document.querySelector('#dk-find-input');i.value='물류 통합';i.dispatchEvent(new Event('input'));return 1})()`);
await sleep(300);
// 편집: 첫 쪽 문단 끝에 같은 낱말을 더 치면 다시 센다
await ev('dkKit.go(0)');
await ev(`(()=>{const h=[...document.querySelectorAll('.dk-page.dk-active [data-dk-host]')].find(h=>h.innerText.includes('시작합니다'));h.focus();const r=document.createRange();r.selectNodeContents(h);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);return 1})()`);
await b.type(' 물류 통합 추가');
await sleep(500);
check('글자를 고치면 다시 셈', /\/ 5$/.test(await count()) && (await hl('dk-find')) === 5, await count());
check('저장 내용에 찾기 상자가 없고 고친 글은 있음', await ev(`(()=>{const d=new DOMParser().parseFromString(dkKit.cleanHtml(),'text/html');return !d.querySelector('.dk-find,#dk-find,#dk-find-input')&&d.querySelector('#dk-document').textContent.includes('물류 통합 추가')})()`));
// Ctrl+F를 다시 누르면 고른 글자로 찾기
await ev(`(()=>{const h=[...document.querySelectorAll('.dk-page.dk-active [data-dk-host]')].find(h=>h.innerText.includes('첫 쪽'));const r=document.createRange();r.selectNodeContents(h);const s=getSelection();s.removeAllRanges();s.addRange(r);return 1})()`);
await b.key('f', 'KeyF', 70, ctrl);
await sleep(300);
check('고른 글자가 있으면 그 글자로 찾음', (await ev(`document.querySelector('#dk-find-input').value`)) === '첫 쪽' && (await count()) === '1 / 1');
await b.key('Escape', 'Escape', 27);
check('Esc로 닫으면 칠한 것도 지움', (await ev(`document.querySelector('.dk-find').hidden`)) && (await hl('dk-find')) === 0 && (await hl('dk-find-now')) === 0);

// 긴 auto 문서: 아래쪽에서 찾으면 화면이 그곳으로 스크롤된다
const para = '문단 내용입니다. '.repeat(40);
const long = build('long', `# 긴 보고서\n\n${Array(30).fill(para).join('\n\n')}\n\n마지막 문단의 표식낱말입니다.\n`);
await b.nav(long);
await ready();
await ev(`document.querySelector('#dk-find').click()`);
await b.type('표식낱말');
await sleep(400);
const vis = await ev(`(()=>{const r=CSS.highlights.get('dk-find-now');const range=[...r][0].getBoundingClientRect();const v=document.querySelector('#dk-viewport').getBoundingClientRect();return range.top>=v.top&&range.bottom<=v.bottom})()`);
check('auto 문서에서 찾은 곳까지 스크롤', vis && (await ev(`document.querySelector('#dk-viewport').scrollTop`)) > 1000);
check('찾기 단추를 다시 누르면 닫힘', await (async () => {
  await ev(`document.querySelector('#dk-find').click()`);
  return ev(`document.querySelector('.dk-find').hidden&&document.querySelector('#dk-find').getAttribute('aria-pressed')==='false'`);
})());

clearInterval(autoDialog);
await b.close();
console.log(fails ? `\n실패 ${fails}건 / 통과 ${passes}건` : `\n모두 통과 (${passes}건)`);
process.exit(fails ? 1 : 0);
