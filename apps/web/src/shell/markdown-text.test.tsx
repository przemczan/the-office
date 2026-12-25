import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FilesSpaceLinkState, Server } from "@the-office/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { filesSpaceQueries } from "../api/files.ts";
import { serverQueries } from "../api/servers.ts";
import { documentOf, rendered } from "./markdown-text.fixtures.tsx";
import { MarkdownDocument, MarkdownText } from "./markdown-text.tsx";
import { ToastProvider } from "./toasts.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK_ID = "8c7ba0c3-5174-4244-86c6-5ffcfadbebef";
const FILES_SPACE_ID = "2b9c0f43-8f0a-4d5e-9b7a-3c1e5f6a7b8c";
const ENTRY_ID = "1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b";
const FOLDER_LINK = `[@Specs](/files-spaces/${FILES_SPACE_ID}/folders/${ENTRY_ID})`;
const FILE_LINK = `[@plan.md](/files-spaces/${FILES_SPACE_ID}/files/${ENTRY_ID})`;

/** The text mounted as the app shows it, in a router and with toasts; `link` is its file link's state, read. */
async function mounted(
  text: string,
  as: "message" | "document" = "message",
  link?: FilesSpaceLinkState,
  read: (queryClient: QueryClient) => void = () => undefined,
): Promise<{ readonly page: HTMLElement; readonly pathname: () => string }> {
  const queryClient = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  if (link)
    queryClient.setQueryData(filesSpaceQueries.linkState(FILES_SPACE_ID, ENTRY_ID).queryKey, link);
  read(queryClient);
  const rootRoute = createRootRoute({
    component: () =>
      as === "message" ? <MarkdownText text={text} /> : <MarkdownDocument text={text} />,
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  return { page, pathname: () => router.state.location.pathname };
}

function copyButton(page: HTMLElement, label: string): HTMLButtonElement {
  const button = page.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (button === null) throw new Error(`No "${label}" button.`);
  return button;
}

/** A clipboard the page can write to, as on a secure origin; jsdom offers none. */
function withClipboard(): Mock<(text: string) => Promise<void>> {
  const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

function withCopyCommand(run: () => boolean): Mock<(command: string) => boolean> {
  const execCommand = vi.fn<(command: string) => boolean>(run);
  Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
  return execCommand;
}

/**
 * Selects all of the Markdown view and copies it as the browser would, answering what the page put
 * on the clipboard, and whether it kept the browser's own copy.
 */
function copiedSelection(page: HTMLElement): {
  readonly data: Record<string, string>;
  readonly browsersOwn: boolean;
} {
  const view = page.querySelector(".markdown-text");
  if (view === null) throw new Error("No Markdown view.");
  const range = document.createRange();
  range.selectNodeContents(view);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
  const data: Record<string, string> = {};
  const setData = vi.fn<(kind: string, value: string) => void>((kind, value) => {
    data[kind] = value;
  });
  const copy = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(copy, "clipboardData", { value: { setData } });
  view.firstElementChild?.dispatchEvent(copy);
  return { data, browsersOwn: !copy.defaultPrevented };
}

function selectedTextArea(): string {
  const textArea = document.querySelector("textarea");
  return textArea ? textArea.value.slice(textArea.selectionStart, textArea.selectionEnd) : "";
}

describe("MarkdownText", () => {
  afterEach(() => {
    document.body.replaceChildren();
    Reflect.deleteProperty(navigator, "clipboard");
    Reflect.deleteProperty(document, "execCommand");
  });

  it("shows raw HTML as text, never as elements", () => {
    const page = document.createElement("div");
    page.innerHTML = rendered('<script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">');
    expect(page.querySelector("script, img, [onerror]")).toBeNull();
    expect(page.textContent).toContain("<script>alert(1)</script>");
  });

  it("drops a javascript: link's target", () => {
    const html = rendered("[open](javascript:alert(1))");
    expect(html).not.toContain("javascript:");
  });

  it("shows an image of The Office's own, and another site's only as a link by its alt text", () => {
    const page = document.createElement("div");
    page.innerHTML = rendered(
      "![chart](/api/attachments/a1/content) ![shot](https://attacker.example/?q=secret) ![](//attacker.example/x.png)",
    );

    expect([...page.querySelectorAll("img")].map((image) => image.getAttribute("src"))).toEqual([
      "/api/attachments/a1/content",
    ]);
    const links = [...page.querySelectorAll("a")];
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["shot", "https://attacker.example/?q=secret"],
      ["//attacker.example/x.png", "//attacker.example/x.png"],
    ]);
    expect(links.every((link) => link.getAttribute("rel") === "noreferrer noopener")).toBe(true);
  });

  it("copies a code block's code exactly and says so", async () => {
    const writeText = withClipboard();
    const { page } = await mounted("Send this:\n\n```\ngit log --oneline\n  -n 5\n```");

    await act(async () => copyButton(page, "Copy the code").click());

    expect(writeText).toHaveBeenCalledWith("git log --oneline\n  -n 5");
    expect(document.body.textContent).toContain("Copied.");
  });

  it("copies a quote's words, its paragraphs a blank line apart", async () => {
    const writeText = withClipboard();
    const { page } = await mounted("> First line\n> next line\n>\n> **Second** paragraph.");

    await act(async () => copyButton(page, "Copy the quote").click());

    expect(writeText).toHaveBeenCalledWith("First line\nnext line\n\nSecond paragraph.");
  });

  it("copies with the browser's copy command where it offers no clipboard, as over plain http", async () => {
    let selectedText = "";
    withCopyCommand(() => {
      selectedText = selectedTextArea();
      return true;
    });
    const { page } = await mounted("```\nnpm test\n```");

    await act(async () => copyButton(page, "Copy the code").click());

    expect(selectedText).toBe("npm test");
    expect(document.body.textContent).toContain("Copied.");
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("copies with the copy command when the clipboard refuses the text", async () => {
    withClipboard().mockRejectedValue(new Error("Document is not focused."));
    const copyCommand = withCopyCommand(() => true);
    const { page } = await mounted("```\nnpm test\n```");

    await act(async () => copyButton(page, "Copy the code").click());

    expect(copyCommand).toHaveBeenCalledWith("copy");
    expect(document.body.textContent).toContain("Copied.");
  });

  it("says the text couldn't be copied where the browser can't copy at all", async () => {
    withCopyCommand(() => false);
    const { page } = await mounted("```\nnpm test\n```");

    await act(async () => copyButton(page, "Copy the code").click());

    expect(document.body.textContent).toContain(
      "The text couldn't be copied. Select it and copy it instead.",
    );
  });

  it("has no Copy inline, where blocks are unwrapped", () => {
    expect(rendered("> quoted `code`", true)).not.toContain("<button");
  });

  it("opens another page of the app in place, and a record's link as its chip", async () => {
    const { page, pathname } = await mounted(
      `[the-office](/projects/the-office), [the Task](/tasks/${TASK_ID}) and [docs](https://example.com)`,
    );
    const appLink = page.querySelector<HTMLAnchorElement>('a[href="/projects/the-office"]');

    expect(appLink?.getAttribute("target")).toBeNull();
    expect(page.querySelector(`a.record-mention[href="/tasks/${TASK_ID}"]`)).not.toBeNull();
    expect(page.querySelector('a[href="https://example.com"]')?.getAttribute("target")).toBe(
      "_blank",
    );

    await act(async () => appLink?.click());

    expect(pathname()).toBe("/projects/the-office");
  });
});

describe("a Server or an Installed app mentioned", () => {
  afterEach(() => document.body.replaceChildren());

  it.each([
    ["server", "home-server", `/servers/${ENTRY_ID}`],
    ["installed-app", "home", `/projects/shop/installed-apps/${ENTRY_ID}`],
  ])("shows a %s as a chip linking to its page", async (_kind, name, path) => {
    const { page } = await mounted(`[@${name}](${path}) is slow.`);

    const chip = chipOf(page);
    expect(chip.getAttribute("href")).toBe(path);
    expect(chip.textContent).toBe(name);
    expect(chip.querySelector("svg")).not.toBeNull();
  });

  it("shows a Server by its name now", async () => {
    const { page } = await mounted(
      `[@home-server](/servers/${ENTRY_ID})`,
      "message",
      undefined,
      (queryClient) =>
        queryClient.setQueryData(serverQueries.list().queryKey, [
          { id: ENTRY_ID, name: "attic" } as Server,
        ]),
    );

    expect(chipOf(page).textContent).toBe("attic");
  });
});

function chipOf(page: HTMLElement): HTMLElement {
  const chip = page.querySelector<HTMLElement>(".record-mention");
  if (chip === null) throw new Error("No chip.");
  return chip;
}

/** The folder Specs 2026 of 3 items, there. */
const SPECS_THERE: FilesSpaceLinkState = {
  state: "there",
  filesSpaceName: "Design docs",
  entry: {
    id: ENTRY_ID,
    filesSpaceId: FILES_SPACE_ID,
    name: "Specs 2026",
    path: "Projects/Specs 2026",
    kind: "folder",
    size: 0,
    modifiedAt: null,
    changeTag: null,
    mediaType: null,
    text: null,
    nameProblems: [],
    itemCount: 3,
  },
};

describe("a file or folder of a Files space mentioned", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("shows the words written until its state is read, linking its page", async () => {
    const { page } = await mounted(`See ${FILE_LINK}.`);

    const chip = chipOf(page);
    expect(chip.getAttribute("href")).toBe(`/files-spaces/${FILES_SPACE_ID}/files/${ENTRY_ID}`);
    expect(chip.textContent).toBe("plan.md");
  });

  it("shows a folder by its name now, its item count, and where it is in the tooltip", async () => {
    const { page } = await mounted(`See ${FOLDER_LINK}.`, "message", SPECS_THERE);

    const chip = chipOf(page);
    expect(chip.tagName).toBe("A");
    expect(chip.getAttribute("href")).toBe(`/files-spaces/${FILES_SPACE_ID}/folders/${ENTRY_ID}`);
    expect(chip.textContent).toBe("Specs 2026, 3 items");
    expect(chip.title).toBe("Design docs › Projects › Specs 2026");
  });

  it("shows its state instead of opening once it isn't there", async () => {
    const { page } = await mounted(`See ${FILE_LINK}.`, "message", {
      state: "deleted",
      name: "plan-old.md",
    });

    const chip = chipOf(page);
    expect(chip.tagName).toBe("SPAN");
    expect(chip.textContent).toBe("plan-old.md, Deleted");
    expect(chip.dataset.markdownHref).toBe(`/files-spaces/${FILES_SPACE_ID}/files/${ENTRY_ID}`);
  });

  it("keeps the words written where The Office knows no name, as in a removed Files space", async () => {
    const { page } = await mounted(`See ${FILE_LINK}.`, "message", {
      state: "files-space-removed",
    });

    expect(chipOf(page).textContent).toBe("plan.md, Files space removed");
  });

  it("offers Try again while its Files space is Unreachable, with the error in the tooltip", async () => {
    const { page } = await mounted(`See ${FILE_LINK}.`, "message", {
      state: "unreachable",
      filesSpaceName: "Design docs",
      unreachable: { error: "Connection refused", since: "2026-12-10T11:00:00.000Z" },
    });

    const chip = chipOf(page);
    expect(chip.textContent).toBe("plan.md, UnreachableTry again");
    expect(chip.title).toBe("Design docs: Connection refused");
    expect(chip.querySelector("button")?.textContent).toBe("Try again");
  });

  it("runs the connection check on Try again, waiting on it", async () => {
    const fetched = vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetched);
    const { page } = await mounted(`See ${FILE_LINK}.`, "message", {
      state: "unreachable",
      filesSpaceName: "Design docs",
      unreachable: { error: "Connection refused", since: "2026-12-10T11:00:00.000Z" },
    });
    const tryAgain = chipOf(page).querySelector("button");

    await act(async () => tryAgain?.click());
    // The mutation tells the page it is pending on its next tick, more of them on a busy machine.
    await act(() => vi.waitFor(() => expect(tryAgain?.disabled).toBe(true)));

    expect(fetched.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      [`/api/files-spaces/${FILES_SPACE_ID}/connection-check`, "POST"],
    ]);
  });
});

