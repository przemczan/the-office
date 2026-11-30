import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNoHover, usePhone } from "./phone.ts";
import { NO_HOVER_QUERY, PHONE_QUERY, stubScreen } from "./screen.fixtures.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLDivElement;
let root: Root;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.restoreAllMocks();
});

function Reading(): ReactNode {
  return `${usePhone()} ${useNoHover()}`;
}

describe("usePhone and useNoHover", () => {
  it("are false on a wide screen with a pointer", () => {
    stubScreen(new Set());
    act(() => root.render(<Reading />));

    expect(page.textContent).toBe("false false");
  });

  it("follow a window of 600px or less and a screen with no hover as they change", () => {
    const change = stubScreen(new Set());
    act(() => root.render(<Reading />));

    act(() => change(PHONE_QUERY, true));
    expect(page.textContent).toBe("true false");

    act(() => change(NO_HOVER_QUERY, true));
    expect(page.textContent).toBe("true true");

    act(() => change(PHONE_QUERY, false));
    expect(page.textContent).toBe("false true");
  });
});
