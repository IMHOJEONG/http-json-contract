import {
  collectContractIssues,
  expectContractObject,
  expectContractArray,
  getContractIssues,
  formatContractFailure,
  JsonContractError,
  JsonContractScenarioError,
  parseWithSchema,
  runContractScenario,
  type ContractResponseHeaderFailure,
  type JsonContractMetadataClient,
  type JsonContractRequest,
} from "../../../src/index.ts";

interface FailureExample {
  title: string;
  expected: string;
  request: JsonContractRequest & { expectedStatus: number };
  code: "RESPONSE_ASSERTION_FAILED" | "UNEXPECTED_STATUS" | "UNEXPECTED_CONTENT_TYPE" | "PARSER_ERROR" | ContractResponseHeaderFailure["code"];
  status: number;
  mediaType?: string;
  phase?: "json";
  headers?: {
    body: "json" | "empty";
    expected: Readonly<Record<string, string>>;
    violations: readonly ContractResponseHeaderFailure[];
  };
}

const expectedCacheHeaders = { "Cache-Control": "max-age=60", ETag: '"docs-v1"' };
const expectedCacheDisplay = Object.entries(expectedCacheHeaders).map(([name, value]) => `${name}: ${value}`).join(" · ");

const examples: Readonly<Record<string, FailureExample>> = {
  multiple: {
    title: "목록 복합 오류",
    expected: "HTTP 200 · 고유한 id, title은 string, completed는 boolean",
    request: { path: "/todos/schema/multiple-issues", expectedStatus: 200 },
    code: "RESPONSE_ASSERTION_FAILED",
    status: 200,
  },
  duplicate: {
    title: "목록 ID 중복",
    expected: "HTTP 200 · 각 항목의 id가 고유함",
    request: { path: "/todos/schema/duplicate-id", expectedStatus: 200 },
    code: "RESPONSE_ASSERTION_FAILED",
    status: 200,
  },
  status: {
    title: "상태 코드 불일치",
    expected: "HTTP 200",
    request: { path: "/todos?view=compact", expectedStatus: 200 },
    code: "UNEXPECTED_STATUS",
    status: 503,
  },
  mediaType: {
    title: "응답 형식 불일치",
    expected: "HTTP 200 · application/json",
    request: { path: "/health", expectedStatus: 200 },
    code: "UNEXPECTED_CONTENT_TYPE",
    status: 200,
    mediaType: "text/plain",
  },
  json: {
    title: "깨진 JSON",
    expected: "HTTP 200 · 문법이 유효한 JSON",
    request: { path: "/invalid-json", expectedStatus: 200 },
    code: "PARSER_ERROR",
    status: 200,
    phase: "json",
  },
  location: {
    title: "Location 누락",
    expected: "HTTP 201 · Location: /preferences",
    request: {
      path: "/preferences?omit_location=true",
      method: "POST",
      expectedStatus: 201,
      headers: { "x-contract-client": "typescript" },
      json: { locale: "en-US", emailNotifications: false },
    },
    code: "MISSING_RESPONSE_HEADER",
    status: 201,
    headers: {
      body: "json", expected: { Location: "/preferences" },
      violations: [{ headerName: "location", code: "MISSING_RESPONSE_HEADER" }],
    },
  },
  cacheMissing: {
    title: "캐시 헤더 동시 누락",
    expected: `HTTP 200 · ${expectedCacheDisplay}`,
    request: { path: "/documents/cache-headers/missing", method: "HEAD", expectedStatus: 200 },
    code: "MISSING_RESPONSE_HEADER",
    status: 200,
    headers: {
      body: "empty", expected: expectedCacheHeaders,
      violations: [
        { headerName: "cache-control", code: "MISSING_RESPONSE_HEADER" },
        { headerName: "etag", code: "MISSING_RESPONSE_HEADER" },
      ],
    },
  },
  cacheMixed: {
    title: "캐시 헤더 누락과 값 불일치",
    expected: `HTTP 200 · ${expectedCacheDisplay}`,
    request: { path: "/documents/cache-headers/mixed", method: "HEAD", expectedStatus: 200 },
    code: "UNEXPECTED_RESPONSE_HEADER",
    status: 200,
    headers: {
      body: "empty", expected: expectedCacheHeaders,
      violations: [
        { headerName: "cache-control", code: "UNEXPECTED_RESPONSE_HEADER" },
        { headerName: "etag", code: "MISSING_RESPONSE_HEADER" },
      ],
    },
  },
};

