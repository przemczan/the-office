import type { QueryClient } from "@tanstack/react-query";
import {
  publishBranchInputSchema,
  type GitHubState,
  type PublishBranchAction,
  type PublishBranchAnswer,
  type PublishBranchChoices,
} from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { projectQueries } from "../../api/projects.ts";
import {
  buttonNamed,
  closePage,
  heldAnswer,
  openPage,
  stubService,
  until,
  type Answer,
  type Answers,
  type Sent,
} from "../page.fixtures.tsx";
import { aProject, CHOICES, PUBLISH_TASK } from "./publish-a-branch.fixtures.ts";
import { PublishABranchDialog } from "./publish-a-branch-dialog.tsx";

// jsdom has no layout, so the branch lists, placed under their boxes, never resize.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const PROJECTS = [aProject("admin-panel", "Admin panel"), aProject("billing", "Billing")];
const PUBLISH = "POST /api/projects/admin-panel/publish-a-branch";
const FEATURE = "feature/export";
const KNOWN_BRANCHES = "GET /api/projects/admin-panel/branches";
const FETCHED_BRANCHES = `${KNOWN_BRANCHES}?fetch=1`;

const BRANCHES = {
  baseBranch: { name: "main", kind: "local", commit: "aaaa" },
  branches: [
    { name: FEATURE, kind: "local", commit: "bbbb" },
    { name: "feature/busy", kind: "local", commit: "cccc" },
    { name: "origin/main", kind: "remote", commit: "aaaa" },
  ],
  fetchProblem: null,
};

/** Hosts the window the way a surface does, behind a button. */
function Host({ projectId, locked }: { projectId?: string; locked?: boolean }): ReactNode {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <PublishABranchDialog
          presetProjectId={projectId}
          lockedProject={locked}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

let sent: Sent[] = [];
let queryClient: QueryClient;

const requestsOf = (path: string): number => sent.filter(({ request }) => request === path).length;

/** The choices route's path as the window asks it, for the pair and the action. */
function choicesPath(action: PublishBranchAction, source?: string, target?: string): string {
  const query = new URLSearchParams({ action });
  if (source !== undefined) query.set("source", source);
  if (target !== undefined) query.set("target", target);
  return `GET /api/projects/admin-panel/publish-a-branch?${query}`;
}

/** Answers the choices route for every pair the window can ask about, as `choices` computes. */
function choicesAnswers(
  choices: (source: string | undefined, action: PublishBranchAction) => PublishBranchChoices,
): Answers {
  const answers: Answers = {};
  for (const action of ["merge", "open-pull-request"] as const) {
    for (const source of [undefined, FEATURE, "feature/busy", "main"]) {
      for (const target of [undefined, "main", FEATURE]) {
        answers[choicesPath(action, source, target)] = () => ({
          status: 200,
          body: choices(source, action),
        });
      }
    }
  }
  return answers;
}

const SIGNED_IN: GitHubState = {
  status: "signed-in",
  app: { slug: "the-office-ada", owner: "ada", installUrl: "https://github.com/apps/x" },
  login: "ada",
  permissions: null,
};

/** A choice for the source picked: its figures filled, as the service does for a chosen pair. */
function forPair(source: string | undefined): PublishBranchChoices {
  if (source === undefined) return CHOICES;
  const refusal = CHOICES.branches.find(({ name }) => name === source)?.refusal ?? null;
  return {
    ...CHOICES,
    sourceRefusal: refusal,
    suggestedCommitMessage: refusal === null ? "feat: export\n\nAdds the export." : null,
    commitCount: refusal === null ? 3 : null,
  };
}

async function openWindow(
  host: { projectId?: string; locked?: boolean } = { projectId: "admin-panel" },
  answers: Answers = {},
  choices: (source: string | undefined, action: PublishBranchAction) => PublishBranchChoices = (
    source,
  ) => forPair(source),
): Promise<HTMLElement> {
  sent = stubService({
    "GET /api/projects": () => ({ status: 200, body: PROJECTS }),
    [KNOWN_BRANCHES]: () => ({ status: 200, body: BRANCHES }),
    [FETCHED_BRANCHES]: () => ({ status: 200, body: BRANCHES }),
    "GET /api/initiatives": () => ({ status: 200, body: [] }),
    "GET /api/tasks": () => ({ status: 200, body: [] }),
    "GET /api/github": () => ({ status: 200, body: SIGNED_IN }),
    ...choicesAnswers(choices),
    ...answers,
  });
  ({ queryClient } = await openPage("/", { "/": () => <Host {...host} /> }));
  await until(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull());
  return dialog();
}

function dialog(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!found) throw new Error("No dialog is open.");
  return found;
}

