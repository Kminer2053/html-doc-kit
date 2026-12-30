import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {apply, build, check, ensure, extract, upgrade, voice} from './ops.mjs';
import {UNSEEN, unseen} from './browser.mjs';
import {doctor, install, uninstall} from './install.mjs';
import {selfUpdate} from './update.mjs';
import {hook} from './hook.mjs';
import {VERSION} from './core.mjs';

const USAGE = `html-doc-kit ${VERSION}: HTML 문서에 뷰어와 편집기를 넣습니다

  build <본문.md|본문.html> -o <결과.html> [--type slide|a4|a4-landscape|auto] [--title 제목] [--font system|full] [--edit on|off]
                                       편집은 끈 채로 열립니다. 켠 채로 열리게 하려면 --edit on(완성 파일은 ensure 파일.html --edit on)
  ensure <파일.html> [-o 결과.html]    어떤 HTML이든 완성 파일로 만듭니다(이미 완성이면 그대로). 마크다운은 같은 이름의 .html로 냅니다
  check <파일.html>                    완성 여부 판정. 0 완성, 1 미완성, 2 입력 문제
  extract <파일.html> [-o 본문.html]   완성 파일에서 본문만 꺼냅니다(기본 위치 .doc-kit/)
  apply <본문.html> <파일.html> [--shrink]  고친 본문을 완성 파일로 되돌립니다. 쪽을 일부러 줄였으면 --shrink
  upgrade <파일.html>                  키트를 최신으로 바꿉니다
  voice <보고서.html> [--voice 태강|단아 | --voice 이름 --agree | --from 폴더 [--name 이름] | --script 폴더] [--only 설명,설명] [--all]
                                       의사결정 보고서의 목소리를 바꿉니다(만들 때 태강이 저절로 담깁니다). 태강·단아는 이 PC 안에서 녹음하고, 그 밖의 이름은 대본을 타입캐스트로 보냅니다
  install | uninstall | doctor         에이전트 설치·제거·점검(--home 경로, --agents claude,codex,cursor,antigravity)
  update                               새 버전이 있으면 받아 다시 설치합니다
공통: --no-browser 브라우저 시험 생략
설치된 키트는 위 문서 명령을 실행할 때 한 시간에 한 번 새 버전을 확인해 스스로 업데이트합니다(DOC_KIT_NO_UPDATE=1이면 끔)`;

// 값을 받는 선택: 이름, 고를 수 있는 값(없으면 아무 글), 예
const TAKES = {
  '-o': ['output', null, '-o 결과.html'],
  '--output': ['output', null, '--output 결과.html'],
  '--type': ['type', ['slide', 'a4', 'a4-landscape', 'auto'], '--type a4'],
  '--title': ['title', null, '--title "추진계획"'],
  '--font': ['font', ['system', 'full'], '--font system'],
  '--edit': ['edit', ['on', 'off'], '--edit on'],
  '--minutes': ['minutes', null, '--minutes 15'],
  '--home': ['home', null, '--home 폴더'],
  '--agents': ['agents', null, '--agents claude,codex'],
  '--voice': ['voice', null, '--voice 단아'],
  '--from': ['from', null, '--from 녹음폴더'],
  '--name': ['name', null, '--name "김주임 녹음"'],
  '--script': ['script', null, '--script 대본폴더'],
  '--only': ['only', null, '--only 비용,시기'],
};
const FLAGS = {'--no-browser': ['noBrowser', true], '--no-backup': ['backup', false], '--shrink': ['shrink', true], '--agree': ['agree', true], '--all': ['all', true], '--json': ['json', true]};
// 명령마다 받는 파일 수
const FILES = {build: 1, ensure: 1, check: 1, extract: 1, apply: 2, upgrade: 1, voice: 1, install: 0, uninstall: 0, doctor: 0, update: 0};

