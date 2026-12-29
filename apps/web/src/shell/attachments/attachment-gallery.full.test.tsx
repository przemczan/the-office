import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Attachment } from "@the-office/contracts";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { roleQueries } from "../../api/people.ts";
import { userQueries } from "../../api/users.ts";
import { ToastProvider } from "../toasts.tsx";
import { AttachmentGallery } from "./attachment-gallery.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SCREEN: Attachment = {
  kind: "image",
  id: "11111111-1111-4111-8111-111111111111",
  owner: { kind: "task", taskId: "22222222-2222-4222-8222-222222222222" },
  name: "screen.png",
  addedBy: { kind: "person", roleKey: "developer" },
  addedAt: "2026-11-16T09:30:00.000Z",
  mediaType: "image/png",
  size: 16,
  text: false,
};

const RECORDING: Attachment = {
  ...SCREEN,
  kind: "file",
  id: "77777777-7777-4777-8777-777777777777",
  name: "kitchen-on.mp4",
  mediaType: "video/mp4",
};

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

const ME = "33333333-3333-4333-8333-333333333333";

const MINE: Attachment = {
  ...SCREEN,
  id: "44444444-4444-4444-8444-444444444444",
  name: "mine.png",
  addedBy: { kind: "user", user: { userId: ME, name: "Ann Lee" } },
};

const THEIRS: Attachment = {
  ...SCREEN,
  id: "55555555-5555-4555-8555-555555555555",
  name: "theirs.png",
  addedBy: { kind: "user", user: { userId: "66666666-6666-4666-8666-666666666666", name: "Bo" } },
};

/** A window's button by its words; the design system's Button carries a style element of its own. */
function windowButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>(".dialog-frame button")].find(
    (button) => button.textContent?.replace(/@keyframes.*$/, "") === label,
  );
}

function press(label: string): void {
  act(() => windowButton(label)?.click());
}

