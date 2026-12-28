// 화면에서 고친 글을 모델로 되돌린다. 글의 정본은 본문이고, 짜임의 정본은 dk-report-data다. 노드(parse5)와 브라우저(DOM)가 같이 쓴다
import {pickAt} from './figs.mjs';
import {cellRef, cueText, defaultOptions, estimate, itemsOf, attItems, tablesOf} from './parse.mjs';
import {clean} from './keep.mjs';
import {noTags} from './spec.mjs';

const attrOf = (n, k) => (n.getAttribute ? n.getAttribute(k) : (n.attrs || []).find((a) => a.name === k)?.value) || '';
// 글자 칸의 HTML → 원고 글. 굵게는 **, 색·크기·밑줄·링크는 태그째 남긴다
export function mdOf(node) {
  let s = '';
  for (const n of node.childNodes || []) {
    const name = n.nodeName.toLowerCase();
    if (name === '#text') s += (n.value ?? n.data ?? '').replace(/\u00a0/g, ' ');
    else if (name === 'br') s += ' ';
    else if (name.startsWith('#') || /^(style|script|button)$/.test(name)) continue;
    else {
      const inner = mdOf(n);
      // 줄을 맞추려고 묶은 것(keep.mjs)은 원고에 남기지 않는다
      const style = /^r-[wx]$/.test(attrOf(n, 'class')) ? '' : attrOf(n, 'style').replace(/"/g, "'").replace(/white-space[^;]*;?/g, '').trim();
      if (!inner.trim()) s += inner;
      else if (/^(b|strong)$/.test(name) || /font-weight:\s*(bold|700)/.test(style)) {
        const rest = style.replace(/font-weight:\s*(bold|700);?/, '').trim();
        const b = `**${inner.trim()}**`;
        s += (/^\s/.test(inner) ? ' ' : '') + (rest ? `<span style="${rest}">${b}</span>` : b) + (/\s$/.test(inner) ? ' ' : '');
      } else if (name === 'a' && attrOf(n, 'href')) s += `<a href="${attrOf(n, 'href')}">${inner}</a>`;
      else if (/^(u|s|sub|sup|em|i)$/.test(name)) s += `<${name}>${inner}</${name}>`;
      else if (style) s += `<span style="${style}">${inner}</span>`;
      else s += inner;
    }
  }
  // 어절을 지키느라 나눈 굵게·밑줄·링크를 다시 하나로 잇는다
  return clean(s)
    .replace(/\*\*(\s*)\*\*/g, '$1')
    .replace(/<\/(u|s|sub|sup|em|i)>(\s*)<\1>/g, '$2')
    .replace(/<(a|span)( [^>]*)>((?:(?!<\/?\1[ >]).)*)<\/\1>(\s*)(?=<\1\2>)/g, (m, t, at, inner, gap) => `<${t}${at}>${inner}${gap}\u0000`)
    .replace(/\u0000<(?:a|span) [^>]*>/g, '')
    .replace(/\s+/g, ' ');
}

// 담긴 자료 → 모델
export function modelOf(data) {
  const doc = structuredClone(data);
  doc.errors = [];
  for (const x of [...itemsOf(doc), ...attItems(doc)]) {
    x.why ||= [];
    if (x.t === 'fig') x.spec.rows = x.rows;
  }
  for (const c of doc.cues) {
    c.spec.rows = c.rows;
    c.skip = !!c.skip;
    c.noFig = !!c.noFig;
    refresh(doc, c);
  }
  return doc;
}
export function refresh(doc, c) {
  cueText(c);
  c.marks.forEach((m) => m.k === '@' && (m.v = cellRef(doc, m.v) || m.v));
  estimate(c);
}
// 도식은 표의 줄·칸을 이름으로 찾는다. 화면에서 그 이름을 고쳐도 같은 자리를 찾게, 처음 가리킨 자리를 적어 둔다
const LINKS = new WeakMap();
const lineNames = (rows) => rows.map((r, i) => (i ? r[0] : '\u0000'));
const colNames = (rows) => rows[0].map((x, i) => (i ? x : '\u0000'));
const nameOf = (s) => String(s ?? '').replace(/\*\*/g, '').trim();
function linksOf(doc) {
  if (LINKS.has(doc)) return LINKS.get(doc);
  const out = [];
  const tables = tablesOf(doc);
  const add = (o, k, t, names, v, wrap = (x) => x) => {
    const i = t ? pickAt(names(t.rows), v) : -1;
    if (i > 0) out.push({o, k, t, names, i, v, was: o[k], wrap});
  };
  for (const spec of [...[...itemsOf(doc), ...attItems(doc)].filter((x) => x.t === 'fig').map((x) => x.spec), ...doc.cues.map((c) => c.spec)]) {
    if (!spec.rows?.length) {
      const t = tables.find((x) => x.id === String(spec['자료'] || tables[0]?.id).replace(/^@/, ''));
      for (const k of ['행', '곁']) if (spec[k]) add(spec, k, t, lineNames, spec[k]);
      if (spec['강조']) add(spec, '강조', t, colNames, spec['강조']);
    }
    for (const k of ['안', '묶음']) {
      const m = /^(@?([^:]+):)(.+)$/.exec(typeof spec[k] === 'string' ? spec[k] : '');
      if (m) add(spec, k, tables.find((x) => x.id === m[2]), lineNames, m[3], (x) => m[1] + x);
    }
  }
  LINKS.set(doc, out);
  return out;
}
function follow(doc) {
  for (const l of linksOf(doc)) {
    const now = l.names(l.t.rows);
    l.o[l.k] = pickAt(now, l.v) === l.i || !nameOf(now[l.i]) ? l.was : l.wrap(nameOf(now[l.i]));
  }
}
// 표를 읽어 온다. 고친 칸의 옛 값은 doc.was에 남겨, 본문과 자막에 옛 숫자가 남았는지 살핀다
function takeTable(doc, t, cell) {
  const rows = t.rows.map((r, i) => r.map((c, j) => cell(`${t.id}-${i}-${j}`)?.trim() ?? c));
  let moved = false;
  rows.forEach((r, i) => r.forEach((now, j) => {
    const old = t.rows[i][j];
    if (now === old) return;
    if (!i || !j) return void (moved = true);
    const id = `${t.id}-${i}-${j}`;
    doc.was ||= {};
    if (!(id in doc.was)) doc.was[id] = old;
    else if (doc.was[id] === now) delete doc.was[id];
  }));
  if (!moved) return void (t.rows = rows);
  // 자막의 [@표:줄/칸]은 이름이 달라지면 자리 번호로 바꿔 적는다. [!줄 이름]은 새 이름을 따른다
  const at = /\[\s*@\s*([^\]]+?)\s*\]/g;
  const seen = new Map();
  doc.cues.forEach((c) => ['capRaw', 'sayRaw'].forEach((k) => c[k] && [...c[k].matchAll(at)].forEach((m) => m[1].startsWith(`${t.id}:`) && seen.set(m[1], cellRef(doc, m[1])))));
  const was = t.rows;
  t.rows = rows;
  // 결정 묶음에 따로 적은 안도 표의 안 이름과 같으면 함께 바꾼다
  const d = doc.decision;
  if (d?.own) was[0].forEach((h, j) => {
    const [a, b] = [nameOf(h), nameOf(rows[0][j])];
    if (!j || !a || !b || a === b) return;
    const to = (o) => (o === a || (/\s/.test(a) && o.startsWith(a)) ? b + o.slice(a.length) : o);
    d.pick = to(d.pick || '');
    d.options = d.options.map(to);
  });
  for (const c of doc.cues) for (const k of ['capRaw', 'sayRaw']) {
    if (!c[k]) continue;
    c[k] = c[k].replace(at, (m, v) => (seen.get(v) && cellRef(doc, v) !== seen.get(v) ? `[@${seen.get(v)}]` : m));
    if (c.spec['자료'] === t.id && !c.rows?.length) was.forEach((r, i) => i && [0, 1].forEach((j) => r[j] && nameOf(rows[i][j]) && r[j] !== rows[i][j] && (c[k] = c[k].replaceAll(`[!${r[j]}]`, `[!${nameOf(rows[i][j])}]`))));
  }
}
// text(이름, 's'|'w'|'*')와 cell(이름)은 화면의 글을 돌려준다. 그 자리가 없으면 null, 지웠으면 빈 글이다
export function overlay(doc, text, cell) {
  linksOf(doc);
  const take = (o, key, id, k) => {
    const t = text(id, k);
    if (t !== null && t !== undefined) o[key] = t.trim();
  };
  take(doc, 'title', 'title', '*');
  doc.title = noTags(doc.title).replace(/\*\*/g, '').trim();
  if (doc.sum) ['s', 'w'].forEach((k) => take(doc.sum, k, 'sum', k));
  for (const c of doc.chapters) {
    take(c, 'title', c.id, '*');
    c.sections.forEach((s) => take(s, 'title', s.id, '*'));
  }
  doc.atts.forEach((a) => take(a, 'title', a.id, '*'));
  for (const x of [...itemsOf(doc), ...attItems(doc)]) {
    if (x.t === 'item') {
      take(x, 's', x.id, 's');
      take(x, 'w', x.id, 'w');
    } else take(x, 'title', `${x.id}.title`, '*');
    if (x.t === 'table') takeTable(doc, x, cell);
  }
  follow(doc);
  // 고를 안은 본문에서 뽑는다. 안의 이름을 고치면 이미 적은 결정도 같은 안의 새 이름을 따른다
  const d = doc.decision;
  const now = d && !d.own ? defaultOptions(doc) : [];
  if (now.length) {
    const i = now.length === d.options.length ? d.options.indexOf(d.pick) : -1;
    if (i >= 0) d.pick = now[i];
    d.options = now;
  }
  return doc;
}
// 화면과 서면의 글을 모두 지운 항목은 문서에서 뺀다(파일을 다시 짤 때)
export function prune(doc) {
  const live = (x) => x.t !== 'item' || x.s || x.w;
  doc.chapters.forEach((c) => c.sections.forEach((s) => (s.items = s.items.filter(live))));
  doc.atts.forEach((a) => (a.items = a.items.filter(live)));
  return doc;
}

