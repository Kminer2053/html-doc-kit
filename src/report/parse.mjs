// 의사결정 보고서 원고(마크다운) ↔ 모델. 화면 문장과 서면 문장(=)을 짝으로 읽는다
// 모델: {meta, form 'short'|'full', title, titleW, sum{s,w}, chapters[{title,sections[{title,badge,items}]}], atts[{id,title,items}], cues[], decision}
import {KINDS, NOW, axisRows, barData, goalSide, goalUp, isMonth, kindOf, knobOf, laterOf, limitIn, pickAt, troubleOf} from './figs.mjs';
import {blank, checkSum, close, differ, digitsOf, figures, flipped, isMoney, josa, missingIn, plans, same, sayOf, unitsOf} from './text.mjs';
import {clean} from './keep.mjs';
import {noTags} from './spec.mjs';

export const BADGES = ['각안 비교', '바꿔 보기', '설명', '근거', '붙임'];
const MAX_BADGES = 5;
export const TAIL = 0.55; // 조각과 조각 사이 쉬는 시간(초)
export const RATE = 0.178; // 음성이 없을 때 한 글자를 읽는 시간(초). 합성 음성 일곱 조각 351자에서 잰 값

// '의사결정 보고서 작성 요령'이나 type: decision만 적은 결정 기록(ADR)은 보고서가 아니다
export const isReport = (meta) => /^의사\s*결정\s*보고서?\s*(?:\(.*\)|[,·/].*)?$/.test(meta['종류'] || '') || /^decision[-_ ]?report$/i.test(meta.type || '') || (/^decision$/i.test(meta.type || '') && !!(meta['부서'] || meta['형식']));
const lf = (s) => clean(s.replace(/\r\n?/g, '\n'));
// 앞머리. 앞의 빈 줄, --- 뒤의 빈칸, 전각 쌍점, 글머리표, 통째로 감싼 ```까지는 받아 준다
export function frontMatter(source) {
  const m = /^\s*(?:```[a-z]*[ \t]*\n\s*)?---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(lf(source));
  if (!m) return null;
  const meta = {};
  for (const l of m[1].split('\n')) {
    const k = /^\s*(?:[-*]\s+)?([^:：#\s][^:：]*?)\s*[:：]\s*(.*?)\s*$/.exec(l);
    if (k) meta[k[1].replace(/^\*\*|\*\*$/g, '')] = k[2].replace(/^"(.*)"$/, '$1');
  }
  if (!meta['종류'] && meta['문서 종류'] + meta['문서종류'] !== 'undefinedundefined') meta['종류'] = meta['문서 종류'] || meta['문서종류'];
  delete meta['문서 종류'];
  delete meta['문서종류'];
  return {meta, rest: m[0].length};
}
// 보고서 원고로 쓴 것 같은데 앞머리를 읽지 못했으면 그 까닭. 일반 문서로 만들면 원고가 그대로 문서가 된다
export function nearlyReport(source) {
  let s = lf(source);
  const fm = frontMatter(s);
  if (fm && isReport(fm.meta)) return '';
  // 원고 쓰는 법을 설명하는 글의 코드 블록 속 본보기는 원고가 아니다. 통째로 감싼 원고는 그대로 본다
  if (!/^\s*(?:```|~~~)/.test(s)) s = s.replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[`~]*[ \t]*$|(?![\s\S]))/gm, '');
  const says = /^\s*(?:[-*]\s+)?(?:문서\s*)?종류\s*[:：]\s*"?의사\s*결정\s*보고서?"?\s*$/m.test(s.split('\n').slice(0, 20).join('\n'));
  const parts = /^:::+\s*대본/m.test(s) && /^\s*자막\s*[:：]/m.test(s);
  // 앞머리만 비슷한 일반 문서는 막지 않는다. 보고서에만 쓰는 묶음이 함께 있을 때만 원고로 본다
  if (!parts && !(says && /^:::+\s*(?:표|도식|붙임|결정|대본)|^\s*=\s+\S/m.test(s))) return '';
  return '의사결정 보고서 원고로 보이는데 앞머리를 읽지 못했습니다. 첫 줄부터 "---", "종류: 의사결정 보고서", "부서: …", "날짜: 2026. 11. 30.", "---" 순서로 한 줄씩 적으세요';
}

export function attrs(s = '') {
  const o = {};
  // 따옴표를 빠뜨린 값은 다음 "이름=" 앞까지로 읽는다(행=회사 부담 강조=1안)
  for (const m of String(s).matchAll(/(?<![^\s])#([\p{L}\p{N}_-]+)|([^\s=#{}"]+)=(?:["“]([^"”]*)["”]|([^\s}"]+(?:\s+(?!#|[^\s=#{}"]+=)[^\s}"]+)*))/gu)) m[1] ? (o.id = m[1]) : (o[m[2]] = m[3] ?? m[4]);
  return o;
}
// 줄 끝의 {…}. 이름표(#…)나 "이름=값"이 아니면 글로 본다
const isAttrs = (s) => /(?:^|\s)#[\p{L}\p{N}_-]+|[^\s=]=/u.test(s);
const cut = (s) => {
  const m = /\s*\{([^{}]*)\}\s*$/.exec(s);
  return m && (isAttrs(m[1]) || !m[1].trim()) ? [s.slice(0, m.index).trim(), attrs(m[1])] : [s.trim(), {}];
};
const KEYS = {항목: ['id', '배지', '대본', '붙임'], 표: ['id', '배지', '대본', '붙임', '제목', '기준', '단위'], 붙임: ['id', '제목', '기준', '단위', '표제목'], 결정: ['물음']};
// 기호와 차례 번호는 저절로 붙는다. 원고에 적어 두었으면 뗀다
const bareHead = (t) => t.replace(/^(?:제?\s*\d+\s*[장절](?=[\s.:)])[.:)]?|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\.?|[IVX]+\.|\d+\.(?!\d)|[가-하]\.|[□○◦■])\s*(?=\S)/, '');
const bareItem = (t) => t.replace(/^(?:[□○◦ㅇ◇•▪‣※]\s*|\d+[.)]\s+(?!\d)|[가-하][.)]\s+|[①-⑳]\s*)(?=\S)/, '');
const cells = (l) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|\s*$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const list = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

// 자막·읽는 글에서 표시([@짚을 곳], [!장면 표시])를 떼고 글자 자리를 적는다
function takeMarks(raw) {
  const parts = [];
  for (const p of raw.split(/(\[\s*[@!][^\]]+\])/)) {
    const k = /^\[\s*([@!])([^\]]+)\]$/.exec(p);
    if (k) parts.push({k: k[1], v: k[2].trim()});
    else if (p) parts.push({text: p});
  }
  return parts;
}
export function cueText(cue) {
  const cap = takeMarks(cue.capRaw || '');
  const plain = (ps) => ps.map((p) => p.text || '').join('');
  cue.cap = plain(cap).replace(/\s+/g, ' ').trim();
  let parts;
  if (cue.sayRaw) {
    parts = takeMarks(cue.sayRaw);
    if (!parts.some((p) => p.k) && cap.some((p) => p.k)) {
      // 읽는 글에 표시가 없으면 자막의 표시를 같은 비율 자리에 둔다
      const say = plain(parts);
      const all = plain(cap).length || 1;
      let n = 0;
      cue.say = say.trim();
      cue.marks = cap.flatMap((p) => (p.k ? [{k: p.k, v: p.v, at: Math.min(cue.say.length, Math.round((n / all) * cue.say.length))}] : ((n += p.text.length), [])));
      cue.auto = false;
      return;
    }
  } else {
    // 자동 읽기: 표시 사이의 글을 따로 풀어 자리를 지킨다
    parts = cap.map((p) => (p.k ? p : {text: (/^\s/.test(p.text) ? ' ' : '') + sayOf(p.text) + (/\s$/.test(p.text) ? ' ' : '')}));
  }
  cue.auto = !cue.sayRaw;
  let text = '';
  cue.marks = [];
  for (const p of parts) {
    if (p.k) cue.marks.push({k: p.k, v: p.v, at: text.length});
    else text += text.endsWith(' ') || !text ? p.text.trimStart() : p.text;
  }
  cue.say = text.replace(/\s+$/, '');
  cue.marks.forEach((m) => (m.at = Math.min(m.at, cue.say.length)));
}
// 키트 목소리에 줄 글. 직접 적은 읽는 글이 있으면 그대로, 없으면 자막에서 숫자를 남긴 채로
export const speechOf = (cue) => (cue.sayRaw ? cue.say : takeMarks(cue.capRaw || '').map((p) => (p.k ? '' : `${/^\s/.test(p.text) ? ' ' : ''}${sayOf(p.text, {digits: true})}${/\s$/.test(p.text) ? ' ' : ''}`)).join('').replace(/\s+/g, ' ').trim());
const bareLen = (s) => s.replace(/[\s,]/g, '').length;
// 음성이 없을 때: 글자 수로 조각 길이와 표시의 시각을 어림한다
export const timeAt = (cue, at) => Math.round(bareLen(cue.say.slice(0, at)) * RATE * 100) / 100;
// 조각의 시각: 지금 글과 같은 음성이 있으면 그 음성의 시각을, 없으면 어림한 시각을 쓴다
export const fresh = (cue) => !!cue.voice && cue.voice.say === cue.say;
export function estimate(cue) {
  const v = fresh(cue) ? cue.voice : null;
  cue.dur = v ? v.dur : Math.max(1.5, timeAt(cue, cue.say.length));
  cue.marks.forEach((m) => (m.t = v ? v.at[Math.min(m.at, v.at.length - 1)] ?? 0 : timeAt(cue, m.at)));
}

export function parse(source, title) {
  let src = lf(source);
  const fm = frontMatter(src) || {meta: {}, rest: 0};
  if (/^\s*```/.test(src)) src = src.replace(/\n```\s*$/, '\n');
  const doc = {meta: fm.meta, form: '', title: title || '', sum: null, chapters: [], atts: [], cues: [], decision: null, errors: []};
  const before = src.slice(0, fm.rest).split('\n').length - 1;
  const lines = src.slice(fm.rest).split('\n');
  let i = 0;
  const err = (m, at = i) => doc.errors.push(`${before + at + 1}째 줄: ${m}`);
  const wanted = String(fm.meta['형식'] || '').replace(/\s/g, '');
  let inScript = false;
  const hasSub = lines.some((l) => (/^:::\s*대본/.test(l) ? (inScript = true) : /^:::\s*$/.test(l) && (inScript = false), !inScript && /^###\s/.test(l)));
  doc.form = /풀|full|상세|여러/i.test(wanted) ? 'full' : /1|한|요약|short/i.test(wanted) ? 'short' : hasSub ? 'full' : 'short';
  const full = doc.form === 'full';
  let sec = null;
  let last = null;
  let cue = null;
  let bare = null;
  let seen = false;
  const stack = [];
  const n = {p: 0, t: 0, f: 0, a: 0, s: 0};
  const used = new Set();
  // 저절로 붙이는 이름(p1, t1 …)은 원고에 적은 이름을 피한다
  const taken = new Set([...src.matchAll(/\{[^{}\n]*?#([\p{L}\p{N}_-]+)/gu)].map((m) => m[1]));
  const idOf = (a, k, prefix) => {
    let id = a.id || '';
    if (id && used.has(id)) err(`이름 ${josa(`#${id}`, '이가')} 겹칩니다`);
    if (/^(?:sum|title)$/.test(id)) err(`${josa(`#${id}`, '은는')} 요약과 제목이 쓰는 이름입니다. 다른 이름을 붙이세요`);
    while (!id || (!a.id && (used.has(id) || taken.has(id)))) id = prefix + ++n[k];
    used.add(id);
    return id;
  };
  const early = []; // 첫 절보다 앞에 적은 ※ 주석. 첫 절의 끝에 둔다
  const place = () => {
    const top = stack[stack.length - 1];
    if (top?.t === 'att') return top.items;
    if (sec) return sec.items;
    if (full && doc.chapters.length) {
      sec = {title: '', items: [], id: `s${++n.s}`, badges: []};
      doc.chapters[doc.chapters.length - 1].sections.push(sec);
      return sec.items;
    }
    err(`이 내용은 ## 절 제목 아래에 써 주세요(첫 절보다 앞에는 ${full ? '# 제목과 ※ 주석만' : '# 제목, > 요약, ※ 주석만'} 둡니다)`);
    return [];
  };
  const known = (a, keys, what) => {
    const odd = Object.keys(a).filter((k) => !keys.includes(k));
    if (odd.length) err(`${what}에 모르는 속성 ${josa(`"${odd.join(', ')}"`, '이가')} 있습니다. 쓸 수 있는 것: ${keys.map((k) => (k === 'id' ? '#이름' : k)).join(', ')}`);
  };
  const badgesOf = (a) => list(a['배지']).map((k) => k.replace(/\s+/g, ' ')).map((k) => BADGES.find((b) => b.replace(/\s/g, '') === k.replace(/\s/g, '')) || (err(`모르는 배지 "${k}". 쓸 수 있는 것: ${BADGES.join(', ')}`), null)).filter(Boolean);
  const withBadge = (o, a) => Object.assign(o, {badges: badgesOf(a), cues: list(a['대본']), ...(a['붙임'] ? {att: a['붙임'].replace(/^@/, '')} : {})});
  for (; i < lines.length; i++) {
    const l = lines[i];
    let m;
    const top = stack[stack.length - 1];
    if (!l.trim()) {
      bare = null;
      continue;
    }
    if (/^\s*<!--.*-->\s*$/.test(l)) continue;
    if ((m = /^\s*:::+\s*(\S+)?\s*(?:\{(.*)\})?\s*$/.exec(l))) {
      if (!m[1]) {
        if (!stack.length) err('닫을 묶음이 없는 ::: 입니다');
        stack.pop();
        last = null;
        cue = null;
        continue;
      }
      const a = attrs(m[2]);
      if (KEYS[m[1]] && !(m[1] === '결정' && !/=/.test(m[2] || ''))) known(a, KEYS[m[1]], `::: ${m[1]}`);
      if (m[1] === '표') {
        const t = withBadge({t: 'table', id: idOf(a, 't', 't'), title: a['제목'] || '', base: a['기준'] || '', unit: a['단위'] || '', rows: [], why: []}, a);
        place().push(t);
        stack.push(t);
      } else if (m[1] === '도식') {
        const kind = kindOf(a['종류'] || a['도식']);
        if (!kind) err(`도식 종류를 적어 주세요(종류=${Object.keys(KINDS).join('|')})`);
        if (kind) known(a, ['id', '배지', '대본', '붙임', '종류', '도식', '제목', ...KINDS[kind].opts], '::: 도식');
        const f = withBadge({t: 'fig', id: idOf(a, 'f', 'f'), title: a['제목'] || '', spec: specOf(kind || '핵심', a), rows: []}, a);
        f.spec.rows = f.rows;
        place().push(f);
        stack.push(f);
      } else if (m[1] === '붙임') {
        const t = {t: 'att', id: idOf(a, 'a', 'att'), title: a['제목'] || '', items: [], base: a['기준'] || '', unit: a['단위'] || '', tt: a['표제목'] || ''};
        if (!t.title) err('붙임에 제목을 적어 주세요({제목="…"})');
        doc.atts.push(t);
        stack.push(t);
      } else if (m[1] === '결정') {
        if (doc.decision) err('결정 묶음(::: 결정)은 한 번만 씁니다');
        doc.decision = {ask: a['물음'] || (/^[^=#]+$/.test(m[2] || '') ? m[2].trim() : ''), options: [], pick: '', cond: '', date: '', who: '', own: true};
        stack.push({t: 'decision'});
      } else if (m[1] === '대본') stack.push({t: 'script'});
      else {
        err(`모르는 묶음 "${m[1]}". 쓸 수 있는 것: 표, 도식, 붙임, 결정, 대본`);
        stack.push({t: 'unknown'});
      }
      last = null;
      continue;
    }
    if (top?.t === 'unknown') continue;
    if (top?.t === 'script') {
      if ((m = /^#{2,4}\s+(.+)$/.exec(l))) {
        const [name, a] = cut(m[1]);
        const kind = a['도식'] ? kindOf(a['도식']) : '핵심';
        if (!kind) err(`모르는 도식 "${a['도식']}". 쓸 수 있는 것: ${Object.keys(KINDS).join(', ')}`);
        if (doc.cues.some((c) => c.id === name)) err(`대본 ${josa(`"${name}"`, '이가')} 겹칩니다`);
        if (/[\\/:*?"<>|]|^\.+$/.test(name)) err(`대본 이름 "${name}"에는 / \\ : * ? " < > | 를 쓰지 않습니다(음성 파일 이름이 됩니다)`);
        if (kind) known(a, ['도식', '제목', '자동', ...KINDS[kind].opts], `대본 "${name}"`);
        cue = {id: name, title: a['제목'] || name, rows: [], line: i, skip: a['자동'] === '안함'};
        cue.spec = specOf(kind || '핵심', a);
        cue.spec.rows = cue.rows;
        cue.noFig = !a['도식'];
        doc.cues.push(cue);
      } else if (!cue) err('대본은 "### 이름"으로 시작합니다');
      else if ((m = /^\s*(자막|읽기|고르기)\s*:\s*(.+)$/.exec(l))) {
        // 자막을 여러 줄로 나눠 적었으면 이어 붙인다
        if (m[1] === '자막') cue.capRaw = cue.capRaw ? `${cue.capRaw} ${m[2].trim()}` : m[2];
        else if (m[1] === '읽기') cue.sayRaw = cue.sayRaw ? `${cue.sayRaw} ${m[2].trim()}` : m[2];
        else cue.spec['고르기'] = m[2].split(',').map((x) => /^(.*?)=\s*(-?[\d.,]+)\s*$/.exec(x)).filter(Boolean).map((x) => ({name: x[1].trim(), v: Number(x[2].replace(/,/g, ''))}));
      } else if (/^\s*\|/.test(l)) {
        const c = cells(l);
        if (!c.every((x) => /^:?-+:?$/.test(x))) cue.rows.push(c);
      } else err('대본에는 자막, 읽기, 고르기, 표만 씁니다');
      continue;
    }
    if (top?.t === 'decision') {
      if ((m = /^\s*-?\s*(결정|조건|날짜|정한 사람)\s*:\s*(.*)$/.exec(l))) doc.decision[{결정: 'pick', 조건: 'cond', 날짜: 'date', '정한 사람': 'who'}[m[1]]] = m[2].trim();
      else if ((m = /^\s*-\s+(.+)$/.exec(l))) doc.decision.options.push(cut(m[1])[0]);
      else if (/^\s*=\s/.test(l)) continue; // 안의 이름은 화면과 서면이 같다
      else err('결정 묶음에는 "- 고를 안"이나 "결정:", "조건:", "날짜:", "정한 사람:"만 씁니다');
      continue;
    }
    if (/^\s*\|/.test(l)) {
      const c = cells(l);
      const rule = c.every((x) => /^:?-+:?$/.test(x));
      let box = top && (top.t === 'table' || top.t === 'fig') ? top : bare;
      if (!box) {
        const owner = top?.t === 'att' ? top : null;
        box = bare = withBadge({t: 'table', id: idOf({}, 't', 't'), title: owner?.tt || owner?.title || '', base: owner?.base || '', unit: owner?.unit || '', rows: [], why: []}, {});
        place().push(box);
      }
      if (!rule) box.rows.push(c);
      last = null;
      continue;
    }
    bare = null;
    if ((m = /^\s*~\s+(.+)$/.exec(l))) {
      const to = top?.t === 'table' ? top : last;
      if (!to) err('근거(~)는 문장이나 표 바로 아래에 씁니다');
      else (to.why ||= []).push(m[1].trim());
      continue;
    }
    if ((m = /^\s*=\s+(.+)$/.exec(l))) {
      if (cut(m[1])[0] !== m[1].trim()) err('서면 문장(=) 끝에는 {…}를 쓰지 않습니다. 이름과 배지는 화면 문장에 적으세요');
      if (!last) err('짝이 되는 화면 문장이 없는 서면 문장(=)입니다');
      else if (last.w) err('서면 문장(=)이 두 번 나옵니다');
      else last.w = last.t === 'item' ? bareItem(m[1].trim()) : m[1].trim();
      continue;
    }
    if ((m = /^#\s+(.+)$/.exec(l))) {
      if (seen) err('제목(#)은 한 번만 씁니다. 장과 절은 ##, ### 로 씁니다');
      seen = true;
      if (!title) doc.title = cut(m[1])[0];
      last = null;
      continue;
    }
    if ((m = /^>\s*(.+)$/.exec(l))) {
      last = {id: 'sum', s: cut(m[1])[0], w: ''};
      if (full) err('풀버전에는 요약(>)을 넣지 않습니다. 이 줄과 아래 서면 문장(=)을 지우고, 결론은 검토의견에 쓰세요');
      else if (doc.sum) err('요약(>)은 한 번만 씁니다');
      else doc.sum = last;
      continue;
    }
    if ((m = /^(#{2,3})\s+(.+)$/.exec(l))) {
      if (stack.length) err(`::: ${{att: '붙임', table: '표', fig: '도식'}[top.t] || '묶음'} 안에는 ## 제목을 쓰지 않습니다. 묶음을 :::로 닫았는지 보세요`);
      const [t0, a] = cut(m[2]);
      const t = bareHead(t0);
      if (t !== t0 && !/^[□○◦■]/.test(t0)) (doc.trimmed ??= []).push(t0);
      known(a, KEYS['항목'], `"${t}"`);
      const chap = full && m[1] === '##';
      if (!full && m[1] === '###') err('1쪽 보고서에는 ### 를 쓰지 않습니다. 장·절로 나누려면 앞머리에 "형식: 풀버전"을 적으세요');
      if (chap) {
        doc.chapters.push(withBadge({title: t, id: idOf(a, 's', 's'), sections: []}, a));
        sec = null;
      } else {
        if (full && !doc.chapters.length) err('풀버전은 ## 장 아래에 ### 절을 씁니다');
        if (!doc.chapters.length) doc.chapters.push({title: '', id: 's0', sections: [], badges: [], cues: []});
        sec = withBadge({title: t, id: idOf(a, 's', 's'), items: []}, a);
        doc.chapters[doc.chapters.length - 1].sections.push(sec);
      }
      last = null;
      continue;
    }
    if ((m = /^(\s*)(?:[-*]\s+(?=※))?(-|\*|※)\s*(?<=※|\s)(.+)$/.exec(l))) {
      const [t1, a] = cut(m[3]);
      known(a, KEYS['항목'], `"${t1.slice(0, 18)}…"`);
      const t = m[2] === '※' ? t1 : bareItem(t1);
      last = withBadge({t: 'item', lv: m[2] === '※' ? 0 : m[1].replace(/\t/g, '  ').length >= 2 ? 2 : 1, id: idOf(a, 'p', 'p'), s: t, w: '', why: []}, a);
      (last.lv === 0 && !stack.length && !doc.chapters.length ? early : place()).push(last);
      continue;
    }
    err(`읽을 수 없는 줄입니다: ${l.trim().slice(0, 40)}`);
  }
  if (stack.length) err('::: 묶음이 닫히지 않았습니다', lines.length - 1);
  if (early.length) (doc.chapters[0]?.sections[0]?.items || []).push(...early);
  finish(doc);
  return doc;
}

function specOf(kind, a) {
  const spec = {kind};
  for (const k of [...KINDS[kind].opts, '제목']) if (a[k] !== undefined) spec[k] = a[k];
  return spec;
}

export const itemsOf = (doc) => doc.chapters.flatMap((c) => c.sections.flatMap((s) => s.items));
export const attItems = (doc) => doc.atts.flatMap((a) => a.items);
export const tablesOf = (doc) => [...itemsOf(doc), ...attItems(doc)].filter((x) => x.t === 'table');

// 칸 이름 풀기: @tb-2-3 그대로, @tb:인건비/2안 → tb-2-3
export function cellRef(doc, v) {
  const m = /^([\p{L}\p{N}_-]+):([^/]+)\/(.+)$/u.exec(v);
  if (!m) return v;
  const t = tablesOf(doc).find((x) => x.id === m[1]);
  if (!t) return null;
  const r = pickAt(t.rows.map((x, i) => (i ? x[0] : '\u0000')), m[2]);
  const c = pickAt(t.rows[0].map((x, i) => (i ? x : '\u0000')), m[3]);
  return r > 0 && c > 0 ? `${t.id}-${r}-${c}` : null;
}

// 도식이 보고서의 표에서 자료를 읽는 창구. 브라우저에서는 rowsOf가 화면의 표를 읽는다
export function source(rowsOf, first, picks = () => []) {
  const rows = (id) => rowsOf(String(id || first || '').replace(/^@/, ''));
  const total = /^(합계|계|총계|소계|전체|평균)$/;
  return {
    rows,
    ref(v) {
      const m = /^@?([\p{L}\p{N}_-]+)-(\d+)-(\d+)$/u.exec(String(v ?? ''));
      return m ? rows(m[1])?.[m[2]]?.[m[3]] ?? '' : v;
    },
    band(v) {
      const [id, row] = String(v).replace(/^@/, '').split(':');
      const t = rows(id);
      const r = t?.slice(1)[row ? pickAt(t.slice(1).map((x) => x[0]), row) : 0];
      return r ? t[0].slice(1).map((n, i) => [n, Number(String(r[i + 1]).replace(/[^\d.]/g, ''))]).filter(([n, c]) => !total.test(n.trim()) && c > 0) : [];
    },
    options(v) {
      // 안=결정: 결정 묶음에 적은 안을 그대로 쓴다. "1안 매일 야간 운영"은 이름과 설명으로 나눈다
      if (v === '결정') return picks().map((o) => /^(제?\s*\d+안|대안\s*\d+)\s*:?\s+(.+)$/.exec(o)).map((m, i) => (m ? {name: m[1], note: m[2]} : {name: picks()[i], note: ''}));
      const [id, row] = String(v).replace(/^@/, '').split(':');
      const t = rows(id);
      if (!t) return [];
      const r = row ? t.slice(1)[pickAt(t.slice(1).map((x) => x[0]), row)] : null;
      return t[0].map((name, i) => ({name, note: r ? r[i] : '', i})).filter((o) => o.i && !/현행|현재|기존|지금|기준|비고/.test(o.name)).map(({name, note}) => ({name, note: note && row ? `${row.replace(/\([^)]*\)/g, '').trim()} ${note}` : note}));
    },
  };
}
export const modelSource = (doc) => source((id) => tablesOf(doc).find((t) => t.id === id)?.rows, tablesOf(doc)[0]?.id, () => doc.decision?.options || []);

// 달력에 있는 날인지. 일은 적지 않아도 된다(2026. 11.)
const realDay = (s) => {
  const [y, m, d = 1] = /(\d{4})\.\s*(\d{1,2})(?:\.\s*(\d{1,2}))?/.exec(s).slice(1).filter(Boolean).map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();
};
// 고칠 곳을 알릴 때 쓰는 자리 이름
const spotName = (x) => (x.t === 'table' ? `표 #${x.id}` : x.t === 'fig' ? `도식 #${x.id}` : `"${noTags(x.s || x.title || '').replace(/\*\*/g, '').slice(0, 18)}"`);

// 읽은 원고를 다듬고, 빠진 것·맞지 않는 것을 모두 모은다
function finish(doc) {
  const bad = (m) => doc.errors.push(m);
  // 그 배지나 표시만 빼면 나머지는 온전한 잘못. 고칠 모델이 없는 자리(훅)에서는 빼고 만든다(sweep)
  const soft = (m) => (doc.errors.push(m), (doc.soft ||= new Set()).add(m));
  if (!doc.title) bad('제목(# …)이 없습니다');
  if (!doc.sum && doc.form !== 'full') bad('요약(> …)이 없습니다. 무엇을 정해 달라는 보고인지 한두 문장으로 씁니다');
  if (!doc.meta['부서']) bad('앞머리에 "부서:"가 없습니다');
  if (!/\d{4}\.\s*\d{1,2}/.test(doc.meta['날짜'] || '')) bad('앞머리에 "날짜: 2026. 11. 30." 꼴의 날짜가 없습니다');
  else if (!realDay(doc.meta['날짜'])) bad(`앞머리의 날짜 "${doc.meta['날짜']}"는 달력에 없는 날입니다`);
  const secs = doc.chapters.flatMap((c) => c.sections);
  if (!secs.length) bad('본문(## …)이 없습니다');
  const items = [...itemsOf(doc), ...attItems(doc)];
  for (const x of items) {
    if (x.t === 'item' && !x.w) soft(`"${x.s.slice(0, 24)}…" 아래에 서면 문장(= …)이 없습니다`);
    if (x.t === 'table') {
      if (x.rows.length < 2) bad(`표 #${x.id}에 내용이 없습니다`);
      x.rows.forEach((r, i) => r.length !== x.rows[0].length && bad(`표 #${x.id}의 ${i + 1}째 줄 칸 수(${r.length})가 머리 칸 수(${x.rows[0].length})와 다릅니다`));
    }
    if (x.why?.length && !x.badges.includes('근거')) x.badges.push('근거');
    if (x.badges?.includes('근거') && !x.why?.length) soft(`근거 배지에 계산식이나 출처(~ …)가 없습니다: ${(x.s || x.title).slice(0, 24)}`);
  }
  if (doc.sum && !doc.sum.w) soft('요약의 서면 문장(= …)이 없습니다');
  doc.decision ||= {ask: '', options: [], pick: '', cond: '', date: '', who: '', own: false};
  if (!doc.decision.options.length) doc.decision.options = defaultOptions(doc);
  const src = modelSource(doc);
  const names = new Map(doc.cues.map((c) => [c.id, c]));
  for (const c of doc.cues) {
    const say = `대본 "${c.id}"`;
    if (!c.capRaw) {
      bad(`${say}에 자막이 없습니다`);
      c.capRaw = '';
    }
    cueText(c);
    estimate(c);
    if (c.noFig) c.spec['말'] ||= c.title === c.id ? c.cap.split(/(?<=[.?!])\s/)[0] : c.title;
    const own = new Set([...KINDS[c.spec.kind].marks, ...((c.rows.length ? c.rows : KINDS[c.spec.kind].rows && c.spec['자료'] ? src.rows(c.spec['자료']) || [] : []).slice(1).flatMap((r) => [r[0], r[1]]))]);
    c.marks = c.marks.filter((m) => {
      if (m.k === '@') {
        const id = cellRef(doc, m.v);
        if (id && hasId(doc, id)) return (m.v = id);
        soft(`${say}이 가리키는 [@${m.v}]를 보고서에서 찾지 못했습니다`);
        return false;
      }
      if (!own.has(m.v)) soft(`${say}의 장면 표시 [!${m.v}]는 도식 "${c.spec.kind}"에 없습니다. 쓸 수 있는 것: ${[...own].join(', ')}`);
      return own.has(m.v);
    });
    checkSpec(c.spec, c.rows, src, say, bad);
  }
  for (const f of items.filter((x) => x.t === 'fig')) checkSpec(f.spec, f.rows, src, `도식 "${f.title || f.id}"`, bad);
  for (const x of [...doc.chapters, ...secs, ...items]) {
    for (const c of x.cues || []) if (!names.has(c)) soft(`${spotName(x)}의 배지가 부르는 대본 ${josa(`"${c}"`, '이가')} 없습니다`);
    for (const b of x.badges || []) {
      if (['각안 비교', '설명', '바꿔 보기'].includes(b) && !x.cues.length) soft(`"${b}" 배지에는 보여 줄 설명이 필요합니다. 배지 옆에 대본=이름을 적고, 맨 끝의 ::: 대본 묶음에 "### 이름 {도식=…}"을 쓰세요`);
      if (b === '바꿔 보기' && !x.cues.some((c) => names.get(c)?.spec['바꿀값'] || names.get(c)?.spec['고르기'])) x.cues.length && soft('"바꿔 보기" 배지의 대본에는 바꿀값이 있는 막대나 고르기가 있는 시간축이 필요합니다. 배지를 빼지 말고 그 조각을 이렇게 쓰세요: {도식=막대 자료=표이름 행=… 강조=1안 한도=… 바꿀값="단가" 기준=100 범위="80~150"}');
      if (b === '붙임' && !(x.att ? doc.atts.some((a) => a.id === x.att) : doc.atts.length)) soft(`${spotName(x)}의 붙임 배지가 가리키는 붙임이 없습니다. ${x.att ? `붙임=${x.att}을 맞는 이름으로 고치거나 ` : ''}::: 붙임 묶음을 넣거나 배지를 빼세요`);
    }
    if (x.cues?.length && !x.badges.length) x.badges.push('설명');
  }
  if (!doc.cues.length && !/없음|안\s*함/.test(doc.meta['대본'] || '')) soft('설명 대본(::: 대본)이 없습니다. 배지 설명과 자동 보고에 쓰이니 본보기처럼 맨 끝에 5~7조각을 쓰세요. 사용자가 설명을 빼 달라고 했을 때만 앞머리에 "대본: 없음"을 적습니다');
  const pinned = secs.flatMap((s) => [s, ...s.items]).concat(doc.chapters).filter((x) => x.badges?.length);
  const count = pinned.reduce((a, x) => a + x.badges.length, 0);
  if (doc.form === 'short' && count > MAX_BADGES) soft(`배지는 한 쪽에 ${MAX_BADGES}개까지입니다. 지금 ${count}개(${pinned.map((x) => `${spotName(x)} ${x.badges.join('·')}`).join(', ')})`);
}
// 부를 것이 없는 배지를 빼고, 서면 문장이 없으면 화면 문장을 쓴다
export function sweep(doc) {
  const names = new Map(doc.cues.map((c) => [c.id, c]));
  if (doc.sum) doc.sum.w ||= doc.sum.s;
  const items = [...itemsOf(doc), ...attItems(doc)];
  for (const x of [...doc.chapters, ...doc.chapters.flatMap((c) => c.sections), ...items]) {
    if (x.t === 'item') x.w ||= x.s;
    if (x.cues) x.cues = x.cues.filter((c) => names.has(c));
    x.badges = (x.badges || []).filter((b) => {
      if (b === '근거') return x.why?.length;
      if (b === '붙임') return x.att ? doc.atts.some((a) => a.id === x.att) : doc.atts.length;
      if (b === '바꿔 보기') return x.cues?.some((c) => names.get(c).spec['바꿀값'] || names.get(c).spec['고르기']);
      return !['각안 비교', '설명'].includes(b) || x.cues?.length;
    });
    if (x.cues?.length && !x.badges.some((b) => ['각안 비교', '설명', '바꿔 보기'].includes(b))) x.badges.push('설명');
  }
}
export const defaultOptions = (doc) => {
  // "(1안) 이름: 설명"이나 "1안: 이름" 꼴만 고를 안이다. "1안은 …" 같은 문장은 아니다
  // 한 줄에 두 안이 함께 나오면("(1안) 설비와 (2안) 계약을 비교") 어느 쪽 이름도 아니다
  const from = itemsOf(doc).filter((x) => x.t === 'item' && (x.s.match(/\((?:제?\s*\d+안|대안\s*\d+)\)/g) || []).length < 2).map((x) => /^(?:\((제?\s*\d+안|대안\s*\d+)\)|(제?\s*\d+안|대안\s*\d+)\s*(?=[:(]))\s*:?\s*([^:]*)/.exec(x.s.replace(/\*\*/g, ''))).filter(Boolean).map((m) => [(m[1] || m[2]).replace(/\s/g, ''), m[3].trim()]);
  const named = [...new Map(from.reverse()).entries()].reverse().map(([k, v]) => `${k} ${v}`.trim());
  if (named.length > 1) return named;
  // 본문에 안이 한 줄씩 있지 않으면 각안 비교 표의 머리칸에서 찾는다
  const heads = tablesOf(doc).map((t) => (t.rows[0] || []).slice(1).map((c) => noTags(c).replace(/\*\*/g, '').replace(/\([^)]*\)/g, '').trim()).filter((c) => /^제?\s*\d+안(?!팎|쪽)|^대안\s*\d+/.test(c)));
  return heads.find((h) => h.length > 1) || named;
};
const hasId = (doc, id) => {
  if (id === 'title' || (id === 'sum' && doc.sum)) return true;
  if ([...doc.chapters, ...doc.chapters.flatMap((c) => c.sections), ...itemsOf(doc), ...attItems(doc)].some((x) => x.id === id)) return true;
  const m = /^(.+)-(\d+)-(\d+)$/.exec(id);
  return !!m && tablesOf(doc).some((t) => t.id === m[1] && t.rows[m[2]]?.[m[3]] !== undefined);
};
function checkSpec(spec, rows, src, say, bad) {
  const k = KINDS[spec.kind];
  if (k.rows && !rows.length && spec['자료']) rows = src.rows(spec['자료']) || [];
  if (k.rows && (rows.length < 2 || rows[0].length < k.rows)) return bad(`${say}의 도식 "${spec.kind}"에는 ${k.rows}칸 이상인 표가 필요합니다(바로 뒤에 표를 쓰거나 자료=표이름)`);
  try {
    if (spec.kind === '막대') {
      if (!rows.length && !src.rows(spec['자료'])) return bad(`${say}의 자료 표를 찾지 못했습니다(자료=표 이름)`);
      const t = rows.length ? rows : src.rows(spec['자료']);
      for (const key of ['행', '곁']) if (spec[key] && pickAt(t.slice(1).map((r) => r[0]), spec[key]) < 0) return bad(`${say}: 표에 "${spec[key]}" 행이 없습니다`);
      const d = barData({...spec, rows}, src);
      if (spec['강조'] && d.hi < 0) bad(`${say}: 표에 "${spec['강조']}" 칸이 없습니다`);
      if (Number.isNaN(limitIn(spec))) bad(`${say}: 한도(목표) "${spec['한도'] ?? spec['목표']}"를 읽지 못했습니다. 도식의 단위와 같은 단위의 숫자로 적으세요`);
      if (d.rough) bad(`${say}: 표의 칸에 억·만이 들어 있습니다. 도식에 단위=억 이나 단위=백만 을 적으세요(한도=도 같은 단위로)`);
      else if (d.v.some((v) => !Number.isFinite(v))) bad(`${say}: 막대로 그릴 "${d.title}" 행에 숫자가 아닌 칸이 있습니다`);
      if (spec['바꿀값']) {
        const kn = knobOf({...spec, rows}, src);
        if (d.hi < 0) bad(`${say}: 바꿀값에는 강조=바뀌는 안 이 필요합니다`);
        else if (!kn) return;
        else if (!Number.isFinite(kn.base) || !Number.isFinite(kn.limit)) bad(`${say}: 바꿀값에는 기준=과 한도=(또는 목표=)가 필요합니다`);
        else spec.edge = kn.edge();
      }
    } else if (spec.kind === '시간축') {
      if (axisRows({...spec, rows}).some((r) => !Number.isFinite(r.a + r.a2 + r.b + r.b2))) bad(`${say}: 시간축의 시작·끝은 숫자나 "2027. 3월" 꼴로 씁니다`);
      if (spec['고르기'] && isMonth(spec)) bad(`${say}: 월 단위 시간축에는 고르기를 쓸 수 없습니다`);
      if (spec['고르기'] && (!spec['고르기'].length || rows.length < 3)) bad(`${say}: 고르기는 "이름=숫자, 이름=숫자" 꼴로 쓰고, 표에는 두 줄이 필요합니다`);
    } else if (spec.kind === '사람') {
      const all = Number(String(src.ref(spec['전체'])).replace(/[^\d.]/g, ''));
      const stay = Number(String(src.ref(spec['남음'])).replace(/[^\d.]/g, ''));
      if (!(all > 0) || !(stay >= 0) || stay > all) bad(`${say}: 사람 도식에는 전체=와 남음=이 필요합니다(숫자나 @표-행-열)`);
      if (spec['묶음'] && !src.band(spec['묶음']).length) bad(`${say}: 묶음=표이름:행이름 에서 숫자를 찾지 못했습니다`);
    } else if (spec.kind === '핵심') {
      if (!spec['말'] && !spec['제목'] && !say.startsWith('대본')) bad(`${say}: 말="…"이 필요합니다`);
      if (spec['안'] && !src.options(spec['안']).length) bad(`${say}: 안=표이름 에서 안을 찾지 못했습니다`);
    }
  } catch (e) {
    bad(`${say}의 도식을 그릴 수 없습니다: ${e.message}`);
  }
}

// ── 숫자 대조 ──
// 화면=서면, 붙임의 답은 본문에, 설명의 숫자는 보고서에, 짚은 칸과 그린 막대는 그 말의 숫자와, 읽는 글과 셈도 맞춰 본다
const numbers = (s) => figures(s).filter((x) => !x.soft);
// 머리 칸의 괄호에 적힌 단위. (월)·(일)·(년)·(주)는 단위가 아니라 "한 달에"라는 뜻일 때가 많아 보지 않는다
const headUnits = (s) => [...String(s ?? '').matchAll(/\(([^)]*)\)/g)].flatMap((m) => unitsOf(m[1])).filter((x) => !/^[월일년주]$/.test(x.u));
// 표의 칸에 적힌 숫자. 맨숫자에는 그 줄, 그 칸, 표에 적힌 단위를 달아 견준다
function cellFigures(t, i, j, text = t.rows[i]?.[j]) {
  const own = i && j ? [...headUnits(t.rows[i][0]), ...headUnits(t.rows[0][j])] : [];
  const as = own.length ? own : i && j ? unitsOf(t.unit) : [];
  return figures(text).map((x) => (blank(x) && as.length ? {...x, as, own: own.length > 0} : x));
}
const tableFigures = (t) => [...figures(t.title), ...figures(t.base), ...t.rows.flatMap((r, i) => r.flatMap((_, j) => cellFigures(t, i, j)))];
// 단위 없이 적은 속성 값에 도식의 단위를 붙인다(한도=300 단위=백만 → 300백만)
const dressed = (v, unit) => (figures(v).every(blank) ? String(v).trim().replace(/(\d)(\D*)$/, (_, n, tail) => `${n}${unit || ''}${tail}`) : String(v));
// 도식과 제목에 적힌 숫자 가운데 화면에 보이는 것. [[이름, 숫자들]…]
function shownBy(spec, rows, title) {
  const out = [];
  const put = (name, f) => f.length && out.push([name, f]);
  for (const k of ['한도', '목표']) if (spec[k]) put(k, numbers(dressed(spec[k], spec['단위'])));
  if (spec['바꿀값'] && spec['기준']) {
    const f = numbers(dressed(spec['기준'], spec['바꿀단위'] || '%'));
    if (!(f[0]?.u === '%' && f[0].n === 100)) put('기준', f); // 지금을 100%로 놓는 것은 숫자를 댄 것이 아니다
  }
  if (spec.kind === '사람') {
    const ratio = String(spec['전체']) === '100'; // 비율을 사람 100명으로 바꿔 말하는 도식
    for (const k of ['전체', '남음']) {
      if (!spec[k] || String(spec[k]).startsWith('@') || (ratio && k === '전체')) continue;
      put(k, numbers(dressed(spec[k], spec['단위'] || '명')));
    }
  }
  for (const k of ['말', '큰수', '한도이름', '전체말', '남음말', '나머지말']) if (spec[k] && !String(spec[k]).startsWith('@')) put(k, numbers(spec[k]));
  put('제목', numbers(title));
  if (rows?.length) put('자료 표', rows.flatMap((r, i) => r.flatMap((_, j) => cellFigures({rows, unit: spec['단위']}, i, j))).filter((x) => !x.soft));
  return out;
}
// 같은 갈래(돈끼리, 분끼리)라서 견줄 수 있는 숫자인가
const akin = (f, c) => (blank(c) ? c.as || [] : [c]).some((x) => (isMoney(f) ? isMoney(x) || x.u === '원' : !!f.u && f.u === x.u && (f.u !== '개' || f.w === x.w)));
const HEADS = new Set(['명', '개', '']); // 사람 도식의 수는 세는 말이 달라도(좌석 48석을 48명으로) 같은 수로 본다
const bareName = (s) => noTags(s).replace(/\*\*/g, '').trim();
const WEIGH = /보다|에서|대비|비해|비하|견주|안[은이의과와]|현행|지금|기존/;
const TO = /(?:으로|로)\s*(?:크게|조금|더|다시|오히려)?\s*(늘|증가|오르|올라|상승|높아|커[지져]|많아|줄|감소|내리|내려|하락|낮아|작아|적어)/;
// 자막이 짚은 칸과 그 말의 숫자, 솟는 막대와 그 말의 숫자가 다른 곳
function misread(doc, c, src) {
  const out = [];
  const run = [];
  for (const p of takeMarks(/\[\s*[@!]/.test(c.capRaw) || !c.sayRaw ? c.capRaw : digitsOf(c.sayRaw))) p.k ? run.push({...p, near: '', far: ''}) : run.forEach((r, i) => ((r.near += i === run.length - 1 ? p.text : ''), (r.far += run.slice(i + 1).some((x) => x.k === '@') ? '' : p.text)));
  const limits = ['한도', '목표'].filter((k) => c.spec[k]).flatMap((k) => numbers(dressed(c.spec[k], c.spec['단위'])));
  const look = (target, text, others, what, raw = target.show) => {
    const near = numbers(text).filter((f) => akin(f, target));
    const rest = others.concat(others.filter(blank).map((o) => ({...o, n: Math.abs(o.n - target.n), v: Math.abs(o.v - target.v)})), others.filter((o) => !blank(o)).map((o) => ({...o, n: NaN, v: Math.abs(o.v - target.v)})), limits);
    if (!near.length || near.some((f) => same(f, target))) return;
    // 다른 안과 견주는 말("1안의 260명보다")이면 그 값을 말해도 된다
    if (near.every((f) => rest.some((o) => same(f, o))) && (WEIGH.test(text) || !near.every((f) => others.some((o) => same(f, o))))) return;
    out.push({cue: c.id, m: `대본 "${c.id}": ${josa(what, '은는')} ${raw}인데 그 말의 숫자는 ${[...new Set(near.map((f) => f.show))].join(', ')}입니다. 한쪽을 고치거나 다른 자리를 짚으세요`});
  };
  // "부담이 1,080백만 원으로 늘지만": 현행(첫 칸)이나 앞에 적은 값에서 정말 그쪽으로 바뀌는지
  const turn = (target, text, now, nowName) => {
    const s = noTags(text).replace(/\*\*/g, '');
    const m = TO.exec(s);
    if (!m) return;
    const [from, to] = [numbers(s.slice(0, m.index)).at(-2), numbers(s.slice(0, m.index)).at(-1)];
    if (!to || !same(to, target)) return;
    const base = from && /에서/.test(s) && akin(from, target) ? from : now;
    if (!base) return;
    const k = (x) => (blank(x) && x.as?.length ? x.n * x.as[0].k : x.v);
    const [a, b] = [base === from ? from.v : k(base), k(target)];
    const up = /^(?:늘|증가|오르|올라|상승|높아|커|많아)/.test(m[1]);
    if (a === b || up === b > a) return;
    out.push({cue: c.id, m: `대본 "${c.id}": ${base === from ? '' : `${nowName} `}${base.show}에서 ${josa(target.show, '으로로')} ${b > a ? '늘었는데 줄었다고' : '줄었는데 늘었다고'} 말합니다`});
  };
  for (const r of run) {
    if (r.k === '@') {
      const m = /^(.+)-(\d+)-(\d+)$/.exec(cellRef(doc, r.v) || '');
      const t = m && tablesOf(doc).find((x) => x.id === m[1]);
      if (!t || !+m[2] || !+m[3] || !t.rows[m[2]]) continue;
      const own = cellFigures(t, +m[2], +m[3]).filter((x) => !x.soft);
      const row = t.rows[m[2]].flatMap((_, j) => (j === +m[3] ? [] : cellFigures(t, +m[2], j).map((x) => (blank(x) && !x.as ? {...x, as: own[0]?.as} : x))));
      const now = /현행|현재|기존|지금/.test(t.rows[0][1]) && +m[3] > 1 ? cellFigures(t, +m[2], 1).filter((x) => !x.soft) : [];
      if (own.length === 1) turn(own[0], r.far, now[0], bareName(t.rows[0][1]));
      if (own.length === 1) look(own[0], r.far, row, `짚은 칸 '${[t.rows[m[2]][0], t.rows[0][m[3]]].map(bareName).join(', ')}'`, bareName(t.rows[m[2]][m[3]]));
    } else if (r.v === '솟음' && c.spec.kind === '막대' && c.spec['강조'] && !c.spec['바꿀값'] && r === run.find((x) => x.v === '솟음')) {
      const d = barData(c.spec, src);
      if (d.broken) continue;
      const fig = (v) => numbers(`${v}${c.spec['단위'] || ''}`)[0];
      const it = fig(d.v[d.hi]);
      if (it) look(it, r.near, d.v.filter((_, i) => i !== d.hi).map(fig).filter(Boolean), `솟는 막대 '${bareName(d.names[d.hi])}'`);
    }
  }
  return out;
}
// 표의 칸을 고친 뒤 다른 표, 본문, 근거, 도식, 자막에 옛 숫자가 남은 곳. was는 {칸 이름: 고치기 전 글}
export function leftovers(doc, was = doc.was) {
  const out = [];
  const seen = new Set();
  const put = (o) => {
    const key = [o.id, o.k, o.cell, o.cue, o.of].join('|');
    if (!seen.has(key)) out.push(o);
    seen.add(key);
  };
  const owners = [...itemsOf(doc), ...attItems(doc)];
  const spots = [...(doc.sum ? [[doc.sum, '요약']] : []), ...owners.filter((x) => x.t === 'item').map((x) => [x, `"${short(x.s || x.w)}"`])];
  const headsOf = (t, i, j) => [t.rows[i][0], t.rows[0][j]].map((h) => bareName(h).replace(/\([^)]*\)/g, '').replace(/\s/g, '')).filter((h) => h && !/^(합계|계|총계|소계|구분|금액|값|비고)$/.test(h));
  const limitsOf = (spec) => ['한도', '목표'].filter((k) => spec[k]).map((k) => [spec['한도이름'] || k, numbers(dressed(spec[k], spec['단위']))]);
  for (const [id, old] of Object.entries(was || {})) {
    const m = /^(.+)-(\d+)-(\d+)$/.exec(id);
    const t = m && tablesOf(doc).find((x) => x.id === m[1]);
    const now = t?.rows[m[2]]?.[m[3]];
    if (now === undefined || now === old || !+m[2] || !+m[3]) continue;
    const mine = headsOf(t, m[2], m[3]);
    for (const f of cellFigures(t, +m[2], +m[3], old)) {
      // 단위를 모르는 작은 수는 우연히 같은 수가 많다
      if (f.soft || (blank(f) && !f.as && f.n < 100)) continue;
      const hit = (l) => l.some((n) => same(f, n));
      const say = (where) => `표의 ${josa(bareName(old), '을를')} ${josa(bareName(now) || '빈칸', '으로로')} 고쳤는데 ${where}에는 옛 숫자가 남아 있습니다`;
      // 다른 표에서 같은 줄이나 칸 이름 아래에 적힌 같은 큰 수는 같은 값이다(본문의 비교표와 붙임의 합계)
      const twin = (x, i, j) => x !== t && f.n >= 1000 && i && j && hit(cellFigures(x, i, j)) && headsOf(x, i, j).some((h) => mine.includes(h));
      let kept = false;
      for (const x of tablesOf(doc)) {
        if (hit([...figures(x.title), ...figures(x.base)])) kept = true;
        x.rows.forEach((r, i) => r.forEach((_, j) => {
          if (twin(x, i, j)) put({cell: `${x.id}-${i}-${j}`, from: id, m: say(`표 "${bareName(x.title)}"의 '${[r[0], x.rows[0][j]].map(bareName).join(', ')}' 칸`)});
          else if (hit(cellFigures(x, i, j))) kept = true;
        }));
      }
      // 이름이 다른 칸에도 있는 수는 그 칸의 이야기일 수 있어, 글에 남은 것을 옛 숫자라고 하지 않는다
      if (kept) continue;
      // 옛 숫자가 남은 자리마다 하나씩 알린다. 화면 문장과 서면 문장은 다른 자리다
      for (const [x, name] of spots) for (const [k, side] of [['s', '화면'], ['w', '서면']]) if (hit(numbers(x[k]))) put({id: x.id, k, from: id, m: say(`${side} 문장 ${name}`)});
      for (const x of owners) for (const w of x.why || []) if (hit(numbers(w))) put({id: x.t === 'item' ? x.id : `${x.id}.title`, of: '근거', from: id, m: `${say(`${x.t === 'item' ? `"${short(x.s || x.w)}"` : `"${bareName(x.title)}"`}의 근거(${bareName(w).slice(0, 40)})`)}. 근거는 원고에서 고쳐야 하니 문서를 만든 에이전트에게 맡기세요`});
      for (const x of owners) if (x.t === 'fig') for (const [k, l] of limitsOf(x.spec)) if (hit(l)) put({id: `${x.id}.title`, of: '도식', from: id, m: `${say(`도식 "${bareName(x.title)}"의 ${k}`)}. 도식의 선은 원고에서 고쳐야 하니 문서를 만든 에이전트에게 맡기세요`});
      for (const c of doc.cues) {
        if (hit(numbers(c.cap))) put({cue: c.id, from: id, m: say(`대본 "${c.id}"`)});
        for (const [k, l] of limitsOf(c.spec)) if (hit(l)) put({cue: c.id, of: '도식', from: id, m: `${say(`설명 "${c.id}"의 그림(${k})`)}. 그림의 선은 원고에서 고쳐야 하니 문서를 만든 에이전트에게 맡기세요`});
      }
      // 지워서 빈 칸은 그 칸도 짚는다. 고친 칸은 숫자가 있으니 옛 숫자가 남은 자리만 짚는다
      if (!bareName(now) && out.some((x) => x.from === id) && !out.some((x) => x.cell === id)) put({cell: id, from: id, m: `표의 ${josa(bareName(old), '을를')} 지워 칸이 비었습니다`});
    }
  }
  return out;
}
// 저장할 때 남길 옛 값: 아직 맞지 않는 곳이 있는 칸만
export function pending(doc) {
  if (!doc.was) return null;
  const cells = new Set(leftovers(doc).map((x) => x.from));
  const off = new Set(totals(doc).map((x) => x.table));
  const left = Object.entries(doc.was).filter(([id]) => cells.has(id) || off.has(id.replace(/-\d+-\d+$/, '')));
  return left.length ? Object.fromEntries(left) : null;
}
const short = (s) => `${noTags(s).replace(/\*\*/g, '').slice(0, 18)}…`;
// "식당을 닫지 않고 부담을 줄이는 1안이 타당"의 판단은 안의 이름부터다. 앞말의 '않고'는 판단이 아니다
const verdictOf = (s) => s.slice(Math.max(0, s.search(/(?<!\d)제?\d{1,2}안(?!팎|쪽)/)));
export function reconcile(doc) {
  const bad = [];
  let count = 0;
  const body = [];
  const all = [];
  const label = (p) => (p.id === 'sum' ? '요약' : `"${short(p.s || p.w)}"`);
  const src = modelSource(doc);
  const texts = [doc.sum, ...itemsOf(doc).filter((x) => x.t === 'item')].filter((p) => p && (p.s || p.w));
  const inAtt = attItems(doc).filter((x) => x.t === 'item' && (x.s || x.w));
  for (const p of [...texts, ...inAtt]) {
    const a = figures(p.s);
    const b = figures(p.w);
    count += a.length;
    if (!p.s || !p.w) bad.push({id: p.id, m: `${label(p)}: ${p.s ? '서면' : '화면'} 문장이 비어 있습니다. 두 문장을 함께 지우거나 채우세요`});
    else {
      const d = differ(a, b);
      if (d.length) bad.push({id: p.id, m: `${label(p)}: 화면과 서면의 숫자가 다릅니다(${[['화면에만', missingIn(a, b)], ['서면에만', missingIn(b, a)]].filter((x) => x[1].length).map((x) => `${x[0]} ${x[1].join(', ')}`).join(' / ')})`});
      const [x, y] = [plans(p.s), plans(p.w)];
      const lost = x.filter((v) => !y.includes(v));
      if (lost.length) bad.push({id: p.id, m: `${label(p)}: 화면의 ${lost.join(', ')}이 서면 문장에 없습니다${y.filter((v) => !x.includes(v)).length ? `(서면에는 ${y.filter((v) => !x.includes(v)).join(', ')})` : ''}`});
      const turn = !d.length && !lost.length && flipped(p.s, p.w);
      if (turn) bad.push({id: p.id, m: `${label(p)}: ${turn}`});
    }
    all.push(...a, ...b);
    if (texts.includes(p)) body.push(...a, ...b);
  }
  // 요약이 권하는 안과 의견이 권하는 안
  // 풀버전에는 요약이 없으니 처음 나온 의견과 견준다
  const says = texts.filter((x) => x.id !== 'sum' && /^\**\(의견\)|타당|건의|권고/.test(x.s) && !/않|부적|어렵|곤란|제외/.test(verdictOf(x.s)) && plans(x.s).length === 1);
  const first = doc.sum || says[0];
  const want = first ? plans(`${first.s} ${first.w}`) : [];
  if (want.length === 1) for (const x of says) {
    const [p] = plans(x.s);
    if (p !== want[0]) bad.push({id: x.id, m: `${josa(label(first), '은는')} ${want[0]}을 권하는데 ${label(x)}은 ${p}을 권합니다`});
  }
  const attTables = [];
  for (const t of tablesOf(doc)) {
    const c = tableFigures(t);
    all.push(...c);
    (itemsOf(doc).includes(t) ? body : attTables).push(...c);
  }
  // 본문 도식의 자료 표(일정, 신구대비)는 보고서의 내용이다
  for (const f of [...itemsOf(doc), ...attItems(doc)].filter((x) => x.t === 'fig' && x.rows?.length)) {
    const c = f.rows.flatMap((r, i) => r.flatMap((_, j) => cellFigures({rows: f.rows, unit: f.spec['단위']}, i, j)));
    all.push(...c);
    body.push(...c);
  }
  all.push(...figures(doc.title), ...figures(doc.meta['날짜'] || ''));
  body.push(...figures(doc.title));
  for (const f of [...itemsOf(doc), ...attItems(doc)].filter((x) => x.t === 'fig')) {
    const why = troubleOf(f.spec, src);
    if (why) bad.push({id: `${f.id}.title`, m: `도식 "${f.title}"을 그릴 수 없습니다: ${why}`});
    for (const [k, l] of shownBy(f.spec, null, f.title)) {
      const miss = missingIn(l, all);
      if (miss.length) bad.push({id: `${f.id}.title`, m: `도식 "${f.title}"의 ${k} ${josa(miss.join(', '), '이가')} 보고서에 없습니다`});
    }
  }
  if (doc.decision?.own) {
    const miss = missingIn(numbers([doc.decision.ask, ...doc.decision.options].join(' / ')), all);
    if (miss.length) bad.push({m: `결정 묶음의 숫자 ${josa(miss.join(', '), '이가')} 보고서에 없습니다`});
  }
  const sums = [...texts, ...inAtt].map((p) => [p, p.s]).concat([...itemsOf(doc), ...attItems(doc)].flatMap((x) => (x.why || []).map((w) => [x, w])));
  for (const [p, s] of sums) {
    const r = checkSum(s);
    if (!r) continue;
    count++;
    if (!r.ok) bad.push({id: p.id, m: `계산이 맞지 않습니다: ${s.replace(/\*\*/g, '')} (계산하면 ${r.u === '%' ? `${readable(r.want * 100, r.step * 100)}%` : readable(r.want, r.step)})`});
  }
  for (const p of inAtt) {
    if (!/[×÷*/+]/.test(p.s) || !p.s.includes('=')) continue;
    const answer = numbers(p.s.slice(p.s.lastIndexOf('=') + 1).split(/[(（<>≤≥]/)[0]).slice(-1);
    const next = inAtt.filter((x) => x !== p && x.s.includes('=')).flatMap((x) => numbers(x.s.slice(0, x.s.lastIndexOf('=')))); // 다음 식이 받아 쓰는 중간 셈
    const miss = missingIn(answer, body.concat(attTables, next));
    if (miss.length) bad.push({id: p.id, m: `붙임의 계산 결과 ${josa(miss.join(', '), '이가')} 본문과 붙임 표에 없습니다. 본문에도 적거나 이 줄을 빼세요`});
  }
  const spoken = body.concat(inAtt.flatMap((p) => figures(p.s)), figures(doc.meta['날짜'] || ''));
  for (const c of doc.cues) {
    const f = numbers(c.cap);
    count += f.length;
    // 비율을 사람 100명으로 바꿔 말하는 도식: "78%"가 보고서에 있으면 "100명 가운데 78명"이라고 말할 수 있다
    const folk = (l) => (String(c.spec['전체']) === '100' ? l.concat(figures('100명'), l.filter((x) => x.u === '%').map((x) => ({...x, u: '명'}))) : l);
    const why = troubleOf(c.spec, src);
    if (why) bad.push({cue: c.id, m: `대본 "${c.id}"의 그림을 그릴 수 없습니다: ${why}`});
    const miss = missingIn(f, folk(all));
    if (miss.length) bad.push({cue: c.id, m: `대본 "${c.id}"의 숫자 ${josa(miss.join(', '), '이가')} 보고서에 없습니다`});
    // 붙임 표에는 숫자가 많아 틀린 숫자와 우연히 맞기 쉽다. 그 칸을 짚었거나 그 표로 그린 조각에서만 맞는 것으로 본다
    const cells = [...Object.values(c.spec).filter((v) => typeof v === 'string' && v.startsWith('@')).map((v) => v.slice(1)), ...c.marks.filter((m) => m.k === '@').map((m) => m.v)];
    const own = tablesOf(doc).filter((t) => attItems(doc).includes(t)).flatMap((t) => t.rows.flatMap((r, i) => r.flatMap((_, j) => (c.spec['자료'] === t.id || cells.includes(`${t.id}-${i}-${j}`) ? cellFigures(t, i, j) : []))));
    const loose = missingIn(f, folk(spoken.concat(own))).filter((x) => !miss.includes(x));
    if (loose.length) bad.push({cue: c.id, m: `대본 "${c.id}"의 숫자 ${josa(loose.join(', '), '은는')} 붙임 표에만 있습니다. 맞는 숫자면 본문에도 적거나 그 칸을 [@표-행-열]로 짚으세요`});
    bad.push(...misread(doc, c, src));
    if (!c.auto) {
      const read = figures(digitsOf(c.say));
      const lost = missingIn(f, read);
      const other = missingIn(read, f);
      if (lost.length) bad.push({cue: c.id, m: `대본 "${c.id}"의 읽는 글에 ${josa(lost.join(', '), '이가')} 없습니다${other.length ? `(읽는 글에는 ${other.join(', ')})` : ''}`});
    }
    for (const [k, l] of shownBy(c.spec, c.rows, c.title === c.id ? '' : c.title)) {
      const none = missingIn(l, folk(all)).filter((s) => !(/^(?:전체|남음)$/.test(k) && all.some((y) => HEADS.has(y.u) && l.some((x) => x.show === s && HEADS.has(x.u) && x.v === y.v))));
      if (none.length) bad.push({cue: c.id, m: `대본 "${c.id}"의 ${k} ${josa(none.join(', '), '이가')} 보고서에 없습니다. 본문에도 그 숫자를 적으세요`});
    }
    if (c.spec['바꿀값'] && Number.isFinite(c.spec.edge) && c.spec.edge > 0) {
      const u = c.spec['바꿀단위'] || '%';
      const [k] = unitsOf(u);
      const said = k ? f.filter((x) => akin(x, k)).map((x) => ({v: x.v / k.k, step: x.step / k.k, show: x.show})) : [...c.cap.matchAll(new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*${u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'))].map((m) => ({v: Number(m[1].replace(/,/g, '')), step: 10 ** -(m[1].split('.')[1] || '').length, show: m[0]}));
      if (said.length && !said.some((x) => close(c.spec.edge, x.v, x.step))) bad.push({cue: c.id, m: `대본 "${c.id}": 계산하면 ${c.spec['바꿀값']} ${(Math.round(c.spec.edge * 10) / 10).toLocaleString('ko-KR')}${u}에서 결론이 바뀌는데 자막에는 ${josa(said.map((x) => x.show).join(', '), '으로로')} 적혀 있습니다`});
    }
  }
  bad.push(...leftovers(doc));
  if (!noTags(doc.title).trim()) bad.push({id: 'title', m: '제목이 비어 있습니다'});
  if (doc.sum && !doc.sum.s && !doc.sum.w) bad.push({id: 'sum', m: '요약이 비어 있습니다'});
  // 칸을 고친 표의 합계가 어긋나면 "다름"으로, 처음부터 그랬으면 알림으로만 알린다
  const sum = totals(doc);
  const touched = new Set(Object.keys(doc.was || {}).map((id) => id.replace(/-\d+-\d+$/, '')));
  sum.filter((x) => touched.has(x.table)).forEach((x) => bad.push({cell: x.cell, m: x.m}));
  return {bad, count, notes: sum.filter((x) => !touched.has(x.table)).map((x) => x.m)};
}
const readable = (v, step) => (step >= 1e6 ? `약 ${(Math.round(v / 1e7) / 10).toLocaleString('ko-KR')}억` : (Math.round(v * 1000) / 1000).toLocaleString('ko-KR'));
// 표의 합계 칸. 평균이나 비율 행일 수 있어 멈추지 않고 알리기만 한다
// 만들어지기는 하지만 결정을 받기에 모자란 곳. 만들 때 "권함"으로 알린다
export function advise(doc) {
  const out = [];
  if (doc.trimmed?.length) out.push(`절 제목의 번호는 저절로 붙어서 뗐습니다: ${doc.trimmed.map((x) => `"${x}"`).join(', ')}. 원고에서도 번호를 지우세요`);
  const items = itemsOf(doc);
  const all = [...doc.chapters, ...doc.chapters.flatMap((c) => c.sections), ...items];
  const names = (a) => a.map((c) => `"${c.id}"`).join(', ');
  const cmp = items.find((x) => x.t === 'table' && x.rows[0].filter((h) => /\d\s*안|대안/.test(h)).length > 1);
  const bars = (t, hi) => `{도식=막대 자료=${t.id} 행="${([/합계|총/, /비용|예산|부담|금액/, /./].map((k) => t.rows.slice(1).find((r) => k.test(r[0]) && r.slice(1).filter((v) => /\d/.test(v)).length > 1)).find(Boolean) || t.rows[1])[0].replace(/\s*\([^)]*\)/g, '')}" 강조=${hi} 한도=… 한도이름=예산 단위=…}`;
  const plain = doc.cues.filter((c) => c.noFig || (c.spec.kind === '핵심' && !c.spec['안'] && !c.spec['큰수']));
  if (plain.length > 2) out.push(`설명 ${names(plain)}에 그림이 없어 글자만 나옵니다. 안을 견주는 조각은 ${cmp ? bars(cmp, '1안') : '{도식=막대 …}'}, 몇 가운데 몇은 {도식=사람 …}, 일정은 {도식=흐름 …}으로 그리세요`);
  const blind = doc.cues.filter((c) => !c.marks.some((m) => m.k === '@'));
  if (blind.length) out.push(`설명 ${names(blind)}의 자막에 짚을 자리가 없습니다. 그 말을 할 때 가리킬 항목이나 칸을 [@이름], [@표-행-열]로 적으세요`);
  // 막대는 강조한 안까지만 나온다. 뒤의 안을 말로만 하면 그림이 따라오지 않는다
  const src = modelSource(doc);
  for (const c of doc.cues) {
    if (c.spec.kind !== '막대' || !c.spec['강조'] || c.spec['바꿀값']) continue;
    const d = barData(c.spec, src);
    const t = laterOf(c.spec, d, (n, i = 0) => c.marks.filter((m) => m.k + m.v === n)[i]?.at);
    const miss = d.names.findIndex((h, i) => {
      const no = /(\d+)\s*안/.exec(h)?.[1];
      return no && i > d.hi && t[i] === undefined && (new RegExp(`(?<!\\d)${no}안`).test(c.cap) || c.cap.includes(`${['', '첫', '두', '세', '네', '다섯'][no]} 번째 안`));
    });
    if (miss > 0) out.push(`설명 "${c.id}"의 자막은 ${d.names[miss]}도 말하지만 막대는 ${d.names[d.hi]}까지만 나옵니다. 그 말 앞에 [@${c.spec['자료'] || '표'}-${d.line}-${miss + 1}]을 넣어 칸을 짚거나, 조각을 안마다 나누세요`);
  }
  // 목표만 적고 지금 값도 없으면 많을수록 좋은 목표로 그린다. 그래서 '미달'이 나오면 뜻이 맞는지 묻는다
  for (const {spec, id} of [...doc.cues, ...items.concat(attItems(doc)).filter((x) => x.t === 'fig')]) {
    if (spec.kind !== '막대' || spec['목표'] === undefined || goalSide(spec)) continue;
    const d = barData(spec, src);
    const L = limitIn(spec);
    const low = d.names.filter((x, i) => d.v[i] < L && (d.hi < 0 || i === d.hi));
    if (low.length && goalUp(spec, d) && !d.names.some((x) => NOW.test(x))) out.push(`막대 "${id}"에서 ${low.join(', ')}이 목표 ${spec['목표']}에 못 미친 것으로 나옵니다. 적을수록 좋은 목표이면 목표="${spec['목표']} 이하"로, 많을수록 좋은 목표이면 목표="${spec['목표']} 이상"으로 적으세요`);
  }
  if (cmp && !cmp.badges.includes('각안 비교')) out.push(`표 #${cmp.id}에 배지가 없습니다. {… 배지="각안 비교" 대본=이름,이름}으로 안마다 설명을 붙이세요`);
  if (cmp && !all.some((x) => x.badges?.includes('바꿔 보기'))) out.push('결론이 뒤집히는 경계가 없습니다. 단가·인원처럼 바뀔 수 있는 값이 자료에 있으면 약점 항목에 배지="바꿔 보기"를 달고, 대본에 {도식=막대 … 바꿀값="단가" 기준=… 범위="…~…" 한도=…}을 쓰세요');
  const said = items.filter((x) => x.t === 'item').map((x) => x.s).join(' ');
  if (!/약점|단점|위험|한계|우려/.test(said) || !/대비|보완|대응|조건/.test(said)) out.push('고른 안의 약점과 대비가 보이지 않습니다. 검토의견에 "(약점) …"과 "(대비) …"를 적으세요');
  if (doc.form === 'full' && !items.some((x) => x.t === 'fig')) out.push('풀버전 본문에 그림이 없습니다. 추진일정은 ::: 도식 {종류=흐름}, 규정 개정은 구분·현행·개정안 표와 {도식=바뀐것 자료=표이름}으로 보여 주세요');
  // 읽는 글은 자막에 있는 숫자가 다 있어야 만들어진다(reconcile). 거꾸로 소리에만 있는 숫자는, 말을 숫자로 되돌릴 때 잘못 읽을 수 있어 알리기만 한다
  for (const c of doc.cues) {
    const more = c.auto ? [] : missingIn(figures(digitsOf(c.say)).filter((x) => !x.soft && (x.u || x.big)), figures(c.cap));
    if (more.length) out.push(`설명 "${c.id}"의 읽는 글에 자막에 없는 숫자가 있습니다: ${more.join(', ')}. 소리로만 들리는 숫자가 없게 자막과 맞추세요`);
  }
  const told = doc.cues.filter((c) => !c.skip).length;
  if (told > 20) out.push(`자동 보고가 ${told}조각입니다. 5분을 넘지 않게 20조각 안으로 줄이세요. 배지로만 열 설명은 다른 조각과 합치거나 근거(~ …)로 옮기세요`);
  const clipped = [doc.sum?.w, ...items.concat(attItems(doc)).map((x) => x.w)].map((w) => noTags(w || '').replace(/\*\*/g, '').replace(/\s*\([^()]*\)(?=[.?!]*\s*$)/, '').trim()).filter((w) => w && !/[다까요오][.?!]?["”'’)\]]*$/.test(w));
  if (clipped.length) out.push(`서면 문장이 "~다."로 끝나지 않습니다: "${clipped[0].slice(0, 24)}…"${clipped.length > 1 ? ` 외 ${clipped.length - 1}곳` : ''}. 서면형은 끝까지 갖춘 문장으로 씁니다`);
  if (doc.decision.options.some((o) => /또는|혹은|\s\/\s/.test(o))) out.push('결정 묶음의 안은 한 줄에 하나씩 적으세요');
  return out;
}
export function totals(doc) {
  const out = [];
  const num = (s) => (/^[△-]?[\d,]+(\.\d+)?$/.test(String(s).trim()) ? Number(String(s).replace(/,/g, '').replace('△', '-')) : NaN);
  for (const t of tablesOf(doc)) {
    const at = t.rows[0].findIndex((h, i) => i && /^(합계|계|총계)$/.test(h.replace(/\s/g, '')));
    if (at > 1) for (const r of t.rows.slice(1)) {
      const v = r.slice(1, at).map(num);
      const sum = Math.round(v.reduce((a, b) => a + b, 0) * 1000) / 1000;
      if (Number.isFinite(sum) && Number.isFinite(num(r[at])) && Math.abs(sum - num(r[at])) > 0.051 * v.length && !/율|평균|비중/.test(r[0])) out.push({table: t.id, cell: `${t.id}-${t.rows.indexOf(r)}-${at}`, m: `표 #${t.id} "${r[0]}" 행: 더하면 ${sum.toLocaleString('ko-KR')}인데 합계는 ${r[at]}입니다`});
    }
    const last = t.rows[t.rows.length - 1];
    if (t.rows.length > 3 && /^(합계|계|총계)$/.test(last[0].replace(/\s/g, ''))) for (let c = 1; c < last.length; c++) {
      const v = t.rows.slice(1, -1).map((r) => num(r[c]));
      const sum = Math.round(v.reduce((a, b) => a + b, 0) * 1000) / 1000;
      if (Number.isFinite(sum) && Number.isFinite(num(last[c])) && Math.abs(sum - num(last[c])) > 0.051 * v.length && !/율|평균|비중/.test(t.rows[0][c])) out.push({table: t.id, cell: `${t.id}-${t.rows.length - 1}-${c}`, m: `표 #${t.id} "${t.rows[0][c]}" 칸: 더하면 ${sum.toLocaleString('ko-KR')}인데 합계는 ${last[c]}입니다`});
    }
  }
  return out;
}

// ── 모델 → 원고 ──
const q = (v) => (/[\s=#{}"]/.test(v) || v === '' ? `"${String(v).replace(/"/g, "'")}"` : v);
const at = (o) => {
  const s = Object.entries(o).filter(([k, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => (k === 'id' ? `#${v}` : `${k}=${q(Array.isArray(v) ? v.join(',') : String(v))}`)).join(' ');
  return s ? ` {${s}}` : '';
};
const row = (r) => `| ${r.map((c) => String(c).replace(/\|/g, '\\|')).join(' | ')} |`;
const grid = (rows) => (rows.length ? [row(rows[0]), `|${rows[0].map((c, i) => (i ? '---:' : '---')).join('|')}|`, ...rows.slice(1).map(row)] : []);
export function toSource(doc) {
  const out = ['---', ...Object.entries(doc.meta).map(([k, v]) => `${k}: ${v}`), '---', '', `# ${doc.title}`, ...(doc.sum ? ['', `> ${doc.sum.s}`, `= ${doc.sum.w}`] : [])];
  const mine = (x) => ({배지: x.badges.filter((b) => !(b === '근거' && x.why?.length) && !(b === '설명' && x.cues.length && x.badges.length === 1)), 대본: x.cues, 붙임: x.att});
  const spec = (s) => Object.fromEntries(Object.entries(s).filter(([k]) => !['kind', 'rows', 'edge', '고르기'].includes(k)));
  const put = (items) => {
    for (const x of items) {
      if (x.t === 'item') out.push(`${x.lv === 2 ? '  ' : ''}${x.lv === 0 ? '※' : '-'} ${x.s}${at({id: x.id, ...mine(x)})}`, `${x.lv === 2 ? '    ' : '  '}= ${x.w}`, ...x.why.map((w) => `  ~ ${w}`));
      else if (x.t === 'table') out.push('', `::: 표${at({id: x.id, 제목: x.title, 기준: x.base, 단위: x.unit, ...mine(x)})}`, ...grid(x.rows), ...x.why.map((w) => `~ ${w}`), ':::', '');
      else out.push('', `::: 도식${at({id: x.id, 종류: x.spec.kind, ...spec(x.spec), 제목: x.title, ...mine(x)})}`, ...grid(x.rows), ':::', '');
    }
  };
  for (const c of doc.chapters) {
    if (c.title) out.push('', `## ${c.title}${at({id: c.id, ...mine(c)})}`);
    for (const s of c.sections) {
      if (s.title) out.push('', `${doc.form === 'full' ? '###' : '##'} ${s.title}${at({id: s.id, ...mine(s)})}`, '');
      put(s.items);
    }
  }
  for (const a of doc.atts) {
    out.push('', `::: 붙임${at({id: a.id, 제목: a.title})}`);
    put(a.items);
    out.push(':::');
  }
  const d = doc.decision;
  if (d && (d.own || d.pick)) out.push('', `::: 결정${at({물음: d.ask})}`, ...d.options.map((o) => `- ${o}`), ...[['결정', d.pick], ['조건', d.cond], ['날짜', d.date], ['정한 사람', d.who]].filter((x) => x[1]).map(([k, v]) => `${k}: ${v}`), ':::');
  if (doc.cues.length) {
    out.push('', '::: 대본');
    for (const c of doc.cues) {
      out.push(`### ${c.id}${at({도식: c.noFig ? undefined : c.spec.kind, ...(c.noFig ? {} : spec(c.spec)), 제목: c.title === c.id ? undefined : c.title, 자동: c.skip ? '안함' : undefined})}`, ...grid(c.rows));
      if (c.spec['고르기']) out.push(`고르기: ${c.spec['고르기'].map((x) => `${x.name}=${x.v}`).join(', ')}`);
      out.push(`자막: ${c.capRaw}`);
      if (c.sayRaw) out.push(`읽기: ${c.sayRaw}`);
      out.push('');
    }
    out.push(':::');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}
