import type {
  AuthorityInEffect,
  Role,
  RoleCardOptions,
  SavedRoleCard,
} from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { AUTHORITY_AREAS, NEVER_EVERYWHERE } from "../../shell/authority.fixtures.ts";
import { AuthorityFields, AuthorityView } from "./role-card-authority.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS = {
  knownRoles: [
    { key: "devops", title: "Devops" },
    { key: "developer", title: "Developer" },
  ],
  authority: AUTHORITY_AREAS,
  fromScratchAuthority: NEVER_EVERYWHERE,
} as unknown as RoleCardOptions;

/** The Developer preset's defaults in the fixture's areas. */
const PRESET = {
  ...NEVER_EVERYWHERE,
  taskRecords: {
    kind: "own-and-others",
    own: { kind: "allowed" },
    others: { kind: "ask-me" },
  },
  runInstalls: { kind: "consult", role: "devops" },
} as const;

/** The Caretaker's defaults in the fixture's areas: Allowed on every row. */
const ALLOWED_EVERYWHERE = {
  ...Object.fromEntries(
    AUTHORITY_AREAS.flatMap(({ rows }) => rows.map(({ group }) => [group, { kind: "allowed" }])),
  ),
  writeFiles: {
    kind: "places-and-elsewhere",
    places: { kind: "allowed" },
    elsewhere: { kind: "allowed" },
  },
} as AuthorityInEffect;

const CARD = { name: "Ada", title: "Developer", authority: {} } as unknown as SavedRoleCard;

function roleWith(more: Partial<Role> = {}): Role {
  return {
    key: "developer",
    card: CARD,
    presetAuthority: PRESET,
    builtIn: false,
    askingYouUntilHired: ["runInstalls"],
    ...more,
  } as unknown as Role;
}

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

function rendered(shown: ReactNode): HTMLElement {
  const page = document.createElement("div");
  document.body.append(page);
  act(() => {
    root = createRoot(page);
    root.render(shown);
  });
  return page;
}

function linesOf(list: Element | null): string[] {
  return [...(list?.querySelectorAll("li") ?? [])].map(({ textContent }) => textContent);
}

/** The words of every info mark in `page`, which name them. */
function infoMarksOf(page: HTMLElement): string[] {
  return [...page.querySelectorAll('[role="img"]')].map(
    (mark) => mark.getAttribute("aria-label") ?? "",
  );
}

describe("the Role card's Authority", () => {
  it("shows each area's value, the rows that differ or are capped, then the followed rows", () => {
    const page = rendered(<AuthorityView role={roleWith()} options={OPTIONS} />);

    expect(linesOf(page.querySelector('[aria-label="Work"]'))).toEqual([
      "WorkPreset default (Never)",
      "Task recordsPreset default (Own: Allowed · Others': Ask me)",
      "Continue at a Gate on own workPreset default (Never)Proposal, Ask me or Never only: the trust anchor",
      "Discard uncommitted changesPreset default (Never)Ask me or Never only: the destructive cap",
    ]);
    expect(linesOf(page.querySelectorAll(".role-card-authority")[4] ?? null)).toEqual([
      "Run installsPreset default (Consult Devops)Asks you until the Role is hiredFollowed by the Agentenforced on run_environment_check",
      "Publish outside the PipelinePreset default (Never)Followed by the Agent",
      "Approve held calls and apply ProposalsPreset default (Never)Proposal, Ask me or Never only: the trust anchor",
    ]);
  });

  it("lists the Workstation commands row in Operations, reading Ask me", () => {
    const role = roleWith({
      card: { ...CARD, authority: { workstationCommands: { kind: "ask-me" } } },
    });
    const page = rendered(<AuthorityView role={role} options={OPTIONS} />);

    expect(linesOf(page.querySelector('[aria-label="Operations"]'))).toContain(
      "Workstation commandsAsk me",
    );
  });

  it("explains each area and row with an info mark named by its description", () => {
    const page = rendered(<AuthorityView role={roleWith()} options={OPTIONS} />);

    // A row inside an area shows where it is capped or differs from the area.
    const explained = AUTHORITY_AREAS.flatMap((area) => [
      ...(area.label === null ? [] : [area.description]),
      ...area.rows
        .filter(({ cap }) => cap !== null || area.label === null)
        .map(({ description }) => description),
    ]);

    expect(infoMarksOf(page)).toEqual(expect.arrayContaining(explained));
    expect(infoMarksOf(page).some((words) => words.startsWith("Allowed: the call runs."))).toBe(
      true,
    );
  });

  it("shows a set value plainly, and the area's value as most of its groups have it", () => {
    const role = roleWith({
      card: {
        ...CARD,
        authority: {
          movingWork: { kind: "ask-me" },
          gatesAndRuns: { kind: "ask-me" },
          branchesAndWorktrees: { kind: "ask-me" },
        },
      },
    });
    const page = rendered(<AuthorityView role={role} options={OPTIONS} />);

    // Ask me three times, Never twice and the pair once: the area reads Ask me, set.
    expect(linesOf(page.querySelector('[aria-label="Work"]'))).toEqual([
      "WorkAsk me",
      "Task recordsPreset default (Own: Allowed · Others': Ask me)",
      "Continue at a Gate on own workPreset default (Never)Proposal, Ask me or Never only: the trust anchor",
      "Discard uncommitted changesPreset default (Never)Ask me or Never only: the destructive cap",
    ]);
  });

  it("shows the Caretaker's defaults and set rows, one set to its area's value too, with no cap", () => {
    const page = rendered(
      <AuthorityView
        role={roleWith({
          builtIn: true,
          askingYouUntilHired: [],
          presetAuthority: ALLOWED_EVERYWHERE,
          card: {
            ...CARD,
            authority: { movingWork: { kind: "allowed" }, gatesAndRuns: { kind: "never" } },
          },
        })}
        options={OPTIONS}
      />,
    );

    expect(linesOf(page.querySelector('[aria-label="Work"]'))).toEqual([
      "WorkDefault (Allowed)",
      "Moving workAllowed",
      "Gates and runsNever",
    ]);
    expect(page.querySelector(".role-card-cap-reason")).toBeNull();
    expect(page.textContent).not.toContain("Built in: fixed for the Caretaker.");
    expect(page.textContent).toContain("A row you set gives the whole area");
  });
});

