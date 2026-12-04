import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Initiative, Task } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initiativeQueries } from "../../api/work.ts";
import { ToastProvider } from "../../shell/toasts.tsx";
import { AutoModeSection, InitiativeAutoModeSection } from "./auto-mode-section.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const INITIATIVE_ID = "00000000-0000-4000-8000-0000000000aa";
const TASK_ID = "00000000-0000-4000-8000-000000000031";

const INITIATIVE = {
  id: INITIATIVE_ID,
  name: "Usage exports",
  state: "active",
  autoMode: true,
} as Initiative;
const TASK = {
  id: TASK_ID,
  title: "Sign-in keeps the page",
  state: "backlog",
  initiativeId: null,
  autoMode: false,
  ownAutoMode: null,
  autoModeFrom: "none",
} as Task;
const IN_INITIATIVE = {
  ...TASK,
  initiativeId: INITIATIVE_ID,
  autoMode: true,
  autoModeFrom: "initiative",
} as Task;

let page: HTMLElement | undefined;

afterEach(() => {
  page?.remove();
  vi.unstubAllGlobals();
});

function rendered(element: React.ReactNode): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(initiativeQueries.one(INITIATIVE_ID).queryKey, INITIATIVE);
  page = document.createElement("div");
  document.body.append(page);
  act(() =>
    createRoot(page as HTMLElement).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{element}</ToastProvider>
      </QueryClientProvider>,
    ),
  );
  return page;
}

function stubSaving(answer: unknown) {
  const fetched = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(answer)));
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

async function click(element: Element | null | undefined): Promise<void> {
  await act(async () => {
    (element as HTMLElement | undefined)?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
}

const radios = (section: HTMLElement): HTMLElement[] => [
  ...section.querySelectorAll<HTMLElement>('[role="radio"]'),
];
const labelOf = (radio: HTMLElement): string => radio.closest("label")?.textContent ?? "";
const checkedOf = (radio: HTMLElement): string | null => radio.getAttribute("aria-checked");

describe("AutoModeSection", () => {
  it("offers three choices in an Initiative, following it by default, and says where the value comes from", () => {
    const section = rendered(<AutoModeSection task={IN_INITIATIVE} />);

    expect(radios(section).map(labelOf)).toEqual(["Follow the Initiative (On)", "On", "Off"]);
    expect(radios(section).map(checkedOf)).toEqual(["true", "false", "false"]);
    expect(section.textContent).toContain("On: from its Initiative.");
  });

  it("saves the choice at once: Off is false, Follow the Initiative is null", async () => {
    const fetched = stubSaving({ ...IN_INITIATIVE, ownAutoMode: false, autoMode: false });
    const section = rendered(<AutoModeSection task={IN_INITIATIVE} />);

    await click(radios(section)[2]?.closest("label"));

    const [url, request] = fetched.mock.calls[0] ?? [];
    expect(url).toBe(`/api/tasks/${TASK_ID}/auto-mode`);
    expect(request?.method).toBe("PUT");
    expect(request?.body).toBe(JSON.stringify({ autoMode: false }));

    document.body.replaceChildren();
    const own = { ...IN_INITIATIVE, ownAutoMode: true, autoModeFrom: "task" } as Task;
    const again = rendered(<AutoModeSection task={own} />);
    expect(again.textContent).toContain("On: set on this Task.");
    await click(radios(again)[0]?.closest("label"));
    expect(fetched.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ autoMode: null }));
  });

  it("is a plain switch outside an Initiative, Off when nothing is set", async () => {
    const fetched = stubSaving({ ...TASK, ownAutoMode: true, autoMode: true });
    const section = rendered(<AutoModeSection task={TASK} />);
    const toggle = section.querySelector('[role="switch"]');

    expect(radios(section)).toEqual([]);
    expect(toggle?.getAttribute("aria-checked")).toBe("false");
    expect(section.textContent).toContain("Off: no Initiative and no switch on this Task.");
    await click(toggle);
    expect(fetched.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ autoMode: true }));
  });

  it("is read-only once Done or Dropped", async () => {
    const fetched = stubSaving({});
    const inInitiative = rendered(<AutoModeSection task={{ ...IN_INITIATIVE, state: "done" }} />);
    await click(radios(inInitiative)[2]?.closest("label"));
    document.body.replaceChildren();
    const alone = rendered(<AutoModeSection task={{ ...TASK, state: "dropped" }} />);
    await click(alone.querySelector('[role="switch"]'));

    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("InitiativeAutoModeSection", () => {
  it("saves its switch at once", async () => {
    const fetched = stubSaving({ ...INITIATIVE, autoMode: false });
    const section = rendered(<InitiativeAutoModeSection initiative={INITIATIVE} />);
    const toggle = section.querySelector('[role="switch"]');

    expect(toggle?.getAttribute("aria-checked")).toBe("true");
    await click(toggle);

    const [url, request] = fetched.mock.calls[0] ?? [];
    expect(url).toBe(`/api/initiatives/${INITIATIVE_ID}/auto-mode`);
    expect(request?.method).toBe("PUT");
    expect(request?.body).toBe(JSON.stringify({ autoMode: false }));
  });

  it("is read-only once Done or Dropped", async () => {
    const fetched = stubSaving({});
    const section = rendered(
      <InitiativeAutoModeSection initiative={{ ...INITIATIVE, state: "dropped" }} />,
    );

    await click(section.querySelector('[role="switch"]'));

    expect(fetched).not.toHaveBeenCalled();
  });
});
