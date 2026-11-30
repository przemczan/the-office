import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IconButton, Menu } from "./index.ts";
import { PHONE_QUERY, stubScreen } from "./screen.fixtures.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLDivElement;
let root: Root;
const chosen = vi.fn<() => void>();

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.restoreAllMocks();
  chosen.mockReset();
});

function Menus(): ReactNode {
  return (
    <Menu
      title="Account"
      trigger={<IconButton icon="…" label="Account menu" />}
      items={[
        { heading: "Signed in" },
        { label: "Profile", onSelect: chosen },
        { divider: true },
        { label: "Sign out", danger: true },
      ]}
    />
  );
}

function open(): void {
  act(() => document.querySelector<HTMLElement>("[aria-label='Account menu']")?.click());
}

describe("Menu", () => {
  it("is the design system's dropdown on a wide screen", () => {
    stubScreen(new Set());
    act(() => root.render(<Menus />));

    open();

    expect(document.querySelector("[role=menu]")).not.toBeNull();
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("is a sheet of buttons, with no menu role, on a phone", () => {
    stubScreen(new Set([PHONE_QUERY]));
    act(() => root.render(<Menus />));

    open();

    const sheet = document.querySelector("[role=dialog]");
    expect(sheet?.querySelector("h2")?.textContent).toBe("Account");
    expect(document.querySelector("[role=menu], [role=menuitem]")).toBeNull();
    expect(sheet?.querySelector("p.sheet-heading-row")?.textContent).toBe("Signed in");
    expect(sheet?.querySelector("hr")).not.toBeNull();
    expect([...document.querySelectorAll(".sheet-action")].map((each) => each.textContent)).toEqual(
      ["Profile", "Sign out"],
    );
  });

  it("stays open while the window crosses the phone width, as a sheet then a dropdown", () => {
    const setMatches = stubScreen(new Set());
    act(() => root.render(<Menus />));
    open();

    act(() => setMatches(PHONE_QUERY, true));
    expect(document.querySelector("[role=dialog]")).not.toBeNull();

    act(() => setMatches(PHONE_QUERY, false));
    expect(document.querySelector("[role=menu]")).not.toBeNull();
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("closes the sheet and runs the choice", () => {
    stubScreen(new Set([PHONE_QUERY]));
    act(() => root.render(<Menus />));
    open();

    act(() => document.querySelector<HTMLElement>(".sheet-action")?.click());

    expect(chosen).toHaveBeenCalledOnce();
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });
});
