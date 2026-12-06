export type Document = {
  id: string;
  title: string;
  summary?: string | null;
};

export function parseDocuments(raw: string): Document[] {
  const payload: unknown = JSON.parse(raw);

  if (!Array.isArray(payload)) throw new Error("Expected a document list");

  return payload.map((row: unknown) => {
    if (
      typeof row !== "object" ||
      row === null ||
      !("id" in row) ||
      (typeof row.id !== "string" && typeof row.id !== "number") ||
      !("title" in row) ||
      typeof row.title !== "string"
    ) {
      throw new Error("Invalid document");
    }

    const document: Document = { id: String(row.id), title: row.title };
    if ("summary" in row) {
      if (row.summary !== null && typeof row.summary !== "string") {
        throw new Error("Invalid document summary");
      }
      document.summary = row.summary;
    }
    return document;
  });
}
