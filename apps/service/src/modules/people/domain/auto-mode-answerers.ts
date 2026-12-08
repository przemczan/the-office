import type { DutyKey } from "./duties.js";

/**
 * Who answers a Decision in the user's place in Auto mode, and what still reaches the user (spec
 * §2.1.5, "Decisions in Auto mode"). The one definition the routing, the tools, the prompts and the
 * cards read; the spec lists the same topics and categories between markers a test compares.
 */

/** The duty whose holder answers a Decision no topic's holder can, and so any other topic's. */
export const AUTO_MODE_FALLBACK_DUTY = "answers-in-auto-mode" as const satisfies DutyKey;

/** What a Decision in a Stage is about, which decides whose duty it goes to. */
export const DECISION_TOPICS = [
  { key: "review-and-quality", words: "review and quality", duty: "reviews" },
  {
    key: "design-and-architecture",
    words: "design and architecture",
    duty: AUTO_MODE_FALLBACK_DUTY,
  },
  { key: "the-machine", words: "the machine", duty: "onboards-projects" },
  { key: "other", words: "anything else", duty: AUTO_MODE_FALLBACK_DUTY },
] as const satisfies readonly { key: string; words: string; duty: DutyKey }[];

export type DecisionTopicKey = (typeof DECISION_TOPICS)[number]["key"];

/** The topic a Decision has when its Agent names none. */
export const OTHER_TOPIC: DecisionTopicKey = "other";

/** What a person answering in Auto mode may pass on to the user, each a plain choice. */
export const CRITICAL_CATEGORIES = [
  { key: "architecture-or-settings", words: "a change to a Project's architecture or settings" },
  { key: "the-machine", words: "anything that changes the machine" },
  {
    key: "irreversible-action",
    words: "an irreversible action, such as a force-push or deleting data or branches",
  },
  {
    key: "ambiguous-requirement",
    words: "an ambiguous requirement where the choice changes the result for users",
  },
] as const satisfies readonly { key: string; words: string }[];

export type CriticalCategoryKey = (typeof CRITICAL_CATEGORIES)[number]["key"];

/** What stays with the user in Auto mode, by those code paths as they are. */
export const ALWAYS_THE_USERS = [
  "an approval of a call past a Hard switch",
  "spending past a usage cap",
  "a Stage out of tries, after the one asked first has passed it on",
] as const;

export function isDecisionTopic(key: string): key is DecisionTopicKey {
  return DECISION_TOPICS.some((topic) => topic.key === key);
}

export function decisionTopicFor(key: DecisionTopicKey): (typeof DECISION_TOPICS)[number] {
  const topic = DECISION_TOPICS.find((each) => each.key === key);
  if (!topic) throw new Error(`No Decision topic ${key}`);
  return topic;
}

export function isCriticalCategory(key: string): key is CriticalCategoryKey {
  return CRITICAL_CATEGORIES.some((category) => category.key === key);
}

export function criticalCategoryFor(
  key: CriticalCategoryKey,
): (typeof CRITICAL_CATEGORIES)[number] {
  const category = CRITICAL_CATEGORIES.find((each) => each.key === key);
  if (!category) throw new Error(`No critical category ${key}`);
  return category;
}

/** The categories as a bullet list, as a prompt or a refusal names them. */
export function criticalCategoriesList(): string {
  return CRITICAL_CATEGORIES.map(({ key, words }) => `- ${key}: ${words}`).join("\n");
}

/** The topics as a bullet list with the duty each goes to, as a prompt names them. */
export function decisionTopicsList(dutyLabel: (duty: DutyKey) => string): string {
  return DECISION_TOPICS.map(
    ({ key, words, duty }) => `- ${key}: ${words}, to whoever holds "${dutyLabel(duty)}"`,
  ).join("\n");
}

/** What always reaches the user, as a bullet list. */
export function alwaysTheUsersList(): string {
  return ALWAYS_THE_USERS.map((words) => `- ${words}`).join("\n");
}

/** Someone the topic's duties named and the rule passed over, with why, in the card's words. */
export interface PassedOverAnswerer {
  readonly roleKey: string;
  readonly why: string;
}

export const PASSED_OVER_AS_ASKER = "asked it themselves";
export const PASSED_OVER_AS_WORKER = "worked a Stage of this Task";
export const PASSED_OVER_AS_NOT_A_CONSULTANT = "can't be consulted";

/**
 * Someone who can't answer, with why in the card's words; a plain Role key stands for the asker
 * (`PASSED_OVER_AS_ASKER`).
 */
export type ExcludedAnswerer = string | PassedOverAnswerer;

/** The person a Decision goes to in Auto mode, by the duty that named them. */
export interface AutoModeAnswer {
  readonly roleKey: string;
  readonly duty: DutyKey;
  /** Whether the topic's own duty named nobody who could answer, so the fallback's holder did. */
  readonly fellBack: boolean;
}

/** Who answers, if anyone, and everyone passed over on the way; nobody means the user. */
export interface AutoModeAnswerers {
  readonly answer: AutoModeAnswer | undefined;
  readonly passedOver: readonly PassedOverAnswerer[];
}

/**
 * Who answers a Decision about `topic` in the user's place: the holder of the topic's duty, else of
 * the fallback duty, else nobody, which means the user. A holder is passed over when they are in
 * `excluding` (the asker, anyone already in the chain) or can't be consulted (spec §2.2, "Who holds
 * a duty"); each pass-over is recorded so the card can say why.
 */
export function autoModeAnswerer(
  topic: DecisionTopicKey,
  {
    holders,
    consultants,
    excluding,
  }: {
    readonly holders: ReadonlyMap<DutyKey, string>;
    readonly consultants: ReadonlySet<string>;
    readonly excluding: readonly ExcludedAnswerer[];
  },
): AutoModeAnswerers {
  const { duty: topicDuty } = decisionTopicFor(topic);
  const duties: DutyKey[] =
    topicDuty === AUTO_MODE_FALLBACK_DUTY ? [topicDuty] : [topicDuty, AUTO_MODE_FALLBACK_DUTY];
  const excluded = new Map(
    excluding.map((each) =>
      typeof each === "string"
        ? ([each, PASSED_OVER_AS_ASKER] as const)
        : ([each.roleKey, each.why] as const),
    ),
  );
  const passedOver: PassedOverAnswerer[] = [];
  const seen = new Set<string>();
  for (const [index, duty] of duties.entries()) {
    const roleKey = holders.get(duty);
    if (roleKey === undefined || seen.has(roleKey)) continue;
    seen.add(roleKey);
    const why = excluded.get(roleKey);
    if (why !== undefined) {
      passedOver.push({ roleKey, why });
    } else if (!consultants.has(roleKey)) {
      passedOver.push({ roleKey, why: PASSED_OVER_AS_NOT_A_CONSULTANT });
    } else {
      return { answer: { roleKey, duty, fellBack: index > 0 }, passedOver };
    }
  }
  return { answer: undefined, passedOver };
}
