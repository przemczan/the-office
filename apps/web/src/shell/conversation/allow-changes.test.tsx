import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Thread } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowChanges, switchChangesOff } from "../../api/conversations.ts";
import { AllowChangesBar } from "./allow-changes.tsx";
import { aThread } from "./composer-images.fixtures.tsx";

vi.mock("../../api/conversations.ts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  allowChanges: vi.fn<typeof allowChanges>(),
  switchChangesOff: vi.fn<typeof switchChangesOff>(),
}));

const ANN_LEE = { userId: "00000000-0000-4000-8000-0000000005e1", name: "Ann Lee" };

interface ShownBar {
  readonly page: HTMLElement;
  readonly note: () => string;
  readonly button: (name: string) => HTMLButtonElement | undefined;
  readonly click: (button: HTMLButtonElement | undefined) => Promise<void>;
  readonly unmount: () => void;
}

let shown: ShownBar | undefined;

/** A button's words: its text, without the spinner's style the Button carries. */
function labelOf(button: HTMLButtonElement): string {
  return [...button.childNodes]
    .filter((node) => node.nodeName !== "STYLE")
    .map((node) => node.textContent ?? "")
    .join("")
    .trim();
}

function aCaretakerThread(change: Partial<Thread> = {}): Thread {
  return { ...aThread(), changesAllowed: false, changesAllowedQueued: null, ...change };
}

function showBar(thread: Thread): ShownBar {
  const page = document.createElement("div");
  document.body.append(page);
  const root: Root = createRoot(page);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <AllowChangesBar thread={thread} personName="Cara" />
      </QueryClientProvider>,
    ),
  );
  return {
    page,
    note: () => page.querySelector(".thread-changes-text")?.textContent ?? "",
    button: (name) =>
      [...document.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => labelOf(button) === name,
      ),
    click: async (button) => {
      if (!button) throw new Error("No such button.");
      await act(async () => {
        button.click();
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    },
    unmount: () => {
      act(() => root.unmount());
      page.remove();
    },
  };
}

beforeEach(() => {
  vi.mocked(allowChanges).mockReset();
  vi.mocked(switchChangesOff).mockReset();
});
afterEach(() => {
  shown?.unmount();
  shown = undefined;
});

describe("Allow changes bar", () => {
  it("offers Allow changes, enabled, while the Caretaker answers, and says the answer finishes first", async () => {
    vi.mocked(allowChanges).mockResolvedValue(
      aCaretakerThread({ state: "answering", changesAllowedQueued: { by: ANN_LEE } }),
    );
    shown = showBar(aCaretakerThread({ state: "answering" }));

    const allow = shown.button("Allow changes");
    expect(allow?.disabled).toBe(false);
    expect(allow?.title).toBe("");
    await shown.click(allow);

    expect(document.body.textContent).toContain(
      "Cara finishes this answer under the current rules",
    );
    const confirm = [...document.querySelectorAll<HTMLButtonElement>("button")].filter(
      (button) => labelOf(button) === "Allow changes",
    );
    await shown.click(confirm.at(-1));
    expect(allowChanges).toHaveBeenCalledWith(aThread().id);
  });

  it("says a queued switch-on waits for the answer, with Cancel, which switches it off", async () => {
    vi.mocked(switchChangesOff).mockResolvedValue(aCaretakerThread({ state: "answering" }));
    shown = showBar(
      aCaretakerThread({ state: "answering", changesAllowedQueued: { by: ANN_LEE } }),
    );

    expect(shown.note()).toBe("Changes will be allowed once Cara finishes this answer.");
    expect(shown.button("Allow changes")).toBeUndefined();
    await shown.click(shown.button("Cancel"));

    expect(switchChangesOff).toHaveBeenCalledWith(aThread().id);
  });

  it("shows the banner with Switch off once changes are allowed", () => {
    shown = showBar(aCaretakerThread({ changesAllowed: true }));

    expect(shown.note()).toContain("Changes allowed in this Thread");
    expect(shown.button("Switch off")).toBeDefined();
  });
});
