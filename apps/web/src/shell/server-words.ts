import type { Server, ServerState } from "@the-office/contracts";
import type { BadgeProps } from "@the-office/ui";

// How a Server stands, in Settings › Servers and on the Installed apps on it (spec §2.18).

interface ServerStateBadgeWords {
  readonly tone: NonNullable<BadgeProps["tone"]>;
  readonly label: string;
  /** Shorter in a row of the list, where the whole label would cut the Server's name. */
  readonly rowLabel?: string;
}

export const SERVER_STATE_BADGES: Readonly<Record<ServerState, ServerStateBadgeWords>> = {
  reachable: { tone: "success", label: "Reachable" },
  unreachable: { tone: "danger", label: "Unreachable" },
  "host-key-not-confirmed": {
    tone: "warning",
    label: "Host key not confirmed",
    rowLabel: "Not confirmed",
  },
  "host-key-changed": { tone: "danger", label: "Host key changed" },
};

/** What Test the connection found, as its toast says it. */
export function testedWords(server: Server): string {
  switch (server.state) {
    case "reachable":
      return "Reachable. Its host key is the confirmed one.";
    case "unreachable":
      return server.unreachableReason ?? "Unreachable";
    case "host-key-not-confirmed":
      return "It answers. Its host key waits for you to confirm it.";
    case "host-key-changed":
      return "It answers with another host key than the confirmed one.";
  }
}
