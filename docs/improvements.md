# http-json-contract 개선 이력과 다음 작업

Rust 서버와 TypeScript 소비자를 함께 사용하는 팀이 어떤 계약을 이미 검사할 수 있고, 어떤 검사를 추가할 예정인지 정리합니다. npm 최신 게시 버전은 [v0.1.9](https://www.npmjs.com/package/http-json-contract/v/0.1.9)입니다. [npm 버전 목록](https://www.npmjs.com/package/http-json-contract?activeTab=versions) · [v0.1.9 PR](https://github.com/IMHOJEONG/http-json-contract/pull/12)

[v0.1.10 PR 검증](#v0110-pr-검증) · [v0.1.10 로컬 후보 검증](#v0110-로컬-후보-검증) · [v0.1.9 게시 및 설치 검증](#v019-게시본-설치-검증) · [PR과 PowerShell 단건 재현 검증](#v019-pr-검증)

## 게시된 개선

| 버전 | 개선 내용 |
| --- | --- |
| `v0.1.0` | 실제 Rust HTTP 응답을 기존 TypeScript 파서로 읽는 테스트를 추가했습니다. 필드 이름 변경이 소비자의 기본값 동작을 바꾸는 사례를 재현합니다. [첫 테스트 예제](../README.md#실제-rust-서버와-첫-계약-테스트-실행) |
| `v0.1.1` | npm 검색 키워드와 GitHub 저장소·이슈 링크를 추가했습니다. [패키지 메타데이터](../package.json) |
| `v0.1.2` | 요청 메서드, 헤더, JSON 본문, 기대 상태 코드, 빈 응답 검사를 추가했습니다. 별도 주소의 Rust 서버를 비교하고 `204`와 `HEAD` 응답을 검사합니다. [요청 예제](../examples/rust/consumer/request.test.ts) · [서버 비교](../examples/rust/consumer/version-compatibility.test.ts) |
| `v0.1.3` | MIT 라이선스, 응답 헤더 검증, 엄격한 UTF-8 검사, 응답 크기 제한을 추가했습니다. 동일한 설치본의 타입을 TypeScript 6.0.3과 7.0.2로 확인합니다. [변경 상세](#v013에-반영된-개선) · [게시본 설치 검증](#v013-게시본-설치-검증) |
| `v0.1.4` | Standard Schema 연결과 필드별 오류 경로, Rust·TypeScript 구·신 버전 조합 검사, 두 레지스트리의 게시본 검증을 추가했습니다. [변경 상세](#v014-변경과-검증) · [게시본 검증](#v014-게시본-검증) |
| `v0.1.6` | 요청 시나리오의 응답 헤더 검사, 필수 배포 조합의 결과 검증, 호출자 신호로 비동기 파서 대기 취소를 추가했습니다. [변경 상세](#v016-후속-개선과-회귀-검증) · [게시본 검증](#v016-게시본-설치-검증) |
| `v0.1.7` | 파싱 결과에 이름 있는 단언을 실행하고, 실패한 단계와 서버·소비자 조합을 보고합니다. 단계나 조합 검사가 `false`를 반환하면 실패로 판정합니다. [변경 상세](../CHANGELOG.md) · [게시본 검증](#v017-게시본-설치-검증) |
| `v0.1.8` | CLI로 단건 실행과 감시를 지원합니다. `runContractScenarioWithOptions`로 여러 단언 실패를 수집하고 `getAssertionDetails`로 기대값과 실제값을 확인합니다. [사용법](../README.md#여러-단언과-기대값-진단-v018) · [게시본 검증](#v018-게시본-설치-검증) |
| `v0.1.9` | 배열·객체의 누락 필드와 중복 ID를 확인하고, 감시 중 직전 통과값을 비교합니다. CLI에서 실패한 검사만 재실행할 수 있습니다. [사용법](../README.md#목록-검사와-직전-통과-비교-v019) · [게시본 검증](#v019-게시본-설치-검증) |

GitHub Packages용 스코프 패키지는 별도 게시 워크플로에서 만듭니다. [게시 워크플로](../.github/workflows/publish-github-packages.yml)

## v0.1.3에 반영된 개선

| 개선 | 확인할 수 있는 동작 |
| --- | --- |
| TypeScript 타입과 MIT 라이선스 | Linux, macOS, Windows의 각 Node 조합에서 DOM 타입 없이 같은 설치본을 TypeScript 6.0.3과 7.0.2로 검사합니다. 두 레지스트리용 아카이브에 MIT 라이선스를 포함합니다. [운영체제와 Node.js 지원 범위](../README.md#운영체제와-nodejs-지원-범위) · [라이선스](../LICENSE) |
| 서버 구분과 배포 조합 | 오류의 `origin`으로 실패한 서버를 식별합니다. Rust와 TypeScript의 구·신 조합 네 가지를 실행해 앱 선배포나 서버 롤백 시 필수 `theme`이 빠지는 경우를 검출합니다. [배포 조합 테스트](../examples/rust/consumer/version-compatibility.test.ts) |
| 빈 응답과 스트림 오류 | 빈 `200 OK`를 허용합니다. 본문 데이터가 있으면 `UNEXPECTED_RESPONSE_BODY`, 스트림을 읽지 못하면 `RESPONSE_BODY_ERROR`, 헤더를 받은 뒤 본문이 멈추면 `TIMEOUT`을 보고합니다. [빈 응답 테스트](../examples/rust/consumer/no-content.test.ts) |
| JSON 미디어 타입 | RFC 6838이 허용하는 문자가 들어간 `application/*+json`도 소비자 파서에 전달합니다. 중복 `Content-Type`은 `UNEXPECTED_CONTENT_TYPE`으로 거부하며, 따옴표 안 쉼표와 이스케이프된 따옴표가 있는 매개변수는 허용합니다. [Content-Type 검증 기준](../README.md#json-응답의-content-type-검증-v013) |
| JSON 응답 헤더 | `requestWithMetadata()`에서 `data`, `status`, `headers`를 함께 확인합니다. 같은 `201`과 JSON에서 `Location`만 빠진 경우도 검출합니다. [헤더 예제](../README.md#json-본문과-응답-헤더-계약-v013) |
| 엄격한 UTF-8 검증 | 잘못된 UTF-8 바이트를 소비자 파서 호출 전에 `RESPONSE_BODY_ERROR`로 보고합니다. 정상 한글, 이모지, 대체 문자 자체의 전달을 확인했습니다. [UTF-8 회귀 테스트](../examples/rust/consumer/request.test.ts) |
| JSON 응답 크기 제한 | `maxResponseBytes`를 지정하면 실제로 읽은 본문 바이트를 셉니다. 경계값, 압축 해제한 응답, 길이 헤더가 없는 스트림의 조기 중단, 한도 도달 전 타임아웃을 검사합니다. [응답 크기 예제](../README.md#json-응답-크기-제한-v013) |
| Node 22 타임아웃 전달 | 원래 취소 신호를 `fetch()`에 전달합니다. 실제 Rust 서버와 강제 가비지 컬렉션을 사용해 본문 읽기 중 1초 타임아웃을 검사합니다. [회귀 테스트](../examples/rust/consumer/request.test.ts) |
| 같은 경로의 실패 진단 | `GET /todos (compact)`와 `GET /todos (full)`을 각각의 테스트 이름으로 표시합니다. 실제 Rust 503 응답으로 두 실패를 재현해 Node 테스트 리포트에 쿼리 문자열이 없는지 검사합니다. [CI 예제](../README.md#같은-경로의-실패를-테스트-이름으로-구분) |

## v0.1.3 게시 전 확인

- [x] npm용과 GitHub Packages용 아카이브에서 README, MIT 라이선스, ESM 진입점, TypeScript 선언을 확인했습니다.
- [x] 최신 후보의 npm용·GitHub Packages용 tarball을 별도 빈 프로젝트에 `npm install`했습니다. 두 설치본 모두 TypeScript 6.0.3·7.0.2 타입 검사와 실제 Rust 계약 테스트 41개를 통과했습니다. [게시 전 설치본 재검증](#npm과-github-packages-게시-전-설치본-재검증)
- [x] 게시된 `v0.1.2`의 전체 오류 코드 매핑이 `v0.1.3`에서는 실패하고, `RESPONSE_TOO_LARGE`를 추가하면 두 후보 모두 컴파일됩니다. CI에서도 설치한 후보에 대해 두 매핑을 검사합니다. [업그레이드 안내](../README.md#v012에서-v013으로-업그레이드) · [업그레이드 타입 검사](../examples/rust/consumer/upgrade-types.ts)
- [x] 실제 Rust 서버에서 다른 값·같은 값·따옴표가 닫힌 뒤 이어지는 중복 헤더를 검출하고, 따옴표 안 쉼표와 이스케이프된 따옴표는 허용하는 것을 확인했습니다. [회귀 테스트](../examples/rust/consumer/request.test.ts)
- [x] `inside-next`의 기존 `GET /todos` 소비자에 v0.1.3 후보를 설치해 필드 추가·이름 변경과 TypeScript 타입을 확인했습니다. [소비자 검증 결과](#inside-next-get-todos-소비자-검증)
- [x] Windows·macOS·Linux의 9개 Node 조합에서 npm용 tarball 설치본의 타입을 TypeScript 6.0.3과 7.0.2로 확인했습니다. [타입 검사 CI 결과](#typescript-6과-7-설치본-ci-결과)
- [x] 게시 후 두 레지스트리에서 `v0.1.3`을 별도 프로젝트에 설치해 실제 Rust 계약 테스트를 다시 실행했습니다. [게시본 설치 검증](#v013-게시본-설치-검증)

### 중복 Content-Type 교차 플랫폼 결과

`70dd466`의 아홉 조합이 설치본 타입 검사와 실제 Rust 계약 테스트 40개를 각각 통과했습니다. macOS Node 22.18.0은 첫 실행에서 통과했습니다. macOS Node 26.8.1은 러너 배정 전에 취소된 첫 잡을 개별 재실행해 통과했습니다. 같은 라이브러리 코드의 문서 커밋에서도 Node 26.8.1이 통과했습니다. [최종 CI 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47848929146) · [macOS Node 22 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47848929146/job/146732109610) · [macOS Node 26 재실행 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47848929146/job/146745263416)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | CI 40개 통과 | CI 40개 통과 | CI 40개 통과 |
| macOS | CI 40개 통과 | CI 40개 통과 | CI 40개 통과 |
| Linux | CI 40개 통과 | CI 40개 통과 | CI 40개 통과 |

npm용과 GitHub Packages용 후보 tarball을 각각 설치한 로컬 검증도 40개씩 통과했습니다.

### Windows Node 22의 응답 본문 타임아웃 지연

Windows Node 22.18.0의 원래 실행에서 한도가 설정된 JSON 응답의 타임아웃 테스트가 303.226초 뒤 통과했습니다. 같은 라이브러리의 별도 실행에서는 1.003초에 통과했습니다. 원본 테스트는 오류 코드와 상태를 단언하며, 경과 시간과 내부 `cause`는 단언하지 않습니다. [원래 Windows 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47848929146/job/146732109695) · [동일 코드 Windows 재검증](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47850899369/job/146738988738)

Node 22.18.0의 내장 Undici 6.21.2에서는 가비지 컬렉션 뒤 복사된 요청으로 취소 신호가 전달되지 않을 수 있습니다. 이때 원래 신호는 만료되지만 본문 읽기가 계속되고, Undici의 기본 본문 타임아웃 300초가 뒤늦게 종료할 수 있습니다. 라이브러리는 이 시점에 이미 만료된 원래 신호를 보고 `TIMEOUT`으로 분류합니다. [Undici 이슈 #4068](https://github.com/nodejs/undici/issues/4068) · [상위 수정 #6070](https://github.com/nodejs/undici/pull/6070) · [Node 22.18.0의 본문 타임아웃 기본값](https://github.com/nodejs/node/blob/v22.18.0/deps/undici/undici.js#L7722-L7723)

macOS에서 같은 Node 버전과 실제 Rust 서버를 사용해 재현했습니다. 진단에서 Undici의 본문 한도를 1.75초로 줄였습니다. 원래 신호는 1.002초에 만료됐지만, 가비지 컬렉션을 강제로 실행하자 본문 읽기는 2.003초에 `UND_ERR_BODY_TIMEOUT`으로 종료됐습니다. 원래 신호를 `fetch()`에 직접 전달한 대조 실험은 1.002초에 종료됐습니다.

별도 Windows CI에서도 Node 22.18.0과 Undici 6.21.2의 기본 300초 본문 타임아웃으로 같은 현상을 재현했습니다. [Windows 진단 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47852441255/job/146744400475) · [진단 코드](https://github.com/IMHOJEONG/http-json-contract/blob/codex/windows-node22-timeout-probe/examples/rust/timeout-probe.mjs)

| Windows 진단 조건 | 원래 신호 만료 | 본문 읽기 종료 | 내부 오류 |
| --- | --- | --- | --- |
| 대조 실행 | 1.005초 | 1.008초 | `TimeoutError` |
| 가비지 컬렉션 유도 | 1.008초 | 303.084초 | `UND_ERR_BODY_TIMEOUT` |
| 가비지 컬렉션 유도 및 원래 신호를 `fetch()`에 직접 전달 | 1.001초 | 1.002초 | `TimeoutError` |

원래 303.226초 실행의 로그에는 내부 오류와 가비지 컬렉션 기록이 없습니다. 위 Windows 재현은 같은 지연을 일으키는 취소 전달 문제와 300초 본문 타임아웃 경로를 확인한 결과입니다.

#### 수정과 회귀 테스트

`fetch(request, { signal })`에 타임아웃용 원래 신호를 전달합니다. 회귀 테스트의 Rust 서버는 `200 OK` 헤더를 먼저 보내고 5초 뒤 JSON 본문을 보냅니다. 테스트는 본문을 기다리는 동안 GC를 강제하고, `timeoutMs: 1_000`에서 오류 코드가 `TIMEOUT`인지와 실제 경과 시간을 확인합니다. macOS Node 22.18.0에서 수정 전에는 약 5초 뒤 정상 응답이 도착해 테스트가 실패했습니다. 수정 후에는 GC 19회가 실행됐고 1.014초에 `TIMEOUT`을 반환했습니다. [GC 회귀 테스트](../examples/rust/consumer/request.test.ts)

수정 커밋의 9개 CI 조합에서 설치본 타입 검사와 실제 Rust 계약 테스트 40개가 각각 통과했습니다. 아래는 강제 GC 회귀 테스트의 실측값입니다. Windows Node 22.18.0에서는 GC 22회 후 1.004초에 `TIMEOUT`을 반환했습니다. macOS Node 22와 26은 첫 잡이 러너 배정 전에 취소돼 같은 커밋에서 재실행했습니다. [수정 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/fe4b451f6b0d9ca906e0c46af48ba1e4b2fa3d15) · [최종 CI 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47858400630) · [Windows Node 22 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47858400630/job/147176391018)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | 1.004초 · GC 22회 | 1.007초 · GC 22회 | 1.002초 · GC 22회 |
| macOS | 1.003초 · GC 24회 | 1.011초 · GC 24회 | 1.001초 · GC 24회 |
| Linux | 1.002초 · GC 24회 | 1.001초 · GC 24회 | 1.000초 · GC 24회 |

### 같은 경로의 실패 로그 CI 결과

`4394c00`의 아홉 CI 조합에서 실제 Rust 계약 테스트 41개가 각각 통과했습니다. 모든 잡의 로그에서 `GET /todos (compact)`와 `GET /todos (full)`이 따로 표시됐고, 두 오류는 쿼리 없는 경로와 동일한 `UNEXPECTED_STATUS`·HTTP 503을 기록했습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/4394c0042856de765accca214a2b541ca111334f) · [CI 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47977730530)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | 41개 통과 | 41개 통과 | 41개 통과 |
| macOS | 41개 통과 | 41개 통과 | 41개 통과 |
| Linux | 41개 통과 | 41개 통과 | 41개 통과 |

로컬 임시 복사본의 오류 경로에 쿼리를 넣어 검출 여부도 확인했습니다. 로그 검증이 실패를 보고했고, 바깥 리포트에는 쿼리 값을 포함하지 않았습니다. [로그 검증 테스트](../examples/rust/consumer/todos-diagnostics.test.ts)

### TypeScript 6과 7 설치본 CI 결과

`f70dba0`의 Windows·macOS·Linux CI 9개 잡에서 v0.1.3 후보를 tarball로 빌드해 임시 소비자 프로젝트에 설치했습니다. 각 잡에서 같은 설치본의 타입 선언과 업그레이드 예제를 DOM 타입 없이 TypeScript 6.0.3과 7.0.2로 검사해 총 18회 통과했습니다. 실제 Rust 계약 테스트도 잡마다 41개가 통과했습니다. 패키지 빌드에는 TypeScript 6.0.3을 사용하고 TypeScript 7.0.2는 CI의 임시 소비자에 설치합니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/f70dba0a518c0e7c5818d6dc4980c62f735feb7b) · [전체 CI 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186909239) | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186909190) | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186909063) |
| macOS | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186908711) | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186909061) | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186909111) |
| Linux | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186909035) | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186909211) | [두 버전 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47980060250/job/147186909185) |

### npm과 GitHub Packages 게시 전 설치본 재검증

2026-12-08에 후보 커밋 `3158d53`으로 두 tarball을 다시 만들었습니다. npm용은 `npm pack`을 사용했고, GitHub Packages용은 게시 워크플로의 스코프 패키지 준비 스크립트를 실행한 뒤 `npm pack`으로 묶었습니다. 각 tarball을 별도 임시 프로젝트에 `npm install`하고, 공개 패키지 이름으로 가져오는 소비자 코드와 업그레이드 예제를 DOM 없이 `--noEmit --strict --skipLibCheck false`로 검사했습니다. [후보 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/3158d53d1bcb179a34f044af583edc9378d38611) · [스코프 패키지 준비 스크립트](../scripts/pack-github-package.mjs)

| 설치한 패키지 | TypeScript 6.0.3 | TypeScript 7.0.2 | 실제 Rust 계약 테스트 |
| --- | --- | --- | --- |
| `http-json-contract@0.1.3` | 통과 | 통과 | 41개 통과, 실패 0개 |
| `@imhojeong/http-json-contract@0.1.3` | 통과 | 통과 | 41개 통과, 실패 0개 |

macOS arm64에서 Node 24.22.1, npm 11.19.1, Rust 1.96.0으로 검증했습니다. 각 설치본에서 MIT 라이선스, README, ESM 진입점, 타입 선언을 확인했습니다. 실제 Rust v1·v2 서버를 서로 다른 로컬 포트에서 띄워 구·신 버전 조합을 포함한 전체 계약 테스트를 실행했습니다. 게시 후에는 두 레지스트리에서 내려받은 설치본으로 다시 확인합니다. [이전 게시 전 검증](https://github.com/IMHOJEONG/http-json-contract/commit/7667b0f8642dacc0fdfc1b26215c27f0e971ced3) · [이전 Node 22·24 CI 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47781262187)

### inside-next GET /todos 소비자 검증

`inside-next`의 원격 `dev` 커밋 `9a7acbe`를 임시로 체크아웃했습니다. `http-json-contract`의 `aa9437e`에서 만든 `v0.1.3` tarball을 별도 소비자 프로젝트에 설치하고, 기존 Ky 1.14.2 파서와 PostgreSQL 17.6에 연결된 Rust 서버로 계약 테스트를 실행했습니다. [후보 패키지 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/aa9437e2e2bd3102b84547074dd0631056551395)

| 검증 | 결과 |
| --- | --- |
| `priority: 0` 추가 | 통과. Todo ID와 정렬 순서, 체크 상태와 토글 동작이 유지됨 |
| `completed`를 `is_completed`로 변경 | 검출. 완료된 Todo의 체크 상태가 `true`에서 `undefined`로, 다음 토글 값이 `false`에서 `true`로 바뀌는 것을 단언 |
| TypeScript 5.9.3 타입 검사 | 통과. `inside-next`의 락파일 버전으로 기존 Ky 파서, 계약 검사 코드, 설치한 후보의 타입 선언을 `--noEmit --strict`로 검사 |
| TypeScript 7.0.2 타입 검사 | 통과. 별도 임시 프로젝트에 TypeScript 7.0.2와 동일한 후보 tarball을 설치해 같은 범위와 옵션으로 검사 |

Node 24.22.1과 Rust 1.96.0에서 기존 계약 테스트 두 건이 모두 통과했습니다. 이름 변경 테스트는 호환성 검사가 예상한 오류를 검출했을 때 통과합니다.

## v0.1.3 게시본 설치 검증

2026-12-08에 PR #1의 머지 커밋 `aeb5012`를 기준으로 npm과 GitHub Packages에 게시했습니다. npm의 `latest`가 `0.1.3`인지와 레지스트리의 무결성 값이 게시에 사용한 아카이브와 일치하는지 확인했습니다. [머지 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/aeb501210c0f7e01b89decf11c0314222c90d18f) · [머지 후 CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47992815606)

| 레지스트리 | 별도 프로젝트에 설치한 패키지 | 실제 Rust 계약 테스트 |
| --- | --- | --- |
| npm | `http-json-contract@0.1.3` | macOS arm64, Node 24.22.1에서 41개 통과, 실패 0개. [npm 게시본](https://www.npmjs.com/package/http-json-contract/v/0.1.3) |
| GitHub Packages | `@imhojeong/http-json-contract@0.1.3` | GitHub Actions의 Ubuntu, Node 24.22.1에서 41개 통과, 실패 0개. [게시 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47992846126) · [설치·테스트 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/47993111299) |

## v0.1.4 변경과 검증

| 개선 | 검증 결과 |
| --- | --- |
| 선택형 스키마 연결과 필드 경로 | Zod와 Valibot에서 Rust의 필드 추가는 통과했습니다. 이름 변경과 불리언의 문자열 변경은 `PARSER_ERROR`와 `todos[1].completed`로 검출했습니다. 검증 실패 리포트에는 원본 파서 메시지, 본문, 인증 헤더, 쿼리 값을 복사하지 않습니다. [스키마 테스트](../examples/rust/consumer/schema.test.ts) |
| 구·신 버전 조합 | 한 검사 함수로 Rust v1·v2와 TypeScript v1·v2의 네 조합을 실행했습니다. 기존 지원 조합 세 개가 통과하고 Rust v1에서 필수 `theme`을 읽는 새 소비자만 실패했습니다. [조합 테스트](../examples/rust/consumer/version-compatibility.test.ts) |
| PATCH의 누락과 null | 실제 Rust 서버에서 `summary` 누락은 기존 값을 유지했고, `summary: null`은 값을 지웠습니다. [PATCH 테스트](../examples/rust/consumer/document-patch.test.ts) |
| 게시본 확인 자동화 | 두 레지스트리의 정확한 버전을 별도 프로젝트에 설치하는 읽기 전용 워크플로를 추가했습니다. 같은 실행 스크립트로 두 후보 tarball을 각각 `npm install`해 검증했습니다. [게시본 검증 워크플로](../.github/workflows/verify-published-packages.yml) |

macOS arm64, Node 24.22.1에서 npm용과 GitHub Packages용 후보 tarball 각각 TypeScript 6.0.3·7.0.2의 DOM 없는 타입 검사와 실제 Rust 계약 테스트 52개를 통과했습니다. macOS의 Node 26.8.1에서도 npm용 후보의 52개 계약 테스트와 두 타입 검사가 통과했습니다.

`inside-next` PR #5의 `60babbf`를 임시 체크아웃하고 v0.1.4 후보를 설치했습니다. PostgreSQL 17.6과 Rust 1.96.0으로 실행한 `GET /todos`에서 기존 Ky 동작 검사와 추가 스키마 검사 6개가 모두 통과했습니다. 필드 추가는 통과했고, 이름 변경은 `[0].completed`와 `[1].completed`, 문자열 변경은 `[1].completed`를 보고했습니다. TypeScript 5.9.3과 7.0.2도 통과했습니다. [기존 소비자 검증 기준 커밋](https://github.com/IMHOJEONG/inside-next/commit/60babbfbe6f9d555500d9ce7480125b21cb57bc4)

### v0.1.4 교차 플랫폼 CI 결과

첫 커밋 `703d318`의 Windows 세 잡은 Rust 테스트 전에 `ERR_PNPM_NO_OFFLINE_TARBALL`로 실패했습니다. 워크스페이스와 임시 npm 소비자 프로젝트가 다른 드라이브에 있어 pnpm 저장소가 달랐습니다. `e66cb43`에서 임시 프로젝트 설치를 `--prefer-offline`으로 바꿔 캐시에 없으면 고정 버전을 받을 수 있게 했습니다. 별도 빈 pnpm 저장소에서도 이 설치를 검증했습니다. [첫 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016186408) · [Windows 실패 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016186408/job/147305693294) · [수정 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/e66cb437824848d5d998596f4c36ed6f11fb03f4)

수정 커밋의 9개 잡에서 DOM 없는 TypeScript 6.0.3·7.0.2 타입 검사에 총 18회 통과했고, 실제 Rust 계약 테스트도 각 잡에서 52개 통과했습니다. 각 로그에서 스키마 검증, 구·신 버전 조합, PATCH의 누락과 `null` 검사를 확인했습니다. [수정 후 CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306940071) | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306939952) | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306939964) |
| macOS | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306939658) | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306940033) | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306939914) |
| Linux | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306940025) | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306939977) | [52개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48016568554/job/147306940066) |

같은 게시본 검증 스크립트로 공개 npm에서 `http-json-contract@0.1.3`을 다시 설치했습니다. 레지스트리와 버전을 확인했고, v0.1.3의 Rust 계약 테스트 41개와 두 TypeScript 타입 검사가 통과했습니다.

### 실패 로그와 필수 배포 조합

별도 `node --test` 프로세스에서 실제 Rust 응답의 스키마 오류와 파서 오류를 발생시켰습니다. 로그에는 두 테스트 이름, `PARSER_ERROR`, 서버, 스키마 오류의 `todos[1].completed`가 표시됐습니다. 합성 본문, 인증 헤더 값, 쿼리 값은 출력되지 않았습니다. [실패 예제](../examples/rust/consumer/schema-failure-example.ts) · [로그 검증](../examples/rust/consumer/ci-examples.test.ts)

서버 선배포에 필요한 조합만 검사하면 종료 코드 `0`이었습니다. 서버 단독 롤백을 필수로 지정하면 Rust v1과 TypeScript v2에서 `PARSER_ERROR`가 발생하고 종료 코드 `1`을 반환했습니다. [배포 정책 예제](../examples/rust/consumer/deployment-policy-example.ts)

macOS arm64의 Node 24.22.1에서 두 TypeScript 버전과 실제 Rust 계약 테스트 54개가 통과했습니다. 별도 임시 복사본에서 원본 예외를 출력하거나 필수 조합 실패를 성공으로 처리하도록 바꾸면, 두 회귀 테스트가 각각 실패하는 것도 확인했습니다.

### Content-Type, 실패 단계, 파서 대기 제한

| 개선 | 검증 결과 |
| --- | --- |
| `Content-Type` 매개변수 문법 | 값이 빠진 `charset`, 빈 할당 `charset=`, 따옴표가 닫힌 뒤의 잘못된 문자를 `UNEXPECTED_CONTENT_TYPE`으로 검출했습니다. 유효한 여러 매개변수, 빈 매개변수 구간, 따옴표 안 쉼표·세미콜론과 이스케이프된 따옴표는 통과했습니다. [HTTP 매개변수 규칙](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.6.6) |
| JSON 문법과 스키마 단계 | 깨진 JSON은 검증기 호출 전에 `PARSER_ERROR`와 `phase: "json"`으로 보고했습니다. 유효한 JSON에서 필드 계약이 깨지면 같은 코드와 `phase: "schema"`, 실패 경로를 보고했습니다. [스키마 테스트](../examples/rust/consumer/schema.test.ts) |
| 선택형 파서 대기 제한 | `parserTimeoutMs`를 넘으면 `TIMEOUT`과 `phase: "parser"`로 보고합니다. 먼저 끝난 파서 결과와 파서 오류, 네트워크 타임아웃의 구분, 타임아웃 뒤의 파서 거부를 확인했습니다. [요청 테스트](../examples/rust/consumer/request.test.ts) |

macOS arm64에서 Node 26.8.1의 후보와 Node 24.22.1의 npm용·GitHub Packages용 tarball 설치본이 모두 TypeScript 6.0.3·7.0.2 타입 검사와 실제 Rust 계약 테스트 63개를 통과했습니다. 첫 Node 24.22.1 실행에서 기존 강제 GC 타임아웃 테스트가 560.654초에 실패했습니다. 지연 원인은 확인하지 못했습니다. 두 tarball의 재실행에서는 GC 24회 후 1.001초에 각각 타임아웃을 반환했습니다.

### 추가 개선의 교차 플랫폼 CI 결과

`8b97f21`의 Windows·macOS·Linux 9개 조합에서 같은 후보 설치본을 TypeScript 6.0.3과 7.0.2로 검사해 총 18회 통과했습니다. 잡마다 실제 Rust 계약 테스트 63개가 통과했습니다. 실패 로그, 필수 배포 조합, 잘못된 `Content-Type` 매개변수, JSON과 스키마 단계 구분, 파서 대기 제한을 각 잡에서 확인했습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/8b97f2110e0ecf914f00de49e2faa3398d05cbda) · [CI 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/attempts/2)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551445247) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551359118) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551359865) |
| macOS | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551356654) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551356683) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551359245) |
| Linux | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551357157) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551358688) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/job/147551358960) |

