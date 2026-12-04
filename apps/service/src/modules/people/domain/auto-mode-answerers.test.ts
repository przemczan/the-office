import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ALWAYS_THE_USERS,
  autoModeAnswerer,
  CRITICAL_CATEGORIES,
  DECISION_TOPICS,
  PASSED_OVER_AS_ASKER,
  PASSED_OVER_AS_NOT_A_CONSULTANT,
  PASSED_OVER_AS_WORKER,
  type ExcludedAnswerer,
} from "./auto-mode-answerers.js";
import { dutyFor, type DutyKey } from "./duties.js";

const HOLDERS: ReadonlyMap<DutyKey, string> = new Map([
  ["reviews", "reviewer"],
  ["onboards-projects", "devops"],
  ["answers-in-auto-mode", "cto"],
]);
const EVERYONE = new Set(["reviewer", "devops", "cto"]);

function answerer(
  topic: Parameters<typeof autoModeAnswerer>[0],
  options: {
    holders?: ReadonlyMap<DutyKey, string>;
    consultants?: ReadonlySet<string>;
    excluding?: readonly ExcludedAnswerer[];
  } = {},
) {
  return autoModeAnswerer(topic, {
    holders: options.holders ?? HOLDERS,
    consultants: options.consultants ?? EVERYONE,
    excluding: options.excluding ?? [],
  });
}

describe("autoModeAnswerer", () => {
  it("puts each topic to the holder of its duty", () => {
    expect(answerer("review-and-quality").answer).toEqual({
      roleKey: "reviewer",
      duty: "reviews",
      fellBack: false,
    });
    expect(answerer("the-machine").answer).toEqual({
      roleKey: "devops",
      duty: "onboards-projects",
      fellBack: false,
    });
    expect(answerer("design-and-architecture").answer).toEqual({
      roleKey: "cto",
      duty: "answers-in-auto-mode",
      fellBack: false,
    });
    expect(answerer("other").answer?.roleKey).toBe("cto");
  });

  it("passes over a holder who can't be consulted and records why", () => {
    const result = answerer("review-and-quality", {
      consultants: new Set(["cto", "devops"]),
    });

    expect(result.answer).toEqual({ roleKey: "cto", duty: "answers-in-auto-mode", fellBack: true });
    expect(result.passedOver).toEqual([
      { roleKey: "reviewer", why: PASSED_OVER_AS_NOT_A_CONSULTANT },
    ]);
  });

  it("passes over the asker, and anyone already in the chain", () => {
    const result = answerer("the-machine", { excluding: ["devops"] });

    expect(result.answer?.roleKey).toBe("cto");
    expect(result.passedOver).toEqual([{ roleKey: "devops", why: PASSED_OVER_AS_ASKER }]);
  });

  it("passes over each excluded person with the reason given for them", () => {
    const result = answerer("review-and-quality", {
      excluding: [{ roleKey: "reviewer", why: PASSED_OVER_AS_WORKER }],
    });

    expect(result.answer).toEqual({ roleKey: "cto", duty: "answers-in-auto-mode", fellBack: true });
    expect(result.passedOver).toEqual([{ roleKey: "reviewer", why: PASSED_OVER_AS_WORKER }]);
  });

  it("finds nobody when the fallback holder is the asker too, which leaves it to the user", () => {
    const result = answerer("other", { excluding: ["cto"] });

    expect(result.answer).toBeUndefined();
    expect(result.passedOver).toEqual([{ roleKey: "cto", why: PASSED_OVER_AS_ASKER }]);
  });

  it("finds nobody when no duty is held", () => {
    expect(answerer("review-and-quality", { holders: new Map() })).toEqual({
      answer: undefined,
      passedOver: [],
    });
  });

  it("records a holder of both duties once", () => {
    const result = answerer("review-and-quality", {
      holders: new Map<DutyKey, string>([
        ["reviews", "cto"],
        ["answers-in-auto-mode", "cto"],
      ]),
      excluding: ["cto"],
    });

    expect(result.passedOver).toEqual([{ roleKey: "cto", why: PASSED_OVER_AS_ASKER }]);
  });
});

describe("the one definition", () => {
  it("has unique keys", () => {
    for (const list of [DECISION_TOPICS, CRITICAL_CATEGORIES]) {
      expect(new Set(list.map(({ key }) => key)).size).toBe(list.length);
    }
  });
});

describe("spec 2.1.5, Auto mode", () => {
  const spec = readFileSync(
    new URL("../../../../../../docs/spec/2.1.5-planning-and-start.md", import.meta.url),
    "utf8",
  );

  function listBetween(name: string): string[] {
    const match = new RegExp(`<!-- ${name}:start -->\\n([\\s\\S]*?)\\n<!-- ${name}:end -->`).exec(
      spec,
    );
    expect(match, `the ${name} markers`).not.toBeNull();
    return (match?.[1] ?? "").split("\n").map((line) => line.replace(/^- /, ""));
  }

  it("lists the critical categories as the definition has them", () => {
    expect(listBetween("auto-mode-critical")).toEqual(
      CRITICAL_CATEGORIES.map(({ key, words }) => `${key}: ${words}`),
    );
  });

  it("lists the topics with the duties that answer them", () => {
    expect(listBetween("auto-mode-topics")).toEqual(
      DECISION_TOPICS.map(({ key, words, duty }) => `${key}: ${words}, to ${dutyFor(duty).label}`),
    );
  });

  it("lists what always reaches the user", () => {
    expect(listBetween("auto-mode-always")).toEqual([...ALWAYS_THE_USERS]);
  });
});