const parseJson = parseWithSchema({
  "~standard": { version: 1, validate: (value) => ({ value }) },
});

async function observe(api: JsonContractMetadataClient, example: FailureExample) {
  try {
    if (example.code === "RESPONSE_ASSERTION_FAILED") {
      await runContractScenario({
        name: example.title, client: api, request: example.request, body: "json",
        parse: (raw): { todos: unknown[] } => JSON.parse(raw),
        assertResponse({ todos }) {
          const rows = expectContractArray(todos).nonEmpty();
          if (example === examples.multiple) {
            collectContractIssues([
              () => rows.uniqueBy("id"),
              () => rows.each(row => expectContractObject(row).string("title")),
              () => rows.each(row => expectContractObject(row).boolean("completed")),
            ]);
          } else rows.uniqueBy("id");
        },
      });
    } else if (example.headers) {
      const scenario = {
        name: example.title,
        client: api,
        request: example.request,
        expectedResponseHeaders: example.headers.expected,
      };
      await runContractScenario(example.headers.body === "empty"
        ? { ...scenario, body: "empty" }
        : { ...scenario, body: "json", parse: parseJson });
    } else {
      await api.request(example.request, parseJson);
    }
    return {
      detected: false,
      actual: `HTTP ${example.request.expectedStatus} · 계약 통과`,
      reason: "현재 응답이 설정한 계약을 충족했습니다.",
    };
  } catch (error) {
    const failure = error instanceof JsonContractScenarioError
      ? error.failure
      : formatContractFailure(example.title, error);
    const status = "status" in failure ? failure.status : undefined;
    const http = status === undefined ? "HTTP 상태 확인 불가" : `HTTP ${status}`;
    const phase = "phase" in failure ? failure.phase : undefined;
    const headerFailures = "headerName" in failure
      ? failure.headerFailures ?? [{ code: failure.code, headerName: failure.headerName }]
      : [];
    const requiredFailures = example.headers?.violations;
    const headersMatch = requiredFailures === undefined || (requiredFailures.length === headerFailures.length
      && requiredFailures.every((expected) => headerFailures.some((actual) =>
        actual.headerName === expected.headerName && actual.code === expected.code,
      )));
    const mediaType = error instanceof JsonContractError
      ? error.contentType?.split(";", 1)[0]?.trim().toLowerCase()
      : undefined;
    const detected = failure.code === example.code && status === example.status
      && (example.phase === undefined || phase === example.phase)
      && (example.mediaType === undefined || mediaType === example.mediaType)
      && headersMatch;

    switch (failure.code) {
      case "RESPONSE_ASSERTION_FAILED": {
        const [issue, title, completed, extra] = getContractIssues(error);
        if (issue?.code !== "DUPLICATE_KEY" || issue.path !== "[1].id" || issue.duplicateOf !== 0) break;
        if (example === examples.multiple) {
          if (title?.code !== "TYPE_MISMATCH" || title.path !== "[1].title" || title.expected !== "string" ||
              title.actual !== "null" || completed?.code !== "TYPE_MISMATCH" || completed.path !== "[1].completed" ||
              completed.expected !== "boolean" || completed.actual !== "string" || extra) break;
          return {
            detected, code: failure.code, actual: http + " · todos[1] 계약 위반 3건",
            reason: "id가 첫 번째 항목과 중복됩니다. title은 null이고 completed는 string입니다.",
          };
        }
        if (title) break;
        return {
          detected, code: failure.code, actual: http + " · todos[1].id 중복",
          reason: "두 번째 항목이 첫 번째 항목과 같은 ID를 사용해 체크박스를 구분할 수 없습니다.",
        };
      }
      case "UNEXPECTED_STATUS":
        return { detected, code: failure.code, actual: http, reason: "서버가 계약과 다른 HTTP 상태 코드를 반환했습니다." };
      case "UNEXPECTED_CONTENT_TYPE":
        return {
          detected, code: failure.code, actual: `${http} · ${mediaType || "Content-Type 없음"}`,
          reason: "JSON 파서를 호출하기 전에 응답의 Content-Type 검사에서 실패했습니다.",
        };
      case "PARSER_ERROR":
        if (phase === "json") {
          return {
            detected, code: failure.code, actual: `${http} · JSON 문법 오류`,
            reason: "서버가 JSON을 보냈다고 표시했지만, 응답 본문을 JSON으로 읽는 단계에서 실패했습니다.",
          };
        }
        break;
      case "MISSING_RESPONSE_HEADER":
      case "UNEXPECTED_RESPONSE_HEADER": {
        const labels = Object.keys(example.headers?.expected ?? {});
        const issues = headerFailures.map(({ headerName, code }) => {
          const label = labels.find((label) => label.toLowerCase() === headerName) ?? headerName;
          return `${label} ${code === "MISSING_RESPONSE_HEADER" ? "헤더 없음" : "값 불일치"}`;
        });
        return {
          detected, code: failure.code,
          actual: `${http} · ${issues.length === 1 ? issues[0] : `${issues.length}개 헤더 위반`}`,
          reason: issues.length > 1
            ? "같은 응답에서 확인한 헤더 위반을 모두 표시했습니다."
            : failure.code === "MISSING_RESPONSE_HEADER"
              ? "응답에 계약에서 지정한 필수 헤더가 빠져 있습니다."
              : "응답의 헤더 값이 기대한 값과 다릅니다.",
          headerIssues: issues,
        };
      }
    }

    return {
      detected, code: failure.code, actual: http,
      reason: "이 사례에 정해 둔 실패 조건과 다른 오류가 발생했습니다.",
    };
  }
}

