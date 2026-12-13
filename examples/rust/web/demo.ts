import { documentContracts, preferenceContract } from "../consumer/contracts.ts";
import { parseDocuments } from "../consumer/documents.ts";
import { parsePreferences } from "../consumer/preferences.ts";
import { setupDeploymentDemo } from "./deployment-demo.ts";
import { setupFailureDemo } from "./failure-demo.ts";
import {
  ContractFlowError,
  createContractReport,
  createJsonContractClient,
  runContractFlow,
  runContractMatrix,
  runContractScenario,
  type ContractFlowResult,
} from "../../../src/index.ts";

const api = createJsonContractClient({ baseUrl: window.location.origin });

function requireElement<T extends Element>(selector: string, parent: ParentNode = document) {
  const element = parent.querySelector<T>(selector);
  if (!element) throw new Error("Missing demo element " + selector);
  return element;
}

const runAll = requireElement<HTMLButtonElement>("#run-all");
const announcement = requireElement<HTMLParagraphElement>("#announcement");
const announce = (message: string) => { announcement.textContent = message; };
setupDeploymentDemo(api, announce);
setupFailureDemo(api, announce);
const reportDetails = requireElement<HTMLDetailsElement>("#ci-report");
const reportSummary = requireElement<HTMLParagraphElement>("#ci-summary");
const reportJson = requireElement<HTMLElement>("#ci-json");

const scenarios = [
  { id: "normal", name: "필드 추가", preferencesPath: "/v2/preferences" },
  { id: "renamed", name: "필드 이름 변경", preferencesPath: "/v2/preferences?rename_field=true" },
] as const;
type Scenario = (typeof scenarios)[number];

const consumer = { name: "기존 TypeScript 파서", value: parsePreferences };
const buttons = [runAll, ...scenarios.map(({ id }) => requireElement<HTMLButtonElement>("#" + id + " [data-run]"))];
const stepLabels = { passed: "✓ 통과", failed: "× 실패", skipped: "— 미실행" };
let running = false;

function scenarioPanel(id: string) {
  const panel = requireElement<HTMLElement>("#" + id);
  return {
    band: requireElement<HTMLElement>("[data-band]", panel),
    decision: requireElement<HTMLElement>("[data-decision]", panel),
    state: requireElement<HTMLElement>("[data-state]", panel),
    before: requireElement<HTMLElement>("[data-before]", panel),
    after: requireElement<HTMLElement>("[data-after]", panel),
    steps: requireElement<HTMLOListElement>("[data-checks]", panel),
    results: requireElement<HTMLElement>("[data-results]", panel),
  };
}

function renderFlow(panel: ReturnType<typeof scenarioPanel>, result: ContractFlowResult) {
  const { band, decision, state, steps } = panel;
  const { passed, failed, skipped } = result.summary;
  band.dataset.tone = result.ok ? "pass" : "fail";
  decision.textContent = result.ok ? "배포 기준 통과" : "배포 기준 미충족";
  state.textContent = result.ok ? `${passed}단계 통과` : `${failed}개 실패 · ${skipped}개 미실행`;

  const rows = result.steps.map((step) => {
    const row = document.createElement("li");
    row.className = "check";
    row.dataset.tone = step.status;
    const name = document.createElement("span");
    name.className = "check-name";
    name.textContent = step.name;
    const status = document.createElement("span");
    status.className = "check-state";
    status.textContent = stepLabels[step.status];
    row.append(name, status);
    if (step.status === "failed") {
      const detail = document.createElement("p");
      detail.className = "check-detail";
      const code = document.createElement("code");
      code.textContent = step.failure.code;
      detail.append(code);
      if ("status" in step.failure && step.failure.status !== undefined) {
        detail.append(` · HTTP ${step.failure.status}`);
      }
      row.append(detail);
    }
    return row;
  });
  steps.replaceChildren(...rows);
}

