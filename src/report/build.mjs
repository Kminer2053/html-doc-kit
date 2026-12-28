// 의사결정 보고서를 키트에 잇는 문. 원고 → 쪽과 부품, 파일 → 모델
import {attr, byId, findAll, hasAttr} from '../cli/html.mjs';
import {REPORT_CSS, REPORT_HWPX, REPORT_JS} from '../cli/assets.gen.mjs';
import {strays} from './measure.mjs';
import {dataOf, layout} from './pages.mjs';
import {advise, attItems, estimate, fresh, frontMatter, isReport, itemsOf, leftovers, parse, reconcile, sweep, tablesOf, toSource} from './parse.mjs';
import {mdOf, modelOf, overlay, prune} from './sync.mjs';

export {nearlyReport} from './parse.mjs';
export const REPORT_IDS = ['dk-report-data', 'dk-report-hwpx', 'dk-report-style'];
// 옛 판(1.8.1까지)의 키트는 이름을 모르는 <script>가 든 파일을 망가진 것으로 보고 일반 문서로 다시 만든다. 그러면 보고서 부품이 사라진다.
// 그래서 보고서 코드는 키트 코드와 한 <script>에 이어 붙이고, 자료와 음성은 숨은 <div>에 담는다. 옛 판은 "더 새것"으로 보고 건드리지 않는다
export const REPORT_JOIN = '\n/*dk-report-code*/\n';
export const isReportSource = (text) => {
  const fm = frontMatter(text);
  return !!fm && isReport(fm.meta);
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

export function reportFromMarkdown(source, opts, warn) {
  const doc = parse(source, opts.title);
  const list = (a) => a.map((m) => `- ${m}`).join('\n');
  if (opts.loose && doc.errors.length && doc.errors.every((m) => doc.soft?.has(m))) {
    doc.errors.forEach((m) => warn(`빼고 만든 곳: ${m}`));
    sweep(doc);
    doc.errors = [];
  }
  delete doc.soft;
  if (doc.errors.length) throw new Error(`의사결정 보고서 원고에 고칠 곳이 ${doc.errors.length}곳 있습니다\n${list(doc.errors)}`);
  const rec = reconcile(doc);
  // loose: 고칠 모델이 없는 자리(훅)에서는 만들고, 다른 곳은 경고와 화면의 단추로 알린다
  if (rec.bad.length && !opts.loose) throw new Error(`숫자가 맞지 않아 만들지 않았습니다. 원고를 고친 뒤 다시 실행하세요\n${list(rec.bad.map((b) => b.m))}`);
  rec.notes.forEach(warn);
  advise(doc).forEach((m) => warn(`권함: ${m}`));
  delete doc.trimmed;
  const odd = strays(toSource(doc));
  if (odd.length) warn(`한글 파일과 줄이 달라질 수 있는 글자가 있습니다: ${odd.slice(0, 12).join(' ')}. 글꼴에 없는 글자라 폭이 PC마다 다릅니다. 다른 글자로 바꾸세요`);
  return pack(doc, {});
}
// 쪽은 언제나 모델에서 새로 짠다
function pack(doc, audio) {
  const {pages, badges, warnings} = layout(doc);
  return {pages, css: '', docTitle: doc.title, plain: false, font: 'full', kit: null, report: {doc, audio, badges, warnings}};
}

// 앞 판에서 이어 쓸 것: 글이 그대로인 조각의 음성, 원고에 적지 않은 결정 기록
// 같은 이름의 파일에 다른 안건이 들어 있을 수 있다. 제목이나 고를 안이 같거나 글이 셋에 하나는 겹쳐야 같은 보고서로 본다
const flat = (s) => String(s || '').replace(/\s+/g, '');
function sameReport(a, b) {
  if (flat(a.title) === flat(b.title)) return true;
  const [x, y] = [a, b].map((d) => (d.decision?.options || []).map(flat).sort().join('|'));
  if (x && x.includes('|') && x === y) return true;
  const [p, q] = [a, b].map((d) => new Set([...itemsOf(d), ...attItems(d)].filter((i) => i.t === 'item').map((i) => flat(i.s))));
  return [...p].filter((s) => q.has(s)).length >= Math.max(1, Math.min(p.size, q.size) / 3);
}
export function carry(src, old, warn, same = false) {
  if (!src.report || !old?.report) return src;
  const {doc, audio} = src.report;
  if (!same && !sameReport(doc, old.report.doc)) {
    const has = [old.report.doc.decision?.pick && '결정 기록', old.report.doc.cues.some((c) => c.voice) && '음성'].filter(Boolean);
    if (has.length) warn(`같은 이름의 파일에 있던 "${old.report.doc.title}" 보고서와 안건이 달라 ${has.join('과 ')}을 옮기지 않았습니다`);
    return {...src, other: old.report.doc.title};
  }
  let kept = 0;
  for (const c of doc.cues) {
    const has = old.report.doc.cues.filter((x) => x.voice && old.report.audio[x.id]);
    // 글이 바뀐 조각은 옛 음성을 틀지 않지만, 어느 목소리로 다시 만들어야 하는지 남겨 둔다
    const o = has.find((x) => x.id === c.id && x.voice.say === c.say) || has.find((x) => x.voice.say === c.say) || has.find((x) => x.id === c.id);
    if (!o || c.voice) continue;
    c.voice = o.voice;
    audio[c.id] = old.report.audio[o.id];
    estimate(c);
    if (fresh(c)) kept++;
  }
  const lost = old.report.doc.cues.filter((c) => fresh(c)).length - kept;
  if (lost > 0) warn(`글이 바뀐 설명 ${lost}개는 담긴 음성을 쓰지 못해 PC 목소리로 읽습니다. voice 명령으로 다시 합성하세요`);
  // 표의 숫자만 고치고 본문이나 자막에는 옛 숫자를 남겼는지
  const was = {};
  for (const t of tablesOf(doc)) {
    const o = tablesOf(old.report.doc).find((x) => x.id === t.id);
    if (!o || o.rows.length !== t.rows.length || o.rows.some((r, i) => r.length !== t.rows[i].length || r[0] !== t.rows[i][0]) || o.rows[0].join('|') !== t.rows[0].join('|')) continue;
    o.rows.forEach((r, i) => r.forEach((c, j) => i && j && c !== t.rows[i][j] && (was[`${t.id}-${i}-${j}`] = c)));
  }
  leftovers(doc, was).forEach((x) => warn(`숫자 확인: ${x.m}`));
  const d = old.report.doc.decision;
  if (d?.pick && !doc.decision.pick) {
    doc.decision = {...doc.decision, pick: d.pick, cond: d.cond, date: d.date, who: d.who};
    const known = !doc.decision.options.length || doc.decision.options.includes(d.pick) || !old.report.doc.decision.options.includes(d.pick);
    warn(`파일에 남아 있던 결정 기록을 이어 두었습니다: ${d.pick}${known ? '' : '. 고를 안의 이름이 바뀌었으니 결정 기록도 맞는지 확인하세요'}`);
    return {...pack(doc, audio), kit: src.kit, edit: src.edit};
  }
  return src;
}

// 파일 → 모델. 글은 본문(화면에서 고친 것)이 정본이다
export function readReport(tree, warn) {
  const text = (n) => (n ? n.childNodes.map((c) => c.value || '').join('') : '');
  let data;
  try {
    data = JSON.parse(text(byId(tree, 'dk-report-data')));
  } catch {
    return null;
  }
  if (!data?.title || !Array.isArray(data.chapters)) return null;
  const root = byId(tree, 'dk-document');
  const words = new Map();
  const cells = new Map();
  findAll(root, (n) => hasAttr(n, 'data-dk-text')).forEach((n) => {
    const c = attr(n, 'data-c');
    if (c) return void (cells.has(c) || cells.set(c, mdOf(n)));
    const k = `${attr(n, 'data-p')}/${attr(n, 'data-k')}`;
    if (!words.has(k)) words.set(k, mdOf(n));
  });
  let doc;
  try {
    doc = prune(overlay(modelOf(data), (id, k) => words.get(`${id}/${k}`) ?? null, (id) => cells.get(id) ?? null));
  } catch (e) {
    warn(`보고서 자료를 읽지 못했습니다(${e.message})`);
    return null;
  }
  const audio = {};
  findAll(tree, (n) => !!attr(n, 'data-dk-audio')).forEach((n) => (audio[attr(n, 'data-dk-audio')] = text(n).trim()));
  doc.cues.forEach((c) => c.voice && !audio[c.id] && (delete c.voice, estimate(c)));
  return pack(doc, audio);
}
export const reportText = (r) => toSource(r.doc).replace(/^(---\n[\s\S]*?\n---\n)/, '$1<!-- html-doc-kit 의사결정 보고서 원고. 고친 뒤 apply로 되돌립니다 -->\n');

// 문서에 함께 넣는 부품. 코드는 키트 코드 바로 뒤에 온다
export function reportParts(r) {
  const data = dataOf(r.doc, r.badges);
  const audio = r.doc.cues.filter((c) => c.voice && r.audio[c.id]).map((c) => `<div data-dk-audio="${esc(c.id)}" hidden="">${r.audio[c.id]}</div>`).join('\n');
  return {
    style: `<style id="dk-report-style">${REPORT_CSS}</style>`,
    data: `<div id="dk-report-data" hidden="">${json(data).replace(/&/g, '\\u0026')}</div>${audio}<div id="dk-report-hwpx" hidden="">${REPORT_HWPX}</div>`,
    code: REPORT_JOIN + REPORT_JS,
    // 설명 화면의 단추·도식 이름까지 같은 글꼴로 보이게 코드에 든 한글도 담는다
    text: JSON.stringify(data) + [...new Set(REPORT_JS.match(/[가-힣]/g) || [])].join(''),
  };
}
// 원고 없이 파일만 보고 하는 내용 검사(check·ensure): 숫자와 음성
export function auditReport(r) {
  const rec = reconcile(r.doc);
  const stale = r.doc.cues.filter((c) => c.voice && !fresh(c)).map((c) => c.id);
  return {bad: rec.bad.map((b) => b.m), notes: [...rec.notes, ...(stale.length ? [`글을 고친 뒤 다시 합성하지 않은 설명이 있습니다: ${stale.join(', ')}. 그 부분만 PC 목소리로 읽습니다`] : [])], count: rec.count};
}
