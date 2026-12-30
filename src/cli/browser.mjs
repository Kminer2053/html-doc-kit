// C6 브라우저 시험. Chrome을 임시 프로필로 띄워 DevTools로 조작한다. 띄울 수 없으면 "미실행"으로 보고한다
// 일부러 건너뛴 것이 아니라 띄우지 못해 화면을 보지 못했는지
const CHOSEN = ['제외 표식', '--no-browser', '더 새 버전', '이미 최신', 'C1~C5 실패'];
export const unseen = (c6) => c6?.status === 'skip' && !!c6.reason && !CHOSEN.includes(c6.reason);
export const UNSEEN = '확인하지 못한 것: 쪽 아래로 넘쳐 잘린 글이 있는지, 빈 화면이 없는지. 샌드박스 때문이면 샌드박스 밖에서 실행할 허락을 받아 check를 다시 실행하세요. 그럴 수 없으면 사용자에게 이 사실을 알리고, 파일을 브라우저로 열어 쪽마다 아래가 잘리지 않았는지 봐 달라고 하세요.';
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspect} from './check.mjs';
import {m4aOf} from './m4a.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 다른 일과 경주시키는 타이머. 끄지 않으면 판정이 끝나도 프로세스가 시간만큼 살아 있다
function deadline(ms, value) {
  let t;
  const done = new Promise((r) => {
    t = setTimeout(() => r(value), ms);
  });
  return {done, cancel: () => clearTimeout(t)};
}
export function findChrome() {
  const list = [
    process.env.DOC_KIT_CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return list.find((p) => p && fs.existsSync(p)) || null;
}

// 띄워 둔 Chrome과 임시 프로필. 오류로 끝나거나 도중에 멈춰도 남기지 않는다.
// 강제로 끝나면(SIGKILL, Windows의 종료, 에이전트의 시간 초과) 여기까지 오지 못한다. 그때 Chrome은 launchChrome의 관이 끝내고, 프로필과 임시 파일은 sweepProfiles가 치운다
const live = new Map();
export function chromeArgs(chrome, profile, more = []) {
  // Edge는 호환성 설정(__COMPAT_LAYER)이 든 환경에서 뜨면 바로 끝나고 자기를 다시 띄운다. 그러면 관이 끊겨 브라우저 시험을 하지 못하므로 다시 띄우지 않게 한다
  const edge = /(^|[\\/])(msedge(\.exe)?|microsoft edge)$/i.test(chrome) ? ['--edge-skip-compat-layer-relaunch'] : [];
  // Windows의 Edge는 새 프로필에도 PC에 로그인한 계정을 이어, 동기화 창을 띄우고 확장을 받아 온다. 검사하던 문서가 가려지고 확장이 문서에 끼어들 수 있어 둘 다 끈다
  return ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--disable-sync', '--disable-extensions', '--disable-gpu', '--hide-scrollbars', ...edge, ...more, '--remote-debugging-port=0', '--remote-debugging-pipe', 'about:blank'];
}
// 화면 없는 Chrome을 띄운다. 쓰지 않는 관(3, 4번)을 함께 이어 둔다. 이쪽이 어떻게 끝나든 관이 끊기면 Chrome이 스스로 끝난다
export function launchChrome(chrome, profile, more = []) {
  const proc = spawn(chrome, chromeArgs(chrome, profile, more), {stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe']});
  proc.unref(); // Chrome이 끝나지 않아도 명령은 끝난다
  for (const s of (proc.stdio || []).slice(3)) {
    s?.on('error', () => {});
    s?.unref?.();
  }
  return proc;
}
export function killChrome(proc) {
  // Windows에서는 kill이 본 프로세스만 끝낸다. 자식까지 함께 끝낸다
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {stdio: 'ignore', windowsHide: true});
  else proc.kill('SIGKILL');
}
// 도중에 멈춰도 지울 임시 파일과 폴더. 시험용 사본에는 문서 내용이 그대로 들어 있어 남기면 안 된다
const temps = new Set();
export function guardTemp(p) {
  guardExit();
  temps.add(p);
  return () => {
    temps.delete(p);
    fs.rmSync(p, {recursive: true, force: true});
  };
}
function guardExit() {
  if (!guardExit.on) {
    guardExit.on = true;
    process.on('exit', () => {
      for (const p of temps) {
        try {
          fs.rmSync(p, {recursive: true, force: true});
        } catch {}
      }
      const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      for (const [p, dir] of live) {
        try {
          if (p.pid && p.exitCode === null && p.signalCode === null) killChrome(p);
        } catch {}
        // 딸린 프로세스가 끝나기 전에 폴더를 다시 만들기도 한다. 없어진 채로 있는지 보고 끝낸다
        for (let i = 0, gone = 0; i < 20 && gone < 2; i++) {
          try {
            fs.rmSync(dir, {recursive: true, force: true});
          } catch {}
          nap(100);
          gone = fs.existsSync(dir) ? 0 : gone + 1;
        }
      }
    });
    for (const [sig, n] of [['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]]) process.once(sig, () => process.exit(128 + n));
  }
}
// 돌려준 함수는 스스로 잘 닫은 뒤에 부른다
export function guardChrome(proc, profile) {
  guardExit();
  live.set(proc, profile);
  return () => live.delete(proc);
}

// 하위 폴더까지 파일이 하나도 없는지
const hollow = (dir) => fs.readdirSync(dir, {withFileTypes: true}).every((e) => e.isDirectory() && hollow(path.join(dir, e.name)));
// 강제로 끝나 남은 것을 치운다. 한 시간 넘게 지났고, Chrome 프로필 모양인 doc-kit-* 폴더이거나 키트만 쓰는 이름일 때만 지운다
export function sweepProfiles({dir = os.tmpdir(), now = Date.now()} = {}) {
  let list = [];
  try {
    list = fs.readdirSync(dir, {withFileTypes: true});
  } catch {
    return;
  }
  for (const d of list) {
    // 시험용 사본(문서 내용이 그대로 들어 있다)과, 업데이트·음성을 다루던 폴더
    const ours = d.isDirectory() ? /^(dk-update|doc-kit-voice)-[A-Za-z0-9]{6}$/.test(d.name) : d.isFile() && /^doc-kit-(try|roundtrip)-\d+-\d{13}\.html$/.test(d.name);
    if (!ours && !(d.isDirectory() && d.name.startsWith('doc-kit-'))) continue;
    const f = path.join(dir, d.name);
    try {
      if (now - fs.statSync(f).mtimeMs < 3600000) continue;
      if (ours) {
        fs.rmSync(f, {recursive: true, force: true});
        continue;
      }
      const chromeMade = fs.existsSync(path.join(f, 'Local State')) || fs.existsSync(path.join(f, 'DevToolsActivePort')) || fs.statSync(path.join(f, 'Default'), {throwIfNoEntry: false})?.isDirectory();
      // Windows에서는 안쪽 파일만 지워지고 폴더가 남기도 한다. mkdtemp 이름 꼴이고 파일이 하나도 없는 폴더도 치운다
      if (chromeMade || (/^doc-kit-(cdp-)?[A-Za-z0-9]{6}$/.test(d.name) && hollow(f))) fs.rmSync(f, {recursive: true, force: true});
    } catch {}
  }
}

async function openChrome(chrome) {
  sweepProfiles();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-kit-'));
  // 배율 100%이고 글꼴 다듬기를 끈 Windows의 크롬은 글자 폭을 픽셀로 반올림해 줄이 일찍 바뀐다. 인쇄에는 없는 일이므로 두 배 화면으로 재어, 멀쩡한 쪽을 넘쳤다고 하지 않는다
  const proc = launchChrome(chrome, profile, ['--window-size=1440,900', '--force-device-scale-factor=2']);
  const release = guardChrome(proc, profile);
  let failed = null;
  proc.on('error', (e) => {
    failed = e;
  });
  let sock = null;
  const wait = async (ms) => {
    const exited = new Promise((r) => proc.once('exit', r));
    if (proc.exitCode !== null || proc.signalCode !== null) return true;
    const limit = deadline(ms, 'late');
    const r = await Promise.race([exited, limit.done]);
    limit.cancel();
    return r !== 'late';
  };
  // 먼저 Chrome에게 스스로 닫으라고 한다. 자식 프로세스까지 끝나야 Windows에서 프로필 파일이 풀린다
  const close = async () => {
    if (proc.exitCode === null && proc.signalCode === null && !failed) {
      let asked = false;
      if (sock && sock.readyState === 1) {
        try {
          sock.send(JSON.stringify({id: 0x7fffffff, method: 'Browser.close'}));
          asked = true;
        } catch {}
      }
      if (!asked || !(await wait(3000))) {
        if (process.platform === 'win32') killChrome(proc);
        else proc.kill();
        if (!(await wait(4000))) proc.kill('SIGKILL');
      }
    }
    // 지우지 못하면 잠깐 뒤 다시 해 본다. 그래도 남으면 다음 실행의 정리에 맡긴다
    for (let i = 0; i < 3; i++) {
      try {
        fs.rmSync(profile, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
        release();
        return;
      } catch {
        await sleep(500);
      }
    }
  };
  try {
    let port = null;
    for (let i = 0; i < 150 && !port; i++) {
      if (failed) throw failed;
      try {
        port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf-8').split('\n')[0];
      } catch {
        await sleep(100);
      }
    }
    if (!port) throw new Error('DevTools 포트 없음');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r, j) => {
      ws.onopen = r;
      ws.onerror = () => j(new Error('DevTools 연결 실패'));
    });
    sock = ws;
    let seq = 0;
    const pending = new Map();
    const errors = [];
    const events = [];
    let closed = false;
    ws.onclose = () => {
      closed = true;
      for (const {reject} of pending.values()) reject(new Error('브라우저 연결이 끊겼습니다'));
      pending.clear();
    };
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        if (closed) return reject(new Error('브라우저 연결이 끊겼습니다'));
        const id = ++seq;
        pending.set(id, {resolve, reject});
        ws.send(JSON.stringify({id, method, params}));
      });
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) {
        const {resolve, reject} = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
      else if (msg.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', {accept: true}).catch(() => {});
      else if (msg.method) events.push(msg.method);
    };
    await send('Page.enable');
    await send('Runtime.enable');
    // 움직임 줄이기를 켠 PC에서는 설명 화면이 처음부터 끝 모습으로 나와, 늦게 나타나는 화면을 놓친다. PC 설정과 상관없이 같은 조건으로 본다
    await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'no-preference'}]}).catch(() => {});
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    // 긴 글은 나눠 받는다. Node 24.15의 WebSocket은 한 번에 4MB가 넘는 답을 받으면 연결을 끊는다(그림이 든 문서의 저장본은 쉽게 넘는다)
    const evText = async (expression) => {
      await ev(`(async()=>{window.__dkText=String(await (${expression}))})()`);
      const got = [];
      for (let at = 0, end = 1; at < end; ) {
        const [part, next, all] = await ev(`(()=>{const t=window.__dkText;let e=Math.min(t.length,${at + 500000});const c=t.charCodeAt(e-1);if(e<t.length&&c>=0xD800&&c<0xDC00)e--;return [t.slice(${at},e),e,t.length]})()`);
        got.push(part);
        at = next;
        end = all;
      }
      await ev('delete window.__dkText;1');
      return got.join('');
    };
    const nav = async (file) => {
      const n = events.length;
      await send('Page.navigate', {url: pathToFileURL(path.resolve(file)).href});
      for (let i = 0; i < 300 && !closed && !events.slice(n).includes('Page.loadEventFired'); i++) await sleep(50);
      for (let i = 0; i < 300 && !closed; i++) {
        if (await ev(`document.documentElement.dataset.dkReady==='1'`).catch(() => false)) return true;
        await sleep(50);
      }
      return false;
    };
    return {send, ev, evText, nav, errors, close: async () => {
      closed = true;
      await close();
      ws.close();
    }};
  } catch (e) {
    await close();
    throw e;
  }
}

