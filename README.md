# http-json-contract

Rust 서버의 HTTP JSON 응답을 **기존 TypeScript 파서로 읽어**, 앱이 의존하는 값과 동작이 그대로인지 검사하는 라이브러리입니다. HTTP 200과 유효한 JSON을 받아도 필드 누락, 이름 변경, 기본값 적용 때문에 앱의 동작은 달라질 수 있습니다.

[npm 패키지](https://www.npmjs.com/package/http-json-contract) · [GitHub 저장소와 예제](https://github.com/IMHOJEONG/http-json-contract)

## npm으로 설치

Node.js 22.18 이상에서 사용할 수 있는 ESM 패키지이며, 런타임 의존성이 없습니다. 기존 TypeScript 프로젝트에서 개발 의존성으로 설치합니다.

```bash
npm install -D http-json-contract
```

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

## 공개 API

- `createJsonContractClient({ baseUrl, timeoutMs })`에 경로나 인증 정보가 없는 HTTP(S) origin을 넘깁니다. 타임아웃의 기본값은 5초입니다.
- `client.get(path, parse)`는 같은 origin의 경로와 동기 또는 비동기 파서를 받습니다. 경로에 쿼리 문자열을 붙일 수 있습니다.
- HTTP 200과 `application/json` 또는 `application/*+json`을 확인한 뒤 응답 본문 원문을 파서에 전달합니다. 반환 타입은 파서에서 추론되며, 앱이 어떤 값에 의존하는지는 각 테스트에서 단언합니다.

## GitHub Actions에서 실행

[워크플로 전체 설정](.github/workflows/rust-http-json-contract.yml)은 PR, `main` 푸시, 수동 실행에서 작동합니다. [`.node-version`](.node-version)의 Node.js와 Rust 1.96.0을 설치한 뒤, 아래 명령을 실행합니다.

```yaml
- name: Install dependencies
  run: pnpm install --frozen-lockfile --ignore-scripts

- name: Pack the npm package and test the real Rust server
  run: pnpm test:example
```

[`test:example` 실행 스크립트](examples/rust/run.sh)는 패키지를 빌드하고 생성한 tarball을 임시 TypeScript 프로젝트에 설치합니다. 그다음 실제 Rust 서버를 실행해 준비된 주소를 `API_BASE_URL`로 넘기고, 테스트가 끝나면 서버를 종료합니다. [예제 테스트](examples/rust/consumer/contract.test.ts)는 큰 문서 ID와 `null`·필드 누락을 구분하고, 알림 수신 거부를 유지하며, 필드 이름을 변경하면 정확한 단언 오류가 발생하는지 확인합니다. 같은 명령을 저장소 루트에서 실행하면 로컬에서도 확인할 수 있습니다.

## 브라우저 데모

의존성을 설치한 뒤 `pnpm demo`를 실행하고 터미널에 출력된 주소를 엽니다. 정상 응답과 필드 이름 변경의 결과를 화면에서 비교할 수 있습니다.