첫 실행에서 macOS Node 22.18.0·24.22.1 잡 두 개가 10분 넘게 러너 배정을 기다렸습니다. 이미 통과한 7개 잡의 결과를 유지하고 대기 중인 두 잡을 취소해 같은 커밋에서 재실행했습니다. 재실행한 두 잡 모두 통과했습니다. 강제 GC 후 응답 본문 타임아웃은 9개 조합 모두 1.000~1.012초였습니다. [첫 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48085172396/attempts/1)

### 최종 후보의 inside-next 업그레이드 검증

`inside-next`의 `60babbf`를 임시 체크아웃했습니다. npm에 게시된 v0.1.3과 정확한 커밋 `8b97f21`에서 빌드한 v0.1.4 tarball을 별도 소비자 프로젝트에 설치했습니다. Node 24.22.1과 PostgreSQL 17.6에서 기존 Ky 파서로 같은 `GET /todos` 계약을 실행했습니다. [소비자 기준 커밋](https://github.com/IMHOJEONG/inside-next/commit/60babbfbe6f9d555500d9ce7480125b21cb57bc4) · [패키지 기준 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/8b97f2110e0ecf914f00de49e2faa3398d05cbda)

| 설치본 | TypeScript 5.9.3·7.0.2 | Rust 직접 요청 | 인증된 Rust API Gateway 경유 |
| --- | --- | --- | --- |
| 공개 npm v0.1.3 | 두 버전 통과 | 3개 통과 | 3개 통과 |
| 최종 v0.1.4 후보 | 두 버전 통과 | 3개 통과 | 3개 통과 |

각 요청 경로에서 `priority` 추가는 통과했고, `completed → is_completed`와 `false → "false"`는 기존 체크박스·토글 동작을 깨뜨리는 변경으로 검출됐습니다. 기준 응답과 세 변경 응답 모두 직접 요청과 게이트웨이의 JSON 본문이 동일했고, 각각 단일 `Content-Type: application/json`을 반환했습니다. 게이트웨이는 임시 복사본에서 로컬 포트와 테스트용 인증으로 실행했습니다. 게이트웨이 의존성 잠금 파일은 임시 빌드에서 생성했습니다.

### 게시 검증의 레지스트리 반영 지연 재현

초기 스크립트는 모의 레지스트리에서 첫 `E404`를 받은 뒤 종료했습니다. 게시본 설치 전 정확한 버전을 조회하도록 바꾸고, `E404`에만 최대 2분 동안 5초 간격의 재시도를 추가했습니다. 각 조회는 캐시를 재검증하며 npm 자체 조회 재시도를 끕니다. [게시본 설치 스크립트](../examples/rust/run.sh) · [버전 조회 스크립트](../scripts/wait-for-published-version.mjs)

| 로컬 레지스트리 응답 | Node 24.22.1·26.8.1의 실제 npm CLI 결과 |
| --- | --- |
| 첫 `404` 뒤 정확한 버전 표시 | 두 번째 조회 성공 |
| 스코프 패키지에서 이전 버전만 표시된 뒤 정확한 버전 표시 | 두 번째 조회 성공 |
| 정확한 버전에서 계속 `404` | 재시도 후 테스트의 3.2초 제한에 종료 |
| `401`, `403`, `500` | 각 상태에서 한 번만 조회하고 즉시 실패 |

공개 npm의 v0.1.3으로 실제 조회와 설치 경로도 확인했습니다. TypeScript 6.0.3·7.0.2와 Rust 계약 테스트 41개가 통과했습니다. [조회 테스트](../scripts/wait-for-published-version.test.mjs)

#### 레지스트리 재시도와 교차 플랫폼 CI

`debf031`의 Ubuntu Node 24.22.1 잡에서 모의 레지스트리에 실제 npm CLI를 연결한 테스트 6개가 통과했습니다. 첫 `404` 후 성공, 이전 스코프 버전에서 정확한 버전으로 전환, 반복 `404`의 제한 시간 종료, `401`·`403`·`500`의 즉시 실패를 확인했습니다. [레지스트리 테스트 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524176)

같은 커밋의 Windows·macOS·Linux 9개 잡은 DOM 없는 TypeScript 6.0.3·7.0.2 타입 검사 총 18회와 실제 Rust 계약 테스트 잡당 63개를 통과했습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/debf0315976dc790f9efb2fcf514297e8290f2ad) · [CI 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524158) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524060) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524089) |
| macOS | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524239) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524165) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240523808) |
| Linux | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524285) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524176) | [63개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48285945599/job/148240524275) |

### PR #3 게시 전 패키지 확인

검증 기준 커밋 `7b65690`에서 Windows·macOS·Linux 및 Node 22.18.0·24.22.1·26.8.1의 CI 9개 조합이 통과했습니다. 각 조합에서 TypeScript 6.0.3·7.0.2와 실제 Rust 계약 테스트 63개를, Ubuntu Node 24.22.1에서는 레지스트리 조회 테스트 6개도 확인했습니다. [검증 기준 커밋의 CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48289574594) · [레지스트리 조회 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48289574594/job/148253170535)

같은 커밋의 소스를 임시 디렉터리에서 빌드해 npm용과 GitHub Packages용 tarball을 각각 만들었습니다. 두 아카이브에는 공개 ESM 진입점과 타입 선언, README, MIT 라이선스 등 예상한 파일 9개가 들어 있습니다. 두 패키지의 실행 코드와 타입 선언은 동일하고 런타임 의존성이 없습니다. Node 24.22.1의 별도 프로젝트에 각각 설치한 뒤 TypeScript 6.0.3·7.0.2 타입 검사와 실제 Rust 계약 테스트 63개를 각각 통과했습니다.

## v0.1.4 게시본 검증

PR #3의 머지 커밋 `b8a0cc6`의 CI가 통과했고, 같은 소스로 두 레지스트리에 v0.1.4를 게시했습니다. npm의 `latest`가 `0.1.4`이고 레지스트리의 `dist.integrity`가 게시에 사용한 아카이브의 값과 일치하는지 확인했습니다. [머지 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/b8a0cc6d7b074dab4ac0626d8b065d7968222a2e) · [머지 후 CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48296607577)

두 게시본을 각각 별도 프로젝트에 정확한 버전으로 설치했습니다. TypeScript 타입 검사는 DOM 타입 없이 실행했고, 계약 테스트는 별도 주소에서 실행한 실제 Rust v1·v2 서버를 사용했습니다.

