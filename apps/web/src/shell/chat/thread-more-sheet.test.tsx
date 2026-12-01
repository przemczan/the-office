import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThreadMoreSheet } from "./thread-more-sheet.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let page: HTMLElement | undefined;

const actions = {
  onClose: vi.fn<() => void>(),
  onNewThread: vi.fn<() => void>(),
  onRename: vi.fn<() => void>(),
  onDelete: vi.fn<() => void>(),
};

function open(deleteReason?: string): void {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  act(() =>
    root?.render(
      <ThreadMoreSheet
        open
        title="Usage window this week"
        newThreadBusy={false}
        deleteReason={deleteReason}
        {...actions}
      />,
    ),
  );
}

function row(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
    button.textContent?.startsWith(name),
  );
  if (!found) throw new Error(`No ${name} row`);
  return found;
}

afterEach(() => {
  act(() => root?.unmount());
  page?.remove();
  for (const action of Object.values(actions)) action.mockClear();
});

describe("a Thread's More sheet", () => {
  it("is titled with the Thread and holds plain buttons, never a menu", () => {
    open();

    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "Usage window this week",
    );
    expect(document.querySelector('[role="menu"], [role="menuitem"]')).toBeNull();
  });

  it("does what each row says and closes", () => {
    open();

    act(() => row("New thread").click());
    act(() => row("Rename the Thread").click());
    act(() => row("Delete the Thread").click());

    expect(actions.onNewThread).toHaveBeenCalledOnce();
    expect(actions.onRename).toHaveBeenCalledOnce();
    expect(actions.onDelete).toHaveBeenCalledOnce();
    expect(actions.onClose).toHaveBeenCalledTimes(3);
  });

  it("turns Details on and off in place, leaving the sheet open", () => {
    open();
    const before = row("Details").getAttribute("aria-pressed");

    act(() => row("Details").click());

    expect(row("Details").getAttribute("aria-pressed")).not.toBe(before);
    expect(actions.onClose).not.toHaveBeenCalled();
    act(() => row("Details").click());
  });

  it("shows why a locked Thread can't be deleted, as text under the row", () => {
    open("It can be deleted once Pam answers it.");

    expect(row("Delete the Thread").disabled).toBe(true);
    expect(document.body.textContent).toContain("It can be deleted once Pam answers it.");
  });
});
