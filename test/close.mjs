// 띄운 Chrome이 어떤 식으로 끝나도 남지 않는지 본다. 남으면 프로세스와 100MB 넘는 임시 프로필이 쌓인다
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const WIN = process.platform === 'win32'; // Windows에는 신호가 없어, 밖에서 멈추면 언제나 강제로 끝난다
const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = process.env.DOC_KIT_CLI || path.join(here, '..', 'skill', 'html-doc-kit', 'scripts', 'doc-kit.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dk-close-')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  → ${JSON.stringify(info)}`}`);
};
const child = path.join(root, 'child.mjs');
fs.writeFileSync(child, `import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import {open, sleep} from ${JSON.stringify(pathToFileURL(path.join(here, 'lib', 'cdp.mjs')).href)};
const b = await open(800, 600);
const how = process.argv[2];
fs.writeFileSync(path.join(os.tmpdir(), '열림'), ''); // 띄우다 오류가 난 것을 닫은 것으로 보지 않게 한다
if (how === 'throw') throw new Error('시험 중 오류');
if (how === 'exit') process.exit(1);
if (how === 'wait') await sleep(60000);
await b.close();
process.exit(0);
`);

// 임시 폴더를 따로 주고, 끝난 뒤 그 폴더를 쓰는 Chrome과 남은 프로필을 센다
async function run(args, signal) {
  const tmp = fs.mkdtempSync(path.join(root, 't-'));
  const profile = () => fs.readdirSync(tmp).find((d) => /^doc-kit-(cdp-)?[A-Za-z0-9]{6}$/.test(d));
  const list = WIN ? ['powershell', ['-NoProfile', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process | Where-Object {$_.CommandLine -like '*--user-data-dir=*'} | ForEach-Object {'' + $_.ProcessId + ' ' + $_.CommandLine}"]] : ['ps', ['-axo', 'pid=,command=']];
  const chromes = () => spawnSync(...list, {encoding: 'utf-8', maxBuffer: 1e8, windowsHide: true}).stdout.split('\n').filter((l) => l.includes(`--user-data-dir=${tmp}${path.sep}`)).map((l) => parseInt(l, 10));
  const p = spawn(process.execPath, args, {env: {...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp, DOC_KIT_NO_UPDATE: '1'}, stdio: 'ignore'});
  const done = new Promise((r) => p.once('exit', (code, sig) => r(code ?? sig)));
  let seen = false;
  for (let i = 0; i < 600 && p.exitCode === null && p.signalCode === null; i++) {
    const d = profile();
    if (d && fs.existsSync(path.join(tmp, d, 'DevToolsActivePort')) && (args[0] !== child || fs.existsSync(path.join(tmp, '열림')))) {
      seen = true;
      break;
    }
    await sleep(20);
  }
  if (signal && seen) p.kill(signal);
  const code = await done;
  if (args[0] === child) seen = fs.existsSync(path.join(tmp, '열림'));
  for (let i = 0; i < 20 && chromes().length; i++) await sleep(100);
  const left = chromes();
  const out = {seen, code, chrome: left.length, profile: profile() || null};
  // 실패했을 때 이 시험이 띄운 것을 남기지 않는다
  for (const pid of left) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {}
  }
  return out;
}
const clean = (r) => r.seen && !r.chrome && !r.profile;
const signals = (list) => (WIN ? list.filter((x) => !x.at(-1)?.startsWith?.('SIG')) : list);
try {
  for (const [name, how, signal] of signals([['정상으로 끝나면', 'ok'], ['오류로 끝나도', 'throw'], ['닫지 않고 끝내도', 'exit'], ['밖에서 멈춰도(TERM)', 'wait', 'SIGTERM'], ['Ctrl+C로 멈춰도', 'wait', 'SIGINT']])) {
    const r = await run([child, how], signal);
    check(`시험 도구: ${name} Chrome과 임시 프로필이 남지 않는다`, clean(r) && (how === 'ok') === (r.code === 0), r);
  }
  for (const [name, signal] of signals([['끝까지 돌면'], ['도중에 멈춰도(TERM)', 'SIGTERM'], ['Ctrl+C로 멈춰도', 'SIGINT'], ['창을 닫아도(HUP)', 'SIGHUP']])) {
    const body = path.join(root, `body-${signal || 'ok'}.html`); // 만들고 나면 본문을 .doc-kit으로 옮긴다
    fs.writeFileSync(body, '<h1>시험 문서</h1><p>본문</p>');
    const r = await run([CLI, 'build', body, '-o', path.join(root, `out-${signal || 'ok'}.html`)], signal);
    check(`doc-kit build: ${name} Chrome과 임시 프로필이 남지 않는다`, clean(r), r);
    if (signal) check(`doc-kit build: ${signal}로 멈추면 실패로 끝난다`, r.code !== 0, r);
  }
  // 강제로 끝나면 치울 틈이 없다. 프로필은 한 시간 뒤 다음 실행이 치우지만, Chrome은 바로 끝나야 메모리를 붙들지 않는다
  const hard = await run([child, 'wait'], 'SIGKILL');
  check('시험 도구: 강제로 끝내도 Chrome이 남지 않는다', hard.seen && !hard.chrome && hard.code !== 0, hard);
  const last = path.join(root, 'body-kill.html');
  fs.writeFileSync(last, '<h1>시험 문서</h1><p>본문</p>');
  const cut = await run([CLI, 'build', last, '-o', path.join(root, 'out-kill.html')], 'SIGKILL');
  check('doc-kit build: 강제로 끝내도 Chrome이 남지 않는다', cut.seen && !cut.chrome && cut.code !== 0, cut);
} finally {
  fs.rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
}
console.log(`Chrome 닫기 ${fails ? `${fails}개 실패` : '모두 통과'}`);
process.exit(fails ? 1 : 0);
