// 1.9.1: 아래 단계 모델로 돌려 본 시험에서 나온 결함. 사용자가 브라우저에서 고친 글 지키기, 1쪽 어림, 그림 속 글자, 커서 지침
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {overflowReason, overflowsOf} from '../src/cli/hook.mjs';
import {layout} from '../src/report/pages.mjs';
import {parse} from '../src/report/parse.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'guard');
fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(OUT, {recursive: true});
const CLI = path.join(here, '../skill/html-doc-kit/scripts/doc-kit.mjs');
const ONE = fs.readFileSync(path.join(here, 'fixtures/report/one.md'), 'utf-8');
let fails = 0;
let passes = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fails++;
  else passes++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (!ok && extra !== '' ? '  → ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : ''));
};
const at = (n) => path.join(OUT, n);
const cli = (...args) => {
  const r = spawnSync('node', [CLI, ...args], {encoding: 'utf-8', env: {...process.env, DOC_KIT_NO_UPDATE: '1'}, cwd: OUT});
  return {code: r.status, text: (r.stdout || '') + (r.stderr || '')};
};
const fast = (...args) => cli(...args, '--no-browser');
const write = (n, s) => (fs.writeFileSync(at(n), s), n);
const read = (n) => fs.readFileSync(at(n), 'utf-8');
// 브라우저에서 글을 고쳐 저장한 것처럼 만든다
const typed = (n, from, to) => {
  const s = read(n);
  if (!s.includes(from)) throw new Error(`${n}에 "${from}"이 없습니다`);
  fs.writeFileSync(at(n), s.replaceAll(from, to));
};

