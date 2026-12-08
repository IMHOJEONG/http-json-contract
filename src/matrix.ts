interface MatrixEntry<T> {
  readonly name: string;
  readonly value: T;
}

interface ContractMatrix<S, C> {
  readonly servers: readonly [MatrixEntry<S>, MatrixEntry<S>];
  readonly consumers: readonly [MatrixEntry<C>, MatrixEntry<C>];
  readonly check: (pair: {
    readonly server: MatrixEntry<S>;
    readonly consumer: MatrixEntry<C>;
  }) => unknown;
}

type ContractMatrixStatus = { readonly ok: true } | { readonly ok: false; readonly error: unknown };

export type ContractMatrixResult = ContractMatrixStatus & {
  readonly server: string;
  readonly consumer: string;
};

/** Run each pair in order, keeping failures alongside the successful results. */
export async function runContractMatrix<S, C>({
  servers,
  consumers,
  check,
}: ContractMatrix<S, C>): Promise<ContractMatrixResult[]> {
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
