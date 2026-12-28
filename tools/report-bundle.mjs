// 의사결정 보고서 부품을 묶는다: 뷰어(한 덩어리 스크립트), 스타일, 한글 파일 만드는 부품(gzip)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import pako from 'pako';
import {reportCss} from '../src/report/spec.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'src/report');
const js = (contents) => () => ({contents, loader: 'js'});
// 한글 파일을 만드는 데 쓰지 않는 노드 부품과 읽기용 라이브러리는 빈 껍데기로 바꾼다
const stub = {
  name: 'stub',
  setup(b) {
    b.onResolve({filter: /^(node:)?(crypto|fs|fs\/promises|path|url|zlib|os|child_process|module|stream|stream\/promises|util|buffer|worker_threads|http|https|net|tls|events|process|assert|readline|tty|perf_hooks|async_hooks)$/}, (a) => ({path: a.path, namespace: 's'}));
    b.onResolve({filter: /^(@modelcontextprotocol|@hyzyla|puppeteer-core|sharp|pdfjs-dist|onnxruntime|@huggingface|canvas|@napi-rs|commander|zod|tesseract|exceljs|docx)/}, (a) => ({path: a.path, namespace: 's'}));
    b.onLoad({filter: /^(node:)?module$/, namespace: 's'}, js('module.exports={createRequire:()=>()=>({})}'));
    b.onLoad({filter: /^(node:)?url$/, namespace: 's'}, js('module.exports={fileURLToPath:()=>"/x",pathToFileURL:()=>""}'));
    b.onLoad({filter: /^(node:)?path$/, namespace: 's'}, js('const j=(...a)=>a.join("/");module.exports={join:j,resolve:j,dirname:()=>"/",basename:a=>a,extname:()=>"",sep:"/"}'));
    b.onLoad({filter: /.*/, namespace: 's'}, js('const f=()=>{throw new Error("node only")};module.exports=new Proxy(f,{get:(t,k)=>k==="__esModule"?false:k==="then"?undefined:t});'));
  },
};
// 노드의 Buffer와 process 자리를 채운다. 뷰어가 이 이름들을 감싼 함수 안에서 돌리므로(viewer.js) 바깥의 같은 이름과 섞이지 않는다
const shim = '{class B extends Uint8Array{static from(d,e){if(typeof d===\'string\'){d=e===\'base64\'?Uint8Array.from(atob(d),c=>c.charCodeAt(0)):new TextEncoder().encode(d)}else if(d instanceof ArrayBuffer)d=new Uint8Array(d);const b=new B(d.length);b.set(d);return b}static alloc(n){return new B(n)}static allocUnsafe(n){return new B(n)}static isBuffer(x){return x instanceof B}static concat(l){let n=0;for(const x of l)n+=x.length;const b=new B(n);n=0;for(const x of l){b.set(x,n);n+=x.length}return b}toString(e){if(e===\'base64\'){let s=\'\';for(const c of this)s+=String.fromCharCode(c);return btoa(s)}return new TextDecoder().decode(this)}}Buffer=B}process={env:{},platform:"",argv:[],cwd:()=>"/",versions:{}};';
// 만든 보고서마다 이 부품이 들어가므로 고지도 부품 안에 함께 넣는다. 전문은 assets/HWPX-LICENSE.txt
const mit = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
const owners = 'kordoc (c) 2026 chrisryugj; JSZip (c) 2009-2016 Stuart Knightley, David Duponchel, Franz Buchinger, Antonio Afonso; pako (c) 2014-2017 Vitaly Puzrin and Andrei Tuputcyn; lie (c) 2014-2018 Calvin Metcalf, Jordan Harband; @xmldom/xmldom (c) 2019-present Christopher J. Brody and other contributors, (c) 2012-2017 jindw; markdown-it (c) 2014 Vitaly Puzrin, Alex Kocharin; linkify-it, mdurl, uc.micro (c) Vitaly Puzrin; punycode.js (c) Mathias Bynens; claw-hwp (c) 2026 DoHyun468; hwp-auto-docfit (c) 2026 haijun93; korean-report-hwpx (c) 2026 Upstage; rhwp (c) edwardkim';
const credit = `/*! HWPX writer. ${owners}. MIT License: ${mit} Parts of kordoc are derived from works under the Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0): see the kordoc NOTICE at https://github.com/chrisryugj/kordoc */\n`;
const one = async (o) => (await build({bundle: true, minify: true, platform: 'browser', target: 'chrome111', legalComments: 'none', logLevel: 'error', write: false, charset: 'utf8', ...o})).outputFiles[0].text;
// 스크립트 안에 닫는 태그 글자가 있으면 HTML이 거기서 끊긴다
const closed = (s) => s.replace(/<\/(script|style)/gi, '<\\/$1').replace(/<!--/g, '<\\!--').trim();

// 노드에 든 압축기는 운영체제와 칩마다 결과가 달라 판의 지문이 어긋난다. 어디서 만들어도 같은 pako로 누른다
export async function reportParts() {
  const viewer = closed(await one({entryPoints: [path.join(dir, 'viewer.js')], format: 'iife'}));
  const hwpx = await one({stdin: {contents: "import {make} from './hwpx.mjs'; globalThis.DocKitHwpx = {make};", resolveDir: dir}, format: 'iife', plugins: [stub], define: {'process.env.NODE_ENV': '"production"', 'import.meta.url': '"file:///x"'}, banner: {js: credit + shim}});
  const css = reportCss(fs.readFileSync(path.join(dir, 'report.css'), 'utf-8'));
  if (/<\/style|@(scr|ppr|full|snug|pad-|printlike)/.test(css)) throw new Error('보고서 스타일에 채우지 않은 자리가 있습니다');
  return {REPORT_JS: viewer, REPORT_CSS: css, REPORT_HWPX: Buffer.from(pako.gzip(Buffer.from(hwpx), {level: 9})).toString('base64')};
}
