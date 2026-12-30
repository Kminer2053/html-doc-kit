// 의사결정 보고서 시험(1.9.0): 원고 하나로 화면형·서면형·설명·한글 파일이 나오고, 숫자가 어긋나면 만들지 않는다.
// 앞은 명령줄, 뒤는 진짜 브라우저로 처음부터 끝까지 써 본다
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';
import {timesFrom, voiceState} from '../src/cli/speak.mjs';
import {timesOf} from '../src/cli/voice.mjs';
import {advise, attrs, itemsOf, leftovers, modelSource, parse, reconcile, tablesOf, toSource} from '../src/report/parse.mjs';
import {make as makeHwpx} from '../src/report/hwpx.mjs';
import {mdOf, overlay, prune} from '../src/report/sync.mjs';
import {emOf, wide} from '../src/report/face.mjs';
import {charMap, fitWidths} from '../src/report/fit.mjs';
import {clean, glue, keep} from '../src/report/keep.mjs';
import {lineCount} from '../src/report/measure.mjs';
import {preset, wear} from './lib/grid.mjs';
import {draw, knobOf} from '../src/report/figs.mjs';
import {layout, rich, still} from '../src/report/pages.mjs';
import {readSourceText} from '../src/cli/core.mjs';
import {RANGES, ttfOf} from '../src/cli/font.mjs';
import {parse as parseHtml} from '../src/cli/html.mjs';
import {barData} from '../src/report/figs.mjs';
import {checkSum, sayOf} from '../src/report/text.mjs';

process.env.DOC_KIT_VOICE = 'none'; // 목소리 시험에서만 켠다
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'report');
fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(OUT, {recursive: true});
const CLI = path.join(here, '../skill/html-doc-kit/scripts/doc-kit.mjs');
const FIX = path.join(here, 'fixtures', 'report');
const ONE = fs.readFileSync(path.join(FIX, 'one.md'), 'utf-8');
const FULL = fs.readFileSync(path.join(FIX, 'full.md'), 'utf-8');
let fails = 0;
let passes = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fails++;
  else passes++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (!ok && extra !== '' ? '  → ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
};
const at = (n) => path.join(OUT, n);
const cli = (args, env = {}) => {
  const r = spawnSync('node', [CLI, ...args], {encoding: 'utf-8', env: {...process.env, DOC_KIT_NO_UPDATE: '1', ...env}});
  return {code: r.status, text: (r.stdout || '') + (r.stderr || '')};
};
// 합성 시험은 이 프로그램 안의 가짜 서버로 보내므로, 기다리는 동안 서버가 답할 수 있게 비동기로 돌린다
const cliLive = (args, env = {}) => new Promise((done) => {
  const p = spawn('node', [CLI, ...args], {env: {...process.env, DOC_KIT_NO_UPDATE: '1', ...env}});
  let text = '';
  p.stdout.on('data', (d) => (text += d));
  p.stderr.on('data', (d) => (text += d));
  p.on('close', (code) => done({code, text}));
});
const build = (name, md, ...more) => {
  fs.writeFileSync(at(`${name}.md`), md);
  return cli(['build', at(`${name}.md`), '-o', at(`${name}.html`), '--no-browser', ...more]);
};
const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error(`시험 원고에 바꿀 자리가 없습니다: ${a}`);
  return s.replace(a, b);
};
// 말소리처럼 0.45초마다 0.2초씩 쉬는 소리(8kHz 16비트 WAV)
const wav = (sec) => {
  const rate = 8000;
  const n = Math.round(rate * sec);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  [16, 0x10001, rate, rate * 2, 0x100002].forEach((v, i) => b.writeUInt32LE(v, 16 + i * 4));
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE((i / rate) % 0.65 < 0.45 ? Math.round(Math.sin(i / 3) * 6000) : 0, 44 + i * 2);
  return b;
};
const CUES = ['요약', '공백', '인원', '1안', '2안', '경계', '결정'];

// ── 1. 결정을 받는 보고서일 때만 켜진다 ──
{
  const memo = '# 주간 회의록\n\n## 논의\n\n- 일정을 정했다\n- 담당을 나눴다\n\n| 항목 | 날짜 |\n|---|---|\n| 점검 | 3일 |\n';
  build('memo', memo);
  build('deck', `---\ntype: slide\n---\n${memo}\n\n---\n# 다음 계획\n\n내용\n`);
  build('a4', `---\ntype: a4\n---\n${memo}`);
  const parts = ['memo', 'deck', 'a4'].filter((n) => /dk-report-|r-side|dkReport/.test(fs.readFileSync(at(`${n}.html`), 'utf-8')));
  check('회의록·장표·A4 문서에는 보고서 부품이 들어가지 않는다', !parts.length, parts);
  const plain = build('plain', swap(ONE, '종류: 의사결정 보고서\n', ''));
  check('보고서 원고에서 종류를 빠뜨리면 조용히 일반 문서로 만들지 않고 까닭을 알린다', plain.code !== 0 && plain.text.includes('종류: 의사결정 보고서') && !fs.existsSync(at('plain.html')), plain.text);
  const no = cli(['voice', at('memo.html')]);
  check('일반 문서에는 목소리를 담지 않는다', no.code !== 0 && no.text.includes('의사결정 보고서가 아닙니다'), no.text);
}

// ── 2. 숫자가 다르거나 규격에 안 맞는 원고는 만들지 않는다 ──
for (const [name, a, b] of [
  ['서면 문장의 인원', '정년이 도래하는 인원은 263명이며', '정년이 도래하는 인원은 236명이며'],
  ['표의 인건비', '| 80.5 | 378.7 | 176.7 |', '| 80.5 | 387.7 | 176.7 |'],
  ['설명 자막의 희망률', '사람이 79%를 넘으면', '사람이 78%를 넘으면'],
  ['붙임의 계산 결과', '= 80.5억 원\n', '= 85.5억 원\n'],
  ['설명 자막의 계속 근무 인원', '이 가운데 84명만', '이 가운데 48명만'],
]) {
  fs.rmSync(at('bad.html'), {force: true});
  const r = build('bad', swap(ONE, a, b));
  check(`틀린 원고를 막는다: ${name}`, r.code !== 0 && !fs.existsSync(at('bad.html')), r.text);
}
{
  const r = build('bad', swap(ONE, '  = 1안은 정년을 2027년 61세에서 2033년 65세까지 단계적으로 연장하는 방안이다.\n', ''));
  check('서면 문장이 빠지면 어느 문장인지 알린다', r.code !== 0 && r.text.includes('(1안) 정년') && r.text.includes('서면 문장'), r.text);
  const m = build('bad', swap(ONE, '[@bg2]', '[@없는곳]'));
  check('없는 자리를 짚는 대본을 막는다', m.code !== 0 && m.text.includes('없는곳'), m.text);
}