| 레지스트리 | 설치 패키지 | TypeScript | Rust 계약 테스트 | 실행 환경 |
| --- | --- | --- | --- | --- |
| npm | `http-json-contract@0.1.4` | 6.0.3·7.0.2 통과 | 63개 통과, 실패 0개 | macOS arm64의 Node 24.22.1, GitHub Actions. [npm 게시본](https://www.npmjs.com/package/http-json-contract/v/0.1.4) · [CI 검증 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48298240511/job/148332058756) |
| GitHub Packages | `@imhojeong/http-json-contract@0.1.4` | 6.0.3·7.0.2 통과 | 63개 통과, 실패 0개 | GitHub Actions. [게시 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48296671282) · [CI 검증 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48298240511/job/148332062019) |

첫 CI 실행에서 GitHub Packages 검증은 통과했습니다. npm 잡은 공개 조회에 v0.1.4가 표시되기 전에 `E404` 재시도 제한에 도달했습니다. 공개 조회를 확인한 뒤 같은 머지 커밋의 실패 잡을 다시 실행했고, 워크플로 전체가 통과했습니다. [첫 npm 검증 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48298240511/job/148283255338) · [재실행 결과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48298240511/attempts/2)

## v0.1.5 후보와 검증 순서

`inside-next`의 `dev`에 반영된 공개 npm v0.1.4에서 `priority` 추가, `completed` 이름 변경 검출, TypeScript 5.9.3·7.0.2를 확인했습니다. 아래는 머지 커밋 `f74a02c`를 기준으로 검토한 후속 작업입니다. [머지 커밋의 계약 테스트](https://github.com/IMHOJEONG/inside-next/actions/runs/48318113710/job/148352958345)

### inside-next에서 먼저 확인할 계약

| 우선순위 | 검증 대상 | 완료 기준 |
| --- | --- | --- |
| P0 | Next.js `/api/todos` → Rust Gateway → `todo-service`의 인증 실패 응답 | `codex/todo-auth-contract`에서 만료·잘못된 서명 요청의 빈 `401`이 Next.js에서 `500`으로 바뀌는 문제를 로컬 재현했습니다. 수정 후 유효한 인증은 `200` JSON, 쿠키 누락·만료·잘못된 서명은 `401` JSON을 반환했고 토큰 로그 검사도 통과했습니다. Gateway와 웹 프록시를 계약 워크플로의 변경 경로에 넣었습니다. [재현 기준 Next.js 라우트](https://github.com/IMHOJEONG/inside-next/blob/f74a02cce39a3d4d5635d7b07d7a83d9a38f0f37/apps/web-service/app/api/todos/route.ts#L20-L71) |
| P1 | `completed`의 불리언 계약 | 열린 PR #5를 최신 `dev`와 맞춘 뒤 공개 v0.1.4로 `false`가 유지되고 문자열 `"false"`가 실패하는지 확인합니다. 같은 검증에서 `null`과 필드 누락도 확인합니다. [PR #5](https://github.com/IMHOJEONG/inside-next/pull/5) |
| P1 | 생성·완료 변경 요청과 이후 조회 | 웹 경계에서 생성 후 `completed: false`를 확인하고, 같은 ID를 `true`에서 `false`로 되돌린 뒤 GET에서도 `false`를 읽는지 확인합니다. 존재하지 않는 ID의 응답도 고정합니다. 현재 Rust의 `RecordNotFound`는 공통 DB 오류로 분류되어 `500`으로 응답하는 코드 경로가 있습니다. [웹 요청 전달](https://github.com/IMHOJEONG/inside-next/blob/f74a02cce39a3d4d5635d7b07d7a83d9a38f0f37/apps/web-service/app/api/todos/route.ts#L75-L118) · [Rust 완료 처리](https://github.com/IMHOJEONG/inside-next/blob/f74a02cce39a3d4d5635d7b07d7a83d9a38f0f37/apps/todo-service/src/modules/todo/service.rs#L24-L39) |
| P2 | 목록 경계와 표시 필드 | 빈 목록은 `200`과 `[]`를 반환하고, 정상 목록은 문자열 `id`·`title` 및 기존 정렬을 유지하는지 확인합니다. 배열을 객체로 감싸거나 `title`이 `null`이면 기존 소비자 계약에서 실패해야 합니다. |

### 라이브러리 후보

| 우선순위 | 후보 | 완료 기준 |
| --- | --- | --- |
| P0 | 상태·본문 조합 예제 | 실제 Rust의 빈 `401`, 프록시의 JSON `401` 및 정상 JSON `200`을 검사합니다. 프록시가 빈 본문을 먼저 파싱하면 `500`이 발생하며 자식 테스트가 종료 코드 `1`을 반환하는지 확인합니다. [인증 계약 예제](../examples/rust/consumer/auth-proxy-example.ts) |
| P1 | 실패 리포트의 동적 경로 가리기 | `formatContractFailure()`에 선택형 `pathTemplate`을 추가했습니다. 프록시 실패 리포트는 `/api/todos/:id`와 기대·실제 상태를 표시하고, 출력에서 실제 ID·쿼리 값·테스트 토큰이 빠지는지 확인합니다. [실패 리포트 구현](../src/index.ts) · [로그 검증](../examples/rust/consumer/ci-examples.test.ts) |
| P2 | 필수 배포 조합 실패의 요약 | `runContractMatrix()`의 결과에 호출자가 선택한 필수 조합만 검사하는 방식을 검토합니다. 필수 조합 누락·실패를 구분하고, 실패 요약에 원본 예외를 넣지 않는지 확인합니다. 기존 예제로 충분하면 공개 API는 유지합니다. [기존 배포 정책 예제](../examples/rust/consumer/deployment-policy-example.ts) |

v0.1.4에서는 합성 Fetch 응답으로 빈 `401`과 JSON `404` 검사를 확인했습니다. v0.1.5의 프록시 예제는 실제 HTTP 통신으로 같은 본문 규칙을 확인합니다.

macOS의 Node.js 24.22.1과 26.8.1에서 v0.1.5 후보 아카이브를 각각 임시 프로젝트에 설치했습니다. 두 실행 모두 DOM 타입 없이 TypeScript 6.0.3·7.0.2 타입 검사와 Rust 예제 테스트 64개를 통과했습니다. 정상 프록시의 자식 테스트는 종료 코드 `0`, 빈 `401`을 `500`으로 바꾼 프록시는 종료 코드 `1`이었습니다. 실패 출력에 `UNEXPECTED_STATUS`, `/api/todos/:id`, `expectedStatus: 401`, `status: 500`이 있었고 실제 ID·쿼리 값·테스트 토큰은 없었습니다. [실행 스크립트](../examples/rust/run.sh) · [회귀 검증](../examples/rust/consumer/ci-examples.test.ts)

### v0.1.5 교차 플랫폼 CI

[PR #5](https://github.com/IMHOJEONG/http-json-contract/pull/5)의 소스 커밋 `f1a5024`에서 Windows·macOS·Linux와 Node.js 22.18.0·24.22.1·26.8.1의 9개 조합이 모두 통과했습니다. 각 잡의 로그에서 v0.1.5 후보 설치본의 DOM 없는 TypeScript 6.0.3·7.0.2 타입 검사와 실제 Rust 서버를 사용하는 테스트 64개 통과, 실패 0개를 확인했습니다. 프록시가 빈 `401`을 `500`으로 바꾸는 회귀와 실패 로그의 요청 값 제거 검사도 9개 잡에서 통과했습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/f1a50244e238c66814bdd91bb0b4b257d35bf5ee) · [워크플로 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562865) | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562665) | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562772) |
| macOS | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562231) | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562671) | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562714) |
| Linux | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562683) | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562824) | [64개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48481988554/job/148931562699) |

### v0.1.5 게시 전 tarball 설치 검증

PR #5의 커밋 `5e321ca`를 임시 디렉터리에 풀어 macOS arm64에서 Node.js 24.22.1, npm 11.19.1, Rust 1.96.0으로 검증했습니다. npm용은 `npm pack`으로 만들었고 GitHub Packages용은 게시 워크플로의 스코프 패키징 스크립트로 준비한 뒤 `npm pack`으로 만들었습니다. 두 아카이브의 ESM 코드, 타입 선언, README, MIT 라이선스가 각각 일치했고, 매니페스트에서 이름·버전·공개 진입점과 런타임 의존성 0개를 확인했습니다. [검증 기준 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/5e321ca768d82f750b36ab9940c0bf42a9c4afde) · [스코프 패키징 스크립트](../scripts/pack-github-package.mjs)

| 게시 대상 | 별도 프로젝트에 설치한 tarball | DOM 없는 타입 검사 | 실제 Rust 계약 테스트 |
| --- | --- | --- | --- |
| npm | `http-json-contract@0.1.5` | TypeScript 6.0.3·7.0.2 모두 통과 | 64개 통과, 실패 0개 |
| GitHub Packages | `@imhojeong/http-json-contract@0.1.5` | TypeScript 6.0.3·7.0.2 모두 통과 | 64개 통과, 실패 0개 |

두 임시 프로젝트에서 각각 `npm install`을 실행하고 잠금 파일에서 설치된 패키지 이름과 버전을 확인했습니다. 각 테스트는 별도 주소의 실제 Rust v1·v2 서버를 띄웠고, 프록시가 빈 `401`을 `500`으로 바꾸는 회귀 검출과 로그의 요청 값 제거 검사도 두 설치본에서 통과했습니다. [설치 및 실행 스크립트](../examples/rust/run.sh) · [프록시 회귀 검사](../examples/rust/consumer/ci-examples.test.ts)

### v0.1.5 게시 전 추가 조사

커밋 `5e321ca`의 npm용 tarball을 별도 프로젝트에 설치하고, 합성 데이터만 반환하는 Rust 1.96.0 서버로 추가 검증했습니다. macOS arm64의 Node.js 24.22.1과 26.8.1에서 같은 결과를 확인했습니다.

| 우선순위 | 재현 결과 | 개선 후보와 완료 기준 |
| --- | --- | --- |
| P0 | `pathTemplate`으로 요청 ID와 쿼리를 가려도 Zod·Valibot의 `record` 검사에서 응답 객체의 동적 키가 `fieldPaths`에 남았습니다. | 리포트에서 `fieldPaths`를 생략하는 선택 옵션을 검토합니다. 임시 설치본에서는 두 검증기 모두 동적 키가 빠지고 코드·상태·경로 템플릿이 유지됐습니다. 공개 API와 타입 선언 검증은 구현 단계에서 진행합니다. [리포트 구현](../src/index.ts) · [Standard Schema의 오류 경로](https://standardschema.dev/#standard-schema) |
| P1 | Fetch 계측이 `Response.clone()`으로 읽지 않는 복제본을 보관하고 Rust 응답 본문이 끝나지 않으면, 상태·콘텐츠 타입·비어 있지 않은 본문 오류의 반환이 `timeoutMs` 500ms까지 지연됐습니다. 네이티브 Fetch에서는 같은 오류를 1~4ms에 반환했습니다. | 계약 위반을 확인한 뒤 스트림 취소를 시작하고 완료를 기다리는 단계를 분리합니다. 임시 설치본에서는 복제 응답도 같은 오류 코드로 1~2ms에 반환했습니다. 구현 단계에서 종료되지 않는 본문과 스트림 정리도 회귀 테스트로 확인합니다. [응답 처리](../src/index.ts) |
| P1 | Rust의 서로 다른 `u64` 두 값 `9007199254740992`, `9007199254740993`이 `JSON.parse()`와 Zod `z.number()`를 거치면 같은 숫자가 됐습니다. `z.int()`는 해당 값을 거부했고, 문자열 ID는 둘을 구분했습니다. | Rust의 큰 숫자 ID를 문자열로 직렬화하고 TypeScript에서 문자열로 검증하는 예제를 추가합니다. 숫자 계약을 요구하는 경우 안전 정수 검사가 잘못된 입력을 검출하는지도 확인합니다. [JSON 숫자 정밀도 기준](https://www.rfc-editor.org/rfc/rfc8259.html#section-6) |
| P2 | `runContractMatrix()`에서 같은 서버 이름을 두 번 사용하면 동일한 서버·소비자 이름 조합에 성공과 실패가 모두 기록됐습니다. | 필수 조합을 검사하거나 요약하기 전에 각 축의 이름 중복을 검출하는 방안을 검토합니다. [조합 실행 구현](../src/matrix.ts) |

기존 API로 `307`과 `Location`, 조건부 `304`와 `ETag`도 확인했습니다. `307` 응답에서는 대상 URL로 이동하기 전 상태가 관찰됐습니다. 이 조사에서는 수정안을 임시 설치본에서 확인했습니다.

### v0.1.5 동적 키 숨김과 스트림 취소 회귀 검증

- `formatContractFailure()`에 `includeFieldPaths: false`를 추가해 포맷된 리포트의 스키마 필드 경로를 생략할 수 있게 했습니다. 실제 Rust 응답에서 Zod·Valibot의 `record` 검사가 기본 리포트에 동적 키를 남기는 것을 확인한 뒤, 두 검증기의 자식 테스트 출력에서 동적 키와 `fieldPaths`가 빠지고 `PARSER_ERROR`, 상태 `200`, `schema` 단계, 경로 템플릿이 표시되는지 확인했습니다. [로그 검증](../examples/rust/consumer/ci-examples.test.ts)
- `UNEXPECTED_STATUS`, `UNEXPECTED_CONTENT_TYPE`, `UNEXPECTED_RESPONSE_BODY`가 확인되면 스트림 취소를 시작하고 오류를 반환합니다. 완료되지 않는 실제 Rust 응답을 복제한 뒤 복제본을 읽지 않은 상태에서 세 오류가 요청 타임아웃 전에 반환됐습니다. 두 스트림의 취소도 타임아웃 전에 완료됐습니다. [복제 응답 회귀 테스트](../examples/rust/consumer/response-cancellation.test.ts)
- macOS arm64의 Node.js 24.22.1 npm용 설치본과 Node.js 26.8.1 GitHub Packages용 스코프 설치본에서 DOM 없는 TypeScript 6.0.3·7.0.2 검사와 실제 Rust 테스트 67개가 각각 통과했습니다. 새 타입 선언과 테스트에 수정 전 런타임을 연결한 임시 스코프 패키지에서는 로그 검증 1개와 복제 응답 검증 3개가 예상대로 실패했습니다. [설치 및 실행 스크립트](../examples/rust/run.sh)

#### P0·P1 반영 후 교차 플랫폼 CI

[PR #5](https://github.com/IMHOJEONG/http-json-contract/pull/5)의 `6b54a02`에서 Windows·macOS·Linux와 Node.js 22.18.0·24.22.1·26.8.1의 9개 조합이 통과했습니다. 각 잡의 로그에서 v0.1.5 설치본의 DOM 없는 TypeScript 6.0.3·7.0.2 타입 검사와 실제 Rust 테스트 67개 통과, 실패 0개를 확인했습니다. Zod·Valibot 실패 로그의 동적 키 제거와 복제 응답의 상태·콘텐츠 타입·본문 오류가 타임아웃 전에 반환되는 세 회귀 검사도 각 잡에서 통과했습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/6b54a023146e344663e40491f4c77f53387b725f) · [워크플로 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238337) | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238483) | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238028) |
| macOS | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238395) | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238264) | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238410) |
| Linux | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238341) | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238203) | [67개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48484898473/job/148941238330) |

### v0.1.5 Rust 큰 정수 ID 계약 검증

Rust 예제는 같은 `u64` ID 세 개를 `/documents/ids`에서는 `to_string()`으로 직렬화하고, `/documents/ids/numeric`에서는 JSON 숫자로 직렬화합니다. 숫자 응답의 원문에는 세 값이 구분됐지만 `JSON.parse()`와 Zod `z.number()`를 거치자 `9007199254740992`와 `9007199254740993`이 같은 값이 됐습니다. `z.int().nonnegative()`의 스키마 검사에서는 이 두 값의 경로 `[1].id`와 `[2].id`를 검출했습니다. 십진수 문자열 스키마는 문자열 ID 세 개를 그대로 읽었고, 같은 ID를 숫자로 보내는 경우에는 `PARSER_ERROR`를 반환했습니다. [ID 계약 테스트](../examples/rust/consumer/document-ids.test.ts) · [사용 예제](../README.md#rust의-큰-정수-id-검증)

macOS arm64에서 Node.js 24.22.1과 26.8.1로 후보 tarball을 각각 설치했습니다. 두 환경에서 DOM 타입 없이 TypeScript 6.0.3·7.0.2 검사와 실제 Rust 테스트 70개가 모두 통과했습니다. 새 ID 계약 테스트는 3개입니다.

### v0.1.5 배포 조합 이름 중복 검증

`runContractMatrix()`에서 서버 목록과 소비자 목록의 이름을 각각 검사합니다. 같은 목록 안에 중복이 있으면 `TypeError`를 반환하며 `check` 호출 횟수는 0입니다. 서버 목록의 `v1`과 소비자 목록의 `v1`처럼 서로 다른 목록에서 같은 이름을 사용하면 네 조합을 순서대로 실행합니다. 수정 전 설치본에서 서버·소비자 이름 중복 테스트가 각각 실패하는 것을 확인했습니다. [조합 실행 구현](../src/matrix.ts) · [조합 테스트](../examples/rust/consumer/version-compatibility.test.ts)

macOS arm64의 Node.js 24.22.1과 26.8.1에 수정한 후보 tarball을 각각 설치했습니다. 두 환경에서 DOM 없는 TypeScript 6.0.3·7.0.2 검사와 실제 Rust 서버를 포함한 예제 테스트 73개가 모두 통과했습니다. 기존 Rust·TypeScript 구·신 배포 조합과 필수 조합 실패 검증도 통과했습니다. [필수 조합 CI 예제](../examples/rust/consumer/ci-examples.test.ts)

### v0.1.5 최종 소스의 CI와 게시 전 설치 검증

[PR #5](https://github.com/IMHOJEONG/http-json-contract/pull/5)의 소스 커밋 `6d213c2`에서 Windows·macOS·Linux와 Node.js 22.18.0·24.22.1·26.8.1의 9개 조합이 통과했습니다. 모든 잡에서 DOM 타입 없이 TypeScript 6.0.3·7.0.2 검사와 실제 Rust 서버를 포함한 예제 테스트 73개 통과, 실패 0개를 확인했습니다. 큰 `u64` ID 검증과 배포 조합 이름 중복 회귀도 통과했습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/6d213c284a04300956bb588cc30d2d06c9ab5c1f) · [워크플로 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352)

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237824) | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237731) | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237874) |
| macOS | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237481) | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237641) | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237257) |
| Linux | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237814) | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237563) | [73개 통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48504914352/job/149008237652) |

같은 소스를 macOS arm64의 Node.js 24.22.1과 Rust 1.96.0에서 다시 빌드했습니다. npm tarball과 GitHub Packages용 스코프 tarball을 별도 프로젝트에 각각 `npm install`했습니다. 각 아카이브의 9개 파일을 검사했고, ESM 코드·타입 선언·README·MIT 라이선스 내용이 두 아카이브에서 일치했습니다. [스코프 패키징](../scripts/pack-github-package.mjs) · [설치 검증](../examples/rust/run.sh)

| 게시 대상 | 설치 이름과 버전 | TypeScript 6.0.3·7.0.2 | Rust 예제 테스트 |
| --- | --- | --- | --- |
| npm | `http-json-contract@0.1.5` | 모두 통과 | 73개 통과, 실패 0개 |
| GitHub Packages | `@imhojeong/http-json-contract@0.1.5` | 모두 통과 | 73개 통과, 실패 0개 |

## v0.1.6 후보 검증

