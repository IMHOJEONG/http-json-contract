type Preferences = {
  locale: "ko-KR" | "en-US";
  emailNotifications: boolean;
};

function readPreferences(value: unknown): Preferences {
  if (
    typeof value !== "object" ||
    value === null ||
    !("locale" in value) ||
    (value.locale !== "ko-KR" && value.locale !== "en-US")
  ) {
    throw new Error("Invalid preferences locale");
  }

  const emailNotifications =
    "emailNotifications" in value ? value.emailNotifications : true;
  if (typeof emailNotifications !== "boolean") {
    throw new Error("Invalid emailNotifications field");
  }

  return { locale: value.locale, emailNotifications };
}

export function parsePreferences(raw: string): Preferences {
  return readPreferences(JSON.parse(raw));
}

export function parsePreferencesV2(raw: string): Preferences & { theme: string } {
  const value: unknown = JSON.parse(raw);
  if (
    typeof value !== "object" ||
    value === null ||
    !("theme" in value) ||
    typeof value.theme !== "string"
  ) {
    throw new Error("Invalid preferences theme");
  }

  return { ...readPreferences(value), theme: value.theme };
}
