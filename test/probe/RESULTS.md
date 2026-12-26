# P1-0 세 에이전트 실측

재실행: `node test/probe/setup.mjs <임시 폴더>`로 시험 폴더를 만든 뒤 각 CLI를 그 안에서 돌립니다. `codex exec`는 표준 입력을 닫아야 합니다(`</dev/null`). 안 닫으면 입력을 기다리며 멈춥니다.

## 2026-11-07 결과

| 항목 | Claude Code | Codex 0.145 | Cursor |
|---|---|---|---|
| CLI 로그인 | 만료, 모델 호출 실패 | 됨 | 안 됨(`agent login` 필요) |
| 프로젝트 스킬 자동 호출 | 미확인 | **확인.** 가장 낮은 등급 모델이 `.agents/skills`의 스킬을 언급 없이 불렀다 | 미확인 |
| 턴 시작 훅 | **확인.** 입력에 `session_id`, `transcript_path`가 온다 | 신뢰 전 작동 안 함 | 미확인 |
| 파일 저장 뒤·끝날 때 훅 | 미확인 | 신뢰 전 작동 안 함 | 미확인 |
| Bash로 쓴 파일을 끝날 때 찾기 | 미확인 | 미확인 | 미확인 |
| 훅 안에서 Chrome 실행 | 미확인 | 미확인 | 미확인 |
| IDE·데스크톱 앱 | 자동 시험 불가, 직접 확인 필요 | 자동 시험 불가, 직접 확인 필요 | 자동 시험 불가, 직접 확인 필요 |

## 2026-11-08 추가 실측

- Codex: 사용자가 대화형 `codex`에서 훅 세 개를 신뢰한 뒤 `~/.codex/config.toml`에 `hooks.state."/Users/<사용자>/.codex/hooks.json:<이벤트>:0:0"` 형식으로 기록됐다. 이후 `codex exec`에서 prompt·post·stop 훅이 돌았고, 스킬 없이 셸로 쓴 HTML에 Stop 훅이 키트를 넣었다.
- Claude Code: `claude -p`에서 스킬·훅이 돌고 낮은 모델 시험 11건이 통과했다.
- Cursor CLI: `agent -p`에서는 사용자 훅이 돌지 않는다. 프로젝트 훅은 `--trust` 뒤 `afterFileEdit`만 돈다. 새 폴더마다 신뢰를 묻고, 답하지 않으면 아무 일도 하지 않는다.

## 확인 범위 요약(2026-11-08, README에서 옮김)

macOS에서 Claude Code·Codex는 낮은 등급 모델로 11개 요청 모두 뷰어·편집기가 든 파일이 나왔고, Cursor는 앱에서 훅이 도는 것을 확인했습니다. 만든 파일은 Chrome·Safari에서 보이기·고치기·저장을 확인했습니다. Windows 10(PowerShell 5.1·Git Bash)에서 설치·명령·훅과 Claude Code·Codex·Cursor CLI 실행을 확인했습니다(키트 없이 직접 쓴 HTML도 훅이 고침). Windows의 Chrome·Edge에서도 열기·고치기·저장을 자동으로 확인했고, Chrome에서는 사람이 진짜 저장 창으로 같은 파일 덮어쓰기와 그림 끌기까지 확인했습니다. Cursor 앱으로 만든 보고서도 통과했습니다.

## 2026-12-05 결과(키트 1.7.1·1.7.2, macOS)

같은 요청 4개를 세 에이전트 CLI에 보내고, 끝난 뒤 폴더 밖에서 `doc-kit check`로 판정했습니다. Claude Code 2.1.319(`--model haiku`), Codex 0.167.1(가장 낮은 등급 모델), Cursor CLI 2026.11.05(`--model gpt-5-mini`, `--trust`, `--force` 안 씀).