v0.1.5의 PR #5 최종 커밋 `e4122dc`에서 다음 버전용 로컬 브랜치를 분기했습니다.

| 우선순위 | 개선 | 검증 결과 |
| --- | --- | --- |
| P0 | 요청 시나리오 | `runContractScenario()`로 테스트 이름, 기대 상태, 본문 형태, 파서와 리포트 옵션을 선언합니다. 프록시가 빈 `401`을 `500`으로 바꾸는 경우와 인증 성공 요청에 `401`을 반환하는 경우가 각각 해당 시나리오의 실패로 기록됐습니다. 실제 요청 ID·쿼리·인증 값은 출력에서 빠졌습니다. [프록시 시나리오](../examples/rust/consumer/auth-proxy-example.ts) · [CI 예제 검증](../examples/rust/consumer/ci-examples.test.ts) |
| P1 | 필수 배포 조합 | `checkRequiredContractPairs()`가 필수 조합의 `missing`과 `failed`를 구분합니다. 선택 조합의 실패는 결과에서 제외했고, 필수 조합 실패에는 포맷된 진단 필드가 들어갔습니다. [배포 정책 예제](../examples/rust/consumer/deployment-policy-example.ts) · [조합 회귀 테스트](../examples/rust/consumer/version-compatibility.test.ts) |
| P1 | 스키마 경로 허용 목록 | `allowedFieldPaths`가 정확한 경로와 `[*]`로 일반화한 배열 경로를 지원합니다. Zod·Valibot 로그에서 동적 객체 키는 빠지고 허용된 `todos[*].completed`만 한 번 표시됐습니다. 빈 결과와 `includeFieldPaths: false`의 우선 적용도 검증했습니다. [실패 예제](../examples/rust/consumer/schema-failure-example.ts) · [스키마 테스트](../examples/rust/consumer/schema.test.ts) |
| P2 | 호출자 요청 취소 | `signal`을 넘겨 요청 전·헤더 대기 중·응답 본문 읽기 중 취소를 확인했습니다. 호출자 취소는 `REQUEST_FAILED`와 `aborted: true`, 클라이언트 제한 시간 초과는 `TIMEOUT`으로 기록됐습니다. JSON 읽기, 바이트 제한이 있는 읽기, 빈 본문 검사에서 각각 검증했습니다. [취소 회귀 테스트](../examples/rust/consumer/response-cancellation.test.ts) |

macOS arm64에서 npm용 후보를 Node.js 22.18.0·24.22.1·26.8.1에 각각 설치했고, GitHub Packages용 스코프 후보는 Node.js 24.22.1에서 별도 설치했습니다. 네 환경에서 DOM 타입 없는 TypeScript 6.0.3·7.0.2 검사와 Rust 서버를 포함한 테스트 81개가 모두 통과했습니다.

### v0.1.6 경계 조건 추가 검증

경계 테스트를 기존 후보에 먼저 실행해 93개 중 10개가 실패하는 것을 확인했습니다. 다음 동작을 수정하고 테스트를 추가했습니다.

- JavaScript에서 시나리오 상태 코드를 생략하거나 유효하지 않은 상태·본문 형태·파서를 지정하면 요청 전에 `TypeError`로 거부합니다. 8가지 입력에서 Fetch 호출 횟수가 0인지 확인했습니다. [시나리오 회귀 테스트](../examples/rust/consumer/scenario.test.ts)
- 필수 배포 조합 결과가 중복되면 `kind: "ambiguous"`로 보고합니다. 성공과 실패의 입력 순서를 뒤집은 경우와 성공 결과만 두 번 들어온 경우를 각각 확인했습니다. [배포 조합 테스트](../examples/rust/consumer/version-compatibility.test.ts)
- 필드 경로의 `[*]`는 지정한 위치의 숫자 인덱스에만 일치합니다. `teams[0].todos[*].completed`는 해당 경로만 남기고, 하이픈이 있는 동적 키와 숫자처럼 보이는 문자열 객체 키는 허용된 인덱스로 보고하지 않습니다. [스키마 테스트](../examples/rust/consumer/schema.test.ts)
- 이미 취소된 요청은 `toJSON()`과 Fetch를 호출하기 전에 중단합니다. Node.js 26.8.1에서 `AbortSignal.any()`의 중단 상태를 읽은 뒤 두 신호를 연달아 취소하면 나중 원인이 관찰되는 경우도 재현했습니다. 최초 취소 이벤트의 출처를 기록하도록 수정한 뒤, 타임아웃 우선·호출자 취소 우선을 서로 다른 이유 객체와 같은 이유 객체로 각각 확인했습니다. [취소 회귀 테스트](../examples/rust/consumer/response-cancellation.test.ts)

macOS arm64의 Node.js 22.18.0·24.22.1·26.8.1 npm용 설치본과 Node.js 24.22.1 GitHub Packages용 스코프 설치본에서 TypeScript 6.0.3·7.0.2와 실제 Rust 서버를 포함한 테스트 95개가 각각 통과했습니다. 첫 Node.js 26 재검증에서 기존 강제 GC 타임아웃 검사가 190.502초로 지연된 원인은 확인하지 못했습니다. 유휴 절전을 방지한 재실행에서는 네 환경 모두 강제 GC 24회 후 1.001~1.002초에 타임아웃을 반환했습니다.

### v0.1.6 PR의 교차 플랫폼 CI와 강제 GC 검증

