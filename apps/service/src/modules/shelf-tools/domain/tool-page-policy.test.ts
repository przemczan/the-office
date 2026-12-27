import { describe, expect, it } from "vitest";
import { toolPageHeaders } from "./tool-page-policy.js";

const PASS = "https://office.example/tool-pages/a-pass/";

describe("what a tool's page is served with", () => {
  it("lets a held tool's page run its script files alone", () => {
    const policy = (held: boolean) => toolPageHeaders(PASS, held)["Content-Security-Policy"];
    expect(policy(true)).toContain(`; script-src ${PASS}; `);
    expect(policy(false)).toContain(`; script-src ${PASS} 'unsafe-inline'; `);
  });
});
