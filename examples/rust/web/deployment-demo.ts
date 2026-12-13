import { preferenceContract } from "../consumer/contracts.ts";
import { deploymentConsumers, rustVersions, serverFirstPairs, serverRollbackPairs } from "../consumer/deployment-policy.ts";
import {
  createContractReport,
  runContractMatrix,
  runContractScenario,
  type ContractReport,
  type JsonContractRequestClient,
} from "../../../src/index.ts";

export function setupDeploymentDemo(client: JsonContractRequestClient, announce: (message: string) => void) {
  function element<T extends HTMLElement>(selector: string, parent: ParentNode = document) {
    const node = parent.querySelector<T>(selector);
    if (!node) throw new Error("Missing deployment demo element " + selector);
    return node;
  }

  const section = element<HTMLElement>("#deployment-matrix");
  const button = element<HTMLButtonElement>("button", section);
  const results = element<HTMLElement>("#deployment-results", section);
  const tbody = element<HTMLTableSectionElement>("tbody", section);
  const details = element<HTMLDetailsElement>("details", section);
  const reportJson = element<HTMLElement>("#deployment-json", section);
  const progress = element<HTMLElement>("#deployment-progress", section);

  function renderDecision(policy: string, report: ContractReport) {
    const card = element<HTMLElement>(`[data-policy="${policy}"]`, section);
    const required = report.pairs.filter((pair) => pair.required);
    const passed = required.filter((pair) => pair.kind === "passed").length;
    card.dataset.tone = report.ok ? "pass" : "fail";
    element("[data-verdict]", card).textContent = report.ok ? "가능" : "불가";
    element("[data-count]", card).textContent = `필수 조합 ${passed}/${required.length} 통과`;
  }

  function renderTable(report: ContractReport) {
    tbody.replaceChildren();
    for (const server of rustVersions) {
      const row = tbody.insertRow();
      const rowHeader = document.createElement("th");
      rowHeader.scope = "row";
      rowHeader.textContent = server;
      row.append(rowHeader);
      for (const { name: consumer } of deploymentConsumers) {
        const pair = report.pairs.find((entry) => entry.server === server && entry.consumer === consumer);
        const cell = row.insertCell();
        if (pair?.kind === "passed") {
          cell.dataset.tone = "pass";
          cell.textContent = "통과";
        } else if (pair?.kind === "failed") {
          cell.dataset.tone = "fail";
          const reason = document.createElement("code");
          reason.textContent = pair.failure.code;
          cell.append("실패", reason);
        } else {
          cell.textContent = pair?.kind === "ambiguous" ? "결과 중복" : "미실행";
        }
      }
    }
  }

  async function run(shouldAnnounce: boolean) {
    button.setAttribute("aria-disabled", "true");
    results.hidden = true;
    progress.hidden = false;
    progress.textContent = "네 조합 검사 중";
    try {
      const matrix = await runContractMatrix({
        servers: [
          { name: rustVersions[0], value: "/v1/preferences" },
          { name: rustVersions[1], value: "/v2/preferences" },
        ],
        consumers: deploymentConsumers,
        check: ({ server, consumer }) => runContractScenario({
          name: `${server.name} × ${consumer.name}`,
          client,
          request: { path: server.value, expectedStatus: 200 },
          body: "json",
          parse: consumer.value,
          assertResponse(preferences) {
            if (preferenceContract(preferences).fields.some(({ actual, expected }) => actual !== expected)) {
              throw new Error("Preference behavior changed");
            }
          },
        }),
      });
      const policyOptions = { requireNonEmptyPolicy: true };
      const serverFirst = createContractReport(matrix, serverFirstPairs, policyOptions);
      const serverRollback = createContractReport(matrix, serverRollbackPairs, policyOptions);
      renderDecision("server-first", serverFirst);
      renderDecision("server-rollback", serverRollback);
      renderTable(serverRollback);
      reportJson.textContent = JSON.stringify({ serverFirst, serverRollback }, null, 2);
      details.open = false;
      progress.hidden = true;
      results.hidden = false;
      if (shouldAnnounce) {
        announce(`서버 선배포 ${serverFirst.ok ? "가능" : "불가"}. 서버 단독 롤백 포함 ${serverRollback.ok ? "가능" : "불가"}.`);
      }
    } catch {
      progress.textContent = "버전 조합 검사를 실행하지 못했습니다.";
      if (shouldAnnounce) announce(progress.textContent);
    } finally {
      button.removeAttribute("aria-disabled");
    }
  }

  button.addEventListener("click", () => {
    if (button.getAttribute("aria-disabled") !== "true") void run(true);
  });
  void run(false);
}
