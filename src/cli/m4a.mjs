// AAC 조각들을 m4a 파일 하나로 묶는다. 조각은 모두 1,024표본이라 시각표가 한 줄이면 된다
const u32 = (...n) => {
  const b = Buffer.alloc(n.length * 4);
  n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4));
  return b;
};
const u16 = (...n) => {
  const b = Buffer.alloc(n.length * 2);
  n.forEach((v, i) => b.writeUInt16BE(v, i * 2));
  return b;
};
const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]);
};
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
const tag = (id, body) => Buffer.concat([Buffer.from([id, body.length]), body]);

// frames: Buffer 목록, config: AudioSpecificConfig
export function m4aOf(frames, {rate, config, bitrate = 48000}) {
  const long = frames.length * 1024;
  const esds = tag(3, Buffer.concat([u16(1), Buffer.from([0]), tag(4, Buffer.concat([Buffer.from([0x40, 0x15, 0, 0, 0]), u32(bitrate, bitrate), tag(5, Buffer.from(config))])), tag(6, Buffer.from([2]))]));
  const mp4a = box('mp4a', Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(1, 16, 0, 0), u32(rate * 65536), box('esds', u32(0), esds));
  const head = box('ftyp', Buffer.from('M4A \0\0\0\0M4A mp42isom', 'latin1'));
  const moov = (at) => box('moov',
    box('mvhd', u32(0, 0, 0, rate, long, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, Buffer.alloc(24), u32(2)),
    box('trak',
      box('tkhd', u32(7, 0, 0, 1, 0, long, 0, 0), u16(0, 0, 0x100, 0), MATRIX, u32(0, 0)),
      box('mdia',
        box('mdhd', u32(0, 0, 0, rate, long), u16(0x55c4, 0)),
        box('hdlr', u32(0, 0), Buffer.from('soun', 'latin1'), Buffer.alloc(13)),
        box('minf',
          box('smhd', u32(0, 0)),
          box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
          box('stbl',
            box('stsd', u32(0, 1), mp4a),
            box('stts', u32(0, 1, frames.length, 1024)),
            box('stsc', u32(0, 1, 1, frames.length, 1)),
            box('stsz', u32(0, 0, frames.length, ...frames.map((f) => f.length))),
            box('stco', u32(0, 1, at)))))));
  return Buffer.concat([head, moov(head.length + moov(0).length + 8), box('mdat', ...frames)]);
}