function fieldNamed(text: string): HTMLInputElement | HTMLTextAreaElement {
  const label = [...dialog().querySelectorAll("label")].find(
    (candidate) => candidate.textContent.replace("*", "").trim() === text,
  );
  const control = label && document.getElementById(label.htmlFor);
  if (!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)) {
    throw new Error(`There is no field "${text}".`);
  }
  return control;
}

/** The design system's radio and checkbox are labelled spans, off by their faded label. */
function controlNamed(role: "radio" | "checkbox", text: string): HTMLElement {
  const control = [...dialog().querySelectorAll<HTMLElement>(`[role="${role}"]`)].find(
    (candidate) => candidate.closest("label")?.textContent.includes(text),
  );
  if (!control) throw new Error(`There is no ${role} "${text}".`);
  return control;
}

const radioNamed = (text: string): HTMLElement => controlNamed("radio", text);
const checkboxNamed = (text: string): HTMLElement => controlNamed("checkbox", text);
const isChecked = (control: HTMLElement): boolean =>
  control.getAttribute("aria-checked") === "true";
const isOff = (control: HTMLElement): boolean =>
  control.style.opacity === "0.5" || control.closest("label")?.style.opacity === "0.5";

/** The option by its words, leaving out its mark (a Project's), which is hidden from its name. */
function optionNamed(name: string): HTMLElement {
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(({ id }) => {
    const label = document.getElementById(`${id}-label`)?.cloneNode(true);
    if (!(label instanceof HTMLElement)) return false;
    label.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return label.textContent === name;
  });
  if (!option) throw new Error(`No option ${name}.`);
  return option;
}

