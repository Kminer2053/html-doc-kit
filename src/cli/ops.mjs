// build·ensure·check·extract·apply·upgrade
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {browserCheck, guardTemp} from './browser.mjs';
import {inspect, isOff, newerThan} from './check.mjs';
import {assetsFile, extractBody, nameOf, pageTitleOf, readSource, readSourceText, render, VERSION} from './core.mjs';
import {hidesEverything} from './css.mjs';
import {bodyOf, delAttr, findAll, hasAttr, inner, parse, readHtml} from './html.mjs';
import {auditReport, carry} from '../report/build.mjs';
import {fillVoices} from './speak.mjs';
import {giveVoice, voiceList} from './voice.mjs';

const MD = /\.(md|markdown)$/i;
const dirOf = (file) => path.dirname(path.resolve(file));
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
const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf-8')) || {};
  } catch {
    return {};
  }
};
// 기록은 편의 자료다. 쓰지 못해도 문서 작업을 막지 않는다
const writeJson = (f, v) => {
  try {
    fs.mkdirSync(path.dirname(f), {recursive: true});
    fs.writeFileSync(f, JSON.stringify(v, null, 1));
  } catch {}
};
const hashOf = (data) => crypto.createHash('sha256').update(data).digest('hex');

// 키트가 마지막으로 쓴 내용의 해시. 이것과 다르면 사용자(브라우저 저장 등)가 고친 파일이다
const generatedFile = (file) => path.join(dirOf(file), '.doc-kit', 'generated.json');
function remember(file, html) {
  const f = generatedFile(file);
  writeJson(f, {...readJson(f), [path.basename(file)]: hashOf(html)});
}
const isOurs = (file) => readJson(generatedFile(file))[path.basename(file)] === hashOf(fs.readFileSync(file));
const hasKit = (file) => /data-doc-kit=/.test(fs.readFileSync(file, 'latin1'));

// 1.9.1: 사용자가 브라우저에서 고친 글은 처음 원고(.md)에 없다. 한 번이라도 그런 글이 든 파일이면 적어 둔다.
// 키트가 apply·ensure로 다시 쓰면 해시는 "우리 것"이 되지만 그 글은 여전히 원고에 없다. 그래서 해시와 따로 적는다
const editedFile = (file) => path.join(dirOf(file), '.doc-kit', 'edited.json');
// 키트가 쓴 파일을 이름만 바꿔 복사한 것은 내용이 같으니 고친 파일이 아니다
function holdsEdits(file) {
  if (!fs.existsSync(file) || !hasKit(file)) return false;
  const all = readJson(generatedFile(file));
  const hash = hashOf(fs.readFileSync(file));
  const as = isOurs(file) ? path.basename(file) : Object.keys(all).find((n) => all[n] === hash);
  return !as || !!readJson(editedFile(file))[as];
}
// 결과 파일을 쓰는 자리는 모두 이곳을 거친다. 있던 파일의 글을 이어 쓴 것이면 고친 글이 있다는 표시도 잇는다(from: 글을 가져온 파일)
function put(file, html, from = file) {
  const edits = !!from && holdsEdits(from);
  const before = from && samePath(from, file) && fs.existsSync(file) ? hashOf(fs.readFileSync(file)) : null;
  fs.writeFileSync(file, html);
  remember(file, html);
  if (before) keepTaken(file, before, hashOf(html));
  const f = editedFile(file);
  const {[path.basename(file)]: was, ...rest} = readJson(f);
  if (edits) writeJson(f, {...rest, [path.basename(file)]: true});
  else if (was) writeJson(f, rest);
}
// extract로 꺼낸 본문이 파일의 어느 판에서 나왔는지. 꺼낸 뒤에 브라우저에서 또 고쳤거나, 꺼낸 본문이 아닌 옛 원고이면 apply가 그 글을 지운다
const takenFile = (file) => path.join(dirOf(file), '.doc-kit', 'extracted.json');
// 같은 폴더를 다른 경로로 불러도(맥의 /tmp와 /private/tmp, 링크 폴더, 윈도의 짧은 이름) 같은 본문으로 알아본다
const realPath = (f) => {
  try {
    return fs.realpathSync.native(f);
  } catch {
    return path.resolve(f);
  }
};
const takenKey = (bodyFile, file) => path.relative(realPath(dirOf(file)), realPath(bodyFile)); // 폴더째 옮겨도 이어지게
function recordTaken(bodyFile, file) {
  const f = takenFile(file);
  writeJson(f, {...readJson(f), [takenKey(bodyFile, file)]: {file: path.basename(file), hash: hashOf(fs.readFileSync(file))}});
}
// 키트가 파일을 다시 써도(apply·ensure·upgrade·voice) 바로 앞 판에서 꺼낸 본문은 그대로 쓸 수 있다.
// 그보다 앞서 꺼낸 본문은 잇지 않는다. 그 사이에 브라우저에서 고친 글이 그 본문에는 없다
function keepTaken(file, was, now) {
  const f = takenFile(file);
  const all = readJson(f);
  const mine = Object.entries(all).filter(([, t]) => t.file === path.basename(file) && t.hash === was);
  if (mine.length && was !== now) writeJson(f, {...all, ...Object.fromEntries(mine.map(([k, t]) => [k, {...t, hash: now}]))});
}
function tookFrom(bodyFile, file) {
  const t = readJson(takenFile(file))[takenKey(bodyFile, file)];
  return t && (t.file === path.basename(file) || t.hash === hashOf(fs.readFileSync(file))) ? t.hash : null;
}
const cliName = () => `node "${path.resolve(process.argv[1] || 'doc-kit.mjs')}"`;
const EDIT_STEPS = (file) => `1. ${cliName()} extract "${file}"  (고친 내용까지 든 본문을 꺼내고 경로를 알려 줍니다)\n2. 알려 준 본문 파일을 고칩니다\n3. ${cliName()} apply "<꺼낸 본문>" "${file}"`;

