import type { HostKey } from "../../office-identity/index.domain.js";
import { ServerAdded, ServerChanged, ServerRemoved } from "./server-events.js";
import { ServerRefused } from "./server-refused.js";

export type { HostKey };

/** A user, by their id and their name as it was when the record was made. */
export interface UserMention {
  readonly userId: string;
  readonly name: string;
}

/** Where a Server answers: a host name or an IP address, and its ssh port. */
export interface ServerPlace {
  readonly address: string;
  readonly port: number;
}

export interface ConfirmedHostKey extends HostKey {
  readonly confirmedAt: Date;
  readonly confirmedBy: UserMention;
}

/** A machine The Office can reach over ssh (spec §2.18, "Server"). */
export interface Server extends ServerPlace {
  readonly id: string;
  readonly name: string;
  readonly confirmedHostKey: ConfirmedHostKey | null;
  /** The host key it last answered with, while it isn't the confirmed one; it waits for the user. */
  readonly hostKeyToConfirm: HostKey | null;
  /** Why the last connection test failed, in plain words; null when it answered with a host key. */
  readonly unreachableReason: string | null;
  readonly testedAt: Date;
  readonly addedBy: UserMention;
  readonly addedAt: Date;
}

/** What a user gives of a Server. */
export interface ServerGiven extends ServerPlace {
  readonly name: string;
}

export type ServerState =
  "reachable" | "unreachable" | "host-key-not-confirmed" | "host-key-changed";

/** What a Server answered a connection test with: its host keys, or why there are none. */
export type ServerAnswer =
  | { readonly kind: "answered"; readonly hostKeys: readonly [HostKey, ...HostKey[]] }
  | { readonly kind: "unreachable"; readonly reason: string };

export interface TestedServer {
  readonly answer: ServerAnswer;
  readonly testedAt: Date;
}

export interface ServerChange {
  readonly server: Server;
  readonly event: ServerChanged;
}

/** Each state in the UI's words, as Agents are told it. */
export const SERVER_STATE_LABELS: Readonly<Record<ServerState, string>> = {
  reachable: "Reachable",
  unreachable: "Unreachable",
  "host-key-not-confirmed": "Host key not confirmed",
  "host-key-changed": "Host key changed",
};

export function serverState(server: Server): ServerState {
  if (server.unreachableReason !== null) return "unreachable";
  if (server.confirmedHostKey === null) return "host-key-not-confirmed";
  return server.hostKeyToConfirm === null ? "reachable" : "host-key-changed";
}

export function isAt(server: ServerPlace, place: ServerPlace): boolean {
  return server.address === place.address && server.port === place.port;
}

/** Names compare whatever their case. */
export function nameKey(name: string): string {
  return name.toLowerCase();
}

/** A new Server, as its first connection test found it. */
export function addServer(
  id: string,
  given: ServerGiven,
  { answer, testedAt }: TestedServer,
  addedBy: UserMention,
): { readonly server: Server; readonly event: ServerAdded } {
  const server: Server = {
    id,
    ...placeAndNameOf(given),
    confirmedHostKey: null,
    ...judged(answer, null, null),
    testedAt,
    addedBy,
    addedAt: testedAt,
  };
  return { server, event: new ServerAdded(id) };
}

/**
 * The Server as the user gives it now, with what the connection test of that place found. Another
 * address or port forgets its host key, which the user then confirms again.
 */
export function changeServer(
  server: Server,
  given: ServerGiven,
  tested: TestedServer,
): ServerChange {
  const kept = isAt(server, given)
    ? server
    : { ...server, confirmedHostKey: null, hostKeyToConfirm: null };
  return withTest({ ...kept, ...placeAndNameOf(given) }, tested);
}

/**
 * The Server as a connection test of `place` found it; undefined when it moved from there or a
 * later test was kept meanwhile, so an old answer never speaks for the Server.
 */
export function testServer(
  server: Server,
  place: ServerPlace,
  tested: TestedServer,
): ServerChange | undefined {
  if (!isAt(server, place) || tested.testedAt < server.testedAt) return undefined;
  return withTest(server, tested);
}

/**
 * Trusts the host key that waits, which must be the one whose fingerprint the user compared:
 * another may have come in its place while they did.
 */
export function confirmHostKey(
  server: Server,
  fingerprint: string,
  confirmedBy: UserMention,
  confirmedAt: Date,
): ServerChange {
  const { hostKeyToConfirm } = server;
  if (hostKeyToConfirm === null) {
    throw new ServerRefused([`No host key of ${server.name} waits to be confirmed.`]);
  }
  if (hostKeyToConfirm.fingerprint !== fingerprint) {
    throw new ServerRefused([
      `${server.name} answers with another host key now. Compare its new fingerprint.`,
    ]);
  }
  return changed({
    ...server,
    confirmedHostKey: { ...hostKeyToConfirm, confirmedAt, confirmedBy },
    hostKeyToConfirm: null,
  });
}

export function removeServer(server: Server): ServerRemoved {
  return new ServerRemoved(server.id);
}

function withTest(server: Server, { answer, testedAt }: TestedServer): ServerChange {
  return changed({
    ...server,
    ...judged(answer, server.confirmedHostKey, server.hostKeyToConfirm),
    testedAt,
  });
}

/**
 * What an answer says beside the confirmed host key. No answer leaves a waiting host key waiting:
 * a machine that went quiet has proved nothing.
 */
function judged(
  answer: ServerAnswer,
  confirmed: HostKey | null,
  waiting: HostKey | null,
): Pick<Server, "hostKeyToConfirm" | "unreachableReason"> {
  if (answer.kind === "unreachable") {
    return { hostKeyToConfirm: waiting, unreachableReason: answer.reason };
  }
  const { hostKeys } = answer;
  if (confirmed !== null && hostKeys.some((key) => sameKey(key, confirmed))) {
    return { hostKeyToConfirm: null, unreachableReason: null };
  }
  // The same algorithm as the confirmed one when it still has it, so the two compare side by side.
  const hostKeyToConfirm = hostKeys.find(({ type }) => type === confirmed?.type) ?? hostKeys[0];
  return { hostKeyToConfirm, unreachableReason: null };
}

function sameKey(one: HostKey, other: HostKey): boolean {
  return one.type === other.type && one.key === other.key;
}

function placeAndNameOf({ name, address, port }: ServerGiven): ServerGiven {
  return { name, address, port };
}

function changed(server: Server): ServerChange {
  return { server, event: new ServerChanged(server.id) };
}
