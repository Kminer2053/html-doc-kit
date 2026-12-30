// 실사용 상황으로 돌려 본 시험(1.9.0)에서 나온 결함. 하나씩 다시 나지 않는지 본다
// 앞은 명령줄, 뒤는 진짜 브라우저
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';
import {parse} from '../src/report/parse.mjs';
import {digitsOf, figures, missingIn} from '../src/report/text.mjs';
import {carry} from '../src/report/build.mjs';
import {make as makeHwpx} from '../src/report/hwpx.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'scenes');
fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(OUT, {recursive: true});
const CLI = path.join(here, '../skill/html-doc-kit/scripts/doc-kit.mjs');
const ONE = fs.readFileSync(path.join(here, 'fixtures/report/one.md'), 'utf-8');
const FULL = fs.readFileSync(path.join(here, 'fixtures/report/full.md'), 'utf-8');
let fails = 0;
let passes = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fails++;
  else passes++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (!ok && extra !== '' ? '  → ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
};
const at = (n) => path.join(OUT, n);
const env = {...process.env, DOC_KIT_NO_UPDATE: '1', DOC_KIT_VOICE: 'none'};
const cli = (args, more = {}, opts = {}) => {
  const r = spawnSync('node', [CLI, ...args], {encoding: 'utf-8', env: {...env, ...more}, cwd: OUT, ...opts});
  return {code: r.status, out: r.stdout || '', text: (r.stdout || '') + (r.stderr || '')};
};
const write = (n, s) => (fs.writeFileSync(at(n), s), at(n));
const read = (n) => fs.readFileSync(at(n), 'utf-8');
const page = (body, head = '') => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>안내</title>${head}</head><body>${body}</body></html>`;

// ── 1. 명령을 잘못 쳤을 때 ──
{
  write('a.md', '# 안내\n\n글입니다.\n');
  const rows = [
    ['모르는 선택', ['build', 'a.md', '-o', 'x.html', '--no-brwoser'], /--no-brwoser/],
    ['값이 빠진 선택', ['build', 'a.md', '-o'], /-o/],
    ['허용하지 않는 값', ['build', 'a.md', '-o', 'x.html', '--type', 'poster'], /poster/],
    ['남는 인자', ['check', 'a.html', 'b.html'], /b\.html/],
    ['모르는 명령', ['bild', 'a.md'], /모르는 명령/],
    ['폴더를 결과로', ['build', 'a.md', '-o', '.'], /폴더/],
  ];
  for (const [name, args, say] of rows) {
    const r = cli(args);
    check(`${name}: 실행하지 않고 종료 2로 알린다`, r.code === 2 && say.test(r.text) && !/at .*\.mjs:\d/.test(r.text) && !fs.existsSync(at('x.html')), r);
  }
  // 날짜로 시작하는 줄이 번호 목록으로 읽히면 연도가 하나씩 늘거나(2026 → 2027) 서명 날짜가 '3. 12. 26.'이 된다
  cli(['build', write('dates.md', '# 일정\n\n2026. 1. 2. 시작\n2026. 3. 4. 끝\n\n3. 4.(화) 개강\n3. 11.(화) 휴강\n\n1. 하나\n2. 둘\n\n2026. 12. 26.\n\n1. 2026. 5. 6. 발표\n2. 그냥\n\n```\n2026. 7. 8.\n2026. 7. 9.\n```\n'), '-o', 'dates.html', '--no-browser']);
  const dates = read('dates.html').replace(/^[\s\S]*?id="dk-document"/, '');
  check('날짜로 시작하는 줄은 적은 그대로 나온다', ['<p>2026. 1. 2. 시작<br>2026. 3. 4. 끝</p>', '<p>3. 4.(화) 개강<br>3. 11.(화) 휴강</p>', '<p>2026. 12. 26.</p>', '<li>2026. 5. 6. 발표</li>', '2026. 7. 8.\n2026. 7. 9.\n</code>'].every((x) => dates.includes(x)) && !/<ol start|\uE000/.test(dates), dates.slice(dates.indexOf('<h1'), dates.indexOf('<h1') + 700));
  check('--help는 종료 0', ['--help', '-h', 'help'].every((x) => cli([x]).code === 0));
  if (process.platform !== 'win32' && process.getuid?.() !== 0) {
    fs.mkdirSync(at('잠김'));
    fs.chmodSync(at('잠김'), 0o555);
    const r = cli(['build', 'a.md', '-o', '잠김/x.html', '--no-browser']);
    fs.chmodSync(at('잠김'), 0o755);
    check('쓸 수 없는 폴더는 한국어로 알린다', r.code !== 0 && /권한|쓸 수 없/.test(r.text) && !/EACCES/.test(r.text.split('\n')[0]), r);
  }
}

// ── 2. 멈춰도 임시 폴더에 문서 사본이 남지 않는다 ──
if (process.platform !== 'win32') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-scene-'));
  for (const [sig, ms] of [['SIGINT', 350], ['SIGTERM', 550], ['SIGINT', 750]]) {
    const p = spawn('node', [CLI, 'build', at('a.md'), '-o', at(`멈춤${ms}.html`)], {env: {...env, TMPDIR: tmp}, stdio: 'ignore'});
    await sleep(ms);
    p.kill(sig);
    await new Promise((r) => (p.exitCode !== null || p.signalCode ? r() : p.once('exit', r)));
    await sleep(400);
  }
  const left = fs.readdirSync(tmp);
  check('도중에 멈춰도 임시 파일을 지운다', !left.length, left);
  fs.rmSync(tmp, {recursive: true, force: true});
}

// ── 3. 본문 읽기 ──
{
  cli(['build', write('물결.md', '# 근무\n\n평일 9~17시, 주말 10~12시에 엽니다. ~~지난 안내~~\n'), '-o', 'wave.html', '--no-browser']);
  const s = read('wave.html');
  check('숫자 사이의 물결표 하나는 취소선이 아니다', /9~17시, 주말 10~12시/.test(s) && /<del>지난 안내<\/del>/.test(s));
  write('empty.html', '');
  const e = cli(['ensure', 'empty.html']);
  check('빈 파일은 ensure하지 않는다', e.code !== 0 && read('empty.html') === '', e);
  // 장표 크기: 스타일에 적힌 크기를 쓴다. 인쇄용(@media) 크기나 표준 크기는 그대로 둔다
  const deck = (css, style = '') => page(`<div class="slide"${style}><h2>하나</h2><p>글</p></div><div class="slide"${style}><h2>둘</h2><p>글</p></div>`, `<style>${css}</style>`);
  const sizeOf = (css, style) => {
    write('deck.html', deck(css, style));
    cli(['ensure', 'deck.html', '-o', 'deck.out.html', '--no-browser']);
    return /--dk-w:\s*(\d+)px;\s*--dk-h:\s*(\d+)px/.exec(read('deck.out.html'))?.slice(1).join('x');
  };
  check('1280×720으로 짠 장표는 그 크기의 쪽이 된다', sizeOf('.slide{width:1280px;height:720px}') === '1280x720');
  check('비율로 적은 장표와 요소에 적은 크기도 읽는다', sizeOf('.deck>.slide,.slide{width:1600px;aspect-ratio:16/9}') === '1600x900' && sizeOf('', ' style="width:960px;height:540px"') === '960x540');
  check('크기를 적지 않았거나 인쇄용에만 적었으면 표준 크기다', sizeOf('.slide{padding:40px}') === '1920x1080' && sizeOf('@media print{.slide{width:1280px;height:720px}}') === '1920x1080');
}

// ── 4. 앞뒤 버전과 깨진 파일 ──
{
  cli(['build', write('one.md', ONE), '-o', 'one.html', '--no-browser']);
  cli(['extract', 'a.html']);
  cli(['build', 'a.md', '-o', 'a.html', '--no-browser']);
  cli(['extract', 'a.html']);
  const body = fs.readdirSync(at('.doc-kit')).find((x) => /^a\.body/.test(x));
  write('a.html', read('a.html').replace(/data-doc-kit="[^"]+"/, 'data-doc-kit="99.0.0"'));
  const before = read('a.html');
  const r = cli(['apply', path.join('.doc-kit', body), 'a.html', '--no-browser']);
  check('더 새 판으로 만든 파일에는 apply하지 않는다', r.code !== 0 && read('a.html') === before && /새/.test(r.text), r);
  const broken = read('one.html').replace(/(<div id="dk-report-data"[^>]*>)[\s\S]*?<\/div>/, '$1{"깨짐</div>');
  write('broken.html', broken);
  const c = cli(['check', 'broken.html', '--no-browser']);
  check('보고서 자료가 깨진 파일은 check가 알린다', c.code === 1 && /보고서 자료가 깨졌/.test(c.text), c);
  check('완성 파일의 머리에 고치는 길을 적는다', /<meta name="doc-kit-edit" content="[^"]*extract[^"]*apply/.test(read('one.html')));
}

// ── 5. 보고서 쪽 나누기 ──
const paper = (f, v) => [...read(f).matchAll(/<section class="dk-page"[^>]*data-dk-view="(\w+)"[^>]*>([\s\S]*?)<\/section>/g)].filter((m) => m[1] === v).map((m) => m[2]);
{
  // 쪽을 넘는 표: 쪽 끝까지 채우고 나머지는 머리칸을 되풀이해 다음 쪽에
  const rows = Array.from({length: 44}, (_, i) => `| 항목 ${i + 1} | ${i + 1} | ${i + 2} | ${i + 3} |`).join('\n');
  const long = FULL.replace(/(\n::: 붙임 [^\n]*\n)/, `$1::: 표 {#tlong 제목="긴 표" 단위="건"}\n| 구분 | 가 | 나 | 다 |\n|---|---:|---:|---:|\n${rows}\n:::\n`);
  const r = cli(['build', write('long.md', long), '-o', 'long.html', '--no-browser']);
  const cut = paper('long.html', 'paper').filter((p) => /항목 \d+</.test(p)).map((p) => (p.match(/항목 \d+</g) || []).length);
  check('쪽보다 긴 표는 나누고 쪽 끝까지 채운다', r.code === 0 && cut.length === 2 && cut[0] > cut[1] && cut[0] + cut[1] === 44, [cut, r.text]);
}

