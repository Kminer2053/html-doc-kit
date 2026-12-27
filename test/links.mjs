// 링크 시험(1.7.0): 편집 중에도 링크를 한 번 누르면 옮기고, 긴 쪽 안 이동도 돌아가기로 되살리며,
// 마크다운 제목에 id가 붙고 각주 번호가 쪽을 넘어 이어지고 id가 겹치지 않는다
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'links');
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
const build = (name, md) => {
  fs.writeFileSync(path.join(OUT, name + '.md'), md);
  execFileSync('node', [CLI, 'build', path.join(OUT, name + '.md'), '-o', path.join(OUT, name + '.html'), '--no-browser'], {stdio: 'ignore'});
  return path.join(OUT, name + '.html');
};
const para = '문단 내용입니다. '.repeat(40);
const filler = Array(12).fill(para).join('\n\n');
// 두 쪽짜리 긴 auto 문서: 1쪽 맨 위 목차가 1쪽 아래 제목과 2쪽 제목을 가리킨다. 각주는 두 쪽에 모두 [^1]
const file = build('long', `# 연간 보고서\n\n- [추진 결과](#추진-결과)\n- [향후 계획](#향후-계획)\n\n도입 문단에 각주[^1]가 있다.\n\n${filler}\n\n## 추진 결과\n\n결과 문단.\n\n${filler}\n\n[^1]: 첫 쪽 각주\n\n<!-- page -->\n\n## 향후 계획\n\n계획 문단[^1]과 또 하나[^b].\n\n## 추진 결과\n\n같은 제목이 다시 나온다.\n\n[^1]: 둘째 쪽 첫 각주\n[^b]: 둘째 쪽 둘째 각주\n`);
const html = fs.readFileSync(file, 'utf8');
const ids = [...html.matchAll(/<section class="dk-page"[\s\S]*?<\/section>/g)].join('').match(/\sid="[^"]+"/g) || [];
const dup = ids.filter((x, i) => ids.indexOf(x) !== i);

check('제목에 id가 붙음(한글 그대로, 띄어쓰기는 -)', /<h2 id="추진-결과"/.test(html) && /<h2 id="향후-계획"/.test(html) && /<h1 id="연간-보고서"/.test(html));
check('같은 제목이 다시 나오면 -2', /<h2 id="추진-결과-2"/.test(html));
check('문서 안 id가 겹치지 않음', dup.length === 0, dup.join(','));
check('둘째 쪽 각주 목록은 2번부터', /<ol start="2">/.test(html));
check('둘째 쪽 각주 표시 번호가 2, 3', /data-footnote-ref=""[^>]*>2<\/a>/.test(html) && /data-footnote-ref=""[^>]*>3<\/a>/.test(html));
check('각주 되돌아가기 설명이 한국어', !/Back to reference/.test(html) && /aria-label="본문으로 돌아가기"/.test(html));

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
const idx = () => ev('dkKit.state().index');
const top = () => ev(`Math.round(document.querySelector('#dk-viewport').scrollTop)`);
const btn = () => ev(`(()=>{const b=document.querySelector('.dk-back');return b.hidden?'':b.textContent})()`);
// 실제 마우스로 누른다(누르는 순간 글자 칸에 커서가 들어가는 편집 상태 그대로)
// 마크다운은 한글 주소를 %EC…로 적으므로 풀어서 찾는다
const link = (name) => `[...document.querySelectorAll('.dk-page.dk-active a')].find(a=>decodeURIComponent(a.getAttribute('href'))==='#${name}')`;
const realClick = async (name) => {
  const r = await ev(`(()=>{const a=${link(name)};a.scrollIntoView({block:'center'});const r=a.getBoundingClientRect();return [r.left+Math.min(8,r.width/2),r.top+r.height/2]})()`);
  await b.click(r[0], r[1]);
  await sleep(300);
};
const inView = (sel) => ev(`(()=>{const e=document.querySelector('${sel}');const r=e.getBoundingClientRect();const v=document.querySelector('#dk-viewport').getBoundingClientRect();return r.top>=v.top&&r.top<v.top+200})()`);