// 사본·결과 파일을 쓸 경로를 정한다. 있던 파일은 항상 백업하고, 사용자가 고친 파일은 덮어쓰지 않고 새 이름을 쓴다
function placeOutput(output, notices, opts) {
  if (!fs.existsSync(output)) return output;
  const keep = (f) => (opts.backup === false ? '건너뜀' : backup(f));
  if (isOurs(output) && !holdsEdits(output)) {
    notices.push(`${output}을 새로 만들었습니다. 이전 판: ${keep(output)}`);
    return output;
  }
  const saved = keep(output);
  const ext = path.extname(output);
  const stem = output.slice(0, output.length - ext.length);
  for (let n = 2; ; n++) {
    const to = `${stem}_${n}${ext}`;
    if (fs.existsSync(to) && (!isOurs(to) || holdsEdits(to))) continue;
    if (fs.existsSync(to)) keep(to);
    notices.push(`${output}에 사용자가 고친 내용이 있어 그대로 두고 ${to}를 새로 만들었습니다. 원본이 바뀐 내용은 새 파일에 있으니 필요하면 옮겨 주세요. 백업: ${saved}`);
    return to;
  }
}

// build·apply의 입력 HTML을 적어 둔다. 훅과 판정은 이 파일을 결과물로 치지 않는다
// .doc-kit 안의 입력이면 그 폴더의 inputs.json을 쓴다
const inputsFile = (file) => (path.basename(dirOf(file)) === '.doc-kit' ? path.join(dirOf(file), 'inputs.json') : path.join(dirOf(file), '.doc-kit', 'inputs.json'));
// 마크다운은 의사결정 보고서의 원고만 적는다. 원고를 고치고 되돌리기를 잊은 것을 훅이 알아본다
function recordInput(input, output, report = false) {
  if ((MD.test(input) && !report) || samePath(input, output)) return;
  const f = inputsFile(input);
  writeJson(f, {...readJson(f), [path.basename(input)]: path.resolve(output)});
}
// 입력으로 기록된 파일이면 결과 파일 경로를 돌려준다. 결과가 사라졌으면 더는 입력으로 보지 않는다
export function inputOf(file) {
  const to = readJson(inputsFile(file))[path.basename(file)];
  return to && fs.existsSync(to) ? to : null;
}