// 쪽마다 글자·그림이 실제로 보이는지 본다.
// 아래로 넘친 글자는 W1 경고이고, auto 쪽의 오른쪽 넘침도 경고다. 왼쪽·위로 사라진 글자와 고정 쪽의 가로 이탈만 안 보이는 것으로 친다.
// 색과 가림은 확실할 때만 안 보이는 것으로 친다(틀리게 판정하면 멀쩡한 문서의 스타일을 버리게 된다)
const VISIBLE = `(()=>{
  const out=[];const warnings=[];
  // 보고서는 화면용과 서면용 쪽이 함께 있어 보기마다 1쪽부터 센다
  const label=(i)=>{const v=pages[i].dataset.dkView;if(!v)return (i+1)+'쪽';return (v==='paper'?'서면 ':'화면 ')+pages.slice(0,i+1).filter(p=>p.dataset.dkView===v).length+'쪽'};
  const pages=[...document.querySelectorAll('#dk-document > .dk-page')];
  const view=document.querySelector('#dk-viewport');
  const rgba=(s)=>{const m=/^rgba?\\(([^)]+)\\)/.exec(s);if(!m)return null;const v=m[1].split(/[\\s,\\/]+/).filter(Boolean).map(parseFloat);return {r:v[0],g:v[1],b:v[2],a:v.length>3?v[3]:1}};
  const opacity=(e,stop)=>{let op=1;for(let x=e;x&&x!==stop;x=x.parentElement)op*=parseFloat(getComputedStyle(x).opacity);return op};
  // 글자 아래에 실제로 칠해진 단색. 그림·그라데이션·장식 요소가 있으면 알 수 없으므로 null
  const paper=(e,stack)=>{
    const at=stack.indexOf(e);if(at<0)return null;
    for(const x of stack.slice(at)){
      if(/^(IMG|CANVAS|VIDEO|svg|PICTURE|OBJECT)$/.test(x.tagName))return null;
      const c=getComputedStyle(x);if(c.backgroundImage!=='none')return null;
      for(const w of ['::before','::after'])if(getComputedStyle(x,w).content!=='none')return null;
      const k=rgba(c.backgroundColor);if(!k)return null;
      if(k.a>=0.99)return k;if(k.a>0.02)return null;
    }
    return null;
  };
  const sameColor=(a,b)=>Math.abs(a.r-b.r)+Math.abs(a.g-b.g)+Math.abs(a.b-b.b)<12;
  // 문서가 스스로 숨긴 글(hidden 속성, 닫힌 dialog·details, aria-hidden, noscript, template). 문서 CSS 없이도 안 보이므로 보이는 비율의 분모에 넣지 않는다
  const selfHidden=(e)=>{
    if(e.closest('[hidden],dialog:not([open]),[aria-hidden="true"],noscript,template'))return true;
    const d=e.closest('details:not([open])');if(!d)return false;
    const s=e.closest('summary');return !(s&&s.parentElement===d);
  };
  // 글자를 칠하는 다른 방법: 외곽선·그림자, 배경을 글자 모양으로 자르기(그라데이션 글자)
  const decorated=(c)=>c.textShadow!=='none'||parseFloat(c.webkitTextStrokeWidth||0)>0;
  const clipped=(e)=>{
    for(let x=e;x;x=x.parentElement){
      const s=getComputedStyle(x);
      if((s.backgroundClip==='text'||s.webkitBackgroundClip==='text')&&(s.backgroundImage!=='none'||(rgba(s.backgroundColor)||{a:0}).a>=0.05))return true;
      if(x.classList&&x.classList.contains('dk-page'))break;
    }
    return false;
  };
  // 1.9.1: 직접 그린 그림(SVG)의 글자가 그림 밖으로 잘리거나 서로 겹쳤는지. 보고서의 도식은 키트가 그리므로 보지 않는다.
  // 줄(글 조각)마다 칸을 재고, 글자 둘레의 빈 곳은 빼고 견준다. 돌린 글자는 칸이 실제보다 커서 겹침을 보지 않는다
  const figures=(p,name)=>{
    const say=(t)=>'"'+(t.length>24?t.slice(0,24)+'…':t)+'"';
    p.querySelectorAll('svg').forEach((g)=>{
      if(g.parentElement.closest('svg')||g.closest('.r-pic,.r-film,[data-dk-lock],[aria-hidden="true"]')||!g.querySelector('text'))return;
      const s=g.getBoundingClientRect();if(s.width<40||s.height<20)return;
      const open=getComputedStyle(g).overflowX==='visible';
      const bits=[];
      g.querySelectorAll('text').forEach((e)=>{
        if(e.closest('defs,symbol,clipPath,mask,pattern,marker'))return;
        const c=getComputedStyle(e);if(c.visibility!=='visible'||c.display==='none'||opacity(e,p)<0.4)return;
        const m=e.getScreenCTM();const flat=!!m&&Math.abs(m.b)<0.02*Math.abs(m.a)&&Math.abs(m.c)<0.02*Math.abs(m.d)&&!/vertical/.test(c.writingMode);
        const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
        for(let n=w.nextNode();n;n=w.nextNode()){
          const t=n.nodeValue.replace(/\\s+/g,' ').trim();if(!t)continue;
          const r=document.createRange();r.selectNodeContents(n);
          for(const b of r.getClientRects())if(b.width>1&&b.height>1)bits.push({e,t,flat,l:b.left,r:b.right,t0:b.top+b.height*0.22,b0:b.bottom-b.height*0.22,z:Math.min(b.height,b.width)*0.7});
        }
      });
      const cut=open?[]:bits.filter((x)=>x.l<s.left-x.z*0.2||x.r>s.right+x.z*0.2||x.t0<s.top-1||x.b0>s.bottom+1);
      if(cut.length)warnings.push(name+' 그림의 글자가 그림 밖으로 잘립니다: '+[...new Set(cut.map((x)=>say(x.t)))].slice(0,3).join(', '));
      const hit=[];
      bits.forEach((a,k)=>bits.slice(k+1).forEach((b)=>{
        if(!a.flat||!b.flat||a.e===b.e||a.t===b.t)return;
        const z=Math.min(a.z,b.z);
        if(Math.min(a.r,b.r)-Math.max(a.l,b.l)>z*0.35&&Math.min(a.b0,b.b0)-Math.max(a.t0,b.t0)>z*0.2)hit.push(say(a.t)+'와 '+say(b.t));
      }));
      if(hit.length)warnings.push(name+' 그림의 글자끼리 겹칩니다: '+hit.slice(0,3).join(', '));
    });
  };
  pages.forEach((p,i)=>{
    dkKit.go(i);
    const fixed=p.hasAttribute('data-dk-fixed');
    const inner=p.querySelector('.dk-page-inner');
    const q=p.getBoundingClientRect();const vr=view.getBoundingClientRect();
    const w=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let all=0,seen=0,sampled=0,covered=0,probes=0,below=false;
    for(let n=w.nextNode();n;n=w.nextNode()){
      const t=n.nodeValue.trim();if(!t||n.parentElement.closest('style,script,svg,select,textarea,datalist'))continue;
      if(selfHidden(n.parentElement)){const r=document.createRange();r.selectNodeContents(n);if(!r.getClientRects().length)continue}
      all+=t.length;
      const e=n.parentElement;const c=getComputedStyle(e);
      if(c.visibility!=='visible')continue;
      // 실제로 칠하는 글자색은 -webkit-text-fill-color다(따로 정하지 않으면 color와 같다)
      const fill=rgba(c.webkitTextFillColor||'')||rgba(c.color);
      const deco=decorated(c);
      if(fill&&fill.a<0.05&&!deco&&!clipped(e))continue;
      const color=fill&&fill.a>=0.05&&!deco?fill:null;
      if(opacity(e,p)<0.05)continue;
      if(parseFloat(c.fontSize)<3)continue;
      const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();
      if(!b.width||!b.height||b.bottom<q.top||b.right<q.left||(fixed&&b.left>q.right))continue;
      if(b.top>q.bottom)below=true;
      const f=[...r.getClientRects()].find(x=>x.width&&x.height);
      const cx=f.left+f.width/2,cy=f.top+f.height/2;
      // 크기가 0인 칸에 갇힌 글자는 안 보인다. 크기가 있는 칸 밖으로 넘친 글자는 넘침이지 숨김이 아니다
      let squeezed=false,inside=true;
      for(let x=e;x&&x!==p;x=x.parentElement){
        const s=getComputedStyle(x);if(s.overflowX==='visible'&&s.overflowY==='visible')continue;
        const o=x.getBoundingClientRect();
        if(o.width<2||o.height<2){squeezed=true;break}
        if(x!==inner&&(cx<o.left||cx>o.right||cy<o.top||cy>o.bottom))inside=false;
      }
      if(squeezed)continue;
      // 화면 안의 글자는 실제로 눌러 보고(clip-path 등), 바탕색과 같은지도 본다
      if(inside&&probes<300&&cx>=Math.max(q.left,vr.left)&&cx<=Math.min(q.right,vr.right)&&cy>=Math.max(q.top,vr.top)&&cy<=Math.min(q.bottom,vr.bottom)){
        probes++;sampled+=t.length;
        const stack=document.elementsFromPoint(cx,cy);
        if(c.pointerEvents!=='none'&&!stack.includes(e)){covered+=t.length;continue}
        if(color){
          const k=paper(e,stack);if(k&&sameColor(color,k)){covered+=t.length;continue}
        }
      }
      seen+=t.length;
    }
    // 그림: 깨진 그림과 아이콘 묶음(symbol)은 치지 않는다
    const media=[...p.querySelectorAll('img,svg')].filter(m=>{
      if(m.tagName==='IMG')return m.complete&&m.naturalWidth;
      return !m.parentElement.closest('svg')&&[...m.children].some(k=>!/^(defs|symbol|title|desc|style)$/i.test(k.tagName));
    });
    const shown=media.filter(m=>{const r=m.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(m).visibility==='visible'&&opacity(m,p)>=0.05});
    const blank=media.length>0&&!shown.length&&!seen;
    if(media.length&&!shown.length&&seen)warnings.push(label(i)+' 그림이 보이지 않습니다');
    out.push({page:label(i),all,seen,sampled,covered,blank});
    if(fixed&&inner.scrollHeight>inner.clientHeight+2)warnings.push(label(i)+' 내용이 쪽 높이를 '+(inner.scrollHeight-inner.clientHeight)+'px 넘습니다');
    else if(below)warnings.push(label(i)+' 내용이 쪽 아래로 넘칩니다');
    if(!fixed&&inner.scrollWidth>inner.clientWidth+2)warnings.push(label(i)+' 내용이 쪽 폭을 '+(inner.scrollWidth-inner.clientWidth)+'px 넘습니다');
    if(!all&&!p.querySelector('img,svg,table'))warnings.push(label(i)+'이 비어 있습니다');
    figures(p,label(i));
    p.querySelectorAll('img').forEach(im=>{if(im.complete&&!im.naturalWidth&&!/^https?:/.test(im.src))warnings.push(label(i)+' 그림을 읽지 못했습니다')});
  });
  dkKit.go(0);
  return {out,warnings};
})()`;

