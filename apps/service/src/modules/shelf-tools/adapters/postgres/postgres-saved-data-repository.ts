import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { DataSize, SavedData, StoredValue } from "../../domain/saved-data.js";
import {
  SavedDataRepository,
  type DataOfCall,
  type SavedValue,
  type ValuesReader,
  type ValuesWriter,
} from "../../ports/saved-data-repository.js";
import {
  shelfToolCopyValues,
  shelfToolDataCopies,
  shelfTools,
  shelfToolValues,
  shelfToolVersions,
} from "./shelf-tools.schema.js";
import {
  NEXT_REVISION,
  savedDataOf,
  sizeOf,
  type ToolRow,
  type Transaction,
} from "./stored-data.js";
import { declarationOf, toolOf } from "./tool-rows.js";

/** So many rows in one insert, as Postgres takes at most 65,535 parameters. */
const ROWS_AN_INSERT = 1_000;

/** Names in the order of their characters, whatever the database's language. */
const BY_NAME = sql`${shelfToolValues.name} collate "C"`;

@Injectable()
export class PostgresSavedDataRepository extends SavedDataRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  read<Answer>(
    toolId: string,
    openVersion: number,
    work: (data: DataOfCall, values: ValuesReader) => Promise<Answer>,
  ): Promise<Answer | undefined> {
    return this.atOneMoment(async (transaction) => {
      const [row] = await transaction.select().from(shelfTools).where(eq(shelfTools.id, toolId));
      return (
        row &&
        work(await dataOfCall(transaction, row, openVersion), new StoredValues(transaction, toolId))
      );
    });
  }

  change<Answer>(
    toolId: string,
    openVersion: number,
    work: (data: DataOfCall, values: ValuesWriter) => Promise<Answer>,
    at: Date,
  ): Promise<Answer | undefined> {
    return this.database.transaction(async (transaction) => {
      const [row] = await transaction
        .select()
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      return (
        row &&
        work(
          await dataOfCall(transaction, row, openVersion),
          new ChangingValues(transaction, toolId, at),
        )
      );
    });
  }

  saved(toolId: string): Promise<SavedData | undefined> {
    return this.atOneMoment(async (transaction) => {
      const [row] = await transaction.select().from(shelfTools).where(eq(shelfTools.id, toolId));
      return row && savedDataOf(transaction, row);
    });
  }

  valuesNow(toolId: string): Promise<readonly StoredValue[]> {
    return new StoredValues(this.database, toolId).all();
  }

  async copyValues(toolId: string, copyId: string): Promise<readonly StoredValue[] | undefined> {
    const values = await this.database
      .select({
        name: shelfToolCopyValues.name,
        json: shelfToolCopyValues.json,
        bytes: shelfToolCopyValues.bytes,
      })
      .from(shelfToolCopyValues)
      .innerJoin(shelfToolDataCopies, eq(shelfToolDataCopies.id, shelfToolCopyValues.copyId))
      .where(and(eq(shelfToolDataCopies.toolId, toolId), eq(shelfToolDataCopies.id, copyId)))
      .orderBy(asc(sql`${shelfToolCopyValues.name} collate "C"`));
    return values.length === 0 ? undefined : values;
  }

  async deleteCopiesTakenBefore(time: Date): Promise<void> {
    await this.database.delete(shelfToolDataCopies).where(lt(shelfToolDataCopies.takenAt, time));
  }

  /** The tool's row and its values are read apart, so both from one snapshot. */
  private atOneMoment<Answer>(
    work: (transaction: Transaction) => Promise<Answer>,
  ): Promise<Answer> {
    return this.database.transaction(work, {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
  }
}

async function dataOfCall(
  transaction: Transaction,
  row: ToolRow,
  openVersion: number,
): Promise<DataOfCall> {
  const versions = await transaction
    .select({ number: shelfToolVersions.number, declaration: shelfToolVersions.declaration })
    .from(shelfToolVersions)
    .where(
      and(
        eq(shelfToolVersions.toolId, row.id),
        inArray(shelfToolVersions.number, [openVersion, row.versionInUse]),
      ),
    );
  const formatOf = (version: number): number | undefined => {
    const found = versions.find(({ number }) => number === version);
    return found && declarationOf(found.declaration).dataFormat;
  };
  return {
    tool: toolOf(row),
    formats: {
      data: row.dataFormat,
      open: formatOf(openVersion),
      // The version in use is always kept.
      inUse: formatOf(row.versionInUse)!,
    },
    revision: row.dataRevision,
  };
}

class StoredValues implements ValuesReader {
  constructor(
    protected readonly database: Database | Transaction,
    protected readonly toolId: string,
  ) {}

  async value(name: string): Promise<SavedValue | undefined> {
    const [value] = await this.database
      .select({ json: shelfToolValues.json, revision: shelfToolValues.revision })
      .from(shelfToolValues)
      .where(this.named(name));
    return value;
  }

  async names(startsWith: string): Promise<readonly string[]> {
    const rows = await this.database
      .select({ name: shelfToolValues.name })
      .from(shelfToolValues)
      .where(
        and(
          eq(shelfToolValues.toolId, this.toolId),
          sql`starts_with(${shelfToolValues.name}, ${startsWith})`,
        ),
      )
      .orderBy(asc(BY_NAME));
    return rows.map(({ name }) => name);
  }

  all(): Promise<readonly StoredValue[]> {
    return this.database
      .select({
        name: shelfToolValues.name,
        json: shelfToolValues.json,
        bytes: shelfToolValues.bytes,
      })
      .from(shelfToolValues)
      .where(eq(shelfToolValues.toolId, this.toolId))
      .orderBy(asc(BY_NAME));
  }

  protected named(name: string) {
    return and(eq(shelfToolValues.toolId, this.toolId), eq(shelfToolValues.name, name));
  }
}

class ChangingValues extends StoredValues implements ValuesWriter {
  constructor(
    transaction: Transaction,
    toolId: string,
    private readonly at: Date,
  ) {
    super(transaction, toolId);
  }

  size(): Promise<DataSize> {
    return sizeOf(this.database, this.toolId);
  }

  async save(value: StoredValue): Promise<void> {
    const revision = await this.nextRevision();
    const { json, bytes } = value;
    await this.database
      .insert(shelfToolValues)
      .values({ toolId: this.toolId, ...value, revision })
      .onConflictDoUpdate({
        target: [shelfToolValues.toolId, shelfToolValues.name],
        set: { json, bytes, revision },
      });
  }

  async delete(name: string): Promise<void> {
    await this.nextRevision();
    await this.database.delete(shelfToolValues).where(this.named(name));
  }

  async replaceAll(values: readonly StoredValue[], dataFormat: number): Promise<void> {
    const revision = await this.nextRevision(dataFormat);
    await this.database.delete(shelfToolValues).where(eq(shelfToolValues.toolId, this.toolId));
    for (let from = 0; from < values.length; from += ROWS_AN_INSERT) {
      const rows = values.slice(from, from + ROWS_AN_INSERT);
      await this.database
        .insert(shelfToolValues)
        .values(rows.map((value) => ({ toolId: this.toolId, ...value, revision })));
    }
  }

  private async nextRevision(dataFormat?: number): Promise<number> {
    const [counted] = await this.database
      .update(shelfTools)
      .set({
        dataRevision: NEXT_REVISION,
        dataChangedAt: this.at,
        ...(dataFormat !== undefined && { dataFormat }),
      })
      .where(eq(shelfTools.id, this.toolId))
      .returning({ revision: shelfTools.dataRevision });
    return counted!.revision;
  }
}
