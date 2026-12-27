import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  notExists,
  sql,
  sum,
} from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { oldestKeptVersion, versionToChange, type ShelfTool } from "../../domain/shelf-tool.js";
import type { VersionWork } from "../../domain/access-by-person.js";
import type { ListedFile, ToolFile } from "../../domain/tool-files.js";
import { OfficeProjects } from "../../ports/office-records.js";
import {
  ShelfToolRepository,
  type KeptVersion,
  type ListeningTool,
  type NewVersion,
  type ToolChange,
  type ToolToChange,
  type ToolWithWaiting,
} from "../../ports/shelf-tool-repository.js";
import {
  shelfToolAccessGiven,
  shelfToolFileContents,
  shelfToolFiles,
  shelfTools,
  shelfToolVersions,
} from "./shelf-tools.schema.js";
import { secretsSetOf } from "./postgres-tool-secrets-repository.js";
import { applyDataChange, savedDataOf, type Transaction } from "./stored-data.js";
import { applySecretsChange } from "./stored-secrets.js";
import { reasonsOf, storedReasons } from "./previous-release-versions.js";
import { declarationOf, doneBy, rowOf, storedDeclaration, toolOf } from "./tool-rows.js";

const FILE_COLUMNS = {
  path: shelfToolFiles.path,
  content: shelfToolFileContents.content,
  fetchedFrom: shelfToolFiles.fetchedFrom,
};

const WORK_COLUMNS = {
  author: shelfToolVersions.author,
  madeFrom: shelfToolVersions.madeFrom,
  allowedBy: shelfToolVersions.allowedBy,
  allowedAt: shelfToolVersions.allowedAt,
};
type WorkRow = Pick<typeof shelfToolVersions.$inferSelect, keyof typeof WORK_COLUMNS>;