// 보고서(1.9.0): 설명 조각마다 가운데와 끝 모습을 그려 보고, 인쇄하면 한 장을 넘는 쪽을 잰다
const REPORT = `(()=>{
  if(!window.dkReport)return null;
  const r=dkReport;const bad=[],late=[];
  r.model.cues.forEach((c)=>{
    try{
      r.open('badge',[c.id],-1,c.title);
      for(const k of [0.5,1]){r.seek(0,c.dur*k);if(!document.querySelector('.r-film svg *'))(k<1?late:bad).push(c.id)}
    }catch(e){bad.push(c.id+'('+e.message+')')}
  });
  r.close();dkKit.go(0);
  const label=(i)=>{const v=dkKit.pages[i].dataset.dkView;return (v==='paper'?'서면 ':'화면 ')+dkKit.pages.slice(0,i+1).filter(p=>p.dataset.dkView===v).length+'쪽'};
  return {bad:[...new Set(bad)],late:late.filter((x)=>!bad.includes(x)),over:r.overPrint().map((o)=>[label(o.i),label(o.i)+' 내용이 쪽 높이를 '+o.px+'px 넘습니다'])};
})()`;

// 저장·편집·이동·메모 단추가 실제로 보이고 눌리는가
const CONTROLS = `(window.dkReport?['dk-edit','dk-save','dk-next','r-v-paper',...(dkReport.model.cues.some((c)=>!c.skip)?['r-auto']:[]),'r-exp']:['dk-edit','dk-save','dk-next','dk-notes']).filter((id)=>{
  const e=document.querySelector('#'+id);if(!e)return true;
  const r=e.getBoundingClientRect();if(!r.width||!r.height||getComputedStyle(e).visibility!=='visible')return true;
  let op=1;for(let x=e;x;x=x.parentElement)op*=parseFloat(getComputedStyle(x).opacity);if(op<0.05)return true;
  const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  return !t||!(t===e||e.contains(t));
})`;

