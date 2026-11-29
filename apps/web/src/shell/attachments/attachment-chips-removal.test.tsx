import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Attachment } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { roleQueries } from "../../api/people.ts";
import { userQueries } from "../../api/users.ts";
import { ToastProvider } from "../toasts.tsx";
import { AttachmentChips } from "./attachment-chips.tsx";
import type { AttachmentChoice } from "./attachment-selection.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ME = "33333333-3333-4333-8333-333333333333";

function aDocument(name: string, userId: string, userName: string): Attachment {
  return {
    kind: "document",
    id: crypto.randomUUID(),
    owner: { kind: "task", taskId: crypto.randomUUID() },
    name,
    addedBy: { kind: "user", user: { userId, name: userName } },
    addedAt: "2026-11-10T10:00:00.000Z",
    mediaType: "text/markdown",
    size: 8,
    text: true,
  };
}

const MINE = aDocument("mine.md", ME, "Ann Lee");
const THEIRS = aDocument("theirs.md", "66666666-6666-4666-8666-666666666666", "Bo");

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function show(props: Partial<Parameters<typeof AttachmentChips>[0]>): void {
  vi.stubGlobal("fetch", () => Promise.resolve(new Response("# Notes")));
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
          <AttachmentChips attachments={[MINE, THEIRS]} {...props} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
}

/** A window's button by its words; the design system's Button carries a style element of its own. */
function windowButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>(".dialog-frame button")].find(
    (button) => button.textContent?.replace(/@keyframes.*$/, "") === label,
  );
}

function open(name: string): void {
  const chip = [...document.querySelectorAll<HTMLElement>(".attachment-open")].find(
    (element) => element.textContent === name,
  );
  act(() => chip?.click());
}

describe("Attachment chips with removal", () => {
  it("offer Remove in the document window of their record's list, disabled for another user's", () => {
    show({ removal: { owner: "Task" } });

    open("mine.md");
    expect(windowButton("Remove")?.disabled).toBe(false);
    act(() => windowButton("Close")?.click());

    open("theirs.md");
    expect(windowButton("Remove")?.disabled).toBe(true);
  });

  it("offer no Remove where they aren't their record's list", () => {
    show({});

    open("mine.md");
    expect(windowButton("Remove")).toBeUndefined();
  });

  it("while selecting, pick one on a press and lock another's, naming who added it", () => {
    const picks: boolean[] = [];
    const choose = (attachment: Attachment): AttachmentChoice => ({
      picked: attachment.id === MINE.id,
      lockedBy: attachment.id === MINE.id ? undefined : "Bo",
      onPick: (shift) => picks.push(shift),
    });
    show({ choose });

    const [mine, theirs] = document.querySelectorAll<HTMLElement>(".attachment-chip");
    expect(mine?.getAttribute("aria-checked")).toBe("true");
    expect(theirs?.getAttribute("aria-disabled")).toBe("true");
    expect(theirs?.textContent).toContain("· Bo");

    act(() => void mine?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })));
    expect(picks).toEqual([true]);
    expect(document.querySelector("[role='dialog']")).toBeNull();
  });
});
