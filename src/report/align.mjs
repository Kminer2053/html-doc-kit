// 시각 정보가 없는 음성(직접 녹음, PC에서 만든 음성)에서 글자마다 시작 시각을 찾는다.
// 말이 쉬는 자리와 글의 문장부호를 순서대로 짝지어 닻으로 삼고, 닻 사이는 글자 수로 나눈다. 노드와 브라우저가 같이 쓴다
const STEP = 0.01;

// 소리 크기(10ms마다). pcm은 -1~1 한 줄
export function loudness(pcm, rate) {
  const n = Math.max(1, Math.round(rate * STEP));
  const out = new Float32Array(Math.ceil(pcm.length / n));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    const end = Math.min(pcm.length, (i + 1) * n);
    for (let k = i * n; k < end; k++) s += pcm[k] * pcm[k];
    out[i] = Math.sqrt(s / Math.max(1, end - i * n));
  }
  return out;
}
// 조용한 구간 [시작, 끝](초). 문턱은 이 녹음의 큰 소리와 바닥 소음 사이에서 정한다
export function pauses(loud, least = 0.12) {
  const sorted = [...loud].sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.95)] || 0;
  const floor = sorted[Math.floor(sorted.length * 0.05)] || 0;
  const line = Math.max(floor * 2.2, top * 0.045);
  const out = [];
  let from = -1;
  for (let i = 0; i <= loud.length; i++) {
    const quiet = i < loud.length && loud[i] < Math.min(line, top * 0.35);
    if (quiet && from < 0) from = i;
    if (!quiet && from >= 0) {
      if ((i - from) * STEP >= least || !from || i === loud.length) out.push([from * STEP, i * STEP]);
      from = -1;
    }
  }
  return out;
}
const weigh = (c) => (/[\s.,?!…·:;'"()“”‘’]/.test(c) ? 0 : 1);

// 글자마다 시작 시각(초). 길이는 글자 수 + 1이고 마지막은 말이 끝나는 시각이다
export function align(text, loud) {
  const total = loud.length * STEP;
  const quiet = pauses(loud);
  let start = 0;
  let end = total;
  if (quiet.length && quiet[0][0] === 0) start = quiet.shift()[1];
  if (quiet.length && quiet[quiet.length - 1][1] >= total - STEP * 1.5) end = quiet.pop()[0];
  if (end - start < 0.2) [start, end] = [0, total];
  const w = [0];
  for (const c of text) w.push(w[w.length - 1] + weigh(c));
  const all = w[w.length - 1] || 1;
  const rest = quiet.reduce((a, [p, q]) => a + q - p, 0);
  const speak = Math.max(0.1, end - start - rest);
  // 문장부호 자리(부호 바로 뒤 글자 번호)와 그때까지 말한 시간
  const stops = [];
  for (let i = 0; i < text.length - 1; i++) if (/[.?!,]/.test(text[i]) && /\s/.test(text[i + 1])) stops.push({at: i + 1, t: (w[i + 1] / all) * speak, strong: text[i] !== ','});
  // 쉼의 자리도 쉬는 시간을 뺀 말한 시간으로 바꿔 견준다
  let used = 0;
  const rests = quiet.map(([p, q]) => {
    const r = {p, q, t: p - start - used, len: q - p};
    used += q - p;
    return r;
  });
  const S = stops.length;
  const R = rests.length;
  const cost = Array.from({length: S + 1}, () => new Float64Array(R + 1).fill(Infinity));
  const back = Array.from({length: S + 1}, () => new Uint8Array(R + 1));
  cost[0][0] = 0;
  for (let i = 0; i <= S; i++) for (let j = 0; j <= R; j++) {
    const put = (a, b, v, k) => {
      if (v < cost[a][b]) {
        cost[a][b] = v;
        back[a][b] = k;
      }
    };
    if (i < S) put(i + 1, j, cost[i][j] + (stops[i].strong ? 1.6 : 0.7), 1); // 부호가 있는데 쉬지 않음
    if (j < R) put(i, j + 1, cost[i][j] + Math.min(1.6, rests[j].len * 2.2), 2); // 부호가 없는데 쉼
    if (i < S && j < R) put(i + 1, j + 1, cost[i][j] + Math.abs(stops[i].t - rests[j].t), 3);
  }
  const pins = [];
  for (let i = S, j = R; i || j; ) {
    const k = back[i][j];
    if (k === 3) pins.unshift({at: stops[--i].at, from: rests[--j].p, to: rests[j].q});
    else if (k === 2) j--;
    else i--;
  }
  const out = new Array(text.length + 1);
  let a = 0;
  let ta = start;
  const fill = (b, tb) => {
    const span = w[b] - w[a] || 1;
    for (let i = a; i <= b; i++) out[i] = ta + ((w[i] - w[a]) / span) * (tb - ta);
  };
  for (const pin of pins) {
    if (pin.at <= a || pin.from <= ta) continue;
    fill(pin.at, pin.from);
    a = pin.at;
    ta = pin.to;
    out[a] = pin.from;
    // 부호 뒤 빈칸은 쉼이 끝나는 시각에 붙인다
    out[a + 1] = ta;
  }
  fill(text.length, end);
  return {at: out.map((t) => Math.round(t * 100) / 100), dur: Math.round(total * 100) / 100, pins: pins.length, stops: S};
}
