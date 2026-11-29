import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SavedDropReason } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type addDropReason,
  dropReasonQueries,
  type removeDropReason,
  type renameDropReason,
} from "../../../api/work.ts";
import { PageHeadingProvider } from "../../../shell/page-heading.tsx";
import { buttonNamed, until } from "../../../shell/page.fixtures.tsx";
import { ToastProvider } from "../../../shell/toasts.tsx";
import { DropReasonsSection } from "./drop-reasons-section.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const api = vi.hoisted(() => ({
  addDropReason: vi.fn<typeof addDropReason>(),
  renameDropReason: vi.fn<typeof renameDropReason>(),
  removeDropReason: vi.fn<typeof removeDropReason>(),
}));
vi.mock("../../../api/work.ts", async (original) => ({
  ...(await original<typeof import("../../../api/work.ts")>()),
  ...api,
}));

const OUT_OF_SCOPE: SavedDropReason = {
  id: "0f1e2d3c-4b5a-4968-8776-655443322110",
  words: "Out of scope",
  addedAt: "2026-11-01T09:00:00.000Z",
  lastUsedAt: "2026-11-27T09:00:00.000Z",
};
const TOO_COSTLY: SavedDropReason = {
  id: "aa1e2d3c-4b5a-4968-8776-655443322111",
  words: "Too costly for now",
  addedAt: "2026-11-02T09:00:00.000Z",
  lastUsedAt: null,
};

let root: Root | undefined;

function shown(saved: SavedDropReason[]): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(dropReasonQueries.list().queryKey, saved);
  const page = document.createElement("div");
  document.body.append(page);
  act(() => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <PageHeadingProvider setPageHeading={() => undefined}>
          <ToastProvider>
            <DropReasonsSection />
          </ToastProvider>
        </PageHeadingProvider>
      </QueryClientProvider>,
    );
  });
  return page;
}

function typeInto(label: string, text: string): void {
  const input = document.body.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!input) throw new Error(`There is no field ${label}.`);
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(label: string): void {
  const button = buttonNamed(document.body, label);
  if (!button) throw new Error(`There is no button ${label}.`);
  act(() => button.click());
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.clearAllMocks();
  document.body.replaceChildren();
});

describe("Settings › Drop reasons", () => {
  it("says so when nothing is saved", () => {
    const page = shown([]);

    expect(page.textContent).toContain(
      "No saved reason yet. Add one here, or with + when you drop a Task.",
    );
  });

  it("lists the reasons as the service ordered them, with when each was last used", () => {
    const page = shown([OUT_OF_SCOPE, TOO_COSTLY]);

    const rows = [...page.querySelectorAll(".drop-reasons-row")].map((row) => row.textContent);
    expect(rows[0]).toMatch(/^Out of scopeLast used \d+ \w+/);
    expect(rows[1]).toBe("Too costly for nowNot used yet");
  });

  it("adds a reason at the top, refusing words saved already, ignoring case", async () => {
    api.addDropReason.mockResolvedValue(TOO_COSTLY);
    const page = shown([OUT_OF_SCOPE]);
    press("Add a reason");

    typeInto("New reason", "OUT OF scope");
    press("Save");
    expect(page.textContent).toContain("“Out of scope” is saved already.");
    expect(api.addDropReason).not.toHaveBeenCalled();

    typeInto("New reason", "Too costly for now");
    press("Save");
    await until(() => expect(api.addDropReason).toHaveBeenCalledWith("Too costly for now"));
    await until(() => expect(document.body.textContent).toContain("“Too costly for now” added."));
  });

  it("renames in place, Esc cancelling", async () => {
    api.renameDropReason.mockResolvedValue({ ...OUT_OF_SCOPE, words: "Not now" });
    const page = shown([OUT_OF_SCOPE]);
    press("Rename “Out of scope”");

    typeInto("Reason", "Not now");
    press("Save");

    await until(() =>
      expect(api.renameDropReason).toHaveBeenCalledWith(OUT_OF_SCOPE.id, "Not now"),
    );
    await until(() => expect(document.body.textContent).toContain("Renamed to “Not now”."));
    press("Rename “Out of scope”");
    press("Cancel");
    expect(page.querySelector('input[aria-label="Reason"]')).toBeNull();
  });

  it("removes at once, saying Tasks dropped with it keep it", async () => {
    api.removeDropReason.mockResolvedValue({});
    shown([OUT_OF_SCOPE]);

    press("Remove “Out of scope”");

    await until(() => expect(api.removeDropReason).toHaveBeenCalledWith(OUT_OF_SCOPE.id));
    await until(() =>
      expect(document.body.textContent).toContain(
        "“Out of scope” removed. Tasks dropped with it keep it.",
      ),
    );
  });

  it("refuses a new reason once the list holds 100", () => {
    const full = Array.from({ length: 100 }, (_, index) => ({
      ...OUT_OF_SCOPE,
      id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      words: `Reason ${index}`,
    }));
    const page = shown(full);
    press("Add a reason");

    typeInto("New reason", "One more");
    press("Save");

    expect(page.textContent).toContain("The list holds 100 reasons: remove one first.");
    expect(api.addDropReason).not.toHaveBeenCalled();
  });
});
