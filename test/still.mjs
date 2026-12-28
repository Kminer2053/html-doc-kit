// 스크립트가 꺼진 화면(카카오톡·메일·파일 앱의 미리보기)에서 폰 폭에 맞게 보이고, 저장·꺼내기·점검에서 그대로 남는지
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open} from './lib/cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '../skill/html-doc-kit/scripts/doc-kit.mjs');
const out = path.join(here, 'out', 'still');
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const at = (n) => path.join(out, n);
let failed = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || extra === '' ? '' : `  → ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`}`);
};
const cli = (...a) => spawnSync('node', [CLI, ...a], {encoding: 'utf-8', env: {...process.env, DOC_KIT_NO_UPDATE: '1'}});

fs.copyFileSync(path.join(here, 'fixtures/report/one.md'), at('one.md'));
fs.writeFileSync(at('deck.md'), '---\ntype: slide\n---\n# 첫 장\n\n- 가\n\n---\n\n# 둘째 장\n\n- 나\n');
fs.writeFileSync(at('note.md'), '# 안내\n\n본문입니다.\n');
const b = await open(390, 844);
await b.send('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 2, mobile: true});
await b.send('Emulation.setTouchEmulationEnabled', {enabled: true});
for (const [n, w] of [['one', 794], ['deck', 1920], ['note', 794]]) {
  cli('build', at(`${n}.md`), '-o', at(`${n}.html`), '--no-browser');
  await b.send('Emulation.setScriptExecutionDisabled', {value: true});
  await b.send('Page.navigate', {url: `file://${encodeURI(at(`${n}.html`).split(path.sep).join('/')).replace(/^(?!\/)/, '/')}`});
  await new Promise((r) => setTimeout(r, 900));
  const r = await b.ev(`(()=>{const d=document,v=visualViewport,p=[...d.querySelectorAll('.dk-page')].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect()),n=getComputedStyle(d.querySelector('#dk-workspace'),':before');return {폭:Math.round(v.width),넘침:d.documentElement.scrollWidth-Math.round(v.width),쪽:p.length,모두:d.querySelectorAll('.dk-page').length,다:p.every(r=>r.left>=-1&&r.right<=v.width+1),안내:n.content,글자:parseFloat(n.fontSize)*390/${w},배지:[...d.querySelectorAll('.r-bd')].some(e=>e.getClientRects().length),서면:[...d.querySelectorAll('[data-dk-view=paper]')].some(e=>e.getClientRects().length),뷰어:d.querySelector('.dk-ui')?1:0}})()`);
  check(`${n}: 스크립트가 꺼져도 쪽이 폰 폭에 다 들어온다`, Math.abs(r['폭'] - w) <= 2 && r['넘침'] <= 2 && r['다'] && r['쪽'] > 0 && !r['뷰어'], r);
  check(`${n}: 읽기만 된다고 읽을 수 있는 크기로 알린다`, r['안내'].includes('브라우저로 여세요') && r['글자'] >= 12, r);
  check(`${n}: 눌러도 소용없는 배지와 되풀이되는 서면형은 보이지 않는다`, !r['배지'] && !r['서면'] && (n === 'one' ? r['쪽'] < r['모두'] : r['쪽'] === r['모두']), r);
  await b.send('Emulation.setScriptExecutionDisabled', {value: false});
  await b.nav(at(`${n}.html`));
  const live = await b.ev(`({폭:innerWidth,안내:getComputedStyle(document.querySelector('#dk-workspace'),':before').content,저장:dkKit.cleanHtml()})`);
  check(`${n}: 스크립트가 켜지면 원래 뷰어 그대로다`, live['폭'] === 390 && live['안내'] === 'none', [live['폭'], live['안내']]);
  fs.writeFileSync(at(`${n}-saved.html`), live['저장']);
  const c = cli('check', at(`${n}-saved.html`), '--no-browser');
  check(`${n}: 저장한 파일에도 남고 점검을 통과한다`, c.status === 0 && live['저장'].includes('<noscript><meta name="viewport"'), c.stdout + c.stderr);
}
await b.close();

// 스크립트가 꺼진 화면에서 문서를 바꿔치기하거나 다른 곳으로 보내는 noscript는 키트 것으로 치지 않는다
const good = fs.readFileSync(at('note.html'), 'utf-8');
fs.writeFileSync(at('bad.html'), good.replace('<noscript>', '<noscript><meta http-equiv="refresh" content="0;url=https://example.com">'));
const bad = cli('check', at('bad.html'), '--no-browser');
check('바뀐 noscript를 잡는다', bad.status === 1 && bad.stdout.includes('키트 밖 noscript'), bad.stdout);
cli('ensure', at('bad.html'), '--no-browser');
check('ensure가 원래대로 되돌린다', cli('check', at('bad.html'), '--no-browser').status === 0 && !fs.readFileSync(at('bad.html'), 'utf-8').includes('example.com'));
console.log(failed ? `\n실패 ${failed}개` : '\n모두 통과');
process.exit(failed ? 1 : 0);
