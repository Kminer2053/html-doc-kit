// Opus 조각들을 WebM 파일 하나로 묶는다. 크롬·엣지는 모두, 사파리는 17.4(2024년 3월)부터 재생한다
const num = (v) => {
  const b = [];
  do b.unshift(v % 256); while ((v = Math.floor(v / 256)) > 0);
  return Buffer.from(b);
};
const real = (v) => {
  const b = Buffer.alloc(8);
  b.writeDoubleBE(v);
  return b;
};
// 크기는 되도록 짧게 적는다. 사파리는 첫 38바이트 안에 "webm"이 있어야 WebM으로 알아본다
const el = (id, ...parts) => {
  const body = Buffer.concat(parts);
  const n = body.length;
  const size = n < 127 ? Buffer.from([0x80 | n]) : n < 16383 ? Buffer.from([0x40 | (n >> 8), n & 255]) : Buffer.from([0x10 | (n >> 24), (n >> 16) & 255, (n >> 8) & 255, n & 255]);
  return Buffer.concat([Buffer.from(id, 'hex'), size, body]);
};
const str = (s) => Buffer.from(s, 'latin1');

// frames: Buffer 목록, step: 조각 하나의 길이(ms), head: OpusHead, long: 소리의 길이(ms)
export function webmOf(frames, {step, head, long}) {
  const skip = Math.round(head.readUInt16LE(10) / 48 * 1e6);
  const EACH = Math.max(1, Math.round(1000 / step));
  const clusters = [];
  for (let i = 0; i < frames.length; i += EACH) {
    const blocks = frames.slice(i, i + EACH).map((f, k) => el('a3', Buffer.from([0x81, (k * step) >> 8, (k * step) & 255, 0x80]), f));
    clusters.push({at: i * step, buf: el('1f43b675', el('e7', num(i * step)), ...blocks)});
  }
  const info = el('1549a966', el('2ad7b1', num(1e6)), el('4489', real(long)), el('4d80', str('html-doc-kit')), el('5741', str('html-doc-kit')));
  const tracks = el('1654ae6b', el('ae', el('d7', num(1)), el('73c5', num(1)), el('83', num(2)), el('9c', num(0)), el('86', str('A_OPUS')), el('63a2', head), el('56aa', num(skip)), el('56bb', num(80000000)), el('e1', el('b5', real(48000)), el('9f', num(1)))));
  // 색인이 있어야 중간부터 틀 때 바로 찾아간다. 자리는 4바이트로 고정한다
  const cues = (first) => {
    let at = first;
    return el('1c53bb6b', ...clusters.map((c) => {
      const pos = Buffer.alloc(4);
      pos.writeUInt32BE(at);
      at += c.buf.length;
      const t = Buffer.alloc(4);
      t.writeUInt32BE(c.at);
      return el('bb', el('b3', t), el('b7', el('f7', num(1)), el('f1', pos)));
    }));
  };
  const first = info.length + tracks.length + cues(0).length;
  const top = el('1a45dfa3', el('4286', num(1)), el('42f7', num(1)), el('42f2', num(4)), el('42f3', num(8)), el('4282', str('webm')), el('4287', num(4)), el('4285', num(2)));
  return Buffer.concat([top, el('18538067', info, tracks, cues(first), ...clusters.map((c) => c.buf))]);
}