function show(
  attachments: readonly Attachment[],
  props: Partial<ComponentProps<typeof AttachmentGallery>> = {},
): HTMLElement {
  const queryClient = new QueryClient();
  queryClient.setQueryData(roleQueries.list().queryKey, []);
  queryClient.setQueryData(userQueries.account().queryKey, {
    id: ME,
    name: "Ann Lee",
    email: "ann@example.com",
    appearance: { palette: null, density: null },
    authenticator: { state: "off" },
  });
  const page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  act(() =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AttachmentGallery
            rounds={[{ kind: "round", number: 1, sentBackWith: null, attachments }]}
            {...props}
          />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  return page;
}

describe("AttachmentGallery", () => {
  it("keeps an image Attachment whose picture won't load as a thumbnail that opens it, never as removed", () => {
    const page = show([SCREEN]);
    const thumbnail = page.querySelector<HTMLButtonElement>('[aria-label="View screen.png"]');
    act(() => void thumbnail?.querySelector("img")?.dispatchEvent(new Event("error")));
    expect(page.textContent).not.toContain("Image removed");

    act(() => page.querySelector<HTMLButtonElement>('[aria-label="View screen.png"]')?.click());
    const viewer = document.querySelector(".attachment-viewer");
    act(() => void viewer?.querySelector("img")?.dispatchEvent(new Event("error")));
    expect(document.body.textContent).not.toContain("Image removed");
    expect(document.body.textContent).toContain("Open the original");
  });

  it("while selecting, lets the signed-in user's own be picked and locks another's, saying who added it", () => {
    const picks: [string, boolean][] = [];
    const page = show([MINE, THEIRS], {
      selection: { picked: new Set([MINE.id]), onPick: (id, shift) => picks.push([id, shift]) },
    });
    const mine = page.querySelector<HTMLButtonElement>('button[aria-label="mine.png"]');
    expect(mine?.getAttribute("aria-checked")).toBe("true");
    const theirs = page.querySelector('[aria-label="theirs.png, added by Bo"]');
    expect(theirs?.getAttribute("aria-disabled")).toBe("true");
    expect(page.querySelector('[aria-label="View mine.png"]')).toBeNull();

    act(() => void mine?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })));
    expect(picks).toEqual([[MINE.id, true]]);
  });

  it("offers Remove in the viewer of its own list: enabled for the user's image, disabled for another's", () => {
    const page = show([MINE, THEIRS], { removal: { owner: "Task" } });
    act(() => page.querySelector<HTMLButtonElement>('[aria-label="View mine.png"]')?.click());
    expect(windowButton("Remove")?.disabled).toBe(false);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Close (Esc)"]')?.click());

    act(() => page.querySelector<HTMLButtonElement>('[aria-label="View theirs.png"]')?.click());
    expect(windowButton("Remove")?.disabled).toBe(true);
  });

  it("offers no Remove in a viewer opened where there is no removal", () => {
    const page = show([MINE]);
    act(() => page.querySelector<HTMLButtonElement>('[aria-label="View mine.png"]')?.click());
    expect(windowButton("Remove")).toBeUndefined();
  });

  it("asks once in the viewer's bar, then removes the image through the service", async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(typeof init?.body === "string" ? init.body : "null") });
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    const page = show([MINE], { removal: { owner: "Task" } });
    act(() => page.querySelector<HTMLButtonElement>('[aria-label="View mine.png"]')?.click());
    press("Remove");
    expect(document.querySelector(".dialog-step")?.textContent).toContain(
      "Remove “mine.png” for good?",
    );
    expect(calls.filter(({ url }) => url.includes("/attachments/remove"))).toEqual([]);

    press("Remove the image");
    await act(async () => void (await Promise.resolve()));
    expect(calls.filter(({ url }) => url.includes("/attachments/remove"))).toEqual([
      { url: "/api/attachments/remove", body: { attachmentIds: [MINE.id] } },
    ]);
  });

  it("shows a recording beside the screenshots with its length once known, and plays it in the viewer", () => {
    const page = show([RECORDING, SCREEN]);
    const thumbnails = [...page.querySelectorAll<HTMLButtonElement>("button.attachment-thumbnail")];
    expect(thumbnails.map((thumbnail) => thumbnail.ariaLabel)).toEqual([
      "View kitchen-on.mp4, a recording",
      "View screen.png",
    ]);
    expect(page.querySelector(".attachment-chips")).toBeNull();

    const frame = thumbnails[0]?.querySelector("video");
    Object.defineProperty(frame, "duration", { value: 42.3 });
    act(() => void frame?.dispatchEvent(new Event("loadedmetadata")));
    expect(thumbnails[0]?.textContent).toBe("0:42");
    expect(thumbnails[0]?.getAttribute("aria-label")).toBe(
      "View kitchen-on.mp4, a recording of 0:42",
    );

    act(() => thumbnails[0]?.click());
    const player = document.querySelector<HTMLVideoElement>(".attachment-viewer video");
    expect(player?.controls).toBe(true);
    expect(player?.getAttribute("src")).toContain(`/api/attachments/${RECORDING.id}/content`);
    expect(document.querySelector(".attachment-viewer-caption")?.textContent).toContain("1 of 2");

    // In the player the arrows seek; elsewhere they step on to the screenshot.
    const right = { key: "ArrowRight", bubbles: true };
    act(() => void player?.dispatchEvent(new KeyboardEvent("keydown", right)));
    expect(document.querySelector(".attachment-viewer video")).not.toBeNull();
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", right)));
    expect(document.querySelector(".attachment-viewer video")).toBeNull();
    expect(document.querySelector(".attachment-viewer img")).not.toBeNull();
  });

  it("lets a recording be picked while selecting", () => {
    const picks: string[] = [];
    const mine = { ...RECORDING, addedBy: MINE.addedBy };
    const page = show([mine], {
      selection: { picked: new Set(), onPick: (id) => picks.push(id) },
    });
    act(() =>
      page
        .querySelector<HTMLButtonElement>('[role="checkbox"][aria-label^="kitchen-on.mp4"]')
        ?.click(),
    );
    expect(picks).toEqual([RECORDING.id]);
  });
});
