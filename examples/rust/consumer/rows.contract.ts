import { collectContractIssues, createJsonContractClient, expectContractArray, expectContractObject } from "http-json-contract";

const baseUrl = process.env.API_BASE_URL;
if (!baseUrl) throw new Error("API_BASE_URL is required");
const common = {
  client: createJsonContractClient({ baseUrl }),
  body: "json",
  request: { path: "/todos/schema/multiple-issues?secret=private-value", expectedStatus: 200 },
  parse: (raw: string): { todos: unknown[] } => JSON.parse(raw),
} as const;

export default [
  {
    ...common, name: "Rows",
    report: { allowedFieldPaths: ["[*].id", "[*].completed"] },
    assertResponse({ todos }: { todos: unknown[] }) {
      collectContractIssues([
        () => expectContractArray(todos).uniqueBy("id"),
        () => expectContractArray(todos).each(row => expectContractObject(row).string("title")),
        () => expectContractArray(todos).each(row => expectContractObject(row).boolean("completed")),
      ], { maxIssues: 3 });
    },
  },
  { ...common, name: "Later" },
];