// ── 1. 브라우저에서 고친 글 지키기 ──
{
  write('a.md', '# 안내\n\n처음 글입니다.\n');
  fast('build', 'a.md', '-o', 'a.html');
  const again = fast('build', write('a.md', '# 안내\n\n둘째 글입니다.\n'), '-o', 'a.html');
  check('고친 적 없는 파일은 원고로 다시 만든다', again.code === 0 && read('a.html').includes('둘째 글입니다'), again);

  typed('a.html', '둘째 글입니다.', '둘째 글입니다. 창구에서 고침.');
  const saved = read('a.html');
  const stop = fast('build', 'a.md', '-o', 'a.html');
  check('브라우저에서 고친 파일은 원고로 덮어쓰지 않는다', stop.code === 2 && read('a.html') === saved, stop);
  check('멈출 때 꺼내고 되돌리는 명령을 순서대로 알려 준다', /extract "a\.html"[\s\S]*apply "<꺼낸 본문>" "a\.html"/.test(stop.text) && /다른 파일 이름/.test(stop.text), stop.text);
  const old = fast('apply', 'a.md', 'a.html');
  check('옛 원고로 apply해도 덮어쓰지 않는다', old.code === 2 && read('a.html') === saved && /꺼낸 본문이 아니라/.test(old.text), old);
  const other = fast('build', 'a.md', '-o', 'a_새로.html');
  check('다른 이름으로는 만든다', other.code === 0 && fs.existsSync(at('a_새로.html')), other);

  fast('extract', 'a.html');
  const body = '.doc-kit/a.body.html';
  fs.writeFileSync(at(body), read(body).replace('둘째 글', '셋째 글'));
  const back = fast('apply', body, 'a.html');
  check('꺼낸 본문으로는 되돌리고, 고친 글이 남는다', back.code === 0 && /셋째 글입니다\. 창구에서 고침\./.test(read('a.html')), back);
  fs.writeFileSync(at(body), read(body).replace('셋째 글', '넷째 글'));
  const twice = fast('apply', body, 'a.html');
  check('같은 본문을 이어 고쳐 다시 되돌릴 수 있다', twice.code === 0 && /넷째 글입니다\. 창구에서 고침\./.test(read('a.html')), twice);
  const late = fast('build', 'a.md', '-o', 'a.html');
  check('키트가 되돌린 뒤에도 고친 글이 든 파일은 원고로 덮어쓰지 않는다', late.code === 2 && read('a.html').includes('창구에서 고침'), late);
  typed('a.html', '창구에서 고침.', '창구에서 두 번 고침.');
  const stale = fast('apply', body, 'a.html');
  check('꺼낸 뒤에 또 고쳤으면 다시 꺼내게 한다', stale.code === 2 && /꺼낸 뒤에 브라우저에서 고친/.test(stale.text) && read('a.html').includes('두 번 고침'), stale);

  // 고친 뒤에 키트가 파일을 다시 쓰면 해시는 "우리 것"이 된다. 그래도 고치기 전에 꺼낸 본문에는 그 글이 없다
  fast('ensure', 'a.html', '--edit', 'on');
  const again2 = fast('apply', body, 'a.html');
  check('고친 뒤 키트가 다시 쓴 파일에도 고치기 전에 꺼낸 본문은 되돌리지 않는다', again2.code === 2 && read('a.html').includes('두 번 고침'), again2);
  fast('extract', 'a.html');
  fast('ensure', 'a.html', '--edit', 'off');
  const kept = fast('apply', body, 'a.html');
  check('꺼낸 뒤에 키트만 다시 쓴 파일에는 되돌릴 수 있다', kept.code === 0 && read('a.html').includes('두 번 고침'), kept);
  // 같은 폴더를 다른 경로로 부른다
  let linked = true;
  try {
    fs.symlinkSync(OUT, at('../guard-link'), 'junction');
  } catch (e) {
    linked = e.code === 'EEXIST';
  }
  if (linked) {
    const far = (n) => path.join(OUT, '../guard-link', n);
    typed('a.html', '두 번 고침.', '두 번 고침. 링크로 부름.');
    fast('extract', far('a.html'));
    const mixed = fast('apply', far(body), 'a.html');
    check('같은 폴더를 다른 경로로 불러도 꺼낸 본문을 알아본다', mixed.code === 0 && read('a.html').includes('링크로 부름'), mixed);
    fs.rmSync(at('../guard-link'), {force: true});
  } else console.log('SKIP 링크 폴더를 만들 수 없어 다른 경로로 부르는 것을 보지 못함');

  fs.copyFileSync(at('a_새로.html'), at('a_사본.html'));
  const copy = fast('build', 'a.md', '-o', 'a_사본.html');
  check('키트가 만든 파일을 이름만 바꿔 복사한 것은 고친 파일로 보지 않는다', copy.code === 0, copy);
  fs.copyFileSync(at('a.html'), at('a_고친사본.html'));
  const copied = fast('build', 'a.md', '-o', 'a_고친사본.html');
  check('고친 파일을 복사한 것은 고친 파일로 본다', copied.code === 2 && read('a_고친사본.html').includes('두 번 고침'), copied);
  fast('extract', 'a.html');
  const both = fast('apply', body, 'a_고친사본.html');
  check('내용이 같은 파일에서 꺼낸 본문이면 사본에도 되돌릴 수 있다', both.code === 0 && read('a_고친사본.html').includes('두 번 고침'), both);

  fs.rmSync(at('a.html'));
  const gone = fast('build', 'a.md', '-o', 'a.html');
  fs.writeFileSync(at('a.md'), '# 안내\n\n다섯째 글입니다.\n');
  const free = fast('build', 'a.md', '-o', 'a.html');
  check('파일을 지우고 새로 만들면 다시 원고로 고칠 수 있다', gone.code === 0 && free.code === 0 && read('a.html').includes('다섯째 글'), free);
}
// 의사결정 보고서도 같다. 훅이 원고로 만드는 길(ensure)은 새 이름으로 낸다
{
  write('r.md', ONE);
  const made = fast('build', 'r.md', '-o', 'r.html');
  typed('r.html', '소득 공백이 생긴다', '소득 공백이 생긴다(고침)');
  const saved = read('r.html');
  const stop = fast('build', 'r.md', '-o', 'r.html');
  check('브라우저에서 고친 보고서를 원고로 덮어쓰지 않는다', made.code === 0 && stop.code === 2 && read('r.html') === saved, stop);
  const en = fast('ensure', 'r.md');
  check('ensure로 만들면 고친 보고서를 두고 새 이름으로 낸다', en.code === 0 && read('r.html') === saved && fs.existsSync(at('r_2.html')), en);
  fast('extract', 'r.html');
  const back = fast('apply', '.doc-kit/r.body.md', 'r.html');
  const en2 = fast('ensure', 'r.md');
  check('되돌린 뒤의 보고서도 ensure가 덮어쓰지 않는다', back.code === 0 && read('r.html').includes('(고침)') && en2.code === 0, [back, en2]);
}