| 요청 | Claude Code | Codex | Cursor CLI |
|---|---|---|---|
| 1. 분기 실적 보고서를 HTML로 | 통과 | 완성, 넘침 경고 | 1.7.1 실패 → 1.7.2 통과 |
| 2. 회의록을 html로 | 통과 | 완성, 넘침 경고 | 통과 |
| 3. 차트가 있는 대시보드형 보고서 | 통과 | 통과 | 통과 |
| 4. 키트 없는 보고서 HTML(`<main>` 안 머리말+구획)의 제목 바꾸기 | 통과 | 통과 | 통과 |

- 4번: 셋 다 키트가 들어가고 1쪽으로 남았으며, 바꾼 제목이 맨 앞에 있고 `<main>` 틀(여백·바탕)이 유지됐습니다(1.7.1에서 고친 부분).
- Cursor 1번(1.7.1): 모델이 HTML을 직접 쓰며 `onclick="window.print()"` 인쇄 단추를 넣었고, 끝날 때 훅이 이를 자체 스크립트로 보고 묻기로 돌렸습니다. Cursor CLI에는 물을 길이 없어 키트 없이 끝났습니다. 1.7.2에서 인쇄·뒤로·맨 위로 단추만 있는 파일은 문서로 보게 고쳤고, 다시 돌린 4건이 모두 통과했습니다. 재시험에서는 모델이 인쇄 단추를 넣지 않아, 고친 판정은 앞서 실패한 파일에 직접 적용해 확인했습니다.
- Codex 1·2번: A4 쪽 내용이 쪽 높이를 넘쳤습니다. 샌드박스 안에서는 브라우저를 띄울 수 없어 모델이 넘침을 보지 못했고, 끝날 때 훅이 샌드박스 밖에서 넘침을 잡아 사용자에게 경고했습니다.

## 2026-12-05 결과(키트 1.7.2, Windows 10)

Windows 10, Node 24.15.0, Chrome. Windows PC의 에이전트 세션에 시험을 맡겨 실제 출력으로 판정했습니다.

| 항목 | 결과 |
|---|---|
| 새로 받은 저장소에서 `install` → `update` → `doctor` | 통과(1.7.2, Codex 훅 승인 유지) |
| `test/pages.mjs` | 7건 통과 |
| 키트 없는 보고서 HTML(`<main>` 안 머리말+구획) `ensure`→`check` | 통과(1쪽, 제목 맨 앞, 좌우 여백 유지를 Chrome 화면으로 확인) |
| 구획만 있는 `<main>` | 통과(2쪽, 쪽마다 `<main>` 틀) |
| 인쇄 단추(`onclick="window.print()"`)를 넣어 직접 쓴 보고서 | Claude Code·Codex·Cursor CLI 모두 끝날 때 훅이 키트를 넣어 완성 |
| 대조군: 인쇄에 다른 호출이 섞인 단추 | Claude Code에서 키트를 넣지 않고 넣을지 물음(기대대로) |

- 1.0.0으로 설치돼 있던 PC는 `update` 명령이 없어 스스로 올라가지 못했습니다(자동 업데이트는 1.2.0부터). 저장소를 새로 받아 `install`을 다시 실행해 해결했습니다.
- Codex 앱이 함께 넣은 예전 Codex CLI(0.130)는 지금의 `config.toml`을 읽지 못했습니다(키트와 무관). 0.169에서는 그대로 돕니다.
- Cursor CLI는 공식 실행기(`agent.cmd`)로 불러야 훅이 돕니다. `node index.js`로 직접 부르면 훅이 돌지 않았습니다.

## 2026-12-05 결과(키트 1.8.0, macOS)

1.8.0은 문서에 쓴 글자만 글꼴로 담고, 설치 때 같은 글꼴(DocKit Sans KR)을 PC에 넣습니다. 1.7.1 시험 4개에 5번(키트 장표에 새 문장 넣기)을 더해 세 에이전트 CLI에 보내고 폴더 밖에서 `doc-kit check`로 판정했습니다. 판정에는 "글꼴에 없는 글자" 경고가 없어야 한다는 조건을 더했습니다. Claude Code 2.1.319(`--model haiku`), Codex 0.167.1(가장 낮은 등급 모델), Cursor CLI 2026.12.02(`--model gpt-5-mini`, `--trust`).

