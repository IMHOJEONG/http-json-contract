import type { Document } from "./documents.ts";
import type { parsePreferences } from "./preferences.ts";

type Value = string | boolean | null | undefined;
type Field = { name: string; expected: Value; actual: Value };
export type ContractCase = { label: string; endpoint: string; fields: Field[] };

export function documentContracts(documents: Document[]): ContractCase[] {
  const guide = documents.find(({ title }) => title === "Guide");
  const large = documents.find(({ title }) => title === "Large ID");
  const draft = documents.find(({ title }) => title === "Draft");

  return [
    {
      label: "일반 문서의 ID와 요약",
      endpoint: "/documents",
      fields: [
        { name: "id", expected: "42", actual: guide?.id },
        { name: "summary", expected: "Intro", actual: guide?.summary },
      ],
    },
    {
      label: "큰 ID의 정확한 값",
      endpoint: "/documents",
      fields: [{ name: "id", expected: "9007199254740993", actual: large?.id }],
    },
    {
      label: "null과 필드 누락의 구분",
      endpoint: "/documents",
      fields: [
        { name: "Large ID.summary", expected: null, actual: large?.summary },
        {
          name: "Draft에 summary 필드가 있는가",
          expected: false,
          actual: draft && Object.hasOwn(draft, "summary"),
        },
      ],
    },
  ];
}

export function preferenceContract(
  preferences: ReturnType<typeof parsePreferences>,
): ContractCase {
  return {
    label: "이메일 알림 수신 거부 유지",
    endpoint: "/preferences",
    fields: [
      { name: "locale", expected: "ko-KR", actual: preferences.locale },
      {
        name: "emailNotifications",
        expected: false,
        actual: preferences.emailNotifications,
      },
    ],
  };
}
