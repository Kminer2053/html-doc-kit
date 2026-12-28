<div align="center">

# html-doc-kit

**HTML 문서에 뷰어와 편집기를 항상 넣어 주는 스킬**
_코딩 에이전트에게 **"이 내용 HTML로 만들어줘"** 한마디면 브라우저에서 바로 고치고 저장할 수 있는 파일이 나옵니다._

![Node 22+](https://img.shields.io/badge/Node-22%2B-339933?logo=nodedotjs&logoColor=white)
![에이전트](https://img.shields.io/badge/에이전트-Claude%20Code·Codex·Cursor·Antigravity-5E35B1)
![출력](https://img.shields.io/badge/출력-HTML%20한%20파일-267A68)
![키트](https://img.shields.io/badge/키트-1.9.0-2563EB)
![확인](https://img.shields.io/badge/확인-macOS·Windows-6B7280)
[![License: MIT](https://img.shields.io/badge/License-MIT-EAB308)](LICENSE)

[바로 시작](#5분-시작) · [사용 예시](#이렇게-씁니다-초간단-3단계) · [결과물과 예시 문서](#결과물은-이렇게-생겼습니다) · [문서](#문서)

https://github.com/user-attachments/assets/342878f0-edcf-45d4-9242-442887a94478

<sub><b>소개 영상(40초, 내레이션·자막)</b> · 소리가 꺼진 채 시작하니 스피커 단추를 눌러 켜세요<br>배지를 누르면 숫자가 움직임 → 값을 밀면 결론이 뒤집힘 → 보고서가 스스로 보고 → 결재용 서면형·한글 파일 → 시킬 말은 한마디</sub>

</div>

---

> macOS·Windows에서 Claude Code·Codex·Cursor·Antigravity에 실제로 요청을 보내 확인했습니다. 기록은 [실측 표](test/probe/RESULTS.md)에 있습니다.

## 이런 분께 좋습니다

에이전트가 만든 HTML 보고서를 받고 **"이거 조금만 고치려면 또 시켜야 하나?"** 에서 막히는 분들을 위해 만들었습니다.

- **에이전트에게 보고서·장표를 HTML로 시키는 분** — 받은 파일을 다시 에이전트에게 맡기지 않고 브라우저에서 바로 고치고 싶을 때
- **결재받을 보고서를 올리는 분** — 익숙한 보고서 양식은 지키면서 안을 견주거나 조건을 바꿔 보며 설명하고 싶을 때
- **낮은 등급 모델을 쓰는 분** — 뷰어와 편집기가 빠진 파일이 나오면 안 될 때
- **여러 에이전트를 섞어 쓰는 분** — Claude Code, Codex, Cursor, Antigravity 어디서 만들어도 같은 모양의 파일이 필요할 때

---

## 이렇게 씁니다 (초간단 3단계)

**1. 한 번 설치합니다.**
　예: `node skill/html-doc-kit/scripts/doc-kit.mjs install` ([5분 시작](#5분-시작))

**2. 에이전트에게 평소처럼 말합니다.**

```text
분기 실적 보고서를 HTML로 작성해줘.
10장짜리 발표 자료를 HTML로 만들어줘.
회의록을 html로 뽑아줘.
2안으로 할지 결재받을 한 장짜리 보고서를 만들어줘.
```

**3. 나온 파일을 브라우저로 엽니다.**
　글자를 두 번 누르면 고칠 수 있고, 그림은 끌어서 옮기며, ⌘S 또는 Ctrl+S로 저장합니다. 막대의 인쇄·PDF 단추로 종이나 PDF로 냅니다.

**스킬 이름을 말하지 않아도 됩니다. HTML 문서를 시키기만 하면 됩니다.**

---

## 결과물은 이렇게 생겼습니다

결과는 HTML 한 파일이고, 저장한 파일도 같은 기능을 가진 HTML 한 파일입니다. 설치도 서버도 없이 브라우저로 열면 넘겨 보고, 고치고, 저장합니다. 아래는 이 저장소의 키트로 만든 [예시 문서](#예시-문서-가명-데이터)를 Chrome으로 연 실제 화면입니다.

<img src="docs/media/showcase.jpg" width="880" alt="예시 문서 세 개를 연 브라우저 창: 가운데 어두운 바탕에 앰버색 2026이 큰 발표 장표, 왼쪽 원문과 대본을 나란히 둔 보고대본, 오른쪽 흰 바탕의 마크다운 핸드북">

| 찾기 ⌘F | 발표 메모 N | 그 자리에서 고치기 |
|---|---|---|
| <img src="docs/media/feat-find.jpg" width="290" alt="핸드북에서 센터를 찾아 28곳을 노랗게 칠하고 지금 곳은 주황으로 보인 화면"> | <img src="docs/media/feat-notes.jpg" width="290" alt="사건 연표 차트 장표 오른쪽에 발표 메모를 띄운 화면"> | <img src="docs/media/feat-edit.jpg" width="290" alt="문단에 글을 더 치고 낱말을 골라 굵게·크기·색 서식 막대를 띄운 화면, 막대에 저장 안 됨"> |
| 모든 쪽에서 낱말을 찾아 칠하고, Enter로 쪽을 넘나들며 옮겨 갑니다 | 장표 옆에 메모를 띄워 보며 발표합니다. 메모도 고칠 수 있습니다 | 글자를 두 번 누르면 고치고, 고른 글자는 굵게·크기·색을 바꿉니다. ⌘S·Ctrl+S로 저장합니다 |

**영상으로 보기 (24초)**: 두 번 눌러 고치고 저장하기 → 모든 쪽에서 찾기 → 메모 띄우고 발표하기

https://github.com/user-attachments/assets/99cb5c4e-034e-4626-84c2-9de0546f1d5b

### 결정을 받는 보고서 (1.9.0)

"2안으로 할지 결재받을 한 장짜리 보고서 만들어줘"처럼 **결정을 받으려고 올리는 보고서**를 시키면 익숙한 공공기관 보고서 모양 그대로 나옵니다. 평소에는 보고서만 보이고, 배지를 누를 때만 옆에 설명이 열립니다.

<table>
<tr>
<td width="50%" valign="top">

**자동 보고 (30초)**

https://github.com/user-attachments/assets/c75586f1-448d-4bce-80f1-1b8fe056b04f

읽는 곳을 짚어 가며 스스로 보고합니다. 듣고 싶은 곳을 누르면 거기부터 들려줍니다.

</td>
<td width="50%" valign="top">

**각안 비교·바꿔 보기 (23초)**

https://github.com/user-attachments/assets/51403eff-ba12-485d-b48d-2b50fa9e707e

안마다 막대가 솟고, 희망률이나 한도를 밀어 보면 결론이 어디서 뒤집히는지 보입니다. 보고서 본문은 그대로입니다.

</td>
</tr>
</table>

- **자동 보고** — 처음부터 끝까지 이어 설명합니다. 누르거나 스크롤하면 멈추고, **이어 듣기**로 듣던 데부터 잇습니다.
- **화면과 서면** — `서면`을 누르면 개조식 문장이 인쇄용 문장으로 바뀝니다. 둘 다 PDF와 한글 파일(HWPX)로 저장합니다.
- **A4 그대로** — 화면, 인쇄, PDF, 한글 파일의 여백이 같습니다. 화면 글자 폭을 한글의 함초롬돋움에 맞춰 두어 줄과 쪽도 같은 자리에서 바뀌게 했습니다.
- **숫자 대조** — 화면 문장, 서면 문장, 표, 설명 대본의 숫자가 서로 다르면 만들어지지 않습니다.
- **결정 기록** — 무엇으로 정했는지, 조건과 날짜를 보고서에 남깁니다.
- **목소리** — 여는 PC나 휴대폰에 있는 목소리로 읽습니다. 글을 인터넷으로 보내 읽는 목소리는 쓰지 않으며, 한국어 목소리가 없으면 자막만 나옵니다. 직접 녹음한 파일이나 타입캐스트 음성을 문서에 담을 수도 있습니다. 타입캐스트를 쓰면 설명 대본이 인터넷으로 나가므로 `--agree`를 붙여야 합니다.

**여러 쪽 보고서**는 표지, 목차, 본문, 붙임 순으로 쪽이 나뉘고 목차에 쪽 번호가 들어갑니다. 화면형 목차에는 대제목만, 서면형 목차에는 번호를 붙인 소제목까지 나옵니다. 한글 파일의 목차에는 쪽 번호를 적지 않습니다. 한글에서 글을 고치면 번호가 틀어지기 때문입니다.

<img src="docs/media/ex-report-full.jpg" width="880" alt="여러 쪽 보고서의 첫 네 쪽: 표지, 목차, 검토배경, 대안검토">

**휴대폰**에서도 A4 한 쪽을 화면 폭에 맞춰 그대로 보여 줍니다. `크기` 조절바를 밀면 1%씩, 세 배까지 커집니다. 배지를 누르면 설명은 위에, 보고서는 아래에 나옵니다.

<img src="docs/media/ex-report-phone.jpg" width="440" alt="휴대폰 화면 둘: 왼쪽은 A4 보고서 전체와 크기 조절바, 오른쪽은 위에 설명 그림과 자막, 아래에 보고서">

**영상으로 보기 (19초)**: 화면형과 서면형 → 한글 파일과 줄·쪽 맞춰 보기 → 휴대폰에서 크기 밀기

https://github.com/user-attachments/assets/61480ddb-82b9-478a-83f5-88396947aa5f

직접 열어 보세요: [`one-page.html`](docs/examples/decision-report/one-page.html)(한 장짜리, 원고 [`one-page.md`](docs/examples/decision-report/one-page.md)) · [`full.html`](docs/examples/decision-report/full.html)(여덟 쪽, 원고 [`full.md`](docs/examples/decision-report/full.md)). 부서와 숫자는 지어낸 것입니다. 한글 파일을 만드는 부품까지 들어 있어 한 파일이 850KB쯤 됩니다.

원고 규격은 [`decision-report.md`](skill/html-doc-kit/references/decision-report.md)에 있습니다. 회의록이나 일반 보고서는 전과 똑같이 만들어집니다.

### 예시 문서 (가명 데이터)

모두 이 저장소의 키트로 만들어 `check`가 "완성"으로 판정한 파일입니다. 회사·기관·사람·숫자는 모두 지어낸 것입니다. 파일 화면에서 내려받기(Download raw file)로 받아 브라우저로 열면 바로 넘겨 보고 고치고 저장할 수 있습니다.

#### 1. 원문 보며 읽는 보고대본 + 예상 질의응답 (`slide`, 12쪽)

가상의 「누리시 디지털행정과」가 시의회 상임위원회에 2027년 업무를 보고하는 자료입니다. 왼쪽에 보고서 원문 쪽, 오른쪽에 그대로 읽을 대본과 시간 배분을 두었습니다. 대본의 밑줄 글이나 원문의 노란 띠를 누르면 예상 질문 카드로 가고, 카드의 **↩ 원문** 단추나 **돌아가기**로 읽던 쪽에 돌아옵니다. 문서 안 링크 78개가 모두 제 쪽으로 가는지 시험했습니다.

| 원문 + 대본 | 예상 질문 카드 |
|---|---|
| <img src="docs/media/ex-briefing-script.jpg" width="430" alt="왼쪽에 보고서 원문 쪽, 오른쪽에 읽을 대본. 원문과 대본에 질문 번호가 달린 노란 표시"> | <img src="docs/media/ex-briefing-qa.jpg" width="430" alt="두 개의 질문 카드: 질문, 답변, 근거 표, 답할 때 주의할 점"> |

파일: [`docs/examples/briefing-qa/briefing-qa.html`](docs/examples/briefing-qa/briefing-qa.html) (약 670KB, 원문 쪽 그림 5장 포함)

#### 2. 발표 장표 (`slide`, 16쪽)

가상의 리서치사가 가상 도시의 공공자전거 10년 기록을 정리한 관측 리포트입니다. [design-pick](https://github.com/epoko77-ai/design-diversity) 스킬의 디자인 팩 가운데 `deck-observatory-timeline`(인디고 블랙 바탕, 앰버 한 색, 1px 계측선)을 골라 그 명세대로 본문을 쓰고 키트로 입혔습니다. 스크립트 없이 CSS만으로 쪽에 들어가면 시간 막대가 첫 해부터 마지막 해까지 지나가며 곡선과 숫자가 함께 움직이고, 인쇄할 때는 마지막 상태로 멈춥니다. 선 차트, 작은 차트 묶음, 점 타일 지도, 누적 막대, 사건 연표, 전망 띠까지 16쪽 모두 발표 메모(N)가 있고, 목차에서 각 구간으로 건너갑니다.

| 표지 | 사건 연표 차트 |
|---|---|
| <img src="docs/media/ex-deck-cover.jpg" width="430" alt="어두운 바탕에 앰버색 거대 연도 2026, 오른쪽에 제목과 지표 표, 아래에 시간 막대가 있는 표지"> | <img src="docs/media/ex-deck-chart.jpg" width="430" alt="월별 대여 곡선 위에 다섯 사건을 세로선으로 표시한 연표 차트"> |

파일: [`docs/examples/pitch-deck/pitch-deck.html`](docs/examples/pitch-deck/pitch-deck.html) (약 380KB, 쓴 글자만 글꼴로 담음. 1.7.x에서는 2.2MB) · 본문: [`deck.body.html`](docs/examples/pitch-deck/deck.body.html)

#### 3. 마크다운을 대신하는 구조화 문서 (`auto`, 9쪽)

가상의 「한결물류」 신규 입사자 온보딩 핸드북입니다. `.md` 파일 하나로 쓰고 `build`만 했습니다. 첫 쪽의 요약 상자와 목차 표에서 장·절로 바로 가고, 표 10개(숫자 열 오른쪽 정렬), 알림 상자 다섯 종류, 단계 목록, 코드 블록, 각주, 자주 묻는 질문과 변경 이력을 담았습니다. 글꼴을 싣지 않아 약 135KB입니다.

| 첫 쪽: 요약과 목차 | 본문: 표와 알림 상자 |
|---|---|
| <img src="docs/media/ex-handbook-top.jpg" width="430" alt="핸드북 첫 쪽: 제목, 문서 정보, 바쁘면 이것만 보세요 상자, 목차 표"> | <img src="docs/media/ex-handbook-body.jpg" width="430" alt="핸드북 본문: 시스템별 발급 기간 표와 중요 알림 상자, 왼쪽 아래 돌아가기 단추"> |

파일: [`docs/examples/handbook/handbook.html`](docs/examples/handbook/handbook.html) · 원본: [`handbook.md`](docs/examples/handbook/handbook.md)

### 기능 전체

마크다운 보고서는 PC의 한글 글꼴로 보여 약 110KB부터이고, 장표·A4는 어느 PC에서나 같은 줄바꿈이 되도록 문서에 쓴 글자만 글꼴로 담아 보통 200~400KB입니다.

| 구분 | 기능 |
|---|---|
| **뷰어** | 쪽 이동(단추, ← →, Space, PageUp/Down, Home, End) · 쪽 목록 · 찾기(⌘F/Ctrl+F, 모든 쪽에서 찾아 칠하고 Enter로 다음 곳으로) · 돌아가기(문서 안 링크로 옮긴 뒤 단추·Backspace·브라우저 뒤로가기로 원래 쪽·자리에) · 연속 읽기(R) · 발표 메모(N) · 전체화면(F) · 경과 시간 · 창에 맞춘 배율 · 인쇄·PDF 저장 단추(편집 표시 없이 쪽별로, ⌘P도 같음) |
| **편집기** | 글자를 두 번 누르면 그 자리에서 고치기(휴대폰은 `편집` 단추) · 모든 글자와 표 칸 고치기 · 편집 켜고 끄기(E) · 서식 막대(굵게, 크기, 색, 지우기) · 발표 메모 고치기 · 그림 바꾸기와 끌어서 옮기기 · 넘침 경고 |
| **저장** | Chrome·Edge는 처음 고른 파일에 이어서 덮어쓰고, 파일이 밖에서 바뀌었으면 먼저 묻습니다. 그 밖의 브라우저는 내려받기로 저장합니다. 저장하지 않고 닫으면 고친 본문과 메모를 임시 저장에서 되살립니다. 새로 친 글자가 담긴 글꼴에 없으면 저장 전에 묻고, 고르면 그 글자가 든 글꼴 조각만 받아 담습니다 |
| **쪽 형태** | `slide`, `a4`, `a4-landscape`, `auto` |
| **의사결정 보고서** | 결정을 받는 공공기관 보고서일 때만 켜집니다. 화면형·서면형 전환, 배지(각안 비교, 바꿔 보기, 설명, 근거, 붙임), 자동 보고, 결정 기록, PDF·한글 파일 저장 |

버전마다 바뀐 것은 [릴리스 노트](https://github.com/Kminer2053/html-doc-kit/releases)에 있습니다.

---

## 왜 만들었나

- **한 장표의 편집기를 모든 문서로** — 발표 장표 하나에 붙어 있던 뷰어와 편집기를, 에이전트에게 시키는 모든 HTML 문서에 기본으로 넣기 위해 만들었습니다.
- **모델은 본문만, 뷰어·편집기는 키트가** — 모델이 뷰어·편집기 코드를 쓰지 않으니 낮은 등급 모델에서도 빠지지 않습니다.

| 보통의 방식 | html-doc-kit |
|---|---|
| 모델이 뷰어·편집기까지 매번 새로 씀 | 모델은 본문만 쓰고 `build`가 입힘 |
| 빠지거나 망가져도 모름 | `check`가 완성·미완성을 종료 코드로 판정 |
| 고치려면 다시 에이전트에게 부탁 | 브라우저에서 바로 고치고 저장 |

**영상으로 보기 (25초)**: 뷰어 없이 나온 파일에 훅이 넣기 → 쪽을 넘친 글은 모델에게 돌려보내기 → 네 에이전트에 설치하기

https://github.com/user-attachments/assets/daa1e380-f43c-4410-af81-ac4e30acafdf

---

<div align="center"><sub>여기부터는 동작 원리와 설치, 세부 규칙입니다. 쓰기만 할 분은 <a href="#5분-시작">5분 시작</a>의 설치 명령만 보시면 됩니다.</sub></div>

---

## 동작 원리

**본문 작성 → `build`(뷰어·편집기 입히기) → `check`(완성 판정) → 끝날 때 훅이 한 번 더 확인.**

- 모델은 본문만 마크다운이나 HTML 조각으로 씁니다. 표기법은 [`references/input.md`](skill/html-doc-kit/references/input.md)에 있습니다.
- 뷰어·편집기는 고정 명령이 넣습니다. 모델이 관여하지 않습니다.
- 이미 만든 파일은 `extract`로 본문만 꺼내 고치고 `apply`로 되돌립니다. 사용자가 브라우저에서 고친 내용과 메모는 그대로 남습니다.
- 모델이 지침을 어기고 HTML을 직접 써도 작업이 끝날 때 훅이 복구하도록 설계했습니다. 훅이 어떤 파일을 고치는지는 [훅이 건드리는 파일](#훅이-건드리는-파일)에 있습니다.

---

## 5분 시작

**사전 요건:** Node 22 이상. 보안 수정이 들어간 버전(22.24.0, 24.24.0, 26.15.0 이상)을 권합니다. 그보다 낮아도 동작하고, `install`과 `doctor`가 알려 줍니다. 실행에 필요한 것은 `skill/html-doc-kit/` 안에 모두 들어 있습니다.

```bash
# 1. 저장소 받기
git clone https://github.com/Kminer2053/html-doc-kit.git
cd html-doc-kit

# 2. 에이전트에 설치
node skill/html-doc-kit/scripts/doc-kit.mjs install

# 3. 점검 (문제가 있으면 종료 코드 1)
node skill/html-doc-kit/scripts/doc-kit.mjs doctor
```

설치 후 에이전트에게 이렇게 말해 보세요.

```text
이번 분기 실적 보고서를 HTML로 만들어줘. 내용은 예시로 채워.
```

`install`은 Claude Code, Codex, Cursor와 이 PC에 있는 Antigravity에 스킬, 전역 지침, 훅을 넣습니다. 기존 설정은 보존합니다. 설치한 뒤로는 키트가 문서 명령(`build`·`ensure`·`check` 등)을 실행할 때 한 시간에 한 번 GitHub의 최신 릴리스를 확인해, 새 버전이 있으면 스스로 받아 다시 설치하고 하던 명령을 이어 갑니다. 훅은 확인하지 않습니다. 끄려면 환경 변수 `DOC_KIT_NO_UPDATE=1`, 손으로 하려면 `doc-kit update`입니다. 처음 고칠 때 `*.doc-kit-bak`을, 그 뒤로 내용이 바뀔 때마다 시각을 붙인 백업을 남깁니다. 다시 설치하거나 제거할 때는 키트가 넣은 훅 항목만 빼므로 같은 그룹의 사용자 훅은 남습니다.

### Claude Code

```bash
node skill/html-doc-kit/scripts/doc-kit.mjs install --agents claude
```

설치 뒤 바로 씁니다. 스킬은 `~/.claude/skills/html-doc-kit`, 지침은 `~/.claude/CLAUDE.md`, 훅은 `~/.claude/settings.json`에 들어갑니다.

### Codex

```bash
node skill/html-doc-kit/scripts/doc-kit.mjs install --agents codex
```

스킬은 `~/.agents/skills/html-doc-kit`, 지침은 `~/.codex/AGENTS.md`, 훅은 `~/.codex/hooks.json`에 들어갑니다.

> [!CAUTION]
> **Codex는 훅을 처음 한 번 직접 승인해야 합니다.** 터미널에서 `codex`를 실행해 안내를 따르세요. 승인 전에는 Codex에서 자동 복구가 돌지 않으며, `doctor`는 prompt·post·stop 세 훅의 승인을 보고 하나라도 없으면 문제로 알립니다. Codex를 쓰지 않으면 `uninstall --agents codex`로 빼세요.

### Cursor

```bash
node skill/html-doc-kit/scripts/doc-kit.mjs install --agents cursor
```

스킬은 `~/.agents/skills/html-doc-kit`, 지침은 `~/.cursor/rules/html-doc-kit.mdc`(같은 이름의 파일을 직접 만들어 두었으면 건드리지 않고 `html-doc-kit-rules.mdc`), 훅은 `~/.cursor/hooks.json`에 들어갑니다. CLI에서 다른 점은 [주의할 점](#주의할-점)에 있습니다.

### Antigravity

```bash
node skill/html-doc-kit/scripts/doc-kit.mjs install --agents antigravity
```

앱, CLI(`agy`), IDE가 함께 읽는 `~/.gemini/config`에 넣습니다. 스킬은 `skills/html-doc-kit`, 지침은 `AGENTS.md`, 훅은 `hooks.json`의 `html-doc-kit` 묶음입니다. 다른 이름의 훅 묶음은 건드리지 않습니다. `--agents` 없이 설치하면 이 PC에 Antigravity를 쓴 흔적(`~/.gemini` 아래의 설정 폴더)이 있을 때만 넣습니다. 키트를 먼저 깔고 Antigravity를 나중에 깔았거나 1.8.x에서 자동으로 올라왔으면 위 명령을 한 번 실행하세요.

### 일부 에이전트만

`--agents codex`처럼 일부만 넣고 뺄 수 있습니다(`uninstall --agents cursor`). 함께 쓰는 스킬 폴더와 실행 파일은 쓰는 에이전트가 없어질 때 지웁니다.

---

## 직접 실행하기 (CLI)

`doc-kit`은 `node skill/html-doc-kit/scripts/doc-kit.mjs`입니다(설치 뒤에는 `~/.doc-kit/bin/doc-kit.mjs`).

```text
build <본문.md|본문.html> -o <결과.html> [--type slide|a4|a4-landscape|auto] [--title 제목] [--font system|full] [--edit on|off]
      --edit on                      편집을 켠 채로 열리게 합니다(기본은 끔). 완성 파일은 ensure 파일.html --edit on
ensure <파일.html> [-o 결과.html]    어떤 HTML이든 완성 파일로 만듭니다(이미 완성이면 그대로). 마크다운은 같은 이름의 .html로 냅니다
check <파일.html>                    완성 여부 판정. 0 완성, 1 미완성, 2 입력 문제
extract <파일.html> [-o 본문.html]   완성 파일에서 본문만 꺼냅니다(기본 위치 .doc-kit/)
apply <본문.html> <파일.html> [--shrink]  고친 본문을 완성 파일로 되돌립니다. 쪽을 일부러 줄였으면 --shrink
upgrade <파일.html>                  키트를 최신으로 바꿉니다
voice <보고서.html>                  의사결정 보고서에 담긴 목소리를 보여 줍니다
      --voice 이름 [--agree]         타입캐스트로 합성해 담습니다(환경변수 TYPECAST_API_KEY)
      --script 폴더 | --from 폴더    읽을 글을 내주고, 녹음한 파일을 담습니다
install | uninstall | doctor         에이전트 설치·제거·점검(--home 경로, --agents claude,codex,cursor,antigravity)
update                               새 버전이 있으면 받아 다시 설치합니다
공통: --no-browser 브라우저 시험 생략
```

```bash
# 1. 본문으로 장표 만들기
node skill/html-doc-kit/scripts/doc-kit.mjs build 본문.md -o 결과.html --type slide

# 2. 완성 판정
node skill/html-doc-kit/scripts/doc-kit.mjs check 결과.html   # -> 종료 코드 0이면 완성
```

본문 표기법은 [`input.md`](skill/html-doc-kit/references/input.md)에, 의사결정 보고서의 원고 규격은 [`decision-report.md`](skill/html-doc-kit/references/decision-report.md)에 있습니다.

---

## 훅이 건드리는 파일

모델이 지침을 어기고 HTML을 직접 썼을 때 작업이 끝나며 훅이 하는 일입니다. **문서가 분명할 때만** 넣고, 애매하면 묻습니다.

- **고치는 근거는 둘뿐** — 에이전트가 그 경로에 썼다는 직접 증거(도구의 파일 경로, 셸 명령의 쓰기 대상)가 있거나, 쓰기가 있었던 턴에 작업 폴더에서 바뀐 파일일 때만 고칩니다. 그 밖은 `확인 필요`로 알리기만 합니다.
- **문서 요청으로 만든 평범한 HTML** — 제자리에서 입히고, 원본은 `.doc-kit/backup/`에 둡니다. 문서인지는 요청 글(보고서·장표·회의록 같은 낱말)로 가늠합니다.
- **애매하거나 프로그램인 HTML** — 그냥 "HTML로 만들어줘", 게임·계산기·웹앱 요청, 자체 스크립트가 있는 파일은 건드리지 않고(사본도 만들지 않고) 에이전트가 "뷰어·편집기를 넣을까요?"라고 묻게 합니다. 원하면 그때 넣고, 한 세션에서 같은 파일을 두 번 묻지 않습니다.
- **장표·A4의 쪽 넘침** — 쪽 크기가 정해진 문서에서 내용이 넘쳐 아래가 잘리면, 끝날 때 모델에게 돌려보내 내용을 지우지 않고 새 쪽으로 나누게 합니다. 한 파일은 한 세션에 한 번만 돌려보냅니다.
- **건드리지 않는 곳** — 웹앱·웹사이트 프로젝트의 앱 폴더, 템플릿 파일, git이 무시하는 파일, 바탕화면·다운로드·문서 폴더(직접 쓴 증거가 없을 때), `.doc-kit.json`의 `exclude`, `<meta name="doc-kit" content="off">`가 든 파일. 모두 이유를 알립니다.

상세: [`docs/HOOKS.md`](docs/HOOKS.md)

---

## 주의할 점

> **보장하지 못하는 경우:** 훅을 설치하지 않은 환경에서 모델이 스킬을 쓰지 않을 때, Codex 훅을 승인하기 전, 세션을 닫아 끝날 때 훅이 다시 오지 않는 턴, 스크립트가 옮겨 수정 시각이 옛날로 남은 파일, 셸 변수 등으로 위치를 알 수 없는 쓰기(알리기만 합니다), 문서지능 출력, Claude Code Artifact.

- **작업 폴더 밖·점 폴더** — 스크립트가 안에서 정한 경로에 쓴 HTML은 찾지 못할 수 있습니다.
- **코드 프로젝트의 앱 폴더** — `build/`, `dist/`, `public/`에 생긴 HTML은 문서여도 알리기만 합니다. 문서이면 `ensure`를 직접 실행하세요.
- **Cursor CLI `-p`(print) 실행** — 끝날 때 결과를 화면에 보여 주지 못하고 `~/.doc-kit/hook.log`에만 남깁니다. 쪽 넘침도 모델에게 돌려보내지 못해 남을 수 있습니다(대화형 Cursor는 돌려보냅니다). 명령을 실행하지 못해 의사결정 보고서의 원고(.md)만 남기면, 끝날 때 훅이 같은 이름의 .html로 만듭니다. 받은 원고를 두고 HTML을 손으로 줄여 쓰거나 원고를 부르기만 했을 때도, 원고가 같은 폴더에 있으면 원고로 보고서를 따로 만듭니다. 예전에 설치했으면 `install`을 다시 실행하세요.
- **Antigravity CLI `-p` 실행** — 작업 폴더 밖 파일을 읽을 때 승인을 물을 수 없어, 권한 설정에 따라 전역 스킬을 읽다가 답 없이 끝날 수 있습니다. 설정의 `permissions.allow`에 `read_file(~/.gemini/config/skills/html-doc-kit의 전체 경로)`를 넣거나 대화형으로 쓰세요. Windows에서는 명령 규칙이 명령 줄 전체와 맞아야 해서 `command(node)`로는 허용되지 않습니다. `command(regex:node "?[^;&|]*doc-kit[^;&|]*)`처럼 적습니다. 이 규칙은 키트 명령 하나만 있는 줄에 맞습니다. 에이전트가 앞뒤에 다른 명령을 이어 쓰거나 폴더를 살피는 `Get-ChildItem` 같은 명령을 먼저 실행하면 거기서 막히므로, 그때는 대화형으로 쓰세요([Antigravity 문서](https://antigravity.google/docs/cli/permissions)).
- **Cursor CLI 전역 지침** — 작업 폴더가 홈 밖(`/tmp`, 외장 디스크 등)이면 전역 지침이 빠집니다. 스킬과 훅은 그대로 돕니다.
- **Codex 샌드박스** — 샌드박스 안에서는 브라우저가 뜨지 않아 넘친 쪽을 찾지 못합니다. 이때 `build`와 `check`는 "완성" 뒤에 "확인하지 못한 것"을 적습니다. 샌드박스 밖에서 `check`를 다시 실행하거나 파일을 열어 쪽마다 아래를 보세요.
- **글꼴 다듬기를 끈 Windows** — 크롬과 엣지가 글자 폭을 정수로 반올림합니다. 보고서는 그만큼을 글자 사이로 되돌려 줄을 맞추지만, 숫자와 기호가 몰린 줄은 화면과 PDF에서 드물게 한 어절 앞이나 뒤에서 바뀔 수 있습니다. 쪽 수와 한글 파일은 그대로입니다.
- **모델이 파일을 쓰지 않을 때** — 되묻기만 하거나 대화창에 HTML을 출력하면 고칠 파일이 없어 키트가 들어가지 않습니다.
- **다른 포맷 변환** — PDF·HWPX·DOCX·PPTX를 고칠 수 있는 HTML로 바꾸는 기능은 지원하지 않습니다.

자세한 한계는 [`docs/HOOKS.md`](docs/HOOKS.md#남는-한계)에 있습니다.

---

## 내 파일은 어떻게 되나요?

- **모두 이 컴퓨터에서 돕니다** — 문서를 만들고 고치고 확인하는 일은 인터넷 없이 됩니다. 완성 판정의 브라우저 시험도 이 컴퓨터의 Chrome이나 Edge를 띄워 돌립니다. 인터넷을 쓰는 때는 셋입니다. ① 키트의 새 버전 확인: GitHub에 최신 버전 번호만 묻습니다(`DOC_KIT_NO_UPDATE=1`로 끕니다). ② 편집기에서 새로 친 글자를 저장할 때 **인터넷에서 받아 저장**을 고른 경우: Google Fonts에서 그 글자가 든 글꼴 조각을 받아 담습니다. ③ 보고서 설명을 타입캐스트로 읽히려고 `--agree`를 붙인 경우: 설명 대본이 나갑니다. ①과 ②에서는 문서 내용을 보내지 않습니다.
- **스크립트가 꺼진 미리보기에서는 읽기만 됩니다** — 카카오톡·메일·파일 앱의 미리보기는 HTML의 스크립트를 끄기도 합니다. 그때도 글과 그림은 화면 폭에 맞게 보이고, 맨 위에 브라우저로 열라는 안내가 나옵니다. 배지·편집·저장은 크롬·엣지·사파리에서 열어야 됩니다.
- **휴대폰에서도 봅니다** — 쪽을 통째로 줄여 보여 주므로 줄바꿈이 PC와 같습니다. 눕히면 장표가 화면에 꽉 차고, 옆으로 밀면 쪽이 넘어가고, 화면을 누르면 단추가 나옵니다. 아이폰에서 다른 앱이나 사이트 안에 띄운 문서는 인쇄를 누르면 새 탭에서 열도록 안내합니다. 그 안에서 바로 인쇄하면 바깥 화면까지 찍히기 때문입니다.
- **원본은 남깁니다** — 훅이 제자리에서 고친 파일의 원본은 `.doc-kit/backup/`에, 설치가 고친 에이전트 설정의 원본은 `*.doc-kit-bak`에 있습니다. `uninstall`은 키트가 만든 파일을 모두 지우고, 지금 설정과 내용이 다른 백업만 남깁니다.
- **끄는 방법** — 파일 하나는 `<meta name="doc-kit" content="off">`, 폴더는 `.doc-kit.json`의 `exclude`, 전부는 `uninstall`입니다.

> [!CAUTION]
> 훅이 자동으로 고친 파일은 끝날 때 경로를 알립니다. 중요한 문서는 열어 확인하세요.

---

## FAQ

**열었는데 글자가 고쳐지지 않습니다.** 읽다가 잘못 건드리지 않게 편집을 끈 채로 열립니다. 글자를 두 번 누르거나 `편집`을 누르세요. 켠 채로 열리는 문서가 필요하면 만들 때 "편집 켠 채로 열리게 해 줘"라고 하세요(명령으로는 `--edit on`, 마크다운 앞머리로는 `edit: on`).

**웹앱이나 웹사이트의 HTML도 바꾸나요?** 아닙니다. 웹 프레임워크·빌드 설정이 있는 프로젝트와 앱 폴더는 건드리지 않고 이유만 알립니다.

**HTML이면 무조건 들어가나요?** 아닙니다. 게임·계산기 같은 단독 실행 프로그램이나 웹앱에는 넣지 않고, 애매하면 먼저 묻습니다.

**파일 크기는 얼마나 되나요?** 마크다운으로 쓴 보고서(`auto`)는 약 110KB부터입니다. 글꼴을 싣지 않고 PC의 한글 글꼴(맥은 Apple SD 산돌고딕 Neo, Windows는 맑은 고딕)로 보입니다. 장표·A4와 HTML로 만든 문서는 받는 PC와 상관없이 같은 모양·줄바꿈이 되도록 글꼴을 싣되, 문서에 쓴 글자만 담아 보통 200~400KB입니다(1.7.x까지는 글꼴 전체를 실어 약 2MB). 의사결정 보고서는 한글 파일을 만드는 부품까지 담아 850KB쯤 됩니다. 마크다운 앞머리에 `font: full`(글꼴 싣기)이나 `font: system`(가볍게)을 적어 바꿀 수 있습니다.

**쓴 글자만 담으면, 나중에 새로 친 글자는 어떻게 되나요?** 설치할 때 같은 글꼴(DocKit Sans KR)을 PC의 사용자 글꼴 폴더에 넣어 두므로, 브라우저에서 새로 친 글자도 이 PC에서는 같은 모양으로 보입니다. 저장할 때 담긴 글꼴에 없는 글자가 있으면 편집기가 묻습니다. **인터넷에서 받아 저장**을 고르면 그 글자가 든 조각만 받아 담고, **그대로 저장**하면 다른 PC에서 그 글자만 다른 글꼴로 보일 수 있습니다. 에이전트가 고친 파일은 훅의 `ensure`가 빠진 글자를 알아서 채웁니다. 글꼴은 관리자 권한 없이 들어가고 `uninstall`로 빠집니다.

**새 버전은 어떻게 받나요?** 설치한 키트가 쓸 때마다(한 시간에 한 번) 확인해 스스로 업데이트합니다. 끄려면 `DOC_KIT_NO_UPDATE=1`입니다. 1.2.0보다 예전에 설치했으면 자동 업데이트가 없으니 저장소를 새로 받아 `install`을 한 번 다시 실행하세요.

**Windows에서도 되나요?** 됩니다. Windows 10에서 설치·훅과 네 에이전트, Chrome·Edge의 고치기·저장을 확인했습니다. 글꼴은 관리자 권한 없이 사용자 글꼴 폴더에 들어갑니다. Chrome은 `AppData` 아래(임시 폴더 포함)에는 저장을 막으니 고칠 문서는 문서 폴더 같은 곳에 두세요. Codex 앱만 깔았을 때의 훅 승인 방법은 [Windows 시험 안내](docs/WINDOWS_TEST.md)에 있습니다.

**PDF·한글 파일도 바꿔 주나요?** 받은 PDF나 한글 파일을 HTML로 바꾸는 기능은 없습니다. 반대로 내보내는 것은 됩니다. 모든 문서는 PDF로, 의사결정 보고서는 한글 파일(HWPX)로도 저장합니다.

---

## 리포 구성

```text
html-doc-kit/
├── skill/html-doc-kit/        # 설치되는 스킬 (실행에 필요한 것 전부)
│   ├── SKILL.md               # 에이전트가 읽는 지침
│   ├── references/            # 본문 표기법(input.md), 의사결정 보고서 원고 규격(decision-report.md)
│   ├── scripts/doc-kit.mjs    # 빌드된 단일 실행 파일
│   └── assets/                # 내장 글꼴(OFL.txt)·글자 자르기(HARFBUZZ-LICENSE.txt)·한글 파일(HWPX-LICENSE.txt) 라이선스
├── src/
│   ├── kit/                   # 뷰어·편집기 코드와 글꼴, 버전별 해시
│   ├── report/                # 의사결정 보고서(원고 해석, 조판, 도식, 자동 보고, 한글 파일)
│   └── cli/                   # 명령·설치·훅
├── test/                      # 회귀·편집기·복구 시험, 에이전트 실측
├── reference/                 # 회귀 목록
├── tools/                     # 번들러, 글꼴 생성, 릴리스 가드
├── docs/
│   ├── HOOKS.md               # 훅이 건드리는 파일과 남는 한계
│   ├── DEVELOPMENT.md         # 버전 올리기와 릴리스 절차
│   ├── WINDOWS_TEST.md        # Windows 시험 안내
│   ├── examples/              # 가명 데이터로 만든 예시 문서
│   └── media/                 # 사용 설명 영상과 화면
└── LICENSE                    # MIT
```

---

## 개발과 검증

```bash
npm install
npm run build   # src → skill/html-doc-kit/scripts/doc-kit.mjs
npm test        # 전체 시험(수십 분)
```

키트를 고쳐 내놓는 절차는 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)에 있습니다.

---

## 문서

| 문서 | 내용 |
|---|---|
| **[docs/HOOKS.md](docs/HOOKS.md)** | 훅이 건드리는 파일과 남는 한계 |
| **[docs/WINDOWS_TEST.md](docs/WINDOWS_TEST.md)** | Windows 시험 안내(에이전트에 붙여 넣을 프롬프트) |
| **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)** | 버전 올리기와 릴리스 절차 |
| **[test/probe/RESULTS.md](test/probe/RESULTS.md)** | 에이전트별 실측 |
| **[skill/html-doc-kit/references/input.md](skill/html-doc-kit/references/input.md)** | 본문 표기법 |
| **[skill/html-doc-kit/references/decision-report.md](skill/html-doc-kit/references/decision-report.md)** | 의사결정 보고서 원고 규격 |

---

## 크레딧 & 라이선스

발표 장표용 뷰어·편집기에서 출발해 분리한 스킬입니다. 기여는 언제든 환영합니다. 이슈나 PR을 열어 주세요.

[MIT License](LICENSE)로 배포합니다. 내장 글꼴(Noto Sans CJK KR 부분 집합, 설치 이름 DocKit Sans KR)은 SIL Open Font License 1.1을 따르며 전문은 [`skill/html-doc-kit/assets/OFL.txt`](skill/html-doc-kit/assets/OFL.txt)에 있습니다. 문서에 쓴 글자만 잘라 담는 데는 [harfbuzzjs](https://github.com/harfbuzz/harfbuzzjs)(MIT)와 그 안의 [HarfBuzz](https://github.com/harfbuzz/harfbuzz)(Old MIT)를 쓰며 고지는 [`skill/html-doc-kit/assets/HARFBUZZ-LICENSE.txt`](skill/html-doc-kit/assets/HARFBUZZ-LICENSE.txt)에 있습니다. 의사결정 보고서를 한글 파일로 저장하는 부분은 [kordoc](https://github.com/chrisryugj/kordoc)(MIT, 일부 Apache-2.0에서 유래)과 [JSZip](https://github.com/Stuk/jszip)(MIT)이며, 함께 들어가는 라이브러리의 고지는 [`skill/html-doc-kit/assets/HWPX-LICENSE.txt`](skill/html-doc-kit/assets/HWPX-LICENSE.txt)에 모았습니다.

실행 파일에는 [parse5](https://github.com/inikulin/parse5), [marked](https://github.com/markedjs/marked), [marked-alert](https://github.com/bent10/marked-extensions), [marked-footnote](https://github.com/bent10/marked-extensions)(모두 MIT)가 묶여 들어갑니다. 마크다운 기본 모양은 [github-markdown-css](https://github.com/sindresorhus/github-markdown-css)와 [Tailwind Typography](https://github.com/tailwindlabs/tailwindcss-typography)의 간격·표 처리, W3C [한국어 조판 요구사항](https://www.w3.org/International/klreq/)을 참고했습니다(코드는 가져오지 않음).

---

<div align="center">

**본문만 쓰세요. 뷰어와 편집기는 키트가 넣습니다.**

[처음부터 시작하기](#5분-시작) · [피드백 남기기](https://github.com/Kminer2053/html-doc-kit/issues)

</div>