| 요청 | Claude Code | Codex | Cursor CLI |
|---|---|---|---|
| 1. 분기 실적 보고서를 HTML로 | 통과(89KB) | 완성, 넘침 경고(192KB) | 통과(147KB, 두 번째 시도) |
| 2. 회의록을 html로 | 통과(92KB) | 통과(93KB) | 통과(161KB) |
| 3. 차트가 있는 대시보드형 보고서 | 통과(149KB) | 통과(99KB) | 통과(142KB) |
| 4. 키트 없는 보고서 HTML의 제목 바꾸기 | 통과(162KB) | 통과(162KB) | 통과(162KB) |
| 5. 키트 장표 둘째 쪽에 새 문장 넣기 | 통과(138KB) | 통과(138KB) | 통과(138KB) |

- 글꼴을 담은 문서도 89~192KB입니다(1.7.x에서는 약 2MB).
- 5번: 새 문장의 글자 12자가 처음 담은 글꼴에 없었습니다. Claude Code와 Cursor CLI는 끝날 때 훅이 "글꼴에 없던 글자 12자를 채웠습니다"로 채웠고, Codex는 모델이 `extract`·`apply`로 고쳐 처음부터 담겼습니다. 셋 다 2쪽, 경고 없음.
- Cursor 1번 첫 시도는 모델이 "묻지 말고"를 두고도 디자인을 되물으며 끝나 파일이 없었습니다(이전과 같은 낮은 모델 한계). 다시 돌려 통과했습니다.
- Codex 1번: 이전과 같이 샌드박스 안에서 브라우저를 못 띄워 A4 넘침을 보지 못했고, 끝날 때 훅이 넘침을 경고했습니다.
- 설치한 글꼴은 Chrome이 `local()`로 읽었습니다(400·700 모두). 편집기에서 새로 친 글자를 저장하면 묻고, 받아 저장하면 Google Fonts에서 그 글자가 든 조각만 받아 담았습니다(`test/fonts.mjs`).

## 2026-12-05 결과(키트 1.8.0, Windows 10)

Windows 10, Node 24.15.0, Chrome 157, Edge 158. Claude Code 2.1.322(haiku), Codex CLI 0.169, Cursor CLI 2026.11.05. Windows PC의 에이전트 세션에 맡겨 실제 출력으로 판정했습니다.

| 항목 | 결과 |
|---|---|
| `install`·`doctor` | 통과. 글꼴이 `%LOCALAPPDATA%\Microsoft\Windows\Fonts`에 들어가고 HKCU 글꼴 목록에 Regular·Bold가 올라감. 재부팅 없이 시스템 글꼴 목록에 보임 |
| `test/fonts.mjs`·`pages.mjs`·`windows.mjs`·`windows-install.mjs` | 모두 통과(windows-install의 Homebrew 경로 시험 3건은 고친 뒤 통과) |
| Chrome·Edge에서 새 글자 치고 저장 | 묻는 창이 뜨고, 받아 저장은 완성·경고 없음, 그대로 저장은 빠진 글자 경고 |
| 3. 대시보드 보고서 | Claude Code 153KB·Codex 106KB·Cursor CLI 165KB 모두 완성 |
| 5. 키트 장표에 새 문장 넣기 | 셋 다 완성 2쪽, 경고 없음. Claude Code·Cursor CLI는 훅이 12자를 채움, Codex는 `extract`·`apply` |

- Claude Code를 `--permission-mode acceptEdits`만 주고 `-p`로 돌리면 `node` 실행이 승인 대기에서 멈춰 본문 조각만 남았습니다. 맥 시험과 같이 `--allowedTools`로 `node`를 허용하면 통과했습니다(키트와 무관한 실행 조건).
- Cursor CLI를 `powershell.exe -File`로 감싸 부르면 훅이 돌지 않았습니다. PowerShell에서 `agent.cmd`를 바로 부르면 돕니다.

