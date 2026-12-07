# http-json-contract 개선 이력과 다음 작업

Rust 서버와 TypeScript 소비자를 함께 사용하는 팀이 어떤 계약을 이미 검사할 수 있고, 어떤 검사를 추가할 예정인지 정리합니다. npm의 최신 게시 버전은 `v0.1.2`이며, `v0.1.3` 변경은 GitHub PR에서 검토 중입니다. [npm 버전 목록](https://www.npmjs.com/package/http-json-contract?activeTab=versions) · [v0.1.3 PR](https://github.com/IMHOJEONG/http-json-contract/pull/1)

## 게시된 개선

| 버전 | 개선 내용 |
| --- | --- |
| `v0.1.0` | 실제 Rust HTTP 응답을 기존 TypeScript 파서로 읽는 테스트를 추가했습니다. 필드 이름 변경이 소비자의 기본값 동작을 바꾸는 사례를 재현합니다. [첫 테스트 예제](../README.md#실제-rust-서버와-첫-계약-테스트-실행) |
| `v0.1.1` | npm 검색 키워드와 GitHub 저장소·이슈 링크를 추가했습니다. [패키지 메타데이터](../package.json) |
| `v0.1.2` | 요청 메서드, 헤더, JSON 본문, 기대 상태 코드, 빈 응답 검사를 추가했습니다. 별도 주소의 Rust 서버를 비교하고 `204`와 `HEAD` 응답을 검사합니다. [요청 예제](../examples/rust/consumer/request.test.ts) · [서버 비교](../examples/rust/consumer/version-compatibility.test.ts) |

GitHub Packages용 스코프 패키지는 별도 게시 워크플로에서 만듭니다. [게시 워크플로](../.github/workflows/publish-github-packages.yml)

## v0.1.3에 반영된 개선

| 개선 | 확인할 수 있는 동작 |
| --- | --- |
| TypeScript 타입과 MIT 라이선스 | DOM 타입 없이 설치본을 타입 검사합니다. Linux, macOS, Windows에서 Node.js 22.18.0, 24.22.1, 26.8.1을 검사하는 CI를 구성했으며, 두 레지스트리용 아카이브에 MIT 라이선스를 포함합니다. [운영체제와 Node.js 지원 범위](../README.md#운영체제와-nodejs-지원-범위) · [라이선스](../LICENSE) |
| 서버 구분과 배포 조합 | 오류의 `origin`으로 실패한 서버를 식별합니다. Rust와 TypeScript의 구·신 조합 네 가지를 실행해 앱 선배포나 서버 롤백 시 필수 `theme`이 빠지는 경우를 검출합니다. [배포 조합 테스트](../examples/rust/consumer/version-compatibility.test.ts) |
| 빈 응답과 스트림 오류 | 빈 `200 OK`를 허용합니다. 본문 데이터가 있으면 `UNEXPECTED_RESPONSE_BODY`, 스트림을 읽지 못하면 `RESPONSE_BODY_ERROR`, 헤더를 받은 뒤 본문이 멈추면 `TIMEOUT`을 보고합니다. [빈 응답 테스트](../examples/rust/consumer/no-content.test.ts) |
| JSON 미디어 타입 | RFC 6838이 허용하는 문자가 들어간 `application/*+json`도 소비자 파서에 전달합니다. 중복 `Content-Type`은 `UNEXPECTED_CONTENT_TYPE`으로 거부하며, 따옴표 안 쉼표와 이스케이프된 따옴표가 있는 매개변수는 허용합니다. [Content-Type 검증 기준](../README.md#json-응답의-content-type-검증-v013) |
| JSON 응답 헤더 | `requestWithMetadata()`에서 `data`, `status`, `headers`를 함께 확인합니다. 같은 `201`과 JSON에서 `Location`만 빠진 경우도 검출합니다. [헤더 예제](../README.md#json-본문과-응답-헤더-계약-v013) |
| 엄격한 UTF-8 검증 | 잘못된 UTF-8 바이트를 소비자 파서 호출 전에 `RESPONSE_BODY_ERROR`로 보고합니다. 정상 한글, 이모지, 대체 문자 자체의 전달을 확인했습니다. [UTF-8 회귀 테스트](../examples/rust/consumer/request.test.ts) |
| JSON 응답 크기 제한 | `maxResponseBytes`를 지정하면 실제로 읽은 본문 바이트를 셉니다. 경계값, 압축 해제한 응답, 길이 헤더가 없는 스트림의 조기 중단, 한도 도달 전 타임아웃을 검사합니다. [응답 크기 예제](../README.md#json-응답-크기-제한-v013) |

## v0.1.3 게시 전 확인

- [x] npm용과 GitHub Packages용 아카이브에서 README, MIT 라이선스, ESM 진입점, TypeScript 선언을 확인했습니다.
- [x] 두 아카이브를 각각 빈 프로젝트에 `npm install`하고 Node 24.22.1에서 DOM 없는 타입 검사와 실제 Rust 계약 테스트 35개를 각각 통과했습니다. [라이브러리 검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/7667b0f8642dacc0fdfc1b26215c27f0e971ced3) · [Node 22·24 CI 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47781262187)
- [x] 게시된 `v0.1.2`의 전체 오류 코드 매핑이 `v0.1.3`에서는 실패하고, `RESPONSE_TOO_LARGE`를 추가하면 두 후보 모두 컴파일됩니다. CI에서도 설치한 후보에 대해 두 매핑을 검사합니다. [업그레이드 안내](../README.md#v012에서-v013으로-업그레이드) · [업그레이드 타입 검사](../examples/rust/consumer/upgrade-types.ts)
- [x] 실제 Rust 서버에서 다른 값·같은 값·따옴표가 닫힌 뒤 이어지는 중복 헤더를 검출하고, 따옴표 안 쉼표와 이스케이프된 따옴표는 허용하는 것을 확인했습니다. [회귀 테스트](../examples/rust/consumer/request.test.ts)
- [ ] 게시가 완료되면 두 레지스트리의 `v0.1.3` 설치본으로 계약 테스트를 다시 실행합니다.

### 중복 Content-Type 교차 플랫폼 결과

`70dd466`의 GitHub Actions와 macOS Apple Silicon 로컬 검증을 기록했습니다. 완료한 CI 조합에서 설치본 타입 검사와 실제 Rust 계약 테스트 40개가 각각 통과했습니다. macOS의 남은 CI 조합은 같은 Node 버전에서 로컬 검증을 마쳤습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/70dd4661db9a514601872469373d0526563e8195) · [CI 실행 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47848929146)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | CI 40개 통과 | CI 40개 통과 | CI 40개 통과 |
| macOS | 로컬 40개 통과 · CI 대기 | CI 40개 통과 | 로컬 40개 통과 · CI 대기 |
| Linux | CI 40개 통과 | CI 40개 통과 | CI 40개 통과 |

npm용과 GitHub Packages용 후보 tarball을 각각 설치한 로컬 검증도 40개씩 통과했습니다. Windows Node 22.18.0의 한 실행에서는 기존 응답 본문 타임아웃 테스트가 약 303초 걸린 뒤 통과했습니다. [Windows Node 22.18.0 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47848929146/job/146732109695)

## 다음 작업

- **테스트 사례 이름을 CI 예제에 적용.** 같은 경로에서 쿼리만 다른 두 실패가 동일하게 표시되는 것을 확인했습니다. 각 테스트 이름으로 사례를 구분하고 오류 메시지에 쿼리 값이 나타나지 않는 것이 완료 기준입니다.
- **게시 후 설치 검증.** `v0.1.3` 게시 후 npm과 GitHub Packages의 배포본을 각각 설치하고 공개 API와 실제 Rust 계약 테스트를 확인합니다.

## 갱신 방법

개선 PR에서 구현과 회귀 테스트를 확인하면 해당 항목을 다음 작업에서 대상 버전으로 옮기고 테스트나 CI 링크를 붙입니다. 릴리스 게시를 확인한 뒤 게시된 버전과 npm 링크를 갱신합니다. 새 후보에는 실제로 놓치는 계약과 완료 기준을 한 줄씩 기록합니다.
