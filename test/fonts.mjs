// 글꼴 시험(1.8.0): 문서에는 쓴 글자만 담고, 빠진 글자는 check가 알리고 ensure가 채우며,
// 편집기는 저장할 때 물어서 인터넷에서 그 글자가 든 조각만 받아 넣는다. 설치는 PC 글꼴 폴더에 같은 글꼴을 넣는다
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';
import {RANGES, isKitFontCss} from '../src/cli/font.mjs';
import {fontsInstalled, installFonts, uninstallFonts} from '../src/cli/install.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'fonts');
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
const cli = (...args) => {
  try {
    return execFileSync('node', [CLI, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
  } catch (e) {
    return (e.stdout || '') + (e.stderr || '');
  }
};
const build = (name, md) => {
  fs.writeFileSync(path.join(OUT, name + '.md'), md);
  cli('build', path.join(OUT, name + '.md'), '-o', path.join(OUT, name + '.html'), '--no-browser');
  return path.join(OUT, name + '.html');
};
const fontCss = (html) => (/<style id="dk-font-style">([\s\S]*?)<\/style>/.exec(html) || [])[1] || '';
const DECK = '---\ntype: slide\n---\n# 분기 보고서\n\n매출이 늘었습니다.\n\n---\n# 다음 계획\n\n**신규 서비스**를 엽니다.\n';

// 1. 쓴 글자만 담는다
const a = build('deck', DECK);
const html = fs.readFileSync(a, 'utf8');
const css = fontCss(html);
check('쓴 글자만 담아 파일이 작다(300KB 미만)', fs.statSync(a).size < 300 * 1024, fs.statSync(a).size);
check('글꼴은 PC 글꼴 → 담은 조각 순서의 키트 형식이다', isKitFontCss(css) && /local\("DocKit Sans KR Regular"\)/.test(css) && /unicode-range:/.test(css));
check('check가 완성으로 본다', cli('check', a).startsWith('완성'), cli('check', a).trim());

// 2. 빠진 글자는 check가 알리고 ensure가 채운다
const b = path.join(OUT, 'missing.html');
fs.writeFileSync(b, html.replace('매출이 늘었', '뷁 매출이 늘었'));
const warn = cli('check', b);
check('빠진 글자를 경고한다', /글꼴에 없는 글자 1자\(뷁\)/.test(warn) && /완성/.test(warn), warn.trim());
const filled = cli('ensure', b);
check('ensure가 빠진 글자를 채운다', /채웠습니다: 뷁/.test(filled), filled.trim());
const after = cli('check', b);
check('채운 뒤에는 경고가 없다', after.startsWith('완성') && !/글꼴에 없는/.test(after), after.trim());
check('채우면서 고친 글은 그대로 둔다', fs.readFileSync(b, 'utf8').includes('뷁 매출이 늘었'));

// 3. 글꼴 자리에 다른 것을 넣으면 손상으로 본다
const c = path.join(OUT, 'tampered.html');
fs.writeFileSync(c, html.replace('<style id="dk-font-style">', '<style id="dk-font-style">@font-face{font-family:DocKitFull;src:url(https://example.com/x.woff2)}'));
const bad = cli('check', c);
check('글꼴 자리에 바깥 주소를 넣으면 완성이 아니다', !bad.startsWith('완성'), bad.trim().split('\n')[0]);

// 4. 편집기와 명령의 글자 범위가 같다
const kitJs = fs.readFileSync(path.join(here, '../src/kit/kit.js'), 'utf8');
const kitRanges = JSON.stringify([...(/const FONT_RANGES = \[([\s\S]*?)\];/.exec(kitJs) || [])[1].matchAll(/\[(0x[0-9a-f]+), (0x[0-9a-f]+)\]/gi)].map((m) => [Number(m[1]), Number(m[2])]));
check('편집기의 글자 범위가 명령과 같다', kitRanges === JSON.stringify(RANGES));

// 5. 설치: PC 글꼴 폴더에 넣고, 빼고, 점검한다(가짜 홈)
for (const platform of ['darwin', 'linux', 'win32']) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-font-'));
  installFonts({home, platform, env: {}});
  const ok = fontsInstalled({home, platform, env: {}});
  uninstallFonts({home, platform, env: {}});
  check(`${platform}: 글꼴을 넣고 뺀다`, ok && !fontsInstalled({home, platform, env: {}}));
  fs.rmSync(home, {recursive: true, force: true});
}

// 6. 편집기: 저장할 때 빠진 글자를 묻고, 받아 넣거나 그대로 저장한다
const br = await open(1400, 900);
const ev = br.ev;
const autoDialog = setInterval(async () => {
  const hit = br.events.findLast((e) => e.method === 'Page.javascriptDialogOpening' && !e.done);
  if (hit) {
    hit.done = true;
    await br.send('Page.handleJavaScriptDialog', {accept: true}).catch(() => {});
  }
}, 50);
const ready = async () => {
  for (let i = 0; i < 100 && !(await ev(`document.documentElement.dataset.dkReady==='1'`)); i++) await sleep(50);
};
// 저장 창을 가로채 쓴 내용을 모은다. fetch는 mode에 따라 가짜 응답·실패·진짜 인터넷을 쓴다
const STUB = `(()=>{window.__dkKeepFonts=false;window.__w=[];window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async(x)=>window.__w.push(x),close:async()=>{}}),getFile:async()=>({lastModified:1,slice:()=>({text:async()=>''})})});return 1})()`;
const FAKE_FETCH = `(()=>{window.__urls=[];window.fetch=async(u)=>{window.__urls.push(String(u));if(window.__offline)throw new TypeError('Failed to fetch');
 if(/googleapis/.test(u))return new Response("/* korean */\\n@font-face {\\n  font-family: 'Noto Sans KR';\\n  font-style: normal;\\n  font-weight: 400;\\n  font-display: block;\\n  src: url(https://fonts.gstatic.com/s/a400.woff2) format('woff2');\\n  unicode-range: U+bdc1-bdff, U+be00;\\n}\\n@font-face {\\n  font-family: 'Noto Sans KR';\\n  font-weight: 700;\\n  font-display: block;\\n  src: url(https://fonts.gstatic.com/s/a700.woff2) format('woff2');\\n  unicode-range: U+bdc1-bdff, U+be00;\\n}\\n@font-face {\\n  font-family: 'Noto Sans KR';\\n  font-weight: 400;\\n  src: url(https://fonts.gstatic.com/s/other.woff2) format('woff2');\\n  unicode-range: U+4e00-4e10;\\n}\\n");
 return new Response(new Uint8Array([119,79,70,50,1,2,3]));};return 1})()`;
const addChar = (ch) => ev(`(()=>{const p=document.querySelector('.dk-page .dk-page-inner p');p.append(${JSON.stringify(ch)});return 1})()`);
const modalText = () => ev(`(document.querySelector('.dk-modal')||{}).textContent||''`);
const pressModal = (act) => ev(`(()=>{const b=document.querySelector('.dk-modal button[data-a="${act}"]');if(!b)return 0;b.click();return 1})()`);
const saveAndWait = async (n) => {
  await ev(`document.querySelector('#dk-save').click();1`);
  return br.until(`window.__w.length>=${n}||document.querySelector('.dk-modal')`, 5000);
};

// 6-1. 받아 넣기: 물어보고, 필요한 조각(두 굵기)만 받아 담는다
await br.nav(a);
await ready();
await ev(STUB);
await ev(FAKE_FETCH);
await addChar('뷁');
await saveAndWait(1);
const ask = await modalText();
check('빠진 글자가 있으면 저장 전에 묻는다', /1자/.test(ask) && /뷁/.test(ask), ask);
await pressModal('fetch');
await br.until('window.__w.length>=1', 5000);
const saved1 = await ev('window.__w[0]||""');
const urls = await ev('window.__urls');
check('필요한 조각만 받는다(두 굵기)', urls.filter((u) => /gstatic/.test(u)).length === 2 && !urls.some((u) => /other/.test(u)), JSON.stringify(urls));
const css1 = fontCss(saved1);
check('받은 조각이 키트 형식으로 담긴다', isKitFontCss(css1) && /font-weight:700;font-display:block;unicode-range:U\+bdc1-bdff,U\+be00\}/.test(css1));
const f1 = path.join(OUT, 'saved-fetch.html');
fs.writeFileSync(f1, saved1);
const c1 = cli('check', f1);
check('저장한 파일이 완성이고 빠진 글자 경고가 없다', c1.startsWith('완성') && !/글꼴에 없는/.test(c1), c1.trim());
await ev('window.__w=[];window.__urls=[];1');
await saveAndWait(1);
check('채운 뒤 다시 저장하면 묻지 않는다', (await ev('window.__w.length')) === 1 && !(await ev('!!document.querySelector(".dk-modal")')));

