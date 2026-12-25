import type { Answered, GuardExchange } from "../domain/guard-answers.js";
import type { LookOperation } from "../domain/operations.js";
import type { HostKey, ServerAnswer, ServerPlace } from "../domain/server.js";
import type { KeyOf } from "./server-keys.js";

/** Whom The Office signs in as on a Server: one Installed app, by its own account and key. */
export interface GuardTarget extends ServerPlace {
  readonly installedAppId: string;
  /** The app's Project. */
  readonly projectId: string;
  readonly account: string;
  readonly keyOf: KeyOf;
  /** The Server's confirmed host key; another one is never talked to. */
  readonly hostKey: HostKey;
}

/** What The Office asks of a Server: whether the setup is there, a look, or what may change it. */
export type GuardQuestion = "check" | LookOperation | "change" | "any-command";

export interface ConnectionOptions {
  /** A line sent to the guard once connected, kept out of this machine's process list. */
  readonly inputLine?: string | undefined;
  /** Ends the connection; what runs apart from it on the Server goes on. */
  readonly signal?: AbortSignal | undefined;
  /** Told as something comes, with what came so far for whoever wants to read it. */
  readonly onOutput?: ((soFar: () => Answered) => void) | undefined;
}

export interface AskOptions extends ConnectionOptions {
  readonly question: GuardQuestion;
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
    options: AskOptions,
  ): Promise<GuardExchange>;
}