await b.nav(file);
await ready();
check('시험 조건: 편집 켜짐', await ev('dkKit.state().editing'));
await ev(`document.querySelector('#dk-viewport').scrollTop=0`);
await realClick('추진-결과');
check('편집 중 한 번 누르면 같은 쪽 아래 제목으로 감', (await idx()) === 0 && (await inView('#추진-결과')) && (await top()) > 1000, `${await idx()} ${await top()}`);
check('제목이 화면 맨 위에 붙지 않음', await ev(`document.querySelector('#추진-결과').getBoundingClientRect().top-document.querySelector('#dk-viewport').getBoundingClientRect().top>=16`));
check('같은 쪽 안 이동에도 돌아가기 단추', (await btn()) === '↩ 아까 보던 곳으로 돌아가기', await btn());
await ev(`document.querySelector('.dk-back').click()`);
await sleep(300);
const back1 = await top();
check('돌아가기로 목차가 있던 자리로', (await idx()) === 0 && Math.abs(back1 - (await ev(`(()=>{return 0})()`))) < 400 && (await btn()) === '', `${back1}`);
await ev('history.forward()');
await sleep(300);
check('앞으로가기로 다시 제목 자리', (await inView('#추진-결과')) && (await btn()).startsWith('↩ 아까'));
await ev('history.back()');
await sleep(300);
check('뒤로가기로 다시 목차 자리', (await top()) < 400 && (await btn()) === '');

// 다른 쪽으로 갔다가 돌아오면 원래 스크롤 자리까지
await ev(`document.querySelector('#dk-viewport').scrollTop=0`);
await realClick('향후-계획');
check('편집 중 한 번 누르면 다른 쪽으로', (await idx()) === 1 && (await btn()).startsWith('↩ 1쪽으로'), `${await idx()} ${await btn()}`);
const t0 = await ev(`(()=>{return 0})()`);
await ev(`document.querySelector('.dk-back').click()`);
await sleep(300);
check('돌아오면 1쪽 목차 자리', (await idx()) === 0 && (await top()) < 400 && (await top()) >= t0);

// 이미 그 문단에서 고치던 중이면 링크를 눌러도 옮기지 않고 커서만 놓는다
await realClick('추진-결과');
await ev(`document.querySelector('.dk-back').click()`);
await sleep(300);
await ev(`(()=>{const a=${link('추진-결과')};const h=a.closest('[data-dk-host]');h.focus();const r=document.createRange();r.selectNodeContents(h);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);return 1})()`);
const before = await top();
await realClick('추진-결과');
check('고치던 문단 안의 링크는 눌러도 그대로(글자 고치기)', (await idx()) === 0 && Math.abs((await top()) - before) < 300 && (await ev(`!!document.activeElement.closest('[data-dk-host]')`)), `${before} ${await top()}`);
await b.type('X');
check('링크 글자를 고칠 수 있음', await ev(`document.querySelector('.dk-page.dk-active li').textContent.includes('X')`));
check('저장 내용에 돌아가기 단추가 없고 제목 id는 남음', await ev(`(()=>{const d=new DOMParser().parseFromString(dkKit.cleanHtml(),'text/html');return !d.querySelector('.dk-back')&&!!d.getElementById('추진-결과')&&!!d.getElementById('향후-계획')})()`));

// 장표(고정 크기)에서는 같은 쪽 안 링크를 기록하지 않는다
const deck = build('deck', '---\ntype: slide\n---\n# 첫 쪽\n\n[아래 제목](#아래)\n\n## 아래\n\n---\n# 둘째 쪽\n');
await b.nav(deck);
await ready();
await realClick('아래');
check('장표의 같은 쪽 링크는 돌아가기 없음', (await idx()) === 0 && (await btn()) === '');

clearInterval(autoDialog);
await b.close();
console.log(fails ? `\n실패 ${fails}건 / 통과 ${passes}건` : `\n모두 통과 (${passes}건)`);
process.exit(fails ? 1 : 0);
