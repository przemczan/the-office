import type { UsageSettings } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
} from "../../../shell/page.fixtures.tsx";
import { useEngineCapsDrafts } from "./engine-caps-drafts.ts";
import { UsageTab } from "./usage-tab.tsx";

afterEach(closePage);

const SAVED: UsageSettings = {
  measures: ["tokens", "fiveHourWindow"],
  caps: [
    {
      engineId: "claude-code",
      windows: { fiveHour: 90, sevenDay: 90 },
      dailyTokens: null,
      dailyDollars: null,
    },
    { engineId: "api", dailyTokens: 2_000_000, dailyDollars: 50 },
  ],
};

const TODAY = {
  resetsAt: "2026-12-13T00:00:00.000Z",
  engines: [
    { engineId: "claude-code", tokens: 3_100_000, dollars: 18.4 },
    { engineId: "api", tokens: 1_420_000, dollars: 31.2 },
  ],
};

function answers(more: Answers = {}): Answers {
  return {
    "GET /api/settings/usage": () => ({ status: 200, body: SAVED }),
    "GET /api/settings/usage/today": () => ({ status: 200, body: TODAY }),
    "PUT /api/settings/usage/caps/api": (body) => ({
      status: 200,
      body: { ...SAVED, caps: [SAVED.caps[0], { ...SAVED.caps[1], ...(body as object) }] },
    }),
    "PUT /api/settings/usage/measures/cost": () => ({
      status: 200,
      body: { ...SAVED, measures: [...SAVED.measures, "cost"] },
    }),
    ...more,
  };
}

function Usage(): ReactNode {
  return <UsageTab caps={useEngineCapsDrafts()} />;
}

async function shown(): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": Usage });
  await until(() => expect(card(page, "api")).toBeDefined());
  return page;
}

function card(page: HTMLElement, name: string): HTMLElement | undefined {
  return [...page.querySelectorAll<HTMLElement>("section[aria-labelledby]")].find(
    (section) =>
      document.getElementById(section.getAttribute("aria-labelledby") ?? "")?.textContent === name,
  );
}

function field(scope: HTMLElement, label: string): HTMLInputElement {
  const input = scope.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (input === null) throw new Error(`There is no field labelled ${label}.`);
  return input;
}

function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("Settings › Office limits' Usage tab", () => {
  it("shows each engine's caps beside its use, and its standing", async () => {
    stubService(answers());
    const page = await shown();
    const api = card(page, "api")!;

    await until(() => expect(api.textContent).toContain("1.4M of 2M today"));
    expect(api.textContent).toContain("No Usage windows");
    expect(api.textContent).toContain("Within its caps");
    expect(card(page, "claude-code")?.textContent).toContain(
      "Not read yet: read every 5 minutes. Until then it counts as unused.",
    );
    expect(card(page, "claude-code")?.textContent).toContain(
      "Holds no Start: Usage estimates aren't made in the 7-day window.",
    );
    expect(buttonNamed(api, "Save")).toBeUndefined();
  });

  it("saves only that engine's changed caps, with a toast, keeping another's changes", async () => {
    const sent = stubService(answers());
    const page = await shown();

    type(field(page, "claude-code: Tokens a day cap"), "500000");
    type(field(page, "api: Dollars a day cap"), "20");
    act(() => buttonNamed(card(page, "api")!, "Save")?.click());

    await until(() =>
      expect(page.ownerDocument.body.textContent).toContain(
        "api's caps saved. The queue is weighed against the caps again.",
      ),
    );
    expect(sent.filter(({ request }) => request.startsWith("PUT"))).toEqual([
      { request: "PUT /api/settings/usage/caps/api", body: { dailyDollars: 20 } },
    ]);
    expect(buttonNamed(card(page, "api")!, "Save")).toBeUndefined();
    expect(field(page, "claude-code: Tokens a day cap").value).toBe("500000");
    expect(buttonNamed(card(page, "claude-code")!, "Save")).toBeDefined();
  });

  it("saves on Enter in a field of a changed engine", async () => {
    const sent = stubService(answers());
    const page = await shown();
    const input = field(page, "api: Tokens a day cap");

    type(input, "");
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    await until(() =>
      expect(sent.find(({ request }) => request.startsWith("PUT"))?.body).toEqual({
        dailyTokens: null,
      }),
    );
  });

  it("holds Save while a field has a problem, and Discard puts the saved caps back", async () => {
    stubService(answers());
    const page = await shown();

    type(field(page, "api: Dollars a day cap"), "ten");

    expect(buttonNamed(card(page, "api")!, "Save")?.disabled).toBe(true);
    expect(card(page, "api")?.textContent).toContain("Give dollars above 0");
    act(() => buttonNamed(card(page, "api")!, "Discard")?.click());
    expect(field(page, "api: Dollars a day cap").value).toBe("50");
  });

  it("shows a refusal in the engine's card", async () => {
    stubService(
      answers({
        "PUT /api/settings/usage/caps/api": () => ({
          status: 400,
          body: { message: "The engines changed meanwhile." },
        }),
      }),
    );
    const page = await shown();

    type(field(page, "api: Dollars a day cap"), "20");
    act(() => buttonNamed(card(page, "api")!, "Save")?.click());

    await until(() => expect(card(page, "api")?.textContent).toContain("api's caps weren't saved"));
    expect(card(page, "api")?.textContent).toContain("The engines changed meanwhile.");
  });

  it("saves a measure as it is ticked, with a toast", async () => {
    const sent = stubService(answers());
    const page = await shown();
    const cost = [...page.querySelectorAll("label")].find((label) => label.textContent === "Cost");

    act(() => cost?.click());

    await until(() =>
      expect(page.ownerDocument.body.textContent).toContain(
        "Usage estimates now in Tokens, 5-hour window, Cost.",
      ),
    );
    expect(sent.some(({ request }) => request === "PUT /api/settings/usage/measures/cost")).toBe(
      true,
    );
  });
});
