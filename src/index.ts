export interface JsonContractOptions {
  baseUrl: string | URL;
  timeoutMs?: number;
}

export interface JsonContractClient {
  get<T>(path: string, parse: (body: string) => T | Promise<T>): Promise<T>;
}

export function createJsonContractClient({
  baseUrl,
  timeoutMs = 5_000,
}: JsonContractOptions): JsonContractClient {
  const base = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(base.protocol) ||
    base.href !== base.origin + "/"
  ) {
    throw new TypeError("baseUrl must be an HTTP(S) origin");
  }
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647
  ) {
    throw new RangeError(
      "timeoutMs must be an integer between 1 and 2147483647",
    );
  }

  return {
    async get<T>(
      path: string,
      parse: (body: string) => T | Promise<T>,
    ): Promise<T> {
      const url = new URL(path, base);
      if (
        !path.startsWith("/") ||
        url.origin !== base.origin ||
        url.href.includes("#")
      ) {
        throw new TypeError(
          "path must be a same-origin URL path without a fragment",
        );
      }

      const endpoint = "GET " + url.pathname;
      let response: Response;
      try {
        response = await fetch(url, {
          headers: { accept: "application/json" },
          redirect: "manual",
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (cause) {
        throw new Error(endpoint + ": request failed", { cause });
      }

      if (response.status !== 200) {
        await response.body?.cancel().catch(() => {});
        throw new Error(
          endpoint + ": expected HTTP 200, received " + response.status,
        );
      }

      const contentType = response.headers.get("content-type");
      const mediaType = contentType?.split(";", 1)[0]?.trim().toLowerCase();
      if (
        mediaType !== "application/json" &&
        !/^application\/[\w.+-]+\+json$/.test(mediaType ?? "")
      ) {
        await response.body?.cancel().catch(() => {});
        throw new Error(
          endpoint +
            ": expected JSON, received " +
            (contentType ?? "no content type"),
        );
      }

      let raw: string;
      try {
        raw = await response.text();
      } catch (cause) {
        throw new Error(endpoint + ": could not read the response body", {
          cause,
        });
      }

      try {
        return await parse(raw);
      } catch (cause) {
        throw new Error(endpoint + ": consumer parser rejected the response", {
          cause,
        });
      }
    },
  };
}
