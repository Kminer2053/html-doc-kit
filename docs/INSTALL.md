# 설치 안내

[README](../README.md)의 5분 시작을 자세히 적은 문서입니다.

## 준비

Node 22 이상. 보안 수정이 들어간 버전(22.24.0, 24.24.0, 26.15.0 이상)을 권합니다. 그보다 낮아도 동작하고, `install`과 `doctor`가 알려 줍니다.

배포 묶음(8MB)을 받아 풉니다. Windows에서는 `curl` 대신 `curl.exe`를 씁니다.

```bash
curl -L -o html-doc-kit.tar.gz https://github.com/Kminer2053/html-doc-kit/releases/latest/download/html-doc-kit-skill.tar.gz
tar -xf html-doc-kit.tar.gz
node html-doc-kit/scripts/doc-kit.mjs install
node html-doc-kit/scripts/doc-kit.mjs doctor
```

`doctor`는 설치를 점검합니다. 문제가 있으면 종료 코드 1로 끝납니다. 받은 파일과 폴더는 설치한 뒤 지워도 됩니다.

저장소를 통째로 받아도 됩니다. 시험과 영상의 이력까지 받아 130MB가 넘으니 `git clone --depth 1`을 권합니다. 그때는 받은 폴더 안에서 `node skill/html-doc-kit/scripts/doc-kit.mjs install`을 실행합니다.

## 무엇을 넣나

`install`은 Claude Code, Codex, Cursor와 이 PC에 있는 Antigravity에 스킬, 전역 지침, 훅을 넣습니다. 기존 설정은 보존합니다. 설치한 뒤로는 키트가 문서 명령(`build`·`ensure`·`check` 등)을 실행할 때 한 시간에 한 번 GitHub의 최신 릴리스를 확인해, 새 버전이 있으면 스스로 받아 다시 설치하고 하던 명령을 이어 갑니다. 훅은 확인하지 않습니다. 끄려면 환경 변수 `DOC_KIT_NO_UPDATE=1`, 손으로 하려면 `doc-kit update`입니다. 처음 고칠 때 `*.doc-kit-bak`을, 그 뒤로 내용이 바뀔 때마다 시각을 붙인 백업을 남깁니다. 다시 설치하거나 제거할 때는 키트가 넣은 훅 항목만 빼므로 같은 그룹의 사용자 훅은 남습니다.

## Claude Code

```bash
node html-doc-kit/scripts/doc-kit.mjs install --agents claude
```

설치 뒤 바로 씁니다. 스킬은 `~/.claude/skills/html-doc-kit`, 지침은 `~/.claude/CLAUDE.md`, 훅은 `~/.claude/settings.json`에 들어갑니다.

## Codex

```bash
node html-doc-kit/scripts/doc-kit.mjs install --agents codex
```

스킬은 `~/.agents/skills/html-doc-kit`, 지침은 `~/.codex/AGENTS.md`, 훅은 `~/.codex/hooks.json`에 들어갑니다.

> [!CAUTION]
> **Codex는 훅을 처음 한 번 직접 승인해야 합니다.** 터미널에서 `codex`를 실행해 안내를 따르세요. 승인 전에는 Codex에서 자동 복구가 돌지 않으며, `doctor`는 prompt·post·stop 세 훅의 승인을 보고 하나라도 없으면 문제로 알립니다. Codex를 쓰지 않으면 `uninstall --agents codex`로 빼세요.

## Cursor

```bash
node html-doc-kit/scripts/doc-kit.mjs install --agents cursor
```

스킬은 `~/.agents/skills/html-doc-kit`, 지침은 `~/.cursor/rules/html-doc-kit.mdc`(같은 이름의 파일을 직접 만들어 두었으면 건드리지 않고 `html-doc-kit-rules.mdc`), 훅은 `~/.cursor/hooks.json`에 들어갑니다. CLI에서 다른 점은 [주의할 점](FAQ.md#주의할-점)에 있습니다.

## Antigravity

```bash
node html-doc-kit/scripts/doc-kit.mjs install --agents antigravity
```

앱, CLI(`agy`), IDE가 함께 읽는 `~/.gemini/config`에 넣습니다. 스킬은 `skills/html-doc-kit`, 지침은 `AGENTS.md`, 훅은 `hooks.json`의 `html-doc-kit` 묶음입니다. 다른 이름의 훅 묶음은 건드리지 않습니다. `--agents` 없이 설치하면 이 PC에 Antigravity를 쓴 흔적(`~/.gemini` 아래의 설정 폴더)이 있을 때만 넣습니다. 키트를 먼저 깔고 Antigravity를 나중에 깔았거나 1.8.x에서 자동으로 올라왔으면 위 명령을 한 번 실행하세요.

## 일부 에이전트만

`--agents codex`처럼 일부만 넣고 뺄 수 있습니다(`uninstall --agents cursor`). 함께 쓰는 스킬 폴더와 실행 파일은 쓰는 에이전트가 없어질 때 지웁니다.

## 직접 실행하기 (CLI)

`doc-kit`은 `node html-doc-kit/scripts/doc-kit.mjs`입니다(설치 뒤에는 `~/.doc-kit/bin/doc-kit.mjs`).

```text
build <본문.md|본문.html> -o <결과.html> [--type slide|a4|a4-landscape|auto] [--title 제목] [--font system|full] [--edit on|off]
      --edit on                      편집을 켠 채로 열리게 합니다(기본은 끔). 완성 파일은 ensure 파일.html --edit on
ensure <파일.html> [-o 결과.html]    어떤 HTML이든 완성 파일로 만듭니다(이미 완성이면 그대로). 마크다운은 같은 이름의 .html로 냅니다
check <파일.html>                    완성 여부 판정. 0 완성, 1 미완성, 2 입력 문제
extract <파일.html> [-o 본문.html]   완성 파일에서 본문만 꺼냅니다(기본 위치 .doc-kit/)
apply <본문.html> <파일.html> [--shrink]  고친 본문을 완성 파일로 되돌립니다. 쪽을 일부러 줄였으면 --shrink
upgrade <파일.html>                  키트를 최신으로 바꿉니다
voice <보고서.html>                  의사결정 보고서에 담긴 목소리를 보여 줍니다(만들 때 태강이 저절로 담깁니다)
      --voice 태강|단아              키트에 든 목소리로 바꿉니다. PC 안에서 녹음합니다
      --voice 이름 [--agree]         그 밖의 이름은 타입캐스트로 합성해 담습니다(환경변수 TYPECAST_API_KEY)
      --script 폴더 | --from 폴더    읽을 글을 내주고, 녹음한 파일을 담습니다
install | uninstall | doctor         에이전트 설치·제거·점검(--home 경로, --agents claude,codex,cursor,antigravity)
update                               새 버전이 있으면 받아 다시 설치합니다
공통: --no-browser 브라우저 시험 생략
```

```bash
# 1. 본문으로 장표 만들기
node html-doc-kit/scripts/doc-kit.mjs build 본문.md -o 결과.html --type slide

# 2. 완성 판정
node html-doc-kit/scripts/doc-kit.mjs check 결과.html   # -> 종료 코드 0이면 완성
```

본문 표기법은 [`input.md`](../skill/html-doc-kit/references/input.md)에, 의사결정 보고서의 원고 규격은 [`decision-report.md`](../skill/html-doc-kit/references/decision-report.md)에 있습니다.
