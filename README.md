# http-json-contract

Rust API처럼 별도 프로세스에서 실행되는 서버의 HTTP JSON 응답을 기존 TypeScript 파서로 검사하는 패키지입니다. Node.js 22.18 이상에서 사용하는 ESM 패키지이며, 런타임 의존성이 없습니다.

## 설치와 사용

프로젝트 루트에서 설치용 파일을 만듭니다.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm pack
```

다른 프로젝트에서는 생성한 `.tgz`의 실제 경로를 넘겨 개발 의존성으로 설치합니다.

```bash
pnpm add -D /path/to/http-json-contract-0.1.0.tgz
```

아래 테스트는 애플리케이션의 기존 파서인 `parsePreferences`와 테스트 러너를 사용합니다.

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient } from "http-json-contract";
import { parsePreferences } from "../src/preferences.ts";

const api = createJsonContractClient({
  baseUrl: process.env.API_BASE_URL ?? "http://127.0.0.1:8080",
  timeoutMs: 5_000,
});

test("이메일 알림 수신 거부를 유지한다", async () => {
  const preferences = await api.get("/preferences", parsePreferences);
  assert.equal(preferences.emailNotifications, false);
});
```

## 공개 API

- `createJsonContractClient({ baseUrl, timeoutMs })`에 경로나 인증 정보가 없는 HTTP(S) origin을 넘깁니다. 선택 사항인 타임아웃의 기본값은 5초입니다.
- `client.get(path, parse)`에는 `/documents`처럼 같은 origin의 경로와 동기 또는 비동기 파서를 넘깁니다. 쿼리 문자열을 함께 보낼 수 있습니다.
- HTTP 200과 `application/json` 또는 `application/*+json`을 확인한 뒤, 응답 본문 원문을 파서에 넘깁니다. 반환 타입은 파서에서 추론하며, 요청·파싱 오류는 경로와 원래 오류를 함께 제공합니다.

## Rust와 GitHub Actions 예제

저장소 루트에서 아래 명령을 실행합니다. Node.js 외에 Bash, pnpm, Rust와 Cargo가 필요합니다.

```bash
pnpm test:example
```

예제는 tarball을 임시 소비자 프로젝트에 설치하고, Axum 서버를 루프백 임시 포트에서 시작합니다. 준비된 주소를 `API_BASE_URL`로 건네 `/documents`와 `/preferences`를 테스트한 뒤 서버를 정리합니다. 필드명 변경 사례는 기대값 `false`와 실제값 `true`가 담긴 단언 오류가 발생하는지 확인합니다.

저장소의 `.github/workflows/rust-http-json-contract.yml`은 같은 명령을 실행합니다. 한 저장소에서 실행할 때는 Rust 실행 파일 준비, 실제 포트 전달, 패키지 설치본 테스트와 서버 정리 순서를 재사용하면 됩니다.

## 브라우저 데모

`pnpm demo`를 실행하고 터미널에 출력된 로컬 주소를 엽니다. 정상 응답과 필드명 변경을 두 카드로 비교하며 브라우저에서 같은 파서와 검사 조건을 사용합니다.