// 녹음한 음성을 보고서에 맞춘다. 브라우저에서 직접 넣을 때와 같은 코드를 쓴다
export async function decodeRecordings(file, list, name) {
  const chrome = findChrome();
  if (!chrome || typeof WebSocket === 'undefined') throw new Error('음성을 읽으려면 Chrome이 필요합니다. 브라우저로 보고서를 열어 목소리 > 직접 녹음한 음성 넣기를 쓰세요');
  const b = await openChrome(chrome);
  try {
    if (!(await b.nav(file)) || !(await b.ev('!!window.dkReport'))) throw new Error('보고서를 열지 못했습니다');
    const out = [];
    for (const x of list) {
      out.push(await b.ev(`(async()=>{const x=${JSON.stringify(x)};try{const c=dkReport.model.cues.find((c)=>c.id===x.id);const f=new File([Uint8Array.from(atob(x.b64),(c)=>c.charCodeAt(0))],x.name,{type:x.type});await dkReport.putAudio(c,f,${JSON.stringify(name)});return {id:x.id,voice:c.voice}}catch(e){return {id:x.id,error:e.message}}})()`));
      out[out.length - 1].b64 = x.b64;
    }
    return out;
  } finally {
    await b.close().catch(() => {});
  }
}

// 소리(-1~1 한 줄)를 브라우저의 AAC로 줄인다. 맥이 아닌 PC에는 소리를 줄이는 도구가 따로 없다.
// Windows의 AAC는 48kHz에 96kbps부터 받으므로, 작은 것부터 되는 설정을 고른다. [{b64, late}]를 준다. late는 줄이면서 앞에 붙은 무음(초)
const ENCODE = `async (b64, rate) => {
  const raw = new Int16Array(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer);
  let pick = null;
  for (const [sampleRate, bitrate] of [[rate, 48000], [48000, 48000], [48000, 64000], [48000, 96000], [48000, 128000]]) {
    const c = {codec: 'mp4a.40.2', sampleRate, numberOfChannels: 1, bitrate};
    if ((await AudioEncoder.isConfigSupported(c).catch(() => ({}))).supported) { pick = c; break; }
  }
  if (!pick) return null;
  const src = new AudioBuffer({length: raw.length, sampleRate: rate, numberOfChannels: 1});
  const plain = src.getChannelData(0);
  for (let i = 0; i < raw.length; i++) plain[i] = raw[i] / 32768;
  let pcm = plain;
  if (pick.sampleRate !== rate) {
    const oc = new OfflineAudioContext(1, Math.ceil(raw.length * pick.sampleRate / rate), pick.sampleRate);
    const n = oc.createBufferSource();
    n.buffer = src;
    n.connect(oc.destination);
    n.start();
    pcm = (await oc.startRendering()).getChannelData(0);
  }
  const frames = [];
  let config = null;
  let wrong = null;
  const enc = new AudioEncoder({
    output: (c, m) => {
      const d = new Uint8Array(c.byteLength);
      c.copyTo(d);
      frames.push(btoa(String.fromCharCode(...d)));
      const x = m?.decoderConfig?.description;
      if (x && !config) config = [...new Uint8Array(x.buffer ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x)];
    },
    error: (e) => (wrong = e),
  });
  enc.configure(pick);
  for (let at = 0; at < pcm.length; at += 4800) {
    const data = pcm.slice(at, at + 4800);
    const a = new AudioData({format: 'f32-planar', sampleRate: pick.sampleRate, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round(at / pick.sampleRate * 1e6), data});
    enc.encode(a);
    a.close();
  }
  await enc.flush();
  enc.close();
  if (wrong || !config || !frames.length) return null;
  return {frames, config, rate: pick.sampleRate, bitrate: pick.bitrate};
}`;
// 줄인 파일이 정말 열리는지 보고, 원래 소리보다 얼마나 늦게 시작하는지 잰다
const LATE = `async (m4a, b64, rate) => {
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const got = (await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes(m4a).buffer)).getChannelData(0);
  const raw = new Int16Array(bytes(b64).buffer);
  const n = Math.min(raw.length, rate * 3);
  let best = -1, at = 0;
  for (let lag = 0; lag < rate * 0.2; lag += 4) {
    let s = 0;
    for (let i = 0; i < n && i + lag < got.length; i += 3) s += raw[i] * got[i + lag];
    if (s > best) { best = s; at = lag; }
  }
  return {late: at / rate, long: got.length / rate, best};
}`;
export async function encodeSpeech(list, rate) {
  const chrome = findChrome();
  if (!chrome || typeof WebSocket === 'undefined') return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-kit-voice-'));
  const drop = guardTemp(dir);
  let b = null;
  try {
    const page = path.join(dir, 'a.html');
    fs.writeFileSync(page, '<!doctype html><html data-dk-ready="1"><meta charset="utf-8"><title>소리 줄이기</title>');
    b = await openChrome(chrome);
    if (!(await b.nav(page)) || !(await b.ev('isSecureContext && typeof AudioEncoder === "function"'))) return null;
    const out = [];
    for (const pcm of list) {
      const b64 = Buffer.from(Int16Array.from(pcm, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)).buffer).toString('base64');
      const r = await b.ev(`(${ENCODE})(${JSON.stringify(b64)},${rate})`).catch(() => null);
      if (!r) {
        out.push(null);
        continue;
      }
      const small = m4aOf(r.frames.map((f) => Buffer.from(f, 'base64')), r).toString('base64');
      const seen = await b.ev(`(${LATE})(${JSON.stringify(small)},${JSON.stringify(b64)},${rate})`).catch(() => null);
      // 길이가 많이 다르면 잘못 줄인 것이다
      out.push(seen && seen.best > 0 && Math.abs(seen.long - pcm.length / rate) < 0.4 ? {b64: small, late: Math.round(seen.late * 1000) / 1000} : null);
    }
    return out;
  } finally {
    await b?.close().catch(() => {});
    drop();
  }
}

