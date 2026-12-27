import { describe, expect, it } from "vitest";
import { approvalQuestion } from "../domain/consult.js";
import {
  CALL,
  request,
  heldCallsWith,
  anApproval,
  aHeldCallApproval,
  type Setup,
} from "./held-calls.fixtures.js";

describe("a call behind Change Project settings", () => {
  it("runs when the switch is Allowed", async () => {
    const { heldCalls, opened } = heldCallsWith({ setting: { kind: "allowed" } });

    await expect(heldCalls.hold(request)).resolves.toEqual({ kind: "proceed", roleKey: "planner" });
    expect(opened).toEqual([]);
  });

  it("is refused at once, with the reason, when the switch is Never", async () => {
    const { heldCalls, opened } = heldCallsWith({ setting: { kind: "never" } });

    const outcome = await heldCalls.hold(request);

    expect(outcome).toMatchObject({ kind: "refused" });
    expect(outcome).toHaveProperty(
      "reason",
      expect.stringContaining("Change Project settings is Never"),
    );
    expect(opened).toEqual([]);
  });

  it("waits on the user for an approval when the switch is Ask me", async () => {
    const { heldCalls, opened } = heldCallsWith({ setting: { kind: "ask-me" } });

    await expect(heldCalls.hold(request)).resolves.toEqual({ kind: "held", waitingOn: "the user" });
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({
      kind: "approval",
      questions: [
        { kind: "choice", question: approvalQuestion(CALL), options: ["Allow once", "Deny"] },
      ],
    });
  });

  it("is refused at once in an Experiment's Thread, which nobody watches", async () => {
    const { heldCalls, opened } = heldCallsWith({
      setting: { kind: "ask-me" },
      thread: { home: { kind: "experiment", experimentId: "experiment-1" }, stageThread: true },
    });

    await expect(heldCalls.hold(request)).resolves.toMatchObject({
      kind: "refused",
      reason: expect.stringContaining("Nobody watches an Experiment's Thread"),
    });
    expect(opened).toEqual([]);
  });

  it('runs once after "Allow once", and waits again for the next call', async () => {
    const { heldCalls, opened } = heldCallsWith({
      setting: { kind: "ask-me" },
      answered: [anApproval(0)],
    });

    await expect(heldCalls.hold(request)).resolves.toEqual({ kind: "proceed", roleKey: "planner" });
    await expect(heldCalls.hold(request)).resolves.toMatchObject({ kind: "held" });
    expect(opened).toHaveLength(1);
  });

  it("names the Consultant whose approval the call used up", async () => {
    const { heldCalls } = heldCallsWith({
      setting: { kind: "ask-me" },
      answered: [anApproval(0, CALL, { answeredBy: "cto" })],
    });

    await expect(heldCalls.hold(request)).resolves.toEqual({
      kind: "proceed",
      roleKey: "planner",
      allowedByConsultant: "cto",
    });
  });

  it("runs an Office tool's call with the Consultant whose approval it used up", async () => {
    const { heldCalls } = heldCallsWith({
      setting: { kind: "ask-me" },
      answered: [anApproval(0, CALL, { answeredBy: "cto" })],
    });

    await expect(
      heldCalls.holdToolCall(request.sessionId, "detach_office_clone", { kind: "ask-me" }, request),
    ).resolves.toEqual({ kind: "run", allowedByConsultant: "cto" });
  });

  it("finds an approval asked in plain words by its call's key, once", async () => {
    const { heldCalls, opened } = heldCallsWith({
      setting: { kind: "ask-me" },
      answered: [aHeldCallApproval(0)],
    });

    await expect(heldCalls.hold(request)).resolves.toEqual({ kind: "proceed", roleKey: "planner" });
    await expect(heldCalls.hold(request)).resolves.toMatchObject({ kind: "held" });
    expect(opened).toHaveLength(1);
  });

  it("does not take a plain-worded approval of another call's key as its own", async () => {
    const other = aHeldCallApproval(0, "another call");
    const { heldCalls } = heldCallsWith({ setting: { kind: "ask-me" }, answered: [other] });

    await expect(heldCalls.hold(request)).resolves.toMatchObject({ kind: "held" });
  });

  it("opens an approval with the call's card, keyed by its call, when given one", async () => {
    const { heldCalls, opened } = heldCallsWith({ setting: { kind: "ask-me" } });
    const card = {
      action: "Change a Project's settings",
      input: { install: "npm ci" },
      callAsSent: { action: "change_project_settings", input: { install: "npm ci" } },
    };

    await heldCalls.hold({ ...request, card });

    expect(opened[0]).toMatchObject({
      questions: [
        { question: "Allow Jan to Change a Project's settings?", heldCall: { key: CALL, ...card } },
      ],
    });
  });

  it("does not take an approval of another call as its own", async () => {
    const other = anApproval(0, "Set the Project's lint command to: npm run lint.");
    const { heldCalls } = heldCallsWith({ setting: { kind: "ask-me" }, answered: [other] });

    await expect(heldCalls.hold(request)).resolves.toMatchObject({ kind: "held" });
  });
});

