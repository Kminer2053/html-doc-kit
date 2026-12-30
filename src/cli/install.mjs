// 에이전트에 스킬·지침·훅을 넣고 뺀다. 사용자의 기존 설정은 보존한다
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {findChrome} from './browser.mjs';
import {newerThan} from './check.mjs';
import {VERSION} from './core.mjs';
import {STYLE_NAME, ttfOf} from './font.mjs';
import {HOUSE, voiceHome, voiceState} from './speak.mjs';

const START = '<!-- html-doc-kit:start -->';
const END = '<!-- html-doc-kit:end -->';
const ALL_AGENTS = ['claude', 'codex', 'cursor', 'antigravity'];
const AGENT_NAMES = {claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', antigravity: 'Antigravity'};
// 우리가 넣은 훅 명령의 모양. 같은 실행 파일을 쓰는 사용자 명령(check 등)은 건드리지 않는다
const OUR_COMMAND = /doc-kit\.mjs"?\s+hook\s/;
const isOurCommand = (c) => typeof c === 'string' && OUR_COMMAND.test(c);
// 그룹이 아니라 항목 단위로 뺀다. 같은 그룹의 사용자 훅은 남는다
function stripOurs(list) {
  if (!Array.isArray(list)) return [];
  return list.flatMap((h) => {
    if (isOurCommand(h?.command)) return [];
    if (!Array.isArray(h?.hooks)) return [h];
    const hooks = h.hooks.filter((x) => !isOurCommand(x?.command));
    return hooks.length === h.hooks.length ? [h] : hooks.length ? [{...h, hooks}] : [];
  });
}
// 우리 훅만 든 자리가 있으면 그 자리에 바꿔 넣는다. Codex는 훅 승인을 자리 번호로 기억해서, 뒤로 옮기면 함께 있던 사용자 훅의 승인까지 풀린다
function putOurs(list, entry) {
  const each = (Array.isArray(list) ? list : []).map((h) => stripOurs([h]));
  const at = each.findIndex((left) => !left.length);
  return at < 0 ? [...each.flat(), entry] : each.flatMap((left, i) => (i === at ? [entry] : left));
}
const hasOurs = (list) => Array.isArray(list) && list.some((h) => isOurCommand(h?.command) || (Array.isArray(h?.hooks) && h.hooks.some((x) => isOurCommand(x?.command))));
const samePath = (a, b) => {
  const real = (f) => {
    try {
      return fs.realpathSync(f);
    } catch {
      return path.resolve(f);
    }
  };
  return real(a) === real(b);
};
// Windows PowerShell은 따옴표로 시작하는 줄을 식으로 읽어 훅이 깨진다. 그래서 Windows에서는 PATH의 node를 맨 이름으로 부른다
const envGet = (env, k) => env[Object.keys(env).find((x) => x.toUpperCase() === k)];
// node 파일의 주 판 번호. 못 돌리면 NaN
export function probeNode(file) {
  const r = spawnSync(file, ['--version'], {encoding: 'utf-8', timeout: 10000, windowsHide: true});
  return r.status === 0 ? Number(/^v(\d+)\./.exec(String(r.stdout).trim())?.[1]) : NaN;
}
// 주어진 PATH에서 셸이 고를 node를 찾는다. .exe이고 Node 22 이상일 때만 쓴다
function findNode(pathStr, {platform, env, execPath, probe}) {
  const sep = platform === 'win32' ? ';' : ':';
  const exts = platform === 'win32' ? (envGet(env, 'PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  for (const dir of (pathStr || '').split(sep).filter(Boolean)) {
    const hit = exts.map((x) => path.join(dir.replace(/^"|"$/g, ''), 'node' + x.toLowerCase())).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    if (!hit) continue;
    if (platform === 'win32' && !hit.endsWith('.exe')) return null;
    if (samePath(hit, execPath)) return hit;
    return probe(hit) >= 22 ? hit : null;
  }
  return null;
}
// reg query 출력에서 Path 값을 꺼낸다
export function parseRegPath(out) {
  return /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im.exec(String(out || ''))?.[1].trim() ?? null;
}
// reg.exe는 콘솔 코드 페이지(한국어 Windows는 CP949)로 출력해 한글 경로가 깨진다. 먼저 PowerShell에서 UTF-8로 받고, 안 되면 reg로 읽는다
const readRegPath = (key) => {
  const target = key.startsWith('HKLM') ? 'Machine' : 'User';
  const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $v=[Environment]::GetEnvironmentVariable('Path','${target}'); if ($null -eq $v) { exit 3 }; [Console]::Out.Write($v)`;
  const ps = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {encoding: 'utf-8', timeout: 15000, windowsHide: true});
  if (ps.status === 0) return ps.stdout.trim();
  const r = spawnSync('reg', ['query', key, '/v', 'Path'], {encoding: 'utf-8', timeout: 10000, windowsHide: true});
  return r.status === 0 ? parseRegPath(r.stdout) : null;
};
// 시작 메뉴로 켠 앱이 받는 PATH. 시스템 값 뒤에 사용자 값을 붙이고 %VAR%를 푼다. 시스템 값을 못 읽으면 null
export function persistentPath({env = process.env, readReg = readRegPath} = {}) {
  const sys = readReg('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment');
  if (sys == null) return null;
  const user = readReg('HKCU\\Environment') || '';
  const expand = (s) => s.replace(/%([^%;]+)%/g, (m, k) => envGet(env, k.toUpperCase()) ?? m);
  return [sys, user].filter(Boolean).map(expand).join(';');
}
// Windows에서는 시작 메뉴로 켠 앱이 받는 영구 PATH에서 찾은 node만 쓴다. fnm 세션 폴더 안의 것은 버린다
// 지금 셸 PATH가 고르는 node도 쓸 만해야 한다(셸에서 켠 에이전트용)
export function pathNode({platform = process.platform, env = process.env, execPath = process.execPath, probe = probeNode, readReg} = {}) {
  const o = {platform, env, execPath, probe};
  if (platform !== 'win32') return findNode(envGet(env, 'PATH'), o);
  const persist = persistentPath({env, readReg});
  const hit = persist == null ? null : findNode(persist, o);
  if (!hit) return null;
  const fnm = envGet(env, 'FNM_MULTISHELL_PATH');
  const rel = fnm ? path.relative(fnm, hit) : '..';
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) return null;
  return findNode(envGet(env, 'PATH'), o) ? hit : null;
}
// Homebrew의 버전 폴더(.../Cellar/node/26.13.0_2/bin/node)는 brew upgrade 때 지워져 훅이 끊긴다.
// 판이 바뀌어도 그 formula를 가리키는 opt 링크(.../opt/node/bin/node)가 있으면 그것을 쓴다. 매번 같은 글자가 나와 Codex 승인도 유지된다
const CELLAR_NODE = /^(.*)[\\/]Cellar[\\/]([^\\/]+)[\\/][^\\/]+[\\/]bin[\\/]node$/;
export const isCellarNode = (p) => CELLAR_NODE.test(p);
export function stableNode(execPath, exists = fs.existsSync) {
  const m = CELLAR_NODE.exec(execPath);
  // 받은 경로의 구분자를 그대로 쓴다(Windows에서 맥 경로를 다루는 시험이 역슬래시로 바뀌지 않게)
  const sep = execPath.includes('\\') ? '\\' : '/';
  const opt = m && [m[1], 'opt', m[2], 'bin', 'node'].join(sep);
  return opt && exists(opt) ? opt : execPath;
}
// 훅 명령의 첫 낱말. Windows에서 쓸 만한 node가 PATH에 없을 때만 따옴표 경로로 둔다. 다른 OS는 따옴표 경로다
export function nodeToken({platform = process.platform, env = process.env, execPath = process.execPath, probe, readReg, exists} = {}) {
  if (platform === 'win32' && pathNode({platform, env, execPath, probe, readReg})) return 'node';
  return `"${stableNode(execPath, exists)}"`;
}
const isSkill = (d) => fs.existsSync(path.join(d, 'SKILL.md')) && fs.existsSync(path.join(d, 'scripts', 'doc-kit.mjs'));
const readJson = (f, fallback) => {
  try {
    const v = JSON.parse(fs.readFileSync(f, 'utf-8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('설정 묶음({ … })이 아닙니다');
    return v;
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw new Error(`${f}을 읽지 못해 그대로 두었습니다(${e.message})`);
  }
};
// 사용자의 파일이 쓰던 줄바꿈. Windows에서 만든 설정과 지침(CRLF)을 LF로 바꿔 쓰면 내용이 같아도 모든 줄이 바뀐 것으로 보인다
const eolOf = (s) => (/\r?\n/.exec(s)?.[0] === '\r\n' ? '\r\n' : '\n');
// 처음 고칠 때 .doc-kit-bak을, 그 뒤로 내용이 바뀔 때마다 시각을 붙인 백업을 남긴다
const writeJson = (f, v) => {
  fs.mkdirSync(path.dirname(f), {recursive: true});
  let text = JSON.stringify(v, null, 2) + '\n';
  if (fs.existsSync(f)) {
    const was = fs.readFileSync(f, 'utf-8');
    text = text.replace(/\n/g, eolOf(was));
    if (was === text) return;
    fs.copyFileSync(f, fs.existsSync(f + '.doc-kit-bak') ? `${f}.doc-kit-bak.${Date.now()}` : f + '.doc-kit-bak');
  }
  fs.writeFileSync(f, text);
};
function rules(cli) {
  return `HTML 문서(보고서, 장표, 회의록, 소개 자료 등 사람이 읽는 HTML 파일)를 만들거나 고칠 때는 html-doc-kit 스킬을 쓴다. Artifact나 다른 게시 기능이 아니라 작업 폴더의 파일로 만든다.
- 문서가 분명하면 묻지 않고 쓴다. 문서인지 애매하면("이거 HTML로 만들어줘"처럼 무엇을 만들지 말하지 않은 요청) 짐작해서 만들지 말고 뷰어·편집기를 넣을지 먼저 한 번 묻는다. 게임·계산기 같은 단독 실행 프로그램과 웹앱·웹사이트의 HTML에는 쓰지 않는다. 끝날 때 훅이 넣을지 물어보라고 하면 사용자에게 묻고, 원하면 알려 준 명령을 실행한다.
- 결재·승인을 받을 보고서나 안을 고르는 검토 보고서를 써 달라고 하면 HTML이라고 하지 않아도 이 스킬의 의사결정 보고서로 만든다(한글 파일도 거기서 나온다). 한글·워드·PPT 같은 다른 형식이나 다른 도구를 정해 말했으면 그대로 따른다.
- 만들기: 본문만 마크다운이나 HTML 조각으로 쓰고 \`node "${cli}" build 본문파일 -o 결과.html\`을 실행한다. 뷰어와 편집기 코드를 직접 쓰지 않는다.
- 이미 있는 HTML: \`node "${cli}" ensure 파일.html\`
- 키트로 만든 파일 고치기(앞에서 만든 보고서의 날짜 하나를 바꾸는 일도): 파일을 통째로 읽거나 검색해서 직접 바꾸지 않는다. 같은 글이 여러 곳에 있어 어긋난다. \`node "${cli}" extract 파일.html\`로 본문을 꺼내 고친 뒤 \`node "${cli}" apply 본문파일 파일.html\`을 실행한다.
- 끝나면 \`node "${cli}" check 결과.html\`로 확인한다.`;
}
function upsertBlock(file, text) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  let s = fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : '';
  const eol = eolOf(s);
  const block = `${START}\n${text}\n${END}\n`.replace(/\n/g, eol);
  if (s.includes(START)) s = s.replace(new RegExp(`${START}[\\s\\S]*?${END}(?:\\r?\\n)?`), () => block);
  else s = s + (s && !s.endsWith('\n') ? eol : '') + (s ? eol : '') + block;
  fs.writeFileSync(file, s);
}
function dropBlock(file) {
  if (!fs.existsSync(file)) return;
  const s = fs.readFileSync(file, 'utf-8');
  if (!s.includes(START)) return;
  const rest = s.replace(new RegExp(`(?:\\r?\\n)?${START}[\\s\\S]*?${END}(?:\\r?\\n)?`), '');
  if (rest.trim() || isLink(file)) fs.writeFileSync(file, rest);
  else fs.rmSync(file, {force: true}); // 우리 지침만 있던 파일
}
// 설정 파일을 다른 곳(dotfiles 등)에 두고 링크로 연결해 쓰는 사람도 있다. 링크는 지우지 않는다
const isLink = (f) => fs.lstatSync(f).isSymbolicLink();
// 설정에서 우리 훅을 뺀다. 우리가 만든 빈 묶음(hooks)도 남기지 않는다
function withoutOurs(c, a) {
  if (a === 'antigravity') {
    delete c[GRAVITY_KEY];
    return c;
  }
  for (const e of Object.keys(c.hooks || {})) {
    if (!Array.isArray(c.hooks[e])) continue;
    c.hooks[e] = stripOurs(c.hooks[e]);
    if (!c.hooks[e].length) delete c.hooks[e];
  }
  if (c.hooks && !Object.keys(c.hooks).length) delete c.hooks;
  return c;
}
// 제거한 뒤 남길 것이 없는 설정 파일과, 지금 설정과 내용이 같은 백업을 지운다. 사용자가 쓴 내용이 하나라도 다르면 남긴다
function dropHooks(f, a) {
  const c = withoutOurs(readJson(f, {}), a);
  const bare = (o) => Object.keys(o).every((k) => k === 'version');
  if (bare(c) && !isLink(f)) fs.rmSync(f, {force: true});
  else writeJson(f, a === 'cursor' && !c.hooks ? {...c, hooks: {}} : c);
  const dir = path.dirname(f);
  for (const n of fs.readdirSync(dir).filter((x) => x.startsWith(`${path.basename(f)}.doc-kit-bak`))) {
    try {
      const was = withoutOurs(JSON.parse(fs.readFileSync(path.join(dir, n), 'utf-8')), a);
      if (isDeepStrictEqual(was, c) || (bare(was) && bare(c))) fs.rmSync(path.join(dir, n), {force: true});
    } catch {}
  }
}
const nestedHook = (cmd, matcher) => ({...(matcher ? {matcher} : {}), hooks: [{type: 'command', command: cmd, timeout: 120}]});
function mergeNested(cfg, event, entry) {
  cfg.hooks = cfg.hooks || {};
  cfg.hooks[event] = putOurs(cfg.hooks[event], entry);
}
const CURSOR_NOTE = 'description: HTML 문서를 만들 때 html-doc-kit을 쓴다';
// 사용자가 같은 이름의 규칙 파일을 먼저 만들어 두었으면 덮거나 지우지 않고 옆에 다른 이름으로 둔다
function cursorRule(home) {
  const f = path.join(home, '.cursor', 'rules', 'html-doc-kit.mdc');
  return !fs.existsSync(f) || fs.readFileSync(f, 'utf-8').includes(CURSOR_NOTE) ? f : path.join(home, '.cursor', 'rules', 'html-doc-kit-rules.mdc');
}
function paths(home) {
  return {
    bin: path.join(home, '.doc-kit', 'bin', 'doc-kit.mjs'),
    claudeSkill: path.join(home, '.claude', 'skills', 'html-doc-kit'),
    agentsSkill: path.join(home, '.agents', 'skills', 'html-doc-kit'),
    claudeSettings: path.join(home, '.claude', 'settings.json'),
    codexHooks: path.join(home, '.codex', 'hooks.json'),
    cursorHooks: path.join(home, '.cursor', 'hooks.json'),
    claudeMd: path.join(home, '.claude', 'CLAUDE.md'),
    codexMd: path.join(home, '.codex', 'AGENTS.md'),
    cursorRule: cursorRule(home),
    codexConfig: path.join(home, '.codex', 'config.toml'),
    // Antigravity는 앱, CLI(agy), IDE가 모두 이 폴더를 읽는다. ~/.agents/skills는 IDE가 읽지 않는다
    gravitySkill: path.join(home, '.gemini', 'config', 'skills', 'html-doc-kit'),
    gravityHooks: path.join(home, '.gemini', 'config', 'hooks.json'),
    gravityMd: path.join(home, '.gemini', 'config', 'AGENTS.md'),
  };
}
const HOOK_EVENTS = {
  claude: ['UserPromptSubmit', 'PostToolUse', 'Stop'],
  codex: ['UserPromptSubmit', 'PostToolUse', 'Stop'],
  cursor: ['beforeSubmitPrompt', 'afterFileEdit', 'afterShellExecution', 'stop', 'sessionStart', 'sessionEnd'],
  antigravity: ['PreInvocation', 'PostToolUse', 'Stop'],
};
// Antigravity의 hooks.json은 맨 위 이름마다 훅 묶음이 하나다. 우리 묶음만 바꾸고 다른 묶음은 건드리지 않는다.
// 쓰기 도구 이름은 write_file·edit_file이고, 앞 판의 이름(write_to_file 등)도 함께 받는다
const GRAVITY_KEY = 'html-doc-kit';
const GRAVITY_TOOLS = 'write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content|sed_file|run_command';
const gravityHooks = (cmd) => {
  const one = (e) => ({type: 'command', command: cmd('antigravity', e), timeout: 120});
  return {PreInvocation: [one('prompt')], PostToolUse: [{matcher: GRAVITY_TOOLS, hooks: [one('post')]}], Stop: [one('stop')]};
};
// 이 PC에 Antigravity를 쓴 흔적이 있는지. 없는 PC에 설정 폴더를 만들지 않으려고 본다(--agents antigravity로 고르면 묻지 않고 넣는다)
const hasGravity = (home) => ['config', 'antigravity', 'antigravity-cli', 'antigravity-ide'].some((d) => fs.existsSync(path.join(home, '.gemini', d)));
// Cursor 이벤트와 doc-kit 훅 처리 이름. Cursor CLI의 -p(print) 실행에서는 beforeSubmitPrompt·stop이 오지 않고
// sessionStart·afterFileEdit·afterShellExecution·sessionEnd는 온다. 그래서 세션 시작·끝에도 같은 처리를 건다
const CURSOR_HOOKS = [['beforeSubmitPrompt', 'prompt'], ['afterFileEdit', 'post'], ['afterShellExecution', 'post'], ['stop', 'stop'], ['sessionStart', 'start'], ['sessionEnd', 'end']];
// Cursor 지침에만 덧붙인다. Cursor CLI는 승인 목록 밖의 셸 명령을 거절해 build를 못 하는 일이 있다.
// 1.9.1: 한 줄에 이어 쓰면 작은 모델이 "보고서는 원고만 두면 훅이 만든다"를 늘 지킬 규칙으로 읽는다. 평소에 할 일을 먼저, 거절됐을 때 할 일을 따로 적는다
const CURSOR_EXTRA = `- HTML 코드를 대화창에 출력하지 말고 작업 폴더의 파일로 쓴다.
- 의사결정 보고서도 원고(.md)를 쓴 뒤 \`build\`와 \`check\`를 직접 실행하고, 고칠 곳이 나오면 고쳐서 "완성"이 될 때까지 다시 한다. 원고만 쓰고 끝내지 않는다. 훅에 맡기면 틀린 숫자나 쪽 넘침을 고치지 못한 채 끝난다.
- 셸 명령이 거절됐을 때만: \`build\`를 실제로 실행했는데 거절돼 만들지 못했으면 묻지 말고 아래처럼 한다. 실행해 보지 않았으면 해당하지 않는다.
  - 보통 문서: 완성 HTML 파일을 직접 쓴다. 작업이 끝날 때 훅이 뷰어·편집기를 넣는다.
  - 의사결정 보고서: HTML을 쓰지 말고 원고(.md)를 작업 폴더에 둔다. 받은 원고가 이미 있으면 줄이거나 옮겨 쓰지 말고 그 파일 맨 끝에 빈 줄 하나만 더해 저장한다. 끝날 때 훅이 같은 이름의 .html로 만든다고 사용자에게 알린다.`;
const hookFile = (p, a) => ({claude: p.claudeSettings, codex: p.codexHooks, cursor: p.cursorHooks, antigravity: p.gravityHooks})[a];
const instructionFile = (p, a) => ({claude: p.claudeMd, codex: p.codexMd, cursor: p.cursorRule, antigravity: p.gravityMd})[a];
const skillDir = (p, a) => ({claude: p.claudeSkill, antigravity: p.gravitySkill})[a] || p.agentsSkill;
// 1.8.0: 문서에는 쓴 글자만 담으므로, 브라우저에서 새로 친 글자가 같은 모양으로 보이도록 PC에 같은 글꼴(DocKit Sans KR)을 넣는다.
// 사용자 글꼴 폴더라 관리자 권한이 필요 없다. Windows는 사용자 글꼴 목록(HKCU)에도 올린다(실제 홈일 때만)
const FONT_FILES = [400, 700].map((w) => ({w, file: `DocKitSansKR-${STYLE_NAME[w]}.ttf`, reg: `DocKit Sans KR ${STYLE_NAME[w]} (TrueType)`}));
export function fontDir({home = os.homedir(), platform = process.platform, env = process.env} = {}) {
  if (platform === 'darwin') return path.join(home, 'Library', 'Fonts');
  if (platform === 'win32') return path.join(samePath(home, os.homedir()) && env.LOCALAPPDATA ? env.LOCALAPPDATA : path.join(home, 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts');
  return path.join(home, '.local', 'share', 'fonts');
}
const regKey = 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts';
export function installFonts({home = os.homedir(), platform = process.platform, env = process.env} = {}) {
  const dir = fontDir({home, platform, env});
  fs.mkdirSync(dir, {recursive: true});
  for (const f of FONT_FILES) {
    const to = path.join(dir, f.file);
    const data = ttfOf(f.w);
    if (!fs.existsSync(to) || !fs.readFileSync(to).equals(data)) fs.writeFileSync(to, data);
    if (platform === 'win32' && samePath(home, os.homedir())) spawnSync('reg', ['add', regKey, '/v', f.reg, '/t', 'REG_SZ', '/d', to, '/f'], {stdio: 'ignore', windowsHide: true});
  }
  return dir;
}
export function uninstallFonts({home = os.homedir(), platform = process.platform, env = process.env} = {}) {
  const dir = fontDir({home, platform, env});
  for (const f of FONT_FILES) {
    fs.rmSync(path.join(dir, f.file), {force: true});
    if (platform === 'win32' && samePath(home, os.homedir())) spawnSync('reg', ['delete', regKey, '/v', f.reg, '/f'], {stdio: 'ignore', windowsHide: true});
  }
}
export const fontsInstalled = (o = {}) => FONT_FILES.every((f) => fs.existsSync(path.join(fontDir(o), f.file)));

// 설정 파일을 못 읽어도 점검과 제거는 계속한다. 이 에이전트에 우리 훅이 있는지만 본다
function hooksOf(p, a) {
  try {
    const c = readJson(hookFile(p, a), {});
    return (a === 'antigravity' ? c[GRAVITY_KEY] : c.hooks) || {};
  } catch {
    return {};
  }
}
const isInstalled = (p, a) => Object.values(hooksOf(p, a)).some(hasOurs);
// 읽을 수 없는 설정 파일이면 까닭을, 아니면 빈 글을 준다
function unreadable(p, a) {
  try {
    readJson(hookFile(p, a), {});
    return '';
  } catch (e) {
    return e.message;
  }
}
// 읽을 수 없는 설정에 우리 훅이 글자로 남아 있는가. 사용자가 그 파일을 고치면 훅이 다시 돌므로 실행 파일을 남겨야 한다
const leftover = (p, a) => !!unreadable(p, a) && fs.readFileSync(hookFile(p, a), 'utf-8').includes('doc-kit.mjs');
function checkAgents(agents) {
  const bad = agents.filter((a) => !ALL_AGENTS.includes(a));
  if (bad.length) throw new Error(`알 수 없는 에이전트입니다: ${bad.join(', ')} (${ALL_AGENTS.join(', ')} 중에서 고르세요)`);
}

// 설치할 스킬 원본을 찾는다. 설치된 실행 파일(~/.doc-kit/bin)에서 돌려도 찾을 수 있어야 한다
function findSource(p) {
  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const src = [here, p.claudeSkill, p.agentsSkill, p.gravitySkill].find(isSkill);
  if (!src) throw new Error('스킬 원본을 찾지 못해 아무것도 바꾸지 않았습니다. skill/html-doc-kit/scripts/doc-kit.mjs로 설치하세요');
  return src;
}
// 1.10.0: 목소리 엔진(5.6MB)은 에이전트마다 두지 않고 ~/.doc-kit/voice 한곳에 둔다
const VOICE = path.join('assets', 'voice');
function installVoice(src, home) {
  const to = voiceHome(home);
  const from = path.join(src, VOICE);
  const have = voiceState(fs.existsSync(to) ? to : null);
  if (!fs.existsSync(from)) {
    if (have.ok) return;
    throw new Error(have.why);
  }
  const want = voiceState(from);
  if (!want.ok) throw new Error(want.why);
  if (!have.ok || fs.readFileSync(path.join(from, 'manifest.json'), 'utf-8') !== fs.readFileSync(path.join(to, 'manifest.json'), 'utf-8')) copySkill(from, to);
}
// 임시 폴더에 다 복사한 뒤 바꿔 넣는다. 복사가 실패해도 있던 스킬은 남는다. 설치된 위치에서 돌리면 그대로 둔다
function copySkill(src, to) {
  if (samePath(src, to)) return;
  fs.mkdirSync(path.dirname(to), {recursive: true});
  const tmp = `${to}.tmp-${process.pid}`;
  dropTmp(to);
  try {
    const filter = (f) => path.relative(src, f) !== VOICE;
    fs.cpSync(src, tmp, {recursive: true, filter});
    try {
      wipe(to);
      again(() => fs.renameSync(tmp, to));
    } catch {
      // 다른 프로그램이 폴더를 끝내 놓지 않으면 제자리에 덮어쓴다. 있던 파일을 이미 지웠을 수 있어 스킬을 빈 채로 두지 않는다
      fs.cpSync(src, to, {recursive: true, force: true, filter});
    }
  } finally {
    try {
      wipe(tmp);
    } catch {}
  }
}
// 윈도에서는 백신이나 다른 프로그램이 파일을 잠깐 잡고 있어 지우기와 이름 바꾸기가 실패하곤 한다. 조금 기다려 다시 한다
const wipe = (f) => fs.rmSync(f, {recursive: true, force: true, maxRetries: 8, retryDelay: 100});
function again(work, left = 20) {
  for (;;) {
    try {
      return work();
    } catch (e) {
      if (!left-- || !['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}
// 전에 멈춘 설치가 남긴 임시 폴더를 치운다. 지금 도는 다른 설치의 것일 수 있으므로 만든 지 한 시간이 지난 것만 지운다
function dropTmp(to, old = 3600000) {
  try {
    for (const n of fs.readdirSync(path.dirname(to))) {
      const f = path.join(path.dirname(to), n);
      if (n.startsWith(`${path.basename(to)}.tmp-`) && Date.now() - fs.statSync(f).mtimeMs >= old) wipe(f);
    }
  } catch {}
}

export function install({home = os.homedir(), agents = ALL_AGENTS.filter((a) => a !== 'antigravity' || hasGravity(home)), platform = process.platform, env = process.env, probe, readReg} = {}) {
  checkAgents(agents);
  const p = paths(home);
  const src = findSource(p);
  // 하나라도 읽을 수 없으면 시작하지 않는다. 중간에 멈추면 스킬만 깔리고 훅이 없는 채로 남는다
  const bad = agents.filter((a) => unreadable(p, a));
  if (bad.length) {
    const rest = agents.filter((a) => !bad.includes(a));
    throw new Error(`${bad.map((a) => unreadable(p, a)).join('\n')}\n아무것도 설치하지 않았습니다. 이 파일을 고친 뒤 install을 다시 실행하세요${rest.length ? `. 나머지만 먼저 설치하려면 install --agents ${rest.join(',')}` : ''}`);
  }
  const node = nodeToken({platform, env, probe, readReg});
  fs.mkdirSync(path.dirname(p.bin), {recursive: true});
  if (!samePath(path.join(src, 'scripts', 'doc-kit.mjs'), p.bin)) fs.copyFileSync(path.join(src, 'scripts', 'doc-kit.mjs'), p.bin);
  const cmd = (a, e) => `${node} "${p.bin}" hook ${a} ${e}`;
  const done = [];
  if (agents.includes('claude')) {
    copySkill(src, p.claudeSkill);
    const c = readJson(p.claudeSettings, {});
    mergeNested(c, 'UserPromptSubmit', nestedHook(cmd('claude', 'prompt')));
    mergeNested(c, 'PostToolUse', nestedHook(cmd('claude', 'post'), 'Write|Edit|MultiEdit|Bash|PowerShell'));
    mergeNested(c, 'Stop', nestedHook(cmd('claude', 'stop')));
    writeJson(p.claudeSettings, c);
    upsertBlock(p.claudeMd, rules(p.bin));
    done.push(AGENT_NAMES.claude);
  }
  if (agents.includes('codex') || agents.includes('cursor')) copySkill(src, p.agentsSkill);
  if (agents.includes('codex')) {
    const c = readJson(p.codexHooks, {});
    mergeNested(c, 'UserPromptSubmit', nestedHook(cmd('codex', 'prompt')));
    mergeNested(c, 'PostToolUse', nestedHook(cmd('codex', 'post'), 'apply_patch|Edit|Write|Bash'));
    mergeNested(c, 'Stop', nestedHook(cmd('codex', 'stop')));
    writeJson(p.codexHooks, c);
    upsertBlock(p.codexMd, rules(p.bin));
    done.push(AGENT_NAMES.codex);
  }
  if (agents.includes('cursor')) {
    const c = readJson(p.cursorHooks, {version: 1, hooks: {}});
    c.version = c.version || 1;
    c.hooks = c.hooks || {};
    for (const [event, name] of CURSOR_HOOKS) {
      c.hooks[event] = putOurs(c.hooks[event], {command: cmd('cursor', name)});
    }
    writeJson(p.cursorHooks, c);
    fs.mkdirSync(path.dirname(p.cursorRule), {recursive: true});
    fs.writeFileSync(p.cursorRule, `---\n${CURSOR_NOTE}\nalwaysApply: true\n---\n${rules(p.bin)}\n${CURSOR_EXTRA}\n`);
    done.push(AGENT_NAMES.cursor);
  }
  if (agents.includes('antigravity')) {
    const c = readJson(p.gravityHooks, {});
    copySkill(src, p.gravitySkill);
    // 사용자가 우리 묶음을 꺼 두었으면(enabled: false) 다시 깔아도 꺼 둔다
    writeJson(p.gravityHooks, {...c, [GRAVITY_KEY]: {...(c[GRAVITY_KEY]?.enabled === false ? {enabled: false} : {}), ...gravityHooks(cmd)}});
    upsertBlock(p.gravityMd, rules(p.bin));
    done.push(AGENT_NAMES.antigravity);
  }
  try {
    installFonts({home, platform, env});
  } catch (e) {
    // 글꼴을 못 넣어도 키트는 돈다(새로 친 글자만 PC 글꼴로 보인다). doctor가 알린다
    done.fontError = e.message;
  }
  try {
    installVoice(src, home);
  } catch (e) {
    // 목소리가 없어도 보고서는 만든다(여는 기기의 목소리로 읽는다). doctor가 알린다
    done.voiceError = e.message;
  }
  return done;
}

// 고른 에이전트 몫만 지운다. 함께 쓰는 스킬 폴더와 실행 파일은 쓰는 에이전트가 남아 있지 않을 때만 지운다
export function uninstall({home = os.homedir(), agents = ALL_AGENTS} = {}) {
  checkAgents(agents);
  const p = paths(home);
  // 읽을 수 없는 설정은 두고 나머지를 끝까지 지운다
  const bad = agents.filter((a) => unreadable(p, a));
  for (const a of agents) {
    const f = hookFile(p, a);
    if (!bad.includes(a) && fs.existsSync(f)) dropHooks(f, a);
  }
  if (agents.includes('claude')) {
    dropBlock(p.claudeMd);
    wipe(p.claudeSkill);
    dropTmp(p.claudeSkill, 0);
  }
  if (agents.includes('codex')) dropBlock(p.codexMd);
  if (agents.includes('cursor')) fs.rmSync(p.cursorRule, {force: true});
  if (agents.includes('antigravity')) {
    dropBlock(p.gravityMd);
    wipe(p.gravitySkill);
    dropTmp(p.gravitySkill, 0);
  }
  const uses = (a) => isInstalled(p, a) || leftover(p, a);
  if (!uses('codex') && !uses('cursor')) {
    wipe(p.agentsSkill);
    dropTmp(p.agentsSkill, 0);
  }
  if (!ALL_AGENTS.some(uses)) {
    fs.rmSync(p.bin, {force: true});
    // 훅이 쓰던 기록. 원본 백업(.doc-kit/backup)은 사용자 것이므로 남긴다
    const own = path.join(home, '.doc-kit');
    fs.rmSync(path.join(own, 'state'), {recursive: true, force: true});
    wipe(voiceHome(home));
    dropTmp(voiceHome(home), 0);
    fs.rmSync(path.join(own, 'hook.log'), {force: true});
    for (const d of [path.dirname(p.bin), own]) {
      try {
        fs.rmdirSync(d); // 비어 있을 때만 지워진다
      } catch {}
    }
    try {
      uninstallFonts({home});
    } catch {}
  }
  const done = agents.map((a) => AGENT_NAMES[a]);
  done.untouched = bad.filter((a) => !leftover(p, a)).map((a) => unreadable(p, a));
  done.left = bad.filter((a) => leftover(p, a)).map((a) => unreadable(p, a));
  return done;
}

// Codex 승인 키는 `설정 파일 경로:이벤트:묶음 번호:훅 번호` 꼴이다(실제 전역 설정에서 확인)
const CODEX_EVENTS = {prompt: ['UserPromptSubmit', 'user_prompt_submit'], post: ['PostToolUse', 'post_tool_use'], stop: ['Stop', 'stop']};
// Windows의 Codex는 키를 작은따옴표 리터럴과 역슬래시 경로로 쓴다('C:\\Users\\...\\.codex\\hooks.json:stop:0:0')
// files와 spot을 주면 그 설정 파일의 그 자리만 본다. 다른 폴더의 훅이나 사용자 훅을 승인한 기록은 우리 훅의 승인이 아니다
export function codexTrusted(conf, event, files, spot) {
  const flat = (f) => f.replace(/[\\/]+/g, '/').toLowerCase();
  return [...conf.matchAll(/\[hooks\.state\.(["'])((?:(?!\1)[^\n])*)\1\]\s*\n\s*trusted_hash/g)].some(([, , key]) => {
    const m = /^(.*\.codex[\\/]+hooks\.json):([a-z_]+):(.+)$/i.exec(key);
    return !!m && m[2] === event && (!files || files.some((f) => flat(f) === flat(m[1]))) && (!spot || m[3] === spot);
  });
}
// 우리 훅이 있는 자리(묶음 번호:훅 번호)
function spotOf(list) {
  const i = Array.isArray(list) ? list.findIndex((h) => Array.isArray(h?.hooks) && h.hooks.some((x) => isOurCommand(x?.command))) : -1;
  return i < 0 ? '' : `${i}:${list[i].hooks.findIndex((x) => isOurCommand(x?.command))}`;
}

// agents를 주지 않으면 설치 흔적이 있는 에이전트를 본다. 흔적이 하나도 없으면 전부 본다
// 설치된 우리 훅 명령들. 앞부분(node와 실행 파일)이 같은지 보고 시험하는 데 쓴다
const ourCommands = (hooks) => Object.values(hooks).flatMap((l) => (Array.isArray(l) ? l : [])).flatMap((h) => [h?.command, ...(Array.isArray(h?.hooks) ? h.hooks.map((x) => x?.command) : [])]).filter(isOurCommand);
// 훅 명령을 cmd.exe와 PowerShell로 직접 돌려 본다. 실행 파일 뒤에 --version만 붙인다
// PATH는 시작 메뉴로 켠 앱이 받는 영구 PATH로 바꿔 돌린다. 못 읽으면 지금 환경 그대로다
function smoke(prefix, env, persist) {
  const want = (r) => r.status === 0 && r.stdout.trim() === VERSION;
  const line = `${prefix} --version`;
  const base = Object.fromEntries(Object.entries(env).filter(([k]) => k.toUpperCase() !== 'PATH'));
  const opts = {encoding: 'utf-8', timeout: 30000, windowsHide: true, env: persist == null ? env : {...base, Path: persist}};
  const cmd = spawnSync(line, {...opts, shell: true});
  const ps = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(line, 'utf16le').toString('base64')], opts);
  return [['cmd.exe', want(cmd)], ['PowerShell', want(ps)]];
}

// 업데이트가 쓰는 정보. 설치된 실행 파일·스킬 위치, 우리 훅이 있는 에이전트, 훅 명령이 부르는 node
export const binPath = (home = os.homedir()) => paths(home).bin;
export const skillDirs = (home = os.homedir()) => [paths(home).claudeSkill, paths(home).agentsSkill, paths(home).gravitySkill];
export const installedAgents = (home = os.homedir()) => ALL_AGENTS.filter((a) => isInstalled(paths(home), a));
// 같은 node로 다시 설치해야 훅 명령 글자가 그대로라 Codex 승인이 유지된다. 따옴표 경로가 아니면(Windows의 맨 node) null
export function hookNode(home = os.homedir()) {
  const p = paths(home);
  for (const a of ALL_AGENTS) {
    for (const c of ourCommands(hooksOf(p, a))) {
      const m = /^"([^"]+)"\s/.exec(c);
      if (m && fs.existsSync(m[1])) return m[1];
    }
  }
  return null;
}

// 지원되는 계열마다 가장 새 보안판. 키트를 낼 때 https://nodejs.org/dist/index.json의 security로 갱신한다
export const SAFE_NODE = {22: '22.24.0', 24: '24.24.0', 26: '26.15.0'};
// 낮은 판에서도 키트는 돌기 때문에 막지 않고 알린다. 회사 PC에서는 Node를 바로 올리지 못할 수 있다
export function nodeNote(version = process.versions.node) {
  const major = parseInt(version, 10);
  if (major < 22) return [false, `Node v${version} (22 이상 필요)`];
  const safe = SAFE_NODE[major];
  const last = Object.values(SAFE_NODE).at(-1);
  if (!safe && major < parseInt(last, 10)) return [null, `Node v${version}: 지원이 끝난 계열이라 보안 수정이 나오지 않습니다. ${last} 이상으로 올리세요(키트는 지금도 동작합니다)`];
  if (safe && newerThan(safe, version)) return [null, `Node v${version}: 보안 수정이 빠진 버전입니다. ${safe} 이상으로 올리세요(키트는 지금도 동작합니다)`];
  return [true, `Node v${version}`];
}

export function doctor({home = os.homedir(), agents, platform = process.platform, env = process.env, probe, readReg} = {}) {
  if (agents) checkAgents(agents);
  const p = paths(home);
  const lines = [];
  const say = (ok, m) => lines.push(`${ok === true ? '정상' : ok === false ? '문제' : '주의'}  ${m}`);
  say(...nodeNote());
  const chrome = findChrome();
  say(chrome ? true : null, chrome ? `브라우저 시험: ${chrome}` : '브라우저를 찾지 못해 C6이 미실행됩니다');
  // 다른 폴더의 키트로 살펴볼 수 있으니, 돌린 키트가 아니라 깔린 파일에 적힌 버전을 적는다
  const put = fs.existsSync(p.bin) ? /^var VERSION = "([\d.]+)"/m.exec(fs.readFileSync(p.bin, 'utf-8'))?.[1] : null;
  say(fs.existsSync(p.bin), `실행 파일 ${p.bin}${put ? ` (키트 ${put})` : ''}`);
  if (put && put !== VERSION) say(null, `지금 실행한 키트는 ${VERSION}입니다. 깔린 키트를 바꾸려면 이 키트로 install을 실행하세요`);
  if (fs.existsSync(p.bin)) say(fontsInstalled({home, platform, env}) ? true : null, fontsInstalled({home, platform, env}) ? `글꼴 DocKit Sans KR ${fontDir({home, platform, env})}` : '글꼴 DocKit Sans KR이 이 PC에 없습니다. 브라우저에서 새로 친 글자가 다른 글꼴로 보입니다. install을 다시 실행하세요');
  if (fs.existsSync(p.bin)) {
    const v = voiceState(fs.existsSync(voiceHome(home)) ? voiceHome(home) : null);
    say(v.ok ? true : null, v.ok ? `보고서 목소리 ${HOUSE.join('·')} ${v.dir}` : `보고서 목소리(${HOUSE.join('·')})를 쓸 수 없습니다: ${v.why}. 보고서는 여는 기기의 목소리로 읽습니다. install을 다시 실행하세요`);
  }
  const hasRules = (a) => {
    const f = instructionFile(p, a);
    return fs.existsSync(f) && fs.readFileSync(f, 'utf-8').includes('html-doc-kit');
  };
  const traced = ALL_AGENTS.filter((a) => isInstalled(p, a) || hasRules(a));
  const targets = agents || (traced.length ? traced : ALL_AGENTS.filter((a) => a !== 'antigravity' || hasGravity(home)));
  // 따옴표 경로는 그 파일이 있는지, 맨 node는 PATH에서 찾히는지 본다
  const nodeOk = (cmds) =>
    cmds.every((c) => {
      const m = /^"([^"]+)"/.exec(c);
      if (m) return fs.existsSync(m[1]);
      return !/^node\s/.test(c) || !!pathNode({platform, env, probe, readReg});
    });
  const cellar = [...new Set(targets.flatMap((a) => ourCommands(hooksOf(p, a))).map((c) => /^"([^"]+)"/.exec(c)?.[1]).filter((n) => n && isCellarNode(n)))];
  if (cellar.length) say(null, `훅이 Homebrew 버전 폴더의 node(${cellar.join(', ')})를 부릅니다. brew upgrade로 node가 올라가면 훅이 끊기니 install을 다시 실행하세요(판이 바뀌어도 그대로인 경로로 바꿉니다. Codex는 훅을 한 번 다시 승인해야 합니다)`);
  for (const a of targets) {
    const f = hookFile(p, a);
    say(isSkill(skillDir(p, a)), `${AGENT_NAMES[a]} 스킬 ${skillDir(p, a)}`);
    const hooks = hooksOf(p, a);
    const missing = HOOK_EVENTS[a].filter((e) => !hasOurs(hooks[e]));
    const lost = nodeOk(ourCommands(hooks)) ? '' : ', Node 경로 없음';
    if (unreadable(p, a)) say(false, `${AGENT_NAMES[a]} 훅 ${unreadable(p, a)}. 이 파일을 고친 뒤 install을 다시 실행하세요`);
    else say(!missing.length && !lost, `${AGENT_NAMES[a]} 훅 ${f}${missing.length ? ` (없음: ${missing.join(', ')})` : ''}${lost}`);
    if (hooks.enabled === false) say(null, `${AGENT_NAMES[a]} 훅이 꺼져 있습니다(${f}의 ${GRAVITY_KEY}에 "enabled": false). 켜려면 그 줄을 지우세요`);
    say(hasRules(a), `${AGENT_NAMES[a]} 지침 ${instructionFile(p, a)}`);
  }
  if (platform === 'win32') {
    const cmds = targets.flatMap((a) => ourCommands(hooksOf(p, a)));
    if (cmds.some((c) => c.startsWith('"'))) say(null, '영구 PATH(시스템·사용자 환경 변수)에서 Node 22 이상의 node.exe를 찾지 못해 훅 명령이 따옴표 경로로 시작합니다. PowerShell로 훅을 돌리는 에이전트에서는 훅이 실패할 수 있습니다. 환경 변수 Path에 node를 넣고 install을 다시 실행하세요');
    const prefix = cmds.map((c) => /^.*?doc-kit\.mjs"/.exec(c)?.[0]).find(Boolean);
    if (prefix && fs.existsSync(p.bin)) for (const [shell, ok] of smoke(prefix, env, persistentPath({env, readReg}))) say(ok, `훅 명령 시험(${shell}): ${prefix}`);
  }
  if (targets.includes('codex')) {
    const conf = fs.existsSync(p.codexConfig) ? fs.readFileSync(p.codexConfig, 'utf-8') : '';
    const hooks = hooksOf(p, 'codex');
    const files = [p.codexHooks, fs.existsSync(p.codexHooks) ? fs.realpathSync(p.codexHooks) : p.codexHooks];
    const waiting = Object.entries(CODEX_EVENTS).filter(([, [name, event]]) => !codexTrusted(conf, event, files, spotOf(hooks[name]))).map(([name]) => name);
    say(waiting.length === 0, waiting.length ? `Codex 훅 승인 필요(${waiting.join(', ')}): 터미널에서 codex를 실행해 훅 승인 안내를 따르세요${platform === 'win32' ? '(Codex 앱만 설치해 codex 명령이 없으면 PowerShell에서 & "$env:LOCALAPPDATA\\OpenAI\\Codex\\bin\\<폴더>\\codex.exe" --no-daemon)' : ''}. 승인 전에는 Codex에서 자동 복구가 돌지 않습니다. Codex를 쓰지 않으면 uninstall --agents codex로 빼세요` : 'Codex 훅 승인됨(prompt, post, stop)');
  }
  return lines;
}
