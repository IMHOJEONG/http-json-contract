import { documentContracts, preferenceContract, type ContractCase } from "../consumer/contracts.ts";
import { parseDocuments } from "../consumer/documents.ts";
import { parsePreferences } from "../consumer/preferences.ts";
import { createJsonContractClient } from "../../../src/index.ts";

const api = createJsonContractClient({ baseUrl: window.location.origin });

function requireElement<T extends Element>(selector: string, parent: ParentNode = document) {
  const element = parent.querySelector<T>(selector);
  if (!element) throw new Error("Missing demo element " + selector);
  return element;
}

const runAll = requireElement<HTMLButtonElement>("#run-all");
const announcement = requireElement<HTMLParagraphElement>("#announcement");
const scenarios = [
  { id: "normal", name: "정상 응답", preferencesPath: "/preferences" },
  { id: "renamed", name: "필드 이름 변경", preferencesPath: "/preferences?rename_field=true" },
];
let running = 0;

function display(value: unknown) {
  return value === undefined ? "누락" : JSON.stringify(value);
}

function renderChecks(container: HTMLElement, checks: ContractCase[]) {
  let failed = 0;
  const rows = checks.map((check) => {
    const problems = check.fields.filter((field) => field.actual !== field.expected);
    const passed = problems.length === 0;
    if (!passed) failed += 1;

    const item = document.createElement("li");
    item.className = "check";
    item.dataset.tone = passed ? "pass" : "fail";

    const title = document.createElement("span");
    title.className = "check-name";
    title.textContent = check.label;

    const state = document.createElement("span");
    state.className = "check-state";
    state.textContent = passed ? "✓ 통과" : "× 실패";
    item.append(title, state);

    for (const field of problems) {
      const detail = document.createElement("p");
      detail.className = "check-detail";
      const name = document.createElement("code");
      name.textContent = field.name;
      detail.append(
        name,
        " · 기대 " + display(field.expected) + " / 실제 " + display(field.actual),
      );
      item.append(detail);
    }

    return item;
  });

  container.replaceChildren(...rows);
  return { passed: checks.length - failed, failed };
}

async function runScenario(scenario: (typeof scenarios)[number]) {
  const panel = requireElement<HTMLElement>("#" + scenario.id);
  const button = requireElement<HTMLButtonElement>("[data-run]", panel);
  const results = requireElement<HTMLElement>("[data-results]", panel);
  const band = requireElement<HTMLElement>("[data-band]", panel);
  const score = requireElement<HTMLElement>("[data-score]", panel);
  const state = requireElement<HTMLElement>("[data-state]", panel);
  const checks = requireElement<HTMLElement>("[data-checks]", panel);
  const error = requireElement<HTMLParagraphElement>("[data-error]", panel);
  const response = requireElement<HTMLDetailsElement>("[data-response]", panel);
  const json = requireElement<HTMLElement>("[data-json]", panel);

  running += 1;
  runAll.disabled = true;
  button.disabled = true;
  results.setAttribute("aria-busy", "true");
  band.removeAttribute("data-tone");
  score.textContent = "—";
  state.textContent = "실행 중";
  checks.replaceChildren();
  error.hidden = true;
  response.hidden = true;

  try {
    let preferencesJson = "";
    const [documents, preferences] = await Promise.all([
      api.get("/documents", parseDocuments),
      api.get(scenario.preferencesPath, (raw) => {
        preferencesJson = raw;
        return parsePreferences(raw);
      }),
    ]);

    const cases = [...documentContracts(documents), preferenceContract(preferences)];
    const { passed, failed } = renderChecks(checks, cases);
    score.textContent = passed + " / " + cases.length;
    band.dataset.tone = failed ? "fail" : "pass";
    state.textContent = failed ? failed + "개 실패" : "모두 통과";
    json.textContent = JSON.stringify(JSON.parse(preferencesJson), null, 2);
    response.hidden = false;

    return scenario.name + " " + passed + "개 통과, " + failed + "개 실패";
  } catch (cause) {
    band.dataset.tone = "fail";
    state.textContent = "실행 오류";
    error.textContent = cause instanceof Error ? cause.message : String(cause);
    error.hidden = false;
    return scenario.name + " 실행 오류";
  } finally {
    results.setAttribute("aria-busy", "false");
    button.disabled = false;
    running -= 1;
    runAll.disabled = running > 0;
  }
}

async function runBoth() {
  announcement.textContent = "";
  const results = await Promise.all(scenarios.map(runScenario));
  announcement.textContent = results.join(". ");
}

runAll.addEventListener("click", () => { void runBoth(); });
for (const scenario of scenarios) {
  const button = requireElement<HTMLButtonElement>("#" + scenario.id + " [data-run]");
  button.addEventListener("click", async () => {
    announcement.textContent = "";
    announcement.textContent = await runScenario(scenario);
  });
}

void runBoth();
