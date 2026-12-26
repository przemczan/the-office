import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { withoutPeerConnections } from "./peer-connections.js";

const served = (script: string) =>
  new TextDecoder().decode(withoutPeerConnections(new TextEncoder().encode(script)));

/** Runs the scripts as a page would, one after another, and answers what the last one gives. */
function answerOf(...scripts: readonly string[]): unknown {
  const page = createContext({ RTCPeerConnection: Event, webkitRTCPeerConnection: Event });
  let answer: unknown;
  for (const script of scripts) answer = runInContext(served(script), page);
  return answer;
}

const CONNECTIONS = "[typeof RTCPeerConnection, typeof webkitRTCPeerConnection].join()";

describe("a held tool's script", () => {
  it("has no peer connection, however many scripts the page has, and can't bring one back", () => {
    expect(answerOf(CONNECTIONS)).toBe("undefined,undefined");
    expect(
      answerOf("RTCPeerConnection = 1", "delete globalThis.RTCPeerConnection", CONNECTIONS),
    ).toBe("undefined,undefined");
  });

  it("stays strict when it says so, and only then", () => {
    const isStrict = "(function () { return this === undefined; })()";
    expect(answerOf(`/* a */ // b\n'a';\n"use strict"\n0;${isStrict}`)).toBe(true);
    expect(answerOf(`"use strict".length;\n${isStrict}`)).toBe(false);
    expect(answerOf(`0; "use strict";\n${isStrict}`)).toBe(false);
  });

  it("runs with a byte order mark and a line for a shell at its start", () => {
    expect(answerOf(`\uFEFF#!/usr/bin/env node\n${CONNECTIONS}`)).toBe("undefined,undefined");
  });

  it("doesn't run when its own functions would hide what the first line needs", () => {
    expect(() => answerOf("function globalThis() {}")).toThrow("globalThis");
    expect(answerOf(`function Object() {}\n${CONNECTIONS}`)).toBe("undefined,undefined");
  });

  it("keeps the rest as it was, after one line", () => {
    expect(served("a;\nb;").split("\n").slice(1)).toEqual(["a;", "b;"]);
  });
});