export function backup(file) {
  const dir = path.join(path.dirname(path.resolve(file)), '.doc-kit', 'backup');
  fs.mkdirSync(dir, {recursive: true});
  const to = path.join(dir, `${path.basename(file)}.${Date.now()}`);
  fs.copyFileSync(file, to);
  return to;
}

// 쪽 본문의 인라인 style을 뺀다. 복구 사다리에서만 쓴다
function withoutInlineStyles(src) {
  const pages = src.pages.map((p) => {
    const body = bodyOf(parse(`<body>${p.html}</body>`));
    findAll(body, (c) => hasAttr(c, 'style')).forEach((c) => delAttr(c, 'style'));
    return {...p, html: inner(body)};
  });
  return {...src, pages};
}

// ── 의사결정 보고서(1.9.0) ──
// 결과 파일이 이미 보고서이면 음성과 결정 기록을 이어 쓴다
function inherit(src, file, warn) {
  if (!src.report || !fs.existsSync(file)) return src;
  try {
    return carry(src, readSourceText(readHtml(file), dirOf(file), false, {}, () => {}), warn);
  } catch {
    return src;
  }
}
// 숫자 대조와 1쪽 넘침. 브라우저로 재지 못했으면 글자 폭으로 어림한 값을 쓴다
const ONE_LINE = 30; // 한 줄의 높이(px)
const OVER = /쪽 높이를 (?:약 )?\d+px 넘습니다$/;
function reviewReport(r, c6) {
  if (!r) return {bad: [], over: [], notes: []};
  const {bad, notes} = auditReport(r);
  // 어림은 줄을 하나 잘못 셀 수 있다. 한 줄 안쪽이면 넘쳤다고 하지 않고, 넘칠지 모른다고만 알린다. 멀쩡한 보고서를 넘친다고 사용자에게 전하는 모델이 있었다
  const seems = c6?.status === 'pass' ? [] : r.warnings.filter((w) => w.over);
  const side = (w) => (w.view === 'paper' ? '서면' : '화면');
  const guessed = seems.filter((w) => w.over > ONE_LINE).map((w) => `${side(w)} 1쪽 내용이 쪽 높이를 약 ${w.over}px 넘습니다`);
  const close = seems.filter((w) => w.over <= ONE_LINE).map((w) => `${side(w)} 1쪽이 거의 꽉 찼습니다. 브라우저로 재지 못해 한 쪽에 다 드는지는 확인하지 못했습니다`);
  const crowded = r.warnings.filter((w) => w.badges).map((w) => `화면 ${w.page}쪽의 배지가 ${w.badges}개입니다. 한 쪽에 5개까지 두세요`);
  const measured = (c6?.warnings || []).filter((w) => OVER.test(w));
  // 풀버전은 쪽을 나누므로 넘칠 일이 없다. 표의 한 줄이 한 쪽보다 길 때처럼 나눌 수 없는 것만 남는다. 몇 px은 글꼴 차이라 알리기만 한다
  const short = r.doc.form === 'short';
  const tall = measured.filter((w) => +/(\d+)px/.exec(w)[1] > 40);
  return {bad, notes: [...notes, ...crowded, ...close], guessed, measured: measured.length > 0, short, over: short ? [...measured, ...guessed] : tall};
}
const SHORTER = '문장을 줄이거나 자세한 내용을 붙임(::: 붙임)으로 옮기세요';
const UNCUT = '한 쪽보다 긴 것은 나누지 못해 인쇄하면 여러 장으로 이어집니다. 표의 한 줄이 길면 여러 줄로 나누세요';
const reportNotes = (r, c6) => {
  const v = reviewReport(r, c6);
  return {warnings: [...v.bad.map((m) => `숫자 대조: ${m}`), ...v.notes, ...(v.guessed || []), ...(v.over.length ? [v.short ? `한 쪽을 넘었습니다. ${SHORTER}` : UNCUT] : [])], mismatch: v.bad};
};

