// 모델 → 쪽. 화면형(□ ○ -)과 서면형(1. 가. 1))을 따로 짜고, 종이 한 장을 넘으면 덩어리 단위로 쪽을 나눈다
import {draw, svg, tall, withRows} from './figs.mjs';
import {keep} from './keep.mjs';
import {lineCount, width} from './measure.mjs';
import {modelSource, pending} from './parse.mjs';
import {decisionSign, decisionText, noTags, ownTitle, padOf, ROMAN, sheet, shortDate, signs, tableNote, TIGHT, valuesOf, wordy} from './spec.mjs';

const esc = (s) => String(s ?? '').replace(/&(?!(?:[a-z]+|#\d+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// 굵게(**)와, 편집기가 남긴 글자 모양(색·크기·밑줄·링크)만 되살린다
const LOOK = /^(?:color|background-color|font-size|font-weight|font-style|text-decoration(?:-line)?)$/;
const look = (v) => v.split(';').map((x) => x.split(':')).filter(([k, x]) => x && LOOK.test(k.trim()) && !/url|expression|[<>\\]/i.test(x)).map(([k, x]) => `${k.trim()}:${x.trim()}`).join(';');
export const rich = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/&lt;(\/?(?:span|u|i|em|strong|b|s|sub|sup)|br)(?: style="([^"<>]*)")?\s*\/?&gt;/g, (m, t, v) => `<${t}${v && look(v) ? ` style="${look(v)}"` : ''}>`)
  .replace(/&lt;a href="(#[^"<>]*|https?:[^"<>]*|mailto:[^"<>]*)"[^<>]*?&gt;(.*?)&lt;\/a&gt;/g, '<a href="$1">$2</a>');
const plain = (s) => noTags(s).replace(/\*\*/g, '');
// 꾸미지 않는 글(제목, 이름, 단위). 어절 가운데에서 줄이 바뀌지 않게 한다
const RULE = 2; // 표 위아래의 굵은 선이 차지하는 높이
const say = (s, room) => keep(esc(s), room);

// 열 폭(%): 숫자·짧은 칸은 고르게, 긴 글 칸에는 자리를 더 준다
function columns(rows, px, total) {
  const n = rows[0].length;
  const nat = rows[0].map((h, i) => Math.max(...rows.map((r, k) => width(plain(r[i]), px, k && i ? 400 : 700))) + 20);
  const words = rows[0].map((h, i) => Math.max(...rows.map((r, k) => Math.max(...plain(r[i]).split(/\s+/).map((x) => width(x, px, k && i ? 400 : 700))))) + 14);
  const rest = nat.slice(1);
  let w;
  const sum = nat.reduce((a, x) => a + x, 0);
  if (n > 1 && rest.every((x) => x <= (total * 0.73) / (n - 1))) {
    const first = Math.min(Math.max(total * (n > 5 ? 0.24 : 0.28), Math.min(nat[0], total * 0.42)), total - Math.max(...words.slice(1)) * (n - 1));
    w = [first, ...rest.map(() => (total - first) / (n - 1))];
  } else if (sum <= total) {
    // 모든 칸이 한 줄에 들면 남는 자리를 고르게 나눈다
    w = nat.map((x) => x + (total - sum) / n);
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

const SLACK = 0.004; // 줄 폭을 셀 때 남겨 두는 여유
export function layout(doc) {
  const src = modelSource(doc);
  const full = doc.form === 'full';
  const badges = [];
  const warnings = [];

  const text = (id, s, k) => `<span data-dk-text="" data-p="${id}" data-k="${k}">${keep(rich(s))}</span>`;
  // 한 항목의 배지는 한 묶음이다. 줄에 자리가 없으면 묶음째 다음 줄의 글 시작 자리로 내려간다
  const badge = (o, row = false) => (o.badges || []).map((kind, i, all) => {
    const n = badges.push({n: 0, kind, cues: ['근거', '붙임'].includes(kind) ? [] : o.cues, ...(kind === '근거' ? {why: o.why} : {}), ...(kind === '붙임' ? {att: o.att || doc.atts[0]?.id} : {})});
    const one = `<button type="button" class="r-bd" data-dk-lock="" contenteditable="false" data-badge="${n - 1}" aria-expanded="false"><i>@@B${n - 1}@@</i>${esc(kind)}</button>`;
    return `${i ? '' : `${row ? '' : '<span class="r-bsp"> </span>'}<span class="r-bds" data-dk-lock="" contenteditable="false">`}${one}${i < all.length - 1 ? '' : '</span>'}`;
  }).join('');

  // ── 덩어리: html과 종이에서의 높이 ──
  const maker = (m, snug, tight) => {
    const paper = m === 'ppr';
    const S = {...valuesOf(paper, full, snug, tight), ...sheet(doc.form)};
    // 글자 폭은 화면과 한글 파일이 같게 맞춰 두었다. 그 폭을 믿고 촘촘히 센다. 넉넉히 세면 풀버전은 쪽 아래가 비고 한글과 어긋난다.
    // 1쪽 보고서는 한 쪽에 드는 글을 넘친다고 알리게 된다(1.9.0까지 여유 3%: 보고서 63벌 가운데 서면 20벌을 잘못 셈)
    const lines = (t, px, w, o) => lineCount(t, px, w, {slack: SLACK, ...o});
    // 배지 묶음의 폭(.r-bds). 풀버전은 배지도 여백 안에 둔다. 한 쪽 보고서는 줄이 늘지 않게 오른쪽 여백으로 64px까지 내보낸다
    const bundle = (o) => (o.badges || []).reduce((a, kind, i) => a + (i ? 7 : 0) + 39 + width(kind, 13.5, 700), 0);
    const tail = (o) => (paper || !full || !o.badges?.length ? [] : [7.5, bundle(o)]);
    const tableOf = (x, rows, from, ids, thin = 0) => {
      const cols = columns(x.rows, S.tb, S.w);
      const long = x.rows[0].map((h, i) => wordy(x.rows.slice(1).map((r) => plain(r[i]))));
      const name = x.title ? ` aria-label="${esc(plain(x.title)).replace(/"/g, '&quot;')}${from ? ' (이어짐)' : ''}"` : '';
      const cell = (c, r, j, tag) => `<${tag}${ids ? ` id="${x.id}-${r}-${j}"` : ''} data-dk-text="" data-c="${x.id}-${r}-${j}"${tag === 'th' ? ` scope="${r ? 'row' : 'col'}"` : ''}${r && long[j] ? ' class="r-l"' : ''}>${keep(rich(c), ((S.w * cols[j]) / 100 - 12) / S.tb)}</${tag}>`;
      const high = (r, head) => Math.max(...r.map((c, j) => lines(plain(c), S.tb, (S.w * cols[j]) / 100 - 12, {weight: head || (!j && !paper) ? 700 : 400}))) * S.tb * S.lt + (S.cell - thin) * 2 + 1;
      return {
        html: `<table class="r-tb" data-t="${x.id}"${name}${thin ? ` style="--cell:${S.cell - thin}px"` : ''}><colgroup>${cols.map((c) => `<col style="width:${c.toFixed(2)}%">`).join('')}</colgroup><thead><tr>${x.rows[0].map((c, j) => (from ? cell(c, 0, j, 'th').replace(/ id="[^"]*"/, '') : cell(c, 0, j, 'th'))).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr>${r.map((c, j) => cell(c, from + i + 1, j, j ? 'td' : 'th')).join('')}</tr>`).join('')}</tbody></table>`,
        head: high(x.rows[0], true) + 1,
        rows: x.rows.slice(1).map((r) => high(r)),
      };
    };
    let tn = 0;
    let fn = 0;
    return {
      S,
      table(x) {
        const title = `<span data-dk-text="" data-p="${x.id}.title" data-k="*">${say(x.title || '')}</span>`;
        const u = tableNote(x);
        const cap = paper
          ? `<p class="r-cp"><b>표 ${++tn}.${x.title ? ` ${title}` : ''}</b>${u ? ` (${say(u)})` : ''}</p>`
          : `<div class="r-un">${x.title && x.inAtt !== false ? `<b>${title}</b>` : ''}${badge(x, true)}<span>${u ? `(${say(u)})` : ''}</span></div>`;
        const named = x.title && (paper || x.inAtt !== false);
        const capN = full || paper ? lines([paper ? `표 ${tn}.` : '', named ? `**${plain(x.title)}**` : '', u && `(${plain(u)})`].filter(Boolean).join(' '), S.un, S.w, {tail: paper || !x.badges.length ? [] : [bundle(x) + 14]}) : 1;
        const capH = (paper ? capN * S.un * 1.6 + S.gt : Math.max(24, capN * S.un * 1.5) + S.gt + 4) + (full ? RULE : 0);
        const [probe, ...thins] = [0, 0.5, 1, 1.5].map((thin) => tableOf(x, x.rows.slice(1), 0, !paper, thin));
        const whole = capH + probe.head + probe.rows.reduce((a, b) => a + b, 0) + S.gb;
        const all = {html: cap + probe.html, h: whole, top: S.gt, end: S.gb};
        // 몇 px이 모자라 표가 통째로 넘어가면 앞쪽이 크게 빈다. 그만큼은 칸 여백을 줄여(1.5px까지) 담는다
        const thinner = (px) => {
          const t = thins.find((x) => probe.head - x.head + probe.rows.reduce((a, b, i) => a + b - x.rows[i], 0) >= px);
          return t && {...all, html: cap + t.html, h: capH + t.head + t.rows.reduce((a, b) => a + b, 0) + S.gb};
        };
        // 긴 표는 머리를 되풀이하며 나눈다. 한글처럼 쪽 끝까지 채운다. from번째 줄부터 space(px)에 드는 만큼 자른 조각과, 다음 조각이 시작할 줄을 준다
        const fill = (from, space, k) => {
          const {head, rows} = k ? thins[k - 1] : probe;
          let h = (from ? (full ? RULE : 0) : capH) + head;
          let to = from;
          while (to < rows.length && (to === from || h + rows[to] <= space + (full ? 0 : 2))) h += rows[to++];
          return {h, to};
        };
        const cut = (from, space, k = 0) => {
          const {h, to} = fill(from, space, k);
          const more = to < probe.rows.length;
          // '이어짐'은 위 여백에 적는다. 한글 파일에는 없는 줄이라 자리를 차지하면 뒤의 줄이 밀린다
          const html = (from ? '<div class="r-un r-more"><span>(앞 쪽에서 이어짐)</span></div>' : cap) + tableOf(x, x.rows.slice(1 + from, 1 + to), from, !paper, k / 2).html;
          return {html: more ? html.replace('class="r-tb"', 'class="r-tb r-cut"') : html, h: h + (more ? 0 : S.gb), to: more ? to : 0};
        };
        // 마지막 한두 줄만 다음 쪽에 떨어지면 칸 여백을 조금 줄여(1.5px까지) 쪽 수를 줄인다
        const fit = (space, room) => {
          const pages = (k) => {
            for (let n = 1, from = 0, left = space; ; n++, left = room) {
              const {to} = fill(from, left, k);
              if (to >= probe.rows.length) return {n, last: to - from};
              from = to;
            }
          };
          const now = pages(0);
          return now.n > 1 && now.last < 3 ? [1, 2, 3].find((k) => pages(k).n < now.n) || 0 : 0;
        };
        // 표 이름과 머리에 세 줄은 붙어야 표가 여기서 시작한 것으로 읽힌다
        const least = capH + probe.head + probe.rows.slice(0, 3).reduce((a, b) => a + b, 0);
        return [{...all, thinner, cut, least, fit, n: probe.rows.length}];
      },
      fig(x) {
        const k = Math.round(tall(x.spec, withRows(x.spec, src).rows) * 100) / 100;
        const name = `<span data-dk-text="" data-p="${x.id}.title" data-k="*">${say(x.title || '')}</span>`;
        // 표와 그림의 제목은 서면형에서도 위에 둔다(행정안전부 행정문서 작성 가이드라인)
        const cap = paper ? `<figcaption class="r-cp"><b>그림 ${++fn}. ${name}</b></figcaption>` : `<figcaption class="r-un"><b>${name}</b>${badge(x, true)}<span></span></figcaption>`;
        const at = (z) => {
          const H = Math.round(((S.fig * z) / S.w) * 732);
          return {html: `<figure class="r-fig"${paper ? '' : ` id="${x.id}"`} data-f="${x.id}">${cap}<div class="r-pic" data-dk-lock=""${z === 1 ? '' : ` style="--k:${z}"`}>${svg(draw(x.spec, still(src, x, H)), H, x.title)}</div></figure>`, h: S.fig * z + S.un * 1.6 + S.gt + S.gb + (!full ? 6 : paper ? 0 : 4.6), top: S.gt, end: S.gb};
        };
        return [{...at(k), low: (r) => at(Math.round(k * r * 100) / 100)}];
      },
      title() {
        const t = `<span data-dk-text="" data-dk-title="" data-p="title" data-k="*">${say(doc.title, 16)}</span>`;
        const n = lines(doc.title, S.tt, S.w - 8, {weight: 700});
        const by = `${say(doc.meta['부서'])}, ${say(paper ? doc.meta['날짜'] : shortDate(doc.meta['날짜']))}`;
        return paper
          ? [{html: `<h1 class="r-h1">${t}</h1>`, h: n * S.tt * 1.4 + 18}, {html: `<p class="r-wby">${by}</p>`, h: S.by * 1.5 + S.gb}]
          : [{html: `<div class="r-tt" id="title" data-a="title" role="heading" aria-level="1">${t}</div><div class="r-by">&lt;${by}&gt;</div>`, h: n * S.tt * 1.4 + 28 + S.by * 1.5 + 2 * S.gb}];
      },
      sum() {
        const n = lines(paper ? doc.sum.w : doc.sum.s, S.sum, S.w - (paper ? 0 : 30));
        return [paper ? {html: `<p class="r-g" data-a="sum">${text('sum', doc.sum.w, 'w')}</p>`, h: n * S.sum * S.lh + 4} : {html: `<div class="r-sum" id="sum" data-a="sum">${text('sum', doc.sum.s, 's')}</div>`, h: n * S.sum * 1.5 + 19}];
      },
      // 풀버전의 첫 쪽. 제목, 날짜, 기관과 부서만 둔다
      cover() {
        const t = `<span data-dk-text="" data-dk-title="" data-p="title" data-k="*">${say(doc.title, 16)}</span>`;
        const [sub, org, dept] = ['부제', '기관', '부서'].map((k) => say(doc.meta[k] || ''));
        return `<div class="r-cvm">${sub ? `<p class="r-cvs" data-dk-lock="">${sub}</p>` : ''}<h1 class="r-cvt"${paper ? '' : ' id="title" data-a="title"'}>${t}</h1></div>
<p class="r-cvd" data-dk-lock="">${say(doc.meta['날짜'])}</p>
<div class="r-cvo" data-dk-lock="">${org ? `<p>${org}</p>` : ''}<p${org ? ' class="r-cvp"' : ''}>${dept}</p></div>`;
      },
      band: (c, i) => [{html: paper ? `<h2 class="r-ch" id="w-${c.id}">${ROMAN[i] || i + 1}. <span data-dk-text="" data-p="${c.id}" data-k="*">${say(c.title)}</span></h2>` : `<h2 class="r-band" id="${c.id}" data-a="${c.id}"><i>${ROMAN[i] || i + 1}</i><span data-dk-text="" data-p="${c.id}" data-k="*">${say(c.title)}</span>${badge(c)}</h2>`, h: paper ? lines(c.title, S.band, S.w - 40, {weight: 700}) * S.band * 1.4 + S.ct + (full ? 11 : 12) : S.band * 1.5 + (full ? 38 : 28), top: paper ? S.ct : full ? 30 : 0, end: paper || full ? 6 : 0, head: 1, keep: 1, chapter: c.title, id: c.id}],
      // 서면형은 장 제목 바로 아래 절의 위 간격을 줄인다(.r-ch+.r-h2)
      sec: (s, i, top, gs = paper && full && !i ? S.gs * 0.6 : S.gs) => (s.title ? [{html: `<h3 class="r-h2"${top ? ' aria-level="2"' : ''}${paper ? ` id="w-${s.id}"` : ` id="${s.id}" data-a="${s.id}"`}>${paper ? `${i + 1}. ` : ''}<span data-dk-text="" data-p="${s.id}" data-k="*">${say(s.title)}</span>${paper ? '' : badge(s)}</h3>`, h: lines(s.title, S.h2, S.w - 30, {weight: 700}) * S.h2 * 1.45 + gs + 2, top: gs, end: 2, head: 1, keep: 1, id: s.id}] : []),
      item(x, sign, depth) {
        const lv = x.lv;
        const pad = padOf(paper, lv, depth, sign);
        if (paper) {
          const px = lv === 0 ? S.nt : S.o;
          return {html: `<p class="r-k${lv === 0 ? ' r-nt' : ''}" style="padding-left:${pad}px"${x.id ? ` data-a="${x.id}"` : ''}>${sign || lv === 0 ? `<i style="left:${pad - (lv === 0 ? 20 : 26)}px" data-dk-lock="" contenteditable="false">${lv === 0 ? '※' : sign}</i>` : ''}${text(x.id, x.w, 'w')}</p>`, h: lines(x.w, px, S.w - pad) * px * S.lh + S.go, top: S.go};
        }
        const px = lv === 0 ? S.nt : lv === 2 ? S.d : S.o;
        return {html: `<p class="r-o r-lv${lv}" id="${x.id}" data-a="${x.id}">${text(x.id, x.s, 's')}${badge(x)}</p>`, h: lines(x.s, px, S.w - pad, {tail: tail(x)}) * px * S.lh + S.go, top: S.go};
      },
      items(items, depth) {
        const out = [];
        const sign = signs(items, depth);
        items.forEach((x, i) => {
          if (x.t === 'table') return out.push(...this.table(x));
          if (x.t === 'fig') return out.push(...this.fig(x));
          // 딸린 항목(-)이 다음 쪽에 떨어지면 ○ 줄만 쪽 끝에 남는다. 첫 딸린 항목과는 떼지 않는다
          out.push({...this.item(x, sign[i], x.lv === 2 ? depth + 1 : depth), ...(x.lv === 1 && items[i + 1]?.lv === 2 ? {keep: 1} : {})});
        });
        return out;
      },
      decision() {
        const d = doc.decision;
        const t = decisionText(d);
        return [{html: `<div class="r-dec" data-r="dec" data-dk-lock=""${t ? '' : ' hidden=""'}><b>결정</b><span>${say(t)}</span><em>${say(decisionSign(d))}</em></div>`, h: t ? lines(t, S.o, S.w - 220) * S.o * 1.5 + 26 : 0}];
      },
      attLines() {
        const one = doc.atts.length === 1;
        const html = doc.atts.map((a, i) => (paper
          ? `<p class="r-g r-end"><i class="r-in">${i ? '' : '붙임  '}</i>${one ? '' : `${i + 1}. `}${say(a.title)} 1부.${i === doc.atts.length - 1 ? '  끝.' : ''}</p>`
          : `<p class="r-app">${i ? '<i class="r-in"></i>' : '<b>붙임</b> '}${one ? '' : `${i + 1}. `}${say(a.title)} 1부.</p>`)).join('') || (paper ? '<p class="r-g r-end">끝.</p>' : '');
        return [{html, h: Math.max(doc.atts.length, paper ? 1 : 0) * S.ap * (paper ? S.lh : 1.5) + (paper ? 14 : doc.atts.length ? S.gs : 0)}];
      },
      attHead(a, i) {
        const no = doc.atts.length > 1 ? ` ${i + 1}` : '';
        return paper
          ? {html: `<h2 class="r-ch r-ph" id="w-${a.id}">붙임${no}  <span data-dk-text="" data-p="${a.id}" data-k="*">${say(a.title)}</span></h2>`, h: S.band * 1.4 + S.ct + (full ? 11 : 12), top: S.ct, end: 6, head: 1, keep: 1}
          : {html: `<div class="r-ah" id="${a.id}" data-a="${a.id}"><b>붙임${no}</b><span data-dk-text="" data-p="${a.id}" data-k="*">${say(a.title)}</span></div>`, h: 20 * 1.45 + (full ? 30.2 : 31), end: 14, keep: 1};
      },
      toc() {
        const W = paper ? 'w-' : '';
        const row = (cls, no, id, name) => `<p class="${cls}" data-dk-lock=""><a href="#${W}${id}">${no}<span data-p="${id}" data-k="*">${say(name)}</span></a><i></i><em>@@S${id}@@</em></p>`;
        const secs = doc.chapters.reduce((a, c) => a + c.sections.filter((s) => s.title).length, 0);
        // 화면형은 본문의 절이 □라 번호가 없으니 대제목만 적는다. 서면형은 본문과 같은 번호로 절까지 적되, 한 쪽을 넘으면 장만 적는다
        const deep = paper && doc.chapters.length * 46 + (secs + doc.atts.length) * 33 + 150 < S.room;
        const many = doc.atts.length > 1;
        return `<nav class="r-toc" aria-label="목차"><p class="r-tch" data-dk-lock="">목 차</p>
${doc.chapters.map((c, i) => [row('r-t1', `${ROMAN[i] || i + 1}. `, c.id, c.title), ...(deep ? c.sections.filter((x) => x.title).map((x, k) => row('r-t2', `${k + 1}. `, x.id, x.title)) : [])].join('\n')).join('\n')}
${doc.atts.map((a, i) => row('r-t1 r-t3', `붙임${many ? ` ${i + 1}` : ''}. `, a.id, a.title)).join('\n')}</nav>`;
      },
    };
  };

  // 덩어리를 종이 한 장 높이에 맞춰 나눈다. 제목은 다음 덩어리와 떼지 않는다. 풀버전의 장은 새 쪽에서 시작한다.
  // top은 위 간격, end는 아래 간격이다(둘 다 h에 들어 있다). 브라우저와 한글처럼 맞닿은 간격은 큰 쪽만 남기고,
  // 쪽 맨 위의 위 간격과 맨 아래의 아래 간격은 세지 않는다. 다 세면 화면이 한글보다 한 줄 먼저 쪽을 넘긴다
  const flow = (blocks, room, {open = false} = {}) => {
    const out = [];
    let page = null;
    const fresh = () => out.push((page = {html: [], h: 0, end: 0, chapter: '', ids: []}));
    fresh();
    // 이어 놓았을 때의 높이
    const stack = (list, from) => list.reduce((a, b) => {
      const lost = a.any ? Math.min(a.end, b.top || 0) : b.head ? b.top : 0;
      return {h: a.h + b.h - lost, end: b.end || 0, any: true};
    }, from);
    const here = () => ({h: page.h, end: page.end, any: page.html.length > 0});
    for (let i = 0; i < blocks.length; i++) {
      const group = [blocks[i]];
      while (group[group.length - 1].keep && blocks[i + 1]) group.push(blocks[++i]);
      const all = stack(group, here());
      const chap = group.find((b) => b.chapter);
      // 장은 새 쪽에서 시작한다. 다만 앞에 있는 것과 합쳐 쪽의 70% 안에 들면 이어 둔다. 한 쪽에 한 장씩이면 빈 쪽이 많아진다.
      // 쪽의 30%가 안 되는 짧은 장은 남은 자리에 통째로 들면 이어 둔다. 새 쪽을 열면 두세 줄만 있는 쪽이 생긴다
      const next = chap && page.h + chap.whole > room * (chap.whole < room * 0.3 ? 1 : 0.7);
      const over = all.h - all.end - room;
      const slim = !open && !next && over > 0 && page.html.length && group.at(-1).thinner?.(over);
      // 한 쪽에 드는 표는 나누지 않고 새 쪽으로 보낸다. 새 쪽에 제목과 함께 놓아도 넘치는 표와,
      // 통째로 보내면 앞쪽이 절반 넘게 비는 표만 나눈다. 뒤에 한두 줄만 남으면 나누지 않는다
      const table = !open && !slim && over > 0 && group.at(-1).cut ? group.at(-1) : null;
      const alone = stack(group, {h: 0, end: 0, any: false});
      const before = stack(table ? group.slice(0, -1) : group, here());
      const half = () => {
        if (next || !page.html.length || room - page.h + page.end <= room / 2 || before.h + table.least > room) return false;
        const {to} = table.cut(0, room - before.h + Math.min(before.end, table.top));
        return to > 0 && table.n - to >= 3;
      };
      const parted = table && half();
      const big = table && (alone.h - alone.end > room || parted) ? group.pop() : null;
      const long = big?.cut;
      // 한 쪽을 넘는 표는 어차피 나뉘니 남은 자리부터 채운다. 제목 때문에 넘치는 표는 앞이 절반 넘게 찼으면 새 쪽에서 시작한다
      const late = big && !parted && (big.h > room ? before.h + big.least > room : before.h > room / 2);
      if (slim) group.push({...group.pop(), ...slim});
      else if (page.html.length && !open && ((big ? late : over > 0) || next)) fresh();
      if (chap) {
        page.chapter ||= chap.chapter;
        page.last = chap.chapter;
      }
      group.forEach((b) => b.id && page.ids.push(b.id));
      Object.assign(page, (({h, end}) => ({h, end}))(stack(group, here())));
      page.html.push(...group.map((b) => b.html));
      if (big && page.html.length) page.h -= Math.min(page.end, big.top);
      const thin = big ? big.fit(room - page.h, room) : 0;
      for (let from = 0, part; long && (part = long(from, room - page.h, thin)); from = part.to) {
        page.html.push(part.html);
        page.h += part.h;
        page.end = part.to ? 0 : big.end;
        if (!part.to) break;
        fresh();
      }
    }
    return out;
  };

  // 1쪽 보고서를 한 줄로 이어 놓은 높이
  const heightOf = (K) => {
    const secs = doc.chapters.flatMap((c) => c.sections);
    return flow([...K.title(), ...K.sum(), ...secs.flatMap((s, i) => [...K.sec(s, i, true), ...K.items(s.items, s.title ? 1 : 0)]), ...K.decision(), ...K.attLines()], K.S.room, {open: true})[0].h;
  };

  const build = (m, snug) => {
    const K = maker(m, snug);
    const paper = m === 'ppr';
    const lead = full ? [] : [...K.title(), ...K.sum()]; // 풀버전은 표지가 제목을 맡고, 본문은 첫 장부터 시작한다
    const main = [];
    doc.chapters.forEach((c, ci) => {
      const from = main.length;
      if (c.title) main.push(...K.band(c, ci));
      let k = 0;
      c.sections.forEach((s) => {
        const head = K.sec(s, k, !c.title); // 장 제목이 없는 1쪽 보고서에서는 절이 보고서 제목 바로 아래다
        if (head.length) k++;
        const part = [...head, ...K.items(s.items, s.title ? 1 : 0)];
        // 짧은 절은 쪽 사이에서 가르지 않는다. 항목 하나만 다음 쪽에 떨어지지 않게
        if (part.reduce((a, x) => a + x.h, 0) < K.S.room * 0.25) part.slice(0, -1).forEach((x) => (x.keep = 1));
        main.push(...part);
      });
      if (!c.title) return;
      // 그림이 조금 모자라 다음 쪽에 홀로 남는 장은 그림 높이를 줄여 쪽 수를 줄인다(15%까지)
      const own = main.slice(from);
      const count = (list) => flow(list, K.S.room).length;
      const n = count(own);
      const slim = n > 1 && own.some((x) => x.low) && [0.96, 0.92, 0.88, 0.85].map((r) => own.map((x) => (x.low ? {...x, ...x.low(r)} : x))).find((list) => count(list) < n);
      if (slim) main.splice(from, own.length, ...slim);
      main[from].whole = main.slice(from).reduce((a, x) => a + x.h, 0);
    });
    const tail = [...K.decision(), ...K.attLines()];
    const {room} = K.S;
    const body = flow([...lead, ...main, ...tail], room, {open: !full});
    const atts = doc.atts.map((a, i) => {
      a.items.forEach((x) => (x.inAtt = ownTitle(a, x)));
      const pages = flow([K.attHead(a, i), ...K.items(a.items, 0)], room);
      pages[0].ids.push(a.id);
      pages.forEach((p) => (p.att = a));
      return pages;
    });
    const all = [...body, ...atts.flat()];
    const no = {};
    // 앞 쪽의 장이 이어지는 쪽은 그 장 이름을 물려받는다
    let chap = '';
    body.forEach((p, i) => {
      p.name = i || full ? p.chapter || (chap ? `${chap} (이어짐)` : '') : '';
      chap = p.last || chap;
    });
    all.forEach((p, i) => p.ids.forEach((id) => (no[id] ??= i + 1)));
    if (!full) {
      const over = Math.round(body[0].h - room);
      if (over > 0 && !snug) return build(m, true); // 줄 사이를 규격 안에서 좁혀 한 번 더 담아 본다
      // 결정을 기록한 보고서는 브라우저가 줄 간격을 더 줄여 담는다. 줄여도 넘칠 때만 알린다
      const left = over > 0 && decisionText(doc.decision) ? Math.ceil(Math.min(over, ...TIGHT.map(([k, more]) => heightOf(maker(m, snug, k)) - room - more))) : over;
      if (left > 0) warnings.push({view: paper ? 'paper' : 'screen', over: left});
    }
    const page = (cls, html, title, first) => ({
      html: `<div class="r-doc ${paper ? 'r-ppr' : 'r-scr'}${full ? ' r-full' : ''}${snug ? ' r-snug' : ''}${cls}">${html}</div>`,
      kind: paper ? 'a4' : 'report',
      view: paper ? 'paper' : 'screen',
      title: `${title}${paper ? ' (서면)' : ''}`,
      notes: '', key: '', first,
    });
    // 표지와 목차에는 쪽 번호를 찍지 않고, 본문 첫 쪽을 1쪽으로 센다
    const front = full ? [page(' r-cover', K.cover(), doc.title, true), page(' r-tocp', K.toc().replace(/@@S(\S+?)@@/g, (x, id) => no[id] ?? ''), '목차', false)] : [];
    return [...front, ...all.map((p, i) => page(p.att ? ' r-attp' : '', `${p.html.join('\n')}${full ? `<div class="r-no" data-dk-lock="">- ${i + 1} -</div>` : ''}`, p.att ? `붙임: ${p.att.title}` : p.name || doc.title, !full && i === 0))];
  };
  const screen = build('scr');
  // 배지 번호는 쪽마다 1부터
  const pageBadges = screen.map(() => 0);
  const shown = []; // 좁혀서 다시 짜면 배지도 두 번 만들어진다. 화면에 실제로 놓인 것만 남긴다
  screen.forEach((p, i) => {
    p.html = p.html.replace(/data-badge="(\d+)"([^>]*><i>)@@B\1@@/g, (x, k, mid) => `data-badge="${shown.push({...badges[k], n: ++pageBadges[i]}) - 1}"${mid}${pageBadges[i]}`);
    if (pageBadges[i] > 5) warnings.push({page: i + 1, badges: pageBadges[i]});
  });
  const paper = build('ppr');
  if (warnings.length) screen.warnings = warnings;
  return {pages: [...screen, ...paper], badges: shown, warnings};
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