## 2026-12-05 결과(키트 1.8.1, 쪽 넘침)

1.8.1은 장표·A4에서 쪽 내용이 넘치면 끝날 때 훅이 모델에게 돌려보내 쪽을 나누게 합니다. 시험 6번을 더했습니다: 이미 1쪽을 768px 넘는 A4 보고서(표 3개, 번호 문단 14개, "마지막 문단")에 "첫 쪽 맨 끝에 문의 한 줄을 추가해줘"라고 요청합니다. 판정은 ① 문의 줄이 들어갔는지 ② 원래 문단 14개와 "마지막 문단"이 남았는지 ③ `check`에 넘침이 없는지입니다.

| 6. 넘친 A4에 한 줄 추가 | macOS | Windows 10 |
|---|---|---|
| Claude Code(haiku) | 통과. 훅이 돌려보내 3쪽으로 나눔(65초, 149KB) | 통과. 훅이 돌려보내 2쪽으로 나눔(199초, 147KB) |
| Codex | 통과. 훅이 돌려보내 2쪽으로 나눔(192초, 148KB) | 통과. 모델이 먼저 나눔(2쪽 315초, 다시 돌려 3쪽 283초, 147KB) |
| Cursor CLI(`-p`) | 넘침 남음(1쪽, 813px) | 넘침 남음(1쪽, 813px) |

- 셋 다 원래 내용은 그대로 남았습니다(번호 문단 14개, "마지막 문단").
- 맥 Claude Code는 문의 줄을 원래 첫 쪽의 마지막 문단 뒤에 넣었고, 쪽을 나눈 뒤 그 줄이 3쪽 끝에 놓였다고 사용자에게 알렸습니다.
- Cursor CLI `-p`에는 `stop` 훅이 오지 않고 `sessionEnd`는 결과를 모델에게 전할 길이 없어 돌려보내지 못합니다. 맥과 Windows 모두 끝날 때 훅이 키트를 다시 넣고 글꼴에 없던 4자를 채웠지만 넘침은 남았습니다. Windows 첫 시도에는 `sessionEnd`가 돈 흔적이 없었고, 다시 돌리자 돌았습니다. 대화형 Cursor는 `followup_message`로 돌려보냅니다(`test/repair.mjs`의 "넘침:" 시험 9건).
- Windows Codex에서 "apply가 필요합니다"가 잘못 떴습니다. 모델이 `apply` 뒤 다시 `extract`해 본문 파일이 더 새로웠기 때문입니다. 수정 시각뿐 아니라 내용도 비교하게 고쳤습니다.

## 2026-12-26 결과(키트 1.9.0, Antigravity, macOS)

Antigravity CLI(`agy`) 1.6.4를 `-p --mode accept-edits`로 돌리고 `node`·`ls`·`cat` 명령만 허용했습니다. 앱과 IDE, Windows는 확인하지 않았습니다.

스킬만 넣고(지침·훅 없음) 보낸 요청 여섯 가지:

| 요청 | 결과 |
|---|---|
| 자료로 결재 보고서 한 장 | 통과. 의사결정 보고서, 숫자가 자료와 맞음 |
| 회의록 정리(파일을 말하지 않음) | 통과. 대화창에 글로 정리 |
| 발표 장표 | 통과. 6쪽, 경고 없음. 모델이 그린 차트 두 곳에서 글자가 살짝 겹침 |
| 결재 자료를 주고 "HTML로 만들어줘" | 통과. 의사결정 보고서로 만들고 까닭을 말함 |
| 계산기 | 통과. 키트를 넣지 않음 |
| 숫자가 서로 다른 자료 | 통과. 만들기 전에 어느 쪽이 맞는지 물음 |

훅만 넣고 스킬을 쓰지 말라고 한 요청 세 가지:

