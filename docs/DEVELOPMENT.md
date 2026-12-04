# 개발과 릴리스

## 빌드와 시험

```bash
npm install
npm run build   # src → skill/html-doc-kit/scripts/doc-kit.mjs
npm test        # 전체 시험(수십 분)
```

`src/`를 고친 뒤에는 꼭 `npm run build`를 다시 실행합니다. 설치되는 것은 빌드된 `skill/html-doc-kit/scripts/doc-kit.mjs` 하나입니다.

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
