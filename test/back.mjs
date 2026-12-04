// 돌아가기 시험(1.6.0): 문서 안 링크로 옮기면 기록을 남기고, 단추·Backspace·브라우저 뒤로가기로 원래 쪽에 돌아온다
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'back');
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
const src = path.join(OUT, 'deck.md');
// 1쪽 → 4쪽(질문) 링크, 4쪽 → 2쪽 링크, 2쪽 → 3쪽 링크
fs.writeFileSync(src, '---\ntype: slide\n---\n# 첫 쪽\n\n[질문 보기](#qa)\n\n---\n# 둘째 쪽\n\n[셋째로](#third)\n\n---\n# 셋째 쪽\n\n<span id=\"third\"></span>\n\n끝\n\n---\n# 질문\n\n<span id=\"qa\"></span>\n\n[둘째 쪽 대본](#2)\n');
const file = path.join(OUT, 'deck.html');
execFileSync('node', [CLI, 'build', src, '-o', file, '--no-browser'], {stdio: 'ignore'});
const b = await open(1400, 900);
const ev = b.ev;
const ready = async () => {
  for (let i = 0; i < 100 && !(await ev(`document.documentElement.dataset.dkReady==='1'`)); i++) await sleep(50);
};
const idx = () => ev('dkKit.state().index');
const btn = () => ev(`(()=>{const b=document.querySelector('.dk-back');return b.hidden?'':b.textContent})()`);
const click = (sel, mod = true) => ev(`(()=>{const a=document.querySelector('.dk-page.dk-active ${sel}');a.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,metaKey:${mod},ctrlKey:${mod}}));return 1})()`);

await b.nav(file);
await ready();
check('처음에는 돌아가기 단추가 없음', (await btn()) === '');
await click('a[href="#qa"]');
await sleep(200);
check('링크로 4쪽에 감', (await idx()) === 3);
check('돌아가기 단추에 원래 쪽(1쪽)', (await btn()).startsWith('↩ 1쪽으로 돌아가기'), await btn());
await ev(`document.querySelector('.dk-back').click()`);
await sleep(300);
check('단추로 1쪽에 돌아옴', (await idx()) === 0);
check('돌아오면 단추가 사라짐', (await btn()) === '');
await ev('history.forward()');
await sleep(300);
check('브라우저 앞으로가기로 다시 4쪽', (await idx()) === 3 && (await btn()).startsWith('↩ 1쪽'));
await click('a[href="#2"]');
await sleep(200);
await click('a[href="#third"]');
await sleep(200);
check('링크를 두 번 더 따라 3쪽', (await idx()) === 2 && (await btn()).startsWith('↩ 2쪽'), await btn());
await ev(`document.activeElement&&document.activeElement.blur()`);
await b.key('Backspace', 'Backspace', 8);
await sleep(300);
check('Backspace로 2쪽', (await idx()) === 1 && (await btn()).startsWith('↩ 4쪽'), `${await idx()} ${await btn()}`);
await ev('history.back()');
await sleep(300);
check('브라우저 뒤로가기로 4쪽', (await idx()) === 3 && (await btn()).startsWith('↩ 1쪽'));
await ev('history.back()');
await sleep(300);
check('한 번 더 뒤로가기로 1쪽', (await idx()) === 0 && (await btn()) === '');
await b.key('ArrowRight', 'ArrowRight', 39);
await b.key('ArrowRight', 'ArrowRight', 39);
check('화살표로 넘긴 쪽은 기록하지 않음', (await idx()) === 2 && (await btn()) === '' && (await ev('history.state&&history.state.dkDepth||0')) === 0);
await b.key('Backspace', 'Backspace', 8);
await sleep(200);
check('기록이 없으면 Backspace는 아무것도 안 함', (await idx()) === 2);
// 편집 중에 그냥 누르면 링크로 가지 않고, ⌘·Ctrl을 누르면 간다(1.5.0과 같음)
await ev('dkKit.go(0)');
await click('a[href="#qa"]', false);
await sleep(200);
check('편집 중 그냥 누르면 쪽이 그대로', (await idx()) === 0);
check('저장 내용에 돌아가기 단추가 없음', await ev(`!new DOMParser().parseFromString(dkKit.cleanHtml(),'text/html').querySelector('.dk-back')`));

await b.close();
console.log(fails ? `\n실패 ${fails}건 / 통과 ${passes}건` : `\n모두 통과 (${passes}건)`);
process.exit(fails ? 1 : 0);
