// 시험용: 글꼴 다듬기를 끈 윈도의 크롬을 흉내 낸다. 맥과 보통 윈도에서는 그 상태를 켤 수 없어서, 글자 폭을 정수로 반올림한 글꼴을 크기마다 만들어 입힌다.
// 규칙은 윈도 PC에서 쟀다(글자 20개, 크기 34가지, 두 굵기): 폭(px) = round(글자 폭(em) × round(글자 크기(px)))
import {codepointsOf, subsetTtf, ttfOf} from '../../src/cli/font.mjs';
import {fitWidths} from '../../src/report/fit.mjs';

const at = (b, tag) => {
  for (let i = 0; i < b.readUInt16BE(4); i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === tag) return b.readUInt32BE(20 + i * 16);
};
const cut = new Map();
function face(text, weight, z) {
  const key = `${weight}/${text}`;
  if (!cut.has(key)) cut.set(key, fitWidths(subsetTtf(ttfOf(weight), [...codepointsOf(text)])));
  const b = Buffer.from(cut.get(key));
  const em = b.readUInt16BE(at(b, 'head') + 18);
  for (let i = 0; i < b.readUInt16BE(at(b, 'hhea') + 34); i++) {
    const o = at(b, 'hmtx') + i * 4;
    b.writeUInt16BE(Math.round((Math.round((b.readUInt16BE(o) / em) * Math.round(z)) / z) * em), o);
  }
  return b.toString('base64');
}
// 보고서를 열기 전에: 키트가 폭을 재 보는 글도 반올림된 폭으로 보이게 한다
export const preset = (b) => b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `{const was=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){const r=was.call(this);if(this.textContent!=='가'.repeat(64))return r;return new DOMRect(r.x,r.y,64*Math.round(.92*Math.round(parseFloat(this.style.fontSize))),r.height)}}`,
}).then((r) => () => b.send('Page.removeScriptToEvaluateOnNewDocument', {identifier: r.identifier}));
// 연 보고서에 입힌다. 쪽은 화면 배율만큼 커진 크기에서, 인쇄와 인쇄 치수를 재는 사본은 제 크기에서 반올림한다
export async function wear(b) {
  const got = await b.ev(`(()=>{const s=new Set();document.querySelectorAll('.dk-page .r-doc *').forEach(e=>{if(e.closest('svg'))return;const z=parseFloat(getComputedStyle(e).fontSize);const n=Math.round(z*1e4)/1e4;e.dataset.fs=n;s.add(n)});return{sizes:[...s],k:parseFloat(getComputedStyle(document.querySelector('.dk-page')).zoom)||1,text:document.querySelector('#dk-document').textContent}})()`);
  const text = [...new Set(got.text)].sort().join('');
  for (const [where, k] of [['.dk-page', got.k], ['.r-asprint', 1]]) {
    for (const z of got.sizes) {
      const name = `R${where.slice(1, 3)}${String(z).replace('.', '_')}`;
      for (const w of [400, 700]) await b.ev(`(async()=>{const f=new FontFace('${name}','url(data:font/ttf;base64,${face(text, w, z * k)})',{weight:'${w}'});await f.load();document.fonts.add(f)})()`);
      const rule = `[data-fs="${z}"]{font-family:${name},DocKitFull!important}`;
      await b.ev(`document.head.insertAdjacentHTML('beforeend',${JSON.stringify(`<style data-fs>${k === 1 && where === '.r-asprint' ? `.r-asprint ${rule}@media print{.dk-page ${rule}}` : `@media screen{${where} ${rule}}`}</style>`)})`);
    }
  }
  await b.ev(`document.fonts.ready.then(()=>new Promise(r=>setTimeout(r,200)))`);
  return got.k;
}