// 지침의 본보기는 그대로 만들어지고 더 권할 것이 없어야 한다. 아래는 낮은 모델이 실제로 걸렸던 자리다
{
  const ref = (n) => fs.readFileSync(path.join(here, '../skill/html-doc-kit/references', n), 'utf-8');
  const SAMPLE = /```markdown\n([\s\S]*?)\n```/.exec(ref('decision-report.md'))[1] + '\n';
  for (const [n, md] of [['1쪽 본보기', SAMPLE], ['풀버전 본보기', ref('decision-report-full.md')]]) {
    fs.rmSync(at('sample.html'), {force: true}); // 앞 본보기 위에 만들면 "따로 남겼습니다"를 알린다
    const r = build('sample', md);
    check(`지침의 ${n}가 그대로 만들어진다`, r.code === 0 && !/경고|권함/.test(r.text), r.text);
  }
  const ok = (name, md) => {
    const d = parse(md);
    const bad = d.errors.length ? d.errors : reconcile(d).bad.map((x) => x.m);
    check(name, !bad.length, bad);
    return d;
  };
  const numbered = ok('제목과 항목 앞의 번호·기호는 떼고 읽는다', swap(swap(SAMPLE, '## 검토배경', '## 1장 검토배경'), '- (1안) 주차면', '- ○ (1안) 주차면'));
  check('번호를 뗀 제목', numbered.chapters[0].sections[0].title === '검토배경' && numbered.chapters[0].sections[1].items[0].s.startsWith('(1안)'), numbered.chapters[0].sections[0].title);
  const early = ok('요약 바로 아래에 쓴 주석을 첫 절에 둔다', swap(SAMPLE, '\n## 검토배경', '\n※ 가상 사례임\n= 이 보고서는 가상 사례이다.\n\n## 검토배경'));
  check('주석은 첫 절의 끝에 온다', early.chapters[0].sections[0].items.at(-1).lv === 0);
  ok('한도를 표와 다른 단위로 적어도 같은 숫자로 본다', swap(swap(SAMPLE, '비용(예산 300)', '비용'), '- (의견) 예산 안에서', '- (의견) 예산 3억 원 안에서').replace('  = 예산 안에서 대기시간을', '  = 예산 3억 원 안에서 대기시간을').replace(/예산 300백만 원/g, '예산 3억 원'));
  ok('결정 묶음의 서면 줄과 이름은 건너뛴다', swap(SAMPLE, '::: 붙임', '::: 결정 {물음="어느 안입니까"}\n- 1안 증설 {#x1}\n  = 1안 증설\n- 2안 예약제\n:::\n\n::: 붙임'));
  // 풀버전: 결론은 검토의견이 맡으니 요약 상자를 두지 않는다
  const full = ok('풀버전에는 요약이 없어도 된다', FULL);
  check('풀버전은 다시 원고로 바꿔도 요약이 생기지 않는다', !/^[>=] /m.test(toSource(full).split('\n## ')[0]) && !parse(toSource(full)).errors.length, toSource(full).slice(0, 300));
  const wrong = (md) => {
    const d = parse(md);
    return (d.errors.length ? d.errors : reconcile(d).bad.map((x) => x.m)).join(' / ');
  };
  for (const [name, md, word] of [
    ['풀버전에 요약을 쓰면 고칠 곳으로 알린다', swap(FULL, '\n## 검토배경', '\n> 2안을 시행하고자 함\n= 2안을 시행하고자 한다.\n\n## 검토배경'), '풀버전에는 요약(>)을 넣지 않습니다'],
    ['풀버전 대본이 요약을 짚으면 고칠 곳으로 알린다', swap(FULL, '보고드립니다. ', '보고드립니다. [@sum]'), 'sum'],
    ['풀버전에서 의견끼리 다른 안을 권하면 알린다', swap(FULL, '\n### 운영지침 개정', '\n- (건의) 1안을 먼저 시행할 것을 건의\n  = 1안을 먼저 시행할 것을 건의한다.\n\n### 운영지침 개정'), '권하는데'],
  ]) check(name, wrong(md).includes(word), wrong(md));
  const a = attrs('#tb 행=회사 연간 부담 강조=1안 단위="백만 원" 대본=가,나');
  check('따옴표를 빠뜨린 값도 끝까지 읽는다', a.id === 'tb' && a['행'] === '회사 연간 부담' && a['강조'] === '1안' && a['단위'] === '백만 원' && a['대본'] === '가,나', a);
  const many = checkSum('계산: 노트북 120대 × 120만 원 = 1억 4,400만 원, 라이선스 4,600만 원, 합계 1억 9,000만 원');
  check('한 줄에 값이 여럿이어도 맞는 계산을 틀렸다고 하지 않는다', many?.ok === true, many);
  check('한 줄의 여러 식 가운데 틀린 식을 찾는다', checkSum('120 × 120 = 14,400, 14,400 + 4,600 = 19,500')?.ok === false);
  check('"4천4백만"처럼 자리마다 말을 붙인 수도 검산한다', checkSum('120대 × 120만 원 = 1억 4천4백만 원')?.ok === true && checkSum('120대 × 120만 원 = 1억 4천5백만 원')?.ok === false);
  ok('자리마다 말을 붙인 수를 다른 표기와 같은 숫자로 본다', swap(SAMPLE, '- 민원인 평균 대기시간은 25분 {#bg2}\n  = 민원인의 평균 대기시간은 25분이다.', '- 민원인 평균 대기시간은 25분, 연 1억 4,400만 원 손실 {#bg2}\n  = 민원인의 평균 대기시간은 25분이고, 연 1억 4천4백만 원의 손실이 난다.'));
  check('이름 없이 적은 결정 물음도 읽는다', parse(swap(SAMPLE, '::: 붙임', '::: 결정 {어느 안입니까}\n- 1안 증설\n- 2안 예약제\n:::\n\n::: 붙임')).decision.ask === '어느 안입니까');
  const won = barData({행: '합계', 단위: '억', rows: [['구분', '1안', '2안'], ['합계', '9억 3천만 원 (3천만 원 초과)', '8억 7천만 원']]}, {rows: () => []});
  check('"9억 3천만 원"이라고 적은 칸을 9.3억으로 그린다', won.v.join() === '9.3,8.7' && won.dec === 1, won);
  fs.writeFileSync(at('late.md'), SAMPLE.replace(/### 현황 \{[^\n]*\n자막:[^\n]*/, '### 현황 {도식=핵심 말="자리가 모자람" 제목="현황"}\n자막: [@bg1]하루에 420대가 들어오는데 자리는 180면뿐입니다. [@bg2]그래서 민원인이 평균 25분을 기다립니다. [!말]자리가 모자랍니다.'));
  const late = cli(['build', at('late.md'), '-o', at('late.html')]);
  check('설명 화면이 오래 비면 무엇을 고칠지 알린다', late.code !== 0 && late.text.includes('화면이 비어 있습니다: 현황'), late.text);
  const none = build('bad', SAMPLE.replace(/::: 대본[\s\S]*$/, '').replace(/ ?배지=(?:설명|"각안 비교"|"바꿔 보기") 대본=[^\s}]+/g, ''));
  check('대본이 없으면 무엇을 써야 하는지 알려 준다', none.code !== 0 && none.text.includes('설명 대본(::: 대본)이 없습니다'), none.text);
  fs.writeFileSync(at('quiet.md'), SAMPLE.replace(/::: 대본[\s\S]*$/, '').replace(/ ?배지=(?:설명|"각안 비교"|"바꿔 보기") 대본=[^\s}]+/g, '').replace('형식: 1쪽', '형식: 1쪽\n대본: 없음'));
  const quiet = cli(['build', at('quiet.md'), '-o', at('quiet.html')]);
  check('설명을 빼기로 한 보고서도 완성으로 끝난다', quiet.code === 0 && cli(['check', at('quiet.html')]).code === 0, quiet.text);
  const both = (mark) => advise(parse(SAMPLE.replace(/### 증설 [^\n]*\n자막:[^\n]*/, `### 증설 {도식=막대 자료=tb 행=비용 강조=1안 한도=300 한도이름=예산 단위=백만 제목="두 안"}\n자막: [@tb-2-2][!솟음]1안은 2,400백만 원입니다. ${mark}2안은 240백만 원입니다.`))).filter((m) => m.includes('까지만 나옵니다'));
  check('뒤의 안을 말로만 하면 칸을 짚으라고 권한다', both('').length === 1 && both('')[0].includes('[@tb-2-3]') && !both('[@tb-2-3]').length && !both('[!솟음]').length, both(''));
  const weak = advise(parse(SAMPLE.replace(/ 배지="바꿔 보기" 대본=경계/, '').replace(/ 배지="각안 비교" 대본=증설,예약/, '').replace(/- \(약점\)/, '- (참고)')));
  check('빠진 비교 배지·경계·약점을 권한다', ['각안 비교', '바꿔 보기', '약점'].every((x) => weak.some((m) => m.includes(x))), weak);
}

// ── 2-1. 독립 검증에서 새어 나갔던 원고 ──
{
  const ref = fs.readFileSync(path.join(here, '../skill/html-doc-kit/references/decision-report.md'), 'utf-8');
  const BASE = /```markdown\n([\s\S]*?)\n```/.exec(ref)[1] + '\n';
  const badOf = (md) => {
    const d = parse(md);
    return d.errors.length ? d.errors : reconcile(d).bad.map((x) => x.m);
  };
  const LAST = '= 외부 주차장 임차료는 월 4백만 원을 60개월 동안 내는 240백만 원이다.\n';
  for (const [name, md, word] of [
    ['자막의 단위가 표와 다르다', swap(BASE, '비용은 240백만 원으로 [!한도]', '비용은 240억 원으로 [!한도]'), '솟는 막대'],
    ['자막이 짚은 칸의 숫자가 다르다', swap(BASE, '| 25 | 6 | 8 |', '| 25 | 6 | 18 |'), '짚은 칸'],
    ['나눗셈이 틀렸다', swap(BASE, LAST, LAST + '- 전산 사업비: 총 1조 2천억 원 ÷ 4년 = 5백억 원\n  = 전산 사업비는 총 1조 2천억 원을 4년으로 나눈 5백억 원이다.\n'), '계산이 맞지 않습니다'],
    ['요약과 의견이 다른 안을 권한다', swap(swap(BASE, '**예약제(2안)를 도입**', '**주차면 증설(1안)을 추진**'), '예약제를 도입하는 2안을 시행', '주차면을 늘리는 1안을 시행'), '요약은 1안'],
    ['그림에만 있는 숫자가 있다', swap(BASE, '전체=420 남음=180', '전체=420 남음=280'), '280'],
    ['없는 속성을 적었다', swap(BASE, '한도이름=예산 단위=백만 제목="1안', '한도이름=예산 단워=백만 제목="1안'), '단워'],
    ['표의 합계가 틀렸다', swap(BASE, '| 시행까지 걸리는 기간 | 없음 | 2년 | 3개월 |\n:::', '| 시행까지 걸리는 기간 | 없음 | 2년 | 3개월 |\n:::\n\n::: 표 {#sum2 제목="비용 나누기" 단위="백만 원"}\n| 구분 | 1안 | 2안 |\n|---|---:|---:|\n| 공사 | 2,000 | 100 |\n| 운영 | 400 | 140 |\n| 합계 | 2,500 | 240 |\n:::'), null],
  ]) {
    const bad = badOf(md);
    if (word) check(`새어 나갔던 원고를 막는다: ${name}`, bad.some((m) => m.includes(word)), bad);
    else check(`맞지 않는 합계는 막지 않고 확인할 곳으로 알린다`, reconcile(parse(md)).notes?.some((m) => /2,?400/.test(m.m || m)), reconcile(parse(md)).notes);
  }
  for (const [name, md] of [
    ['서면에만 안의 이름을 풀어 쓴 문장', swap(BASE, '  = 이에 대비하여 임차료를', '  = 이에 대비하여 2안에서는 임차료를')],
    ['꺾쇠·별표·따옴표가 든 글', swap(BASE, '- 민원인 평균 대기시간은 25분', '- <AI 기본계획>의 *별표 1*에 따른 ‘민원인’ 평균 대기시간은 25분').replace('  = 민원인의 평균 대기시간은 25분이다.', '  = <AI 기본계획>의 *별표 1*에 따른 ‘민원인’의 평균 대기시간은 25분이다.')],
  ]) check(`맞는 원고는 막지 않는다: ${name}`, !badOf(md).length, badOf(md));

  // 한글 파일의 번호는 표 뒤에서도 이어지고, 꺾쇠·별표·따옴표가 그대로 나온다
  const odd = swap(BASE, ':::\n\n## 검토의견', ':::\n\n- (참고) <AI 기본계획>의 *별표 1*과 ‘민원 지침’을 따름\n  = 두 안은 모두 <AI 기본계획>의 *별표 1*과 ‘민원 지침’을 따른다.\n\n## 검토의견');
  for (const v of ['paper', 'screen']) {
    fs.writeFileSync(at(`odd-${v}.hwpx`), await makeHwpx(parse(odd), v, {}));
    const xml = spawnSync('unzip', ['-p', at(`odd-${v}.hwpx`), 'Contents/section0.xml'], {encoding: 'utf-8', maxBuffer: 1e8}).stdout;
    const text = xml.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;|&#39;/g, "'");
    check(`한글 파일 ${v}: 꺾쇠·별표·따옴표가 그대로다`, text.includes('<AI 기본계획>의 *별표 1*과 ‘민원 지침’') && !/[\ue010-\ue03f]/.test(text), text.slice(0, 900));
    if (v === 'paper') check('한글 파일 서면형의 번호가 표 뒤에서도 이어진다', /다\. ?두 안은 모두/.test(text), text.slice(300, 1100));
  }

  // 화면에서 지운 항목과 이름을 바꾼 칸
  const doc = parse(BASE);
  overlay(doc, (id, k) => (id === 'op3' ? '' : undefined), () => undefined);
  prune(doc);
  check('화면과 서면에서 다 지운 항목은 원고에서도 사라진다', !itemsOf(doc).some((x) => x.id === 'op3'), itemsOf(doc).map((x) => x.id));
}

// ── 3. 숫자 읽기 ──
for (const [a, b] of [['378억 7천만 원', '삼백칠십팔억 칠천만 원'], ['263명', '이백육십삼 명'], ['84명', '여든네 명'], ['79%', '칠십구 퍼센트'], ['5년', '오 년'], ['235.1백만 원', '이억 삼천오백십만 원'], ['21시', '이십일 시'], ['9시', '아홉 시'], ['1억 4천4백만 원', '일억 사천사백만 원'], ['3백5십만 원', '삼백오십만 원'], ['2,500, 3,000', '이천오백, 삼천'], ['3월 2일(월)부터', '삼월 이일 월요일부터'], ['1/4분기', '일사분기'], ['6·25 전쟁', '육이오 전쟁'], ['(주)한결', '주식회사 한결'], ['10대 청소년', '십 대 청소년'], ['승합차 10대', '승합차 열 대']]) check(`읽기: ${a}`, sayOf(a) === b, sayOf(a));

// ── 4. 만들고 확인하고 꺼내고 되돌리기 ──
{
  const r = build('one', ONE);
  check('1쪽 보고서를 만든다', r.code === 0 && r.text.includes('완성'), r.text);
  const f = build('full', FULL);
  check('풀버전 보고서를 만든다', f.code === 0 && f.text.includes('완성'), f.text);
  const size = fs.statSync(at('one.html')).size;
  check('목소리를 담기 전 1쪽 보고서는 1MB보다 작다', size < 1024 * 1024, size);
  const c = cli(['check', at('one.html')]);
  check('check가 1쪽 보고서를 완성으로 보고, 화면과 서면의 쪽 수를 따로 센다', c.code === 0 && c.text.startsWith('완성') && c.text.includes('화면 2쪽, 서면 2쪽'), c.text);
  const cf = cli(['check', at('full.html')]);
  check('check가 풀버전을 완성으로 본다', cf.code === 0 && cf.text.startsWith('완성'), cf.text);
  cli(['extract', at('full.html'), '-o', at('full.body.md')]);
  const body = fs.readFileSync(at('full.body.md'), 'utf-8');
  check('원고를 도로 꺼낸다', body.includes('종류: 의사결정 보고서') && body.includes('::: 대본') && body.includes('::: 표'), body.slice(0, 200));
  const before = fs.readFileSync(at('full.html'), 'utf-8');
  const back = cli(['apply', at('full.body.md'), at('full.html'), '--no-browser']);
  check('꺼낸 원고를 그대로 넣으면 내용이 같다', back.code === 0 && cli(['extract', at('full.html'), '-o', at('full.again.md')]).code === 0 && fs.readFileSync(at('full.again.md'), 'utf-8') === body, back.text);
  check('되돌려도 크기가 불어나지 않는다', Math.abs(fs.readFileSync(at('full.html'), 'utf-8').length - before.length) < 2000);
  const wrong = cli(['apply', at('memo.md'), at('one.html'), '--no-browser']);
  check('보고서에 다른 글을 덮어쓰지 않는다', wrong.code !== 0 || /의사결정 보고서/.test(wrong.text), wrong.text);
}

// ── 5. check가 손으로 고친 파일의 어긋난 숫자와 넘침, 깨진 부품을 잡는다 ──
{
  const html = fs.readFileSync(at('one.html'), 'utf-8');
  fs.writeFileSync(at('num.html'), html.replaceAll('인원은 263명이며', '인원은 236명이며'));
  const r = cli(['check', at('num.html'), '--no-browser']);
  check('화면 글만 고쳐 숫자가 어긋나면 잡는다', r.code !== 0 && /236/.test(r.text), r.text);
  const cut = path.join(OUT, 'cut.html');
  fs.writeFileSync(cut, html.replace('/*dk-report-code*/\n', '/*dk-report-code*/\n/*x*/'));
  const bad = cli(['check', cut, '--no-browser']);
  check('보고서 코드가 바뀌면 잡는다', bad.code !== 0 && bad.text.includes('보고서 코드가 바뀌었습니다'), bad.text);
  const fix = cli(['ensure', cut, '--no-browser']);
  const ok = cli(['check', cut, '--no-browser']);
  check('ensure가 보고서 코드를 되살린다', fix.code === 0 && ok.code === 0, fix.text + ok.text);
  const long = swap(ONE, '- (대비) 해마다', Array.from({length: 9}, (_, i) => `- (참고 ${'가나다라마바사아자'[i]}) 한 쪽을 넘기려고 일부러 길게 늘여 적은 문장으로 줄이 두 줄이 되게 한다\n  = 한 쪽을 넘기려고 일부러 길게 늘여 적은 문장이다.\n`).join('') + '- (대비) 해마다');
  const over = build('long', long);
  const seen = cli(['check', at('long.html')]);
  check('1쪽 보고서가 한 쪽을 넘으면 통과시키지 않는다', seen.code !== 0 && /넘습니다|넘음/.test(seen.text), over.text + seen.text);
}

// ── 6. 목소리 ──
{
  const rec = at('rec');
  fs.mkdirSync(rec);
  const none = cli(['voice', at('one.html'), '--from', rec]);
  check('이름이 맞는 음성이 없으면 이름을 알려 준다', none.code !== 0 && CUES.every((c) => none.text.includes(c)), none.text);
  CUES.forEach((c, i) => fs.writeFileSync(path.join(rec, `0${i + 1}_${c}.wav`), wav(2)));
  fs.writeFileSync(path.join(rec, '남는파일.wav'), wav(1));
  const r = cli(['voice', at('one.html'), '--from', rec, '--name', '시험 목소리']);
  check('녹음 폴더를 한꺼번에 넣는다', r.code === 0 && r.text.includes('음성 7개') && r.text.includes('남는파일.wav'), r.text);
  check('음성을 넣은 파일도 완성으로 본다', cli(['check', at('one.html')]).code === 0);
  cli(['extract', at('one.html'), '-o', at('one.body.md')]);
  fs.writeFileSync(at('one.body.md'), swap(fs.readFileSync(at('one.body.md'), 'utf-8'), '월급도 연금도 없습니다', '월급과 연금이 모두 없습니다'));
  cli(['apply', at('one.body.md'), at('one.html'), '--no-browser']);
  const list = cli(['voice', at('one.html')]).text;
  check('원고를 고쳐 넣어도 음성이 남고, 바뀐 조각만 다시 합성할 곳으로 표시한다', (list.match(/시험 목소리/g) || []).length === 7 && /공백: .*다시 합성 필요/.test(list) && (list.match(/다시 합성 필요/g) || []).length === 1, list);
  const say = cli(['voice', at('one.html'), '--script', at('say')]);
  check('읽을 글을 조각마다 낸다', say.code === 0 && fs.readdirSync(at('say')).length === 7 && fs.readFileSync(path.join(at('say'), '03_인원.txt'), 'utf-8').includes('이백육십삼 명'), say.text);

  // 가짜 합성 서버. 진짜 타입캐스트에는 보내지 않는다
  const calls = [];
  const server = http.createServer((q, s) => {
    let body = '';
    q.on('data', (d) => (body += d));
    q.on('end', () => {
      calls.push({url: q.url, key: q.headers['x-api-key'], body: body ? JSON.parse(body) : null});
      s.setHeader('content-type', 'application/json');
      if (q.url.startsWith('/v3/voices')) return s.end(JSON.stringify([{voice_id: 'tc_1', voice_name: {kor: '준성', eng: 'Junseong'}}]));
      const text = calls.at(-1).body.text;
      const step = 1.8 / text.length;
      s.end(JSON.stringify({audio: wav(2).toString('base64'), audio_format: 'wav', audio_duration: 2, characters: [...text].map((c, i) => ({text: c, start: i * step, end: (i + 1) * step})).filter((c) => c.text !== ' ')}));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const env = {TYPECAST_API_URL: `http://127.0.0.1:${server.address().port}`, TYPECAST_API_KEY: 'test-key'};
  const ask = await cliLive(['voice', at('one.html'), '--voice', '준성'], env);
  check('대본을 밖으로 보내기 전에 멈추고 알린다', ask.code !== 0 && ask.text.includes('--agree') && !calls.length, ask.text);
  const nokey = await cliLive(['voice', at('one.html'), '--voice', '준성', '--agree'], {...env, TYPECAST_API_KEY: ''});
  check('키가 없으면 환경변수 이름을 알려 준다', nokey.code !== 0 && nokey.text.includes('TYPECAST_API_KEY') && !calls.length, nokey.text);
  const made = await cliLive(['voice', at('one.html'), '--voice', '준성', '--agree', '--only', '공백'], env);
  const sent = calls.filter((c) => c.body);
  check('고친 조각만 골라 합성한다', made.code === 0 && sent.length === 1 && sent[0].body.voice_id === 'tc_1' && !!sent[0].body.prompt.previous_text && made.text.includes('공백: 준성'), made.text);
  check('키와 보고서 본문은 파일과 요청에 남지 않는다', !fs.readFileSync(at('one.html'), 'utf-8').includes('test-key') && !JSON.stringify(sent).includes('검토배경'));
  const n = calls.length;
  await cliLive(['voice', at('one.html'), '--voice', '준성', '--agree', '--only', '공백'], env);
  check('글이 그대로면 다시 합성하지 않는다', calls.length === n, calls.length - n);
  server.close();
  const t = timesOf('가 나, 다', [{text: '가', start: 0, end: 0.2}, {text: '나', start: 0.3, end: 0.5}, {text: '다', start: 0.9, end: 1.1}], 1.3);
  check('글자마다 시작 시각을 맞춘다', t.ok && t.at[0] === 0 && t.at[2] === 0.3 && t.at[5] === 0.9 && t.at[6] === 1.1, t);
}

// ── 6-1. 키트에 든 목소리(1.10.0): 만들 때 PC 안에서 녹음해 담는다 ──
{
  const on = {DOC_KIT_VOICE: '', TYPECAST_API_KEY: '', TYPECAST_API_URL: 'http://127.0.0.1:9'};
  const make = (name, md, env = {}) => {
    fs.writeFileSync(at(`${name}.md`), md);
    return cli(['build', at(`${name}.md`), '-o', at(`${name}.html`), '--no-browser'], {...on, ...env});
  };
  const read = (name) => readSourceText(fs.readFileSync(at(name), 'utf-8'), OUT, false, {}, () => {}).report;
  const meta = (line) => swap(ONE, '\n---\n', `\n${line}\n---\n`);
  const r = make('kit', ONE);
  const one = read('kit.html');
  check('보고서를 만들면 설명마다 태강 목소리가 저절로 담긴다', r.code === 0 && one.doc.cues.length === 7 && one.doc.cues.every((c) => c.voice?.name === '태강' && c.voice.made === 'kit' && one.audio[c.id]?.length > 5000), r.text);
  check('AI 목소리이고 글이 밖으로 나가지 않았다고 알린다', r.text.includes('AI로 만든 가상 목소리') && r.text.includes('PC 밖으로 나가지 않았습니다'), r.text);
  check('글자마다 시작 시각이 있고 뒤로 가지 않는다', one.doc.cues.every((c) => c.voice.at.length === c.say.length + 1 && c.voice.at.every((t, i, a) => Number.isFinite(t) && t <= c.voice.dur && (!i || t >= a[i - 1])) && c.voice.at.at(-1) > c.voice.dur * 0.7), one.doc.cues.map((c) => [c.voice.at.length, c.say.length, c.voice.dur, c.voice.at.at(-1)]));
  check('목소리를 담은 1쪽 보고서는 1.2MB보다 작다', fs.statSync(at('kit.html')).size < 1.2e6, fs.statSync(at('kit.html')).size);
  const heads = one.doc.cues.map((c) => Buffer.from(one.audio[c.id], 'base64').subarray(0, 38).toString('latin1'));
  check('첫 38바이트 안에 형식 이름이 있어 사파리도 알아본다', heads.every((h) => h.startsWith('\x1aE\xdf\xa3') && h.includes('webm')), heads[0]);
  const each = one.doc.cues.reduce((a, c) => a + one.audio[c.id].length * 0.75, 0) / one.doc.cues.reduce((a, c) => a + c.voice.dur, 0);
  check('목소리는 어느 PC에서나 1초에 3.3KB 안으로 줄여 담는다', one.doc.cues.every((c) => c.voice.mime === 'audio/webm') && each < 3300, each);
  check('목소리를 담은 보고서도 완성으로 본다', cli(['check', at('kit.html')]).code === 0);
  cli(['extract', at('kit.html'), '-o', at('kit.body.md')]);
  fs.writeFileSync(at('kit.body.md'), swap(fs.readFileSync(at('kit.body.md'), 'utf-8'), '월급도 연금도 없습니다', '월급과 연금이 모두 없습니다'));
  const again = cli(['apply', at('kit.body.md'), at('kit.html'), '--no-browser'], on);
  const two = read('kit.html');
  const changed = two.doc.cues.filter((c) => two.audio[c.id] !== one.audio[c.id]).map((c) => c.id);
  check('글을 고친 설명만 다시 녹음한다', again.code === 0 && changed.join() === '공백' && two.doc.cues.every((c) => c.voice.say === c.say) && again.text.includes('설명 1개(공백)'), again.text + changed);
  make('danah', meta('목소리: 단아'));
  check('앞머리에 적은 목소리로 담는다', read('danah.html').doc.cues.every((c) => c.voice?.name === '단아'));
  const quiet = make('quiet', meta('목소리: 없음'));
  check('앞머리에 "목소리: 없음"을 적으면 담지 않는다', quiet.code === 0 && read('quiet.html').doc.cues.every((c) => !c.voice) && !quiet.text.includes('목소리로 녹음해'), quiet.text);
  const turn = cli(['voice', at('kit.html'), '--voice', '단아', '--no-browser'], on);
  cli(['extract', at('kit.html'), '-o', at('kit.turn.md')]);
  check('voice --voice 단아는 묻지 않고 바꾸고, 원고에도 남긴다', turn.code === 0 && read('kit.html').doc.cues.every((c) => c.voice.name === '단아') && fs.readFileSync(at('kit.turn.md'), 'utf-8').includes('목소리: 단아'), turn.text);
  const lost = make('lost', ONE, {DOC_KIT_VOICE: at('없는폴더')});
  check('목소리 파일이 없어도 보고서는 만들고 까닭을 알린다', lost.code === 0 && read('lost.html').doc.cues.every((c) => !c.voice) && lost.text.includes('목소리 파일이 없습니다'), lost.text);
  // 키트가 손본 글을 엔진이 끝에서 어떻게 읽는지. 숫자는 엔진이 읽으므로 둘을 이어서 본다
  const house = fileURLToPath(new URL('../skill/html-doc-kit/assets/voice/', import.meta.url));
  const {loadVoice} = await import(pathToFileURL(path.join(house, 'voice.js')).href);
  const v = loadVoice(fs.readFileSync(path.join(house, 'voice.gguf')));
  for (const [a, b] of [['상담은 1588-0247로 합니다.', '상담은 일오팔팔 공이사칠로 합니다.'], ['1만 6,240명입니다.', '만 육천이백사십 명입니다.'], ['3대 과제와 버스 3대입니다.', '삼대 과제와 버스 세 대입니다.'], ['30대 직원입니다.', '삼십 대 직원입니다.'], ['3월 2일(월)에 엽니다.', '삼 월 이 일 월요일에 엽니다.'], ['09:00~18:00에 엽니다.', '아홉 시에서 십팔 시에 엽니다.'], ['235.1백만 원입니다.', '이억 삼천오백십만 원입니다.']]) {
    const {spoken} = v.speak(sayOf(a, {digits: true}), {voice: 'taegang'});
    check(`키트 목소리로 읽기: ${a}`, spoken === b, spoken);
  }
  // 직접 녹음을 담은 보고서에서 글을 고치면, 그 설명만 키트 목소리로 채우고 어느 것인지 알린다
  fs.copyFileSync(at('one.html'), at('mix.html'));
  cli(['extract', at('mix.html'), '-o', at('mix.body.md')]);
  fs.writeFileSync(at('mix.body.md'), swap(fs.readFileSync(at('mix.body.md'), 'utf-8'), '84명만 계속 일합니다', '84명만 남아 일합니다'));
  const mix = cli(['apply', at('mix.body.md'), at('mix.html'), '--no-browser'], on);
  const named = read('mix.html').doc.cues.map((c) => c.voice.name);
  check('다른 목소리와 섞이면 어느 설명인지 알린다', mix.code === 0 && named.filter((n) => n === '태강').length === 1 && named.includes('시험 목소리') && /설명 1개\(인원\).*나머지는/.test(mix.text), mix.text + named);
  // 브라우저로 줄이지 못하면 맥은 맥의 도구로, 다른 PC는 줄이지 않은 채로 담는다
  const alone = make('alone', ONE, {DOC_KIT_SHRINK: 'mac'});
  const w = read('alone.html');
  check('브라우저로 소리를 줄이지 못해도 담긴다', alone.code === 0 && w.doc.cues.every((c) => c.voice.mime === (process.platform === 'darwin' ? 'audio/mp4' : 'audio/wav') && w.audio[c.id]?.length > 5000), alone.text);
  // 줄이지 못한 녹음은 까닭과 크기를 알리고, 나중에 브라우저가 되는 곳에서 다시 읽지 않고 줄인다
  const fat = make('fat', ONE, {DOC_KIT_SHRINK: 'none'});
  const f0 = read('fat.html');
  check('소리를 줄이지 못하면 크기를 알린다', fat.code === 0 && f0.doc.cues.every((c) => c.voice.mime === 'audio/wav') && /녹음 \d+개를 줄이지 못했습니다\(문서에서 약 [\d.]+MB\)/.test(fat.text), fat.text);
  fs.copyFileSync(at('fat.html'), at('fat2.html'));
  const slim = make('fat', ONE);
  const f1 = read('fat.html');
  check('다시 만들면 담긴 녹음을 줄인다', slim.code === 0 && f1.doc.cues.every((c, i) => c.voice.mime === 'audio/webm' && f1.audio[c.id].length * 5 < f0.audio[c.id].length && Math.abs(c.voice.dur - f0.doc.cues[i].voice.dur) < 0.05 && c.voice.at.length === f0.doc.cues[i].voice.at.length) && !slim.text.includes('줄이지 못했습니다'), slim.text);
  const same = cli(['voice', at('fat2.html'), '--voice', '태강', '--no-browser'], on);
  check('voice로 같은 목소리를 골라도 줄인다', same.code === 0 && read('fat2.html').doc.cues.every((c) => c.voice.mime === 'audio/webm') && /담긴 녹음 \d+개를 줄였습니다/.test(same.text), same.text);
  const t = timesFrom('안은 3.5% 늘어', [{i: 0, n: 2, start: 0.1, end: 0.4}, {i: 3, n: 4, start: 0.5, end: 1.5}, {i: 8, n: 2, start: 1.6, end: 2}], '안은 삼 점 오 퍼센트 늘어', 2.2);
  check('숫자를 말로 푼 글에도 어절의 시각을 맞춘다', t.length === 16 && t[0] === 0.1 && t[3] === 0.5 && t[13] === 1.6 && t[15] === 2, t);
  // 설치: 목소리는 한곳에만 두고, 설치한 키트로 만들어도 담긴다. 지우면 함께 없어진다
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-voice-home-'));
  const env = {...on, DOC_KIT_HOME: home};
  const put = cli(['install', '--home', home, '--agents', 'claude,codex'], env);
  const spot = path.join(home, '.doc-kit', 'voice');
  check('목소리는 ~/.doc-kit/voice 한곳에만 깔린다', voiceState(spot).ok && fs.existsSync(path.join(spot, 'NOTICE')) && ['.claude', '.agents'].every((d) => !fs.existsSync(path.join(home, d, 'skills', 'html-doc-kit', 'assets', 'voice'))) && /정상 {2}보고서 목소리 태강·단아/.test(put.text), put.text);
  const bin = path.join(home, '.doc-kit', 'bin', 'doc-kit.mjs');
  const kit = (...a) => spawnSync('node', [bin, ...a], {encoding: 'utf-8', env: {...process.env, DOC_KIT_NO_UPDATE: '1', ...env}});
  const made = kit('build', at('kit.md'), '-o', at('home.html'), '--no-browser');
  check('설치한 키트로 만들어도 목소리가 담긴다', made.status === 0 && read('home.html').doc.cues.every((c) => c.voice?.name === '태강'), made.stdout + made.stderr);
  // 깔린 키트가 옛 버전이면 돌린 키트의 버전이 아니라 깔린 버전을 적는다
  const now = fs.readFileSync(bin, 'utf-8');
  fs.writeFileSync(bin, now.replace(/^var VERSION = "[\d.]+"/m, 'var VERSION = "1.0.0"'));
  const old = cli(['doctor', '--home', home], env).text;
  check('doctor는 깔린 파일의 버전을 적는다', /정상 {2}실행 파일 .*\(키트 1\.0\.0\)/.test(old) && old.includes('주의  지금 실행한 키트는'), old);
  fs.writeFileSync(bin, now);
  fs.writeFileSync(path.join(spot, 'voice.gguf'), 'x');
  check('목소리 파일이 깨지면 doctor가 알린다', /주의 {2}보고서 목소리.*온전하지 않습니다/.test(kit('doctor', '--home', home).stdout));
  kit('install', '--home', home, '--agents', 'claude');
  check('스킬에 목소리가 없는 채로 다시 설치하면 깨진 것을 정상이라 하지 않는다', !voiceState(spot).ok);
  cli(['install', '--home', home, '--agents', 'claude,codex'], env);
  check('받은 묶음으로 다시 설치하면 되살아난다', voiceState(spot).ok);
  cli(['uninstall', '--home', home], env);
  check('지우면 목소리도 함께 없어진다', !fs.existsSync(spot));
  fs.rmSync(home, {recursive: true, force: true});
}

// ── 7. 훅: 넘치거나 숫자가 어긋난 보고서는 끝날 때 모델에게 한 번 돌려보낸다 ──
// 저장소 안의 test/out은 앱 폴더로 판정되므로 저장소 밖에서 시험한다. 실제 설정은 건드리지 않는다
{
  const HK = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-report-hook-'));
  const proj = path.join(HK, 'proj');
  fs.mkdirSync(proj);
  const env = {...process.env, DOC_KIT_HOME: path.join(HK, 'home'), DOC_KIT_NO_UPDATE: '1'};
  const hook = (event, input) => spawnSync('node', [CLI, 'hook', 'claude', event], {encoding: 'utf-8', env, input: JSON.stringify(input)}).stdout;
  // 훅은 1.5초 앞에 바뀐 파일까지 살핀다. 앞 시험의 파일이 섞이지 않게 폴더를 따로 쓴다
  const turn = (id, from) => {
    const own = path.join(proj, id);
    fs.mkdirSync(own);
    const sid = {session_id: id, cwd: own};
    hook('prompt', {...sid, prompt: '정년 연장 의사결정 보고서를 HTML로 만들어줘'});
    const f = path.join(own, `${id}.html`);
    fs.writeFileSync(f, fs.readFileSync(at(from))); // Windows의 파일 복사는 옛 수정 시각을 옮겨 와 새 파일로 보이지 않는다
    hook('post', {...sid, tool_name: 'Bash', tool_input: {command: `node doc-kit.mjs build ${id}.md -o "${f}"`}});
    return JSON.parse(hook('stop', sid) || '{}');
  };
  const o = turn('long', 'long.html');
  check('훅: 한 쪽을 넘은 보고서를 돌려보낸다', o.decision === 'block' && /화면 1쪽이 한 장을 \d+px 넘음/.test(o.reason) && o.reason.includes('붙임') && !o.reason.includes('쪽을 나누세요'), o);
  const n = turn('num', 'num.html');
  check('훅: 숫자가 어긋난 보고서를 돌려보내고, 모르면 사용자에게 묻게 한다', n.decision === 'block' && n.reason.includes('236') && n.reason.includes('사용자에게 물어보세요'), n);
  const g = turn('good', 'full.html');
  check('훅: 맞는 보고서는 막지 않는다', !g.decision, g);
  fs.rmSync(HK, {recursive: true, force: true});
}

// ── 옛 키트가 깔린 PC에서도 보고서가 망가지지 않는다 ──
// 1.8.1까지의 키트는 이름을 모르는 <script>가 있으면 망가진 파일로 보고 일반 문서로 다시 만든다(배지·자동 보고·서면이 사라진다)
{
  const html = fs.readFileSync(at('one.html'), 'utf-8');
  const ids = [...html.replace(/(<script id="dk-kit-code">)[\s\S]*?<\/script>/, '$1</script>').matchAll(/<script\b([^>]*)>/g)].map((m) => /id="([^"]+)"/.exec(m[1])?.[1]);
  check('옛 판이 아는 이름의 스크립트만 쓴다', ids.join() === 'dk-book,dk-base,dk-kit-code', ids);
  // 저장소에 1.8.1 태그가 있으면 그 판의 명령줄로 직접 확인한다
  const old = spawnSync('git', ['show', 'v1.8.1:skill/html-doc-kit/scripts/doc-kit.mjs'], {cwd: path.join(here, '..'), encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024});
  if (old.status === 0) {
    fs.writeFileSync(at('old-kit.mjs'), old.stdout);
    for (const f of ['one', 'full']) {
      fs.copyFileSync(at(`${f}.html`), at('given.html'));
      const r = spawnSync(process.execPath, [at('old-kit.mjs'), 'ensure', at('given.html')], {encoding: 'utf-8', env: {...process.env, DOC_KIT_NO_UPDATE: '1'}});
      check(`1.8.1의 ensure가 새 판 보고서를 건드리지 않는다: ${f}`, fs.readFileSync(at('given.html'), 'utf-8') === fs.readFileSync(at(`${f}.html`), 'utf-8') && /건드리지 않았습니다/.test(r.stdout + r.stderr), r.stdout + r.stderr);
    }
  }
}

// ── 7-1. 글꼴 짝: 담는 글꼴의 글자마다 폭이 한글이 계산하는 함초롬돋움의 폭과 같다 ──
// 줄이 깨지기 쉬운 글자를 모은 글: 기호 옆 어절, 숫자 안의 쉼표, 굵게가 걸친 어절, 한자·그리스 문자, 풀어 쓴 자모, 보이지 않는 글자
const HARD = [
  '운영 시간 확대(2안)로 이용자의 **약 38%**가 퇴근 뒤에도 방문하고 처리 비율은 12.5%p까지 증가/감소하며 예산은 3,415만 원(연 1,234.5억)으로 한다.',
  '재고용·정년연장→인건비 절감을 “검토”하고 ‘확보’한 「고령자고용법」의 제3조~제5조를 ※준용하되 2027~2031년에는 甲(기관)과 α값의 ±3%p 안에서 조정한다.',
  '**무인발급기(4대)**를 현관 앞 12㎡에 놓고 9:00~21:00에 24시간/7일 돌리며 AI·SW로 민원 74,400건(62%)을 나누어 처리하고 야간근무자의 부담을 1/2로 줄인다.',
];
{
  const read = (ttf) => {
    const at2 = {};
    for (let i = 0; i < ttf.readUInt16BE(4); i++) at2[ttf.toString('latin1', 12 + i * 16, 16 + i * 16)] = ttf.readUInt32BE(20 + i * 16);
    const many = ttf.readUInt16BE(at2.hhea + 34);
    const cmap = charMap(ttf.subarray(at2.cmap));
    return {cmap, w: (c) => ttf.readUInt16BE(at2.hmtx + Math.min(cmap.get(c), many - 1) * 4) / ttf.readUInt16BE(at2.head + 18)};
  };
  for (const weight of [400, 700]) {
    const f = read(fitWidths(ttfOf(weight)));
    const all = [...f.cmap.keys()].filter((c) => RANGES.some(([a, z]) => c >= a && c <= z));
    const bad = all.filter((c) => emOf(c) !== null && Math.abs(f.w(c) - emOf(c)) > 0.00051);
    check(`글꼴 ${weight}: 글자 ${all.length.toLocaleString()}개의 폭이 한글 파일의 글꼴과 같다`, all.length > 13000 && !bad.length && all.filter((c) => emOf(c) === null).length < 20, bad.slice(0, 20).map((c) => [String.fromCodePoint(c), f.w(c), emOf(c)]));
  }
  check('한글·한자·가나는 0.92em, 숫자는 0.52em이고 굵은 글자도 같다', ['가', '힣', 'ㄱ', '甲', 'カ'].every((c) => emOf(c.codePointAt(0)) === 0.92) && emOf(0x31) === 0.52 && emOf(0x26bd) === null, ['가', '甲', '1'].map((c) => emOf(c.codePointAt(0))));
  const tied = (s) => keep(rich(s)).match(/<span class="r-w">.*?<\/span>(?=[ <]|$)/g)?.map((x) => x.replace(/<[^>]+>/g, '')) || [];
  check('기호 옆에서 끊길 수 있는 어절만 묶는다', tied('시간 확대(2안)로 “검토”하는 3,415만 원(연 한다. 끝(가)').join('|') === '확대(2안)로|“검토”하는|3,415만 원(연|끝(가)', tied('시간 확대(2안)로 “검토”하는 3,415만 원(연 한다. 끝(가)'));
  // 금액과 '원'은 한 줄에 둔다
  const won = ['16개소에 40백만 원씩 쓰고', '(기준 200백만 원)가 오르면', '**235백만 원을 넘으면** 초과', '모두 **3,200백만** 원으로 하고', '1.5만 원·2만 원이다'];
  check("금액과 '원'을 한 어절로 묶는다", won.map((s) => tied(s).join('|')).join('/') === '40백만 원씩/200백만 원)가/235백만 원을/3,200백만 원으로/1.5만 원·2만 원이다', won.map(tied));
  check("금액이 아니거나 칸보다 길면 '원'을 묶지 않는다", !tied('32개소 원격 감시, 백만 원 단위').length && !/원/.test(/r-w.*?<\/span>/.exec(keep('12,345백만 원으로', 6))[0]) && glue('12,345백만 원으로', 6) === '12,345백만 원으로' && glue('12,345백만 원으로').includes('\u00a0'), tied('32개소 원격 감시, 백만 원 단위'));
  check("묶은 금액은 다시 묶어도 그대로고 원고로 돌아온다", won.every((s) => keep(keep(rich(s))) === keep(rich(s)) && mdOf(parseHtml(`<p>${keep(rich(s))}</p>`).childNodes[0].childNodes[1]) === s), won.map((s) => keep(rich(s))));
  check("쪽을 셀 때도 금액과 '원'을 함께 넘긴다", lineCount('가나다라 40백만 원씩 마바사아자', 10, 85, {slack: 0}) === 3 && lineCount('가나다라 40백만 단위 마바사아자', 10, 85, {slack: 0}) === 2 && lineCount('가나다라 <u>**40백만**</u> 원씩 마바사아자', 10, 85, {slack: 0}) === 3);
  const md = (html) => mdOf(parseHtml(`<p>${html}</p>`).childNodes[0].childNodes[1]);
  const back = [...HARD, '**약 70%**로 하고 <u>가 나(다)</u>라 한다', '<a href="https://a.kr/b">규정 제3조(목적)</a>에 따라'].map((s) => [s, md(keep(rich(s)))]);
  check('묶은 흔적은 원고로 돌아오지 않는다', back.every(([a, z]) => a === z), back.filter(([a, z]) => a !== z));
  check('다시 묶어도 그대로다', HARD.every((s) => keep(keep(rich(s))) === keep(rich(s))));
  check('줄보다 긴 어절은 묶지 않는다', !/r-w/.test(keep('주소는 https://www.example.go.kr/board/notice/view.do?seq=1234567890&page=12 이다')));
  check('보이지 않는 글자와 풀어 쓴 자모를 정리한다', clean('\ufeff가\u200b나\u00ad다\u00a0라 ' + '한글'.normalize('NFD') + ' 5\u03bcm') === '가나다 라 한글 5\u00b5m', clean('한글'.normalize('NFD')));

  const md2 = `---\n종류: 의사결정 보고서\n형식: 풀버전\n대본: 없음\n부서: 시험처\n날짜: 2026. 11. 16.\n---\n\n# 줄 바꿈 시험\n\n## 시험(1)\n\n### 절\n\n${Array.from({length: 24}, (_, i) => { const s = `${'가나다라마바사 '.repeat(i % 8).slice(0, i)}${HARD[i % 3]}`; return `- ${s}\n  = ${s}`; }).join('\n')}\n`;
  fs.writeFileSync(at('lines.md'), md2);
  const made = cli(['build', at('lines.md'), '-o', at('lines.html')]);
  check('줄이 깨지기 쉬운 원고도 만들어진다', made.code === 0 && !/줄이 달라질 수 있는 글자/.test(made.text), made.text);
  fs.writeFileSync(at('odd.md'), md2.replace('운영 시간', '운영 😀 시간'));
  check('폭을 맞출 수 없는 글자는 만들 때 알려 준다', /줄이 달라질 수 있는 글자가 있습니다: 😀/.test(cli(['build', at('odd.md'), '-o', at('odd.html')]).text));
}

// ── 쪽 나누기: 거의 빈 쪽을 만들지 않는다 ──
{
  const items = (n, w) => Array.from({length: n}, (_, i) => `- ${w} ${i + 1}번째 항목 확인\n  = ${w} ${i + 1}번째 항목을 확인한다.`).join('\n');
  const head = '---\n종류: 의사결정 보고서\n형식: 풀버전\n대본: 없음\n부서: 시험처\n날짜: 2026. 11. 16.\n---\n\n# 쪽 나누기 시험\n\n';
  const table = (n) => `::: 표 {제목="정류장별 승차" 단위="건"}\n| 정류장 | 아침 | 저녁 |\n| --- | --- | --- |\n${Array.from({length: n}, (_, i) => `| 정류장${i + 1} | ${i + 1} | ${i + 2} |`).join('\n')}\n:::`;
  const pagesOf = (md, v) => layout(parse(md)).pages.filter((p) => p.view === v && !/r-cover|r-tocp/.test(p.html)).map((p) => p.html);
  const count = (h, w) => (h.match(new RegExp(`${w} \\d+번째`, 'g')) || []).length;
  const rowsIn = (h) => [...h.matchAll(/<tr><th[^>]*>(?:<span[^>]*>)?정류장(\d+)/g)].map((m) => +m[1]);
  for (const [v, name] of [['screen', '화면형'], ['paper', '서면형']]) {
    const hold = count(pagesOf(`${head}## 첫 장\n\n### 절\n\n${items(60, '앞장')}\n`, v)[0], '앞장'); // 한 쪽에 드는 항목 수
    const lone = [];
    for (let n = 2; n <= hold; n++) {
      const list = pagesOf(`${head}## 첫 장\n\n### 절\n\n${items(n, '앞장')}\n\n## 짧은 장\n\n### 절\n\n${items(2, '짧은')}\n\n## 긴 장\n\n### 절\n\n${items(hold, '뒷장')}\n`, v);
      const on = list.findIndex((h) => count(h, '짧은'));
      if (n + 6 <= hold && on) lone.push(n);
      if (list.some((h) => count(h, '뒷장') && count(h, '짧은'))) lone.push(`긴 장 ${n}`);
    }
    check(`${name}: 짧은 장은 앞 쪽의 남은 자리에 들면 이어 두고, 긴 장은 새 쪽에서 연다`, hold > 15 && !lone.length, {hold, lone});
    const odd = [];
    for (let n = 1; n <= hold; n += 2) {
      const list = pagesOf(`${head}## 첫 장\n\n### 절\n\n${items(n, '앞장')}\n\n${table(44)}\n`, v);
      const cut = list.map(rowsIn).filter((x) => x.length);
      const here = rowsIn(list[0]).length;
      if (cut.flat().join() !== Array.from({length: 44}, (_, i) => i + 1).join()) odd.push([n, '줄이 빠지거나 겹침', cut.flat().length]);
      if (n + 9 <= hold ? here < 3 : here && here < 3) odd.push([n, '첫 쪽에 든 줄', here]);
      if (list.some((h) => /<table/.test(h) && !/<thead>/.test(h))) odd.push([n, '머리 없음']);
    }
    check(`${name}: 한 쪽을 넘는 표는 앞 쪽의 남은 자리부터 채우고, 세 줄도 못 들면 새 쪽에서 연다`, !odd.length, odd);
    const whole = pagesOf(`${head}## 첫 장\n\n### 절\n\n${items(Math.ceil(hold * 0.7), '앞장')}\n\n${table(v === 'screen' ? 21 : 20)}\n`, v).map(rowsIn).filter((x) => x.length);
    // 표의 마지막 한두 줄만 남은 쪽이 없어야 한다. 한글 파일도 같은 여백을 쓰게 표에 적어 둔다
    const tail = [];
    for (let n = 24; n <= 52; n++) {
      const list = pagesOf(`${head}## 첫 장\n\n### 절\n\n${items(1, '앞장')}\n\n${table(n)}\n`, v);
      const cut = list.map(rowsIn).filter((x) => x.length);
      if (cut.length > 1 && cut.at(-1).length < 3) tail.push([n, cut.map((x) => x.length)]);
      if (cut.flat().length !== n) tail.push([n, '줄이 빠짐']);
      if (new Set(list.join('').match(/<table class="r-tb[^>]*>/g).map((x) => /--cell:[\d.]+px/.exec(x)?.[0] || '')).size > 1) tail.push([n, '조각마다 여백이 다름']);
    }
    check(`${name}: 표의 마지막 한두 줄만 다음 쪽에 남지 않는다`, !tail.length, tail);
    check(`${name}: 한 쪽에 드는 표는 나누지 않는다`, whole.length === 1, whole.map((x) => x.length));
  }
}

// ── 목표의 방향과 표의 열 폭 ──
{
  const doc = (aim, names = ['현행 유지', '1안', '2안'], v = [47, 4, 12], more = '') => parse(`---\n종류: 의사결정 보고서\n부서: 시험처\n날짜: 2026. 11. 16.\n---\n\n# 목표 시험\n\n> 요약\n= 요약이다.\n\n## 대안검토\n\n- 목표는 10, 80임\n  = 목표는 10과 80이다.\n\n::: 표 {#tb 제목="견주기" 단위="분"}\n| 구분 | ${names.join(' | ')} |\n|${' --- |'.repeat(names.length + 1)}\n| 값 | ${v.join(' | ')} |\n:::\n\n::: 도식 {#g 종류=막대 자료=tb 행=값 목표="${aim}" 단위=분 제목="견주기" ${more}}\n:::\n\n::: 결정 {물음="정해 주시겠습니까"}\n- 1안\n- 2안\n:::\n`);
  const said = (d) => {
    const x = itemsOf(d).find((y) => y.t === 'fig');
    return draw(x.spec, still(modelSource(d), x, 262)).replace(/<[^>]+>/g, '|').split('|').filter(Boolean).join(' ');
  };
  const n = (s, w) => s.split(w).length - 1;
  const s1 = said(doc('10'));
  check('적을수록 좋은 목표는 넘은 막대만 "목표 초과"로 적는다(현행 47분, 목표 10분)', n(s1, '목표 초과') === 2 && !s1.includes('미달') && s1.includes('목표 10분'), s1);
  const s2 = said(doc('80', undefined, [40, 90, 70]));
  check('많을수록 좋은 목표는 못 미친 막대만 "목표 미달"로 적는다(현행 40, 목표 80)', n(s2, '목표 미달') === 2 && !s2.includes('초과'), s2);
  const s3 = [said(doc('10 이하', ['가안', '나안'], [4, 12])), said(doc('10분 이내', ['가안', '나안'], [4, 12])), said(doc('10 이상', ['가안', '나안'], [4, 12]))];
  check('목표에 이하·이내·이상을 적으면 그대로 따른다', n(s3[0], '목표 초과') === 1 && n(s3[1], '목표 초과') === 1 && n(s3[2], '목표 미달') === 1 && !(s3[0] + s3[1]).includes('미달') && !doc('10 이하').errors.some((x) => /목표|막대|도식/.test(x)), [...s3, doc('10 이하').errors]);
  const s4 = said(doc('10', undefined, [47, 4, 12], '강조=1안'));
  check('목표보다 적어서 좋은 안은 "적음"으로 적는다', s4.includes('목표보다 6분 적음') && !s4.includes('모자람'), s4);
  const ask = (d) => advise(d).filter((x) => x.includes('적을수록 좋은 목표'));
  check('방향을 알 수 없는 목표에 못 미친다고 그릴 때는 물어본다', ask(doc('10', ['가안', '나안'], [4, 12])).length === 1 && !ask(doc('10')).length && !ask(doc('10 이상', ['가안', '나안'], [4, 12])).length, ask(doc('10', ['가안', '나안'], [4, 12])));
  // 모든 칸이 한 줄에 드는 표는 한 열만 넓어지지 않는다
  const wide = parse(`---\n종류: 의사결정 보고서\n형식: 풀버전\n대본: 없음\n부서: 시험처\n날짜: 2026. 11. 16.\n---\n\n# 열 폭 시험\n\n## 시험\n\n### 절\n\n- 항목\n  = 항목이다.\n\n::: 표 {제목="대책"}\n| 구분 | 자동차단 | 내비게이션 연계 | 전광판 | 배수펌프 |\n| --- | --- | --- | --- | --- |\n| 응답자 | 852 | 696 | 528 | 468 |\n:::\n`);
  const w = layout(wide).pages.flatMap((p) => [...p.html.matchAll(/<colgroup>(.*?)<\/colgroup>/g)].map((m) => [...m[1].matchAll(/width:([\d.]+)/g)].map((x) => +x[1])));
  check('칸이 모두 한 줄에 드는 표는 열 폭을 고르게 나눈다', w.length === 2 && w.every((x) => Math.max(...x) < 32 && Math.min(...x) > 12 && Math.abs(x.reduce((a, b) => a + b) - 100) < 0.1), w);
}

// ── 20쪽 보고서에서 나온 결함 ──
{
  const head = (form) => `---\n종류: 의사결정 보고서\n형식: ${form}\n부서: 시험처\n날짜: 2026. 11. 16.\n---\n\n# 긴 보고서 시험\n\n${form === '1쪽' ? '> 요약\n= 요약이다.\n\n' : ''}`;
  const texts = (d, want, k = {}) => {
    const x = itemsOf(d).find((y) => y.t === 'fig' && y.id === want) || d.cues.find((c) => c.id === want);
    const out = draw(x.spec, {...still(modelSource(d), x, 262), ...k});
    return [...out.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)/g)].map((m) => ({x: +m[1], y: +m[2], z: +m[3], t: m[4]}));
  };
  // 합계 칸은 막대로 세우지 않는다. 0은 단위 없이 큰 단위를 붙이지 않는다
  const sum = parse(`${head('풀버전')}## 예산\n\n### 연도별\n\n- 모두 60백만 원\n  = 모두 60백만 원이다.\n\n::: 표 {#yr 제목="연도별" 단위="백만 원"}\n| 구분 | 2027 | 2028 | 2029 | 합계 |\n| --- | --- | --- | --- | --- |\n| 설치비 | 0 | 20 | 40 | 60 |\n:::\n\n::: 도식 {#g 종류=막대 자료=yr 행=설치비 단위="백만 원" 제목="연도별"}\n:::\n\n::: 도식 {#h 종류=막대 자료=yr 행=설치비 강조=합계 단위="백만 원" 제목="합계까지"}\n:::\n`);
  const [g, h] = ['g', 'h'].map((id) => texts(sum, id).map((x) => x.t).join('|'));
  check('막대는 합계 칸을 빼고 그리고, 강조한 합계는 그린다', /2027/.test(g) && /2029/.test(g) && !/합계|60/.test(g) && /합계/.test(h) && /60/.test(h), {g, h});
  // 강조가 없는 막대는 한도를 넘은 값마다 '초과'만 붙는다. 넘은 폭이 달라도 값과 '초과'의 간격은 같다
  const far = parse(`${head('풀버전')}## 비교\n\n### 비용\n\n- 예산은 11,000백만 원\n  = 예산은 11,000백만 원이다.\n\n::: 표 {#cost 제목="비용" 단위="백만 원"}\n| 구분 | 현행 | 1안 동시 설치 | 2안 단계 설치 | 3안 민간 임차 |\n| --- | --- | --- | --- | --- |\n| 비용 | 0 | 13,000 | 9,880 | 11,944 |\n:::\n\n::: 도식 {#g3 종류=막대 자료=cost 행=비용 한도=11000 한도이름=예산 단위="백만 원" 제목="비용"}\n:::\n`);
  const marks = texts(far, 'g3');
  const gaps = marks.filter((x) => x.t === '예산 초과').map((x) => Math.round(x.y - marks.find((m) => Math.abs(m.x - x.x) < 1 && /백만/.test(m.t)).y));
  check('한도를 넘은 막대마다 값과 초과 사이의 간격이 같다', gaps.length === 2 && gaps[0] === gaps[1], {gaps, marks});
  check("값이 0이면 '0백만 원'이 아니라 0으로 적는다", /(^|\|)0(\||$)/.test(g) && !/(^|\|)0백만/.test(g), g);
  // 조절바: 9.6건처럼 정수 사이의 경계까지 밀 수 있고, 나뉘지 않는 물건은 1씩 움직인다
  const knob = (more) => {
    const d = parse(`${head('1쪽')}## 대안검토\n\n- 한도 120\n  = 한도는 120이다.\n\n::: 표 {#tb 제목="비용" 단위="백만 원"}\n| 구분 | 현행 | 1안 |\n| --- | --- | --- |\n| 비용 | 0 | 100 |\n:::\n\n::: 대본\n### 경계 {도식=막대 자료=tb 행=비용 강조=1안 한도=120 단위="백만 원" ${more} 제목="경계"}\n자막: 비용은 100백만 원입니다.\n:::\n`);
    const c = d.cues[0];
    return knobOf(c.spec, still(modelSource(d), c, 262));
  };
  const k1 = knob('바꿀값="연평균 침수" 바꿀단위=건 기준=8 범위="4~16"');
  const k2 = knob('바꿀값="설치 개소" 바꿀단위=개소 기준=8 범위="4~16"');
  check('경계가 정수 사이에 있으면 0.1씩 움직이고, 기준값이 눈금 위에 있다', k1.step === 0.1 && Math.abs((k1.base - k1.lo) / k1.step - Math.round((k1.base - k1.lo) / k1.step)) < 1e-6 && k2.base === 8, [k1.step, k2.step]);
  // 21조각이면 줄이라고 권한다
  const many = (n) => advise(parse(`${head('풀버전')}## 장\n\n### 절\n\n- 항목 {#a}\n  = 항목이다.\n\n::: 대본\n${Array.from({length: n}, (_, i) => `### 조각${i + 1} {도식=핵심 말="하나" 제목="하나"}\n자막: [@a][!말]항목을 봅니다.`).join('\n\n')}\n:::\n`)).filter((x) => /\d+조각/.test(x));
  check('자동 보고가 20조각을 넘으면 권함으로 알린다', !many(20).length && many(21).length === 1, [many(20), many(21)]);
  // 서면 문장이 괄호로 끝나도 문장의 끝으로 본다
  const end = (w) => parse(`${head('풀버전')}## 장\n\n### 절\n\n- 조사함\n  = ${w}\n`);
  const plain = [end('운전자를 조사하였다(2026년 10월).'), end('운전자를 조사하였다.(붙임 1 참고)'), end('운전자를 조사하였다.')].map((d) => [...d.errors, ...advise(d)].filter((x) => /조사/.test(x) && /서면|문장/.test(x)));
  check('괄호로 끝나는 서면 문장을 끝맺지 않은 문장으로 보지 않는다', plain.every((x) => !x.length), plain);
  // 붙임에 항목이 하나뿐이면 번호를 붙이지 않고, 표의 단위는 기준과 구별된다
  const one = layout(parse(`${head('풀버전')}## 장\n\n### 절\n\n- 가 항목\n  = 가 항목이다.\n- 나 항목\n  = 나 항목이다.\n\n::: 붙임 {#x 제목="계산"}\n- 하나뿐인 설명\n  = 하나뿐인 설명이다.\n\n::: 표 {제목="비용" 기준="5년 합계" 단위="백만 원"}\n| 구분 | 1안 |\n| --- | --- |\n| 비용 | 10 |\n:::\n:::\n`)).pages;
  const attp = one.filter((p) => p.view === 'paper' && /하나뿐인/.test(p.html)).map((p) => p.html.replace(/<[^>]+>/g, '')).join('');
  check('붙임의 하나뿐인 항목에는 번호가 없고, 단위에는 "단위:"가 붙는다', /하나뿐인 설명이다/.test(attp) && !/[1가][.)]\s*하나뿐인/.test(attp) && attp.includes('(5년 합계, 단위: 백만 원)'), attp.slice(0, 300));
  // 표를 고치면 다른 표의 같은 이름 칸, 근거, 도식의 한도에 남은 옛 숫자도 알린다. 요약이 없는 풀버전에서도
  const md = `${head('풀버전')}## 대안검토\n\n### 비교\n\n- 2안 비용은 9,880백만 원 {#a}\n  = 2안의 비용은 9,880백만 원이다.\n  ~ 계산: 7,440 + 2,440 = 9,880백만 원\n\n::: 표 {#cmp 제목="비교" 단위="백만 원"}\n| 구분 | 1안 | 2안 |\n| --- | --- | --- |\n| 추가 비용 | 13,000 | 9,880 |\n:::\n\n::: 도식 {#g 종류=막대 자료=cmp 행="추가 비용" 강조=1안 한도="9,880" 한도이름="2안 비용" 단위="백만 원" 제목="그림"}\n:::\n\n::: 붙임 {#x 제목="계산"}\n::: 표 {#y 제목="합계" 단위="백만 원"}\n| 구분 | 1안 | 2안 |\n| --- | --- | --- |\n| 10년 합계 | 13,000 | 9,880 |\n:::\n:::\n\n::: 대본\n### 비용 {도식=막대 자료=cmp 행="추가 비용" 강조=2안 단위="백만 원" 제목="비용"}\n자막: [@cmp-1-2][!솟음]비용은 9,880백만 원입니다.\n:::\n`;
  const d = parse(md);
  tablesOf(d).find((t) => t.id === 'cmp').rows[1][2] = '9,890';
  const left = leftovers(d, {'cmp-1-2': '9,880'});
  const kinds = [left.some((o) => o.id === 'a' && o.k === 's'), left.some((o) => o.id === 'a' && o.k === 'w'), left.some((o) => o.of === '근거'), left.some((o) => o.of === '도식'), left.some((o) => o.cell === 'y-1-2'), left.some((o) => o.cue === '비용')];
  check('표를 고치면 본문·서면·근거·도식·다른 표·자막에 남은 옛 숫자를 자리마다 알린다', !d.sum && kinds.every(Boolean) && new Set(left.map((o) => JSON.stringify(o))).size === left.length, {kinds, left: left.map((o) => o.m)});
  // 몇 px이 모자란 표는 칸 여백을 줄여 앞쪽에 담는다
  const lines = (n) => Array.from({length: n}, (_, i) => `- ${i + 1}번째 항목 확인\n  = ${i + 1}번째 항목을 확인한다.`).join('\n');
  const small = (n) => `::: 표 {#t 제목="승차" 단위="건"}\n| 정류장 | 아침 |\n| --- | --- |\n${Array.from({length: n}, (_, i) => `| 정류장${i + 1} | ${i + 1} |`).join('\n')}\n:::`;
  let slim = 0;
  const broken = [];
  for (let n = 3; n <= 20; n++) for (const v of ['screen', 'paper']) {
    const list = layout(parse(`${head('풀버전')}## 장\n\n### 절\n\n${lines(n)}\n\n${small(8)}\n`)).pages.filter((p) => p.view === v && /<table class="r-tb/.test(p.html));
    if (list.length !== 1) broken.push([v, n]);
    if (/--cell/.test(list[0].html) && ++slim && !/1번째 항목/.test(list[0].html)) broken.push([v, n, '새 쪽인데 줄임']);
  }
  // 한 쪽에 드는 표는 새 쪽으로 보낸다. 다만 통째로 보내면 앞쪽이 절반 넘게 비는 표는 줄 사이에서 나눈다
  const whole = [];
  for (let n = 14; n <= 22; n++) for (const lead of [1, 3, 6, 9, 12, 15, 18, 21]) for (const v of ['screen', 'paper']) {
    const all = layout(parse(`${head('풀버전')}## 장\n\n### 절\n\n${lines(lead)}\n\n${small(n)}\n\n${lines(2)}\n`)).pages.filter((p) => p.view === v);
    const list = all.filter((p) => /<table class="r-tb/.test(p.html));
    whole.push({v, n, lead, rows: list.map((p) => (p.html.match(/<tr/g) || []).length - 1), moved: !/번째 항목/.test(list[0].html.split('<table class="r-tb')[0])});
  }
  const parted = whole.filter((x) => x.rows.length > 1);
  // 항목 열둘이면 앞쪽이 절반 넘게 차고, 아홉이면 절반이 빈다
  const odd = [...parted.filter((x) => x.lead >= 12 || Math.min(...x.rows) < 3), ...whole.filter((x) => x.moved && x.lead <= 9 && x.n >= 21)];
  check('한 쪽에 드는 표는 통째로 옮기면 앞쪽이 절반 넘게 비는 때만 나눈다', !odd.length && parted.length > 0 && whole.some((x) => x.moved), odd);
  check('짧은 표는 나누지 않고, 앞쪽에 몇 px이 모자랄 때만 칸 여백을 줄인다', slim > 0 && slim < 14 && !broken.length, {slim, broken});
  // 사람 그림: 앞의 수가 다 사라진 뒤에 새 수가 나온다
  const folk = parse(`${head('1쪽')}## 배경\n\n- 100명 가운데 64명\n  = 100명 가운데 64명이다.\n\n::: 대본\n### 이용자 {도식=사람 전체=100 남음=64 전체말="운전자를 100명으로 보면" 남음말="미리 알지 못함" 제목="셋 가운데 둘"}\n자막: 100명 가운데 64명입니다.\n:::\n`);
  const both = [0.2, 0.35, 0.5, 0.65, 0.8].filter((q) => {
    const t = texts(folk, '이용자', {done: false, p: (k) => (k === '!남음' ? q : 1)}).filter((x) => x.y === 58).map((x) => x.t);
    return t.length > 1;
  });
  check('사람 그림의 앞 수와 새 수가 겹쳐 나오지 않는다', !both.length, both);
  // 한 줄이 한 쪽보다 긴 표는 나눌 수 없으니 완성이라고 하지 않는다
  const tall = `${head('풀버전').replace('부서:', '대본: 없음\n부서:')}## 장\n\n### 절\n\n- 항목\n  = 항목이다.\n\n::: 표 {제목="조건"}\n| 구분 | 내용 |\n| --- | --- |\n| 조건 | ${Array.from({length: 60}, (_, i) => `조건 ${i + 1}은 현장을 확인한 뒤 담당자가 적어 넣고 다시 살펴봄`).join('<br>')} |\n:::\n`;
  fs.writeFileSync(at('tall.md'), tall);
  cli(['build', at('tall.md'), '-o', at('tall.html')]);
  const c = cli(['check', at('tall.html')]);
  check('한 줄이 한 쪽보다 긴 표는 check가 실패로 알리고 줄을 나누라고 한다', c.code === 1 && /C7/.test(c.text) && c.text.includes('여러 줄로 나누세요'), c.text.slice(0, 300));
}

// ── 모든 본보기의 그림을 폭, 말하는 순간, 바꿔 본 값마다 그려 본다. 한 갈래만 깨져도 그림이 통째로 사라진다 ──
{
  const guide = (f) => /```markdown\n([\s\S]*?)\n```/.exec(fs.readFileSync(path.join(here, '..', 'skill/html-doc-kit/references', f), 'utf-8'));
  const docs = {one: ONE, full: FULL, '지침 1쪽': guide('decision-report.md')?.[1] ?? '', '지침 풀버전': fs.readFileSync(path.join(here, '..', 'skill/html-doc-kit/references/decision-report-full.md'), 'utf-8').replace(/^[\s\S]*?```markdown\n/, '').replace(/\n```[\s\S]*$/, '')};
  // 안의 수와 한도의 자리를 달리해 막대의 모든 갈래를 지난다: 안 2~4개, 한도보다 크고 작고 같음, 바꿔 보기
  for (const [k, v] of Object.entries({둘: [40, 100], 셋: [80.5, 378.7, 176.7], 넷: [0, 13000, 9880, 11944]})) for (const [aim, L] of [['한도', Math.max(...v) * 0.6], ['한도', Math.max(...v)], ['한도', Math.max(...v) * 1.2], ['목표', Math.max(...v) * 0.5], ['목표', `${Math.max(...v) * 0.5} 이하`]]) for (const more of ['', ' 바꿀값="단가" 기준=10 범위="5~15"', ' 곁="인원" 곁말="명 근무"']) {
    const names = ['현행', '1안', '2안', '3안'].slice(0, v.length);
    docs[`${k} ${aim} ${L}${more}`] = `---\n종류: 의사결정 보고서\n부서: 시험처\n날짜: 2026. 11. 16.\n---\n\n# 그림 시험\n\n> 요약\n= 요약이다.\n\n## 대안검토\n\n- 항목\n  = 항목이다.\n\n::: 표 {#tb 제목="비교" 단위="억 원"}\n| 구분 | ${names.join(' | ')} |\n|${' --- |'.repeat(names.length + 1)}\n| 비용 | ${v.join(' | ')} |\n| 인원 | ${v.map((_, i) => 84 + i * 90).join(' | ')} |\n:::\n\n::: 대본\n${names.map((n) => `### ${n} {도식=막대 자료=tb 행=비용 강조=${n} ${aim}="${L}" 단위=억${more} 제목="${n}"}\n자막: 비용입니다.`).join('\n\n')}\n:::\n`;
  }
  const bad = [];
  let drawn = 0;
  const say = console.error;
  console.error = (e) => bad.push(String(e?.stack || e).split('\n').slice(0, 2).join(' '));
  for (const [name, md] of Object.entries(docs)) {
    const d = parse(md);
    const src = modelSource(d);
    for (const x of [...d.cues, ...itemsOf(d).filter((y) => y.t === 'fig')]) for (const [W, H] of [[732, 440], [732, 262], [470, 400]]) {
      const knob = x.spec.kind === '막대' && knobOf(x.spec, {...still(src, x, H), W});
      // 말하는 동안(q)과 손으로 만지는 동안(r). 칸을 짚는 말이 있을 때와 없을 때
      const moves = [0, 0.3, 0.6, 0.9, 1].flatMap((q) => [() => undefined, (n, i = 0) => 1 + i * 2].map((nth) => ({p: () => q, nth, gap: () => 1, done: q === 1, still: false, st: {r: null, L: null}})));
      const turns = knob ? [knob.lo, knob.base, knob.hi].map((r) => ({nth: () => undefined, still: false, st: {r, L: null, k: undefined, live: true}})) : [];
      for (const more of [{}, ...moves, ...turns]) {
        const out = draw(x.spec, {...still(src, x, H), W, ...more});
        drawn++;
        if (/그리지 못했습니다|NaN|undefined|Infinity/.test(out)) bad.push(`${name} ${x.id} ${W}: ${/그리지 못했습니다|NaN|undefined|Infinity/.exec(out)[0]}`);
      }
    }
  }
  console.error = say;
  check(`모든 갈래의 그림이 오류 없이 그려진다(${drawn}장)`, drawn > 3000 && !bad.length, [...new Set(bad)].slice(0, 6));
  const paper = layout(parse(FULL)).pages.filter((p) => p.view === 'paper').map((p) => p.html).join('');
  // 서면형은 도식만 색을 쓴다. 두 모습의 그림은 같은 색이다
  const hues = (html) => [...new Set((html.match(/<svg[\s\S]*?<\/svg>/g) || []).join('').match(/#[0-9A-Fa-f]{6}\b/g))].sort().join();
  const seen = layout(parse(FULL)).pages.filter((p) => p.view === 'screen').map((p) => p.html).join('');
  check('서면형의 도식은 화면형과 같은 색이고, 그림 밖에는 색을 적지 않는다', /1F5FA8/i.test(hues(paper)) && hues(paper) === hues(seen) && !/#[0-9A-Fa-f]{6}\b/.test(paper.replace(/<svg[\s\S]*?<\/svg>/g, '')), {paper: hues(paper), seen: hues(seen)});
}

// ── 8. 브라우저 ──
const b = await open(1440, 810);
const HELP = `const $=(s)=>document.querySelector(s),$$=(s)=>[...document.querySelectorAll(s)],R=dkReport,K=dkKit,w=(ms)=>new Promise(r=>setTimeout(r,ms));const side=$('.r-side');const bd=(i)=>$$('.r-scr .r-bd')[i];`;
// 고친 채로 쪽을 옮기면 브라우저가 묻는다. 시험에서는 그대로 나간다
const leave = setInterval(() => {
  if (!b.events.some((e, i) => e.method === 'Page.javascriptDialogOpening' && !e.done && (b.events[i].done = true))) return;
  b.send('Page.handleJavaScriptDialog', {accept: true}).catch(() => {});
}, 100);
const js = async (code) => {
  try {
    return await b.ev(`(async()=>{${HELP}${code}})()`);
  } catch (e) {
    return {error: e.message.slice(0, 400)};
  }
};
// 화면 글꼴의 가장자리 다듬기를 끈 Windows에서는 크롬이 글자마다 폭을 픽셀로 반올림한다(font_platform_data_win.cc). 그러면 크기마다 글줄 폭의 비율이 달라진다
const rounds = () => js(`const p=$('.dk-page.dk-active'),k=[13,13.5,14.5,15,16,17.3,18.7,20].map(px=>{const s=document.createElement('span');s.style.cssText='position:absolute;white-space:pre;font-size:'+px+'px';s.textContent='가'.repeat(40);p.append(s);const n=s.getBoundingClientRect().width/px/40;s.remove();return n});return Math.max(...k)/Math.min(...k)>1.005`);
const size = (width, height) => b.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
const go = async (f = at('one.html'), width = 1440, height = 810) => {
  await size(width, height);
  await b.nav(f);
  await b.until('window.dkReport && document.documentElement.dataset.dkReady', 5000);
  // 앞 시험이 고친 채 떠났으면 임시 저장 안내가 뜬다. 버리고 시작한다
  await b.ev(`document.querySelector('.dk-banner [data-a=drop]')?.click();localStorage.clear()`);
  await b.settle();
};
const press = async (sel) => {
  const p = await b.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  await b.click(...p);
};

try {
  for (const [w, h] of [[1280, 720], [1366, 768], [1440, 810], [1920, 1080], [2560, 1440]]) {
    await go(at('one.html'), w, h);
    const r = await js(`const o=[];for(const i of [-1,0,2,3]){if(i>=0)bd(i).click();await w(900);R.pause();const e=document.documentElement,p=$('.dk-page.dk-active .r-scr').getBoundingClientRect(),d=side.hidden?null:side.getBoundingClientRect();o.push([e.scrollWidth-innerWidth,e.scrollHeight-innerHeight,d?Math.round(d.left-p.right):99,d?Math.round(innerWidth-d.right):99])}return o`);
    check(`${w}×${h}에서 보고서와 설명 화면이 넘치거나 겹치지 않는다`, Array.isArray(r) && r.every(([x, y, gap, right]) => x <= 0 && y <= 0 && gap >= 0 && right >= 0), r);
  }
  await go();
  check('설명 화면을 열어도 본문 줄바꿈이 변하지 않는다', await js(`const l=()=>$$('.dk-page.dk-active [data-dk-text]').map(e=>e.getClientRects().length).join();const a=l();bd(0).click();await w(700);return a===l()`));
  await go();
  check('배지가 열리고 다시 누르면 닫힌다', await js(`const o=[];for(const x of $$('.dk-page.dk-active .r-bd')){x.click();await w(200);o.push(x.getAttribute('aria-expanded')==='true'&&!side.hidden);x.click();await w(100);o.push(side.hidden)}return o.length===8&&o.every(Boolean)&&!$$('.r-hot').length`));

  // 자동 보고를 소리와 함께 끝까지
  await go();
  await press('#r-auto');
  const seen = new Set();
  let early = 0;
  let dim = 0;
  let voice = '';
  const t0 = Date.now();
  for (let i = 0; i < 300; i++) {
    const s = await js(`const m=R.model.cues.find(c=>c.id===R.P.list[R.P.i]);return {rest:R.P.rest,hot:$('.r-hot')?.id,dim:$$('.dk-page.dk-active [data-w]').filter(e=>+getComputedStyle(e).opacity<.5).length,voice:$('#r-vn').textContent,early:R.P.t>(m?.dur||0)+.5}`);
    if (s.hot) seen.add(s.hot);
    if (s.dim) dim++;
    if (s.early) early++;
    voice = s.voice;
    if (s.rest || s.error) break;
    await sleep(100);
  }
  const took = (Date.now() - t0) / 1000;
  await sleep(700);
  const end = await js(`return {rest:R.P.rest,dim:$$('.dk-page.dk-active [data-w]').filter(e=>+getComputedStyle(e).opacity<.99).length,btn:$('[data-a=play]').textContent}`);
  check(`자동 보고가 끝까지 간다(${took.toFixed(0)}초)`, end.rest && took > 12 && took < 40 && end.btn === '다시 듣기', {end, took});
  check('담긴 목소리로 재생된다', /담긴 목소리|시험 목소리/.test(voice), voice);
  check('커서가 본문을 차례로 짚고, 말하지 않은 곳은 흐렸다가 끝나면 다 보인다', seen.size >= 10 && dim > 10 && end.dim === 0 && !early, {seen: [...seen], dim, end, early});

  await go();
  check('재생하다 보고서를 누르면 그 자리에서 멈춘다', await js(`$('#r-auto').click();await w(900);const a=R.P.t;$('#sum,.r-scr').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));await w(300);const c=R.P.t;await w(300);return !R.P.on&&a>.3&&c===R.P.t`));
  await b.key('ArrowRight', 'ArrowRight', 39);
  check('오른쪽 화살표로 다음 설명', await js(`return R.P.i===1&&!R.P.on`));
  await js(`document.activeElement.blur()`);
  await b.key(' ', 'Space', 32, 0, ' ');
  check('빈칸으로 이어 듣기', await js(`return R.P.on`));
  await b.key('Escape', 'Escape', 27);
  check('Esc로 닫으면 처음 누른 단추로 돌아간다', await js(`return side.hidden&&!R.P.on&&document.activeElement.id==='r-auto'`));

  // 듣다가 다른 배지를 열면 막대의 단추가 '이어 듣기'가 되고, 듣던 조각부터 잇는다
  await go();
  check('다른 배지를 보고 와도 듣던 조각부터 잇는다', await js(`$('#r-auto').click();await w(200);R.go(2,true);await w(500);bd(0).click();await w(300);const a=$('#r-auto').textContent;side.querySelector('[data-a=close]').click();await w(200);const b=$('#r-auto').textContent;$('#r-auto').click();await w(400);const o=[/이어 듣기 3\\/\\d/.test(a),/이어 듣기 3/.test(b),R.P.mode==='auto'&&R.P.i===2&&R.P.on,/^자동 보고/.test($('#r-auto').textContent)];side.querySelector('[data-a=close]').click();await w(200);$('#r-auto').click();await w(300);o.push(R.P.i===0);side.querySelector('[data-a=close]').click();return o.every(Boolean)||o`) === true);

  // 바꿔 보기
  await go();
  const k = await js(`bd(3).click();await w(300);const a=$('#r-k-r'),l=$('#r-k-l'),set=(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));return $('.r-cpt').textContent};const o=[set(a,79),set(a,80),set(a,100),set(l,400)];const cell=$('[data-dk-text][data-c="tb-2-3"]').textContent.trim();$('[data-a=base]').click();return {o,cell,r:+$('#r-k-r').value,l:+$('#r-k-l').value}`);
  check('79%와 80% 사이에서 결론이 뒤집힌다', !k.error && k.o[0] !== k.o[1] && /252\.4억/.test(k.o[2]), k);
  check('기준값으로 돌아가고 보고서의 표는 그대로다', k.r === 70 && k.l === 200 && k.cell === '176.7', k);

  // 편집: 표를 고치면 그림·서면·한글이 따라 바뀌고, 어긋난 곳을 알려 준다
  await go();
  const e = await js(`K.setEditing(true);const c=$('[data-dk-text][data-c="tb-2-3"]');c.textContent='190.0';c.dispatchEvent(new Event('input',{bubbles:true}));await w(100);const twins=$$('[data-dk-text][data-c="tb-2-3"]').map(x=>x.textContent);K.setEditing(false);bd(2).click();await w(100);R.seek(1,60);await w(200);return {twins,film:$('.r-film').textContent.includes('190.0억'),m:$('#r-match').hidden?'':$('#r-match').textContent}`);
  check('표의 숫자를 고치면 서면형과 그림이 따라 바뀐다', !e.error && e.twins.length === 2 && e.twins.every((x) => x === '190.0') && e.film, e);
  check('본문·붙임과 어긋난 숫자를 알려 준다', /\d+곳 다름/.test(e.m || ''), e);
  const ask = js(`return K.ext.sure('저장할까요')`);
  await sleep(300);
  const modal = await js(`const m=$('.dk-modal');const t=m?.textContent||'';m?.querySelector('[data-a=cancel]')?.click();return t`);
  check('어긋난 채 저장하려 하면 먼저 묻는다', /숫자가 다른 곳/.test(modal) && (await ask) === false, modal);

  // 줄이 바뀌는 자리: 한글의 계산(글자마다 4HWPUNIT 단위, 빈칸에서만 줄 바꿈)과 화면의 실제 줄이 같다
  // 글꼴 다듬기를 끈 윈도(글자 폭이 픽셀로 반올림된다)를 흉내 낸 채로도 본다. 진짜 그런 윈도에서는 처음부터 그 상태다.
  // 거기서는 글마다 고르게 되돌리므로, 숫자와 기호가 이렇게 몰린 글 24개에서는 3개까지 어긋날 수 있다
  for (const grid of [false, true]) for (const [v, cls] of [['screen', '.r-o'], ['paper', '.r-k']]) {
    if (grid && (await rounds())) break;
    const undo = grid && (await preset(b));
    await go(at('lines.html'));
    if (grid) await wear(b).then(undo);
    const seen = await js(`$('#r-v-${v}').click();const st=document.createElement('style');st.textContent='.dk-page[data-dk-view=${v}]{display:block!important}';document.head.append(st);await w(300);return $$('.dk-page[data-dk-view=${v}] ${cls}').map(p=>{const t=p.querySelector('[data-dk-text]'),lines=[];let y=null;const z=p.closest('.r-doc').getBoundingClientRect().width/793.7;const k=document.createTreeWalker(t,4);for(let n;n=k.nextNode();)for(let i=0;i<n.data.length;i++){const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+1);const q=r.getClientRects()[0];if(q&&q.width){const m=(q.top+q.bottom)/2;if(y===null||Math.abs(m-y)>8*z){lines.push('');y=m}}lines[lines.length-1]+=n.data[i]}return {lines:lines.map(s=>s.trim()),pad:parseFloat(getComputedStyle(p).paddingLeft)}})`);
    const unit = (s) => Math.round(wide(s) * 1300);
    const want = (text, room) => text.split(/\s+/).reduce((a, word) => {
      const last = a[a.length - 1];
      if (last && unit(`${last} ${word}`) <= room) a[a.length - 1] = `${last} ${word}`;
      else a.push(word);
      return a;
    }, []);
    const diff = Array.isArray(seen) ? seen.map((p) => [p.lines, want(p.lines.join(' '), (170 * 7200) / 25.4 - p.pad * 75)]).filter(([a, z]) => a.join('|') !== z.join('|')) : [seen];
    check(`${v === 'screen' ? '화면형' : '서면형'}의 줄이 한글 파일과 같은 자리에서 바뀐다${grid ? '(글자 폭을 반올림하는 윈도)' : ''}`, seen.length === 24 && seen.reduce((a, p) => a + p.lines.length, 0) > 60 && diff.length <= ((await rounds()) || grid ? 3 : 0), diff.length ? diff.slice(0, 3) : [seen.length, seen.map?.((p) => p.lines.length)]);
  }
  // 편집: 묶은 어절 안에 빈칸을 치면 풀리고, 마치거나 저장하면 다시 묶는다
  const tie = await js(`$('#r-v-screen').click();K.setEditing(true);await w(100);const t=$$('.r-o [data-dk-text]')[0];const e=t.querySelector('.r-w');e.firstChild.data='확대 및 연장(3안)로';t.dispatchEvent(new Event('input',{bubbles:true}));const all=()=>[...t.querySelectorAll('.r-w')];const loose=all().every(x=>!/\\s/.test(x.textContent.replace('만 원','')));const saved=K.cleanHtml();K.setEditing(false);await w(100);return {loose,now:all().map(x=>x.textContent)[0],left:$$('[data-room]').length,file:/<span class="r-w">연장\\(3안\\)로<\\/span>/.test(saved)&&!/data-room/.test(saved.split('<script')[0])}`);
  check('고치는 동안에는 묶음을 풀고, 마치거나 저장하면 다시 묶는다', tie.loose && tie.now === '연장(3안)로' && !tie.left && tie.file, tie);

  // 자막을 고치면 다시 합성할 곳으로 표시된다
  await go();
  const cap = await js(`K.setEditing(true);bd(2).click();await w(400);const c=$('.r-cpt');const can=c.isContentEditable&&!R.P.on;c.textContent=c.textContent.replace('크게','조금');c.dispatchEvent(new Event('input',{bubbles:true}));await w(100);return {can,stale:!$('.r-stale').hidden,dirty:K.state().dirty}`);
  check('편집할 때 설명 자막을 고칠 수 있고, 고친 자막은 다시 합성할 곳으로 표시된다', cap.can && cap.stale && cap.dirty, cap);

  // 진짜 타자로 고치고, 임시 저장을 되살리고, 저장한 파일을 다시 연다
  await go();
  await js(`K.setEditing(true);const e=$('[data-dk-text][data-p="op1"]');e.closest('[contenteditable=true]').focus();const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r)`);
  await b.type(' 타자시험');
  await b.until(`Object.values(localStorage).some((v) => v.includes('타자시험'))`, 6000);
  const typed = await js(`return R.snapshot().chapters.flatMap(c=>c.sections.flatMap(s=>s.items)).find(x=>x.id==='op1').s`);
  check('타자로 고친 글이 자료에도 들어간다', String(typed).includes('타자시험'), typed);
  await b.nav(at('one.html'));
  await b.until('document.querySelector(".dk-banner")', 5000);
  await js(`$('.dk-banner [data-a=load]').click();await w(300)`);
  check('닫았다 열어도 임시 저장을 되살린다', await js(`return $('[data-dk-text][data-p="op1"]').textContent.includes('타자시험')`));
  const saved = await js(`$('#r-dec').click();await w(100);const r=$$('[name=r-pick]');r[r.length-2].click();$('.r-cond').value='해마다 희망률을 조사';$('.r-who').value='본부장';$('[data-a=record]').click();await w(300);return K.cleanHtml()`);
  if (typeof saved === 'string') fs.writeFileSync(at('saved.html'), saved);
  check('결정을 기록하고 저장본을 만든다', typeof saved === 'string', saved);
  check('저장본도 check를 통과한다', cli(['check', at('saved.html')]).code === 0, cli(['check', at('saved.html')]).text);
  check('저장해도 파일이 불어나지 않는다', Math.abs(String(saved).length - fs.readFileSync(at('one.html'), 'utf-8').length) < 4000);
  await go(at('saved.html'));
  const again = await js(`const o={typed:$('[data-dk-text][data-p="op1"]').textContent.includes('타자시험'),dec:$$('[data-r=dec]').filter(e=>!e.hidden).length,btn:$('#r-dec').textContent,side:side.hidden,ed:$$('main [contenteditable=true]').length,sides:$$('.r-side').length};bd(0).click();await w(700);o.on=R.P.on;R.pause();return o`);
  check('저장본을 다시 열어도 고친 글·결정 기록·재생이 그대로다', again.typed && again.dec >= 2 && again.btn === '결정 기록됨' && again.side && again.sides === 1 && !again.ed && again.on, again);
  const back = cli(['extract', at('saved.html'), '-o', at('saved.body.md')]);
  const md = back.code === 0 ? fs.readFileSync(at('saved.body.md'), 'utf-8') : '';
  check('화면에서 고친 글과 결정이 원고로도 나온다', md.includes('타자시험') && md.includes('본부장') && md.includes('해마다 희망률을 조사'), back.text);
  // 결정이 적힌 파일에 처음 원고를 다시 넣으면 멈춘다(1.9.1). 결정은 잇더라도 화면에서 고친 글은 처음 원고에 없다
  fs.copyFileSync(at('saved.html'), at('kept.html'));
  const over = cli(['build', at('one.md'), '-o', at('kept.html')]);
  check('고친 글과 결정이 든 파일은 처음 원고로 덮어쓰지 않는다', over.code === 2 && fs.readFileSync(at('kept.html'), 'utf-8') === fs.readFileSync(at('saved.html'), 'utf-8'), over.text);
  // 꺼낸 원고에서 결정 줄이 빠져도 파일에 있던 기록을 잇는다
  cli(['extract', at('kept.html'), '-o', at('kept.body.md')]);
  fs.writeFileSync(at('kept.body.md'), fs.readFileSync(at('kept.body.md'), 'utf-8').replace(/^::: 결정[\s\S]*?^:::$/m, (d) => d.replace(/^(결정|조건|날짜|정한 사람):.*\n/gm, '')));
  const kept = cli(['apply', at('kept.body.md'), at('kept.html')]);
  check('다시 만들어도 결정 기록과 음성을 이어 둔다', kept.code === 0 && kept.text.includes('결정 기록을 이어') && fs.readFileSync(at('kept.html'), 'utf-8').includes('본부장') && fs.readFileSync(at('kept.html'), 'utf-8').includes('타자시험') && /시험 목소리|준성/.test(cli(['voice', at('kept.html')]).text), kept.text);

  // ── 8-1. 독립 검증에서 걸렸던 화면 동작 ──
  const cmd = async (letter, code, vk, commands = []) => {
    for (const type of ['rawKeyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', {type, key: letter, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 4, ...(type === 'rawKeyDown' ? {commands} : {})});
    await sleep(120);
  };
  const undo = () => cmd('z', 'KeyZ', 90, ['undo']);
  // 칸을 눌러 전체를 고르고 새 글을 친다
  const retype = async (sel, text) => {
    const p = await b.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:'center'});const r=e.getClientRects()[0];return [r.left+Math.min(8,r.width/2),r.top+r.height/2]})()`);
    await b.click(...p);
    await js(`const e=$(${JSON.stringify(sel)}),r=document.createRange();r.selectNodeContents(e);const s=getSelection();s.removeAllRanges();s.addRange(r)`);
    if (text) await b.type(text);
    else await b.key('Backspace', 'Backspace', 8);
    await sleep(150);
  };
  const CELL = '.dk-page.dk-active [data-dk-text][data-c="tb-2-3"]';

  await go();
  await js(`K.setEditing(true)`);
  await retype('.dk-page.dk-active [data-dk-text][data-c="tb-2-0"]', '연간 인건비(한도 200)');
  check('표의 줄 이름을 고쳐도 그림과 바꿔 보기가 이어진다', await js(`bd(3).click();await w(900);R.pause();const k=$('#r-k-r');k.value=90;k.dispatchEvent(new Event('input',{bubbles:true}));await w(100);return R.model.cues.find(c=>c.id==='경계').spec['행'].includes('인건비')&&$('.r-film').textContent.includes('176.7')===false&&/넘|많/.test($('.r-cpt').textContent)`), await js(`return [R.model.cues.map(c=>c.spec['행']),$('.r-film').textContent,$('.r-cpt').textContent]`));
  await go();
  await js(`K.setEditing(true)`);
  await retype(CELL, '');
  check('칸을 비워도 멈추지 않고 어긋난 칸을 짚어 준다', await js(`await w(200);const e=$$('[data-dk-text][data-c="tb-2-3"].r-off').length;bd(3).click();await w(500);return e===2&&!side.hidden&&!/NaN|undefined/.test(side.textContent)`), await js(`return [$$('.r-off').map(e=>e.dataset.c||e.dataset.p),side.textContent]`));

  await go();
  await js(`K.setEditing(true)`);
  await retype(CELL, '111.1');
  await js(`$('#r-v-paper').click();await w(200)`);
  await retype(CELL, '222.2');
  await undo();
  // 브라우저는 가려진 쪽의 글을 되돌리지 못한다. 고친 쪽으로 돌아가 되돌린다
  await js(`$('#r-v-screen').click();await w(200)`);
  await undo();
  check('같은 칸을 화면과 서면에서 고친 뒤 차례로 되돌리면 처음 값으로 간다', await js(`return $$('[data-dk-text][data-c="tb-2-3"]').every(e=>e.textContent==='176.7')`), await js(`return $$('[data-dk-text][data-c="tb-2-3"]').map(e=>e.textContent)`));

  await go();
  const first = await js(`K.setEditing(true);bd(0).click();await w(300);R.pause();await w(100);return R.model.cues.find(c=>c.id===R.P.list[1]).cap`);
  await retype('.r-cpt', '고친 자막 65세');
  await js(`document.activeElement.blur();R.go(1);await w(200);R.pause()`);
  await undo();
  const caps = await js(`return {다음:$('.r-cpt').textContent,모델:R.model.cues.find(c=>c.id===R.P.list[1]).cap}`);
  check('자막을 고치고 다음 설명에서 되돌려도 다른 자막이 섞이지 않는다', caps['다음'] === first && caps['모델'] === first, caps);

  for (const [name, act] of [
    ['쪽 넘김 키', () => b.key('PageDown', 'PageDown', 34)],
    ['찾기', () => cmd('f', 'KeyF', 70)],
    ['쪽 목록', () => js(`K.go(1)`)],
  ]) {
    await go();
    const on = await js(`$('#r-auto').click();await w(700);return R.P.on`);
    await act();
    await sleep(200);
    check(`자동 보고 중에 ${name}를 쓰면 멈춘다`, on && (await js(`return !R.P.on`)));
  }
  await go(at('full.html'));
  check('자동 보고가 스스로 쪽을 넘길 때는 멈추지 않는다', await js(`$('#r-auto').click();await w(300);const i=R.P.list.indexOf('비용1');R.go(i,true);for(let k=0;k<60&&K.state().index===0;k++)await w(100);await w(300);return K.state().index>0&&R.P.on`), await js(`return [K.state().index,R.P.on,R.P.i,R.P.list]`));

  await go();
  await press('.r-scr .r-bd[data-badge="0"]');
  await sleep(700);
  const ran = await js(`return R.P.on`);
  await b.key(' ', 'Space', 32, 0, ' ');
  check('배지를 누른 뒤 빈칸은 닫기가 아니라 멈춤이다', ran && (await js(`return !side.hidden&&!R.P.on`)), ran);
  await js(`$('[data-a=big]').click();await w(200)`);
  await cmd('f', 'KeyF', 70);
  check('크게 보다가 찾으면 보고서가 다시 보인다', await js(`return !document.body.classList.contains('r-big')&&$('.dk-page.dk-active').getBoundingClientRect().width>300`));

  await go();
  await js(`K.setEditing(true)`);
  await retype('.dk-page.dk-active [data-dk-text][data-p="title"]', '정년 뒤 소득 공백 검토');
  check('제목을 고치면 화면과 서면의 쪽 이름과 창 제목이 함께 바뀐다', await js(`const n=JSON.parse($('#dk-book').textContent);const o=[...$('#dk-page-picker,select').options].map(x=>x.textContent);return document.title.includes('정년 뒤 소득 공백 검토')&&o.filter(x=>x.includes('정년 뒤 소득 공백 검토')).length>=2`), await js(`return [document.title,[...$('select').options].map(x=>x.textContent)]`));

  // 결정한 뒤 안의 이름을 고치면 기록도 같은 안을 가리킨다
  await go(at('saved.html'));
  await js(`K.setEditing(true)`);
  const picked = await js(`return R.model.decision.pick`);
  await retype('.dk-page.dk-active [data-dk-text][data-p="a2"]', '(2안) 희망자 계속 고용: 희망자 전원 1년 단위 재고용');
  check('안의 이름을 고치면 결정 기록도 따라 바뀐다', picked.includes('재고용 확대') && (await js(`return R.model.decision.pick.includes('희망자 계속 고용')&&$$('[data-r=dec]').filter(e=>!e.hidden).every(e=>e.textContent.includes('희망자 계속 고용'))`)), await js(`return [R.model.decision,$$('[data-r=dec]').map(e=>e.textContent)]`));

  // 꽉 찬 한 쪽에 결정 기록이 더해져도 한 장에 인쇄된다
  build('tight', fs.readFileSync(path.join(FIX, 'tight.md'), 'utf-8'));
  await go(at('tight.html'));
  const sheets = async () => ((Buffer.from((await b.send('Page.printToPDF', {preferCSSPageSize: true, printBackground: true})).data, 'base64').toString('latin1').match(/\/Type\s*\/Page[^s]/g)) || []).length;
  const was = await sheets();
  await js(`$('#r-dec').click();await w(100);$$('[name=r-pick]')[0].click();$('.r-cond').value='보조금 확정 여부를 내년 1월까지 확인해 다시 보고할 것';$('.r-who').value='본부장 홍길동';$('[data-a=record]').click();await w(900)`);
  const now = await sheets();
  await js(`$('#r-v-paper').click();await w(300)`);
  check('꽉 찬 한 쪽에 결정을 기록해도 화면형·서면형 모두 한 장에 인쇄된다', was === 2 && now === 2 && (await sheets()) === 2 && (await js(`return R.overPrint().length`)) === 0, [was, now, await sheets()]);
  await go();
  await js(`K.setEditing(true)`);
  await retype(CELL, '190');
  await b.send('Emulation.setEmulatedMedia', {media: 'print'});
  check('편집을 켠 채 인쇄해도 어긋난 곳 표시가 찍히지 않는다', await js(`const e=$$('.r-off');return e.length>1&&e.every(x=>getComputedStyle(x).outlineStyle==='none'||getComputedStyle(x).outlineWidth==='0px')`));
  await b.send('Emulation.setEmulatedMedia', {media: ''});

  // 작은 휴대폰: 숫자가 길어도 조절바 아래 글이 오른쪽 값에 닿거나 왼쪽 이름과 겹치지 않는다
  build('dial', `---\n종류: 의사결정 보고서\n부서: 시험\n날짜: 2026. 11. 30.\n---\n# 조절바 시험\n\n> 요약\n= 요약이다.\n\n## 대안검토\n\n- 예산 11,000백만 원, 개소당 설치비 200백만 원\n  = 예산은 11,000백만 원, 개소당 설치비는 200백만 원이다.\n\n::: 표 {#tb 제목="비교" 배지="바꿔 보기" 대본=가}\n| 구분 | 현행 유지 | 1안 | 2안 |\n|---|---:|---:|---:|\n| 비용 | 0 | 13,000 | 9,880 |\n:::\n\n::: 대본\n### 가 {도식=막대 자료=tb 행=비용 강조=2안 한도=11000 한도이름=예산 단위="백만 원" 바꿀값="개소당 설치비" 바꿀단위="백만 원" 기준=200 범위="120~320" 한도범위="8000~14000"}\n자막: 값을 [!올림]바꿔 봅니다.\n:::\n`);
  for (const [w, h] of [[320, 568], [568, 320], [390, 844]]) {
    await go(at('dial.html'), w, h);
    const r = await js(`$('section[data-dk-view=screen] .r-bd').click();await w(700);R.pause();const box=(e)=>{const g=document.createRange();g.selectNodeContents(e);const r=g.getBoundingClientRect(),f=parseFloat(getComputedStyle(e).fontSize)*.42,m=(r.top+r.bottom)/2;return {l:r.left,r:r.right,t:m-f,b:m+f}};return $$('.r-kn').map(k=>{const [em,out,name]=['em','output','label'].map(s=>box(k.querySelector(s)));return {글:k.querySelector('em').textContent,값까지:Math.round(out.l-em.r),이름과:Math.min(em.r,name.r)-Math.max(em.l,name.l)>1&&Math.min(em.b,name.b)-Math.max(em.t,name.t)>.5}})`);
    check(`${w}×${h}에서 조절바 아래 글이 값에 닿거나 이름과 겹치지 않는다`, r.length === 2 && r.every((x) => x['글'] && x['값까지'] >= 4 && !x['이름과']), r);
  }

  // 크게 확대한 노트북과 휴대폰
  for (const [w, h] of [[960, 475], [911, 430], [720, 405], [390, 664]]) {
    await go(at('one.html'), w, h);
    const r = await js(`const top=$('.dk-page.dk-active').getBoundingClientRect().top,bar=$('.dk-controls').getBoundingClientRect().bottom;bd(3).scrollIntoView({block:'center'});bd(3).click();await w(900);const q=(s)=>$(s).getBoundingClientRect();side.scrollTop=9999;await w(50);const k=q('.r-knob'),c=q('.r-ctl');return {제목:top>=bar-1,그림:Math.round($('.r-film').offsetHeight),듣기:c.bottom<=innerHeight+1&&c.top>=bar,막대:k.bottom<=c.top+1||k.bottom<=innerHeight,가로:document.documentElement.scrollWidth<=innerWidth}`);
    check(`${w}×${h}(크게 확대·휴대폰)에서 제목이 가리지 않고 그림·막대·듣기 줄에 다 닿는다`, r['제목'] && r['그림'] >= 100 && r['듣기'] && r['막대'] && r['가로'], r);
  }
  await go();

  // 쪽: 언제나 A4이고 여백은 화면·인쇄가 같다. 풀버전은 표지, 목차, 본문, 붙임 순
  for (const [file, pad] of [['one', [25, 25, 20, 25]], ['full', [25, 20, 25, 20]]]) {
    await go(at(`${file}.html`));
    const r = await js(`const o=[];for(const v of ['screen','paper']){$('#r-v-'+v).click();await w(150);for(const p of K.pages.filter(p=>p.dataset.dkView===v)){K.go(K.pages.indexOf(p));await w(40);const d=p.querySelector('.r-doc'),b=d.getBoundingClientRect(),k=b.width/210,c=getComputedStyle(d),mm=['Top','Right','Bottom','Left'].map(x=>Math.round(parseFloat(c['padding'+x])/794*210*10)/10);const inner=[...d.children].filter(e=>getComputedStyle(e).position!=='absolute').map(e=>e.getBoundingClientRect());o.push({v,비율:Math.round(b.height/k),mm,아래:Math.min(...inner.map(e=>b.bottom-e.bottom))/k,옆:Math.min(...inner.map(e=>b.right-e.right))/k})}}return o`);
    check(`${file} 화면과 서면의 모든 쪽이 210×297mm이고 여백이 규격대로다`, Array.isArray(r) && r.every((p) => Math.abs(p['비율'] - 297) <= 1 && p.mm.every((x, i) => Math.abs(x - pad[i]) < 0.3) && p['아래'] >= pad[2] - 0.6 && p['옆'] >= pad[1] - 0.6), r);
  }
  {
    const r = await js(`const o={};for(const v of ['screen','paper']){const P=K.pages.filter(p=>p.dataset.dkView===v),kind=p=>p.querySelector('.r-cover')?'표지':p.querySelector('.r-tocp')?'목차':p.querySelector('.r-attp')?'붙임':'본문';const no=p=>p.querySelector('.r-no')?.textContent.trim()||'';o[v]={순서:P.map(kind),번호:P.map(no),목차:[...P[1].querySelectorAll('.r-toc a')].map(a=>[a.textContent.trim(),a.parentElement.querySelector('em').textContent,no(P.find(p=>p.querySelector(a.getAttribute('href')))||P[0])])}}return o`);
    for (const [v, name] of [['screen', '화면형'], ['paper', '서면형']]) {
      const x = r[v] || {};
      check(`풀버전 ${name}은 표지, 목차, 본문, 붙임 순이고 본문 첫 쪽이 1쪽이다`, x['순서']?.join() === '표지,목차,본문,본문,본문,본문,붙임,붙임' && x['번호'].join() === ',,- 1 -,- 2 -,- 3 -,- 4 -,- 5 -,- 6 -', x);
      check(`풀버전 ${name}의 목차 쪽 번호가 그 제목이 있는 쪽과 같다`, x['목차']?.length === (v === 'screen' ? 6 : 16) && x['목차'].every(([, n, on]) => on === `- ${n} -`), x['목차']);
    }
    // 서면형: 색과 음영 없이 굵기·크기·간격·검정 선으로 층을 나누고, 표와 그림의 제목은 위에 둔다
    const plain = await js(`$('#r-v-paper').click();await w(200);const out=[];for(const e of $$('.r-ppr, .r-ppr *')){if(e.closest('svg'))continue;const c=getComputedStyle(e),rgb=(x)=>(x.match(/[\\d.]+/g)||[]).map(Number),k=rgb(c.color),g=rgb(c.backgroundColor);if(k[0]!==k[1]||k[1]!==k[2]||(g[3]!==0&&g.slice(0,3).join()!=='255,255,255'))out.push(e.className||e.tagName)}const px=(s,k='fontSize')=>parseFloat(getComputedStyle($('.r-ppr '+s))[k]);return {색:[...new Set(out)],크기:[px('.r-ch'),px('.r-h2'),px('.r-k')],선:px('.r-ch','borderBottomWidth'),굵기:[px('.r-ch','fontWeight'),px('.r-h2','fontWeight'),px('.r-tb thead th','fontWeight')],굵은말:$$('.r-ppr .r-k b').map(b=>b.textContent),제목:$$('.r-fig').every(f=>f.firstElementChild.tagName==='FIGCAPTION')&&$$('.r-ppr .r-tb').every(t=>t.previousElementSibling?.matches('.r-cp'))}`);
    check('서면형은 색과 음영 없이 제목의 크기·굵기·선으로 층을 나눈다', plain['색']?.length === 0 && plain['크기'][0] > plain['크기'][1] && plain['크기'][1] > plain['크기'][2] && plain['선'] > 0.7 && plain['굵기'].every((x) => x === 700), plain);
    check('서면 문장에 쓴 굵게가 서면형에 나온다', plain['굵은말']?.includes('2안이 타당'), plain['굵은말']);
    check('표와 그림의 제목이 위에 있다', plain['제목'] === true, plain);
    check('풀버전 본문은 요약 상자 없이 첫 장부터 시작한다', await js(`return !$('.r-sum')&&K.pages.filter(p=>!p.querySelector('.r-cover,.r-tocp')).filter((p,i,a)=>a.findIndex(q=>q.dataset.dkView===p.dataset.dkView)===i).every(p=>p.querySelector('.r-doc').firstElementChild.textContent.includes('검토배경'))`));
    await js(`$('#r-v-screen').click();await w(100);K.go(1);await w(100);[...$$('.dk-page.dk-active .r-toc a')].find(a=>a.textContent.includes('향후계획')).click();await w(300)`);
    check('목차를 누르면 그 장으로 간다', await js(`return $('.dk-page.dk-active .r-band')?.textContent.includes('향후계획')`));
    await js(`K.setEditing(true)`);
    await retype('.dk-page.dk-active .r-band [data-dk-text]', '앞으로 할 일');
    check('장 이름을 고치면 두 목차도 바뀐다', (await js(`return $$('.r-toc').map(t=>t.textContent.includes('앞으로 할 일')&&!t.textContent.includes('향후계획'))`)).join() === 'true,true');
    const cov = swap(FULL, '부서: 고객서비스처', '부서: 고객서비스처\n기관: 가상시청\n부제: 직장인 이용 시간을 중심으로');
    const made = build('cover', cov);
    await go(at('cover.html'));
    check('표지에 부제와 기관을 적을 수 있다', made.code === 0 && (await js(`return ['가상시청','직장인 이용 시간을 중심으로','고객서비스처','2026. 11. 16.'].every(x=>$('.dk-page.dk-active .r-cover').textContent.includes(x))`)), made.text);
  }

  // 휴대폰: 설명이 위, 보고서가 아래. 보고서는 A4 모양 그대로 화면 폭에 맞고, 조절바로 키운다
  for (const [file, w, h] of [['one', 390, 760], ['full', 390, 760], ['full', 360, 640], ['one', 844, 390]]) {
    await go(at(`${file}.html`), w, h);
    const r = await js(`const o=[],q=s=>$(s).getBoundingClientRect(),bar=()=>Math.round(q('.dk-controls').height);const h0=bar(),쪽=$$('.dk-page').filter(e=>e.offsetParent).map(e=>e.getBoundingClientRect()).map(e=>[e.height/e.width,e.left>=0&&e.right<=innerWidth]);for(const i of [-1,...$$('.r-scr .r-bd').keys()]){if(i>=0){bd(i).click();await w(750);R.pause()}const s=side.hidden?null:side.getBoundingClientRect(),v=q('#dk-viewport');o.push([document.documentElement.scrollWidth<=innerWidth,!s||(s.bottom<=v.top+1||s.left>=v.right-1),v.height>=innerHeight*.15,i<0||(b=>b.top>=v.top-1&&b.bottom<=v.bottom+1&&b.left>=v.left-1&&b.right<=v.right+1)(bd(i).getBoundingClientRect())])}return {o,쪽,줄:[h0,bar()]}`);
    check(`휴대폰 ${w}×${h} ${file}: 설명과 보고서가 겹치지 않고 누른 배지가 보인다`, r.o?.every((x) => x.every(Boolean)), r);
    check(`휴대폰 ${w}×${h} ${file}: 모든 쪽이 A4 모양 그대로 화면 폭에 들어온다`, r['쪽']?.length > 1 && r['쪽'].every(([k, fit]) => Math.abs(k - 297 / 210) < 0.01 && fit), r['쪽']);
    check(`휴대폰 ${w}×${h} ${file}: 단추는 한 줄, 크기 조절바까지 두 줄을 넘지 않는다`, r['줄']?.[0] <= (w > h ? 64 : 104) && r['줄'][1] <= 64, r['줄']);
  }
  {
    await go(at('full.html'), 390, 760);
    const r = await js(`const z=$('#r-zoom'),vp=$('#dk-viewport'),set=n=>{z.value=n;z.dispatchEvent(new Event('input',{bubbles:true}))};const page=()=>$('.dk-page.dk-active').getBoundingClientRect();const lines=()=>$$('.r-scr [data-dk-text]').filter(e=>e.getClientRects().length).map(e=>Math.round(e.offsetHeight));K.go(2);await w(100);vp.scrollTop+=150;const top=()=>vp.getBoundingClientRect().top;const e=$$('.r-scr [data-dk-text]').find(x=>x.getClientRects().length&&x.getBoundingClientRect().bottom>top()+8);const y=()=>e.getBoundingClientRect().top-top();const a=page().width,l0=lines().join(),y0=y();const o=[];for(const n of [101,137,250,300]){set(n);o.push([n,Math.round(page().width/a*100),Math.abs(y()-y0)<2,e.getBoundingClientRect().left>=0,lines().join()===l0,$('#r-fit').textContent,document.documentElement.scrollWidth<=innerWidth])}const far=vp.scrollWidth>vp.clientWidth;$('#r-fit').click();return {o,far,back:[Math.round(page().width/a*100),z.value,$('#r-fit').textContent,vp.scrollWidth<=vp.clientWidth],이름:z.labels[0]?.textContent}`);
    check('조절바를 1%씩 움직인 만큼 보고서가 커지고 줄바꿈과 읽던 자리는 그대로다', r.o?.length === 4 && r.o.every(([n, k, spot, left, same, text, fit]) => Math.abs(n - k) <= 1 && spot && left && same && text === `${n}%` && fit) && r.far, r);
    check('비율 단추를 누르면 A4 폭 맞춤으로 돌아온다', r.back?.join() === '100,100,100%,true' && r['이름'] === '크기', r);
    const phone = await js(`$('#r-zoom').value=180;$('#r-zoom').dispatchEvent(new Event('input',{bubbles:true}));K.setEditing(true);return {h:await K.cleanHtml()}`);
    const wide = [...String(phone.h || '').matchAll(/data-f="[^"]+"[\s\S]*?viewBox="0 0 (\d+)/g)].map((m) => +m[1]);
    check('휴대폰에서 키운 채 저장해도 파일의 쪽과 도식은 그대로다', wide.filter((x) => x === 732).length === 6 && !/r-zoom"/.test(phone.h.split('<script')[0]), wide);
  }
  await size(1440, 810);

  // PDF와 한글 파일
  for (const [file, n] of [['one', 2], ['full', 8]]) for (const [v, name] of [['screen', '화면형'], ['paper', '서면형']]) {
    await go(at(`${file}.html`));
    await js(`$('#r-v-${v}').click();await w(200);${v === 'screen' ? 'bd(0).click();await w(300);R.pause();' : ''}`);
    const pdf = Buffer.from((await b.send('Page.printToPDF', {preferCSSPageSize: true, printBackground: true})).data, 'base64');
    fs.writeFileSync(at(`${file}-${v}.pdf`), pdf);
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    check(`${file} ${name} PDF는 보는 쪽 ${n}장만, 빈 쪽 없이`, pages === n, pages);
    const h = await js(`const u=await R.hwpx('${v}');let s='';for(const c of u)s+=String.fromCharCode(c);return btoa(s)`);
    fs.writeFileSync(at(`${file}-${v}.hwpx`), typeof h === 'string' ? Buffer.from(h, 'base64') : '');
    const inside = spawnSync('unzip', ['-p', at(`${file}-${v}.hwpx`), 'Contents/section0.xml'], {encoding: 'utf-8', maxBuffer: 1e8}).stdout || '';
    const xml = inside.replaceAll('\u00a0', ' ');
    const ties = inside.split('\u00a0').map((x) => x.replace(/<[^>]+>/g, ''));
    check(`${file} ${name} 한글 파일의 묶음 빈칸은 금액과 '원' 사이에만 있다`, ties.length > 1 && ties.every((x, i) => (!i || x[0] === '원') && (i === ties.length - 1 || /\d[\d,.]*[십백천만억조]+$/.test(x))) && !/\d[\d,.]*[십백천만억조]+ 원/.test(ties.join('')) && !inside.includes('<hp:nbSpace'), ties.map((x) => x.slice(-8)));
    const text = xml.replace(/<[^>]+>/g, '');
    check(`${file} ${name} 한글 파일에 글과 표가 다 있고 표시가 남지 않는다`, text.length > 500 && !/\*\*|[\ue010-\ue03f]|undefined|NaN/.test(text) && (file === 'one' ? /263명/ : /74,400건/).test(text), text.slice(0, 200) || h);
    const head = spawnSync('unzip', ['-p', at(`${file}-${v}.hwpx`), 'Contents/header.xml'], {encoding: 'utf-8', maxBuffer: 1e8}).stdout || '';
    const kinds = (re) => [...new Set([...head.matchAll(re)].map((x) => x[1]))].join('|');
    check(`${file} ${name} 한글 파일은 글꼴 하나, 장평 95%이고 본문의 자간은 0이다`, kinds(/<hh:font [^>]*face="([^"]+)"/g) === '함초롬돋움' && kinds(/<hh:ratio ([^>]*)\/>/g) === 'hangul="95" latin="95" hanja="92" japanese="95" other="95" symbol="95" user="95"' && [...new Set(kinds(/<hh:spacing ([^>]*)\/>/g).match(/\d+/g))].sort().join() === (file === 'one' ? '0' : '0,14,30') && !/useFontSpace="0"/.test(head), [kinds(/<hh:font [^>]*face="([^"]+)"/g), kinds(/<hh:ratio ([^>]*)\/>/g)]);
    // 문단마다 글자의 굵기를 화면과 견준다. 글머리 기호와 빈칸, 한글 파일에 없는 목차의 쪽 번호는 뺀다
    const key = (cs) => (/[□○※-]/.test(cs[0]?.[0]) ? cs.slice(1) : cs);
    const heavy = Object.fromEntries([...head.matchAll(/<hh:charPr id="(\d+)"[\s\S]*?<\/hh:charPr>/g)].map((x) => [x[1], x[0].includes('<hh:bold/>') ? '1' : '0']));
    const inFile = {};
    for (const [, p] of xml.matchAll(/<hp:p [^>]*>((?:(?!<hp:p |<\/hp:p>)[\s\S])*)<\/hp:p>/g)) {
      const cs = [...p.matchAll(/<hp:run charPrIDRef="(\d+)"[^>]*>((?:(?!<\/hp:run>)[\s\S])*)<\/hp:run>/g)].flatMap(([, id, r]) => [...[...r.matchAll(/<hp:t>([^<]*)/g)].map((x) => x[1]).join('').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')].map((c) => [c, heavy[id]]));
      const seen = key(cs.filter(([c]) => c.trim()));
      if (seen.length) (inFile[seen.map(([c]) => c).join('')] ??= []).push(seen.map(([, b]) => b).join(''));
    }
    const onPage = await js(`$('#r-v-${v}').click();await w(200);const o={};for(const d of $$('.dk-page[data-dk-view=${v}] .r-doc')){const by=new Map(),tw=document.createTreeWalker(d,4);for(let n;n=tw.nextNode();){const e=n.parentElement;if(e.closest('svg,button,.r-toc em'))continue;const b=e.closest('.r-band>*,.r-ah>*,.r-un,.r-by,.r-sum,th,td,p,h1,h2,h3,li,figcaption')||e;const g=+getComputedStyle(e).fontWeight>=600?'1':'0';const s=[...n.data].filter(c=>c.trim());by.set(b,(by.get(b)||[]).concat(s.map(c=>[c,g])))}for(let s of by.values())if((s=/[□○※-]/.test(s[0]?.[0])?s.slice(1):s).length)(o[s.map(x=>x[0]).join('')]??=[]).push(s.map(x=>x[1]).join(''))}return o`);
    const both = Object.keys(inFile).filter((k) => onPage[k]);
    const off = both.filter((k) => [...new Set(inFile[k])].sort().join() !== [...new Set(onPage[k])].sort().join());
    const alien = Object.keys(inFile).filter((k) => !onPage[k]);
    check(`${file} ${name} 한글 파일의 문단 글이 모두 화면에 있다(기호가 두 번 찍히거나 빠지지 않는다)`, !alien.length, alien);
    check(`${file} ${name} 한글 파일의 굵은 글씨가 화면과 글자마다 같다`, both.length >= (file === 'one' ? 35 : 70) && !off.length, [both.length, off.map((k) => [k, inFile[k], onPage[k]])]);
    if (v === 'paper') check(`${file} 서면형 한글 파일도 붙임과 끝 앞을 두 칸 띄운다`, /붙임  \S/.test(text) && /1부\.  끝\./.test(text), /붙임.{0,80}/.exec(text)?.[0]);
    if (v === 'paper') {
      const of = (tag, id) => new RegExp(`<hh:${tag} id="${id}"[\\s\\S]*?</hh:${tag}>`).exec(head)?.[0] || '';
      const paras = [...xml.matchAll(/<hp:p [^>]*paraPrIDRef="(\d+)"[^>]*>(?:(?!<\/hp:p>)[\s\S])*?charPrIDRef="(\d+)"[^>]*>(?:(?!<\/hp:p>)[\s\S])*?<hp:t>([^<]*)/g)];
      const ruled = paras.filter(([, p]) => /type="SOLID"/.test(of('borderFill', /<hh:border borderFillIDRef="(\d+)"/.exec(of('paraPr', p))?.[1]))).map(([, , c, t]) => [t.trim(), of('charPr', c).includes('<hh:bold/>')]);
      check(`${file} 서면형 한글 파일의 제목에 굵기와 검정 선이 있다`, ruled.length === (file === 'one' ? 2 : 8) && ruled.every(([, bold]) => bold), ruled);
      check(`${file} 서면형 한글 파일에 음영과 굴림체가 없다`, !/<hc:fillBrush>|굴림/.test(head) && !/textColor="#(?!000000)/.test(head), (head.match(/textColor="[^"]+"|face="[^"]+"/g) || []).filter((x, i, a) => a.indexOf(x) === i));
      check(`${file} 서면형 한글 파일에도 굵게가 남는다`, new RegExp('<hp:run charPrIDRef="(\\d+)"><hp:t>2안이 타당').test(xml) && of('charPr', RegExp.$1).includes('<hh:bold/>'));
      if (file === 'full') check('full 서면형 한글 파일의 그림 제목이 그림 위에 있다', [1, 2, 3].every((i) => { const at2 = xml.indexOf(`그림 ${i}.`); const pic = [...xml.matchAll(/<hp:pic /g)][i - 1]?.index; const before = [...xml.matchAll(/<hp:pic /g)][i - 2]?.index ?? 0; return at2 > before && at2 < pic; }));
    }
    const mm = /<hp:margin [^>]*left="(\d+)" right="(\d+)" top="(\d+)" bottom="(\d+)"/.exec(xml)?.slice(1).map((x) => Math.round((x * 25.4) / 7200));
    const foot = Math.round((+(/<hp:margin [^>]*footer="(\d+)"/.exec(xml)?.[1] || 0) * 25.4) / 7200);
    check(`${file} ${name} 한글 파일의 여백이 화면과 같다`, mm && [mm[2], mm[1], mm[3] + foot, mm[0]].join() === (file === 'one' ? '25,25,20,25' : '25,20,25,20'), [mm, foot]);
    if (file === 'full') {
      const order = ['고객서비스처', '목  차', '74,400건', '산출 근거'].map((x, i) => (i === 3 ? text.lastIndexOf(x) : text.indexOf(x)));
      check(`full ${name} 한글 파일도 표지, 목차, 본문, 붙임이 새 쪽에서 시작하고 본문이 1쪽이다`, order.every((x, i) => x >= 0 && (!i || x > order[i - 1])) && (xml.match(/pageBreak="1"/g) || []).length === 7 && (xml.match(/<hp:pageNum /g) || []).length === 1 && !xml.includes('__kordoc_summary') && /1\. ?현황/.test(text.split('목  차')[1].split('74,400건')[0].split('산출 근거')[0]) === (v === 'paper') && xml.indexOf('<hp:newNum ') > xml.indexOf('목  차') && xml.indexOf('<hp:newNum ') < xml.indexOf('74,400건'), [order, (xml.match(/pageBreak="1"/g) || []).length]);
    }
    if (file === 'full') {
      const news = [...xml.matchAll(/<hp:p pageBreak="1"[\s\S]*?<hp:t>([^<]+)<\/hp:t>/g)].map((x) => x[1].trim());
      const top = await js(`return $$('.dk-page[data-dk-view=${v}] .r-doc').slice(1).map(d=>{const e=d.firstElementChild.cloneNode(true);e.querySelectorAll('button').forEach(x=>x.remove());return e.textContent.replace(/\\s/g,'')})`);
      check(`full ${name} 한글 파일은 화면과 같은 곳에서 쪽을 넘긴다`, news.length === 7 && top.length === 7 && news.every((x, i) => (i ? top[i].includes(x.replace(/^(\d+|[ⅠⅡⅢⅣⅤ])?[.□]\s*/, '').replace(/\s/g, '').slice(0, 4)) : true)), [news, top.map((x) => x.slice(0, 20))]);
      check(`full ${name} 한글 파일의 문단은 쪽 사이에서 갈라지지 않는다`, (head.match(/keepLines="1"/g) || []).length > 5);
    }
    if (file === 'full') check(`full ${name} 한글 파일에 도식 그림이 들어 있다`, (xml.match(/<hp:pic /g) || []).length === 3, (xml.match(/<hp:pic /g) || []).length);
  }

  // 부제와 기관까지 쓴 표지, 목차 상자, 붙임 제목 밑줄. 화면과 같은 자리와 모양으로 한글 파일에 들어간다
  await go(at('cover.html'));
  for (const v of ['screen', 'paper']) {
    const h = await js(`$('#r-v-${v}').click();await w(200);const u=await R.hwpx('${v}');let s='';for(const c of u)s+=String.fromCharCode(c);return btoa(s)`);
    fs.writeFileSync(at(`cover-${v}.hwpx`), typeof h === 'string' ? Buffer.from(h, 'base64') : '');
    const part = (x) => spawnSync('unzip', ['-p', at(`cover-${v}.hwpx`), `Contents/${x}.xml`], {encoding: 'utf-8', maxBuffer: 1e8}).stdout || '';
    const xml = part('section0');
    const head = part('header');
    const of = (tag, id) => new RegExp(`<hh:${tag} id="${id}"[\\s\\S]*?</hh:${tag}>`).exec(head)?.[0] || '';
    // 화면에서 벌린 글(글자 크기의 5% 넘게. 그 아래는 폭 반올림을 되돌린 것이다)은 한글 파일의 자간도 1%p 안에서 같다
    const wide = await js(`return [...document.querySelectorAll('.dk-page[data-dk-view=${v}] .r-doc *')].filter(e=>!e.closest('svg,button')&&[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())).map(e=>{const c=getComputedStyle(e);return [e.textContent.trim(),(parseFloat(c.letterSpacing)||0)/parseFloat(c.fontSize)*100]}).filter(x=>x[1]>5)`);
    const spaced = Object.fromEntries([...head.matchAll(/<hh:charPr id="(\d+)"[\s\S]*?<hh:spacing hangul="(-?\d+)"/g)].map((x) => [x[1], +x[2]]));
    const runs = [...xml.matchAll(/<hp:run charPrIDRef="(\d+)"[^>]*><hp:t>([^<]*)<\/hp:t>/g)].map((x) => [x[2].trim(), spaced[x[1]]]).filter((x) => x[0] && x[1]);
    const flat = (t) => t.replace(/\s/g, '');
    check(`${v} 한글 파일 표지의 기관·부서와 목차 제목은 화면만큼 벌어지고, 나머지 글은 벌어지지 않는다`, wide.length === 3 && runs.length === 3 && wide.every(([t, g]) => runs.some((x) => flat(x[0]) === flat(t) && Math.abs(x[1] - g) <= 1)), [wide, runs]);
    // 글이 든 문단의 문단 모양과 글자 모양
    const at2 = (words) => {
      const p = [...xml.matchAll(/<hp:p [^>]*paraPrIDRef="(\d+)"[^>]*>((?:(?!<hp:p |<\/hp:p>)[\s\S])*)<\/hp:p>/g)].filter((x) => x[2].replace(/<[^>]+>/g, '').includes(words)).at(-1);
      return p && {i: p.index, para: of('paraPr', p[1]), char: of('charPr', /charPrIDRef="(\d+)"/.exec(p[2])[1])};
    };
    const cell = (words) => [...xml.matchAll(/<hp:tc [\s\S]*?<\/hp:tc>/g)].map((x) => x[0]).find((x) => x.replace(/<[^>]+>/g, '').includes(words)) || '';
    const lines = (x) => [...x.matchAll(/<hp:p [\s\S]*?<\/hp:p>/g)].map((m) => m[0].replace(/<[^>]+>/g, '').replace(/\s/g, ''));
    const sub = at2('직장인 이용 시간을 중심으로');
    const side2 = (p, s2) => new RegExp(`<hh:${s2}Border type="SOLID"`).test(of('borderFill', /<hh:border borderFillIDRef="(\d+)"/.exec(p?.para)?.[1]));
    const inToc = await js(`return $$('.dk-page[data-dk-view=${v}] .r-toc p').map(p=>{const c=p.cloneNode(true);c.querySelectorAll('em').forEach(e=>e.remove());return c.textContent.replace(/\\s/g,'')}).filter(t=>t!=='목차')`); // 제목 '목 차'는 남색 칸에 따로 있다
    if (v === 'screen') {
      check('화면형 한글 파일의 부제는 두 띠 사이, 제목 위에 파란색으로 있다', lines(cell('직장인 이용 시간을 중심으로')).join('|').startsWith('직장인이용시간을중심으로|') && cell('직장인 이용 시간을 중심으로').includes('__kordoc_h1') && /textColor="#005FA3"/i.test(sub?.char), [lines(cell('직장인 이용 시간을 중심으로')), sub?.char.slice(0, 120)]);
      const tag = cell('목  차');
      check('화면형 한글 파일의 목차는 남색 칸이 걸친 상자 안에 있다', /faceColor="#22384C"/i.test(of('borderFill', /borderFillIDRef="(\d+)"/.exec(tag)?.[1])) && /textColor="#FFFFFF"/i.test(at2('목  차')?.char) && inToc.length > 3 && lines(/<hp:tc name="__kordoc_toc"[\s\S]*?<\/hp:tc>/.exec(xml)?.[0] || '').join('|') === inToc.join('|'), [inToc, lines(/<hp:tc name="__kordoc_toc"[\s\S]*?<\/hp:tc>/.exec(xml)?.[0] || '')]);
    } else {
      const title = at2('목  차');
      check('서면형 한글 파일의 표지 선은 부제 위와 제목 아래에 있다', side2(sub, 'top') && !side2(sub, 'bottom') && side2(title, 'bottom') && !/textColor="#(?!000000)/.test(sub.char), sub);
      // 밑줄 바깥의 간격은 다음 문단에 준다. 붙임의 첫 줄이 둘째 줄보다 더 떨어져 있어야 밑줄에 붙지 않는다
      const att = [...xml.slice(xml.lastIndexOf('<hp:p pageBreak="1"')).matchAll(/<hp:p [^>]*paraPrIDRef="(\d+)"/g)].map((x) => +(/<hc:prev value="(\d+)"/.exec(of('paraPr', x[1]))?.[1] ?? -1));
      check('서면형 한글 파일의 붙임 첫 줄은 제목 밑줄에서 떨어져 있다', att.length > 2 && att[1] >= att[2] + 400, att.slice(0, 4));
    }
  }

  await go(at('long.html'));
  const spill = await js(`await w(900);return $('#dk-status').textContent`);
  check('넘친 쪽의 알림은 인쇄 치수로 잰 것 하나만 나온다', (spill.match(/⚠/g) || []).length === 1 && /넘음/.test(spill), spill);
  // 나누지 못해 한 쪽을 넘은 쪽도 글을 감추지 않는다. 화면에서는 쪽이 길어지고, 인쇄하면 다음 종이로 이어진다
  await go(at('tall.html'));
  for (const [v, name] of [['screen', '화면형'], ['paper', '서면형']]) {
    await js(`$('#r-v-${v}').click();await w(700)`);
    const cut = `(()=>{const p=dkKit.pages.find(p=>p.dataset.dkView==='${v}'&&p.querySelector('.r-over'));return p?[p,...p.querySelectorAll('.dk-page-inner,.r-doc')].map(e=>getComputedStyle(e).overflowY==='visible'?0:Math.max(0,e.scrollHeight-e.clientHeight)):null})()`;
    const seen = await b.ev(cut);
    await b.send('Emulation.setEmulatedMedia', {media: 'print'});
    const inked = await b.ev(cut);
    await b.send('Emulation.setEmulatedMedia', {media: ''});
    const n = (Buffer.from((await b.send('Page.printToPDF', {preferCSSPageSize: true, printBackground: true})).data, 'base64').toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    const own = await b.ev(`dkKit.pages.filter(p=>p.dataset.dkView==='${v}').length`);
    check(`한 쪽보다 긴 표의 글이 화면에서도 인쇄에서도 잘리지 않는다: ${name}`, !!seen && [...seen, ...inked].every((x) => x < 2) && n > own, {seen, inked, n, own});
  }
  // 글꼴 차이로 몇 px 넘친 쪽은 아래 여백에서 받아 낸다. 거의 빈 종이가 한 장 더 나오지 않는다
  await go(at('full.html'));
  for (const [v, name] of [['screen', '화면형'], ['paper', '서면형']]) {
    await js(`$('#r-v-${v}').click();await w(500)`);
    const px = await b.ev(`(()=>{const i=dkKit.pages.findIndex(p=>p.dataset.dkView==='${v}'&&p.querySelector('.r-doc [data-p]')&&!p.querySelector('.r-toc,.r-cover')),d=dkKit.pages[i].querySelector('.r-doc'),z=document.createElement('div');z.id='zz';z.style.height='2000px';[...d.querySelectorAll('[data-p]')].pop().after(z);const over=()=>dkKit.ext.overPrint().find(x=>x.i===i)?.px||0;z.style.height=2000-over()+12+'px';return over()})()`);
    const n = (Buffer.from((await b.send('Page.printToPDF', {preferCSSPageSize: true, printBackground: true})).data, 'base64').toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    const own = await b.ev(`(()=>{document.querySelector('#zz').remove();dkKit.ext.overPrint();return dkKit.pages.filter(p=>p.dataset.dkView==='${v}').length})()`);
    check(`몇 px 넘친 쪽은 종이를 늘리지 않는다: ${name}`, px === 12 && n === own, {px, n, own});
  }
  // 배지로 연 설명이 다른 쪽의 표를 짚다가 닫히면 배지가 있던 쪽으로 돌아온다. 읽는 사람이 스스로 넘긴 쪽에는 그대로 둔다
  await go(at('full.html'));
  const strayed = await js(`const far=async()=>{K.go(2);await w(100);bd(0).click();await w(300);R.P.list.push('비용1');R.go(1);await w(200);return K.state().index};
    const shut=async()=>{document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await w(200);return K.state().index};
    const a=[await far(),await shut()];if(document.activeElement!==bd(0))a[1]='초점이 배지에 없음';await far();K.go(4);await w(100);return [...a,await shut()]`);
  check('설명을 닫으면 배지가 있던 쪽으로 돌아오고, 스스로 넘긴 쪽에는 그대로 있다', strayed?.[0] !== 2 && strayed?.[1] === 2 && strayed?.[2] === 4, strayed);
  await b.send('Emulation.setEmulatedMedia', {media: 'print'});
  const rim = await js(`return $$('.r-doc .r-pic text').filter((e)=>getComputedStyle(e).stroke!=='none').length+'/'+$$('.r-doc .r-pic text').length`);
  await b.send('Emulation.setEmulatedMedia', {media: ''});
  check('인쇄할 때 도식의 글자를 한 번만 그린다(PDF에서 복사해도 되풀이되지 않는다)', /^0\/[1-9]/.test(rim), rim);
  // 한글의 종이는 화면의 쪽보다 0.5mm 높다. 표가 끊긴 줄을 그만큼 높여 다음 줄이 앞쪽에 들지 않게 한다
  fs.writeFileSync(at('cuts.md'), `---\n종류: 의사결정 보고서\n형식: 풀버전\n대본: 없음\n부서: 시험처\n날짜: 2026. 11. 16.\n---\n\n# 긴 표 시험\n\n## 현황\n\n- 정류장마다 승차 인원을 셈\n  = 정류장마다 승차 인원을 세었다.\n\n::: 표 {#long 제목="정류장별 승차" 단위="건"}\n| 정류장 | 아침 |\n| --- | --- |\n${Array.from({length: 60}, (_, i) => `| 정류장${i + 1} | ${i + 1} |`).join('\n')}\n:::\n\n- 표 아래에 오는 항목\n  = 표 아래에 오는 항목이다.\n\n::: 표 {#shrt 제목="짧은 표" 단위="건"}\n| 구분 | 아침 |\n| --- | --- |\n| 첫차 | 1 |\n:::\n\n- 짧은 표 아래에 오는 항목\n  = 짧은 표 아래에 오는 항목이다.\n`);
  cli(['build', at('cuts.md'), '-o', at('cuts.html')]);
  await go(at('cuts.html'));
  for (const v of ['screen', 'paper']) {
    const cut = await js(`$('#r-v-${v}').click();await w(200);const u=await R.hwpx('${v}');let s='';for(const c of u)s+=String.fromCharCode(c);let n=0;return {f:btoa(s),ends:$$('.dk-page[data-dk-view=${v}] table[data-t=long]').map(t=>n+=t.tBodies[0].rows.length)}`);
    fs.writeFileSync(at(`cuts-${v}.hwpx`), cut?.f ? Buffer.from(cut.f, 'base64') : '');
    const xml = spawnSync('unzip', ['-p', at(`cuts-${v}.hwpx`), 'Contents/section0.xml'], {encoding: 'utf-8', maxBuffer: 1e8}).stdout || '';
    const rows = ((xml.match(/<hp:tbl [\s\S]*?<\/hp:tbl>/g) || []).find((t) => t.includes('정류장60'))?.match(/<hp:tr>[\s\S]*?<\/hp:tr>/g) || []).map((r) => +/<hp:cellSz [^>]*height="(\d+)"/.exec(r)[1]);
    const tall = rows.flatMap((h, i) => (h > Math.min(...rows) ? [i] : []));
    check(`두 쪽에 걸친 표는 한글 파일에서도 같은 줄에서 끊긴다(${v})`, cut?.ends?.length > 1 && cut.ends.at(-1) === 60 && rows.length === 61 && tall.join() === cut.ends.slice(0, -1).join(), {ends: cut?.ends, tall});
    // 한글은 나뉘는 표의 아래 바깥 여백을 쪽마다 비우고, CELL이면 한 줄을 두 쪽으로 가른다(한컴 한글 뷰어에서 확인)
    const [long, short] = xml.match(/<hp:tbl [\s\S]*?<\/hp:tbl>/g).filter((t) => /정류장60|첫차/.test(t));
    const under = (t) => +/<hp:outMargin [^>]*bottom="(\d+)"/.exec(t)[1];
    const blank = /^<\/hp:run><\/hp:p>\s*<hp:p [^>]*><hp:run charPrIDRef="\d+"\/><\/hp:p>/.test(xml.slice(xml.indexOf(long) + long.length));
    check(`나뉘는 표는 한글에서 줄 사이에서만 갈리고 아래 간격이 남는다(${v})`, [long, short].every((t) => t.includes('pageBreak="TABLE"')) && under(long) === 0 && blank && under(short) > 300, [under(long), blank, under(short)]);
  }

  // 소리를 못 트는 곳, 화면 신호가 끊기는 곳, 움직임 줄이기, 좁은 화면
  await go();
  // 휴대폰 앱의 미리 보기처럼 소리 태그를 막는 곳에서도 담긴 목소리가 먼저다. 저절로 넘어간 것은 기억하지 않는다
  const deny = `window.play0=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=()=>Promise.reject(new DOMException('x','NotAllowedError'));`;
  const heard = `({길:R.rec.way,소리:R.sound.mode,간다:R.P.on&&R.P.t>.5,이름:$('#r-vn').textContent,남김:localStorage.length})`;
  await press('.r-scr .r-bd[data-badge="0"]');
  await sleep(1300);
  const viaTag = await js(`return ${heard}`);
  check('담긴 목소리로 읽는다', viaTag['길'] === 'tag' && viaTag['소리'] === 'rec' && viaTag['간다'], viaTag);
  await go();
  await js(deny);
  await press('.r-scr .r-bd[data-badge="0"]');
  await sleep(1700);
  const viaWeb = await js(`return ${heard}`);
  check('소리 태그가 막혀도 담긴 목소리로 읽는다', viaWeb['길'] === 'web' && viaWeb['소리'] === 'rec' && viaWeb['간다'] && viaWeb['이름'] === viaTag['이름'], viaWeb);
  await go();
  await js(`${deny}window.AudioContext=window.webkitAudioContext=undefined;window.__v=SpeechSynthesis.prototype.getVoices;SpeechSynthesis.prototype.getVoices=()=>[]`);
  await press('.r-scr .r-bd[data-badge="0"]');
  await sleep(1300);
  const viaCap = await js(`return ${heard}`);
  check('소리를 못 틀면 자막만으로 이어 간다', viaCap['소리'] === 'none' && viaCap['간다'] && viaCap['이름'] === '없음' && !viaCap['남김'], viaCap);
  await js(`HTMLMediaElement.prototype.play=play0;R.close()`);
  await press('.r-scr .r-bd[data-badge="0"]');
  await sleep(1300);
  const retry = await js(`return ${heard}`);
  check('자막으로 넘어간 뒤에도 다시 누르면 담긴 목소리부터 해 본다', retry['소리'] === 'rec' && retry['길'] === 'tag' && retry['간다'], retry);
  await go();
  check('화면 신호가 끊겨도 다음 설명으로 넘어간다', await js(`window.requestAnimationFrame=()=>1;bd(2).click();await w(6500);const i=R.P.i;R.pause();return i===1`));
  await b.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'reduce'}]});
  await go();
  check('움직임 줄이기에서도 내용은 다 보인다', await js(`bd(2).click();await w(300);R.seek(0,60);await w(100);return $('.r-film').textContent.includes('378.7억')`));
  await go(at('full.html'), 390, 760);
  const calmed = await js(`const z=$('#r-zoom'),vp=$('#dk-viewport'),wide=()=>$('.dk-page.dk-active').getBoundingClientRect().width,a=wide(),o=[];vp.scrollTop=150;for(const n of [137,250,300]){z.value=n;z.dispatchEvent(new Event('input',{bubbles:true}));o.push([n,Math.round(wide()/a*100)])}return {o,far:vp.scrollWidth>vp.clientWidth}`);
  check('움직임 줄이기에서도 크기 조절바가 바로 듣는다', calmed.o?.length === 3 && calmed.o.every(([n, k]) => Math.abs(n - k) <= 1) && calmed.far, calmed);
  await b.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'no-preference'}]});
  await go(at('one.html'), 430, 860);
  check('휴대폰 폭에서도 넘치지 않는다', await js(`bd(3).click();await w(700);const s=side.getBoundingClientRect();return document.documentElement.scrollWidth<=430&&s.bottom<=861&&s.width<430.5&&[...side.querySelectorAll('button,input')].filter(e=>e.offsetParent).every(e=>e.getBoundingClientRect().right<=430)`));

  // 인터넷으로 읽는 목소리(크롬의 "Google 한국의" 등)는 보고 내용이 밖으로 나가므로 쓰지 않는다. 목소리가 고장 나도 자막으로 이어 간다
  for (const [name, local, want] of [['PC에 한국어 목소리가 없으면 인터넷 목소리 대신 자막으로 간다', false, 0], ['목소리가 고장 나면 조각을 건너뛰지 않고 자막으로 이어 간다', true, 1]]) {
    const stub = await b.send('Page.addScriptToEvaluateOnNewDocument', {source: `window.said=0;SpeechSynthesis.prototype.getVoices=()=>[{lang:'ko-KR',localService:${local},name:'시험',voiceURI:'t'}];Object.defineProperty(SpeechSynthesisUtterance.prototype,'voice',{set(){},get(){return null},configurable:true});SpeechSynthesis.prototype.speak=(u)=>{said++;setTimeout(()=>u.onerror({error:'synthesis-failed'}),60)}`});
    fs.copyFileSync(at('sample.html'), at('quietpc.html'));
    await go(at('quietpc.html'));
    const r = await js(`$('#r-auto').click();await w(1500);const o={said,i:R.P.i,t:R.P.t,on:R.P.on};R.pause();return o`);
    check(name, r.said === want && r.i === 0 && r.t > 0.6 && r.on, r);
    await b.send('Page.removeScriptToEvaluateOnNewDocument', {identifier: stub.identifier});
  }

  // PC 목소리: 다 읽었다는 신호가 안 와도 넘어가고, 멈춘 자리부터 이어 읽고, 고른 목소리를 기억한다
  {
    const stub = await b.send('Page.addScriptToEvaluateOnNewDocument', {source: `window.heard=[];SpeechSynthesis.prototype.getVoices=()=>[{lang:'ko-KR',localService:true,name:'시험',voiceURI:'t'}];Object.defineProperty(SpeechSynthesis.prototype,'speaking',{get:()=>false});window.SpeechSynthesisUtterance=class{constructor(t){this.text=t}};SpeechSynthesis.prototype.speak=(u)=>{heard.push(u.text);setTimeout(()=>u.onstart&&u.onstart({}),20)};SpeechSynthesis.prototype.cancel=()=>{};`});
    await go(at('quietpc.html'));
    const r = await js(`bd(0).click();await w(300);const c=R.model.cues.find(x=>x.id===R.P.list[0]);R.pause();R.P.t=c.dur*.5;R.play();await w(300);const o={말:c.say,앞:heard[0],뒤:heard.at(-1)};R.P.t=c.dur-.1;const i=R.P.i;for(let k=0;k<40&&R.P.on&&R.P.i===i;k++)await w(150);o.넘어감=R.P.i>i||R.P.rest;return o`);
    check('PC 목소리는 멈춘 자리의 낱말부터 이어 읽는다', r['앞'] === r['말'] && r['뒤'].length < r['말'].length * 0.75 && r['뒤'].length > r['말'].length * 0.25 && r['말'].endsWith(r['뒤']) && r['말'].at(-r['뒤'].length - 1) === ' ', r);
    check('다 읽었다는 신호가 오지 않아도 멈춰 있지 않는다', r['넘어감'], r);
    await js(`$('#r-voice').click();await w(100);$('.r-pop input[value=none]').click();await w(100)`);
    check('목소리를 고른 뒤에도 고르던 자리에 초점이 남는다', await js(`return document.activeElement.value==='none'`));
    await b.nav(at('quietpc.html'));
    await b.until('window.dkReport && document.documentElement.dataset.dkReady', 5000);
    check('고른 목소리를 다시 열었을 때 기억한다', await js(`return R.sound.mode==='none'`), await js(`return R.sound`));
    await b.send('Page.removeScriptToEvaluateOnNewDocument', {identifier: stub.identifier});
  }

  // 막대의 숫자가 다른 글자나 한도 선에 걸리지 않는다. 한도 바로 아래, 아주 낮은 막대, 안 다섯, 큰 수
  for (const [name, names, v, limit, unit, hi] of [
    ['낮은 막대', ['현행 유지', '1안', '2안'], [0, 2400, 240], 300, '백만', '2안'],
    ['한도 바로 아래', ['현행 유지', '1안', '2안'], [240, 180, 310], 250, '백만', '1안'],
    ['한도 바로 위', ['현행', '1안', '2안'], [540, 930, 870], 900, '백만', '1안'],
    ['안 다섯', ['현행 유지', '1안 전체 교체', '2안 일부 교체', '3안 임차', '4안 공동 사용'], [5400, 9300, 8700, 12000, 7600], 9000, '만 원', '2안'],
    ['큰 수', ['현행 유지', '1안', '2안'], [12345678, 23456789, 18765432], 20000000, '원', '1안'],
    ['강조 없음', ['현행 유지', '1안', '2안'], [10, 2400, 240], 300, '백만', ''],
  ]) {
    const n = (x) => x.toLocaleString('ko-KR');
    const fig = `도식=막대 자료=tb 행=값 ${hi ? `강조=${hi}` : ''} 한도=${limit} 한도이름=예산 단위="${unit}"`;
    build('bars', `---\n종류: 의사결정 보고서\n부서: 시험\n날짜: 2026. 11. 30.\n---\n# 막대 시험\n\n> 요약\n= 요약이다.\n\n## 대안검토\n\n- 예산 ${n(limit)}, 기준 100\n  = 예산은 ${n(limit)}, 기준은 100이다.\n\n::: 표 {#tb 제목="비교" 배지="각안 비교" 대본=가,나}\n| 구분 | ${names.join(' | ')} |\n|---|${'---:|'.repeat(v.length)}\n| 값 | ${v.map(n).join(' | ')} |\n:::\n\n::: 대본\n### 가 {${fig}}\n자막: 값을 [!솟음]견주어 [!한도]봅니다.\n### 다 {${fig}}\n자막: 값을 ${hi ? `[!솟음]견주어 [!한도]봅니다. ${names.slice(names.indexOf(names.find((x) => x.startsWith(hi))) + 1).map((x) => `[@tb-1-${names.indexOf(x) + 1}]다음 안도 봅니다.`).join(' ')}` : '[!솟음]견주어 [!한도]봅니다.'}\n### 나 {${fig}${hi ? ' 바꿀값=단가 기준=100 범위="50~150"' : ''}}\n자막: 값을 ${hi ? '[!올림]바꾸어 [!넘음]봅니다. [!되돌림]되돌립니다.' : '[!솟음]견주어 [!한도]봅니다.'}\n:::\n`);
    await go(at('bars.html'));
    const hit = await js(`const out=[];R.open('auto',['가','나','다'],-1);for(let i=0;i<3;i++)for(const t of [.35,.55,.7,.85,1]){R.seek(i,R.model.cues[i].dur*t);R.draw();await w(40);
const g=$('.r-film svg'),vis=e=>{let o=1;for(let x=e;x&&x!==g;x=x.parentElement)o*=+(x.getAttribute('opacity')??1);return o};
const T=[...g.querySelectorAll('text')].filter(e=>e.textContent.trim()&&vis(e)>.25).map(e=>{const r=e.getBoundingClientRect(),h=r.height;return{s:e.textContent,l:r.left,r:r.right,t:r.top+h*.2,b:r.bottom-h*.2}}),L=[...g.querySelectorAll('line')].map(e=>e.getBoundingClientRect()).filter(r=>r.width>300),box=g.getBoundingClientRect();
T.forEach((a,k)=>{T.slice(k+1).forEach(c=>{if(Math.min(a.r,c.r)-Math.max(a.l,c.l)>2&&Math.min(a.b,c.b)-Math.max(a.t,c.t)>2)out.push(i+'/'+t+' '+a.s+' × '+c.s)});L.forEach(r=>{const y=(r.top+r.bottom)/2;if(y>a.t+1&&y<a.b-1&&a.r>r.left&&a.l<r.right)out.push(i+'/'+t+' '+a.s+' × 선')});if(a.l<box.left-1||a.r>box.right+1||a.t<box.top-1||a.b>box.bottom+1)out.push(a.s+' 밖')})}return out`);
    check(`막대 글자가 겹치지 않는다: ${name}`, Array.isArray(hit) && !hit.length, hit);
    if (hi) {
      const shown = await js(`const n=(id)=>{R.open('badge',[id],-1);R.seek(0,99);R.draw();return [...$$('.r-film svg path')].filter(e=>e.getAttribute('fill')&&e.getAttribute('fill')!=='none').length};return [n('가'),n('다')]`);
      const hidden = names.length - 1 - names.findIndex((x) => x.startsWith(hi));
      check(`짚은 뒤의 안도 막대로 나온다: ${name}`, hidden ? shown[1] > shown[0] : shown[1] === shown[0], shown);
    }
  }

  // ── 셈한 높이와 화면: 배지가 다음 줄로 넘어간 항목, 두 줄 표 제목이 쪽을 넘기지 않고, 쪽 아래를 비우지도 않는다 ──
  {
    const long = '지하차도 침수 때 통제를 앞당기려고 수위계와 차단기를 함께 두고 담당자가 화면으로 확인하는 방식을 검토한다';
    const item = (i) => `- ${i}번 ${long.slice(0, 14 + ((i * 5) % 38)).trim()}\n  = ${i}번 ${long.slice(0, 18 + ((i * 7) % 36)).trim()}.${i % 3 ? `\n  ~ 출처: ${i}번 조사` : ''}`;
    const small = (i) => `::: 표 {제목="지하차도별 통제 시간과 출동 인원을 함께 견준 ${i}번째 표" 기준="최근 5년 평균, 자동차단은 시범 운영 평균" 단위="분"}\n| 구분 | 지금 | 뒤 |\n| --- | --- | --- |\n| 통제 | 4${i % 10} | ${i % 10} |\n:::`;
    const body = Array.from({length: 4}, (_, c) => `## ${c + 1}번째 장\n\n### 항목이 긴 절\n\n${Array.from({length: 34}, (_, i) => item(c * 34 + i + 1)).join('\n')}\n\n### 표가 이어지는 절\n\n${Array.from({length: 7}, (_, i) => `- ${i + 1}번째 표 앞의 글\n  = ${i + 1}번째 표를 앞에 둔다.\n\n${small(c * 7 + i + 1)}`).join('\n\n')}`).join('\n\n');
    fs.writeFileSync(at('tight.md'), `---\n종류: 의사결정 보고서\n형식: 풀버전\n대본: 없음\n부서: 시험처\n날짜: 2026. 11. 16.\n---\n\n# 높이 시험\n\n${body}\n`);
    const r = cli(['build', at('tight.md'), '-o', at('tight.html')]);
    check('배지와 표가 많은 긴 보고서가 넘침 경고 없이 완성된다', r.code === 0 && !r.text.includes('넘습니다'), r.text.slice(0, 600));
    await b.nav(at('tight.html'));
    for (const [v, name] of [['screen', '화면형'], ['paper', '서면형']]) {
      const m = await js(`$('#r-v-${v}').click();await w(300);const all=$$('.dk-page'),out=[];for(const p of all){if(p.dataset.dkView!=='${v}')continue;const d=p.querySelector('.r-doc');if(!d||p.querySelector('.r-cover,.r-tocp'))continue;K.go(all.indexOf(p));await w(60);const q=d.getBoundingClientRect(),k=q.width/d.offsetWidth,c=getComputedStyle(d);const kids=[...d.children].filter(x=>!x.matches('.r-no,style')&&x.getClientRects().length);const end=Math.max(...kids.map(x=>(x.getBoundingClientRect().bottom-q.top)/k));const f=kids[0].getBoundingClientRect();out.push({left:Math.round(d.clientHeight-parseFloat(c.paddingBottom)-end),open:!!kids[0].matches('.r-band,.r-un,.r-cp,h2,h3'),first:Math.round(f.height/k),wrap:[...d.querySelectorAll('.r-o')].filter(x=>{const b=x.querySelector('.r-bd'),t=x.querySelector('[data-dk-text]');if(!b||!t)return false;const l=[...t.getClientRects()].at(-1);return b.getBoundingClientRect().top>l.bottom-4}).length})}return out`);
      const list = Array.isArray(m) ? m : [];
      const over = list.map((x, i) => [i + 1, x.left]).filter((x) => x[1] < -2);
      // 폭이 0.4% 안에서 갈리는 줄은 넉넉한 쪽으로 세므로 한 쪽까지는 봐준다
    const waste = list.map((x, i) => [i + 1, x.left, list[i + 1]]).filter(([, left, next]) => next && !next.open && next.first < 70 && left > next.first + 16);
      check(`${name}: 셈한 높이가 화면과 맞아 넘치는 쪽도, 더 들어갈 자리를 두고 넘긴 쪽도 없다`, list.length > 8 && !over.length && waste.length < 2 && (v === 'paper' || list.some((x) => x.wrap)), {over, waste, m: list.length ? undefined : m, wrap: list.reduce((n, x) => n + x.wrap, 0)});
    }
    // 글꼴 다듬기를 끈 윈도: 크롬이 글자 폭을 픽셀로 반올림해도 글자 사이로 되돌려 줄과 쪽이 그대로다(report.css의 .r-grid)
    if (!(await rounds())) {
      const look = () => js(`const over=[],lines=[];for(const v of ['screen','paper']){$('#r-v-'+v).click();await w(300);for(const p of K.pages.filter(p=>p.dataset.dkView===v)){const d=p.querySelector('.r-doc');if(p.querySelector('.r-cover,.r-tocp'))continue;K.go(K.pages.indexOf(p));await w(20);const q=d.getBoundingClientRect(),k=q.width/d.offsetWidth;const end=Math.max(...[...d.children].filter(x=>!x.matches('.r-no,style')&&x.getClientRects().length).map(x=>(x.getBoundingClientRect().bottom-q.top)/k));const left=Math.round(d.clientHeight-parseFloat(getComputedStyle(d).paddingBottom)-end);if(left<-2)over.push([v,left]);for(const x of d.querySelectorAll('[data-dk-text]')){if(x.closest('svg')||x.querySelector('[data-dk-text]'))continue;const t=document.createTreeWalker(x,4),r=document.createRange(),s=[];let y=-1e9,n=0;while(t.nextNode())for(let i=0;i<t.currentNode.length;i++,n++){if(!t.currentNode.data[i].trim())continue;r.setStart(t.currentNode,i);r.setEnd(t.currentNode,i+1);const g=r.getClientRects()[0];if(g&&g.bottom>y+4*k&&g.top>y-6*k){s.push(n);y=g.bottom}}lines.push(x.textContent.slice(0,20)+' '+s)}}}return {on:document.body.classList.contains('r-grid'),over,lines}`);
      await b.nav(at('tight.html'));
      const plain = await look();
      const undo = await preset(b);
      await b.nav(at('tight.html'));
      await wear(b);
      await undo();
      const back = await look();
      const kept = await js(`return K.cleanHtml().split('<script')[0]`);
      await js(`document.body.classList.remove('r-grid')`);
      const raw = await look();
      await js(`document.body.classList.add('r-grid')`);
      const moved = (x) => x.lines.filter((l, i) => l !== plain.lines[i]);
      check('글자 폭을 반올림하는 윈도를 흉내 내면 줄이 밀린다(흉내가 맞는지)', !plain.on && plain.lines.length > 200 && moved(raw).length > 5, {on: plain.on, n: plain.lines.length, moved: moved(raw).length, over: raw.over});
      check('글자 폭을 반올림하는 윈도에서도 줄과 쪽이 그대로다', back.on && !plain.over.length && !back.over.length && !moved(back).length, {on: back.on, over: back.over, moved: moved(back).slice(0, 4)});
      // 인쇄: 화면 배율과 관계없이 1px 단위로 반올림된다. 종이 폭에서 인쇄 모양으로 줄을 다시 잰다
      const sheet = async () => {
        await b.send('Emulation.setEmulatedMedia', {media: 'print'});
        const r = await js(`$('#r-v-paper').click();await w(300);const out=[];for(const d of $$('.dk-page[data-dk-view=paper] .r-doc')){if(d.matches('.r-cover,.r-tocp'))continue;for(const x of d.querySelectorAll('[data-dk-text],.r-cp')){if(x.closest('svg')||!x.getClientRects().length)continue;const t=document.createTreeWalker(x,4),r=document.createRange();let y=-1e9,pos=0;const at=[];while(t.nextNode())for(let i=0;i<t.currentNode.length;i++,pos++){if(/\\s/.test(t.currentNode.data[i]))continue;r.setStart(t.currentNode,i);r.setEnd(t.currentNode,i+1);const g=r.getClientRects()[0];if(g&&g.top>y-6&&g.bottom>y+4){at.push(pos);y=g.bottom}}out.push(x.textContent.slice(0,24)+' '+at)}}return out`);
        await b.send('Emulation.setEmulatedMedia', {media: ''});
        return r;
      };
      const paper = await sheet();
      await js(`document.body.classList.remove('r-grid')`);
      const bare = await sheet();
      await js(`document.body.classList.add('r-grid')`);
      await b.nav(at('tight.html'));
      const real = await sheet();
      const off = (x) => (Array.isArray(x) && x.length === real.length ? x.filter((l, i) => l !== real[i]) : [x]);
      check('그 윈도에서 인쇄하거나 PDF로 뽑아도 줄이 그대로다', real.length > 150 && off(bare).length > 5 && !off(paper).length, {n: real.length, 그대로: off(bare).length, 되돌림: off(paper).slice(0, 4)});
      // 브라우저가 휴대폰 화면(배율 3)을 흉내 내도 글자는 1px 단위로 반올림된다
      const back1 = await preset(b);
      await b.send('Emulation.setDeviceMetricsOverride', {width: 360, height: 780, deviceScaleFactor: 3, mobile: true});
      await b.nav(at('tight.html'));
      const phone = await js(`return [document.body.classList.contains('r-grid'),document.documentElement.style.getPropertyValue('--r-dpr'),devicePixelRatio]`);
      await back1();
      await b.nav(at('tight.html'));
      const real3 = await js(`return document.body.classList.contains('r-grid')`);
      await size(1440, 810);
      check('화면 배율이 3인 것처럼 흉내 낼 때도 반올림하는 단위를 알아내고, 진짜 휴대폰처럼 반올림이 없으면 켜지 않는다', phone[0] === true && phone[1] === '1' && phone[2] === 3 && real3 === false, {phone, real3});
      // 고친 글을 임시 저장에서 되살려도 숫자의 몫이 다시 매겨진다
      const back2 = await preset(b);
      await b.nav(at('tight.html'));
      const share = `[...K.pages.find((p) => p.querySelector('.r-tb') && p.dataset.dkView === 'screen').querySelectorAll('[data-dk-text],.r-tb td')].map((e) => e.style.getPropertyValue('--u-d'))`;
      const first = await js(`return ${share}`);
      await js(`$('#r-v-screen').click();await w(200);const p=K.pages.find((p)=>p.querySelector('.r-tb')&&p.dataset.dkView==='screen');K.go(K.pages.indexOf(p));await w(100);K.setEditing(true);const e=p.querySelector('[data-dk-text]');e.closest('[contenteditable=true]').focus();const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r)`);
      await b.type('가');
      await b.until(`Object.values(localStorage).some((v) => v.includes('높이 시험') || v.length > 2000)`, 6000);
      await b.nav(at('tight.html'));
      const asked = await b.until('document.querySelector(".dk-banner [data-a=load]")', 5000);
      await js(`$('.dk-banner [data-a=load]').click();await w(300)`);
      const again = await js(`return ${share}`);
      await js(`localStorage.clear()`);
      await back2();
      check('그 윈도에서 임시 저장을 되살려도 글자 폭을 되돌리는 값이 다시 매겨진다', !!asked && first.length > 5 && first.every(Boolean) && again.length === first.length && again.every(Boolean) && again.slice(1).join() === first.slice(1).join(), {asked, first: first.slice(0, 5), again: again.slice(0, 5)});
      check('그 윈도에서 저장해도 되돌린 흔적이 파일에 남지 않는다', typeof kept === 'string' && !/r-grid|--r-dpr|--u-/.test(kept.replace(/<style[\s\S]*?<\/style>/g, '')), String(kept).length);
    }
  }

  // 접근성
  for (const f of ['one', 'full']) {
    await go(at(`${f}.html`));
    const r = await js(`bd(0).click();await w(300);R.pause();const vis=e=>e.offsetParent!==null&&getComputedStyle(e).visibility!=='hidden';
const un=$$('button,input,select,textarea').filter(vis).filter(e=>!(e.textContent.trim()||e.getAttribute('aria-label')||e.title||e.labels?.length)).map(e=>e.id||e.className);const ids=$$('[id]').map(e=>e.id),dup=ids.filter((x,i)=>ids.indexOf(x)!==i);
const L=c=>{const v=c.match(/[\\d.]+/g).slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};const bg=e=>{for(;e;e=e.parentElement){const c=getComputedStyle(e).backgroundColor;if(!/, 0\\)|transparent/.test(c))return c}return 'rgb(255,255,255)'};
const low=[];for(const e of $$('.dk-page.dk-active *,.r-side *')){if(!vis(e)||e.closest('svg')||e.disabled||![...e.childNodes].some(n=>n.nodeType===3&&n.data.trim()))continue;const s=getComputedStyle(e),a=L(s.color),c=L(bg(e)),x=(Math.max(a,c)+.05)/(Math.min(a,c)+.05),z=parseFloat(s.fontSize),need=z>=24||(z>=18.66&&+s.fontWeight>=700)?3:4.5;if(x<need)low.push((e.className||e.tagName)+' '+x.toFixed(1))}
const small=[...$$('.r-side button,.r-side input').filter(vis).filter(e=>{const r=e.getBoundingClientRect();return r.height<23.5||r.width<23.5}),...$$('.dk-page.dk-active .r-bd').filter(e=>{const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return y>70&&y<innerHeight-20&&![-12,12].every(d=>document.elementFromPoint(x,y+d)?.closest('.r-bd')===e)})].map(e=>(e.className||e.textContent)+' '+e.getBoundingClientRect().height.toFixed(0));return {un,dup,low,small,lang:document.documentElement.lang}`);
    check(`${f}: 이름 없는 단추·겹치는 id·흐린 글자·작은 단추가 없다`, !r.error && !r.un.length && !r.dup.length && !r.low.length && !r.small.length && r.lang === 'ko', r);
    // 설명 그림의 마지막 모습에서 흰 바탕 위 글자의 대비
    const low = await js(`const L=v=>{v=v.map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};const low=[];R.open('badge',R.model.cues.map(c=>c.id),-1);for(let i=0;i<R.P.list.length;i++){R.seek(i,99);await w(60);const g=$('.r-film svg'),k=g.getBoundingClientRect().width/g.viewBox.baseVal.width;for(const t of g.querySelectorAll('text')){const s=getComputedStyle(t),f=(s.fill.match(/[\\d.]+/g)||[0,0,0]).slice(0,3).map(Number);if(f.every(x=>x>250))continue;let o=1;for(let e=t;e&&e!==g;e=e.parentElement)o*=+getComputedStyle(e).opacity;if(o<.05)continue;const c=1.05/(L(f.map(x=>x*o+255*(1-o)))+.05),z=parseFloat(s.fontSize)*k;if(c<(z>=24||(z>=18.66&&+s.fontWeight>=700)?3:4.5))low.push(R.P.list[i]+':'+t.textContent+' '+c.toFixed(1))}}return low`);
    check(`${f}: 설명 그림의 마지막 모습에서 글자가 흐리지 않다`, Array.isArray(low) && !low.length, low);
  }
  const net = fs.readFileSync(at('full.html'), 'utf-8').replace(/<div id="dk-report-hwpx"[\s\S]*?<\/div>/, '');
  check('바깥 주소를 불러오지 않는다', !/(?:src|href)="https?:|url\(["']?https?:/.test(net));
  const errs = b.events.filter((x) => x.method === 'Runtime.exceptionThrown').map((x) => x.params.exceptionDetails.exception?.description || x.params.exceptionDetails.text);
  check('화면 오류가 없다', !errs.length, errs.slice(0, 3));
} finally {
  clearInterval(leave);
  await b.close();
}
console.log(`\n보고서 ${passes}개 통과, ${fails}개 실패`);
process.exit(fails ? 1 : 0);
