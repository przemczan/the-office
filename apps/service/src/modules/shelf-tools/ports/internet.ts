import type { AllowedSites } from "../domain/named-sites.js";
import type { ToolRequest, ToolRequestAnswer } from "../domain/tool-call.js";

export interface RequestRules {
  /** Whether it may reach the home network, on every redirect too. */
  readonly homeNetwork: boolean;
  /** The sites it may reach on the internet, on every redirect too. */
  readonly sites: AllowedSites;
  /** How much it may receive, decompressed. */
  readonly receivedBytes: number;
}

/** The internet and the home network, reached from The Office's server (spec §2.19). */
export abstract class Internet {
  /**
   * Sends the request and follows its redirects. Throws `ToolCallRefused` for an address refused or
   * not allowed, before anything is sent there, for a limit passed, and when no usable answer comes.
   */
  abstract send(request: ToolRequest, rules: RequestRules): Promise<ToolRequestAnswer>;
}
