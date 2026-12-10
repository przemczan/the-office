import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buttonNamed, shownText } from "../page.fixtures.tsx";
import {
  useFilesSpaceProgress,
  type ClashAnswer,
  type FilesSpaceProgress,
} from "./files-space-progress-context.ts";
import { FilesSpaceProgressPanel } from "./files-space-progress-panel.tsx";
import { ClashWindow, FilesSpaceProgressProvider } from "./files-space-progress-provider.tsx";
import { UploadQueue, type UploadApi } from "./upload-queue.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

function shown(element: ReactNode): HTMLElement {
  const page = document.createElement("div");
  document.body.append(page);
  act(() => {
    root = createRoot(page);
    root.render(element);
  });
  return page;
}

function clicked(element: Element | null | undefined): void {
  if (!(element instanceof HTMLElement)) throw new Error("There is no such control.");
  act(() => element.click());
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("A name already there", () => {
  it("answers Keep both at first, and the choice with Do this for the rest", () => {
    const answers: ClashAnswer[] = [];
    shown(
      <ClashWindow
        clash={{ name: "logo.svg", folderName: "screens", write: "upload", moreCount: 2 }}
        onAnswer={(answer) => answers.push(answer)}
      />,
    );

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("logo.svg is already in screens");
    expect(dialog?.textContent).toContain("The new one is named logo (2).svg.");
    expect(dialog?.textContent).toContain("This one isn't uploaded.");
    expect(document.querySelector<HTMLInputElement>('input[value="keep-both"]')?.checked).toBe(
      true,
    );

    clicked(document.querySelector('input[value="replace"]'));
    clicked(document.querySelector('[role="checkbox"]'));
    expect(shownText(document.body)).toContain("Do this for the rest (2 more)");
    clicked(buttonNamed(document.body, "Continue"));

    expect(answers).toEqual([{ choice: "replace", forTheRest: true }]);
  });

  it("names a folder kept beside with the number at its end", () => {
    shown(
      <ClashWindow
        clash={{
          name: "v1.2",
          entryKind: "folder",
          folderName: "Releases",
          write: "copy",
          moreCount: 0,
        }}
        onAnswer={() => undefined}
      />,
    );

    expect(document.body.textContent).toContain("The new one is named v1.2 (2).");
  });

  it("closes the window as its write is cancelled, and as the provider goes", async () => {
    const given: { progress?: FilesSpaceProgress } = {};
    function Asker(): ReactNode {
      const progress = useFilesSpaceProgress();
      useEffect(() => {
        given.progress = progress;
      });
      return null;
    }
    shown(
      <QueryClientProvider client={new QueryClient()}>
        <FilesSpaceProgressProvider>
          <Asker />
        </FilesSpaceProgressProvider>
      </QueryClientProvider>,
    );
    const { progress } = given;
    const clash = { name: "a.md", folderName: "Docs", write: "upload", moreCount: 0 } as const;

    const cancelling = new AbortController();
    let cancelled: Promise<ClashAnswer> | undefined;
    act(() => {
      cancelled = progress?.askClash(clash, cancelling.signal);
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    act(() => cancelling.abort());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await expect(cancelled).resolves.toBeNull();

    let left: Promise<ClashAnswer> | undefined;
    act(() => {
      left = progress?.askClash(clash);
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    act(() => root?.unmount());
    root = undefined;
    await expect(left).resolves.toBeNull();
  });

  it("has no box for the rest when none wait, and answers null on Close", () => {
    const onAnswer = vi.fn<(answer: ClashAnswer) => void>();
    shown(
      <ClashWindow
        clash={{ name: "a.md", folderName: "Docs", write: "move", moreCount: 0 }}
        onAnswer={onAnswer}
      />,
    );

    expect(document.querySelector('[role="checkbox"]')).toBeNull();
    expect(document.body.textContent).toContain("This one isn't moved.");
    clicked(buttonNamed(document.body, "Close"));

    expect(onAnswer).toHaveBeenCalledWith(null);
  });
});

function neverAnswers(): Promise<never> {
  return new Promise(() => undefined);
}

describe("The progress panel", () => {
  const api: UploadApi = {
    beginUpload: neverAnswers,
    sendUploadPart: neverAnswers,
    readUpload: neverAnswers,
    completeUpload: neverAnswers,
    abortUpload: async () => undefined,
    makeFolder: neverAnswers,
    findFolder: neverAnswers,
    findFile: neverAnswers,
  };

  function queueOf(): UploadQueue {
    let ids = 0;
    return new UploadQueue({
      api,
      uploadSizeLimit: () => 10,
      askClash: neverAnswers,
      unfinishedUploads: { get: () => undefined, set: () => undefined, delete: () => undefined },
      waitToRetry: async () => undefined,
      newId: () => `row-${++ids}`,
    });
  }

  const TARGET = {
    filesSpaceId: "space",
    filesSpaceName: "Design docs",
    folderId: null,
    folderName: "Design docs",
  };

  it("shows nothing while empty, and each row with its state and Cancel", () => {
    const queue = queueOf();
    const page = shown(<FilesSpaceProgressPanel queue={queue} />);
    expect(page.textContent).toBe("");

    act(() =>
      queue.upload(
        [
          { file: new File(["1234"], "a.txt"), relativePath: "a.txt" },
          { file: new File(["12345678901"], "big.bin"), relativePath: "big.bin" },
        ],
        TARGET,
      ),
    );

    const panel = page.querySelector('section[aria-label="Files space progress"]');
    expect(panel?.querySelector("strong")?.textContent).toBe("Uploading 1 of 2 files");
    const rows = [...page.querySelectorAll("li")].map(shownText);
    expect(rows[0]).toContain("a.txt");
    expect(rows[0]).toContain("to Design docs");
    expect(rows[1]).toContain("Not uploaded: over 10 bytes, the upload size limit.");
    // Refused by the size limit: no Try again, and Close waits until nothing runs.
    expect(buttonNamed(page, "Try again big.bin")).toBeUndefined();
    expect(buttonNamed(page, "Close")).toBeUndefined();

    clicked(buttonNamed(page, "Cancel a.txt"));

    expect(page.querySelectorAll("li")).toHaveLength(1);
    clicked(buttonNamed(page, "Close"));
    expect(page.textContent).toBe("");
  });

  it("on a phone, counts a copy of folders in its strip as the head does", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const queue = queueOf();
    const page = shown(<FilesSpaceProgressPanel queue={queue} />);
    act(() => {
      queue.trackTransfer({
        kind: "copy",
        filesSpaceId: "space",
        name: "Photos",
        entryKind: "folder",
        toFolderName: "Archive",
      });
    });

    expect(page.querySelector(".files-space-progress-strip-words")?.textContent).toBe(
      "Copying 1 folder · 0%",
    );
  });

  it("folds to its head with one meter", () => {
    const queue = queueOf();
    const page = shown(<FilesSpaceProgressPanel queue={queue} />);
    act(() => {
      queue.trackTransfer({
        kind: "copy",
        filesSpaceId: "space",
        name: "Photos",
        entryKind: "folder",
        toFolderName: "Archive",
      });
    });
    expect(page.querySelector("strong")?.textContent).toBe("Copying 1 folder");

    clicked(buttonNamed(page, "Fold"));

    expect(page.querySelectorAll("li")).toHaveLength(0);
    expect(page.querySelectorAll('[role="progressbar"]')).toHaveLength(1);
    expect(buttonNamed(page, "Unfold")?.getAttribute("aria-expanded")).toBe("false");
  });
});
