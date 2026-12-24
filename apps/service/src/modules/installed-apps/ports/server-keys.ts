import type { HostKey } from "../../office-identity/index.domain.js";

/** Which of an app's two accounts a key signs in to: the operations' or Full access's. */
export type KeyOf = "operations" | "full-access";

/** The Installed apps' own keys (spec §2.18, "Keys"): the private halves never leave the adapter. */
export abstract class ServerKeys {
  /** Makes the app a key, in place of the one it has, and answers its public half. */
  abstract make(installedAppId: string, keyOf?: KeyOf): Promise<HostKey>;

  /** Deletes the key of Full access alone, if there is one. */
  abstract removeFullAccess(installedAppId: string): Promise<void>;

  /** Deletes both. */
  abstract remove(installedAppId: string): Promise<void>;
}
