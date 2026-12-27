import { placeOf } from "../../domain/address-rules.js";
import type { ToolRequest, ToolRequestAnswer } from "../../domain/tool-call.js";
import { Internet, type RequestRules } from "../../ports/internet.js";
import { NodeInternet } from "./node-internet.js";

export interface ScriptedAnswer {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

/**
 * The internet for the end-to-end tests: an address set answers as told, and any other goes through
 * the real rules with no name ever found and every address on the internet refused, so nothing
 * reaches the real internet.
 */
export class ScriptedInternet extends Internet {
  readonly #answers = new Map<string, ScriptedAnswer>();
  readonly #nameless = new NodeInternet({
    publicHostname: undefined,
    lookup: () => Promise.resolve([]),
    judge: (address, networks) => {
      const place = placeOf(address, networks);
      return place === "internet" ? "refused" : place;
    },
  });

  /** Answers this whole address, its query included, from now on. */
  answer(address: string, answer: ScriptedAnswer): void {
    this.#answers.set(new URL(address).href, answer);
  }

  async send(request: ToolRequest, rules: RequestRules): Promise<ToolRequestAnswer> {
    const answer = URL.canParse(request.address)
      ? this.#answers.get(new URL(request.address).href)
      : undefined;
    if (answer === undefined) return this.#nameless.send(request, rules);
    if (rules.secret) rules.onSecretSent?.();
    return {
      status: answer.status,
      headers: Object.entries(answer.headers),
      body: new TextEncoder().encode(answer.body),
      address: request.address,
    };
  }
}
