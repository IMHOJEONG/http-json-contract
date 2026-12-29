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

function snapshotAxis<T>(input: readonly MatrixEntry<T>[], field: "servers" | "consumers") {
  const entries: MatrixEntry<T>[] = Array.isArray(input)
    ? Array.from(input, entry => ({ name: entry?.name, value: entry?.value })) : [];
  if (!entries.length ||
      entries.some((entry) => typeof entry?.name !== "string" || !entry.name.trim())) {
    throw new ContractConfigurationError("matrix", field, "A contract matrix requires non-empty names");
  }
  if (new Set(entries.map(({ name }) => name)).size !== entries.length) {
    const axis = field === "servers" ? "Server" : "Consumer";
    throw new ContractConfigurationError("matrix", field, axis + " names must be unique");
  }
  return entries;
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
  const serverList = snapshotAxis(servers, "servers");
  const consumerList = snapshotAxis(consumers, "consumers");

  const results: ContractMatrixResult[] = [];
  for (const server of serverList) {
    for (const consumer of consumerList) {
      const pair = { server: server.name, consumer: consumer.name };
      try {
        if (await check({ server: { ...server }, consumer: { ...consumer } }) === false) throw new ContractCheckFailed("matrix");
        results.push({ ...pair, ok: true });
      } catch (error) {
        results.push({ ...pair, ok: false, error });
      }
    }
  }
  return results;
}
