// 시험용: Chrome 헤드리스를 띄워 CDP로 조작한다
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {findChrome, guardChrome, killChrome, launchChrome} from '../../src/cli/browser.mjs';

// DOC_KIT_CHROME을 먼저 보고, 없으면 운영체제별 기본 위치에서 찾는다
const CHROME = findChrome() || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 배경 탭으로 취급돼 타이머·화면 그리기가 멈추지 않게 하는 실행 인자
export const BG_FLAGS = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
// 화면 한 번 그리기를 기다린다. requestAnimationFrame이 멈춰도 0.1초 뒤에는 넘어간다
export const FRAME_EXPR = 'new Promise(r=>{let n=0;const one=(k)=>{let done=false;const go=()=>{if(done)return;done=true;k()};requestAnimationFrame(go);setTimeout(go,100)};one(()=>one(()=>r(true)))})';

// 크롬에는 그런 한계가 없으므로 뷰어가 한계를 재는 때에만 9px라고 답한다
export const SAFARI = `{const real=getComputedStyle;window.getComputedStyle=(e,...a)=>e.style&&e.style.zoom==='0.1'&&e.tagName==='I'?{fontSize:'90px'}:real.call(window,e,...a)}`;
// edit: 파일을 열 때마다 편집을 켠다. 1.9.0부터 문서가 편집을 끈 채 열리므로, 고치는 시험은 이렇게 연다
export async function open(width = 1920, height = 1166, {edit = false} = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-kit-cdp-'));
  // 가짜 녹음의 신호음이 스피커로 나가지 않게 소리를 끈다. 재생과 멈춤은 그대로 시험된다
  const proc = launchChrome(CHROME, profile, ['--mute-audio', ...BG_FLAGS]);
  const release = guardChrome(proc, profile); // 시험이 오류로 끝나거나 닫지 않아도 남지 않는다
  let port = null;
  for (let i = 0; i < 200 && !port; i++) {
    try {
      port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf-8').split('\n')[0];
    } catch {
      await sleep(100);
    }
  }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  let seq = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const {resolve, reject} = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method) events.push(msg);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      // 응답이 없으면 시험 전체가 멈추지 않고 그 시험만 실패하게 한다
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP 응답 없음: ${method} ${String(params.expression || '').slice(0, 120)}`));
      }, 60000);
      timer.unref();
      pending.set(id, {resolve: (v) => (clearTimeout(timer), resolve(v)), reject: (e) => (clearTimeout(timer), reject(e))});
      ws.send(JSON.stringify({id, method, params}));
    });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true, userGesture: true});
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  };
  // 긴 글(저장본 등)은 나눠 받는다. Node 24.15의 WebSocket은 4MB가 넘는 답을 받으면 연결을 끊는다
  const evText = async (expression) => {
    const all = await ev(`(async()=>{window.__dkText=String(await (${expression}));return window.__dkText.length})()`);
    const got = [];
    for (let at = 0; at < all; at += 500000) got.push(await ev(`JSON.stringify(window.__dkText.slice(${at},${at + 500000}))`));
    await ev('delete window.__dkText;1');
    return got.map((x) => JSON.parse(x)).join('');
  };
  await send('Page.enable');
  await send('Runtime.enable');
  // 움직임 줄이기를 켠 PC에서도 같은 조건으로 시험한다. 켠 모습은 시험마다 따로 흉내 낸다
  await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'no-preference'}]});
  await send('Page.setBypassCSP', {enabled: true}).catch(() => {});
  // 1.8.0: 새로 친 글자가 담긴 글꼴에 없으면 저장 전에 묻는다. 글꼴을 보지 않는 시험은 '그대로 저장'으로 넘긴다
  // (글꼴 시험은 window.__dkKeepFonts=false로 끈다)
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `new MutationObserver(()=>{if(window.__dkKeepFonts===false)return;const k=document.querySelector('.dk-modal button[data-a="keep"]');if(k)k.click()}).observe(document,{childList:true,subtree:true})`,
  });
  // DOC_KIT_TEST_SAFARI=1이면 모든 시험을 사파리처럼 돌린다. 사파리는 9px보다 작아진 글자를 키우므로 뷰어가 쪽을 통째로 줄여 그린다(kit.js의 setWhole)
  if (process.env.DOC_KIT_TEST_SAFARI) await send('Page.addScriptToEvaluateOnNewDocument', {source: SAFARI});
  await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
  // 저장 전 확인 창이 시험을 막지 않게 자동으로 넘긴다
  const nav = async (file, hash = '') => {
    const n = events.length;
    await send('Page.navigate', {url: (file.startsWith('http') || file.startsWith('file:') ? file : pathToFileURL(path.resolve(file)).href) + hash});
    for (let i = 0; i < 400; i++) {
      if (events.slice(n).some((e) => e.method === 'Page.loadEventFired')) break;
      await sleep(50);
    }
    await ev('document.fonts.ready.then(()=>true)');
    if (edit) await ev('window.dkKit&&dkKit.setEditing&&dkKit.setEditing(true);1');
    await sleep(250);
  };
  const shot = async (out, clip) => {
    const r = await send('Page.captureScreenshot', {format: 'png', ...(clip ? {clip: {...clip, scale: 1}} : {})});
    fs.writeFileSync(out, Buffer.from(r.data, 'base64'));
  };
  const key = async (k, code, vk, modifiers = 0, text) => {
    await send('Input.dispatchKeyEvent', {type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers, ...(text ? {text, unmodifiedText: text} : {})});
    await send('Input.dispatchKeyEvent', {type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers});
    await sleep(40);
  };
  const type = async (text) => {
    await send('Input.insertText', {text});
    await sleep(40);
  };
  const click = async (x, y) => {
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1});
    await sleep(60);
  };
  const close = async () => {
    ws.close();
    const exited = new Promise((r) => proc.once('exit', r));
    proc.kill();
    if ((await Promise.race([exited, sleep(4000).then(() => 'late')])) === 'late') killChrome(proc);
    // 바쁜 윈도에서는 크롬의 자식이 늦게 끝나 폴더를 놓지 않는다. 끝내 못 지우면 남겨 두고 시험은 이어 간다(다음에 키트가 치운다)
    for (let i = 0; i < 5; i++) {
      try {
        fs.rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
        break;
      } catch {
        await sleep(1500);
      }
    }
    release();
  };
  const settle = () => ev(FRAME_EXPR);
  // 조건식이 참이 될 때까지 짧게 반복 확인한다(고정 대기 대신). 시간 안에 참이 되면 true
  const until = async (expression, timeout = 5000, every = 50) => {
    const end = Date.now() + timeout;
    for (;;) {
      if (await ev(`!!(${expression})`)) return true;
      if (Date.now() >= end) return false;
      await sleep(every);
    }
  };
  return {send, ev, evText, nav, shot, key, type, click, close, events, settle, until, args: proc.spawnargs};
}
export const CAPTURE_CSS = `.controls,.app-footer,.speaker{display:none!important}html,body{margin:0;background:#fff;overflow:hidden}#workspace{display:block!important;height:auto!important;padding:0!important}#viewport{display:block!important;overflow:visible!important}#canvas{zoom:1!important}.slide{box-shadow:none!important}`;