/** The form's Authority over a draft it keeps, which `saved` reads after each change. */
function authorityForm(card: SavedRoleCard, caretaker = false) {
  let latest = card;
  function Form(): ReactNode {
    const [draft, setDraft] = useState(card);
    return (
      <AuthorityFields
        draft={draft}
        defaults={caretaker ? ALLOWED_EVERYWHERE : PRESET}
        options={OPTIONS}
        ownRoleKey={caretaker ? "caretaker" : "developer"}
        hiredRoles={new Set(["developer"])}
        caretaker={caretaker}
        change={(fields) => {
          latest = { ...draft, ...fields };
          setDraft(latest);
        }}
      />
    );
  }
  const page = rendered(<Form />);
  return { page, saved: () => latest };
}

function selectLabelled(within: Element, label: string): HTMLSelectElement {
  const found = [...within.querySelectorAll("label")].find(
    ({ textContent }) => textContent.trim() === label,
  );
  const control = found && document.getElementById(found.htmlFor);
  if (!(control instanceof HTMLSelectElement)) throw new Error(`No select ${label}.`);
  return control;
}

function fieldOf(page: HTMLElement, label: string): HTMLElement {
  const field = [...page.querySelectorAll<HTMLElement>(".role-card-authority-field")].find(
    (each) =>
      each.getAttribute("aria-label") === label ||
      [...each.querySelectorAll("label")].some(({ textContent }) => textContent.trim() === label),
  );
  if (!field) throw new Error(`No row ${label}.`);
  return field;
}