@Injectable()
export class PostgresShelfToolRepository extends ShelfToolRepository {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    private readonly projects: OfficeProjects,
  ) {
    super();
  }

  async onShelf(): Promise<readonly ShelfTool[]> {
    const rows = await this.database
      .select()
      .from(shelfTools)
      .where(isNull(shelfTools.removedAt))
      .orderBy(asc(sql`lower(${shelfTools.name})`), asc(shelfTools.id));
    return rows.map(toolOf);
  }

  async removed(): Promise<readonly ShelfTool[]> {
    const rows = await this.database
      .select()
      .from(shelfTools)
      .where(isNotNull(shelfTools.removedAt))
      .orderBy(desc(shelfTools.removedAt), asc(shelfTools.id));
    return rows.map(toolOf);
  }

  async waiting(): Promise<readonly ToolWithWaiting[]> {
    const rows = await this.database
      .select({
        tool: shelfTools,
        version: {
          number: shelfToolVersions.number,
          madeAt: shelfToolVersions.madeAt,
          declaration: shelfToolVersions.declaration,
          waitsFor: shelfToolVersions.waitsFor,
          ...WORK_COLUMNS,
        },
      })
      .from(shelfTools)
      .innerJoin(
        shelfToolVersions,
        and(
          eq(shelfToolVersions.toolId, shelfTools.id),
          eq(shelfToolVersions.number, shelfTools.waitingVersion),
        ),
      )
      .where(isNull(shelfTools.removedAt))
      .orderBy(asc(shelfToolVersions.madeAt), asc(shelfTools.id));
    const versions = await this.workOfVersions(rows.map(({ tool }) => tool.id));
    return rows.map(({ tool, version }) => ({
      tool: toolOf(tool),
      version: {
        ...workOf(version),
        number: version.number,
        madeAt: version.madeAt,
        declaration: declarationOf(version.declaration),
        waitsFor: reasonsOf(version.waitsFor),
      },
      versions: new Map(
        versions
          .filter(({ toolId }) => toolId === tool.id)
          .map((each) => [each.number, workOf(each)]),
      ),
    }));
  }

  /** Whose work each version kept of these tools is. */
  private workOfVersions(toolIds: readonly string[]) {
    const { toolId, number } = shelfToolVersions;
    return this.database
      .select({ toolId, number, ...WORK_COLUMNS })
      .from(shelfToolVersions)
      .where(inArray(toolId, [...toolIds]));
  }

  async listening(): Promise<readonly ListeningTool[]> {
    const rows = await this.database
      .select({ tool: shelfTools, declaration: shelfToolVersions.declaration })
      .from(shelfTools)
      .innerJoin(
        shelfToolVersions,
        and(
          eq(shelfToolVersions.toolId, shelfTools.id),
          eq(shelfToolVersions.number, shelfTools.versionInUse),
        ),
      )
      .where(
        and(
          isNull(shelfTools.removedAt),
          isNull(shelfTools.switchedOffAt),
          sql`jsonb_typeof(${shelfToolVersions.declaration} -> 'background') = 'object'`,
        ),
      );
    return rows.flatMap(({ tool, declaration }) => {
      const { background } = declarationOf(declaration);
      return background ? [{ tool: toolOf(tool), background }] : [];
    });
  }

  async find(toolId: string): Promise<ShelfTool | undefined> {
    const [row] = await this.database.select().from(shelfTools).where(eq(shelfTools.id, toolId));
    return row && toolOf(row);
  }

  async versions(toolId: string): Promise<readonly KeptVersion[]> {
    const { toolId: _toolId, ...columns } = getTableColumns(shelfToolVersions);
    const kept = await this.database
      .select({
        ...columns,
        files: count(shelfToolFiles.path),
        bytes: sum(shelfToolFiles.bytes).mapWith(Number),
      })
      .from(shelfToolVersions)
      .innerJoin(
        shelfToolFiles,
        and(
          eq(shelfToolFiles.toolId, shelfToolVersions.toolId),
          eq(shelfToolFiles.version, shelfToolVersions.number),
        ),
      )
      .where(eq(shelfToolVersions.toolId, toolId))
      .groupBy(shelfToolVersions.toolId, shelfToolVersions.number)
      .orderBy(desc(shelfToolVersions.number));
    return kept.map(({ allowedBy, allowedAt, ...version }) => ({
      ...version,
      allowed: doneBy(allowedBy, allowedAt),
      declaration: declarationOf(version.declaration),
      waitsFor: reasonsOf(version.waitsFor),
    }));
  }

  files(toolId: string, version: number): Promise<readonly ToolFile[]> {
    return filesOf(this.database, toolId, version);
  }

  listedFiles(toolId: string, version: number): Promise<readonly ListedFile[]> {
    const { path, bytes, fetchedFrom } = shelfToolFiles;
    return this.database
      .select({ path, bytes, fetchedFrom })
      .from(shelfToolFiles)
      .where(and(eq(shelfToolFiles.toolId, toolId), eq(shelfToolFiles.version, version)))
      .orderBy(asc(path));
  }

  async file(toolId: string, version: number, path: string): Promise<ToolFile | undefined> {
    const [file] = await this.database
      .select(FILE_COLUMNS)
      .from(shelfToolFiles)
      .innerJoin(shelfToolFileContents, eq(shelfToolFileContents.hash, shelfToolFiles.hash))
      .where(
        and(
          eq(shelfToolFiles.toolId, toolId),
          eq(shelfToolFiles.version, version),
          eq(shelfToolFiles.path, path),
        ),
      );
    return file;
  }

  async add(made: NewVersion): Promise<void> {
    const everyProject = await this.everyProject();
    await this.database.transaction(async (transaction) => {
      await transaction.insert(shelfTools).values(rowOf(made.tool, everyProject));
      await saveVersion(transaction, made);
      if (made.data) await applyDataChange(transaction, made.tool.id, made.data);
    });
  }

  async update(
    toolId: string,
    change: (now: ToolToChange) => ToolChange,
  ): Promise<ToolChange | undefined> {
    const everyProject = await this.everyProject();
    return this.database.transaction(async (transaction) => {
      const now = await locked(transaction, toolId);
      return now && saveChange(transaction, change(now), everyProject);
    });
  }

  async addVersion(
    toolId: string,
    make: (now: ToolToChange, filesBefore: readonly ToolFile[]) => NewVersion,
  ): Promise<ToolChange | undefined> {
    const everyProject = await this.everyProject();
    return this.database.transaction(async (transaction) => {
      const now = await locked(transaction, toolId);
      if (now === undefined) return undefined;
      const made = make(now, await filesOf(transaction, toolId, versionToChange(now.tool)));
      await saveVersion(transaction, made);
      await transaction.delete(shelfToolVersions).where(
        and(
          eq(shelfToolVersions.toolId, toolId),
          lt(shelfToolVersions.number, oldestKeptVersion(made.tool.lastVersion)),
          notInArray(
            shelfToolVersions.number,
            [made.tool.versionInUse, made.tool.waitingVersion].filter((each) => each !== null),
          ),
        ),
      );
      return saveChange(transaction, made, everyProject);
    });
  }

  /** Read before the tool is held, as another module answers it. */
  private async everyProject(): Promise<readonly string[]> {
    return (await this.projects.list()).map(({ id }) => id);
  }

  async deleteRemoved(toolId: string): Promise<boolean> {
    const deleted = await this.database
      .delete(shelfTools)
      .where(and(eq(shelfTools.id, toolId), isNotNull(shelfTools.removedAt)))
      .returning({ id: shelfTools.id });
    return deleted.length > 0;
  }

  async deleteRemovedBefore(time: Date): Promise<readonly string[]> {
    const deleted = await this.database
      .delete(shelfTools)
      .where(lt(shelfTools.removedAt, time))
      .returning({ id: shelfTools.id });
    return deleted.map(({ id }) => id);
  }

  async deleteUnusedContents(): Promise<void> {
    await this.database.transaction(async (transaction) => {
      // Waits for every version being saved, so the delete sees the files it added; one saved
      // meanwhile waits for the delete, and adds its contents again.
      await transaction.execute(
        sql`lock table ${shelfToolFileContents} in share row exclusive mode`,
      );
      await transaction.delete(shelfToolFileContents).where(
        notExists(
          transaction
            .select({ one: sql`1` })
            .from(shelfToolFiles)
            .where(eq(shelfToolFiles.hash, shelfToolFileContents.hash)),
        ),
      );
    });
  }
}

