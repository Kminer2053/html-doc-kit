// voice: 의사결정 보고서의 설명 대본에 목소리를 담는다(1.9.0)
//   --voice 이름   타입캐스트로 합성한다. 대본이 인터넷으로 나가므로 --agree 없이는 보내지 않는다
//   --from 폴더    이미 만든 음성(직접 녹음, PC에서 만든 음성)을 넣는다. 인터넷을 쓰지 않는다
//   --script 폴더  읽을 글을 조각마다 .txt로 낸다. 녹음하거나 다른 목소리 프로그램에 넣을 때 쓴다
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {decodeRecordings} from './browser.mjs';
import {estimate, fresh} from '../report/parse.mjs';

const API = () => process.env.TYPECAST_API_URL || 'https://api.typecast.ai';
const MODEL = 'ssfm-v31';
const TYPES = {'.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.webm': 'audio/webm'};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 설명 이름을 파일 이름으로 쓸 때: 폴더를 벗어나거나 파일 이름에 못 쓰는 글자를 바꾼다
const fileOf = (id) => String(id).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '_');
const squash = (s) => String(s).normalize('NFC').replace(/\s/g, '');

// 맥에 든 도구로 wav를 m4a로 줄인다. 다른 PC에서는 받은 그대로 둔다
function shrink(wav) {
  if (process.platform !== 'darwin') return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-kit-voice-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.wav'), wav);
    const r = spawnSync('/usr/bin/afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '48000', path.join(dir, 'a.wav'), path.join(dir, 'a.m4a')], {stdio: 'ignore'});
    return r.status === 0 ? fs.readFileSync(path.join(dir, 'a.m4a')) : null;
  } catch {
    return null;
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

async function ask(url, key, body) {
  for (let i = 0; ; i++) {
    let res;
    try {
      res = await fetch(url, {method: body ? 'POST' : 'GET', headers: {'X-API-KEY': key, ...(body ? {'content-type': 'application/json'} : {})}, ...(body ? {body: JSON.stringify(body)} : {}), signal: AbortSignal.timeout(90000)});
    } catch (e) {
      if (i < 2) {
        await sleep(1500 * (i + 1));
        continue;
      }
      throw new Error(`타입캐스트에 연결하지 못했습니다(${e.cause?.code || e.name})`);
    }
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && i < 3) {
      await sleep(2000 * (i + 1));
      continue;
    }
    const why = {401: '키가 맞지 않습니다', 402: '남은 사용량이 모자랍니다', 403: '이 키로는 쓸 수 없습니다', 429: '요청이 너무 잦습니다'}[res.status] || '요청을 받지 않았습니다';
    throw new Error(`타입캐스트 합성 실패: ${why}(${res.status})`);
  }
}
async function findVoice(name, key) {
  if (/^tc_/.test(name)) return {id: name, name};
  const list = await ask(`${API()}/v3/voices?model=${MODEL}`, key);
  const names = (v) => (typeof v.voice_name === 'string' ? [v.voice_name] : Object.values(v.voice_name || {}));
  const all = Array.isArray(list) ? list : list.voices || list.result || [];
  const hit = all.find((v) => names(v).some((n) => squash(n).toLowerCase() === squash(name).toLowerCase()));
  if (!hit) throw new Error(`"${name}" 목소리를 찾지 못했습니다. 타입캐스트의 목소리 이름이나 tc_로 시작하는 번호를 적으세요`);
  return {id: hit.voice_id, name};
}
// 응답의 글자별 시각 → 대본 글자마다의 시작 시각. 빈칸과 부호가 빠져 와도 순서대로 맞춘다
export function timesOf(say, chars, dur) {
  const at = new Array(say.length + 1).fill(null);
  const flat = chars.flatMap((c) => [...String(c.text ?? c.character ?? '')].map((ch, i, a) => ({ch, t: c.start + ((c.end - c.start) * i) / a.length, end: c.end}))).filter((c) => /\S/.test(c.ch));
  let k = 0;
  let hit = 0;
  for (let i = 0; i < say.length; i++) {
    if (/\s/.test(say[i])) continue;
    // 바로 다음 글자가 아니면 몇 글자 안에서 다시 맞춘다
    let j = k;
    while (j < flat.length && j < k + 6 && flat[j].ch !== say[i]) j++;
    if (flat[j]?.ch !== say[i]) continue;
    at[i] = flat[j].t;
    k = j + 1;
    hit++;
  }
  at[say.length] = Math.min(dur, flat.length ? flat[flat.length - 1].end : dur);
  let next = at[say.length];
  for (let i = say.length - 1; i >= 0; i--) {
    if (at[i] === null) at[i] = next;
    next = at[i];
  }
  const need = say.replace(/[\s.,?!…·:;'"“”‘’()]/g, '').length || 1;
  return {at: at.map((t) => Math.round(t * 100) / 100), ok: hit / need >= 0.8};
}

async function synth(cues, all, name, opts, log) {
  const key = process.env.TYPECAST_API_KEY;
  const letters = cues.reduce((a, c) => a + c.say.length, 0);
  const near = new Set(cues.flatMap((c) => [all[all.indexOf(c) - 1], all[all.indexOf(c) + 1]]).filter((c) => c && !cues.includes(c))).size;
  if (!opts.agree) throw new Error(`설명 대본 ${cues.length}개(${letters}자)를 타입캐스트(api.typecast.ai)로 보내 합성합니다. ${near ? `앞뒤 말투를 잇기 위해 바로 앞뒤 설명 ${near}개의 글도 함께 보냅니다. ` : ''}보고서의 다른 내용은 보내지 않습니다. 대본이 회사 밖으로 나가도 되는지 사용자에게 확인한 뒤 --agree를 붙여 다시 실행하세요. 밖으로 내보낼 수 없으면 PC 목소리를 그대로 쓰거나 --from으로 녹음을 넣으세요`);
  if (!key) throw new Error('환경변수 TYPECAST_API_KEY가 없습니다. 타입캐스트에서 받은 키를 환경변수로 넣고 다시 실행하세요. 키를 원고나 문서에 적지 마세요');
  const v = await findVoice(name, key);
  const mac = process.platform === 'darwin';
  const out = [];
  for (const c of cues) {
    const i = all.indexOf(c);
    const r = await ask(`${API()}/v1/text-to-speech/with-timestamps?granularity=char`, key, {
      voice_id: v.id, text: c.say, model: MODEL, language: 'kor',
      prompt: {emotion_type: 'smart', ...(all[i - 1] ? {previous_text: all[i - 1].say} : {}), ...(all[i + 1] ? {next_text: all[i + 1].say} : {})},
      output: {target_lufs: -18, audio_format: mac ? 'wav' : 'mp3'},
    });
    const raw = Buffer.from(r.audio || '', 'base64');
    if (!raw.length) throw new Error(`"${c.id}"의 음성이 오지 않았습니다`);
    const small = mac ? shrink(raw) : null;
    const dur = Math.round((r.audio_duration || r.characters?.at(-1)?.end || 0) * 100) / 100;
    const t = timesOf(c.say, r.characters || [], dur);
    const type = small ? 'audio/mp4' : raw.subarray(0, 4).toString() === 'RIFF' ? 'audio/wav' : 'audio/mpeg';
    if (dur > 0.3 && t.ok) out.push({c, b64: (small || raw).toString('base64'), voice: {name: v.name, say: c.say, dur, at: t.at, mime: type}});
    else {
      // 시각 정보가 모자라면 소리의 쉼을 보고 맞춘다(녹음을 넣을 때와 같은 길)
      const [d] = await decodeRecordings(opts.file, [{id: c.id, name: `${c.id}.${type === 'audio/wav' ? 'wav' : type === 'audio/mpeg' ? 'mp3' : 'm4a'}`, type, b64: (small || raw).toString('base64')}], v.name);
      if (d.error) throw new Error(`"${c.id}": ${d.error}`);
      out.push({c, b64: d.b64, voice: d.voice});
    }
    log(`합성: ${c.id} ${out.at(-1).voice.dur}초`);
  }
  return out;
}

async function recordings(cues, dir, name, file) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`음성 폴더를 찾지 못했습니다: ${dir}`);
  const files = fs.readdirSync(dir).filter((f) => TYPES[path.extname(f).toLowerCase()]);
  const want = (f) => {
    const n = squash(f.replace(/\.[^.]+$/, ''));
    const is = (t) => cues.find((c) => squash(c.id) === t || squash(fileOf(c.id)) === t);
    return is(n) || is(n.replace(/^\d+[._-]+/, ''));
  };
  const list = [];
  const lost = [];
  // 같은 이름이 여러 형식으로 있으면 작은 형식을 쓴다
  const rank = (f) => ['.m4a', '.mp4', '.aac', '.mp3', '.ogg', '.webm', '.wav'].indexOf(path.extname(f).toLowerCase());
  for (const f of files.sort((a, b) => rank(a) - rank(b))) {
    const c = want(f);
    if (!c) lost.push(f);
    else if (!list.some((x) => x.id === c.id)) {
      let raw = fs.readFileSync(path.join(dir, f));
      let ext = path.extname(f).toLowerCase();
      const small = ext === '.wav' ? shrink(raw) : null;
      if (small) [raw, ext] = [small, '.m4a'];
      list.push({id: c.id, name: `${c.id}${ext}`, type: TYPES[ext], b64: raw.toString('base64')});
    }
  }
  if (!list.length) throw new Error(`설명 이름과 같은 음성 파일이 없습니다. 파일 이름을 ${cues.map((c) => c.id).join(', ')} 로 맞추세요(예: ${cues[0].id}.m4a)`);
  const got = await decodeRecordings(file, list, name);
  const bad = got.filter((g) => g.error);
  if (bad.length) throw new Error(bad.map((g) => `${g.id}: ${g.error}`).join('\n'));
  return {out: got.map((g) => ({c: cues.find((c) => c.id === g.id), b64: g.b64, voice: g.voice})), lost};
}

// report를 그 자리에서 고친다. 무엇을 했는지 돌려준다
export async function giveVoice(report, file, opts, log = () => {}) {
  const {doc, audio} = report;
  const only = opts.only ? opts.only.split(',').map((x) => squash(x)) : null;
  const picked = doc.cues.filter((c) => !only || only.includes(squash(c.id)));
  if (!picked.length) throw new Error(`--only에 맞는 설명이 없습니다. 이름은 ${doc.cues.map((c) => c.id).join(', ')} 입니다`);
  if (opts.script) {
    fs.mkdirSync(opts.script, {recursive: true});
    picked.forEach((c) => fs.writeFileSync(path.join(opts.script, `${String(doc.cues.indexOf(c) + 1).padStart(2, '0')}_${fileOf(c.id)}.txt`), `${c.say}\n`));
    return {scripts: picked.length};
  }
  let out = [];
  let lost = [];
  if (opts.from) ({out, lost} = await recordings(picked, opts.from, opts.name || '직접 녹음', file));
  else if (opts.voice) {
    // 글이 그대로이고 같은 목소리인 조각은 다시 합성하지 않는다
    const todo = picked.filter((c) => opts.all || !(fresh(c) && c.voice.name === opts.voice && audio[c.id]));
    out = todo.length ? await synth(todo, doc.cues, opts.voice, {...opts, file}, log) : [];
  }
  for (const {c, b64, voice} of out) {
    c.voice = voice;
    audio[c.id] = b64;
    estimate(c);
  }
  return {put: out.map((x) => x.c.id), lost};
}
export const voiceList = (report) => report.doc.cues.map((c) => ({id: c.id, name: c.voice && report.audio[c.id] ? c.voice.name : '', fresh: fresh(c), dur: Math.round(c.dur * 10) / 10, bytes: Math.round((report.audio[c.id]?.length || 0) * 0.75)}));