export async function browserCheck(file, {timeout = 45000} = {}) {
  const chrome = findChrome();
  if (!chrome) return {status: 'skip', reason: 'Chrome을 찾지 못했습니다', warnings: []};
  if (typeof WebSocket === 'undefined') return {status: 'skip', reason: `Node ${process.version}에는 내장 WebSocket이 없습니다(22 이상 필요)`, warnings: []};
  let b;
  try {
    b = await openChrome(chrome);
  } catch (e) {
    return {status: 'skip', reason: `브라우저를 띄우지 못했습니다: ${e.message}`, warnings: []};
  }
  let drop = null;
  const fail = (reason, warnings = []) => ({status: 'fail', reason, warnings});
  // 준비 시간 초과는 문서 탓이 아닐 수 있다(늦는 인터넷 그림, 스크립트가 꺼진 환경). 키트 코드가 사라진 경우만 실패다
  const notReady = async (label, warnings = []) => {
    if (b.errors[0]) return fail(`${label}스크립트 오류: ${b.errors[0]}`, warnings);
    if (!(await b.ev(`!!document.querySelector('script#dk-kit-code')&&!!document.querySelector('#dk-document')`))) return fail(`${label}뷰어가 준비되지 않았습니다`, warnings);
    return {status: 'skip', reason: `${label}뷰어 준비 시간 초과`, warnings};
  };
  const body = async () => {
    if (!(await b.nav(file))) return notReady('');
    if (b.errors.length) return fail(`스크립트 오류: ${b.errors[0]}`);
    // 문서 내용이 document.body를 가리거나 틀을 무너뜨리면 조작 막대가 눌려도 뷰어는 망가진 것이다
    if (!(await b.ev(`(()=>{const w=document.querySelector('#dk-workspace');return document.body.tagName==='BODY'&&!!w&&getComputedStyle(w).position==='fixed'})()`))) return fail('뷰어 틀이 망가졌습니다');
    const broken = await b.ev(CONTROLS);
    if (broken.length) return fail(`조작 막대가 보이지 않거나 눌리지 않습니다: ${broken.join(', ')}`);
    const {out, warnings} = await b.ev(VISIBLE);
    const dark = out.filter((p) => (p.all >= 2 && p.seen / p.all < 0.5) || (p.sampled >= 2 && p.covered === p.sampled) || p.blank);
    if (dark.length) return fail(`본문이 보이지 않는 쪽이 있습니다: ${dark.map((p) => p.page).join(', ')}`, warnings);
    const rep = await b.ev(REPORT);
    if (rep) {
      if (rep.bad.length) return fail(`설명 화면을 그리지 못했습니다: ${rep.bad.join(', ')}`, warnings);
      if (rep.late.length) return fail(`설명을 반쯤 읽을 때까지 화면이 비어 있습니다: ${rep.late.join(', ')}. 대본에서 그 조각의 첫 [!…]을 첫 문장 앞으로 옮기세요`, warnings);
      if (b.errors.length) return fail(`스크립트 오류: ${b.errors[0]}`, warnings);
      // 같은 쪽을 두 번 알리지 않는다. 종이에 찍히는 모양으로 잰 값을 남긴다
      for (const [page, m] of rep.over) {
        const i = warnings.findIndex((w) => w.startsWith(`${page} 내용이 쪽 높이를 `));
        warnings.splice(i < 0 ? warnings.length : i, i < 0 ? 0 : 1, m);
      }
    }
    // 1.8까지의 파일에는 shown이 없다. 모든 쪽이 보이는 것으로 본다
    const shown = await b.ev(`dkKit.state().shown||Array.from({length:dkKit.state().pages},(v,i)=>i)`);
    if (shown.length > 1) {
      await b.ev(`document.querySelector('#dk-next').click();1`);
      if ((await b.ev(`dkKit.state().index`)) !== shown[1]) return fail('쪽 이동이 되지 않습니다', warnings);
      await b.ev(`dkKit.go(0);1`);
    }
    // 글자 칸이 없는 문서(그림만 있음)는 메모 칸으로 시험한다
    await b.ev(`dkKit.setEditing&&dkKit.setEditing(true);1`); // 1.9.0부터 편집을 끈 채 열린다
    await b.ev(`(()=>{const h=[...document.querySelectorAll('.dk-page.dk-active [data-dk-host]')].find(x=>x.getClientRects().length);if(h){h.focus();const r=document.createRange();r.selectNodeContents(h);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);return 1}document.querySelector('#dk-notes').click();document.querySelector('#dk-note-text').focus();return 2})()`);
    await b.send('Input.insertText', {text: '시'});
    await sleep(60);
    if (!(await b.ev(`dkKit.state().dirty`))) return fail('글자 입력이 되지 않습니다', warnings);
    const saved = await b.evText(`dkKit.cleanHtml()`);
    const leftovers = inspect(saved).errors;
    if (leftovers.length) return fail(`저장본이 온전하지 않습니다: ${leftovers[0]}`, warnings);
    const tmp = path.join(os.tmpdir(), `doc-kit-roundtrip-${process.pid}-${Date.now()}.html`);
    drop = guardTemp(tmp);
    fs.writeFileSync(tmp, saved);
    b.errors.length = 0;
    if (!(await b.nav(tmp))) return notReady('저장본 ', warnings);
    if (b.errors.length) return fail(`저장본 스크립트 오류: ${b.errors[0]}`, warnings);
    return {status: 'pass', warnings};
  };
  const limit = deadline(timeout, {status: 'skip', reason: '브라우저 시험 시간 초과', warnings: []});
  try {
    return await Promise.race([body(), limit.done]);
  } catch (e) {
    // 띄운 뒤의 오류는 통과로 넘기지 않는다. 다만 문서 스타일 탓은 아니므로 스타일을 버리지 않는다
    return {status: 'fail', reason: `브라우저 시험을 끝내지 못했습니다: ${e.message}`, warnings: [], blame: 'env'};
  } finally {
    limit.cancel();
    drop?.();
    await b.close().catch(() => {});
  }
}
