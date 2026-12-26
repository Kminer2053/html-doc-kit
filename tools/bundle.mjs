// src를 묶어 스킬의 단일 실행 파일을 만든다. 키트 코드의 해시를 버전별로 기록한다(버전을 올리면 옛 해시가 남는다)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {guardRelease} from './release-guard.mjs';
import {reportParts} from './report-bundle.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf-8');
const version = JSON.parse(read('package.json')).version;
const b64 = (f) => fs.readFileSync(path.join(root, f)).toString('base64');
const KIT_JS = read('src/kit/kit.js');
const KIT_CSS = read('src/kit/kit.css');
const BASE_CSS = read('src/kit/base.css');
// 1.8.0: 문서에는 쓴 글자만 잘라 담는다(src/cli/font.mjs). 원본 글꼴(설치용 TTF, brotli)과 자르기 엔진(HarfBuzz hb-subset wasm)을 실행 파일에 싣는다
const FONT_TTF = {400: b64('src/kit/fonts/DocKitSansKR-Regular.ttf.br'), 700: b64('src/kit/fonts/DocKitSansKR-Bold.ttf.br')};
const HB_WASM = zlib.brotliCompressSync(fs.readFileSync(path.join(root, 'node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm')), {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 11}}).toString('base64');
// 가벼운 형태(마크다운 auto 문서): 글꼴을 싣지 않고 PC의 한글 글꼴을 쓴다. 부품 자리는 남겨 check가 해시로 판정한다
const FONT_LITE_CSS = '/* html-doc-kit: 글꼴을 싣지 않은 가벼운 형태. PC의 한글 글꼴로 보입니다 */';
if (KIT_JS.includes('</script') || /<\/style/.test(KIT_CSS + BASE_CSS)) throw new Error('키트 코드에 닫는 태그 글자가 있으면 안 됩니다');
// 1.9.0: 의사결정 보고서에만 덧붙이는 부품
const REPORT = await reportParts();
// 키트 코드는 글자로 실어 esbuild가 문법을 보지 않는다. 틀린 채로 실리면 문서가 통째로 멈추므로 여기서 읽어 본다
for (const [name, code] of [['src/kit/kit.js', KIT_JS], ['src/report/viewer.js 묶음', REPORT.REPORT_JS]]) {
  try {
    new vm.Script(code, {filename: name});
  } catch (e) {
    console.error(`빌드 중단: ${name}의 문법이 틀렸습니다(${e.message})\n${e.stack.split('\n').slice(0, 4).join('\n')}`);
    process.exit(1);
  }
}
const sha = (s) => crypto.createHash('sha256').update(s.replace(/\r\n?/g, '\n')).digest('hex').slice(0, 32);
const vf = path.join(root, 'src/kit/versions.json');
const versions = fs.existsSync(vf) ? JSON.parse(fs.readFileSync(vf, 'utf-8')) : {};
const now = {code: sha(KIT_JS), style: sha(KIT_CSS), base: sha(BASE_CSS), font: 'subset', fontLite: sha(FONT_LITE_CSS), reportCode: sha(REPORT.REPORT_JS), reportStyle: sha(REPORT.REPORT_CSS), reportHwpx: sha(REPORT.REPORT_HWPX)};
// 배포 전(태그 없음)에는 같은 버전의 해시를 새로 덮어쓴다. 태그 뒤로는 버전을 올려야 한다
try {
  guardRelease(root, version, now);
} catch (e) {
  console.error(`빌드 중단: ${e.message}`);
  process.exit(1);
}
versions[version] = now;
fs.writeFileSync(vf, JSON.stringify(versions, null, 1) + '\n');
fs.writeFileSync(
  path.join(root, 'src/cli/assets.gen.mjs'),
  `export const VERSION=${JSON.stringify(version)};\nexport const KIT_JS=${JSON.stringify(KIT_JS)};\nexport const KIT_CSS=${JSON.stringify(KIT_CSS)};\nexport const BASE_CSS=${JSON.stringify(BASE_CSS)};\nexport const FONT_TTF=${JSON.stringify(FONT_TTF)};\nexport const HB_WASM=${JSON.stringify(HB_WASM)};\nexport const FONT_LITE_CSS=${JSON.stringify(FONT_LITE_CSS)};\nexport const HASHES=${JSON.stringify(versions)};\n${Object.entries(REPORT).map(([k, v]) => `export const ${k}=${JSON.stringify(v)};\n`).join('')}`,
);
await build({
  entryPoints: [path.join(root, 'src/cli/main.mjs')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: path.join(root, 'skill/html-doc-kit/scripts/doc-kit.mjs'),
  banner: {js: '#!/usr/bin/env node\n// html-doc-kit 실행 파일(자동 생성). 고치지 말고 src를 고친 뒤 npm run build'},
  legalComments: 'none',
});
fs.copyFileSync(path.join(root, 'src/kit/fonts/OFL.txt'), path.join(root, 'skill/html-doc-kit/assets/OFL.txt'));
// 글자 자르기에 묶어 넣는 wasm은 harfbuzzjs(MIT)와 HarfBuzz 본체("Old MIT")를 담으므로 두 고지를 함께 둔다
fs.writeFileSync(path.join(root, 'skill/html-doc-kit/assets/HARFBUZZ-LICENSE.txt'), [
  'The font subsetter in scripts/doc-kit.mjs is harfbuzzjs (hb-subset WebAssembly), which contains HarfBuzz.',
  '', '== harfbuzzjs ==', '', fs.readFileSync(path.join(root, 'node_modules/harfbuzzjs/LICENSE'), 'utf8').trim(),
  '', '== HarfBuzz ==', '', fs.readFileSync(path.join(root, 'tools/harfbuzz-COPYING.txt'), 'utf8').trim(), '',
].join('\n'));
// 의사결정 보고서의 한글 파일 저장에 묶어 넣는 라이브러리(kordoc·JSZip과 그 안의 것들)의 고지
const mod = (p) => fs.readFileSync(path.join(root, 'node_modules', p), 'utf8').trim();
fs.writeFileSync(path.join(root, 'skill/html-doc-kit/assets/HWPX-LICENSE.txt'), [
  'The HWPX writer in scripts/doc-kit.mjs (and in every decision report made with it) contains kordoc, JSZip and the libraries below.',
  ...[['kordoc', 'kordoc/LICENSE'], ['kordoc NOTICE', 'kordoc/NOTICE'], ...fs.readdirSync(path.join(root, 'node_modules/kordoc/THIRD_PARTY')).filter((f) => /\.LICENSE$/.test(f) && f !== 'hml-equation-parser.LICENSE').map((f) => [f.replace('.LICENSE', ''), `kordoc/THIRD_PARTY/${f}`]),
    ['JSZip (used under the MIT license)', 'jszip/LICENSE.markdown'], ['pako', 'pako/LICENSE'], ['lie', 'lie/license.md'], ['@xmldom/xmldom', '@xmldom/xmldom/LICENSE'], ['markdown-it', 'markdown-it/LICENSE'], ['linkify-it', 'linkify-it/LICENSE'], ['mdurl', 'mdurl/LICENSE'], ['uc.micro', 'uc.micro/LICENSE.txt'], ['punycode.js', 'punycode.js/LICENSE-MIT.txt']]
    .flatMap(([name, p]) => ['', `== ${name} ==`, '', mod(p)]), '',
].join('\n'));
console.log('built', version, (fs.statSync(path.join(root, 'skill/html-doc-kit/scripts/doc-kit.mjs')).size / 1e6).toFixed(1) + 'MB');