function workOf({ author, madeFrom, allowedBy, allowedAt }: WorkRow): VersionWork {
  return { author, madeFrom, allowed: doneBy(allowedBy, allowedAt) };
}

/** The tool, its row held until the transaction ends. */
async function locked(transaction: Transaction, toolId: string): Promise<ToolToChange | undefined> {
  const [row] = await transaction
    .select()
    .from(shelfTools)
    .where(eq(shelfTools.id, toolId))
    .for("update");
  if (row === undefined) return undefined;
  const versions = await transaction
    .select({
      number: shelfToolVersions.number,
      declaration: shelfToolVersions.declaration,
      waitsFor: shelfToolVersions.waitsFor,
      ...WORK_COLUMNS,
    })
    .from(shelfToolVersions)
    .where(eq(shelfToolVersions.toolId, toolId));
  return {
    tool: toolOf(row),
    versions: new Map(
      versions.map((version) => [
        version.number,
        {
          ...workOf(version),
          declaration: declarationOf(version.declaration),
          waitsFor: reasonsOf(version.waitsFor),
        },
      ]),
    ),
    data: await savedDataOf(transaction, row),
    secrets: await secretsSetOf(transaction, toolId),
  };
}

async function saveChange(
  transaction: Transaction,
  change: ToolChange,
  everyProject: readonly string[],
): Promise<ToolChange> {
  const { tool, data, secrets, waits, given } = change;
  await transaction
    .update(shelfTools)
    .set(rowOf(tool, everyProject))
    .where(eq(shelfTools.id, tool.id));
  if (waits) {
    await transaction
      .update(shelfToolVersions)
      .set({ waitsFor: storedReasons(waits.for) })
      .where(
        and(eq(shelfToolVersions.toolId, tool.id), eq(shelfToolVersions.number, waits.version)),
      );
  }
  if (given) {
    await transaction
      .insert(shelfToolAccessGiven)
      .values({ id: randomUUID(), toolId: tool.id, ...given });
    if (given.allowedVersion) {
      await transaction
        .update(shelfToolVersions)
        .set({ allowedBy: given.by, allowedAt: given.at })
        .where(
          and(eq(shelfToolVersions.toolId, tool.id), eq(shelfToolVersions.number, given.version)),
        );
    }
  }
  if (data) await applyDataChange(transaction, tool.id, data);
  if (secrets) await applySecretsChange(transaction, tool.id, secrets);
  return change;
}

async function saveVersion(
  transaction: Transaction,
  { tool, version, files }: NewVersion,
): Promise<void> {
  await transaction.insert(shelfToolVersions).values({
    ...version,
    toolId: tool.id,
    declaration: storedDeclaration(version.declaration),
    waitsFor: storedReasons(version.waitsFor),
  });
  const hashed = files.map(({ path, content, fetchedFrom }) => ({
    path,
    content,
    fetchedFrom,
    hash: createHash("sha256").update(content).digest("hex"),
  }));
  // By hash, so two versions saved at once insert the contents they share in one order.
  const contents = [
    ...new Map(hashed.map(({ hash, content }) => [hash, { hash, content }])).values(),
  ].toSorted((one, other) => (one.hash < other.hash ? -1 : 1));
  await transaction.insert(shelfToolFileContents).values(contents).onConflictDoNothing();
  await transaction.insert(shelfToolFiles).values(
    hashed.map(({ path, hash, content, fetchedFrom }) => ({
      toolId: tool.id,
      version: version.number,
      path,
      hash,
      fetchedFrom,
      bytes: content.byteLength,
    })),
  );
}

function filesOf(
  database: Database | Transaction,
  toolId: string,
  version: number,
): Promise<ToolFile[]> {
  return database
    .select(FILE_COLUMNS)
    .from(shelfToolFiles)
    .innerJoin(shelfToolFileContents, eq(shelfToolFileContents.hash, shelfToolFiles.hash))
    .where(and(eq(shelfToolFiles.toolId, toolId), eq(shelfToolFiles.version, version)))
    .orderBy(asc(shelfToolFiles.path));
}
