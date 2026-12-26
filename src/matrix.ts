import { register } from "./identity.js";
import { ContractConfigurationError } from "./configuration.js";

interface MatrixEntry<T> {
  readonly name: string;
  readonly value: T;
}

interface ContractMatrix<S, C> {
  readonly servers: readonly [MatrixEntry<S>, ...MatrixEntry<S>[]];
  readonly consumers: readonly [MatrixEntry<C>, ...MatrixEntry<C>[]];
  readonly check: (pair: {
    readonly server: MatrixEntry<S>;
    readonly consumer: MatrixEntry<C>;
  }) => unknown;
}

type ContractMatrixStatus = { readonly ok: true } | { readonly ok: false; readonly error: unknown };

export interface ContractMatrixPair {
  readonly server: string;
  readonly consumer: string;
}

export type ContractMatrixResult = ContractMatrixStatus & ContractMatrixPair;

export class ContractCheckFailed extends Error {
  constructor(readonly scope: "flow" | "matrix") {
    super("Contract check returned false");
    register(this, "check");
  }
}

function validateAxis(entries: readonly MatrixEntry<unknown>[], field: "servers" | "consumers") {
  if (!Array.isArray(entries) || !entries.length ||
      [...entries].some((entry) => typeof entry?.name !== "string" || !entry.name.trim())) {
    throw new ContractConfigurationError("matrix", field, "A contract matrix requires non-empty names");
  }
  if (new Set(entries.map(({ name }) => name)).size !== entries.length) {
    const axis = field === "servers" ? "Server" : "Consumer";
    throw new ContractConfigurationError("matrix", field, axis + " names must be unique");
  }
}

/** Run each pair in order. Server names and consumer names must be unique within their own lists. */
export async function runContractMatrix<S, C>({
  servers,
  consumers,
  check,
}: ContractMatrix<S, C>): Promise<ContractMatrixResult[]> {
  if (typeof check !== "function") {
    throw new ContractConfigurationError("matrix", "check", "A contract matrix requires a check function");
  }
  validateAxis(servers, "servers");
  validateAxis(consumers, "consumers");

  const results: ContractMatrixResult[] = [];
  for (const server of servers) {
    for (const consumer of consumers) {
      const pair = { server: server.name, consumer: consumer.name };
      try {
        if (await check({ server, consumer }) === false) throw new ContractCheckFailed("matrix");
        results.push({ ...pair, ok: true });
      } catch (error) {
        results.push({ ...pair, ok: false, error });
      }
    }
  }
  return results;
}
