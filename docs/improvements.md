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
| TypeScript 타입과 MIT 라이선스 | DOM 타입 없이 설치본을 타입 검사합니다. Node.js 22.18.0과 프로젝트가 고정한 버전에서 실행하며, 두 레지스트리용 아카이브에 MIT 라이선스를 포함합니다. [검증 워크플로](../.github/workflows/rust-http-json-contract.yml) · [라이선스](../LICENSE) |
| 서버 구분과 배포 조합 | 오류의 `origin`으로 실패한 서버를 식별합니다. Rust와 TypeScript의 구·신 조합 네 가지를 실행해 앱 선배포나 서버 롤백 시 필수 `theme`이 빠지는 경우를 검출합니다. [배포 조합 테스트](../examples/rust/consumer/version-compatibility.test.ts) |
| 빈 응답과 스트림 오류 | 빈 `200 OK`를 허용합니다. 본문 데이터가 있으면 `UNEXPECTED_RESPONSE_BODY`, 스트림을 읽지 못하면 `RESPONSE_BODY_ERROR`, 헤더를 받은 뒤 본문이 멈추면 `TIMEOUT`을 보고합니다. [빈 응답 테스트](../examples/rust/consumer/no-content.test.ts) |
| JSON 미디어 타입 | RFC 6838이 허용하는 문자가 들어간 `application/*+json`도 소비자 파서에 전달합니다. [미디어 타입 테스트](../examples/rust/consumer/request.test.ts) |
| JSON 응답 헤더 | `requestWithMetadata()`에서 `data`, `status`, `headers`를 함께 확인합니다. 같은 `201`과 JSON에서 `Location`만 빠진 경우도 검출합니다. [헤더 예제](../README.md#json-본문과-응답-헤더-계약-v013) |

## 다음 작업

| 우선순위 | 개선 | 완료 기준 |
| --- | --- | --- |
| 1 | 잘못된 UTF-8 검출 | 잘못된 바이트가 대체 문자로 바뀌기 전에 오류를 보고하고 소비자 파서를 호출하지 않습니다. 실제 Rust 응답에서 잘못된 바이트와 정상 한글·이모지의 동작을 각각 확인합니다. [RFC 8259 §8.1](https://www.rfc-editor.org/rfc/rfc8259.html#section-8.1) |
| 2 | 응답 크기 제한 옵션 검토 | 큰 JSON을 한꺼번에 읽어 CI 메모리를 소진하는 상황을 줄입니다. 제한을 설정한 경우 실제로 읽은 바이트 수를 기준으로 중단하고, 제한 이하 응답은 파서에 전달되는지 검증합니다. |

## 갱신 방법

개선 PR에서 구현과 회귀 테스트를 확인하면 해당 항목을 다음 작업에서 대상 버전으로 옮기고 테스트나 CI 링크를 붙입니다. 릴리스 게시를 확인한 뒤 게시된 버전과 npm 링크를 갱신합니다. 새 후보에는 실제로 놓치는 계약과 완료 기준을 한 줄씩 기록합니다.