async function checkScenario(scenario: Scenario, parse: typeof parsePreferences) {
  const panel = scenarioPanel(scenario.id);
  try {
    const result = await runContractFlow([
      {
        name: "문서 ID와 요약 확인",
        run: () => runContractScenario({
          name: "문서 데이터 유지",
          client: api,
          request: { path: "/documents", expectedStatus: 200 },
          body: "json",
          parse: parseDocuments,
          assertResponse(documents) {
            const fields = documentContracts(documents).flatMap((check) => check.fields);
            if (fields.some(({ actual, expected }) => actual !== expected)) {
              throw new Error("Document behavior changed");
            }
          },
        }),
      },
      {
        name: "알림 수신 거부 값 확인",
        async run() {
          const baseline = await api.get("/v1/preferences", parse);
          panel.before.textContent = baseline.emailNotifications ? "알림 켜짐" : "알림 꺼짐";
          if (preferenceContract(baseline).fields.some(({ actual, expected }) => actual !== expected)) {
            throw new Error("Baseline preference behavior changed");
          }
          await runContractScenario({
            name: "알림 수신 거부 유지",
            client: api,
            request: { path: scenario.preferencesPath, expectedStatus: 200 },
            body: "json",
            parse,
            assertResponse(preferences) {
              const notificationChanged = preferences.emailNotifications !== baseline.emailNotifications;
              panel.after.textContent = preferences.emailNotifications ? "알림 켜짐" : "알림 꺼짐";
              panel.after.dataset.changed = String(notificationChanged);
              if (notificationChanged || preferences.locale !== baseline.locale) {
                throw new Error("Preference behavior changed");
              }
            },
          });
        },
      },
      {
        name: "문서 캐시 헤더 확인",
        run: () => runContractScenario({
          name: "문서 캐시 헤더 유지",
          client: api,
          request: { path: "/documents", method: "HEAD", expectedStatus: 200 },
          body: "empty",
          expectedResponseHeaders: { ETag: '"docs-v1"' },
        }),
      },
    ]);
    renderFlow(panel, result);
  } catch (error) {
    if (error instanceof ContractFlowError) renderFlow(panel, error.result);
    throw error;
  }
}

async function run(selected: readonly [Scenario, ...Scenario[]]) {
  if (running) return;
  running = true;
  for (const button of buttons) button.setAttribute("aria-disabled", "true");
  announcement.textContent = "";
  reportDetails.hidden = true;
  reportSummary.textContent = "실행 중";

  for (const scenario of scenarios) {
    const { band, decision, state, before, after, steps, results } = scenarioPanel(scenario.id);
    const active = selected.includes(scenario);
    results.setAttribute("aria-busy", String(active));
    band.removeAttribute("data-tone");
    decision.textContent = active ? "실행 중" : "미실행";
    state.textContent = "";
    before.textContent = "—";
    after.textContent = "—";
    after.removeAttribute("data-changed");
    steps.replaceChildren();
  }

  try {
    const [first, ...rest] = selected;
    const entry = (value: Scenario) => ({ name: value.name, value });
    const results = await runContractMatrix({
      servers: [entry(first), ...rest.map(entry)],
      consumers: [consumer],
      check: ({ server, consumer }) => checkScenario(server.value, consumer.value),
    });
    const report = createContractReport(results, scenarios.map(({ name }) => ({
      server: name, consumer: consumer.name,
    })));
    const { passed, failed, skipped } = report.summary;
    const summary = `조합 ${passed}개 통과 · ${failed}개 실패 · ${skipped}개 미실행`;
    reportSummary.textContent = summary;
    reportJson.textContent = JSON.stringify(report, null, 2);
    reportDetails.hidden = false;
    announcement.textContent = selected.map(({ id, name }) => {
      const { decision, before, after } = scenarioPanel(id);
      return `${name}. ${decision.textContent}. 변경 전 ${before.textContent}, 변경 후 ${after.textContent}.`;
    }).join(" ");
  } catch {
    reportSummary.textContent = "계약 테스트를 실행하지 못했습니다.";
    announcement.textContent = reportSummary.textContent;
  } finally {
    for (const { id } of selected) scenarioPanel(id).results.setAttribute("aria-busy", "false");
    for (const button of buttons) button.removeAttribute("aria-disabled");
    running = false;
  }
}

runAll.addEventListener("click", () => { void run(scenarios); });
for (const scenario of scenarios) {
  const button = requireElement<HTMLButtonElement>("#" + scenario.id + " [data-run]");
  button.addEventListener("click", () => { void run([scenario]); });
}

void run(scenarios);
