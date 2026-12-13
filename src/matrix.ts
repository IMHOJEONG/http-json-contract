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

/** Run each pair in order. Server names and consumer names must be unique within their own lists. */
export async function runContractMatrix<S, C>({
  servers,
  consumers,
  check,
}: ContractMatrix<S, C>): Promise<ContractMatrixResult[]> {
  if (typeof check !== "function") {
    throw new ContractConfigurationError("matrix", "check", "A contract matrix requires a check function");
  }
  if (new Set(servers.map(({ name }) => name)).size !== servers.length) {
    throw new ContractConfigurationError("matrix", "servers", "Server names must be unique");
  }
  if (new Set(consumers.map(({ name }) => name)).size !== consumers.length) {
    throw new ContractConfigurationError("matrix", "consumers", "Consumer names must be unique");
  }

  const results: ContractMatrixResult[] = [];
  for (const server of servers) {
    for (const consumer of consumers) {
      const pair = { server: server.name, consumer: consumer.name };
      try {
        await check({ server, consumer });
        results.push({ ...pair, ok: true });
      } catch (error) {
        results.push({ ...pair, ok: false, error });
      }
    }
  }
  return results;
}