// 시험 파일에 써 보고 브라우저 시험을 통과하는 판을 고른다(복구 사다리).
// 스타일을 버린 판은 시험을 실제로 통과할 때만 쓴다. 그래도 안 되면 스타일 탓이 아니므로 원래 판을 그대로 둔다
async function renderChecked(src, opts, warn) {
  const tmp = path.join(os.tmpdir(), `doc-kit-try-${process.pid}-${Date.now()}.html`);
  const drop = guardTemp(tmp);
  const attempt = async (s, o) => {
    const html = render(s, o);
    fs.writeFileSync(tmp, html);
    return {html, c6: await browserCheck(tmp)};
  };
  // 브라우저 없이는 볼 수 없으므로, 문서 전체를 숨기는 규칙만 글자로 판정해 뺀다
  const withoutBrowser = (html, c6) => {
    if (!hidesEverything(src.css || '')) return {html, c6};
    warn('문서 전체를 숨기는 스타일이 있어 문서 스타일을 버리고 다시 만들었습니다');
    return {html: render(src, {...opts, dropCss: true}), c6};
  };
  try {
    // 보고서는 쪽 모양을 키트가 정한다. 버려 볼 문서 스타일이 없다
    if (src.report) return opts.noBrowser ? {html: render(src, opts), c6: {status: 'skip', reason: '--no-browser', warnings: []}} : await attempt(src, opts);
    if (opts.noBrowser) return withoutBrowser(render(src, opts), {status: 'skip', reason: '--no-browser', warnings: []});
    const first = await attempt(src, opts);
    if (first.c6.status === 'skip') return withoutBrowser(first.html, first.c6);
    // 브라우저 쪽 오류는 문서 탓이 아니다. 스타일을 버리지 않는다
    if (first.c6.status === 'pass' || first.c6.blame === 'env') return first;
    const bare = withoutInlineStyles(src);
    const steps = [
      [bare, opts, '인라인 스타일을 버리고'],
      [src, {...opts, dropCss: true}, '문서 스타일을 버리고'],
      [bare, {...opts, dropCss: true}, '문서 스타일과 인라인 스타일을 버리고'],
    ];
    for (const [s, o, what] of steps) {
      const next = await attempt(s, o);
      if (next.c6.status === 'pass') {
        warn(`${what} 다시 만들었습니다(${first.c6.reason})`);
        return next;
      }
    }
    return first;
  } finally {
    drop();
  }
}

// 입력으로 쓴 본문 HTML이 작업 폴더에 남으면 뷰어 없는 문서처럼 보인다. 결과를 만든 뒤 .doc-kit/sources/로 옮긴다(지우지 않는다)
function stashInput(input, output, warn) {
  if (MD.test(input) || samePath(input, output) || !fs.existsSync(input)) return;
  if (path.resolve(input).split(path.sep).includes('.doc-kit')) return;
  if (/data-doc-kit=/.test(fs.readFileSync(input, 'latin1'))) return;
  const dir = path.join(dirOf(input), '.doc-kit', 'sources');
  fs.mkdirSync(dir, {recursive: true});
  const ext = path.extname(input);
  let to = path.join(dir, path.basename(input));
  if (fs.existsSync(to)) to = path.join(dir, `${path.basename(input, ext)}.${Date.now()}${ext}`);
  try {
    fs.renameSync(input, to);
  } catch {
    fs.copyFileSync(input, to);
    fs.unlinkSync(input);
  }
  warn(`입력 본문 ${input}을 ${to}로 옮겼습니다. 뷰어가 없는 본문 파일이 문서처럼 남지 않게 하려는 것입니다. 고칠 때는 결과 파일에 extract를 쓰세요`);
}

