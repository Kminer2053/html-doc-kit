// 한국어 음성 엔진 1.0.0 · Apache-2.0 · 출처 및 변경 사항은 NOTICE 참조
// scripts/pack_voice.mjs로 생성한 파일입니다.
function readGGUF(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), decoder = new TextDecoder();
  let at = 0;
  const u32 = () => (at += 4, view.getUint32(at - 4, true));
  const u64 = () => (at += 8, Number(view.getBigUint64(at - 8, true)));
  const string = () => { const size = u64(); at += size; return decoder.decode(bytes.subarray(at - size, at)); };
  const numbers = { 0: [1, "getUint8"], 1: [1, "getInt8"], 2: [2, "getUint16"], 3: [2, "getInt16"], 4: [4, "getUint32"],
                    5: [4, "getInt32"], 6: [4, "getFloat32"], 7: [1, "getUint8"], 10: [8, "getBigUint64"],
                    11: [8, "getBigInt64"], 12: [8, "getFloat64"] };
  const value = (type) => {
    if (type === 8) return string();
    if (type === 9) {
      const inner = u32(), count = u64();
      if (count > bytes.length - at || (inner > 1 && count > 1024)) throw Error("표 크기 오류");
      if (inner < 2) { at += count; return bytes.subarray(at - count, at); }
      return Array.from({ length: count }, () => value(inner));
    }
    const [size, read] = numbers[type];
    at += size;
    return Number(view[read](at - size, true));
  };

  if (u32() !== 0x46554747) throw new Error("not a GGUF file");
  if (u32() !== 3) throw Error("GGUF 판 오류");
  const tensorCount = u64(), keyCount = u64(), meta = {}, list = [], keysStart = at;
  if (tensorCount !== 184 || keyCount > 32) throw Error("모델 구성 오류");
  const keys = {};
  for (let i = 0; i < keyCount; i++) {
    const from = at, key = string();
    meta[key] = value(u32());
    keys[key] = bytes.subarray(from, at);
  }
  for (let i = 0; i < tensorCount; i++) {
    const name = string(), shape = Array.from({ length: u32() }, u64).reverse();
    list.push({ name, shape, type: u32(), offset: u64() });
  }
  const align = meta["general.alignment"] || 32, start = Math.ceil(at / align) * align;
  const tensors = {};
  for (const { name, shape, type, offset } of list) {
    tensors[name] = { shape, type, data: unpack(buffer, start + offset, type, shape.reduce((a, b) => a * b, 1)) };
  }
  const files = {}, names = meta["audiocpp.embedded_files.names"] || [], offsets = meta["audiocpp.embedded_files.offsets"];
  names.forEach((name, i) => { files[name] = meta["audiocpp.embedded_files.data"].subarray(offsets[i], offsets[i + 1]); });
  return { meta, tensors, files, keys };
}

function unpack(buffer, start, type, count) {
  if (type === 0) return new Float32Array(buffer, start, count);
  if (count > 5000000 || start + Math.ceil(count/32)*34 > buffer.byteLength) throw Error("가중치 크기 오류");
  const view = new DataView(buffer, start), out = new Float32Array(count);
  if (type === 1) {
    for (let i = 0; i < count; i++) out[i] = half(view.getUint16(2 * i, true));
  } else if (type === 8) {
    for (let i = 0, block = 0; i < count; i += 32, block += 34) {
      const scale = half(view.getUint16(block, true));
      for (let j=0; j<32; j++) out[i+j] = scale * view.getInt8(block+2+j);
    }
  } else if (type === 2) {
    for (let i = 0; i < count; i++) {
      const block = (i >> 5) * 18, byte = view.getUint8(block + 2 + (i & 15));
      out[i] = half(view.getUint16(block, true)) * (((i & 16) ? byte >> 4 : byte & 15) - 8);
    }
  } else {
    throw new Error(`tensor type ${type} is not supported`);
  }
  return out;
}

function half(bits) {
  const exponent = (bits >> 10) & 31, fraction = bits & 1023, sign = bits >> 15 ? -1 : 1;
  if (exponent === 0) return sign * fraction * 2 ** -24;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}


