import { describe, expect, it } from "vitest";
import { givenOf, NEW_SERVER_DRAFT } from "./server-draft.ts";

const DRAFT = { name: " home-server ", address: " home-server.lan ", port: " 2222 " };

describe("a Server's draft", () => {
  it("is given trimmed, its port a number", () => {
    expect(givenOf(DRAFT)).toEqual({
      given: { name: "home-server", address: "home-server.lan", port: 2222 },
    });
  });

  it.each([
    [NEW_SERVER_DRAFT, "Give it a name."],
    [{ ...DRAFT, address: "" }, "Give its address."],
    [
      { ...DRAFT, address: "-oProxyCommand=x" },
      "Its address must be a host name or an IP address.",
    ],
    [{ ...DRAFT, address: "ada@nas" }, "Its address must be a host name or an IP address."],
    [{ ...DRAFT, port: "" }, "Its port must be a number from 1 to 65535."],
    [{ ...DRAFT, port: "1e3" }, "Its port must be a number from 1 to 65535."],
    [{ ...DRAFT, port: "65536" }, "Its port must be a number from 1 to 65535."],
  ])("%j is held back", (draft, problem) => {
    expect(givenOf(draft)).toEqual({ problem });
  });
});
