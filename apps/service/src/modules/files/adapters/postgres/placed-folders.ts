import { eq, sql } from "drizzle-orm";
import type { Database } from "../../../../platform/database/database.js";
import type { PlacedProjectSpace } from "../../domain/project-space.js";
import { filesSpaceEntries, projectSpaces, toolsFolder } from "./files.schema.js";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Transaction;

/** The one lock a set of a Project space or of the tools' folder takes, so no two sets overlap. */
export async function lockFolderSettings(transaction: Transaction): Promise<void> {
  await transaction.execute(sql`select pg_advisory_xact_lock(hashtext('files.project-spaces'))`);
}

/** The Project spaces set in a Files space, each with its folder's key in the index now. */
export function placedProjectSpaces(
  executor: Executor,
  filesSpaceId: string,
): Promise<PlacedProjectSpace[]> {
  return executor
    .select({ projectId: projectSpaces.projectId, pathKey: filesSpaceEntries.pathKey })
    .from(projectSpaces)
    .leftJoin(filesSpaceEntries, eq(filesSpaceEntries.id, projectSpaces.folderEntryId))
    .where(eq(projectSpaces.filesSpaceId, filesSpaceId));
}

/** The tools' folder's key in the index now; null when it isn't in this Files space, or is gone. */
export async function toolsFolderKey(
  executor: Executor,
  filesSpaceId: string,
): Promise<string | null> {
  const [row] = await executor
    .select({ pathKey: filesSpaceEntries.pathKey })
    .from(toolsFolder)
    .innerJoin(filesSpaceEntries, eq(filesSpaceEntries.id, toolsFolder.folderEntryId))
    .where(eq(toolsFolder.filesSpaceId, filesSpaceId));
  return row?.pathKey ?? null;
}
