<div align="center">

# html-doc-kit

<h3>읽는 보고서에서, 눌러 보는 보고서로</h3>

결재 보고서부터 발표 장표, 회의록까지<br>스킬 하나로 만듭니다.<br>받은 사람은 브라우저만으로 고칩니다.

![에이전트](https://img.shields.io/badge/에이전트-Claude%20Code·Codex·Cursor·Antigravity-5E35B1)
![출력](https://img.shields.io/badge/출력-HTML%20한%20파일-267A68)
![키트](https://img.shields.io/badge/키트-1.9.0-2563EB)
![확인](https://img.shields.io/badge/확인-macOS·Windows-6B7280)
[![License: MIT](https://img.shields.io/badge/License-MIT-EAB308)](LICENSE)

[왜 만들었나](#왜-만들었나) · [무엇을 할 수 있나](#무엇을-할-수-있나) · [이렇게 시키세요](#이럴-때-이렇게-시키세요) · [5분 시작](#5분-시작) · [감사합니다](#감사합니다)

https://github.com/user-attachments/assets/342878f0-edcf-45d4-9242-442887a94478

<sub>소개 영상(40초) · 소리가 꺼진 채 시작하니 스피커 단추를 눌러 켜세요<br>깃허브 앱처럼 영상 대신 주소가 보이면, 주소를 누르거나 브라우저로 열어 보세요</sub>

</div>

---

## 왜 만들었나

우리는 아직 보고서를 한글 파일의 줄과 칸에 맞추느라 시간을 씁니다. 그런데 그 보고서를 모니터와 태블릿, 휴대폰으로 봅니다. 영국 정부는 웹에 올리는 정부 문서를 HTML로 내도록 [표준](https://www.gov.uk/government/publications/open-standards-for-government/viewing-government-documents)으로 정했고, 요즘은 발표 자료를 HTML로 만드는 분도 많습니다.

화면에서 보는 문서는 조건을 바꿔 볼 수 있고, 차트가 움직이고, 어려운 대목을 말로 설명해 줍니다. 그렇다고 익숙한 양식과 한글 파일을 하루아침에 버릴 수는 없습니다. 그래서 **익숙한 모양에서 시작해 필요할 때만 화면의 힘을 쓰는** 스킬을 만들었습니다. 결재 자리든 발표장이든 휴대폰이든, 스킬 하나로 되게 하는 것이 목표입니다.

---

## 무엇을 할 수 있나

| 이런 불편이 | 이렇게 바뀝니다 |
|---|---|
| "그 조건이 바뀌면요?"라는 질문에 회의가 다음 주로 넘어간다 | 그 자리에서 조건을 변경해 결론이 뒤집히는 지점을 보여 줍니다 |
| 보고서는 썼는데 말로 설명하기가 어렵다 | 보고서가 짚어 가며 스스로 보고합니다 |
| 화면용, 인쇄용, 한글 파일을 따로 만든다 | 한 번 만들면 모두 나옵니다 |
| 글자 하나 고치려고 에이전트를 다시 부른다 | 두 번 눌러 고치고 저장합니다 |
| 다른 PC에서 열면 줄이 밀린다 | 글꼴을 문서에 담아 같은 모양으로 열립니다 |

### 1. 결재 보고서: 양식은 그대로, 설명은 누를 때만

"결재받을 한 장짜리 보고서 만들어줘"라고 하면 늘 보던 공공기관 보고서 모양으로 나옵니다. 평소에는 보고서만 보입니다. 배지를 누르면 그때 옆에 설명이 열립니다.

https://github.com/user-attachments/assets/51403eff-ba12-485d-b48d-2b50fa9e707e

- **각안 비교**: 안마다 막대가 솟아 차이가 한눈에 들어옵니다.
- **바꿔 보기**: 희망률이나 한도를 밀면 결론이 어디서 뒤집히는지 보입니다. 보고서 본문은 그대로입니다.
- **숫자 대조**: 화면 문장, 서면 문장, 표, 설명 대본의 숫자가 서로 다르면 만들어지지 않습니다.
- **결정 기록**: 무엇으로 정했는지, 조건과 날짜를 보고서에 남깁니다.

`서면`을 누르면 행정안전부의 [AI 친화적 문서 작성 가이드라인](https://www.mois.go.kr/frt/bbs/type010/commonSelectBoardArticle.do?bbsId=BBSMSTR_000000000008&nttId=128940)을 준수하는 형태로 바뀝니다. 문장은 서술식으로 쓰고, 표와 그림은 위에 제목과 번호를 달고, 꾸밈은 덜어 냅니다. 화면형과 서면형 모두 PDF와 한글 파일(HWPX)로 저장합니다.

https://github.com/user-attachments/assets/61480ddb-82b9-478a-83f5-88396947aa5f

한글 파일은 줄과 쪽이 화면과 같은 자리에서 바뀌도록 글자 하나하나의 폭까지 맞췄습니다. 시험 보고서의 한글 파일 25개를 조판기로 화면과 견주니 1,746줄 가운데 1,741줄이 같은 자리에서 바뀌었고, 다른 쪽으로 넘어간 줄은 없었습니다.

### 2. 자동 보고: 보고서가 스스로 보고합니다

발표가 부담스러울 때, 글만으로는 어려운 내용일 때, 결재권자와 시간이 맞지 않을 때 씁니다. `자동 보고`를 누르면 사람이 옆에서 보고하듯 읽는 곳을 짚어 가며 말로 설명하고, 비교와 도식이 때맞춰 움직입니다.

https://github.com/user-attachments/assets/c75586f1-448d-4bce-80f1-1b8fe056b04f

듣고 싶은 곳을 누르면 거기부터 들려줍니다. 질문이 나와 멈췄다면 `이어 듣기`로 듣던 데부터 잇습니다.

설명은 키트에 든 목소리 **태강**(남)이 읽습니다. **단아**(여)로 바꿀 수도 있습니다. 보고서를 만들 때 PC 안에서 녹음해 문서에 담으므로 글이 인터넷으로 나가지 않고, PC와 휴대폰 어디서 열어도 같은 목소리로 들립니다. 둘 다 AI로 만든 가상 목소리입니다. 직접 녹음한 파일이나 타입캐스트 음성을 담을 수도 있습니다.

### 3. 발표 장표: 움직이는 화면으로 발표합니다

쪽이 열리면 시간 막대가 지나가며 곡선과 숫자가 함께 움직입니다. 인쇄하면 마지막 모습으로 멈춥니다. 발표 메모, 경과 시간, 전체화면이 들어 있어 브라우저 하나로 발표합니다.

| 표지 | 움직이는 연표 차트 | 메모를 보며 발표 |
|---|---|---|
| <img src="docs/media/ex-deck-cover.jpg" width="290" alt="어두운 바탕에 앰버색 거대 연도 2026, 오른쪽에 제목과 지표 표, 아래에 시간 막대가 있는 표지"> | <img src="docs/media/ex-deck-chart.jpg" width="290" alt="월별 대여 곡선 위에 다섯 사건을 세로선으로 표시한 연표 차트"> | <img src="docs/media/feat-notes.jpg" width="290" alt="사건 연표 차트 장표 오른쪽에 발표 메모를 띄운 화면"> |

움직이는 모습은 [`pitch-deck.html`](docs/examples/pitch-deck/pitch-deck.html)을 내려받아 열면 보입니다.

### 4. 받은 자리에서 고치기

받은 사람은 아무것도 설치하지 않습니다. 브라우저로 열어 글자를 두 번 누르면 고칠 수 있고, 그림은 끌어서 옮깁니다. ⌘S나 Ctrl+S로 저장한 파일도 똑같이 고칠 수 있는 HTML 한 파일입니다.

https://github.com/user-attachments/assets/99cb5c4e-034e-4626-84c2-9de0546f1d5b

### 5. 어디서 열어도, 누가 만들어도 같은 모양

- **글꼴을 문서에 담습니다**: 보고서와 장표는 쓴 글자만 골라 글꼴을 싣습니다. 받는 PC에 그 글꼴이 없어도 줄이 밀리지 않습니다. 마크다운으로 만든 가벼운 글은 PC의 한글 글꼴로 보입니다.
- **휴대폰에서도 A4 그대로**: 쪽을 통째로 줄여 보여 주고, 조절바를 밀면 커집니다.
- **에이전트를 가리지 않습니다**: 뷰어와 편집기는 모델이 쓰지 않고 키트가 넣습니다. 모델이 빠뜨리면 끝날 때 훅이 채우고, 쪽을 넘친 글은 모델에게 돌려보냅니다. [어느 모델부터 되는지](#어느-모델부터-되나요)도 재 두었습니다.
- **가볍습니다**: 내려받기 8MB, 설치하면 20MB쯤입니다(에이전트 하나 기준). 이 가운데 6MB가 목소리입니다.
- **문서는 이 컴퓨터에 있습니다**: 만들고 고치고 확인하는 일은 인터넷 없이 됩니다. 인터넷을 쓰는 경우는 [따로 적어 두었습니다](docs/FAQ.md#내-파일은-어떻게-되나요).

https://github.com/user-attachments/assets/daa1e380-f43c-4410-af81-ac4e30acafdf

---

## 이럴 때 이렇게 시키세요

스킬 이름을 말하지 않아도 됩니다. 자료를 주고 평소처럼 말하세요.

| 이럴 때 | 이렇게 말하세요 |
|---|---|
| 안을 골라 결재를 받아야 할 때 | "이 자료로 2안을 건의하는 한 장짜리 결재 보고서 만들어줘." |
| 근거까지 갖춘 검토 보고가 필요할 때 | "표지와 목차가 있는 풀버전 검토 보고서로 만들어줘." |
| 여러 가지 대안을 살펴보고 검토해야 하는 회의 전에 | "조건들이 달라지면 결론이 어떻게 바뀌는지 밀어 볼 수 있게 해줘." |
| 내가 없는 자리에서 보고될 때 | "처음 보는 사람도 듣고 이해하게 자동 보고 설명을 자세히 넣어줘." |
| 발표할 때 | "이 내용으로 10장짜리 발표 자료를 HTML로 만들어줘. 차트는 쪽이 열릴 때 움직이게 해줘." |
| 회의가 끝났을 때 | "회의록을 HTML로 정리해줘." |
| 받아 둔 HTML을 고치고 싶을 때 | "이 HTML을 브라우저에서 고칠 수 있게 해줘." |
| 숫자나 날짜 하나만 바꿀 때 | 시키지 않아도 됩니다. 열어서 두 번 누르고 고치세요. |

자동 보고, 바꿔 보기, 한글 파일은 **결정을 받는 보고서**에서만 켜집니다. 회의록이나 장표는 군더더기 없이 나옵니다.

### 직접 열어 보세요

파일 화면에서 내려받아(Download raw file) 브라우저로 열면 됩니다. 기관과 사람, 숫자는 모두 지어낸 것입니다.

| 예시 | 볼 것 |
|---|---|
| [한 장짜리 결재 보고서](docs/examples/decision-report/one-page.html) | 각안 비교, 바꿔 보기, 자동 보고 |
| [여덟 쪽 검토 보고서](docs/examples/decision-report/full.html) | 표지, 목차, 붙임, 서면형 |
| [발표 장표](docs/examples/pitch-deck/pitch-deck.html) | 움직이는 차트, 발표 메모 |
| [보고대본과 예상 질의응답](docs/examples/briefing-qa/briefing-qa.html) | 원문과 대본을 나란히, 질문 카드로 바로 가기 |
| [신입 안내서](docs/examples/handbook/handbook.html) | 마크다운 한 파일로 만든 읽기용 문서 |

---

## 5분 시작

Node 22 이상이 있으면 됩니다. 터미널에 한 줄씩 넣으세요.

**macOS**

```bash
curl -L -o html-doc-kit.tar.gz https://github.com/Kminer2053/html-doc-kit/releases/latest/download/html-doc-kit-skill.tar.gz
tar -xf html-doc-kit.tar.gz
node html-doc-kit/scripts/doc-kit.mjs install
```

**Windows**

```powershell
curl.exe -L -o html-doc-kit.tar.gz https://github.com/Kminer2053/html-doc-kit/releases/latest/download/html-doc-kit-skill.tar.gz
tar -xf html-doc-kit.tar.gz
node html-doc-kit/scripts/doc-kit.mjs install
```

설치가 끝나면 받은 파일과 폴더는 지워도 됩니다. 이제 에이전트에게 이렇게 말해 보세요.

```text
정년 연장 대안 세 가지를 견줘 결재받을 한 장짜리 보고서를 만들어줘. 내용은 예시로 채워.
```

> [!IMPORTANT]
> **Codex는 훅을 처음 한 번 직접 승인해야 합니다.** 터미널에서 `codex`를 실행해 안내를 따르세요.

새 버전은 키트가 스스로 받아 설치합니다. 에이전트를 골라 설치하기, 업데이트 끄기, 지우기는 [설치 안내](docs/INSTALL.md)에 있습니다.

### 어느 모델부터 되나요

가장 비싼 모델이 아니어도 됩니다. 모델을 낮춰 가며 결재 보고서, 발표 장표, 회의록, 날짜 고치기를 시켜 보고, 맡길 만한 가장 낮은 모델을 적었습니다. 추론 수준은 중간이면 됩니다.

| 에이전트 | 이 모델부터 쓰세요 |
|---|---|
| Claude Code | Sonnet 5.6 |
| Codex | GPT-6.1 Terra |
| Antigravity | Gemini Helium. 직접 그린 그림은 글자가 겹치지 않는지 한 번 보세요 |
| Cursor | Sonnet 5.6. Cursor의 Grok을 쓰면 4.5부터 |

더 낮은 모델(Haiku 5.5, GPT-6 Luna, Composer 2.5)도 문서는 대개 만들어 냅니다. 다만 고친 글을 지우거나 숫자를 틀리게 쓴 적이 있으니 결과를 꼭 확인하세요. Windows에서 조합마다 한두 번씩 돌린 작은 시험입니다. 자세한 횟수와 안 된 까닭은 [시험 기록](test/probe/RESULTS.md#2026-12-29-결과에이전트별-최소-모델-windows-10)에 있습니다.

---

## 감사합니다

**바탕이 된 것**

- **[문서지능](https://github.com/Kminer2053/Artifact-Intelligence-public)**: 결재 보고서의 구성 순서, 여백, 글자 크기, 제목과 표의 모양은 제가 먼저 만든 문서지능의 규격에서 가져왔습니다.

앞서 길을 내고 공개해 주신 분들 덕분에 만들 수 있었습니다.

**생각을 배웠습니다**

- **[ppt-html-100-decks](https://github.com/Krocean/ppt-html-100-decks)** (Krocean님): 결론이 뒤집히는 경계를 찾아 보여 주고 결정을 파일에 남기는 생각을 임원 의사결정 덱에서 배웠습니다. 움직이는 화면을 넣기 전에 "멈춘 그림이면 무엇을 잃는가"부터 묻는 습관도 여기서 배웠습니다.
- **[한글 고수](https://github.com/yoorrard/hangeul-gosu)** (yoorrard님): 한글 파일의 표 모양을 다듬을 때 참고했습니다.
- **[이음오피스](https://github.com/pblsketch/ieumoffice)** (pblsketch님): 그림에 쓰는 숫자는 원문에 그대로 있어야 한다는 규칙을 배웠습니다.
- **[audiobook-maker](https://github.com/pblsketch/audiobook-maker)** (pblsketch님): 문장마다 시작 시각을 남겨, 누른 문장부터 읽는 방식을 배웠습니다.
- **[design-diversity](https://github.com/epoko77-ai/design-diversity)** (epoko77-ai님): 예시 발표 장표의 디자인을 이 팩의 명세대로 만들었습니다.
- **[github-markdown-css](https://github.com/sindresorhus/github-markdown-css)**, **[Tailwind Typography](https://github.com/tailwindlabs/tailwindcss-typography)**, W3C **[한국어 조판 요구사항](https://www.w3.org/International/klreq/)**: 읽기 좋은 글의 간격과 표를 배웠습니다.

**코드와 글꼴이 들어 있습니다**

- **[kordoc](https://github.com/chrisryugj/kordoc)** (chrisryugj님): 보고서를 한글 파일로 저장합니다. kordoc이 물려받은 저장소들에도 감사드립니다([전체 고지](skill/html-doc-kit/assets/HWPX-LICENSE.txt)).
- **[Noto Sans CJK](https://github.com/notofonts/noto-cjk)**: 문서에 담는 한글 글꼴의 바탕입니다.
- **[HarfBuzz](https://github.com/harfbuzz/harfbuzz)**, **[harfbuzzjs](https://github.com/harfbuzz/harfbuzzjs)**: 쓴 글자만 골라 담아 파일을 가볍게 합니다.
- **[JSZip](https://github.com/Stuk/jszip)**, **[parse5](https://github.com/inikulin/parse5)**, **[marked](https://github.com/markedjs/marked)**, **[marked-alert·marked-footnote](https://github.com/bent10/marked-extensions)**: 파일을 묶고 문서를 읽습니다.

---

## 더 알아보기

| 문서 | 내용 |
|---|---|
| [설치 안내](docs/INSTALL.md) | 에이전트별 설치, 업데이트, 지우기, 명령어 |
| [기능 자세히](docs/FEATURES.md) | 뷰어·편집기 단축키, 결재 보고서의 세부, 예시 문서 설명 |
| [자주 묻는 질문](docs/FAQ.md) | 내 파일은 어떻게 되나, 파일 크기, 안 되는 것 |
| [훅이 건드리는 파일](docs/HOOKS.md) | 어떤 파일을 고치고 어떤 파일은 두는지 |
| [본문 표기법](skill/html-doc-kit/references/input.md) · [결재 보고서 원고 규격](skill/html-doc-kit/references/decision-report.md) | 원고를 직접 쓸 때 |
| [시험 기록](test/probe/RESULTS.md) | macOS·Windows와 네 에이전트에서 실제로 돌린 결과 |
| [개발과 릴리스](docs/DEVELOPMENT.md) | 저장소 구성, 빌드, 시험 |

버전마다 바뀐 것은 [릴리스 노트](https://github.com/Kminer2053/html-doc-kit/releases)에 있습니다. 써 보고 느낀 점은 [이슈](https://github.com/Kminer2053/html-doc-kit/issues)로 남겨 주세요.

[MIT License](LICENSE)로 배포합니다. 내장 글꼴은 [SIL Open Font License 1.1](skill/html-doc-kit/assets/OFL.txt)을 따르고, 글자 자르기와 한글 파일 저장에 든 코드의 고지는 [HARFBUZZ-LICENSE.txt](skill/html-doc-kit/assets/HARFBUZZ-LICENSE.txt)와 [HWPX-LICENSE.txt](skill/html-doc-kit/assets/HWPX-LICENSE.txt)에 있습니다. 보고서를 읽는 목소리 엔진은 [Apache License 2.0](skill/html-doc-kit/assets/voice/LICENSE)을 따릅니다. [tiny-voca](https://github.com/n4ze3m/tiny-voca)와 [풀잎TTS](https://github.com/heavyrain39/PulipTTS)를 바탕으로 했고, 고지는 [NOTICE](skill/html-doc-kit/assets/voice/NOTICE)에 있습니다.
