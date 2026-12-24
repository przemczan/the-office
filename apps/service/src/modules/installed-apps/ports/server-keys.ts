import type { HostKey } from "../../office-identity/index.domain.js";

/** The Installed apps' own keys (spec §2.18, "Keys"): the private halves never leave the adapter. */
export abstract class ServerKeys {
  /** Makes the app a key, in place of the one it has, and answers its public half. */
  abstract make(installedAppId: string): Promise<HostKey>;

  abstract remove(installedAppId: string): Promise<void>;
}