// 잘못 적은 선택을 넘겨 버리면 다른 결과가 나오고도 완성으로 끝난다. 실행하기 전에 멈춘다
function parseArgs(argv, max) {
  const pos = [];
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (TAKES[a]) {
      const [key, choices, eg] = TAKES[a];
      const v = argv[++i];
      if (!v || TAKES[v] || FLAGS[v] || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 빠졌습니다. 예: ${eg}`);
      if (choices && !choices.includes(v)) throw new Error(`${a} ${v}: 쓸 수 없는 값입니다. ${choices.join(', ')} 중에서 고르세요`);
      o[key] = v;
    } else if (FLAGS[a]) o[FLAGS[a][0]] = FLAGS[a][1];
    else if (a.startsWith('-') && a !== '-') throw new Error(`모르는 선택입니다: ${a}. 쓸 수 있는 선택은 --help로 보세요${fs.existsSync(a) ? `. 파일 이름이면 ./${a}로 적으세요` : ''}`);
    else pos.push(a);
  }
  if (o.minutes !== undefined && !(Number(o.minutes) > 0)) throw new Error(`--minutes ${o.minutes}: 분은 숫자로 적으세요. 예: --minutes 15`);
  if (o.minutes !== undefined) o.minutes = Number(o.minutes);
  if (o.agents) o.agents = o.agents.split(',').map((x) => x.trim()).filter(Boolean);
  if (pos.length > max) throw new Error(`${max ? `파일은 ${max}개만 받습니다` : '파일을 받지 않는 명령입니다'}. 남는 것: ${pos.slice(max).join(', ')}${max ? '. 이름에 빈칸이 있으면 따옴표로 묶으세요' : ''}`);
  return {pos, o};
}
function need(file) {
  if (!file || !fs.existsSync(file)) {
    console.error(`파일을 찾지 못했습니다: ${file || '(없음)'}`);
    process.exit(2);
  }
  if (fs.statSync(file).isDirectory()) {
    console.error(`파일이 아니라 폴더입니다: ${file}. 폴더 안의 파일을 지정하세요`);
    process.exit(2);
  }
}
// 파일을 읽고 쓰다 난 오류는 Node가 영어로 알린다. 무엇을 하면 되는지로 바꾼다
function plainly(e) {
  const at = e.path ? `: ${e.path}` : '';
  const say = {
    EACCES: `권한이 없어 읽거나 쓰지 못했습니다${at}. 폴더 권한을 확인하거나 -o로 다른 곳을 지정하세요`,
    EPERM: `권한이 없어 읽거나 쓰지 못했습니다${at}. 폴더 권한을 확인하거나 -o로 다른 곳을 지정하세요`,
    EROFS: `쓸 수 없는 디스크입니다${at}. -o로 다른 곳을 지정하세요`,
    ENOENT: `파일이나 폴더가 없습니다${at}. 폴더를 먼저 만들거나 위치를 확인하세요`,
    ENOTDIR: `폴더가 아닌 곳을 폴더로 지정했습니다${at}`,
    EISDIR: `파일이 아니라 폴더입니다${at}. 파일 이름까지 적으세요`,
    ENOSPC: `디스크에 남은 공간이 없습니다${at}`,
    EBUSY: `다른 프로그램이 쓰고 있어 고치지 못했습니다${at}. 그 프로그램에서 파일을 닫고 다시 실행하세요`,
  }[e.code];
  return say || e.message;
}
function report(r) {
  for (const w of new Set(r.warnings || [])) console.log(w.startsWith('권함: ') ? w : `경고: ${w}`);
  for (const n of r.notices || []) console.log(`알림: ${n}`);
  if (r.shrunk) process.exitCode = 1;
  if (r.c6 && r.c6.status === 'skip' && r.c6.reason) console.log(`브라우저 시험 미실행: ${r.c6.reason}`);
  if (r.c6 && r.c6.status === 'fail') {
    console.error(`미완성: ${r.file} (${r.c6.reason})`);
    process.exitCode = 1;
    return;
  }
  console.log(`${r.changed === false ? '그대로' : '완성'}: ${r.file}`);
  if (unseen(r.c6)) console.log(UNSEEN);
}

const [cmd, ...rest] = process.argv.slice(2);
let pos;
let o;
// 훅은 에이전트가 부른다. 덧붙은 것이 있어도 멈추지 않는다
if (cmd === 'hook') ({pos, o} = {pos: rest, o: {}});
else if (!cmd || ['help', '--help', '-h'].includes(cmd) || rest.some((a) => a === '--help' || a === '-h')) {
  console.log(USAGE);
  process.exit(0);
} else try {
  ({pos, o} = parseArgs(rest, FILES[cmd] ?? Infinity));
  if (o.output && fs.existsSync(o.output) && fs.statSync(o.output).isDirectory()) throw new Error(`-o ${o.output}: 폴더입니다. 결과 파일 이름까지 적으세요. 예: -o ${path.join(o.output, '결과.html')}`);
} catch (e) {
  console.error(`오류: ${e.message}`);
  process.exit(2);
}
// 키트를 쓰는 명령에서만 새 버전을 확인한다. 알림은 표준 오류로 내 check --json 같은 출력을 깨지 않는다
const DOC_COMMANDS = new Set(['build', 'ensure', 'check', 'extract', 'apply', 'upgrade', 'voice']);
if (DOC_COMMANDS.has(cmd)) {
  const u = await selfUpdate();
  if (u.status === 'updated') {
    console.error(`알림: html-doc-kit을 ${u.from}에서 ${u.to}${/[036]$/.test(u.to) ? '으로' : '로'} 업데이트했습니다. 새 버전으로 이어서 실행합니다`);
    const r = spawnSync(process.execPath, [u.bin, ...process.argv.slice(2)], {stdio: 'inherit', env: {...process.env, DOC_KIT_NO_UPDATE: '1'}});
    process.exit(r.status ?? 1);
  }
  if (u.status === 'failed') console.error(`알림: html-doc-kit ${u.latest}이 나왔지만 업데이트하지 못했습니다(${u.reason}). 지금 버전 ${VERSION}으로 계속합니다`);
}
try {
  if (cmd === 'build') {
    need(pos[0]);
    const output = o.output || pos[0].replace(/\.[^.]+$/, '') + (/\.html?$/i.test(pos[0]) ? '_편집용' : '') + '.html';
    report(await build(pos[0], output, o));
  } else if (cmd === 'ensure') {
    need(pos[0]);
    report(await ensure(pos[0], o));
  } else if (cmd === 'check') {
    need(pos[0]);
    const r = await check(pos[0], o);
    if (o.json) console.log(JSON.stringify(r));
    else {
      for (const w of r.warnings) console.log(`경고: ${w}`);
      for (const e of r.errors) console.log(`실패: ${e}`);
      if (r.inputFor) console.log(`참고: 이 파일은 build·apply의 입력입니다. 결과 파일은 ${r.inputFor}입니다`);
      if (r.c6.status === 'skip' && r.status === 'complete') console.log(`브라우저 시험 미실행: ${r.c6.reason}`);
      console.log(r.status === 'complete' ? `완성: ${r.file} (${r.views ? `화면 ${r.views.screen}쪽, 서면 ${r.views.paper}쪽${r.views.att ? `. 붙임 ${r.views.att}쪽 포함` : ''}` : `${r.pages}쪽`})` : r.status === 'excluded' ? `제외됨: ${r.file}` : `미완성: ${r.file}. ${r.errors.every((e) => e.startsWith('C7')) ? 'extract로 원고를 꺼내 고친 뒤 apply로 되돌리세요' : 'ensure를 실행하세요'}`);
      // 보고서의 쓰는 법은 모델이 끝에 자주 빠뜨린다. 마지막에 보는 자리에서 알려 준다
      if (r.status === 'complete' && r.views) console.log('사용자에게 알릴 것: 배지를 누르면 설명이 나오고 "자동 보고"는 처음부터 이어 설명합니다. "서면"은 인쇄용 문장으로 바꾸고, "내보내기"에서 PDF와 한글 파일로 저장합니다. 배지로 여는 설명과 근거(계산식, 출처)는 인쇄본, PDF, 한글 파일에 나오지 않습니다. 고칠 때는 "편집"을 켜고, 결정은 "결정 기록"에 남깁니다.');
    }
    if (!o.json && r.status === 'complete' && unseen(r.c6)) console.log(UNSEEN);
    process.exitCode = r.status === 'incomplete' ? 1 : 0;
  } else if (cmd === 'extract') {
    need(pos[0]);
    const r = extract(pos[0], o.output);
    for (const w of r.warnings) console.log(`경고: ${w}`);
    console.log(`본문: ${r.file}`);
  } else if (cmd === 'apply') {
    need(pos[0]);
    if (!pos[1]) throw new Error('되돌릴 파일을 지정하세요');
    report(await apply(pos[0], pos[1], o));
  } else if (cmd === 'upgrade') {
    need(pos[0]);
    report(await upgrade(pos[0], o));
  } else if (cmd === 'voice') {
    need(pos[0]);
    const r = await voice(pos[0], o, (m) => console.log(m));
    if (r.scripts) console.log(`읽을 글 ${r.scripts}개를 ${o.script}에 냈습니다. 같은 이름으로 녹음해 --from ${o.script} 로 넣으세요`);
    else {
      for (const c of r.list) console.log(`- ${c.id}: ${c.name ? `${c.name}${c.fresh ? '' : ' (글이 바뀌어 다시 합성 필요)'}` : '여는 기기의 목소리'} ${c.dur}초`);
      report(r);
      if (r.changed) console.log(`${[r.put.length && `음성 ${r.put.length}개를 담았습니다`, r.small && `담긴 녹음 ${r.small}개를 줄였습니다`].filter(Boolean).join('. ')}. 파일 크기 ${(r.size / 1048576).toFixed(1)}MB`);
    }
  } else if (cmd === 'install') {
    console.log(`설치: ${install(o).join(', ')}`);
    doctor(o).forEach((l) => console.log(l));
    console.log('참고: 훅은 macOS의 Claude Code·Codex·Cursor와 Antigravity CLI에서 확인했습니다. Cursor CLI(agent -p)에서는 결과가 ~/.doc-kit/hook.log에만 남습니다. 자세한 범위는 README를 보세요');
  } else if (cmd === 'uninstall') {
    const done = uninstall(o);
    console.log(`제거: ${done.join(', ')}`);
    done.untouched.forEach((m) => console.log(`참고: ${m}. 이 파일에 키트 훅은 없습니다`));
    done.left.forEach((m) => console.error(`오류: ${m}. 키트 훅이 남아 있습니다. 이 파일을 고친 뒤 uninstall을 다시 실행하세요`));
    if (done.left.length) process.exitCode = 1;
  } else if (cmd === 'update') {
    const u = await selfUpdate({force: true, home: o.home});
    const say = {
      updated: () => `업데이트: ${u.from} → ${u.to}`,
      latest: () => `최신입니다: ${VERSION}`,
      offline: () => `새 버전을 확인하지 못했습니다(${u.reason})`,
      failed: () => `${u.latest}이 나왔지만 업데이트하지 못했습니다(${u.reason})`,
    }[u.status];
    console.log(say ? say() : '확인하지 않았습니다');
    process.exitCode = u.status === 'failed' || u.status === 'offline' ? 1 : 0;
  } else if (cmd === 'doctor') {
    const lines = doctor(o);
    lines.forEach((l) => console.log(l));
    process.exitCode = lines.some((l) => l.startsWith('문제')) ? 1 : 0;
  } else if (cmd === '--version') {
    // doctor가 훅 명령이 셸에서 도는지 시험할 때 쓴다
    console.log(VERSION);
  } else if (cmd === 'hook') {
    await hook(pos[0], pos[1]);
  } else {
    console.error(`모르는 명령입니다: ${cmd}\n`);
    console.log(USAGE);
    process.exitCode = 2;
  }
} catch (e) {
  console.error(`오류: ${plainly(e)}`);
  process.exitCode = 2;
}
