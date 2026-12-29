# 변경 이력

## v0.1.10 후보 (미게시)

- 감시 함수가 검사 판정을 바꾸던 문제를 수정했습니다. 복제·선택 오류는 비교 결과에만 표시합니다. Flow 단계, Matrix 조합과 배포 판정에 사용할 값을 한 번만 읽습니다.
- `collectContractIssues`, `contractIssuesTruncated`와 중첩 진단 한도 처리를 추가했습니다. 기존 체인, 오류 코드, CLI 기본 JSON v1과 종료 코드는 유지합니다.
- `run --preflight`, `run --read-only`, `--details`, `watchValues`, `--state-dir`를 추가했습니다. 브라우저 데모는 한 응답에서 세 가지 위반을 재현합니다.
- 게시 검증에서 대상 레지스트리를 선택할 수 있습니다. npm 캐시 우선 설정이 켜져 있어도 목표 버전의 등록 여부를 다시 조회합니다.
- 잘못된 로그 공개 설정과 호스트처럼 해석될 수 있는 경로를 거부합니다. `includeFieldPaths`에는 문자열 대신 boolean을 지정하세요. [사용법](README.md#복합-오류와-안전한-재현-v0110-후보) · [검증 이력](docs/improvements.md#v0110-로컬-후보-검증)

## v0.1.9 (2026-12-28)

- 동기 파서가 제한 시간 이후 반환하거나 예외를 던져도 `TIMEOUT`으로 기록합니다. 동적 단언을 한 번만 읽고 CLI에서 다른 검사가 공유 요청 헤더·JSON을 바꾸는 경우를 차단합니다. 복원한 헤더 오류에 잘못된 항목이 있어도 정상 항목을 보존합니다.
- `defineContracts`, `validateContractScenario`, `expectContractArray`, `expectContractObject`, `getContractIssues`를 추가했습니다. 기존 오류 코드와 기본 CLI JSON v1을 유지합니다.
- 로컬 감시의 직전 통과 비교, 단건 재현 명령, 설정 검사, 회차 시간 제한, 첫 실패 중단, 실패 목록 재실행, GitHub Actions 요약을 지원합니다.
- Rust 직렬화와 소비자별 호환성 사례, Chrome 데모의 ID 중복 검사를 추가했습니다. [사용법](README.md#목록-검사와-직전-통과-비교-v019) · [로컬 검증](docs/improvements.md#v019-로컬-후보-검증) · [PR 검증](docs/improvements.md#v019-pr-검증) · [게시본 설치 검증](docs/improvements.md#v019-게시본-설치-검증)

## v0.1.8 (2026-12-26)

- [CLI](README.md#로컬-감시와-단건-재현-cli-v018)로 시나리오 목록 조회, 이름을 지정한 단건 실행, 읽기 전용 감시와 JSON 출력을 지원합니다. 중복 옵션과 빈 선택을 거부하고 요청 전 검증한 메서드를 고정합니다. 감시 중에 파서를 저장하거나 서버를 재시작해도 다시 검사합니다.
- `runContractScenarioWithOptions(scenario, { assertionMode: "all" })`을 호출하면 한 응답에서 실패한 검사들을 선언 순서대로 보고합니다. 기본 동작은 첫 실패에서 멈춥니다.
- `expectContract(value).at("completed").toBeBoolean()`으로 누락·null·타입 오류를 구분합니다. 기대 상태를 전달하면 boolean 값 차이도 확인합니다. 최상위 오류 코드는 기존 `RESPONSE_ASSERTION_FAILED`를 유지합니다.
- v0.1.7 시나리오 키와 단일 인자 호출을 보존합니다. 설치본이 섞인 경우의 진단, 명시적 `undefined` 기대값 거부, 동기 단언의 시간 제한 검사, CLI 로딩 실패와 미완료 실행 구분을 추가했습니다.
- `getAssertionDetails(failure)`로 확장 진단을 읽습니다. 기존 실패 타입의 키를 유지하고 잘못된 추가 속성은 무시합니다. 구버전 HTTP 오류를 새 포매터에 전달해도 상태가 유지됩니다.
- CLI에서 공유 단언·기대 헤더 변경에 따른 거짓 통과를 막고, 즉시 발생한 미처리 Promise 거절을 검출합니다. Rust 데모의 모듈 누락을 고치고 Chrome 실행 검사를 추가했습니다.
- [사용법과 출력 예제](README.md#여러-단언과-기대값-진단-v018) · [게시 전 검증](docs/improvements.md#v018-후보-최종-호환성-점검) · [게시본 설치 검증](docs/improvements.md#v018-게시본-설치-검증)

## v0.1.7 (2026-12-16)

HTTP 200과 JSON 파싱이 성공해도 서버가 필드 이름을 바꾸면 앱이 잘못된 기본값을 사용할 수 있습니다. 이제 기존 파서가 반환한 값에 단언을 추가하고, 실패한 조건을 단계별로 확인할 수 있습니다.

### 새 기능

- `runContractScenario()`의 `assertResponse`에 함수 하나 또는 이름 있는 단언 목록을 전달합니다. 단언은 순서대로 실행하며 첫 실패에서 멈춥니다. `assertionTimeoutMs`는 전체 목록에 적용됩니다.
- `runContractFlow()`는 실패한 단계와 실행하지 않은 단계를 구분합니다. `createContractReport()`는 필수 조합과 선택 조합을 따로 표시합니다. 배포 판정에는 `requireNonEmptyPolicy: true`를 권장합니다.
- `formatScenarioFailure()`와 `JsonContractScenarioError.failure`에서 설정·헤더·응답 단언 오류를 확인합니다. 여러 헤더가 계약을 위반하면 `headerFailures`에 함께 기록됩니다.
- Rust 예제의 GitHub Actions 요약에는 실패한 서버와 앱 조합, 단계, 원인이 표시됩니다. 서버 기동 실패에는 별도 안내가 표시됩니다.

### v0.1.6 사용자가 확인할 사항

- `runContractMatrix()`의 `check`가 동기 또는 비동기로 `false`를 반환하면 해당 조합이 실패합니다. 이전에 반환값을 무시하던 콜백은 확인하세요. 새 흐름의 `run`에도 같은 규칙이 적용됩니다.
- 서버와 소비자 목록은 각각 한 항목 이상이어야 합니다. 필수 조합과 결과에 누락된 이름이나 공백뿐인 이름이 있으면 `ContractConfigurationError`가 발생합니다.
- `formatContractFailure()`와 `checkRequiredContractPairs()`는 기존 HTTP 실패 형식을 유지합니다. 시나리오와 흐름의 세부 진단에는 각각 `formatScenarioFailure()`와 `createContractReport()`를 사용하세요.
- 단언 이름은 로그에 표시됩니다. 정적 이름을 사용하고 동적 경로는 `pathTemplate`, 동적 스키마 키는 `includeFieldPaths: false` 또는 `allowedFieldPaths`로 보호하세요.

[사용 예제](README.md#파싱-결과의-동작-검사-v017) · [게시 전 검증](docs/improvements.md#v017-후보와-실제-웹-경계-계약) · [npm·GitHub Packages 게시본 설치 검증](docs/improvements.md#v017-게시본-설치-검증)
