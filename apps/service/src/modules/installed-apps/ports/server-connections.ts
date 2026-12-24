import type { ServerAnswer, ServerPlace } from "../domain/server.js";

/**
 * Everything that touches a Server (spec §5.3, "Installed apps is its own module"): its adapter
 * alone connects to one.
 */
export abstract class ServerConnections {
  /** Asks a Server for its host keys, signing in nowhere (spec §2.18, "Connection test"). */
  abstract hostKeys(place: ServerPlace): Promise<ServerAnswer>;
}
