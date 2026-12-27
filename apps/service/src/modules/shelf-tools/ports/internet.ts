import type { AllowedSites } from "../domain/named-sites.js";
import type { RequestSecret } from "../domain/tool-secret.js";
import type { ToolRequest, ToolRequestAnswer } from "../domain/tool-call.js";

export interface RequestRules {
  /** Whether it may reach the home network, on every redirect too. */
  readonly homeNetwork: boolean;
  /** The sites it may reach on the internet, on every redirect too. */
  readonly sites: AllowedSites;
  /** How much it may receive, decompressed. */
  readonly receivedBytes: number;
  /**
   * Added as the request leaves for the secret's own site, until a redirect leads elsewhere, and
   * hidden wherever the answer or a refusal repeats it.
   */
  readonly secret?: RequestSecret | undefined;
  /**
   * Every secret set for the tool. An answer of one's own site hides it too, as the site may repeat
   * what an earlier request brought it.
   */
  readonly secretsSet?: readonly RequestSecret[] | undefined;
  /** Told as the request leaves with the secret. */
  readonly onSecretSent?: (() => void) | undefined;
}

/** The internet and the home network, reached from The Office's server (spec §2.19). */
export abstract class Internet {
  /**
   * Sends the request and follows its redirects. Throws `ToolCallRefused` for an address refused or
   * not allowed, before anything is sent there, for a limit passed, and when no usable answer comes.
   */
  abstract send(request: ToolRequest, rules: RequestRules): Promise<ToolRequestAnswer>;
}
