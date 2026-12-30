// 의사결정 보고서 뷰어. 키트 뷰어·편집기 위에 얹혀 배지 설명, 자동 보고, 바꿔 보기, 목소리, 결정 기록, 한글 파일을 맡는다.
// 화면은 언제나 '지금 몇 초인가'로만 그린다. 그래서 멈추고 옮겨도 말과 그림이 어긋나지 않는다
import {atMost, C, clamp, draw as paint, fmt, io, knobOf, knobPath, NARROW, out3, svg, verdict, WIDE} from './figs.mjs';
import {checkSum, josa} from './text.mjs';
import {align, loudness} from './align.mjs';
import {emOf, wide as emWidth} from './face.mjs';
import {glue, keep as keepWords} from './keep.mjs';
import {attItems, defaultOptions, estimate, fresh, itemsOf, pending, reconcile, source, tablesOf, TAIL, timeAt} from './parse.mjs';
import {decisionSign, decisionText, valuesOf} from './spec.mjs';
import {mdOf, modelOf, overlay, recap, refresh} from './sync.mjs';

(() => {
  const kit = window.dkKit;
  const dataEl = document.getElementById('dk-report-data');
  if (!kit) return;
  let data = null;
  try {
    data = JSON.parse(dataEl.textContent);
  } catch {}
  if (!data) {
    // 자료가 없거나 깨진 보고서. 글은 보통 문서로 보이지만, 무엇이 안 되는지 말한다
    if (document.querySelector('.dk-page[data-dk-view]')) kit.askModal('이 보고서는 설명 자료가 없거나 깨져 글만 보입니다. 배지, 설명 화면, 결정 기록, 한글 파일은 쓸 수 없습니다. 원고가 있으면 다시 만들어 주세요.', [['ok', '확인']]);
    return;
  }
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const body = document.body;
  const root = document.documentElement;
  const ws = $('#dk-workspace');
  const vp = $('#dk-viewport');
  const main = $('#dk-document');
  const bar = $('.dk-controls');
  const model = modelOf(data);
  const badges = data.badges;
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const el = (tag, cls, html = '') => {
    const e = document.createElement(tag);
    e.className = cls;
    e.innerHTML = html;
    return e;
  };
  const cueOf = (id) => model.cues.find((c) => c.id === id);
  const first = tablesOf(model)[0]?.id;
  const src = source((id) => tablesOf(model).find((t) => t.id === id)?.rows, first, () => model.decision.options);
  const pen = document.createElement('canvas').getContext('2d');
  const FONT = "DocKitFull,'DocKit Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif";
  const wide = (t, z, w = 400) => {
    pen.font = `${w >= 600 ? 700 : 400} ${z}px ${FONT}`;
    return pen.measureText(t).width;
  };
  let S = 1;
  let stack = false; // 좁은 화면: 설명 화면이 위, 보고서가 아래
  let small = false; // 손에 든 화면(휴대폰·태블릿)이나 크게 확대한 화면: 쪽을 이어서 읽는다
  let editing = body.classList.contains('dk-editing'); // 켠 채로 열리게 고른 보고서
  const UA = navigator.userAgent;
  const HERE = /iPhone|iPod|Android.*Mobile/.test(UA) ? '휴대폰' : /iPad|Android/.test(UA) || (/Mac/.test(UA) && navigator.maxTouchPoints > 1) ? '태블릿' : 'PC';
  const view = () => kit.state().view;
  body.classList.add('r-on');

  // ── 조작 막대 ──
  const btn = (id, html, cls = '', x = '') => `<button type="button" id="${id}" class="${cls}"${x}>${html}</button>`;
  const left = el('span', 'r-tog', btn('r-v-screen', '화면', '', ' data-v="screen" aria-pressed="true"') + btn('r-v-paper', '서면', '', ' data-v="paper" aria-pressed="false"'));
  left.setAttribute('role', 'group');
  left.setAttribute('aria-label', '보는 모습');
  const tmp = el('span', '', btn('r-auto', '자동 보고 <span id="r-len"></span>', 'r-p') + '<span class="r-sp"></span>' + btn('r-match', '', 'r-bad', ' hidden') + btn('r-voice', '목소리: <span id="r-vn"></span>', '', ' aria-haspopup="true" aria-expanded="false"') + btn('r-dec', '결정 기록', '', ' aria-expanded="false"') + btn('r-exp', '내보내기', '', ' aria-haspopup="true" aria-expanded="false"'));
  $('#dk-picker').after(left, ...tmp.childNodes);
  // 휴대폰에서 보고서 크기: 100%는 A4 한 쪽이 화면 폭에 맞는 크기다. 열 때마다 100%에서 시작한다
  let zoom = 100;
  left.after(el('span', 'r-size', `<label for="r-zoom">크기</label><span class="r-rail"><input type="range" id="r-zoom" min="100" max="300" step="1" value="100"></span>${btn('r-fit', '100%', '', ' title="A4 한 쪽을 화면 폭에 맞춥니다"')}`));
  const resizeTo = (n) => {
    zoom = n;
    const e = $('#r-zoom');
    e.value = n;
    e.setAttribute('aria-valuetext', `${n}%`);
    e.style.setProperty('--f', `calc(13px + (100% - 26px) * ${(n - 100) / 200})`);
    $('#r-fit').textContent = `${n}%`;
    keep(layout);
  };
  $('#r-zoom').addEventListener('input', (e) => resizeTo(+e.target.value));
  $('#r-fit').addEventListener('click', () => resizeTo(100));
  $('#dk-status').after($('#dk-full'));
  $('#dk-full').textContent = '전체화면';
  $('#dk-full').hidden = document.fullscreenEnabled === false;
  // 휴대폰에서는 자주 쓰는 단추만 한 줄에 두고 나머지는 '더 보기'에 넣는다
  const more = el('span', '', btn('r-more', '더 보기', '', ' aria-expanded="false"')).firstChild;
  bar.append(more);
  const moreOpen = (on) => {
    bar.classList.toggle('r-open', on);
    more.setAttribute('aria-expanded', String(on));
  };
  more.addEventListener('click', () => {
    pops();
    moreOpen(!bar.classList.contains('r-open'));
  });
  $('#r-auto').hidden = !model.cues.some((c) => !c.skip);

  // ── 설명 화면 틀 ──
  const side = el('aside', 'dk-ui r-side', `<div class="r-hd"><i></i><span class="r-ti"></span><span class="r-sp"></span><button type="button" data-a="big" aria-pressed="false">크게</button><button type="button" data-a="close">닫기</button></div>
<div class="r-film" role="img"></div><div class="r-cap"><span class="r-cpt"></span><span class="r-stale" hidden>다시 합성 필요: ${HERE} 목소리로 읽습니다</span></div><div class="r-knob" hidden></div>
<div class="r-ctl"><button type="button" data-a="prev">이전</button><button type="button" class="r-p r-m" data-a="play">듣기</button><button type="button" data-a="next">다음</button><div class="r-seg"></div><span class="r-tm"></span><button type="button" data-a="cap" aria-pressed="true">자막</button></div>`);
  side.hidden = true;
  side.setAttribute('aria-label', '설명 화면');
  ws.append(side);
  const film = $('.r-film', side);
  const cap = $('.r-cap', side);
  // 자막 칸은 조각마다 따로 둔다. 한 칸을 돌려 쓰면 ⌘Z가 다른 조각의 자막에 옛 글을 넣는다
  const capV = $('.r-cpt', side); // 바꿔 볼 때의 결론. 고치지 않는 글이다
  const caps = new Map();
  let capT = capV;
  const capOf = (c) => {
    if (!caps.has(c.id)) {
      const e = el('span', 'r-cpt');
      e.dataset.cue = c.id;
      caps.set(c.id, e);
    }
    return caps.get(c.id);
  };
  const knobBox = $('.r-knob', side);
  const cur = el('div', 'dk-ui r-cur', '<svg viewBox="0 0 24 30" aria-hidden="true"><path d="M3 2 L3 23 L8.6 18.2 L12.2 27 L16 25.4 L12.5 17 L20 16.4 Z" fill="#111" stroke="#fff" stroke-width="1.6"/></svg>');
  cur.hidden = true;
  vp.append(cur);
  const toastEl = el('div', 'dk-ui r-toast');
  toastEl.setAttribute('role', 'status');
  body.append(toastEl);
  let tid = 0;
  function toast(m, ms = 3400) {
    toastEl.textContent = m;
    toastEl.classList.add('r-in1');
    clearTimeout(tid);
    tid = setTimeout(() => toastEl.classList.remove('r-in1'), ms);
  }

  // ── 재생 ──
  const st = {r: null, L: null, k: undefined, pick: undefined, live: false};
  const P = {list: [], i: 0, t: 0, on: false, mode: null, badge: -1, tail: 0, rest: false, utt: null, spoke: false, stuck: 0, lead: 0};
  const sound = {mode: 'rec', pc: null};
  // 담긴 목소리를 트는 길은 둘이다. tag는 소리 태그 하나를 돌려 쓴다(휴대폰은 사람이 누른 순간에 연 태그만 이어서 틀게 해 준다).
  // web은 파일 주소를 막는 곳(메신저와 파일 앱의 미리 보기)에서도 되는 Web Audio다. 둘 다 안 되면 이 기기의 목소리, 그다음은 자막이다
  const rec = {way: 'tag', turn: 0, tag: null, id: null, urls: {}, ctx: null, bufs: {}, node: null, from: 0, at: 0, over: false, fell: false, dead: false, idle: 0};
  const audioEl = (id) => $$('[data-dk-audio]').find((s) => s.dataset.dkAudio === id);
  const bytes = (b64) => Uint8Array.from(atob(b64.trim()), (c) => c.charCodeAt(0));
  const forget = (id) => {
    if (rec.urls[id]) URL.revokeObjectURL(rec.urls[id]);
    delete rec.urls[id];
    delete rec.bufs[id];
    if (rec.id === id) rec.id = null;
  };
  // 사람이 누른 그 순간에 두 길을 모두 열어 둔다. 나중에 열면 휴대폰이 막는다
  function wake(chain) {
    if (rec.fell && !rec.dead && !chain) {
      Object.assign(rec, {fell: false, way: 'tag'});
      sound.mode = 'rec';
      voiceName();
    }
    if (sound.mode !== 'rec') return;
    rec.tag ??= new Audio();
    const A = window.AudioContext || window.webkitAudioContext;
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    try {
      rec.ctx ??= new A();
      rec.ctx.resume().catch(() => {});
    } catch {}
  }
  function lost(turn) {
    if (turn !== rec.turn || !P.on) return;
    if (rec.way === 'tag') {
      rec.way = 'web';
      return sing();
    }
    rec.fell = true;
    sound.mode = voices().length ? 'pc' : 'none';
    voiceName();
    toast(sound.mode === 'pc' ? `담긴 목소리를 틀 수 없어 이 ${HERE}의 목소리로 이어 갑니다.` : '소리를 틀 수 없어 자막으로 이어 갑니다.', 5000);
    sing();
  }
  function tagOn(c, turn) {
    const a = rec.tag;
    try {
      if (rec.id !== c.id) {
        rec.urls[c.id] ??= URL.createObjectURL(new Blob([bytes(audioEl(c.id).textContent)], {type: c.voice.mime || 'audio/mp4'}));
        a.src = rec.urls[c.id];
        rec.id = c.id;
      }
      a.currentTime = Math.min(P.t, c.dur);
      a.play().then(() => turn === rec.turn && rec.ctx?.suspend(), (e) => e.name !== 'AbortError' && lost(turn));
    } catch {
      rec.id = null;
      lost(turn);
    }
  }
  async function webOn(c, turn) {
    const {ctx} = rec;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // 아이폰의 무음 단추가 켜져 있어도 나오게
      const ready = ctx.resume();
      const buf = await (rec.bufs[c.id] ??= ctx.decodeAudioData(bytes(audioEl(c.id).textContent).buffer));
      await Promise.race([ready, new Promise((r) => setTimeout(r, 900))]);
      if (turn !== rec.turn) return;
      if (ctx.state !== 'running') return lost(turn);
      const n = ctx.createBufferSource();
      n.buffer = buf;
      n.connect(ctx.destination);
      Object.assign(rec, {node: n, from: Math.min(P.t, c.dur), over: false});
      n.onended = () => rec.node === n && (rec.over = true);
      rec.at = ctx.currentTime;
      n.start(0, rec.from);
    } catch {
      delete rec.bufs[c.id];
      lost(turn);
    }
  }
  // 담긴 목소리가 지금 몇 초인지
  const recNow = (c) => {
    if (rec.way === 'tag') return rec.id !== c.id ? 0 : rec.tag.ended ? c.dur : rec.tag.currentTime;
    return !rec.node ? 0 : rec.over ? c.dur : rec.from + rec.ctx.currentTime - rec.at;
  };
  const cue = () => cueOf(P.list[P.i]);
  const sung = (c) => fresh(c) && !!audioEl(c.id);
  const how = () => (sound.mode === 'rec' && !sung(cue()) ? (voices().length ? 'pc' : 'none') : sound.mode);
  // PC 안에서 소리를 만드는 목소리만 쓴다. "Google 한국의"처럼 인터넷으로 읽는 목소리는 보고 내용이 밖으로 나간다
  const voices = () => (window.speechSynthesis?.getVoices() || []).filter((v) => /^ko/i.test(v.lang) && v.localService);
  const recorded = () => model.cues.filter((c) => c.voice && audioEl(c.id));
  const recName = () => {
    const n = [...new Set(recorded().map((c) => c.voice.name))];
    return n.length === 1 ? n[0] : '담긴 목소리';
  };
  if (!recorded().length) sound.mode = 'pc';
  const HEAR = `dk-report-sound:${location.pathname}`;
  try {
    const was = JSON.parse(localStorage.getItem(HEAR) || 'null');
    if (was && (was.mode !== 'rec' || recorded().length)) Object.assign(sound, {mode: was.mode, pc: was.pc});
  } catch {}

  // 읽는 글의 몇째 글자가 몇 초인지
  const clock = (c, i) => (fresh(c) ? c.voice.at[Math.min(i, c.voice.at.length - 1)] ?? 0 : timeAt(c, i));
  function mute() {
    sound.mode = 'none';
    hush();
    voiceName();
    toast('소리를 틀 수 없어 자막으로 이어 갑니다.');
  }
  function hush() {
    rec.turn++;
    rec.tag?.pause();
    if (rec.node) {
      const n = rec.node;
      rec.node = null;
      try {
        n.stop();
      } catch {}
    }
    // 다음 조각이 바로 이어지지 않으면 소리 장치를 놓아준다
    clearTimeout(rec.idle);
    rec.idle = setTimeout(() => !P.on && rec.ctx?.suspend(), 1500);
    if (P.utt) {
      P.utt = null;
      speechSynthesis.cancel();
    }
  }
  function sing() {
    hush();
    const c = cue();
    const m = how();
    if (m === 'rec') {
      P.stuck = 0;
      if (rec.way === 'tag' && rec.tag) tagOn(c, rec.turn);
      else if (rec.ctx) webOn(c, rec.turn);
      else lost(rec.turn);
    } else if (m === 'pc') {
      const v = voices();
      if (!v.length) return deaf();
      // 이어 들을 때는 멈춘 자리의 낱말부터 읽는다
      let from = 0;
      while (from < c.say.length && clock(c, from) < P.t - 0.05) from++;
      from = from >= c.say.length ? 0 : c.say.lastIndexOf(' ', from) + 1;
      const u = new SpeechSynthesisUtterance(c.say.slice(from));
      u.lang = 'ko-KR';
      u.voice = v.find((x) => x.voiceURI === sound.pc) || v[0];
      P.t = clock(c, from);
      P.lead = 0;
      P.spoke = false;
      P.stuck = 0;
      u.onend = () => {
        if (P.utt === u) P.spoke = true;
      };
      // 목소리가 고장 나면 조각을 건너뛰지 않고 자막으로 이어 간다
      u.onerror = (e) => {
        if (P.utt === u && P.on && !/interrupted|canceled/.test(e.error)) mute();
      };
      // 말이 실제로 어디까지 왔는지로 장면의 시각을 맞춘다. 그림이 말보다 먼저 나가지 않는다
      u.onboundary = (e) => {
        if (P.utt === u) P.lead = P.t - clock(c, from + e.charIndex);
      };
      P.utt = u;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    }
  }
  // 쓸 수 있는 한국어 목소리가 없으면 자막으로 가면서 까닭을 한 번 알린다. 목록이 늦게 오는 브라우저가 있어 잠깐 기다렸다가 판단한다
  let told = false;
  function deaf() {
    if (told) return;
    told = true;
    setTimeout(() => {
      if (voices().length) return;
      sound.deaf = true;
      voiceName();
      toast(`이 ${HERE}에 쓸 수 있는 한국어 목소리가 없어 자막으로 보여 드립니다.${(window.speechSynthesis?.getVoices() || []).some((x) => /^ko/i.test(x.lang)) ? ' 인터넷 목소리는 보고 내용이 밖으로 나가 쓰지 않습니다.' : ''}`, 7000);
    }, 1200);
  }
  // 늦게 온 목소리로 지금 자리부터 읽는다
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => {
    if (!voices().length) return;
    sound.deaf = false;
    voiceName();
    if (P.on && !P.utt && P.t < cue().dur - 1 && how() === 'pc') sing();
  });
  let raf = 0;
  let prev = 0;
  let tick = 0;
  // 다른 탭을 보거나 화면이 꺼지면 화면 신호가 오지 않는다. 그래도 말이 끊기지 않게 타이머를 함께 건다
  const next = () => {
    clearTimeout(tick);
    raf = requestAnimationFrame(loop);
    tick = setTimeout(() => {
      cancelAnimationFrame(raf);
      loop(performance.now());
    }, 400);
  };
  function loop(now) {
    clearTimeout(tick);
    raf = 0;
    if (!P.on) return;
    const c = cue();
    const dt = clamp((now - prev) / 1000, 0, 1.2);
    prev = now;
    if (P.t < c.dur) {
      const m = how();
      if (m === 'rec') {
        const was = P.t;
        P.t = Math.min(c.dur, Math.max(P.t, recNow(c)));
        P.stuck = P.t > was ? 0 : P.stuck + dt;
        if (P.stuck > 3) {
          hush();
          rec.dead = true; // 소리 장치가 멈춘 것. 누를 때마다 다시 기다리게 하지 않는다
          lost(rec.turn);
        }
      } else if (m === 'pc' && P.utt) {
        // 그림이 앞섰으면 기다리고, 말이 앞섰으면 따라잡는다
        const fix = P.lead > 0.12 ? Math.min(dt, P.lead) : P.lead < -0.12 ? Math.max(-dt * 2, P.lead) : 0;
        P.lead -= fix;
        const was = P.t;
        P.t = P.spoke ? c.dur : Math.min(c.dur - 0.05, P.t + dt - fix);
        // 다 읽었다는 신호가 오지 않는 PC가 있다. 말이 끝났거나 너무 오래 기다렸으면 다음으로 넘어간다
        P.stuck = P.t > was ? 0 : P.stuck + dt;
        if ((P.stuck > 1.2 && !speechSynthesis.speaking) || P.stuck > c.dur + 6) P.spoke = true;
      } else P.t = Math.min(c.dur, P.t + dt);
      P.tail = 0;
    } else if ((P.tail += dt) >= TAIL) {
      if (P.i + 1 < P.list.length) return go(P.i + 1, true, true);
      return finish();
    }
    draw();
    next();
  }
  function play(chain) {
    if (P.rest) {
      P.i = 0;
      P.t = 0;
      P.rest = false;
    }
    still(false);
    P.on = true;
    wake(chain === true);
    prev = performance.now();
    P.stuck = 0;
    body.classList.toggle('r-auto', P.mode === 'auto');
    sing();
    panel();
    draw(); // 앞 설명이 짚던 자리가 한 순간도 남지 않게
    if (!raf) next();
  }
  function pause() {
    if (!P.on) return;
    P.on = false;
    hush();
    body.classList.remove('r-auto');
    panel();
    draw();
  }
  function go(i, on = P.on, chain = false) {
    hush();
    P.i = clamp(i, 0, P.list.length - 1);
    P.t = 0;
    P.tail = 0;
    P.rest = false;
    P.on = false;
    still(false);
    if (on) play(chain);
    else {
      panel();
      draw();
    }
  }
  function finish() {
    P.on = false;
    hush();
    P.rest = true;
    body.classList.remove('r-auto');
    point(null);
    panel();
    draw();
  }
  // 바꿔 본 값을 기준으로 돌린다. on이면 손으로 만지는 상태로 둔다
  function still(on) {
    Object.assign(st, {r: null, L: null, k: undefined, pick: undefined, live: on});
  }

  // ── 그리기 ──
  function envOf(c, t, H) {
    const at = (n) => c.marks.find((m) => m.k + m.v === n)?.t;
    const end = t === Infinity;
    return {
      ...src, w: wide, H, done: end, still: false, st,
      has: (n) => at(n) !== undefined,
      nth: (n, i = 0) => c.marks.filter((m) => m.k + m.v === n)[i]?.t,
      gap: (a, b, d) => (at(a) !== undefined && at(b) - at(a) > 0.3 ? clamp(at(b) - at(a), 0.5, 6) : d),
      p(name, dur = 0.8, where = 0) {
        if (end || calm.matches) return 1; // 움직임 줄이기를 켠 기기에서는 처음부터 끝 모습을 보인다
        const from = typeof name === 'number' ? name : at(name) ?? where * c.dur;
        return clamp((t - from) / Math.min(dur, Math.max(0.15, c.dur + TAIL * 0.8 - from)));
      },
    };
  }
  let hot = null;
  let turning = false; // 설명이 스스로 쪽을 넘기는 중
  let spot = -1; // 배지를 누른 쪽. 설명이 다른 쪽을 짚다가 닫히면 여기로 돌아온다
  kit.ext.paged = () => {
    if (turning) return;
    spot = -1; // 읽는 사람이 스스로 넘긴 쪽에 둔다
    if (!kit.state().reading) pause(); // 이어 읽을 때는 밀려 넘어간 쪽도 알려 온다
  };
  kit.ext.finding = () => {
    pause();
    if (body.classList.contains('r-big')) $('[data-a=big]', side).click(); // 크게 볼 때는 보고서가 가려 찾은 곳이 보이지 않는다
  };
  function draw() {
    if (side.hidden || !P.list.length) return;
    const c = cue();
    const t = P.rest || st.live ? Infinity : P.t + P.tail;
    const bw = film.clientWidth || WIDE;
    const bh = film.clientHeight || 440;
    const W = bw < 520 ? NARROW : WIDE;
    const H = clamp(Math.round((W * bh) / bw), W === WIDE ? 340 : 280, 620);
    const env = {...envOf(c, t, H), W};
    if (c.spec['바꿀값'] && t !== Infinity) env.st = {...st, r: knobPath(c.spec, env)};
    film.innerHTML = svg(paint(c.spec, env), H, '', W);
    if (c.spec['바꿀값']) dial(env.st.r);
    const at = t === Infinity ? null : c.marks.filter((m) => m.k === '@' && m.t <= P.t + 0.02).pop();
    point(at ? document.getElementById(at.v) : null);
    $$('.r-seg button', side).forEach((b, i) => b.style.setProperty('--f', (P.rest || i < P.i ? 100 : i > P.i ? 0 : clamp(P.t / c.dur) * 100) + '%'));
    const len = (l) => l.reduce((a, id) => a + cueOf(id).dur + TAIL, 0);
    const mm = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    $('.r-tm', side).textContent = `${mm(P.rest ? len(P.list) : len(P.list.slice(0, P.i)) + P.t)} / ${mm(len(P.list))}`;
  }
  // 짚는 자리: 그 쪽을 펴고, 보이게 밀고, 커서를 옮긴다
  function point(e) {
    if (e !== hot) {
      hot?.classList.remove('r-hot');
      hot?.closest('tr')?.classList.remove('r-warm');
      hot = e;
      if (!e) {
        cur.hidden = true;
        return;
      }
      const page = e.closest('.dk-page');
      const n = kit.pages.indexOf(page);
      if (n !== kit.state().index && !kit.state().reading) {
        turning = true;
        kit.go(n);
        turning = false;
      }
      e.classList.add('r-hot');
      e.closest('tr')?.classList.add('r-warm');
      const blk = e.closest('[data-w]');
      if (blk) $$('[data-w]', main).forEach((b) => +b.dataset.w <= +blk.dataset.w && b.classList.add('r-seen'));
      const r = e.getBoundingClientRect();
      const v = vp.getBoundingClientRect();
      const dy = r.top < v.top + 16 ? r.top - v.top - 40 : r.bottom > v.bottom - 24 ? r.bottom - v.bottom + v.height * 0.35 : 0;
      const dx = r.left < v.left ? r.left - v.left - 10 : r.right > v.right ? Math.max(0, Math.min(r.right - v.right, r.left - v.left) - 10) : 0; // 크게 키워 옆이 잘렸을 때
      if (dx || dy) vp.scrollBy({top: dy, left: dx, behavior: calm.matches ? 'auto' : 'smooth'});
    }
    if (!e) return;
    const r = e.getBoundingClientRect();
    const v = vp.getBoundingClientRect();
    const cell = /^T[DH]$/.test(e.tagName);
    // 글을 덮지 않게 마지막 줄의 글이 끝나는 자리를 짚는다
    const last = [...($('[data-dk-text]', e) || e).getClientRects()].pop() || r;
    const end = cell ? r.left + r.width * 0.8 : Math.min(last.right + 3 * S, r.right - 14 * S);
    const x = end - v.left + vp.scrollLeft;
    const y = (cell ? r.bottom - 13 * S : last.bottom - 9 * S) - v.top + vp.scrollTop;
    const to = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${Math.max(S, 0.7).toFixed(3)})`;
    if (cur.dataset.to === to && !cur.hidden) return;
    cur.style.transition = cur.hidden || calm.matches ? 'none' : 'transform .65s cubic-bezier(.35,.05,.2,1)';
    cur.hidden = false;
    cur.dataset.to = to;
    cur.style.transform = to;
  }
  const badgeOfCue = (id) => badges.findIndex((b) => b.cues.includes(id));
  function panel() {
    const c = P.list.length ? cue() : null;
    const n = P.mode === 'auto' ? badgeOfCue(c.id) : P.badge;
    const own = badges[n];
    $('.r-hd i', side).hidden = !own;
    if (own) $('.r-hd i', side).textContent = own.n;
    $$('.r-scr .r-bd', main).forEach((b) => b.setAttribute('aria-expanded', String(!side.hidden && +b.dataset.badge === n)));
    film.classList.toggle('r-sheet', !c);
    film.setAttribute('role', c ? 'img' : 'document');
    cap.hidden = $('.r-ctl', side).hidden = !c;
    if (!c) {
      knobBox.hidden = true;
      film.setAttribute('aria-label', $('.r-ti', side).textContent);
      return;
    }
    $('.r-ti', side).textContent = c.title;
    film.setAttribute('aria-label', `${c.title}. ${c.cap}`);
    const env = envOf(c, Infinity, 440);
    const live = st.live && !!(c.spec['바꿀값'] || c.spec['고르기']);
    const box = live ? capV : capOf(c);
    if (capT !== box) {
      capT.replaceWith(box);
      capT = box;
    }
    const say = live ? verdict(c.spec, env) : c.cap;
    if (box.textContent !== say && document.activeElement !== box) box.textContent = say;
    $('.r-stale', side).hidden = !c.voice || fresh(c) || st.live;
    capV.contentEditable = 'false';
    if (!live) capT.contentEditable = editing && !P.on ? 'true' : 'false';
    dials(c, env);
    $('[data-a=play]', side).textContent = P.on ? '멈춤' : P.rest ? '다시 듣기' : P.t > 0 ? '이어 듣기' : '듣기';
    for (const [k, end] of [['prev', P.i === 0], ['next', P.i >= P.list.length - 1]]) {
      const b = $(`[data-a=${k}]`, side);
      if (end && document.activeElement === b) $('[data-a=play]', side).focus(); // 꺼진 단추에서 초점이 사라지지 않게
      b.disabled = end;
    }
    const seg = $('.r-seg', side);
    if (seg.dataset.l !== P.list.join()) {
      seg.dataset.l = P.list.join();
      seg.innerHTML = P.list.map((id, i) => `<button type="button" data-seg="${i}" aria-label="${i + 1}번째 설명, ${esc(cueOf(id).title)}" title="${esc(cueOf(id).title)}"></button>`).join('');
    }
    $$('.r-seg button', side).forEach((b, i) => (i === P.i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
  }

  // ── 바꿔 보기: 값을 밀거나 골라 결론이 바뀌는 지점을 본다 ──
  function dials(c, env) {
    const picks = c.spec['고르기'];
    const k = c.spec['바꿀값'] ? knobOf(c.spec, env) : null;
    knobBox.hidden = !(k || (picks && !P.on));
    const key = c.id + (k ? 'k' : 'p') + (k ? [k.base, k.limit, k.lo, k.hi, k.unit].join() : (picks || []).map((x) => x.name).join());
    if (knobBox.dataset.k !== key) {
      knobBox.dataset.k = key;
      const row = (id, name, lo, hi, step) => `<div class="r-kn"><label for="r-k-${id}"><b>${esc(name)}</b></label><div class="r-rail"><input type="range" id="r-k-${id}" min="${lo}" max="${hi}" step="${step}"><u></u><em></em></div><output for="r-k-${id}"></output></div>`;
      knobBox.innerHTML = k
        ? row('r', k.name, k.lo, k.hi, k.step) + (k.limitRange ? row('l', `${k.limitName}`, k.limitRange[0], k.limitRange[1], k.limitStep) : '') + '<div class="r-kf"><span class="r-hint">바꿔 봐도 보고서 본문과 인쇄본은 그대로입니다.</span><button type="button" data-a="base">기준값으로</button></div>'
        : picks ? `<div class="r-chips">${picks.map((x, i) => `<button type="button" data-pick="${i}">${esc(x.name)}</button>`).join('')}</div>` : '';
      // 값 칸은 가장 긴 값에 맞춘다. 값이 바뀌어도 조절바 길이가 흔들리지 않는다
      if (k) knobBox.style.setProperty('--kw', (Math.max(...[k.lo, k.hi, k.lo + k.step].map((v) => wide(`${fmt(v, atMost(v, k.step < 1 ? 1 : 0))}${k.unit}`, 100, 700)), ...(k.limitRange || []).map((v) => wide(`${fmt(v, v % 1 ? 1 : 0)}${c.spec['단위'] || ''}`, 100, 700))) / 100 + 0.1).toFixed(2));
      $$('input', knobBox).forEach((e) => e.addEventListener('input', () => {
        const [r, l] = [$('#r-k-r', side), $('#r-k-l', side)];
        const was = {r: st.r, L: st.L};
        hand();
        st.r = e === r ? +r.value : was.r;
        if (l) st.L = e === l ? +l.value : was.L;
        panel();
        draw();
      }));
    }
    $$('[data-pick]', knobBox).forEach((b) => {
      const on = +b.dataset.pick === (st.pick ?? picks.length - 1);
      b.setAttribute('aria-pressed', String(on));
      if (on) b.parentElement.scrollLeft = b.offsetLeft - b.parentElement.offsetLeft - 40; // 휴대폰에서는 한 줄로 밀어 본다
    });
  }
  // 손으로 만지기 시작하면 말과 커서를 멈춘다
  function hand() {
    if (P.on) {
      P.on = false;
      hush();
    }
    body.classList.remove('r-auto');
    point(null);
    still(true);
  }
  function dial(r) {
    const c = cue();
    const k = knobOf(c.spec, {...src, st});
    if (!k) return;
    r ??= k.base;
    const L = st.L ?? k.limit;
    const fix = (p) => `calc(13px + (100% - 26px) * ${clamp(p)})`;
    const u = c.spec['단위'] || '';
    const set = (id, v, lo, hi, text, mark, note, bad) => {
      const e = $(`#r-k-${id}`, side);
      if (!e) return;
      if (document.activeElement !== e || !st.live) e.value = v;
      const at = (x) => (x - lo) / (hi - lo);
      e.style.setProperty('--f', fix(at(v)));
      const o = $('output', e.closest('.r-kn'));
      o.textContent = text;
      o.style.color = bad ? C.redT : '';
      const rail = e.parentElement;
      const m = clamp(at(mark));
      const [tick, tag] = [$('u', rail), $('em', rail)];
      tick.style.left = tag.style.left = fix(m);
      tick.hidden = mark < lo || mark > hi;
      tag.textContent = note;
      tag.style.transform = `translateX(-${clamp(m * 100, 14, 86)}%)`;
      // 좁은 휴대폰에서 오른쪽 값에 닿으면 닿는 만큼 왼쪽으로 비킨다. 왼쪽 이름은 한 줄 위라 겹치지 않는다
      const over = tag.getBoundingClientRect().right + 6 - o.getBoundingClientRect().left;
      const z = rail.getBoundingClientRect().width / rail.offsetWidth || 1; // 낮은 화면에서는 설명 화면을 줄여 보인다
      if (over > 0) tag.style.transform += ` translateX(${-Math.ceil(over / z)}px)`;
      e.setAttribute('aria-valuetext', `${text}, ${note}`);
    };
    const e = k.edge(L);
    const d = k.step < 1 ? 1 : 0;
    const v = k.at(r);
    const {goal} = k;
    const up = k.at(k.hi) >= k.at(k.lo); // 값을 올리면 결과도 커지는지
    const okLow = up !== goal; // 경계 아래쪽이 괜찮은 쪽인지
    const show = okLow ? Math.floor(e * 10 ** d + 1e-6) / 10 ** d : Math.ceil(e * 10 ** d - 1e-6) / 10 ** d;
    const good = goal || k.aim ? `${k.limitName} 달성` : `${k.limitName} 안`;
    const never = (e < k.lo) === okLow;
    const note = e < k.lo || e > k.hi ? (never ? `이 범위에서는 ${goal ? `${k.limitName}에 못 미침` : `모두 ${josa(k.limitName, '을를')} 넘음`}` : `이 범위는 모두 ${good}`) : `${fmt(show, atMost(show, d))}${k.unit}${okLow ? '까지' : '부터'} ${good}`;
    set('r', r, k.lo, k.hi, `${fmt(r, atMost(r, d))}${k.unit}`, e, note, goal ? v < L : v > L);
    if (k.limitRange) set('l', L, ...k.limitRange, `${fmt(L, L % 1 ? 1 : 0)}${u}`, k.limit, `보고서 기준 ${fmt(k.limit, k.limit % 1 ? 1 : 0)}${u}`);
  }

  // ── 열고 닫기 ──
  let from = null;
  // 자동 보고를 듣다가 다른 배지나 결정 기록을 열면 듣던 조각을 기억한다. 막대의 단추가 '이어 듣기'로 바뀐다
  let heard = -1;
  function open(mode, list, badge, title) {
    if (view() !== 'screen') setView('screen');
    if (mode === 'auto') heard = -1;
    else if (P.mode === 'auto' && !P.rest && (P.i || P.t)) heard = P.i;
    autoName();
    Object.assign(P, {mode, list, i: 0, t: 0, tail: 0, rest: false, badge});
    still(false);
    if (title) $('.r-ti', side).textContent = title;
    side.setAttribute('aria-label', mode === 'dec' ? title : '설명 화면');
    side.hidden = false;
    side.dataset.mode = mode;
    moreOpen(false);
    relay();
    // 설명 화면이 서면서 누른 배지가 밀려나지 않게. 막대나 자막까지 다 채워져 높이가 정해진 뒤에 맞춘다
    if (small) queueMicrotask(() => !side.hidden && main.contains(from) && from.scrollIntoView({block: 'center'}));
    void side.offsetWidth;
    side.classList.add('r-in1');
    $('#r-dec').setAttribute('aria-expanded', String(mode === 'dec'));
  }
  function close() {
    if (side.hidden) return;
    if (P.mode === 'auto') heard = -1;
    P.on = false;
    hush();
    point(null);
    body.classList.remove('r-auto', 'r-big');
    side.classList.remove('r-in1');
    $('[data-a=big]', side).setAttribute('aria-pressed', 'false');
    Object.assign(P, {list: [], mode: null, badge: -1});
    side.hidden = true;
    $$('.r-bd', main).forEach((b) => b.setAttribute('aria-expanded', 'false'));
    $('#r-dec').setAttribute('aria-expanded', 'false');
    relay();
    const now = kit.state();
    if (spot >= 0 && !now.reading && spot !== now.index && kit.pages[spot]?.dataset.dkView === now.view) {
      kit.go(spot);
      from?.scrollIntoView({block: 'nearest'});
    }
    spot = -1;
    if (from?.isConnected) from.focus({preventScroll: true});
    from = null;
  }
  const stopAll = () => {
    P.on = false;
    hush();
    body.classList.remove('r-auto');
    point(null);
  };
  // 근거: 계산식은 다시 셈해 맞는지 보여 주고, 출처는 그대로 적는다
  const owners = () => [...itemsOf(model), ...attItems(model)];
  const basis = (n) => {
    const at = $(`.r-scr [data-badge="${n}"]`, main)?.closest('[data-a]')?.dataset.a || $(`.r-scr [data-badge="${n}"]`, main)?.closest('.r-un,figure')?.parentElement;
    const o = typeof at === 'string' ? owners().find((x) => x.id === at) : null;
    return (o?.why?.length ? o.why : badges[n].why || []).map((w) => {
      const r = checkSum(w);
      const text = esc(w).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      return `<div class="r-calc${r && !r.ok ? ' r-no1' : ''}">${r ? `<em>${r.ok ? '계산이 맞습니다' : '계산이 맞지 않습니다'}</em>` : /^출처/.test(w) ? '' : '<em>근거</em>'}${text}</div>`;
    }).join('');
  };
  function openBadge(b) {
    const n = +b.dataset.badge;
    const d = badges[n];
    if (!side.hidden && P.badge === n && P.mode !== 'auto') return close();
    stopAll();
    from = b;
    spot = kit.pages.indexOf(b.closest('.dk-page'));
    if (d.kind === '붙임') {
      const pages = kit.pages.filter((p) => p.dataset.dkView === 'screen' && $('.r-attp', p));
      const first = pages.findIndex((p) => $(`[id="${CSS.escape(d.att)}"]`, p));
      if (editing) return kit.go(kit.pages.indexOf(pages[first]));
      open('sheet', [], n, `붙임: ${model.atts.find((a) => a.id === d.att)?.title || ''}`);
      let html = '';
      for (let i = first; pages[i] && (i === first || !$('.r-ah', pages[i])); i++) html += $('.r-doc', pages[i]).outerHTML;
      const copy = el('div', '', html);
      $$('*', copy).forEach((e) => ['id', 'contenteditable', 'data-dk-host', 'data-dk-text', 'data-w', 'spellcheck'].forEach((k) => e.removeAttribute(k)));
      film.replaceChildren(...copy.childNodes);
      return panel();
    }
    if (d.kind === '근거') {
      open('sheet', [], n, '계산과 근거');
      film.innerHTML = basis(n);
      return panel();
    }
    open('badge', d.cues, n);
    if (editing || d.kind === '바꿔 보기') {
      if (editing) P.rest = true;
      else still(true);
      panel();
      draw();
    } else play();
  }
  function auto() {
    if (P.mode === 'auto' && !side.hidden && !P.rest) return P.on ? pause() : play();
    if (editing) kit.setEditing(false);
    stopAll();
    if (view() !== 'screen') setView('screen');
    spot = -1;
    const at = heard;
    if (at < 0) kit.go(kit.pages.findIndex((p) => p.dataset.dkView === 'screen'));
    from = $('#r-auto');
    let k = 0;
    $$('.dk-page[data-dk-view=screen] .r-doc', main).forEach((d) => [...d.children].forEach((e) => {
      e.classList.remove('r-seen');
      if (!e.matches('.r-no')) e.dataset.w = k++;
    }));
    open('auto', model.cues.filter((c) => !c.skip).map((c) => c.id), -1);
    P.i = clamp(at, 0, P.list.length - 1);
    play();
  }
  main.addEventListener('click', (e) => {
    const b = e.target.closest('.r-bd');
    if (b) {
      e.preventDefault();
      openBadge(b);
    }
  });
  $('#r-auto').addEventListener('click', auto);
  side.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.seg) return go(+b.dataset.seg, P.on || P.rest);
    if (b.dataset.pick) {
      const picks = cue().spec['고르기'];
      const a = st.k ?? picks[st.pick ?? picks.length - 1].v;
      const i = +b.dataset.pick;
      hand();
      st.pick = i;
      st.k = a;
      panel();
      const t0 = performance.now();
      const run = (now) => {
        const q = clamp((now - t0) / (calm.matches ? 1 : 550));
        st.k = a + (picks[i].v - a) * io(q);
        if (st.pick !== i || !st.live) return;
        draw();
        if (q < 1) requestAnimationFrame(run);
      };
      requestAnimationFrame(run);
      return;
    }
    ({
      close,
      base: () => {
        hand();
        panel();
        draw();
      },
      prev: () => go(P.i - 1),
      next: () => go(P.i + 1),
      play: () => (P.on ? pause() : play()),
      cap: () => {
        const h = cap.classList.toggle('r-hide');
        b.setAttribute('aria-pressed', String(!h));
        draw();
      },
      big: () => {
        const on = body.classList.toggle('r-big');
        b.setAttribute('aria-pressed', String(on));
        layout();
      },
      record,
      erase,
    })[b.dataset.a]?.();
  });
  // 보고서를 누르거나 스크롤하면 그 자리에서 멈춘다
  let hushed = -1e9; // 자동 설명을 눌러서 멈춘 때
  vp.addEventListener('pointerdown', (e) => {
    if (!P.on || e.target.closest('.r-bd')) return;
    if (P.mode === 'auto') hushed = performance.now();
    pause();
  });
  ['wheel', 'touchmove'].forEach((k) => vp.addEventListener(k, () => P.on && pause(), {passive: true}));
  document.addEventListener('visibilitychange', () => document.hidden && pause());
  // 키보드: 설명 화면이 열려 있으면 화살표와 스페이스는 설명을 넘기고 멈추는 데 쓴다
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || $('.dk-modal')) return;
    const eat = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (e.key === 'Escape') {
      if (pop) {
        eat();
        const [b] = pop;
        pops();
        b.focus();
      } else if (bar.classList.contains('r-open')) {
        eat();
        moreOpen(false);
        more.focus();
      } else if (!side.hidden && !e.target.closest('[data-dk-host],.dk-find')) {
        eat();
        close();
      }
      return;
    }
    if (e.target.isContentEditable || e.target.closest('input,textarea,select')) {
      if (e.key === 'Enter' && e.target.dataset.cue) {
        eat();
        e.target.blur();
      }
      return;
    }
    if (e.code === 'KeyN' || e.code === 'KeyR') return eat(); // 보고서에는 메모와 연속 읽기가 없다
    if (side.hidden || !P.list.length) return;
    if (/^(Page(Up|Down)|Home|End|Arrow(Up|Down))$/.test(e.key) && !side.contains(e.target)) return pause();
    // 방금 누른 배지에 초점이 있을 때의 빈칸은 닫기가 아니라 멈춤이다
    if (e.key === ' ' && (e.target.tagName !== 'BUTTON' || +e.target.dataset.badge === P.badge)) {
      eat();
      P.on ? pause() : play();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      eat();
      const i = P.i + (e.key === 'ArrowRight' ? 1 : -1);
      if (P.list[i]) go(i);
    }
  }, true);

  // ── 배치: 보고서는 언제나 A4(210×297mm)와 그 여백 그대로다. 화면에 맞춰 통째로 키우고 줄일 뿐이라 줄바꿈이 변하지 않는다.
  // 휴대폰에서도 A4 한 쪽을 화면 폭에 맞춰 보여 주고 쪽을 이어 읽는다. 더 크게 보려면 조절바로 키우고 옆으로 민다 ──
  const A4 = 794;
  // 배율이 바뀌어도 읽던 자리를 지킨다. 옆으로는 여백을 먼저 잘라 내어 글 한 줄이 화면에 다 들어오게 하고, 넘치면 줄 앞부터 보인다
  function keep(change) {
    const top = () => vp.getBoundingClientRect().top;
    const from = top();
    const e = vp.scrollTop > 4 && $$('[data-dk-text],.r-pic,.r-toc p', main).find((x) => x.getClientRects().length && x.getBoundingClientRect().bottom > from + 8);
    const was = e && e.getBoundingClientRect().top - from;
    change();
    if (e) vp.scrollTop += e.getBoundingClientRect().top - top() - was;
    const page = $('.dk-page.dk-active', main);
    const pad = parseFloat(getComputedStyle($('.r-doc', page)).paddingLeft) * S;
    const text = A4 * S - 2 * pad;
    vp.scrollLeft += page.getBoundingClientRect().left - vp.getBoundingClientRect().left + pad - Math.max(10, (vp.clientWidth - text) / 2);
  }
  function layout() {
    const W = root.clientWidth;
    // 눕힌 휴대폰이나 크게 확대한 노트북처럼 낮고 넓은 화면이면 설명을 옆에 둔다. 위에 두면 보고서가 설 자리가 없다
    small = W < 1000;
    stack = small && !(W >= 540 && innerHeight < W * 0.68);
    body.classList.toggle('r-stack', stack);
    body.classList.toggle('r-mini', small);
    if (!bar.classList.contains('r-open')) root.style.setProperty('--r-bar', `${bar.offsetHeight}px`);
    if (kit.state().reading !== small) kit.toggleRead();
    const on = !side.hidden;
    S = small ? (Math.min(((on && !stack ? W / 2 : W) - 16) / A4, 1.1) * zoom) / 100 : clamp((W / 1440) * 0.92, 0.74, 1.5);
    body.classList.toggle('r-tiny', small && S < 0.7);
    const big = body.classList.contains('r-big');
    const H = ws.clientHeight - 20;
    const Z = small ? clamp(H / 440, 0.7, 1) : S; // 설명 화면의 배율
    const base = stack || !on ? W : small ? Math.round(W / 2) : Math.min(Math.ceil(A4 * S) + 28, W * 0.62);
    vp.style.flex = stack ? '1 1 0px' : `0 0 ${base}px`;
    body.classList.toggle('r-short', !stack && H / Z < 640);
    if (on && !stack) {
      side.style.zoom = Z;
      side.style.width = `${Math.min((big ? W : W - base) / Z, big ? Infinity : 874)}px`;
      side.style.height = `${H / Z}px`;
      ws.style.justifyContent = 'center';
    } else side.style.width = side.style.height = side.style.zoom = '';
    kit.resize();
    draw();
  }
  const relay = () => {
    grid();
    return small ? keep(layout) : layout();
  };
  // 글꼴 다듬기를 끈 윈도인지: 글자 크기와 폭이 정수 픽셀로 반올림되면 글자 사이로 되돌린다(report.css의 .r-grid). 배율이 바뀌면 다시 본다
  let dots = 0;
  const LOOSE = '.r-cp,.r-un,.r-app,.r-g'; // 고칠 수 없는 글이 이어지는 줄
  // 글에서 숫자의 몫과 쉼표처럼 좁은 기호의 몫. 한글과 어긋나는 양이 달라 따로 되돌린다.
  // 표에서 낱말 하나가 넉넉히 들어가는 칸은 줄이 바뀔 일이 없으니 그대로 둔다. 되돌리면 1px씩 당겨진 숫자가 붙어 보인다
  function digits(t) {
    const own = (x) => (x.nodeType === 3 ? x.data : x !== t && x.matches?.(t.matches(LOOSE) ? 'b,[data-dk-text],.r-w' : '.r-w') ? '' : [...x.childNodes].map(own).join(''));
    const share = (e, text) => {
      const all = [...text.replace(/\s/g, '')].map((c) => emOf(c.codePointAt(0)) ?? 1);
      const part = (from, to) => (all.filter((w) => w >= from && w < to).length / (all.length || 1)).toFixed(3);
      e.style.setProperty('--u-d', part(0.47, 0.7));
      e.style.setProperty('--u-s', part(0, 0.47));
    };
    // 이미 따로 묶인 어절(.r-w)에는 숫자와 기호가 몰려 있다. 그 어절의 몫을 따로 두면 줄마다 더 맞는다
    share(t, own(t));
    $$('.r-w', t).forEach((e) => share(e, e.textContent));
    const text = t.textContent.trim();
    const c = t.closest('.r-tb td,.r-tb th');
    const col = c?.closest('table').querySelectorAll('col')[c.cellIndex];
    const room = col ? ((parseFloat(col.style.width) / 100) * 642 - 12) / 16 : 0; // 보이지 않는 쪽의 칸은 잴 수 없어 열 폭으로 셈한다
    if (text && !/\s/.test(text) && emWidth(text) * 1.15 < room) t.style.setProperty('--u-k', 0);
    else t.style.removeProperty('--u-k');
  }
  function grid() {
    if (dots === devicePixelRatio) return;
    dots = devicePixelRatio;
    const em = emOf(0xac00);
    const t = el('span', '', '가'.repeat(64));
    t.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;letter-spacing:0;font:400 16px ${FONT}`;
    body.append(t);
    const seen = [14.5, 16, 17.3].map((z) => {
      t.style.fontSize = `${z}px`;
      return [z, t.getBoundingClientRect().width / 64];
    });
    t.remove();
    // 브라우저가 휴대폰 화면을 흉내 낼 때는 화면 배율이 3이어도 글자는 1px 단위로 반올림된다
    const unit = [dots, 1].find((u) => seen.every(([z, w]) => Math.abs(w - Math.round(em * Math.round(z * u)) / u) < 0.02));
    const on = !!unit && seen.some(([z, w]) => Math.abs(w - em * z) > 0.02);
    body.classList.toggle('r-grid', on);
    if (!on) return;
    root.style.setProperty('--r-dpr', unit);
    shares();
  }
  const shares = () => $$(`[data-dk-text],.r-tb td,.r-tb th,${LOOSE}`, main).forEach(digits);
  kit.ext.fit = () => S;
  let quick = 0;
  addEventListener('resize', () => {
    vp.style.transition = 'none';
    clearTimeout(quick);
    quick = setTimeout(() => (vp.style.transition = ''), 200);
    relay();
  });
  new ResizeObserver(() => P.on || draw()).observe(film);
  new ResizeObserver(() => `${bar.offsetHeight}px` !== root.style.getPropertyValue('--r-bar') && !bar.classList.contains('r-open') && layout()).observe(bar);
  // 화면형과 서면형은 쪽이 다르게 나뉜다. 지금 보이는 첫 항목을 다른 모습에서 찾아 같은 자리로 간다
  let left0 = null; // 되돌아올 때 쓸, 떠난 자리
  const sortOf = (p) => ['r-cover', 'r-tocp', 'r-attp'].find((c) => $(`.${c}`, p)) || 'body';
  function setView(v) {
    const now = kit.state();
    if (now.view === v) return;
    const was = {v: now.view, i: now.index, top: vp.scrollTop};
    if (left0 && left0.v === v && left0.at === now.index && Math.abs(left0.atTop - vp.scrollTop) < 3) {
      kit.go(left0.i);
      vp.scrollTop = left0.top;
    } else {
      const sort = sortOf(kit.pages[now.index]);
      const list = kit.pages.map((p, i) => i).filter((i) => kit.pages[i].dataset.dkView === v);
      const pool = list.filter((i) => sortOf(kit.pages[i]) === sort);
      const spots = (p) => $$('[data-p]', p).filter((e) => !e.closest('.r-toc,thead'));
      const find = (e) => {
        for (const q of [`[data-p="${CSS.escape(e.dataset.p)}"][data-k="${CSS.escape(e.dataset.k || '')}"]`, `[data-p="${CSS.escape(e.dataset.p)}"]`]) for (const i of pool) {
          const to = $$(q, kit.pages[i]).find((x) => !x.closest('.r-toc,thead'));
          if (to) return [i, to];
        }
      };
      const edge = vp.getBoundingClientRect().top + 8;
      const here = spots(kit.pages[now.index]);
      const seen = here.filter((e) => e.getBoundingClientRect().bottom > edge);
      let hit = null;
      for (const e of [...seen, ...here.reverse()]) if ((hit = find(e))) break;
      // 붙임 목록만 남은 쪽처럼 짝이 없으면 앞쪽의 마지막 항목을 따라간다
      for (let i = now.index - 1; !hit && kit.pages[i]?.dataset.dkView === now.view && sortOf(kit.pages[i]) === sort; i--) for (const e of spots(kit.pages[i]).reverse()) if ((hit = find(e))) break;
      kit.go(hit?.[0] ?? pool[0] ?? list[0]);
      if (hit && was.top > 4) {
        const [r, box] = [hit[1].getBoundingClientRect(), vp.getBoundingClientRect()];
        if (r.top < box.top || r.bottom > box.bottom - 40) vp.scrollTop += r.top - box.top - 90;
      }
    }
    left0 = {...was, at: kit.state().index, atTop: vp.scrollTop};
  }
  kit.ext.viewChanged = (v) => {
    close();
    $('#r-v-screen').setAttribute('aria-pressed', String(v === 'screen'));
    $('#r-v-paper').setAttribute('aria-pressed', String(v === 'paper'));
    layout();
  };
  left.addEventListener('click', (e) => e.target.dataset.v && setView(e.target.dataset.v));

  // ── 작은 창 ──
  let pop = null;
  function pops(button, box) {
    if (pop) {
      pop[1].remove();
      pop[0].setAttribute('aria-expanded', 'false');
    }
    const same = pop && pop[0] === button;
    pop = null;
    if (!button || same) return;
    pop = [button, box];
    button.setAttribute('aria-expanded', 'true');
    body.append(box);
    const r = button.getBoundingClientRect();
    box.style.top = `${r.bottom + 6}px`;
    box.style.left = `${clamp(r.right - 320, 8, Math.max(8, innerWidth - 328))}px`;
  }
  document.addEventListener('pointerdown', (e) => {
    if (pop && !pop[1].contains(e.target) && !pop[0].contains(e.target)) pops();
    if (!bar.contains(e.target) && !pop) moreOpen(false);
  });

  // ── 목소리 ──
  function voiceName() {
    $('#r-vn').textContent = sound.mode === 'rec' ? recName() : sound.mode === 'pc' && !sound.deaf ? HERE : '없음';
    autoName();
  }
  function autoName() {
    const all = model.cues.filter((c) => !c.skip);
    $('#r-auto').firstChild.data = heard < 0 ? '자동 보고 ' : '이어 듣기 ';
    $('#r-len').textContent = heard < 0 ? `${Math.max(1, Math.round(all.reduce((a, c) => a + c.dur + TAIL, 0) / 60))}분` : `${heard + 1}/${all.length}`;
  }
  function voiceRows() {
    const v = voices();
    const n = recorded().length;
    const row = (m, t, d, x = '') => `<label><input type="radio" name="r-vo" value="${m}"${sound.mode === m ? ' checked' : ''}${x}><span>${t}<small>${d}</small></span></label>`;
    // 키트 목소리는 사람이 녹음한 것이 아님을 밝힌다
    const ai = recorded().some((c) => c.voice.made === 'kit') ? 'AI로 만든 가상 목소리입니다. ' : '';
    return (n ? row('rec', esc(recName()), ai + (n < model.cues.length ? `설명 ${model.cues.length}개 가운데 ${n}개가 담겨 있습니다. 나머지는 ${HERE} 목소리로 읽습니다` : '이 파일에 담겨 있어 인터넷 없이 나옵니다')) : '')
      + row('pc', `${HERE} 목소리`, v.length ? `이 ${HERE}의 목소리로 읽습니다. 기기마다 다릅니다` : `이 ${HERE}에 한국어 목소리가 없습니다. 인터넷으로 읽는 목소리는 내용이 밖으로 나가서 쓰지 않습니다`, v.length ? '' : ' disabled')
      + (v.length > 1 ? `<select aria-label="${HERE} 목소리 고르기">${v.map((x) => `<option value="${esc(x.voiceURI)}"${x.voiceURI === sound.pc ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : '')
      + row('none', '소리 없이', '자막과 움직임만 봅니다')
      + '<hr><button type="button" class="r-row" data-r="files">직접 녹음한 음성 넣기<small>파일 이름을 설명 이름과 같게 하면 한꺼번에 넣을 수 있습니다</small></button>'
      + `<div class="r-recs">${model.cues.map((c) => `<span>${esc(c.id)}<small>${c.voice && audioEl(c.id) ? (fresh(c) ? esc(c.voice.name) : '다시 합성 필요') : '없음'}</small></span><button type="button" data-put="${esc(c.id)}" aria-label="${esc(c.id)} 음성 넣기">넣기</button><button type="button" data-del="${esc(c.id)}" aria-label="${esc(c.id)} 음성 빼기"${c.voice ? '' : ' disabled'}>빼기</button>`).join('')}</div>`;
  }
  const voiceBox = el('div', 'dk-ui r-pop');
  const picker = el('input', 'dk-ui');
  picker.type = 'file';
  picker.accept = 'audio/*,.m4a,.mp3,.wav';
  picker.hidden = true;
  body.append(picker);
  let putTo = null;
  const paintVoices = () => {
    voiceBox.innerHTML = voiceRows();
    voiceName();
  };
  $('#r-voice').addEventListener('click', () => {
    paintVoices();
    pops($('#r-voice'), voiceBox);
  });
  voiceBox.addEventListener('change', (e) => {
    const on = P.on;
    Object.assign(rec, {way: 'tag', fell: false, dead: false}); // 담긴 목소리를 다시 고르면 처음 길부터 다시 해 본다
    if (e.target.tagName === 'SELECT') {
      sound.pc = e.target.value;
      sound.mode = 'pc';
    } else sound.mode = e.target.value;
    try {
      localStorage.setItem(HEAR, JSON.stringify(sound));
    } catch {}
    const pick = e.target.tagName === 'SELECT' ? 'select' : `input[value=${sound.mode}]`;
    paintVoices();
    $(pick, voiceBox)?.focus(); // 목록을 다시 그려도 고르던 자리에 머문다
    if (on) {
      hush();
      P.on = false;
      play();
    }
  });
  voiceBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.del) {
      const c = cueOf(b.dataset.del);
      pause();
      delete c.voice;
      forget(c.id);
      audioEl(c.id)?.remove();
      estimate(c);
      if (!recorded().length && sound.mode === 'rec') sound.mode = 'pc';
      kit.touch(dataEl);
      return paintVoices();
    }
    putTo = b.dataset.put || null;
    picker.multiple = !putTo;
    picker.value = '';
    picker.click();
  });
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => pop && pop[1] === voiceBox && paintVoices());
  const BIG = 6 * 1024 * 1024;
  const unsaved = new Set(); // 이번에 넣은 음성. 커서 임시 저장에는 담지 못한다
  // 되살릴 때 파일에 든 음성이 그때 넣은 것인지 견줄 표시. 저장했으면 같고, 저장하지 않았으면 없거나 예전 음성이다
  const voiceMark = (id) => {
    const t = audioEl(id)?.textContent.trim() || '';
    return `${t.length}:${t.slice(-48)}`;
  };
  async function putAudio(c, file, name = '직접 녹음') {
    if (file.size > BIG) throw new Error(`${file.name} 파일이 6MB를 넘습니다. m4a나 mp3로 바꿔 넣어 주세요`);
    const raw = new Uint8Array(await file.arrayBuffer());
    const ac = new AudioContext();
    let pcm;
    try {
      pcm = await ac.decodeAudioData(raw.slice().buffer);
    } catch {
      throw new Error(`${file.name} 파일을 읽지 못했습니다. m4a, mp3, wav 파일인지 확인해 주세요`);
    } finally {
      ac.close();
    }
    const mono = pcm.getChannelData(0);
    const r = align(c.say, loudness(mono, pcm.sampleRate));
    let s = '';
    for (let i = 0; i < raw.length; i += 32768) s += String.fromCharCode(...raw.subarray(i, i + 32768));
    let e = audioEl(c.id);
    if (!e) {
      e = document.createElement('div');
      e.dataset.dkAudio = c.id;
      e.hidden = true;
      dataEl.after(e);
    }
    e.textContent = btoa(s);
    forget(c.id);
    const type = file.type || {m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav'}[file.name.split('.').pop().toLowerCase()] || 'audio/mp4';
    c.voice = {name, say: c.say, dur: r.dur, at: r.at, mime: type.replace('x-m4a', 'mp4')};
    unsaved.add(c.id);
    estimate(c);
  }
  const plainName = (s) => s.normalize('NFC').replace(/\.[^.]+$/, '').replace(/\s/g, '');
  // 설명 이름과 같은 파일. voice --script가 앞에 붙인 순서(01_)는 떼고 견준다
  const cueFor = (file) => {
    const n = plainName(file);
    const is = (t) => model.cues.find((c) => c.id.normalize('NFC').replace(/\s/g, '') === t);
    return is(n) || is(n.replace(/^\d+[._-]+/, ''));
  };
  picker.addEventListener('change', async () => {
    const files = [...picker.files];
    if (!files.length) return;
    pause();
    let n = 0;
    const lost = [];
    const bad = [];
    for (const f of files) {
      const c = putTo ? cueOf(putTo) : cueFor(f.name);
      if (!c) {
        lost.push(f.name);
        continue;
      }
      try {
        await putAudio(c, f);
        n++;
      } catch (e) {
        bad.push(e.message);
      }
    }
    const why = [...bad, lost.length && n + bad.length ? `이름이 맞지 않아 넣지 못한 파일: ${lost.join(', ')}` : ''].filter(Boolean).join('. ');
    if (n) {
      sound.mode = 'rec';
      kit.touch(dataEl);
      toast(`설명 ${n}개에 음성을 넣었습니다. ${why || '저장하면 파일에 담깁니다.'}`, why ? 9000 : 6000);
    } else if (why) toast(why, 9000);
    else if (lost.length) toast(`설명 이름과 같은 파일이 없습니다. 이름은 ${model.cues.map((c) => c.id).join(', ')} 입니다.`, 8000);
    if (pop && pop[1] === voiceBox) paintVoices();
    else voiceName();
  });

  // ── 결정 기록 ──
  const DATE = () => {
    const d = new Date();
    return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
  };
  function decide() {
    if (side.dataset.mode === 'dec' && !side.hidden) return close();
    stopAll();
    from = $('#r-dec');
    const d = model.decision;
    const opts = d.options.length ? d.options : defaultOptions(model);
    const known = opts.includes(d.pick);
    open('dec', [], -1, '결정 기록');
    const radio = (v, t, on) => `<label><input type="radio" name="r-pick" value="${esc(v)}"${on ? ' checked' : ''}><span>${t}</span></label>`;
    film.innerHTML = `<div class="r-form"><fieldset><legend>${esc(d.ask || '무엇으로 정했습니까')}</legend>${opts.map((o) => radio(o, esc(o), o === d.pick)).join('')}${radio('', `<input type="text" class="r-own" aria-label="다른 결정" placeholder="다른 결정을 적습니다" value="${esc(known ? '' : d.pick)}">`, !!d.pick && !known)}</fieldset>
<label>조건이나 지시<textarea class="r-cond" rows="3" placeholder="예: 희망률을 해마다 조사해 다시 보고">${esc(d.cond)}</textarea></label>
<div class="r-two"><label>날짜<input type="text" class="r-date" value="${esc(d.date || DATE())}"></label><label>정한 사람<input type="text" class="r-who" value="${esc(d.who)}" placeholder="직위와 이름"></label></div>
<p>기록하면 보고서 끝에 결정이 적히고, 저장한 파일과 인쇄본, 한글 파일에 함께 남습니다.</p>
<div class="r-chips"><button type="button" class="r-p" data-a="record">기록</button>${d.pick ? '<button type="button" data-a="erase">기록 지우기</button>' : ''}</div></div>`;
    $('.r-own', film).addEventListener('input', (e) => ($$('[name=r-pick]', film).pop().checked = !!e.target.value || $$('[name=r-pick]', film).pop().checked));
    panel();
  }
  function record() {
    const box = $$('[name=r-pick]', film).find((r) => r.checked);
    const pick = box ? box.value || $('.r-own', film).value.trim() : '';
    if (!pick) return toast('정한 안을 고르거나 적어 주세요.');
    Object.assign(model.decision, {pick, cond: $('.r-cond', film).value.replace(/\s+/g, ' ').trim(), date: $('.r-date', film).value.trim(), who: $('.r-who', film).value.trim()});
    signed();
    close();
    toast('결정을 기록했습니다. 저장하면 파일에 남습니다.');
  }
  function erase() {
    Object.assign(model.decision, {pick: '', cond: '', date: '', who: ''});
    signed();
    close();
    toast('결정 기록을 지웠습니다.');
  }
  function signed() {
    const d = model.decision;
    const text = decisionText(d);
    $$('[data-r=dec]', main).forEach((e) => {
      e.hidden = !text;
      $('span', e).textContent = text;
      $('em', e).textContent = decisionSign(d);
      kit.touch(e);
    });
    decName();
    later();
  }
  const decName = () => ($('#r-dec').textContent = model.decision.pick ? '결정 기록됨' : '결정 기록');
  $('#r-dec').addEventListener('click', decide);

  // ── 고치기: 화면의 글이 정본이고, 모델은 그 글을 읽어 온다 ──
  const cellAt = (id) => $(`[data-dk-text][data-c="${CSS.escape(id)}"]`, main);
  const textAt = (id, k) => $(`[data-dk-text][data-p="${CSS.escape(id)}"][data-k="${CSS.escape(k)}"]`, main);
  let off = [];
  const spotOf = (o) => (o.k ? `[data-dk-text][data-p="${CSS.escape(o.id)}"][data-k=${o.k}]` : o.cell ? `[data-dk-text][data-c="${CSS.escape(o.cell)}"]` : o.id ? `[data-dk-text][data-p="${CSS.escape(o.id)}"]` : 'no-spot');
  // 어긋난 까닭이 여럿이어도 고칠 자리는 하나다. 자리마다 한 번만 센다
  function spotsOff(bad) {
    const out = new Map();
    for (const o of [...bad.filter((x) => x.from), ...bad.filter((x) => !x.from)]) {
      if (o.id && !o.k && !o.cell && !o.cue && (out.has(`${o.id}|s`) || out.has(`${o.id}|w`))) continue;
      const key = o.cue ? `cue|${o.cue}` : o.cell ? `cell|${o.cell}` : o.id ? `${o.id}|${o.k || ''}` : o.m;
      if (!out.has(key)) out.set(key, o);
    }
    return [...out.values()];
  }
  function pull() {
    const signedAs = decisionText(model.decision);
    overlay(model, (id, k) => {
      const e = textAt(id, k);
      return e ? mdOf(e) : null;
    }, (id) => {
      const e = cellAt(id);
      return e ? mdOf(e) : null;
    });
    model.cues.forEach((c) => c.spec['바꿀값'] && (c.spec.edge = knobOf(c.spec, {...src, st: {}})?.edge() ?? NaN));
    if (decisionText(model.decision) !== signedAs) signed(); // 안의 이름을 고치면 결정 기록의 이름도 따라간다
    try {
      off = spotsOff(reconcile(model).bad);
    } catch (e) {
      console.error(e);
      off = [{m: '숫자를 맞춰 보지 못했습니다. 방금 고친 표를 확인해 주세요'}];
    }
    $$('.r-off', main).forEach((e) => e.classList.remove('r-off'));
    for (const o of off) $$(spotOf(o), main).forEach((e) => e.classList.add('r-off'));
    const m = $('#r-match');
    m.hidden = !off.length;
    m.textContent = `숫자 ${off.length}곳 다름`;
  }
  // 본문에 든 도식은 표를 고치면 따라 바뀐다
  const figs = () => owners().filter((x) => x.t === 'fig');
  const figOf = (f, e) => {
    const H = Number(/viewBox="0 0 \d+ (\d+)"/.exec(e.innerHTML)?.[1]) || 300; // 화면형과 서면형의 높이가 다르다
    return svg(paint(f.spec, {...src, w: wide, p: () => 1, gap: () => 1, has: () => false, W: WIDE, H, done: true, still: true, st: {}}), H, f.title);
  };
  function redraw() {
    for (const f of figs()) $$(`[data-f="${CSS.escape(f.id)}"] .r-pic`, main).forEach((e) => (e.innerHTML = figOf(f, e)));
  }
  // 짜임이 같으면 글자만 바꾼다. 마디를 새로 만들면 그 칸에서 고친 일을 ⌘Z로 되돌릴 수 없다
  function mirror(to, from) {
    const pairs = [];
    const same = (a, b) => a.nodeName === b.nodeName && a.childNodes.length === b.childNodes.length && (a.nodeType === 3 ? pairs.push([a, b]) > 0 : [...a.childNodes].every((x, i) => same(x, b.childNodes[i])) && (a === to || a.cloneNode().isEqualNode(b.cloneNode())));
    if (!same(to, from)) return void (to.innerHTML = from.innerHTML);
    pairs.forEach(([a, b]) => a.data !== b.data && (a.data = b.data));
  }
  // 어절을 지키는 묶음(keep.mjs)은 고치는 동안 풀어만 두고, 편집을 마치거나 저장할 때 다시 묶는다. 고치는 중에 마디를 새로 만들면 ⌘Z가 끊긴다
  const roomOf = (t) => {
    if (t.dataset.p === 'title') return 16;
    const c = t.closest('th,td');
    return !c ? 28 : c.clientWidth ? (c.clientWidth - 12) / parseFloat(getComputedStyle(c).fontSize) : 0;
  };
  function loosen(t, room) {
    t.dataset.room = room.toFixed(2);
    $$('.r-w,.r-x', t).forEach((e) => {
      const s = e.textContent;
      if (e.matches('.r-x') ? s.length === 1 : !/[^\S\u00a0]/.test(glue(s, room)) && emWidth(s) <= room) return;
      e.removeAttribute('class');
      e.removeAttribute('style');
    });
  }
  const tie = (top) => $$('[data-room]', top).forEach((t) => {
    t.innerHTML = keepWords(t.innerHTML, Number(t.dataset.room));
    t.removeAttribute('data-room');
    if (body.classList.contains('r-grid')) digits(t);
  });
  let over = [];
  let wait = 0;
  const later = () => {
    clearTimeout(wait);
    wait = setTimeout(() => {
      over = overPrint();
      kit.showStatus();
    }, 250);
  };
  document.addEventListener('input', (e) => {
    const c = cueOf(e.target.dataset?.cue);
    if (c) {
      recap(c, e.target.textContent.replace(/\s+/g, ' ').trim());
      refresh(model, c);
      if (e.target === capT) $('.r-stale', side).hidden = !c.voice || fresh(c);
      pull();
      kit.touch(dataEl);
      voiceName();
      return;
    }
    const t = e.target.closest?.('[data-dk-text]') || (e.target.nodeType === 1 && $('[data-dk-text]', e.target));
    if (!t || !main.contains(t)) return;
    const room = roomOf(t) || 28;
    loosen(t, room);
    // 표의 칸과 제목은 화면형과 서면형에 함께 있다. 한쪽을 고치면 다른 쪽도 바뀐다
    const twins = t.dataset.c ? `[data-c="${CSS.escape(t.dataset.c)}"]` : t.dataset.k === '*' ? `[data-p="${CSS.escape(t.dataset.p)}"][data-k="*"]` : '';
    if (twins) $$(twins, main).forEach((o) => {
      if (o === t) return;
      mirror(o, t);
      loosen(o, roomOf(o) || room);
      kit.touch(o);
    });
    // 제목을 고치면 화면과 서면의 쪽 이름, 창 제목도 바꾼다
    if (t.dataset.k === '*' && (t.dataset.p === 'title' || model.atts.some((a) => a.id === t.dataset.p))) kit.pages.forEach((p, i) => {
      if (!$(`[data-dk-text][data-p="${CSS.escape(t.dataset.p)}"][data-k="*"]:not(.r-toc *)`, p)) return;
      const name = t.textContent.replace(/\s+/g, ' ').trim();
      const whole = t.dataset.p === 'title';
      kit.rename(i, `${whole ? '' : '붙임: '}${name}${p.dataset.dkView === 'paper' ? ' (서면)' : ''}`, whole ? name : '');
    });
    pull();
    redraw();
    later();
    if (!side.hidden && P.list.length) {
      panel();
      draw();
    }
  });
  let offAt = 0;
  function showOff() {
    if (!off.length) return;
    if (!editing) kit.setEditing(true);
    const o = off[offAt++ % off.length];
    toast(o.m, 8000);
    if (o.cue) {
      stopAll();
      open('badge', [o.cue], badgeOfCue(o.cue));
      P.rest = true;
      panel();
      draw();
      capT.focus();
      return;
    }
    const e = $$(spotOf(o), main).find((x) => x.closest('.dk-page').dataset.dkView === view()) || $(spotOf(o), main);
    if (!e) return;
    kit.go(kit.pages.indexOf(e.closest('.dk-page')));
    e.focus();
    e.scrollIntoView({block: 'center'});
  }
  $('#r-match').addEventListener('click', showOff);
  kit.ext.sure = async (what) => {
    if (!off.length) return true;
    const act = await kit.askModal(`숫자가 다른 곳이 ${off.length}곳 있습니다. 그래도 ${what}?`, [['go', '그대로 하기'], ['see', '다른 곳 보기'], ['cancel', '취소']]);
    if (act === 'see') showOff();
    return act === 'go';
  };
  // 두 번 눌러 고치기. 본문은 kit.js가 맡고, 자막은 여기서 켠다. 자동 설명을 멈추려고 두 번 누른 것은 멈추기만 한다
  kit.ext.busy = () => performance.now() - hushed < 700;
  side.addEventListener('dblclick', (e) => {
    if (editing || P.on || capT === capV || !capT.contains(e.target) || matchMedia('(pointer:coarse)').matches) return;
    kit.setEditing(true);
    setTimeout(() => capT.focus()); // 편집이 켜진 것을 아래 감시가 알아챈 뒤
  });
  new MutationObserver(() => {
    const on = body.classList.contains('dk-editing');
    if (on === editing) return;
    editing = on;
    if (on) {
      stopAll();
      if (P.mode === 'sheet') close();
    } else tie(main);
    if (!side.hidden && P.list.length) {
      if (on) P.rest = true;
      panel();
      draw();
    }
  }).observe(body, {attributes: true, attributeFilter: ['class']});

  // ── 인쇄하면 한 쪽을 넘는지: 인쇄 치수를 입힌 사본의 높이를 잰다 ──
  function overPrint() {
    const box = el('div', '');
    box.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden';
    body.append(box);
    const limit = (296.5 * 96) / 25.4;
    const out = [];
    const TIGHT = ['r-tight1', 'r-tight2', 'r-tight3'];
    kit.pages.forEach((p, i) => {
      const doc = $('.r-doc', p);
      const paper = p.dataset.dkView === 'paper';
      const c = doc.cloneNode(true);
      c.classList.remove(...TIGHT, 'r-over');
      c.classList.add('r-asprint');
      if (paper) c.style.cssText = 'width:210mm;height:auto';
      box.replaceChildren(c);
      const h = () => Math.round(c.getBoundingClientRect().height - limit);
      let px = h();
      let short = px; // 줄 간격을 줄이고도 모자란 높이. 알릴 때는 이 값을 쓴다. 줄이기 전 값을 알리면 멀쩡한 문장까지 덜어 내게 된다
      // 결정 기록 한 줄이 더해져 넘치는 만큼은 줄 간격을 조금 줄여 한 장에 담는다
      const fit = px > 1 && $('[data-r=dec]:not([hidden])', c) ? TIGHT.find((k) => {
        c.classList.remove(...TIGHT);
        c.classList.add(k);
        short = Math.min(short, h());
        return short <= 1;
      }) : '';
      if (fit) px = 0;
      doc.classList.remove(...TIGHT);
      if (fit) doc.classList.add(fit);
      doc.classList.toggle('r-over', px > 20); // 그보다 적으면 아래 여백이 줄 뿐 글은 잘리지 않는다. 늘리면 거의 빈 종이가 한 장 더 나온다
      if (px > 1) out.push({i, px: short});
    });
    box.remove();
    return out;
  }
  kit.ext.overPrint = overPrint;

  // ── 저장: 자료와 음성을 지금 상태로 적는다 ──
  const lean = ({rows, edge, ...s}) => s;
  function snapshot() {
    const {errors, was, ...m} = structuredClone(model);
    const left = pending(model); // 고친 칸의 옛 값은 아직 맞지 않는 곳이 있을 때만 남긴다
    if (left) m.was = left;
    [...m.chapters.flatMap((c) => c.sections.flatMap((s) => s.items)), ...m.atts.flatMap((a) => a.items)].forEach((x) => {
      if (x.t === 'fig') x.spec = lean(x.spec);
      if (!x.why?.length) delete x.why;
    });
    m.cues = m.cues.map((c) => ({id: c.id, title: c.title, spec: lean(c.spec), rows: c.rows, capRaw: c.capRaw, ...(c.sayRaw ? {sayRaw: c.sayRaw} : {}), ...(c.noFig ? {noFig: 1} : {}), ...(c.skip ? {skip: 1} : {}), ...(c.voice ? {voice: c.voice} : {})}));
    return m;
  }
  const json = () => JSON.stringify(snapshot()).replace(/</g, '\\u003c');
  kit.ext.strip = (top) => {
    tie(top);
    ['r-hot', 'r-warm', 'r-seen', 'r-off', 'r-over', 'r-tight1', 'r-tight2', 'r-tight3'].forEach((c) => $$(`.${c}`, top).forEach((e) => e.classList.remove(c)));
    $$('[data-w]', top).forEach((e) => e.removeAttribute('data-w'));
    $$('[style*="--u-d:"]', top).forEach((e) => {
      for (const v of ['d', 's', 'k']) e.style.removeProperty(`--u-${v}`);
      if (!e.getAttribute('style')) e.removeAttribute('style');
    });
    $$('.r-bd', top).forEach((e) => e.setAttribute('aria-expanded', 'false'));
  };
  kit.ext.clean = (copy) => {
    $('#dk-report-data', copy).textContent = json();
    [$('#dk-viewport', copy), $('#dk-workspace', copy), copy].forEach((e) => e.removeAttribute('style'));
  };
  kit.ext.text = () => json();
  kit.ext.draft = () => ({cues: model.cues.map((c) => ({id: c.id, capRaw: c.capRaw, sayRaw: c.sayRaw})), decision: model.decision, was: model.was, recs: [...unsaved].map((id) => [id, voiceMark(id)])});
  kit.ext.restore = (more) => {
    if (body.classList.contains('r-grid')) shares(); // 되살린 쪽은 글이 새로 들어와 몫이 없다
    if (!more) return;
    (more.cues || []).forEach((d) => {
      const c = cueOf(d.id);
      if (!c) return;
      c.capRaw = d.capRaw;
      if (d.sayRaw) c.sayRaw = d.sayRaw;
      else delete c.sayRaw;
      refresh(model, c);
    });
    if (more.decision) Object.assign(model.decision, more.decision);
    if (more.was) model.was = more.was;
    const gone = (more.recs || []).filter(([id, mark]) => voiceMark(id) !== mark).map(([id]) => id);
    if (gone.length) toast(`넣었던 음성 ${gone.length}개(${gone.join(', ')})는 임시 저장에 담기지 않습니다.${gone.some((id) => audioEl(id)) ? ' 지금은 바꾸기 전 음성이 나옵니다.' : ''} 파일을 다시 넣어 주세요.`, 9000);
    pull();
    redraw();
    signed();
    voiceName();
  };
  // PDF 이름도 한글 파일처럼 보고서 제목으로 짓는다
  kit.ext.printName = () => fileName(view() === 'paper' ? '(서면)' : '');
  kit.ext.status = () => {
    body.classList.toggle('r-dirty', kit.state().dirty);
    return over.length ? `⚠ 인쇄하면 ${over.map((o) => (kit.pages[o.i].dataset.dkView === 'paper' ? '서면 ' : '') + (kit.pages.filter((p) => p.dataset.dkView === kit.pages[o.i].dataset.dkView).indexOf(kit.pages[o.i]) + 1)).join('·')}쪽이 한 장을 ${Math.max(...over.map((o) => o.px))}px 넘음` : '';
  };

  // ── 내보내기 ──
  const expBox = el('div', 'dk-ui r-pop', '<button type="button" class="r-row" data-x="pdf">PDF로 저장<small>지금 보는 모습 그대로. 인쇄 창에서 PDF를 고릅니다</small></button><button type="button" class="r-row" data-x="hwpx">한글 파일로 저장<small>HWPX. 지금 보는 모습의 번호와 표로 만듭니다</small></button>');
  $('#r-exp').addEventListener('click', () => pops($('#r-exp'), expBox));
  const fileName = (x) => `${model.title.replace(/[\\/:*?"<>|]/g, '').trim()}${x}`;
  function give(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  // 본문의 도식을 그림(PNG)으로 바꾼다. 글꼴은 문서에 담긴 것을 그림 안에 함께 넣는다
  async function picture(f, v) {
    const pic = $(`.dk-page[data-dk-view=${v}] [data-f="${CSS.escape(f.id)}"] .r-pic svg`, main).cloneNode(true);
    const {width: w, height: h} = pic.viewBox.baseVal;
    const k = 2;
    const css = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    css.textContent = $('#dk-font-style').textContent;
    pic.prepend(css);
    pic.setAttribute('width', w * k);
    pic.setAttribute('height', h * k);
    pic.style.fontFamily = getComputedStyle($('.r-pic svg', main)).fontFamily;
    const im = new Image();
    im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(pic))}`;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = w * k;
    c.height = h * k;
    const g = c.getContext('2d');
    const put = () => {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
    };
    put();
    await new Promise((r) => setTimeout(r, 80)); // 그림 안의 글꼴은 한 박자 늦게 준비되기도 한다
    put();
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }
  let maker = null;
  async function hwpx(v = view()) {
    if (!maker) {
      const zip = new Blob([bytes($('#dk-report-hwpx').textContent)]).stream().pipeThrough(new DecompressionStream('gzip'));
      // 항목의 이름표(id)가 process, module 같으면 브라우저가 그 칸을 전역 이름으로 만들어, 노드인지 살피는 코드가 헷갈려 멈춘다. 그 이름들을 가리고 돌린다
      new Function('process', 'Buffer', 'module', 'exports', 'require', 'define', 'global', await new Response(zip).text())();
      maker = globalThis.DocKitHwpx;
    }
    pull();
    const pics = {};
    for (const f of figs()) pics[f.id] = await picture(f, v);
    // 화면에서 새 쪽을 여는 장, 절, 항목은 한글 파일에서도 새 쪽을 연다. 두 쪽에 걸친 표는 한글이 이어 준다
    const tables = [];
    const starts = $$(`.dk-page[data-dk-view=${v}] .r-doc`, main).map((d) => {
      const e = d.firstElementChild;
      const t = e?.matches('.r-un,.r-cp') ? e.nextElementSibling : e;
      const old = t?.dataset.t && tables.includes(t.dataset.t);
      tables.push(...$$('table[data-t]', d).map((x) => x.dataset.t));
      return !t || old ? '' : t.dataset.t || t.dataset.f || t.dataset.a || (t.id || '').replace(/^w-/, '');
    }).filter(Boolean);
    // 줄 간격과 들여쓰기, 표의 열 폭도 지금 화면의 값을 쓴다
    const css = getComputedStyle($(`.dk-page[data-dk-view=${v}] .r-doc`, main));
    const vars = Object.fromEntries(Object.keys(valuesOf(v === 'paper')).map((k) => [k, parseFloat(css.getPropertyValue(`--${k}`))]).filter(([, n]) => n >= 0));
    const cols = Object.fromEntries($$(`.dk-page[data-dk-view=${v}] table[data-t]`, main).map((t) => [t.dataset.t, [...t.querySelectorAll('col')].map((c) => parseFloat(c.style.width))]));
    // 쪽 끝에 맞추느라 칸 여백을 줄인 표
    const cells = Object.fromEntries($$(`.dk-page[data-dk-view=${v}] table[data-t]`, main).filter((t) => t.style.getPropertyValue('--cell')).map((t) => [t.dataset.t, parseFloat(t.style.getPropertyValue('--cell'))]));
    // 두 쪽에 걸친 표가 끊긴 줄. 첫 쪽부터 센 본문 줄의 수
    const cuts = {};
    for (const t of $$(`.dk-page[data-dk-view=${v}] table[data-t]`, main)) (cuts[t.dataset.t] ||= []).push((cuts[t.dataset.t].at(-1) || 0) + $$('tbody tr', t).length);
    return maker.make(snapshot(), v, pics, {starts, vars, cols, cells, cuts, deep: v !== 'paper' || !!$('.dk-page[data-dk-view=paper] .r-t2', main)});
  }
  expBox.addEventListener('click', async (e) => {
    const x = e.target.closest('button')?.dataset.x;
    if (!x) return;
    pops();
    pause();
    if (!(await kit.ext.sure(x === 'pdf' ? 'PDF로 저장할까요' : '한글 파일로 저장할까요'))) return;
    if (x === 'pdf') {
      over = overPrint();
      const cut = over.filter((o) => kit.pages[o.i].dataset.dkView === view());
      if (cut.length && (await kit.askModal(`${cut.map((o) => kit.state().shown.indexOf(o.i) + 1).join('·')}쪽이 종이 한 장을 ${Math.max(...cut.map((o) => o.px))}px 넘어 두 장으로 나뉩니다. 그래도 PDF로 저장할까요?`, [['go', '그대로 하기'], ['cancel', '취소']])) !== 'go') return;
      return $('#dk-pdf').click();
    }
    try {
      const u = await hwpx();
      give(new Blob([u], {type: 'application/hwp+zip'}), fileName(view() === 'paper' ? '(서면).hwpx' : '.hwpx'));
      toast('한글 파일을 내려받기 폴더에 저장했습니다.');
    } catch (err) {
      console.error(err);
      toast(`한글 파일을 만들지 못했습니다: ${err.message}`, 8000);
    }
  });
  window.addEventListener('beforeprint', () => pause());

  // ── 시작 ──
  decName();
  voiceName();
  pull();
  layout();
  document.fonts.ready.then(() => {
    grid();
    layout();
    over = overPrint();
    if (over.length) kit.showStatus();
  });
  window.dkReport = {model, P, st, sound, rec, go, play, pause, open, close, auto, draw, panel, hwpx, overPrint, putAudio, snapshot, off: () => off, ease: out3, seek: (i, t) => {
    Object.assign(P, {i, t, rest: false, tail: 0});
    still(false);
    panel();
    draw();
  }};
})();
