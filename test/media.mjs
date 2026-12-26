// 음성·영상 담기 시험: 로컬 음성·영상·포스터·자막 파일을 문서 안에 담아, 문서만 옮겨도 들리고 보인다
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {open, sleep} from './lib/cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out', 'media');
const AWAY = path.join(here, 'out', 'media-moved');
for (const d of [OUT, AWAY]) {
  fs.rmSync(d, {recursive: true, force: true});
  fs.mkdirSync(d, {recursive: true});
}
const CLI = path.join(here, '../skill/html-doc-kit/scripts/doc-kit.mjs');
let fails = 0;
let passes = 0;
const check = (name, ok, extra = '') => {
  if (!ok) fails++;
  else passes++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (!ok && extra !== '' ? '  → ' + extra : ''));
};
const cli = (...args) => {
  const r = spawnSync('node', [CLI, ...args], {encoding: 'utf-8'});
  return {code: r.status, text: (r.stdout || '') + (r.stderr || '')};
};

// 0.5초짜리 소리(8kHz 16비트 모노 WAV)를 만들어 쓴다
const rate = 8000, count = rate / 2, wav = Buffer.alloc(44 + count * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + count * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(count * 2, 40);
for (let i = 0; i < count; i++) wav.writeInt16LE(Math.round(Math.sin(i / 4) * 3000), 44 + i * 2);
fs.writeFileSync(path.join(OUT, '설명 음성.wav'), wav);
fs.writeFileSync(path.join(OUT, 'clip.mp4'), Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'));
fs.writeFileSync(path.join(OUT, 'poster.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
fs.writeFileSync(path.join(OUT, 'cap.vtt'), 'WEBVTT\n\n00:00.000 --> 00:00.400\n자막\n');

const src = path.join(OUT, 'a.html');
const to = path.join(OUT, 'a.out.html');
fs.writeFileSync(src, `<h1>음성과 영상</h1><p>본문입니다.</p>
<audio id="one" controls src="설명%20음성.wav"></audio>
<audio id="two" controls><source src="설명 음성.wav" type="audio/wav"></audio>
<video controls poster="poster.png"><source src="clip.mp4" type="video/mp4"><track src="cap.vtt" kind="captions" srclang="ko"></video>
<audio controls src="없는파일.mp3"></audio><video controls src="https://example.com/a.mp4"></video>`);
const made = cli('build', src, '-o', to, '--no-browser');
const html = fs.readFileSync(to, 'utf8');
check('음성·영상·포스터·자막이 문서 안에 담긴다', ['data:audio/wav;base64,', 'data:video/mp4;base64,', 'poster="data:image/png;base64,', 'data:text/vtt;base64,'].every((x) => html.includes(x)) && (html.match(/data:audio\/wav/g) || []).length === 2);
check('담은 파일 이름은 주소로 남지 않는다', !/src="(설명|clip|cap)/.test(html));
check('없는 음성은 음성이라고 알린다', made.text.includes('음성을 찾지 못했습니다: 없는파일.mp3'), made.text);
check('인터넷 영상은 영상이라고 알린다', made.text.includes('인터넷 영상은 파일 안에 넣지 못했습니다'), made.text);
const seen = cli('check', to, '--no-browser');
check('check가 밖에 남은 파일을 경고하되 불합격으로 만들지 않는다', seen.code === 0 && seen.text.includes('담기지 않은 그림·음성·영상 2개'), seen.text);

// 고칠 본문을 꺼냈다가 다시 넣어도 소리가 남는다
const body = path.join(OUT, 'body.html');
cli('extract', to, '-o', body);
fs.writeFileSync(body, fs.readFileSync(body, 'utf8').replace('본문입니다.', '고친 본문입니다.'));
const back = cli('apply', body, to, '--no-browser');
const again = fs.readFileSync(to, 'utf8');
check('본문을 고쳐 다시 넣어도 음성이 남는다', again.includes('고친 본문입니다.') && (again.match(/data:audio\/wav/g) || []).length === 2, back.text);

// 문서만 다른 폴더로 옮겨 진짜로 소리가 나는지 본다
const moved = path.join(AWAY, 'a.html');
fs.copyFileSync(to, moved);
const b = await open(1200, 800);
await b.nav(moved);
await sleep(400);
const played = await b.ev(`(async()=>{const o=[];for(const a of [...document.querySelectorAll('#dk-document audio')].slice(0,2)){a.muted=true;await a.play();for(let i=0;i<60&&!(a.currentTime>0);i++)await new Promise(r=>setTimeout(r,50));o.push(a.duration>0.4&&a.currentTime>0)}return o.join()})()`);
check('문서만 옮겨도 음성이 재생된다', played === 'true,true', String(played));
await b.close();

console.log(fails ? `\n실패 ${fails}건 (통과 ${passes}건)` : `\n모두 통과 (${passes}건)`);
process.exit(fails ? 1 : 0);
