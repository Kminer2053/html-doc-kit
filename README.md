<div align="center">

# html-doc-kit

**HTML 문서에 뷰어와 편집기를 항상 넣어 주는 스킬**
_코딩 에이전트에게 **"이 내용 HTML로 만들어줘"** 한마디면 브라우저에서 바로 고치고 저장할 수 있는 파일이 나옵니다._

![Node 22+](https://img.shields.io/badge/Node-22%2B-339933?logo=nodedotjs&logoColor=white)
![에이전트](https://img.shields.io/badge/에이전트-Claude%20Code·Codex·Cursor-5E35B1)
![출력](https://img.shields.io/badge/출력-HTML%20한%20파일-267A68)
![키트](https://img.shields.io/badge/키트-1.7.1-2563EB)
![확인](https://img.shields.io/badge/확인-macOS·Windows-6B7280)
[![License: MIT](https://img.shields.io/badge/License-MIT-EAB308)](LICENSE)

[바로 시작](#5분-시작) · [사용 예시](#이렇게-씁니다-초간단-3단계) · [결과물과 예시 문서](#결과물은-이렇게-생겼습니다) · [문서](#문서)

<a href="docs/media/html-doc-kit-launch.mp4"><img src="docs/media/launch-preview.gif" width="800" alt="html-doc-kit 21초 소개: 키트 없는 HTML은 눌러도 안 고쳐짐, 키트를 넣은 문서는 눌러서 고치고 ⌘S로 저장, ⌘F로 모든 쪽 찾기, 링크로 건너갔다 돌아가기, 예시 문서 3종"></a>

<sub>21초 소개 영상 · 미리보기는 소리 없이 저절로 돕니다 · 눌러서 음악이 있는 영상 보기</sub>

<a href="docs/media/html-doc-kit-features.mp4"><img src="docs/media/features-poster.jpg" width="400" alt="기능 소개 영상 표지: html-doc-kit, HTML 문서에 뷰어와 편집기를 항상 넣어 주는 스킬"></a>

<sub><b>기능 소개 영상(1분 33초, 내레이션·자막)</b><br>요청하면 키트가 입힘 → 눌러서 고치고 ⌘S 저장 → 서식 막대 → ⌘F 모든 쪽 찾기 → 링크와 돌아가기 → 장표 발표·인쇄 → 장표·A4·마크다운 → 지침을 어겨도 훅이 고침 → 예시 문서 3종</sub>

</div>

---

> [!IMPORTANT]
> **확인 범위(2026-11-08):** macOS에서 Claude Code·Codex는 낮은 등급 모델로 11개 요청 모두 뷰어·편집기가 든 파일이 나왔고, Cursor는 앱에서 훅이 도는 것을 확인했습니다. 만든 파일은 Chrome·Safari에서 보이기·고치기·저장을 확인했습니다. Windows 10(PowerShell 5.1·Git Bash)에서 설치·명령·훅과 Claude Code·Codex·Cursor CLI 실행을 확인했습니다(2026-11-08, 키트 없이 직접 쓴 HTML도 훅이 고침). Windows의 Chrome·Edge에서도 열기·고치기·저장을 자동으로 확인했고, Chrome에서는 사람이 진짜 저장 창으로 같은 파일 덮어쓰기와 그림 끌기까지 확인했습니다. Cursor 앱으로 만든 보고서도 통과했습니다([Windows 시험 안내](docs/WINDOWS_TEST.md)). 자세한 실측은 [실측 표](test/probe/RESULTS.md)에 있습니다.

## 이런 분께 좋습니다

에이전트가 만든 HTML 보고서를 받고 **"이거 조금만 고치려면 또 시켜야 하나?"** 에서 막히는 분들을 위해 만들었습니다.

- **에이전트에게 보고서·장표를 HTML로 시키는 분** — 받은 파일을 다시 에이전트에게 맡기지 않고 브라우저에서 바로 고치고 싶을 때
- **낮은 등급 모델을 쓰는 분** — 뷰어와 편집기가 빠진 파일이 나오면 안 될 때
- **세 에이전트를 섞어 쓰는 분** — Claude Code, Codex, Cursor 어디서 만들어도 같은 모양의 파일이 필요할 때

---

## 이렇게 씁니다 (초간단 3단계)

**1. 한 번 설치합니다.**
　예: `node skill/html-doc-kit/scripts/doc-kit.mjs install` ([5분 시작](#5분-시작))

**2. 에이전트에게 평소처럼 말합니다.**

```text
분기 실적 보고서를 HTML로 작성해줘.
10장짜리 발표 자료를 HTML로 만들어줘.
회의록을 html로 뽑아줘.
```

**3. 나온 파일을 브라우저로 엽니다.**
　글자를 누르면 고칠 수 있고, 그림은 끌어서 옮기며, ⌘S 또는 Ctrl+S로 저장합니다. 막대의 인쇄·PDF 단추로 종이나 PDF로 냅니다.

**스킬 이름을 말하지 않아도 됩니다. HTML 문서를 시키기만 하면 됩니다.**

---

## 결과물은 이렇게 생겼습니다

결과는 HTML 한 파일이고, 저장한 파일도 같은 기능을 가진 HTML 한 파일입니다. 설치도 서버도 없이 브라우저로 열면 넘겨 보고, 고치고, 저장합니다. 아래는 이 저장소의 키트로 만든 [예시 문서](#예시-문서-가명-데이터) 세 개를 Chrome으로 연 실제 화면입니다.

<img src="docs/media/showcase.jpg" width="880" alt="예시 문서 세 개를 연 브라우저 창: 가운데 어두운 바탕에 앰버색 2026이 큰 발표 장표, 왼쪽 원문과 대본을 나란히 둔 보고대본, 오른쪽 흰 바탕의 마크다운 핸드북">

| 찾기 ⌘F | 발표 메모 N | 그 자리에서 고치기 |
|---|---|---|
| <img src="docs/media/feat-find.jpg" width="290" alt="핸드북에서 센터를 찾아 28곳을 노랗게 칠하고 지금 곳은 주황으로 보인 화면"> | <img src="docs/media/feat-notes.jpg" width="290" alt="사건 연표 차트 장표 오른쪽에 발표 메모를 띄운 화면"> | <img src="docs/media/feat-edit.jpg" width="290" alt="문단에 글을 더 치고 낱말을 골라 굵게·크기·색 서식 막대를 띄운 화면, 막대에 저장 안 됨"> |
| 모든 쪽에서 낱말을 찾아 칠하고, Enter로 쪽을 넘나들며 옮겨 갑니다 | 장표 옆에 메모를 띄워 보며 발표합니다. 메모도 고칠 수 있습니다 | 글자를 누르면 고치고, 고른 글자는 굵게·크기·색을 바꿉니다. ⌘S·Ctrl+S로 저장합니다 |

### 예시 문서 (가명 데이터)

모두 이 저장소의 키트로 만들어 `check`가 "완성"으로 판정한 파일입니다. 회사·기관·사람·숫자는 모두 지어낸 것입니다. 파일 화면에서 내려받기(Download raw file)로 받아 브라우저로 열면 바로 넘겨 보고 고치고 저장할 수 있습니다.

#### 1. 원문 보며 읽는 보고대본 + 예상 질의응답 (`slide`, 12쪽)

가상의 「누리시 디지털행정과」가 시의회 상임위원회에 2027년 업무를 보고하는 자료입니다. 왼쪽에 보고서 원문 쪽, 오른쪽에 그대로 읽을 대본과 시간 배분을 두었습니다. 대본의 밑줄 글이나 원문의 노란 띠를 누르면 예상 질문 카드로 가고, 카드의 **↩ 원문** 단추나 **돌아가기**로 읽던 쪽에 돌아옵니다. 문서 안 링크 78개가 모두 제 쪽으로 가는지 시험했습니다.

| 원문 + 대본 | 예상 질문 카드 |
|---|---|
| <img src="docs/media/ex-briefing-script.jpg" width="430" alt="왼쪽에 보고서 원문 쪽, 오른쪽에 읽을 대본. 원문과 대본에 질문 번호가 달린 노란 표시"> | <img src="docs/media/ex-briefing-qa.jpg" width="430" alt="두 개의 질문 카드: 질문, 답변, 근거 표, 답할 때 주의할 점"> |

파일: [`docs/examples/briefing-qa/briefing-qa.html`](docs/examples/briefing-qa/briefing-qa.html) (약 640KB, 원문 쪽 그림 5장 포함)

#### 2. 발표 장표 (`slide`, 16쪽)

가상의 리서치사가 가상 도시의 공공자전거 10년 기록을 정리한 관측 리포트입니다. [design-pick](https://github.com/epoko77-ai/design-diversity) 스킬의 디자인 팩 가운데 `deck-observatory-timeline`(인디고 블랙 바탕, 앰버 한 색, 1px 계측선)을 골라 그 명세대로 본문을 쓰고 키트로 입혔습니다. 스크립트 없이 CSS만으로 쪽에 들어가면 시간 막대가 첫 해부터 마지막 해까지 지나가며 곡선과 숫자가 함께 움직이고, 인쇄할 때는 마지막 상태로 멈춥니다. 선 차트, 작은 차트 묶음, 점 타일 지도, 누적 막대, 사건 연표, 전망 띠까지 16쪽 모두 발표 메모(N)가 있고, 목차에서 각 구간으로 건너갑니다.

| 표지 | 사건 연표 차트 |
|---|---|
| <img src="docs/media/ex-deck-cover.jpg" width="430" alt="어두운 바탕에 앰버색 거대 연도 2026, 오른쪽에 제목과 지표 표, 아래에 시간 막대가 있는 표지"> | <img src="docs/media/ex-deck-chart.jpg" width="430" alt="월별 대여 곡선 위에 다섯 사건을 세로선으로 표시한 연표 차트"> |

파일: [`docs/examples/pitch-deck/pitch-deck.html`](docs/examples/pitch-deck/pitch-deck.html) (약 2.2MB, 한글 글꼴 포함) · 본문: [`deck.body.html`](docs/examples/pitch-deck/deck.body.html)

#### 3. 마크다운을 대신하는 구조화 문서 (`auto`, 9쪽)

가상의 「한결물류」 신규 입사자 온보딩 핸드북입니다. `.md` 파일 하나로 쓰고 `build`만 했습니다. 첫 쪽의 요약 상자와 목차 표에서 장·절로 바로 가고, 표 10개(숫자 열 오른쪽 정렬), 알림 상자 다섯 종류, 단계 목록, 코드 블록, 각주, 자주 묻는 질문과 변경 이력을 담았습니다. 글꼴을 싣지 않아 약 100KB입니다.

| 첫 쪽: 요약과 목차 | 본문: 표와 알림 상자 |
|---|---|
| <img src="docs/media/ex-handbook-top.jpg" width="430" alt="핸드북 첫 쪽: 제목, 문서 정보, 바쁘면 이것만 보세요 상자, 목차 표"> | <img src="docs/media/ex-handbook-body.jpg" width="430" alt="핸드북 본문: 시스템별 발급 기간 표와 중요 알림 상자, 왼쪽 아래 돌아가기 단추"> |

파일: [`docs/examples/handbook/handbook.html`](docs/examples/handbook/handbook.html) · 원본: [`handbook.md`](docs/examples/handbook/handbook.md)

### 기능 전체

마크다운 보고서는 PC의 한글 글꼴로 보여 약 70KB이고, 장표·A4는 어느 PC에서나 같은 줄바꿈이 되도록 한글 글꼴을 실어 약 2MB입니다.

| 구분 | 기능 |
|---|---|
| **뷰어** | 쪽 이동(단추, ← →, Space, PageUp/Down, Home, End) · 쪽 목록 · 찾기(⌘F/Ctrl+F, 모든 쪽에서 찾아 칠하고 Enter로 다음 곳으로) · 돌아가기(문서 안 링크로 옮긴 뒤 단추·Backspace·브라우저 뒤로가기로 원래 쪽·자리에) · 연속 읽기(R) · 발표 메모(N) · 전체화면(F) · 경과 시간 · 창에 맞춘 배율 · 인쇄·PDF 저장 단추(편집 표시 없이 쪽별로, ⌘P도 같음) |
| **편집기** | 모든 글자와 표 칸 고치기 · 편집 켜고 끄기(E) · 서식 막대(굵게, 크기, 색, 지우기) · 발표 메모 고치기 · 그림 바꾸기와 끌어서 옮기기 · 넘침 경고 |
| **저장** | Chrome·Edge는 처음 고른 파일에 이어서 덮어쓰고, 파일이 밖에서 바뀌었으면 먼저 묻습니다. 그 밖의 브라우저는 내려받기로 저장합니다. 저장하지 않고 닫으면 고친 본문과 메모를 임시 저장에서 되살립니다 |
| **쪽 형태** | `slide`, `a4`, `a4-landscape`, `auto` |

**최근에 들어온 기능**

| 버전 | 바뀐 것 |
|---|---|
| **1.7.1** | 이미 있는 HTML에 키트를 넣을 때 `<main>` 안에 머리말과 구획이 함께 있으면 쪽으로 쪼개지 않고 원래 모양(여백·바탕·머리말 위치) 그대로 한 쪽에 둡니다. 구획만 있으면 쪽으로 나누되 쪽마다 `<main>` 틀을 둘러 여백을 지킵니다 |
| **1.7.0** | 링크 다듬기: 편집이 켜져 있어도 문서 안 링크를 한 번 누르면 옮겨 갑니다. 긴 문서 안에서 목차로 아래 제목에 간 때도 돌아가기 단추로 보던 자리에 돌아옵니다. 마크다운 제목에는 `#제목-글자` 주소가 저절로 붙고, 각주 번호는 쪽을 넘어 이어집니다 |
| **1.6.0** | 돌아가기: 목차·질문 목록 같은 문서 안 링크로 다른 쪽에 간 뒤, 화면 왼쪽 아래 단추나 Backspace·Alt+←·브라우저 뒤로가기로 원래 쪽에 돌아옵니다. 여러 번 건너가도 차례로 되짚습니다 |
| **1.5.0** | 찾기: ⌘F·Ctrl+F로 모든 쪽에서 낱말을 찾아 칠하고, Enter·Shift+Enter로 쪽을 넘나들며 옮겨 갑니다. 고치는 중에도 다시 셉니다 |
| **1.4.0** | 가벼운 마크다운 문서: 마크다운 보고서는 글꼴을 싣지 않아 약 2MB에서 약 70KB로 줄었습니다 |

> [!TIP]
> 편집이 켜져 있어도 문서 안 링크는 한 번 누르면 옮겨 갑니다. 링크 글자를 고치려면 같은 문단의 다른 글자를 먼저 눌러 커서를 둔 뒤 링크를 누릅니다.

---

## 왜 만들었나

- **장표 하나에 묶인 편집기를 모든 문서로** — 사내 발표 장표를 편집용으로 만들며 생긴 뷰어와 편집기를, 앞으로 시키는 모든 HTML 문서에 기본으로 넣기 위해 만들었습니다.
- **모델은 본문만, 뷰어·편집기는 키트가** — 모델이 뷰어·편집기 코드를 쓰지 않으니 낮은 등급 모델에서도 빠지지 않습니다.
- **지침을 어겨도 복구** — 모델이 HTML을 직접 써도 작업이 끝날 때 훅이 키트를 넣도록 설계했습니다(예외는 [주의할 점](#주의할-점)).

| 보통의 방식 | html-doc-kit |
|---|---|
| 모델이 뷰어·편집기까지 매번 새로 씀 | 모델은 본문만 쓰고 `build`가 입힘 |
| 빠지거나 망가져도 모름 | `check`가 완성·미완성을 종료 코드로 판정 |
| 고치려면 다시 에이전트에게 부탁 | 브라우저에서 바로 고치고 저장 |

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

**사전 요건:** Node 22 이상. 실행에 필요한 것은 `skill/html-doc-kit/` 안에 모두 들어 있습니다.

```bash
# 1. 저장소 받기
git clone https://github.com/Kminer2053/html-doc-kit.git
cd html-doc-kit

# 2. 세 에이전트에 설치
node skill/html-doc-kit/scripts/doc-kit.mjs install

# 3. 점검 (문제가 있으면 종료 코드 1)
node skill/html-doc-kit/scripts/doc-kit.mjs doctor
```

설치 후 에이전트에게 이렇게 말해 보세요.

```text
이번 분기 실적 보고서를 HTML로 만들어줘. 내용은 예시로 채워.
```

`install`은 세 에이전트의 스킬, 전역 지침, 훅을 넣습니다. 기존 설정은 보존합니다. 설치한 뒤로는 키트가 문서 명령(`build`·`ensure`·`check` 등)을 실행할 때 한 시간에 한 번 GitHub의 최신 릴리스를 확인해, 새 버전이 있으면 스스로 받아 다시 설치하고 하던 명령을 이어 갑니다. 훅은 확인하지 않습니다. 끄려면 환경 변수 `DOC_KIT_NO_UPDATE=1`, 손으로 하려면 `doc-kit update`입니다. 처음 고칠 때 `*.doc-kit-bak`을, 그 뒤로 내용이 바뀔 때마다 시각을 붙인 백업을 남깁니다. 다시 설치하거나 제거할 때는 키트가 넣은 훅 항목만 빼므로 같은 그룹의 사용자 훅은 남습니다.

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

스킬은 `~/.agents/skills/html-doc-kit`, 지침은 `~/.cursor/rules/html-doc-kit.mdc`, 훅은 `~/.cursor/hooks.json`에 들어갑니다. CLI에서 다른 점은 [주의할 점](#주의할-점)에 있습니다.

### 일부 에이전트만

`--agents codex`처럼 일부만 넣고 뺄 수 있습니다(`uninstall --agents cursor`). 함께 쓰는 스킬 폴더와 실행 파일은 쓰는 에이전트가 없어질 때 지웁니다.

---

## 직접 실행하기 (CLI)

`doc-kit`은 `node skill/html-doc-kit/scripts/doc-kit.mjs`입니다(설치 뒤에는 `~/.doc-kit/bin/doc-kit.mjs`).

```text
build <본문.md|본문.html> -o <결과.html> [--type slide|a4|a4-landscape|auto] [--title 제목] [--font system|full]
ensure <파일.html> [-o 결과.html]    어떤 HTML이든 완성 파일로 만듭니다(이미 완성이면 그대로). 마크다운은 같은 이름의 .html로 냅니다
check <파일.html>                    완성 여부 판정. 0 완성, 1 미완성, 2 입력 문제
extract <파일.html> [-o 본문.html]   완성 파일에서 본문만 꺼냅니다(기본 위치 .doc-kit/)
apply <본문.html> <파일.html> [--shrink]  고친 본문을 완성 파일로 되돌립니다. 쪽을 일부러 줄였으면 --shrink
upgrade <파일.html>                  키트를 최신으로 바꿉니다
install | uninstall | doctor         에이전트 설치·제거·점검(--home 경로, --agents claude,codex,cursor)
update                               새 버전이 있으면 받아 다시 설치합니다
공통: --no-browser 브라우저 시험 생략
```

```bash
# 1. 본문으로 장표 만들기
node skill/html-doc-kit/scripts/doc-kit.mjs build 본문.md -o 결과.html --type slide

# 2. 완성 판정
node skill/html-doc-kit/scripts/doc-kit.mjs check 결과.html   # -> 종료 코드 0이면 완성
```

본문 표기법은 [`skill/html-doc-kit/references/input.md`](skill/html-doc-kit/references/input.md)에 있습니다.

---

## 훅이 건드리는 파일

모델이 지침을 어기고 HTML을 직접 썼을 때 작업이 끝나며 훅이 하는 일입니다. 1.2.0부터는 **문서가 분명할 때만** 넣고, 애매하면 묻습니다.

- **고치는 근거는 둘뿐** — 에이전트가 그 경로에 썼다는 직접 증거(도구의 파일 경로, 셸 명령의 쓰기 대상)가 있거나, 쓰기가 있었던 턴에 작업 폴더에서 바뀐 파일일 때만 고칩니다. 그 밖은 `확인 필요`로 알리기만 합니다.
- **문서 요청으로 만든 평범한 HTML** — 제자리에서 입히고, 원본은 `.doc-kit/backup/`에 둡니다. 문서인지는 요청 글(보고서·장표·회의록 같은 낱말)로 가늠합니다.
- **애매하거나 프로그램인 HTML** — 그냥 "HTML로 만들어줘", 게임·계산기·웹앱 요청, 자체 스크립트가 있는 파일은 건드리지 않고(사본도 만들지 않고) 에이전트가 "뷰어·편집기를 넣을까요?"라고 묻게 합니다. 원하면 그때 넣고, 한 세션에서 같은 파일을 두 번 묻지 않습니다.
- **건드리지 않는 곳** — 웹앱·웹사이트 프로젝트의 앱 폴더, 템플릿 파일, git이 무시하는 파일, 바탕화면·다운로드·문서 폴더(직접 쓴 증거가 없을 때), `.doc-kit.json`의 `exclude`, `<meta name="doc-kit" content="off">`가 든 파일. 모두 이유를 알립니다.

상세: [`docs/HOOKS.md`](docs/HOOKS.md)

---

## 주의할 점

> **보장하지 못하는 경우:** 훅을 설치하지 않은 환경에서 모델이 스킬을 쓰지 않을 때, Codex 훅을 승인하기 전, 세션을 닫아 끝날 때 훅이 다시 오지 않는 턴, 스크립트가 옮겨 수정 시각이 옛날로 남은 파일, 셸 변수 등으로 위치를 알 수 없는 쓰기(알리기만 합니다), 문서지능 출력, Claude Code Artifact.

- **작업 폴더 밖·점 폴더** — 스크립트가 안에서 정한 경로에 쓴 HTML은 찾지 못할 수 있습니다.
- **코드 프로젝트의 앱 폴더** — `build/`, `dist/`, `public/`에 생긴 HTML은 문서여도 알리기만 합니다. 문서이면 `ensure`를 직접 실행하세요.
- **Cursor CLI `-p`(print) 실행** — 끝날 때 결과를 화면에 보여 주지 못하고 `~/.doc-kit/hook.log`에만 남깁니다. 예전에 설치했으면 `install`을 다시 실행하세요.
- **Cursor CLI 전역 지침** — 작업 폴더가 홈 밖(`/tmp`, 외장 디스크 등)이면 전역 지침이 빠집니다. 스킬과 훅은 그대로 돕니다.
- **모델이 파일을 쓰지 않을 때** — 되묻기만 하거나 대화창에 HTML을 출력하면 고칠 파일이 없어 키트가 들어가지 않습니다.
- **다른 포맷 변환** — PDF·HWPX·DOCX·PPTX를 고칠 수 있는 HTML로 바꾸는 기능은 지원하지 않습니다.

자세한 한계는 [`docs/HOOKS.md`](docs/HOOKS.md#남는-한계)에 있습니다.

---

## 내 파일은 어떻게 되나요?

- **모두 이 컴퓨터에서 돕니다** — 키트는 외부로 아무것도 보내지 않습니다. 완성 판정의 브라우저 시험도 이 컴퓨터의 Chrome이나 Edge를 띄워 돌립니다.
- **원본은 남깁니다** — 훅이 제자리에서 고친 파일의 원본은 `.doc-kit/backup/`에, 설치가 고친 에이전트 설정의 원본은 `*.doc-kit-bak`에 있습니다.
- **끄는 방법** — 파일 하나는 `<meta name="doc-kit" content="off">`, 폴더는 `.doc-kit.json`의 `exclude`, 전부는 `uninstall`입니다.

> [!CAUTION]
> 훅이 자동으로 고친 파일은 끝날 때 경로를 알립니다. 중요한 문서는 열어 확인하세요.

---

## FAQ

**웹앱이나 웹사이트의 HTML도 바꾸나요?** 아닙니다. 웹 프레임워크·빌드 설정이 있는 프로젝트와 앱 폴더는 건드리지 않고 이유만 알립니다.

**모델이 스킬을 안 쓰고 HTML을 직접 쓰면요?** 문서 요청이었으면 작업이 끝날 때 훅이 키트를 넣습니다. 문서인지 애매하면 넣을지 묻습니다. 끝난 뒤 `check`가 0이면 완성입니다.

**HTML이면 무조건 들어가나요?** 아닙니다. 게임·계산기 같은 단독 실행 프로그램이나 웹앱에는 넣지 않고, 애매하면 먼저 묻습니다.

**파일 크기는 얼마나 되나요?** 마크다운으로 쓴 보고서(`auto`)는 약 70KB입니다. 글꼴을 싣지 않고 PC의 한글 글꼴(맥은 Apple SD 산돌고딕 Neo, Windows는 맑은 고딕)로 보입니다. 장표·A4와 HTML로 만든 문서는 받는 PC와 상관없이 같은 모양·줄바꿈이 되도록 한글 글꼴 전체를 실어 약 2MB입니다. 마크다운 앞머리에 `font: full`(글꼴 싣기)이나 `font: system`(가볍게)을 적어 바꿀 수 있습니다.

**새 버전은 어떻게 받나요?** 설치한 키트가 쓸 때마다(한 시간에 한 번) 확인해 스스로 업데이트합니다. 끄려면 `DOC_KIT_NO_UPDATE=1`입니다.

**Windows에서도 되나요?** 됩니다. Windows 10에서 설치, 명령, 훅(Git Bash·PowerShell·cmd), Claude Code·Codex·Cursor CLI 실행을 확인했습니다. 훅은 Node 22 이상이 시스템 PATH에 있으면 어느 셸에서나 돌고, 없으면 `doctor`가 알려 줍니다. Codex 앱만 깔아 `codex` 명령이 없으면 훅 승인은 앱 안의 `codex.exe`에 `--no-daemon`을 붙여 실행해 합니다(`doctor`가 경로를 알려 줌). Chrome에서 진짜 저장 창으로 덮어쓰기와 그림 끌기를 확인했고, Cursor 앱으로 만든 보고서도 통과했습니다. Chrome은 `AppData` 아래(임시 폴더 포함)에는 저장을 막으니, 고칠 문서는 문서 폴더 같은 곳에 두세요. [Windows 시험 안내](docs/WINDOWS_TEST.md)로 직접 시험할 수 있습니다.

**PDF·한글 파일도 바꿔 주나요?** 아닙니다. 지금은 다른 포맷을 HTML로 바꾸는 기능을 지원하지 않습니다.

---

## 리포 구성

```text
html-doc-kit/
├── skill/html-doc-kit/        # 설치되는 스킬 (실행에 필요한 것 전부)
│   ├── SKILL.md               # 에이전트가 읽는 지침
│   ├── references/input.md    # 본문 표기법
│   ├── scripts/doc-kit.mjs    # 빌드된 단일 실행 파일
│   └── assets/OFL.txt         # 내장 글꼴 라이선스
├── src/
│   ├── kit/                   # 뷰어·편집기 코드와 글꼴, 버전별 해시
│   └── cli/                   # 명령·설치·훅
├── test/                      # 회귀·편집기·복구 시험, 에이전트 실측
├── reference/                 # 원래 장표 검증에서 옮겨 온 회귀 목록
├── tools/                     # 번들러, 글꼴 생성, 릴리스 가드
├── docs/
│   ├── HOOKS.md               # 훅이 건드리는 파일과 남는 한계
│   ├── WINDOWS_TEST.md        # Windows 시험 안내
│   ├── examples/              # 가명 데이터로 만든 예시 문서 3종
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

키트 코드(`src/kit/`)를 바꿔 내놓을 때는 `package.json`의 버전을 올립니다. `src/kit/versions.json`에 버전별 해시가 쌓여 옛 파일도 `check`를 통과합니다.

릴리스할 때는 `v<버전>` 태그(예: `git tag v1.0.0`)를 붙이고, `npm run pack`으로 만든 `dist/html-doc-kit-skill.tar.gz`를 릴리스에 첨부합니다(설치된 키트의 업데이트가 이 파일을 받습니다. 없으면 저장소 소스 묶음을 받습니다). 태그가 생긴 뒤로는 키트 코드가 태그 때와 다르면 `npm run build`가 "버전을 올린 뒤 다시 빌드하세요"로 멈춥니다(`tools/release-guard.mjs`). 같은 버전 번호로 해시가 바뀌면 이미 나간 파일이 모두 `check` C2에서 실패하기 때문입니다.

---

## 문서

| 문서 | 내용 |
|---|---|
| **[docs/HOOKS.md](docs/HOOKS.md)** | 훅이 건드리는 파일과 남는 한계 |
| **[docs/WINDOWS_TEST.md](docs/WINDOWS_TEST.md)** | Windows 시험 안내(에이전트에 붙여 넣을 프롬프트) |
| **[test/REGRESSION_STATUS.md](test/REGRESSION_STATUS.md)** | 회귀 목록 이행 현황 |
| **[test/probe/RESULTS.md](test/probe/RESULTS.md)** | 세 에이전트 실측 |
| **[skill/html-doc-kit/references/input.md](skill/html-doc-kit/references/input.md)** | 본문 표기법 |

---

## 크레딧 & 라이선스

사내 발표 장표를 편집용으로 만들며 생긴 뷰어·편집기에서 출발해 분리한 스킬입니다. 기여는 언제든 환영합니다. 이슈나 PR을 열어 주세요.

[MIT License](LICENSE)로 배포합니다. 내장 글꼴(Noto Sans CJK KR 부분 집합)은 SIL Open Font License 1.1을 따르며 전문은 [`skill/html-doc-kit/assets/OFL.txt`](skill/html-doc-kit/assets/OFL.txt)에 있습니다.

실행 파일에는 [parse5](https://github.com/inikulin/parse5), [marked](https://github.com/markedjs/marked), [marked-alert](https://github.com/bent10/marked-extensions), [marked-footnote](https://github.com/bent10/marked-extensions)(모두 MIT)가 묶여 들어갑니다. 마크다운 기본 모양은 [github-markdown-css](https://github.com/sindresorhus/github-markdown-css)와 [Tailwind Typography](https://github.com/tailwindlabs/tailwindcss-typography)의 간격·표 처리, W3C [한국어 조판 요구사항](https://www.w3.org/International/klreq/)을 참고했습니다(코드는 가져오지 않음).

---

<div align="center">

**본문만 쓰세요. 뷰어와 편집기는 키트가 넣습니다.**

[처음부터 시작하기](#5분-시작) · [피드백 남기기](https://github.com/Kminer2053/html-doc-kit/issues)

</div>