// 숫자 대조: "7할"과 70%는 같은 값이다. 할인·할당은 비율이 아니다
check('7할은 70%와 같고 6할은 다르다', !missingIn(figures('반납이 7할에 그친다'), figures('4,200건(70%)')).length && missingIn(figures('6할'), figures('70%')).length === 1 && !figures('3할인').some((x) => x.u === '%'));

check('말로 적은 수를 되돌릴 때 "이 사이 오 년"은 5년이다', digitsOf('이 사이 오 년의 공백') === '이 사이 5 년의 공백' && digitsOf('이 오 년 동안') === '이 5 년 동안' && digitsOf('이공이오 년') === '2025 년', digitsOf('이 사이 오 년의 공백'));
{
  const say = ONE.replace(/^자막: (.+)$/m, (m, t) => `${m}\n읽기: ${t.replace(/\[[^\]]*\]/g, '')} 여기에 구천만 원이 더 듭니다.`);
  const r = cli(['build', write('more.md', say), '-o', 'more.html', '--no-browser']);
  check('소리에만 있는 숫자를 알린다', r.code === 0 && /권함: .*읽는 글에 자막에 없는 숫자.*90,000,000/.test(r.text), r.text.slice(0, 400));
  const w = cli(['build', write('clip.md', ONE.replace(/^( {2}= .*)다\.$/m, '$1음')), '-o', 'clip.html', '--no-browser']);
  check('끝맺지 않은 서면 문장을 알리고, 멀쩡한 원고에는 말하지 않는다', /서면 문장이/.test(w.text) && !/서면 문장이|읽는 글에/.test(cli(['build', write('ok1.md', ONE), '-o', 'ok1.html', '--no-browser']).text), w.text.slice(0, 400));
}
{
  // 읽는 글이 같은 두 조각은 저마다 제 음성을 이어받는다
  const two = () => { const d = parse(ONE); d.cues[1].say = d.cues[0].say; return d; };
  const old = two(); old.cues.slice(0, 2).forEach((c, i) => (c.voice = {say: c.say, name: `목소리${i}`, dur: 9, at: [...c.say].map((_, k) => k / 10)}));
  const src = {report: {doc: two(), audio: {}}};
  carry(src, {report: {doc: old, audio: Object.fromEntries(old.cues.slice(0, 2).map((c, i) => [c.id, `소리${i}`]))}}, () => {}, true);
  check('읽는 글이 같은 조각의 음성이 섞이지 않는다', src.report.doc.cues.slice(0, 2).every((c, i) => c.voice?.name === `목소리${i}` && src.report.audio[c.id] === `소리${i}`), src.report.audio);
}