describe("copying a selection of a message", () => {
  afterEach(() => {
    document.getSelection()?.removeAllRanges();
    document.body.replaceChildren();
  });

  it("puts it on the clipboard as Markdown, its chip as its link and without the Copy button", async () => {
    const { page } = await mounted(
      `## Plan\n\n- **Fix** [the Task](/tasks/${TASK_ID})\n- Run it\n\n\`\`\`sh\nnpm test\n\`\`\``,
    );

    const { data, browsersOwn } = copiedSelection(page);

    expect(browsersOwn).toBe(false);
    expect(data["text/plain"]).toBe(
      `## Plan\n\n- **Fix** [the Task](/tasks/${TASK_ID})\n- Run it\n\n\`\`\`sh\nnpm test\n\`\`\``,
    );
    expect(data["text/html"]).toContain("<strong>Fix</strong>");
  });

  it("puts a file's chip on it as its link named alone, without its item count", async () => {
    const { page } = await mounted(`See ${FOLDER_LINK} now.`, "message", SPECS_THERE);

    const { data } = copiedSelection(page);

    expect(data["text/plain"]).toBe(
      `See [Specs 2026](/files-spaces/${FILES_SPACE_ID}/folders/${ENTRY_ID}) now.`,
    );
  });

  it("leaves words with no formatting to the browser's own copy", async () => {
    const { page } = await mounted("Just words.\n\nAnd more words.");

    const { data, browsersOwn } = copiedSelection(page);

    expect(browsersOwn).toBe(true);
    expect(data).toEqual({});
  });
});

