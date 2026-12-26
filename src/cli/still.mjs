// 스크립트가 꺼진 화면(카카오톡·메일·파일 앱의 미리보기 등)에서만 쓰는 모습(1.9.0).
// 뷰어가 뜨지 않으므로 모든 쪽이 이어서 나온다. 폰에서는 쪽 폭에 맞춰 보여 오른쪽이 잘리지 않게 하고,
// 눌러도 아무 일이 없는 배지와 같은 내용이 되풀이되는 서면형은 숨기고, 읽기만 된다고 알린다.
// 스크립트가 켜져 있으면 브라우저가 이 요소를 통째로 무시한다
const NOTE = '이 화면에서는 읽기만 됩니다. 고치기와 누르는 기능을 쓰려면 이 파일을 크롬이나 사파리 같은 브라우저로 여세요.';

export const stillText = (w, report) =>
  `<meta name="viewport" content="width=${w},minimum-scale=0.1"><style>html{-webkit-text-size-adjust:100%;text-size-adjust:100%}body{margin:0;background:#e3e8ee}.dk-page{margin:0 auto 16px}` +
  `#dk-workspace:before{content:"${NOTE}";display:block;padding:.8em 1.2em;background:#143a5a;color:#fff;font:15px/1.5 'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;word-break:keep-all}` +
  `@media (hover:none){#dk-workspace:before{font-size:${Math.round(w * 0.036)}px}}@media print{#dk-workspace:before{display:none}}` +
  `${report ? '@media screen{.dk-page[data-dk-view=paper]{display:none}}.r-bd{display:none!important}' : ''}</style>`;
export const still = (w, report) => `<noscript>${stillText(w, report)}</noscript>`;
// 키트가 넣은 그대로인지. 그 밖의 noscript는 스크립트가 꺼진 화면에서 문서를 바꿔치기할 수 있어 허용하지 않는다
export const isStill = (text) => {
  const w = /^<meta name="viewport" content="width=(\d{3,5}),/.exec(text)?.[1];
  return !!w && [false, true].some((r) => text === stillText(Number(w), r));
};