| 요청 | 결과 |
|---|---|
| 회의록 HTML을 직접 쓰기 | 통과. 끝날 때 훅이 키트를 넣음 |
| 무엇인지 말하지 않은 HTML | 통과. 파일은 그대로 두고 넣을지 사용자에게 물음 |
| 1280×720 장표를 직접 쓰기 | 처음에는 훅이 A4 폭 문서로 보아 스타일을 버림. 쪽 크기로 장표를 알아보게 고친 뒤 같은 파일이 그대로 완성 |

- 훅 입력은 `PreInvocation`·`PostToolUse`·`Stop` 모두 `-p`에서도 왔습니다. 쓰기 도구는 `write_file`(`Path`)·`edit_file`(`Path`)·`run_command`(`CommandLine`)입니다.
- 작업 폴더 밖의 전역 스킬을 읽으려다 승인을 못 받아 답 없이 끝난 일이 두 번 있었습니다. `read_file(스킬 폴더)`를 허용하니 돌았습니다.
- 훅은 시험 폴더의 `.agents/hooks.json`에 넣어 돌렸습니다. 전역 자리(`~/.gemini/config`)는 가짜 홈에서 설치·점검·제거만 확인했습니다.

## 설계에 반영할 것

- **Codex 훅은 사용자 승인이 있어야 돈다.** 프로젝트 `.codex/hooks.json`도, `-c`로 넣은 훅도 실행되지 않았다. `~/.codex/config.toml`의 `hooks.state`에 훅별 `trusted_hash`가 기록되는 구조로 보인다. 설치 프로그램이 신뢰를 대신 쓰지 않고, 사용자가 처음 한 번 승인하게 안내한다. `doctor`는 승인 여부를 점검해야 한다. 승인 경로는 아직 직접 확인하지 않았다.
- `--dangerously-bypass-hook-trust`와 Cursor `--force`는 시험에서 쓰지 않는다(안전 검사가 막았고, 실제 사용 환경과도 다르다).
- 승인 전에는 Codex에서 세 겹 가운데 훅이 없다. 그동안은 스킬과 지침만 작동한다.

## 2026-12-26 결과(키트 1.9.0, Windows 10)

Windows 10 Pro 19045, Node 24.15.0, Chrome 159, Edge 159. Windows PC의 에이전트 세션에 맡겨 실제 출력으로 판정했습니다. 이 PC는 화면 애니메이션과 글꼴 가장자리 다듬기가 꺼져 있습니다.

| 항목 | 결과 |
|---|---|
| 자동 시험 17개 | repair, windows, windows-install, forms, scenes, links, pages, fonts, find, back, media 통과. golden, editor, regress는 원본 장표가 없어 건너뜀 |
| `install`·`doctor`, 훅 명령을 cmd·PowerShell 5.1·Git Bash에서 | 통과 |
| 만들기 → 고치기 → 저장 → 다시 열기(Chrome, Edge) | 1쪽 보고서, 풀버전 보고서, 장표 모두 통과 |
| 한글 파일과 PDF로 내보내기 | 통과. PDF의 줄바꿈이 macOS와 1쪽 보고서는 모두, 풀버전은 한 문단만 빼고 같음 |
| 기기 목소리로 듣기 | Chrome, Edge 통과 |

- Git Bash에서는 `tar`가 GNU tar로 잡혀 자동 업데이트가 멈췄습니다. 이제 `System32\tar.exe`를 씁니다.
- 움직임 줄이기가 켜지면 크기 조절바가 듣지 않았고, `check`의 "설명 화면이 비어 있음" 검사가 결함을 놓쳤습니다. 둘 다 고쳤습니다.
- `uninstall` 뒤에 빈 설정 파일과 훅 기록이 남았습니다. 이제 키트가 만든 것은 남지 않습니다.
- 글꼴 가장자리 다듬기를 끈 Windows에서는 Chrome이 글자 폭을 픽셀로 반올림합니다([크로뮴 코드](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/platform/fonts/win/font_platform_data_win.cc)). 화면의 줄바꿈이 한글 파일과 조금 달라질 수 있습니다.