describe("MarkdownDocument", () => {
  afterEach(() => {
    document.body.replaceChildren();
    Reflect.deleteProperty(navigator, "clipboard");
    Reflect.deleteProperty(document, "execCommand");
  });

  it("shows raw HTML as text, never as elements", () => {
    const page = documentOf('<script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">');
    expect(page.querySelector("script, img, [onerror]")).toBeNull();
    expect(page.textContent).toContain("<script>alert(1)</script>");
  });

  it("loads no image from another site", () => {
    const page = documentOf("![logo](logo.png)\n\n![tracker](http://attacker.example/pixel.gif)");

    expect([...page.querySelectorAll("img")].map((image) => image.getAttribute("src"))).toEqual([
      "logo.png",
    ]);
    expect(page.querySelector('a[href="http://attacker.example/pixel.gif"]')?.textContent).toBe(
      "tracker",
    );
  });

  it("drops a javascript: link's target and opens others in a new tab", () => {
    const page = documentOf("[open](javascript:alert(1)) [docs](https://example.com)");
    expect(page.innerHTML).not.toContain("javascript:");
    expect(page.querySelector('a[href="https://example.com"]')?.getAttribute("target")).toBe(
      "_blank",
    );
  });

  it("gives a code block and a quote Copy", async () => {
    const writeText = withClipboard();
    const { page } = await mounted("# Notes\n\n> Keep it.\n\n```ts\nconst a = 1;\n```", "document");

    await act(async () => copyButton(page, "Copy the quote").click());
    await act(async () => copyButton(page, "Copy the code").click());

    expect(writeText.mock.calls).toEqual([["Keep it."], ["const a = 1;"]]);
  });
});
