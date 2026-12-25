# 개발과 릴리스

## 빌드와 시험

```bash
npm install
npm run build   # src → skill/html-doc-kit/scripts/doc-kit.mjs
npm test        # 전체 시험(수십 분)
```

`src/`를 고친 뒤에는 꼭 `npm run build`를 다시 실행합니다. 설치되는 것은 빌드된 `skill/html-doc-kit/scripts/doc-kit.mjs` 하나입니다.

## 글꼴(1.8.0)

키트 글꼴의 원본은 `src/kit/fonts/full-{400,700}.woff2`(Noto Sans CJK KR 부분 집합)입니다. 여기서 `tools/make_install_fonts.py`(fontTools·brotli 필요)가 이름을 `DocKit Sans KR`로 바꾼 TTF를 brotli로 줄여 `src/kit/fonts/DocKitSansKR-{Regular,Bold}.ttf.br`로 만듭니다. 결과는 커밋해 두므로 글꼴을 바꿀 때만 다시 돌립니다.

빌드는 이 TTF와 harfbuzzjs의 `harfbuzz-subset.wasm`을 실행 파일에 묶습니다. `install`은 TTF를 PC의 사용자 글꼴 폴더에 넣고, `build`·`ensure`는 문서에 쓴 글자만 잘라(`src/cli/font.mjs`) WOFF2로 담습니다. 편집기는 저장할 때 담긴 글꼴에 없는 글자를 Google Fonts(Noto Sans KR)에서 조각으로 받아 담을 수 있습니다. 시험은 `test/fonts.mjs`입니다.

## 의사결정 보고서(1.9.0)

`src/report/`에 있습니다. `parse.mjs`(원고 해석과 숫자 대조), `pages.mjs`(조판), `figs.mjs`(도식 6종), `viewer.js`(배지, 자동 보고, 결정 기록), `hwpx.mjs`(한글 파일), `align.mjs`(음성과 글의 시각 맞추기)로 나뉩니다. `tools/report-bundle.mjs`가 이를 묶고, `종류: 의사결정 보고서`인 문서에만 들어갑니다. 한글 파일을 쓰는 kordoc과 JSZip은 개발 의존성으로 묶을 때만 필요하고, 고지는 빌드가 `assets/HWPX-LICENSE.txt`로 모읍니다. 시험은 `test/report.mjs`입니다.

### 옛 판이 깔린 PC에서

1.8.1까지의 키트는 이름을 모르는 `<script>`가 있으면 망가진 문서로 보고 일반 문서로 다시 만듭니다. 그러면 배지와 자동 보고가 사라집니다. 그래서 새 스크립트 이름을 만들지 않습니다.

- 보고서 코드는 `dk-kit-code` 안에 `REPORT_JOIN` 표시를 두고 이어 붙입니다.
- 원고 자료와 한글 파일 만드는 코드, 음성은 `<script>`가 아니라 숨은 `<div>`에 글자로 담습니다.

`test/report.mjs`가 1.8.1의 `ensure`를 직접 돌려 파일이 그대로인지 봅니다.

### 알아 둘 것

- 화면 문장, 서면 문장, 표는 한 모델에서 나옵니다. 화면에서 고치면 `sync.mjs`의 `overlay`가 모델에 옮기고, 같은 글이 있는 다른 쪽은 글자만 바꿉니다. 마디를 새로 만들면 ⌘Z로 되돌릴 수 없습니다.
- 브라우저는 가려진 쪽의 글을 ⌘Z로 되돌리지 못합니다. 고친 쪽을 열고 되돌려야 합니다(다른 문서도 같습니다).
- 결정을 기록해 한 쪽을 넘치면 줄 간격을 세 단계까지 줄입니다(`r-tight1`~`3`). 원고 자체가 넘치는 것은 줄이지 않고 알립니다.
- 넣은 음성은 용량 때문에 임시 저장에 담지 않습니다. 되살릴 때 다시 넣으라고 알립니다.

## 버전 올리기

키트 코드(`src/kit/`)나 명령(`src/cli/`)을 바꿔 내놓을 때는 `package.json`의 버전을 올리고 다시 빌드합니다. `src/kit/versions.json`에 버전별 해시가 쌓여, 옛 버전으로 만든 파일도 `check`를 통과합니다.

태그가 생긴 뒤로는 키트 코드가 태그 때와 다르면 `npm run build`가 "버전을 올린 뒤 다시 빌드하세요"로 멈춥니다(`tools/release-guard.mjs`). 같은 버전 번호로 해시가 바뀌면 이미 나간 파일이 모두 `check` C2에서 실패하기 때문입니다.

## 릴리스

1. `main`에 병합한 뒤 `v<버전>` 태그를 붙입니다(예: `git tag v1.7.2`).
2. `npm run pack`으로 `dist/html-doc-kit-skill.tar.gz`를 만듭니다.
3. GitHub 릴리스를 만들고 이 파일을 첨부합니다. 설치된 키트의 자동 업데이트가 이 파일을 받습니다(없으면 저장소 소스 묶음을 받습니다).
4. 릴리스 노트에 바뀐 것을 사용자 말로 적습니다. README에는 버전별 변경 이력을 두지 않습니다.

## 검증 기록

| 문서 | 내용 |
|---|---|
| [test/probe/RESULTS.md](../test/probe/RESULTS.md) | 세 에이전트 실측 |
| [test/REGRESSION_STATUS.md](../test/REGRESSION_STATUS.md) | 회귀 목록 이행 현황 |
| [docs/WINDOWS_TEST.md](WINDOWS_TEST.md) | Windows 시험 안내 |