export async function build(input, output, opts = {}) {
  const warnings = [];
  const warn = (m) => warnings.push(m);
  if (MD.test(input) && samePath(input, output)) throw new Error('결과 파일이 입력 마크다운과 같습니다. -o로 .html 경로를 지정하세요');
  // 경고만 하고 덮어쓰면 "고친 적 없으니 괜찮다"고 넘기는 모델이 있어 사용자의 글이 사라졌다. 만들기 전에 멈춘다
  if (!samePath(input, output) && holdsEdits(output)) throw new Error(`${output}을 덮어쓰지 않았습니다. 만든 뒤에 브라우저에서 고친 내용이 들어 있을 수 있고, ${input}에는 그 내용이 없습니다. 이 파일을 고치려면 이렇게 하세요\n${EDIT_STEPS(output)}\n고친 내용을 잇지 않고 새 문서로 만들려면 -o로 다른 파일 이름을 쓰세요`);
  const src = inherit(readSource(input, opts, warn), output, warn);
  const notices = [];
  if (src.report) await fillVoices(src.report, warn, (m) => notices.push(m));
  const {html, c6} = await renderChecked(src, opts, warn);
  const rep = reportNotes(src.report, c6);
  if (fs.existsSync(output) && opts.backup !== false) {
    const ours = isOurs(output);
    const saved = backup(output);
    if (ours && src.other) warn(`앞의 "${src.other}" 파일은 따로 남겼습니다. 백업: ${saved}`);
    if (!ours) warn(`기존 파일을 덮어썼습니다. 백업: ${saved}`);
  }
  put(output, html, samePath(input, output) ? output : null);
  recordInput(input, output, !!src.report);
  stashInput(input, output, warn);
  return {file: output, ...(rep.mismatch.length ? {mismatch: rep.mismatch} : {}), warnings: [...warnings, ...rep.warnings, ...c6.warnings], notices, c6, changed: true};
}