// 6-2. 그대로 저장: 묻고, 받지 않고 저장하며, 같은 글자로는 다시 묻지 않는다
await br.nav(a);
await ready();
await ev(STUB);
await ev(FAKE_FETCH);
await addChar('뷂');
await saveAndWait(1);
await pressModal('keep');
await br.until('window.__w.length>=1', 5000);
check('그대로 저장하면 받지 않는다', (await ev('window.__urls.length')) === 0 && !/U\+bdc1/.test(fontCss(await ev('window.__w[0]'))));
await saveAndWait(2);
check('거절한 글자로는 다시 묻지 않는다', (await ev('window.__w.length')) === 2 && !(await ev('!!document.querySelector(".dk-modal")')));
const f2 = path.join(OUT, 'saved-keep.html');
fs.writeFileSync(f2, await ev('window.__w[1]'));
check('그대로 저장한 파일은 check가 경고한다', /글꼴에 없는 글자 1자\(뷂\)/.test(cli('check', f2)));

// 6-3. 인터넷이 막혔을 때: 알리고 그대로 저장한다
await br.nav(a);
await ready();
await ev(STUB);
await ev(FAKE_FETCH);
await ev('window.__offline=true;1');
await addChar('뷃');
await saveAndWait(1);
await pressModal('fetch');
await br.until(`/받지 못했습니다/.test((document.querySelector('.dk-modal')||{}).textContent||'')`, 5000);
check('받지 못하면 알린다', /받지 못했습니다/.test(await modalText()));
await pressModal('ok');
check('알린 뒤 그대로 저장한다', await br.until('window.__w.length>=1', 5000));