// ── 2. 브라우저 없이 어림한 1쪽 높이 ──
{
  const over = (md) => layout(parse(md)).warnings.filter((w) => w.over);
  check('본보기 보고서는 어림으로도 한 쪽에 든다', !over(ONE).length, over(ONE));
  // 향후계획에 한 줄짜리 항목을 하나씩 더해 어림이 처음 넘치는 자리를 찾고, 브라우저로 잰 것과 견준다
  const grow = (n) => ONE.replace(/(## 향후계획[^\n]*\n)/, `$1${Array.from({length: n}, (_, i) => `\n- 덧붙인 항목 ${'가나다라마바사아자차카타파하'[i]}를 확인함\n  = 덧붙인 항목 ${'가나다라마바사아자차카타파하'[i]}를 확인한다.\n`).join('')}`);
  const first = Array.from({length: 14}, (_, i) => i + 1).find((n) => over(grow(n)).length);
  write('fit.md', grow(first - 1));
  const fit = cli('build', 'fit.md', '-o', 'fit.html');
  if (/브라우저 시험 미실행/.test(fit.text)) console.log('SKIP 브라우저가 없어 어림과 견주지 못함');
  else {
    check('어림이 든다고 한 보고서는 브라우저로 재도 한 쪽에 든다', fit.code === 0 && !/넘습니다|한 쪽을 넘었/.test(fit.text), [first, fit.text]);
    write('long.md', grow(first + 1));
    const long = cli('build', 'long.md', '-o', 'long.html');
    check('어림이 넉넉히 넘친다고 한 보고서는 브라우저로도 넘친다', /넘습니다/.test(long.text), [first, long.text]);
  }
  write('close.md', grow(first));
  fast('build', 'close.md', '-o', 'close.html');
  const px = Math.max(...over(grow(first)).map((w) => w.over));
  const near = fast('check', 'close.html');
  check('한 줄 안쪽으로 넘치는 어림은 넘쳤다고 하지 않고 확인하지 못했다고 알린다', px > 30 || (near.code === 0 && /거의 꽉 찼습니다/.test(near.text) && !/넘습니다/.test(near.text)), [px, near.text]);
  // 결정을 적은 보고서는 줄 간격을 줄여 가며 담는다. 모자란 높이는 줄인 뒤의 값이어야 한다(1px 모자란 것을 94px로 알려 관계없는 문장을 줄이게 했다)
  const decided = (n) => over(`${grow(n)}\n\n::: 결정\n- 1안\n- 2안\n결정: 2안\n날짜: 2026. 12. 29.\n정한 사람: 살림반장\n:::\n`);
  let k = 0;
  while (k < 40 && !decided(k).length) k++;
  check('결정을 적은 보고서의 모자란 높이는 줄 간격을 줄인 뒤의 값이다', k > first && k < 40 && Math.max(...decided(k).map((w) => w.over)) < 60, [k, decided(k)]);
  // 브라우저로 재도 같은 값을 알려야 한다(1.9.1 검토: 어림은 40px인데 줄이기 전 높이인 170px을 알렸다)
  write('tight.md', `${grow(k + 2)}\n\n::: 결정\n- 1안\n- 2안\n결정: 2안\n날짜: 2026. 12. 29.\n정한 사람: 살림반장\n:::\n`);
  const tight = cli('build', 'tight.md', '-o', 'tight.html');
  if (!/브라우저 시험 미실행/.test(tight.text)) {
    const told = Object.fromEntries([...tight.text.matchAll(/(화면|서면) 1쪽 내용이 쪽 높이를 (\d+)px/g)].map((m) => [m[1] === '화면' ? 'screen' : 'paper', +m[2]]));
    const guess = decided(k + 2);
    check('결정을 적은 보고서는 브라우저로 재도 줄 간격을 줄인 뒤 모자란 높이를 알린다', guess.length > 0 && guess.every((w) => Math.abs((told[w.view] || 0) - w.over) <= 6), [told, guess]);
  }
  write('far.md', grow(first + 3));
  fast('build', 'far.md', '-o', 'far.html');
  const far = fast('check', 'far.html');
  check('여러 줄 넘치는 것은 어림으로도 통과시키지 않는다', far.code === 1 && /넘습니다/.test(far.text), far.text);
}

// ── 3. 그림(SVG) 속 글자 ──
{
  const svg = (inner, box = '0 0 600 200') => `<svg viewBox="${box}" width="1200" height="400" font-size="24">${inner}</svg>`;
  const slide = (n, s) => cli('build', write(`${n}.md`, `---\ntype: slide\n---\n# 비용 비교\n\n${s}\n`), '-o', `${n}.html`);
  const cut = slide('cut', svg('<rect x="0" y="40" width="440" height="30" fill="#c33"/><text x="450" y="64">4,200만 원 (초과)</text>'));
  if (/브라우저 시험 미실행/.test(cut.text)) console.log('SKIP 브라우저가 없어 그림 속 글자를 보지 못함');
  else {
    check('그림 밖으로 잘린 글자를 알린다', /1쪽 그림의 글자가 그림 밖으로 잘립니다: "4,200만 원 \(초과\)"/.test(cut.text), cut.text);
    const hit = slide('hit', svg('<text x="40" y="64">예산 한도 3,600만 원</text><text x="150" y="70">필요 비용 4,200만 원</text>'));
    check('서로 겹친 글자를 알린다', /1쪽 그림의 글자끼리 겹칩니다: "예산 한도/.test(hit.text), hit.text);
    const fine = slide('fine', svg('<text x="10" y="40">1안 순회차</text><text x="10" y="70">2안 반납함</text><text x="300" y="40" text-anchor="middle">4,200만 원 (초과)</text><text x="590" y="70" text-anchor="end">3,200만 원</text><text x="300" y="110"><tspan x="300">첫째 줄</tspan><tspan x="300" dy="28">둘째 줄</tspan></text><text transform="translate(30 180) rotate(-60)">기울인 이름</text><text transform="translate(60 180) rotate(-60)">또 기울인 이름</text><defs><text x="900" y="20">숨은 글</text></defs>'));
    check('제자리에 있는 글자는 알리지 않는다', fine.code === 0 && !/그림의 글자/.test(fine.text), fine.text);
    const seen = cli('check', 'cut.html');
    check('check에서도 알리되 완성 판정은 그대로다', seen.code === 0 && /그림 밖으로 잘립니다/.test(seen.text), seen.text);
  }
  const w = '3쪽 그림의 글자가 그림 밖으로 잘립니다: "4,200만 원 (초과)"';
  const sent = overflowsOf([{file: 'x.html', result: {warnings: [w, '2쪽 내용이 쪽 높이를 40px 넘습니다']}}]);
  const say = overflowReason(sent);
  check('끝날 때 그림의 글자와 쪽 넘침을 함께 모델에게 돌려보낸다', sent.length === 1 && say.includes(w) && /viewBox/.test(say) && /2쪽 40px 넘침/.test(say), say);
  const only = overflowReason(overflowsOf([{file: 'x.html', result: {warnings: [w]}}]));
  check('그림의 글자만 있으면 쪽을 나누라고 하지 않는다', only.includes(w) && !/쪽을 나누세요/.test(only), only);
}

// ── 4. 커서 지침 ──
{
  const home = at('home');
  spawnSync('node', [CLI, 'install', '--home', home, '--agents', 'cursor'], {encoding: 'utf-8', env: {...process.env, DOC_KIT_NO_UPDATE: '1'}});
  const lines = fs.readFileSync(path.join(home, '.cursor/rules/html-doc-kit.mdc'), 'utf-8').split(/\r?\n/);
  const row = (re) => lines.findIndex((l) => re.test(l));
  check('커서 지침: 보고서도 build와 check를 직접 하라고 먼저 적는다', row(/원고만 쓰고 끝내지 않는다/) > 0 && row(/원고만 쓰고 끝내지 않는다/) < row(/거절됐을 때만/), lines);
  check('커서 지침: 원고만 두는 길은 거절됐을 때만의 아랫줄이다', /^ {2}- 의사결정 보고서: HTML을 쓰지 말고 원고/.test(lines[row(/HTML을 쓰지 말고 원고/)]) && row(/HTML을 쓰지 말고 원고/) > row(/거절됐을 때만/), lines);
}

console.log(`\n지키기 ${passes}개 통과, ${fails}개 실패`);
process.exit(fails ? 1 : 0);