const card = {
  action: "run a command on the workstation",
  input: { commandLine: "npm test" },
  callAsSent: { commandLine: "npm test" },
};

describe("a call behind Workstation commands, which takes no Proposal", () => {
  it("is held for the user where a hand-edited card stores Proposal", async () => {
    const { heldCalls, opened } = heldCallsWith({
      switchKey: "workstationCommands",
      setting: { kind: "proposal" },
    });

    const outcome = await heldCalls.holdForGroup("workstationCommands", "Workstation commands", {
      ...request,
      card,
    });

    expect(outcome).toEqual({ kind: "held", waitingOn: "the user" });
    expect(opened).toHaveLength(1);
  });
});

describe("a Workstation command in a Thread a Shelf tool started", () => {
  const startedByTool = { toolId: "t", name: "Morning report", version: 3, questionId: "q" };
  const held = (setting: Setup["setting"], thread: Setup["thread"] = { startedByTool }) =>
    heldCallsWith({ switchKey: "workstationCommands", setting, thread });
  const run = ({ heldCalls }: ReturnType<typeof held>) =>
    heldCalls.holdForGroup("workstationCommands", "Workstation commands", { ...request, card });

  it("always waits on the user, though the card says Allowed", async () => {
    const allowed = held({ kind: "allowed" });
    await expect(run(allowed)).resolves.toEqual({ kind: "held", waitingOn: "the user" });
    expect(allowed.opened).toHaveLength(1);
    await expect(run(held({ kind: "allowed" }, {}))).resolves.toMatchObject({ kind: "proceed" });
  });

  it("is allowed by the user alone, never by a Consultant the person asked in its own words", async () => {
    const answered = [
      anApproval(0, CALL, { answeredBy: "cto" }),
      aHeldCallApproval(0),
      anApproval(0),
    ];
    const setup = { switchKey: "workstationCommands", setting: { kind: "ask-me" } } as const;
    const byConsultant = heldCallsWith({
      ...setup,
      thread: { startedByTool },
      answered: [answered[0]!, answered[2]!],
    });
    await expect(run(byConsultant)).resolves.toMatchObject({ kind: "held" });
    expect(byConsultant.opened[0]).toMatchObject({
      questions: [{ heldCall: { key: CALL, usersAlone: true } }],
    });

    const byUser = heldCallsWith({ ...setup, thread: { startedByTool }, answered });
    await expect(run(byUser)).resolves.toMatchObject({ kind: "proceed" });
  });

  it("stays refused at Never", async () => {
    await expect(run(held({ kind: "never" }))).resolves.toMatchObject({ kind: "refused" });
  });
});

describe("a call behind Change Roles", () => {
  const changeRole = { ...request, switchKey: "changeRoles" as const };

  it("is refused at Proposal, read as Never: the person drafts the change instead", async () => {
    const { heldCalls, opened } = heldCallsWith({
      switchKey: "changeRoles",
      setting: { kind: "proposal" },
    });

    const outcome = await heldCalls.hold(changeRole);

    expect(outcome).toHaveProperty("reason", expect.stringContaining("Change Roles is Never"));
    expect(opened).toEqual([]);
  });

  it("waits on the user at Ask me", async () => {
    const { heldCalls } = heldCallsWith({ switchKey: "changeRoles", setting: { kind: "ask-me" } });

    await expect(heldCalls.hold(changeRole)).resolves.toEqual({
      kind: "held",
      waitingOn: "the user",
    });
  });
});
