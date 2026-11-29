import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Database } from "./database.js";
import { rootCauseMessage } from "./root-cause-message.js";

// apps/service/drizzle, where drizzle-kit writes migrations; this file sits as deep in dist/ as in src/.
const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../../drizzle", import.meta.url));

export async function runPendingMigrations(database: Database): Promise<void> {
  try {
    await migrate(database, { migrationsFolder: MIGRATIONS_FOLDER });
  } catch (error) {
    throw new Error(`The database migrations failed: ${rootCauseMessage(error)}`, { cause: error });
  }
}
