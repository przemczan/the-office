import { Inject, Injectable } from "@nestjs/common";
import { asc, eq, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { Server, ServerChange } from "../../domain/server.js";
import { nameTaken } from "../../domain/server-refused.js";
import { ServerRepository } from "../../ports/server-repository.js";
import { servers } from "./installed-apps.schema.js";

const UNIQUE_VIOLATION = "23505";

type Row = typeof servers.$inferSelect;

@Injectable()
export class PostgresServerRepository extends ServerRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async list(): Promise<readonly Server[]> {
    const rows = await this.database
      .select()
      .from(servers)
      .orderBy(asc(sql`lower(${servers.name})`));
    return rows.map(serverOf);
  }

  async get(id: string): Promise<Server | undefined> {
    const [row] = await this.database.select().from(servers).where(eq(servers.id, id));
    return row && serverOf(row);
  }

  async add(server: Server): Promise<void> {
    await refusingNameTaken(server.name, () =>
      this.database.insert(servers).values({ id: server.id, ...columnsOf(server) }),
    );
  }

  async update(
    id: string,
    change: (server: Server) => ServerChange | undefined,
  ): Promise<ServerChange | undefined> {
    return this.database.transaction(async (transaction) => {
      const [row] = await transaction
        .select()
        .from(servers)
        .where(eq(servers.id, id))
        .for("update");
      const result = row && change(serverOf(row));
      if (result === undefined) return undefined;
      await refusingNameTaken(result.server.name, () =>
        transaction.update(servers).set(columnsOf(result.server)).where(eq(servers.id, id)),
      );
      return result;
    });
  }

  async remove(id: string): Promise<boolean> {
    const removed = await this.database
      .delete(servers)
      .where(eq(servers.id, id))
      .returning({ id: servers.id });
    return removed.length > 0;
  }
}

/** Two users giving one name at once both pass the check before; the unique index tells. */
async function refusingNameTaken(name: string, write: () => Promise<unknown>): Promise<void> {
  try {
    await write();
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken(name);
    throw error;
  }
}

function isUniqueViolation(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && "code" in cause && cause.code === UNIQUE_VIOLATION;
}

function columnsOf(server: Server): Omit<typeof servers.$inferInsert, "id"> {
  const { id: _id, confirmedHostKey, ...columns } = server;
  return {
    ...columns,
    confirmedHostKey: confirmedHostKey && {
      ...confirmedHostKey,
      confirmedAt: confirmedHostKey.confirmedAt.toISOString(),
    },
  };
}

function serverOf({ confirmedHostKey, ...columns }: Row): Server {
  return {
    ...columns,
    confirmedHostKey: confirmedHostKey && {
      ...confirmedHostKey,
      confirmedAt: new Date(confirmedHostKey.confirmedAt),
    },
  };
}