function acoustic(file) {
let lent = [], spare = new Map();
function floats(count) {
  const array = spare.get(count)?.pop() || new Float32Array(count);
  lent.push(array);
  return array;
}

function giveBack(mark) {
  for (const array of lent.splice(mark)) {
    if (!spare.has(array.length)) spare.set(array.length, []);
    spare.get(array.length).push(array);
  }
}

// 선택 사항인 CPU 행렬 곱. 8프레임 × 2출력의 각 누적 순서를 원작과 똑같이 유지한다.
// 외부 바이트나 가져오는 함수가 없는 고정 연산이다. SIMD 또는 모듈 생성이 막혀 있으면
// 동일한 자바스크립트 곱셈을 사용한다. 완화된 SIMD와 곱셈·덧셈 융합은 사용하지 않는다.
function makeDot() {
  if (typeof WebAssembly!=='object') return null;
  const leb=n=>n<128?[n]:[128+(n&127),...leb(n>>>7)];
  const section=(id,bytes)=>[id,...leb(bytes.length),...bytes];
  const get=n=>[0x20,n], set=n=>[0x21,n], simd=n=>[0xfd,...leb(n)];
  const plus=0x6a, less=0x49, end=0x0b, loop=[0x03,0x40];
  const inc=(n,x)=>[...get(n),0x41,...(x===64?[0xc0,0]:[x]),plus,...set(n)];
  const again=(a,b)=>[...get(a),...get(b),less,0x0d,0];
  // i32 인수 0~6: 입력, 행렬 시작, 편향, 출력, 입력 끝, 행렬 끝, 행의 바이트 수.
  // i32 지역 7~11: 열 위치, 두 가중치 위치, 편향 위치, 다음 행의 시작.
  // v128 지역 12~19: 누산기, 20~23: 입력 여덟 개, 24~25: 가중치.
  const body=[2,5,0x7f,14,0x7b, ...loop,
    ...get(1),...set(8), ...get(2),...set(10), ...loop,
    ...get(0),...set(7), ...get(8),...get(6),plus,...set(9),
    ...get(9),...get(6),plus,...set(11)];
  for(let j=0;j<8;j++)
    body.push(...get(10),...simd(10),3,j<4?0:8,...set(12+j)); // v128.load64_splat
  body.push(...loop);
  for(let j=0;j<4;j++) body.push(...get(7),...simd(0),3,16*j,...set(20+j));
  for(let j=0;j<2;j++) body.push(...get(8+j),...simd(10),3,0,...set(24+j));
  for(let j=0;j<8;j++)
    body.push(...get(12+j),...get(24+(j>>2)),...get(20+j%4),...simd(0xf2),...simd(0xf0),...set(12+j));
  body.push(...inc(7,64),...inc(8,8),...inc(9,8),...again(9,11),end);
  for(let j=0;j<8;j++) body.push(...get(3),...get(12+j),...simd(11),3,j*16);
  body.push(...inc(3,64),...inc(3,64),...inc(10,16),...get(11),...set(8),...again(8,5),end,
            ...get(7),...set(0),...again(0,4),end,end);
  const bytes = Uint8Array.from([0,97,115,109,1,0,0,0,
    ...section(1,[1,0x60,7,...Array(7).fill(0x7f),0]),
    ...section(3,[1,0]), ...section(5,[1,0,1]),
    ...section(7,[2,1,109,2,0,1,102,0,0]), // m: 내부 메모리, f: 행렬 곱
    ...section(10,[1,...leb(body.length),...body])]);
  let kernel;
  try { kernel=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports; }
  catch { return null; }
  let scratch=new Float64Array(kernel.m.buffer);
  return function dot(x,count,weight,bias,outputs,inputs) {
    const m=(count+7)&~7, n=(outputs+1)&~1;
    const wb=m*inputs, bb=wb+n*inputs, yb=bb+n, total=yb+m*n;
    if (total>4*1024*1024) return plainMultiply(x,count,weight,bias,outputs,inputs);
    if (scratch.length<total) {
      kernel.m.grow(Math.ceil((total-scratch.length)/8192));
      scratch=new Float64Array(kernel.m.buffer);
    }
    const buf=scratch;
    buf.set(weight,wb);
    buf.set(bias.subarray(0,outputs),bb);
    for(let t=0;t<count;t+=8) {
      for(let r=0;r<8;r++) {
        const row=Math.min(t+r,count-1)*inputs;
        for(let k=0,j=t*inputs+r;k<inputs;k++,j+=8) buf[j]=x[row+k];
      }
    }
    kernel.f(0,wb*8,bb*8,yb*8,wb*8,bb*8,inputs*8);
    const y=floats(count*outputs);
    for(let t=0;t<count;t++) {
      const base=yb+(t&~7)*n+(t&7);
      for(let k=0;k<outputs;k++) y[t*outputs+k]=buf[base+8*k];
    }
    return y;
  };
}
const multiply=makeDot() || plainMultiply;

function plainMultiply(x, count, weight, bias, outputs, inputs) {
  const y = floats(count * outputs), four = new Float64Array(4 * inputs);
  for (let t = 0; t < count; t += 4) {
    const t1 = Math.min(t + 1, count - 1), t2 = Math.min(t + 2, count - 1), t3 = Math.min(t + 3, count - 1);
    for (let i = 0; i < inputs; i++) {
      four[4 * i] = x[t * inputs + i]; four[4 * i + 1] = x[t1 * inputs + i];
      four[4 * i + 2] = x[t2 * inputs + i]; four[4 * i + 3] = x[t3 * inputs + i];
    }
    for (let o = 0; o < outputs; o += 2) {
      const p = Math.min(o + 1, outputs - 1);
      let a0 = bias[o], a1 = a0, a2 = a0, a3 = a0, b0 = bias[p], b1 = b0, b2 = b0, b3 = b0;
      for (let i = 0, w = o * inputs, u = p * inputs; i < 4 * inputs; i += 4, w++, u++) {
        const v = weight[w], z = weight[u], x0 = four[i], x1 = four[i + 1], x2 = four[i + 2], x3 = four[i + 3];
        a0 += v * x0; a1 += v * x1; a2 += v * x2; a3 += v * x3;
        b0 += z * x0; b1 += z * x1; b2 += z * x2; b3 += z * x3;
      }
      y[t * outputs + o] = a0; y[t1 * outputs + o] = a1; y[t2 * outputs + o] = a2; y[t3 * outputs + o] = a3;
      y[t * outputs + p] = b0; y[t1 * outputs + p] = b1; y[t2 * outputs + p] = b2; y[t3 * outputs + p] = b3;
    }
  }
  return y;
}

function linear(x, count, { weight, bias, shape: [outputs, inputs] }) {
  const y = multiply(x, count, weight, bias, outputs, inputs);
  return y;
}

function normalize(x, count, { weight, bias }) {
  const width = weight.length, y = floats(x.length);
  for (let t = 0; t < count; t++) {
    const row = t * width;
    let mean = 0, spread = 0;
    for (let i = 0; i < width; i++) mean += x[row + i];
    mean /= width;
    for (let i = 0; i < width; i++) spread += (x[row + i] - mean) ** 2;
    const scale = 1 / Math.sqrt(spread / width + 1e-5);
    for (let i = 0; i < width; i++) y[row + i] = (x[row + i] - mean) * scale * weight[i] + bias[i];
  }
  return y;
}

function erf(x) {
  if (Math.abs(x) > 6) return Math.sign(x);
  let term = x, sum = x;
  for (let n = 1; Math.abs(term) > 1e-17 * Math.abs(sum); n++) sum += term *= 2 * x * x / (2 * n + 1);
  return 2 / Math.sqrt(Math.PI) * Math.exp(-x * x) * sum;
}

const GELU = Float64Array.from({ length: 16 * 4096 + 1 }, (_, n) => 0.5 * (n / 4096 - 8) * (1 + erf((n / 4096 - 8) / Math.SQRT2)));
function gelu(x) {
  for (let i = 0; i < x.length; i++) {
    if (x[i] >= 8) continue;
    const at = (Math.max(x[i], -8) + 8) * 4096, low = Math.floor(at);
    x[i] = GELU[low] + (at - low) * (GELU[low + 1] - GELU[low]);
  }
  return x;
}

function convolve(x, count, { weight, bias, shape: [outputs, inputs, taps] }) {
  const y = floats(count * outputs), reach = taps >> 1;
  for (let t = 0; t < count; t++) {
    const first = Math.max(0, reach - t), end = Math.min(taps, count + reach - t);
    for (let o = 0; o < outputs; o++) {
      let sum = bias[o];
      for (let k = first; k < end; k++) {
        const row = (t + k - reach) * inputs;
        for (let i = 0; i < inputs; i++) sum += weight[(o * inputs + i) * taps + k] * x[row + i];
      }
      y[t * outputs + o] = sum;
    }
  }
  return y;
}

function depthwise(x, count, { weight, bias, shape: [channels, , taps] }) {
  const y = floats(count * channels), reach = taps >> 1;
  for (let t = 0; t < count; t++) {
    const first = Math.max(0, reach - t), end = Math.min(taps, count + reach - t);
    for (let c = 0; c < channels; c++) {
      let sum = bias[c];
      for (let k = first; k < end; k++) sum += weight[c * taps + k] * x[(t + k - reach) * channels + c];
      y[t * channels + c] = sum;
    }
  }
  return y;
}

function attention(x, count, block, heads, turn) {
  const channels = block.out.shape[0], width = channels / heads, none = new Float32Array(Math.max(count, width));
  const qkv = linear(x, count, block.qkv);
  const mixed = floats(count * channels), scale = 1 / Math.sqrt(width);
  const queries = floats(count * width), keys = floats(count * width), values = floats(width * count);
  for (let h = 0; h < heads; h++) {
    const mark = lent.length;
    for (let t = 0; t < count; t++) {
      const q = t * 3 * channels + h * width, k = q + channels, v = k + channels, row = t * width;
      for (let i = 0; i < width; i += 2) {
        const cos = turn[row + i], sin = turn[row + i + 1];
        queries[row + i] = qkv[q + i] * cos - qkv[q + i + 1] * sin;
        queries[row + i + 1] = qkv[q + i] * sin + qkv[q + i + 1] * cos;
        keys[row + i] = qkv[k + i] * cos - qkv[k + i + 1] * sin;
        keys[row + i + 1] = qkv[k + i] * sin + qkv[k + i + 1] * cos;
      }
      for (let i = 0; i < width; i++) values[i * count + t] = qkv[v + i];
    }
    const share = multiply(queries, count, keys, none, count, width);
    for (let t = 0; t < count; t++) {
      const row = t * count;
      let top = -Infinity, total = 0;
      for (let j = 0; j < count; j++) top = Math.max(top, share[row + j]);
      for (let j = 0; j < count; j++) total += share[row + j] = Math.exp((share[row + j] - top) * scale);
      for (let j = 0; j < count; j++) share[row + j] /= total;
    }
    const mix = multiply(share, count, values, none, width, count);
    for (let t = 0; t < count; t++) mixed.set(mix.subarray(t * width, (t + 1) * width), t * channels + h * width);
    giveBack(mark);
  }
  return linear(mixed, count, block.out);
}

function add(x, y) {
  for (let i = 0; i < x.length; i++) x[i] += y[i];
  return x;
}

function transformer(x, count, stack, heads) {
  const width = stack.norm.weight.length / heads, turn = new Float64Array(count * width);
  for (let t = 0; t < count; t++) {
    for (let i = 0; i < width; i += 2) {
      turn[t * width + i] = Math.cos(t / 10000 ** (i / width));
      turn[t * width + i + 1] = Math.sin(t / 10000 ** (i / width));
    }
  }
  for (const block of stack.blocks) {
    const mark = lent.length;
    add(x, attention(normalize(x, count, block.norm1), count, block, heads, turn));
    const near = depthwise(normalize(x, count, block.norm2), count, block.depthwise);
    add(x, linear(gelu(linear(near, count, block.expand)), count, block.project));
    giveBack(mark);
  }
  return normalize(x, count, stack.norm);
}

const TURNS = {};
function turns(size) {
  return TURNS[size] ||= { cos: Float64Array.from({ length: size / 2 }, (_, k) => Math.cos(-2 * Math.PI * k / size)),
                           sin: Float64Array.from({ length: size / 2 }, (_, k) => Math.sin(-2 * Math.PI * k / size)) };
}

function fft(re, im) {
  const size = re.length, table = turns(size);
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let span = 2; span <= size; span *= 2) {
    for (let k = 0; k < span / 2; k++) {
      const cos = table.cos[k * size / span], sin = table.sin[k * size / span];
      for (let a = k; a < size; a += span) {
        const b = a + span / 2, x = re[b] * cos - im[b] * sin, y = re[b] * sin + im[b] * cos;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
}

function filtered(source, size, hop, frames, cepstrum) {
  const half = size / 2;
  const window = Float64Array.from({ length: size }, (_, n) => 0.5 - 0.5 * Math.cos(2 * Math.PI * n / size));
  const re = new Float64Array(size), im = new Float64Array(size), cr = new Float64Array(size), ci = new Float64Array(size);
  const sum = new Float64Array(frames * hop + size), weight = new Float64Array(sum.length);
  for (let f = 0; f < frames; f++) {
    const first = f * hop - half;
    for (let n = 0; n < size; n++) {
      const at = first + n;
      re[n] = at >= 0 && at < source.length ? source[at] * window[n] : 0;
      im[n] = 0;
    }
    fft(re, im);
    cr.fill(0); ci.fill(0);
    cepstrum(f, cr);
    fft(cr, ci);
    for (let k = 0; k <= half; k++) {
      const gain = Math.exp(Math.min(Math.max(cr[k], -14), 6));
      const cos = gain * Math.cos(ci[k]), sin = gain * Math.sin(ci[k]), a = re[k], b = im[k];
      re[k] = a * cos - b * sin;
      im[k] = -(a * sin + b * cos);
      if (k > 0 && k < half) { re[size - k] = re[k]; im[size - k] = -im[k]; }
    }
    fft(re, im);
    for (let n = 0; n < size; n++) {
      sum[f * hop + n] += re[n] / size * window[n];
      weight[f * hop + n] += window[n] * window[n];
    }
  }
  const out = new Float32Array(source.length);
  for (let n = 0; n < out.length; n++) out[n] = sum[n + half] / weight[n + half];
  return out;
}

function pulseTrain(f0, hop, sampleRate, limit) {
  const frames = f0.length, out = new Float32Array(frames * hop);
  const knots = Float64Array.from({ length: frames + 1 }, (_, i) => Math.log(Math.max(f0[Math.min(i, frames - 1)], 1)));
  let turns = 0;
  for (let n = 0; n < out.length; n++) {
    const low = Math.floor(n / hop), weight = n / hop - low;
    const frequency = Math.exp(knots[low] * (1 - weight) + knots[low + 1] * weight);
    turns += frequency / sampleRate;
    const theta = (2 * Math.PI * turns) % (2 * Math.PI);
    const harmonics = Math.max(limit * sampleRate / frequency, 1), whole = Math.floor(harmonics);
    const below = 2 * Math.sin(theta / 2);
    const core = Math.abs(below) < 1e-7 ? whole : Math.sin((whole + 0.5) * theta) / below - 0.5;
    out[n] = (core + (harmonics - whole) * Math.cos((whole + 1) * theta)) * Math.sqrt(2 / harmonics);
  }
  return out;
}

function gaussianNoise(count, seed = 0) {
  let state = (seed + 0x9E3779B9) >>> 0;
  const uniform = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let z = Math.imul(state ^ (state >>> 15), state | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Float32Array(count);
  for (let i = 0; i < count; i += 2) {
    const radius = Math.sqrt(-2 * Math.log(1 - uniform())), angle = 2 * Math.PI * uniform();
    out[i] = radius * Math.cos(angle);
    if (i + 1 < count) out[i + 1] = radius * Math.sin(angle);
  }
  return out;
}

function roundEven(x) {
  const down = Math.floor(x), rest = x - down;
  return rest > 0.5 || (rest === 0.5 && down % 2) ? down + 1 : down;
}

const clamp = (x, low, high) => Math.min(Math.max(x, low), high);
const lifter = (n) => (n === 0 ? 2 : 1 / (1 + n / 4));

const VOWELS = Array.from({length:21},(_,i)=>String.fromCharCode(0x1161+i));
const PAUSES = ["<pad>", "<bos>", "<eos>", "<sp>", ",", ".", "?", "!", ";", ":", '"', "'", "(", ")", "—", "…"];

class TinyVoca {
  constructor(file) {
    const settings = JSON.parse(new TextDecoder().decode(file.files["config.json"]));
    const c = this.config = settings.model;
    this.voices = c.speakers;
    this.symbols = Object.entries(settings.vocab).sort((a, b) => a[1] - b[1]).map(([symbol]) => symbol);
    this.isVowel = this.symbols.map((symbol) => VOWELS.includes(symbol));
    this.isPause = this.symbols.map((symbol) => PAUSES.includes(symbol));

    const tensor = (name) => file.tensors["model/" + name];
    const layer = (name) => ({ weight: tensor(name + ".weight").data, bias: tensor(name + ".bias").data, shape: tensor(name + ".weight").shape });
    const stack = (name, layers) => ({
      norm: layer(name + ".norm"),
      blocks: Array.from({ length: layers }, (_, i) => {
        const at = `${name}.blocks.${i}.`;
        return { norm1: layer(at + "norm1"), qkv: layer(at + "attention.qkv"), out: layer(at + "attention.out"), norm2: layer(at + "norm2"),
                 depthwise: layer(at + "depthwise"), expand: layer(at + "expand"), project: layer(at + "project") };
      }),
    });
    this.tokens = tensor("tokens.weight").data;
    this.stress = tensor("stress.weight").data;
    this.voiceRows = tensor("voices.weight").data;
    this.frameVoices = tensor("frame_voices.weight").data;
    this.encoder = stack("encoder", c.encoder_layers);
    this.duration = { conv1: layer("duration.conv1"), norm1: layer("duration.norm1"), conv2: layer("duration.conv2"),
                      norm2: layer("duration.norm2"), out: layer("duration.out") };
    this.framePosition = layer("frame_position");
    this.prosodyStack = stack("prosody_stack", c.prosody_layers);
    this.prosodyHead = layer("prosody_head");
    this.prosodyProjection = layer("prosody_projection");
    this.acousticStack = stack("acoustic_stack", c.acoustic_layers);
    this.harmonic = layer("vocoder.harmonic");
    this.noise = layer("vocoder.noise");
  }

  synthesize(ids, stress, { voice = 0, speed = 1, pitchShift = 0, pitchRange = 1, seed = 0, noise = null } = {}) {
    const c = this.config, width = c.channels, count = ids.length;
    if (typeof voice === "string") voice = this.voices.indexOf(voice);
    if (count < 1 || count > c.max_tokens || stress.length !== count || !(voice >= 0 && voice < this.voices.length)) {
      throw new Error("expected 1 to max_tokens phoneme ids, as many stress values, and a known voice");
    }

    lent = [];
    spare = new Map();
    let x = new Float32Array(count * width);
    for (let n = 0; n < count; n++) {
      for (let i = 0; i < width; i++) {
        x[n * width + i] = this.tokens[ids[n] * width + i] + this.stress[stress[n] * width + i] + this.voiceRows[voice * width + i];
      }
    }
    const hidden = transformer(x, count, this.encoder, c.heads);

    const d = this.duration;
    x = normalize(gelu(convolve(hidden, count, d.conv1)), count, d.norm1);
    x = linear(normalize(gelu(convolve(x, count, d.conv2)), count, d.norm2), count, d.out);
    const durations = new Int32Array(count);
    let frames = 0;
    for (let n = 0; n < count; n++) {
      const length = Math.fround(Math.expm1(clamp(x[2 * n], 0, Math.log1p(400))));
      const present = !this.isPause[ids[n]] || x[2 * n + 1] > 0;
      frames += durations[n] = present ? Math.max(roundEven(length / speed), 1) : 0;
    }
    if (frames < 1 || frames > c.max_frames) throw new RangeError("한 번에 읽을 수 있는 길이를 넘었습니다.");

    const owner = new Int32Array(frames), place = new Float32Array(frames * 3);
    for (let n = 0, t = 0; n < count; n++) {
      for (let k = 0; k < durations[n]; k++, t++) {
        owner[t] = n;
        place.set([(k + 0.5) / durations[n], 1 - (k + 0.5) / durations[n], Math.log1p(durations[n]) / 4], 3 * t);
      }
    }
    x = linear(place, frames, this.framePosition);
    for (let t = 0; t < frames; t++) {
      for (let i = 0; i < width; i++) x[t * width + i] += hidden[owner[t] * width + i] + this.frameVoices[voice * width + i];
    }

    const melody = transformer(x, frames, this.prosodyStack, c.heads);
    const prosody = linear(melody, frames, this.prosodyHead);
    let voicedSum = 0, voicedCount = 0;
    for (let t = 0; t < frames; t++) {
      if (this.isVowel[ids[owner[t]]]) prosody[3 * t + 1] = Math.max(prosody[3 * t + 1], 2);
      if (prosody[3 * t + 1] > 0) { voicedSum += prosody[3 * t]; voicedCount++; }
    }
    const mean = voicedSum / Math.max(voicedCount, 1), f0 = new Float32Array(frames), told = new Float32Array(frames * 3);
    for (let t = 0; t < frames; t++) {
      const pitch = pitchRange === 1 ? prosody[3 * t] : mean + (prosody[3 * t] - mean) * pitchRange;
      told.set([clamp(pitch, -2, 1.5), prosody[3 * t + 1] > 0 ? 1 : 0, clamp(prosody[3 * t + 2], -4.5, 3)], 3 * t);
      f0[t] = clamp(c.pitch_reference_hz * Math.exp(pitch + pitchShift), c.f0_min, c.f0_max);
    }

    const acoustic = transformer(add(linear(told, frames, this.prosodyProjection), melody), frames, this.acousticStack, c.heads);

    const samples = frames * c.hop;
    const h = linear(acoustic, frames, this.harmonic), hw = this.harmonic.shape[0], hSteps = c.hop / c.synth_hop;
    const voicedPart = filtered(pulseTrain(f0, c.hop, c.sample_rate, c.harmonic_limit), c.synth_fft, c.synth_hop, hSteps * frames + 3, (f, cepstrum) => {
      const sub = Math.min(f, hSteps * frames - 1), here = Math.floor(sub / hSteps), next = Math.min(Math.floor((sub + 1) / hSteps), frames - 1);
      for (let i = 0; i < c.cep_causal; i++) cepstrum[i] = 0.5 * (h[here * hw + i] + h[next * hw + i]) * lifter(i);
      for (let i = 0; i < c.cep_anti; i++) {
        const at = c.cep_causal + i;
        cepstrum[c.synth_fft - 1 - i] = 0.5 * (h[here * hw + at] + h[next * hw + at]) * lifter(i + 1);
      }
      cepstrum[0] += h[here * hw + c.cep_causal + c.cep_anti + sub % hSteps];
    });
    const g = linear(acoustic, frames, this.noise), gw = this.noise.shape[0], gSteps = c.hop / c.noise_hop;
    const noisePart = filtered(noise || gaussianNoise(samples, seed), c.noise_fft, c.noise_hop, gSteps * frames + 3, (f, cepstrum) => {
      const sub = Math.min(f, gSteps * frames - 1), here = Math.floor(sub / gSteps);
      for (let i = 0; i < c.noise_cep; i++) cepstrum[i] = g[here * gw + i] * lifter(i);
      cepstrum[0] += g[here * gw + c.noise_cep + sub % gSteps];
    });
    lent = [];
    spare = new Map();
    return { audio: add(voicedPart, noisePart), durations, f0 };
  }
}

return new TinyVoca(file);
}
function korean(table) {
const read=table('readings'), words=table('english'), source=table('patterns');
const rules=table('sound-rules'), groups=table('families');
// 풀잎TTS(Apache-2.0)의 숫자·영문 읽기를 보고서용으로 수정했다.




const unitPattern = [...read.counters, ...read.sinoUnits, ...Object.keys(read.units)]
  .sort((a, b) => b.length - a.length).join('|');
const rule = {};
for (const [name, pattern] of Object.entries(source)) {
  const expanded = pattern.replaceAll('{number}', source.number).replaceAll('{unit}', unitPattern);
  rule[name] = new RegExp(expanded, 'gu');
}

function digits(value, zero = '영') {
  const table = zero + read.digits.slice(1);
  return [...value].map(c => table[Number(c)]).join('');
}

// 원문 공백을 정리한 뒤 한 번은 자릿수, 두 번은 붙임표 경계로 표시한다.
function phone(value) {
  return value.split('-').map(p=>[...digits(p, '공')].join('\n')).join('\n\n');
}

function emergency(match, n, suffix, i, s) {
  const end = i + match.length;
  if (s.slice(Math.max(0, i-32), i).search(rule.phoneBefore) >= 0 ||
      s.slice(end, end+32).search(rule.phoneAfter) >= 0)
    return phone(n) + (suffix ? ' 번' : '');
  return match;
}

function arrow(_, i, s) {
  return s.slice(Math.max(0, i-32), i).search(rule.arrowLeft) >= 0 &&
    s.slice(i+1, i+33).search(rule.arrowRight) >= 0 ? ' 에서 ' : ', ';
}

// 정수 전체를 Number로 바꾸면 긴 금액의 끝자리가 유실된다.
function sino(value) {
  value = value.replace(/^0+/, '');
  if (!value) return '영';
  if (value.length > read.large.length * 4) return digits(value);
  const parts = [];
  for (let end = value.length, index = 0; end > 0; end -= 4, index++) {
    const group = value.slice(Math.max(0, end - 4), end);
    let out = '';
    for (let i = 0; i < group.length; i++) {
      const c = group[i];
      const place = group.length - 1 - i;
      if (c !== '0') {
        const digit = place && c === '1' ? '' : read.digits[Number(c)];
        out += digit + read.small[place];
      }
    }
    if (out) {
      if (index === 1 && group === '1') out = '';
      parts.push(out + read.large[index]);
    }
  }
  return parts.reverse().join(' ');
}

function number(value) {
  const [whole, fraction] = value.split('.');
  return sino(whole) + (fraction ? '\t점\t' + digits(fraction) : '');
}

function count(value) {
  value = value.replace(/^0+/, '') || '0';
  if (value.includes('.') || value.length > 2 || value === '0') return number(value);
  if (value === '20') return '스무';
  return read.tens[Math.floor(Number(value) / 10)] + read.ones[Number(value) % 10];
}

// 원문 공백을 정리한 뒤 숫자에서 생긴 경계만 탭으로 표시한다.
function withUnit(n, unit) {
  const label = read.units[unit] ?? unit;
  return n + (read.spacedUnits.includes(label) ? ' ' : '\t') + label;
}

function quantity(value, unit) {
  if (unit === '월') {
    const month = value.replace(/^0+/, '');
    if (month === '6') return '유월';
    if (month === '10') return '시월';
  }
  let native = read.counters.includes(unit);
  if (unit === '시' || unit === '시간') {
    native = !value.includes('.') && value.length <= 2 && Number(value) <= 12;
  }
  return withUnit(native ? count(value) : number(value), unit);
}

function amount(_, n, large, unit) {
  const result = (n === '1' && '만천백'.includes(large[0]) ? '' : number(n)) + large;
  return unit ? withUnit(result, unit) : result;
}

function clock(_, prefix, hour, minute, second) {
  if (Number(hour) > 24 || Number(minute) >= 60) return sino(hour) + ' 대 ' + sino(minute);
  const parts = [prefix, withUnit(prefix ? count(hour) : sino(hour), '시')];
  if (Number(minute)) parts.push(withUnit(sino(minute), '분'));
  if (Number(second)) parts.push(withUnit(sino(second), '초'));
  return parts.filter(Boolean).join(' ');
}

function article(_, n, unit, sub) {
  const result = '제' + withUnit(sino(n), unit);
  return result + (sub ? '의 ' + sino(sub) : '');
}

function interval(_, start, stop, unit) {
  const repeat = read.counters.includes(unit) || ['시', '시간', '월'].includes(unit);
  const first = repeat ? quantity(start, unit) : number(start);
  return first + '에서 ' + quantity(stop, unit);
}

function english(word) {
  const lower = word.toLowerCase();
  const upper = word.toUpperCase();
  if (Object.hasOwn(words.acronyms, upper)) return words.acronyms[upper];
  if (Object.hasOwn(words.loanwords, lower)) return words.loanwords[lower];
  const stem = lower.slice(0, -1);
  if (lower.length > 3 && lower.endsWith('s') && Object.hasOwn(words.loanwords, stem)) {
    const base = words.loanwords[stem];
    if ('스즈츠치쉬트크프'.includes(base.at(-1))) return base;
    const coda = (base.at(-1).codePointAt(0) - 0xac00) % 28;
    return base + ([1, 17, 19, 24, 25, 26].includes(coda) ? '스' : '즈');
  }
  return [...upper].map(c => words.letters[c] ?? c).join('');
}

function expand(raw) {
  let s = (raw ?? '').replaceAll('ㆍ', '·');
  for (const [key, value] of Object.entries(read.chat)) {
    s = s.replaceAll(key, ' ' + value + ' ');
  }
  s = s.replace(/ㅋ+/gu, m => ' ' + '크'.repeat(Math.min(3, m.length)) + ' ')
    .replace(/ㅎ+/gu, m => ' ' + '흐'.repeat(Math.min(2, m.length)) + ' ')
    .replace(/ㄷ{2,}/gu, ' 덜덜 ').replaceAll('ㅠ', '유').replaceAll('ㅜ', '우')
    .replace(/№(?=\s*[0-9])/gu, 'No.').normalize('NFKC')
    .replace(/[\s\u001c-\u001f\u0085\u200b]+/gu, ' ').trim()
    .replace(/[【〔［〈《「『\[]/gu, '(').replace(/[】〕］〉》」』\]]/gu, ')')
    .replace(/[‘’‚‛\x60]/gu, "'").replace(/[“”„‟«»]/gu, '"').replace(/\.{3,}/g, '…')
    .replace(/[∼〜]/gu, '~').replaceAll('−', '-').replace(/[–―]/gu, '—')
    .replace(/(?<=[0-9]),(?=[0-9]{3}(?![0-9]))/gu, '')
    .replaceAll('※', '').replace(rule.hashtag, '').replace(rule.labelNo, '넘버 ');
  if (s.includes('→')) s = s.replace(/→/gu, arrow).replace(rule.monthNote, ' $1');

  s = s.replace(rule.shortMonth, (_, y) => (Number(y) >= 70 ? '19' : '20') + y + '년 ')
    .replace(rule.shortYear, (_, y) => (Number(y) >= 70 ? '19' : '20') + y)
    .replace(rule.unitBreak, ' ')
    .replace(rule.phone, phone)
    .replace(rule.date, (_, y, m, d) => sino(y) + '\t년 ' + quantity(m, '월') + ' ' + sino(d) + '\t일')
    .replace(rule.endDate, (_, start, m, d) => start + '에서 ' + quantity(m, '월') + ' ' + sino(d) + '\t일')
    .replace(rule.weekDate, '$1월 $2일')
    .replace(rule.weekday, ' $1요일')
    .replace(rule.emergency, emergency)
    .replace(rule.covid, '코비드 ').replace(rule.countdown, '디 마이너스 ')
    .replace(rule.hyphenNumber, ' 다시 ').replace(rule.minus, ' 마이너스 ').replaceAll('-', ' ')
    .replace(rule.quarter, (_, n) => sino(n) + '사분기')
    .replace(rule.fraction, (_, n, d) => sino(d) + ' 분의 ' + sino(n))
    .replace(rule.ratioContext, (_, context, a, b) => context + number(a) + ' 대 ' + number(b))
    .replace(rule.clock, clock)
    .replace(rule.ratio, (_, a, b) => number(a) + ' 대 ' + number(b))
    // 대는 화면에서만 붙이고, 낭독에서는 칠대[칠때]의 수 경계를 보존한다.
    .replace(rule.plan, (_, n) => sino(n) + '\r대')
    .replace(rule.age, (_, n) => withUnit(sino(n), '대'))
    .replace(rule.numbered, (_, n) => withUnit(sino(n), '번') + ' ')
    .replace(/(?<=[조항호장절0-9])(?=제 *[0-9])/gu, ' ')
    .replace(rule.article, article)
    .replace(rule.clause, (_, n) => withUnit(sino(n), '조'))
    .replace(rule.promo, (_, n) => (n === '1' ? '원' : '투') + ' 플러스 원')
    .replace(rule.operator, (_, op) => op === '+' ? ' 더하기 ' : ' ' + read.marks[op] + ' ')
    .replace(rule.speed, (_, a, b) => '시속 ' + (a ? number(a) + '에서 ' : '') + withUnit(number(b), 'km'))
    .replace(rule.counterRange, interval)
    .replace(/ *~ */gu, '에서 ')
    .replace(rule.down, '').replace(rule.up, '')
    .replace(rule.currency, (_, symbol, n) => withUnit(number(n), read.currency[symbol]))
    .replace(/(?<=[억조만])(?=[0-9])/gu, ' ')
    .replace(rule.amount, amount)
    .replace(rule.measure, (_, n, unit) => quantity(n, unit))
    .replace(/(?<![A-Za-z0-9])m2당/gu, '제곱미터당')
    .replace(rule.slashUnit, unit => read.units[unit])
    .replace(/및 *\/ *또는/gu, '및 또는').replaceAll('/', ', ')
    .replace(/%[pP](?![a-zA-Z])/gu, ' 퍼센트포인트').replace(/°C(?![a-zA-Z])/gu, ' 도')
    .replace(rule.english, english)
    .replace(rule.number, number);
  return [...s].map(c => Object.hasOwn(read.marks, c) ? ' ' + read.marks[c] + ' ' : c).join('');
}

function reading(raw) {
  const unknown = [];
  const marked = expand(raw).replace(/[^가-힣\t\n\r ,.?!;:"'()—…]/gu, c => {
    unknown.push(c);
    return ' ';
  }).replace(/ +([,.?!;:])/gu, '$1').replace(/ +/gu, ' ').trim();
  // 붙임표의 짧은 쉼은 소리에만 넣는다.
  return {spoken: marked.replaceAll('\t', ' ').replaceAll('\n\n', ' ').replace(/[\n\r]/gu, ''),
    linked: marked.replaceAll('\t점\t', '쩜').replaceAll('\n\n', ', ')
      .replaceAll('\n', ' ').replaceAll('\r', '\t'), unknown};
}

function normalizeWithSkips(raw) {
  const {spoken, unknown} = reading(raw);
  return {spoken, unknown};
}

function normalize(raw) {
  return normalizeWithSkips(raw).spoken;
}

/**
 * 읽는말을 발음 한글로 바꾼다. 장단은 구분하지 않는다.
 * PulipTTS 947fe318의 docs/js/korean-g2p.js와 examples/korean_g2p.py
 * (heavyrain39/PulipTTS, Apache-2.0)를 참고해 수정한 판이다.
 * 음절 분해·재조립과 이웃 두 음절을 처리하는 방식을 유지하고 자모 규칙,
 * 어휘 경계와 어절 연결 처리를 tiny_voca/sound.py와 함께 새로 작성했다.
 */



const { initials, vowels, finals, neutral, tense, aspirate, nasal } = rules;
const lexicalUi = new Set(rules.lexicalUi.split(" "));
const compoundUi = new RegExp(rules.compoundUi);
const nasalStems = new Set(rules.nasalStems.split(" "));
const vowelStems = new Set(rules.vowelStems.split(" "));
const stemLengths = [...new Set([...vowelStems].map(s => s.length))];
const modifier = new RegExp(rules.modifier);
const nonModifier = new RegExp(rules.nonModifier);
const dependent = new RegExp(rules.dependent);
const duration = new RegExp(rules.duration);
const modifierEnding = new RegExp(rules.modifierEnding);
const nasalEnding = new RegExp(rules.nasalEnding);
const nominalNasal = new RegExp(rules.nominalNasal);
const tail = new RegExp(groups.tail);
const particle = new RegExp(groups.particle);
const guards = new Map(Object.entries(groups.guard).map(([s, r]) => [s, new RegExp("^(" + r + ")")]));
const single = new Map(Object.entries(groups.single).map(([s, v]) => [s, new Set(v.split(" "))]));
const families = new Map();
for (const kind of ["tense", "nasalLiquid", "insertN"]) {
  for (const [suffix, info] of Object.entries(groups[kind])) {
    const members = new Map(info.on.split(" ").map(w => [w, kind]));
    for (const w of info.off.split(" ")) members.set(w, "keep");
    const sizes = [...new Set([...members.keys()].map(w => w.length))].sort((a, b) => b - a);
    if (!families.has(suffix[0])) families.set(suffix[0], []);
    families.get(suffix[0]).push({suffix, kind, minimum: info.min, members, sizes});
  }
}
// '여행'처럼 더 긴 뒷말을 먼저 찾는다.
for (const family of families.values()) family.sort((a, b) => b.suffix.length - a.suffix.length);

// 어휘 경계의 양쪽 두 글자로 후보를 좁힌 뒤 실제 낱말을 대조한다.
const boundaries = new Map();
for (const [rule, terms] of Object.entries(rules.boundaries)) {
  for (const term of terms) {
    const [left, right] = term.split("-");
    const key = left.at(-1) + right[0];
    if (!boundaries.has(key)) boundaries.set(key, []);
    boundaries.get(key).push([left.length, left + right, rule]);
  }
}

function boundary(word, i) {
  for (const {suffix, kind, minimum, members, sizes} of families.get(word[i]) ?? []) {
    if (!word.startsWith(suffix, i)) continue;
    const rest = word.slice(i + suffix.length);
    if (guards.get(suffix)?.test(rest) && !particle.test(rest)) return "keep";
    for (const n of sizes) {
      if (n > i) continue;
      const left = word.slice(i - n, i);
      if (n === 1 && i > 1 && single.has(suffix) && !single.get(suffix).has(left)) continue;
      if (members.has(left)) return members.get(left);
    }
    if (minimum && i >= minimum && tail.test(rest)) return kind;
  }
  for (const [size, term, rule] of boundaries.get(word.slice(i - 1, i + 1)) ?? []) {
    if (i >= size && word.startsWith(term, i - size)) return rule;
  }
  return "";
}

function splitSyllable(ch) {
  const n = ch.charCodeAt(0) - 0xac00;
  return [initials[Math.floor(n / 588)], vowels[Math.floor(n / 28) % 21], finals[n % 28]];
}

function joinSyllable([c, v, f]) {
  return String.fromCharCode(0xac00 + initials.indexOf(c) * 588 + vowels.indexOf(v) * 28 + finals.indexOf(f));
}

function isModifier(left, right) {
  // 제27항. 목적격 조사나 명사의 ㄹ 받침은 제외한다.
  const last = left.charCodeAt(left.length - 1);
  if (!left || finals[(last - 0xac00) % 28] !== "ㄹ" || nonModifier.test(left)) return false;
  // 모음 어간에서 붙은 -ㄹ을 떼고 합성 용언의 끝부분도 확인한다.
  const stem = left.slice(0, -1) + String.fromCharCode(last - finals.indexOf("ㄹ"));
  if (stemLengths.some(n => vowelStems.has(stem.slice(-n)))) return true;
  if (dependent.test(right) && /[을일릴킬칠질울길]$/.test(left)) return true;
  return modifier.test(left);
}

// 때를 나타내는 말 뒤의 '동안'은 된소리로 읽는다. 오 년 동안[오 년 똥안]. '그동안, 하는 동안'은 그대로 둔다.
const lasting = (left, right) => /^동안(?!구)/.test(right) && duration.test(left);

function insertN(word, i) {
  // 제29항. 숫자의 '육'과 고유어 수사의 결합.
  if (word[i] === "육" && "십백천만억".includes(word[i - 1])) return true;
  return /^(여섯|일곱|여덟)/.test(word.slice(i)) &&
    /^(열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)$/.test(word.slice(0, i));
}

function shouldTense(word, i, final, onset, rule) {
  if (rule === "tense" || lasting(word.slice(0, i), word.slice(i))) return true;
  if (final === "ㄹ") {
    // 제26항은 한자어로 분류된 결합만, 제27항 붙임은 어미에 적용한다.
    if ("ㄷㅅㅈ".includes(onset) && rules.sinoLiquid[word[i - 1]]?.includes(word[i])) return true;
    return modifierEnding.test(word.slice(i)) && isModifier(word.slice(0, i), word.slice(i));
  }
  if (!"ㄱㄷㅅㅈ".includes(onset)) return false;
  // 제24~25항. 명사 뒤 조사와 피동·사동 접미사 '-기-'를 구별한다.
  if ("ㄵㄻㄼㄾ".includes(final)) {
    // 옮길·옮겨·굶긴 등도 사동 접미사로 본다.
    return !("옮굶".includes(word[i - 1]) && onset === "ㄱ" && "ㅣㅕ".includes(splitSyllable(word[i])[1]));
  }
  if ("ㄴㅁ".includes(final) && nasalEnding.test(word.slice(i))) {
    return nasalStems.has(word.slice(0, i)) && !nominalNasal.test(word);
  }
  return false;
}

function pair(word, i, cur, next, unit) {
  let final = cur[2], onset = next[0];
  const vowel = next[1];
  // 제26항. 수와 단위가 만나는 자리에는 동형 접미사의 규칙을 쓰지 않는다.
  const rule = unit ? ("일칠팔".includes(word[i-1]) && "ㄷㅅㅈ".includes(onset) ? "tense" : "keep")
                    : boundary(word, i);
  if (onset === "ㅇ" && final !== " " && (rule === "insertN" || insertN(word, i))) {
    next[0] = onset = "ㄴ";
  } else if (rule === "nasalLiquid" && final === "ㄴ") {
    next[0] = onset = "ㄴ"; // 제20항 다만. 의견-란, 공권-력 등.
  }

  if (onset === "ㅇ" && !" ㅇ".includes(final)) {
    // 제13~17항. 실질 형태소 앞의 대표음, 구개음화, 연음.
    const letter = i >= 2 && rules.letterLiaison[word.slice(i - 2, i)];
    if (letter) {
      [cur[2], next[0]] = [" ", letter];
    } else if (rule === "neutral" || word[i] === "없") {
      [cur[2], next[0]] = [" ", neutral[final] ?? final];
    } else if ("ㄷㅌㄾ".includes(final) && "ㅣㅕ".includes(vowel)) {
      cur[2] = final === "ㄾ" ? "ㄹ" : " ";
      next[0] = final === "ㄷ" ? "ㅈ" : "ㅊ";
    } else {
      [cur[2], next[0]] = rules.liaison[final] ?? " " + final;
    }
    return;
  }

  // 제12항. ㅎ이 받침일 때와 다음 음절의 첫소리일 때를 구별한다.
  if ("ㅎㄶㅀ".includes(final) && "ㄱㄷㅈㅅ".includes(onset)) {
    cur[2] = { "ㅎ":" ", "ㄶ":"ㄴ", "ㅀ":"ㄹ" }[final];
    next[0] = aspirate[onset] ?? "ㅆ";
    return;
  }
  if (onset === "ㅎ" && "ㅣㅕ".includes(vowel) && "ㄺㄼㄵㄷㅌㅈㅊ".includes(final)) {
    cur[2] = { "ㄺ":"ㄹ", "ㄼ":"ㄹ", "ㄵ":"ㄴ" }[final] ?? " ";
    next[0] = { "ㄺ":"ㅋ", "ㄼ":"ㅍ" }[final] ?? "ㅊ";
    return;
  }

  // 제10~11항 겹받침, 제18~20항 비음화·유음화, 제23~28항 된소리.
  let stop = neutral[final] ?? final;
  if (word[i - 1] === "밟" || ["넓죽", "넓둥", "넓적"].includes(word.slice(i - 1, i + 1))) stop = "ㅂ";
  if (final === "ㄺ" && onset === "ㄱ" && "읽맑밝늙긁붉묽갉굵옭얽".includes(word[i - 1])) {
    [cur[2], next[0]] = ["ㄹ", "ㄲ"];
    return;
  }
  cur[2] = stop;
  if (onset === "ㅎ" && aspirate[stop]) {
    [cur[2], next[0]] = [" ", aspirate[stop]];
  } else if (onset === "ㄹ" && "ㅁㅇㄱㄷㅂ".includes(stop)) {
    [next[0], cur[2]] = ["ㄴ", nasal[stop] ?? stop];
  } else if ("ㄴㅁ".includes(onset) && nasal[stop]) {
    cur[2] = nasal[stop];
  } else if (stop + onset === "ㄴㄹ") {
    cur[2] = "ㄹ";
  } else if (stop + onset === "ㄹㄴ") {
    next[0] = "ㄹ";
  } else if (tense[onset] && ("ㄱㄷㅂ".includes(stop) || shouldTense(word, i, final, onset, rule))) {
    next[0] = tense[onset];
  }
}

function pronounceWord(word, previous) {
  const units = new Set([...word.matchAll(/\t/g)].map((m, i) => m.index - i));
  word = word.replaceAll("\t", "");
  const syllables = Array.from(word, splitSyllable);
  const first = syllables[0];
  if (tense[first[0]] && (isModifier(previous, word) || lasting(previous, word))) first[0] = tense[first[0]];
  for (const [i, s] of syllables.entries()) {
    // 제5항. 연음으로 초성이 생기기 전에 본래의 위치를 본다.
    if (s[1] === "ㅢ" && (s[0] !== "ㅇ" || i)) {
      const numbered = /^(조의|항의|호의)$/.test(word) && /^제?[일이삼사오육칠팔구십백천만]+$/.test(previous);
      const lexical = lexicalUi.has(word) || compoundUi.test(word);
      const possessive = word[i] === "의" && i === word.length - 1 && (!lexical || numbered);
      s[1] = possessive ? "ㅔ" : "ㅣ";
    }
    if (i) pair(word, i, syllables[i - 1], s, units.has(i));
    if ("ㅈㅉㅊ".includes(s[0]) && s[1] === "ㅕ") s[1] = "ㅓ";
  }
  const last = syllables.at(-1);
  last[2] = neutral[last[2]] ?? last[2];
  return syllables.map(joinSyllable).join("");
}

/** 공백과 문장 부호는 보존한다. 제27항만 어절 사이에 적용한다. */
function pronounce(spoken) {
  const parts = spoken.split(/([가-힣]+(?:\t[가-힣]+)*)/);
  let previous = "";
  for (let i = 1; i < parts.length; i += 2) {
    const word = parts[i];
    parts[i] = pronounceWord(word, /^[ \t]*$/.test(parts[i - 1]) ? previous : "");
    previous = word.replaceAll("\t", "");
  }
  return parts.join("");
}

// 풀잎TTS와 tiny-voca(Apache-2.0)의 글자표를 한국어 전용 83개로 바꿨다.






function range(start, length) {
  return Array.from({length}, (_, i) => String.fromCodePoint(start + i));
}

const SYMBOLS = Object.freeze([
  '<pad>', '<bos>', '<eos>', '<sp>', '<unk>',
  ',', '.', '?', '!', ';', ':', '"', "'", '(', ')', '—', '…',
  ...range(0x1100, 19).filter(c => c !== 'ᄋ'),
  ...range(0x1161, 21),
  ...range(0x11a8, 27),
]);

const index = new Map(SYMBOLS.map((symbol, i) => [symbol, i]));
const firstPhone = index.get('ᄀ');

class NothingToPronounce extends Error {
  constructor(result) {
    super('발음할 글자가 없습니다.');
    this.name = 'NothingToPronounce';
    this.result = result;
  }
}

function phonemize(raw) {
  const {spoken, linked, unknown} = reading(raw);
  const pronounced = pronounce(linked);
  const symbols = ['<bos>'];
  for (const c of pronounced.normalize('NFD')) {
    if (c !== 'ᄋ') symbols.push(c === ' ' ? '<sp>' : c);
  }
  symbols.push('<eos>');
  const ids = symbols.map(symbol => {
    if (!index.has(symbol)) throw new Error('글자표에 없는 자모 ' + symbol);
    return index.get(symbol);
  });
  const result = {symbols, ids, stress: Array(ids.length).fill(0), unknown, spoken, pronounced};
  if (!ids.some(id => id >= firstPhone)) throw new NothingToPronounce(result);
  return result;
}

return {phonemize, reading, arrow, NothingToPronounce, SYMBOLS};
}
// 본 파일은 pack_voice.mjs에서 위쪽에 음향 모델과 발음 변환기를 결합한다.
function openVoice(bytes) {
  if (!ArrayBuffer.isView(bytes) || bytes.BYTES_PER_ELEMENT !== 1 || bytes.byteLength < 128)
    throw new TypeError('voice.gguf의 바이트 배열을 넣어 주세요.');
  try {
    // 파일의 일부인 뷰도 허용한다. 호출자가 원본을 고쳐도 이미 연 엔진은 변하지 않는다.
    const file = readGGUF(new Uint8Array(bytes).buffer);
    const decode = key => JSON.parse(new TextDecoder().decode(file.files[key]));
    const settings = decode('config.json'), g2p = korean(key=>decode('phonemizer/'+key+'.json'));
    const model = acoustic(file);
    if (model.config.sample_rate !== 24000 || model.symbols.length !== g2p.SYMBOLS.length ||
        !model.symbols.every((s,i)=>s===g2p.SYMBOLS[i]) ||
        model.voices.length !== 2 || !model.voices.every((id,i)=>id===settings.voices[i].id))
      throw Error('글자표 또는 목소리 목록이 다릅니다.');
    return {g2p, model, voices:Object.freeze(settings.voices.map(v=>Object.freeze(v)))};
  } catch (cause) {
    throw new Error('한국어 음성 모델을 읽을 수 없습니다. voice.gguf 파일을 확인해 주세요.', {cause});
  }
}

// 문장 끝의 닫는 따옴표까지 포함한다. 날짜·번호 안의 점은 원문 위치를 바꾸지 않고 보호한다.
function sentencesOf(raw) {
  const spans = [], internal = new Set();
  const date = /(?:[0-9]{4}|['’][0-9]{2})[ \t]*[./-][ \t]*[0-9]{1,2}[ \t]*[./-][ \t]*[0-9]{1,2}(?:[ \t]*\.)?(?:[ \t]*[~∼〜][ \t]*[0-9]{1,2}[ \t]*[./-][ \t]*[0-9]{1,2}(?:[ \t]*\.)?)?/gu;
  const weekday = /(?<![0-9])[0-9]{1,2}[ \t]*\.[ \t]*[0-9]{1,2}[ \t]*\.?[ \t]*\([월화수목금토일]\)/gu;
  const shortMonth = /['’][0-9]{2}[ \t]*\.[ \t]*(?:0?[1-9]|1[0-2])[ \t]*월/gu;
  const label = /(?<![A-Za-z])No\.(?=[ \t]*[0-9])/gu;
  for (const pattern of [date, weekday, shortMonth, label]) for (const m of raw.matchAll(pattern))
    for (let i=0; i<m[0].length; ++i) if (m[0][i]==='.') internal.add(i+m.index);
  let start=0;
  function take(end) {
    const source=raw.slice(start,end), text=source.trim();
    if (text) spans.push({text, i:start+source.length-source.trimStart().length});
    start=end;
  }
  for (const m of raw.matchAll(/[\r\n\u2028\u2029]+|[.!?…！？]+["'”’»)\]」』】]*/gu)) {
    const i=m.index;
    if (m[0]==='.' && (internal.has(i) ||
        (/[0-9０-９]/u.test(raw[i-1]) && /[0-9０-９]/u.test(raw[i+1])))) continue;
    take(i+m[0].length);
  }
  take(raw.length);
  return spans;
}

const hangulOnly = s => s.replace(/[^가-힣]/gu,'');
const wordPattern = /[^\s\u001c-\u001f\u0085\u200b]+/gu;

// 발음 변화가 음절 수를 보존하므로 표시용 읽는말의 음절을 모델 자모의 구간과 잇는다.
// 숫자나 단위 때문에 사라진 공백은 세지 않는다. 한 어절 안에 생긴 공백도 마찬가지다.
function markWords(segment, spoken, times, {reading,arrow}, entries, offset) {
  const target = hangulOnly(spoken);
  const parts = Array.from(segment.text.matchAll(wordPattern), m => {
    const i=m.index+segment.i;
    while (offset<entries.length && entries[offset].i+entries[offset].n<=i) offset++;
    let label=hangulOnly(reading(m[0]).spoken);
    // 이 두 표기는 어절 하나만 변환하면 화살표의 '에서'와 날짜의 '월'을 잃는다.
    if (m[0]==='→') {
      if (arrow(m[0],m.index,segment.text).trim()==='에서') label='에서';
    } else if (/^[0-9]{1,2}\.$/u.test(m[0]) &&
               /^[ \t]+[0-9]{1,2}\.?[ \t]*\([월화수목금토일]\)/u.test(segment.text.slice(m.index+m[0].length))) {
      label=hangulOnly(reading(m[0].slice(0,-1)+'월').spoken);
    }
    return {entry:entries[offset], n:m[0].length, label};
  });
  function stamp(part,a,b) {
    const w=part.entry;
    if (w.start===null) w.start=a;
    w.end=b;
  }
  let at=0;
  for (let j=0; j<parts.length;) {
    const part=parts[j], len=part.label.length;
    if (!len) { j++; continue; }
    if (target.startsWith(part.label,at) && (j+1<parts.length || at+len===target.length)) {
      stamp(part,times[at][0],times[at+len-1][1]);
      at+=len; j++; continue;
    }
    // 앞뒤 문맥으로 읽기가 달라진 어절만 다음 일치 지점까지 묶어 원문 길이로 나눈다.
    let k=j+1, next=target.length;
    for (;k<parts.length;k++) {
      const s=parts[k].label;
      if (!s) continue;
      const pos=target.indexOf(s,at+1);
      if (pos>=0) { next=pos; break; }
    }
    if (next>at) {
      const begin=times[at][0], end=times[next-1][1];
      let weight=0, used=0;
      for (let l=j;l<k;l++) if (parts[l].label) weight+=parts[l].n;
      for (let l=j;l<k;l++) if (parts[l].label) {
        const a=begin+Math.round((end-begin)*used/weight);
        used+=parts[l].n;
        stamp(parts[l],a,begin+Math.round((end-begin)*used/weight));
      }
    }
    j=k; at=next;
  }
  return offset;
}

// 먼저 문장 전체를 변환해 범위·금액·연음 문맥을 지킨다. 이후에만 호흡 단위로 자른다.
function* phrases(p, limit=166) {
  const chars=[];
  let token=1, ordinal=0;
  for (const c of p.pronounced) {
    const count=c.normalize('NFD').replaceAll('ᄋ','').length;
    const syllable=/[가-힣]/u.test(c);
    chars.push({c,token, count, ord:syllable?ordinal++:-1});
    token+=count;
  }
  if (token+1!==p.ids.length || ordinal!==hangulOnly(p.spoken).length)
    throw Error('읽는말과 자모 번호를 맞출 수 없습니다.');
  let first=0;
  while(first<chars.length) {
    while(first<chars.length && chars[first].c===' ') first++;
    if (first===chars.length) break;
    const from=chars[first].token;
    let end=first, comma=0, word=0;
    while (end<chars.length && chars[end].token+chars[end].count-from<=limit) {
      const {c,token:t}=chars[end++];
      if (t-from<limit*.38) continue;
      if (/[,;:—]/u.test(c)) comma=end;
      else if (c===' ') word=end-1;
    }
    if (end<chars.length) end=comma || word || end;
    const last=chars[end-1], to=last.token+last.count;
    const phones=chars.slice(first,end).filter(ch=>ch.ord>=0);
    if (phones.length) {
      const ids=[p.ids[0],...p.ids.slice(from,to),p.ids.at(-1)];
      const stress=[0,...p.stress.slice(from,to),0];
      yield {ids,stress,phones,from,gap:/[,;:—]/u.test(last.c)?185:120};
    }
    first=end;
  }
}

const rate=24000;
const seconds=n=>n/rate;

// 20ms 창에서 음성 크기를 재고, 양 끝은 5ms 창으로 작게 남은 여운까지 살핀다.
function levels(audio) {
  let peak=0;
  for (const x of audio) peak=Math.max(peak,Math.abs(x));
  if (!(peak>0 && Number.isFinite(peak))) throw Error('합성한 소리의 크기가 잘못되었습니다.');
  let sum=0, count=0, first=audio.length, last=0;
  for (let i=0;i<audio.length;i+=480) {
    const end=Math.min(audio.length,i+480);
    let energy=0;
    for (let j=i;j<end;j+=120) {
      const stop=Math.min(end,j+120);
      let e=0;
      for (let k=j;k<stop;k++) e+=audio[k]*audio[k];
      if (e>peak*peak*0.00001*(stop-j)) {
        first=Math.min(first,j); last=stop;
      }
      energy+=e;
    }
    if (energy>peak*peak*.0001*(end-i)) { sum+=energy; count+=end-i; }
  }
  const rms=Math.sqrt(sum/Math.max(1,count));
  // 낭독 안의 강약은 보존하고 호흡 단위로만 ±4dB 이내에서 조정한다.
  const gain=Math.max(.631,Math.min(1.585,.18/Math.max(rms,1e-6)));
  return {peak,gain,first,last};
}

// 드물게 쉼이 아주 길게 예측되면 음향 모델의 3,000프레임 한도를 넘는다.
// 이미 읽은 앞부분은 그대로 두고, 초과한 부분만 음절 경계에서 재분할한다.
function* fit(model, part, voice, speed, cache) {
  const key=part.ids.join(',');
  let sound=cache.get(key);
  if (!sound) {
    let result;
    try {
      result=model.synthesize(part.ids,part.stress,{voice,speed,seed:0});
    } catch(error) {
      if (!(error instanceof RangeError) || error.message!=='한 번에 읽을 수 있는 길이를 넘었습니다.') throw error;
      const mid=part.phones.length>>1;
      const groups=mid ? [part.phones.slice(0,mid),part.phones.slice(mid)] : [part.phones];
      for (const phones of groups) {
        const from=phones[0].token, last=phones.at(-1), at=1+from-part.from;
        const to=at+last.token+last.count-from;
        const ids=[part.ids[0],...part.ids.slice(at,to),part.ids.at(-1)];
        if (ids.length>=part.ids.length) throw error;
        const stress=[0,...part.stress.slice(at,to),0];
        const gap=last===part.phones.at(-1)?part.gap:120;
        yield* fit(model,{phones,from,ids,stress,gap},voice,speed,cache);
      }
      return;
    }
    const {audio,durations}=result;
    const edges=new Int32Array(durations.length+1);
    for (let j=0;j<durations.length;j++) edges[j+1]=edges[j]+model.config.hop*durations[j];
    sound={audio,edges,...levels(audio)};
    if(cache.size===6) cache.delete(cache.keys().next().value);
    cache.set(key,sound);
  }
  yield {part,sound};
}

function render(engine, raw, voice, speed) {
  const {model, g2p}=engine;
  const sentences=[], pieces=[], spoken=[], skipped=[];
  const entries=Array.from(raw.matchAll(wordPattern),m=>({i:m.index,n:m[0].length,start:null,end:null}));
  let size=0, cursor=0, gap=0, prevEnd=0, peak=0, tail=0;
  const cache=new Map();
  for(const segment of sentencesOf(raw)) {
    const {text,i}=segment;
    let p;
    try { p=g2p.phonemize(text); }
    catch(e) {
      if (!(e instanceof g2p.NothingToPronounce)) throw e;
      for(const c of e.result.unknown) skipped.push(c);
      continue;
    }
    for(const c of p.unknown) skipped.push(c);
    if(!/[.?!…,;:]["')]*$/u.test(p.spoken)) {
      // 날짜 끝의 점이 이미 일 단위로 바뀐 경우에도 마침표를 정확히 하나 넣는다.
      p.ids.splice(-1,0,g2p.SYMBOLS.indexOf('.')); p.stress.splice(-1,0,0);
      p.spoken+='.'; p.pronounced+='.';
    }
    if (/[\r\n\u2028\u2029]/u.test(raw.slice(prevEnd,i))) gap=520;
    const times=[];
    let start=-1;
    for (const phrase of phrases(p)) for (const {part,sound} of fit(model,phrase,voice,speed,cache)) {
      const {audio,edges,gain}=sound;
      const a=part.phones[0], b=part.phones.at(-1);
      const first=Math.min(sound.first,edges[1+a.token-part.from]);
      const last=Math.max(sound.last,edges[1+b.token-part.from+b.count]);
      // 앞뒤 예측 쉼을 포함한 목표 간격을 잡는다. 실제 소리가 남은 구간은 자르지 않는다.
      const left=pieces.length?Math.max(0,first-960):0;
      const right=Math.min(audio.length,last+1200);
      const silence=pieces.length?Math.max(0,Math.round(rate*gap/1000/speed)-tail-(first-left)):0;
      const pos=size+silence;
      if(start<0) start=pos;
      for(const {token,count,ord} of part.phones) {
        const k=1+token-part.from;
        times[ord]=[pos+edges[k]-left,pos+edges[k+count]-left];
      }
      pieces.push({audio,left,right,pos,gain});
      size=pos+right-left;
      peak=Math.max(peak,sound.peak*gain);
      tail=right-last;
      gap=part.gap;
    }
    if(start<0) continue;
    cursor=markWords(segment,p.spoken,times,g2p,entries,cursor);
    sentences.push({text,start:seconds(start),end:seconds(size)});
    spoken.push(p.spoken);
    gap=/[?]["')]*$/u.test(p.spoken)?440:340;
    prevEnd=i+text.length;
  }
  if (pieces.length) {
    // 마지막 문장의 자연스러운 끝 여백은 유지한다.
    const p=pieces.at(-1);
    size+=p.audio.length-p.right;
    p.right=p.audio.length;
    sentences.at(-1).end=seconds(size);
  }
  const pcm=new Float32Array(size), scale=Math.min(1,.98999/peak);
  for (const {audio,left,right,pos,gain} of pieces) {
    const n=right-left, fade=Math.min(120,n>>1);
    for (let k=0;k<n;k++) {
      const edge=Math.min(k,n-1-k);
      const ramp=edge<fade ? .5-.5*Math.cos(Math.PI*edge/fade) : 1;
      pcm[pos+k]=audio[left+k]*(scale*gain)*ramp;
    }
  }
  // 읽지 못한 어절은 앞 어절 끝의 폭 0인 구간으로 둔다. 번호는 원문 UTF-16 기준이다.
  let previous=0;
  const words=entries.map(({i,n,start,end})=>{
    const first=start??previous;
    previous=end??first;
    return {i,n,start:seconds(first),end:seconds(previous)};
  });
  return {pcm,spoken:spoken.join(' '),sentences,skipped,words};
}

/** voice.gguf 바이트를 받아 독립된 한국어 음성 엔진을 만든다. 24kHz 모노, 시간은 초. */
export function loadVoice(bytes) {
  const engine=openVoice(bytes);
  function speak(text, options={}) {
    if (typeof text!=='string') throw new TypeError('읽을 글을 문자열로 넣어 주세요.');
    if (!options || typeof options!=='object') throw new TypeError('목소리와 빠르기를 확인해 주세요.');
    const {voice='taegang',speed=1}=options;
    if(!engine.voices.some(v=>v.id===voice)) throw new RangeError('목소리는 태강(taegang) 또는 단아(danah)를 고르세요.');
    if(!Number.isFinite(speed) || speed<.8 || speed>1.3) throw new RangeError('빠르기(speed)는 0.8에서 1.3 사이의 숫자로 넣어 주세요.');
    return render(engine,text,voice,speed);
  }
  return Object.freeze({voices:engine.voices,speak});
}