export function setupFailureDemo(api: JsonContractMetadataClient, announce: (message: string) => void) {
  const element = <T extends HTMLElement>(id: string) => {
    const node = document.getElementById(id);
    if (!node) throw new Error("Missing failure demo element " + id);
    return node as T;
  };
  const form = element<HTMLFormElement>("failure-picker");
  const select = element<HTMLSelectElement>("failure-case");
  const button = form.querySelector("button");
  if (!button) throw new Error("Missing failure demo submit button");
  const results = element<HTMLDivElement>("failure-results");
  const verdict = element<HTMLElement>("failure-verdict");
  const band = verdict.parentElement;
  const code = element<HTMLElement>("failure-code");
  const details = element<HTMLDListElement>("failure-details");
  const expected = element<HTMLElement>("failure-expected");
  const actual = element<HTMLElement>("failure-actual");
  const reason = element<HTMLElement>("failure-reason");
  const headerResults = element<HTMLDivElement>("failure-headers");
  const headerList = element<HTMLUListElement>("failure-header-list");
  let running = false;

  function reset() {
    band?.removeAttribute("data-tone");
    code.hidden = true;
    details.hidden = true;
    headerResults.hidden = true;
    headerList.replaceChildren();
    verdict.textContent = "실행 전";
  }
  select.addEventListener("change", reset);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (running) return;
    const example = examples[select.value];
    if (!example) return;

    running = true;
    reset();
    announce("");
    results.setAttribute("aria-busy", "true");
    button.setAttribute("aria-disabled", "true");
    select.disabled = true;
    verdict.textContent = "실행 중";
    try {
      const result = await observe(api, example);
      const conclusion = result.detected ? "예상대로 검출" : "예상과 다른 결과";
      verdict.textContent = conclusion;
      if (band) band.dataset.tone = result.detected ? "pass" : "fail";
      code.textContent = result.code ?? "";
      code.hidden = result.code === undefined;
      expected.textContent = example.expected;
      actual.textContent = result.actual;
      reason.textContent = result.reason;
      details.hidden = false;
      if (result.headerIssues && result.headerIssues.length > 1) {
        headerList.replaceChildren(...result.headerIssues.map((issue) => {
          const item = document.createElement("li");
          item.textContent = issue;
          return item;
        }));
        headerResults.hidden = false;
      }
      announce(`${example.title}. ${conclusion}. ${result.actual}. ${result.reason}`);
    } finally {
      results.setAttribute("aria-busy", "false");
      button.removeAttribute("aria-disabled");
      select.disabled = false;
      running = false;
    }
  });
}