// 6-4. 진짜 인터넷(연결이 없으면 건너뜀): Google Fonts의 실제 형식에서 조각을 골라 담는다
let online = false;
try {
  online = (await fetch('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700&display=block', {signal: AbortSignal.timeout(8000)})).ok;
} catch {}
if (!online) console.log('SKIP 인터넷 연결이 없어 실제 글자 받기를 건너뜀');
else {
  await br.nav(a);
  await ready();
  await ev(STUB);
  await addChar('뷁뷂');
  await saveAndWait(1);
  await pressModal('fetch');
  const got = await br.until('window.__w.length>=1', 40000);
  const f3 = path.join(OUT, 'saved-online.html');
  fs.writeFileSync(f3, got ? await ev('window.__w[0]') : '');
  const c3 = cli('check', f3);
  check('실제 Google Fonts에서 받아 담고 완성이다', got && c3.startsWith('완성') && !/글꼴에 없는/.test(c3), c3.trim());
  await br.nav(f3);
  await ready();
  // PC 글꼴(local) 자리는 이 시험 환경에 글꼴이 없어 실패하므로, 범위가 있는 담은 조각만 읽혀 본다
  const res = await ev(`Promise.allSettled([...document.fonts].filter(f=>f.family.replace(/"/g,'')==='DocKitFull'&&!/^U\\+0-10FFFF$/i.test(f.unicodeRange)).map(f=>f.load())).then(r=>r.map(x=>x.status))`);
  check('담은 조각을 브라우저가 모두 글꼴로 읽는다', res.length >= 4 && res.every((x) => x === 'fulfilled'), JSON.stringify(res));
}

clearInterval(autoDialog);
await br.close();
console.log(`\n${passes}개 통과, ${fails}개 실패`);
process.exit(fails ? 1 : 0);
