/** A column of a readable table, by its name and its type as Postgres names it. */
export interface ReadableColumn {
  readonly name: string;
  readonly type: string;
}

/** A table `query_database` may read, with its columns in their order. */
export interface ReadableTable {
  readonly name: string;
  readonly columns: readonly ReadableColumn[];
}

/** The rows a query answered, at most `ROWS_READ`, and whether it had more. */
export interface DatabaseRows {
  readonly kind: "rows";
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
  readonly more: boolean;
}

/** A query that wasn't run, with why: what its plan writes, locks, reads or calls that it may not. */
export interface DatabaseQueryRefused {
  readonly kind: "refused";
  readonly reasons: readonly string[];
}

/** A query Postgres refused or that failed as it ran, with its error. */
export interface DatabaseQueryFailed {
  readonly kind: "failed";
  readonly message: string;
}

export type DatabaseQueryOutcome = DatabaseRows | DatabaseQueryRefused | DatabaseQueryFailed;

/** How many rows a query answers at most. */
export const ROWS_READ = 200;

/**
 * The Office's database read with SQL the Caretaker writes (spec §6 › Reading the database): each
 * query on a connection of its own, in a read-only transaction that is always rolled back, run
 * only once its plan reads nothing `database-reading-rules.ts` excludes.
 */
export abstract class DatabaseReading {
  /** The tables it may read, by name, each with its columns. */
  abstract tables(): Promise<readonly ReadableTable[]>;

  /** Runs one query, if its plan may be read. */
  abstract query(sql: string): Promise<DatabaseQueryOutcome>;
}