// 어떤 HTML이 와도 완성 파일로 만든다. 이미 완성이면 손대지 않는다. 입력 마크다운은 절대 쓰지 않는다
export async function ensure(file, opts = {}) {
  const warnings = [];
  const notices = [];
  const warn = (m) => warnings.push(m);
  const isMd = MD.test(file);
  const wanted = opts.output || (isMd ? file.replace(MD, '.html') : file);
  const inPlace = samePath(wanted, file);
  if (isMd && inPlace) throw new Error('결과 파일이 입력 마크다운과 같습니다. -o로 .html 경로를 지정하세요');
  const source = readHtml(file, {sniff: !isMd, warn});
  if (isOff(source)) return {file, excluded: true, warnings, notices, c6: {status: 'skip', reason: '제외 표식', warnings: []}, changed: false};
  const report = isMd ? {errors: ['입력이 마크다운입니다']} : inspect(source);
  if (report.newer) {
    warn(`파일의 키트(${report.version})가 설치된 키트(${VERSION})보다 새것이라 건드리지 않았습니다`);
    return {file, warnings, notices, c6: {status: 'skip', reason: '더 새 버전', warnings: []}, changed: false};
  }
  // 1.8.0: 담긴 글꼴에 없는 글자가 있으면(브라우저에서 새로 친 글자) 다시 입혀 그 글자까지 담는다
  const fill = !report.errors.length && (report.missing || []).length > 0;
  if (fill) notices.push(`글꼴에 없던 글자 ${report.missing.length}자를 채웠습니다: ${report.missing.slice(0, 10).join('')}${report.missing.length > 10 ? '…' : ''}`);
  if (fill) opts = {...opts, force: true};
  // 이미 완성된 파일도 --edit으로 여는 상태를 바꿀 수 있다
  if (!report.errors.length && opts.edit && opts.edit !== (readSourceText(source, dirOf(file), false, {}, () => {}).edit || 'off')) opts = {...opts, force: true};
  let c6 = null;
  if (!report.errors.length && !opts.force && !opts.noBrowser) c6 = await browserCheck(file);
  if (!report.errors.length && !opts.force && (opts.noBrowser || c6.status !== 'fail' || c6.blame === 'env')) {
    let to = wanted;
    if (!inPlace) {
      to = placeOutput(wanted, notices, opts);
      put(to, fs.readFileSync(file), file);
    }
    const rep = reportNotes(report.isReport && readSourceText(source, dirOf(file), false, {}, () => {}).report, c6);
    return {file: to, ...(rep.mismatch.length ? {mismatch: rep.mismatch} : {}), warnings: [...warnings, ...rep.warnings, ...(c6 ? c6.warnings : [])], notices, c6: c6 || {status: 'skip', reason: '--no-browser', warnings: []}, changed: !inPlace};
  }
  const raw = readSourceText(source, dirOf(file), isMd, opts, warn);
  if (inPlace && !raw.kit && warnings.includes('본문이 비어 있습니다')) throw new Error(`${file}: 본문이 비어 있어 파일을 고치지 않았습니다. 다 쓰지 못한 파일이거나, 닫지 않은 <style>·<script> 때문에 글이 보이지 않는 것일 수 있습니다`);
  const src = isMd ? inherit(raw, wanted, warn) : raw;
  // 목소리가 없던 판(1.9)의 보고서는 올릴 때 담는다. 그 뒤로는 글이 바뀐 조각만 다시 녹음한다
  if (src.report) await fillVoices(src.report, warn, (m) => notices.push(m), {stale: !isMd && !(report.version && newerThan('1.10.0', report.version))});
  const done = await renderChecked(src, opts, warn); // 문서 CSS는 새로 만든 판도 실패할 때만 버린다
  let to = wanted;
  if (!inPlace) to = placeOutput(wanted, notices, opts);
  const saved = inPlace && opts.backup !== false ? backup(file) : null;
  put(to, done.html, isMd ? null : file);
  const rep = reportNotes(src.report, done.c6);
  return {file: to, ...(rep.mismatch.length ? {mismatch: rep.mismatch} : {}), warnings: [...warnings, ...rep.warnings, ...done.c6.warnings], notices, c6: done.c6, changed: true, repaired: report.errors, ...(fill ? {filled: report.missing} : {}), backup: saved};
}

export async function check(file, opts = {}) {
  const readWarnings = [];
  const source = readHtml(file, {warn: (m) => readWarnings.push(m)});
  if (isOff(source)) return {file, status: 'excluded', errors: [], warnings: [], c6: {status: 'skip', reason: '제외 표식'}};
  const report = inspect(source);
  if (report.newer) return {file, status: 'complete', errors: [], warnings: [`파일의 키트(${report.version})가 설치된 키트(${VERSION})보다 새것이라 부품이 있는지만 보았습니다`], c6: {status: 'skip', reason: '더 새 버전', warnings: []}, pages: report.pages, ...(report.views ? {views: report.views} : {}), version: report.version};
  const c6 = report.errors.length || opts.noBrowser ? {status: 'skip', reason: report.errors.length ? 'C1~C5 실패' : '--no-browser', warnings: []} : await browserCheck(file);
  const errors = [...report.errors];
  if (c6.status === 'fail') errors.push(`C6 ${c6.reason}`);
  const rep = report.isReport && !report.errors.length ? reviewReport(readSourceText(source, dirOf(file), false, {}, () => {}).report, c6) : reviewReport(null);
  errors.push(...rep.bad.map((m) => `C7 숫자가 맞지 않습니다: ${m}`), ...(rep.over.length && !rep.short ? [`C7 ${rep.over.join(', ')}. ${UNCUT}`] : rep.over.length ? [`C7 1쪽 보고서가 한 쪽을 넘습니다${rep.measured ? '' : '(브라우저 없이 글자 폭으로 어림)'}: ${rep.over.join(', ')}. ${SHORTER}`] : []));
  const inputFor = errors.length ? inputOf(file) : null;
  const fontWarn = (report.missing || []).length ? [`글꼴에 없는 글자 ${report.missing.length}자(${report.missing.slice(0, 10).join('')}${report.missing.length > 10 ? '…' : ''})가 다른 PC에서 다른 글꼴로 보일 수 있습니다. ensure를 실행하면 채웁니다`] : [];
  const looseWarn = (report.loose || []).length ? [`파일 안에 담기지 않은 그림·음성·영상 ${report.loose.length}개(${report.loose.slice(0, 3).map(nameOf).join(', ')}${report.loose.length > 3 ? ' 등' : ''}). 문서만 옮기면 보이거나 들리지 않습니다`] : [];
  return {file, status: errors.length ? 'incomplete' : 'complete', errors, warnings: [...readWarnings, ...fontWarn, ...looseWarn, ...rep.notes, ...(rep.over.length ? [] : rep.guessed || []), ...(c6.warnings || []).filter((w) => !rep.over.includes(w))], c6, pages: report.pages, ...(report.views ? {views: report.views} : {}), version: report.version, ...(report.isReport ? {report: true} : {}), ...(inputFor ? {inputFor} : {})};
}

