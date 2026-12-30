// 키트에 든 목소리(1.10.0). 보고서를 만들 때 이 PC 안에서 설명을 녹음해 문서에 담는다. 인터넷도 키도 쓰지 않는다.
// 엔진과 모델은 실행 파일에 싣지 않고 옆 폴더(~/.doc-kit/voice)에 둔다. 훅이 턴마다 실행 파일을 읽으므로 가벼워야 한다
import {spawnSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {Worker} from 'node:worker_threads';
import {encodeSpeech, guardTemp} from './browser.mjs';
import {estimate, fresh, speechOf} from '../report/parse.mjs';
import {josa} from '../report/text.mjs';

export const HOUSE = ['태강', '단아'];
export const HOUSE_DEFAULT = HOUSE[0];
const RATE = 24000;
const squash = (s) => String(s || '').normalize('NFC').replace(/\s/g, '');
export const houseName = (s) => HOUSE.find((n) => squash(s).startsWith(n)) || null;

// 목소리 폴더: 시험용으로 정한 곳, 설치된 곳, 스킬 묶음 안(설치 전이나 개발 중)
export const voiceHome = (home = os.homedir()) => path.join(home, '.doc-kit', 'voice');
const FILES = ['voice.js', 'voice.gguf', 'manifest.json'];
const whole = (d) => FILES.every((f) => fs.existsSync(path.join(d, f)));
// DOC_KIT_VOICE=none이면 목소리를 담지 않는다(시험을 빨리 돌릴 때)
const muted = () => process.env.DOC_KIT_VOICE === 'none';
export function voiceDir(home = process.env.DOC_KIT_HOME || os.homedir()) {
  if (process.env.DOC_KIT_VOICE) return whole(process.env.DOC_KIT_VOICE) ? process.env.DOC_KIT_VOICE : null;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [path.resolve(here, '..', 'assets', 'voice'), voiceHome(home), path.resolve(here, '..', 'voice'), path.resolve(here, '..', '..', 'skill', 'html-doc-kit', 'assets', 'voice')].find(whole) || null;
}
// 파일이 온전한지. 받다 만 모델로 읽으면 엉뚱한 소리가 난다
export function voiceState(dir = voiceDir()) {
  if (!dir) return {ok: false, why: '목소리 파일이 없습니다'};
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf-8'));
    for (const [name, sum] of Object.entries(sums(m))) {
      if (crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex') !== sum) return {ok: false, dir, why: `목소리 파일(${name})이 온전하지 않습니다`};
    }
    return {ok: true, dir, version: m.version};
  } catch (e) {
    return {ok: false, dir, why: `목소리 파일을 읽지 못했습니다(${e.message})`};
  }
}
const sums = (m) => Object.fromEntries(['voice.js', 'voice.gguf'].map((f) => [f, m.files?.[f]?.sha256]).filter(([, s]) => s));

// 조각마다 다른 일꾼이 읽는다. 한 사람 목소리 모델이 작아 여럿을 띄워도 메모리가 적게 든다
const WORK = `const {parentPort, workerData: w} = require('node:worker_threads');
(async () => {
  const {loadVoice} = await import(w.js);
  const v = loadVoice(new Uint8Array(require('node:fs').readFileSync(w.model)));
  parentPort.on('message', ({n, text}) => {
    try {
      const {pcm, words, spoken, skipped} = v.speak(text, {voice: v.voices.find((x) => x.name === w.voice).id});
      parentPort.postMessage({n, pcm, words, spoken, skipped});
    } catch (e) {
      parentPort.postMessage({n, error: e.message});
    }
  });
  parentPort.postMessage({ready: 1});
})().catch((e) => parentPort.postMessage({dead: e.message}));`;
export function speakAll(texts, voice, dir, cores = os.availableParallelism?.() || os.cpus().length) {
  const team = Math.max(1, Math.min(texts.length, 4, cores - 1));
  const out = new Array(texts.length);
  let next = 0;
  let left = texts.length;
  return new Promise((resolve, reject) => {
    const crew = Array.from({length: team}, () => new Worker(WORK, {eval: true, workerData: {js: pathToFileURL(path.join(dir, 'voice.js')).href, model: path.join(dir, 'voice.gguf'), voice}}));
    const end = (fn, v) => Promise.all(crew.map((w) => w.terminate())).then(() => fn(v));
    for (const w of crew) {
      const give = () => next < texts.length && w.postMessage({n: next, text: texts[next++]});
      w.on('error', (e) => end(reject, e));
      w.on('message', (m) => {
        if (m.dead) return end(reject, new Error(m.dead));
        if (!m.ready) {
          out[m.n] = m;
          if (!--left) return end(resolve, out);
        }
        give();
      });
    }
  });
}

// 엔진에 준 글(숫자가 든 자막)의 어절 시각 → 읽는 글(숫자를 말로 푼 글)의 글자 시각.
// 숫자가 아닌 어절은 두 글에서 같다. 같은 어절을 순서대로 짝지어 닻으로 삼고, 사이는 글자 수로 나눈다
export function timesFrom(text, words, say, dur) {
  const cut = (s) => [...s.matchAll(/\S+/g)].map((m) => ({i: m.index, w: m[0].replace(/[^가-힣a-z0-9]/gi, '')}));
  const a = words.map((x) => ({...x, w: text.slice(x.i, x.i + x.n).replace(/[^가-힣a-z0-9]/gi, '')})).filter((x) => x.w);
  const b = cut(say).filter((x) => x.w);
  const last = a.length ? a[a.length - 1].end : dur;
  const L = Array.from({length: a.length + 1}, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i].w === b[j].w ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pins = []; // [읽는 글의 글자 자리, 초]
  const pin = (at, t) => at > (pins.at(-1)?.[0] ?? -1) && pins.push([at, Math.max(pins.at(-1)?.[1] ?? 0, Math.min(t, dur))]);
  let i = 0;
  let j = 0;
  pin(0, a[0]?.start ?? 0);
  while (i < a.length && j < b.length) {
    if (a[i].w === b[j].w && L[i][j] === L[i + 1][j + 1] + 1) {
      pin(b[j].i, a[i].start);
      const stop = b[j].i + (/^\S+/.exec(say.slice(b[j].i))?.[0].length || 0);
      pin(stop, a[i].end);
      i++;
      j++;
      // 짝이 없는 어절은 앞뒤 쉼을 넘지 않게, 앞 어절이 끝난 자리가 아니라 제 첫 어절의 시작에서 잇는다
      if (i < a.length && j < b.length && a[i].w !== b[j].w) pin(b[j].i, a[i].start);
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  pin(say.length, last);
  if (pins.at(-1)[0] < say.length) pins.push([say.length, Math.max(pins.at(-1)[1], last)]);
  const at = new Array(say.length + 1);
  for (let k = 1; k < pins.length; k++) {
    const [[p, t], [q, u]] = [pins[k - 1], pins[k]];
    for (let x = p; x <= q; x++) at[x] = Math.round((t + ((x - p) / (q - p)) * (u - t)) * 100) / 100;
  }
  if (pins.length === 1) at.fill(pins[0][1]);
  return at;
}

export function wavOf(pcm, rate = RATE) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(36 + pcm.length * 2, 4);
  b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'latin1');
  b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767), 44 + i * 2);
  return b;
}
// 맥에 든 도구로 wav를 m4a로 줄인다. 다른 PC에서는 null
export function shrink(wav) {
  if (process.platform !== 'darwin' || process.env.DOC_KIT_SHRINK === 'none') return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-kit-voice-'));
  const drop = guardTemp(dir);
  try {
    fs.writeFileSync(path.join(dir, 'a.wav'), wav);
    const r = spawnSync('/usr/bin/afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '48000', path.join(dir, 'a.wav'), path.join(dir, 'a.m4a')], {stdio: 'ignore'});
    return r.status === 0 ? fs.readFileSync(path.join(dir, 'a.m4a')) : null;
  } catch {
    return null;
  } finally {
    drop();
  }
}
// 소리 → {b64, mime, late}. late는 줄이면서 앞에 붙은 무음(초). 브라우저가 줄이고, 못 줄이면 맥의 도구로, 그것도 없으면 wav 그대로 둔다
async function packAll(list) {
  const got = process.env.DOC_KIT_SHRINK ? null : await encodeSpeech(list, RATE).catch(() => null);
  return list.map((pcm, i) => {
    if (got?.[i]) return {b64: got[i].b64, mime: 'audio/webm', late: got[i].late};
    const wav = wavOf(pcm);
    const small = shrink(wav);
    return small ? {b64: small.toString('base64'), mime: 'audio/mp4', late: 0} : {b64: wav.toString('base64'), mime: 'audio/wav', late: 0};
  });
}

const looseOf = ({doc, audio}) => doc.cues.filter((c) => c.voice?.made === 'kit' && c.voice.mime === 'audio/wav' && audio[c.id]);
// 브라우저가 없던 곳에서 줄이지 못한 채(wav) 담은 녹음을 줄인다. 다시 읽지 않고 담긴 소리를 그대로 쓴다. 줄인 개수를 준다
export async function tighten(report, skip = []) {
  const {audio} = report;
  const loose = looseOf(report).filter((c) => !skip.includes(c));
  if (!loose.length || process.env.DOC_KIT_SHRINK) return 0;
  const got = await encodeSpeech(loose.map((c) => {
    const b = Buffer.from(audio[c.id], 'base64').subarray(44);
    return Float32Array.from({length: b.length >> 1}, (_, i) => b.readInt16LE(i * 2) / 32767);
  }), RATE).catch(() => null);
  let n = 0;
  loose.forEach((c, i) => {
    if (!got?.[i]) return;
    const shift = (t) => Math.round((t + got[i].late) * 100) / 100;
    c.voice = {...c.voice, mime: 'audio/webm', dur: shift(c.voice.dur), at: c.voice.at.map(shift)};
    audio[c.id] = got[i].b64;
    estimate(c);
    n++;
  });
  return n;
}
const looseNote = (report) => {
  const loose = looseOf(report);
  const mb = loose.reduce((a, c) => a + report.audio[c.id].length, 0) / 1e6;
  return loose.length ? `크롬이나 엣지를 띄우지 못해 녹음 ${loose.length}개를 줄이지 못했습니다(문서에서 약 ${mb.toFixed(1)}MB). 브라우저를 띄울 수 있는 곳에서 같은 명령을 다시 실행하면 5분의 1 아래로 줄어듭니다` : '';
};

// 조각들을 키트 목소리로 읽어 [{c, b64, voice}]로 준다
export async function houseSynth(cues, name) {
  const st = voiceState();
  if (!st.ok) throw new Error(st.why);
  const texts = cues.map(speechOf);
  const said = await speakAll(texts, name, st.dir);
  const bad = said.findIndex((r) => r.error || !(r.pcm?.length > RATE * 0.2));
  if (bad >= 0) throw new Error(`"${cues[bad].id}"을 읽지 못했습니다${said[bad].error ? `(${said[bad].error})` : ''}`);
  const files = await packAll(said.map((r) => r.pcm));
  return cues.map((c, i) => {
    const {b64, mime, late} = files[i];
    const dur = Math.round((said[i].pcm.length / RATE + late) * 100) / 100;
    const words = said[i].words.map((w) => ({...w, start: w.start + late, end: w.end + late}));
    return {c, b64, spoken: said[i].spoken, skipped: said[i].skipped || [], voice: {name, say: c.say, dur, at: timesFrom(texts[i], words, c.say, dur), mime, made: 'kit'}};
  });
}
export function putVoices(report, out) {
  for (const {c, b64, voice} of out) {
    c.voice = voice;
    report.audio[c.id] = b64;
    estimate(c);
  }
}

// 만들거나 되돌릴 때 소리가 없는 설명을 키트 목소리로 채운다. 못 채워도 문서는 만든다(여는 기기의 목소리로 읽는다)
//   앞머리 "목소리: 단아"  그 목소리로   "목소리: 없음"  담지 않는다   적지 않으면 앞 판의 키트 목소리, 그것도 없으면 태강
// stale: 이미 담긴 것 가운데 글이 바뀐 조각만 다시 녹음한다(완성 파일을 손볼 때. 일부러 뺀 음성을 되살리지 않는다)
const NONE = /^(?:없음|없이|안함|담지않음|pc|피시|기기|휴대폰|끔)/i;
export async function fillVoices(report, warn, note, {stale = false} = {}) {
  const {doc, audio} = report;
  if (!doc.cues.length) return;
  const said = squash(doc.meta['목소리']);
  const mine = houseName(said);
  if (NONE.test(said)) {
    for (const c of doc.cues) if (c.voice?.made === 'kit') {
      delete c.voice;
      delete audio[c.id];
      estimate(c);
    }
  } else if (!muted()) {
    const name = mine || houseName(doc.cues.find((c) => c.voice?.made === 'kit')?.voice.name) || HOUSE_DEFAULT;
    const todo = doc.cues.filter((c) => (stale ? c.voice && !fresh(c) : !fresh(c) || !audio[c.id]) || (mine && c.voice?.made === 'kit' && c.voice.name !== mine));
    await tighten(report, todo);
    if (todo.length) {
      if (said && !mine) warn(`앞머리에 적은 목소리(${doc.meta['목소리']})는 키트에 든 목소리(${HOUSE.join(', ')})가 아니어서 ${josa(name, '으로로')} 담습니다. 타입캐스트 목소리는 voice 명령으로 담습니다`);
      try {
        putVoices(report, await houseSynth(todo, name));
        const other = [...new Set(doc.cues.filter((c) => c.voice && c.voice.made !== 'kit').map((c) => c.voice.name))];
        const which = todo.length === doc.cues.length ? '설명 전체' : `설명 ${todo.length}개(${todo.map((c) => c.id).join(', ')})`;
        if (other.length) note(`${which}를 키트의 ${name} 목소리로 녹음해 담았습니다. 나머지는 ${other.join(', ')} 목소리입니다. 한 목소리로 맞추려면 voice 명령으로 그 설명만 다시 담으세요`);
        else note(`${which}를 ${name} 목소리로 녹음해 담았습니다. AI로 만든 가상 목소리이고, 글은 이 PC 밖으로 나가지 않았습니다. 바꾸려면 원고 앞머리에 "목소리: ${HOUSE.find((n) => n !== name)}", 담지 않으려면 "목소리: 없음"을 적으세요`);
      } catch (e) {
        warn(`키트 목소리를 담지 못했습니다: ${e.message}. 여는 기기의 목소리로 읽습니다. install을 다시 실행한 뒤 voice --voice ${josa(name, '으로로')} 담을 수 있습니다`);
      }
    }
  }
  const loose = looseNote(report);
  if (loose) warn(loose);
  const old = doc.cues.filter((c) => c.voice && !fresh(c));
  if (old.length) warn(`글이 바뀐 설명 ${old.length}개(${old.map((c) => c.id).join(', ')})는 담긴 음성을 쓰지 못해 여는 기기의 목소리로 읽습니다. voice 명령으로 다시 담으세요`);
}
