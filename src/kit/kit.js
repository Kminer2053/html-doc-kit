// html-doc-kit 뷰어·편집기. 문서 파일 끝에 실려 조작 막대를 만들고 글자·표·메모·그림을 고치게 한다.
// 조작 막대는 실행할 때 만들고 저장할 때 지운다. 편집 표시도 저장할 때 모두 지운다.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const doc = $('#dk-document');
  if (!doc) return;
  const pages = $$(':scope > .dk-page', doc);
  // 본문 안에 같은 이름의 클래스가 있어도 쪽은 #dk-document의 직접 자식만 친다
  const pageOf = (e) => {
    for (let n = e; n; n = n.parentElement) if (n.parentElement === doc && n.classList.contains('dk-page')) return n;
    return null;
  };
  const viewport = $('#dk-viewport');
  const root = document.documentElement;
  const docId = root.dataset.docId || 'doc';
  const docRev = root.dataset.docRev || '1';
  // 이름을 바꾼 사본은 문서 번호가 같다. 자리를 열쇠에 넣지 않으면 사본에서 쓰다 만 글이 원본에 섞이고, 서로 덮는다
  const DRAFT_DOC = 'dk-draft:' + docId + ':' + docRev;
  const DRAFT_KEY = DRAFT_DOC + ':' + location.pathname;
  // 이 파일에 이미 담긴 임시 저장들의 시각. 저장할 때 파일에 적어, 그 파일을 열었을 때 든 글을 저장하지 않은 글이라고 다시 묻지 않게 한다
  const included = new Set((root.dataset.docSaved || '').split(' ').map(Number).filter(Boolean));
  // 다른 사이트 안이나 새 탭에 글로만 띄운 문서(about:, blob:)는 주소에 파일 이름이 없다. 문서 제목으로 짓는다
  const NAMELESS = !/^(file|https?):$/.test(location.protocol);
  const FILE_NAME = (NAMELESS ? ($('title')?.textContent || '').replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 60) + '.html' : decodeURIComponent(location.pathname.split('/').pop() || '')).replace(/^\.html$/, '') || 'document.html';
  const FIELD = 'input,textarea,select,datalist'; // 문서 안 입력칸. 편집 칸이 아니라 브라우저가 그대로 다룬다
  const IMAGE_WAIT = 5000; // 응답 없는 그림·글꼴 하나 때문에 뷰어 준비가 끝없이 밀리지 않게 하는 상한(ms)
  const OVER_TOLERANCE = 3; // 처음 값보다 이만큼(px) 더 넘치거나 겹쳐야 경고한다
  const BIG_IMAGE = 200000; // 이보다 큰 새 그림은 임시 저장에 넣지 않는다(저장 공간이 모자라 글까지 못 남긴다)
  const MANY_HOSTS = 200; // 칸이 이보다 많은 쪽은 겹침을 재지 않는다(입력이 느려진다)
  const KEY = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl+'; // 도움말에는 이 기기의 단축키만 적는다
  const HINT_ON = '글자를 눌러 바로 고칩니다 · 그림은 끌어서 옮깁니다 · Esc 글자에서 나오기 · ' + KEY + 'S 저장 · ' + KEY + 'F 찾기 · ' + KEY + 'P 인쇄 · 글자 밖에서 ← → 이동 · N 메모 · R 연속 읽기 · F 전체화면 · E 편집 끄기';
  const HINT_LOW = '화면을 누르면 단추가 나옵니다 · 옆으로 밀면 쪽이 넘어갑니다';
  // 손가락으로 쓰는 기기. 두 번 누르기는 화면 확대와 겹쳐 쓰지 않는다
  const COARSE = matchMedia('(pointer:coarse)').matches;
  const HINT_OFF = COARSE ? "'편집'을 누르면 글자를 고칩니다 · 눕히면 더 크게 보입니다" : '글자를 두 번 누르면 고칠 수 있습니다 · ← → 이동 · Space 다음 · ' + KEY + 'F 찾기 · R 연속 읽기 · N 메모 · F 전체화면 · E 편집 켜기';

  const book = JSON.parse($('#dk-book').textContent || '{}');
  book.pages = book.pages || [];
  pages.forEach((p, i) => {
    const b = (book.pages[i] = book.pages[i] || {});
    b.id = b.id || String(i + 1).padStart(2, '0');
    b.title = b.title || '쪽 ' + (i + 1);
    b.notes = b.notes || '';
    b.key = b.key || '';
  });
  book.pages.length = pages.length;

  // 1.9.0 확장 자리: 의사결정 보고서 부품이 채운다. 일반 문서에서는 비어 있어 아래 갈래가 모두 지나간다
  // fit(쪽, 폭, 높이) 배율 · strip(요소) 저장 전 걷기 · clean(복제본) 자료 쓰기 · text() 쪽 밖 글자 · draft()/restore(값) 임시 저장 · sure() 저장 전 물음 · status() 상태 글자 · suffix() 인쇄 이름
  const ext = {};
  // 보기: 쪽에 data-dk-view가 있으면 같은 보기의 쪽끼리만 넘긴다(보고서의 화면용·서면용). 없는 문서는 모든 쪽이 한 보기다
  const viewOf = (p) => p.dataset.dkView || '';
  let view = pages[0] ? viewOf(pages[0]) : '';
  const inView = (i) => viewOf(pages[i]) === view;
  const viewPages = () => pages.map((p, i) => i).filter(inView);
  const pageNo = (i) => pages.slice(0, i + 1).filter((p) => viewOf(p) === viewOf(pages[i])).length;
  function near(d) {
    for (let i = index + d; pages[i]; i += d) if (inView(i)) return i;
    return index;
  }

  let index = 0;
  let reading = false;
  let notesOpen = false;
  let running = false;
  let started = 0;
  let stored = 0;
  let editing = false;
  let dirty = false;
  let saving = false;
  let modalOpen = false;
  let revision = 0;
  let fileHandle = null;
  let draftTimer = 0;
  let overTimer = 0;
  let scrollTimer = 0;
  let base = null;
  let lastOver = 0;
  let savedNote = '';
  let draftBroken = false;
  let savedRange = null;
  let pickedImage = null;
  let drag = null;
  let suppressClick = false;
  let fileStamp = 0; // 마지막으로 저장한 파일의 수정 시각
  let low = false; // 눕힌 휴대폰처럼 화면이 낮아 막대를 숨겼는지
  let textAfterPic = false; // 그림을 고친 뒤 글자를 고쳤는지(⌘Z를 어느 쪽에 줄지 가른다)
  const picUndo = [];
  const picRedo = [];
  const touched = new Set();
  const decoOf = new WeakMap();
  const overBy = pages.map(() => 0);

  // ── 조작 막대 ──
  const bar = document.createElement('nav');
  bar.className = 'dk-ui dk-controls';
  bar.setAttribute('aria-label', '문서 조작');
  bar.innerHTML =
    '<button id="dk-prev" aria-label="이전 쪽">←</button><button id="dk-next" aria-label="다음 쪽">→</button><span id="dk-position" aria-live="polite"></span>' +
    '<select id="dk-picker" aria-label="쪽 선택"></select><button id="dk-find" aria-pressed="false" title="찾기 (⌘F 또는 Ctrl+F)">찾기</button><button id="dk-read" aria-pressed="false">읽기 R</button><button id="dk-notes" aria-pressed="false">메모 N</button>' +
    '<button id="dk-full">전체화면 F</button><time id="dk-elapsed">00:00</time><button id="dk-start">시작</button><button id="dk-reset">초기화</button>' +
    '<button id="dk-edit" aria-pressed="false" title="글자 고치기 (E)">편집 E</button><button id="dk-save" title="저장 (⌘S 또는 Ctrl+S)">저장</button><button id="dk-print" title="인쇄 (⌘P 또는 Ctrl+P)">인쇄</button><button id="dk-pdf" title="PDF로 저장">PDF</button><span id="dk-status" aria-live="polite"></span>';
  document.body.prepend(bar);
  const foot = document.createElement('div');
  foot.className = 'dk-ui dk-foot';
  document.body.append(foot);
  // 문서 안 링크로 옮기기 전에 보던 곳들. trail[d]는 깊이 d+1로 옮기기 전 자리({i 쪽, top 스크롤}), landed[d]는 옮긴 뒤 자리
  const trail = [];
  const landed = [];
  let depth = 0;
  const backBtn = document.createElement('button');
  backBtn.className = 'dk-ui dk-back';
  backBtn.hidden = true;
  backBtn.title = '링크를 누르기 전 자리로 (Backspace 또는 Alt+←)';
  document.body.append(backBtn);
  const speaker = document.createElement('aside');
  speaker.className = 'dk-ui dk-speaker';
  speaker.hidden = true;
  speaker.innerHTML = '<h2 id="dk-note-title"></h2><div id="dk-note-meta"></div><div id="dk-note-key"></div><div id="dk-note-text"></div>';
  $('#dk-workspace').append(speaker);
  const status = $('#dk-status');
  const editBtn = $('#dk-edit');
  const picker = $('#dk-picker');
  const noteKey = $('#dk-note-key');
  const noteText = $('#dk-note-text');
  // 모습이 둘인 문서는 모습마다 1쪽부터 센다. 막대의 쪽수(8 / 27)와 목록의 번호가 같아야 한다
  const pageName = (i) => (pages[i].dataset.dkView ? String(pageNo(i)).padStart(2, '0') : book.pages[i].id) + ' · ' + book.pages[i].title;
  book.pages.forEach((p, i) => {
    const o = document.createElement('option');
    o.value = i;
    o.textContent = pageName(i);
    picker.append(o);
  });
  document.body.classList.add('dk-js');

  // ── 쪽 표시 ──
  const stamp = (t) => {
    t = Math.max(0, Math.floor(t));
    return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  };
  const pageWidth = (p) => parseFloat(getComputedStyle(p).getPropertyValue('--dk-w')) || 794;
  const pageHeight = (p) => parseFloat(getComputedStyle(p).getPropertyValue('--dk-h')) || 0;
  // 브라우저는 줄여 그린 글자가 정해진 크기(사파리 9px, 크롬 6px)보다 작아지면 글자만 도로 키우고, 아이폰은 편집을 끄면 크기와 관계없이 키운다.
  // 그러면 줄이 바뀌고 글이 겹친다. 그런 쪽은 글자를 줄이지(zoom) 않고 다 앉힌 쪽을 통째로 줄여 그린다(dk-whole)
  const IOS = !!(window.CSS && CSS.supports('-webkit-touch-callout', 'none'));
  const textFloor = (() => {
    const e = document.createElement('i');
    e.style.cssText = 'position:absolute;visibility:hidden;zoom:.1;font-size:20px';
    document.body.append(e);
    const px = parseFloat(getComputedStyle(e).fontSize) / 10;
    e.remove();
    return px > 2.01 ? px : 0;
  })();
  const tiny = new Map(); // 쪽마다 가장 작은 글자 크기(1배일 때)
  function tinyOf(page) {
    let min = Infinity;
    const seen = new Set();
    const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const e = n.parentElement;
      if (seen.has(e) || !n.nodeValue.trim() || e.closest('text,style,script')) continue; // 그림 안 글자(SVG)는 커지지 않는다
      seen.add(e);
      const px = parseFloat(getComputedStyle(e).fontSize);
      if (px > 0 && px < min) min = px;
    }
    return min;
  }
  function setWhole(p) {
    const s = parseFloat(p.style.getPropertyValue('--dk-scale'));
    const whole = IOS ? s !== 1 : s < 1 && s * tiny.get(p) < textFloor;
    p.classList.toggle('dk-whole', whole);
    if (whole && !pageHeight(p)) setTall(p);
  }
  // 통째로 줄여도 자리는 줄지 않으므로, 높이가 내용만큼인 쪽은 남는 높이를 걷어 낸다
  function setTall(p) {
    const h = innerOf(p).offsetHeight;
    if (h) p.style.setProperty('--dk-tall', h + 'px');
  }
  function resize() {
    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    const edge = low && !editing ? 0 : 8;
    pages.forEach((p) => {
      const pw = pageWidth(p);
      const ph = pageHeight(p);
      const own = ext.fit && ext.fit(p, w, h);
      const fit = own || (reading || !ph ? Math.min((w - 24) / pw, 1) : Math.min((w - edge) / pw, (h - edge) / ph));
      p.style.setProperty('--dk-scale', Math.max(0.1, fit));
    });
    const fresh = textFloor && !IOS ? pages.filter((p) => !tiny.has(p)) : [];
    if (fresh.length) atFullScale(() => fresh.forEach((p) => tiny.set(p, tinyOf(p))));
    pages.forEach(setWhole);
  }
  function fillNotes() {
    const p = book.pages[index];
    $('#dk-note-title').textContent = p.title;
    const total = book.pages.slice(0, index + 1).reduce((a, x) => a + (x.seconds || 0), 0);
    $('#dk-note-meta').textContent = p.seconds ? '이 쪽 ' + p.seconds + '초 · 누적 ' + stamp(total) + (book.minutes ? ' / ' + stamp(book.minutes * 60) : '') : '';
    noteKey.textContent = p.key || '';
    noteText.textContent = p.notes || '';
  }
  function showPage(n) {
    index = Number.isFinite(n) ? Math.max(0, Math.min(pages.length - 1, n)) : 0;
    if (!pages[index]) return;
    const moved = viewOf(pages[index]) !== view;
    view = viewOf(pages[index]);
    pages.forEach((p, i) => {
      p.classList.toggle('dk-active', i === index);
      p.classList.toggle('dk-offview', !inView(i));
      picker.options[i].hidden = !inView(i);
    });
    const shown = viewPages();
    $('#dk-position').textContent = shown.indexOf(index) + 1 + ' / ' + shown.length;
    picker.value = index;
    $('#dk-prev').disabled = index === shown[0];
    $('#dk-next').disabled = index === shown[shown.length - 1];
    if (moved && ext.viewChanged) ext.viewChanged(view);
    if (moved) refind();
    if (ext.paged) ext.paged(index);
    fillNotes();
    try {
      history.replaceState(history.state, '', '#' + (index + 1));
    } catch (e) {}
    showBack();
    document.title = pageName(index) + (book.title ? ' | ' + book.title : '');
  }
  function go(n) {
    showPage(n);
    if (reading) pages[index].scrollIntoView({block: 'start'});
    else viewport.scrollTop = 0;
    hideBars();
    if (!reading) getSelection().removeAllRanges();
    checkOverflow();
  }
  function toggleRead() {
    reading = !reading;
    document.body.classList.toggle('dk-reading', reading);
    $('#dk-read').setAttribute('aria-pressed', reading);
    resize();
    if (reading) pages[index].scrollIntoView({block: 'start'});
    hideBars();
    checkOverflow();
  }
  function toggleNotes() {
    notesOpen = !notesOpen;
    speaker.hidden = !notesOpen;
    $('#dk-notes').setAttribute('aria-pressed', notesOpen);
    resize();
    hideBars();
    // 메모를 열고 닫으면 배율이 바뀌어 화면이 밀리므로 연속 읽기에서는 현재 쪽으로 다시 맞춘다
    if (reading) pages[index].scrollIntoView({block: 'start'});
  }
  async function full() {
    try {
      if (!document.fullscreenElement) await root.requestFullscreen();
      else await document.exitFullscreen();
    } catch (e) {}
  }
  function timer() {
    const sec = (stored + (running ? Date.now() - started : 0)) / 1000;
    const el = $('#dk-elapsed');
    el.textContent = stamp(sec);
    el.classList.toggle('dk-late', !!book.minutes && sec > book.minutes * 60);
  }
  $('#dk-prev').onclick = () => go(near(-1));
  $('#dk-next').onclick = () => go(near(1));
  picker.onchange = (e) => go(Number(e.target.value));
  $('#dk-notes').onclick = toggleNotes;
  $('#dk-read').onclick = toggleRead;
  $('#dk-full').onclick = full;
  $('#dk-start').onclick = () => {
    if (running) stored += Date.now() - started;
    else started = Date.now();
    running = !running;
    $('#dk-start').textContent = running ? '정지' : '시작';
    timer();
  };
  $('#dk-reset').onclick = () => {
    stored = 0;
    started = Date.now();
    timer();
  };
  // 높이가 내용만큼인 쪽은 끝까지 스크롤한 뒤 다음 쪽으로 간다
  function stepForward() {
    const left = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
    if (!reading && left > 2) viewport.scrollBy(0, viewport.clientHeight * 0.9);
    else go(near(1));
  }
  document.addEventListener('keydown', (e) => {
    if (e.target.isContentEditable || e.target.matches('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey || (e.target.matches('button') && e.key === ' ')) return;
    let hit = true;
    if (e.key === 'ArrowRight') go(near(1));
    else if (e.key === 'PageDown' || e.key === ' ') stepForward();
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(near(-1));
    else if (e.key === 'Home') go(viewPages()[0]);
    else if (e.key === 'End') go(viewPages().pop());
    else if (e.code === 'KeyN') toggleNotes();
    else if (e.code === 'KeyR') toggleRead();
    else if (e.code === 'KeyF') full();
    else if (e.key === 'Backspace' && depth) goBack();
    else hit = false;
    if (hit) e.preventDefault();
  });

  // ── 찾기 ──
  // 모든 쪽에서 낱말을 찾아 칠한다. 칠하기는 문서 요소를 바꾸지 않는 Highlight API로 해서 편집·저장에 남지 않는다
  const finder = document.createElement('div');
  finder.className = 'dk-ui dk-find';
  finder.hidden = true;
  finder.setAttribute('role', 'search');
  finder.innerHTML =
    '<input id="dk-find-input" type="text" placeholder="문서에서 찾기" aria-label="찾을 낱말" autocomplete="off" spellcheck="false"><span id="dk-find-count" aria-live="polite"></span>' +
    '<button data-f="prev" title="이전 (Shift+Enter)" aria-label="이전 찾은 곳">↑</button><button data-f="next" title="다음 (Enter)" aria-label="다음 찾은 곳">↓</button><button data-f="close" title="닫기 (Esc)" aria-label="찾기 닫기">✕</button>';
  document.body.append(finder);
  const findInput = $('#dk-find-input');
  const findCount = $('#dk-find-count');
  const canPaint = typeof Highlight === 'function' && !!(window.CSS && CSS.highlights);
  let hits = [];
  let hitAt = -1;
  let findTimer = 0;
  // 쪽마다 글자 마디를 이어 붙여 찾는다(굵게 같은 서식으로 쪼개진 낱말도 찾는다)
  // İ처럼 소문자로 바꾸면 길이가 달라지는 글자는 그대로 둔다. 길이가 달라지면 찾은 자리가 어긋난다
  const lower = (t) => (t.toLowerCase().length === t.length ? t.toLowerCase() : Array.from(t, (c) => (c.toLowerCase().length === c.length ? c.toLowerCase() : c)).join(''));
  function searchAll(word) {
    const out = [];
    const needle = lower(word);
    if (!needle) return out;
    pages.forEach((page, pi) => {
      if (!inView(pi)) return;
      const nodes = [];
      let text = '';
      const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.parentElement.closest('style,script,template,.dk-ui')) continue;
        nodes.push([n, text.length]);
        text += n.nodeValue;
      }
      const hay = lower(text);
      const at = (pos, end) => {
        let i = nodes.length - 1;
        while (i > 0 && (nodes[i][1] > pos || (end && nodes[i][1] === pos))) i--;
        return [nodes[i][0], pos - nodes[i][1]];
      };
      for (let k = hay.indexOf(needle); k !== -1; k = hay.indexOf(needle, k + needle.length)) {
        const r = document.createRange();
        r.setStart(...at(k, false));
        r.setEnd(...at(k + needle.length, true));
        out.push({page: pi, range: r});
      }
    });
    return out;
  }
  function paint() {
    if (!canPaint) return;
    CSS.highlights.delete('dk-find');
    CSS.highlights.delete('dk-find-now');
    if (!hits.length) return;
    CSS.highlights.set('dk-find', new Highlight(...hits.map((h) => h.range)));
    if (hitAt >= 0) CSS.highlights.set('dk-find-now', new Highlight(hits[hitAt].range));
  }
  function showCount() {
    const word = findInput.value;
    findCount.textContent = !word ? '' : hits.length ? hitAt + 1 + ' / ' + hits.length : '없음';
    finder.classList.toggle('dk-none', !!word && !hits.length);
  }
  // 찾은 곳이 있는 쪽으로 가서 화면 안에 보이게 한다
  function reveal() {
    const h = hits[hitAt];
    if (!h) return;
    if (h.page !== index) go(h.page);
    const r = h.range.getBoundingClientRect();
    const v = viewport.getBoundingClientRect();
    if (r.height && (r.top < v.top + 30 || r.bottom > v.bottom - 30)) viewport.scrollTop += r.top - v.top - v.height / 3;
    if (r.width && (r.left < v.left || r.right > v.right)) viewport.scrollLeft += r.left - v.left - v.width / 3;
    if (!canPaint) {
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(h.range);
    }
  }
  function runFind(keepPlace) {
    const before = hits[hitAt];
    hits = searchAll(findInput.value);
    hitAt = -1;
    if (hits.length) {
      // 고치는 중에 다시 찾을 때는 보던 자리를 지킨다. 새로 찾을 때는 지금 쪽부터
      if (keepPlace && before) hitAt = Math.max(0, hits.findIndex((h) => h.page > before.page || (h.page === before.page && h.range.compareBoundaryPoints(Range.START_TO_START, before.range) >= 0)));
      if (hitAt < 0) hitAt = Math.max(0, hits.findIndex((h) => h.page >= index));
    }
    paint();
    showCount();
    if (!keepPlace) reveal();
  }
  // 찾기를 연 채 모습을 바꾸면 바꾼 모습의 글에서 다시 찾는다. 지난 모습의 자리로 넘어가지 않게
  function refind() {
    if (finder.hidden || !findInput.value) return;
    hits = searchAll(findInput.value);
    hitAt = hits.length ? Math.max(0, hits.findIndex((h) => h.page >= index)) : -1;
    paint();
    showCount();
  }
  function stepFind(d) {
    if (!hits.length) return;
    hitAt = (hitAt + d + hits.length) % hits.length;
    paint();
    showCount();
    reveal();
  }
  function openFind() {
    if (ext.finding) ext.finding();
    finder.hidden = false;
    $('#dk-find').setAttribute('aria-pressed', 'true');
    // 고른 글자가 있으면 그 글자를 찾는다
    const picked = String(getSelection()).trim();
    if (picked && picked.length < 80 && !picked.includes('\n')) findInput.value = picked;
    findInput.focus();
    findInput.select();
    if (findInput.value) runFind(false);
  }
  function closeFind() {
    finder.hidden = true;
    $('#dk-find').setAttribute('aria-pressed', 'false');
    hits = [];
    hitAt = -1;
    paint();
    showCount();
    if (document.activeElement === findInput) findInput.blur();
  }
  $('#dk-find').onclick = () => (finder.hidden ? openFind() : closeFind());
  findInput.addEventListener('input', () => {
    clearTimeout(findTimer);
    findTimer = setTimeout(() => runFind(false), 120);
  });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(findTimer);
      if (hits.length && findInput.value) stepFind(e.shiftKey ? -1 : 1);
      else runFind(false);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeFind();
    }
  });
  finder.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.f === 'close') closeFind();
    else stepFind(b.dataset.f === 'prev' ? -1 : 1);
  });
  // 글자를 고치면 찾은 자리가 어긋나므로 다시 찾는다(화면은 움직이지 않는다)
  doc.addEventListener('input', () => {
    if (finder.hidden || !findInput.value) return;
    clearTimeout(findTimer);
    findTimer = setTimeout(() => runFind(true), 250);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.code === 'KeyF') {
      e.preventDefault();
      openFind();
    } else if ((e.metaKey || e.ctrlKey) && !e.altKey && e.code === 'KeyG' && !finder.hidden) {
      e.preventDefault();
      stepFind(e.shiftKey ? -1 : 1);
    }
  });

  // ── 고칠 수 있는 자리 찾기 ──
  // 줄바꿈 태그는 가로 배치 안에서 block으로 보고되지만 글자 흐름의 일부다
  const isBlockChild = (c) => !c.matches('br,style') && !getComputedStyle(c).display.startsWith('inline');
  // 글자가 든 요소에서 위로 올라가 가장 가까운 블록을 편집 단위로 삼는다(문단 안 굵은 글씨까지 한 덩어리로)
  // 곁에 블록 형제가 있으면(제목 + 본문 문단처럼) 묶지 않고 그 글자만 따로 고치게 한다
  function blockOf(el, top) {
    const own = el.closest('[data-dk-text]');
    if (own) return own;
    let e = el;
    while (e !== top && getComputedStyle(e).display === 'inline') {
      const parent = e.parentElement;
      if ([...parent.children].some(isBlockChild)) break;
      e = parent;
    }
    return e;
  }
  // 칸 맨 앞의 아이콘·색 표시·화살표는 글자가 그 안으로 들어가지 않게 잠근다
  function lockDecoration(h) {
    const d = h.firstElementChild;
    if (!d || !(d.matches('svg') || (d.matches('i') && d.textContent.trim().length <= 2))) return;
    let n = h.firstChild;
    while (n !== d && !(n.nodeValue || '').trim()) n = n.nextSibling;
    if (n !== d) return;
    d.dataset.dkDeco = '';
    d.setAttribute('contenteditable', 'false');
    decoOf.set(h, d);
  }
  // 글자와 블록 자식이 섞인 바깥 틀은 칸으로 삼지 않는다. 표 전체가 한 칸이 되지 않게 글자만 감싼다
  function wrapLooseText(e) {
    if (e.closest('[data-dk-text]')) return false;
    if (![...e.children].some(isBlockChild)) return false;
    [...e.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim()).forEach((n) => {
      const s = document.createElement('dk-text'); // span이면 문서의 span 스타일이 걸린다
      n.replaceWith(s);
      s.append(n);
    });
    return true;
  }
  function markHosts(top) {
    const found = new Set($$('[data-dk-empty]', top));
    const textNodes = () => {
      const out = [];
      const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.trim() && !n.parentElement.closest('svg,style,script,[data-dk-lock],' + FIELD)) out.push(n);
      return out;
    };
    new Set(textNodes().map((n) => n.parentElement)).forEach(wrapLooseText);
    textNodes().forEach((n) => {
      const b = blockOf(n.parentElement, top);
      if (b !== top) {
        found.add(b);
        return;
      }
      // 쪽 바로 아래 맨몸 글자도 칸이 되게 감싼다
      const s = document.createElement('dk-text'); // span이면 문서의 span 스타일이 걸린다
      n.replaceWith(s);
      s.append(n);
      found.add(s);
    });
    $$('td,th', top).forEach((c) => {
      if (!c.textContent.trim() && !c.children.length && !c.closest('[data-dk-lock]') && getComputedStyle(c).width !== '0px') found.add(c);
    });
    for (const e of found) {
      let up = e.parentElement;
      while (up && up !== top && !found.has(up)) up = up.parentElement;
      if (up && up !== top) continue; // 더 바깥 덩어리가 있으면 그쪽이 맡는다
      e.dataset.dkHost = '';
      e.spellcheck = false;
      lockDecoration(e);
      if (editing) e.contentEditable = 'true';
    }
  }
  const hostOf = (t) => {
    const e = t && t.nodeType === 1 ? t : t && t.parentElement;
    if (!e || !e.closest || e.closest(FIELD)) return null;
    return e.closest('[data-dk-host]');
  };
  const isNote = (h) => h === noteText || h === noteKey;
  const isFlexy = (h) => /flex|grid/.test(getComputedStyle(h).display);
  // 가로 배치 칸은 줄바꿈과 글자 조각이 각각 따로 놓여 모양이 깨진다
  const noBreak = (h) => h === noteKey || isFlexy(h);
  const hasWords = (h) => [...h.childNodes].some((n) => !(n.dataset && 'dkDeco' in n.dataset) && n.textContent.trim());
  const innerOf = (p) => $('.dk-page-inner', p);

  function setEditing(on) {
    editing = on;
    document.body.classList.toggle('dk-editing', on);
    editBtn.setAttribute('aria-pressed', on);
    editBtn.textContent = on ? '편집 켜짐 E' : '편집 E';
    foot.textContent = on ? HINT_ON : low ? HINT_LOW : HINT_OFF;
    $$('[data-dk-host]').forEach((e) => {
      if (on) e.contentEditable = 'true';
      else e.removeAttribute('contenteditable');
    });
    if (on && $('.dk-tip')) $('.dk-tip').remove(); // 이미 고치고 있으면 고치는 법을 알릴 까닭이 없다
    if (!on) {
      if (document.activeElement && hostOf(document.activeElement)) document.activeElement.blur();
      hideBars();
    }
    if (low) resize(); // 편집하는 동안에는 막대가 자리를 차지한다
    checkOverflow();
  }

  // ── 고친 내용 반영 ──
  function touch(el) {
    const page = pageOf(el);
    if (page) touched.add(pages.indexOf(page));
    dirty = true;
    revision++;
    showStatus();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 800);
    clearTimeout(overTimer);
    overTimer = setTimeout(checkOverflow, 120);
  }
  const oneLine = (e) => e.innerText.replace(/\s+/g, ' ').trim();
  // 제목 표시가 숨은 머리줄에 붙은 쪽(표지)은 눈에 보이는 첫 큰 제목을 쓴다
  function titleParts(page) {
    const shown = (e) => e.getBoundingClientRect().height > 0;
    const marked = $$('[data-dk-title]', page).filter(shown);
    if (marked.length) return marked;
    const first = $$('h1,h2', page).find(shown);
    return first ? [first] : [];
  }
  // 쪽 이름을 바꾸면 쪽 목록과 창 제목도 따라 바꾼다. 1.9.0: 보고서는 제목이 화면과 서면에 함께 있다
  function rename(i, title, whole) {
    book.pages[i].title = title;
    if (whole) book.title = whole;
    picker.options[i].textContent = pageName(i);
    if (i !== index) return;
    $('#dk-note-title').textContent = title;
    document.title = pageName(i) + (book.title ? ' | ' + book.title : '');
  }
  function syncBook(h) {
    const page = book.pages[index];
    if (h === noteText) page.notes = h.innerText.replace(/\n+$/, '');
    else if (h === noteKey) page.key = oneLine(h);
    else {
      const i = pages.indexOf(pageOf(h));
      if (i < 0) return;
      const parts = titleParts(pages[i]);
      if (!parts.some((p) => p === h || p.contains(h) || h.contains(p))) return;
      rename(i, parts.map(oneLine).filter(Boolean).join(' '));
    }
  }
  document.addEventListener('input', (e) => {
    const h = hostOf(e.target);
    if (!h) return;
    // 지워진 잠금 아이콘은 되살린다
    const deco = decoOf.get(h);
    if (deco && !h.contains(deco)) h.prepend(deco);
    // 비운 칸은 표시해 둔다. 저장 뒤 다시 열어도 다시 쓸 수 있고, 편집 중에는 누를 자리가 남는다
    if (!isNote(h)) {
      if (hasWords(h)) h.removeAttribute('data-dk-empty');
      else if (!h.hasAttribute('data-dk-empty')) h.setAttribute('data-dk-empty', getComputedStyle(h).display === 'inline' ? 'inline' : '');
    }
    textAfterPic = true;
    picRedo.length = 0;
    syncBook(h);
    touch(h);
  });
  // 문서 안 입력칸에 채운 값도 고친 내용이다. 저장할 때 파일에 남긴다
  const fieldChanged = (e) => {
    if (e.target.closest && e.target.closest(FIELD) && pageOf(e.target)) touch(e.target);
  };
  document.addEventListener('input', fieldChanged);
  document.addEventListener('change', fieldChanged);
  // 편집 중 입력칸에서 Enter를 눌러 폼이 전송되면 페이지가 다시 열려 고친 내용을 잃는다
  document.addEventListener('submit', (e) => {
    if (editing && pageOf(e.target)) e.preventDefault();
  });
  // 칸 밖으로 커서가 나가면 숨은 영역이 밀려 올라가므로, 칸에서 나오거나 글이 다시 들어오면 되돌린다
  // 사용자가 스크롤로 보는 영역(auto 쪽의 넓은 표 등)은 입력할 때마다 튀지 않게 그대로 둔다
  const scrollable = (v) => v === 'auto' || v === 'scroll';
  function resetScroll(page) {
    [page, ...$$('*', page)].forEach((e) => {
      if (e.scrollTop && !scrollable(getComputedStyle(e).overflowY)) e.scrollTop = 0;
      if (e.scrollLeft && !scrollable(getComputedStyle(e).overflowX)) e.scrollLeft = 0;
    });
  }
  document.addEventListener('focusout', (e) => {
    const page = pageOf(e.target);
    if (page) resetScroll(page);
  });

  // ── 넘침 경고 ──
  // 고정 크기 쪽은 글이 길어지면 잘리거나 옆 내용을 덮는다. 칸마다 처음 값과 견준다.
  // 창 크기·메모 패널에 따라 배율이 바뀌면 글줄도 달라지므로 언제나 1배 상태로 잰다.
  function atFullScale(fn) {
    doc.classList.add('dk-measuring');
    try {
      return fn();
    } finally {
      doc.classList.remove('dk-measuring');
    }
  }
  function textBox(h) {
    const r = document.createRange();
    r.selectNodeContents(h);
    const b = r.getBoundingClientRect();
    return b.width || b.height ? b : null;
  }
  // 칸마다 [쪽 끝·꼬리말 선을 넘은 값, 칸 자신을 넘은 값, 칸이 든 상자를 넘은 값, 다른 칸·그림과 겹친 값]을 재서 따로 기준값과 견준다.
  // body는 쪽 안의 상자(띠·표 테두리)가 꼬리말 선을 덮은 값이다
  function measurePage(page) {
    const top = innerOf(page);
    const hosts = $$('[data-dk-host]', page);
    const edge = page.getBoundingClientRect();
    const fixed = pageHeight(page) > 0;
    const footer = $('.page-footer,[data-dk-footer],footer', page);
    // 커서를 따라 쪽 안이 밀려 올라가 있어도 제자리 기준으로 잰다
    const shift = page.scrollTop + top.scrollTop;
    // 꼬리말은 내용과 함께 밀리므로 그대로 쓰고, 쪽 끝은 밀리지 않으므로 민 만큼 뺀다
    const limit = !fixed ? Infinity : footer ? footer.getBoundingClientRect().top : edge.bottom - shift;
    const boxes = hosts.map(textBox);
    const overlap = fixed && hosts.length <= MANY_HOSTS;
    const solids = overlap ? $$('img,svg', page).map((i) => i.getBoundingClientRect()).filter((r) => r.width > 120) : [];
    const cells = hosts.map((h, j) => {
      const b = boxes[j];
      if (!b) return [0, 0, 0, 0];
      // 높이가 내용만큼인 쪽은 넓은 내용을 가로로 스크롤해 볼 수 있으니 오른쪽 넘침으로 치지 않는다
      const out = Math.max(0, fixed ? b.right - edge.right : 0, h.closest('.page-footer,[data-dk-footer],footer') ? 0 : b.bottom - limit);
      const own = Math.max(h.scrollHeight - h.clientHeight, h.scrollWidth - h.clientWidth, 0);
      let box = 0;
      for (let e = h.parentElement; e && e !== top && !e.matches('.page-body,[data-dk-body],main,article'); e = e.parentElement) {
        // 표 행은 여러 행을 묶은 칸 때문에 값이 부풀어 뺀다(표가 길어지면 꼬리말 선에서 잡힌다)
        if (e.clientHeight && !e.matches('tr,tbody,thead,table')) box = Math.max(box, e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth);
      }
      let hit = 0;
      if (overlap) {
        const test = (o) => {
          const w = Math.min(b.right, o.right) - Math.max(b.left, o.left);
          const t = Math.min(b.bottom, o.bottom) - Math.max(b.top, o.top);
          if (w > 1 && t > 1) hit = Math.max(hit, Math.min(w, t));
        };
        boxes.forEach((o, k) => {
          if (o && k !== j) test(o);
        });
        solids.forEach(test);
      }
      return [out, own, box, hit].map(Math.round);
    });
    let body = 0;
    if (fixed) {
      // 꼬리말을 품은 틀과 쪽 전체를 덮는 배경은 처음부터 선을 넘으니 재지 않는다
      const inside = $$('*', top).filter((x) => !x.closest('figure,svg,.page-footer,[data-dk-footer],footer') && !(footer && x.contains(footer)) && x.getBoundingClientRect().height < edge.height - 1);
      body = Math.round(Math.max(0, ...inside.map((x) => x.getBoundingClientRect().bottom - limit)));
    }
    return {cells, body};
  }
  let swept = true; // 고쳐서 저장한 파일을 다시 열었으면 처음 한 번은 모든 쪽을 재서, 넘친 채 둔 쪽을 알린다
  function checkOverflow() {
    if (!base) return;
    const all = editing && !swept;
    if (all) swept = true;
    const flagged = pages.map((s, i) => i).filter((i) => overBy[i] > 0);
    const targets = all ? new Set(pages.keys()) : reading ? new Set([...touched, ...flagged, index]) : new Set([index]);
    const shown = pages.map((s) => s.classList.contains('dk-active'));
    atFullScale(() => {
      targets.forEach((i) => {
        if (all) pages.forEach((o, j) => o.classList.toggle('dk-active', j === i));
        const hosts = $$('[data-dk-host]', pages[i]);
        const now = measurePage(pages[i]);
        // 칸 수가 달라졌으면(직접 고친 파일) 기준을 새로 잡는다
        if (!base[i] || base[i].cells.length !== now.cells.length) base[i] = now;
        let worst = editing && now.body - base[i].body > OVER_TOLERANCE ? now.body - base[i].body : 0;
        now.cells.forEach((c, j) => {
          const was = base[i].cells[j];
          const over = editing ? Math.max(...c.map((v, k) => v - was[k])) : 0;
          const bad = over > OVER_TOLERANCE;
          hosts[j].classList.toggle('dk-bad', bad);
          if (bad) worst = Math.max(worst, over);
        });
        overBy[i] = worst;
        pages[i].classList.toggle('dk-over', worst > 0);
        if (!worst) resetScroll(pages[i]);
        if (textFloor && !IOS) tiny.set(pages[i], tinyOf(pages[i]));
      });
    });
    targets.forEach((i) => setWhole(pages[i]));
    if (all) pages.forEach((o, j) => o.classList.toggle('dk-active', shown[j]));
    lastOver = reading ? Math.max(...[...targets].map((i) => overBy[i])) : overBy[index];
    showStatus();
  }
  function showStatus() {
    const parts = [];
    const others = editing ? overBy.map((v, i) => (v > 0 && i !== index && inView(i) ? pageNo(i) : 0)).filter(Boolean) : [];
    const more = ext.status ? ext.status() : '';
    const told = /^⚠/.test(more); // 보고서는 인쇄 치수로 잰 넘침을 따로 알린다. 두 숫자가 나란히 나오면 어느 쪽이 맞는지 알 수 없다
    if (!told && lastOver > 0) parts.push('⚠ ' + lastOver + 'px 넘침');
    else if (!told && others.length) parts.push('⚠ ' + others.join('·') + '쪽 넘침');
    if (more) parts.push(more);
    if (dirty) parts.push('저장 안 됨');
    else if (savedNote) parts.push(savedNote);
    else if (editing) parts.push('글자를 눌러 고치세요');
    if (dirty && draftBroken) parts.push('임시 저장 안 됨');
    status.textContent = parts.join(' · ');
    status.title = parts.join(' · ');
    status.classList.toggle('dk-warn', lastOver > 0 || others.length > 0 || told || (dirty && draftBroken));
  }

  // ── 글자 입력 ──
  document.addEventListener('beforeinput', (e) => {
    const h = hostOf(e.target);
    if (!h) return;
    const type = e.inputType;
    if (type === 'insertParagraph' || type === 'insertLineBreak') {
      // 문단을 나누면 칸 구조가 무너지므로 줄바꿈만 넣는다
      if (type === 'insertParagraph' || noBreak(h)) e.preventDefault();
      if (type === 'insertParagraph' && !noBreak(h)) document.execCommand('insertLineBreak');
    } else if (type === 'insertFromDrop' || (type.startsWith('format') && (isNote(h) || isFlexy(h)))) {
      e.preventDefault();
    }
  });
  // 붙여넣기는 글자만(다른 곳의 서식이 문서 모양을 깨지 않게)
  document.addEventListener('paste', (e) => {
    const h = hostOf(e.target);
    if (!h) return;
    e.preventDefault();
    let text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    if (noBreak(h)) text = text.replace(/\n+/g, ' ');
    text.split('\n').forEach((line, i) => {
      if (i) document.execCommand('insertLineBreak');
      if (line) document.execCommand('insertText', false, line);
    });
  });
  document.addEventListener('dragstart', (e) => {
    if (editing && e.target.closest && e.target.closest('.dk-page')) e.preventDefault();
  });
  document.addEventListener('mousedown', (e) => {
    if (!editing || !e.target.closest || e.target.closest(FIELD)) return;
    // 그림은 끌어서 옮긴다
    const pic = movableOf(e.target);
    if (pic) {
      e.preventDefault();
      if (document.activeElement && hostOf(document.activeElement)) document.activeElement.blur();
      getSelection().removeAllRanges();
      startDrag(pic, e);
      return;
    }
    // 잠근 아이콘을 누르면 커서가 그 안에 갇혀 치는 글자가 버려지므로 칸 글자 끝으로 보낸다
    const deco = e.target.closest('[data-dk-deco]');
    if (deco) {
      e.preventDefault();
      const h = hostOf(deco.parentElement);
      h.focus();
      const r = document.createRange();
      r.selectNodeContents(h);
      r.collapse(false);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      return;
    }
    // 칸 밖을 누르면 브라우저가 가까운 칸에 커서를 넣는다. 그러면 이어서 누른 Space·N·→ 가 글자로 들어가므로 막는다
    if (e.target.closest('[data-dk-host],.dk-ui') || !e.target.closest('.dk-page')) return;
    e.preventDefault();
    if (document.activeElement && hostOf(document.activeElement)) document.activeElement.blur();
    getSelection().removeAllRanges();
  });
  // 임시 저장 창이 떠 있는 동안에는 뒤쪽 단축키가 듣지 않게 한다
  document.addEventListener('keydown', (e) => {
    if (!modalOpen || (e.target.closest && e.target.closest('.dk-modal') && ['Enter', ' ', 'Tab'].includes(e.key))) return;
    if (e.key !== 'Tab') e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') $('.dk-modal [data-a=cancel]')?.click();
  }, true);
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyS') {
      e.preventDefault();
      save();
      return;
    }
    const h = hostOf(e.target);
    // 그림을 고친 일은 브라우저 기록에 없으므로 따로 되돌린다. 입력칸과, 글자를 더 고친 칸 안에서는 브라우저 몫이다
    const redoKey = (e.code === 'KeyZ' && e.shiftKey) || (e.code === 'KeyY' && e.ctrlKey);
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (redoKey || (e.code === 'KeyZ' && !e.shiftKey)) && !(e.target.closest && e.target.closest(FIELD))) {
      const from = redoKey ? picRedo : picUndo;
      if (from.length && (!h || !textAfterPic)) {
        e.preventDefault();
        flipPic(from, redoKey ? picUndo : picRedo);
        return;
      }
    }
    // 전체 선택은 칸 안 글자만(잠근 아이콘은 빼고)
    if (h && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.code === 'KeyA') {
      e.preventDefault();
      const kids = [...h.childNodes];
      const first = kids.findIndex((n) => !(n.dataset && 'dkDeco' in n.dataset));
      const r = document.createRange();
      r.setStart(h, Math.max(0, first));
      r.setEnd(h, kids.length);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      return;
    }
    if (e.key === 'Escape' && h) {
      e.preventDefault();
      getSelection().removeAllRanges();
      e.target.blur();
      return;
    }
    if (!h && !e.metaKey && !e.ctrlKey && !e.altKey && e.code === 'KeyE' && !e.target.matches('input,textarea,select')) {
      e.preventDefault();
      setEditing(!editing);
    }
  });

  // ── 서식 막대 ──
  const fmt = document.createElement('div');
  fmt.className = 'dk-ui dk-float';
  fmt.hidden = true;
  fmt.setAttribute('role', 'toolbar');
  fmt.setAttribute('aria-label', '글자 서식');
  fmt.innerHTML =
    '<button data-cmd="bold" title="굵게"><b>굵게</b></button><button data-size="1.1" title="글자 크게">가+</button><button data-size="0.9" title="글자 작게">가−</button>' +
    ['#182d42', '#1b5790', '#0f93be', '#c92a2a', '#ffffff'].map((c) => `<button class="dk-swatch" data-color="${c}" title="글자색" style="background:${c}"></button>`).join('') +
    '<input type="color" value="#182d42" title="다른 글자색"><button data-cmd="removeFormat" title="서식 지우기">지우기</button>';
  document.body.append(fmt);
  const imgBar = document.createElement('div');
  imgBar.className = 'dk-ui dk-float';
  imgBar.hidden = true;
  imgBar.innerHTML = '<button data-a="swap">그림 바꾸기</button><button data-a="orig">원래 그림</button><button data-a="home">제자리로</button><input type="file" accept="image/*" hidden>';
  document.body.append(imgBar);

  function hideBars() {
    fmt.hidden = true;
    imgBar.hidden = true;
    pickedImage = null;
  }
  function placeBar(el, rect) {
    el.hidden = false;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    el.style.left = Math.max(6, Math.min(innerWidth - w - 6, rect.left + rect.width / 2 - w / 2)) + 'px';
    el.style.top = (rect.top - h - 8 > 6 ? rect.top - h - 8 : Math.min(innerHeight - h - 6, rect.bottom + 8)) + 'px';
  }
  document.addEventListener('selectionchange', () => {
    if (document.activeElement === $('input[type=color]', fmt)) return;
    const s = getSelection();
    const h = editing && s.rangeCount && !s.isCollapsed ? hostOf(s.anchorNode) : null;
    if (!h || isNote(h) || isFlexy(h)) {
      fmt.hidden = true;
      return;
    }
    savedRange = s.getRangeAt(0).cloneRange();
    placeBar(fmt, savedRange.getBoundingClientRect());
  });
  // 막대를 눌러도 글자 선택이 풀리지 않게 한다
  fmt.addEventListener('mousedown', (e) => {
    if (!e.target.matches('input')) e.preventDefault();
  });
  function restoreSelection() {
    const s = getSelection();
    if (savedRange && (s.isCollapsed || !s.rangeCount)) {
      s.removeAllRanges();
      s.addRange(savedRange);
    }
  }
  // 브라우저 명령으로 글자 묶음을 만들어(굵게·색 유지) 그 크기만 지금 크기의 k배로 바꾼다
  function sizeSelection(k) {
    const s = getSelection();
    const from = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement;
    const host = hostOf(from);
    const px = parseFloat(atFullScale(() => getComputedStyle(from).fontSize)) * k;
    document.execCommand('fontSize', false, '7');
    $$('[style*="xxx-large"],font[size="7"]', host).forEach((e) => {
      e.removeAttribute('size');
      e.style.fontSize = px.toFixed(1) + 'px';
    });
  }
  function colorSelection(c) {
    restoreSelection();
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('foreColor', false, c);
  }
  fmt.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    restoreSelection();
    document.execCommand('styleWithCSS', false, true);
    if (b.dataset.cmd) document.execCommand(b.dataset.cmd);
    else if (b.dataset.size) sizeSelection(Number(b.dataset.size));
    else if (b.dataset.color) colorSelection(b.dataset.color);
  });
  $('input[type=color]', fmt).addEventListener('input', (e) => colorSelection(e.target.value));

  // ── 그림 옮기기·바꾸기 ──
  // <img>와 SVG(차트 포함)를 옮긴다. 칸 앞 잠금 아이콘과 작은 아이콘은 뺀다
  function movableOf(t) {
    const el = t.closest('img,svg');
    if (!el || !el.closest('.dk-page') || el.closest('[data-dk-deco]') || el.dataset.dkDeco !== undefined) return null;
    if (el.matches('svg')) {
      const r = el.getBoundingClientRect();
      if (r.width < 48 && r.height < 48) return null;
    }
    return el;
  }
  const offsetOf = (el) => {
    const m = /(-?[\d.]+)px\s+(-?[\d.]+)px/.exec(el.style.translate || '');
    return m ? [Number(m[1]), Number(m[2])] : [0, 0];
  };
  // 그림 한 번 고치기 전 모습. 끌 때 풀어 준 상위 틀의 overflow까지 함께 되돌린다
  function picState(el) {
    const chain = [];
    for (let e = el; e && !e.classList.contains('dk-page-inner'); e = e.parentElement) chain.push([e, e.getAttribute('style')]);
    return {el, chain, src: el.getAttribute('src')};
  }
  const setAttr = (e, name, v) => (v === null || v === undefined ? e.removeAttribute(name) : e.setAttribute(name, v));
  function recordPic(before) {
    picUndo.push(before);
    if (picUndo.length > 50) picUndo.shift();
    picRedo.length = 0;
    textAfterPic = false;
    touch(before.el);
  }
  function flipPic(from, to) {
    const was = from.pop();
    to.push(picState(was.el));
    was.chain.forEach(([e, v]) => setAttr(e, 'style', v));
    if (was.el.matches('img')) setAttr(was.el, 'src', was.src);
    textAfterPic = false;
    const i = pages.indexOf(pageOf(was.el));
    if (i !== index) go(i); // 다른 쪽의 그림이면 무엇이 되돌아갔는지 보이게 그 쪽으로 간다
    hideBars();
    touch(was.el);
  }
  // 이 파일을 연 때의 그림으로 돌아갈 수 있는지
  const canRestore = (pic) => pic.matches('img') && originals.has(pic.dataset.dkImg) && originals.get(pic.dataset.dkImg) !== pic.getAttribute('src');
  function startDrag(el, e) {
    const page = pageOf(el);
    const r = el.getBoundingClientRect();
    const box = page.getBoundingClientRect();
    const [ox, oy] = offsetOf(el);
    // 화면 1px이 몇 배인지. 쪽 배율로 나눠 끌린 거리를 문서 좌표로 바꾼다
    const k = box.width / (innerOf(page).offsetWidth || box.width) || 1;
    drag = {el, page, r, box, ox, oy, sx: e.clientX, sy: e.clientY, k, moved: false};
  }
  document.addEventListener('mousemove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.before = picState(drag.el);
      imgBar.hidden = true;
      // 그림을 자르는 상위 틀이 있으면 옮긴 그림이 잘리므로 풀어 준다
      for (let p = drag.el.parentElement; p && !p.classList.contains('dk-page-inner'); p = p.parentElement) {
        if (getComputedStyle(p).overflow !== 'visible') p.style.overflow = 'visible';
      }
      if (getComputedStyle(drag.el).display === 'inline') drag.el.style.display = 'inline-block';
    }
    // 쪽 밖으로 나가지 않게 한다
    const cx = Math.max(drag.box.left - drag.r.left, Math.min(drag.box.right - drag.r.right, dx));
    const cy = Math.max(drag.box.top - drag.r.top, Math.min(drag.box.bottom - drag.r.bottom, dy));
    drag.el.style.translate = `${Math.round(drag.ox + cx / drag.k)}px ${Math.round(drag.oy + cy / drag.k)}px`;
  });
  document.addEventListener('mouseup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved) {
      suppressClick = true;
      recordPic(d.before);
    }
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('.dk-ui')) return;
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const pic = editing && e.target.closest ? movableOf(e.target) : null;
    if (pic) return pickImage(pic);
    imgBar.hidden = true;
    pickedImage = null;
  });
  function pickImage(pic) {
    pickedImage = pic;
    $('[data-a=swap]', imgBar).hidden = !pic.matches('img');
    $('[data-a=orig]', imgBar).hidden = !canRestore(pic);
    placeBar(imgBar, pic.getBoundingClientRect());
  }

  // ── 두 번 눌러 고치기 ──
  // 편집이 꺼져 있을 때 글자를 두 번 누르면 편집을 켜고 누른 자리에 커서를 둔다. 그림은 고르기 막대를 띄운다.
  // 한 번 눌러 움직이는 것(링크, 접힌 글, 단추, 입력칸)과 자동 설명을 멈추려고 누른 것은 건드리지 않는다
  function caretAt(x, y, h) {
    let node = null;
    let at = 0;
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      if (p) [node, at] = [p.offsetNode, p.offset];
    } else if (document.caretRangeFromPoint) {
      const p = document.caretRangeFromPoint(x, y);
      if (p) [node, at] = [p.startContainer, p.startOffset];
    }
    const r = document.createRange();
    if (node && h.contains(node) && !(node.nodeType === 1 ? node : node.parentElement).closest('[data-dk-deco]')) r.setStart(node, at);
    else {
      r.selectNodeContents(h);
      r.collapse(false);
    }
    r.collapse(true);
    return r;
  }
  document.addEventListener('dblclick', (e) => {
    if (editing || COARSE || modalOpen || !e.target.closest || e.target.closest('a[href],summary,button,label,audio,video,' + FIELD)) return;
    if (ext.busy && ext.busy()) return;
    const pic = movableOf(e.target);
    const deco = e.target.closest('[data-dk-deco]');
    const h = pic ? null : hostOf(deco ? deco.parentElement : e.target);
    if (!pic && !h) return;
    setEditing(true);
    getSelection().removeAllRanges();
    if (pic) return pickImage(pic);
    h.focus({preventScroll: true});
    const r = caretAt(e.clientX, e.clientY, h);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const imgInput = $('input', imgBar);
  // 받다가 끊긴 그림도 브라우저는 앞부분만 그려 보여 준다. 파일이 끝까지 있는지 형식마다 끝 표시로 본다
  function isWhole(b) {
    const text = (from, n) => String.fromCharCode(...b.subarray(from, from + n));
    if (b[0] === 0x89 && text(1, 3) === 'PNG') return new TextDecoder('latin1').decode(b).includes('IEND');
    if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = b.length - 2; i > 1; i--) if (b[i] === 0xff && b[i + 1] === 0xd9) return true;
      return false;
    }
    if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') return new DataView(b.buffer).getUint32(4, true) + 8 <= b.length;
    return true;
  }
  imgBar.addEventListener('click', (e) => {
    const act = e.target.dataset && e.target.dataset.a;
    if (act === 'swap') imgInput.click();
    if (act === 'home' && pickedImage && pickedImage.style.translate) {
      const before = picState(pickedImage);
      pickedImage.style.translate = '';
      recordPic(before);
      placeBar(imgBar, pickedImage.getBoundingClientRect());
    }
    if (act === 'orig' && pickedImage && canRestore(pickedImage)) {
      const before = picState(pickedImage);
      setAttr(pickedImage, 'src', originals.get(pickedImage.dataset.dkImg));
      recordPic(before);
      e.target.hidden = true;
      placeBar(imgBar, pickedImage.getBoundingClientRect());
    }
  });
  imgInput.addEventListener('change', () => {
    const file = imgInput.files[0];
    const target = pickedImage;
    imgInput.value = '';
    if (!file || !target) return;
    const reader = new FileReader();
    const refuse = () => {
      status.textContent = '이 그림 파일은 깨졌거나 형식이 달라 열 수 없습니다. 있던 그림을 그대로 둡니다';
      status.classList.add('dk-warn');
    };
    reader.onload = async () => {
      if (!isWhole(new Uint8Array(await file.arrayBuffer()))) return refuse();
      // 먼저 읽어 보고 브라우저가 그릴 수 있는 그림일 때만 바꾼다
      const test = new Image();
      test.onload = () => {
        const before = picState(target);
        target.src = reader.result;
        recordPic(before);
      };
      test.onerror = refuse;
      test.src = reader.result;
    };
    reader.readAsDataURL(file);
    imgBar.hidden = true;
  });

  // ── 문서 안 링크 ──
  // 쪽을 나눠 보여 주므로 #이름 링크는 브라우저가 스스로 찾아가지 못한다. 대상과 그 쪽을 찾는다
  function findAnchor(raw, preferPage) {
    let name = raw;
    try {
      name = decodeURIComponent(raw);
    } catch (e) {}
    const num = /^\d+$/.test(name) ? Number(name) - 1 : -1;
    if (preferPage && pages[num]) return {i: num, el: null}; // 뷰어가 쓰는 #쪽번호
    const byId = name ? document.getElementById(name) : null;
    const el = byId && doc.contains(byId) ? byId : $$('a[name]', doc).find((a) => a.getAttribute('name') === name);
    const page = el && pageOf(el);
    if (page) return {i: pages.indexOf(page), el};
    return pages[num] ? {i: num, el: null} : null;
  }
  // 고정 크기 쪽은 쪽 전체가 보이므로 쪽 안을 밀지 않는다(밀면 쪽 모양이 어긋난다)
  const scrollToAnchor = (hit) => {
    if (!hit || !hit.el || pageHeight(pages[hit.i])) return;
    hit.el.scrollIntoView({block: 'start'});
    viewport.scrollTop = Math.max(0, viewport.scrollTop - 24); // 제목이 화면 맨 위에 붙지 않게 조금 띄운다
  };
  // 편집 중에도 링크를 한 번 누르면 옮긴다. 이미 그 글자 칸 안에서 고치던 중이면(커서가 있었으면) 글자를 고친다.
  // 그래서 링크 글자를 고치려면 같은 문단을 한 번 누른 뒤 링크를 누른다. ⌘·Ctrl을 누르면 언제나 옮긴다
  let downHost = null;
  document.addEventListener('mousedown', (e) => {
    downHost = hostOf(document.activeElement);
  }, true);
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"],area[href^="#"]');
    if (!a || !doc.contains(a)) return;
    if (editing && !e.metaKey && !e.ctrlKey) {
      const h = hostOf(a);
      const sel = getSelection();
      if (h && (downHost === h || (sel.rangeCount && !sel.isCollapsed && h.contains(sel.anchorNode)))) return;
    }
    const hit = findAnchor(a.getAttribute('href').slice(1), false);
    if (!hit) return;
    e.preventDefault();
    if (hostOf(document.activeElement)) document.activeElement.blur();
    jump(hit);
  });

  // ── 돌아가기 ──
  // 문서 안 링크로 쪽을 옮길 때만 방문 기록을 하나 남긴다. 화살표로 넘기는 쪽은 기록하지 않는다(뒤로가기가 한 쪽씩 되감기지 않게).
  // 브라우저 뒤로가기(⌘[·Alt+←), 돌아가기 단추, Backspace로 링크를 누른 쪽으로 돌아온다
  // 긴 쪽(auto) 안에서 옮겨도 기록한다. 그때는 '아까 보던 곳으로' 돌아가 스크롤 자리까지 되살린다
  function showBack() {
    const t = trail[depth - 1];
    const same = t && landed[depth - 1] && landed[depth - 1].i === t.i;
    backBtn.hidden = !(depth > 0 && t && pages[t.i] && (t.i !== index || same));
    if (!backBtn.hidden) backBtn.textContent = t.i === index ? '↩ 아까 보던 곳으로 돌아가기' : '↩ ' + pageNo(t.i) + '쪽으로 돌아가기 · ' + book.pages[t.i].title;
  }
  const here = () => ({i: index, top: viewport.scrollTop});
  function moveTo(pos) {
    if (!pos || !pages[pos.i]) return;
    if (pos.i !== index) go(pos.i);
    viewport.scrollTop = pos.top;
    showBack();
  }
  function jump(hit) {
    // 고정 크기 쪽은 쪽 전체가 보이므로 같은 쪽 안 이동은 기록하지 않는다
    const sameMove = hit.i === index && hit.el && !pageHeight(pages[hit.i]);
    const record = hit.i !== index || sameMove;
    if (record) {
      trail.length = landed.length = depth;
      trail.push(here());
      depth++;
      try {
        history.pushState({dkDepth: depth}, '', '#' + (hit.i + 1));
      } catch (e) {}
    }
    if (hit.i !== index || !sameMove) go(hit.i);
    scrollToAnchor(hit);
    if (record) landed[depth - 1] = here();
    showBack();
  }
  function goBack() {
    if (!depth) return;
    // 기록을 남겼으면 브라우저 기록으로 되돌린다(앞으로가기도 맞게). 기록을 못 남기는 곳에서는 직접 옮긴다
    if (history.state && history.state.dkDepth === depth) history.back();
    else {
      depth--;
      moveTo(trail[depth]);
    }
  }
  addEventListener('popstate', (e) => {
    const was = depth;
    depth = Math.min((e.state && e.state.dkDepth) || 0, trail.length);
    const n = Number(location.hash.slice(1));
    // 주소의 쪽 번호가 기록과 맞을 때만 기록된 자리로 간다(주소를 손으로 고친 때는 그 쪽으로)
    const pos = depth < was ? trail[depth] : depth > was ? landed[depth - 1] : null;
    if (pos && pos.i === n - 1) return moveTo(pos);
    if (n >= 1 && n <= pages.length) go(n - 1);
    else showBack();
  });
  backBtn.onclick = goBack;

  // ── 연속 읽기 ──
  // 보고 있는 쪽을 현재 쪽으로 삼는다(메모가 다른 쪽에 들어가지 않게)
  let pushed = 0; // 사람이 화면을 굴린 때
  ['wheel', 'touchmove', 'pointerdown'].forEach((t) => viewport.addEventListener(t, () => (pushed = Date.now()), {passive: true}));
  function followReading() {
    // 메모를 쓰는 동안에는 저절로 움직인 화면을 따라가지 않는다. 사람이 굴렸으면 메모에서 나와 따라간다
    const memo = document.activeElement && isNote(document.activeElement);
    if (!reading || (memo && Date.now() - pushed > 1500)) return;
    // 가장 많이 보이는 쪽을 현재 쪽으로 본다. 똑같이 보이는 쪽이 여럿이면 지금 쪽, 문서 끝이면 마지막 쪽, 아니면 첫 쪽
    const {top, bottom} = viewport.getBoundingClientRect();
    const seen = pages.map((s) => {
      const r = s.getBoundingClientRect();
      return Math.round(Math.min(r.bottom, bottom) - Math.max(r.top, top));
    });
    const most = Math.max(...seen);
    if (most <= 0 || seen[index] >= most - 1) return;
    const atEnd = viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2;
    const full = seen.map((v) => v >= most - 1);
    const i = atEnd ? full.lastIndexOf(true) : full.indexOf(true);
    if (memo) document.activeElement.blur();
    const scrolled = viewport.scrollTop;
    showPage(i);
    viewport.scrollTop = scrolled;
    checkOverflow();
  }
  viewport.addEventListener('scroll', () => {
    if (!drag) hideBars();
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(followReading, 120);
  });
  window.addEventListener('resize', () => {
    hideBars();
    resize();
  });

  // ── 저장 ──
  function stripEditor(top) {
    $$('[data-dk-host]', top).forEach((e) => {
      e.removeAttribute('data-dk-host');
      e.removeAttribute('contenteditable');
      e.removeAttribute('spellcheck');
    });
    $$('[data-dk-deco]', top).forEach((e) => {
      e.removeAttribute('data-dk-deco');
      e.removeAttribute('contenteditable');
    });
    $$('.dk-over,.dk-bad', top).forEach((e) => e.classList.remove('dk-over', 'dk-bad'));
    if (ext.strip) ext.strip(top);
    $$('[class=""]', top).forEach((e) => e.removeAttribute('class'));
    return top;
  }
  // 입력칸에 채운 값은 속성이 아니라 브라우저 상태에만 있어 복제·저장에서 빠진다. 복제하기 전에 속성으로 옮긴다
  function syncForms() {
    $$('input', doc).forEach((e) => {
      if (e.type === 'checkbox' || e.type === 'radio') e.toggleAttribute('checked', e.checked);
      // 비밀번호는 파일에 글자 그대로 남기지 않는다
      else if (e.type !== 'password' && e.type !== 'file' && e.value !== (e.getAttribute('value') || '')) e.setAttribute('value', e.value);
    });
    $$('textarea', doc).forEach((e) => {
      if (e.value !== e.defaultValue) e.defaultValue = e.value;
    });
    $$('select', doc).forEach((s) => {
      const opts = [...s.options];
      // 고른 적 없이 첫 항목이 기본으로 보이는 칸은 표시를 더하지 않는다
      if (!s.multiple && s.selectedIndex === 0 && !opts.some((o) => o.defaultSelected)) return;
      opts.forEach((o) => {
        if (o.selected !== o.defaultSelected) o.defaultSelected = o.selected;
      });
    });
  }
  function cleanHtml() {
    syncForms();
    const copy = stripEditor(root.cloneNode(true));
    $$('.dk-ui', copy).forEach((e) => e.remove());
    $$('.dk-page', copy).forEach((e) => {
      e.classList.remove('dk-active', 'dk-offview', 'dk-whole');
      e.style.removeProperty('--dk-scale');
      e.style.removeProperty('--dk-tall');
    });
    $('body', copy).removeAttribute('class');
    $('#dk-document', copy).removeAttribute('class');
    if (ext.clean) ext.clean(copy);
    if (included.size) copy.dataset.docSaved = [...included].slice(-20).join(' ');
    $('title', copy).textContent = book.title || 'document';
    $('#dk-book', copy).textContent = JSON.stringify(book).replace(/</g, '\\u003c');
    $('#dk-base', copy).textContent = base ? JSON.stringify(base) : '';
    return '<!doctype html>\n' + copy.outerHTML;
  }
  const clock = () => {
    const now = new Date();
    return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  };
  // rev: 저장을 시작할 때의 수정 번호. 쓰는 사이에 더 고친 글자가 있으면 저장 안 됨으로 남긴다
  function afterSave(rev, confirmed) {
    if (rev === revision) {
      dirty = false;
      if (confirmed) {
        touched.clear();
        clearTimeout(draftTimer);
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch (e) {}
      }
    }
    savedNote = (confirmed ? '저장됨 ' : '내려받음 ') + clock();
    checkOverflow();
    showStatus();
  }
  function download(html) {
    const url = URL.createObjectURL(new Blob([html], {type: 'text/html'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = FILE_NAME;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const stampOf = async (handle) => {
    try {
      return (await handle.getFile()).lastModified;
    } catch (e) {
      return 0;
    }
  };
  // 고른 파일이 이 탭이 모르는 사이 바뀌었는지 본다(열어 둔 탭의 저장이 다른 도구의 수정을 지우지 않게)
  async function changedOutside(handle) {
    try {
      const file = await handle.getFile();
      if (handle === fileHandle) return !!fileStamp && file.lastModified !== fileStamp;
      // 처음 고른 파일은 비교할 시각이 없으니, 같은 문서의 더 새 판인지 판 번호로 본다
      const head = await file.slice(0, 4096).text();
      const id = /data-doc-id="([^"]*)"/.exec(head);
      const rev = /data-doc-rev="(\d+)"/.exec(head);
      return !!id && !!rev && id[1] === docId && Number(rev[1]) > Number(docRev);
    } catch (e) {
      return false; // 파일이 없어졌거나 읽을 수 없으면 쓰기 단계에서 처리한다
    }
  }
  // ── 글꼴 채우기(1.8.0) ──
  // 문서에는 처음 쓴 글자만 글꼴로 담겨 있다. 새로 친 글자는 이 PC의 글꼴로 보이므로, 저장할 때 물어서
  // 인터넷에서 그 글자가 든 조각만 받아 넣는다. 거절하거나 받지 못해도 저장은 그대로 한다
  // 키트 글꼴이 가진 글자 범위(src/cli/font.mjs의 RANGES와 같다)
  const FONT_RANGES = [
    [0x20, 0x7e], [0xa0, 0x17f], [0x1100, 0x11ff], [0x2000, 0x206f], [0x2070, 0x209f], [0x20a0, 0x20cf], [0x2100, 0x218f], [0x2190, 0x21ff],
    [0x2200, 0x22ff], [0x2460, 0x24ff], [0x2500, 0x257f], [0x25a0, 0x26ff], [0x2700, 0x27bf], [0x3000, 0x303f], [0x3130, 0x318f],
    [0x3200, 0x33ff], [0xac00, 0xd7a3], [0xff00, 0xffef],
  ];
  const FONT_CSS_URL = 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700&display=block';
  let fontDeclined = '';
  const rangeOf = (text) =>
    String(text)
      .split(',')
      .map((p) => /U\+([0-9a-f]+)(?:-([0-9a-f]+))?/i.exec(p))
      .filter(Boolean)
      .map((m) => [parseInt(m[1], 16), parseInt(m[2] || m[1], 16)]);
  const inRanges = (ranges, cp) => ranges.some(([a, b]) => cp >= a && cp <= b);
  const fontFaces = (css) =>
    [...String(css).matchAll(/@font-face\s*\{([^{}]*)\}/g)].map(([, d]) => ({
      weight: (/font-weight:\s*(\d+)/.exec(d) || [])[1],
      data: /url\(\s*['"]?data:/.test(d),
      url: (/url\(\s*['"]?(https:[^'")\s]+)/.exec(d) || [])[1],
      range: (/unicode-range:\s*([^;}]+)/.exec(d) || [])[1],
    }));
  function missingGlyphs() {
    const style = document.getElementById('dk-font-style');
    if (!style) return null;
    const faces = fontFaces(style.textContent).filter((f) => f.data);
    // 가벼운 형태(글꼴 없음)이거나 1.7.x까지의 전체 글꼴이면 채울 것이 없다
    if (!faces.length || faces.some((f) => !f.range)) return null;
    const by = {400: [], 700: []};
    faces.forEach((f) => by[f.weight] && by[f.weight].push(...rangeOf(f.range)));
    const miss = new Set();
    for (const ch of (doc.textContent || '') + JSON.stringify(book) + (ext.text ? ext.text() : '')) {
      const cp = ch.codePointAt(0);
      if (cp > 0x7e && inRanges(FONT_RANGES, cp) && (!inRanges(by[400], cp) || !inRanges(by[700], cp))) miss.add(ch);
    }
    return {style, miss: [...miss]};
  }
  async function fetchGlyphs(miss) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const res = await fetch(FONT_CSS_URL, {signal: ctl.signal});
      if (!res.ok) throw new Error('css ' + res.status);
      const cps = miss.map((c) => c.codePointAt(0));
      const add = [];
      for (const f of fontFaces(await res.text())) {
        if (!f.url || !f.range || !(f.weight === '400' || f.weight === '700')) continue;
        if (!cps.some((cp) => inRanges(rangeOf(f.range), cp))) continue;
        const r = await fetch(f.url, {signal: ctl.signal});
        if (!r.ok) throw new Error('font ' + r.status);
        const bytes = new Uint8Array(await r.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        add.push(`@font-face{font-family:DocKitFull;src:url(data:font/woff2;base64,${btoa(bin)}) format("woff2");font-weight:${f.weight};font-display:block;unicode-range:${f.range.replace(/\s+/g, '')}}`);
      }
      return add;
    } finally {
      clearTimeout(timer);
    }
  }
  async function fillGlyphs() {
    const found = missingGlyphs();
    if (!found || !found.miss.length) return;
    const key = found.miss.join('');
    if (key === fontDeclined) return;
    const shown = found.miss.slice(0, 12).join(' ') + (found.miss.length > 12 ? ' …' : '');
    const act = await askModal(`문서 글꼴에 없는 글자 ${found.miss.length}자(${shown})가 있습니다. 그대로 저장하면 다른 PC에서는 이 글자만 다른 모양으로 보일 수 있습니다.`, [['fetch', '인터넷에서 받아 저장'], ['keep', '그대로 저장']]);
    if (act !== 'fetch') {
      fontDeclined = key;
      return;
    }
    savedNote = '글자 받는 중…';
    showStatus();
    try {
      const add = await fetchGlyphs(found.miss);
      if (add.length) found.style.textContent += add.join('');
    } catch (e) {
      fontDeclined = key;
      await askModal('인터넷에서 글자를 받지 못했습니다. 연결이 끊겼거나 회사망이 막고 있을 수 있습니다. 글꼴은 그대로 두고 저장합니다.', [['ok', '그대로 저장']]);
    }
  }
  async function save() {
    if (saving || modalOpen) return;
    if (ext.sure && !(await ext.sure('저장할까요'))) return;
    saving = true;
    try {
      await fillGlyphs();
      if (window.showSaveFilePicker) {
        try {
          const rev = revision;
          const html = cleanHtml();
          const pick = () => showSaveFilePicker({suggestedName: FILE_NAME, types: [{description: 'HTML 파일', accept: {'text/html': ['.html']}}]});
          let handle = fileHandle || (await pick());
          if (await changedOutside(handle)) {
            const act = await askModal('파일이 밖에서 바뀌었습니다. 덮어쓰면 그 변경이 사라집니다.', [['saveas', '다른 이름으로 저장'], ['overwrite', '덮어쓰기'], ['cancel', '취소']]);
            if (act === 'cancel') return;
            if (act === 'saveas') handle = await pick();
          }
          const w = await handle.createWritable();
          await w.write(html);
          await w.close();
          fileHandle = handle;
          // 이미 파일에 썼으므로 시각을 못 읽어도 저장은 성공이다(다음 비교만 건너뛴다)
          fileStamp = await stampOf(handle);
          afterSave(rev, true);
          return;
        } catch (e) {
          if (e.name === 'AbortError') return;
          fileHandle = null; // 권한이 막히면 내려받기로 넘어간다
          fileStamp = 0;
        }
      }
      // 내려받기는 사용자가 취소해도 알 수 없으므로 임시 저장을 지우지 않는다. 대신 받은 파일에 그 시각을 적는다
      saveDraft();
      const left = readDraft(DRAFT_KEY);
      if (left) included.add(left.time);
      download(cleanHtml());
      afterSave(revision, false);
    } finally {
      saving = false;
    }
  }
  window.addEventListener('beforeunload', (e) => {
    if (dirty) {
      saveDraft();
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // ── 임시 저장 ──
  // 저장하지 않고 창을 닫아도 다음에 열 때 되살린다. 그림 자료는 빼고 고친 쪽의 본문과 메모만 둔다
  const originals = new Map();
  $$('.dk-page img', doc).forEach((im, k) => {
    im.dataset.dkImg = im.dataset.dkImg || String(k);
    originals.set(im.dataset.dkImg, im.getAttribute('src'));
  });
  function saveDraft() {
    if (!dirty) return;
    try {
      syncForms();
      const saved = {};
      let bigImage = false;
      touched.forEach((i) => {
        const c = stripEditor(pages[i].cloneNode(true));
        $$('img', c).forEach((im) => {
          const k = im.dataset.dkImg;
          const src = im.getAttribute('src') || '';
          const same = originals.get(k) === src;
          if (!same && src.length > BIG_IMAGE) bigImage = true;
          if (originals.has(k) && (same || src.length > BIG_IMAGE)) im.setAttribute('src', '@@IMG' + k + '@@');
        });
        saved[i] = $('.dk-page-inner', c).innerHTML;
      });
      localStorage.setItem(DRAFT_KEY, JSON.stringify({time: Date.now(), pages: saved, book, bigImage, ...(ext.draft ? {more: ext.draft()} : {})}));
      draftBroken = false;
    } catch (e) {
      draftBroken = true; // 저장 공간이 모자라거나 막혀 있어도 편집은 계속된다
    }
    showStatus();
  }
  // 뒤쪽을 막고 단추 하나를 고르게 한다. 고른 단추의 이름을 돌려준다
  function askModal(message, buttons) {
    return new Promise((resolve) => {
      const modal = document.createElement('div');
      modal.className = 'dk-ui dk-modal';
      modal.innerHTML = `<div class="dk-banner" role="alertdialog" aria-modal="true"><span>${message}</span>${buttons.map(([a, t]) => `<button data-a="${a}">${t}</button>`).join('')}</div>`;
      const blocked = [$('#dk-workspace'), bar];
      blocked.forEach((e) => {
        e.inert = true;
      });
      modalOpen = true;
      modal.addEventListener('click', (e) => {
        const act = e.target.dataset.a;
        if (!act) return;
        modal.remove();
        modalOpen = false;
        blocked.forEach((b) => {
          b.inert = false;
        });
        resolve(act);
      });
      document.body.append(modal);
      $('button', modal).focus();
    });
  }
  function readDraft(k) {
    try {
      const d = JSON.parse(localStorage.getItem(k) || 'null');
      return d && d.pages ? d : null;
    } catch (e) {
      return null;
    }
  }
  // 먼저 고르게 한다. 고르지 않고 고치거나 저장하면 옛 임시 저장과 섞여 글이 사라질 수 있다
  function offerDraft() {
    const read = (k) => {
      const d = readDraft(k);
      return d && !included.has(d.time) ? d : null;
    };
    // 이 자리에서 쓰다 만 글이 없으면, 이름을 바꾸거나 옮기기 전의 자리(또는 사본)에 남은 것을 찾는다.
    // 옮긴 파일인지 사본인지 알 수 없으니 어디서 쓴 글인지 밝히고 묻는다. 가져오지 않겠다고 하면 그 글은 그대로 두고 다시 묻지 않는다
    const SKIP_KEY = 'dk-skip:' + DRAFT_KEY;
    let from = DRAFT_KEY;
    let draft = read(DRAFT_KEY);
    if (!draft) {
      let skip = 0;
      try {
        skip = Number(localStorage.getItem(SKIP_KEY)) || 0;
        Object.keys(localStorage).filter((k) => k === DRAFT_DOC || k.startsWith(DRAFT_DOC + ':')).forEach((k) => {
          const d = read(k);
          if (d && d.time > Math.max(skip, draft ? draft.time : 0)) [draft, from] = [d, k];
        });
      } catch (e) {}
    }
    if (!draft) return;
    const other = from !== DRAFT_KEY;
    let place = '';
    try {
      place = decodeURIComponent(from.slice(DRAFT_DOC.length + 1).split('/').pop() || '');
    } catch (e) {}
    const when = new Date(draft.time);
    const pad = (n) => String(n).padStart(2, '0');
    const at = `${when.getMonth() + 1}/${when.getDate()} ${pad(when.getHours())}:${pad(when.getMinutes())}`;
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const message = `${other ? `이 문서를 다른 자리${place ? `(${esc(place)})` : ''}에서 고치다가 저장하지 않은 글이 있습니다(${at}). 이 파일로 가져올까요?` : `저장하지 않은 편집이 있습니다(${at}).`}${draft.bigImage ? ' 바꾼 그림은 크기가 커서 함께 남기지 못했습니다. 불러온 뒤 다시 넣어 주세요.' : ''}`;
    askModal(message, other ? [['load', '가져오기'], ['drop', '가져오지 않기']] : [['load', '불러오기'], ['drop', '버리기']]).then((act) => {
      if (act === 'drop') {
        try {
          if (other) localStorage.setItem(SKIP_KEY, String(draft.time));
          else localStorage.removeItem(DRAFT_KEY);
        } catch (err) {}
        return;
      }
      Object.entries(draft.pages).forEach(([i, html]) => {
        if (!pages[i]) return;
        originals.forEach((src, k) => {
          html = html.split('@@IMG' + k + '@@').join(src);
        });
        const top = innerOf(pages[i]);
        top.innerHTML = html;
        markHosts(top);
        touched.add(Number(i));
      });
      if (draft.book && draft.book.pages) book.pages.forEach((p, i) => Object.assign(p, draft.book.pages[i]));
      book.pages.forEach((p, i) => {
        picker.options[i].textContent = pageName(i);
      });
      if (ext.restore) ext.restore(draft.more);
      included.add(draft.time);
      dirty = true;
      revision++;
      go(index);
    });
  }

  // 편집을 끈 채 열리므로 고칠 수 있는 문서라는 것을 처음 한 번 잠깐 알린다. 누르기를 가로막지 않는다
  function tellEdit() {
    if (editing || modalOpen) return;
    const KEY_TIP = 'dk-tip:' + docId;
    try {
      if (localStorage.getItem(KEY_TIP)) return;
      localStorage.setItem(KEY_TIP, '1');
    } catch (e) {}
    const tip = document.createElement('div');
    tip.className = 'dk-ui dk-tip';
    tip.setAttribute('role', 'status');
    document.body.append(tip);
    const where = editBtn.getClientRects().length ? "'편집'을" : "'더 보기'의 '편집'을"; // 보고서를 휴대폰으로 볼 때
    tip.textContent = COARSE ? where + ' 누르면 글자를 고칠 수 있습니다' : '글자를 두 번 누르면 고칠 수 있습니다';
    setTimeout(() => tip.classList.add('dk-gone'), 5000);
    setTimeout(() => tip.remove(), 5400);
  }

  // ── 시작 ──
  // 만들 때 숨겨진 쪽(자체 슬라이드 CSS)을 드러낸다
  $$('.dk-source-page', doc).forEach((s) => {
    const c = getComputedStyle(s);
    if (c.display === 'none') s.style.setProperty('display', 'block', 'important');
    if (c.visibility !== 'visible') s.style.setProperty('visibility', 'visible', 'important');
    if (c.opacity === '0') s.style.setProperty('opacity', '1', 'important');
  });
  const firstHash = location.hash.slice(1);
  const firstHit = firstHash ? findAnchor(firstHash, true) : null;
  showPage(firstHit ? firstHit.i : Number(firstHash || 1) - 1);
  pages.forEach((p) => markHosts(innerOf(p)));
  [noteKey, noteText].forEach((n) => {
    n.dataset.dkHost = '';
    n.spellcheck = false;
  });
  document.execCommand('styleWithCSS', false, true);
  $('#dk-save').addEventListener('click', save);
  // ── 인쇄·PDF ──
  // 편집 표시를 걷고 쪽마다 한 장씩 찍는다. PDF는 브라우저 인쇄 창에서 'PDF로 저장'으로 만든다
  // 그동안 문서 제목을 파일 이름으로 바꿔 PDF 기본 이름이 HTML 파일과 같게 한다
  let printTitle = null;
  window.addEventListener('beforeprint', () => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    getSelection().removeAllRanges();
    if (printTitle === null) printTitle = document.title;
    document.title = ext.printName ? ext.printName() : FILE_NAME.replace(/\.html?$/i, '');
  });
  window.addEventListener('afterprint', () => {
    if (printTitle !== null) document.title = printTitle;
    printTitle = null;
  });
  // 아이폰은 다른 사이트 안에 띄운 문서를 인쇄하면 바깥 사이트 화면을 통째로 찍는다. 문서만 새 탭에 띄워 거기서 인쇄하게 한다
  const framed = IOS && window.top !== window;
  const printDoc = async () => {
    if (modalOpen) return;
    if (!framed) return window.print();
    const act = await askModal('이 문서는 다른 사이트 안에 열려 있어, 지금 인쇄하면 그 사이트 화면이 찍힙니다. 새 탭에서 연 뒤 인쇄를 눌러 주세요.', [['go', '새 탭에서 열기'], ['cancel', '취소']]);
    if (act !== 'go') return;
    // 바깥 사이트가 새 탭을 막았거나(null) 새 탭에 쓰지 못하게 했으면(오류) 파일로 받아 인쇄하게 한다
    let tab = null;
    try {
      tab = window.open('', '_blank');
      tab.document.write(cleanHtml());
      tab.document.close();
    } catch (e) {
      if (tab) tab.close();
      askModal('새 탭을 열지 못했습니다. <b>저장</b>으로 파일을 받아 연 뒤 인쇄하세요.', [['cancel', '확인']]);
    }
  };
  $('#dk-print').addEventListener('click', printDoc);
  $('#dk-pdf').addEventListener('click', async () => {
    if (modalOpen) return;
    if (framed) return printDoc();
    const act = await askModal(IOS ? '인쇄 창이 열리면 위쪽의 <b>공유 단추</b>를 누르고 <b>파일에 저장</b>을 고르세요.' : '인쇄 창이 열리면 대상(프린터)을 <b>PDF로 저장</b>으로 고르세요.', [['go', '인쇄 창 열기'], ['cancel', '취소']]);
    if (act === 'go') setTimeout(printDoc, 50);
  });
  editBtn.addEventListener('click', () => setEditing(!editing));
  if (window.ResizeObserver) {
    const watch = new ResizeObserver((list) => list.forEach((x) => x.target.parentElement.classList.contains('dk-whole') && setTall(x.target.parentElement)));
    pages.filter((p) => !pageHeight(p)).forEach((p) => watch.observe(innerOf(p)));
  }
  resize();
  // 끈 채로 연다. 만들 때 켠 채로 열리게 고른 문서(앞머리 edit: on, --edit on)만 켠다
  setEditing(book.edit === 'on');
  // ── 휴대폰: 눕히면 꽉 차게, 밀면 넘어가게 ──
  // 눕힌 휴대폰은 화면이 낮아 조작 막대와 안내 줄이 자리를 차지하면 장표가 절반으로 줄어든다. 둘을 숨기고 쪽을 화면에 꽉 채운다.
  // 화면을 누르면 막대가 위에 겹쳐 나왔다가 저절로 숨는다. 편집을 켜면 막대를 붙박아 둔다. 보고서(보기가 있는 문서)는 제 배치를 쓴다
  let barTimer = 0;
  let wasEditing = false;
  function hideTop() {
    if (document.activeElement === picker) return showTop(3000); // 쪽 목록을 펼쳐 놓은 동안은 두고 본다
    clearTimeout(barTimer);
    document.body.classList.remove('dk-bar');
  }
  function showTop(ms) {
    document.body.classList.add('dk-bar');
    clearTimeout(barTimer);
    barTimer = setTimeout(hideTop, ms);
  }
  function setLow(on) {
    if (on === low) return;
    low = on;
    document.body.classList.toggle('dk-low', on);
    if (on) wasEditing = editing;
    setEditing(on ? false : editing || wasEditing);
    if (on) showTop(3500);
    else hideTop();
    resize();
    if (reading) pages[index].scrollIntoView({block: 'start'});
  }
  if (COARSE && !view) {
    const lowScreen = matchMedia('(orientation:landscape) and (min-width:480px) and (max-height:480px)');
    lowScreen.addEventListener('change', () => setLow(lowScreen.matches));
    setLow(lowScreen.matches);
    ['pointerdown', 'scroll', 'change'].forEach((t) => bar.addEventListener(t, () => low && showTop(4000)));
    picker.addEventListener('change', () => picker.blur());
    const LIVE = '.dk-ui,a,button,input,select,textarea,label,summary,audio,video';
    document.addEventListener('click', (e) => {
      if (!low || editing || modalOpen || !e.target.closest || e.target.closest(LIVE) || !getSelection().isCollapsed) return;
      if (document.body.classList.contains('dk-bar')) hideTop();
      else showTop(4000);
    });
    // 옆으로 밀어 넘기기. 편집 중, 크게 벌려 본 때, 옆으로 밀어 보는 넓은 표 안, 화면 끝(브라우저의 뒤로 가기)에서는 하지 않는다
    let from = null;
    const slides = (e) => {
      for (let x = e; x && x !== viewport; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 1 && scrollable(getComputedStyle(x).overflowX)) return true;
      return viewport.scrollWidth > viewport.clientWidth + 1;
    };
    viewport.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      const zoomed = window.visualViewport && visualViewport.scale > 1.05;
      from = e.touches.length > 1 || editing || reading || modalOpen || zoomed || t.clientX < 24 || t.clientX > innerWidth - 24 || e.target.closest('input,select,textarea,audio,video') || slides(e.target) ? null : {x: t.clientX, y: t.clientY, at: Date.now()};
    }, {passive: true});
    // 쪽을 넘기는 손짓은 브라우저에 넘기지 않는다. 넘기면 앞 기록이 있을 때 이전 쪽 대신 문서를 떠난다
    viewport.addEventListener('touchmove', (e) => {
      if (!from || !e.cancelable) return;
      const t = e.touches[0];
      if (!from.mine && (Math.abs(t.clientX - from.x) <= Math.abs(t.clientY - from.y) || !getSelection().isCollapsed)) return;
      from.mine = true;
      e.preventDefault();
    }, {passive: false});
    viewport.addEventListener('touchend', (e) => {
      if (!from) return;
      const dx = e.changedTouches[0].clientX - from.x;
      const dy = e.changedTouches[0].clientY - from.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy) && Date.now() - from.at < 800 && getSelection().isCollapsed) go(near(dx < 0 ? 1 : -1));
      from = null;
    }, {passive: true});
  }
  if (!root.requestFullscreen) $('#dk-full').hidden = true; // 아이폰에는 전체화면이 없어 눌러도 아무 일이 없다
  setInterval(timer, 250);
  // 그림과 글꼴을 기다리되 상한을 둔다. 응답 없는 서버나 지연 로딩 그림 때문에 뷰어가 준비되지 못하는 일이 없게 한다
  const ready = () =>
    Promise.race([
      Promise.all($$('img', doc).map((i) => (i.complete ? null : new Promise((r) => {
        i.addEventListener('load', r, {once: true});
        i.addEventListener('error', r, {once: true});
      })))).then(() => document.fonts.ready),
      new Promise((r) => setTimeout(r, IMAGE_WAIT)),
    ]);
  function measureBase() {
    const was = index;
    base = atFullScale(() =>
      pages.map((s, i) => {
        pages.forEach((o, j) => o.classList.toggle('dk-active', j === i));
        return measurePage(s);
      }),
    );
    pages.forEach((o, j) => o.classList.toggle('dk-active', j === was));
  }
  ready().then(() => {
    resize();
    // 기준값은 처음 문서에서 한 번만 재고 파일에 함께 저장한다(넘친 채 저장해도 경고가 살아 있게)
    const kept = $('#dk-base').textContent.trim();
    if (kept) {
      base = JSON.parse(kept);
      swept = false;
    } else {
      measureBase();
      // 상한을 넘겨 늦게 도착한 그림·글꼴은 자리를 밀어내므로, 아직 고치지 않았으면 기준값을 다시 잰다
      const remeasure = () => {
        if (revision) return;
        measureBase();
        checkOverflow();
      };
      $$('img', doc).filter((i) => !i.complete).forEach((i) => i.addEventListener('load', remeasure, {once: true}));
      if (document.fonts.status !== 'loaded') document.fonts.ready.then(remeasure);
    }
    checkOverflow();
    scrollToAnchor(firstHit);
    offerDraft();
    tellEdit();
    document.documentElement.dataset.dkReady = '1';
  });
  window.dkKit = {
    cleanHtml,
    go,
    state: () => ({index, reading, editing, dirty, pages: pages.length, book, view, shown: viewPages()}),
    ext, pages, near, touch, rename, setEditing, toggleRead, resize, save, printDoc, askModal, showStatus, checkOverflow, fileName: FILE_NAME,
  };
})();
