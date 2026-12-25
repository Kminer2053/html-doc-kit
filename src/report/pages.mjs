// 모델 → 쪽. 화면형(□ ○ -)과 서면형(1. 가. 1))을 따로 짜고, 종이 한 장을 넘으면 덩어리 단위로 쪽을 나눈다
import {draw, svg, tall, withRows} from './figs.mjs';
import {lineCount, width} from './measure.mjs';
import {modelSource, pending} from './parse.mjs';
import {decisionSign, decisionText, noTags, ownTitle, ROMAN, ROOM, shortDate, signs, SPEC} from './spec.mjs';

const esc = (s) => String(s ?? '').replace(/&(?!(?:[a-z]+|#\d+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// 굵게(**)와, 편집기가 남긴 글자 모양(색·크기·밑줄·링크)만 되살린다
const LOOK = /^(?:color|background-color|font-size|font-weight|font-style|text-decoration(?:-line)?)$/;
const look = (v) => v.split(';').map((x) => x.split(':')).filter(([k, x]) => x && LOOK.test(k.trim()) && !/url|expression|[<>\\]/i.test(x)).map(([k, x]) => `${k.trim()}:${x.trim()}`).join(';');
export const rich = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/&lt;(\/?(?:span|u|i|em|strong|b|s|sub|sup)|br)(?: style="([^"<>]*)")?\s*\/?&gt;/g, (m, t, v) => `<${t}${v && look(v) ? ` style="${look(v)}"` : ''}>`)
  .replace(/&lt;a href="(#[^"<>]*|https?:[^"<>]*|mailto:[^"<>]*)"[^<>]*?&gt;(.*?)&lt;\/a&gt;/g, '<a href="$1">$2</a>');
const plain = (s) => noTags(s).replace(/\*\*/g, '');
const isNum = (s) => /^[△▲+-]?[\d,]+(\.\d+)?\s*(%|%p)?$/.test(plain(s).trim());

// 열 폭(%): 숫자·짧은 칸은 고르게, 긴 글 칸에는 자리를 더 준다
function columns(rows, px, total) {
  const n = rows[0].length;
  const nat = rows[0].map((h, i) => Math.max(...rows.map((r, k) => width(plain(r[i]), px, k && i ? 400 : 700))) + 20);
  const words = rows[0].map((h, i) => Math.max(...rows.map((r, k) => Math.max(...plain(r[i]).split(/\s+/).map((x) => width(x, px, k && i ? 400 : 700))))) + 14);
  const rest = nat.slice(1);
  let w;
  if (n > 1 && rest.every((x) => x <= (total * 0.73) / (n - 1))) {
    const first = Math.min(Math.max(total * (n > 5 ? 0.24 : 0.28), Math.min(nat[0], total * 0.42)), total - Math.max(...words.slice(1)) * (n - 1));
    w = [first, ...rest.map(() => (total - first) / (n - 1))];
  } else {
    const even = total / n;
    const small = nat.map((x) => x <= even * 0.8);
    const left = total - nat.reduce((a, x, i) => a + (small[i] ? x * 1.12 : 0), 0);
    const big = nat.reduce((a, x, i) => a + (small[i] ? 0 : Math.sqrt(x)), 0) || 1;
    w = nat.map((x, i) => (small[i] ? x * 1.12 : (left * Math.sqrt(x)) / big));
    if (w.some((x, i) => x < words[i])) w = words.map((x) => x + Math.max(0, total - words.reduce((a, b) => a + b, 0)) / n);
  }
  const all = w.reduce((a, b) => a + b, 0);
  return w.map((x) => (x / all) * 100);
}

export function layout(doc) {
  const src = modelSource(doc);
  const full = doc.form === 'full';
  const badges = [];
  const warnings = [];

  const text = (id, s, k) => `<span data-dk-text="" data-p="${id}" data-k="${k}">${rich(s)}</span>`;
  const badge = (o) => (o.badges || []).map((kind) => {
    const n = badges.push({n: 0, kind, cues: ['근거', '붙임'].includes(kind) ? [] : o.cues, ...(kind === '근거' ? {why: o.why} : {}), ...(kind === '붙임' ? {att: o.att || doc.atts[0]?.id} : {})});
    return `<button type="button" class="r-bd" data-dk-lock="" contenteditable="false" data-badge="${n - 1}" aria-expanded="false"><i>@@B${n - 1}@@</i>${esc(kind)}</button>`;
  }).join('');

  // ── 덩어리: html과 종이에서의 높이 ──
  const maker = (m) => {
    const S = SPEC[m];
    const paper = m === 'ppr';
    const lines = (t, px, w, o) => lineCount(t, px, w, o);
    const tableOf = (x, rows, from, ids) => {
      const cols = columns(x.rows, S.tb, S.w);
      const long = x.rows[0].map((h, i) => x.rows.slice(1).some((r) => plain(r[i]).length > 13 && !isNum(r[i])));
      const cell = (c, r, j, tag) => `<${tag}${ids ? ` id="${x.id}-${r}-${j}"` : ''} data-dk-text="" data-c="${x.id}-${r}-${j}"${tag === 'th' ? ` scope="${r ? 'row' : 'col'}"` : ''}${r && long[j] ? ' class="r-l"' : ''}>${rich(c)}</${tag}>`;
      const high = (r, head) => Math.max(...r.map((c, j) => lines(plain(c), S.tb, (S.w * cols[j]) / 100 - 12, {weight: head || (!j && !paper) ? 700 : 400}))) * S.tb * S.lt + S.cell * 2 + 1;
      return {
        html: `<table class="r-tb" data-t="${x.id}"><colgroup>${cols.map((c) => `<col style="width:${c.toFixed(2)}%">`).join('')}</colgroup><thead><tr>${x.rows[0].map((c, j) => (from ? cell(c, 0, j, 'th').replace(/ id="[^"]*"/, '') : cell(c, 0, j, 'th'))).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr>${r.map((c, j) => cell(c, from + i + 1, j, j ? 'td' : 'th')).join('')}</tr>`).join('')}</tbody></table>`,
        head: high(x.rows[0], true) + 3,
        rows: x.rows.slice(1).map((r) => high(r)),
      };
    };
    let tn = 0;
    let fn = 0;
    const unit = (x) => [x.base, x.unit].filter(Boolean).join(', ');
    return {
      S,
      table(x) {
        const title = `<span data-dk-text="" data-p="${x.id}.title" data-k="*">${esc(x.title || '')}</span>`;
        const u = unit(x);
        const cap = paper
          ? `<p class="r-cp">표 ${++tn}.${x.title ? ` ${title}` : ''}${u ? `(${esc(u)})` : ''}</p>`
          : `<div class="r-un">${badge(x)}${x.title && !x.badges.length && x.inAtt !== false ? `<b>${title}</b>` : ''}<span>${u ? `(${esc(u)})` : ''}</span></div>`;
        const capH = paper ? S.un * 1.6 + S.gt : Math.max(24, S.un * 1.5) + S.gt + 4;
        const probe = tableOf(x, x.rows.slice(1), 0, !paper);
        const whole = capH + probe.head + probe.rows.reduce((a, b) => a + b, 0) + S.gb;
        const room = ROOM[m];
        if (whole <= room * 0.86) return [{html: cap + probe.html, h: whole}];
        // 긴 표는 머리를 되풀이하며 나눈다
        const out = [];
        let from = 0;
        while (from < probe.rows.length) {
          let h = (from ? S.gt : capH) + probe.head + S.gb;
          let to = from;
          while (to < probe.rows.length && (to === from || h + probe.rows[to] <= room * 0.8)) h += probe.rows[to++];
          out.push({html: (from ? '<div class="r-un"><span>(앞 쪽에서 이어짐)</span></div>' : cap) + tableOf(x, x.rows.slice(1 + from, 1 + to), from, !paper).html, h: h + (from ? 28 : 0)});
          from = to;
        }
        return out;
      },
      fig(x) {
        const k = Math.round(tall(x.spec, withRows(x.spec, src).rows) * 100) / 100;
        const H = Math.round(((S.fig * k) / S.w) * 732);
        const env = still(src, x, H);
        const name = `<span data-dk-text="" data-p="${x.id}.title" data-k="*">${esc(x.title || '')}</span>`;
        const cap = paper ? `<figcaption class="r-cp">그림 ${++fn}. ${name}</figcaption>` : `<figcaption class="r-un">${badge(x)}<b>${name}</b><span></span></figcaption>`;
        return [{html: `<figure class="r-fig"${paper ? '' : ` id="${x.id}"`} data-f="${x.id}">${paper ? '' : cap}<div class="r-pic" data-dk-lock=""${k === 1 ? '' : ` style="--k:${k}"`}>${svg(draw(x.spec, env), H, x.title)}</div>${paper ? cap : ''}</figure>`, h: S.fig * k + S.un * 1.6 + S.gt + S.gb + 6}];
      },
      title() {
        const t = `<span data-dk-text="" data-dk-title="" data-p="title" data-k="*">${esc(doc.title)}</span>`;
        const n = lines(doc.title, S.tt, S.w - 8, {weight: 700, spacing: paper ? 0 : -0.4});
        const by = `${esc(doc.meta['부서'])}, ${esc(paper ? doc.meta['날짜'] : shortDate(doc.meta['날짜']))}`;
        const sumN = lines(paper ? doc.sum.w : doc.sum.s, S.sum, S.w - (paper ? 0 : 30));
        return paper
          ? [{html: `<h1 class="r-h1">${t}</h1>`, h: n * S.tt * 1.4 + 14}, {html: `<p class="r-g">${by}</p><p class="r-g" data-a="sum">${text('sum', doc.sum.w, 'w')}</p>`, h: (1 + sumN) * S.sum * S.lh + 8}]
          : [{html: `<div class="r-tt" id="title" data-a="title">${t}</div><div class="r-by">&lt;${by}&gt;</div><div class="r-sum" id="sum" data-a="sum">${text('sum', doc.sum.s, 's')}</div>`, h: n * S.tt * 1.4 + 28 + S.by * 1.5 + 2 * S.gb + sumN * S.sum * 1.5 + 27}];
      },
      band: (c, i) => [{html: paper ? `<h2 class="r-ch" id="w-${c.id}">${ROMAN[i] || i + 1}. <span data-dk-text="" data-p="${c.id}" data-k="*">${esc(c.title)}</span></h2>` : `<h2 class="r-band" id="${c.id}" data-a="${c.id}"><i>${ROMAN[i] || i + 1}</i><span data-dk-text="" data-p="${c.id}" data-k="*">${esc(c.title)}</span>${badge(c)}</h2>`, h: paper ? lines(c.title, S.band, S.w - 40, {weight: 700}) * S.band * 1.5 + 16 : S.band * 1.5 + 28, keep: 1, chapter: c.title, id: c.id}],
      sec: (s, i) => (s.title ? [{html: `<h3 class="r-h2"${paper ? '' : ` id="${s.id}" data-a="${s.id}"`}>${paper ? `${i + 1}. ` : ''}<span data-dk-text="" data-p="${s.id}" data-k="*">${esc(s.title)}</span>${paper ? '' : badge(s)}</h3>`, h: lines(s.title, S.h2, S.w - 30, {weight: 700}) * S.h2 * 1.45 + S.gs + 2, keep: 1}] : []),
      item(x, sign, depth) {
        // 서면형: 들여쓰기는 단계마다 26px. 기호가 없으면(하나뿐인 항목) 한 단계 덜 들인다
        const lv = x.lv;
        if (paper) {
          const pad = lv === 0 ? 40 : 20 + 26 * (depth - 1) + (sign ? 26 : 0);
          const px = lv === 0 ? S.nt : S.o;
          return {html: `<p class="r-k${lv === 0 ? ' r-nt' : ''}" style="padding-left:${pad}px"${x.id ? ` data-a="${x.id}"` : ''}>${sign || lv === 0 ? `<i style="left:${pad - (lv === 0 ? 20 : 26)}px" data-dk-lock="" contenteditable="false">${lv === 0 ? '※' : sign}</i>` : ''}${text(x.id, x.w, 'w')}</p>`, h: lines(x.w, px, S.w - pad) * px * S.lh + S.go};
        }
        const px = lv === 0 ? S.nt : lv === 2 ? S.d : S.o;
        const pad = lv === 1 ? 26 : 44;
        return {html: `<p class="r-o r-lv${lv}" id="${x.id}" data-a="${x.id}">${text(x.id, x.s, 's')}${badge(x)}</p>`, h: lines(x.s, px, S.w - pad, {spacing: -0.2}) * px * S.lh + S.go};
      },
      items(items, depth, asList) {
        const out = [];
        const sign = signs(items, depth, asList);
        items.forEach((x, i) => {
          if (x.t === 'table') return out.push(...this.table(x));
          if (x.t === 'fig') return out.push(...this.fig(x));
          out.push(this.item(x, sign[i], x.lv === 2 ? depth + 1 : depth));
        });
        return out;
      },
      decision() {
        const d = doc.decision;
        const t = decisionText(d);
        return [{html: `<div class="r-dec" data-r="dec" data-dk-lock=""${t ? '' : ' hidden=""'}><b>결정</b><span>${esc(t)}</span><em>${esc(decisionSign(d))}</em></div>`, h: t ? lines(t, S.o, S.w - 220) * S.o * 1.5 + 26 : 0}];
      },
      attLines() {
        const one = doc.atts.length === 1;
        const html = doc.atts.map((a, i) => (paper
          ? `<p class="r-g r-end">${i ? '<i class="r-in"></i>' : '붙임  '}${one ? '' : `${i + 1}. `}${esc(a.title)} 1부.${i === doc.atts.length - 1 ? '  끝.' : ''}</p>`
          : `<p class="r-app">${i ? '<i class="r-in"></i>' : '<b>붙임</b> '}${one ? '' : `${i + 1}. `}${esc(a.title)} 1부.</p>`)).join('') || (paper ? '<p class="r-g r-end">끝.</p>' : '');
        return [{html, h: Math.max(doc.atts.length, paper ? 1 : 0) * S.ap * (paper ? S.lh : 1.5) + (paper ? 14 : doc.atts.length ? S.gs : 0)}];
      },
      attHead(a, i) {
        const no = doc.atts.length > 1 ? ` ${i + 1}` : '';
        return paper
          ? {html: `<h2 class="r-h2 r-ph">붙임${no}  <span data-dk-text="" data-p="${a.id}" data-k="*">${esc(a.title)}</span></h2>`, h: S.h2 * 1.45 + 10, keep: 1}
          : {html: `<div class="r-ah" id="${a.id}" data-a="${a.id}"><b>붙임${no}</b><span data-dk-text="" data-p="${a.id}" data-k="*">${esc(a.title)}</span></div>`, h: 20 * 1.45 + 36, keep: 1};
      },
      toc() {
        return [{html: `<nav class="r-toc" aria-label="차례"><b data-dk-lock="">차례</b>${doc.chapters.map((c, i) => `<p data-dk-lock=""><a href="#${paper ? 'w-' : ''}${c.id}">${ROMAN[i] || i + 1}. <span data-p="${c.id}" data-k="*">${esc(c.title)}</span></a><i></i><em>@@${paper ? 'W' : 'S'}${c.id}@@</em></p>`).join('')}${doc.atts.map((a, i) => `<p data-dk-lock=""><a href="#${paper ? 'w-' : ''}${a.id}">붙임${doc.atts.length > 1 ? ` ${i + 1}` : ''}. <span data-p="${a.id}" data-k="*">${esc(a.title)}</span></a><i></i><em>@@${paper ? 'W' : 'S'}${a.id}@@</em></p>`).join('')}</nav>`, h: (doc.chapters.length + doc.atts.length) * S.o * 1.7 + S.o * 1.6 + 46}];
      },
    };
  };

  // 덩어리를 종이 한 장 높이에 맞춰 나눈다. 제목은 다음 덩어리와 떼지 않는다
  const flow = (blocks, room, {open = false} = {}) => {
    const out = [];
    let page = null;
    const fresh = () => out.push((page = {html: [], h: 0, chapter: '', ids: []}));
    fresh();
    for (let i = 0; i < blocks.length; i++) {
      const group = [blocks[i]];
      while (group[group.length - 1].keep && blocks[i + 1]) group.push(blocks[++i]);
      const h = group.reduce((a, b) => a + b.h, 0);
      const chap = group.find((b) => b.chapter);
      // 새 장은 쪽이 반 넘게 찼으면 다음 쪽에서 시작한다
      if (page.html.length && !open && (page.h + h > room || (chap && page.h > room * 0.55))) fresh();
      if (chap) {
        page.chapter ||= chap.chapter;
        page.last = chap.chapter;
      }
      group.forEach((b) => b.id && page.ids.push(b.id));
      page.html.push(...group.map((b) => b.html));
      page.h += h;
    }
    return out;
  };

  const build = (m) => {
    const K = maker(m);
    const paper = m === 'ppr';
    const lead = [...K.title(), ...(full ? K.toc() : [])];
    const main = [];
    doc.chapters.forEach((c, ci) => {
      if (c.title) main.push(...K.band(c, ci));
      let k = 0;
      c.sections.forEach((s) => {
        const head = K.sec(s, k);
        if (head.length) k++;
        main.push(...head, ...K.items(s.items, s.title ? 1 : 0));
      });
    });
    const tail = [...K.decision(), ...K.attLines()];
    const room = ROOM[m] - (full ? 26 : 0);
    const body = flow([...lead, ...main, ...tail], room, {open: !full});
    const atts = doc.atts.map((a, i) => {
      a.items.forEach((x) => (x.inAtt = ownTitle(a, x)));
      const pages = flow([K.attHead(a, i), ...K.items(a.items, 0, paper)], room);
      pages[0].ids.push(a.id);
      pages.forEach((p) => (p.att = a));
      return pages;
    });
    const all = [...body, ...atts.flat()];
    const no = {};
    // 앞 쪽의 장이 이어지는 쪽은 그 장 이름을 물려받는다
    let chap = '';
    body.forEach((p, i) => {
      p.name = i ? p.chapter || (chap ? `${chap} (이어짐)` : '') : '';
      chap = p.last || chap;
    });
    all.forEach((p, i) => p.ids.forEach((id) => (no[id] ??= i + 1)));
    if (!full) {
      const over = Math.round(body[0].h - room);
      if (over > 0) warnings.push({view: paper ? 'paper' : 'screen', over});
    }
    return all.map((p, i) => ({
      html: `<div class="r-doc ${paper ? 'r-ppr' : 'r-scr'}${p.att ? ' r-attp' : ''}">${p.html.join('\n')}${full ? `<div class="r-no" data-dk-lock="">- ${i + 1} -</div>` : ''}</div>`.replace(/@@[SW](\S+?)@@/g, (x, id) => no[id] ?? ''),
      kind: paper ? 'a4' : 'report',
      view: paper ? 'paper' : 'screen',
      title: `${p.att ? `붙임: ${p.att.title}` : p.name || doc.title}${paper ? ' (서면)' : ''}`,
      notes: '', key: '', first: i === 0,
    }));
  };
  const screen = build('prt');
  // 배지 번호는 쪽마다 1부터
  const pageBadges = screen.map(() => 0);
  screen.forEach((p, i) => {
    p.html = p.html.replace(/@@B(\d+)@@/g, (x, k) => (badges[k].n = ++pageBadges[i]));
    if (pageBadges[i] > 5) warnings.push({page: i + 1, badges: pageBadges[i]});
  });
  const paper = build('ppr');
  if (warnings.length) screen.warnings = warnings;
  return {pages: [...screen, ...paper], badges, warnings};
}

// 본문에 넣는 도식: 언제나 마지막 모습
export const still = (src, x, H) => ({...src, w: width, p: () => 1, has: () => false, gap: () => 1, H, done: true, still: true, st: {}});

// ── 문서에 함께 담는 자료: 모델에서 다시 셀 수 있는 것은 뺀다 ──
export function dataOf(doc, badges) {
  const lean = ({rows, edge, ...s}) => s;
  const pack = (x) => ({t: x.t, id: x.id, ...(x.t === 'item' ? {lv: x.lv, s: x.s, w: x.w} : {title: x.title, rows: x.rows}), ...(x.t === 'table' ? {base: x.base, unit: x.unit} : {}), ...(x.t === 'fig' ? {spec: lean(x.spec)} : {}), badges: x.badges, cues: x.cues, ...(x.att ? {att: x.att} : {}), ...(x.why?.length ? {why: x.why} : {})});
  return {
    form: doc.form, title: doc.title, meta: doc.meta, sum: doc.sum, badges, decision: doc.decision, ...(pending(doc) ? {was: pending(doc)} : {}),
    cues: doc.cues.map((c) => ({id: c.id, title: c.title, spec: lean(c.spec), rows: c.rows, capRaw: c.capRaw, ...(c.sayRaw ? {sayRaw: c.sayRaw} : {}), ...(c.noFig ? {noFig: 1} : {}), ...(c.skip ? {skip: 1} : {}), ...(c.voice ? {voice: c.voice} : {})})),
    chapters: doc.chapters.map((c) => ({id: c.id, title: c.title, badges: c.badges, cues: c.cues, sections: c.sections.map((s) => ({id: s.id, title: s.title, badges: s.badges, cues: s.cues, items: s.items.map(pack)}))})),
    atts: doc.atts.map((a) => ({id: a.id, title: a.title, items: a.items.map(pack)})),
  };
}
