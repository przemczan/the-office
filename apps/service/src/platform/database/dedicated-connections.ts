import { Logger } from "@nestjs/common";
import { Client } from "pg";

// As the pool's: a stopped database answers an error instead of a hang.
const CONNECTION_TIMEOUT_MILLISECONDS = 5_000;

/**
 * Connections of their own, outside the pool, each opened for one use and ended by its caller. For
 * SQL The Office doesn't write itself, whose session-level effects (a setting, an advisory lock)
 * must end with the connection instead of going back to the pool for The Office's own queries.
 */
export class DedicatedConnections {
  private readonly logger = new Logger("Database");

  constructor(private readonly url: string) {}

  /** A connected client; the caller ends it with `end()`, failed or not. */
  async open(): Promise<Client> {
    const client = new Client({
      connectionString: this.url,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MILLISECONDS,
    });
    // A connection dropped mid-use emits "error"; unhandled, it ends the process.
    client.on("error", (error) =>
      this.logger.warn(`A dedicated database connection failed: ${error.message}`),
    );
    await client.connect();
    return client;
  }
}