function fill(control: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const prototype =
    control instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function pickSource(name: string): Promise<void> {
  await until(() => expect(fieldNamed("Source branch").disabled).toBe(false));
  act(() => fieldNamed("Source branch").click());
  await until(() => expect(optionNamed(name)).toBeDefined());
  act(() => optionNamed(name).click());
}

function publishButton(): HTMLButtonElement {
  const button = buttonNamed(dialog(), "Publish a branch");
  if (!button) throw new Error("No Publish a branch button.");
  return button;
}

async function publish(answer: PublishBranchAnswer): Promise<void> {
  await openWindow(
    { projectId: "admin-panel" },
    { [PUBLISH]: () => ({ status: 200, body: answer }) },
  );
  await pickSource(FEATURE);
  await until(() => expect(publishButton().disabled).toBe(false));
  act(() => radioNamed("Merge").click());
  // The pair is read again for Merge, and can't be pressed on Open pull request's figures.
  expect(publishButton().disabled).toBe(true);
  await until(() => expect(publishButton().disabled).toBe(false));
  act(() => checkboxNamed("Tests").click());
  act(() => publishButton().click());
}

afterEach(() => closePage());

describe("the Publish a branch window", () => {
  it("keeps every field disabled until a Project is chosen, and resets them when it changes", async () => {
    await openWindow({});

    expect(fieldNamed("Source branch").disabled).toBe(true);
    expect(fieldNamed("Target branch").disabled).toBe(true);
    expect(isOff(radioNamed("Merge"))).toBe(true);
    expect(isOff(radioNamed("Keep the commits"))).toBe(true);
    expect(fieldNamed("Commit message").disabled).toBe(true);
    expect(publishButton().disabled).toBe(true);

    act(() => fieldNamed("Project").click());
    await until(() => expect(optionNamed("Admin panel")).toBeDefined());
    expect(optionNamed("Admin panel").querySelector(".project-mark")).not.toBeNull();
    act(() => optionNamed("Admin panel").click());
    await until(() => expect(fieldNamed("Source branch").disabled).toBe(false));
    expect(dialog().querySelector(".searchable-select-box-mark .project-mark")).not.toBeNull();
    expect(fieldNamed("Source branch").value).toBe("");
    expect(fieldNamed("Target branch").value).toBe("main");
    expect(dialog().textContent).not.toContain("Write a commit message.");

    await pickSource(FEATURE);
    await until(() => expect(fieldNamed("Source branch").value).toBe(FEATURE));
    act(() => fieldNamed("Project").click());
    await until(() => expect(optionNamed("Billing")).toBeDefined());
    act(() => optionNamed("Billing").click());
    await until(() => expect(fieldNamed("Source branch").value).toBe(""));
  });

  it("opens with the preset Project, or with it fixed", async () => {
    await openWindow({ projectId: "admin-panel" });
    await until(() => expect(fieldNamed("Project").value).toBe("Admin panel"));
    expect(fieldNamed("Project").disabled).toBe(false);
    closePage();

    await openWindow({ projectId: "admin-panel", locked: true });
    await until(() => expect(fieldNamed("Project").value).toBe("Admin panel"));
    expect(fieldNamed("Project").disabled).toBe(true);
  });

  it("fetches the remote once per opening, not on a choice or a Project event", async () => {
    await openWindow();
    await until(() => expect(requestsOf(FETCHED_BRANCHES)).toBe(1));

    await pickSource(FEATURE);
    act(() => radioNamed("Merge").click());
    await until(() => expect(requestsOf(choicesPath("merge", FEATURE, "main"))).toBeGreaterThan(0));
    const readings = requestsOf(choicesPath("merge", FEATURE, "main"));
    await act(() => queryClient.invalidateQueries(projectQueries.list()));
    await until(() =>
      expect(requestsOf(choicesPath("merge", FEATURE, "main"))).toBeGreaterThan(readings),
    );
    expect(requestsOf(FETCHED_BRANCHES)).toBe(1);

    act(() => buttonNamed(dialog(), "Cancel")?.click());
    act(() => buttonNamed(dialog(), "Close")?.click());
    await until(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    act(() => buttonNamed(document.body, "Open")?.click());
    await until(() => expect(requestsOf(FETCHED_BRANCHES)).toBe(2));
  });

  it("offers the known branches while the fetch goes on, and reads its choices again when it ends", async () => {
    const fetching = heldAnswer();
    await openWindow({ projectId: "admin-panel" }, { [FETCHED_BRANCHES]: () => fetching.promise });
    await pickSource(FEATURE);
    await until(() => expect(publishButton().disabled).toBe(false));
    expect(dialog().textContent).toContain("Fetching branches…");
    const pair = choicesPath("open-pull-request", FEATURE, "main");
    expect(requestsOf(pair)).toBe(1);

    act(() => fetching.resolve({ status: 200, body: BRANCHES }));

    await until(() => expect(requestsOf(pair)).toBe(2));
    expect(dialog().textContent).not.toContain("Fetching branches…");
    expect(fieldNamed("Source branch").value).toBe(FEATURE);
  });

  it("drops a reading begun before the fetch ended", async () => {
    const first = choicesPath("merge");
    let readings = 0;
    const fetching = heldAnswer();
    await openWindow(
      { projectId: "admin-panel" },
      {
        [FETCHED_BRANCHES]: () => fetching.promise,
        // The first reading, of the branches from before, never answers.
        [first]: () => {
          readings += 1;
          return readings === 1
            ? new Promise<Answer>(() => {})
            : { status: 200, body: forPair(undefined) };
        },
      },
    );
    await until(() => expect(requestsOf(FETCHED_BRANCHES)).toBe(1));

    act(() => fetching.resolve({ status: 200, body: BRANCHES }));

    await until(() => expect(requestsOf(first)).toBe(2));
  });

  it("starts the target on the base branch, and Swap exchanges the two", async () => {
    await openWindow();
    await until(() => expect(fieldNamed("Target branch").value).toBe("main"));
    expect(fieldNamed("Source branch").value).toBe("");
    expect(buttonNamed(dialog(), "Swap the source and the target")?.disabled).toBe(true);

    await pickSource(FEATURE);
    await until(() => expect(fieldNamed("Source branch").value).toBe(FEATURE));
    act(() => buttonNamed(dialog(), "Swap the source and the target")?.click());

    expect(fieldNamed("Source branch").value).toBe("main");
    expect(fieldNamed("Target branch").value).toBe(FEATURE);
  });

  it("lists a refused source disabled with its reason, and says why a chosen one is refused", async () => {
    await openWindow();
    await until(() => expect(fieldNamed("Source branch").disabled).toBe(false));
    act(() => fieldNamed("Source branch").click());
    await until(() => expect(optionNamed("feature/busy")).toBeDefined());

    expect(optionNamed("feature/busy").getAttribute("aria-disabled")).toBe("true");
    expect(optionNamed("feature/busy").title).toBe("Add search is working on this branch.");
    expect(optionNamed(FEATURE).getAttribute("aria-disabled")).toBeNull();
  });

  it("keeps the button off with the reason of a chosen pair the service would refuse", async () => {
    await openWindow({ projectId: "admin-panel" }, {}, (source) => ({
      ...forPair(source),
      targetRefusal: source === undefined ? null : "main is checked out in the Project's folder.",
    }));
    await pickSource(FEATURE);

    await until(() =>
      expect(dialog().textContent).toContain("main is checked out in the Project's folder."),
    );
    expect(publishButton().disabled).toBe(true);
    expect(publishButton().title).toBe("main is checked out in the Project's folder.");
  });

  it("chooses Open pull request at first, and Merge without a sign-in, with its reason", async () => {
    await openWindow();
    await until(() => expect(isChecked(radioNamed("Open pull request"))).toBe(true));
    expect(isOff(radioNamed("Open pull request"))).toBe(false);
    closePage();

    await openWindow({ projectId: "admin-panel" }, {}, (source) => ({
      ...forPair(source),
      canOpenPullRequest: { reason: "Sign in with GitHub first." },
    }));
    await until(() => expect(isChecked(radioNamed("Merge"))).toBe(true));
    expect(isOff(radioNamed("Open pull request"))).toBe(true);
    expect(dialog().textContent).toContain("Sign in with GitHub first.");
  });

  it("fills the commit message from the suggestion until the user types, and refuses a blank one", async () => {
    await openWindow();
    await pickSource(FEATURE);
    await until(() =>
      expect(fieldNamed("Commit message").value).toBe("feat: export\n\nAdds the export."),
    );
    expect(isChecked(radioNamed("Squash into one commit"))).toBe(true);
    expect(publishButton().disabled).toBe(false);

    fill(fieldNamed("Commit message"), "");

    expect(dialog().textContent).toContain("Write a commit message.");
    expect(publishButton().disabled).toBe(true);
    expect(publishButton().title).toBe("Write a commit message.");
    fill(fieldNamed("Commit message"), "Export it");
    expect(publishButton().disabled).toBe(false);
  });

  it("hides the message and says how many commits Keep the commits carries", async () => {
    await openWindow();
    await pickSource(FEATURE);
    await until(() => expect(fieldNamed("Commit message")).toBeDefined());

    act(() => radioNamed("Keep the commits").click());

    expect(() => fieldNamed("Commit message")).toThrow('There is no field "Commit message".');
    expect(dialog().textContent).toContain("3 commits");
    expect(dialog().textContent).toContain("Used when the pull request is merged.");
    expect(dialog().textContent).not.toContain("a merge commit joins them");
  });

  it("says a merge commit joins them when the target has moved on", async () => {
    await openWindow({ projectId: "admin-panel" }, {}, (source) => ({
      ...forPair(source),
      targetMovedSinceFork: source === undefined ? null : true,
    }));
    await pickSource(FEATURE);
    await until(() => expect(fieldNamed("Commit message").value).not.toBe(""));

    act(() => radioNamed("Keep the commits").click());

    expect(dialog().textContent).toContain(
      "The target has moved on, so a merge commit joins them.",
    );
  });

  it("lists the Pipeline's Stages ticked as the Project keeps them, Publish always on", async () => {
    await openWindow();
    await until(() => expect(checkboxNamed("Tests")).toBeDefined());

    expect(dialog().textContent).toContain("Publish a branch");
    expect(isChecked(checkboxNamed("Tests"))).toBe(true);
    expect(isChecked(checkboxNamed("Review the diff"))).toBe(true);
    expect(isChecked(checkboxNamed("Publish"))).toBe(true);
    expect(isOff(checkboxNamed("Publish"))).toBe(true);
    expect(dialog().textContent).toContain("Publish always runs.");
    act(() => checkboxNamed("Tests").click());
    expect(isChecked(checkboxNamed("Tests"))).toBe(false);
  });

  it("shows a Pipeline that can't be followed, with a link to the setting, and keeps the button off", async () => {
    await openWindow({ projectId: "admin-panel" }, {}, (source) => ({
      ...forPair(source),
      pipeline: { problem: "It has no Publish Stage." },
    }));
    await pickSource(FEATURE);

    await until(() =>
      expect(dialog().textContent).toContain(
        "Admin panel's Pipeline for publishing a branch can't be followed",
      ),
    );
    expect(dialog().textContent).toContain("It has no Publish Stage.");
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe(
      "/projects/admin-panel/pipelines",
    );
    expect(publishButton().disabled).toBe(true);
  });

  describe("pressing the button", () => {
    const ANSWER: PublishBranchAnswer = { task: PUBLISH_TASK, queued: null, startRefusal: null };

    it("sends the Project, branches, action, commits, message and ticked Stages", async () => {
      await publish(ANSWER);

      await until(() => expect(sent.some(({ request }) => request === PUBLISH)).toBe(true));
      const body = sent.find(({ request }) => request === PUBLISH)?.body;
      expect(body).toEqual({
        sourceBranch: FEATURE,
        targetBranch: "main",
        action: "merge",
        commits: "squash",
        commitMessage: "feat: export\n\nAdds the export.",
        stagesToRun: ["review", "publish"],
      });
      // The service reads it with the Project's id from the path, which is no UUID.
      const input = Object.assign({ projectId: "admin-panel" }, body);
      expect(publishBranchInputSchema.safeParse(input).success).toBe(true);
    });

    it("closes and links to the Task when it started, and reads the board and the queue again", async () => {
      await publish(ANSWER);

      await until(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
      expect(document.body.textContent).toContain("Publishing feature/export into main.");
      expect(
        [...document.querySelectorAll("a")].some(
          (link) => link.getAttribute("href") === `/tasks/${PUBLISH_TASK.id}`,
        ),
      ).toBe(true);
      await until(() =>
        expect(sent.filter(({ request }) => request === "GET /api/tasks").length).toBeGreaterThan(
          1,
        ),
      );
    });

    it("says where a queued Task stands", async () => {
      await publish({
        task: PUBLISH_TASK,
        queued: {
          taskId: PUBLISH_TASK.id,
          place: 2,
          queuedAt: "2026-11-10T10:00:00.000Z",
          reasons: ["The Project's limit is reached."],
          shortReasons: [],
          usageShortReasons: [],
          heldByOtherWork: false,
          behind: [],
        } as unknown as PublishBranchAnswer["queued"],
        startRefusal: null,
      });

      await until(() => expect(document.body.textContent).toContain("Queued, place 2:"));
      expect(document.body.textContent).toContain("The Project's limit is reached.");
    });

    it("says why a Task made but not started stays Ready", async () => {
      await publish({
        task: PUBLISH_TASK,
        queued: null,
        startRefusal: ["Nobody is hired."],
      });

      await until(() =>
        expect(document.body.textContent).toContain(
          "The Task was made but didn't start: Nobody is hired. It stays Ready.",
        ),
      );
    });

    it("shows every reason of a refusal and keeps the window open with the choices", async () => {
      await openWindow(
        { projectId: "admin-panel" },
        {
          [PUBLISH]: () => ({
            status: 422,
            body: {
              message: "feature/export is gone.",
              reasons: ["feature/export is gone.", "It was deleted on the remote."],
            },
          }),
        },
      );
      await pickSource(FEATURE);
      await until(() => expect(publishButton().disabled).toBe(false));
      act(() => publishButton().click());

      await until(() => expect(dialog().textContent).toContain("The branch wasn't published"));
      expect(dialog().textContent).toContain("feature/export is gone.");
      expect(dialog().textContent).toContain("It was deleted on the remote.");
      expect(fieldNamed("Source branch").value).toBe(FEATURE);
    });
  });
});

describe("whyPublishDisabled", () => {
  it("answers the first reason in the order of the fields", async () => {
    const { whyPublishDisabled } = await import("./publish-a-branch-words.ts");
    const ready = { projectId: "p", source: "b", commits: "squash", commitMessage: "m" } as const;

    expect(whyPublishDisabled({ ...ready, projectId: "" }, CHOICES)).toBe(
      "Choose a Project first.",
    );
    expect(whyPublishDisabled(ready, undefined)).toBe("Reading the branches…");
    expect(whyPublishDisabled({ ...ready, source: "" }, CHOICES)).toBe(
      "Choose the branch to publish.",
    );
    expect(
      whyPublishDisabled(ready, {
        ...CHOICES,
        sourceRefusal: "Nothing to publish.",
        targetRefusal: "t",
      }),
    ).toBe("Nothing to publish.");
    expect(whyPublishDisabled(ready, { ...CHOICES, targetRefusal: "t" })).toBe("t");
    expect(whyPublishDisabled(ready, { ...CHOICES, pipeline: { problem: "p" } })).toBe("p");
    expect(whyPublishDisabled({ ...ready, commitMessage: "  " }, CHOICES)).toBe(
      "Write a commit message.",
    );
    expect(
      whyPublishDisabled({ ...ready, commits: "keep", commitMessage: "" }, CHOICES),
    ).toBeUndefined();
    expect(whyPublishDisabled(ready, CHOICES)).toBeUndefined();
  });
});
