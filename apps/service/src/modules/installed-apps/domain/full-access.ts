import type { HostKey } from "../../office-identity/index.domain.js";
import { InstalledAppRefused } from "./installed-app-refused.js";
import type { AppKey, InstalledApp, SetupCheck } from "./installed-app.js";
import { permissionFor, type Permissions } from "./permissions.js";
import type { Server } from "./server.js";

/** Full access as the user turned it on in The Office (spec §2.18, "Full access"). */
export interface FullAccess {
  /** Its own key, made as it was turned on, never the operations'. */
  readonly key: AppKey;
  /** What the Server last said of its second account; null before the first check. */
  readonly check: SetupCheck | null;
}

/** Off in The Office, on there and waiting for the Server, or on in both places. */
export type FullAccessState = "off" | "waiting-for-the-server" | "on";

export const FULL_ACCESS_STATE_LABELS: Readonly<Record<FullAccessState, string>> = {
  off: "Off",
  "waiting-for-the-server": "Waits for the Server",
  on: "On, here and on the Server",
};

export function fullAccessStateOf({ fullAccess }: InstalledApp): FullAccessState {
  if (fullAccess === null) return "off";
  return fullAccess.check?.answer.kind === "checked" ? "on" : "waiting-for-the-server";
}

/** Whether the settings have Full access on in The Office: any command other than Off. */
export function allowsAnyCommand(permissions: Permissions): boolean {
  return permissionFor(permissions, "any-command") !== "off";
}

/** The user's word to turn it on, with the Server's name as they typed it when it was asked. */
export interface FullAccessConfirmation {
  readonly serverName?: string | undefined;
}

/** Refuses turning it on without the confirmation the apps on that Server call for. */
export function refuseUnconfirmed(
  server: Server,
  appsThere: readonly InstalledApp[],
  confirmation: FullAccessConfirmation | undefined,
): void {
  if (confirmation === undefined) {
    throw new InstalledAppRefused([
      `Confirm Full access first: Agents may then run any command on the whole of ${server.name}, as root.`,
    ]);
  }
  const hasProduction = appsThere.some(({ mark }) => mark === "production");
  if (hasProduction && confirmation.serverName !== server.name) {
    throw new InstalledAppRefused([
      `A Production app is on ${server.name}. Type the Server's name to turn on Full access.`,
    ]);
  }
}

/** Keeps what the Server said of its second account, unless its key changed since it was asked. */
export function withFullAccessCheck(
  app: InstalledApp,
  check: SetupCheck,
  askedWith: HostKey,
): InstalledApp {
  const { fullAccess } = app;
  if (fullAccess?.key.publicKey.key !== askedWith.key) return app;
  return { ...app, fullAccess: { ...fullAccess, check } };
}