// 고친 자막을 원고 꼴(표시가 든 글)로 되돌린다. 표시는 고치지 않은 앞뒤 글자를 따라 자리를 지킨다
export function recap(c, text) {
  const marks = [];
  let old = '';
  const read = (raw, push) => {
    for (const p of String(raw || '').split(/(\[\s*[@!][^\]]+\])/)) /^\[\s*[@!]/.test(p) ? push(p) : (old += p);
  };
  read(c.capRaw, (m) => marks.push({m, at: old.length}));
  if (!marks.length && c.sayRaw) {
    // 표시가 읽는 글에만 있으면 같은 비율 자리로 옮긴다
    const cap = old;
    old = '';
    read(c.sayRaw, (m) => marks.push({m, at: old.length}));
    const k = cap.length / (old.length || 1);
    marks.forEach((x) => (x.at = Math.round(x.at * k)));
    old = cap;
  }
  let a = 0;
  while (a < old.length && a < text.length && old[a] === text[a]) a++;
  let b = 0;
  while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
  let out = '';
  let at = 0;
  for (const x of marks) {
    const to = x.at <= a ? x.at : x.at >= old.length - b ? text.length - (old.length - x.at) : Math.min(a, text.length);
    out += text.slice(at, Math.max(at, to)) + x.m;
    at = Math.max(at, to);
  }
  c.capRaw = out + text.slice(at);
  // 읽는 글은 고친 자막에서 새로 만든다
  delete c.sayRaw;
}