function pick(control: HTMLSelectElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(
      control,
      value,
    );
    control.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function optionLabels(control: HTMLSelectElement): string[] {
  return [...control.options].map(({ textContent }) => textContent);
}

describe("the Role card form's Authority", () => {
  it("offers each row its values, a capped row only Proposal, Ask me and Never, the destructive one Ask me and Never", () => {
    const { page } = authorityForm(CARD);

    expect(optionLabels(selectLabelled(page, "Moving work"))).toEqual([
      "Allowed",
      "Consult Devops",
      "Ask me",
      "Proposal",
      "Never",
    ]);
    expect(optionLabels(selectLabelled(page, "Change Roles"))).toEqual([
      "Proposal",
      "Ask me",
      "Never",
    ]);
    expect(fieldOf(page, "Change Roles").textContent).toContain(
      "Proposal, Ask me or Never only: the trust anchor",
    );
    expect(optionLabels(selectLabelled(page, "Discard uncommitted changes"))).toEqual([
      "Ask me",
      "Never",
    ]);
    expect(fieldOf(page, "Discard uncommitted changes").textContent).toContain(
      "Ask me or Never only: the destructive cap",
    );
    expect(
      fieldOf(page, "Discard uncommitted changes")
        .querySelector(".role-card-cap-reason")
        ?.getAttribute("aria-label"),
    ).toContain("The destructive cap: discarding loses work nothing else keeps");
    expect(optionLabels(selectLabelled(page, "Branches and worktrees"))).toEqual([
      "Allowed",
      "Consult Devops",
      "Ask me",
      "Never",
    ]);
    expect(fieldOf(page, "Run installs").textContent).toContain(
      "Followed by the Agent, enforced on run_environment_check. Asks you until the Role is hired.",
    );
    expect(fieldOf(page, "Moving work").textContent).toContain("Preset default (Never)");
  });

  it("sets a row, resets it to the preset's default, and keeps a value equal to it unset", () => {
    const { page, saved } = authorityForm(CARD);

    pick(selectLabelled(page, "Moving work"), "ask-me");
    expect(saved().authority).toEqual({ movingWork: { kind: "ask-me" } });
    const reset = [...fieldOf(page, "Moving work").querySelectorAll("button")].find(
      ({ textContent }) => textContent.includes("Reset to the preset's default"),
    );
    act(() => reset?.click());
    expect(saved().authority).toEqual({});
    expect(fieldOf(page, "Moving work").textContent).toContain("Preset default (Never)");

    pick(selectLabelled(page, "Gates and runs"), "consult:devops");
    pick(selectLabelled(page, "Gates and runs"), "never");
    expect(saved().authority).toEqual({});
  });

  it("sets a record's own and others' values apart, and a pair picked equal as one value", () => {
    const { page, saved } = authorityForm(CARD);
    const records = fieldOf(page, "Task records");

    pick(selectLabelled(records, "Others'"), "never");
    expect(saved().authority).toEqual({
      taskRecords: { kind: "own-and-others", own: { kind: "allowed" }, others: { kind: "never" } },
    });
    pick(selectLabelled(records, "Own"), "never");
    expect(saved().authority).toEqual({ taskRecords: { kind: "never" } });
  });

  it("sets Write files in the work's places and elsewhere apart, always as the pair", () => {
    const { page, saved } = authorityForm(CARD);
    const files = fieldOf(page, "Write files");

    pick(selectLabelled(files, "Elsewhere"), "allowed");
    expect(saved().authority).toEqual({
      writeFiles: {
        kind: "places-and-elsewhere",
        places: { kind: "never" },
        elsewhere: { kind: "allowed" },
      },
    });
    pick(selectLabelled(files, "In the work's places"), "ask-me");
    expect(saved().authority).toEqual({
      writeFiles: {
        kind: "places-and-elsewhere",
        places: { kind: "ask-me" },
        elsewhere: { kind: "allowed" },
      },
    });
  });

  it("offers the Caretaker's rows their default and every value, past the caps", () => {
    const { page } = authorityForm(CARD, true);

    const changeRoles = selectLabelled(page, "Change Roles");
    expect(changeRoles.disabled).toBe(false);
    expect(changeRoles.selectedOptions[0]?.textContent).toBe("Default (Allowed)");
    expect(optionLabels(changeRoles)).toEqual([
      "Default (Allowed)",
      "Allowed",
      "Consult Devops",
      "Consult Developer",
      "Ask me",
      "Proposal",
      "Never",
    ]);
    expect(page.querySelector(".role-card-cap-reason")).toBeNull();
    expect(page.textContent).not.toContain("Built in: fixed for the Caretaker.");
  });

  it("keeps a Caretaker's row set to its default's value, and puts it back with the default choice", () => {
    const { page, saved } = authorityForm(CARD, true);

    pick(selectLabelled(page, "Moving work"), "allowed");
    expect(saved().authority).toEqual({ movingWork: { kind: "allowed" } });
    expect(selectLabelled(page, "Moving work").value).toBe("allowed");
    pick(selectLabelled(page, "Moving work"), "default");
    expect(saved().authority).toEqual({});
  });

  it("puts both values of a Caretaker's Write files back with either default choice", () => {
    const { page, saved } = authorityForm(CARD, true);
    const files = fieldOf(page, "Write files");
    const elsewhere = selectLabelled(files, "Elsewhere");
    expect(elsewhere.selectedOptions[0]?.textContent).toBe("Default (Allowed) for both");

    pick(elsewhere, "never");
    expect(saved().authority).toEqual({
      writeFiles: {
        kind: "places-and-elsewhere",
        places: { kind: "allowed" },
        elsewhere: { kind: "never" },
      },
    });
    expect(selectLabelled(files, "In the work's places").value).toBe("allowed");
    pick(elsewhere, "default");
    expect(saved().authority).toEqual({});
  });
});
