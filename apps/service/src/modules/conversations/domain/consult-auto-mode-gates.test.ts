import { describe, expect, it } from "vitest";
import {
  callChain,
  consultantAnswerProblems,
  consultationOpening,
  passedOnTo,
  type ConsultantPerson,
} from "./consult.js";
import { aDecision } from "./decision.fixtures.js";
import { oneOptionAnswer, oneWordsAnswer, type Decision } from "./decision.js";

const CTO: ConsultantPerson = { roleKey: "cto", name: "Casey", title: "CTO" };
const DEVELOPER: ConsultantPerson = { roleKey: "developer", name: "Ada", title: "Developer" };

/** The Gate's Decision, opened by The Office in Auto mode and put to the Reviewer. */
const gateDecision: Decision = aDecision({
  roleKey: undefined,
  putTo: "reviewer",
  questions: [
    {
      kind: "choice",
      question: 'At the Gate "Review": continue, or send the work back?',
      options: ["Continue", 'Send back to "Implement"'],
      recommendation: { option: 0, reason: "Continue unless something shows a fix." },
    },
  ],
  autoMode: {
    topic: "review-and-quality",
    fellBack: false,
    passedOver: [],
    excluding: ["developer"],
  },
});

describe("The Gate's Decision in Auto mode", () => {
  it("is answered by option, which The Office's other own Decisions refuse", () => {
    expect(consultantAnswerProblems(gateDecision, oneOptionAnswer(0))).toEqual([]);
    expect(
      consultantAnswerProblems(aDecision({ roleKey: undefined, putTo: "cto" }), oneOptionAnswer(0)),
    ).not.toEqual([]);
  });

  it("refuses a Send back with no comment, and takes one with a comment", () => {
    expect(consultantAnswerProblems(gateDecision, oneOptionAnswer(1))).toEqual([
      "Say what should change: a Send back needs a comment as its feedback.",
    ]);
    expect(
      consultantAnswerProblems(gateDecision, {
        kind: "submitted",
        answers: [{ kind: "option", option: 1, comment: "Cover the empty case." }],
      }),
    ).toEqual([]);
  });

  it("is read in the user's place, with the Gate to decide", () => {
    expect(consultationOpening(gateDecision, "The Office")).toContain("in the user's place");
  });

  it("is never passed on to someone who worked a Stage of the Task", () => {
    const chain = callChain(undefined, [gateDecision]);

    expect(passedOnTo(gateDecision, "Ada", [CTO, DEVELOPER], chain)).toEqual({
      kind: "refused",
      problems: ["Ada worked a Stage of this Task, so can't decide at its Gate."],
    });
    expect(passedOnTo(gateDecision, undefined, [CTO, DEVELOPER], chain)).toEqual({ kind: "user" });
  });

  it("takes words as it always has", () => {
    expect(consultantAnswerProblems(gateDecision, oneWordsAnswer("Retry."))).toEqual([]);
  });
});
