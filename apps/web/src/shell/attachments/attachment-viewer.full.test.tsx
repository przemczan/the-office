import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Attachment, FilesSpace, FilesSpaceEntry, UserRef } from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { roleQueries } from "../../api/people.ts";
import { buttonNamed, closePage, openPage, stubService, until } from "../page.fixtures.tsx";
import { BY_ANN, BY_YOU, SIGNED_IN, signIn } from "../user.fixtures.ts";
import { AttachmentViewer } from "./attachment-viewer.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

function anImage(user: UserRef): Attachment {
  return {
    kind: "image",
    id: crypto.randomUUID(),
    owner: { kind: "task", taskId: crypto.randomUUID() },
    name: "screen.png",
    addedBy: { kind: "user", user },
    addedAt: "2026-11-10T10:00:00.000Z",
    mediaType: "image/png",
    size: 64,
  } as Attachment;
}

function caption(user: UserRef): string {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  queryClient.setQueryData(roleQueries.list().queryKey, []);
  signIn(queryClient);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <AttachmentViewer
          images={[{ image: anImage(user), roundName: undefined }]}
          index={0}
          onStep={() => undefined}
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    ),
  );
  return document.querySelector(".attachment-viewer-caption")?.textContent ?? "";
}

describe("AttachmentViewer", () => {
  it("names the user who added the image: You, or another user by name", () => {
    expect(caption(BY_YOU)).toContain("Added by You,");
    act(() => root?.unmount());
    document.body.replaceChildren();
    expect(caption(BY_ANN)).toContain("Added by Ann Lee,");
  });
});

function shownTitle(): string {
  return document.querySelector("[role='dialog'] h2")?.textContent ?? "";
}

function viewer(removal: boolean, image: Attachment): ReturnType<typeof openPage> {
  return openPage("/", {
    "/": () => (
      <AttachmentViewer
        images={[{ image, roundName: undefined }]}
        index={0}
        onStep={() => undefined}
        {...(removal && { removal: { owner: "Task" } })}
        onClose={() => undefined}
      />
    ),
  });
}

describe("Save to a Files space in the viewer", () => {
  const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
  const ROOT: FilesSpaceEntry = {
    id: "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b00",
    filesSpaceId: DESIGN,
    name: "",
    path: "",
    kind: "folder",
    size: 0,
    modifiedAt: null,
    changeTag: null,
    mediaType: null,
    text: null,
    nameProblems: [],
    itemCount: 0,
  };
  const DESIGN_DOCS: FilesSpace = {
    id: DESIGN,
    name: "Design docs",
    storage: { kind: "local-disk", folder: null },
    credentials: {},
    unreachable: null,
    lastAnsweredAt: null,
    copy: null,
    lastCopy: null,
    projectSpaces: [],
    addedAt: "2026-12-01T09:00:00.000Z",
  };

  afterEach(closePage);

  it("opens the Files space picker as a step of the viewer and saves the image into the folder chosen", async () => {
    const image = anImage(BY_YOU);
    const savePath = `POST /api/attachments/${image.id}/files-space-saves`;
    const sent = stubService({
      "GET /api/account": () => ({ status: 200, body: SIGNED_IN }),
      "GET /api/roles": () => ({ status: 200, body: [] }),
      "GET /api/projects": () => ({ status: 200, body: [] }),
      "GET /api/files-spaces": () => ({ status: 200, body: [DESIGN_DOCS] }),
      [`GET /api/files-spaces/${DESIGN}/folders/root`]: () => ({
        status: 200,
        body: { folder: ROOT, ancestors: [], entries: [], next: null },
      }),
      [savePath]: () => ({
        status: 201,
        body: { entry: { ...ROOT, id: crypto.randomUUID(), name: "screen.png", kind: "file" } },
      }),
    });
    await viewer(true, image);

    act(() => buttonNamed(document, "Save to a Files space")?.click());
    expect(shownTitle()).toBe("Save to a Files space");
    expect(buttonNamed(document, "Next")).toBeUndefined();
    await until(() => expect(buttonNamed(document, "Save here")?.disabled).toBe(false));
    act(() => buttonNamed(document, "Save here")?.click());

    await until(() => expect(shownTitle()).toBe("screen.png"));
    expect(sent.filter(({ request }) => request === savePath).map(({ body }) => body)).toEqual([
      { id: DESIGN, folderId: null, onClash: "ask" },
    ]);
  });

  it("goes back to the image on Cancel", async () => {
    stubService({ "GET /api/files-spaces": () => ({ status: 200, body: [] }) });
    await viewer(true, anImage(BY_YOU));

    act(() => buttonNamed(document, "Save to a Files space")?.click());
    act(() => buttonNamed(document, "Cancel")?.click());

    expect(shownTitle()).toBe("screen.png");
    expect(buttonNamed(document, "Next")).toBeDefined();
  });

  it("isn't offered where the viewer isn't opened from its record's list", async () => {
    stubService({});
    await viewer(false, anImage(BY_YOU));

    expect(buttonNamed(document, "Save to a Files space")).toBeUndefined();
  });
});

function press(key: string, target: EventTarget = window): void {
  act(() => target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
}

function twoImages(onStep: (index: number) => void): ReturnType<typeof openPage> {
  const images = [anImage(BY_YOU), anImage(BY_YOU)].map((image) => ({
    image,
    roundName: undefined,
  }));
  return openPage("/", {
    "/": () => (
      <AttachmentViewer
        images={images}
        index={0}
        onStep={onStep}
        removal={{ owner: "Task" }}
        onClose={() => undefined}
      />
    ),
  });
}

describe("Stepping with the arrow keys", () => {
  afterEach(closePage);

  it("steps on → and stays on the first image on ←", async () => {
    stubService({});
    const onStep = vi.fn<(index: number) => void>();
    await twoImages(onStep);

    press("ArrowLeft");
    press("ArrowRight");

    expect(onStep.mock.calls).toEqual([[1]]);
  });

  it("leaves the arrows to a step open in the window", async () => {
    stubService({ "GET /api/files-spaces": () => ({ status: 200, body: [] }) });
    const onStep = vi.fn<(index: number) => void>();
    await twoImages(onStep);

    act(() => buttonNamed(document, "Save to a Files space")?.click());
    press("ArrowRight");

    expect(onStep).not.toHaveBeenCalled();
    expect(shownTitle()).toBe("Save to a Files space");
  });

  it("keeps its window open while stepping, rather than closing and opening it again", async () => {
    stubService({});
    const images = [anImage(BY_YOU), anImage(BY_YOU)].map((image) => ({
      image,
      roundName: undefined,
    }));
    function Stepping(): ReactNode {
      const [index, setIndex] = useState(0);
      return (
        <AttachmentViewer
          images={images}
          index={index}
          onStep={setIndex}
          removal={{ owner: "Task" }}
          onClose={() => undefined}
        />
      );
    }
    await openPage("/", { "/": () => <Stepping /> });
    const opened = document.querySelector("[role='dialog']");

    press("ArrowRight");

    expect(document.querySelector(".attachment-viewer-caption")?.textContent).toContain("2 of 2");
    expect(document.querySelector("[role='dialog']")).toBe(opened);
  });

  it("leaves the arrows to a text field", async () => {
    stubService({});
    const onStep = vi.fn<(index: number) => void>();
    await twoImages(onStep);
    const field = document.createElement("input");
    document.body.append(field);

    press("ArrowRight", field);

    expect(onStep).not.toHaveBeenCalled();
  });
});
