// 쪽 나누기 시험(1.7.1): <main> 안의 <section>을 쪽으로 뗄 때 머리말과 바깥 틀(여백·바탕)을 잃지 않는다
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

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

console.log(fails ? `\n실패 ${fails}건 / 통과 ${passes}건` : `\n모두 통과 (${passes}건)`);
process.exit(fails ? 1 : 0);
