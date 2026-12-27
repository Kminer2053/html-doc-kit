// A4 복구, A5 왕복, A6 오작동 없음. 망가진 입력을 ensure에 넣어 check 통과와 본문 보존을 본다
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {findChrome} from '../src/cli/browser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '../skill/html-doc-kit/scripts/doc-kit.mjs');
const OUT = path.join(here, 'out', 'repair');
fs.rmSync(OUT, {recursive: true, force: true});
// 시험 임시 폴더(설치 사본 포함, 하나에 수백 MB)는 끝날 때 지운다. 남겨 두면 실행마다 디스크가 찬다
const TMP_DIRS = [];
const tmpDir = (prefix) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  TMP_DIRS.push(d);
  return d;
};
process.on('exit', () => {
  if (!process.env.DOC_KIT_KEEP_TMP) for (const d of TMP_DIRS) fs.rmSync(d, {recursive: true, force: true});
});
fs.mkdirSync(OUT, {recursive: true});
let fails = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' → ' + extra : ''}`);
};
const run = (...args) => spawnSync('node', [CLI, ...args], {encoding: 'utf-8'});
// 훅 출력은 JSON이라 Windows 경로의 \는 \\로 찍힌다. 그대로든 JSON으로 적혔든 찾는다
const says = (out, text) => out.includes(text) || out.includes(JSON.stringify(text).slice(1, -1));
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEAQH/7yMK/gAAAABJRU5ErkJggg==';
const WORD = '본문보존확인';
const IMG = `<img src="${png}" alt="pic">`;
const plain = (head, body) => `<!doctype html><html><head><title>시험</title>${head}</head><body>${body}</body></html>`;
const BODY = `<h1>${WORD}</h1><p>문단 글자입니다.</p>${IMG}<table><tr><td>칸</td></tr></table>`;
const slides = (css) => plain(`<style>${css}</style>`, [1, 2, 3].map((n) => `<section class="slide${n === 1 ? ' active' : ''}"><h1>${WORD}${n}</h1><p>쪽 ${n}</p></section>`).join(''));
const cases = {
  '키트 없이 쓴 HTML': plain('', BODY),
  '자체 슬라이드 HTML': slides('.slide{display:none}.slide.active{display:block}') + `<script>let i=0;document.onkeydown=()=>{}</script>`,
  '자체 슬라이드 flex': slides('.slide{display:none;width:1280px;height:720px}.slide.active{display:flex;flex-direction:column}'),
  '전체 숨김 CSS': plain('<style>*{display:none}</style>', BODY),
  '.slide 숨김만': plain('<style>.slide{display:none}</style>', `<div class="slide"><h1>${WORD}</h1></div><div class="slide"><p>둘째</p></div>`),
  '투명 글자 CSS': plain('<style>body{color:transparent}h1,p,td{color:transparent!important}</style>', BODY),
  '투명도 0 CSS': plain('<style>body{opacity:0}</style>', BODY),
  '화면 덮기 CSS': plain('<style>body::before{content:"";position:fixed;inset:0;background:#000;z-index:99999}html,body{overflow:hidden;height:0}</style>', BODY),
  '스크립트·onload': plain('<script>document.title="x"</script><script src="https://cdn.example.com/a.js"></script>', `<div onclick="alert(1)">${WORD}</div><a href="javascript:alert(1)">링크</a><img src="${png}" onerror="alert(1)">`).replace('<body>', '<body onload="init()">'),
  '외부 글꼴·스타일': plain('<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Noto"><style>@import url("https://x.example/a.css");@font-face{font-family:Web;src:url(https://x.example/a.woff2)}h1{color:red;font-family:Web}</style>', BODY),
  '키트와 겹치는 id': plain('<style>#dk-document{display:none}#dk-edit{display:none}.dk-controls{display:none}</style>', `<div id="dk-document"><div id="dk-edit">${WORD}</div></div>`),
  'iframe·base·refresh': plain('<base href="https://x.example/"><meta http-equiv="refresh" content="0;url=https://x.example">', `<iframe src="https://x.example"></iframe><p>${WORD}</p>`),
  '맨몸 글자': `${WORD} 그냥 글자만 있습니다`,
  '그림만': plain('', IMG),
  '차트 스크립트': plain('', `<h1>${WORD}</h1><canvas id="canvas"></canvas><script>new Chart(document.getElementById('canvas'))</script>`),
  'body 레이아웃 CSS': plain('<style>html,body{height:100%;margin:0;display:grid;place-items:center;font-family:Arial}</style>', BODY),
  '거대한 z-index 메뉴': plain('<style>nav{position:fixed;top:0;left:0;right:0;height:200px;background:red;z-index:2147483647}</style>', `<nav>메뉴</nav>${BODY}`),
};
for (const [name, src] of Object.entries(cases)) {
  const f = path.join(OUT, name.replace(/[^\w가-힣]/g, '_') + '.html');
  fs.writeFileSync(f, src);
  const r = run('ensure', f);
  const c = run('check', f);
  const after = fs.readFileSync(f, 'utf-8');
  const keep = !src.includes(WORD) || after.includes(WORD);
  const img = !src.includes(png) || name.includes('스크립트') || after.includes(png);
  ok(`A4 ${name}`, c.status === 0 && keep && img, c.status ? c.stdout.trim().split('\n').slice(-2).join(' ') : !keep ? '본문 사라짐' : !img ? '그림 사라짐' : '');
  const before = fs.readFileSync(f);
  run('ensure', f);
  ok(`A4 ${name}: 다시 돌려도 같음`, before.equals(fs.readFileSync(f)));
  if (r.status) console.log('   ', r.stderr.trim());
}

// 닫지 않은 <style>이 글을 모두 삼킨 파일. 빈 문서로 바꾸어 "완성"이라 하지 않고, 까닭을 알리고 그대로 둔다(1.9.0)
{
  const f = path.join(OUT, '잘린_HTML.html');
  fs.writeFileSync(f, plain('<style>h1{color:red', BODY).slice(0, 80 + WORD.length));
  const before = fs.readFileSync(f);
  const r = run('ensure', f);
  ok('A4 잘린 HTML은 고치지 않고 까닭을 알림', r.status !== 0 && before.equals(fs.readFileSync(f)) && /본문이 비어 있어.*닫지 않은/.test(r.stderr), r.stdout + r.stderr);
}

// R6·R7: 문서가 스스로 숨긴 긴 글, 그라데이션 글자는 문서 CSS를 버릴 이유가 아니다(브라우저 시험)
{
  const long = '감춘 내용이 아주 깁니다 '.repeat(30);
  const grad = 'background:linear-gradient(90deg,#c00,#00c);-webkit-background-clip:text;background-clip:text';
  const keepCss = {
    'R6 hidden 속성 안의 긴 글': [plain('<style>.K{color:#123}</style>', `<h1 class=K>제목</h1><div hidden>${long}</div>`), '.K{color:#123}'],
    'R6 닫힌 dialog·details 안의 긴 글': [plain('<style>.K{color:#123}</style>', `<h1 class=K>제목</h1><dialog><p>${long}</p></dialog><details><summary>더 보기</summary><p>${long}</p></details>`), '.K{color:#123}'],
    'R7 그라데이션 글자(color:transparent)': [plain(`<style>.G{${grad};color:transparent}</style>`, `<h1 class=G>${'그라데이션 제목입니다 '.repeat(6)}</h1><p>짧은 글</p>`), 'background-clip:text'],
    'R7 그라데이션 글자(text-fill-color)': [plain(`<style>.G{${grad};-webkit-text-fill-color:transparent}</style>`, `<h1 class=G>${'그라데이션 제목입니다 '.repeat(6)}</h1><p>짧은 글</p>`), 'text-fill-color:transparent'],
  };
  for (const [name, [src, css]] of Object.entries(keepCss)) {
    const f = path.join(OUT, name.replace(/[^\w가-힣]/g, '_') + '.html');
    fs.writeFileSync(f, src);
    const r = run('ensure', f);
    const c = run('check', f);
    const after = fs.readFileSync(f, 'utf-8');
    ok(`${name}: 완성이고 문서 CSS를 지킴`, r.status === 0 && c.status === 0 && after.includes(css) && !r.stdout.includes('스타일을 버리고'), r.stdout + r.stderr + c.stdout);
    const before = fs.readFileSync(f);
    ok(`${name}: 다시 돌려도 같음`, run('ensure', f).status === 0 && before.equals(fs.readFileSync(f)));
  }
  // 정말 안 보이는 글자는 여전히 잡는다(문서가 숨긴 글을 빼도 투명 글자는 투명이다)
  // A3: 장표 안쪽이 height:100%로 쪽을 채우는 경우 원래 쪽 요소가 높이 0으로 접히면 안 된다
  {
    const body = path.join(OUT, '.doc-kit', 'fill.body.html');
    fs.mkdirSync(path.dirname(body), {recursive: true});
    fs.writeFileSync(body, `<style>.shell{position:relative;width:100%;height:100%;overflow:hidden;background:#0c1a2e;color:#fff}.grid{position:absolute;inset:200px 80px}</style>
<section data-page data-title="표지"><div class="shell"><div class="grid"><h1>꽉 찬 장표 제목</h1><p>본문입니다</p></div></div></section>
<section data-page data-title="둘째"><div class="shell"><div class="grid"><h2>둘째 쪽</h2><p>본문입니다</p></div></div></section>`);
    const out = path.join(OUT, 'A3_fill_slide.html');
    const rb = run('build', body, '-o', out, '--type', 'slide');
    const cb = run('check', out);
    ok('A3 height:100%로 쪽을 채우는 장표가 보이고 문서 CSS를 지킴', rb.status === 0 && cb.status === 0 && !rb.stdout.includes('스타일을 버리고') && fs.readFileSync(out, 'utf-8').includes('#0c1a2e'), rb.stdout + rb.stderr + cb.stdout);
  }
  const f = path.join(OUT, 'R7_투명_글자_그대로_잡음.html');
  fs.writeFileSync(f, plain('<style>h1,p{-webkit-text-fill-color:transparent}</style>', BODY));
  const r = run('ensure', f);
  ok('R7 그라데이션 없는 투명 글자는 여전히 스타일을 버려 보이게 함', r.status === 0 && run('check', f).status === 0 && r.stdout.includes('스타일을 버리고'), r.stdout + r.stderr);
}

// 키트 파일이 망가진 경우
const base = path.join(OUT, 'base.html');
fs.writeFileSync(path.join(OUT, 'base.md'), `---\ntitle: 기준\ntype: slide\n---\n# ${WORD}\n본문\n\nNotes:\n메모보존\n\n---\n# 둘째\n둘째 쪽\n`);
run('build', path.join(OUT, 'base.md'), '-o', base);
ok('빌드 기준 파일 check', run('check', base).status === 0);
const kit = fs.readFileSync(base, 'utf-8');
const broken = {
  '코드 일부 삭제': kit.replace(/function resize\(\)/, 'function gone()'),
  '코드 태그 삭제': kit.replace(/<script id="dk-kit-code">[\s\S]*?<\/script>/, ''),
  '스타일 변경': kit.replace('.dk-controls{', '.dk-controls{display:none;'),
  '잘린 파일': kit.slice(0, kit.indexOf('</main>') + 200),
  '옛 버전 표식': kit.replace(/data-doc-kit="[^"]+"/, 'data-doc-kit="0.9.0"').replace(/content="1\.0\.0"/, 'content="0.9.0"'),
  '메모 자료 깨짐': kit.replace(/<script id="dk-book" type="application\/json">/, '<script id="dk-book" type="application/json">{broken'),
  '쪽 추가': kit.replace('</main>', `<section class="dk-page"><div class="dk-page-inner"><h1>추가쪽${WORD}</h1></div></section></main>`),
  '파일 끝 이어 쓰기': kit + `<section><h1>이어쓴쪽${WORD}</h1></section>`,
  '모델 스크립트 삽입': kit.replace('</h1>', '</h1><script>alert(1)</script>'),
};
for (const [name, src] of Object.entries(broken)) {
  const f = path.join(OUT, `kit_${name.replace(/\W/g, '_')}.html`);
  fs.writeFileSync(f, src);
  const before = run('check', f, '--no-browser').status;
  run('ensure', f);
  const c = run('check', f);
  const after = fs.readFileSync(f, 'utf-8');
  const notes = name === '메모 자료 깨짐' || name === '잘린 파일' ? true : after.includes('메모보존');
  ok(`A4 키트 파일 ${name}`, before !== 0 || name === '쪽 추가' || name === '파일 끝 이어 쓰기' ? c.status === 0 && after.includes(WORD) && notes : false, c.stdout.trim().split('\n').pop());
}
const added = fs.readFileSync(path.join(OUT, 'kit_쪽_추가.html'.replace(/\W/g, '_')).replace('kit_쪽_추가', 'kit_____') , {encoding: 'utf-8', flag: 'a+'});
void added;

// A5 왕복: extract → 고치기 → apply
const body = path.join(OUT, 'edit.body.html');
ok('extract', run('extract', base, '-o', body).status === 0);
const idBefore = /data-doc-id="([^"]+)"/.exec(kit)[1];
fs.writeFileSync(body, fs.readFileSync(body, 'utf-8').replace('둘째 쪽', '고친 둘째 쪽'));
ok('apply', run('apply', body, base).status === 0);
const applied = fs.readFileSync(base, 'utf-8');
ok('apply 뒤 내용·메모·문서 id 유지, 판 번호 증가', applied.includes('고친 둘째 쪽') && applied.includes('메모보존') && applied.includes(`data-doc-id="${idBefore}"`) && applied.includes('data-doc-rev="2"'));
ok('apply 뒤 check', run('check', base).status === 0);
fs.writeFileSync(path.join(OUT, 'old.html'), kit.replace(/data-doc-kit="[^"]+"/, 'data-doc-kit="0.9.0"'));
ok('upgrade', run('upgrade', path.join(OUT, 'old.html')).status === 0 && run('check', path.join(OUT, 'old.html')).status === 0);
fs.writeFileSync(path.join(OUT, 'new.html'), kit.replace(/data-doc-kit="[^"]+"/, 'data-doc-kit="99.0.0"'));
const newer = fs.readFileSync(path.join(OUT, 'new.html'));
run('ensure', path.join(OUT, 'new.html'));
ok('더 새 버전은 건드리지 않음', newer.equals(fs.readFileSync(path.join(OUT, 'new.html'))));
fs.writeFileSync(path.join(OUT, 'off.html'), plain('<meta name="doc-kit" content="off">', '<p>x</p>'));
const off = fs.readFileSync(path.join(OUT, 'off.html'));
run('ensure', path.join(OUT, 'off.html'));
const offCheck = run('check', path.join(OUT, 'off.html'));
ok('off 표식은 건드리지 않고 제외됨 보고', off.equals(fs.readFileSync(path.join(OUT, 'off.html'))) && offCheck.stdout.includes('제외됨'));

// 문서 형태와 그림 넣기
fs.writeFileSync(path.join(OUT, 'pic.png'), Buffer.from(png.split(',')[1], 'base64'));
fs.writeFileSync(path.join(OUT, 'form.md'), `# 그림 문서\n\n![그림](pic.png)\n\n![없는 그림](nope.png)\n`);
for (const type of ['a4', 'a4-landscape', 'auto', 'slide']) {
  const f = path.join(OUT, `form_${type}.html`);
  const r = run('build', path.join(OUT, 'form.md'), '-o', f, '--type', type);
  const s = fs.readFileSync(f, 'utf-8');
  ok(`형태 ${type}: 그림이 파일 안에, 없는 그림은 경고`, r.status === 0 && s.includes('data:image/png') && r.stdout.includes('nope.png') && run('check', f).status === 0, r.stderr);
}
fs.writeFileSync(path.join(OUT, 'custom.html'), plain('', '<section data-page data-w="1024" data-h="768"><h1>사대삼</h1></section><section data-page data-w="500" data-h="700"><h1>세로</h1></section>'));
run('ensure', path.join(OUT, 'custom.html'));
const cs = fs.readFileSync(path.join(OUT, 'custom.html'), 'utf-8');
ok('custom: 쪽마다 크기', cs.includes('--dk-w:1024px;--dk-h:768px') && cs.includes('--dk-w:500px;--dk-h:700px') && cs.includes('@page dk-500x700{size:500px 700px'));

// 입력 경계: 사용자 문서를 잃지 않고, 뷰어 없는 파일을 남기지 않는다
const EDGE = path.join(OUT, 'edge');
fs.mkdirSync(EDGE, {recursive: true});
const ef = (name) => path.join(EDGE, name);
const has = (f, word) => fs.readFileSync(f).includes(Buffer.from(word));
const backups = (name) => {
  const d = path.join(EDGE, '.doc-kit', 'backup');
  return fs.existsSync(d) ? fs.readdirSync(d).filter((n) => n.startsWith(name + '.')) : [];
};
fs.writeFileSync(ef('pic.png'), Buffer.from(png.split(',')[1], 'base64'));
fs.writeFileSync(ef('매출100%.png'), Buffer.from(png.split(',')[1], 'base64'));
fs.mkdirSync(ef('d'), {recursive: true});

// 15·51: --- 만으로는 장표가 되지 않는다. auto 문서의 --- 는 가로줄이고(1.3.0), 쪽은 <!-- page -->로 나눈다
const para = '문단 내용입니다. '.repeat(30);
fs.writeFileSync(ef('report.md'), `# 보고서\n\n${Array(25).fill(para).join('\n\n')}\n\n---\n\n# 둘째\n\n${Array(25).fill(para).join('\n\n')}\n`);
const rep1 = run('build', ef('report.md'), '-o', ef('report.html'));
const repHtml = fs.readFileSync(ef('report.html'), 'utf-8');
ok('15·51 type 없는 --- 마크다운은 auto 한 쪽에 가로줄, 완성', rep1.status === 0 && (repHtml.match(/data-dk-size="auto"/g) || []).length === 1 && repHtml.includes('<hr>') && !repHtml.includes('data-dk-size="slide"'), rep1.stdout + rep1.stderr);
fs.writeFileSync(ef('report2.md'), `# 보고서\n\n첫 쪽\n\n<!-- page -->\n\n# 둘째\n\n둘째 쪽\n`);
run('build', ef('report2.md'), '-o', ef('report2.html'), '--no-browser');
ok('15·51 auto 문서는 <!-- page -->로 쪽을 나눔', (fs.readFileSync(ef('report2.html'), 'utf-8').match(/data-dk-size="auto"/g) || []).length === 2);
fs.writeFileSync(ef('a4two.md'), '---\ntype: a4\n---\n# 하나\n\n---\n\n# 둘\n');
run('build', ef('a4two.md'), '-o', ef('a4two.html'), '--no-browser');
ok('15·51 a4 문서는 --- 가 그대로 쪽 구분', (fs.readFileSync(ef('a4two.html'), 'utf-8').match(/data-dk-size="a4"/g) || []).length === 2);
// 마크다운 읽기 좋게(1.3.0): GitHub 알림 상자와 각주를 글자가 아니라 모양으로 낸다
fs.writeFileSync(ef('gfm.md'), '# 표본\n\n> [!NOTE]\n> 잠정치입니다.\n\n> [!WARNING]\n> 성수기와 겹칩니다.\n\n본문입니다.[^1]\n\n- [x] 끝남\n- [ ] 남음\n\n[^1]: 내부 설문 기준.\n');
const gfm = run('build', ef('gfm.md'), '-o', ef('gfm.html'), '--no-browser');
const gfmHtml = fs.readFileSync(ef('gfm.html'), 'utf-8');
const gfmBody = gfmHtml.slice(gfmHtml.indexOf('<main'), gfmHtml.indexOf('</main>'));
ok('1.3.0 알림 상자는 한국어 제목의 상자로', gfm.status === 0 && gfmBody.includes('markdown-alert-note') && gfmBody.includes('>참고</p>') && gfmBody.includes('markdown-alert-warning') && gfmBody.includes('>주의</p>') && !gfmBody.includes('[!NOTE]') && !gfmBody.includes('undefined'), gfmBody.slice(0, 600));
ok('1.3.0 각주는 위 첨자와 각주 목록으로', gfmBody.includes('data-footnote-ref') && gfmBody.includes('class="footnotes"') && !gfmBody.includes('[^1]'), gfmBody.slice(-600));
ok('1.3.0 할 일 목록 체크 상자', (gfmBody.match(/type="checkbox"/g) || []).length === 2);
ok('1.3.0 그 파일이 check 통과', run('check', ef('gfm.html'), '--no-browser').status === 0);
// 1.9.0: 본문에 직접 쓴 HTML 안의 빈 줄. 마크다운 규칙대로면 그래프가 빈 줄에서 끊기고, 들여 쓴 표와 카드가 코드로 바뀐다
{
  const body = [
    '# 표본', '',
    '<svg viewBox="0 0 400 120" width="400" height="120">', '  <text x="0" y="30">첫 줄</text>', '  <rect x="80" y="14" width="200" height="22"/>', '', '  <text x="0" y="80">둘째 줄</text>', '  <rect x="80" y="64" width="120" height="22"/>', '</svg>', '',
    '그래프 아래 **굵은 글**입니다.', '',
    '<div class="grid">', '', '    <div class="card">카드 하나</div>', '', '    <div class="card">카드 둘</div>', '', '</div>', '',
    '<table>', '  <tr>', '', '    <td>', '', '**칸 안의 굵은 글**', '', '    </td>', '  </tr>', '</table>', '',
    '문장 속 `<svg>` 표기는 글입니다.', '', '    들여 쓴 <b>코드</b>', '', '```html', '<svg>', '', '<text>보기</text>', '</svg>', '```', '',
  ].join('\n');
  for (const [name, text] of [['LF', body], ['CRLF', body.replaceAll('\n', '\r\n')]]) {
    fs.writeFileSync(ef('svgblank.md'), text);
    const r = run('build', ef('svgblank.md'), '-o', ef('svgblank.html'), '--no-browser');
    const html = fs.readFileSync(ef('svgblank.html'), 'utf-8');
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    const svg = /<svg viewBox="0 0 400 120"[\s\S]*?<\/svg>/.exec(main)?.[0] || '';
    ok(`1.9.0 빈 줄이 든 그래프가 끊기지 않음(${name})`, r.status === 0 && (svg.match(/<rect/g) || []).length === 2 && (svg.match(/<text/g) || []).length === 2 && !/<p\b/.test(svg), (svg || r.stdout + r.stderr).slice(0, 300));
    ok(`1.9.0 빈 줄로 띄운 카드와 표가 코드로 바뀌지 않음(${name})`, (main.match(/<div class="card"/g) || []).length === 2 && /<td>\s*<p>\s*<strong[^>]*>[^<]*칸 안의 굵은 글/.test(main.replace(/<span[^>]*>|<\/span>/g, '')) && /<strong[^>]*>굵은 글/.test(main), /<div class="grid"[\s\S]{0,200}/.exec(main)?.[0]);
    ok(`1.9.0 진짜 코드와 문장 속 태그는 글로 남음(${name})`, (main.match(/<pre\b/g) || []).length === 2 && main.includes('&lt;svg&gt;</code> 표기') && main.includes('&lt;text&gt;보기&lt;/text&gt;'), main.slice(-250));
  }
}
fs.writeFileSync(ef('deck.md'), '---\ntype: slide\n---\n# 장표\n\n---\n# 둘째\n');
run('build', ef('deck.md'), '-o', ef('deck.html'));
ok('15·51 type: slide를 적으면 장표', fs.readFileSync(ef('deck.html'), 'utf-8').includes('data-dk-size="slide"'));
// 가벼운 형태(1.4.0): 마크다운 auto 문서는 글꼴을 싣지 않는다. 쪽이 정해진 문서와 HTML 입력은 한글 전체를 싣는다
const size = (f) => fs.statSync(f).size;
const lite = (f) => has(f, '<meta name="doc-font" content="system">');
// 1.8.0부터는 쓴 글자만 담아 크기로는 가를 수 없다. 담은 글꼴 조각이 있는지로 본다
const embedded = (f) => has(f, 'data:font/woff2;base64,');
ok('1.4.0 마크다운 auto 문서는 글꼴 없이 200KB 아래', size(ef('gfm.html')) < 200e3 && lite(ef('gfm.html')), String(size(ef('gfm.html'))));
ok('1.4.0 마크다운 장표는 글꼴을 실음', embedded(ef('deck.html')) && !lite(ef('deck.html')), String(size(ef('deck.html'))));
fs.writeFileSync(ef('fullmd.md'), '---\nfont: full\n---\n# 글꼴 실음\n\n본문\n');
run('build', ef('fullmd.md'), '-o', ef('fullmd.html'), '--no-browser');
ok('1.4.0 앞머리 font: full이면 마크다운도 글꼴을 실음', embedded(ef('fullmd.html')) && run('check', ef('fullmd.html'), '--no-browser').status === 0);
run('build', ef('deck.md'), '-o', ef('deck_lite.html'), '--font', 'system', '--no-browser');
ok('1.4.0 --font system이면 장표도 가벼운 형태', size(ef('deck_lite.html')) < 200e3 && lite(ef('deck_lite.html')) && run('check', ef('deck_lite.html'), '--no-browser').status === 0);
fs.writeFileSync(ef('htmlin.html'), plain('', `<h1>${WORD}</h1>`));
run('build', ef('htmlin.html'), '-o', ef('htmlin_out.html'), '--no-browser');
ok('1.4.0 HTML 입력은 그대로 글꼴을 실음', embedded(ef('htmlin_out.html')) && !lite(ef('htmlin_out.html')));
const liteBody = path.join(EDGE, 'gfm.body.html');
run('extract', ef('gfm.html'), '-o', liteBody);
ok('1.4.0 extract가 가벼운 형태 표식을 남김', fs.readFileSync(liteBody, 'utf-8').includes('<meta name="doc-font" content="system">'));
fs.writeFileSync(liteBody, fs.readFileSync(liteBody, 'utf-8').replace('본문입니다.', '본문을 고쳤습니다.'));
const la = run('apply', liteBody, ef('gfm.html'), '--no-browser');
ok('1.4.0 apply 뒤에도 가벼운 형태', la.status === 0 && lite(ef('gfm.html')) && size(ef('gfm.html')) < 200e3 && has(ef('gfm.html'), '본문을 고쳤습니다.'), la.stdout + la.stderr);
fs.writeFileSync(liteBody, fs.readFileSync(liteBody, 'utf-8').replace('<meta name="doc-font" content="system">', '').replace('본문을 고쳤습니다.', '표식 없이 고쳤습니다.'));
run('apply', liteBody, ef('gfm.html'), '--no-browser');
ok('1.4.0 표식 없는 본문을 apply해도 원래 형태를 이음', lite(ef('gfm.html')) && has(ef('gfm.html'), '표식 없이 고쳤습니다.') && run('check', ef('gfm.html'), '--no-browser').status === 0);
const forged = fs.readFileSync(ef('gfm.html'), 'utf-8').replace(/(<style id="dk-font-style">)[^<]*/, '$1/* 다른 글자 */');
fs.writeFileSync(ef('gfm_forged.html'), forged);
ok('1.4.0 글꼴 부품을 바꾸면 check 실패', run('check', ef('gfm_forged.html'), '--no-browser').status === 1);

// 16·49: 이상한 경로 하나로 문서 전체가 실패하지 않는다
const oddRefs = {
  'img 퍼센트': '<img src="없음100%.png">',
  'img 질의만': '<img src="?v=1">',
  'img 폴더': '<img src="./">',
  'img 폴더2': '<img src="d">',
  'link 빈': '<link rel="stylesheet" href="">',
  'link 폴더': '<link rel="stylesheet" href="./">',
  'css url 폴더': '<style>h1{background:url(d)}</style>',
};
for (const [name, frag] of Object.entries(oddRefs)) {
  const f = ef(`odd_${name.replace(/\W/g, '_')}.html`);
  fs.writeFileSync(f, plain('', `<h1>${WORD}</h1>${frag}`));
  const r = run('ensure', f, '--no-browser');
  ok(`16·49 ${name}: ensure 성공, 키트 있음, 경고`, r.status === 0 && has(f, 'dk-kit-code') && has(f, WORD) && run('check', f, '--no-browser').status === 0 && (r.stdout.includes('경고') || name.startsWith('link')), r.stdout + r.stderr);
}
fs.writeFileSync(ef('pct.html'), plain('', `<h1>${WORD}</h1><img src="매출100%.png">`));
run('ensure', ef('pct.html'), '--no-browser');
ok('16·49 이름에 %가 든 실제 그림은 파일 안에 넣음', has(ef('pct.html'), 'data:image/png') && !has(ef('pct.html'), '매출100%.png'));
fs.writeFileSync(ef('idtext.html'), plain('', `<h1>${WORD}</h1><p>id=dk-document 라는 글자</p>`));
const idt = run('ensure', ef('idtext.html'), '--no-browser');
ok('16 본문 글자의 id=dk-document는 키트로 오인하지 않음', idt.status === 0 && has(ef('idtext.html'), 'id=dk-document 라는 글자') && run('check', ef('idtext.html'), '--no-browser').status === 0, idt.stderr);

// 30: CSS 배경과 SVG image
fs.writeFileSync(ef('bg.html'), plain('<style>.cover{background:url(pic.png)}.none{background:url(nope.png)}</style>', `<h1>${WORD}</h1><div style="background-image:url('pic.png')">칸</div><svg><image href="pic.png"/></svg><svg xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="pic.png"/></svg><svg><rect fill="url(#g)"/></svg>`));
const bg = run('ensure', ef('bg.html'), '--no-browser');
const bgs = fs.readFileSync(ef('bg.html'), 'utf-8');
ok('30 CSS·인라인·SVG 그림이 파일 안으로', !/url\(['"]?pic\.png|href="pic\.png"/.test(bgs) && (bgs.match(/data:image\/png/g) || []).length >= 4 && bgs.includes('url(#g)'), bgs.match(/.{30}pic\.png.{10}/)?.[0]);
ok('30 못 찾은 CSS 그림은 경고', bg.stdout.includes('nope.png'), bg.stdout);
fs.mkdirSync(ef('css'), {recursive: true});
fs.writeFileSync(ef('css/a.css'), '.x{background:url(../pic.png)}');
fs.writeFileSync(ef('linked.html'), plain('<link rel="stylesheet" href="css/a.css">', `<h1>${WORD}</h1>`));
run('ensure', ef('linked.html'), '--no-browser');
ok('30 스타일 파일의 url은 그 파일 기준으로 찾음', has(ef('linked.html'), 'data:image/png') && !has(ef('linked.html'), '../pic.png'));

// 31·38: 인코딩
const ASCII = (s) => Buffer.from(s, 'latin1');
const HAN = Buffer.from([0xc7, 0xd1, 0xb1, 0xdb]); // EUC-KR로 "한글"
fs.writeFileSync(ef('euc.html'), Buffer.concat([ASCII('<!doctype html><html><head><meta charset="euc-kr"><title>t</title></head><body><h1>'), HAN, ASCII('</h1></body></html>')]));
const euc = run('ensure', ef('euc.html'), '--no-browser');
ok('31·38 EUC-KR은 한글을 지켜 UTF-8로 입힘', euc.status === 0 && has(ef('euc.html'), '한글') && !has(ef('euc.html'), '�') && run('check', ef('euc.html'), '--no-browser').status === 0, euc.stderr);
fs.writeFileSync(ef('u16.html'), Buffer.from('﻿<!doctype html><title>t</title><h1>유니코드</h1>', 'utf16le'));
const u16 = run('ensure', ef('u16.html'), '--no-browser');
ok('31·38 UTF-16도 글자를 지킴', u16.status === 0 && has(ef('u16.html'), '유니코드'), u16.stderr);
const garbled = Buffer.concat([ASCII('<!doctype html><title>t</title><h1>'), HAN, ASCII('</h1>')]);
fs.writeFileSync(ef('nometa.html'), garbled);
const nm = run('ensure', ef('nometa.html'), '--no-browser');
ok('31·38 풀 수 없으면 덮어쓰지 않고 오류', nm.status === 2 && garbled.equals(fs.readFileSync(ef('nometa.html'))) && nm.stderr.includes('인코딩'), nm.stderr);
ok('31·38 check도 깨진 글자로 완성이라 하지 않음', run('check', ef('nometa.html'), '--no-browser').status === 2);
// R5: 끝에서 멀티바이트 글자가 잘린 UTF-8은 잘린 조각만 빼고 받는다. 중간이 깨진 파일은 지금처럼 거부한다
const cut = Buffer.concat([Buffer.from('<!doctype html><h1>제목</h1><p>본문입니다 '), Buffer.from('한').subarray(0, 2)]);
fs.writeFileSync(ef('cut.html'), cut);
const cutR = run('ensure', ef('cut.html'), '--no-browser');
ok('R5 끝이 잘린 한국어 HTML도 입히고 경고', cutR.status === 0 && has(ef('cut.html'), '본문입니다') && !has(ef('cut.html'), '�') && cutR.stdout.includes('잘린 글자') && run('check', ef('cut.html'), '--no-browser').status === 0, cutR.stdout + cutR.stderr);
const cutMid = Buffer.concat([Buffer.from('<!doctype html><h1>제'), Buffer.from([0xff]), Buffer.from('목</h1><p>본문'), Buffer.from('한').subarray(0, 2)]);
fs.writeFileSync(ef('cutmid.html'), cutMid);
const cutM = run('ensure', ef('cutmid.html'), '--no-browser');
ok('R5 중간이 깨진 파일은 여전히 거부하고 그대로 둠', cutM.status === 2 && cutMid.equals(fs.readFileSync(ef('cutmid.html'))), cutM.stdout + cutM.stderr);
// R10: iframe·object·embed·noscript를 지우면 알린다
fs.writeFileSync(ef('frames.html'), plain('', `<h1>${WORD}</h1><iframe src="https://x.example"></iframe><object data="a.pdf"></object><embed src="b.swf"><noscript><p>스크립트 없음</p></noscript>`));
const fr = run('ensure', ef('frames.html'), '--no-browser');
ok('R10 지운 요소를 경고로 알림', fr.status === 0 && /지운 요소: .*iframe 1개/.test(fr.stdout) && fr.stdout.includes('object 1개') && fr.stdout.includes('embed 1개') && fr.stdout.includes('noscript 1개') && fr.stdout.includes('외부 내용을 띄우지 않습니다'), fr.stdout + fr.stderr);
// R9: v<버전> 태그 뒤로는 같은 버전의 키트 해시를 바꾸지 못한다
{
  const {guardRelease, taggedVersions} = await import('../tools/release-guard.mjs');
  const rel = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-kit-rel-'));
  const g = (...a) => execFileSync('git', ['-C', rel, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {stdio: 'ignore'});
  const H = {code: 'a', style: 'b', base: 'c', font: 'd'};
  fs.mkdirSync(path.join(rel, 'src/kit'), {recursive: true});
  fs.writeFileSync(path.join(rel, 'src/kit/versions.json'), JSON.stringify({'1.0.0': H}));
  g('init', '-q');
  g('add', '-A');
  g('commit', '-qm', 'x');
  let noTag = true;
  try {
    guardRelease(rel, '1.0.0', {...H, code: 'z'});
  } catch {
    noTag = false;
  }
  ok('R9 태그가 없으면(배포 전) 해시를 덮어써도 됨', noTag && taggedVersions(rel, '1.0.0') === null);
  g('tag', 'v1.0.0');
  let msg = '';
  try {
    guardRelease(rel, '1.0.0', {...H, code: 'z'});
  } catch (e) {
    msg = e.message;
  }
  ok('R9 태그 뒤 같은 버전의 해시가 바뀌면 버전을 올리라며 멈춤', msg.includes('버전을 올린') && msg.includes('code'), msg);
  let same = true;
  try {
    guardRelease(rel, '1.0.0', H);
    guardRelease(rel, '1.0.1', {...H, code: 'z'});
  } catch {
    same = false;
  }
  ok('R9 같은 해시이거나 버전을 올리면 통과', same);
  fs.rmSync(rel, {recursive: true, force: true});
}

// 36: build가 있던 결과를 지키고 알린다
fs.writeFileSync(ef('n.md'), '# 첫판\n');
run('build', ef('n.md'), '-o', ef('n.html'));
fs.writeFileSync(ef('n.html'), fs.readFileSync(ef('n.html'), 'utf-8').replace('첫판', '사용자수정'));
fs.writeFileSync(ef('n.md'), '# 둘째판\n');
const b2 = run('build', ef('n.md'), '-o', ef('n.html'));
ok('36 다시 build하면 사용자 수정본을 백업하고 경고', backups('n.html').some((n) => fs.readFileSync(path.join(EDGE, '.doc-kit/backup', n), 'utf-8').includes('사용자수정')) && b2.stdout.includes('백업'), b2.stdout);
fs.writeFileSync(ef('notes.html'), '<h1>손으로쓴내용</h1>');
fs.writeFileSync(ef('notes.md'), '# 새글\n');
const b3 = run('build', ef('notes.md'), '-o', ef('notes.html'));
ok('36 손으로 쓴 HTML도 백업하고 경고', backups('notes.html').length === 1 && b3.stdout.includes('덮어썼습니다'), b3.stdout);

// 12·21·35: 사본
fs.writeFileSync(ef('dash.html'), plain('', `<h1>${WORD}</h1><script>x()</script>`));
const dashCopy = ef('dash_편집용.html');
run('ensure', ef('dash.html'), '-o', dashCopy, '--no-browser');
fs.writeFileSync(ef('dash.html'), plain('', `<h1>${WORD}판2</h1><script>x()</script>`));
const c2 = run('ensure', ef('dash.html'), '-o', dashCopy, '--no-browser');
ok('12·21·35 고치지 않은 사본은 백업 뒤 새로 만듦', has(dashCopy, `${WORD}판2`) && backups('dash_편집용.html').length === 1 && c2.stdout.includes('이전 판'), c2.stdout);
fs.writeFileSync(dashCopy, fs.readFileSync(dashCopy, 'utf-8').replace(`${WORD}판2`, '사용자가고친제목'));
const edited = fs.readFileSync(dashCopy);
fs.writeFileSync(ef('dash.html'), plain('', `<h1>${WORD}판3</h1><script>x()</script>`));
const c3 = run('ensure', ef('dash.html'), '-o', dashCopy, '--no-browser');
const second = ef('dash_편집용_2.html');
ok('12·21·35 고친 사본은 그대로 두고 새 이름으로 내고 알림', edited.equals(fs.readFileSync(dashCopy)) && has(second, `${WORD}판3`) && backups('dash_편집용.html').length === 2 && c3.stdout.includes('dash_편집용_2.html'), c3.stdout);
fs.writeFileSync(ef('dash.html'), plain('', `<h1>${WORD}판4</h1><script>x()</script>`));
run('ensure', ef('dash.html'), '-o', dashCopy, '--no-browser');
ok('12·21·35 새 이름 사본을 안 고쳤으면 그 이름을 다시 씀(이름이 늘지 않음)', has(second, `${WORD}판4`) && !fs.existsSync(ef('dash_편집용_3.html')) && edited.equals(fs.readFileSync(dashCopy)));

// 기본 모양: 마크다운 문서는 본문에 <style>을 덧붙여도 기본 모양을 지키고, extract·apply 뒤에도 유지한다. 자체 스타일이 있는 HTML은 쓰지 않는다
{
  const isPlain = (f) => /<main id="dk-document" data-dk-plain=""/.test(fs.readFileSync(f, 'utf-8'));
  fs.writeFileSync(ef('tweak.md'), `# ${WORD}\n\n<style>table{font-size:14px}</style>\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |\n`);
  run('build', ef('tweak.md'), '-o', ef('tweak.html'), '--no-browser');
  const tweak = fs.readFileSync(ef('tweak.html'), 'utf-8');
  ok('기본 모양: 마크다운에 덧붙인 style이 있어도 기본 모양을 씀', isPlain(ef('tweak.html')) && tweak.includes('font-size:14px'), tweak.slice(0, 300));
  const ex = run('extract', ef('tweak.html'));
  const bodyFile = /본문: (.+)/.exec(ex.stdout)?.[1]?.trim();
  ok('기본 모양: 본문 파일에 표식이 남음', !!bodyFile && fs.readFileSync(bodyFile, 'utf-8').includes('<meta name="doc-style" content="plain">'), ex.stdout);
  fs.writeFileSync(bodyFile, fs.readFileSync(bodyFile, 'utf-8').replace('<td>1</td>', '<td>하나</td>'));
  const ap = run('apply', bodyFile, ef('tweak.html'), '--no-browser');
  ok('기본 모양: apply 뒤에도 유지', ap.status === 0 && isPlain(ef('tweak.html')) && has(ef('tweak.html'), '하나'), ap.stdout + ap.stderr);
  fs.writeFileSync(ef('designed.html'), plain('<style>body{background:#000}h1{color:red}</style>', `<h1>${WORD}</h1>`));
  run('ensure', ef('designed.html'), '--no-browser');
  ok('기본 모양: 자체 스타일이 있는 HTML은 쓰지 않음', !isPlain(ef('designed.html')));
}

// 47: ensure는 마크다운을 쓰지 않는다
fs.writeFileSync(ef('m.md'), `# ${WORD}\n`);
const mdBefore = fs.readFileSync(ef('m.md'));
const em = run('ensure', ef('m.md'), '--no-browser');
ok('47 ensure는 .md를 그대로 두고 .html을 냄', em.status === 0 && mdBefore.equals(fs.readFileSync(ef('m.md'))) && has(ef('m.html'), WORD) && run('check', ef('m.html'), '--no-browser').status === 0, em.stdout);
const em2 = run('build', ef('m.md'), '-o', ef('m.md'));
ok('47 build도 입력 .md에 쓰지 않음', em2.status === 2 && mdBefore.equals(fs.readFileSync(ef('m.md'))));

// 5·28·32·48·22: extract·apply
fs.writeFileSync(ef('two.md'), '---\ntitle: 옛제목\n---\n# 옛제목\n첫 쪽\n\n<!-- page -->\n# 둘\n둘째 쪽\n');
run('build', ef('two.md'), '-o', ef('two.html'));
const twoBefore = fs.readFileSync(ef('two.html'));
const self = run('extract', ef('two.html'), '-o', ef('two.html'));
ok('5 extract 입력=출력 거부', self.status === 2 && twoBefore.equals(fs.readFileSync(ef('two.html'))), self.stderr);
ok('5 키트 파일이 아니면 extract 거부', run('extract', ef('notes.md')).status === 2);
const dflt = run('extract', ef('two.html'));
const twoBody = path.join(EDGE, '.doc-kit', 'two.body.html');
ok('5 -o가 없으면 .doc-kit/에 저장', dflt.status === 0 && dflt.stdout.includes(twoBody) && fs.existsSync(twoBody), dflt.stdout);
// 22: 제목 고치기
let tb = fs.readFileSync(twoBody, 'utf-8');
ok('22 제목에서 나온 쪽 제목은 data-title로 박지 않음', !tb.includes('data-title="옛제목"'));
fs.writeFileSync(twoBody, tb.replace(/>옛제목<\/h1>/, '>새제목</h1>'));
run('apply', twoBody, ef('two.html'));
const twoAfter = fs.readFileSync(ef('two.html'), 'utf-8');
const twoBook = JSON.parse(/<script id="dk-book"[^>]*>([\s\S]*?)<\/script>/.exec(twoAfter)[1]);
ok('22 h1을 고치면 쪽 제목과 문서 제목이 함께 바뀜', twoBook.pages[0].title === '새제목' && twoBook.title === '새제목' && twoAfter.includes('<title>새제목</title>'), JSON.stringify(twoBook.title));
// 48: 쪽이 줄면 경고와 rc=1
run('extract', ef('two.html'));
tb = fs.readFileSync(twoBody, 'utf-8');
const onePage = tb.slice(0, tb.lastIndexOf('<section'));
fs.writeFileSync(twoBody, onePage);
const sh = run('apply', twoBody, ef('two.html'));
ok('48 쪽이 줄면 경고·백업 경로·rc=1', sh.status === 1 && sh.stdout.includes('2쪽이 1쪽') && sh.stdout.includes('백업'), sh.stdout);
run('extract', ef('two.html'));
fs.writeFileSync(twoBody, fs.readFileSync(twoBody, 'utf-8') + '<section data-page><h1>다시</h1></section>');
run('apply', twoBody, ef('two.html'));
run('extract', ef('two.html'));
tb = fs.readFileSync(twoBody, 'utf-8');
fs.writeFileSync(twoBody, tb.slice(0, tb.lastIndexOf('<section')));
ok('48 --shrink로 알고 지우면 rc=0', run('apply', twoBody, ef('two.html'), '--shrink').status === 0);
const notKit = plain('', '<p>원문</p>');
fs.writeFileSync(ef('other.html'), notKit);
const ap = run('apply', twoBody, ef('other.html'));
ok('48 키트 파일이 아닌 대상에는 apply 거부', ap.status === 2 && fs.readFileSync(ef('other.html'), 'utf-8') === notKit, ap.stderr);
// 32: 큰 그림은 본문 파일 밖으로
const bigPng = Buffer.concat([Buffer.from(png.split(',')[1], 'base64'), Buffer.alloc(300000, 7)]);
fs.writeFileSync(ef('big.png'), bigPng);
fs.writeFileSync(ef('bigdoc.md'), '# 큰 그림\n\n![그림](big.png)\n\n![또](big.png)\n');
run('build', ef('bigdoc.md'), '-o', ef('bigdoc.html'));
const bigBody = path.join(EDGE, '.doc-kit', 'bigdoc.body.html');
run('extract', ef('bigdoc.html'));
const bb = fs.readFileSync(bigBody, 'utf-8');
ok('32 본문 파일에 큰 base64가 없음', bb.length < 20000 && bb.includes('dk-asset:0') && fs.existsSync(bigBody + '.assets.json'), String(bb.length));
fs.writeFileSync(bigBody, bb.replace('큰 그림', '고친 제목'));
const bigb64 = bigPng.toString('base64');
const ab = run('apply', bigBody, ef('bigdoc.html'));
const bigAfter = fs.readFileSync(ef('bigdoc.html'), 'utf-8');
ok('32 apply가 그림을 되돌림', ab.status === 0 && bigAfter.split(bigb64).length === 3 && bigAfter.includes('고친 제목') && !bigAfter.includes('dk-asset:'), ab.stdout + ab.stderr);
run('extract', ef('bigdoc.html'));
fs.rmSync(bigBody + '.assets.json');
const bigSaved = fs.readFileSync(ef('bigdoc.html'));
const ab2 = run('apply', bigBody, ef('bigdoc.html'));
ok('32 자리표시자를 못 풀면 덮어쓰지 않고 오류', ab2.status === 2 && bigSaved.equals(fs.readFileSync(ef('bigdoc.html'))) && ab2.stderr.includes('dk-asset'), ab2.stderr);
// .doc-kit 안 본문 파일에서 쓴 그림 경로는 문서 폴더 기준으로도 찾는다
run('extract', ef('two.html'));
fs.writeFileSync(twoBody, fs.readFileSync(twoBody, 'utf-8').replace('</h1>', '</h1><img src="pic.png">'));
run('apply', twoBody, ef('two.html'));
ok('5 .doc-kit 본문 파일의 그림 경로도 찾음', has(ef('two.html'), png.split(',')[1].slice(0, 30)));
// 58: 저장본의 그림 번호는 다시 만들 때 지운다
fs.writeFileSync(ef('imgno.html'), fs.readFileSync(ef('deck.html'), 'utf-8').replace('</h1>', `</h1><img data-dk-img="0" src="${png}"><img data-dk-img="0" src="${png}">`));
run('extract', ef('imgno.html'));
const inBody = fs.readFileSync(path.join(EDGE, '.doc-kit', 'imgno.body.html'), 'utf-8');
ok('58 본문 파일과 다시 만든 파일에 data-dk-img가 남지 않음', !inBody.includes('data-dk-img'));
// 28: 입력 HTML 기록
fs.writeFileSync(ef('body_in.html'), '<section data-page data-title="1장"><p>입력</p></section>');
run('build', ef('body_in.html'), '-o', ef('body_out.html'));
const inputs = JSON.parse(fs.readFileSync(path.join(EDGE, '.doc-kit', 'inputs.json'), 'utf-8'));
ok('28 build 입력을 기록함', inputs['body_in.html'] === path.resolve(ef('body_out.html')), JSON.stringify(inputs));
ok('A3 작업 폴더의 본문 HTML 입력은 build 뒤 .doc-kit/sources/로 옮겨짐', !fs.existsSync(ef('body_in.html')) && fs.readFileSync(path.join(EDGE, '.doc-kit', 'sources', 'body_in.html'), 'utf-8').includes('입력'));
// .doc-kit 안의 본문 HTML은 옮기지 않는다
fs.mkdirSync(path.join(EDGE, '.doc-kit'), {recursive: true});
const kept = path.join(EDGE, '.doc-kit', 'kept.body.html');
fs.writeFileSync(kept, '<section data-page data-title="1장"><p>남김</p></section>');
run('build', kept, '-o', ef('kept_out.html'));
ok('A3 .doc-kit 안의 본문 입력은 그대로 둠', fs.existsSync(kept));

// 3·29·23: 버전
const fake = plain('', `<h1>${WORD}</h1>`).replace('<html>', '<html data-doc-kit="99.0.0">');
fs.writeFileSync(ef('fake.html'), fake);
const fk = run('ensure', ef('fake.html'), '--no-browser');
ok('3 키트 없는 가짜 미래 표식은 실제로 입힘', fk.status === 0 && has(ef('fake.html'), 'dk-kit-code') && has(ef('fake.html'), WORD) && run('check', ef('fake.html'), '--no-browser').status === 0, fk.stdout);
const future = fs.readFileSync(ef('deck.html'), 'utf-8').replace(/data-doc-kit="[^"]+"/, 'data-doc-kit="99.0.0"');
fs.writeFileSync(ef('future.html'), future);
const fc = run('check', ef('future.html'));
ok('29 부품이 온전한 새 버전 파일은 check 완성·경고', fc.status === 0 && fc.stdout.includes('새것'), fc.stdout);
const uTmp = tmpDir('dk-up-');
const newCli = path.join(uTmp, 'doc-kit.mjs');
const bundle = fs.readFileSync(CLI, 'utf-8');
// 지금 버전을 해시표에 둔 채 버전만 올린 번들로, 지금 버전 파일이 올라가는지 본다
const curVer = (bundle.match(/var VERSION = "([^"]+)"/) || [])[1];
ok('23 시험 번들 준비', !!curVer, curVer);
fs.writeFileSync(newCli, bundle.replace(`var VERSION = "${curVer}"`, 'var VERSION = "98.0.0"'));
const upf = ef('up.html');
fs.copyFileSync(ef('deck.html'), upf);
const upr = spawnSync('node', [newCli, 'upgrade', upf, '--no-browser'], {encoding: 'utf-8'});
ok('23 해시표에 있는 옛 버전도 upgrade로 바뀌고 백업됨', upr.status === 0 && fs.readFileSync(upf, 'utf-8').includes('data-doc-kit="98.0.0"') && backups('up.html').length === 1, upr.stdout + upr.stderr);

// 53: 문서 내용이 키트를 망가뜨리지 않는다
const hostile = {
  plaintext: `<h1>${WORD}</h1><plaintext>끝까지 글자`,
  'img name': `<h1>${WORD}</h1><img name="createElement" src="${png}">`,
  '예약 클래스': `<h1>${WORD}</h1><p class="dk-page">가짜 쪽</p><p class="dk-page-inner dk-ui keep">칸</p>`,
  'form name': `<h1>${WORD}</h1><form name="body"><input name="a"></form>`,
};
for (const [name, frag] of Object.entries(hostile)) {
  const f = ef(`host_${name.replace(/\W/g, '_')}.html`);
  fs.writeFileSync(f, plain('', frag));
  const r = run('ensure', f);
  const c = run('check', f);
  ok(`53 ${name}: 브라우저 시험까지 완성`, r.status === 0 && c.status === 0 && has(f, WORD), c.stdout + r.stderr);
}
const klass = fs.readFileSync(ef(`host_${'예약 클래스'.replace(/\W/g, '_')}.html`), 'utf-8');
ok('53 예약 클래스는 지우고 쪽은 하나, 사용자 클래스는 남김', klass.includes('<p>가짜 쪽</p>') && klass.includes('class="keep"') && /data-dk-size="auto"/.test(klass));
fs.writeFileSync(ef('kitform.html'), fs.readFileSync(ef('deck.html'), 'utf-8').replace('</h1>', '</h1><form name="body"></form>'));
const kf = run('check', ef('kitform.html'));
ok('53 완성 파일에 끼운 form name=body는 C6이 잡음', kf.status === 1, kf.stdout);
ok('53 ensure가 복구', run('ensure', ef('kitform.html')).status === 0 && run('check', ef('kitform.html')).status === 0);

// 2·17: 판정이 끝나면 프로세스도 바로 끝난다(45초 타이머가 남지 않는다)
{
  const f = ef('fast.html');
  fs.writeFileSync(f, plain('', `<h1>${WORD}</h1>`));
  run('ensure', f);
  const t0 = Date.now();
  const r = run('check', f, '--json');
  const secs = (Date.now() - t0) / 1000;
  ok('2·17 check가 타이머를 기다리지 않음', r.status === 0 && JSON.parse(r.stdout).c6.status === 'pass' && secs < 25, `${secs.toFixed(1)}초`);
}
// 1.9.0: 그림이 커서 저장본이 4MB를 넘는 문서. Node 24.15의 WebSocket은 그만한 답을 한 번에 받으면 연결을 끊어, 매번 미완성이 됐다
{
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><!--${'큰 그림 '.repeat(500000)}--><rect width="40" height="40" fill="#0a5"/></svg>`;
  const f = ef('big.html');
  fs.writeFileSync(f, plain('', `<h1>${WORD} 😀</h1><p>큰 그림</p><img alt="큰 그림" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`));
  const e = run('ensure', f, '--json');
  const c = run('check', f, '--json');
  ok('1.9.0 저장본이 4MB를 넘는 문서도 브라우저 시험을 끝냄', e.status === 0 && c.status === 0 && fs.statSync(f).size > 7e6 && JSON.parse(c.stdout).c6.status === 'pass' && !c.stdout.includes('읽지 못'), `${fs.statSync(f).size} ${(e.stdout + e.stderr).slice(0, 300)} ${c.stdout.slice(0, 300)}`);
  const src = fs.readFileSync(path.resolve(here, '../src/cli/browser.mjs'), 'utf-8');
  ok('1.9.0 저장본은 나눠 받는다', !/\.ev\(`dkKit\.cleanHtml\(\)`\)/.test(src) && src.includes('evText(`dkKit.cleanHtml()`)'));
}
// 11·14: 쪽 아래로 넘치면 경고만 하고, 스타일을 버리지 않으며, 완성이다
const paras = (n) => Array.from({length: n}, (_, i) => `문단 ${i} 내용입니다.`).join('\n\n');
for (const [name, type, n] of [['a4 문단 400개', 'a4', 400], ['a4 문단 60개', 'a4', 60], ['slide 문단 120개', 'slide', 120]]) {
  const f = ef(`long_${type}_${n}.md`);
  fs.writeFileSync(f, `---\ntype: ${type}\n---\n<style>h1{color:rgb(1,2,3)}</style>\n\n# ${WORD}\n\n${paras(n)}\n`);
  const out = f.replace(/\.md$/, '.html');
  const r = run('build', f, '-o', out);
  const c = run('check', out);
  ok(`11·14 ${name}: 경고와 함께 완성, 스타일 유지`, r.status === 0 && c.status === 0 && r.stdout.includes('넘습니다') && !r.stdout.includes('버리고') && has(out, 'rgb(1,2,3)'), r.stdout + r.stderr);
}
// 55: auto 쪽의 가로 넘침은 경고이고 스타일을 버리지 않는다
{
  const f = ef('wide.html');
  const row = (tag) => `<tr>${Array.from({length: 24}, (_, i) => `<${tag}>칸${i}내용</${tag}>`).join('')}</tr>`;
  fs.writeFileSync(f, plain('<style>td,th{white-space:nowrap;padding:20px;color:rgb(1,2,3)}</style>', `<h1>${WORD}</h1><table>${row('th')}${row('td')}</table>`));
  const r = run('ensure', f);
  ok('55 auto 쪽 가로 넘침: 경고, 스타일 유지, 완성', r.status === 0 && run('check', f).status === 0 && r.stdout.includes('쪽 폭을') && !r.stdout.includes('버리고') && has(f, 'rgb(1,2,3)'), r.stdout + r.stderr);
}
// 14: 왼쪽으로 사라진 글자는 넘침이 아니라 숨김이다
for (const [name, css, html] of [
  ['고정 쪽 왼쪽 이탈', 'h1,p{position:absolute;left:-9999px}', `<section class="slide"><h1>${WORD}</h1><p>쪽 글자</p></section>`],
  ['auto 쪽 왼쪽 이탈', 'h1,p{position:absolute;left:-9999px}', `<h1>${WORD}</h1><p>쪽 글자</p>`],
]) {
  const f = ef(`left_${name.replace(/\W/g, '_')}.html`);
  fs.writeFileSync(f, plain(`<style>${css}</style>`, html));
  const r = run('ensure', f);
  ok(`14 ${name}: 문서 스타일을 버려 복구`, r.status === 0 && r.stdout.includes('문서 스타일을 버리고') && !has(f, '-9999px') && has(f, WORD), r.stdout + r.stderr);
}
// 11: 인라인 스타일로 숨긴 글자도 복구되고, 문서 스타일은 남는다
{
  const f = ef('inline.html');
  fs.writeFileSync(f, plain('<style>h1{color:rgb(1,2,3)}</style>', `<h1 style="display:none">${WORD}</h1><p style="color:transparent">가려진 문단 글자</p>`));
  const r = run('ensure', f);
  ok('11 인라인 숨김: 인라인만 버리고 완성', r.status === 0 && run('check', f).status === 0 && r.stdout.includes('인라인 스타일을 버리고') && has(f, 'rgb(1,2,3)') && !has(f, 'display:none"'), r.stdout + r.stderr);
}
// 42·9: 응답 없는 그림 서버 때문에 스타일을 버리지 않는다. 띄운 뒤 끊기면 미완성으로 알리되 스타일은 둔다
{
  const server = net.createServer(() => {});
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const {port} = server.address();
  const doc = plain('<style>h1{font-size:80px}</style>', `<h1>${WORD}</h1><p>글</p><img src="http://127.0.0.1:${port}/slow.png">`);
  const slow = ef('slow.html');
  fs.writeFileSync(slow, doc);
  const r = run('ensure', slow);
  // 뷰어는 그림을 5초까지만 기다리므로 응답 없는 그림 서버가 있어도 완성된다
  ok('42 응답 없는 그림: 상한 뒤 완성되고 스타일 유지', r.status === 0 && r.stdout.includes('완성') && !r.stdout.includes('버리고') && has(slow, '80px'), r.stdout + r.stderr);
  // 가짜 브라우저는 sh 스크립트라 Windows에서는 띄울 수 없다
  const win = process.platform === 'win32';
  if (win) console.log('SKIP 42 준비 시간 초과 / 9 띄운 뒤 브라우저가 죽으면 / 9 브라우저를 못 띄우면: sh 가짜 브라우저를 Windows에서 못 띄움');
  const chrome = findChrome();
  const wrapper = ef('chrome-dies.sh');
  // 뜨는 데 걸리는 시간은 그때그때 다르므로, 브라우저가 준비된 뒤부터 2초를 센다
  fs.writeFileSync(wrapper, `#!/bin/sh\nfor a in "$@"; do case "$a" in --user-data-dir=*) d="\${a#*=}";; esac; done\n"${chrome}" "$@" &\np=$!\ni=0\nwhile [ ! -s "$d/DevToolsActivePort" ] && [ $i -lt 140 ]; do sleep 0.1; i=$((i+1)); done\nsleep 2\nkill -9 $p\n`, {mode: 0o755});
  // 스크립트가 꺼진 브라우저에서는 준비 표시가 서지 않는다. 미실행으로 알리고 스타일을 둔다
  const noScript = ef('chrome-noscript.sh');
  fs.writeFileSync(noScript, `#!/bin/sh\nexec "${chrome}" --blink-settings=scriptEnabled=false "$@"\n`, {mode: 0o755});
  if (!win) {
  const never = ef('never.html');
  fs.writeFileSync(never, plain('<style>h1{font-size:80px}</style>', `<h1>${WORD}</h1><p>글</p>`));
  const n = spawnSync('node', [CLI, 'ensure', never], {encoding: 'utf-8', env: {...process.env, DOC_KIT_CHROME: noScript}});
  ok('42 준비 시간 초과: 미실행으로 알리고 스타일 유지', n.status === 0 && n.stdout.includes('미실행') && n.stdout.includes('준비 시간 초과') && !n.stdout.includes('버리고') && has(never, '80px'), n.stdout + n.stderr);
  const dies = ef('dies.html');
  fs.writeFileSync(dies, doc);
  const d = spawnSync('node', [CLI, 'ensure', dies], {encoding: 'utf-8', env: {...process.env, DOC_KIT_CHROME: wrapper}});
  ok('9 띄운 뒤 브라우저가 죽으면 fail, 스타일은 유지', d.status === 1 && d.stderr.includes('미완성') && !d.stdout.includes('버리고') && has(dies, '80px'), d.stdout + d.stderr);
  }
  server.close();
  // 띄우기 실패만 미실행이다. 문서 탓이 아니므로 완성 판정은 C1~C5로 하고 스타일도 그대로 둔다
  const noStart = ef('chrome-no-start.sh');
  fs.writeFileSync(noStart, '#!/bin/sh\nexit 1\n', {mode: 0o755});
  if (!win) {
  const quiet = ef('nostart.html');
  fs.writeFileSync(quiet, doc);
  const q = spawnSync('node', [CLI, 'ensure', quiet], {encoding: 'utf-8', env: {...process.env, DOC_KIT_CHROME: noStart}});
  ok('9 브라우저를 못 띄우면 미실행, 스타일은 유지', q.status === 0 && q.stdout.includes('미실행') && !q.stdout.includes('버리고') && has(quiet, '80px'), q.stdout + q.stderr);
  const blind = spawnSync('node', [CLI, 'check', quiet], {encoding: 'utf-8', env: {...process.env, DOC_KIT_CHROME: noStart}});
  const chosen = spawnSync('node', [CLI, 'check', quiet, '--no-browser'], {encoding: 'utf-8'});
  ok('브라우저를 못 띄우면 build·check의 마지막 줄이 확인하지 못한 것과 할 일을 알림', [q, blind].every((x) => /확인하지 못한 것:.*사용자에게/.test(x.stdout.trim().split('\n').at(-1))) && blind.status === 0, q.stdout + blind.stdout);
  ok('일부러 건너뛴 때는 그 줄이 없음', !chosen.stdout.includes('확인하지 못한 것'), chosen.stdout);
  }
}
// 25: 브라우저 없이도 전체 숨김 CSS는 버린다. 인쇄 전용 규칙은 건드리지 않는다
{
  const f = ef('static.html');
  fs.writeFileSync(f, plain('<style>*{display:none}</style>', `<h1>${WORD}</h1>`));
  const r = run('ensure', f, '--no-browser');
  ok('25 --no-browser: 전체 숨김 CSS를 버림', r.status === 0 && r.stdout.includes('문서 스타일을 버리고') && !/<style id="dk-doc-style">[^<]*display:none/.test(fs.readFileSync(f, 'utf-8')), r.stdout);
  const g = ef('static_print.html');
  fs.writeFileSync(g, plain('<style>@media print{*{display:none}}h1{display:none}</style>', `<h1>${WORD}</h1><p>글</p>`));
  const s = run('ensure', g, '--no-browser');
  ok('25 --no-browser: 인쇄 규칙·일부 숨김은 유지', s.status === 0 && !s.stdout.includes('버리고') && has(g, '@media print'), s.stdout);
}
// 25: 보임 검사 강화. 실제로 안 보이면 스타일을 버린다
for (const [name, css, frag, gone] of [
  ['clip-path', 'body{clip-path:inset(100%)}', `<h1>${WORD}</h1><p>쪽 글자입니다</p>`, 'clip-path'],
  ['높이 0', 'h1,p{height:0;overflow:hidden}', `<h1>${WORD}</h1><p>쪽 글자입니다</p>`, 'overflow:hidden'],
  ['흰 바탕 흰 글자', '*{color:#fff!important;background:#fff!important}', `<h1>${WORD}</h1><p>쪽 글자입니다</p>`, '#fff!important'],
  ['그림만 숨김', 'img,svg,table{display:none}', IMG, 'img,'],
]) {
  const f = ef(`hide_${name.replace(/\W/g, '_')}.html`);
  fs.writeFileSync(f, plain(`<style>${css}</style>`, frag));
  const r = run('ensure', f);
  const style = /<style id="dk-doc-style">([\s\S]*?)<\/style>/.exec(fs.readFileSync(f, 'utf-8'))[1];
  ok(`25 ${name}: 문서 스타일을 버려 복구`, r.status === 0 && run('check', f).status === 0 && r.stdout.includes('문서 스타일을 버리고') && !style.includes(gone), r.stdout + r.stderr);
}
// 25: 멀쩡한 디자인을 숨김으로 오판하지 않는다
for (const [name, css, frag] of [
  ['어두운 겹 위의 흰 글자', '.bg{position:absolute;inset:0;background:#000}.t{position:relative;color:#fff}', `<div class="bg"></div><div class="t"><h1>${WORD}</h1><p>글자</p></div>`],
  ['::before 어두운 바탕', '.w{position:relative;color:#fff}.w::before{content:"";position:absolute;inset:0;background:#000;z-index:-1}', `<div class="w"><h1>${WORD}</h1></div>`],
  ['인쇄 전용 그림과 글', '.p{display:none}', `<h1>${WORD}</h1><p>글자</p><img class="p" src="${png}">`],
  ['넘치는 칸', '.box{height:100px;overflow:hidden}', `<div class="box"><h1>${WORD}</h1>${'<p>글자 내용</p>'.repeat(60)}</div>`],
  ['스크롤 칸', '.box{height:100px;overflow:auto}', `<div class="box">${'<p>글자 내용</p>'.repeat(60)}</div><h1>${WORD}</h1>`],
]) {
  const f = ef(`keep_${name.replace(/\W/g, '_')}.html`);
  fs.writeFileSync(f, plain(`<style>${css}</style>`, frag));
  const r = run('ensure', f);
  ok(`25 ${name}: 스타일 유지`, r.status === 0 && !r.stdout.includes('버리고') && has(f, css.slice(0, 4)), r.stdout + r.stderr);
}
// 8·24·52: 완성 파일을 직접 고친 경우. check가 잡고 ensure가 복구한다
const deckHtml = fs.readFileSync(ef('deck.html'), 'utf-8');
const docStyle = '<style id="dk-doc-style">';
const headEnd = '</head>';
const h1End = '</h1>';
for (const [name, change, code] of [
  ['8 추가 style로 단추 숨김', (s) => s.replace(headEnd, `<style>#dk-save{display:none!important}</style>${headEnd}`), 'C5'],
  ['8 dk-kit-style media=print', (s) => s.replace('<style id="dk-kit-style">', '<style id="dk-kit-style" media="print">'), 'C5'],
  ['8 dk-kit-code 중복', (s) => s.replace('<script id="dk-book"', '<script id="dk-kit-code">1</script><script id="dk-book"'), 'C3'],
  ['8 dk-book 중복', (s) => s.replace('<script id="dk-base"', '<script id="dk-book" type="application/json">{}</script><script id="dk-base"'), 'C3'],
  ['8·24 meta refresh', (s) => s.replace(headEnd, `<meta http-equiv="Refresh" content="1;url=https://example.com">${headEnd}`), 'C5'],
  ['24 본문 안 style의 @import', (s) => s.replace(h1End, `${h1End}<style>@import url(https://evil.example/a.css);</style>`), 'C5'],
  ['24 dk-doc-style의 @import', (s) => s.replace(docStyle, `${docStyle}@import url(https://evil.example/a.css);`), 'C4'],
  ['24 이스케이프한 @import', (s) => s.replace(docStyle, `${docStyle}@\\69mport url(https://evil.example/a.css);`), 'C4'],
  ['24 dk-doc-style의 외부 글꼴', (s) => s.replace(docStyle, `${docStyle}@font-face{font-family:W;src:url(https://evil.example/a.woff2)}`), 'C4'],
  ['24 form action', (s) => s.replace(h1End, `${h1End}<form action="javascript:alert(1)"></form>`), 'C5'],
  ['24 button formaction', (s) => s.replace(h1End, `${h1End}<button formaction="javascript:alert(1)">눌러</button>`), 'C5'],
  ['52 탭 문자 javascript:', (s) => s.replace(h1End, `${h1End}<a href="java\tscript:alert(1)">링크</a>`), 'C5'],
  ['52 앞쪽 제어 문자', (s) => s.replace(h1End, `${h1End}<a href="\u0001javascript:alert(1)">링크</a>`), 'C5'],
  ['52 SVG animate', (s) => s.replace(h1End, `${h1End}<svg><a><animate attributeName="href" to="javascript:alert(1)"/><text y="20">x</text></a></svg>`), 'C5'],
  ['52 SVG set', (s) => s.replace(h1End, `${h1End}<svg><a><set attributeName="href" to="java&#9;script:alert(1)"/><text y="20">x</text></a></svg>`), 'C5'],
  ['8 doc-style로 저장 숨김', (s) => s.replace(docStyle, `${docStyle}#dk-save{display:none!important}`), 'C6'],
  ['8 doc-style로 단추 투명', (s) => s.replace(docStyle, `${docStyle}button{opacity:0}`), 'C6'],
  ['24 doc-style로 다음 숨김', (s) => s.replace(docStyle, `${docStyle}#dk-next{visibility:hidden!important}`), 'C6'],
]) {
  const f = ef(`tamper_${name.replace(/\W/g, '_')}.html`);
  const changed = change(deckHtml);
  if (changed === deckHtml) ok(`${name}: 시험 자료`, false, '고칠 자리를 못 찾음');
  fs.writeFileSync(f, changed);
  const c = run('check', f);
  const e = run('ensure', f);
  const after = fs.readFileSync(f, 'utf-8');
  ok(`${name}: check 거부(${code}), ensure 복구`, c.status === 1 && c.stdout.includes(code) && e.status === 0 && run('check', f).status === 0 && after.includes('둘째') && !after.includes('evil.example') && !/alert\(1\)/.test(after), c.stdout + e.stdout + e.stderr);
}
// 직접 넣은 head 스타일은 복구 때 버리지 않고 옮긴다
{
  const f = ef('head_style.html');
  fs.writeFileSync(f, deckHtml.replace(headEnd, `<style>h1{color:rgb(4,5,6)}</style>${headEnd}`));
  const e = run('ensure', f);
  const style = /<style id="dk-doc-style">([\s\S]*?)<\/style>/.exec(fs.readFileSync(f, 'utf-8'))[1];
  ok('8 head에 넣은 style은 문서 스타일로 옮김', e.status === 0 && style.includes('rgb(4,5,6)') && run('check', f).status === 0, e.stdout);
}
// 강화 뒤에도 키트가 만든 파일, 브라우저 저장본, 더 새 버전 파일은 그대로 통과한다
ok('52 키트가 만든 파일은 통과', run('check', ef('deck.html')).status === 0);
{
  const f = ef('future.html');
  fs.writeFileSync(f, deckHtml.replace(/data-doc-kit="[^"]*"/, 'data-doc-kit="99.0.0"').replace(headEnd, `<style id="dk-new-part">a{}</style>${headEnd}`));
  ok('52 더 새 키트의 새 부품은 막지 않음', run('check', f).status === 0, run('check', f).stdout);
}

// A6 + 훅: 임시 홈과 임시 프로젝트
// 저장소 안의 test/out은 앱 폴더로 판정되므로 저장소 밖에서 시험한다
const HK = tmpDir('dk-hook-');
const home = path.join(HK, 'home');
const proj = path.join(HK, 'proj');
fs.mkdirSync(path.join(proj, 'docs'), {recursive: true});
const env = {...process.env, DOC_KIT_HOME: home};
const hook = (agent, event, input) => spawnSync('node', [CLI, 'hook', agent, event], {encoding: 'utf-8', env, input: JSON.stringify(input)});
const sid = {session_id: 'test', cwd: proj};
hook('claude', 'prompt', sid);
const report = path.join(proj, 'report.html');
fs.writeFileSync(report, plain('', `<h1>${WORD}</h1>`));
const scripted = path.join(proj, 'docs', 'index.html');
fs.writeFileSync(scripted, plain('', '<h1>문서 사이트</h1><script>start()</script>'));
fs.mkdirSync(path.join(proj, 'react', 'public'), {recursive: true});
fs.writeFileSync(path.join(proj, 'react', 'package.json'), JSON.stringify({dependencies: {react: '^19'}}));
const reactIndex = path.join(proj, 'react', 'public', 'index.html');
fs.writeFileSync(reactIndex, plain('', '<div id="root"></div>'));
const appIndex = path.join(proj, 'react', 'index.html');
fs.writeFileSync(appIndex, plain('', '<div id="root"></div>'));
fs.mkdirSync(path.join(proj, 'coverage'), {recursive: true});
const cov = path.join(proj, 'coverage', 'index.html');
fs.writeFileSync(cov, plain('', '<table></table>'));
const tmpl = path.join(proj, 'mail.html');
fs.writeFileSync(tmpl, plain('', '<p>{% if name %}이름{% endif %}</p>'));
const outside = path.join(HK, 'outside', 'desk.html');
fs.mkdirSync(path.dirname(outside), {recursive: true});
fs.writeFileSync(outside, plain('', `<h1>${WORD}</h1>`));
hook('claude', 'post', {...sid, tool_name: 'Bash', tool_input: {command: `echo hi > "${outside}"`}});
const before = {react: fs.readFileSync(reactIndex, 'utf-8'), app: fs.readFileSync(appIndex, 'utf-8'), cov: fs.readFileSync(cov, 'utf-8'), tmpl: fs.readFileSync(tmpl, 'utf-8'), scripted: fs.readFileSync(scripted, 'utf-8')};
const st = hook('claude', 'stop', sid);
ok('훅: 표식 없는 새 HTML을 끝날 때 입힘', run('check', report).status === 0, st.stdout.slice(0, 100));
ok('훅: 입히기 전 원본 백업', fs.existsSync(path.join(proj, '.doc-kit', 'backup')) && fs.readdirSync(path.join(proj, '.doc-kit', 'backup')).some((n) => n.startsWith('report.html')));
ok('훅: 스크립트 있는 파일은 그대로 두고 사본 없이 넣을지 물음', fs.readFileSync(scripted, 'utf-8') === before.scripted && !fs.existsSync(path.join(proj, 'docs', 'index_편집용.html')) && /"decision":"block"/.test(st.stdout) && st.stdout.includes('index_편집용.html') && st.stdout.includes('ensure'), st.stdout);
ok('훅: React public·앱 프로젝트 안 건드림', fs.readFileSync(reactIndex, 'utf-8') === before.react && fs.readFileSync(appIndex, 'utf-8') === before.app);
ok('훅: 시험 리포트 폴더 안 건드림', fs.readFileSync(cov, 'utf-8') === before.cov);
ok('훅: 템플릿 안 건드림', fs.readFileSync(tmpl, 'utf-8') === before.tmpl);
ok('훅: Bash로 작업 폴더 밖에 쓴 파일도 리디렉션으로 잡음', run('check', outside).status === 0);
ok('훅: 사용자에게 알림', st.stdout.includes('systemMessage') && st.stdout.includes('report.html'), st.stdout.slice(0, 120));
const again = fs.readFileSync(report);
hook('claude', 'prompt', sid);
const st2 = hook('claude', 'stop', sid);
ok('훅: 바뀐 게 없으면 조용히 그대로', again.equals(fs.readFileSync(report)) && !st2.stdout.includes('systemMessage'), st2.stdout);
const patch = hook('codex', 'prompt', {session_id: 'cx', cwd: proj});
void patch;
const cx = path.join(proj, 'cx.html');
fs.writeFileSync(cx, plain('', `<h1>${WORD}</h1>`));
hook('codex', 'post', {session_id: 'cx', cwd: proj, tool_name: 'apply_patch', tool_input: {command: '*** Begin Patch\n*** Add File: cx.html\n+x\n*** End Patch'}});
hook('codex', 'stop', {session_id: 'cx', cwd: proj});
ok('훅: Codex apply_patch', run('check', cx).status === 0);
hook('cursor', 'prompt', {conversation_id: 'cu', workspace_roots: [proj]});
const cu = path.join(proj, 'cu.html');
fs.writeFileSync(cu, plain('', `<h1>${WORD}</h1>`));
hook('cursor', 'post', {conversation_id: 'cu', workspace_roots: [proj], file_path: cu});
const cs2 = hook('cursor', 'stop', {conversation_id: 'cu', workspace_roots: [proj]});
ok('훅: Cursor', run('check', cu).status === 0 && !cs2.stdout.includes('followup'), cs2.stdout);
// Cursor CLI의 -p 실행: beforeSubmitPrompt·stop 없이 sessionStart → afterFileEdit → sessionEnd만 온다
{
  const pid = {conversation_id: 'cp', session_id: 'cp', workspace_roots: [proj]};
  const ss = hook('cursor', 'start', pid);
  const cp = path.join(proj, 'cp.html');
  fs.writeFileSync(cp, plain('', `<h1>${WORD}</h1>`));
  hook('cursor', 'post', {...pid, hook_event_name: 'afterFileEdit', file_path: cp, edits: []});
  ok('Cursor print: 저장 직후에는 입히지 않음(같은 턴의 이어 고치기를 망치지 않음)', run('check', cp).status !== 0);
  const se = hook('cursor', 'end', {...pid, hook_event_name: 'sessionEnd', reason: 'completed'});
  ok('Cursor print: sessionEnd에서 입힘, 출력은 {}', run('check', cp).status === 0 && se.stdout === '{}' && ss.stdout === '{}' && se.status === 0, se.stdout + se.stderr);
  const cpAfter = fs.readFileSync(cp);
  hook('cursor', 'end', pid);
  ok('Cursor print: 두 번째 sessionEnd는 아무것도 바꾸지 않음', fs.readFileSync(cp).equals(cpAfter));
  // 보고서 원고만 남긴 -p 실행: 셸이 막혀 만들지 못했으므로 끝날 때 만든다. 대화형의 stop은 만들지 않는다
  const DRAFT = /```markdown\n([\s\S]*?)\n```/.exec(fs.readFileSync(path.join(here, '../skill/html-doc-kit/references/decision-report.md'), 'utf-8'))[1] + '\n';
  const rid = {conversation_id: 'cr', session_id: 'cr', workspace_roots: [proj]};
  const draft = path.join(proj, '검토_원고.md');
  hook('cursor', 'start', rid);
  fs.writeFileSync(draft, DRAFT);
  hook('cursor', 'post', {...rid, hook_event_name: 'afterFileEdit', file_path: draft, edits: []});
  hook('cursor', 'end', {...rid, hook_event_name: 'sessionEnd', reason: 'completed'});
  ok('Cursor print: 남은 보고서 원고를 끝날 때 만듦', fs.existsSync(path.join(proj, '검토.html')) && run('check', path.join(proj, '검토.html')).status === 0);
  // 사용자가 준 원고를 두고 HTML을 손으로 줄여 쓴 -p 실행: 원고로 보고서를 따로 만들고, 손으로 쓴 파일과 원고는 그대로 둔다
  const given = path.join(HK, 'given');
  fs.mkdirSync(given);
  const TITLE = /^# (.+)$/m.exec(DRAFT)[1].replace(/\{[^}]*\}|\*\*/g, '').trim();
  const gdraft = path.join(given, '받은_원고.md');
  fs.writeFileSync(gdraft, DRAFT);
  const hand = (n, body) => {
    const f = path.join(given, n);
    fs.writeFileSync(f, plain('', body));
    return f;
  };
  const gid = (id) => ({conversation_id: id, session_id: id, workspace_roots: [given]});
  const turn = (id, f, last) => {
    hook('cursor', last === 'end' ? 'start' : 'prompt', {...gid(id), prompt: '보고서 만들어줘'});
    fs.utimesSync(f, new Date(), new Date());
    hook('cursor', 'post', {...gid(id), hook_event_name: 'afterFileEdit', file_path: f, edits: []});
    return hook('cursor', last, {...gid(id), reason: 'completed'}).stdout;
  };
  const other = turn('g1', hand('안내문.html', '<h1>주차장 이용 안내</h1><p>평일에만 엽니다.</p>'), 'stop');
  ok('보고서 원고와 상관없는 문서에는 원고 이야기를 하지 않음', !other.includes('원고'), other);
  const told = turn('g2', hand('요약.html', `<h1>${TITLE}</h1><p>줄인 글</p>`), 'stop');
  ok('Cursor IDE: 보고서 원고를 두고 손으로 쓴 HTML이면 보고서로 만드는 명령을 알림', told.includes('받은_원고.md') && told.includes('build') && told.includes('받은.html') && !fs.existsSync(path.join(given, '받은.html')), told);
  const mine = hand('받은.html', `<h1>${TITLE}</h1><p>줄인 글</p>`);
  turn('g3', mine, 'end');
  const full = path.join(given, '받은_의사결정보고서.html');
  ok('Cursor print: 준 원고를 두고 손으로 쓴 HTML만 남기면 끝날 때 원고로 보고서를 만듦', fs.existsSync(full) && fs.readFileSync(full, 'utf-8').includes('id="dk-report-data"') && run('check', full).status === 0 && fs.readFileSync(mine, 'utf-8').includes('줄인 글') && fs.readFileSync(gdraft, 'utf-8') === DRAFT, fs.readdirSync(given).join());
  // 제목만 쓰고 원고를 iframe으로 부른 껍데기. 뷰어를 넣을지 묻지 않고, 원고로 보고서를 만들거나 만드는 명령을 알린다
  const shell = (dir) => {
    fs.mkdirSync(path.join(given, dir));
    fs.writeFileSync(path.join(given, dir, '받은_원고.md'), DRAFT);
    return hand(`${dir}/결재.html`, `<h1>결재 문서</h1><iframe src="${encodeURI('받은_원고.md')}"></iframe>`);
  };
  const asked = turn('g5', shell('창'), 'stop');
  ok('Cursor IDE: 원고를 iframe으로만 부른 HTML이면 뷰어를 묻지 않고 만드는 명령을 알림', asked.includes('받은_원고.md') && asked.includes('build') && !asked.includes('한 문장으로 묻고'), asked);
  turn('g6', shell('끝'), 'end');
  ok('Cursor print: 원고를 iframe으로만 부른 HTML만 남기면 끝날 때 원고로 보고서를 만듦', fs.existsSync(path.join(given, '끝/받은.html')) && run('check', path.join(given, '끝/받은.html')).status === 0 && !fs.readFileSync(path.join(given, '끝/결재.html'), 'utf-8').includes('data-doc-kit='), fs.readdirSync(path.join(given, '끝')).join());
  // 원고 이름을 글이나 링크로만 적은 문서는 원고를 부른 것이 아니다
  const list = path.join(given, '목록');
  const listed = (n, body) => {
    fs.mkdirSync(list, {recursive: true});
    fs.writeFileSync(path.join(list, '받은_원고.md'), DRAFT);
    return hand(`목록/${n}`, body);
  };
  const said = turn('g7', listed('폴더안내.html', '<h1>폴더 안내</h1><ul><li>받은_원고.md: 아직 고치는 중</li><li><a href="받은_원고.md">' + TITLE + '</a></li></ul>'), 'stop');
  turn('g8', listed('폴더안내2.html', `<h1>폴더 안내</h1><p>받은_원고.md는 「${TITLE}」의 결재용 원고입니다.</p>`), 'end');
  ok('원고의 이름이나 제목을 본문과 링크에만 적은 문서에는 원고 이야기도, 시키지 않은 보고서도 없음', !said.includes('보고서 원고') && !fs.existsSync(path.join(list, '받은.html')), said + fs.readdirSync(list).join());
  const agenda = turn('g10', listed('회의록.html', `<h1>주간 회의록</h1><h2>1. ${TITLE}</h2><p>다음 주에 다시 논의한다.</p>`), 'stop');
  turn('g11', listed('회의록2.html', `<h1>주간 회의록</h1><h2>1. ${TITLE}</h2><p>다음 주에 다시 논의한다.</p>`), 'end');
  ok('안건 제목이 원고 제목과 같은 회의록에는 원고 이야기도, 시키지 않은 보고서도 없음', !agenda.includes('보고서 원고') && !fs.existsSync(path.join(list, '받은.html')), agenda + fs.readdirSync(list).join());
  turn('g9', listed('불러오기.html', `<h1>결재 문서</h1><div id="a"></div><script>const f='${encodeURI('받은_원고.md')}';fetch(f).then((r)=>r.text()).then((t)=>{a.textContent=t})</script>`), 'end');
  ok('원고를 스크립트로 불러오는 HTML만 남기면 끝날 때 원고로 보고서를 만듦', fs.existsSync(path.join(list, '받은.html')), fs.readdirSync(list).join());
  const again = turn('g4', hand('소개.html', `<h1>${TITLE}</h1><p>한 문단 소개</p>`), 'stop');
  ok('보고서가 이미 있으면 같은 제목의 다른 문서를 만들어도 조용함', !again.includes('원고'), again);
  // 없는 설명을 부르는 배지처럼 그것만 빼면 되는 잘못은 빼고 만들고, 무엇을 뺐는지 남긴다
  const slip = {conversation_id: 'cl', session_id: 'cl', workspace_roots: [proj]};
  const draft3 = path.join(proj, '셋째_원고.md');
  hook('cursor', 'start', slip);
  fs.writeFileSync(draft3, DRAFT.replace(/대본=[^\s}]+/, '대본=없는조각'));
  hook('cursor', 'post', {...slip, hook_event_name: 'afterFileEdit', file_path: draft3, edits: []});
  hook('cursor', 'end', {...slip, hook_event_name: 'sessionEnd', reason: 'completed'});
  ok('Cursor print: 원고의 작은 잘못은 빼고 만들고 기록에 남김', DRAFT.includes('대본=') && run('check', path.join(proj, '셋째.html')).status === 0 && /셋째\.html를 만들었습니다.*빼고 만들었습니다.*없는조각/.test(fs.readFileSync(path.join(home, '.doc-kit', 'hook.log'), 'utf-8')));
  const sid = {conversation_id: 'cs', session_id: 'cs', workspace_roots: [proj]};
  const draft2 = path.join(proj, '둘째_원고.md');
  hook('cursor', 'prompt', {...sid, prompt: '결재 보고서 만들어줘'});
  fs.writeFileSync(draft2, DRAFT);
  hook('cursor', 'post', {...sid, file_path: draft2});
  hook('cursor', 'stop', sid);
  ok('Cursor IDE: 원고만 쓰고 끝낸 턴에는 보고서를 만들지 않음', !fs.existsSync(path.join(proj, '둘째.html')));
  // 대화형(IDE): stop이 이미 처리한 뒤의 sessionEnd는 아무것도 하지 않는다
  const iid = {conversation_id: 'ci', session_id: 'ci', workspace_roots: [proj]};
  hook('cursor', 'start', iid);
  hook('cursor', 'prompt', iid);
  const ci = path.join(proj, 'ci.html');
  fs.writeFileSync(ci, plain('', `<h1>${WORD}</h1>`));
  hook('cursor', 'post', {...iid, file_path: ci});
  hook('cursor', 'stop', iid);
  const ciDone = fs.readFileSync(ci);
  const late = path.join(proj, 'late.html');
  fs.writeFileSync(late, plain('', '<h1>사용자가 턴 뒤에 저장</h1>'));
  hook('cursor', 'end', iid);
  ok('Cursor IDE: stop 뒤 sessionEnd는 건드리지 않음', run('check', ci).status === 0 && fs.readFileSync(ci).equals(ciDone) && run('check', late).status !== 0);
  // 기록이 없는 세션의 sessionEnd는 작업 폴더를 훑지 않는다
  hook('cursor', 'end', {session_id: 'none', workspace_roots: [proj]});
  ok('Cursor: 기록 없는 sessionEnd는 아무것도 하지 않음', run('check', late).status !== 0);
  // 대화형에서 prompt가 먼저 와 있으면 sessionStart가 기준 시각을 덮지 않는다
  const sd = path.join(home, '.doc-kit', 'state');
  const snap = () => fs.readdirSync(sd).sort().map((x) => fs.readFileSync(path.join(sd, x), 'utf-8')).join('\n');
  const before = snap();
  hook('cursor', 'start', iid);
  ok('Cursor: 기록이 있으면 sessionStart는 상태를 바꾸지 않음', snap() === before);
  fs.rmSync(late);
}
const bad = hook('claude', 'stop', {session_id: 'x', cwd: '/nonexistent/dir'});
ok('훅: 이상한 입력에도 작업을 막지 않음', bad.status === 0);

// 묻기: 이 세션에서 이미 물은 파일은 바뀌어도 다시 묻지 않고, 사본도 만들지 않는다. 28: build 입력은 건드리지 않는다
hook('claude', 'prompt', sid);
fs.writeFileSync(scripted, plain('', '<h1>문서 사이트 판2</h1><script>start()</script>'));
hook('claude', 'post', {...sid, tool_name: 'Write', tool_input: {file_path: scripted}});
const stc = hook('claude', 'stop', sid);
ok('묻기: 이미 물은 파일은 다시 묻지 않음', !stc.stdout.includes('decision') && !fs.existsSync(path.join(proj, 'docs', 'index_편집용.html')) && fs.readFileSync(scripted, 'utf-8').includes('판2') && !fs.readFileSync(scripted, 'utf-8').includes('data-doc-kit'), stc.stdout);
// 묻기: 요청 글로 문서인지 가늠한다
{
  const turn = (agent, id, prompt, name, extra = {}) => {
    // 세션마다 폴더를 따로 쓴다(같은 폴더면 끝날 때 훑기가 다른 세션의 파일까지 잡는다)
    const dir = path.join(proj, 'ask', id);
    fs.mkdirSync(dir, {recursive: true});
    const sidX = {session_id: id, conversation_id: id, cwd: dir, workspace_roots: [dir]};
    hook(agent, 'prompt', {...sidX, prompt});
    const f = path.join(dir, name);
    const {html, event = 'stop', ...stopExtra} = extra;
    fs.writeFileSync(f, html || plain('', `<h1>${WORD}</h1>`));
    hook(agent, 'post', agent === 'cursor' ? {...sidX, file_path: f} : {...sidX, tool_name: 'Write', tool_input: {file_path: f}});
    return {f, out: hook(agent, event, {...sidX, ...stopExtra}).stdout};
  };
  const game = turn('claude', 'ia', '간단한 블록 쌓기 게임을 HTML로 만들어줘', 'game.html');
  ok('묻기: 게임 요청이면 넣지 않고 모델에게 묻게 함', !fs.readFileSync(game.f, 'utf-8').includes('data-doc-kit') && /"decision":"block"/.test(game.out) && game.out.includes('game.html') && game.out.includes('ensure'), game.out);
  hook('claude', 'prompt', {session_id: 'ia', cwd: path.join(proj, 'ask', 'ia'), prompt: '색을 바꿔줘'});
  const again2 = hook('claude', 'stop', {session_id: 'ia', cwd: path.join(proj, 'ask', 'ia')}).stdout;
  ok('묻기: 물은 뒤 다음 턴에 그 파일을 다시 묻거나 넣지 않음', !again2.includes('decision') && !fs.readFileSync(game.f, 'utf-8').includes('data-doc-kit'), again2);
  const rep1 = turn('claude', 'ib', '분기 실적 보고서를 HTML로 작성해줘', 'q.html');
  ok('묻기: 보고서 요청이면 묻지 않고 넣음', run('check', rep1.f).status === 0 && !rep1.out.includes('decision'), rep1.out);
  const rep2 = turn('claude', 'ib', '표 하나 더 넣어줘', 'q2.html');
  ok('묻기: 낱말 없는 이어 요청은 앞의 판단(문서)을 이음', run('check', rep2.f).status === 0 && !rep2.out.includes('decision'), rep2.out);
  const vague = turn('claude', 'ic', '이 내용 HTML로 만들어줘', 'v.html');
  ok('묻기: 문서인지 애매하면 물음', !fs.readFileSync(vague.f, 'utf-8').includes('data-doc-kit') && /"decision":"block"/.test(vague.out), vague.out);
  const kit = turn('claude', 'ig', '편집기 넣은 HTML로 만들어줘', 'k.html');
  ok('묻기: 편집기·뷰어를 말하면 넣음', run('check', kit.f).status === 0, kit.out);
  const active = turn('claude', 'id', '계산기 웹앱 만들어줘', 'calc.html', {stop_hook_active: true});
  ok('묻기: 훅으로 이어 가는 중이면 다시 막지 않고 알리기만 함', !active.out.includes('decision') && active.out.includes('systemMessage') && active.out.includes('calc.html'), active.out);
  const cx = turn('codex', 'ie', 'make a small timer app in html', 'timer.html');
  ok('묻기: Codex도 decision:block으로 물음', /"decision":"block"/.test(cx.out) && cx.out.includes('timer.html'), cx.out);
  const cu = turn('cursor', 'if', '퀴즈 페이지 만들어줘', 'quiz.html');
  ok('묻기: Cursor는 followup_message로 물음', cu.out.includes('followup_message') && cu.out.includes('quiz.html') && cu.out.includes('묻고') && !cu.out.includes('calc.html'), cu.out);
  ok('묻기: 만든 파일과 쓰는 법을 먼저 적고 끝에 묻게 함', /만든 파일과 쓰는 법을 먼저/.test(game.out) && !/이번 응답을 끝내세요/.test(game.out), game.out);
  const {spareIn} = await import('../src/cli/hook.mjs');
  const away = path.parse(os.homedir()).root === path.parse(os.tmpdir()).root ? os.homedir() : path.parse(os.homedir()).root;
  const tmpFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'doc-kit-spare-')), 't.html');
  ok('시험 사본: 작업 폴더 밖 임시 폴더의 파일만 사본으로 봄', spareIn(away)(tmpFile) && !spareIn(path.dirname(tmpFile))(tmpFile) && !spareIn(away)(path.join(away, 'a.html')), [away, tmpFile].join(' '));

  // 1.8.1: 고정 크기 쪽(A4)에서 내용이 넘치면 끝날 때 한 번 모델에게 돌려보내 쪽을 나누게 한다
  const tall = `<!doctype html><html><head><title>넘침</title><meta name="doc-type" content="a4"></head><body><section data-page><h1>${WORD}</h1>${Array.from({length: 70}, (_, i) => `<p>${WORD} 문단 ${i + 1}</p>`).join('')}</section></body></html>`;
  const ov = turn('claude', 'oa', '분기 실적 보고서를 HTML로 작성해줘', 'tall.html', {html: tall});
  const ovJson = JSON.parse(ov.out || '{}');
  ok('넘침: 끝날 때 모델에게 돌려보냄(decision:block)', ovJson.decision === 'block' && /1쪽 \d+px 넘침/.test(ovJson.reason) && ovJson.reason.includes('extract') && ovJson.reason.includes('지우거나 줄이지 말고'), ov.out);
  ok('넘침: 사람에게는 돌려보냈다고만 알림', /돌려보냈습니다/.test(ovJson.systemMessage || '') && !/넘습니다/.test(ovJson.systemMessage || ''), ov.out);
  ok('넘침: 키트는 넣음', run('check', ov.f).status === 0);
  // 모델이 고쳤지만 아직 넘치면: 이어 가는 중(stop_hook_active)이라 다시 막지 않고 경고만
  const sidO = {session_id: 'oa', cwd: path.join(proj, 'ask', 'oa')};
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(ov.f, later, later);
  hook('claude', 'post', {...sidO, tool_name: 'Bash', tool_input: {command: `node doc-kit.mjs apply x "${ov.f}"`}});
  const ov2 = JSON.parse(hook('claude', 'stop', {...sidO, stop_hook_active: true}).stdout || '{}');
  ok('넘침: 이어 가는 중이면 다시 막지 않고 경고만', !ov2.decision && /넘습니다/.test(ov2.systemMessage || ''), JSON.stringify(ov2));
  // 다음 턴에 또 넘쳐도 같은 파일은 다시 돌려보내지 않는다
  hook('claude', 'prompt', {...sidO, prompt: '표 하나 더 넣어줘'});
  const later2 = new Date(Date.now() + 10000);
  fs.utimesSync(ov.f, later2, later2);
  hook('claude', 'post', {...sidO, tool_name: 'Write', tool_input: {file_path: ov.f}});
  const ov3 = JSON.parse(hook('claude', 'stop', sidO).stdout || '{}');
  ok('넘침: 같은 파일은 세션에 한 번만 돌려보냄', !ov3.decision && /넘습니다/.test(ov3.systemMessage || ''), JSON.stringify(ov3));
  const ovx = JSON.parse(turn('codex', 'ob', '분기 실적 보고서를 HTML로 작성해줘', 'tall.html', {html: tall}).out || '{}');
  ok('넘침: Codex도 decision:block으로 돌려보냄', ovx.decision === 'block' && ovx.reason.includes('extract'), JSON.stringify(ovx).slice(0, 300));
  const ovc = turn('cursor', 'oc', '분기 실적 보고서를 HTML로 작성해줘', 'tall.html', {html: tall});
  ok('넘침: Cursor는 followup_message로 돌려보냄', ovc.out.includes('followup_message') && ovc.out.includes('extract'), ovc.out.slice(0, 300));
  const ove = turn('cursor', 'od', '분기 실적 보고서를 HTML로 작성해줘', 'tall.html', {html: tall, event: 'end'});
  ok('넘침: Cursor CLI 끝(end)은 돌려보낼 길이 없어 조용히 기록만', ove.out.trim() === '{}', ove.out);
  const okDoc = turn('claude', 'oe', '분기 실적 보고서를 HTML로 작성해줘', 'fit.html');
  ok('넘침: 넘치지 않는 문서는 돌려보내지 않음', !okDoc.out.includes('decision'), okDoc.out);
}
hook('claude', 'prompt', sid);
const inb = path.join(proj, 'in_body.html');
fs.writeFileSync(inb, '<section data-page data-title="1장"><p>조각</p></section>');
const inbBefore = fs.readFileSync(inb);
run('build', inb, '-o', path.join(proj, 'in_out.html'));
const inbMoved = path.join(proj, '.doc-kit', 'sources', 'in_body.html');
hook('claude', 'stop', sid);
ok('28 훅: build 입력 HTML은 옮겨진 채 2MB 파일로 바뀌지 않음', !fs.existsSync(inb) && inbBefore.equals(fs.readFileSync(inbMoved)));
hook('claude', 'prompt', sid);
const euch = path.join(proj, 'euc_hook.html');
fs.writeFileSync(euch, Buffer.concat([ASCII('<!doctype html><html><head><meta charset="euc-kr"><title>t</title></head><body><h1>'), HAN, ASCII('</h1></body></html>')]));
hook('claude', 'post', {...sid, tool_name: 'Bash', tool_input: {command: 'python3 conv.py'}});
hook('claude', 'stop', sid);
ok('38 훅: EUC-KR도 한글을 지켜 입힘', fs.readFileSync(euch).includes(Buffer.from('한글')) && run('check', euch).status === 0);

// 설치·제거: 임시 홈에서 기존 설정 보존
const ih = path.join(OUT, 'ihome');
fs.mkdirSync(path.join(ih, '.claude'), {recursive: true});
fs.mkdirSync(path.join(ih, '.cursor'), {recursive: true});
fs.mkdirSync(path.join(ih, '.codex'), {recursive: true});
const keep = {hooks: {Stop: [{hooks: [{type: 'command', command: 'mine'}]}]}, theme: 'dark'};
fs.writeFileSync(path.join(ih, '.claude/settings.json'), JSON.stringify(keep));
fs.writeFileSync(path.join(ih, '.claude/CLAUDE.md'), '# 내 지침\n');
fs.writeFileSync(path.join(ih, '.cursor/hooks.json'), JSON.stringify({version: 1, hooks: {stop: [{command: 'mine'}]}}));
// 깨진 설정: 설치는 아무것도 바꾸지 않고 멈추고, 제거는 나머지를 끝까지 지운다
{
  const bh = path.join(OUT, 'broken-home');
  fs.rmSync(bh, {recursive: true, force: true});
  const at = (...n) => path.join(bh, ...n);
  const files = () => fs.readdirSync(bh, {recursive: true, withFileTypes: true}).filter((d) => d.isFile()).map((d) => path.relative(bh, path.join(d.parentPath, d.name))).sort().join();
  const broken = '{"model": "x", "hooks": { // 닫는 괄호가 없다';
  fs.mkdirSync(at('.claude'), {recursive: true});
  fs.mkdirSync(at('.codex'), {recursive: true});
  fs.writeFileSync(at('.claude', 'settings.json'), broken);
  fs.writeFileSync(at('.codex', 'hooks.json'), '[]');
  const i1 = run('install', '--home', bh, '--agents', 'claude,codex,cursor');
  ok('깨진 설정: 설치는 파일을 모두 알리고 아무것도 만들지 않음', i1.status === 2 && i1.stderr.includes('settings.json') && i1.stderr.includes('hooks.json') && i1.stderr.includes('install --agents cursor') && files() === [path.join('.claude', 'settings.json'), path.join('.codex', 'hooks.json')].join(), i1.stderr + files());
  ok('깨진 설정: 나머지 에이전트만 설치됨', run('install', '--home', bh, '--agents', 'cursor').status === 0 && fs.existsSync(at('.cursor', 'hooks.json')));
  const d1 = run('doctor', '--home', bh, '--agents', 'claude');
  ok('깨진 설정: doctor가 읽지 못한 까닭을 알림', d1.status === 1 && /문제  Claude Code 훅 .*읽지 못해/.test(d1.stdout), d1.stdout);
  const u1 = run('uninstall', '--home', bh);
  ok('깨진 설정: 제거는 나머지를 끝까지 지우고 사용자 파일은 그대로 둠', u1.status === 0 && u1.stdout.includes('키트 훅은 없습니다') && fs.readFileSync(at('.claude', 'settings.json'), 'utf-8') === broken && files() === [path.join('.claude', 'settings.json'), path.join('.codex', 'hooks.json')].join(), u1.stdout + u1.stderr + files());
  // 설치한 뒤에 사용자가 설정을 깨뜨렸다: 훅 글자가 남아 있으면 실행 파일을 남기고 알린다
  fs.rmSync(at('.codex'), {recursive: true, force: true});
  fs.writeFileSync(at('.claude', 'settings.json'), '{}');
  run('install', '--home', bh, '--agents', 'claude,cursor');
  const good = fs.readFileSync(at('.claude', 'settings.json'), 'utf-8');
  fs.writeFileSync(at('.claude', 'settings.json'), good.slice(0, -4));
  const u2 = run('uninstall', '--home', bh);
  const kept = fs.existsSync(at('.doc-kit', 'bin', 'doc-kit.mjs'));
  fs.writeFileSync(at('.claude', 'settings.json'), good);
  const u3 = run('uninstall', '--home', bh);
  ok('깨진 설정: 키트 훅이 남아 있으면 실행 파일을 두고 알리며, 고친 뒤 다시 제거하면 모두 지워짐', u2.status === 1 && u2.stderr.includes('키트 훅이 남아 있습니다') && kept && !fs.existsSync(at('.cursor', 'hooks.json')) && u3.status === 0 && !files().includes('doc-kit.mjs'), u2.stdout + u2.stderr + files());
}
// 줄바꿈: Windows에서 만든 설정과 지침(CRLF)은 CRLF로, LF는 LF로 쓴다. 제거하면 처음과 바이트까지 같다
for (const [name, eol] of [['CRLF', '\r\n'], ['LF', '\n']]) {
  const eh = path.join(OUT, `eol-${name}`);
  fs.rmSync(eh, {recursive: true, force: true});
  const json = (v) => `${JSON.stringify(v, null, 2)}\n`.replace(/\n/g, eol);
  const mine = {
    '.claude/settings.json': json({theme: 'dark', hooks: {Stop: [{hooks: [{type: 'command', command: 'mine'}]}]}}),
    '.claude/CLAUDE.md': `# 내 지침${eol}${eol}- 둘째 줄${eol}`,
    '.codex/hooks.json': json({hooks: {Stop: [{hooks: [{type: 'command', command: 'mine'}]}]}}),
    '.codex/AGENTS.md': `# 내 지침${eol}`,
    '.cursor/hooks.json': json({version: 1, hooks: {stop: [{command: 'mine'}]}}),
  };
  const read = (f) => fs.readFileSync(path.join(eh, f), 'utf-8');
  for (const [f, text] of Object.entries(mine)) {
    fs.mkdirSync(path.dirname(path.join(eh, f)), {recursive: true});
    fs.writeFileSync(path.join(eh, f), text);
  }
  run('install', '--home', eh);
  const first = Object.keys(mine).map(read);
  run('install', '--home', eh);
  const other = eol === '\n' ? /\r/ : /(?<!\r)\n/;
  ok(`설치: ${name} 파일의 줄바꿈을 지키고, 다시 깔아도 그대로`, Object.keys(mine).every((f, i) => read(f) !== mine[f] && !other.test(read(f)) && read(f) === first[i]), Object.keys(mine).filter((f) => other.test(read(f))).join());
  run('uninstall', '--home', eh);
  ok(`제거: ${name} 파일이 처음과 바이트까지 같음`, Object.keys(mine).every((f) => read(f) === mine[f]), Object.keys(mine).filter((f) => read(f) !== mine[f]).join());
}
ok('설치', run('install', '--home', ih).status === 0);
run('install', '--home', ih);
const cl = JSON.parse(fs.readFileSync(path.join(ih, '.claude/settings.json'), 'utf-8'));
ok('설치: 기존 설정 보존, 두 번 설치해도 중복 없음', cl.theme === 'dark' && cl.hooks.Stop.length === 2 && JSON.stringify(cl.hooks.Stop).includes('mine') && cl.hooks.UserPromptSubmit.length === 1);
{
  const ch = JSON.parse(fs.readFileSync(path.join(ih, '.cursor/hooks.json'), 'utf-8')).hooks;
  const cmdOf = (e) => (ch[e] || []).map((x) => x.command).join(' ');
  ok('설치: Cursor 세션 시작·끝 훅(print 모드 대비), 기존 stop 보존, 중복 없음', /hook cursor start$/.test(cmdOf('sessionStart')) && /hook cursor end$/.test(cmdOf('sessionEnd')) && ch.sessionEnd.length === 1 && ch.sessionStart.length === 1 && cmdOf('stop').includes('mine') && ch.stop.length === 2, JSON.stringify(ch));
  const rule = fs.readFileSync(path.join(ih, '.cursor/rules/html-doc-kit.mdc'), 'utf-8');
  ok('설치: Cursor 지침에 대화창 출력 금지·셸 거절 시 파일로 쓰기', rule.includes('대화창에 출력하지 말고') && rule.includes('셸 명령이 거절돼'), rule);
}
// Antigravity: 쓰는 흔적이 없는 PC에는 폴더를 만들지 않고, 흔적이 있거나 골라 넣으면 넣는다
ok('설치: Antigravity 흔적이 없으면 건너뜀', !fs.existsSync(path.join(ih, '.gemini')));
{
  const gh = path.join(OUT, 'ghome');
  const conf = path.join(gh, '.gemini/config');
  const hooksFile = path.join(conf, 'hooks.json');
  const mine = {mine: {Stop: [{type: 'command', command: 'mine'}]}};
  fs.mkdirSync(conf, {recursive: true});
  fs.writeFileSync(hooksFile, JSON.stringify(mine));
  fs.writeFileSync(path.join(conf, 'AGENTS.md'), '# 내 지침\n');
  const out = run('install', '--home', gh).stdout;
  run('install', '--home', gh, '--agents', 'antigravity');
  const read = () => JSON.parse(fs.readFileSync(hooksFile, 'utf-8'));
  const j = read();
  ok('설치: Antigravity 훅 묶음, 사용자 묶음 보존, 두 번 설치해도 하나', out.includes('Antigravity') && JSON.stringify(j.mine) === JSON.stringify(mine.mine) && Object.keys(j).length === 2 && j['html-doc-kit'].Stop.length === 1 && /hook antigravity stop$/.test(j['html-doc-kit'].Stop[0].command) && /hook antigravity post$/.test(j['html-doc-kit'].PostToolUse[0].hooks[0].command) && /hook antigravity prompt$/.test(j['html-doc-kit'].PreInvocation[0].command), JSON.stringify(j));
  ok('설치: Antigravity 스킬과 지침', fs.existsSync(path.join(conf, 'skills/html-doc-kit/SKILL.md')) && /^# 내 지침[\s\S]*html-doc-kit 스킬을 쓴다/.test(fs.readFileSync(path.join(conf, 'AGENTS.md'), 'utf-8')));
  ok('doctor: Antigravity만 보면 정상', run('doctor', '--home', gh, '--agents', 'antigravity').status === 0);
  fs.writeFileSync(hooksFile, JSON.stringify({...j, 'html-doc-kit': {...j['html-doc-kit'], enabled: false}}));
  run('install', '--home', gh, '--agents', 'antigravity');
  const off = run('doctor', '--home', gh, '--agents', 'antigravity');
  ok('설치: 사용자가 끈 Antigravity 훅은 다시 깔아도 꺼 두고 doctor가 알림', read()['html-doc-kit'].enabled === false && off.stdout.includes('훅이 꺼져 있습니다'), off.stdout);
  const cut = read();
  delete cut['html-doc-kit'].Stop;
  fs.writeFileSync(hooksFile, JSON.stringify(cut));
  const lost = run('doctor', '--home', gh, '--agents', 'antigravity');
  ok('doctor: Antigravity 훅이 빠지면 문제', lost.status === 1 && lost.stdout.includes('없음: Stop'), lost.stdout);
  run('uninstall', '--home', gh, '--agents', 'antigravity');
  ok('제거: Antigravity 몫만 빼고 다른 에이전트는 남김', JSON.stringify(read()) === JSON.stringify(mine) && fs.readFileSync(path.join(conf, 'AGENTS.md'), 'utf-8').trim() === '# 내 지침' && !fs.existsSync(path.join(conf, 'skills/html-doc-kit')) && fs.existsSync(path.join(gh, '.agents/skills/html-doc-kit/SKILL.md')) && fs.existsSync(path.join(gh, '.doc-kit/bin/doc-kit.mjs')));
}
ok('설치: 스킬·지침 세 곳',['.claude/skills/html-doc-kit/SKILL.md', '.agents/skills/html-doc-kit/SKILL.md', '.cursor/rules/html-doc-kit.mdc', '.codex/AGENTS.md'].every((x) => fs.existsSync(path.join(ih, x))) && fs.readFileSync(path.join(ih, '.claude/CLAUDE.md'), 'utf-8').includes('# 내 지침'));
// 13: Codex 미승인은 문제다. 세 훅이 모두 승인돼야 통과한다
{
  const d0 = run('doctor', '--home', ih);
  ok('13 doctor: Codex 미승인이면 rc=1', d0.status === 1 && d0.stdout.includes('문제  Codex 훅 승인 필요'), d0.stdout);
  const cfg = path.join(ih, '.codex/config.toml');
  const trust = (ev) => `[hooks.state."${ih}/.codex/hooks.json:${ev}:0:0"]\ntrusted_hash = "sha256:a"\n\n`;
  fs.writeFileSync(cfg, trust('stop'));
  const d1 = run('doctor', '--home', ih);
  ok('13 doctor: stop만 승인이면 아직 rc=1', d1.status === 1 && d1.stdout.includes('prompt, post'), d1.stdout);
  fs.writeFileSync(cfg, trust('user_prompt_submit') + trust('post_tool_use') + trust('stop'));
  const d2 = run('doctor', '--home', ih);
  ok('doctor', d2.status === 0, d2.stdout.split('\n').filter((l) => l.startsWith('문제')).join(' '));
  const h = path.join(ih, '.codex/hooks.json');
  const saved = fs.readFileSync(h);
  const cut = JSON.parse(saved);
  delete cut.hooks.PostToolUse;
  fs.writeFileSync(h, JSON.stringify(cut));
  const d3 = run('doctor', '--home', ih);
  ok('13 doctor: 훅 하나가 빠지면 문제', d3.status === 1 && d3.stdout.includes('없음: PostToolUse'), d3.stdout);
  fs.writeFileSync(h, saved);
  // 예전 설치(세션 훅 없음)는 doctor가 문제로 알린다
  const chf = path.join(ih, '.cursor/hooks.json');
  const csaved = fs.readFileSync(chf);
  const old = JSON.parse(csaved);
  delete old.hooks.sessionStart;
  delete old.hooks.sessionEnd;
  fs.writeFileSync(chf, JSON.stringify(old));
  const d4 = run('doctor', '--home', ih);
  ok('doctor: Cursor 세션 훅이 없으면 문제', d4.status === 1 && d4.stdout.includes('없음: sessionStart, sessionEnd'), d4.stdout);
  fs.writeFileSync(chf, csaved);
}
run('uninstall', '--home', ih);
{
  const ch = JSON.parse(fs.readFileSync(path.join(ih, '.cursor/hooks.json'), 'utf-8')).hooks;
  ok('제거: Cursor 세션 훅도 빼고 사용자 stop은 남김', !ch.sessionStart && !ch.sessionEnd && JSON.stringify(ch.stop) === JSON.stringify([{command: 'mine'}]), JSON.stringify(ch));
}
const cl2 = JSON.parse(fs.readFileSync(path.join(ih, '.claude/settings.json'), 'utf-8'));
ok('제거: 기존 설정만 남음', cl2.theme === 'dark' && JSON.stringify(cl2.hooks) === JSON.stringify(keep.hooks) && fs.readFileSync(path.join(ih, '.claude/CLAUDE.md'), 'utf-8').trim() === '# 내 지침' && !fs.existsSync(path.join(ih, '.claude/skills/html-doc-kit')));

// === 훅·설치 회귀. 대부분 브라우저 없이(C6 미실행) 빠르게 돈다
{
  const root = tmpDir('dk-hook2-');
  const hhome = path.join(root, 'home');
  const hasKit = (f) => fs.existsSync(f) && fs.readFileSync(f, 'latin1').includes('dk-kit-code');
  const size = (f) => fs.statSync(f).size;
  const noChrome = path.join(root, 'no-chrome.sh');
  fs.writeFileSync(noChrome, '', {mode: 0o644}); // 실행 권한이 없어 바로 실패한다(띄우기 실패 = 미실행)
  const fast = {...process.env, DOC_KIT_HOME: hhome, DOC_KIT_CHROME: noChrome};
  const hk = (agent, event, input, e = fast) => spawnSync('node', [CLI, 'hook', agent, event], {encoding: 'utf-8', env: e, input: JSON.stringify(input)});
  const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const nextSecond = () => pause(1050 - (Date.now() % 1000)); // 커밋 시각(초)이 턴 시작과 겹치지 않게
  let n = 0;
  const session = () => {
    const dir = path.join(root, `p${++n}`);
    fs.mkdirSync(dir, {recursive: true});
    const id = {session_id: `s${n}`, cwd: dir};
    const put = (rel, text = plain('', `<h1>${WORD}</h1>`)) => {
      const f = path.join(dir, rel);
      fs.mkdirSync(path.dirname(f), {recursive: true});
      fs.writeFileSync(f, text);
      return f;
    };
    return {
      dir,
      put,
      prompt: () => hk('claude', 'prompt', id),
      write: (rel, text) => {
        const f = put(rel, text);
        hk('claude', 'post', {...id, tool_name: 'Write', tool_input: {file_path: f}});
        return f;
      },
      bash: (command) => hk('claude', 'post', {...id, tool_name: 'Bash', tool_input: {command}}),
      stop: () => hk('claude', 'stop', id).stdout,
    };
  };

  // 입력이 비었거나 객체가 아니어도 훅은 조용히 끝난다. 0이 아닌 종료 코드는 에이전트의 일을 막는다
  {
    const bad = [];
    for (const text of ['null', '3', '"글"', '[]', '', '{']) for (const agent of ['claude', 'codex', 'cursor', 'antigravity']) for (const event of ['prompt', 'post', 'stop']) {
      const r = spawnSync('node', [CLI, 'hook', agent, event], {encoding: 'utf-8', env: fast, input: text});
      if (r.status !== 0 || r.stderr.includes('Error')) bad.push(`${text} ${agent} ${event} ${r.status} ${r.stderr.slice(0, 80)}`);
    }
    ok('훅: 비었거나 객체가 아닌 입력에도 종료 코드 0', !bad.length, bad.join('\n'));
  }

  // 1.9.0: 도구 여러 개가 함께 끝나면 훅도 함께 돈다. 저마다 기록을 고쳐 쓰면 나중 것이 앞의 것을 지웠다
  {
    const s = session();
    s.prompt();
    const id = {session_id: `s${n}`, cwd: s.dir};
    const files = Array.from({length: 12}, (_, i) => s.put(`함께${i}.html`));
    await Promise.all(files.map((f) => new Promise((done) => {
      const p = spawn('node', [CLI, 'hook', 'claude', 'post'], {env: fast, stdio: ['pipe', 'ignore', 'ignore']});
      p.on('close', done);
      p.stdin.end(JSON.stringify({...id, tool_name: 'Write', tool_input: {file_path: f}}));
    })));
    const dir = path.join(hhome, '.doc-kit', 'state');
    const saved = fs.readdirSync(dir).filter((x) => x.endsWith('.json')).map((x) => JSON.parse(fs.readFileSync(path.join(dir, x), 'utf-8'))).find((x) => x.cwd === s.dir);
    const left = fs.readdirSync(dir).filter((x) => !x.endsWith('.json'));
    ok('훅: 함께 끝난 도구 12개의 기록이 하나도 빠지지 않음', files.every((f) => saved?.paths.includes(f)) && !left.length, `${saved?.paths.length} ${left}`);
  }

  // 1: 끝날 때 훅이 돌지 못한 턴의 파일을 다음 끝날 때 복구한다
  {
    const s = session();
    s.prompt();
    const intr = s.write('intr.html');
    s.prompt();
    const out = s.stop();
    ok('1 중단된 턴의 파일을 다음 Stop에서 복구', hasKit(intr) && out.includes('intr.html'), out);
    // R2: 정상으로 끝난 턴 뒤, 다음 턴 전에 사용자나 다른 프로그램이 바꾼 파일은 고치지 않는다
    pause(1600);
    const bg = s.put('user_saved.html');
    pause(1600);
    s.prompt();
    const between = s.stop();
    ok('R2 턴 사이에 사용자가 저장한 HTML은 다음 Stop이 고치지 않음', !hasKit(bg) && !between.includes('user_saved.html'), between);
    const quiet = s.put('later.html');
    const before = fs.statSync(quiet).mtimeMs;
    s.prompt();
    const f = fs.readdirSync(path.join(hhome, '.doc-kit/state')).length;
    ok('1 prompt는 파일을 바꾸지 않음', before === fs.statSync(quiet).mtimeMs && f > 0);
    s.stop();
    const sf = fs.readdirSync(path.join(hhome, '.doc-kit/state')).map((x) => JSON.parse(fs.readFileSync(path.join(hhome, '.doc-kit/state', x), 'utf-8'))).find((x) => x.cwd === s.dir);
    const old = Date.now() - 13 * 3600 * 1000;
    const stale = {...sf, start: old};
    const stateName = fs.readdirSync(path.join(hhome, '.doc-kit/state')).find((x) => JSON.parse(fs.readFileSync(path.join(hhome, '.doc-kit/state', x), 'utf-8')).cwd === s.dir);
    fs.writeFileSync(path.join(hhome, '.doc-kit/state', stateName), JSON.stringify(stale));
    const oldHand = s.put('hand.html');
    fs.utimesSync(oldHand, new Date(old + 3600000), new Date(old + 3600000));
    s.prompt();
    s.stop();
    ok('1 12시간 넘은 세션은 그동안 바뀐 파일까지 쓸어 담지 않음', !hasKit(oldHand));
  }

  // R2: 중단된 턴의 구간은 마지막 도구 사용까지만 훑는다. 그 뒤 턴 밖에서 저장한 파일은 그대로
  {
    const s = session();
    s.prompt();
    const intr = s.write('intr2.html');
    pause(3300);
    const user = s.put('user_after.html');
    const t = new Date(Date.now() - 1700);
    fs.utimesSync(user, t, t);
    const byScript = s.put('script_out.html');
    fs.utimesSync(byScript, new Date(fs.statSync(intr).mtimeMs), new Date(fs.statSync(intr).mtimeMs));
    s.prompt();
    const out = s.stop();
    ok('R2 중단된 턴의 파일(도구·스캔)은 다음 Stop에서 처리', hasKit(intr) && hasKit(byScript), out);
    ok('R2 중단된 턴이 끝난 뒤 턴 밖에서 저장한 파일은 고치지 않음', !hasKit(user), out);
  }

  // P4: 중단된 턴의 마지막 도구 사용 뒤에 바뀐 작업 폴더 HTML은 고치지 않고 확인 필요로 알린다
  {
    const s = session();
    s.prompt();
    s.bash('ls');
    pause(2000);
    const late = s.put('late.html');
    pause(1600);
    s.prompt();
    const out = s.stop();
    ok('P4 중단된 턴의 마지막 도구 사용 뒤 파일은 그대로 두고 확인 필요로 알림', !hasKit(late) && says(out, `확인 필요: ${late}`), out);
    s.prompt();
    const o2 = s.stop();
    ok('P4 확인 필요 알림은 한 번만', !o2.includes('late.html'), o2);
    const c = session();
    c.prompt();
    c.bash('python3 gen.py');
    pause(2000);
    const done = c.put('late.html');
    c.stop();
    ok('P4 중단되지 않은 턴이면 마지막 도구 사용 뒤 파일도 고침', hasKit(done));
  }

  // A8: 쓰기 도구도 쓰기 명령도 없는 턴(ls만)은 작업 폴더를 훑어 고치지 않고 확인 필요로만 알린다. 미처리 구간도 같다
  {
    const s = session();
    const mine = s.put('mine.html');
    const old = new Date(Date.now() - 86400000);
    fs.utimesSync(mine, old, old);
    s.prompt();
    s.bash('ls -la && git status');
    fs.appendFileSync(mine, '<p>사용자 추가</p>');
    const text = fs.readFileSync(mine, 'utf-8');
    const out = s.stop();
    ok('A8 읽기 명령만 있는 턴에 사용자가 저장한 기존 HTML은 고치지 않음', fs.readFileSync(mine, 'utf-8') === text && !hasKit(mine), out);
    ok('A8 쓰기 없는 턴에 바뀐 HTML은 확인 필요로 알림', says(out, `확인 필요: ${mine}`) && out.includes('쓰기 도구나 쓰기 명령이 없었는데'), out);
    s.prompt();
    const saved = s.put('gap_saved.html');
    s.bash('ls');
    s.prompt();
    const o2 = s.stop();
    ok('A8 쓰기 없는 미처리 구간도 훑어 고치지 않음', !hasKit(saved) && says(o2, `확인 필요: ${saved}`), o2);
    s.prompt();
    const viaRedir = s.put('redir.html');
    s.bash('echo done > log.txt');
    const o3 = s.stop();
    ok('A8 리디렉션으로 쓴 턴은 쓰기가 있는 턴이라 작업 폴더를 훑어 고침', hasKit(viaRedir), o3);
  }

  // A1: -o/--output은 출력 옵션으로 알려진 프로그램과 스크립트에서만 쓰기 대상이다. ls -o, grep -o는 보지 않는다
  {
    const s = session();
    const away = path.join(root, `a1away${n}`);
    fs.mkdirSync(away, {recursive: true});
    const q = (p) => `"${p}"`;
    const mk = (name) => {
      const f = path.join(away, name);
      fs.writeFileSync(f, plain('', `<h1>${WORD}</h1>`));
      return f;
    };
    s.prompt();
    const lsF = mk('ls.html');
    const grepF = mk('grep.html');
    s.bash(`ls -o ${q(lsF)} && grep -o 제목 ${q(grepF)}`);
    const nodeF = mk('node.html');
    const pyF = mk('py.html');
    const curlF = mk('curl.html');
    s.bash(`node gen.mjs -o ${q(nodeF)} && python3 make.py --output=${q(pyF)} && curl -s -o ${q(curlF)} https://example.invalid/x`);
    const odd = mk('odd.html');
    s.bash(`mytool -o ${q(odd)}`);
    const out = s.stop();
    ok('A1 ls -o, grep -o 뒤의 파일은 쓰기 대상으로 보지 않음', !hasKit(lsF) && !hasKit(grepF) && !out.includes('ls.html') && !out.includes('grep.html'), out);
    ok('A1 node·python 스크립트와 curl의 -o/--output은 고침', hasKit(nodeF) && hasKit(pyF) && hasKit(curlF), out);
    ok('A1 출력 옵션인지 모르는 프로그램의 -o는 고치지 않고 확인 필요로 알림', !hasKit(odd) && says(out, `확인 필요: ${odd}`), out);
  }

  // G1·G3·G7: 읽기 전용 프로그램이라도 출력 옵션(tree -o, git diff --output)과 find -exec 안의 명령은 쓰기 대상이다
  {
    const s = session();
    const away = path.join(root, `g137away${n}`);
    fs.mkdirSync(away, {recursive: true});
    const mk = (name) => {
      const f = path.join(away, name);
      fs.writeFileSync(f, plain('', `<h1>${WORD}</h1>`));
      return f;
    };
    s.prompt();
    const treeF = mk('tree.html');
    const findF = mk('find.html');
    const gitF = mk('git.html');
    s.bash(`tree -H . -o "${treeF}"`);
    s.bash(`find . -name a.md -exec pandoc {} -o "${findF}" \\;`);
    s.bash(`git diff --output="${gitF}"`);
    const out = s.stop();
    ok('G1 tree -o로 쓴 파일은 고침', hasKit(treeF), out);
    ok('G3 find -exec 안의 pandoc -o로 쓴 파일은 고침', hasKit(findF), out);
    ok('G7 git diff --output으로 쓴 파일은 고침', hasKit(gitF), out);
  }

  // A2: cp·mv·rsync 대상 폴더는 훑지 않는다. 원본 이름(글롭은 펼침, -r 폴더는 안의 HTML)을 대상에 붙인 경로만 고친다
  {
    const s = session();
    const src = path.join(root, `a2src${n}`);
    const dest = path.join(root, `a2dest${n}`);
    fs.mkdirSync(path.join(src, 'sub', 'deep'), {recursive: true});
    fs.mkdirSync(dest, {recursive: true});
    const body = plain('', `<h1>${WORD}</h1>`);
    for (const r of ['one.html', 'g1.html', 'g2.html', 'sub/s.html', 'sub/deep/d.html']) fs.writeFileSync(path.join(src, r), body);
    const q = (p) => `"${p}"`;
    s.prompt();
    const user = path.join(dest, 'user.html');
    fs.writeFileSync(user, body);
    const userText = fs.readFileSync(user, 'utf-8');
    fs.copyFileSync(path.join(src, 'one.html'), path.join(dest, 'one.html'));
    s.bash(`cp ${q(path.join(src, 'one.html'))} ${q(dest)}/`);
    for (const g of ['g1.html', 'g2.html']) fs.copyFileSync(path.join(src, g), path.join(dest, g));
    s.bash(`cd ${q(src)} && cp *.html ${q(dest)}/`);
    fs.cpSync(path.join(src, 'sub'), path.join(dest, 'sub'), {recursive: true});
    s.bash(`cp -r ${q(path.join(src, 'sub'))} ${q(dest)}`);
    const mvSrc = path.join(src, 'mvdir');
    fs.mkdirSync(mvSrc);
    fs.writeFileSync(path.join(mvSrc, 'm.html'), body);
    fs.renameSync(mvSrc, path.join(dest, 'mvdir'));
    s.bash(`mv ${q(mvSrc)} ${q(dest)}/`);
    const out = s.stop();
    ok('A2 대상 폴더의 사용자 파일은 고치지 않음', fs.readFileSync(user, 'utf-8') === userText && !out.includes('user.html'), out);
    ok('A2 원본 파일·글롭 이름을 대상 폴더에 붙여 고침', ['one.html', 'g1.html', 'g2.html'].every((x) => hasKit(path.join(dest, x))), out);
    ok('A2 cp -r 폴더 안의 HTML을 대상에 붙여 고침', hasKit(path.join(dest, 'sub', 's.html')) && hasKit(path.join(dest, 'sub', 'deep', 'd.html')), out);
    ok('A2 mv로 옮긴 폴더 안의 HTML을 고침', hasKit(path.join(dest, 'mvdir', 'm.html')), out);
    ok('A2 원본 폴더는 건드리지 않음', !hasKit(path.join(src, 'one.html')) && !hasKit(path.join(src, 'sub', 's.html')), out);
  }

  // A4: 스캔 상한에 걸리면 말없이 멈추지 않고 알린다. 깊이 상한도 알린다
  {
    const s = session();
    for (let i = 0; i < 60; i++) fs.writeFileSync(path.join(s.dir, `f${i}.txt`), 'x');
    let deep = s.dir;
    for (let i = 0; i < 14; i++) deep = path.join(deep, `d${i}`);
    fs.mkdirSync(deep, {recursive: true});
    s.prompt();
    const deepFile = path.join(deep, 'deep.html');
    fs.writeFileSync(deepFile, plain('', `<h1>${WORD}</h1>`));
    s.bash('python3 gen.py');
    const out = hk('claude', 'stop', {session_id: `s${n}`, cwd: s.dir}, {...fast, DOC_KIT_SCAN_ENTRIES_MAX: '50'}).stdout;
    ok('A4 스캔 상한에 걸리면 알림', out.includes('스캔을 50개에서 멈췄습니다') && out.includes('ensure를 실행하세요'), out);
    s.prompt();
    fs.writeFileSync(deepFile, plain('', `<h1>${WORD} 2</h1>`));
    s.bash('python3 gen.py');
    const o2 = s.stop();
    ok('A4 깊이 상한(12단계)에 걸리면 알리고 그 아래는 고치지 않음', !hasKit(deepFile) && o2.includes('12단계보다 깊은 폴더는 훑지 않았습니다'), o2);
  }

  // A9: pre·code·textarea 안의 템플릿 문법 예시는 템플릿 판정에 넣지 않는다
  {
    const s = session();
    s.prompt();
    const pre = s.write('guide.html', plain('', '<h1>Jinja 사용법</h1><pre><code>{% for x in xs %}{{ x }}{% endfor %}</code></pre><p>예시입니다</p>'));
    const ta = s.write('ta.html', plain('', '<h1>양식</h1><textarea>{% if a %}글{% endif %}</textarea><p><code>&lt;% end %&gt;</code> <code><% x %></code></p>'));
    const real = s.write('real_tmpl.html', plain('', '<pre>{% raw %}</pre><p>{% if a %}글{% endif %}</p>'));
    const out = s.stop();
    ok('A9 pre/code·textarea 안의 {% %} 예시가 있는 보고서는 입힘', hasKit(pre) && hasKit(ta), out);
    ok('A9 본문의 지시문은 여전히 템플릿으로 건너뜀', !hasKit(real) && out.includes('템플릿으로 보여'), out);
  }

  // 4·26: 템플릿 판정을 좁히고, 그래도 건너뛰면 알린다
  {
    const s = session();
    s.prompt();
    const py = s.put('py.html', plain('<style>body {{ margin:0 }}</style>', '<h1>보고서</h1>'));
    const blank = s.put('blank.html', plain('', '<p>{{회사명}} 귀하</p>'));
    const pct = s.put('lt.html', plain('', '<p>성장률 <% 기준</p>'));
    const jinja = s.write('jinja.html', plain('', '<p>{% if a %}글{% endif %}</p>'));
    const hbs = s.put('hbs.html', plain('', '<p>{{#if a}}글{{/if}}</p>'));
    const out = s.stop();
    ok('4 CSS의 {{와 빈칸 표시는 문서로 처리', hasKit(py) && hasKit(blank) && hasKit(pct), out);
    ok('4·26 템플릿 지시문은 건너뛰고 알림', !hasKit(jinja) && !hasKit(hbs) && out.includes('템플릿으로 보여') && out.includes('jinja.html'), out);
  }

  // 10·26: out, target, vendor는 앱 신호가 아니다. 제외는 이유를 알린다. 위쪽 package.json은 작업 폴더까지만 본다
  {
    const s = session();
    s.prompt();
    const a = s.write('out/report.html');
    const b = s.write('vendor/v.html');
    const c = s.write('target/t.html');
    const d = s.write('coverage/x.html');
    const out = s.stop();
    ok('10 out, target, vendor는 입힘', hasKit(a) && hasKit(b) && hasKit(c), out);
    ok('10 리포트 폴더에 도구로 쓴 파일은 제외 이유를 알림', !hasKit(d) && out.includes('제외:') && out.includes('coverage'), out);
    const up = path.join(root, `up${n}`);
    fs.mkdirSync(path.join(up, 'a', 'b'), {recursive: true});
    fs.writeFileSync(path.join(up, 'package.json'), JSON.stringify({devDependencies: {vite: '^6'}}));
    const uid = {session_id: `up${n}`, cwd: path.join(up, 'a', 'b')};
    hk('claude', 'prompt', uid);
    const upf = path.join(up, 'a', 'b', 'up.html');
    fs.writeFileSync(upf, plain('', `<h1>${WORD}</h1>`));
    hk('claude', 'post', {...uid, tool_name: 'Bash', tool_input: {command: 'python3 gen.py'}});
    hk('claude', 'stop', uid);
    ok('10 .git이 없으면 작업 폴더 위의 package.json은 보지 않음', hasKit(upf));
    const s2 = session();
    s2.prompt();
    const many = Array.from({length: 12}, (_, i) => s2.write(`coverage/d${i}.html`));
    const o2 = s2.stop();
    ok('10 제외 알림 줄 수 상한', many.every((f) => !hasKit(f)) && o2.includes('그 밖에 넣지 않은 파일 4개'), o2.slice(0, 200));
  }

  // 5: 본문 파일 면제는 .doc-kit 안만
  {
    const s = session();
    const body = '<!-- html-doc-kit 본문 파일: 고친 뒤 apply 하세요 -->\n<section data-page><p>본문</p></section>';
    s.prompt();
    const inside = s.write('.doc-kit/r.body.html', body);
    const final = s.write('최종.html', body);
    const out = s.stop();
    ok('5 .doc-kit 안의 본문 파일은 그대로', fs.readFileSync(inside, 'utf-8') === body);
    ok('5 그 밖의 본문 파일은 입히지 않고 apply 필요를 알림', fs.readFileSync(final, 'utf-8') === body && out.includes('apply가 필요합니다') && out.includes('최종.html'), out);
    const kitDoc = s.put('r.html', plain('', '<h1>x</h1>'));
    run('ensure', '--no-browser', kitDoc);
    s.prompt();
    run('extract', kitDoc);
    const bodyFile = path.join(s.dir, '.doc-kit', 'r.body.html');
    // apply 뒤 다시 extract만 하면 본문 파일이 더 새로워도 내용이 같아 알리지 않는다
    s.prompt();
    run('extract', kitDoc);
    fs.utimesSync(bodyFile, new Date(), new Date(Date.now() + 5000));
    hk('claude', 'post', {session_id: `s${n}`, cwd: s.dir, tool_name: 'Edit', tool_input: {file_path: bodyFile}});
    const same = s.stop();
    ok('5 다시 extract만 했으면 apply 필요를 알리지 않음', !same.includes('apply가 필요합니다'), same);
    s.prompt();
    fs.writeFileSync(bodyFile, fs.readFileSync(bodyFile, 'utf-8').replace('</section>', '<p>고친 문단</p>\n</section>'));
    fs.utimesSync(bodyFile, new Date(), new Date(Date.now() + 10000));
    hk('claude', 'post', {session_id: `s${n}`, cwd: s.dir, tool_name: 'Edit', tool_input: {file_path: bodyFile}});
    const o2 = s.stop();
    ok('5 본문을 고치고 apply를 잊으면 알림', o2.includes('apply가 필요합니다'), o2);
  }

  // 6: 흔한 셸 경로
  {
    const s = session();
    const away = path.join(root, `away${n}`);
    const desk = path.join(hhome, 'Desktop');
    fs.mkdirSync(away, {recursive: true});
    fs.mkdirSync(desk, {recursive: true});
    const body = plain('', `<h1>${WORD}</h1>`);
    const q = (p) => `"${p}"`;
    s.prompt();
    const spaced = path.join(away, '내 보고서.html');
    fs.writeFileSync(spaced, body);
    s.bash(`echo hi > ${q(spaced)}`);
    const viaHome = path.join(desk, 'b.html');
    fs.writeFileSync(viaHome, body);
    s.bash('cat > $HOME/Desktop/b.html <<EOF\n<p>a > 무시.html</p>\nEOF');
    const viaBrace = path.join(hhome, 'b2.html');
    fs.writeFileSync(viaBrace, body);
    s.bash('echo hi > "${HOME}/b2.html"');
    const viaCd = path.join(away, 'c.html');
    fs.writeFileSync(viaCd, body);
    s.bash(`cd ${q(away)} && echo hi > c.html`);
    const viaCpDir = path.join(away, 'd.html');
    fs.writeFileSync(viaCpDir, body);
    s.bash(`cp src.html ${q(away)}/`);
    fs.writeFileSync(path.join(away, 'src.html'), body);
    s.bash(`cp /tmp/none.html ${q(path.join(away, 'cp.html'))}`);
    fs.writeFileSync(path.join(away, 'cp.html'), body);
    const moved = s.write('w.html');
    const movedTo = path.join(away, 'w2.html');
    fs.renameSync(moved, movedTo);
    s.bash(`mv ${q(moved)} ${q(movedTo)}`);
    const oldTime = new Date(Date.now() - 86400000);
    const oldFile = path.join(away, 'old_src.html');
    fs.writeFileSync(oldFile, body);
    fs.utimesSync(oldFile, oldTime, oldTime);
    const oldTo = path.join(s.dir, 'old.html');
    fs.renameSync(oldFile, oldTo);
    s.bash(`mv ${q(oldFile)} ${q(oldTo)}`);
    const out = s.stop();
    ok('6 따옴표·공백 경로', hasKit(spaced), out);
    ok('6 $HOME, ${HOME}, 여기 문서', hasKit(viaHome) && hasKit(viaBrace) && !out.includes('무시.html'), out);
    ok('6 같은 명령의 cd', hasKit(viaCd));
    ok('6 cp 대상 파일', hasKit(path.join(away, 'cp.html')));
    ok('6 cp 대상 폴더는 파일명을 붙임', hasKit(path.join(away, 'src.html')));
    ok('6 mv로 옮긴 파일은 새 위치에서 입히고 옛 경로는 알리지 않음', hasKit(movedTo) && !out.includes('찾지 못했습니다'), out);
    ok('6 옛 수정 시각으로 옮겨 온 파일', hasKit(oldTo));
    void viaCpDir;

    // R3: 스크립트 실행만으로는 바탕화면·다운로드를 훑지 않는다. 명령에 그 폴더가 나오면 그 폴더만 얕게
    const s2 = session();
    s2.prompt();
    const py = path.join(desk, 'gen.html');
    s2.bash('python3 gen.py && npm test');
    fs.writeFileSync(py, body);
    const dl = path.join(hhome, 'Downloads', 'dl.html');
    fs.mkdirSync(path.dirname(dl), {recursive: true});
    fs.writeFileSync(dl, body);
    const o2 = s2.stop();
    ok('R3 스크립트 실행만으로는 바탕화면·다운로드의 파일을 고치지 않음', !hasKit(py) && !hasKit(dl));
    ok('N3 스크립트를 돌린 턴에 바탕화면·다운로드에 생긴 HTML은 확인 필요로 알림', says(o2, `확인 필요: ${py}`) && says(o2, `확인 필요: ${dl}`) && o2.includes('사용자 폴더라 그대로'), o2);
    // P1: 명령에 폴더 이름이 나와도 바탕화면·다운로드·문서 폴더를 훑어서 고치지 않는다. 직접 쓴 경로만 고친다
    const s2b = session();
    s2b.prompt();
    const py2 = path.join(desk, 'gen2.html');
    s2b.bash('python3 gen.py --out ~/Desktop/');
    fs.writeFileSync(py2, body);
    const dl2 = path.join(hhome, 'Downloads', 'dl2.html');
    fs.writeFileSync(dl2, body);
    const ob = s2b.stop();
    ok('P1 명령에 ~/Desktop이 나와도 바탕화면 파일은 고치지 않고 확인 필요로 알림', !hasKit(py2) && !hasKit(dl2) && says(ob, `확인 필요: ${py2}`), ob);
    const s2c = session();
    s2c.prompt();
    const dl3 = path.join(hhome, 'Downloads', 'dl3.html');
    s2c.bash('node make.mjs > "$HOME/Downloads/out.log"');
    fs.writeFileSync(dl3, body);
    s2c.stop();
    ok('P1 $HOME/Downloads 경로가 나와도 다운로드의 다른 HTML은 고치지 않음', !hasKit(dl3));
    const s2d = session();
    s2d.prompt();
    const direct = path.join(desk, 'direct.html');
    const direct2 = path.join(hhome, 'Downloads', 'direct2.html');
    fs.writeFileSync(direct, body);
    fs.writeFileSync(direct2, body);
    s2d.bash('python3 gen.py -o ~/Desktop/direct.html && node make.mjs > "$HOME/Downloads/direct2.html"');
    s2d.stop();
    ok('P1 사용자 폴더도 -o·리디렉션으로 직접 쓴 파일은 고침', hasKit(direct) && hasKit(direct2));
    // P1: 읽기만 하는 명령(ls)에 폴더 이름이 나오고, 그 사이 받은 파일
    const s2e = session();
    s2e.prompt();
    s2e.bash(`ls "${path.join(hhome, 'Downloads')}"`);
    const inv = path.join(hhome, 'Downloads', 'invoice.html');
    fs.writeFileSync(inv, body);
    const oe = s2e.stop();
    ok('P1 ls ~/Downloads 뒤에 받은 파일은 고치지 않음', !hasKit(inv) && fs.readFileSync(inv, 'utf-8') === body, oe);
    // P1b: 커밋 메시지에 Documents가 나와도 문서 폴더의 기존 파일은 고치지 않고 알림
    const s2f = session();
    const docs = path.join(hhome, 'Documents');
    fs.mkdirSync(docs, {recursive: true});
    const mine = path.join(docs, 'old.html');
    fs.writeFileSync(mine, body);
    fs.utimesSync(mine, oldTime, oldTime);
    s2f.prompt();
    fs.appendFileSync(mine, '<p>사용자 추가</p>');
    const mineText = fs.readFileSync(mine, 'utf-8');
    s2f.bash('git commit -m "Update Documents section"');
    const of = s2f.stop();
    ok('P1b 커밋 메시지에 Documents가 나와도 문서 폴더 파일은 그대로 두고 확인 필요로 알림', fs.readFileSync(mine, 'utf-8') === mineText && says(of, `확인 필요: ${mine}`), of);

    const s3 = session();
    s3.prompt();
    const untouched = path.join(desk, 'quiet.html');
    fs.writeFileSync(untouched, body);
    s3.bash('ls -la && git status');
    const o3 = s3.stop();
    ok('6 HTML도 스크립트도 없는 Bash면 바탕화면을 보지 않음', !hasKit(untouched) && !o3.includes('확인 필요'), o3);
    // N3: 스크립트를 돌리지 않은 턴, 턴 전에 바뀐 파일은 알리지 않는다
    const s5 = session();
    const before = path.join(desk, 'before.html');
    fs.writeFileSync(before, body);
    fs.utimesSync(before, oldTime, oldTime);
    s5.prompt();
    s5.bash('python3 gen.py');
    const o6 = s5.stop();
    ok('N3 턴 전에 있던 바탕화면 HTML은 알리지 않음', !hasKit(before) && !o6.includes('before.html'), o6);

    const s4 = session();
    s4.prompt();
    const gone = s4.write('gone.html');
    fs.rmSync(gone);
    s4.bash('echo x > "$OUT/a.html"');
    const o4 = s4.stop();
    ok('6 사라진 파일과 위치 미상 쓰기를 알림', o4.includes('찾지 못했습니다') && o4.includes('gone.html') && o4.includes('위치를 찾지 못한') && o4.includes('$OUT/a.html'), o4);
    s4.prompt();
    const rm = s4.write('tmp.html');
    fs.rmSync(rm);
    s4.bash(`rm -f ${q(rm)}`);
    const o5 = s4.stop();
    ok('6 rm으로 지운 파일은 알리지 않음', !o5.includes('tmp.html'), o5);
  }

  // 7·20·9·19·43: 알림. 스크립트 있는 파일은 사본 없이 묻는다
  {
    const cur = path.join(root, `cur${n}`);
    fs.mkdirSync(cur, {recursive: true});
    const cid = {conversation_id: `cu${n}`, workspace_roots: [cur]};
    hk('cursor', 'prompt', cid);
    const dash = path.join(cur, 'dash.html');
    fs.writeFileSync(dash, plain('', '<h1>차트</h1><canvas></canvas><script>draw()</script>'));
    const offf = path.join(cur, 'off.html');
    fs.writeFileSync(offf, plain('<meta name="doc-kit" content="off">', '<p>끔</p>'));
    hk('cursor', 'post', {...cid, command: 'python3 gen.py'});
    const c = hk('cursor', 'stop', cid).stdout;
    ok('7 스크립트 있는 파일은 그대로 두고 사본 없음', !hasKit(dash) && !fs.existsSync(path.join(cur, 'dash_편집용.html')));
    ok('7·20 Cursor도 묻기·제외를 알림', c.includes('followup_message') && c.includes('dash.html') && c.includes('dash_편집용.html') && c.includes('off.html'), c);

    // Antigravity: 입력 이름이 다르고(실측한 꼴), PreInvocation은 모델을 부를 때마다 온다
    const gdir = path.join(root, `gravity${n}`);
    const own = path.join(root, `brain${n}`);
    [gdir, own].forEach((d) => fs.mkdirSync(d, {recursive: true}));
    const base = {conversationId: `ag${n}`, cwd: gdir, workspacePaths: [gdir], artifactDirectoryPath: own, lastUserInput: '회의록을 HTML 문서로 만들어 주세요'};
    const ag = (event, more = {}) => hk('antigravity', event, {...base, ...more}).stdout;
    const agWrite = (f, text) => {
      fs.writeFileSync(f, text);
      return ag('post', {toolCall: {name: 'write_file', args: {Path: f, Content: text}}});
    };
    const end = {terminationReason: 'NO_TOOL_CALL', continuationActive: false};
    ok('Antigravity prompt·post는 빈 응답', ag('prompt', {invocationNum: 0}) === '{}' && agWrite(path.join(gdir, '회의록.html'), plain('', `<h1>${WORD}</h1>`)) === '{}');
    const plan = path.join(own, 'plan.html');
    agWrite(plan, plain('', '<h1>계획</h1>'));
    pause(30);
    ag('prompt', {invocationNum: 1});
    const cancel = ag('stop', {terminationReason: 'USER_CANCELED'});
    ok('Antigravity 사용자가 멈춘 턴은 건드리지 않음', cancel === '{}' && !hasKit(path.join(gdir, '회의록.html')), cancel);
    const g1 = ag('stop', end);
    ok('Antigravity 손으로 쓴 문서를 끝날 때 복구', hasKit(path.join(gdir, '회의록.html')), g1);
    ok('Antigravity 앱이 따로 두는 파일은 건드리지 않음', !hasKit(plan) && !g1.includes('plan.html'), g1);
    // 문서를 시킨 대화는 다음 요청도 문서로 이어 본다. 애매한 요청은 새 대화에서 본다
    base.conversationId = `ag${n}-2`;
    ag('prompt', {invocationNum: 0, lastUserInput: '망치와 톱을 html로 만들어 주세요'});
    fs.writeFileSync(path.join(gdir, 'list.html'), plain('', '<h1>공구</h1>'));
    ag('post', {toolCall: {name: 'run_command', args: {CommandLine: 'python3 gen.py > list.html'}}});
    const again = ag('stop', {...end, continuationActive: true});
    ok('Antigravity 이어 가는 중에는 다시 잇지 않음', again === '{}' && !hasKit(path.join(gdir, 'list.html')), again);
    ag('prompt', {invocationNum: 0, lastUserInput: '망치와 톱을 html로 만들어 주세요'});
    agWrite(path.join(gdir, 'tools.html'), plain('', '<h1>공구</h1>'));
    const g2 = JSON.parse(ag('stop', end));
    ok('Antigravity 애매하면 묻게 이어 감(아는 이름만)', g2.decision === 'continue' && g2.reason.includes('tools.html') && Object.keys(g2).join() === 'decision,reason' && !hasKit(path.join(gdir, 'tools.html')), JSON.stringify(g2));

    const s = session();
    s.prompt();
    const nopic = s.write('nopic.html', plain('', '<h1>글</h1><img src="없는그림.png">'));
    const hid = s.write('hid.html', plain('<style>#dk-edit{display:none}</style>', '<h1>글</h1>'));
    const out = s.stop();
    ok('9 브라우저 시험 미실행을 파일마다 알림', out.includes('브라우저 시험 미실행') && out.includes('nopic.html') && out.includes('hid.html'), out);
    ok('19 W1 경고를 훅에서 전달', out.includes('없는그림.png') && out.includes('경고(nopic.html)'), out);
    ok('43 백업 경로를 알림', /원본: (?:[^"\\]|\\\\)*\.doc-kit(?:\/|\\\\)backup(?:\/|\\\\)nopic\.html\.\d+/.test(out), out);

    const s2 = session();
    s2.prompt();
    const kinds = {
      onclick: plain('', '<button onclick="go()">눌러</button>'),
      frame: plain('', '<h1>글</h1><iframe src="https://example.com"></iframe>'),
      obj: plain('', '<h1>글</h1><object data="a.pdf"></object>'),
      emb: plain('', '<h1>글</h1><embed src="a.swf">'),
      comment: plain('', '<h1>글</h1><!-- <script>옛코드()</script> --><p>&lt;script&gt;는 글자</p>'),
      // 1.7.2: 모델이 보고서에 넣은 인쇄·뒤로 단추는 문서로 본다(Cursor CLI 실측에서 키트 없이 남았던 경우)
      printbtn: plain('', '<h1>분기 보고서</h1><p>본문</p><a class="btn" href="#" onclick="window.print();return false;">인쇄 / PDF로 저장</a><button onclick="history.back()">뒤로</button><button onclick="window.scrollTo({top:0,behavior:\'smooth\'})">맨 위로</button>'),
      mixed: plain('', '<h1>글</h1><button onclick="window.print();send()">인쇄</button>'),
    };
    const files = Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, s2.write(`${k}.html`, v)]));
    const o2 = s2.stop();
    ok('43 on*, iframe, object, embed는 그대로 두고 묻기', ['onclick', 'frame', 'obj', 'emb'].every((k) => !hasKit(files[k]) && !fs.existsSync(path.join(s2.dir, `${k}_편집용.html`)) && o2.includes(`${k}.html`)) && /"decision":"block"/.test(o2), o2);
    ok('43 주석·글자 속 script는 스크립트가 아님', hasKit(files.comment));
    ok('1.7.2 인쇄·뒤로·맨 위로 단추만 있는 보고서는 키트를 넣고 on* 속성을 지움', hasKit(files.printbtn) && !/onclick=/.test(fs.readFileSync(files.printbtn, 'utf8')), o2);
    ok('1.7.2 인쇄에 다른 호출이 섞이면 그대로 묻기', !hasKit(files.mixed) && o2.includes('mixed.html'), o2);

    const s3 = session();
    s3.prompt();
    const dropped = s3.write('drop.html', plain('<style>*{display:none}</style>', '<h1>글</h1>'));
    const o3 = s3.stop();
    ok('42 CSS를 버리면 훅에서도 알림', hasKit(dropped) && o3.includes('버리고'), o3);
  }

  // 27·41·40: 스캔 범위
  {
    const s = session();
    s.prompt();
    const lib = s.put('Library/Application Support/App/page.html');
    const dot = s.put('.cache/x/c.html');
    const vsc = s.put('.vscode/extensions/w.html');
    const app = s.put('AppData/Local/a.html');
    const nm = s.put('node_modules/pkg/readme.html');
    const real = s.put('note.html');
    s.bash('python3 gen.py');
    s.stop();
    ok('27·41 점 폴더, Library, AppData, node_modules는 스캔하지 않음', [lib, dot, vsc, app, nm].every((f) => !hasKit(f)) && hasKit(real));

    // 작업 폴더가 홈이면 스캔을 끄고 도구로 쓴 파일만 본다
    const homeId = {session_id: `home${n}`, cwd: hhome};
    hk('claude', 'prompt', homeId);
    const stray = path.join(hhome, 'stray.html');
    fs.writeFileSync(stray, plain('', '<p>다른 앱</p>'));
    const named = path.join(hhome, 'named.html');
    fs.writeFileSync(named, plain('', '<p>도구</p>'));
    hk('claude', 'post', {...homeId, tool_name: 'Write', tool_input: {file_path: named}});
    hk('claude', 'stop', homeId);
    ok('41 작업 폴더가 홈이면 스캔 없이 도구로 쓴 파일만', !hasKit(stray) && hasKit(named));
    const rootId = {session_id: `root${n}`, cwd: '/'};
    hk('claude', 'prompt', rootId);
    const r = hk('claude', 'stop', rootId);
    ok('41 작업 폴더가 루트면 스캔 없음', r.status === 0 && r.stdout.trim() === '{}', r.stdout);

    // git에서 HEAD와 같은 파일은 건너뛴다
    const g = session();
    const git = (...a) => spawnSync('git', ['-C', g.dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {encoding: 'utf-8'});
    git('init', '-q');
    g.put('docs/d1.html', plain('', '<p>주</p>'));
    g.put('.gitignore', 'ignored/\n');
    git('add', '.');
    git('commit', '-qm', '1');
    git('checkout', '-qb', 'f');
    const d1 = g.put('docs/d1.html', plain('', '<p>가지</p>'));
    git('add', '.');
    git('commit', '-qm', '2');
    git('checkout', '-q', '-');
    nextSecond();
    g.prompt();
    git('checkout', '-q', 'f');
    const fresh = g.put('new.html');
    const ign = g.put('ignored/i.html');
    g.bash('python3 gen.py');
    const gout = g.stop();
    ok('40 git checkout으로 바뀐 파일은 입히지 않음', !hasKit(d1) && git('status', '--porcelain', '--', 'docs').stdout === '', gout);
    ok('R1 checkout으로 건너뛴 파일도 알림', gout.includes('d1.html') && gout.includes('checkout·pull·rebase 등으로'), gout);

    // N2: 이번 턴 전에 커밋한 파일을 rebase로 다시 쓰면 커미터 시각만 지금이 된다. 입히지 않고 알린다
    {
      const rb = session();
      const rgit = (...a) => spawnSync('git', ['-C', rb.dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {encoding: 'utf-8'});
      const old = (d, ...a) => spawnSync('git', ['-C', rb.dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {encoding: 'utf-8', env: {...process.env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d}});
      rgit('init', '-q', '-b', 'main');
      rb.put('a.txt', 'a');
      old('2020-01-01T00:00:00', 'add', '.');
      old('2020-01-01T00:00:00', 'commit', '-qm', 'a');
      rgit('checkout', '-qb', 'f');
      const notes = rb.put('notes.html');
      rgit('add', '.');
      old('2020-01-02T00:00:00', 'commit', '-qm', 'notes');
      rgit('checkout', '-q', 'main');
      rb.put('b.txt', 'b');
      rgit('add', '.');
      old('2020-01-03T00:00:00', 'commit', '-qm', 'b');
      rgit('checkout', '-q', 'f');
      nextSecond();
      rb.prompt();
      nextSecond();
      rgit('rebase', '-q', 'main');
      rb.bash('git rebase main');
      const rout = rb.stop();
      ok('N2 rebase로 커미터 시각만 바뀐 지난 커밋 파일은 입히지 않고 알림', !hasKit(notes) && rgit('status', '--porcelain').stdout === '' && rout.includes('notes.html') && rout.includes('rebase'), rout);
    }
    // N2b: 이번 턴에 동료가 만든 커밋을 pull로 받은 파일도 이번 작업의 커밋이 아니다
    {
      const remote = session();
      const mgit = (dir, ...a) => spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {encoding: 'utf-8'});
      mgit(remote.dir, 'init', '-q', '-b', 'main');
      remote.put('a.txt', 'a');
      mgit(remote.dir, 'add', '.');
      mgit(remote.dir, 'commit', '-qm', 'a');
      const local = session();
      fs.rmSync(local.dir, {recursive: true, force: true});
      spawnSync('git', ['clone', '-q', remote.dir, local.dir]);
      nextSecond();
      local.prompt();
      nextSecond();
      remote.put('colleague.html');
      mgit(remote.dir, 'add', '.');
      mgit(remote.dir, 'commit', '-qm', 'c');
      mgit(local.dir, 'pull', '-q');
      local.bash('git pull');
      const pout = local.stop();
      const col = path.join(local.dir, 'colleague.html');
      ok('N2 이번 턴에 pull로 받은 동료 커밋 파일은 입히지 않고 알림', fs.existsSync(col) && !hasKit(col) && mgit(local.dir, 'status', '--porcelain').stdout === '' && pout.includes('colleague.html'), pout);
    }

    // R1: 같은 턴에 스크립트로 만들고 커밋한 파일은 HEAD와 같아도 입힌다
    const c = session();
    const cgit = (...a) => spawnSync('git', ['-C', c.dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {encoding: 'utf-8'});
    cgit('init', '-q');
    c.put('README.md', '# r');
    cgit('add', '.');
    cgit('commit', '-qm', '0');
    nextSecond();
    c.prompt();
    const rep = c.put('rep.html');
    cgit('add', '-A');
    cgit('commit', '-qm', 'x');
    c.bash('python3 gen.py && git add -A && git commit -m x');
    const cout = c.stop();
    ok('R1 같은 턴에 커밋된, 스캔으로 찾은 파일도 입힘', hasKit(rep) && cout.includes('rep.html'), cout);
    ok('40 git에 없는 새 파일은 입힘', hasKit(fresh));
    ok('40 git이 무시하는 파일은 건너뛰고 알림', !hasKit(ign) && gout.includes('git이 무시'), gout);

    const m = session();
    m.prompt();
    const six = Array.from({length: 6}, (_, i) => m.put(`r${i}.html`));
    const named2 = m.write('named.html');
    const mout = m.stop();
    ok('40 스캔으로만 찾은 파일이 5개를 넘으면 입히지 않고 목록만 알림', six.every((f) => !hasKit(f)) && mout.includes('6개') && mout.includes('r0.html'), mout);
    ok('40 도구로 쓴 파일은 상한과 무관하게 입힘', hasKit(named2));
    const five = session();
    five.prompt();
    const fv = Array.from({length: 5}, (_, i) => five.put(`r${i}.html`));
    five.bash('python3 gen.py');
    five.stop();
    ok('40 5개까지는 입힘', fv.every(hasKit));
  }

  // 39: 웹 신호
  {
    for (const dep of ['express', 'koa', 'fastify', 'hono', 'preact', 'lit', '@sveltejs/kit', '@11ty/eleventy', 'tailwindcss']) {
      const s = session();
      s.put('package.json', JSON.stringify({dependencies: {[dep]: '1'}}));
      s.prompt();
      const f = s.write('index.html');
      const out = s.stop();
      ok(`39 의존성 ${dep}`, !hasKit(f) && out.includes(dep), out);
    }
    for (const conf of ['vite.config.mts', 'next.config.cjs', 'astro.config.ts', 'webpack.config.cjs', 'svelte.config.mjs']) {
      const s = session();
      s.put(conf, '');
      s.prompt();
      const f = s.put('index.html');
      s.bash('python3 gen.py');
      s.stop();
      ok(`39 설정 ${conf}`, !hasKit(f));
    }
    const appDirs = ['static/about.html', 'views/error.html', 'templates/t.html', 'partials/header.html', 'emails/welcome.html', 'public/p.html', 'site/index.html', '_build/html/index.html'];
    // R4: 앱 신호가 없는 평범한 폴더에서는 이런 이름도 문서 폴더다. 스크립트가 쓴 파일(스캔)도 입힌다
    // 스캔 상한(5개)에 걸리지 않게 네 개씩 나눈다
    for (const part of [appDirs.slice(0, 4), appDirs.slice(4)]) {
      const s = session();
      s.prompt();
      const fs5 = part.map((r) => s.put(r));
      s.bash('python3 gen.py');
      const out = s.stop();
      ok(`R4 앱 신호가 없으면 ${part.map((r) => r.split('/')[0]).join(', ')}도 입힘`, fs5.every(hasKit), fs5.filter((f) => !hasKit(f)).join() + out);
    }
    // R4: 앱 신호가 있으면 빼고, 스캔으로 찾은 파일도 이유를 알린다
    for (const [sig, text] of [['package.json', JSON.stringify({dependencies: {express: '4'}})], ['requirements.txt', 'numpy==2\n']]) {
      const s = session();
      s.put(sig, text);
      s.prompt();
      const fs5 = appDirs.map((r) => s.put(r));
      s.bash('python3 gen.py');
      const out = s.stop();
      ok(`R4 앱 신호(${sig})가 있으면 앱 폴더를 빼고 알림`, fs5.every((f) => !hasKit(f)) && out.includes('제외:') && out.includes('emails') && out.includes(sig === 'package.json' ? 'express' : '앱 폴더'), out);
    }
    // R8: 언어 일반 신호만으로는 앱이 아니다. 평범한 보고서는 사본 없이 제자리에서 입힌다
    for (const marker of ['go.mod', 'pyproject.toml', 'composer.json', 'conf.py', 'requirements.txt', 'setup.py', 'Cargo.toml', 'pom.xml', 'build.gradle', 'mix.exs', 'Gemfile']) {
      const a = session();
      a.put(marker, '');
      a.prompt();
      const f = a.write('report.html');
      const out = a.stop();
      ok(`R8 언어 신호 ${marker}만 있으면 제자리에서 입힘`, hasKit(f) && !fs.existsSync(path.join(a.dir, 'report_편집용.html')), out);
    }
    // R8: 서버 웹 프레임워크 이름이 있으면 앱 폴더 밖 HTML은 건드리지 않고 넣을지 묻는다(사본 명령을 알려 줌)
    for (const [marker, text, name] of [
      ['requirements.txt', 'numpy\nFlask==3.0\n', 'Flask'],
      ['pyproject.toml', '[project]\ndependencies = ["django>=5"]\n', 'django'],
      ['Gemfile', "source 'https://rubygems.org'\ngem 'rails', '~> 7'\n", 'rails'],
      ['pom.xml', '<artifactId>spring-boot-starter-web</artifactId>', 'spring-boot'],
      ['go.mod', 'module x\nrequire github.com/gin-gonic/gin v1.9.0\n', 'gin-gonic'],
      ['Cargo.toml', '[dependencies]\naxum = "0.7"\n', 'axum'],
      ['mix.exs', '{:phoenix, "~> 1.7"}', 'phoenix'],
    ]) {
      const a = session();
      a.put(marker, text);
      a.prompt();
      const f = a.write('index.html');
      const before = fs.readFileSync(f);
      const out = a.stop();
      const copy = path.join(a.dir, 'index_편집용.html');
      ok(`R8 ${marker}의 웹 프레임워크(${name})면 원본은 두고 묻기`, before.equals(fs.readFileSync(f)) && !fs.existsSync(copy) && out.includes('index_편집용.html') && out.includes(name), out);
    }
    // P2: 의존성 선언 자리에서만 이름을 찾는다. 설명·주석·흔한 낱말, HTTP 클라이언트 aiohttp는 신호가 아니다
    for (const [marker, text] of [
      ['pyproject.toml', '[project]\nname="analysis"\ndependencies=["numpy","pandas","aiohttp"]\n'],
      ['pyproject.toml', '[project]\nname="x"\ndescription = "flask 없이 쓰는 django 비교 분석"\ndependencies = ["numpy"]\n# fastapi는 나중에\n'],
      ['Cargo.toml', '[package]\nname="verse"\ndescription = "Generate a poem from data"\n[dependencies]\nserde="1"\n'],
      ['Cargo.toml', '[package]\nname="x"\n[dev-dependencies]\nwarp = "0.3"\n'],
      ['requirements.txt', '# flask 앱은 따로 있음\nnumpy\nrequests  # django와 무관\n'],
      ['Gemfile', "source 'https://rubygems.org'\n# rails 없이 쓰는 스크립트\ngem 'nokogiri'\n"],
      ['go.mod', 'module example.com/tide-report\n\ngo 1.22\n// gin-gonic은 쓰지 않음\nrequire github.com/spf13/cobra v1.8.0\n'],
      ['composer.json', JSON.stringify({description: 'laravel 비교 문서', require: {'league/csv': '9'}})],
      ['pom.xml', '<project><description>spring-boot 없이</description><artifactId>report</artifactId></project>'],
      ['mix.exs', '# plug in data\ndefp deps, do: [{:jason, "~> 1.4"}]'],
    ]) {
      const a = session();
      a.put(marker, text);
      a.prompt();
      const f = a.write('docs/report.html');
      const out = a.stop();
      ok(`P2 ${marker}의 의존성 밖 낱말(${text.slice(0, 40).replace(/\n/g, ' ')}…)은 신호가 아님`, hasKit(f) && !fs.existsSync(path.join(a.dir, 'docs', 'report_편집용.html')), out);
    }
    // P2: 선언 자리의 여러 모양은 그대로 맞춘다
    for (const [marker, text, name] of [
      ['pyproject.toml', '[project]\nname="x"\ndependencies = [\n  "numpy",\n  "FastAPI[all]>=0.1",\n]\n', 'FastAPI'],
      ['pyproject.toml', '[tool.poetry.dependencies]\npython = "^3.11"\nflask = "^3"\n', 'flask'],
      ['Cargo.toml', '[package]\nname="x"\n[dependencies.poem]\nversion = "3"\n', 'poem'],
      ['go.mod', 'module x\n\nrequire (\n\tgithub.com/labstack/echo/v4 v4.11.0\n)\n', 'labstack/echo'],
      ['composer.json', JSON.stringify({require: {php: '^8.2', 'laravel/framework': '^11'}}), 'laravel/framework'],
      ['build.gradle', "plugins { id 'org.springframework.boot' version '3.2.0' }\n", 'org.springframework.boot'],
      ['setup.py', "setup(name='x', install_requires=['numpy', 'bottle>=0.12'])\n", 'bottle'],
    ]) {
      const a = session();
      a.put(marker, text);
      a.prompt();
      const f = a.write('index.html');
      const out = a.stop();
      ok(`P2 ${marker}의 의존성 선언(${name})은 웹 프레임워크로 봄`, !hasKit(f) && !fs.existsSync(path.join(a.dir, 'index_편집용.html')) && out.includes(name), out);
    }
    // N1: 서버 웹 프레임워크 프로젝트에서 앱 폴더 안은 빼고, 스크립트가 앱 폴더 밖에 만든 HTML은 묻는다
    {
      const a = session();
      a.put('requirements.txt', 'flask==3\n');
      a.prompt();
      const tpl = a.put('templates/page.html');
      const rep = a.put('reports/r.html');
      a.bash('python3 gen.py');
      const out = a.stop();
      ok('N1 flask 프로젝트의 templates/는 빼고 알림, 그 밖은 묻기', !hasKit(tpl) && out.includes('templates/') && out.includes('flask') && !hasKit(rep) && !fs.existsSync(path.join(a.dir, 'reports', 'r_편집용.html')) && out.includes('r.html'), out);
    }
    // N1: 템플릿 엔진·문서 생성기·노트북 이름은 웹앱 신호가 아니다
    for (const [marker, text] of [
      ['requirements.txt', 'numpy==1.26.4\npandas==2.2.2\nJinja2==3.1.4\ntornado==6.4\nMarkupSafe==2.1\njupyterlab==4\n'],
      ['pyproject.toml', '[project]\nname="mylib"\n[project.optional-dependencies]\ndocs=["sphinx"]\n'],
      ['Gemfile', "gem 'jekyll', '~> 4'\n"],
      ['conf.py', "extensions = ['sphinx.ext.autodoc']\nhtml_theme = 'alabaster'\n"],
    ]) {
      const a = session();
      a.put(marker, text);
      a.prompt();
      const f = a.write('out/report.html');
      const built = a.put(marker === 'Gemfile' ? '_site/index.html' : '_build/html/index.html');
      const out = a.stop();
      ok(`N1 ${marker}의 ${text.split('\n')[0].slice(0, 30)}…는 문서로 보고 제자리에서 입힘, 출력 폴더는 뺌`, hasKit(f) && !fs.existsSync(path.join(a.dir, 'out', 'report_편집용.html')) && !hasKit(built) && out.includes('앱 폴더'), out);
    }
    {
      const a = session();
      a.put('requirements.txt', 'pandas\n');
      a.prompt();
      const tpl = a.write('templates/page.html');
      const doc = a.write('reports/r.html');
      const out = a.stop();
      ok('R8 언어 프로젝트의 templates/ 안 HTML은 앱으로 보고 알림, 그 밖은 입힘', !hasKit(tpl) && out.includes('templates') && hasKit(doc), out);
    }
    const plainPkg = session();
    plainPkg.put('package.json', JSON.stringify({dependencies: {lodash: '1'}}));
    plainPkg.prompt();
    const pf = plainPkg.write('report.html');
    plainPkg.stop();
    ok('39 웹과 무관한 package.json은 문서로 처리', hasKit(pf));
  }

  // 50: 제외 표기
  {
    const s = session();
    s.put('.doc-kit.json', JSON.stringify({exclude: ['*.skip.html', 'out2/**', 'drafts/', 'exact/a.html', 'sub/*/x.html']}));
    s.prompt();
    const names = ['a.skip.html', 'deep/b.skip.html', 'out2/b.html', 'out2/c/d.html', 'drafts/e.html', 'exact/a.html', 'sub/k/x.html'];
    const ex = names.map((r) => s.write(r));
    const inc = ['a.html', 'out22/b.html', 'exact/b.html', 'sub/k/l/x.html'].map((r) => s.write(r));
    const off = s.write('c.html', plain('<meta content="off" name="doc-kit">', '<p>끔</p>'));
    const off2 = s.write('c2.html', plain("<meta content=OFF name='DOC-KIT'>", '<p>끔</p>'));
    const notOff = s.write('c3.html', plain('<!-- <meta name="doc-kit" content="off"> -->', '<p>주석</p>'));
    const out = s.stop();
    ok('50 exclude 글롭', ex.every((f) => !hasKit(f)), ex.filter(hasKit).join());
    ok('50 exclude에 안 맞는 파일은 입힘', inc.every(hasKit), inc.filter((f) => !hasKit(f)).join());
    ok('50 제외 표식은 속성 순서·대소문자 무관, 주석은 표식 아님', !hasKit(off) && !hasKit(off2) && hasKit(notOff) && out.includes('c.html'), out);
    ok('50 check도 제외로 판정', run('check', off).stdout.includes('제외됨'));
  }

  // 28: 입력 파일
  {
    const s = session();
    s.prompt();
    fs.mkdirSync(path.join(s.dir, '.doc-kit'), {recursive: true});
    const inb = path.join(s.dir, '.doc-kit', 'body.html');
    fs.writeFileSync(inb, '<section data-page data-title="1장"><p>조각</p></section>');
    s.bash(`cat > "${inb}"`);
    const outp = path.join(s.dir, 'result.html');
    spawnSync('node', [CLI, 'build', inb, '-o', outp, '--no-browser'], {encoding: 'utf-8'});
    const size0 = size(inb);
    const o1 = s.stop();
    ok('28 build 입력은 입히지 않음', size(inb) === size0 && !o1.includes('body.html에'), o1);
    s.prompt();
    fs.writeFileSync(inb, '<section data-page data-title="1장"><p>조각 고침</p></section>');
    fs.utimesSync(inb, new Date(Date.now() + 2000), new Date(Date.now() + 2000));
    s.bash(`cat > "${inb}"`);
    const o2 = s.stop();
    ok('28 입력만 고치고 다시 만들지 않으면 알림', o2.includes('반영하지 않았습니다') || o2.includes('아직 없습니다'), o2);
  }

  // 처리 시간이 모자라면 남은 파일을 다음 Stop으로 넘긴다
  {
    const s = session();
    s.prompt();
    const a = s.write('a1.html');
    const b = s.write('a2.html');
    const id = {session_id: `s${n}`, cwd: s.dir};
    const o = hk('claude', 'stop', id, {...fast, DOC_KIT_HOOK_BUDGET_MS: '1'}).stdout;
    const first = [a, b].filter(hasKit).length;
    s.prompt();
    s.stop();
    ok('시간이 모자란 파일은 다음 Stop에서 처리', first < 2 && o.includes('다음 턴') && hasKit(a) && hasKit(b), o);
  }

  // 사용자가 먼저 둔 것: 같은 이름의 Cursor 규칙은 덮거나 지우지 않고, 다시 설치해도 훅의 자리가 그대로다
  {
    const h = path.join(root, 'ihome3');
    const ctl = (...a) => spawnSync('node', [CLI, ...a, '--home', h], {encoding: 'utf-8'});
    const f = (n) => path.join(h, n);
    const mine = f('.cursor/rules/html-doc-kit.mdc');
    const ours = f('.cursor/rules/html-doc-kit-rules.mdc');
    const note = '---\ndescription: 우리 팀 HTML 규칙\n---\n제목은 짧게 쓴다.\n';
    fs.mkdirSync(path.dirname(mine), {recursive: true});
    fs.writeFileSync(mine, note);
    const i1 = ctl('install');
    ok('사용자의 같은 이름 Cursor 규칙을 덮지 않고 옆에 둠', i1.status === 0 && fs.readFileSync(mine, 'utf-8') === note && fs.readFileSync(ours, 'utf-8').includes('doc-kit.mjs'), i1.stdout + i1.stderr);
    const hf = f('.codex/hooks.json');
    const c = JSON.parse(fs.readFileSync(hf, 'utf-8'));
    c.hooks.Stop.push({hooks: [{type: 'command', command: 'say done'}]});
    fs.writeFileSync(hf, JSON.stringify(c, null, 2) + '\n');
    const before = fs.readFileSync(hf, 'utf-8');
    ctl('install');
    ok('다시 설치해도 키트 훅과 사용자 훅의 자리가 그대로', fs.readFileSync(hf, 'utf-8') === before);
    const conf = (at, dir = h) => fs.writeFileSync(f('.codex/config.toml'), ['user_prompt_submit', 'post_tool_use', 'stop'].map((e) => `[hooks.state."${dir}/.codex/hooks.json:${e}:${e === 'stop' ? at : '0:0'}"]\ntrusted_hash = "x"\n`).join('\n'));
    const waits = () => /Codex 훅 승인 필요\(([^)]*)\)/.exec(ctl('doctor').stdout)?.[1] || '';
    const seen = [];
    conf('0:0'), seen.push(waits());
    conf('1:0'), seen.push(waits());
    conf('0:0', path.join(h, 'repo')), seen.push(waits());
    ok('doctor: 사용자 훅이나 다른 폴더 훅의 승인을 키트 훅의 승인으로 보지 않음', seen.join('/') === '/stop/prompt, post, stop', seen.join('/'));
    ctl('uninstall');
    ok('지워도 사용자의 Cursor 규칙은 남고 키트 것만 지움', fs.readFileSync(mine, 'utf-8') === note && !fs.existsSync(ours) && fs.readFileSync(hf, 'utf-8').includes('say done') && !fs.readFileSync(hf, 'utf-8').includes('doc-kit.mjs'));
  }

  // 44·46·34·45: 설치
  {
    const ih2 = path.join(root, 'ihome2');
    const ctl = (...a) => spawnSync('node', [CLI, ...a, '--home', ih2], {encoding: 'utf-8'});
    fs.mkdirSync(path.join(ih2, '.claude'), {recursive: true});
    const mixedCmd = `"${process.execPath}" "${ih2}/.doc-kit/bin/doc-kit.mjs" hook claude stop`;
    const userCheck = 'node ~/.doc-kit/bin/doc-kit.mjs check x.html';
    fs.writeFileSync(path.join(ih2, '.claude/settings.json'), JSON.stringify({hooks: {Stop: [{hooks: [{type: 'command', command: 'say done'}, {type: 'command', command: mixedCmd}]}, {hooks: [{type: 'command', command: userCheck}]}]}}));
    ok('44 설치', ctl('install').status === 0);
    const read = (f) => fs.readFileSync(path.join(ih2, f), 'utf-8');
    const stopHooks = () => JSON.stringify(JSON.parse(read('.claude/settings.json')).hooks?.Stop || []);
    ok('44 같은 그룹의 사용자 훅과 check 명령은 남고 키트 훅은 하나', stopHooks().includes('say done') && stopHooks().includes('check x.html') && stopHooks().split('hook claude stop').length === 2, stopHooks());
    const conf = path.join(ih2, '.claude/settings.json');
    const addMine = JSON.parse(read('.claude/settings.json'));
    addMine.theme = 'dark';
    fs.writeFileSync(conf, JSON.stringify(addMine));
    ctl('install');
    const baks = fs.readdirSync(path.join(ih2, '.claude')).filter((x) => x.startsWith('settings.json.doc-kit-bak'));
    ok('44 고칠 때마다 시각을 붙인 백업', baks.length >= 2 && baks.includes('settings.json.doc-kit-bak'), baks.join());
    const countBefore = fs.readdirSync(path.join(ih2, '.codex')).filter((x) => x.includes('doc-kit-bak')).length;
    ctl('install');
    ok('44 바뀐 것이 없으면 백업을 늘리지 않음', fs.readdirSync(path.join(ih2, '.codex')).filter((x) => x.includes('doc-kit-bak')).length === countBefore);

    // 34·45: 설치된 위치에서 다시 install
    const installedCli = path.join(ih2, '.claude/skills/html-doc-kit/scripts/doc-kit.mjs');
    const re = spawnSync('node', [installedCli, 'install', '--home', ih2], {encoding: 'utf-8'});
    ok('34 설치된 스킬 폴더에서 다시 설치해도 스킬이 남음', re.status === 0 && fs.existsSync(installedCli) && fs.existsSync(path.join(ih2, '.claude/skills/html-doc-kit/SKILL.md')), re.stderr);
    const agentsCli = path.join(ih2, '.agents/skills/html-doc-kit/scripts/doc-kit.mjs');
    const re2 = spawnSync('node', [agentsCli, 'install', '--home', ih2], {encoding: 'utf-8'});
    ok('45 다른 쪽 스킬 폴더에서 돌려도 남음', re2.status === 0 && fs.existsSync(agentsCli) && fs.existsSync(installedCli), re2.stderr);
    const binCli = path.join(ih2, '.doc-kit/bin/doc-kit.mjs');
    const re3 = spawnSync('node', [binCli, 'install', '--home', ih2], {encoding: 'utf-8'});
    ok('45 설치된 실행 파일에서 돌려도 남음', re3.status === 0 && fs.existsSync(binCli) && fs.existsSync(installedCli), re3.stderr);

    // 46: 고른 에이전트만 제거
    const bad = ctl('uninstall', '--agents', 'foo');
    ok('46 모르는 에이전트는 거부하고 아무것도 지우지 않음', bad.status === 2 && fs.existsSync(installedCli), bad.stderr);
    const u = ctl('uninstall', '--agents', 'cursor');
    ok('46 cursor만 제거', u.status === 0 && u.stdout.includes('Cursor') && !u.stdout.includes('Codex') && !fs.existsSync(path.join(ih2, '.cursor/hooks.json')) && !fs.existsSync(path.join(ih2, '.cursor/rules/html-doc-kit.mdc')), u.stdout + u.stderr);
    ok('46 나머지는 남음', read('.claude/settings.json').includes('hook claude stop') && read('.codex/hooks.json').includes('hook codex stop') && read('.claude/CLAUDE.md').includes('html-doc-kit') && fs.existsSync(binCli) && fs.existsSync(agentsCli) && fs.existsSync(installedCli));
    ctl('uninstall', '--agents', 'codex');
    ok('46 공유 스킬 폴더는 쓰는 에이전트가 없어질 때 지움', !fs.existsSync(agentsCli) && fs.existsSync(binCli) && fs.existsSync(installedCli));
    const dr = ctl('doctor');
    ok('46 doctor는 설치된 에이전트만 봄', dr.status === 0 && !dr.stdout.includes('Codex') && !dr.stdout.includes('Cursor') && dr.stdout.includes('Claude Code'), dr.stdout);
    ctl('uninstall', '--agents', 'claude');
    ok('46 마지막 에이전트를 빼면 실행 파일도 지움', !fs.existsSync(binCli) && !fs.existsSync(installedCli) && stopHooks().includes('say done') && !stopHooks().includes('hook claude'), stopHooks());
    // 처음부터 아무 설정이 없던 PC는 제거하면 키트가 만든 파일이 하나도 남지 않는다. 사용자가 쓴 것은 남긴다
    const bareHome = path.join(root, 'ihome-bare');
    const at3 = (...a) => spawnSync('node', [CLI, ...a, '--home', bareHome, '--agents', 'claude,codex,cursor,antigravity'], {encoding: 'utf-8'});
    const left = () => (fs.existsSync(bareHome) ? fs.readdirSync(bareHome, {recursive: true, withFileTypes: true}).filter((e) => !e.isDirectory()).map((e) => path.relative(bareHome, path.join(e.parentPath, e.name)).split(path.sep).join('/')) : []);
    const use = () => spawnSync('node', [path.join(bareHome, '.doc-kit/bin/doc-kit.mjs'), 'hook', 'claude', 'prompt'], {encoding: 'utf-8', input: JSON.stringify({session_id: 'x', cwd: root, prompt: '회의록을 html로 만들어줘'}), env: {...process.env, HOME: bareHome, USERPROFILE: bareHome, DOC_KIT_NO_UPDATE: '1'}});
    at3('install');
    use();
    const made = left();
    at3('uninstall');
    ok('제거: 빈 PC에서는 키트가 만든 파일이 남지 않음', made.some((f) => f.startsWith('.doc-kit/state/')) && left().length === 0, left().join());
    fs.mkdirSync(path.join(bareHome, '.claude'), {recursive: true});
    fs.mkdirSync(path.join(bareHome, '.doc-kit/backup'), {recursive: true});
    fs.writeFileSync(path.join(bareHome, '.doc-kit/backup/내 문서.html'), 'x');
    const mineSet = {theme: 'dark'};
    fs.writeFileSync(path.join(bareHome, '.claude/settings.json'), JSON.stringify(mineSet));
    fs.writeFileSync(path.join(bareHome, '.claude/CLAUDE.md'), '# 내 지침\n');
    at3('install');
    fs.writeFileSync(path.join(bareHome, '.claude/settings.json.doc-kit-bak.1'), JSON.stringify({theme: 'light'}));
    at3('uninstall');
    ok('제거: 사용자 설정·지침·문서 원본과 내용이 다른 백업은 남음', left().sort().join() === ['.claude/CLAUDE.md', '.claude/settings.json', '.claude/settings.json.doc-kit-bak.1', '.doc-kit/backup/내 문서.html'].sort().join() && JSON.stringify(JSON.parse(fs.readFileSync(path.join(bareHome, '.claude/settings.json'), 'utf-8'))) === JSON.stringify(mineSet) && fs.readFileSync(path.join(bareHome, '.claude/CLAUDE.md'), 'utf-8').trim() === '# 내 지침', left().join());
    const inst = spawnSync('node', [CLI, 'install', '--home', ih2, '--agents', 'claude'], {encoding: 'utf-8'});
    ok('13 설치 출력에 확인 범위 안내', inst.stdout.includes('참고: 훅은 macOS의') && inst.stdout.includes('README'), inst.stdout);
  }

  // Chrome을 그대로 쓰는 복구 한 건: 끝까지 통과하고 45초를 기다리지 않는다
  {
    const s = session();
    s.prompt();
    const f = s.write('real.html');
    const t0 = Date.now();
    const id = {session_id: `s${n}`, cwd: s.dir};
    const o = hk('claude', 'stop', id, {...process.env, DOC_KIT_HOME: hhome}).stdout;
    ok('훅: 실제 브라우저로 입히고 알림에 미실행 없음', run('check', f).status === 0 && o.includes('real.html') && !o.includes('미실행'), `${Date.now() - t0}ms ${o}`);
  }
}

// 브라우저 임시 프로필: 한 번 띄운 뒤 남지 않고, 오래 남은 프로필 모양 폴더만 다음 실행이 치운다
// 다른 도구가 함께 돌아도 섞이지 않게 이 시험만 쓰는 임시 폴더를 os.tmpdir()로 준다
if (findChrome()) {
  const tmp = fs.mkdtempSync(path.join(OUT, 'tmp-'));
  const env = {...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp};
  const profiles = () => new Set(fs.readdirSync(tmp, {withFileTypes: true}).filter((d) => d.isDirectory() && d.name.startsWith('doc-kit-')).map((d) => d.name));
  const fake = (name, marker, hoursAgo) => {
    const d = path.join(tmp, name);
    fs.mkdirSync(d);
    if (marker) fs.writeFileSync(path.join(d, marker), '{}');
    const t = new Date(Date.now() - hoursAgo * 3600000);
    fs.utimesSync(d, t, t);
    return d;
  };
  const stale = fake('doc-kit-stale1', 'Local State', 2);
  const fresh = fake('doc-kit-fresh1', 'Local State', 0.1);
  const other = fake('doc-kit-other1', 'notes.txt', 2); // 빈 폴더는 지우므로 프로필 아닌 파일을 하나 둔다
  const before = profiles();
  const f = path.join(OUT, 'profile-clean.html');
  fs.writeFileSync(f, plain('', BODY));
  const r = spawnSync('node', [CLI, 'ensure', f], {encoding: 'utf-8', env});
  const left = [...profiles()].filter((n) => !before.has(n));
  ok('61 브라우저를 띄운 뒤 임시 프로필이 남지 않음', r.status === 0 && !r.stdout.includes('미실행') && left.length === 0, left.join(', ') + r.stdout + r.stderr);
  ok('61 한 시간 넘은 프로필 모양 폴더는 치움', !fs.existsSync(stale));
  ok('61 한 시간 안 된 프로필과 프로필 아닌 doc-kit-* 폴더는 둠', fs.existsSync(fresh) && fs.existsSync(other));
  fs.rmSync(tmp, {recursive: true, force: true});
} else console.log('SKIP 61 임시 프로필 정리: Chrome 없음');

// 62: 한국어 굵게(닫는 ** 뒤에 바로 한글)와, 차트 SVG 안의 <style>만 있을 때 기본 모양 유지
{
  const d = tmpDir('dk-kor-');
  const md = path.join(d, 'a.md');
  fs.writeFileSync(md, '# 제목\n\n영업이익률 **12.7%**로, **(482억)**은 늘었고 **A** 그리고 *기울임*. ***12.7%***로 **강조 *기울임* 12%**로 **a\\*b%**로 끝 **12%\\**로 `**코드**로`\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |\n\n<svg viewBox="0 0 10 10"><style>.lbl{fill:#555}</style><text class="lbl" x="1" y="5">1</text></svg>\n');
  const out = path.join(d, 'a.html');
  const r = run('build', md, '-o', out, '--no-browser');
  const html = fs.readFileSync(out, 'utf-8');
  const want = ['<strong>12.7%</strong>로', '<strong>(482억)</strong>은', '<strong>A</strong>', '<em>기울임</em>', '<strong><em>12.7%</em></strong>로', '<strong>강조 <em>기울임</em> 12%</strong>로', '<strong>a*b%</strong>로', '**12%**로', '<code>**코드**로</code>'];
  ok('62 닫는 ** 뒤에 한글이 붙어도 굵게(기울임·이스케이프·코드는 그대로)', r.status === 0 && want.every((w) => html.includes(w)), want.filter((w) => !html.includes(w)).join(' | ') + r.stderr);
  const plainMain = (f) => /<main id="dk-document" data-dk-plain="">/.test(fs.readFileSync(f, 'utf-8'));
  ok('62 SVG 안의 스타일만 있으면 기본 모양(data-dk-plain)', plainMain(out));
  ok('62 SVG 안의 스타일은 범위를 씌워 제자리에 둠', html.includes('<style>#dk-document .dk-page-inner .lbl{fill:#555}</style>'));
  ok('62 그 파일이 check를 통과', run('check', out, '--no-browser').status === 0);
  const body = path.join(d, 'body.html');
  run('extract', out, '-o', body);
  const r2 = run('apply', body, out, '--no-browser');
  ok('62 extract·apply 뒤에도 기본 모양 유지', r2.status === 0 && plainMain(out), r2.stdout + r2.stderr);
  // 마크다운 문서는 문서 스타일을 더해도 기본 모양을 지키고(1.2.2), 빼도 그대로다
  fs.writeFileSync(body, '<style>p{color:red}</style>' + fs.readFileSync(body, 'utf-8'));
  run('apply', body, out, '--no-browser');
  const styled = !plainMain(out);
  run('extract', out, '-o', body);
  fs.writeFileSync(body, fs.readFileSync(body, 'utf-8').replace(/<style>[^<]*color:red[^<]*<\/style>/, ''));
  run('apply', body, out, '--no-browser');
  ok('62 마크다운 문서는 문서 스타일을 더해도 기본 모양 유지, 빼도 유지', !styled && plainMain(out));
  const own = path.join(d, 'own.html');
  fs.writeFileSync(own, '<style>p{color:red}</style><p>x</p><svg><style>.a{fill:red}</style><text class="a">1</text></svg>');
  run('build', own, '-o', path.join(d, 'own2.html'), '--no-browser');
  ok('62 문서 자체 스타일이 있으면 기본 모양을 쓰지 않음', !plainMain(path.join(d, 'own2.html')));
  const fo = path.join(d, 'fo.html');
  fs.writeFileSync(fo, '<svg><foreignObject><div><style>body{background:red}</style>x</div></foreignObject></svg>');
  run('build', fo, '-o', path.join(d, 'fo2.html'), '--no-browser');
  ok('62 foreignObject 안의 스타일은 문서 스타일로 봄', !plainMain(path.join(d, 'fo2.html')));
  const leak = path.join(d, 'leak.html');
  fs.writeFileSync(leak, html.replace('#dk-document .dk-page-inner .lbl{fill:#555}', 'body{display:none}'));
  ok('62 SVG 안이라도 범위 밖으로 새는 스타일은 check가 막음', run('check', leak, '--no-browser').status === 1);
}

console.log(fails ? `\n실패 ${fails}건` : '\n모두 통과');
process.exit(fails ? 1 : 0);
void execFileSync;
