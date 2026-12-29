# http-json-contract

Rust 서버의 HTTP JSON 응답을 **기존 TypeScript 파서로 읽어**, 앱이 의존하는 값과 동작이 그대로인지 검사하는 라이브러리입니다. HTTP 200과 유효한 JSON을 받아도 필드 누락, 이름 변경, 기본값 적용 때문에 앱의 동작은 달라질 수 있습니다.

[npm 패키지](https://www.npmjs.com/package/http-json-contract) · [GitHub 저장소와 예제](https://github.com/IMHOJEONG/http-json-contract)

[첫 계약 테스트](#실제-rust-서버와-첫-계약-테스트-실행) · [본문 없는 응답과 오류 코드](#본문-없는-응답-계약) · [개선 이력과 다음 작업](docs/improvements.md)

## npm으로 설치

Node.js 22.18.0 이상에서 사용할 수 있는 ESM 패키지이며, 런타임 의존성이 없습니다. 기존 TypeScript 프로젝트에서 개발 의존성으로 설치합니다.

```bash
npm install -D http-json-contract
```

설치 후 [첫 계약 테스트](#실제-rust-서버와-첫-계약-테스트-실행)에서 `200 OK`와 JSON 파싱이 모두 성공해도 알림 설정이 바뀌는 사례를 재현할 수 있습니다. 이 예제는 v0.1.6부터 실행할 수 있습니다. v0.1.7의 [이름 있는 단언](#파싱-결과의-동작-검사-v017)은 검사에 실패한 조건도 알려 줍니다.

### 로컬 감시와 단건 재현 CLI (v0.1.8)

CLI는 v0.1.8부터 패키지에 포함됩니다. 기존 프로젝트에서 v0.1.9로 업그레이드하려면 다음 명령을 실행하세요.

```bash
npm install -D --save-exact http-json-contract@0.1.9
```

프로젝트의 `contract.mjs`에서 시나리오 배열을 기본 내보내기로 제공합니다. 아래 예제는 Rust 예제 서버의 응답에서 두 번째 Todo의 완료 상태를 검사합니다. `API_BASE_URL`에는 실행 중인 테스트 서버 주소를 지정하세요.

```js
import { createJsonContractClient, expectContract } from "http-json-contract";

const client = createJsonContractClient({ baseUrl: process.env.API_BASE_URL });
export default [{
  name: "Todo 완료 상태",
  client,
  body: "json",
  request: { path: "/todos/schema/string-completed", expectedStatus: 200 },
  report: { pathTemplate: "/todos/schema/:variant", allowedFieldPaths: ["todos[*].completed"] },
  parse: JSON.parse,
  assertResponse({ todos }) {
    expectContract(todos[1]?.completed).at("todos[1].completed").toBeBoolean();
  },
}];
```

```bash
npx http-json-contract list
npx http-json-contract run --name "Todo 완료 상태"
npx http-json-contract watch --interval 1000
npx http-json-contract run --format json
```

- `--file`로 다른 ESM 파일을 지정합니다. 설정 파일과 가져온 모듈은 실행되므로 신뢰하는 프로젝트 파일을 사용하고 모듈 최상위에서 별도 요청을 보내지 마세요.
- `list`는 검사 이름을 보여줍니다. `run`은 선언 순서대로 모든 시나리오를 실행합니다. `--name`은 시나리오 한 건과 정확히 일치해야 합니다. 이름은 한 번만 읽고 중복되거나 없는 이름, 단일 옵션의 반복 지정, 빈 목록은 요청 전에 거부합니다. 단건 명령은 정확히 한 건을 실행해야 성공할 수 있습니다.
- `watch`는 GET·HEAD만 허용합니다. 한 회차가 끝난 후 기본 1초(최소 100ms)를 기다리고, 설정과 파서를 새로 불러옵니다. 회차 시작 때 선택한 요청과 메서드를 고정합니다. 사용자 모듈에서 직접 보내는 요청은 통제하지 않습니다. 서버에 연결할 수 없으면 `waiting`, 계약이 깨지면 `failed`, 정상화되면 `passed`를 표시합니다. 결과가 달라질 때만 출력합니다. Ctrl+C로 종료합니다.
- `--format json`은 단건 실행에서 JSON 하나를, 감시에서는 변경마다 한 줄씩 출력합니다. `version: 1`, `ok`, `summary`, `results`를 읽고 실패 시 `results[].phase`, `failure.code`, `failure.diagnostic` 또는 `failure.assertionFailures`로 원인을 확인합니다. CLI 설정 오류는 `error`로 보고합니다. 종료 코드는 성공 0, 계약 실패 1, 인자·모듈 로딩·이름 오류 2입니다.
- CLI의 단언 대기는 기본 5초이며 시나리오의 `assertionTimeoutMs`로 조정합니다. 시간 초과는 `TIMEOUT`과 `phase: "assertion"`으로 보고합니다. 모듈 로딩은 끝났지만 파서 등의 Promise가 미완료 상태로 남고 Node에서 처리할 작업이 사라지면 `EXECUTION_INCOMPLETE`로 종료합니다(코드 1). 감시에서는 다음 회차에 다시 검사합니다. 파서의 대기 시간은 클라이언트에서 `parserTimeoutMs`로 지정하세요.
- CLI는 실행 전 단언 이름과 함수, 기대 헤더, 보고 경로 목록을 복사합니다. 콜백이 공유하는 변수는 직접 관리하세요. 비동기 검사는 `for (const todo of todos) await check(todo)`처럼 모두 기다리세요. `forEach(async ...)`는 완료를 기다리지 않습니다. CLI가 다음 이벤트 루프 차례까지 처리되지 않은 거절을 감지하면 `UNHANDLED_REJECTION`으로 종료합니다(코드 1). 반환하지 않은 작업이 더 늦게 실패하면 감지하지 못할 수 있습니다.
- CLI는 기본적으로 URL과 필드 경로를 숨깁니다. 표시할 경로는 위 예제처럼 정적인 템플릿과 허용 목록으로 한정하세요. 시나리오·단언 이름에는 응답 값이나 비밀을 넣지 마세요.

### 복합 오류와 안전한 재현 (v0.1.10 후보)

아래 예제는 로컬 후보 패키지와 Rust 예제 서버를 사용합니다. 기존 `contract.mjs`의 배열 형식과 기본 JSON v1 출력은 유지됩니다. 이 절의 새 옵션은 v0.1.9에는 없습니다.

```js
import {
  collectContractIssues, createJsonContractClient,
  expectContractArray, expectContractObject,
} from "http-json-contract";

export default [{
  name: "Todo 목록",
  client: createJsonContractClient({ baseUrl: process.env.API_BASE_URL }),
  body: "json",
  request: { path: "/todos/schema/multiple-issues", expectedStatus: 200 },
  parse: JSON.parse,
  report: { allowedFieldPaths: ["[*].id", "[*].title", "[*].completed"] },
  watchValues: {
    first: data => data.todos[0]?.completed,
    second: data => data.todos[1]?.completed,
  },
  assertResponse({ todos }) {
    const rows = expectContractArray(todos).nonEmpty();
    collectContractIssues([
      () => rows.uniqueBy("id"),
      () => rows.each(row => expectContractObject(row).string("title")),
      () => rows.each(row => expectContractObject(row).boolean("completed")),
    ], { maxIssues: 20 });
  },
}];
```

```bash
npx http-json-contract run --validate
npx http-json-contract run --preflight --details --format=json > report.json
npx http-json-contract run --read-only --only-failed report.json --details
npx http-json-contract watch --name "Todo 목록" --compare-last-pass --state-dir .local/todo-dev
```

예제는 의도적으로 종료 코드 1을 반환합니다. 두 번째 행의 ID가 첫 행과 같고, `title`은 null이며 `completed`는 문자열입니다. 브라우저 데모에서 같은 사례를 선택할 수 있습니다. 위 예제에서 경로를 `/todos/schema/baseline`으로 바꿔 비교 기준을 만들 때는 해당 예제 응답에 없는 `title` 검사도 제거하세요.

- **여러 오류 수집** — `collectContractIssues`는 독립적인 동기 검사를 순서대로 실행합니다. 하나라도 실패하면 예외를 던집니다. `getContractIssues(error)`로 안전한 진단을 읽고 `contractIssuesTruncated(error)`로 제한 때문에 진단이나 남은 검사가 생략됐는지 확인합니다. 한 체인 안에서는 첫 실패에서 멈춥니다. 비동기 작업에는 기존 이름 있는 단언과 `assertionMode: "all"`을 사용하세요.
- **진단 한도** — 기본 20개이며 1~1000으로 지정합니다. 중첩 검사에 남은 한도를 적용하며, 시나리오별 보조 진단은 최대 1000개입니다. 한도 도달 후 생략된 행이 모두 잘못됐다는 뜻은 아닙니다.
- **요청 전 확인** — `run --preflight`는 선택한 모든 요청의 선언을 검사한 뒤 실행합니다. `run --read-only`는 같은 검사에 GET·HEAD 제한을 추가합니다. 예전 보고서의 검사 이름이 현재 POST 요청에 연결되면 첫 요청 전에 종료 코드 2를 반환합니다. 이 옵션은 계약에 선언된 메서드를 검사합니다. 설정 모듈, 사용자 코드, 커스텀 클라이언트 자체의 부작용은 격리하지 않습니다.
- **상세 결과** — `--details`는 `coverage`에 전체 선언 수, 선택 수, 실행 수, 선택 후 생략 수를 기록합니다. `--fail-fast`로 생략한 검사는 `--only-failed`가 재실행하지 않습니다. 전체 판정에는 필터 없이 다시 실행하세요. 실패한 행의 `issues`와 `truncated`는 상세 JSON에서만 추가됩니다. Actions에서는 `run --read-only --details --summary github`로 경로, 위반 원인과 GET·HEAD 단건 재현 명령을 표시합니다.
- **감시** — 기존 `watchValue` 하나 또는 `watchValues`에 공개 가능한 이름을 최대 32개 지정합니다. 검사 판정 후 각 선택 함수에 파싱 결과의 독립적인 복제본을 전달합니다. 예외, Promise 반환, 복제 불가는 `observation-error`로 표시합니다. 사용자 정의 클래스는 복제 시 메서드가 사라질 수 있으므로 데이터 필드를 선택하세요. 요청 대기와 실패는 통과 기준을 덮어쓰지 않습니다.
- **기준 저장** — 기본은 메모리 전용입니다. `--state-dir`를 지정하면 설정 파일 경로·검사 이름·항목 이름을 해시로 구분하고 boolean 기준과 시각만 저장합니다. 24시간이 지난 값은 무시합니다. 서버나 계정이 다르면 별도 디렉터리를 사용하고 버전 관리에서 제외하세요. 공개 가능한 비교값에만 사용하세요.

#### v0.1.9에서 올릴 때 확인할 점

`report.includeFieldPaths`에는 실제 boolean을 넣으세요. 환경변수는 `process.env.SHOW_FIELDS === "true"`처럼 변환합니다. 잘못된 공개 설정과 호스트로 해석될 수 있는 `//` 경로는 거부합니다. Flow와 Matrix의 단계, 축, 필수 조합과 판정 값은 실행 시점에 고정합니다. 사용자 데이터와 콜백 내부 상태는 직접 관리하세요. [검증 이력](docs/improvements.md#v0110-로컬-후보-검증)

### 목록 검사와 직전 통과 비교 (v0.1.9)

기존 `contract.mjs` 배열도 계속 동작합니다. 예제의 `baseline`을 `duplicate-id`로 바꾸면 두 항목의 ID가 같아지고, `string-completed`로 바꾸면 두 번째 체크박스 값이 문자열로 바뀝니다.

```js
import {
  createJsonContractClient, defineContracts, expectContractArray, expectContractObject,
} from "http-json-contract";

const client = createJsonContractClient({ baseUrl: process.env.API_BASE_URL });
export default defineContracts([{
  name: "Todo 체크박스",
  client, body: "json", parse: JSON.parse,
  request: { path: "/todos/schema/baseline", expectedStatus: 200 },
  report: { allowedFieldPaths: ["[*].id", "[*].completed"] },
  watchValue: data => data.todos[1]?.completed,
  assertResponse({ todos }) {
    expectContractArray(todos, { maxIssues: 10 }).nonEmpty().uniqueBy("id").each(row => {
      expectContractObject(row).required(["id", "completed"]).boolean("completed");
    });
  },
}]);
```

- `defineContracts`는 입력을 그대로 반환합니다. TypeScript에서는 [타입이 있는 파서](examples/rust/consumer/upgrade-types.ts)를 넘겨야 각 검사의 인수를 추론할 수 있습니다. `JSON.parse` 자체는 `any`를 반환합니다.
- `required`는 자체 데이터 속성을 검사합니다. `null`은 존재하는 값이고 `undefined`는 누락입니다. `string`은 빈 문자열을 허용하고 `nonEmptyString`은 공백만 있어도 실패합니다. `uniqueBy`는 공백이 아닌 문자열 또는 안전한 정수를 허용하고 `1`과 `"1"`을 구분합니다.
- 체인은 실패한 단계에서 멈춥니다. `each`는 동기 검사로 행별 실패를 모읍니다. 배열 진단은 기본 20개, `maxIssues`는 1~1000입니다. 독립적인 조건을 모두 실행하려면 이름 있는 단언과 `assertionMode: "all"`을 사용하세요.
- `runContractScenario`가 던진 오류를 `getContractIssues(error)`에 전달하면 `[{ code: "DUPLICATE_KEY", path: "[*].id", duplicateOf: 0 }]`처럼 첫 항목의 인덱스를 확인합니다. 경로는 검사한 배열 기준이며 `includeFieldPaths: false`로 숨깁니다. 진단은 메모리에만 남고 기존 오류 코드와 JSON v1은 유지됩니다.
- [Rust 직렬화와 소비자별 예제](examples/rust/consumer/collections.test.ts)는 `rename_all`, `flatten`, enum, 생략과 null, `u64` 문자열을 확인합니다. 서버가 `completed`를 변경하면 ID만 읽는 목록은 통과하고 체크박스 소비자는 실패합니다.

```bash
npx http-json-contract run --validate
npx http-json-contract watch --name "Todo 체크박스" --compare-last-pass --timeout 10000
npx http-json-contract run --format json > report.json
npx http-json-contract run --only-failed report.json --fail-fast
```

| 옵션 | 동작 |
| --- | --- |
| `run --validate` | 시나리오와 HTTP 요청 구성을 검사하고 이름을 출력합니다. `validateContractScenario`로도 검사할 수 있습니다. 모듈 로딩과 요청 직렬화는 실행되며 클라이언트·파서·단언을 호출하지 않습니다. |
| `watch --name NAME --compare-last-pass` | 동기 `watchValue`가 고른 boolean만 메모리에 보관합니다. 정상 `false` 이후 문자열이 오면 `last pass false, current string`으로 표시합니다. 연결 대기와 실패는 기준을 덮어쓰지 않습니다. JSON에서는 이 옵션을 켰을 때만 `comparison`이 추가됩니다. |
| `--timeout MS` | 모듈 로딩부터 검사 완료까지 한 회차의 워커를 제한합니다. 초과 시 `EXECUTION_TIMEOUT`으로 종료하며 감시 모드에서는 다시 시도합니다. 이미 전송된 요청의 서버 동작은 되돌리지 않습니다. |
| `run --only-failed FILE` | 명시한 JSON v1 보고서에서 `failed`인 시나리오를 현재 선언 순서로 실행합니다. 파일 자동 저장은 없습니다. 실패가 없거나 이름이 사라졌거나 입력이 잘못되면 종료 코드 2입니다. 쓰기 요청을 재실행할 때는 부작용을 확인하세요. |
| `run --fail-fast` | 첫 실패 후 중단하고 실제 실행한 시나리오만 집계합니다. |
| `run --summary github` | Actions의 `GITHUB_STEP_SUMMARY` 파일에 이름·결과·단계·오류 코드 표를 추가합니다. |
| `--shell posix` 또는 `--shell powershell` | 실패 시 텍스트 로그에 복사할 단건 명령을 표시합니다. Windows에서는 PowerShell, 그 외에는 POSIX 인용을 기본으로 씁니다. 파일명과 검사 이름은 로그에 표시되므로 고정된 공개 이름을 쓰세요. |

### 운영체제와 Node.js 지원 범위

GitHub Actions에서 Linux, macOS, Windows에 대해 Node.js `22.18.0`, [`.node-version`](.node-version)에 고정한 `24.22.1`, `26.8.1`로 패키지 설치본과 실제 Rust 서버 계약을 검사합니다. Node.js 22.18.0은 프로젝트가 선언한 최소 버전입니다. [CI 매트릭스](.github/workflows/rust-http-json-contract.yml) · [Node.js 22.18.0 릴리스 노트](https://nodejs.org/en/blog/release/v22.18.0)

이미 실행 중인 HTTP 서버를 검사하려면 Node.js, npm 및 서버 주소가 필요합니다. 저장소의 Rust 예제까지 로컬에서 실행하려면 Rust와 Cargo를 설치합니다. 전체 예제 명령인 `pnpm test:example`은 Bash를 사용하므로 Windows에서는 Git Bash에서 실행합니다. Windows에서 Rust의 기본 MSVC 대상용으로 서버를 빌드하려면 Visual Studio의 C++ 빌드 도구가 필요합니다. [Rust의 Windows 설치 안내](https://rust-lang.github.io/rustup/installation/windows.html)

### v0.1.2에서 v0.1.3으로 업그레이드

오류 코드 전체를 `Record<JsonContractErrorCode, string>`으로 매핑하거나 완전성을 검사하는 `switch`에서 처리한다면, 새 코드 `RESPONSE_TOO_LARGE`를 추가합니다. 이 코드는 `maxResponseBytes`를 지정한 요청의 본문이 한도를 초과했을 때 발생합니다.

```ts
import type { JsonContractErrorCode } from "http-json-contract";

const errorMessages = {
  ...previousErrorMessages,
  RESPONSE_TOO_LARGE: "응답 본문이 크기 제한을 초과했습니다.",
} satisfies Record<JsonContractErrorCode, string>;
```

JSON 응답의 잘못된 UTF-8은 `RESPONSE_BODY_ERROR`가 됩니다. 서버나 프록시가 `Content-Type`을 여러 번 보내면 `UNEXPECTED_CONTENT_TYPE`이 발생하므로 응답에 단일 값만 보내도록 수정합니다. 오류 메시지에는 서버 `origin`이 포함됩니다. 서버 주소와 독립적으로 오류를 분류하려면 `code`를 사용합니다. [실패 원인 분류](#실패-원인-분류)

### v0.1.3에서 v0.1.4로 업그레이드

v0.1.4에서는 기존 파서 콜백과 `JsonContractErrorCode`의 오류 코드를 사용할 수 있습니다. 스키마 연결, 실패 리포트, 파서 대기 제한은 원하는 테스트에 추가할 수 있습니다. 잘못된 `Content-Type` 매개변수는 `UNEXPECTED_CONTENT_TYPE`으로 보고합니다. [스키마 연결](#스키마로-응답-검사-v014) · [Content-Type 검증](#json-응답의-content-type-검증-v013)

### v0.1.4에서 v0.1.5로 업그레이드

- `formatContractFailure()`에 정적인 `pathTemplate`을 지정하면 요청 ID 대신 `/todos/:id` 같은 경로를 표시합니다. 응답의 동적 필드 키도 가리려면 `includeFieldPaths: false`로 스키마 필드 경로를 생략합니다. [실패 원인 분류](#실패-원인-분류)
- `runContractMatrix()`의 서버 목록과 소비자 목록에서 각각 고유한 이름을 사용합니다. 같은 목록에 중복 이름이 있으면 첫 검사 전에 `TypeError`로 거부됩니다. [배포 순서와 롤백 확인](#배포-순서와-롤백-확인)

## 실제 Rust 서버와 첫 계약 테스트 실행

### 1. Rust 서버 실행

별도 터미널에서 이 저장소를 복제하고 [Axum 예제 서버](examples/rust/src/main.rs)를 실행합니다. Rust와 Cargo가 필요합니다.

```bash
git clone https://github.com/IMHOJEONG/http-json-contract.git
cd http-json-contract
cargo run --locked --manifest-path examples/rust/Cargo.toml
```

서버는 임시 포트에 바인딩한 뒤 `http://127.0.0.1:49152` 같은 주소를 출력합니다. `GET /preferences`는 `emailNotifications: false`를 보내고, `?rename_field=true`를 붙이면 같은 값을 `email_notifications`라는 이름으로 보냅니다.

### 2. TypeScript 소비자에서 테스트 작성

npm 패키지를 설치한 TypeScript 프로젝트에 아래 코드를 `preferences.contract.test.mts`로 저장합니다. 예제 파서는 이전 응답과의 호환을 위해 필드가 없으면 `true`를 사용합니다. 실제 프로젝트에서는 이 함수를 앱의 기존 파서 import로 바꾸세요. [전체 소비자 테스트](examples/rust/consumer/contract.test.ts)

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient } from "http-json-contract";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "Set API_BASE_URL to the URL printed by the Rust server");

const api = createJsonContractClient({ baseUrl });

function parsePreferences(body: string) {
  const value: unknown = JSON.parse(body);
  if (value === null || typeof value !== "object") {
    throw new TypeError("Expected a preferences object");
  }

  const enabled =
    "emailNotifications" in value ? value.emailNotifications : true;
  if (typeof enabled !== "boolean") {
    throw new TypeError("Expected emailNotifications to be a boolean");
  }
  return { emailNotifications: enabled };
}

test("preserves an explicit email notification opt-out", async () => {
  const path =
    process.env.RENAME_FIELD === "1"
      ? "/preferences?rename_field=true"
      : "/preferences";
  const preferences = await api.get(path, parsePreferences);
  assert.equal(preferences.emailNotifications, false, "emailNotifications");
});
```

### 3. 정상 응답과 회귀 비교

아래 주소를 서버가 출력한 실제 주소로 바꿉니다. 첫 번째 실행은 통과합니다. 두 번째 실행은 HTTP 200을 받고 파싱에도 성공하지만, 파서가 바뀐 필드 이름을 인식하지 못해 `false` 대신 `true`를 반환하므로 실패합니다.

```bash
export API_BASE_URL=http://127.0.0.1:49152
node --test preferences.contract.test.mts
RENAME_FIELD=1 node --test preferences.contract.test.mts
```

Windows PowerShell에서는 같은 테스트를 아래처럼 실행합니다. 주소는 서버가 출력한 값으로 바꿉니다.

```powershell
$env:API_BASE_URL = "http://127.0.0.1:49152"
node --test preferences.contract.test.mts
$env:RENAME_FIELD = "1"
try {
  node --test preferences.contract.test.mts
} finally {
  Remove-Item Env:RENAME_FIELD
}
```

## 공개 API

- `createJsonContractClient({ baseUrl, timeoutMs })`에 경로나 인증 정보가 없는 HTTP(S) origin을 넘깁니다. 타임아웃의 기본값은 5초입니다.
- `client.get(path, parse)`는 같은 origin의 경로와 동기 또는 비동기 파서를 받습니다. 경로에 쿼리 문자열을 붙일 수 있습니다.
- HTTP 200과 `application/json` 또는 `application/*+json`을 확인한 뒤 응답 본문 원문을 파서에 전달합니다. 반환 타입은 파서에서 추론되며, 앱이 어떤 값에 의존하는지는 각 테스트에서 단언합니다.

### 스키마로 응답 검사 (v0.1.4)

`parseWithSchema(schema)`는 이미 사용 중인 Standard Schema 호환 스키마를 `get()`과 `request()`에 넘길 파서로 바꿉니다. Zod와 Valibot에서 비동기 검증을 사용할 수 있으며, 반환 타입은 스키마의 출력에서 추론됩니다. [Standard Schema 명세](https://standardschema.dev/) · [Rust 응답과 두 검증기 테스트](examples/rust/consumer/schema.test.ts)

```ts
import { createJsonContractClient, formatContractFailure, parseWithSchema } from "http-json-contract";
import { z } from "zod";

const api = createJsonContractClient({ baseUrl: "http://127.0.0.1:49152" });
const parse = parseWithSchema(z.object({
  todos: z.array(z.object({ id: z.number(), completed: z.boolean() })),
}));

try {
  await api.get("/todos/schema/string-completed", parse);
} catch (error) {
  throw new Error(JSON.stringify(formatContractFailure("GET /todos 완료 상태", error)));
}
```

예제 스키마에서 `priority`가 추가된 응답은 통과합니다. 두 번째 항목의 `completed`가 누락되거나 문자열 `"false"`로 오면 리포트의 코드가 `PARSER_ERROR`이고 `fieldPaths`에 `todos[1].completed`가 들어갑니다. 리포트는 테스트 이름, 요청 경로와 서버, 상태 코드, 스키마 경로를 담습니다. 원본 본문과 헤더, 쿼리 값, 파서 예외의 메시지는 리포트에 복사하지 않습니다. 테스트 이름과 동적 필드명에는 공개 가능한 값을 사용합니다.

`parseWithSchema()`에서 JSON 문법이 깨지면 `phase: "json"`을 기록합니다. 유효한 JSON이 스키마와 어긋나면 `phase: "schema"`와 필드 경로를 기록합니다. 두 경우 모두 `PARSER_ERROR`로 분류합니다. [JSON·스키마 구분 테스트](examples/rust/consumer/schema.test.ts)

예제는 별도 `node --test` 프로세스에서 고정 필드의 스키마 오류, 원문을 포함한 파서 오류, Zod와 Valibot의 동적 키 오류를 재현합니다. 부모 테스트는 합성 응답 값·인증 헤더 값·쿼리 값이 출력에서 빠지고, 두 검증기의 동적 키가 전체 경로 생략과 허용 목록을 각각 적용한 리포트에 남지 않는지 확인합니다. [실패 예제](examples/rust/consumer/schema-failure-example.ts) · [로그 검증](examples/rust/consumer/ci-examples.test.ts)

#### Rust의 큰 정수 ID 검증

Rust의 `u64` ID가 JavaScript의 안전 정수 범위를 넘을 수 있으면 `id.to_string()`으로 JSON 문자열을 보냅니다. Rust 예제의 `/documents/ids`에서 이 응답을 십진수 문자열 스키마로 검사합니다. [Rust 응답 예제](examples/rust/src/main.rs) · [ID 계약 테스트](examples/rust/consumer/document-ids.test.ts)

```ts
const parseDocumentIds = parseWithSchema(z.array(z.object({
  id: z.string().regex(/^(0|[1-9]\d*)$/),
})));
const documents = await api.get("/documents/ids", parseDocumentIds);
```

같은 ID를 JSON 숫자로 보내는 `/documents/ids/numeric`에서는 `9007199254740992`와 `9007199254740993`이 파싱 뒤 같은 값이 되고 `z.number()` 검사를 통과합니다. 숫자 계약을 유지해야 하면 `z.int().nonnegative()`로 검사합니다. 예제에서 이 스키마는 안전 범위에 있는 첫 ID를 허용하고 범위를 넘는 두 ID를 `[1].id`와 `[2].id`로 보고합니다. [JSON 숫자 정밀도 기준](https://www.rfc-editor.org/rfc/rfc8259.html#section-6)

### 요청 API (v0.1.2)

`client.request(options, parse)`는 `path`와 함께 `method`, `headers`, `json`, `expectedStatus`를 받습니다. 기본 메서드와 상태 코드는 `GET`과 `200`입니다. `json`을 넘기면 JSON으로 직렬화하고 `Content-Type`의 기본값으로 `application/json`을 사용합니다. `Accept`의 기본값은 `application/json`입니다. 아래 `api`와 `parsePreferences`는 앞의 테스트에서 가져옵니다.

```ts
const preferences = await api.request(
  {
    path: "/preferences",
    method: "POST",
    headers: { "x-contract-client": "typescript" },
    json: { locale: "en-US", emailNotifications: false },
    expectedStatus: 201,
  },
  parsePreferences,
);
assert.equal(preferences.emailNotifications, false);
```

`expectedStatus: 422`처럼 오류 응답의 상태 코드도 지정할 수 있습니다. `request()`는 `application/json`과 `application/problem+json` 같은 `application/*+json`을 지원합니다. v0.1.3부터 `application/vnd.acme!problem+json`처럼 미디어 하위 유형에 `!`, `#`, `$`, `&`, `^`가 포함된 경우에도 파서를 호출합니다. [요청 테스트](examples/rust/consumer/request.test.ts) · [RFC 6838의 미디어 타입 이름 규칙](https://www.rfc-editor.org/rfc/rfc6838.html#section-4.2)

`createJsonContractClient()`는 v0.1.3부터 `JsonContractMetadataClient`를 반환합니다. 직접 만든 테스트 더블에는 필요한 메서드에 따라 `JsonContractClient` 또는 `JsonContractRequestClient` 타입을 사용할 수 있습니다.

### JSON 응답의 Content-Type 검증 (v0.1.3)

`get()`, `request()`, `requestWithMetadata()`는 JSON 응답에 단일 `Content-Type` 값을 요구합니다. Fetch가 여러 헤더를 하나로 합치는 경우, 따옴표 밖 쉼표에서 중복을 검출합니다. `UNEXPECTED_CONTENT_TYPE`은 파서를 호출하기 전에 발생하며, 오류의 `contentType`에는 Fetch가 받은 값이 남습니다.

| 응답 헤더 사례 | 결과 |
| --- | --- |
| `application/json; charset=utf-8`과 `text/plain`이 함께 있음 | `UNEXPECTED_CONTENT_TYPE` |
| 같은 `application/json; charset=utf-8` 헤더가 반복됨 | `UNEXPECTED_CONTENT_TYPE` |
| `application/json; profile="a,b"` | 통과 |
| `application/json; profile="a\",b"` | 통과. 이스케이프된 따옴표 뒤의 쉼표도 매개변수 값에 포함 |
| `application/json; profile="a,b"` 뒤에 두 번째 헤더가 있음 | `UNEXPECTED_CONTENT_TYPE` |
| `application/json; charset` 또는 `application/json; charset=` | v0.1.4부터 `UNEXPECTED_CONTENT_TYPE` |
| `application/json; profile="a,b" trailing` | v0.1.4부터 `UNEXPECTED_CONTENT_TYPE` |
| `application/json; charset=utf-8; ; profile="a;b,c";` | 통과. RFC 9110의 빈 매개변수 구간과 따옴표 안 구분자 허용 |

[실제 Rust 서버 회귀 테스트](examples/rust/consumer/request.test.ts) · [RFC 9110 Content-Type 규칙](https://www.rfc-editor.org/rfc/rfc9110.html#section-8.3)

### JSON 본문과 응답 헤더 계약 (v0.1.3)

`client.requestWithMetadata(options, parse)`는 파싱한 `data`와 HTTP `status`, Fetch `headers`를 함께 반환합니다. 상태 코드와 JSON 미디어 타입, 본문 파싱은 `request()`와 같은 기준으로 확인합니다. 앱이 의존하는 헤더 값은 테스트에서 단언합니다.

```ts
const { data, status, headers } = await api.requestWithMetadata(
  {
    path: "/preferences",
    method: "POST",
    headers: { "x-contract-client": "typescript" },
    json: { locale: "en-US", emailNotifications: false },
    expectedStatus: 201,
  },
  parsePreferences,
);
assert.equal(status, 201);
assert.equal(data.emailNotifications, false);
assert.equal(headers.get("location"), "/preferences");
```

Rust 예제에서 `?omit_location=true`를 붙이면 같은 `201`과 JSON을 보냅니다. 헤더가 빠져 `headers.get("location")`은 `null`을 반환하고 마지막 단언이 실패합니다. [헤더 계약 테스트](examples/rust/consumer/request.test.ts)

### JSON 응답 크기 제한 (v0.1.3)

`createJsonContractClient()`에 양의 안전 정수인 `maxResponseBytes`를 지정하면 `get()`, `request()`, `requestWithMetadata()`가 읽을 수 있는 JSON 본문 크기를 제한합니다. 기본값은 제한 없음입니다.

```ts
const limited = createJsonContractClient({
  baseUrl,
  maxResponseBytes: 64 * 1024,
});
const preferences = await limited.get("/preferences", parsePreferences);
```

Fetch에서 전달받는 실제 본문 바이트를 누적하므로 `Content-Length`가 없는 응답도 검사합니다. gzip 응답은 압축을 푼 뒤의 바이트를 셉니다. 한도와 같은 크기까지 허용하며, 한도를 초과하면 스트림 읽기를 취소하고 파서 실행 전에 `RESPONSE_TOO_LARGE`를 보고합니다. 한도에 닿기 전에 본문 읽기 시간이 초과되면 `TIMEOUT`을 보고합니다. [응답 크기 회귀 테스트](examples/rust/consumer/request.test.ts)

### 본문 없는 응답 계약

`client.requestWithoutBody(options)`는 기대 상태 코드와 Fetch에서 읽을 수 있는 응답 본문을 확인합니다. 본문이 비어 있으면 `{ status, headers }`를 반환합니다. **v0.1.3부터 본문이 비어 있는 `200 OK`도 통과합니다.**

| 응답 | 설정 또는 결과 |
| --- | --- |
| 본문이 빈 `200 OK` | 기본 기대 상태 코드인 `200`으로 통과 |
| `204 No Content` | `expectedStatus: 204`를 지정하면 통과 |
| 본문이 없는 `HEAD 200` | `method: "HEAD"`로 요청하고 반환값에서 응답 헤더 확인 |
| 본문에 데이터가 있음 | `UNEXPECTED_RESPONSE_BODY` |
| 응답 스트림을 읽는 중 오류 발생 | `RESPONSE_BODY_ERROR` |
| 응답 본문 읽기 시간 초과 | `TIMEOUT` |

아래 예제는 Rust 서버에서 빈 `200 OK`, `204`, `HEAD` 응답을 확인합니다. [실제 Rust 서버를 사용하는 테스트](examples/rust/consumer/no-content.test.ts) · [HTTP 응답 규칙](https://www.rfc-editor.org/rfc/rfc9110.html#section-6.4.1)

```ts
const empty = await api.requestWithoutBody({ path: "/empty-response" });
assert.equal(empty.status, 200);

const deleted = await api.requestWithoutBody({
  path: "/documents/42",
  method: "DELETE",
  expectedStatus: 204,
});
assert.equal(deleted.headers.get("cache-control"), "no-store");

const metadata = await api.requestWithoutBody({
  path: "/documents",
  method: "HEAD",
});
assert.equal(metadata.headers.get("etag"), '"docs-v1"');
```

### 실패 원인 분류

`JsonContractError.code`로 실패 지점을 분류할 수 있습니다. 클라이언트가 만든 에러에는 `method`, 쿼리를 제외한 `path`, `origin`, `expectedStatus`가 들어갑니다. `origin`은 에러 메시지에도 표시되므로 두 서버의 같은 경로에서 실패해도 어느 서버에서 발생했는지 확인할 수 있습니다. 응답을 받은 경우 `status`와 `contentType`이 추가되고, 원본 예외가 있으면 `cause`에 보존됩니다. 잘못된 클라이언트 설정이나 다른 origin을 가리키는 경로는 `TypeError` 또는 `RangeError`로 보고합니다.

v0.1.5부터 동적 경로가 있는 테스트에서 `formatContractFailure()`의 세 번째 인자로 정적인 `pathTemplate`을 지정할 수 있습니다. 두 인자만 사용하면 리포트의 `path`에는 쿼리를 제외한 요청 경로가 표시됩니다. 실제 ID가 들어갈 수 있는 요청에는 `/api/todos/:id`처럼 작성합니다. 이 옵션은 포맷된 리포트에 적용되므로 CI에는 정적인 테스트 이름과 포맷된 결과를 출력합니다.

공개 로그에는 `formatContractFailure()`, `formatScenarioFailure()` 또는 `createContractReport()`의 결과를 사용합니다. 원본 오류의 `cause`와 매트릭스의 `error`에는 파서가 받은 본문이나 인증 정보가 남을 수 있습니다. 서버·소비자·단계·단언 이름은 그대로 표시하므로 고정된 공개 이름을 지정합니다. 서버 주소의 `origin`과 경로에 노출해도 되는 정보만 담고, 경로에 실제 ID가 있으면 시나리오의 `report.pathTemplate`을 지정합니다.

응답 객체의 동적 키가 스키마 검사 경로에 들어갈 수 있으면 `includeFieldPaths: false`로 리포트의 `fieldPaths`를 생략합니다. 응답의 상태, 오류 코드와 스키마 실패 단계는 계속 표시됩니다. [Zod·Valibot 로그 검증](examples/rust/consumer/ci-examples.test.ts)

v0.1.6의 `allowedFieldPaths`로 공개할 스키마 경로를 지정할 수 있습니다. 정확한 경로인 `todos[1].completed`나 일부 숫자 인덱스를 `[*]`로 바꾼 `teams[0].todos[*].completed`를 허용하면, 리포트에는 일치한 허용 목록 값이 표시됩니다. `[*]`는 숫자 인덱스와 일치합니다. 일치하는 경로가 없으면 빈 배열을 표시하고, `includeFieldPaths: false`를 함께 쓰면 `fieldPaths`를 생략합니다. [허용 목록 예제](examples/rust/consumer/schema-failure-example.ts)

```ts
try {
  await client.request({ path, expectedStatus: 401 }, parseAuthError);
} catch (error) {
  throw new Error(JSON.stringify(
    formatContractFailure("GET Todo 인증 실패", error, {
      pathTemplate: "/api/todos/:id",
      includeFieldPaths: false,
    }),
  ));
}
```

| 코드 | 의미 |
| --- | --- |
| `INVALID_REQUEST` | 요청 구성 또는 JSON 직렬화 실패 |
| `REQUEST_FAILED` | 네트워크나 전송 실패, 또는 호출자의 요청 취소 |
| `TIMEOUT` | 요청, 응답 본문 읽기, 파서 또는 응답 단언의 설정된 대기 시간 초과 |
| `UNEXPECTED_STATUS` | 응답 상태가 테스트에서 기대한 값과 다름 |
| `UNEXPECTED_CONTENT_TYPE` | 단일 JSON 미디어 타입을 확인할 수 없음. 중복 헤더 포함 |
| `UNEXPECTED_RESPONSE_BODY` | 빈 응답을 기대했지만 본문에서 데이터가 읽힘 |
| `RESPONSE_TOO_LARGE` | JSON 응답 본문이 설정한 바이트 한도를 초과함 |
| `RESPONSE_BODY_ERROR` | 응답 본문 읽기 실패 또는 JSON 본문의 잘못된 UTF-8 |
| `PARSER_ERROR` | 소비자 파서 실행 실패 |

`timeoutMs`는 요청과 응답 본문 읽기에 적용됩니다. 예를 들어 서버가 `200 OK` 헤더를 보낸 뒤 본문 전송을 멈추면 `request()`와 `requestWithoutBody()` 모두 `TIMEOUT`을 반환하고, 오류의 `status`에는 이미 받은 `200`이 남습니다. [JSON 응답 테스트](examples/rust/consumer/request.test.ts) · [빈 응답 테스트](examples/rust/consumer/no-content.test.ts)

v0.1.6부터 요청 옵션의 `signal`에 호출자의 `AbortSignal`을 넘길 수 있습니다. 이미 취소된 요청은 본문을 직렬화하거나 전송하기 전에 중단합니다. 호출자가 헤더를 기다리거나 본문을 읽는 중에 취소하면 `REQUEST_FAILED`와 `aborted: true`를 기록합니다. 클라이언트의 응답 읽기 제한이 먼저 지나면 `TIMEOUT`을 기록합니다. 파서 결과를 기다리는 중에 호출자가 취소하면 `REQUEST_FAILED`, `aborted: true`, `phase: "parser"`를 기록하며, 이미 실행 중인 파서가 나중에 성공하거나 실패해도 반환한 결과는 바뀌지 않습니다. [취소 회귀 테스트](examples/rust/consumer/response-cancellation.test.ts)

상태 또는 콘텐츠 타입이 다르거나 빈 응답에서 본문 바이트를 읽었다면, 스트림 취소를 시작한 뒤 해당 계약 오류를 반환합니다. 읽지 않은 복제 응답 때문에 취소가 대기 중이어도 오류를 받을 수 있습니다. [복제 응답 회귀 테스트](examples/rust/consumer/response-cancellation.test.ts)

파서 결과를 기다리는 시간을 제한하려면 `createJsonContractClient({ baseUrl, parserTimeoutMs: 500 })`을 사용합니다. 본문을 읽고 디코딩한 뒤 파서 호출 시점부터 밀리초를 셉니다. 파서 대기 제한이 먼저 지나면 상태 코드와 함께 `TIMEOUT`, `phase: "parser"`를 기록합니다. 옵션을 생략하면 호출자 신호나 파서 결과를 기다립니다. 파서 내부의 비동기 작업까지 취소하려면 파서에서 같은 신호를 전달하고 처리합니다.

v0.1.3부터 JSON 본문에 잘못된 UTF-8 바이트가 들어 있으면 소비자 파서를 호출하기 전에 `RESPONSE_BODY_ERROR`를 보고합니다. 오류 메시지의 `invalid UTF-8`로 인코딩 문제를 확인할 수 있습니다. 정상 한글, 이모지, 본문에 실제로 포함된 `�` 문자는 그대로 전달합니다. [UTF-8 회귀 테스트](examples/rust/consumer/request.test.ts) · [RFC 8259 §8.1](https://www.rfc-editor.org/rfc/rfc8259.html#section-8.1)

### 별도 주소에서 실행 중인 Rust 버전 비교

두 Axum 서버를 별도 터미널에서 실행합니다. `PREFERENCES_VERSION`으로 각 서버가 같은 `GET /preferences` 경로에 어떤 버전의 응답을 보낼지 선택합니다.

```bash
# 터미널 1
PREFERENCES_VERSION=v1 BIND_ADDR=127.0.0.1:4101 cargo run --locked --manifest-path examples/rust/Cargo.toml
# 터미널 2
PREFERENCES_VERSION=v2 BIND_ADDR=127.0.0.1:4102 cargo run --locked --manifest-path examples/rust/Cargo.toml
```

저장소 루트에서 라이브러리를 빌드한 뒤 두 서버의 주소를 테스트에 전달합니다.

```bash
pnpm build
API_BASE_URL=http://127.0.0.1:4101 CANDIDATE_API_BASE_URL=http://127.0.0.1:4102 \
  node --test examples/rust/consumer/version-compatibility.test.ts
```

#### 배포 순서와 롤백 확인

Rust v2는 `theme`을 추가합니다. TypeScript v1은 기존 필드를 읽고, TypeScript v2는 `theme`도 필수로 읽습니다. 같은 `GET /preferences`에 네 조합을 실행합니다. [TypeScript 구·신 파서](examples/rust/consumer/preferences.ts) · [버전 호환성 테스트](examples/rust/consumer/version-compatibility.test.ts)

| Rust 서버 | TypeScript 파서 | 계약 결과 |
| --- | --- | --- |
| v1 | v1 | 통과. 기존 환경에서 `locale`과 알림 수신 거부 값이 유지됨 |
| v2 | v1 | 통과. 서버를 먼저 배포해도 기존 앱 동작이 유지됨 |
| v1 | v2 | `PARSER_ERROR`. 앱을 먼저 배포하거나 서버만 롤백하면 필수 `theme`이 누락됨 |
| v2 | v2 | 통과. 새 앱이 `theme: "system"`을 읽음 |

예제는 세 조합의 성공과 Rust v1·TypeScript v2 조합의 실패를 각각 단언합니다. 프로젝트에서 앱 선배포나 서버 단독 롤백을 지원하려면 해당 조합도 성공해야 합니다. 예를 들어 `theme`에 안전한 기본값을 넣고, 그 값이 유지되는지 검사할 수 있습니다.

필드 추가와 이름 변경도 비교합니다. v2에서 `?rename_field=true`로 필드 이름을 바꾸면 기존 파서가 수신 거부 값 `false` 대신 기본값 `true`를 반환하고, 테스트는 이 차이를 검출합니다.

v0.1.4의 `runContractMatrix({ servers, consumers, check })`는 서버 두 개와 소비자 두 개를 조합합니다. 각 항목은 `{ name, value }`이며, `check`에서 기존 파서와 앱 동작 단언을 실행합니다. 네 결과는 서버 순서와 소비자 순서대로 반환됩니다. 실패한 조합에는 원본 오류와 `ok: false`가 남으므로, 테스트에서 배포에 필요한 조합이 모두 성공했는지 판단할 수 있습니다. [배포 조합 헬퍼 예제](examples/rust/consumer/version-compatibility.test.ts)

v0.1.5부터 서버 목록과 소비자 목록에는 각각 고유한 `name`을 지정합니다. 같은 목록 안에 중복 이름이 있으면 첫 `check`를 호출하기 전에 `TypeError`로 거부됩니다. 서버 `v1`과 소비자 `v1`처럼 서로 다른 목록에서 같은 이름을 사용할 수 있습니다. [이름 중복 회귀 테스트](examples/rust/consumer/version-compatibility.test.ts)

v0.1.6의 `checkRequiredContractPairs(results, required, options)`에 필수 `{ server, consumer }` 목록을 넘깁니다. 각 결과의 `ok`는 불리언이어야 하며, JSON에서 가져온 문자열 `"false"`나 누락된 값은 `TypeError`로 거부합니다. 결과가 빠진 조합은 `kind: "missing"`, 결과가 두 건 이상인 조합은 `kind: "ambiguous"`, 실패한 조합은 `kind: "failed"`로 보고합니다. 실패 항목에는 `formatContractFailure()`로 선택한 필드만 들어갑니다. 반환 배열이 비어 있으면 각 필수 조합의 결과가 한 건씩 있고 모두 통과한 것입니다. [배포 정책 예제](examples/rust/consumer/deployment-policy-example.ts)

위의 Rust v1·v2 서버 주소를 환경 변수에 설정하고 아래 예제를 실행합니다. 기본 정책은 서버 선배포에 필요한 조합을 검사해 종료 코드 `0`을 반환합니다. `REQUIRE_SERVER_ROLLBACK=1`을 설정하면 새 앱과 구 서버의 조합도 필수가 되고, 이 예제에서는 `PARSER_ERROR`와 해당 조합 이름이 출력되며 종료 코드 `1`을 반환합니다. [배포 정책 예제](examples/rust/consumer/deployment-policy-example.ts)

```bash
API_BASE_URL=http://127.0.0.1:4101 CANDIDATE_API_BASE_URL=http://127.0.0.1:4102 \
  node --test examples/rust/consumer/deployment-policy-example.ts
API_BASE_URL=http://127.0.0.1:4101 CANDIDATE_API_BASE_URL=http://127.0.0.1:4102 \
  REQUIRE_SERVER_ROLLBACK=1 node --test examples/rust/consumer/deployment-policy-example.ts
```

#### PATCH에서 필드 누락과 null 구분

Rust 예제의 `PATCH /documents/42`는 `summary`를 생략하면 원래 값 `"Intro"`를 유지하고, `summary: null`을 보내면 요약을 비웁니다. 소비자 테스트는 같은 엔드포인트와 파서로 두 요청의 결과를 각각 확인합니다. [PATCH 계약 테스트](examples/rust/consumer/document-patch.test.ts)

## GitHub Actions에서 실행

[워크플로 전체 설정](.github/workflows/rust-http-json-contract.yml)은 PR, `main` 푸시, 수동 실행에서 작동합니다. 운영체제와 Node.js의 각 조합에서 Rust 1.96.0으로 아래 명령을 실행합니다.

```yaml
- name: Install dependencies
  run: pnpm install --frozen-lockfile --ignore-scripts

- name: Verify installed types, Rust contracts, and deployment combinations
  shell: bash
  env:
    TYPESCRIPT_COMPAT_VERSION: '7.0.2'
    TYPESCRIPT_LEGACY_VERSION: ${{ matrix.os == 'ubuntu-latest' && matrix.node.version-file && '5.3.3' || '' }}
  run: pnpm test:example
```

[`test:example` 실행 스크립트](examples/rust/run.sh)는 빌드한 패키지 tarball을 임시 TypeScript 프로젝트에 설치합니다. CI는 같은 설치본과 업그레이드 예제를 DOM 타입 없이 TypeScript 6.0.3과 7.0.2로 각각 검사합니다. 그다음 Rust v1·v2 서버를 서로 다른 임시 포트에서 실행하고 주소를 `API_BASE_URL`과 `CANDIDATE_API_BASE_URL`로 넘깁니다. 소비자의 모든 `*.test.ts`를 실행한 뒤 두 서버를 종료합니다. 저장소 루트에서 `TYPESCRIPT_COMPAT_VERSION=7.0.2 pnpm test:example`로 같은 검사를 실행할 수 있습니다. [업그레이드 타입 검사](examples/rust/consumer/upgrade-types.ts) · [배포 조합 테스트](examples/rust/consumer/version-compatibility.test.ts)

Linux Node.js 24 잡에는 TypeScript 5.3.3으로 설치본의 선언 파일과 업그레이드 예제를 읽는 검사도 있습니다. 이 검사는 `ES2022,DOM` 타입으로 Fetch API를 제공하며, TypeScript 6·7의 전체 소비자 검사와 범위가 다릅니다. 로컬에서 함께 실행하려면 `TYPESCRIPT_LEGACY_VERSION=5.3.3 TYPESCRIPT_COMPAT_VERSION=7.0.2 pnpm test:example`을 사용합니다.

Actions의 **Summary**에는 배포 정책의 판정과 실패한 Rust·TypeScript 조합이 표시됩니다. 각 행에서 필수 여부, 실패한 단계, 오류 코드와 HTTP 상태를 확인할 수 있습니다. 기본 정책의 선택 조합 실패는 요약에 남고 잡은 통과합니다. `REQUIRE_SERVER_ROLLBACK=1`에서 롤백 필수 조합이 실패하면 잡도 실패합니다. 서버가 주소를 내기 전에 종료되거나 기동 대기 시간이 지나면 별도의 **Rust server startup failed** 요약을 씁니다. [GitHub Actions 작업 요약](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary) · [요약 생성 코드](examples/rust/consumer/deployment-summary.ts)

### 두 레지스트리의 게시본 확인

두 레지스트리에 같은 버전이 게시되면 GitHub Actions의 **Verify published packages**를 실행합니다. 릴리스 소스가 있는 브랜치 또는 태그를 지정하고 `package.json`과 같은 버전을 입력합니다. 각 잡은 별도 프로젝트를 만들고 공개 npm 패키지 또는 GitHub Packages의 스코프 패키지를 정확한 버전으로 설치합니다. npm 잠금 파일에서 버전과 레지스트리를 확인한 뒤 위와 같은 타입 검사와 Rust 계약 테스트를 실행합니다. [게시본 검증 워크플로](.github/workflows/verify-published-packages.yml)

정확한 버전 조회가 `404`를 반환하면 최대 2분 동안 5초 간격으로 다시 조회합니다. 인증·권한 오류인 `401`·`403`과 기타 조회 오류는 즉시 보고합니다. 정확한 버전이 확인되면 설치로 넘어갑니다. [조회 테스트](scripts/wait-for-published-version.test.mjs)

### 같은 경로의 실패를 테스트 이름으로 구분

Rust 예제의 `GET /todos`는 `compact`와 `full` 요청 모두에 HTTP 503을 반환합니다. CI는 별도 Node 테스트 프로세스에서 두 실패를 재현하고, 각 실패 이름과 `UNEXPECTED_STATUS` 오류에 경로·상태가 들어 있는지 확인합니다. 리포트에서 쿼리 문자열이 발견되면 검증이 실패합니다. [실패 예제](examples/rust/consumer/todos-failure-example.ts) · [로그 검증 테스트](examples/rust/consumer/todos-diagnostics.test.ts)

```text
GET /todos (compact) | UNEXPECTED_STATUS | GET /todos: expected HTTP 200, received 503 (origin: http://127.0.0.1:4101)
GET /todos (full) | UNEXPECTED_STATUS | GET /todos: expected HTTP 200, received 503 (origin: http://127.0.0.1:4101)
```

### 서비스와 프록시의 인증 응답 검증 (v0.1.5)

`pnpm test:example`에는 실제 Rust 서비스와 로컬 HTTP 프록시를 연결한 인증 계약 예제가 포함됩니다. Rust에 인증 없이 직접 요청하면 `requestWithoutBody()`로 빈 `401`을 확인합니다. 프록시에는 `request()`와 스키마 파서를 사용해 인증 요청의 `200` JSON과 인증이 없는 요청의 `401` JSON을 각각 확인합니다.

별도 Node 테스트 프로세스에서 프록시가 빈 `401`을 먼저 JSON으로 파싱하는 회귀를 재현합니다. 프록시가 `500`을 반환하면 프로세스가 종료 코드 `1`을 내고, 리포트에 `UNEXPECTED_STATUS`, `/api/todos/:id`, 기대 상태 `401`, 실제 상태 `500`이 표시됩니다. CI 테스트는 출력에서 실제 ID, 쿼리 값, 예제 인증 토큰이 빠졌는지도 검사합니다. [인증 계약 예제](examples/rust/consumer/auth-proxy-example.ts) · [회귀 검증](examples/rust/consumer/ci-examples.test.ts)

#### 요청 시나리오 헬퍼 (v0.1.6)

`runContractScenario()`에 테스트 이름, 클라이언트, 요청, 기대 상태와 본문 형태를 넘깁니다. 각 시나리오는 `200`부터 `599` 사이의 상태 코드를 하나 명시합니다. JSON 본문에는 `body: "json"`과 파서를, 빈 본문에는 `body: "empty"`를 지정합니다. 잘못된 설정은 요청 전에 `TypeError`로 거부합니다. 계약 실패 시 `report` 옵션을 적용한 리포트를 반환하는 오류를 던집니다. 프록시 예제는 인증 성공에 대한 `200`이 `401`로 바뀌는 경우도 따로 검사합니다. [전체 시나리오 표](examples/rust/consumer/auth-proxy-example.ts)

`expectedResponseHeaders`를 지정하면 본문 계약을 확인한 뒤 응답 헤더도 검사합니다. 헤더 이름은 대소문자를 구분하지 않고 값은 Fetch `Headers`가 정규화한 문자열로 비교합니다. JSON 시나리오에서 헤더를 검사할 때는 `requestWithMetadata()`를 제공하는 클라이언트를 사용합니다.

```ts
await runContractScenario({
  name: "문서 캐시 메타데이터",
  client: api,
  request: { path: "/documents", method: "HEAD", expectedStatus: 200 },
  body: "empty",
  expectedResponseHeaders: { ETag: '"docs-v1"', "Cache-Control": "max-age=60" },
});
```

헤더가 없으면 시나리오 리포트에 `MISSING_RESPONSE_HEADER`, 값이 다르면 `UNEXPECTED_RESPONSE_HEADER`가 기록됩니다. `code`와 `headerName`은 첫 위반을 나타냅니다. 위반이 둘 이상이면 `headerFailures`에서 각 헤더 이름과 오류 코드를 확인할 수 있습니다. 실제 값과 기대 값은 리포트에서 빠집니다. [헤더 검사와 로그 회귀 테스트](examples/rust/consumer/scenario.test.ts)

#### 파싱 결과의 동작 검사 (v0.1.7)

JSON 시나리오에 `assertResponse`를 추가하면 파서의 반환 타입을 그대로 사용해 앱이 의존하는 값을 검사할 수 있습니다. 콜백에서 조건을 단언하고 실패하면 오류를 던집니다. 라이브러리가 비동기 콜백의 완료도 기다리며, 응답 헤더 계약이 있으면 헤더를 먼저 확인합니다.

```ts
await runContractScenario({
  name: "Todo 완료 상태 유지",
  client: api,
  request: { path: "/todos", expectedStatus: 200 },
  body: "json",
  parse: parseTodos,
  assertionTimeoutMs: 500,
  assertResponse: [
    { name: "목록 크기", check(todos) { assert.equal(todos.length, 2); } },
    { name: "체크박스 상태", check(todos) {
      assert.deepEqual(todos.map((todo) => todo.completed), [true, false]);
    } },
  ],
});
```

한 조건만 검사할 때는 `assertResponse(todos) { assert.equal(todos.length, 2); }`처럼 함수 하나를 전달해도 됩니다. 배열은 비어 있을 수 없고 각 이름은 비어 있지 않고 고유해야 합니다. 기본 설정에서는 순서대로 실행하며 첫 실패·취소·시간 초과에서 멈춥니다. 전체 목록이 시간 제한 하나를 공유합니다. 예를 들어 두 번째 검사가 실패하면 보고서와 Actions 요약에 `체크박스 상태`가 표시됩니다. `assertionName`은 그대로 공개되므로 ID·토큰·응답 값을 이름에 넣지 마세요.

계약 실패는 `JsonContractScenarioError`의 `failure` 속성으로 읽을 수 있습니다. 동작 단언이 실패하면 `code: "RESPONSE_ASSERTION_FAILED"`와 `phase: "assertion"`이 표시됩니다. `message`에도 같은 정보가 JSON으로 들어갑니다. 콜백의 메시지·원인·응답 값은 리포트에서 빠지며, 요청 경로에 ID가 있으면 `report.pathTemplate`으로 표시할 경로를 지정할 수 있습니다. [파싱 결과와 리포트 회귀 테스트](examples/rust/consumer/scenario.test.ts)

`assertionTimeoutMs`는 파싱과 응답 헤더 검사가 끝난 뒤 단언을 기다리는 시간입니다. 설정한 시간이 지나면 `TIMEOUT`, `request.signal`로 취소하면 `REQUEST_FAILED`와 `aborted: true`를 반환합니다. 두 경우 모두 보고서에 `phase: "assertion"`과 이미 받은 HTTP 상태가 남습니다. 제한 시간을 생략하면 호출자 신호나 단언 결과를 기다립니다. 라이브러리는 결과 대기를 끝내므로 단언 내부에서 시작한 작업까지 중단하려면 해당 작업에서 호출자 신호를 처리해야 합니다. [단언 취소·시간 초과 회귀 테스트](examples/rust/consumer/scenario.test.ts)

#### v0.1.7에서 v0.1.8로 업그레이드

기존 `runContractScenario(scenario)`는 첫 실패에서 멈추며 테스트 실행기가 넘기는 추가 인자를 무시합니다. 최상위 단언 오류 코드는 `RESPONSE_ASSERTION_FAILED`입니다. 여러 실패를 수집하려면 `runContractScenarioWithOptions(scenario, { assertionMode: "all" })`를 호출하세요. CLI는 설정 파일의 시나리오에 지정한 `assertionMode`를 이 함수에 전달합니다. 모드 설정이 잘못되면 기존 설정 오류의 `field: "assertResponse"`로 분류해 v0.1.7의 필드별 오류 매핑을 유지합니다.

v0.1.7에는 CLI가 없었습니다. v0.1.8에서 [명령과 종료 코드](#로컬-감시와-단건-재현-cli-v018), JSON 출력의 `version: 1`을 도입했습니다. ESM 라이브러리 진입점과 Node.js 최소 버전은 그대로입니다.

같은 JavaScript 실행 환경에 v0.1.8이 두 번 설치된 경우에도 포매터는 두 설치본의 오류와 기대값 진단을 인식합니다. v0.1.7의 HTTP 오류를 새 포매터에 직접 전달하면 검증한 코드와 상태를 복구합니다. 경로는 직접 지정한 템플릿 또는 `[redacted]`로 표시합니다. 새 시나리오 안에서 구버전 클라이언트를 호출하면 시나리오의 요청 정보를 사용합니다. 반대로 구버전 포매터는 새 오류를 `UNKNOWN_ERROR`로 표시할 수 있습니다. 직접 `instanceof`로 분기하는 코드에서는 같은 설치본의 클래스와 클라이언트를 사용하세요.

#### 여러 단언과 기대값 진단 (v0.1.8)

같은 응답에 문제가 두 가지 있으면 한 번의 실행으로 두 원인을 확인할 수 있습니다. 아래 예제는 Rust 예제 서버의 첫 Todo가 `true`인데 `false`를 기대하고, 두 번째 Todo가 문자열인데 boolean을 기대합니다. 두 검사는 의도적으로 실패합니다.

```ts
import {
  createJsonContractClient, expectContract, getAssertionDetails, JsonContractScenarioError, runContractScenarioWithOptions,
} from "http-json-contract";

const client = createJsonContractClient({ baseUrl: process.env.API_BASE_URL! });
try {
  await runContractScenarioWithOptions({
    name: "Todo 완료 상태",
    client,
    request: { path: "/todos/schema/string-completed", expectedStatus: 200 },
    body: "json",
    parse: (raw): { todos: { completed?: unknown }[] } => JSON.parse(raw),
    assertResponse: [
      { name: "첫 항목 상태", check({ todos }) {
        expectContract(todos[0]?.completed).at("todos[0].completed").toBeBoolean(false);
      } },
      { name: "두 번째 항목 타입", check({ todos }) {
        expectContract(todos[1]?.completed).at("todos[1].completed").toBeBoolean();
      } },
    ],
  }, { assertionMode: "all" });
} catch (error) {
  if (error instanceof JsonContractScenarioError && error.failure.code === "RESPONSE_ASSERTION_FAILED") {
    console.log(getAssertionDetails(error.failure).assertionFailures);
  }
  throw error;
}
```

| 검사 | diagnostic.code | path | expected | actual |
| --- | --- | --- | --- | --- |
| 첫 항목 상태 | `VALUE_MISMATCH` | `todos[0].completed` | `false` | `true` |
| 두 번째 항목 타입 | `TYPE_MISMATCH` | `todos[1].completed` | `"boolean"` | `"string"` |

- `assertionMode`의 기본값은 `"first"`입니다. `"all"`에서는 파싱한 객체를 공유하고 각 단언을 차례로 기다립니다. 각 콜백의 첫 예외만 기록하므로 독립적인 검사는 이름을 나누고 데이터를 변경하지 마세요. 한 번이라도 실패하면 시나리오가 실패합니다.
- TypeScript에서는 `const details = getAssertionDetails(error.failure)`로 진단을 읽습니다. 기존 `keyof JsonContractScenarioFailure`는 유지됩니다. `details.assertionName`과 `details.diagnostic`은 첫 실패를 가리킵니다. `"all"`의 `details.assertionFailures`에는 실패한 검사만 선언 순서로 들어갑니다. 일반 예외는 검사 이름만 남깁니다. Flow와 Matrix에서는 실패한 단계나 조합을 한 번만 집계합니다.
- 취소·시간 초과가 발생하면 다음 검사를 시작하지 않습니다. 전체 목록은 시간 제한 하나를 공유합니다. 동기 코드는 실행 도중 중단할 수 없어 콜백이 반환하거나 예외를 던진 직후에도 경과 시간을 확인합니다. 라이브러리 직접 호출에는 기본 단언 제한이 없습니다. 이때 최상위 이름은 중단된 검사이며, 먼저 실패한 검사가 있으면 목록에 남습니다. HTTP·파싱·헤더 단계가 실패하면 단언을 실행하지 않습니다.
- `expectContract(value)`는 `toBeBoolean()`, `toBeNumber()`, `toBeString()`, `toBeArray()`, `toBeObject()`, `toBeNull()`을 제공합니다. 누락된 값과 `undefined`는 `"missing"`, JSON의 null은 `"null"`입니다. 숫자는 유한해야 하고 객체 검사는 배열과 null을 제외합니다. `toBeBoolean(true)`처럼 상태를 지정한 경우에만 boolean 값 차이를 표시합니다. 타입 검사에는 인자를 생략하세요. `toBeBoolean(undefined)`는 기대값 누락으로 거부합니다.
- `.at()`은 보고서에 표시할 경로를 지정합니다. 실제 값은 `expectContract()`에 직접 전달합니다. 이름과 경로에는 공개 가능한 정적 문자열만 사용하세요. 동적 키는 시나리오의 `report: { includeFieldPaths: false }`로 숨기거나 `report: { allowedFieldPaths: ["todos[*].completed"] }`로 제한합니다.

#### v0.1.6에서 업그레이드

- 기존 `JsonContractFailure`, `formatContractFailure()`, `checkRequiredContractPairs()`는 HTTP 실패와 `UNKNOWN_ERROR` 구분을 유지합니다. 단언·설정·단계별 실패 정보는 `formatScenarioFailure(testName, error)`와 `createContractReport()`로 읽습니다.
- `runContractFlow`의 `run`이나 `runContractMatrix`의 `check`가 직접 또는 Promise로 `false`를 반환하면 `CHECK_RETURNED_FALSE`로 실패합니다. 흐름의 이후 단계는 건너뛰고 매트릭스의 다른 조합은 계속 검사합니다. `assertResponse`의 단언은 성공 시 반환값 없이 끝내고 실패 시 예외를 던지세요.
- 매트릭스의 각 축은 하나 이상의 항목이 필요합니다. 입력·결과·필수 조합에 누락되거나 공백뿐인 이름을 허용하지 않습니다. 배포 판정은 `requireNonEmptyPolicy: true`로 빈 정책도 차단하세요.

파서 누락, 잘못된 본문 모드와 기대 헤더 등 시나리오의 설정 오류는 요청 전에 `ContractConfigurationError`를 던집니다. `TypeError`로 처리할 수 있으며, 구조화된 보고서에서는 `code: "INVALID_CONTRACT_CONFIGURATION"`, `phase: "configuration"`, 설정 범위인 `scope`와 수정할 항목인 `field`를 확인합니다. 예를 들어 JSON 시나리오에서 파서가 누락되면 `scope: "scenario"`, `field: "parse"`가 기록됩니다. 흐름의 단계 설정과 매트릭스의 이름 중복·잘못된 `ok` 값도 같은 코드로 분류합니다. [설정 오류와 보고서 테스트](examples/rust/consumer/flow.test.ts)

#### 여러 요청 단계와 CI 보고서 (v0.1.7)

`runContractFlow([{ name, run }, ...])`는 단계 이름을 검증하고 요청을 순서대로 실행합니다. 모든 단계가 통과하면 결과를 반환합니다. 실패하면 `ContractFlowError.result`에 현재 단계의 실패와 이후 단계의 `skipped`가 남습니다. `runContractMatrix()` 안에서 호출한 흐름의 단계와 시나리오 실패 코드는 `createContractReport()`로 확인합니다. `checkRequiredContractPairs()`는 v0.1.6의 HTTP 오류 형식을 유지하므로 흐름 자체가 던진 오류에는 `UNKNOWN_ERROR`를 반환합니다.

`createContractReport(results, required)`는 조합별 상태와 통과·실패·미실행 건수를 반환합니다. 필수 조합의 실패·누락·중복이 있으면 `report.ok`가 `false`입니다. 선택 조합도 집계에 포함됩니다. 실패한 흐름의 단계 목록도 함께 제공하므로 CI에서 어느 요청이 실패했는지 확인할 수 있습니다. [단계 및 매트릭스 테스트](examples/rust/consumer/flow.test.ts)

배포를 승인하는 데 이 보고서를 사용한다면 `createContractReport(results, required, { requireNonEmptyPolicy: true })`로 필수 조합이 하나 이상인지 검사합니다. `required`가 비어 있으면 `scope: "matrix"`, `field: "required"`인 `ContractConfigurationError`가 발생합니다. 판정 없이 조합 결과만 집계할 때는 기본 설정으로 빈 목록을 사용할 수 있습니다. [배포 정책 예제](examples/rust/consumer/deployment-policy-example.ts)

배포 정책 예제에 `CONTRACT_REPORT_FILE=contract-report.json`을 설정하면 종료 코드와 함께 JSON 파일을 얻을 수 있습니다. 예제를 직접 실행할 때는 `CONTRACT_SUMMARY_FILE`에 Markdown 요약 경로를 지정할 수 있습니다. [CI 보고서 예제](examples/rust/consumer/deployment-policy-example.ts)

## 브라우저 데모

Chrome이 설치된 개발 환경에서 `pnpm test:demo`로 [브라우저 회귀 검사](scripts/browser-demo.test.mjs)를 실행할 수 있습니다. 실제 Rust 서버를 시작해 모듈 로딩, 첫 실행과 버튼 재실행, 배포 순서와 여덟 가지 오류 검출을 확인합니다. 패키지 사용에는 Chrome이 필요하지 않습니다.

의존성을 설치한 뒤 `pnpm demo`를 실행하고 터미널에 출력된 주소를 엽니다. 기존 TypeScript 파서로 Rust의 구버전과 변경된 응답을 읽어 앱의 이메일 알림 상태와 배포 기준을 표시합니다. `theme`을 추가하면 알림이 계속 꺼져 있어 세 단계가 통과합니다. 알림 필드 이름을 바꾸면 HTTP `200`을 받고도 기존 파서가 기본값을 적용해 알림이 켜집니다. 이 조합은 동작 검증에 실패하고 다음 단계는 미실행입니다. 두 조합의 CI 보고서 JSON도 화면에서 펼쳐 볼 수 있습니다.

**배포 순서와 롤백 판단**은 브라우저에서 한 Rust 서버의 `/v1/preferences`와 `/v2/preferences`를 기존 앱·새 앱 파서와 조합해 네 가지로 검사합니다. 서버 선배포에 필요한 3개 조합과 서버만 롤백할 때 필요한 추가 조합을 비교합니다. CLI 예제와 같은 필수 조합을 사용하고 두 정책의 CI 보고서 JSON을 펼쳐 볼 수 있습니다. [브라우저 예제](examples/rust/web/deployment-demo.ts)

**오류 시나리오 선택 실행**에서는 상태 코드 불일치, 응답 형식 불일치, 깨진 JSON, `Location` 누락, 목록 ID 중복, 같은 행에서 발생한 중복 ID와 두 필드의 타입 오류를 각각 실제 Rust 요청으로 확인합니다. 결과는 기대값, 관찰값, 실패 원인을 보여 줍니다. 오류 코드와 실제 상태가 준비한 사례에 맞으면 **예상대로 검출**로 표시됩니다.

캐시 헤더 시나리오에서는 `ETag`와 `Cache-Control`의 동시 누락, `ETag` 누락과 `Cache-Control` 값 불일치를 비교할 수 있습니다. **헤더별 결과**에서 한 응답에 포함된 모든 위반을 확인합니다.
