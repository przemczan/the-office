import type { Server, ServerState } from "@the-office/contracts";
import type { BadgeProps } from "@the-office/ui";

// Settings › Servers' words (spec screens/settings.md, "Servers").

export const ADD_A_SERVER = "Add a Server";
export const NO_SERVER_YET =
  "No Server yet. Add a machine The Office can reach over ssh, then add it to a Project.";
export const NO_INSTALLED_APP_HERE = "No Installed app is on it. Add one on its Project's page.";
export const CONNECTING = "Connecting to it…";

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