export function extract(file, output) {
  const warnings = [];
  const {body, assets, md} = extractBody(readHtml(file), (m) => warnings.push(m), dirOf(file));
  let to = output || path.join(dirOf(file), '.doc-kit', `${path.basename(file, path.extname(file))}.body.${md ? 'md' : 'html'}`);
  if (md && !MD.test(to)) {
    to = to.replace(/\.html?$/i, '') + '.md';
    warnings.push(`의사결정 보고서의 원고는 마크다운이라 ${to}로 꺼냈습니다`);
  }
  if (samePath(file, to)) throw new Error('본문을 원래 파일에 쓰면 뷰어·편집기가 사라집니다. -o를 빼면 .doc-kit 폴더에 저장합니다');
  fs.mkdirSync(path.dirname(to), {recursive: true});
  if (fs.existsSync(to)) backup(to);
  fs.writeFileSync(to, body);
  if (assets.length) fs.writeFileSync(assetsFile(to), JSON.stringify(assets));
  if (md) recordInput(to, file, true);
  recordTaken(to, file);
  return {file: to, warnings};
}

// 본문 파일을 완성 파일로 되돌린다. 문서 id를 잇고 판 번호를 올린다
export async function apply(bodyFile, file, opts = {}) {
  const warnings = [];
  const warn = (m) => warnings.push(m);
  let src = readSource(bodyFile, opts, warn);
  let oldCount = null;
  if (fs.existsSync(file)) {
    const {newer, version} = inspect(readHtml(file));
    if (newer) throw new Error(`${file}은 더 새 키트(${version})로 만든 파일이라 고치지 않았습니다. update로 키트(지금 ${VERSION})를 올린 뒤 다시 실행하세요`);
    const old = readSourceText(readHtml(file), dirOf(file), false, {}, () => {});
    if (!old.kit) throw new Error(`${file}은 키트 파일이 아니라 덮어쓰지 않았습니다. 새로 만들려면 build를 쓰세요`);
    // 처음 원고나 앞서 꺼낸 본문으로 되돌리면 그 뒤에 브라우저에서 고친 글이 사라진다
    const taken = tookFrom(bodyFile, file);
    if (holdsEdits(file) && taken !== hashOf(fs.readFileSync(file))) throw new Error(`${file}을 고치지 않았습니다. ${taken ? `${bodyFile}을 꺼낸 뒤에 브라우저에서 고친 내용이 있습니다` : `브라우저에서 고친 내용이 들어 있을 수 있는데, ${bodyFile}은 이 파일에서 꺼낸 본문이 아니라 그 내용이 없습니다`}. 다시 꺼내 고친 뒤 되돌리세요\n${EDIT_STEPS(file)}`);
    if (old.report && !src.report) throw new Error(`${file}은 의사결정 보고서입니다. extract로 꺼낸 원고(.md)를 고쳐 되돌리세요. 파일을 고치지 않았습니다`);
    src = carry(src, old, warn, true);
    src.kit = {...old.kit, base: ''};
    // 보고서의 쪽은 글의 양에 따라 저절로 나뉜다
    if (!src.report) oldCount = old.pages.length;
    if (!src.docTitle) src.docTitle = old.docTitle;
    // 본문 파일에 글꼴 표식이 없으면 원래 파일의 형태(가벼운 형태 등)를 잇는다
    if (!src.font && old.font) src.font = old.font;
    if (!src.edit && old.edit) src.edit = old.edit;
    // 문서 제목이 첫 쪽 제목에서 온 경우에는 첫 쪽 제목을 고치면 함께 바뀐다
    const before = old.pages[0] ? pageTitleOf(old.pages[0]) : '';
    const after = src.pages[0] ? pageTitleOf(src.pages[0]) : '';
    if (src.docTitle === old.docTitle && old.docTitle === before && after && after !== before) src.docTitle = after;
  }
  const notices = [];
  if (src.report) await fillVoices(src.report, warn, (m) => notices.push(m));
  const {html, c6} = await renderChecked(src, opts, warn);
  const saved = fs.existsSync(file) ? backup(file) : null;
  put(file, html);
  recordInput(bodyFile, file, !!src.report);
  const shrunk = oldCount !== null && src.pages.length < oldCount;
  if (shrunk) warn(`${oldCount}쪽이 ${src.pages.length}쪽으로 줄었습니다. 일부 쪽만 담은 본문이었다면 extract로 전체를 꺼내 다시 apply 하세요(일부러 지운 것이면 --shrink). 백업: ${saved}`);
  return {file, warnings: [...warnings, ...reportNotes(src.report, c6).warnings, ...c6.warnings], notices, c6, changed: true, shrunk: shrunk && !opts.shrink};
}