[PR #6](https://github.com/IMHOJEONG/http-json-contract/pull/6)의 소스 커밋 `e7e12b0`에서 9개 잡 모두 DOM 타입 없는 TypeScript 6.0.3·7.0.2 설치본 타입 검사와 실제 Rust 서버를 포함한 테스트 95개를 통과했습니다. 실패와 건너뛴 테스트는 각각 0개였습니다. Linux Node.js 24 잡의 별도 레지스트리 테스트도 6개 통과했습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/e7e12b01f0082204931e81e490f72dd1dfe0b30b) · [CI 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398)

각 잡은 Rust 서버가 응답 헤더를 보낸 뒤 본문을 기다리는 동안 GC를 강제로 실행하고 1초 타임아웃을 측정했습니다.

| 운영체제 | Node.js 22.18.0 | Node.js 24.22.1 | Node.js 26.8.1 |
| --- | --- | --- | --- |
| Windows | [1,004 ms · 22회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007008173) | [1,001 ms · 22회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007008209) | [1,010 ms · 21회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007007608) |
| macOS | [1,002 ms · 24회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007008044) | [1,003 ms · 24회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007007054) | [1,002 ms · 23회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007008245) |
| Linux | [1,001 ms · 24회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007007465) | [1,000 ms · 24회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007008171) | [1,000 ms · 24회](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48791936398/job/150007008285) |

Node.js 26의 세 CI 잡에서 로컬의 190.502초 지연은 재현되지 않았습니다. macOS의 Node.js 26.8.1에서 호출자 신호를 추가한 별도 확인도 3회 수행했습니다. 호출자 신호를 활성 상태로 둔 채 실제 Rust 응답 본문을 기다렸을 때 GC 24회 후 각각 1,007 ms, 1,001 ms, 1,001 ms에 `TIMEOUT`을 반환했습니다. [CI의 GC 회귀 테스트](../examples/rust/consumer/request.test.ts)

### v0.1.6 후속 개선과 회귀 검증

| 우선순위 | 변경 | 검증 |
| --- | --- | --- |
| P0 | 필수 배포 조합을 판정하기 전에 입력 결과의 `ok`가 불리언인지 검사합니다. | JSON에서 복원한 `true`는 성공, `false`는 `failed`입니다. 문자열 `"false"`, 숫자 `0`, `null`, 누락된 값은 `TypeError`로 거부합니다. [필수 조합 회귀 테스트](../examples/rust/consumer/version-compatibility.test.ts) |
| P1 | `runContractScenario()`의 `expectedResponseHeaders`로 JSON과 빈 응답의 헤더를 검사합니다. | Rust의 `201` JSON과 `HEAD`가 기대 헤더를 보내면 통과합니다. `Location` 누락과 값 변경은 각각 `MISSING_RESPONSE_HEADER`, `UNEXPECTED_RESPONSE_HEADER`로 구분하고, 시나리오 오류에는 실제 값·기대 값·요청 쿼리가 들어가지 않습니다. 잘못된 헤더 설정은 요청 전에 거부합니다. 기존 `JsonContractErrorCode`를 빠짐없이 처리하는 소비자의 타입 검사도 유지했습니다. [시나리오 회귀 테스트](../examples/rust/consumer/scenario.test.ts) |
| P1 | 응답을 다 읽은 뒤에도 호출자 신호로 파서 결과 대기를 취소할 수 있습니다. | `REQUEST_FAILED`, `aborted: true`, `phase: "parser"`를 확인했습니다. 취소 뒤 파서의 늦은 성공·실패, 별도 파서 제한 시간, 본문 읽기 제한과의 분리도 확인했습니다. [파서 취소 회귀 테스트](../examples/rust/consumer/response-cancellation.test.ts) |
| P2 | 강제 GC 타임아웃 검사를 전송 제한 신호 단독과 활성 호출자 신호가 함께 있는 경우에 각각 실행합니다. | 실제 Rust 서버가 헤더를 먼저 보내고 본문을 지연할 때 두 경우 모두 `200`을 받은 상태로 1초 부근에 `TIMEOUT`을 반환하는지 확인합니다. [강제 GC 회귀 테스트](../examples/rust/consumer/request.test.ts) |

### v0.1.6 후속 개선의 9개 CI 결과

[PR #6](https://github.com/IMHOJEONG/http-json-contract/pull/6)의 소스 커밋 `86fe8df`에서 Windows·macOS·Linux와 Node.js 22.18.0·24.22.1·26.8.1의 9개 조합이 모두 통과했습니다. 각 잡에서 실제 Rust 서버 두 개를 띄웠고, 예제 테스트 110개가 통과했습니다. 실패와 건너뛴 테스트는 각각 0개였습니다. DOM 타입 없이 설치된 패키지의 선언을 TypeScript 6.0.3·7.0.2로 각각 검사했습니다. [검증 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/86fe8df7b52132f7a27a384757ea57b5e31b6513) · [CI 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808)

각 셀은 전송 타임아웃 신호만 사용한 경우와 활성 호출자 신호를 추가한 경우의 순서로 경과 시간과 강제 GC 횟수를 보여 줍니다. 두 경우 모두 본문을 읽는 중 `TIMEOUT`을 반환했습니다.

| 운영체제 | Node.js 22.18.0 | Node.js 24.22.1 | Node.js 26.8.1 |
| --- | --- | --- | --- |
| Windows | [1004 ms (22회) / 1009 ms (22회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036799882) | [1012 ms (21회) / 1013 ms (22회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036799832) | [1002 ms (21회) / 1019 ms (23회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036799861) |
| macOS | [1001 ms (24회) / 1002 ms (24회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036800660) | [1008 ms (24회) / 1004 ms (23회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036799880) | [1003 ms (24회) / 1003 ms (23회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036799670) |
| Linux | [1001 ms (24회) / 1001 ms (24회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036799803) | [1000 ms (24회) / 1001 ms (24회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036800022) | [1000 ms (24회) / 1002 ms (24회)](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48800469808/job/150036799377) |

Node.js 26의 복합 신호 검사에서는 Windows 1,019 ms, macOS 1,003 ms, Linux 1,002 ms를 기록했습니다. 앞서 로컬에서 관측한 190.502초 지연은 이번 실행에서 재현되지 않았습니다.

### v0.1.6 게시 전 tarball 설치 검증

2026-12-11에 [PR #6의 후보 커밋 `54a68cb`](https://github.com/IMHOJEONG/http-json-contract/commit/54a68cb0e8da8f5d70895861f86792d442448c26)를 macOS arm64에서 검증했습니다. Node.js 24.22.1, npm 11.19.1, Rust 1.96.0을 사용했습니다. npm용은 `npm pack --ignore-scripts`로 만들었고, GitHub Packages용은 게시 워크플로의 스코프 패키징 스크립트로 준비한 뒤 같은 명령으로 묶었습니다. [스코프 패키징 스크립트](../scripts/pack-github-package.mjs)

두 tarball은 각각 파일 9개를 포함했습니다. ESM 코드·타입 선언·README·MIT 라이선스는 바이트 단위로 일치했습니다. 매니페스트에서는 패키지 이름과 GitHub Packages의 게시 레지스트리 설정만 달랐고, 버전 `0.1.6`, 공개 ESM·타입 진입점, 런타임 의존성 0개를 확인했습니다.

각 tarball을 서로 다른 임시 프로젝트에 `npm install`하고 잠금 파일에서 설치 이름과 버전을 확인했습니다. 각 패키지 이름으로 가져온 소비자 예제를 DOM 타입 없이 검사한 뒤 실제 Rust v1·v2 서버를 별도 포트에서 띄워 실행했습니다. [설치 및 테스트 절차](../examples/rust/run.sh)

| 게시 대상 | 설치한 후보 | TypeScript 6.0.3·7.0.2 | 실제 Rust 서버 계약 테스트 | 강제 GC 타임아웃 (전송 신호 단독 / 활성 호출자 신호 추가) |
| --- | --- | --- | --- | --- |
| npm | `http-json-contract@0.1.6` | 모두 통과 | 110개 통과, 실패·건너뜀 0개 | 1,001 ms / 1,002 ms |
| GitHub Packages | `@imhojeong/http-json-contract@0.1.6` | 모두 통과 | 110개 통과, 실패·건너뜀 0개 | 1,003 ms / 1,001 ms |

두 GC 검사 모두 각 실행에서 강제 GC 24회 뒤 `TIMEOUT`을 반환했습니다. 위 결과는 로컬 tarball 설치 기준입니다.

### v0.1.6 게시본 설치 검증

2026-12-12에 [PR #6](https://github.com/IMHOJEONG/http-json-contract/pull/6)을 `main`에 머지했습니다. 머지 커밋 `ea2de45`의 파일은 게시 전 검증한 PR 커밋 `3d8af06`과 일치합니다. [머지 커밋](https://github.com/IMHOJEONG/http-json-contract/commit/ea2de451d3a56e8428a280968d36d10481d6e15b)

머지 커밋의 교차 플랫폼 CI 9개 조합도 모두 통과했습니다. 러너 배정을 기다리다가 취소된 macOS Node.js 22 잡은 같은 커밋에서 재실행해 통과했습니다. [main CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48810673573)

| 게시 대상 | 정확한 버전 | 게시본 설치 및 검증 |
| --- | --- | --- |
| npm | `http-json-contract@0.1.6` | 공개 npm에서 별도 프로젝트에 설치했습니다. Node.js 24.22.1에서 DOM 타입 없는 TypeScript 6.0.3·7.0.2 검사와 실제 Rust 서버 계약 테스트 110개를 통과했습니다. macOS arm64와 GitHub Actions의 Linux에서 각각 실패·건너뜀 0개를 확인했습니다. [npm 게시본](https://www.npmjs.com/package/http-json-contract/v/0.1.6) · [설치 검증 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48811312070/job/150480672286) |
| GitHub Packages | `@imhojeong/http-json-contract@0.1.6` | 레지스트리에서 별도 프로젝트에 설치했습니다. Node.js 24.22.1에서 DOM 타입 없는 TypeScript 6.0.3·7.0.2 검사와 실제 Rust 서버 계약 테스트 110개를 통과했습니다. 실패와 건너뛴 테스트는 0개였습니다. [게시 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48810900486) · [설치 검증 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/48811312070/job/150075127686) |

npm CLI 로그인과 게시용 2단계 인증을 거친 뒤 npm의 `latest` 태그가 `0.1.6`을 가리키는지 확인했습니다. 레지스트리 메타데이터의 SHA-512 무결성 값도 `main`에서 만든 게시용 tarball과 일치했습니다. 게시 직후 정확한 버전 조회가 `404`를 반환했으며, 설치 스크립트의 재시도 범위 안에서 공개 npm 설치를 완료했습니다.

## v0.1.7 후보와 실제 웹 경계 계약

| 우선순위 | 적용한 변경 | 확인하는 계약 |
| --- | --- | --- |
| P0 | `inside-next`의 Todo 워크플로에 실제 웹 인증 경로를 추가합니다. | 유효한 쿠키는 `200` JSON이고, 쿠키 누락·만료·잘못된 서명은 `401` JSON입니다. Next.js가 Gateway의 빈 `401`을 본문 파싱 전에 처리하고 테스트 토큰을 로그에 남기지 않는지 확인합니다. |
| P1 | JSON 시나리오에 파서 결과 타입을 추론하는 `assertResponse`를 추가합니다. | Rust가 `priority`를 추가해도 통과하고, `completed` 이름 변경·문자열·`null`·누락은 JSON 파싱 후 동작 단언에서 검출합니다. 비동기 단언도 기다립니다. [응답 단언 회귀 테스트](../examples/rust/consumer/scenario.test.ts) |
| P1 | `inside-next`의 실제 웹 경로에 생성·상태 변경·재조회 계약을 추가합니다. | 같은 Todo가 생성 직후 `false`이며 이후 `true → false`로 바뀌는지 별도의 GET으로 확인합니다. |
| P2 | `JsonContractScenarioError.failure`로 구조화된 실패를 제공합니다. | 상태·필드·헤더 또는 단언 정보를 객체로 얻고 기존 JSON 메시지도 사용할 수 있습니다. 파서와 단언의 내부 오류, 실제 응답 값, 쿼리 값은 공개 리포트에 포함하지 않습니다. [시나리오 구현](../src/index.ts) |

macOS arm64의 Node.js 26.8.1에서 v0.1.7 tarball을 별도 프로젝트에 설치했습니다. DOM 타입 없이 TypeScript 6.0.3·7.0.2를 검사하고 실제 Rust 서버를 포함한 테스트 120개를 통과했습니다. 강제 GC 24회 후 전송 신호 단독은 1,003 ms, 활성 호출자 신호를 추가한 경우는 1,002 ms에 타임아웃을 반환했습니다.

초기 검증에서는 `inside-next`에 공개 npm의 v0.1.6을 설치했습니다. TypeScript 5.9.3·7.0.2 타입 검사와 실제 Rust 응답 변형 2개, 실제 Next.js·Rust Gateway·PostgreSQL 경계 계약 6개를 로컬에서 통과했습니다. 이후의 dev 기준 후보 검증은 아래에 별도로 기록했습니다.

### 흐름·배포 조합·CI 보고서 연계

`runContractFlow()`에서 실패한 단계의 시나리오 코드와 후속 미실행 단계를 기록합니다. 배포 매트릭스의 필수 조합을 요약할 때 `RESPONSE_ASSERTION_FAILED`와 실패 경로를 보존하며, 원본 예외와 응답 값은 복사하지 않습니다. `createContractReport()`는 조합별 결과와 통과·실패·미실행 건수를 JSON으로 내보냅니다. [흐름과 보고서 회귀 테스트](../examples/rust/consumer/flow.test.ts)

실제 Rust 구·신 서버를 실행하는 배포 정책 예제에서 선택 조합 실패는 종료 코드 `0`, 같은 조합을 롤백 필수로 지정하면 종료 코드 `1`을 확인했습니다. 실패한 실행도 JSON 파일을 남기고 후속 단계가 `skipped`로 기록됩니다. macOS Node.js 26.8.1의 후보 설치본에서 TypeScript 6.0.3·7.0.2와 실제 Rust 서버를 포함한 테스트 125개가 통과했습니다. [CI 예제 회귀 테스트](../examples/rust/consumer/ci-examples.test.ts)

### 계약 설정 오류 분류

시나리오의 잘못된 설정, 흐름의 잘못된 단계, 배포 매트릭스의 잘못된 설정과 결과를 `ContractConfigurationError`로 분류합니다. `TypeError` 호환을 유지하고 보고서에는 `INVALID_CONTRACT_CONFIGURATION`, `phase: "configuration"`, `scope`, `field`를 기록합니다. 원본 오류 메시지나 잘못 입력된 헤더 값을 보고서에 복사하지 않습니다. 외부 코드가 따로 던진 `TypeError`는 기존 분류를 유지합니다. [시나리오 설정 회귀 테스트](../examples/rust/consumer/scenario.test.ts) · [보고서 회귀 테스트](../examples/rust/consumer/flow.test.ts)

잘못된 시나리오 19가지에서 Fetch 호출 횟수가 0임을 확인했습니다. 흐름의 후속 단계가 미실행으로 기록되고, 최종 매트릭스 JSON에도 설정 코드와 필드가 유지됐습니다. macOS Node.js 26.8.1의 후보 설치본에서 TypeScript 6.0.3·7.0.2 타입 검사와 실제 Rust 서버를 포함한 테스트 130개가 통과했습니다.

### 브라우저 오류 시나리오 비교

로컬 Rust 데모에서 상태 불일치(`200` 기대, `503` 응답), 응답 형식 불일치(`200`과 `text/plain`), 깨진 JSON(`PARSER_ERROR`의 `json` 단계), `Location` 누락(`201` 응답)을 각각 선택해 실행했습니다. 네 사례 모두 예상한 오류로 분류됐고, 화면에 기대값·실제값·실패 원인이 표시됐습니다. [브라우저 실행 코드](../examples/rust/web/failure-demo.ts)

### 한 응답의 여러 헤더 위반 검증

한 응답에서 위반이 둘 이상이면 `headerFailures`에 헤더 이름과 오류 코드를 모두 담습니다. 첫 위반을 담던 `code`와 `headerName`도 계속 사용할 수 있습니다. 실제 Rust `HEAD` 응답의 `ETag`·`Cache-Control` 동시 누락과 두 헤더의 누락·값 불일치 혼합 사례에서 모든 위반이 CI 보고서에 남고 헤더 값은 빠지는지 확인했습니다. 후보 설치본의 TypeScript 6.0.3·7.0.2 타입 검사와 Rust 서버 테스트 132개가 통과했습니다. 브라우저의 단독 누락과 두 캐시 헤더 사례도 실행해 확인했습니다. [헤더 회귀 테스트](../examples/rust/consumer/scenario.test.ts) · [브라우저 실행 코드](../examples/rust/web/failure-demo.ts)

### 브라우저에서 기존 앱 동작과 배포 기준 비교

브라우저에서 실제 Rust의 구버전과 변경된 응답을 같은 TypeScript 파서로 각각 읽었습니다. `theme`을 추가한 응답은 알림 꺼짐을 유지해 배포 기준을 통과했습니다. 알림 필드 이름을 바꾼 응답은 HTTP `200`이면서도 파서가 기본값을 적용해 알림을 켰고, 동작 단언이 실패했습니다. 개별 실행에서는 선택하지 않은 시나리오가 미실행으로 표시됩니다. 두 시나리오 실행 시 화면과 CI 보고서에서 1개 통과·1개 실패를 확인했으며, 보고서에는 `RESPONSE_ASSERTION_FAILED`가 남고 요청 쿼리는 빠졌습니다. 로컬 macOS Node.js 26.8.1에서 후보 설치본 TypeScript 6.0.3·7.0.2 타입 검사와 실제 Rust 서버를 포함한 테스트 132개가 통과했습니다. [브라우저 비교 코드](../examples/rust/web/demo.ts)

### inside-next 웹 경계에서 직접 작성한 테스트와 후보 설치본 비교

로컬 `inside-next`의 `c0b3849` 기반 작업 트리를 복사해 Next.js `GET /api/todos` → Rust Gateway → Rust Todo 서비스 → PostgreSQL 구성을 실행했습니다. 두 방식에서 앱의 기존 Ky 파서와 체크박스 단언을 공유했습니다. 응답 필드 변형과 인증 처리 변경은 임시 복사본에만 넣었습니다.

| 응답 변형 | 직접 작성한 `fetch`·Node 단언 | `http-json-contract` v0.1.7 후보 |
| --- | --- | --- |
| 정상 목록 또는 `priority`가 추가된 목록 | `200`과 기존 체크박스·토글 상태 통과 | 동일하게 통과 |
| `completed`를 `is_completed`로 변경 | Node 단언이 어긋난 체크박스 동작을 표시 | `200` 응답에서 `RESPONSE_ASSERTION_FAILED`와 `phase: "assertion"` 기록 |
| 만료 토큰으로 요청 | Rust Gateway의 빈 `401`과 Next.js의 `401` JSON 확인 | Next.js의 `401` JSON 통과 |
| Next.js에서 빈 `401` 처리 제거 | 기대 `401`과 실제 `500`의 차이를 Node 단언에서 검출 | 같은 상태 불일치를 `UNEXPECTED_STATUS`와 기대·실제 HTTP 상태로 기록 |

공통 파서·단언·인증·서버 준비를 제외하고, 요청부터 판정까지 직접 작성한 코드는 18줄, 라이브러리 사용 코드는 클라이언트 생성을 포함해 11줄입니다. 이 비교에서 직접 작성한 단언은 깨진 동작을 바로 설명했고, 라이브러리는 조합별로 집계할 수 있는 오류 코드와 HTTP 문맥을 제공했습니다. 여러 동작을 한 시나리오에서 단언하면 라이브러리 요약만으로는 어느 단언이 실패했는지 특정하기 어렵습니다. [시나리오 구현](../src/index.ts) · [배포 정책 예제](../examples/rust/consumer/deployment-policy-example.ts)

네 가지 서버 구성에서 계약 결과와 변형 적용을 확인하는 테스트 15개가 모두 통과했습니다. 별도 소비자 프로젝트에 설치한 tarball을 TypeScript 5.9.3·7.0.2로 검사했고, 비교 진단에 테스트 토큰이 빠졌는지 확인했습니다. Node.js 24.22.1에서 실행한 로컬 비교이며, 개발자의 진단 소요 시간과 원격 GitHub Actions는 이 실험의 측정 범위에 포함하지 않았습니다.

### 브라우저에서 선배포와 서버 단독 롤백 비교

브라우저에서 하나의 Rust 서버가 제공하는 v1·v2 설정 응답을 기존·새 TypeScript 파서와 조합해 네 건을 실행했습니다. CLI 예제와 브라우저가 필수 조합 목록을 공유합니다. 같은 실행 결과에서 서버 선배포 정책은 필수 3/3 통과로 `ok: true`, 서버 단독 롤백까지 요구한 정책은 필수 3/4 통과로 `ok: false`였습니다. 실패 조합은 `Rust v1 × TypeScript v2` 한 건입니다. HTTP `200` 응답에 새 앱이 요구하는 `theme`이 없어 `PARSER_ERROR`로 기록됐습니다. 브라우저의 다시 실행과 정책별 JSON 결과를 확인했고, 별도 포트의 실제 Rust 서버 두 대를 쓰는 CLI 예제를 포함한 테스트 132개와 후보 설치본의 TypeScript 6.0.3·7.0.2 타입 검사가 통과했습니다. [데모](../examples/rust/web/deployment-demo.ts) · [CLI 회귀 테스트](../examples/rust/consumer/ci-examples.test.ts)

### GitHub Actions 배포 계약 요약

배포 정책 예제의 구조화된 보고서를 GitHub Actions 작업 요약에 표시합니다. 실패한 Rust 서버·TypeScript 앱 조합의 필수 여부, 실패한 단계, 원인·HTTP 상태·오류 코드를 표에서 확인할 수 있습니다. 원본 파서 예외, 요청 주소·경로, 응답 값은 요약에 넣지 않습니다. [배포 계약 요약 생성 코드](../examples/rust/consumer/deployment-summary.ts)

| 로컬 재현 | 요약 결과 | 종료 코드 |
| --- | --- | --- |
| 실제 Rust 서버 두 대, 기본 선배포 정책 | `Rust v1 × TypeScript v2`의 `Read preferences`에서 `PARSER_ERROR`와 HTTP `200`을 `Optional`로 표시 | `0` |
| 같은 서버, `REQUIRE_SERVER_ROLLBACK=1` | 같은 조합을 `Required`로 표시하고 배포 계약 정책 실패 | `1` |
| 점유된 포트에서 Rust v2 기동 | `Rust server startup failed`, `Rust v2`, 주소를 보고하기 전 프로세스 종료를 표시. 배포 조합 검사는 미실행 | `1` |

로컬의 `GITHUB_STEP_SUMMARY` 파일에서 세 결과를 확인했습니다. 기본 정책과 롤백 필수 정책에서 실제 Rust 계약 테스트 132개와 설치본 TypeScript 6.0.3·7.0.2 타입 검사가 통과했습니다. PR #8의 `835f484`도 Windows·macOS·Linux의 Node.js 22.18.0·24.22.1·26.8.1 조합 9개에서 통과했습니다. 각 잡의 요약에 `Rust v1 × TypeScript v2`, `Read preferences`, HTTP `200`, `PARSER_ERROR`가 표시됐습니다. [원격 CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49067643023) · [요약 회귀 테스트](../examples/rust/consumer/ci-examples.test.ts)

### 응답 단언의 취소·시간 초과와 빈 배포 정책

| 개선 | 확인 결과 |
| --- | --- |
| `assertResponse` 대기에 호출자 취소와 선택형 `assertionTimeoutMs` 적용 | 실제 Rust의 HTTP `200` 응답을 파싱한 뒤, 호출자 취소는 `REQUEST_FAILED`·`aborted: true`, 시간 초과는 `TIMEOUT`으로 반환했습니다. 두 경우 모두 `phase: "assertion"`과 HTTP 상태를 보존했습니다. 늦은 성공·실패가 판정을 바꾸지 않았고, 단언 타이머는 파서가 끝난 뒤 시작했습니다. |
| 필수 조합이 빈 배포 설정 거부 | 배포 예제에서 `requireNonEmptyPolicy: true`를 사용합니다. 결과가 있거나 없을 때 모두 빈 필수 목록을 `INVALID_CONTRACT_CONFIGURATION`의 `matrix.required`로 거부했습니다. 집계용 기본 보고서는 빈 목록을 허용합니다. |
| 배포 보고서에 실패 단계 보존 | 단언 시간 초과가 흐름과 매트릭스 보고서를 거쳐도 `assertion`으로 남았습니다. CI 요약에는 단언 시간 초과와 HTTP `200`이 표시됐고 후속 단계는 미실행이었습니다. |

서버 응답과 호출자 취소의 내부 정보는 구조화된 실패에 넣지 않았습니다. 잘못된 제한 값과 단언 없는 제한은 요청 전에 구성 오류로 거부했습니다. [시나리오 회귀 테스트](../examples/rust/consumer/scenario.test.ts) · [배포 보고서 회귀 테스트](../examples/rust/consumer/flow.test.ts)

### v0.1.7 P0 반영 후 게시 전 tarball 설치 검증

macOS arm64의 Node.js 26.8.1과 Rust 1.96.0에서 같은 로컬 빌드로 두 아카이브를 만들었습니다. npm용은 `npm pack`, GitHub Packages용은 게시 워크플로의 스코프 패키지 준비 스크립트와 `npm pack`을 사용했습니다. 각각 11개 파일을 확인했고 ESM 코드·타입 선언·README·MIT 라이선스가 일치했습니다. 매니페스트는 패키지 이름과 게시 레지스트리 설정만 달랐습니다. [스코프 패키징](../scripts/pack-github-package.mjs)

| 별도 임시 프로젝트의 설치본 | DOM 없는 타입 검사 | 실제 Rust 서버 계약 |
| --- | --- | --- |
| `http-json-contract@0.1.7` | TypeScript 6.0.3·7.0.2 통과 | 142개 통과 |
| `@imhojeong/http-json-contract@0.1.7` | TypeScript 6.0.3·7.0.2 통과 | 142개 통과 |

각 설치의 npm 잠금 파일에서 이름과 버전을 확인했습니다. 설치본마다 별도 포트의 Rust v1·v2 서버를 실행했고, 기본 배포 정책과 Actions 형식의 Markdown도 확인했습니다. [설치 검증 스크립트](../examples/rust/run.sh)

### v0.1.7 P0 교차 플랫폼 CI

PR #8의 P0 커밋 `2a6d20f`에서 9개 잡이 통과했습니다. 각 잡의 로그에서 별도 소비자 프로젝트에 설치한 후보의 TypeScript 6.0.3·7.0.2 타입 검사와 실제 Rust 서버 계약 테스트 142개를 모두 확인했습니다. [PR #8](https://github.com/IMHOJEONG/http-json-contract/pull/8) · [CI 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49072894306)

| 운영체제 | Node.js 22.18.0 | Node.js 24.22.1 | Node.js 26.8.1 |
| --- | --- | --- | --- |
| Windows | 통과 | 통과 | 통과 |
| macOS | 통과 | 통과 | 통과 |
| Linux | 통과 | 통과 | 통과 |

모든 잡에서 단언 시간 초과가 배포 보고서와 CI 요약에 남고, 배포 판정용 필수 조합이 비어 있으면 설정 오류가 반환되는 회귀 테스트를 확인했습니다. [회귀 테스트](../examples/rust/consumer/flow.test.ts)

### v0.1.7 거짓 통과 방지와 업그레이드 검증

| 확인 대상 | 결과 |
| --- | --- |
| Flow와 Matrix | 동기·비동기 `false`를 `CHECK_RETURNED_FALSE`로 검출했습니다. 다음 단계는 건너뛰고 다른 서버 조합은 계속 실행합니다. |
| 배포 조합 | 각 축이 비어 있거나 입력·필수 조합·결과에 이름이 누락된 경우, 공백·잘못된 타입·희소 배열도 설정 오류로 처리했습니다. [회귀 테스트](../examples/rust/consumer/flow.test.ts) |
| v0.1.6 호환성 | `JsonContractFailure`에서 `UNKNOWN_ERROR`를 제외한 뒤 `status`를 읽는 기존 코드와 `RequiredContractPairFailure`를 검사했습니다. 설정·단언 오류의 상세 정보는 `formatScenarioFailure()`와 `createContractReport()`에서 확인합니다. [업그레이드 예제](../examples/rust/consumer/upgrade-types.ts) |
| 이름 있는 단언 | 첫 실패·취소·시간 초과에서 `assertionName`을 보존하며 후속 단언을 실행하지 않습니다. 파서가 목록을 비워도 검사를 건너뛰지 않습니다. Actions 요약은 이름의 표 구분자를 이스케이프합니다. 공개 가능한 정적 이름만 사용하세요. [시나리오 테스트](../examples/rust/consumer/scenario.test.ts) |

### inside-next dev에서 v0.1.7 설치본 확인

[dev 머지 커밋](https://github.com/IMHOJEONG/inside-next/commit/238952779134dbbc39c611e6752398cf8b694305)의 별도 사본에서 Next.js 프로덕션 빌드와 로컬 Rust Gateway·Todo 서비스·PostgreSQL을 실행했습니다. 임시 소비자에만 후보를 설치하고 TypeScript 5.9.3으로 웹 타입 검사를 통과한 뒤 기존 `parseTodoList`를 사용했습니다. 상태 변경 검증용 테이블에는 생성 기본값을 지정했습니다. 이 검증은 패키지의 자동화 테스트 수에 포함하지 않습니다.

- `GET /api/todos`의 기준 응답과 `priority` 추가 응답은 200과 체크박스 단언을 통과했습니다. `completed → is_completed`는 200과 파싱이 성공해도 `RESPONSE_ASSERTION_FAILED`로 검출했습니다. 단계는 `assertion`, 단언 이름은 `checkbox`였습니다.
- 서버 세 종류에서 각각 쿠키 누락·만료·잘못된 서명·잘못된 형식에 대해 Gateway의 빈 401과 웹의 JSON 401을 확인했습니다.
- 기준 서버에서 생성·변경 응답과 매번 별도로 조회한 같은 Todo의 상태가 `false → true → false`로 일치했습니다.

### v0.1.7 최종 후보의 로컬 설치 검증

macOS arm64, Node.js 24.22.1, Rust 1.96.0에서 두 tarball을 별도 소비자에 설치했습니다. 각 11개 파일에서 매니페스트의 이름과 게시 설정을 제외한 내용이 일치했습니다. 실제 레지스트리 게시와 게시본 설치는 보류했습니다.

| 설치본 | DOM 없는 TypeScript 6.0.3 / 7.0.2 | 실제 Rust 서버를 포함한 테스트 |
| --- | --- | --- |
| `http-json-contract@0.1.7` | 모두 통과 | 158개 통과, 생략 0개 |
| `@imhojeong/http-json-contract@0.1.7` | 모두 통과 | 158개 통과, 생략 0개 |

### v0.1.7 최종 후보의 교차 플랫폼 CI

[PR #8](https://github.com/IMHOJEONG/http-json-contract/pull/8)의 [코드 커밋 1103c80](https://github.com/IMHOJEONG/http-json-contract/commit/1103c80ec755c2acfa7f81ecd332baef9e2b3ac0)에서 [GitHub Actions 9개 잡](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49664897832)이 모두 통과했습니다. 각 잡의 설치본에서 DOM 타입 없이 TypeScript 6.0.3·7.0.2가 통과했고 실제 Rust 서버를 포함한 테스트는 실패·생략이 없었습니다.

| 운영체제 | Node.js 22.18.0 | Node.js 24.22.1 | Node.js 26.8.1 |
| --- | --- | --- | --- |
| Windows | 158/158 | 158/158 | 158/158 |
| macOS | 158/158 | 158/158 | 158/158 |
| Linux | 158/158 | 158/158 | 158/158 |

[Linux Node.js 24 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49664897832/job/152973185362)에서 별도 레지스트리 조회 테스트 6개도 통과했습니다. 이 결과는 게시 전 후보 기준입니다.

### v0.1.7 로컬 레지스트리 404 재시도 테스트 안정화

기존 테스트는 3.2초 안에 레지스트리에 HTTP 요청이 두 번 이상 도착해야 한다고 가정했습니다. [조회 스크립트](../scripts/wait-for-published-version.mjs)는 매번 npm 프로세스를 시작하며, 프로세스 시작과 재시도 대기도 제한 시간에 포함합니다. 두 번째 npm이 시작되는 동안 시간이 소진되면 재시도를 했어도 서버에는 첫 요청만 기록됩니다.

- **원인 재현** — Node.js 24.22.1에서 단독 실행은 7회, Rust 빌드 중 5번의 실행에서는 각각 4~5회 요청이 도착했습니다. 빌드만으로는 이전 실패가 재현되지 않았습니다. 두 번째 npm 시작을 3.3초 지연시키자 두 번째 프로세스가 남은 2,171ms를 소진하고 종료됐습니다. 실제 404 응답은 한 번이었고 기존 요청 횟수 검사가 실패했습니다. 최초 실패 당시 어느 작업이 지연됐는지는 기록이 없어 확정할 수 없습니다.
- **수정** — [테스트](../scripts/wait-for-published-version.test.mjs)에서 `404 → 200`과 `404 → 404 → 200`은 요청이 정확히 2회와 3회인지 확인합니다. 계속 404가 반환되면 실제 요청과 대기 메시지, 3.2초 이상 경과, E404 제한 시간 메시지와 종료 코드 1을 확인합니다. 게시용 스크립트의 120초 제한과 5초 간격은 그대로입니다.
- **로컬 검증** — macOS에서 Node.js 22.18.0·24.22.1·26.8.1 각각 7개가 통과했습니다. Node.js 24에서 Rust 빌드와 함께 시작한 4회도 모두 통과했습니다. 시작 지연을 다시 주자 한 번의 404 응답 후 3.2초 제한에 도달해 종료 코드 1로 끝났고, 테스트는 이를 예상대로 검출했습니다. 임시 복사본에서 조기 종료와 재시도 1회 제한을 각각 주입하자 두 결함을 모두 검출했습니다.
- **회귀 검사** — 같은 지연 조건에서 npm용 v0.1.7 후보를 별도 프로젝트에 설치하고 TypeScript 6.0.3·7.0.2와 실제 Rust 서버를 포함한 테스트 158개가 통과했습니다. 위의 9개 CI 잡은 이 후속 수정 이전 결과입니다.

### v0.1.7 게시 전 호환성과 로그 검수

[404 재시도 수정 커밋 a87c0fd](https://github.com/IMHOJEONG/http-json-contract/commit/a87c0fd550e9dce96f827b865751007ee8a9ae00)의 [CI 9개 잡](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49688078604)에서 TypeScript 6.0.3·7.0.2와 Rust 서버 포함 테스트 158개가 각각 통과했습니다. [Linux Node.js 24 잡](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49688078604/job/153054436339)에서는 레지스트리 테스트 7개도 통과했습니다.

이후 TypeScript 5.3.3에서 npm v0.1.6의 선언을 읽던 소비자가 v0.1.7 후보의 `NoInfer`를 찾지 못해 `TS2304`로 실패했습니다. 파서에서 단언 인자 타입을 추론하는 동작을 유지하면서 전역 `NoInfer` 의존성을 제거했습니다. [타입 회귀 검사](../examples/rust/consumer/upgrade-types.ts)는 파서에 없는 필드 접근이 계속 컴파일 오류가 되는지도 확인합니다.

| 로컬 검증 | 결과 |
| --- | --- |
| v0.1.6 → v0.1.7 | npm 레지스트리의 SHA-512와 게시본이 일치했습니다. v0.1.6 소비자 파일을 그대로 사용해 게시본과 수정 후보에서 각각 110개가 통과했습니다. |
| 설치본 타입 | 두 후보의 업그레이드 예제는 TypeScript 5.3.3과 ES2022·DOM 타입으로 검사했습니다. 전체 소비자 코드는 DOM 타입 없이 6.0.3·7.0.2로 통과했습니다. 5.3.3 검사는 Linux Node.js 24 잡에 추가했습니다. |
| tarball | npm과 GitHub Packages용 아카이브는 각각 11개 파일입니다. 매니페스트의 이름과 게시 설정 외에는 동일했으며, macOS Node.js 24.22.1에 별도 설치해 두 번 모두 158개가 통과했습니다. |
| 실패 보고서 | 테스트용 인증 헤더·쿠키·쿼리와 응답을 포함한 예외를 사용했습니다. 경로 템플릿을 적용한 시나리오 오류, JSON 보고서와 Actions 요약에 원래 경로, 응답 값과 내부 오류가 없었습니다. [로그 검사](../examples/rust/consumer/flow.test.ts) |
| README 첫 실행 | npm용 후보 설치본에서 예제 코드를 추출해 Node.js 22.18.0·24.22.1·26.8.1로 실행했습니다. 정상 응답은 통과했고, 필드 이름 변경은 기대값 `false`와 실제값 `true`의 차이로 검출했습니다. |

이 결과는 게시 전 후보에 대한 검증입니다. 공개 로그에서 식별자를 가리려면 정적인 검사 이름과 경로 템플릿을 사용하고, 동적 필드 경로 표시는 생략하거나 허용 목록으로 제한합니다. [변경 이력](../CHANGELOG.md) · [업그레이드 안내](../README.md#v016에서-업그레이드)

### v0.1.7 게시본 설치 검증

2026-12-16에 [PR #8](https://github.com/IMHOJEONG/http-json-contract/pull/8)을 `main`에 머지했습니다. [머지 커밋 971b23b](https://github.com/IMHOJEONG/http-json-contract/commit/971b23b9db81642d077aaf74d6a7963cc034a6aa)의 소스는 검수한 `fc7acf8`과 일치했습니다. [main CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49719232427)에서 Linux·macOS·Windows와 Node.js 22.18.0·24.22.1·26.8.1의 9개 조합 모두 TypeScript 6.0.3·7.0.2 검사와 실제 Rust 서버를 포함한 테스트 158개가 통과했습니다. [Linux Node.js 24 잡](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49719232427/job/153158445454)에서 레지스트리 테스트 7개와 TypeScript 5.3.3 업그레이드 검사도 통과했습니다.

[GitHub Packages 게시 잡](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49719634323/job/153159771297)에서 `@imhojeong/http-json-contract@0.1.7`을 게시하고 새 프로젝트에 설치해 ESM으로 불러왔습니다. 게시 파일의 SHA-1은 검수한 스코프 패키지와 일치했습니다.

| 레지스트리 설치본 | DOM 없는 타입 검사 | Rust v1·v2 서버 계약 |
| --- | --- | --- |
| [GitHub Packages 검증 로그](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49720173991/job/153161582649) · `@imhojeong/http-json-contract@0.1.7` | TypeScript 6.0.3·7.0.2 통과 | 158개 통과, 실패·생략 0개 |
| [npm 게시본](https://www.npmjs.com/package/http-json-contract/v/0.1.7) · `http-json-contract@0.1.7` · macOS arm64 | TypeScript 6.0.3·7.0.2 통과 | 158개 통과, 실패·취소·생략 0개 |
| [npm 검증 재실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49720173991/job/153175312747) · `http-json-contract@0.1.7` · Linux | TypeScript 6.0.3·7.0.2 통과 | 158개 통과, 실패·취소·생략 0개 |

공개 후 같은 머지 커밋에서 npm 잡을 다시 실행해 [두 레지스트리 검증 워크플로](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49720173991)가 통과했습니다. 각 잡은 Linux Node.js 24.22.1에서 [설치 검증 스크립트](../examples/rust/run.sh)로 별도 프로젝트를 만들고 npm 잠금 파일에서 설치 버전과 레지스트리 주소를 확인했습니다. Rust 1.96.0으로 빌드한 두 서버는 서로 다른 임시 포트에서 실행했습니다.

2026-12-16 14:07 KST에 [공개 npm 레지스트리](https://registry.npmjs.org/http-json-contract/0.1.7)에 v0.1.7이 등록됐습니다. `latest`가 `0.1.7`을 가리키고, SHA-512와 SHA-1이 머지 커밋에서 빌드한 게시 파일과 일치했습니다.

[첫 npm 검증 잡](https://github.com/IMHOJEONG/http-json-contract/actions/runs/49720173991/job/153161582973)은 공개 전에 120초간 E404를 받아 설치 전에 종료했습니다. 게시 요청이 접수된 뒤 시작한 로컬 자동 검사도 같은 제한에 도달했습니다. 재게시 없이 조회 대기만 연장한 후 macOS Node.js 24.22.1의 새 소비자 프로젝트에서 공개 npm 버전을 설치해 검증했습니다.

## v0.1.8 후보의 응답 단언 검증

2026-12-25에 로컬 브랜치에서 두 개선을 순서대로 적용했습니다. 초기 로컬 검증에는 버전 변경 전의 `0.1.7` 매니페스트를 사용했습니다. PR 후보의 패키지 버전은 `0.1.8`입니다. 아래 결과는 로컬 소스로 만든 tarball에 해당합니다. [사용 예제](../README.md#여러-단언과-기대값-진단-v018) · [회귀 테스트](../examples/rust/consumer/assertions.test.ts)

| 개선 | 확인한 동작 |
| --- | --- |
| 다중 실패 수집 | 기본 모드와 `"first"`는 첫 실패에서 중단합니다. `"all"`은 응답을 한 번 파싱하고 동기·비동기 단언을 순서대로 실행합니다. 취소·시간 초과 시 완료된 실패와 중단된 검사 이름을 구분하고, 늦게 끝난 작업이 다음 검사를 시작하지 않습니다. 이 단계에서 테스트 166개가 통과했습니다. |
| 기대값과 실제값 | `expectContract`로 문자열·null·누락과 boolean 값 차이를 구분합니다. `failure.diagnostic`과 `failure.assertionFailures`에서 경로 숨김 및 허용 목록을 확인했습니다. 외부 예외의 메시지, 임의의 진단 값과 응답 원문은 출력하지 않습니다. |
| Flow·Matrix·Actions 요약 | 한 조합의 여러 실패가 모두 표시되고 다음 요청 단계는 생략됩니다. 실패 조합은 1건으로 집계됩니다. [요약 포맷터](../examples/rust/consumer/deployment-summary.ts)를 로컬 테스트에서 검증했습니다. |

macOS arm64의 Node.js 24.22.1, Rust 1.96.0에서 최종 설치본의 TypeScript 6.0.3·7.0.2 타입 검사와 5.3.3 업그레이드 예제 검사가 통과했습니다. CLI 추가 전 두 Rust 서버를 띄운 전체 테스트 **174개가 통과**했고 실패·취소·생략은 0개입니다. 별도 프로젝트에 설치해 README 예제를 실행했을 때 `VALUE_MISMATCH`와 `TYPE_MISMATCH`가 함께 출력되고 예상대로 종료 코드 1이 반환됐습니다. 헤드리스 Chrome에서도 기존 데모의 필드 추가·이름 변경 판정과 새 모듈의 두 진단을 확인했습니다.

원격 OS·Node.js 조합 검사, 실제 GitHub Actions 요약 표시, 두 레지스트리 게시본 검증은 이번 로컬 작업에 포함하지 않았습니다.

### Todo 소비자와 CLI 추가 검증

- 기존 Ky 파서에서 두 Rust 서버의 `GET /todos`를 비교했습니다. 별도 소비자에 설치한 로컬 후보는 TypeScript 5.9.3·7.0.2에서 통과했습니다. 필드 추가는 통과했고, `completed` 이름 변경은 두 항목 모두 `TYPE_MISMATCH`와 `actual: "missing"`으로 검출했습니다. 웹 앱의 공개 npm 의존성은 v0.1.7을 유지했습니다.
- 소비자 앱의 개발 모드와 프로덕션 빌드에서 정상 목록은 5개 검사 모두 통과했고 필드 이름 변경은 5개 모두 실패했습니다. 대표 검사 하나를 재실행해 같은 누락을 확인했습니다. 공개 v0.1.7을 사용한 프로덕션 빌드에서는 Chrome 클릭으로 미완료 → 완료 → 미완료를 전환하면서 전송한 데이터, POST 결과, 새 GET 응답과 새로고침 후 화면이 일치했습니다. 이 검증은 별도 테스트 DB와 로컬 Rust 서버를 사용했습니다.
- [CLI 회귀 검사](../examples/rust/consumer/cli.test.ts)에서 목록 조회, 전체 실행, 이름 한 건 선택, 중복·미등록 이름 거부와 JSON 출력을 확인했습니다. 출력에 응답 문자열, 쿼리와 모듈의 디버그 메시지가 섞이지 않았습니다. 쓰기 요청을 포함하는 감시는 실행 전에 거부했습니다.
- 감시 중 로컬 서버를 내렸다가 같은 포트에 다시 띄우자 `passed → waiting → passed` 순서로 바뀌었습니다. 가져온 파서의 문법 오류, 잘못된 반환값, 정상 복구도 프로세스를 다시 시작하지 않고 감지했습니다.
- npm과 GitHub Packages용 tarball을 각각 독립 설치했습니다. macOS arm64의 Node.js 24.22.1에서 두 설치본 모두 TypeScript 6.0.3·7.0.2, 5.3.3 업그레이드 예제와 실제 Rust 서버를 포함한 테스트 **177개씩 통과**했습니다. 두 설치본에서 Node.js 22.18.0·24.22.1·26.8.1로 CLI 회귀 테스트 3개씩과 [README CLI 예제](../README.md#로컬-감시와-단건-재현-cli-v018)를 실행해 동일한 타입 오류와 종료 코드 1을 확인했습니다.

### v0.1.8 이전 소비자 호환성

npm에서 받은 `http-json-contract@0.1.7`과 로컬 `0.1.8` tarball에 [이전 소비자 코드](https://github.com/IMHOJEONG/http-json-contract/tree/e81646aa49f4c3db7ba280d5445c7816fba24d47/examples/rust/consumer)를 그대로 연결했습니다. Node.js 24.22.1에서 각각 TypeScript 6.0.3·7.0.2와 5.3.3 업그레이드 예제가 통과했고, Rust 서버 테스트 158개씩 통과했습니다. 최신 후보용 소비자로는 177개가 통과했습니다.

- 기존 ESM 진입점, 런타임 의존성, Node.js 최소 버전과 기본 첫 실패 동작을 유지합니다. [타입 회귀 검사](../examples/rust/consumer/upgrade-types.ts)에서 기존 설정 오류 필드를 모두 매핑합니다. 잘못된 `assertionMode`는 `field: "assertResponse"`로 보고합니다.
- npm v0.1.7에는 실행 파일이 없습니다. v0.1.8 후보의 [CLI 호환성 검사](../examples/rust/consumer/cli.test.ts)가 명령, 종료 코드와 JSON 구조의 첫 기준입니다. 이 시점에는 게시 전 tarball로 검사했습니다.

### Windows에서 CLI 패키지 생성과 감시 종료

[첫 PR 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51791329797)에서 Windows의 Node.js 22·24·26은 CLI 첫 줄이 CRLF로 변환돼 `pnpm pack`이 `ERR_PNPM_BIN_CRLF`로 중단됐습니다. [Git 속성](../.gitattributes)으로 실행 파일을 LF로 고정했습니다. `core.autocrlf=true`로 체크아웃한 파일의 첫 줄도 `#!/usr/bin/env node` 뒤에 LF만 남는지 검사합니다.

[후속 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51791608559/job/160114035314)에서는 패키지 생성 후 감시 테스트가 끝날 때 Windows가 사용 중인 작업 폴더 삭제를 거부했습니다(`EBUSY`). Node.js가 등록 순서대로 정리 함수를 실행하다 멈춰 감시 프로세스와 테스트 서버가 남았고, Windows 3개 작업이 시간 제한에 걸렸습니다. [감시 테스트](../examples/rust/consumer/cli.test.ts)는 이제 자식 프로세스 종료를 기다리고 서버를 닫은 뒤 폴더를 삭제합니다. 작업 폴더 잠금을 모사한 로컬 검사에서도 종료 순서를 확인했습니다.

### v0.1.8 게시 전 호환성 보강 · 2026-12-26

| 우선순위 | 발견한 문제와 변경 | 회귀 검사 결과 |
| --- | --- | --- |
| P0 | 감시 중 앞선 단언이 다음 요청을 GET에서 POST로 변경할 수 있었습니다. 회차 시작 시 검증한 메서드와 요청을 고정합니다. | [실제 수신 메서드 검사](../examples/rust/consumer/cli.test.ts)에서 GET·HEAD만 수신했습니다. 처음부터 쓰기 요청이 있으면 종료 코드 2입니다. |
| P0 | 중복 인자에서 마지막 값만 적용하거나 동적 이름이 바뀌어 실행 0건도 성공했습니다. 단일 옵션 중복을 거부하고 이름을 한 번만 읽습니다. | 중복 `--name`·`--file`·`--format`·`--interval`은 요청 전에 거부했습니다. 단건 선택은 1건만 실행하고 빈 목록은 실패했습니다. |
| P1 | 초기 후보의 시나리오 속성이 사용자의 메타데이터와 충돌했습니다. 초기에는 단언 모드를 두 번째 인자로 옮겼고, 최종 점검에서 별도 함수로 분리했습니다. | [기존 키 매핑, 콜백과 타입 추론](../examples/rust/consumer/upgrade-types.ts)을 확인했습니다. `soft`와 `all`이 기존 객체의 자체 속성이어도 기본 동작은 첫 실패에서 멈춥니다. |
| P1 | 설치 경로가 다른 경우 오류 분류와 기대값 진단이 사라졌습니다. 같은 실행 환경의 후보끼리 약한 참조로 오류를 식별합니다. | [중복 설치 회귀](../examples/rust/consumer/duplicate-install.test.ts)에서 기존 v0.1.7 클라이언트의 상태 불일치와 후보 간 진단을 보존했습니다. 외부 예외 메시지와 동적 경로는 복사하지 않습니다. |
| P1 | 기대값이 누락되면 타입만 확인했고, 동기 단언이 제한을 넘겨도 다음 단언을 실행했습니다. | [단언 검사](../examples/rust/consumer/assertions.test.ts)에서 명시적 undefined를 거부하고 동기 콜백이 끝난 직후 TIMEOUT과 이전 실패를 기록했습니다. 실행 중인 동기 코드를 강제로 중단하지는 않습니다. |
| P1 | 미완료 Promise가 CLI 설정 로딩 오류로 분류됐습니다. | CLI 단언에는 기본 5초를 적용합니다. 모듈 로딩 실패는 CONFIG_LOAD_FAILED(2), 처리할 이벤트가 없는데 실행이 미완료면 EXECUTION_INCOMPLETE(1), 단언 대기 초과는 TIMEOUT(1)으로 구분했습니다. 라이브러리 직접 호출은 기존 기본값을 유지합니다. |
| P2 | 격리된 계약 소비자 외에 웹 앱도 후보를 사용하도록 소비자 프로젝트의 임시 설치 경로를 확장했습니다. | PostgreSQL 17·Rust·프로덕션 웹 앱에서 정상 계약 5건과 Chrome 16건이 통과했습니다. 필드 추가는 통과하고 이름 변경은 5건 모두 검출했으며 한 건만 재실행했습니다. |

**로컬 검증** — macOS ARM64에서 npm과 GitHub Packages용 미게시 tarball을 각각 독립 설치했습니다. 각 설치본에서 TypeScript 6.0.3·7.0.2 타입 검사, 5.3.3 업그레이드 예제와 실제 Rust 서버 테스트 186개가 통과했습니다. 변경 전 소비자의 158개도 후보에서 그대로 통과했습니다. 두 배포 형식을 함께 설치해 두 실행 파일과 npm의 로컬 명령 연결에서 동일한 진단을 확인했습니다. Node 22.18.0·24.22.1·26.8.1에서 게시 전 발견한 29가지 조건을 다시 비교했습니다. [PR의 워크플로 실행 내역](https://github.com/IMHOJEONG/http-json-contract/pull/10/checks)

## v0.1.8 후보 최종 호환성 점검

이전 후보의 186개에 회귀 검사 7개를 추가했습니다. [기존 사용법과 여러 단언 예제](../README.md#여러-단언과-기대값-진단-v018) · [PR #10](https://github.com/IMHOJEONG/http-json-contract/pull/10)

| 순서 | 변경 | 확인한 결과 |
| --- | --- | --- |
| P0 | [기존 실패 객체 복원](../examples/rust/consumer/assertions.test.ts) | `assertionFailures`에 숫자·null 항목·객체 이름·접근자가 있어도 원래 오류와 단계를 유지합니다. 임의 객체를 보고서에 넣지 않습니다. 기존 실패 타입의 키를 유지하고 새 진단은 `getAssertionDetails(failure)`로 읽습니다. |
| P0 | [CLI 전체·단건 판정](../examples/rust/consumer/cli.test.ts) | 첫 요청 전에 단언 목록, 기대 헤더, 보고 경로 목록을 복사합니다. 앞선 검사가 공유 설정을 변경해도 필수 헤더 누락과 단언 실패를 모두 검출하고 개별 실행과 결과가 같습니다. 콜백이 참조하는 외부 변수는 호출자가 관리합니다. |
| P0 | [Rust 데모와 실제 Chrome](../scripts/browser-demo.test.mjs) | 수정 전 서버에서 `identity.js` 404로 실패했습니다. [경로 복구](../examples/rust/src/browser.rs) 후 로컬 Chrome에서 3회 연속 모듈 13개가 로딩됐습니다. 자동 실행과 재실행에서 필드 추가 통과·이름 변경 검출, 서버 선배포 허용·롤백 차단, 오류 예제 6건을 확인했습니다. |
| P1 | [비동기 단언](../bin/execute.mjs) | 반환한 거절은 단언 실패, 즉시 발생한 미처리 거절과 `forEach(async ...)` 사례는 `UNHANDLED_REJECTION`, 실행 도중 워커 종료는 `EXECUTION_INCOMPLETE`로 모두 종료 코드 1입니다. 더 늦게 실패하는 작업까지 관찰하려면 콜백에서 반드시 기다리거나 Promise를 반환하세요. |
| P1 | [설치본 혼용](../examples/rust/consumer/duplicate-install.test.ts) | 새 포매터에 v0.1.7 HTTP 오류를 직접 전달해도 `UNEXPECTED_STATUS`와 500을 유지했습니다. 외부 경로는 숨깁니다. 구버전 포매터가 새 객체를 해석하는 역방향은 보장하지 않습니다. |
| P1 | [v0.1.7 타입 및 콜백](../examples/rust/consumer/upgrade-types.ts) | 기존 내보내기를 유지했습니다. `runContractScenario`는 실행기의 추가 인자를 무시하고 첫 실패에서 멈춥니다. 여러 실패 수집은 `runContractScenarioWithOptions(scenario, { assertionMode: "all" })`에서만 명시적으로 선택합니다. |

### 미게시 설치본 검증

macOS ARM64에서 각각 별도 프로젝트에 설치했습니다. TypeScript 5.3.3은 업그레이드 예제, 6.0.3과 7.0.2는 설치본의 소비자 타입 검사입니다. 실제 Rust 서버 두 개를 사용했습니다.

| 로컬 설치 대상 | TypeScript 5.3.3 · 6.0.3 · 7.0.2 | 테스트 | 실패 · 취소 · 건너뜀 |
| --- | --- | --- | --- |
| npm용 `http-json-contract@0.1.8` | 모두 통과 | 193/193 | 0 · 0 · 0 |
| GitHub Packages용 `@imhojeong/http-json-contract@0.1.8` | 모두 통과 | 193/193 | 0 · 0 · 0 |
| npm용 후보와 수정하지 않은 v0.1.7 소비자 | 모두 통과 | 158/158 | 0 · 0 · 0 |

두 tarball을 함께 설치해 양쪽 CLI와 로컬 실행 링크에서 같은 오류 코드와 진단을 확인했습니다. Node 22.18.0·24.22.1·26.8.1에서 원래의 공유 설정·비동기 실패 재현 사례를 다시 실행했고 모두 종료 코드 1로 검출했습니다.

### v0.1.8 최종 코드 CI

[검증 커밋 f1a3471](https://github.com/IMHOJEONG/http-json-contract/commit/f1a3471d69f3821434bfc7058b09881348836f00)의 [GitHub Actions](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681)에서 9개 조합이 모두 통과했습니다. 각 작업 로그에서 TypeScript 6.0.3·7.0.2 설치본 검사, 실제 Rust 서버 v1·v2 기동, 테스트 193개 통과와 실패·취소·건너뜀 0건을 확인했습니다.

| GitHub 실행기 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Linux | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979495) | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979410) | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979055) |
| Windows | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979398) | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979417) | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979317) |
| macOS | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160462112237) | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979517) | [통과](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979313) |

- macOS Node 22는 [첫 배정](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51898748681/job/160456979293)에서 GitHub 호스팅 실행기 부족으로 테스트 시작 전에 취소됐습니다. 같은 커밋에서 이 조합만 재실행해 통과했습니다.
- Linux Node 24에서 TypeScript 5.3.3 업그레이드 예제, 로컬 레지스트리 재시도 7건과 Chrome 데모도 통과했습니다. Chrome은 모듈 13개를 읽고 두 계약을 재실행했습니다.
- 별도 로컬 macOS ARM64에서도 세 Node 버전마다 TypeScript 5.3.3·6.0.3·7.0.2 검사와 193개 테스트가 통과했습니다. 두 패키지의 매니페스트를 제외한 파일 16개가 동일했습니다.
- 실제 소비자 프로젝트의 GitHub Actions에서 npm v0.1.7과 위 커밋의 후보를 각각 테스트 프로젝트와 임시 웹 앱에 설치했습니다. 두 실행 모두 타입 검사, 정상 계약 5건, 필드 추가 허용, 이름 변경 5건 검출, 단건 재현과 Chrome 16건이 통과했습니다. 후보는 기존 Ky 파서에서 두 항목의 누락 진단을 함께 확인했습니다.

## v0.1.8 게시본 설치 검증

2026-12-26에 [PR #10](https://github.com/IMHOJEONG/http-json-contract/pull/10)을 `main`에 머지했습니다. [머지 커밋 8906e22](https://github.com/IMHOJEONG/http-json-contract/commit/8906e22fd5f754415e19a5c10e3744bc663fee08)과 [PR 최종 커밋 dd991e6](https://github.com/IMHOJEONG/http-json-contract/commit/dd991e69c2ee19c0d2fc209edee951640a1c46a1)의 Git 트리가 일치했습니다. 이전에 검증한 두 tarball과 비교해 패키지 안에서는 README의 설치 안내만 바뀌었습니다.

[머지 커밋 CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51913808908)에서 Linux·macOS·Windows와 Node.js 22.18.0·24.22.1·26.8.1의 9개 조합이 각각 TypeScript 6.0.3·7.0.2 검사와 실제 Rust 서버를 포함한 테스트 193개를 통과했습니다. macOS Node 24·26은 GitHub 실행기 부족으로 시작 전에 취소돼 같은 커밋에서 두 작업만 다시 실행했습니다. Linux Node 24에서는 TypeScript 5.3.3 업그레이드 검사, 레지스트리 테스트 7건과 Chrome 데모도 통과했습니다.

[GitHub Packages 게시](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51916238184/job/160512692773)에서 `@imhojeong/http-json-contract@0.1.8`의 SHA-1이 검증한 파일과 일치했습니다. 새 프로젝트에 설치하고 ESM으로 불러왔습니다.

2026-12-26 16:52 KST에 [공개 npm 레지스트리](https://registry.npmjs.org/http-json-contract/0.1.8)에 v0.1.8이 등록됐습니다. `latest` 태그가 `0.1.8`을 가리키고 SHA-1과 SHA-512가 검증한 파일과 일치했습니다. macOS의 별도 프로젝트에 [npm 게시본](https://www.npmjs.com/package/http-json-contract/v/0.1.8)을 설치해 Node.js 24.22.1에서 TypeScript 6.0.3·7.0.2, TypeScript 5.3.3 업그레이드 예제, 실제 Rust 서버 테스트 193개가 통과했습니다. 실패·취소·생략은 모두 0건입니다.

[게시본 검증 워크플로](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51916369825)는 [설치 스크립트](../examples/rust/run.sh)로 레지스트리마다 별도 소비자 프로젝트를 만듭니다. npm 잠금 파일에서 버전과 다운로드 출처를 확인한 다음 DOM 타입 없이 타입 검사를 실행하고 서로 다른 포트에 Rust v1·v2 서버를 띄웁니다.

| 레지스트리에서 설치한 패키지 | TypeScript | Rust 서버 테스트 | 실패 · 취소 · 생략 |
| --- | --- | --- | --- |
| [npm](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51916369825/job/160518514591) · `http-json-contract@0.1.8` | 6.0.3 · 7.0.2 통과 | 193/193 | 0 · 0 · 0 |
| [GitHub Packages](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51916369825/job/160513104365) · `@imhojeong/http-json-contract@0.1.8` | 6.0.3 · 7.0.2 통과 | 193/193 | 0 · 0 · 0 |

[첫 npm 설치 검사](https://github.com/IMHOJEONG/http-json-contract/actions/runs/51916369825/job/160513104779)는 게시용 2단계 인증 대기 중 시작됐습니다. 정확한 버전 조회가 120초 동안 E404를 반환해 설치 전에 종료됐습니다. 새 인증 링크로 승인을 마친 뒤 공개 레지스트리에서 버전과 무결성을 확인하고 같은 머지 커밋의 npm 작업만 다시 실행했습니다.

## v0.1.9 로컬 후보 검증

2026-12-28 KST에 `f375d45` 기반 로컬 브랜치 `codex/v0.1.9-contract-checks`의 작업 트리를 검사했습니다. [사용법](../README.md#목록-검사와-직전-통과-비교-v019) · [변경 이력](../CHANGELOG.md)

### 우선순위별 변경

| 순서 | 놓치던 사례 | 판정과 회귀 근거 |
| --- | --- | --- |
| P0 | 접근자가 호출될 때마다 단언이나 검사 함수를 바꿔 필수 검사가 생략됨 | [시나리오 준비](../src/index.ts)에서 한 번 읽은 값으로 검증과 실행을 진행합니다. 단언과 이름 있는 검사의 접근자 호출 수가 각각 한 번이며 실패를 검출했습니다. |
| P0 | 동기 파서가 이벤트 루프를 점유하면 제한을 넘겨 반환하거나 예외를 던져도 타이머가 늦게 실행됨 | 파서가 제어권을 돌려준 시점에 취소와 경과 시간을 확인합니다. 두 경우 모두 `TIMEOUT`, `parser`, HTTP 200을 확인했습니다. 라이브러리만으로 실행 중인 동기 코드를 강제 중단하지는 않습니다. |
| P0 | 복원한 헤더 목록의 null·접근자·잘못된 코드나 이름 때문에 원래 실패가 사라짐 | [오류 복원 검사](../examples/rust/consumer/guardrails.test.ts)에서 유효한 형제 항목만 보존하고 접근자를 실행하지 않았습니다. |
| P0 | 앞선 검사가 뒤 요청의 공유 헤더나 중첩 JSON을 고쳐 전체 실행과 단건 결과가 달라짐 | [CLI 실행기](../bin/execute.mjs)가 선택한 요청을 첫 호출 전에 복사합니다. `toJSON` 1회 호출, 순환 본문 `INVALID_REQUEST`, 지원 엔진의 `JSON.rawJSON` 큰 정수 보존도 검사했습니다. |
| P1 | 단일 필드 검사로는 빈 목록, 잘못된 행과 ID 중복을 함께 파악하기 어려움 | [목록·객체 검사](../src/collections.ts)에서 중복의 첫 인덱스, 누락·null·빈 문자열, 희소 배열, 안전 정수 범위, 비동기 콜백 거부, 진단 상한을 검사했습니다. `getContractIssues`가 허용 경로만 반환하며 ID 값은 복사하지 않습니다. |
| P1 | 여러 파서의 타입이 섞이거나 서버 대기 중 직전 정상 체크 상태를 잃음 | [타입 예제](../examples/rust/consumer/upgrade-types.ts)에서 동기·비동기·빈 응답을 함께 선언하고 다른 파서의 필드 접근을 거부했습니다. [감시 검사](../examples/rust/consumer/cli.test.ts)에서 `false → 대기 → 문자열 → null → true` 동안 통과한 boolean만 갱신했습니다. |
| P1 | 파일명과 검사 이름에 공백·따옴표·한글이 포함되면 복사한 단건 명령이 깨짐 | [재현 명령](../bin/report.mjs)은 POSIX와 PowerShell 문자열을 각각 검사했습니다. POSIX 셸에서는 생성된 명령을 직접 실행해 대상 한 건만 실패했습니다. |
| P2 | 잘못된 설정, 멈춘 모듈 로딩, 실패 재실행 범위와 CI 요약 불명확 | `run --validate`, `--timeout`, `--fail-fast`, `--only-failed FILE`, `--summary github`를 선택적으로 적용합니다. 무한 루프를 종료하고 중복·빈 목록·사라진 이름·잘못된 보고서를 거부했습니다. 로컬 요약 파일에 단계와 코드만 남기고 이름에 포함된 표·HTML 문자를 이스케이프했습니다. |
| P2 | Rust 직렬화 규칙이나 소비자에 따라 같은 변경의 영향이 다름 | [Rust 예제](../examples/rust/src/main.rs)에서 `rename_all`, `flatten`, enum, 생략과 null, `u64::MAX` 문자열을 확인했습니다. [두 소비자 × 두 변경](../examples/rust/consumer/collections.test.ts) 중 필드 추가는 모두 통과했고 이름 변경은 체크박스에서만 실패했습니다. |

v0.1.8 설치본에서 P0 재현 5건이 모두 실패했습니다. 수정 후 같은 5건이 모두 통과했습니다. 동기 파서의 지연 반환과 지연 예외는 별도 사례로 셌습니다.

### 설치와 하위 호환성

macOS ARM64에서 두 로컬 tarball을 [설치 스크립트](../examples/rust/run.sh)로 매번 새 프로젝트에 설치했습니다. 두 패키지의 매니페스트를 제외한 19개 파일이 동일했습니다. 6회 모두 실제 Rust 서버 두 개를 실행했으며 실패·취소·생략은 0건입니다. 212건에는 CLI와 단위 검사도 포함됩니다.

| 로컬 설치본 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| `http-json-contract@0.1.9` | 212/212 | 212/212 | 212/212 |
| `@imhojeong/http-json-contract@0.1.9` | 212/212 | 212/212 | 212/212 |

- 모든 조합에서 DOM 타입 없이 TypeScript 6.0.3·7.0.2 검사를 통과했고, TypeScript 5.3.3의 DOM 기반 업그레이드 검사도 통과했습니다. 두 패키지의 최종 타입 예제는 5.3.3·5.9.3·6.0.3·7.0.2에서 따로 재확인했습니다.
- v0.1.8의 런타임 내보내기 16개를 유지하고 5개를 추가했습니다. 기존 시나리오와 오류 타입의 키, 첫 실패 기본값, CLI 기본 JSON v1과 종료 코드 0·1·2를 유지합니다. 추가 진단은 메모리에서 읽습니다.
- Node 24.22.1에서 v0.1.8(`f375d45`)과 v0.1.7(`e81646a`)의 서버와 소비자를 각각 복원했습니다. 임시 매니페스트의 설치 기대 버전만 바꾸고 기존 검사 코드를 그대로 실행해 193/193, 158/158이 통과했습니다.
- `inside-next`의 `dev` 스냅샷 `f03a0db`를 임시 폴더에 복사하고 후보 버전 확인값만 바꿨습니다. 소비자와 웹 앱에 로컬 npm tarball을 설치해 실제 PostgreSQL·Rust·Next.js 프로덕션 빌드에서 확인했습니다. TypeScript 5.9.3·7.0.2, 목록 검사 10건, 웹 테스트 13건, 정상 `/api/todos` 5건, Chrome 인증·체크박스 16건이 통과했습니다. 기존 Ky 파서에서 필드 추가를 허용하고 `completed → is_completed` 변경으로 5건 모두 실패하는 것을 확인했습니다. 단건 재현은 지정한 1건만 실패했습니다.
- [브라우저 데모](../scripts/browser-demo.test.mjs)는 Chrome 160에서 모듈 14개를 불러와 재실행과 실패 시나리오 7개를 확인했습니다. ID 중복은 `todos[1].id`와 첫 항목의 관계까지 확인합니다. [로컬 레지스트리 검사](../scripts/wait-for-published-version.test.mjs) 7건도 통과했습니다.

## v0.1.9 PR 검증

2026-12-28 KST에 [PR #12](https://github.com/IMHOJEONG/http-json-contract/pull/12)의 [구현 커밋 0fca676](https://github.com/IMHOJEONG/http-json-contract/commit/0fca6762a4932bb918358b4fa78b2affa67f6f9c)에서 [GitHub Actions 9개 조합](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499)을 확인했습니다. 각 작업에서 설치본 타입 검사가 DOM 타입 없이 TypeScript 6.0.3과 7.0.2로 통과했습니다. 서로 다른 포트의 Rust v1·v2 서버를 사용했고 CLI와 단위 검사를 포함한 212건이 모두 통과했습니다. 테스트 실패·취소·생략은 각 0건입니다.

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471541) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471415) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471536) |
| macOS | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471514) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471512) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471641) |
| Linux (Ubuntu) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471519) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471761) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52200033499/job/161419471222) |

- [단건 재현 검사](../examples/rust/consumer/cli.test.ts)는 CLI가 출력한 명령을 고정된 기대 문자열과 먼저 대조합니다. Windows 세 조합에서 PowerShell(`pwsh`)로 해당 명령에 `--format=json`을 붙여 실행했습니다. 공백·작은따옴표가 있는 파일명과 `-Todo's $HOME & 한글` 이름을 그대로 전달했고 출력에 민감한 요청 값은 없었습니다.
- 정상 검사와 실패 검사가 함께 있는 파일에서 지정한 한 건만 실행했습니다. 종료 코드 1, `passed: 0`, `failed: 1`, `waiting: 0`, `assertion` 단계의 `RESPONSE_ASSERTION_FAILED`를 확인해야 재현 검사가 통과합니다. Linux와 macOS에서도 같은 방식으로 `/bin/sh` 실행을 확인했습니다.
- Linux Node 24에서 TypeScript 5.3.3 업그레이드 예제, 레지스트리 재시도 7건과 Chrome 데모 재실행도 통과했습니다.

### macOS 단언 시간 제한 회귀 검사 보강

[문서 커밋 950f144의 첫 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52201588065/attempts/1)에서 GitHub 호스팅 macOS ARM64 러너가 배정되지 않아 세 작업이 시작 전에 취소됐습니다. [Node 26 재실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52201588065/job/161452707925)에서는 파서·단언 경계 검사가 HTTP 200 이후 `TIMEOUT`으로 실패해 211/212건이 통과했습니다. 기존 테스트는 25ms 파싱 후 단언을 1ms 안에 마쳐야 했습니다. 로그만으로 해당 1ms를 넘긴 직접 원인은 특정할 수 없습니다.

[회귀 테스트](../examples/rust/consumer/scenario.test.ts)에서만 단언 제한을 100ms로 설정하고 파서가 그 두 배를 기다리게 했습니다. 파싱 완료 후 단언 실행까지 순서대로 기록해 단언을 건너뛰면 실패합니다. 라이브러리의 시간 제한 동작은 유지했습니다. 로컬 macOS Node 26.8.1과 실제 Rust 서버에서 해당 검사 10회와 전체 212건이 통과했습니다. 임시 설치본에서만 단언 제한을 파싱 전부터 계산하게 바꾼 대조 실험은 예상대로 `assertion` 단계에서 `TIMEOUT`으로 실패했습니다.

## v0.1.9 게시본 설치 검증

2026-12-28 KST에 [PR #12](https://github.com/IMHOJEONG/http-json-contract/pull/12)를 `main`에 머지했습니다. [머지 커밋 b3b5bbc](https://github.com/IMHOJEONG/http-json-contract/commit/b3b5bbc1e731649f247cab16502896db0383996d)과 [PR 최종 커밋 173e99a](https://github.com/IMHOJEONG/http-json-contract/commit/173e99a45b09311a09321f63284bafddb1c8ce5d)의 파일이 일치했습니다.

[머지 커밋 CI](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022) 9개 조합에서 DOM 타입 없이 TypeScript 6.0.3·7.0.2로 설치본을 검사했습니다. 각 조합에서 Rust v1·v2 서버를 실행했고 CLI와 단위 검사를 포함해 212건이 통과했습니다. 실패·취소·생략은 모두 0건입니다. Windows 세 조합은 PowerShell로 의도한 실패 한 건만 재현했습니다. Linux Node 24에서는 TypeScript 5.3.3 업그레이드 예제, 레지스트리 검사 7건과 Chrome 데모도 통과했습니다.

| 운영체제 | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- |
| Windows | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374638) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374790) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374707) |
| macOS | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374328) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374597) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374676) |
| Linux (Ubuntu) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374776) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374655) | [212/212](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52279618022/job/161676374861) |

[GitHub Packages 게시 작업](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52280670334/job/161679939277)에서 `@imhojeong/http-json-contract@0.1.9`를 게시하고 빈 프로젝트에 설치해 ESM 가져오기를 확인했습니다. 게시한 파일의 SHA-1이 머지 커밋으로 만든 로컬 파일과 일치했습니다.

2026-12-28 20:27:25 KST에 [공개 npm 레지스트리](https://registry.npmjs.org/http-json-contract/0.1.9)에 `http-json-contract@0.1.9`가 등록됐습니다. `latest`가 `0.1.9`를 가리키고 정확한 버전과 `latest`의 SHA-1·SHA-512 모두 머지 커밋에서 만든 게시 파일과 일치했습니다.

macOS Node.js 24.22.1에서 빈 npm 캐시와 별도 임시 프로젝트를 사용해 공개 레지스트리의 `http-json-contract@0.1.9`를 설치했습니다. 설치 직후 잠금 파일에서 버전과 출처를 확인했습니다. DOM 타입 없이 TypeScript 6.0.3·7.0.2 타입 검사와 TypeScript 5.3.3 업그레이드 예제가 통과했습니다. Rust v1·v2를 다른 포트에서 실행한 전체 검사 212건이 통과했고 실패·취소·생략은 모두 0건입니다.

[게시본 검증 워크플로](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52281861971)에서 [설치 스크립트](../examples/rust/run.sh)로 레지스트리별 임시 프로젝트를 만듭니다. npm 잠금 파일의 버전과 다운로드 출처를 확인한 뒤 Ubuntu와 Node.js 24.22.1에서 타입 검사를 실행하고 서로 다른 포트에 Rust 서버 두 개를 띄웁니다.

| 레지스트리에서 설치한 패키지 | TypeScript | Rust 서버 포함 전체 검사 | 실패 · 취소 · 생략 |
| --- | --- | --- | --- |
| [npm](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52281861971/job/161695747752) · `http-json-contract@0.1.9` | 6.0.3 · 7.0.2 통과 | 212/212 | 0 · 0 · 0 |
| [GitHub Packages](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52281861971/job/161683852312) · `@imhojeong/http-json-contract@0.1.9` | 6.0.3 · 7.0.2 통과 | 212/212 | 0 · 0 · 0 |

[첫 npm 설치 작업](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52281861971/job/161683852615)은 게시 인증 대기 중에 시작됐습니다. 정확한 버전 조회가 120초 동안 `E404`를 반환해 설치와 계약 검사 전에 종료됐습니다. CLI가 게시 성공을 알린 직후에도 한동안 같은 응답이 나왔습니다. 재게시 없이 공개 조회와 무결성을 확인한 뒤 같은 머지 커밋에서 npm 작업만 다시 실행했고, [두 레지스트리 검증이 모두 통과했습니다](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52281861971/attempts/2).

### 검증 범위

- 새 `--summary github`의 파일 출력은 검사했으며 Actions 화면 렌더링은 확인하지 않았습니다.
- 직전 통과 비교는 단건 감시 프로세스 안에서만 동작합니다. 종료 후 기준값을 복구하거나 응답 원문을 저장하지 않습니다. 여러 소비자는 기존 `runContractMatrix`와 `createContractReport`로 명시한 조합을 평가합니다.

## v0.1.10 로컬 후보 검증

v0.1.9의 npm 설치본을 기준으로 감시 옵션에 따른 판정 차이와 동적 검사 누락을 재현했습니다. 아래 결과는 macOS에서 만든 로컬 후보에 해당합니다. 이후 원격 검사 결과는 [PR 검증](#v0110-pr-검증)에 정리했습니다.

### 변경과 회귀 기준

| 순서 | 확인한 문제 | 수정 결과와 근거 |
| --- | --- | --- |
| P0 | `watchValue`가 원본을 바꾸면 문자열 체크박스가 통과하고 선택 함수 예외는 파서 오류로 보였습니다. | [CLI 검사](../examples/rust/consumer/cli.test.ts)에서 판정 후 각 선택 함수에 별도 복제본을 전달합니다. 값 변경, 예외, 거부된 Promise, 복제 불가 객체에도 원래 계약 결과를 유지합니다. |
| P0 | 실행 도중 단계·소비자를 삭제하거나 매번 다른 `ok`를 읽으면 필수 검사를 놓쳤습니다. | [Flow·Matrix 검사](../examples/rust/consumer/flow.test.ts)에서 단계와 함수, 서버와 소비자 이름·값 참조를 고정했습니다. 결과를 한 번 읽고 보고서와 필수 조합 검사에 사용합니다. |
| P0 | `includeFieldPaths: "false"`가 필드 경로를 공개했습니다. 일부 URL은 사전 검사에서만 통과했습니다. | [설정 검사](../examples/rust/consumer/reliability.test.ts)에서 잘못된 공개 설정은 전송 전에 거부하고 포매터는 경로를 숨깁니다. 클라이언트와 사전 검사가 URL 경계 검사를 공유합니다. |
| P1 | 한 행에서 ID 중복과 필드 타입 오류 2개가 함께 발생했습니다. 필수 필드 25개가 누락돼도 최대 20개만 보였습니다. | [복합 진단](../src/collections.ts)으로 3건을 함께 확인하고 한도 50에서 25개를 수집합니다. 한도 1·20·25·50·1000과 희소 배열을 검사했습니다. 기본 체인의 첫 실패 중단과 JSON v1의 키는 유지합니다. |
| P1 | 실패 목록의 기존 GET이 같은 이름의 POST를 실행할 수 있었습니다. | [재현 검사](../examples/rust/consumer/cli.test.ts)에서 `--read-only`가 POST·PUT·PATCH·DELETE를 발견하면 선택된 요청 전체를 전송하지 않습니다. `--preflight`도 마지막 선언이 잘못되면 실행을 중단합니다. |
| P2 | 감시 프로세스가 끝나면 기준값이 사라지고, 일부 검사만 실행했는지 알기 어려웠습니다. | [비교 상태](../bin/comparison.mjs)에서 다중 항목과 24시간 기준 복원, 손상·만료 무시, 실패 후 기존 파일 보존을 확인했습니다. [상세 요약](../bin/report.mjs)은 구성·선택·실행·생략 수, 안전한 진단과 재현 명령을 표시합니다. |
| P2 | 두 레지스트리의 게시 시점이 다르면 한쪽 검증이 먼저 시작될 수 있었습니다. | [검증 워크플로](../.github/workflows/verify-published-packages.yml)에서 전체 또는 한 레지스트리만 선택합니다. 기본은 두 곳이며, [설치 스크립트](../examples/rust/run.sh)는 v0.1.7과 [v0.1.9 기존 소비자](../examples/rust/consumer/duplicate-install.test.ts)도 함께 검사합니다. |

### 설치본 및 실제 사용 프로젝트

[새 예제와 옵션](../README.md#복합-오류와-안전한-재현-v0110-후보) · [Rust 사례](../examples/rust/src/main.rs) · [Chrome 검사](../scripts/browser-demo.test.mjs)

| 로컬 설치본 | Node.js | TypeScript 6.0.3·7.0.2 및 5.3.3 업그레이드 | Rust v1·v2, CLI 및 단위 검사 |
| --- | --- | --- | --- |
| npm용 | 22.18.0 | 통과 | 227/227 |
| npm용 | 24.22.1 | 통과 | 227/227 |
| npm용 | 26.8.1 | 통과 | 227/227 |
| GitHub Packages용 | 24.22.1 | 통과 | 227/227 |

각각 독립된 임시 소비자에 설치했습니다. 기존 212건에 회귀 검사 15건을 추가했고 네 실행 모두 실패·취소·생략 0건입니다. 첫 실행에서 테스트가 `multiple-issues` 경로를 `issues` 키로 오인했습니다. 기본 JSON의 전체 구조와 값을 비교해 수정했고, 문서 갱신 후 재포장한 두 파일을 풀어 README만 달라졌음을 확인했습니다.

### 소비자와 브라우저 검증

- `inside-next`의 `dev` 머지 커밋 `4d6eb4b`와 동일한 트리를 임시 폴더에 복사했습니다. 검증 스크립트의 기대 버전만 0.1.10으로 바꾸고 파서·계약 코드는 그대로 유지했습니다. 임시 PostgreSQL과 Rust 서버를 기동하고 소비자와 웹 앱 양쪽에 로컬 npm용 파일을 설치했습니다.
- TypeScript 5.9.3·7.0.2와 기존 Ky 파서로 `GET /todos`의 필드 추가 통과, `completed` 이름 변경 검출을 각각 확인했습니다. 정상 `/api/todos` 5건이 통과했습니다. 이름 변경 사례에서는 예상한 실패를 검출하고 로그의 명령으로 체크박스 한 건만 다시 실패시켰습니다. 실제 서비스에 배포하지 않았습니다.
- Next.js 프로덕션 빌드, 인증·OAuth 테스트 13건과 Chrome 세션·체크박스 테스트 16건이 통과했습니다. 별도 라이브러리 데모는 Chrome 160에서 모듈 14개를 로드하고 두 계약 재실행과 오류 사례 8개를 확인했습니다.

### 추가로 발견한 레지스트리 캐시 문제

로컬 설치 검증에 `npm_config_prefer_offline=true`를 사용하자, 이전 버전만 포함한 HTTP 200 응답이 캐시에 남았습니다. 기존 조회 스크립트는 모의 서버에 실제로 1번만 요청하고 8초 뒤 E404로 종료했습니다. [정확한 버전 조회](../scripts/wait-for-published-version.mjs)에만 `--prefer-offline=false`를 적용했습니다. [대조 검사](../scripts/wait-for-published-version.test.mjs)에서 2번째 HTTP 요청으로 목표 버전을 확인했습니다. Node 22·24·26에서 각각 8/8건이 통과했습니다. E404만 재시도하고 401·403·500은 1회에 종료합니다.

## v0.1.10 PR 검증

[PR #13](https://github.com/IMHOJEONG/http-json-contract/pull/13)의 [구현 커밋 b5302ee](https://github.com/IMHOJEONG/http-json-contract/commit/b5302eeda942073c2c8c8c1438eeded21205daae)을 대상으로 [GitHub Actions](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536) 9개 조합이 모두 통과했습니다. 각 잡은 별도 프로젝트에 후보 패키지를 설치하고 DOM 타입 없이 TypeScript 6.0.3·7.0.2로 검사했습니다. 서로 다른 포트에서 Rust v1·v2를 실행했고, 아래 수치는 HTTP 계약·CLI·단위 검사를 합친 결과입니다. 실패·취소·생략은 각각 0건입니다.

| OS | Node 22.18.0 | Node 24.22.1 | Node 26.8.1 |
| --- | --- | --- | --- |
| Windows | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436232295) | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436232336) | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436232203) |
| macOS | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436232379) | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162466651219) | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162466651547) |
| Linux (Ubuntu) | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436232326) | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436232335) | [227/227](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436231843) |

[첫 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/attempts/1)에서 7개 조합이 통과했습니다. [macOS Node 26의 오류 안내](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436232278)에서 GitHub 호스팅 ARM64 러너의 용량 부족과 배정 실패를 확인했습니다. macOS Node 24·26은 첫 세 번 모두 테스트를 시작하기 전에 취소됐습니다. 두 잡만 재실행해 [네 번째 실행](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/attempts/4)에서 통과했습니다. 커밋과 러너 설정은 그대로 유지했습니다.

### 단건 재현과 Actions 화면

- Windows 3개 잡에서 [PowerShell 재현 검사](../examples/rust/consumer/cli.test.ts)가 공백·작은따옴표가 든 파일명과 한글·달러 기호가 든 검사 이름을 그대로 전달했습니다. 의도한 검사 한 건만 실행해 `assertion` 단계의 `RESPONSE_ASSERTION_FAILED`와 종료 코드 1을 확인했습니다. Linux와 macOS에서는 같은 검사를 POSIX 셸로 실행했습니다.
- [배포 조합 표](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/attempts/1#summary-162436232336)에서 서버 우선 배포에 필요한 3개 조합이 통과했습니다. 선택 조합인 Rust v1 × TypeScript v2는 `Read preferences` 단계에서 HTTP 200 응답을 파서가 거부해 `PARSER_ERROR`로 표시됐습니다.
- [상세 요약](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/attempts/1#summary-162436232335)의 [Rows 예제](../examples/rust/consumer/rows.contract.ts)는 의도한 실패입니다. 2개 선택, 1개 실행, 첫 실패 후 1개 생략을 확인했습니다. ID 중복, 문자열 자리에 null, boolean 자리에 문자열이 온 문제와 읽기 전용 재현 명령이 표시됐습니다. 비공개 쿼리 값과 허용하지 않은 필드 경로는 표시되지 않았습니다.
- [Linux Node 24](https://github.com/IMHOJEONG/http-json-contract/actions/runs/52504998536/job/162436232335)에서 TypeScript 5.3.3 업그레이드, 모의 레지스트리 8건과 Chrome 데모의 8개 오류 사례도 통과했습니다.

### 검증 범위

PR에서 설치한 파일은 로컬 빌드한 후보입니다. 레지스트리별 수동 검증 워크플로는 실행하지 않았습니다. main 머지, npm·GitHub Packages 게시와 게시본 설치 검증은 보류했습니다.

## 갱신 방법

개선 PR에서 구현과 회귀 테스트를 확인하면 해당 항목을 다음 작업에서 대상 버전으로 옮기고 테스트나 CI 링크를 붙입니다. 릴리스 게시를 확인한 뒤 게시된 버전과 npm 링크를 갱신합니다. 새 후보에는 실제로 놓치는 계약과 완료 기준을 한 줄씩 기록합니다.
