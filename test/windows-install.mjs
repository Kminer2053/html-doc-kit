// Windows 설치의 훅 명령과 임시 프로필 정리를 Mac에서도 시험한다. 실제 홈은 건드리지 않고 임시 홈을 쓴다
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SAFE_NODE, codexTrusted, doctor, install, nodeNote, nodeToken, parseRegPath, pathNode, persistentPath, probeNode, stableNode, uninstall} from '../src/cli/install.mjs';
import {chromeArgs, sweepProfiles} from '../src/cli/browser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-wintest-'));
let failed = 0;
const ok = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !extra ? '' : ` :: ${extra}`}`);
  if (!cond) failed++;
};
// 가짜 node.exe. 실제로 돌리지 않고 probe가 판을 알려 준다(Windows에서도 셸 스크립트를 못 돌려 실패하지 않게)
const versions = new Map();
const stub = (dir, name, major) => {
  fs.mkdirSync(dir, {recursive: true});
  const f = path.join(dir, name);
  fs.writeFileSync(f, 'stub');
  versions.set(f, major);
  return f;
};
const probe = (f) => versions.get(f) ?? NaN;
const good = path.join(root, 'good');
stub(good, 'node.exe', 24);
const old = path.join(root, 'old');
stub(old, 'node.exe', 20);
const shim = path.join(root, 'shim');
stub(shim, 'node.cmd', 24);
const empty = path.join(root, 'empty');
fs.mkdirSync(empty);
const win = (p) => ({PATH: p, PATHEXT: '.COM;.EXE;.BAT;.CMD'});
// 가짜 레지스트리. 시스템 Path와 사용자 Path를 돌려준다. null이면 못 읽은 것
const reg = (sys, user = '') => (key) => (key.startsWith('HKLM') ? sys : user);
// 영구 PATH와 지금 셸 PATH가 같은 Windows
const W = (p, extra = {}) => ({platform: 'win32', env: win(p), probe, readReg: reg(p), ...extra});
const quoted = `"${stableNode(process.execPath)}"`; // 이 맥처럼 Homebrew node면 opt 링크
const quotedHere = `"${stableNode(process.execPath)}"`;

try {
  // 1. 첫 낱말
  ok('Mac·Linux는 따옴표 경로', nodeToken({platform: 'darwin', env: win(good), probe}) === quotedHere && nodeToken({platform: 'linux', env: win(good), probe}) === quotedHere);
  {
    const cellar = '/opt/homebrew/Cellar/node/26.13.0_2/bin/node';
    const has = (want) => (f) => f === want;
    ok('Homebrew 버전 폴더의 node는 opt 링크로', stableNode(cellar, has('/opt/homebrew/opt/node/bin/node')) === '/opt/homebrew/opt/node/bin/node');
    ok('node@22 같은 formula도 opt 링크로', stableNode('/usr/local/Cellar/node@22/22.11.0/bin/node', has('/usr/local/opt/node@22/bin/node')) === '/usr/local/opt/node@22/bin/node');
    ok('opt 링크가 없으면 그대로', stableNode(cellar, () => false) === cellar);
    ok('Homebrew가 아니면 그대로', stableNode('/Users/a/.nvm/versions/node/v22.11.0/bin/node', () => true) === '/Users/a/.nvm/versions/node/v22.11.0/bin/node');
    ok('nodeToken도 opt 링크를 씀', nodeToken({platform: 'darwin', execPath: cellar, exists: has('/opt/homebrew/opt/node/bin/node')}) === '"/opt/homebrew/opt/node/bin/node"');
  }
  ok('Windows: PATH에 Node 24 node.exe가 있으면 맨 node', nodeToken(W(good)) === 'node');
  ok('Windows: Path 키 이름의 대소문자가 달라도 찾음', nodeToken({...W(good), env: {Path: good, PathExt: '.EXE'}}) === 'node');
  ok('Windows: PATH의 node가 22 미만이면 따옴표 경로', nodeToken(W(old)) === quoted);
  ok('Windows: PATH 앞쪽의 낡은 node가 셸이 고르는 것이면 따옴표 경로', nodeToken(W(`${old};${good}`)) === quoted);
  ok('Windows: 빈 디렉터리는 건너뛰고 다음 PATH를 봄', nodeToken(W(`${empty};${good}`)) === 'node');
  ok('Windows: node.cmd가 먼저면 따옴표 경로', nodeToken(W(`${shim};${good}`)) === quoted);
  ok('Windows: PATH에 node가 없으면 따옴표 경로', nodeToken(W(empty)) === quoted);
  // 지금 Node와 같은 파일이면 돌려 보지 않고 쓴다(판을 못 찍는 파일로 확인)
  const mute = path.join(root, 'mute');
  const muteExe = stub(mute, 'node.exe', NaN);
  ok('Windows: 지금 Node와 같은 파일이면 그대로 씀', pathNode({...W(mute), execPath: muteExe}) === muteExe && !pathNode(W(mute)));
  ok('실제 probe: 지금 Node의 주 판 번호', probeNode(process.execPath) === Number(process.versions.node.split('.')[0]));

  // 1-2. 영구 PATH. 시작 메뉴로 켠 앱은 셸에서만 붙인 PATH를 받지 못한다
  const fnmDir = path.join(root, 'fnm_multishells', '1234');
  stub(fnmDir, 'node.exe', 24);
  ok('Windows: 레지스트리를 못 읽으면 따옴표 경로', nodeToken({...W(good), readReg: reg(null)}) === quoted);
  ok('Windows: 셸에서만 붙인 node는 쓰지 않음', nodeToken({...W(`${fnmDir};${good}`), readReg: reg(empty)}) === quoted);
  ok('Windows: 영구 PATH에 node가 있으면 셸 PATH가 fnm이어도 맨 node', nodeToken({...W(`${fnmDir};${good}`), readReg: reg(empty, good)}) === 'node');
  ok('Windows: 영구 PATH의 node가 fnm 세션 폴더 안이면 따옴표 경로', nodeToken({...W(fnmDir), env: {...win(fnmDir), FNM_MULTISHELL_PATH: fnmDir}}) === quoted);
  ok('Windows: 영구 PATH는 시스템 값 다음 사용자 값', nodeToken({...W(good), readReg: reg(old, good)}) === quoted && nodeToken({...W(good), readReg: reg(empty, good)}) === 'node');
  ok('Windows: 셸 PATH의 node가 낡았으면 따옴표 경로', nodeToken({...W(old), readReg: reg(good)}) === quoted);
  ok('Windows: 영구 PATH의 %VAR%를 풂', persistentPath({env: {SystemRoot: 'C:\\Windows', localappdata: 'C:\\L'}, readReg: reg('%SystemRoot%\\system32;%NOPE%', '%LOCALAPPDATA%\\bin')}) === 'C:\\Windows\\system32;%NOPE%;C:\\L\\bin');
  ok('Windows: 영구 PATH에 %VAR%가 있어도 찾음', nodeToken({...W(good), env: {...win(good), DKROOT: root}, readReg: reg('%DKROOT%' + path.sep + 'good')}) === 'node');
  const regOut = '\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %USERPROFILE%\\bin;C:\\x\r\n\r\n';
  ok('reg 출력 읽기', parseRegPath(regOut) === '%USERPROFILE%\\bin;C:\\x' && parseRegPath('    Path    REG_SZ    C:\\a b\r\n') === 'C:\\a b' && parseRegPath('') === null);

  // 2. 설치·재설치·제거. 스킬 원본은 임시 홈에 복사해 둔다
  const home = path.join(root, 'home');
  fs.cpSync(path.join(here, '..', 'skill', 'html-doc-kit'), path.join(home, '.claude', 'skills', 'html-doc-kit'), {recursive: true});
  const bin = path.join(home, '.doc-kit', 'bin', 'doc-kit.mjs');
  const oldCmd = (a, e) => `"C:\\Program Files\\nodejs\\node.exe" "${bin}" hook ${a} ${e}`;
  // 예전 따옴표 꼴로 설치돼 있던 상태와 사용자 훅
  fs.mkdirSync(path.join(home, '.cursor'), {recursive: true});
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({hooks: {Stop: [{hooks: [{type: 'command', command: oldCmd('claude', 'stop')}, {type: 'command', command: 'say done'}]}]}}));
  fs.writeFileSync(path.join(home, '.cursor', 'hooks.json'), JSON.stringify({version: 1, hooks: {stop: [{command: oldCmd('cursor', 'stop')}]}}));
  install({home, ...W(good)});
  const claude = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf-8'));
  const cursor = JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'hooks.json'), 'utf-8'));
  const codex = JSON.parse(fs.readFileSync(path.join(home, '.codex', 'hooks.json'), 'utf-8'));
  const cmds = (cfg) => Object.values(cfg.hooks).flat().flatMap((h) => [h.command, ...(h.hooks || []).map((x) => x.command)]).filter(Boolean);
  const ours = (cfg) => cmds(cfg).filter((c) => c.includes('doc-kit.mjs'));
  const all = [...ours(claude), ...ours(cursor), ...ours(codex)];
  ok('Windows 설치: 모든 훅이 node "<bin>" hook 꼴', all.length === 12 && all.every((c) => c.startsWith(`node "${bin}" hook `)), all.join('\n'));
  ok('재설치: 예전 따옴표 꼴 훅은 바뀌고 사용자 훅은 남음', !cmds(claude).some((c) => c.startsWith('"C:')) && !cmds(cursor).some((c) => c.startsWith('"C:')) && cmds(claude).includes('say done') && claude.hooks.Stop.flatMap((h) => h.hooks).filter((x) => x.command.includes('hook claude stop')).length === 1);
  ok('Claude Code PostToolUse 대상에 PowerShell', claude.hooks.PostToolUse.at(-1).matcher === 'Write|Edit|MultiEdit|Bash|PowerShell');

  // Node 판: 낮아도 막지 않고 올릴 판을 알린다
  const seen = Object.fromEntries(['20.20.2', '22.22.2', '22.24.0', '23.11.1', '24.15.0', '24.24.0', '25.9.0', '26.15.1', '27.0.0'].map((v) => [v, nodeNote(v)]));
  ok('doctor: Node 22 미만은 문제', seen['20.20.2'][0] === false, seen['20.20.2'][1]);
  ok('doctor: 보안 수정이 빠진 Node는 주의와 올릴 버전', seen['22.22.2'][0] === null && seen['22.22.2'][1].includes(SAFE_NODE[22]) && seen['24.15.0'][0] === null && seen['24.15.0'][1].includes(SAFE_NODE[24]), JSON.stringify(seen));
  ok('doctor: 지원이 끝난 Node 계열은 주의', ['23.11.1', '25.9.0'].every((v) => seen[v][0] === null && seen[v][1].includes('지원이 끝난')), JSON.stringify(seen));
  ok('doctor: 보안판과 그 뒤의 Node는 정상', ['22.24.0', '24.24.0', '26.15.1', '27.0.0'].every((v) => seen[v][0] === true), JSON.stringify(seen));

  // 3. doctor: 맨 node 꼴을 Node 경로 없음으로 보지 않는다
  const dOk = doctor({home, ...W(good)});
  ok('doctor: 맨 node 꼴 훅은 PATH에서 찾히면 정상', !dOk.some((l) => l.includes('Node 경로 없음')), dOk.join('\n'));
  const dLost = doctor({home, ...W(empty)});
  ok('doctor: PATH에서 node가 사라지면 Node 경로 없음', dLost.some((l) => l.startsWith('문제') && l.includes('Node 경로 없음')), dLost.join('\n'));
  ok('doctor(Windows): 셸 두 개의 훅 명령 시험 줄', dLost.some((l) => l.includes('훅 명령 시험(cmd.exe)')) && dLost.some((l) => l.includes('훅 명령 시험(PowerShell)')), dLost.join('\n'));
  ok('doctor(Windows): 맨 node 꼴이면 PowerShell 주의 없음', !dLost.some((l) => l.startsWith('주의') && l.includes('PowerShell')));
  const dMac = doctor({home, platform: 'darwin', env: win(good)});
  ok('doctor(Mac): 셸 시험 줄 없음', !dMac.some((l) => l.includes('훅 명령 시험')));

  // 4. 따옴표 꼴로 되돌아간 설치는 주의를 띄운다
  install({home, ...W(empty)});
  const fallback = ours(JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf-8')));
  ok('Windows: PATH에 node가 없으면 따옴표 경로로 설치', fallback.length === 3 && fallback.every((c) => c.startsWith(`${quoted} "${bin}" hook `)));
  const dQuoted = doctor({home, ...W(empty)});
  ok('doctor(Windows): 따옴표 꼴이면 PowerShell 주의', dQuoted.some((l) => l.startsWith('주의') && l.includes('PowerShell')), dQuoted.join('\n'));
  ok('doctor: 따옴표 경로의 Node가 있으면 Node 경로 없음이 아님', !dQuoted.some((l) => l.includes('Node 경로 없음')), dQuoted.join('\n'));

  // 다른 프로그램이 스킬 폴더를 잠깐 또는 내내 잡고 있어도 설치가 멈추거나 임시 폴더를 남기지 않는다
  const shared = path.join(home, '.agents', 'skills', 'html-doc-kit');
  const spare = () => fs.readdirSync(path.dirname(shared)).filter((x) => x.includes('.tmp-'));
  const rename = fs.renameSync;
  const busy = (times) => {
    let n = 0;
    fs.renameSync = (a, b) => {
      if (b === shared && n++ < times) throw Object.assign(new Error('잠김'), {code: 'EPERM'});
      return rename(a, b);
    };
    try {
      install({home, ...W(good)});
      return n;
    } finally {
      fs.renameSync = rename;
    }
  };
  const whole = () => ['SKILL.md', 'scripts/doc-kit.mjs'].every((x) => fs.existsSync(path.join(shared, x)));
  const once = busy(3);
  ok('설치: 폴더가 잠깐 잠기면 기다렸다 다시 바꿈', once === 4 && whole() && !spare().length, `${once} ${spare()}`);
  busy(Infinity);
  ok('설치: 끝내 잠겨 있으면 제자리에 덮어써서 스킬을 비워 두지 않음', whole() && !spare().length, spare().join());
  const stale = (name, age) => {
    const d = `${shared}.tmp-${name}`;
    fs.mkdirSync(d, {recursive: true});
    fs.utimesSync(d, (Date.now() - age) / 1000, (Date.now() - age) / 1000);
  };
  stale('111', 2 * 3600000);
  stale('222', 1000);
  install({home, ...W(good)});
  ok('설치: 멈춘 설치가 남긴 임시 폴더는 치우고 방금 만든 것은 둠', spare().join() === 'html-doc-kit.tmp-222', spare().join());

  // 5. 제거는 두 꼴을 다 지운다
  const s = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf-8'));
  s.hooks.Stop.push({hooks: [{type: 'command', command: `node "${bin}" hook claude stop`}]});
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(s));
  uninstall({home});
  const left = ['.claude/settings.json', '.codex/hooks.json', '.cursor/hooks.json'].map((f) => path.join(home, f)).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf-8')).join('\n'); // 남길 것이 없는 설정 파일은 지운다
  ok('제거: 남은 임시 폴더도 지움', !fs.existsSync(path.dirname(shared)) || !spare().length);
  ok('제거: 두 꼴의 우리 훅이 모두 빠지고 사용자 훅은 남음', !/doc-kit\.mjs"?\s+hook\s/.test(left) && left.includes('say done'), left);

  // 6. 남은 임시 프로필 정리
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(tmp);
  const hourAgo = (Date.now() - 2 * 3600000) / 1000;
  const mk = (name, inner, stale = true) => {
    const d = path.join(tmp, name);
    fs.mkdirSync(d);
    if (inner === 'Default') fs.mkdirSync(path.join(d, 'Default'));
    else if (inner) fs.writeFileSync(path.join(d, inner), 'x');
    if (stale) fs.utimesSync(d, hourAgo, hourAgo);
    return d;
  };
  const a = mk('doc-kit-aaaaaa', 'Local State');
  const b = mk('doc-kit-bbbbbb', 'DevToolsActivePort');
  const c = mk('doc-kit-cccccc', 'Default');
  const fresh = mk('doc-kit-dddddd', 'Local State', false);
  const plain = mk('doc-kit-eeeeee', 'notes.txt');
  const other = mk('other-ffffff', 'Local State');
  const emptyOld = mk('doc-kit-gggggg', null);
  const emptyFresh = mk('doc-kit-hhhhhh', null, false);
  const emptyOdd = mk('doc-kit-rel-x', null);
  const notDir = path.join(tmp, 'doc-kit-roundtrip-1.html');
  fs.writeFileSync(notDir, 'x');
  fs.utimesSync(notDir, hourAgo, hourAgo);
  // 강제로 끝나면 남는 것: 파일은 지워지고 하위 폴더만 남은 프로필, 시험용 사본, 업데이트·음성 폴더
  const nest = (name, file) => {
    const d = path.join(tmp, name);
    fs.mkdirSync(path.join(d, 'Crashpad', 'reports'), {recursive: true});
    if (file) fs.writeFileSync(path.join(d, 'Crashpad', 'reports', 'mine.txt'), 'x');
    fs.utimesSync(d, hourAgo, hourAgo);
    return d;
  };
  const one = (name, stale = true) => {
    const f = path.join(tmp, name);
    fs.writeFileSync(f, 'x');
    if (stale) fs.utimesSync(f, hourAgo, hourAgo);
    return f;
  };
  const gone = [nest('doc-kit-iiiiii'), nest('doc-kit-cdp-jjjjjj'), one('doc-kit-try-4242-1798349415906.html'), one('doc-kit-roundtrip-7-1798349415906.html'), mk('dk-update-kkkkkk', 'pack.tgz'), mk('doc-kit-voice-llllll', 'a.wav')];
  const kept = [nest('doc-kit-mmmmmm', true), one('doc-kit-try-4243-1798349415906.html', false), one('doc-kit-try-메모.html'), one('doc-kit-try-4242-1798349415906.md'), mk('dk-update-nnnnnn', 'pack.tgz', false), mk('dk-update-내 자료', 'a.txt')];
  sweepProfiles({dir: tmp});
  const names = (l, want) => l.filter((f) => fs.existsSync(f) !== want).map((f) => path.basename(f));
  ok('정리: 강제로 끝나 남은 껍데기 프로필·시험용 사본·업데이트·음성 폴더도 지움', !names(gone, false).length, names(gone, false));
  ok('정리: 파일이 든 폴더, 한 시간이 안 된 것, 이름이 다른 것은 둠', !names(kept, true).length, names(kept, true));
  const flag = '--edge-skip-compat-layer-relaunch';
  const uses = (exe) => chromeArgs(exe, 'p').includes(flag);
  ok('Edge는 자기를 다시 띄우지 않게 띄우고, 다른 브라우저에는 그 옵션을 주지 않음', ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'].every(uses) && !['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/chromium', '/tmp/msedge/chrome'].some(uses));
  ok('검사용 브라우저는 계정과 동기화하지 않고 확장도 쓰지 않음', ['msedge.exe', '/usr/bin/chromium'].every((exe) => ['--disable-sync', '--disable-extensions'].every((f) => chromeArgs(exe, 'p').includes(f))));
  ok('정리: 한 시간 넘은 Chrome 프로필 모양 doc-kit-* 폴더만 지움', ![a, b, c].some((d) => fs.existsSync(d)) && [fresh, plain, other, notDir].every((d) => fs.existsSync(d)));
  sweepProfiles({dir: path.join(root, 'no-such-dir')});
  ok('정리: 임시 폴더가 없어도 오류 없음', true);
  ok('정리: 한 시간 넘은 빈 doc-kit-XXXXXX 폴더도 지우고, 새 것과 다른 이름은 둠', !fs.existsSync(emptyOld) && fs.existsSync(emptyFresh) && fs.existsSync(emptyOdd));
  // W5: Windows Codex의 승인 키는 작은따옴표 리터럴과 역슬래시 경로
  const winConf = "[hooks.state.'C:\\Users\\USER\\.codex\\hooks.json:post_tool_use:0:0']\r\ntrusted_hash = \"sha256:aa\"\r\n";
  ok('Codex 승인: Windows 키(작은따옴표·역슬래시, CRLF)를 알아봄', codexTrusted(winConf, 'post_tool_use') && !codexTrusted(winConf, 'stop'));
  const macConf = '[hooks.state."/Users/a/.codex/hooks.json:stop:0:0"]\ntrusted_hash = "sha256:bb"\n';
  ok('Codex 승인: macOS 키(큰따옴표·슬래시)도 그대로', codexTrusted(macConf, 'stop') && !codexTrusted(macConf, 'post_tool_use'));
  ok('Codex 승인: 큰따옴표 안 이중 역슬래시 키도 알아봄', codexTrusted('[hooks.state."C:\\\\Users\\\\U\\\\.codex\\\\hooks.json:stop:0:0"]\ntrusted_hash = "x"', 'stop'));
  ok('Codex 승인: 따옴표 짝이 안 맞으면 아님', !codexTrusted('[hooks.state."C:/u/.codex/hooks.json:stop:0:0\']\ntrusted_hash = "x"', 'stop'));
  const elsewhere = '[hooks.state."/w/repo/.codex/hooks.json:stop:0:0"]\ntrusted_hash = "x"\n[hooks.state."/Users/a/.codex/hooks.json:stop:0:0"]\ntrusted_hash = "y"\n';
  ok('Codex 승인: 다른 폴더의 훅이나 앞자리 사용자 훅의 승인을 우리 것으로 보지 않음', codexTrusted(elsewhere, 'stop', ['/Users/a/.codex/hooks.json'], '0:0') && !codexTrusted(elsewhere, 'stop', ['/Users/a/.codex/hooks.json'], '1:0') && !codexTrusted(elsewhere, 'stop', ['/Users/b/.codex/hooks.json'], '0:0'));
  // W6: 설치에 쓰는 묶음 파일에도 같은 판이 들어가야 한다(소스만 고치고 다시 묶지 않은 일이 있었다)
  const bundled = fs.readFileSync(path.join(here, '..', 'skill', 'html-doc-kit', 'scripts', 'doc-kit.mjs'), 'utf-8');
  ok('묶음 파일: Windows Codex 승인 키 정규식과 --no-daemon 안내가 들어 있음', bundled.includes(String.raw`hooks\.state\.(["'])`) && bundled.includes('--no-daemon'));
} catch (e) {
  ok('예외 없이 끝남', false, e.stack);
} finally {
  fs.rmSync(root, {recursive: true, force: true});
}
console.log(failed ? `FAIL ${failed}건` : 'PASS 전부');
process.exit(failed ? 1 : 0);