// 설명 대본에 목소리를 담는다. 고를 것이 없으면 지금 담긴 목소리를 보여 준다
export async function voice(file, opts = {}, log) {
  const warnings = [];
  const source = readHtml(file);
  const report = inspect(source);
  if (!report.isReport) throw new Error(`${file}은 의사결정 보고서가 아닙니다. 목소리는 의사결정 보고서에만 담습니다`);
  if (report.newer) throw new Error(`${file}은 더 새 키트(${report.version})로 만든 파일이라 고치지 않았습니다. update로 키트(지금 ${VERSION})를 올린 뒤 다시 실행하세요`);
  if (report.errors.length) throw new Error(`${file}이 온전하지 않습니다(${report.errors[0]}). ensure를 먼저 실행하세요`);
  const src = readSourceText(source, dirOf(file), false, {}, (m) => warnings.push(m));
  const done = await giveVoice(src.report, file, opts, log);
  const list = voiceList(src.report);
  if (!done.put?.length && !done.small) return {file, warnings, notices: [], changed: false, list, ...done, c6: {status: 'pass', warnings: []}};
  const {html, c6} = await renderChecked(src, opts, (m) => warnings.push(m));
  const saved = backup(file);
  put(file, html);
  if (done.lost?.length) warnings.push(`이름이 맞지 않아 넣지 않은 파일: ${done.lost.join(', ')}`);
  return {file, warnings: [...warnings, ...c6.warnings], notices: [], c6, changed: true, list, backup: saved, size: html.length, ...done};
}

export async function upgrade(file, opts = {}) {
  const warnings = [];
  const report = inspect(readHtml(file));
  if (report.newer) return {file, warnings: [`파일의 키트(${report.version})가 더 새것입니다`], notices: [], changed: false, c6: {status: 'skip', warnings: []}};
  if (report.version === VERSION && !report.errors.length) return {file, warnings, notices: [], changed: false, c6: {status: 'skip', reason: '이미 최신', warnings: []}};
  // 옛 버전은 해시가 맞아도 다시 입힌다(ensure는 온전한 옛 파일을 그대로 둔다)
  return ensure(file, {...opts, force: true});
}
