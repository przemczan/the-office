import type { Server, ServerChange } from "../domain/server.js";

/** The Servers; adding or changing one to a name another has throws `ServerRefused`. */
export abstract class ServerRepository {
  /** Every Server, by name. */
  abstract list(): Promise<readonly Server[]>;

  abstract get(id: string): Promise<Server | undefined>;

  abstract add(server: Server): Promise<void>;

  /**
   * Applies `change` to the Server held for the transaction; undefined when there is no such Server
   * or the change is none.
   */
  abstract update(
    id: string,
    change: (server: Server) => ServerChange | undefined,
  ): Promise<ServerChange | undefined>;

  /** Whether there was such a Server to remove. */
  abstract remove(id: string): Promise<boolean>;
}
