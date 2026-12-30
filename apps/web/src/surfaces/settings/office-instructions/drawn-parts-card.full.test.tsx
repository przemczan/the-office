import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawnPartsSettingQuery } from "../../../api/conversations.ts";
import { ToastProvider } from "../../../shell/toasts.tsx";
import { DrawnPartsCard } from "./drawn-parts-card.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.unstubAllGlobals();
});

function cardWith(drawnParts: boolean): { page: HTMLElement; queryClient: QueryClient } {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queryClient.setQueryData(drawnPartsSettingQuery().queryKey, { drawnParts });
  const page = document.createElement("div");
  act(() =>
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <DrawnPartsCard />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  return { page, queryClient };
}

function switchOf(page: HTMLElement): HTMLElement {
  const found = page.querySelector<HTMLElement>('[role="switch"]');
  if (!found) throw new Error("The card has no switch.");
  return found;
}

function isOn(page: HTMLElement): boolean {
  return switchOf(page).getAttribute("aria-checked") === "true";
}

async function clicked({ page, queryClient }: ReturnType<typeof cardWith>): Promise<void> {
  await act(async () => {
    switchOf(page).click();
    await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
    // The query tells the page of its new data in a timer of its own, after the save has ended.
    await new Promise((resolve) => setTimeout(resolve));
  });
}

describe("Settings › Office instructions › Drawn parts", () => {
  it("saves as it is switched and says from when it holds", async () => {
    const fetched = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ drawnParts: true })));
    vi.stubGlobal("fetch", fetched);
    const card = cardWith(false);
    expect(isOn(card.page)).toBe(false);

    await clicked(card);

    const [url, request] = fetched.mock.calls[0] ?? [];
    expect(url).toBe("/api/settings/drawn-parts");
    expect(request?.method).toBe("PUT");
    expect(request?.body).toBe(JSON.stringify({ drawnParts: true }));
    expect(isOn(card.page)).toBe(true);
    expect(card.page.textContent).toContain("Drawn parts are on, from each chat's next message.");
  });

  it("goes back to what is saved when it is refused, saying why", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json({ message: "The Office is closing." }, { status: 503 })),
    );
    const card = cardWith(true);

    await clicked(card);

    expect(isOn(card.page)).toBe(true);
    expect(card.page.textContent).toContain("Drawn parts weren't saved");
    expect(card.page.textContent).toContain("The Office is closing.");
  });
});
