import type { ShelfTool } from "@the-office/contracts";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
} from "../../shell/page.fixtures.tsx";
import { frameOf, helloFrom, opensVersionOne, tabOf } from "./open-tool.fixtures.tsx";
import { partsOfLink, ruleOfLink } from "../../shell/shelf-tools/tool-links.ts";
import { TOOL } from "./tool-shelf.fixtures.ts";
import { ToolTab } from "./tool-tab.tsx";

const SITES: ShelfTool["sites"] = [
  { site: "named.example", reason: "To read.", allowed: true },
  { site: "ported.example:8443", reason: "To read.", allowed: true },
  { site: "off.example", reason: "To read.", allowed: false },
];

const dialog = (): HTMLElement | null =>
  document.querySelector('[role="dialog"]:not([aria-hidden="true"] *)');

const button = (name: string): HTMLButtonElement => {
  const found = dialog() && buttonNamed(dialog()!, name);
  if (!found) throw new Error(`The window has no button named ${name}.`);
  return found;
};

describe("a link pressed in a tool", () => {
  it.each([
    ["https://named.example/a?b=c", "open"],
    ["https://NAMED.example.:443/", "open"],
    ["https://ported.example:8443/", "open"],
    ["https://named.example:8443/", "ask"],
    ["http://named.example/", "ask"],
    ["https://named.example@other.example/", "ask"],
    ["https://sub.named.example/", "ask"],
    ["https://off.example/", "ask"],
    ["http://192.168.1.10/", "ask"],
    [`https://named.example/${"a".repeat(1_978)}`, "open"],
    [`https://named.example/${"a".repeat(1_979)}`, "refuse"],
  ])("held to named sites, to %s: %s", (address, rule) => {
    expect(ruleOfLink(SITES, new URL(address))).toBe(rule);
  });

  it("opens anywhere from a tool that names no sites", () => {
    expect(ruleOfLink(null, new URL(`http://any.example/${"a".repeat(3_000)}`))).toBe("open");
    expect(ruleOfLink([], new URL("https://any.example/"))).toBe("ask");
  });

  it("is shown whole, with the site it goes to apart", () => {
    const parts = partsOfLink(new URL("https://named.example:pw@Other.example:81/a@b?c=@#d"));
    expect(parts).toEqual({
      before: "https://named.example:pw@",
      host: "other.example:81",
      after: "/a@b?c=@#d",
    });
    expect(partsOfLink(new URL("https://a.example/@b"))).toMatchObject({ host: "a.example" });
  });
});

describe("a site the tool didn't name", () => {
  const opened = vi.fn<typeof window.open>(() => null);
  const ports: MessagePort[] = [];

  beforeEach(() => {
    vi.spyOn(window, "open").mockImplementation(opened);
    Object.defineProperty(navigator, "userActivation", {
      value: { isActive: true },
      configurable: true,
    });
  });
  afterEach(() => {
    for (const port of ports.splice(0)) port.close();
    closePage();
    opened.mockClear();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "userActivation");
  });

  /** Presses links in an open tool held to its sites. */
  async function follow(...addresses: readonly string[]): Promise<void> {
    stubService(opensVersionOne);
    // The press that opened the tool no longer counts.
    const now = performance.now();
    const clock = vi.spyOn(performance, "now").mockReturnValue(now);
    const { page } = await openPage("/", { "/": tabOf({ ...TOOL, sites: SITES }, <ToolTab />) });
    await until(() => expect(frameOf(page)).not.toBeNull());
    const port = helloFrom(frameOf(page));
    ports.push(port);
    clock.mockReturnValue(now + 6_000);
    for (const openLink of addresses) port.postMessage({ openLink });
  }

  it("opens on the user's press after the question, and a named one without it", async () => {
    await follow("https://named.example/", "https://other.example/a?b=c", "https://third.example/");
    await until(() => expect(dialog()).not.toBeNull());
    expect(opened.mock.calls.map(([address]) => address)).toEqual(["https://named.example/"]);
    expect(dialog()?.querySelector("h2")?.textContent).toBe(
      "Tip splitter opens a site it didn't name",
    );
    const address = dialog()?.querySelector('[aria-label="The address"]');
    expect(address?.textContent).toBe("https://other.example/a?b=c");
    expect(address?.querySelector("b")?.textContent).toBe("other.example");
    expect(dialog()?.textContent).toContain("What is in the address reaches that site.");

    await act(async () => button("Open it").click());
    expect(opened).toHaveBeenCalledOnce();
    await until(() => expect(button("Open it").disabled).toBe(false));
    await act(async () => button("Open it").click());

    expect(opened.mock.lastCall).toEqual([
      "https://other.example/a?b=c",
      "_blank",
      "noopener,noreferrer",
    ]);
    await until(() => expect(dialog()).toBeNull());
    expect(opened).toHaveBeenCalledTimes(2);
  });

  it("stays shut when the user doesn't open it", async () => {
    await follow("https://other.example/");
    await until(() => expect(button("Don't open it").disabled).toBe(false));
    await act(async () => button("Don't open it").click());
    await until(() => expect(dialog()).toBeNull());
    expect(opened).not.toHaveBeenCalled();
  });
});