// ── 6. 한글 파일 ──
{
  const unzip = async (doc, v) => {
    const f = write(`${v}.hwpx`, '');
    fs.writeFileSync(f, await makeHwpx(doc, v, {}));
    return spawnSync('unzip', ['-p', f, 'Contents/section0.xml'], {encoding: 'utf-8', maxBuffer: 1e8}).stdout || '';
  };
  const named = parse(ONE.replaceAll('bg1', 'process'));
  const xml = await unzip(named, 'paper');
  check('이름표가 process여도 한글 파일이 온전하다', !named.errors.length && /<\/hs:sec>\s*$/.test(xml) && !/process/.test(xml.replace(/<[^>]*>/g, '')), named.errors);
}

{
  // 가운뎃점처럼 kordoc이 모르는 기호로 시작하는 글
  const odd = ONE.replace(/^## (.+)$/m, '## · $1').replace(/^- (?!\()(.+)$/m, '- · $1').replace(/^( {2}= )(.+)$/m, '$11. $2');
  for (const v of ['screen', 'paper']) {
    fs.writeFileSync(at(`odd-${v}.hwpx`), await makeHwpx(parse(odd), v, {}));
    const x = spawnSync('unzip', ['-p', at(`odd-${v}.hwpx`), 'Contents/section0.xml'], {encoding: 'utf-8', maxBuffer: 1e8}).stdout.replace(/<[^>]+>/g, '');
    check(`${v}: 기호로 시작하는 글 앞에 역슬래시가 찍히지 않는다`, x.includes('· ') && !x.includes('\\') && !/[\ue010-\ue02f]/.test(x), x.slice(0, 200));
  }
}

// ── 7. 브라우저에서 ──
const b = await open(1440, 900);
// 저장하지 않은 글이 있는 쪽을 떠날 때의 물음은 넘긴다
setInterval(() => {
  const hit = b.events.findLast((e) => e.method === 'Page.javascriptDialogOpening' && !e.done);
  if (hit) {
    hit.done = true;
    b.send('Page.handleJavaScriptDialog', {accept: true}).catch(() => {});
  }
}, 50).unref();
const HELP = `const $=(s)=>document.querySelector(s),$$=(s)=>[...document.querySelectorAll(s)],K=dkKit,w=(ms)=>new Promise(r=>setTimeout(r,ms));`;
const js = (code) => b.ev(`(async()=>{${HELP}${code}})()`);
const go = async (f, ready = 'window.dkKit') => {
  await b.nav(at(f));
  await b.until(ready);
  await sleep(200);
};
try {
  // 배지: 대본을 지우면 눌러도 아무 일 없는 배지가 남지 않는다
  cli(['build', write('full.md', FULL), '-o', 'full.html', '--no-browser']);
  await go('full.html', 'window.dkReport');
  const dead = await js(`return $$('.r-bd').filter(e=>!e.dataset.badge&&!e.dataset.cue&&!e.dataset.att).length`);
  check('눌러도 열릴 것이 없는 배지가 없다', dead === 0, dead);
  // 막대의 쪽수와 목록의 번호가 모습마다 1쪽부터
  const nos = await js(`const out=[];for(const v of ['screen','paper']){$('#r-v-'+v).click();await w(200);const o=[...document.querySelector('.controls select, #dk-bar select, select').options].filter(o=>!o.hidden&&!o.disabled&&o.style.display!=='none');out.push([o[0].textContent.slice(0,2),document.title.slice(0,2)])}return out`);
  check('쪽 목록과 창 제목의 번호는 모습마다 1쪽부터 센다', nos.every((x) => x.every((n) => n === '01')), nos);
  check('표에는 이름이, 절 제목에는 제목 역할이 있다', await js(`return $$('.r-doc table').every(t=>t.getAttribute('aria-label')||t.caption)&&$$('.r-doc h1,.r-doc h2,.r-doc h3,.r-doc [role=heading]').length>4`));
  const steps = await js(`return ['screen','paper'].map(v=>{let at=0;const bad=[];for(const e of $$('.dk-page[data-dk-view='+v+'] .r-doc :is(h1,h2,h3,[role=heading])')){const n=+(e.getAttribute('aria-level')||e.tagName[1]);if(n>at+1)bad.push(at+'→'+n+' '+e.textContent.trim().slice(0,12));at=n}return bad})`);
  check('제목 수준이 한 단계씩만 내려간다', steps.every((x) => !x.length), steps);
  const names = await js(`const a=()=>$('.r-side').getAttribute('aria-label');$('#r-v-screen').click();await w(200);$('#r-dec').click();await w(200);const d=a();$('.r-side [data-a=close]').click();await w(200);const g=$('.dk-page[data-dk-view=screen] .r-bd');K.go(K.pages.indexOf(g.closest('.dk-page')));await w(200);g.click();await w(200);const e=a();$('.r-side [data-a=close]').click();return [d,e]`);
  check('결정 기록을 열면 그 영역의 이름이 바뀌고, 배지를 열면 돌아온다', names[0] === '결정 기록' && names[1] === '설명 화면', names);
  // PDF 이름은 보고서 제목
  const name = await js(`$('#r-v-paper').click();await w(200);let t='';window.print=()=>{t=document.title};window.dispatchEvent(new Event('beforeprint'));t=t||document.title;window.dispatchEvent(new Event('afterprint'));return [t,dkReport.model.title]`);
  check('PDF 이름은 보고서 제목이고 서면형은 표시한다', name[0] === `${name[1]}(서면)`, name);

  // 움직임 줄이기: 설명을 열면 다 그린 그림이 바로 나온다
  await b.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'reduce'}]});
  await go('one.html', 'window.dkReport');
  const moving = await js(`$('.r-scr .r-bd').click();await w(400);return document.getAnimations().filter(a=>a.playState==='running'&&(a.effect?.getTiming().duration||0)>50).length`);
  check('움직임 줄이기에서는 움직이지 않는다', moving === 0, moving);
  await b.send('Emulation.setEmulatedMedia', {features: []});

  // 깨진 보고서 자료: 글은 보이고 무엇을 못 쓰는지 알린다
  await go('broken.html', "document.querySelector('.dk-modal')");
  check('보고서 자료가 깨지면 글은 보이고 까닭을 알린다', await js(`return /자료/.test($('.dk-modal').innerText)&&$('.dk-active').innerText.length>200`));

  // 이름을 바꾼 사본의 쓰다 만 글은 원본에 섞이지 않는다
  cli(['build', write('doc.md', '# 첫째\n\n첫 글입니다.\n\n<!-- page -->\n\n# 둘째\n\n둘째 글입니다.\n'), '-o', 'doc.html', '--no-browser']);
  fs.copyFileSync(at('doc.html'), at('doc 사본.html'));
  await go('doc 사본.html');
  await js(`K.setEditing(true);const e=$('.dk-active p');e.focus();getSelection().selectAllChildren(e);document.execCommand('insertText',false,'사본에서 쓴 글');await w(1500)`);
  await go('doc.html');
  const ask = `$('.dk-modal')?.innerText||''`;
  check('사본에서 쓰다 만 글을 말없이 섞지 않고, 어디서 쓴 글인지 밝히고 묻는다', await js(`return /doc 사본\\.html/.test(${ask})&&/가져올까요/.test(${ask})&&!/사본에서 쓴 글/.test($('#dk-document').innerText)`), await js(`return ${ask}`));
  await js(`$('.dk-modal [data-a=drop]').click()`);
  await go('doc.html');
  check('가져오지 않겠다고 하면 다시 묻지 않는다', await js(`return !$('.dk-modal')&&!/사본에서 쓴 글/.test($('#dk-document').innerText)`));
  await go('doc 사본.html', "document.querySelector('.dk-modal')");
  check('사본의 쓰다 만 글은 그대로 남아 있다', await js(`$('.dk-modal [data-a=load]').click();await w(300);return /사본에서 쓴 글/.test($('#dk-document').innerText)`));

  // 저장이 내려받기로 되는 브라우저(사파리 등): 받은 파일을 열면 이미 든 글을 저장하지 않은 글이라고 묻지 않는다
  cli(['build', write('down.md', '# 첫째\n\n첫 글입니다.\n'), '-o', 'down.html', '--no-browser']);
  const typeIn = (t) => js(`K.setEditing(true);const e=$('.dk-active p');e.focus();getSelection().selectAllChildren(e);getSelection().collapseToEnd();return document.execCommand('insertText',false,'${t}')`);
  const saveTo = async (n) => fs.writeFileSync(at(n), await js(`window.showSaveFilePicker=undefined;let got=null;const make=URL.createObjectURL;URL.createObjectURL=(x)=>{got=x;return make.call(URL,x)};$('#dk-save').click();await w(400);URL.createObjectURL=make;return got.text()`));
  const asked = `$('.dk-modal')?.innerText||''`;
  await b.send('Browser.setDownloadBehavior', {behavior: 'deny'});
  await go('down.html');
  await typeIn('(하나)');
  await saveTo('down 2.html');
  await go('down 2.html');
  check('내려받아 저장한 파일을 열면 이미 든 글을 다시 묻지 않는다', await js(`return !$('.dk-modal')&&/\\(하나\\)/.test($('#dk-document').innerText)`), await js(`return ${asked}`));
  await typeIn('(둘)');
  await saveTo('down 3.html');
  await go('down 3.html');
  check('그 파일을 고쳐 다시 내려받아도 묻지 않는다', await js(`return !$('.dk-modal')&&/\\(하나\\)\\(둘\\)/.test($('#dk-document').innerText)`), await js(`return ${asked}`));
  await go('down.html', "document.querySelector('.dk-modal')");
  check('받은 파일이 없을 수도 있으니 처음 파일에서는 여전히 묻는다', await js(`return /저장하지 않은 편집/.test(${asked})`));
  await js(`$('.dk-modal [data-a=load]').click();await w(300)`);
  await typeIn('(더)');
  await sleep(1500);
  await go('down 3.html');
  check('내려받은 뒤에 더 고친 글이 있으면 묻는다', await js(`return /가져올까요/.test(${asked})`), await js(`return ${asked}`));
  await js(`$('.dk-modal [data-a=load]').click();await w(300)`);
  await saveTo('down 4.html');
  await go('down 4.html');
  check('다른 자리에서 가져온 글도 저장하고 나면 묻지 않는다', await js(`return !$('.dk-modal')&&/\\(더\\)/.test($('#dk-document').innerText)`), await js(`return ${asked}`));

  // 소문자로 바꾸면 길이가 달라지는 글자(İ)가 있는 쪽에서도 찾는다
  cli(['build', write('find.md', '# 튀르키예 출장\n\nİstanbul 지사를 방문해 예산을 확인합니다.\n'), '-o', 'find.html', '--no-browser']);
  await go('find.html');
  check('İ가 있는 쪽에서도 낱말을 찾는다', await js(`$('#dk-find').click();const i=$('.dk-find input');i.value='예산';i.dispatchEvent(new Event('input',{bubbles:true}));await w(500);return $('#dk-find-count').textContent`).then((t) => /1/.test(t) && !/없/.test(t)));

  // 깨진 그림으로 바꾸면 있던 그림을 지킨다
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64');
  fs.writeFileSync(at('p.png'), png);
  cli(['build', write('pic.md', '# 그림\n\n![설명](p.png)\n'), '-o', 'pic.html', '--no-browser']);
  await go('pic.html');
  const kept = await js(`K.setEditing(true);const i=$('.dk-active img'),was=i.src;i.click();await w(150);const inp=$$('input[type=file]').find(x=>/image/.test(x.accept));if(!inp)return 'no input';const cut=Uint8Array.from(atob('${png.subarray(0, 48).toString('base64')}'),c=>c.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([cut],'x.png',{type:'image/png'}));inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));await w(700);return [$('.dk-active img').src===was,document.body.innerText.includes('열 수 없습니다')]`);
  check('깨진 그림으로 바꾸면 있던 그림을 두고 알린다', Array.isArray(kept) && kept.every(Boolean), kept);

  // 작은 휴대폰(320×568, 눕힌 568×320): 자막이 단추에 가리지 않고, 진행 표시가 단추와 겹치지 않고, 막대가 한 줄이고, 단추가 손가락으로 누를 만하다
  for (const [w, h] of [[320, 568], [568, 320]]) {
    await b.send('Emulation.setDeviceMetricsOverride', {width: w, height: h, deviceScaleFactor: 2, mobile: true});
    await go('full.html', 'window.dkReport');
    const bad = await js(`const R=dkReport,out=[];for(const e of $$('.dk-controls button'))if(e.getClientRects().length&&e.offsetHeight<38)out.push('작은 단추 '+e.textContent);$('#r-auto').click();await w(400);R.pause();for(let i=0;i<R.P.list.length;i++){R.go(i);R.pause();await w(120);const q=(s)=>$('.r-side '+s).getBoundingClientRect();if(q('.r-cap').bottom>q('.r-ctl').top+1)out.push('가림 '+i);const seg=[...$$('.r-seg button')].pop().getBoundingClientRect(),cc=$('.r-ctl').lastElementChild.getBoundingClientRect();if(seg.right>cc.left+1&&seg.left<cc.right&&$('.r-seg').getBoundingClientRect().right>cc.left+1)out.push('겹침 '+i);if(cc.right>innerWidth)out.push('밖 '+i)}if($('.dk-controls').offsetHeight>66)out.push('막대 두 줄');return out`);
    check(`${w}×${h}에서 자막·진행 표시·막대가 서로 가리지 않는다`, !bad.length, bad);
  }
  await b.send('Emulation.setDeviceMetricsOverride', {width: 1440, height: 900, deviceScaleFactor: 1, mobile: false});

  // 연속 읽기: 끝까지 굴리면 마지막 쪽이 현재 쪽
  cli(['build', write('many.md', Array.from({length: 6}, (_, i) => `# 쪽 ${i + 1}\n\n짧은 글 ${i + 1}`).join('\n\n<!-- page -->\n\n')), '-o', 'many.html', '--no-browser']);
  await go('many.html');
  const end = await js(`$('#dk-read').click();await w(400);const v=$('#dk-viewport');v.scrollTop=v.scrollHeight;v.dispatchEvent(new Event('scroll'));await w(500);return K.state().index`);
  check('연속 읽기를 끝까지 굴리면 마지막 쪽이 된다', end === 5, end);
} catch (e) {
  check('브라우저 시험이 끝까지 돈다', false, String(e.stack || e).slice(0, 600));
}
await b.close();

console.log(`\n실사용 상황 ${passes}개 통과, ${fails}개 실패`);
process.exit(fails ? 1 : 0);
