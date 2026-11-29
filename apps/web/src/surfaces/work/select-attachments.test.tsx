import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Attachment } from "@the-office/contracts";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { roleQueries } from "../../api/people.ts";
import { userQueries } from "../../api/users.ts";
import { oneRound } from "../../shell/attachments/attachment-rounds.ts";
import {
  NOTHING_PICKED,
  type AttachmentSelection,
} from "../../shell/attachments/attachment-selection.ts";
import { ToastProvider } from "../../shell/toasts.tsx";
import { SelectableAttachments, SelectButton } from "./select-attachments.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ME = "33333333-3333-4333-8333-333333333333";
const OWNER = { kind: "task", taskId: "22222222-2222-4222-8222-222222222222" } as const;

function aLink(name: string, userId: string, userName: string): Attachment {
  return {
    kind: "link",
    id: crypto.randomUUID(),
    owner: OWNER,
    name,
    url: "https://example.com",
    addedBy: { kind: "user", user: { userId, name: userName } },
    addedAt: "2026-11-10T10:00:00.000Z",
  };
}

const MINE = aLink("Mine", ME, "Ann Lee");
const OTHER_MINE = aLink("Also mine", ME, "Ann Lee");
const THEIRS = aLink("Theirs", "66666666-6666-4666-8666-666666666666", "Bo");

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function Page({ attachments }: { readonly attachments: readonly Attachment[] }): React.ReactNode {
  const [selection, setSelection] = useState<AttachmentSelection | undefined>(NOTHING_PICKED);
  return (
    <>
      <SelectButton attachments={attachments} onSelect={() => setSelection(NOTHING_PICKED)} />
      <SelectableAttachments
        owner={OWNER}
        rounds={oneRound(attachments)}
        selection={selection}
        onSelection={setSelection}
      />
    </>
  );
}

function show(attachments: readonly Attachment[]): void {
  const queryClient = new QueryClient();
  queryClient.setQueryData(roleQueries.list().queryKey, []);
  queryClient.setQueryData(userQueries.account().queryKey, {
    id: ME,
    name: "Ann Lee",
    email: "ann@example.com",
    appearance: { palette: null, density: null },
    authenticator: { state: "off" },
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <Page attachments={attachments} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
}

/** A button by its words; the design system's Button carries a style element of its own. */
function button(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (each) => each.textContent?.replace(/@keyframes.*$/, "") === label,
  );
}

const toolbar = (): string => document.querySelector("[role='toolbar']")?.textContent ?? "";

describe("selecting Attachments to remove", () => {
  it("counts the picks and keeps Remove off until one is picked", () => {
    show([MINE, OTHER_MINE, THEIRS]);
    expect(toolbar()).toContain("0 selected");
    expect(button("Remove")?.disabled).toBe(true);
    expect(toolbar()).toContain("2 of 3");

    act(() => document.querySelector<HTMLElement>("button[role='checkbox']")?.click());
    expect(toolbar()).toContain("1 selected");
    expect(button("Remove")?.disabled).toBe(false);
  });

  it("asks once, lists the names, then removes them all through the service and leaves the selection", async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (url === "/api/attachments/remove") {
        bodies.push(JSON.parse(typeof init?.body === "string" ? init.body : "null"));
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    show([MINE, OTHER_MINE, THEIRS]);

    act(() => document.querySelector<HTMLElement>("[role='toolbar'] [role='checkbox']")?.click());
    act(() => button("Remove")?.click());
    const dialog = document.querySelector("[role='dialog']");
    expect(dialog?.textContent).toContain("Remove 2 Attachments?");
    expect(dialog?.textContent).toContain("Also mine");
    expect(dialog?.textContent).not.toContain("Theirs");
    expect(bodies).toEqual([]);

    act(() => button("Remove 2 Attachments")?.click());
    await vi.waitFor(() => expect(bodies).toEqual([{ attachmentIds: [MINE.id, OTHER_MINE.id] }]));
    await vi.waitFor(() => expect(document.querySelector("[role='toolbar']")).toBeNull());
    expect(document.body.textContent).toContain("2 Attachments removed");

    // A new selection starts with no window open.
    act(() => button("Select")?.click());
    expect(document.querySelector("[role='toolbar']")).not.toBeNull();
    expect(document.querySelector("[role='dialog']")).toBeNull();
  });

  it("leaves the selection on Esc", () => {
    show([MINE, THEIRS]);
    expect(document.querySelector("[role='toolbar']")).not.toBeNull();

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(document.querySelector("[role='toolbar']")).toBeNull();
  });

  it("keeps the window open with the service's reason when it refuses, removing nothing", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(
          JSON.stringify({ message: "“Mine” was added by Ann Lee.", reasons: ["“Mine” is gone."] }),
          { status: 422, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    show([MINE, THEIRS]);

    act(() => document.querySelector<HTMLElement>("button[role='checkbox']")?.click());
    act(() => button("Remove")?.click());
    act(() => button("Remove the Attachment")?.click());

    await vi.waitFor(() =>
      expect(document.querySelector("[role='dialog']")?.textContent).toContain("“Mine” is gone."),
    );
    expect(document.querySelector("[role='toolbar']")).not.toBeNull();
  });
});

describe("the Select button", () => {
  it("is disabled when none of the Attachments was added by the signed-in user", () => {
    show([THEIRS]);
    expect(button("Select")?.disabled).toBe(true);
  });
});
