import type { Answered, GuardExchange } from "../domain/guard-answers.js";
import type { HostKey, ServerAnswer, ServerPlace } from "../domain/server.js";

/** Whom The Office signs in as on a Server: one Installed app, by its own account and key. */
export interface GuardTarget extends ServerPlace {
  readonly installedAppId: string;
  readonly account: string;
  /** The Server's confirmed host key; another one is never talked to. */
  readonly hostKey: HostKey;
}

export interface AskOptions {
  /** Ends the connection; what runs apart from it on the Server goes on. */
  readonly signal?: AbortSignal | undefined;
  /** Told as something comes, with what came so far for whoever wants to read it. */
  readonly onOutput?: ((soFar: () => Answered) => void) | undefined;
}

/**
 * Everything that touches a Server (spec §5.3, "Installed apps is its own module"): its adapter
 * alone connects to one.
 */
export abstract class ServerConnections {
  /** Asks a Server for its host keys, signing in nowhere (spec §2.18, "Connection test"). */
  abstract hostKeys(place: ServerPlace): Promise<ServerAnswer>;

  /** Sends the guard one request, and ends the connection once the time limit has passed. */
  abstract ask(
    target: GuardTarget,
    request: string,
    timeLimitSeconds: number,
    options?: AskOptions,
  ): Promise<GuardExchange>;
}
