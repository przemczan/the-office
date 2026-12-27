import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  OfficeToolRegistry,
  type OfficeTool,
  type OfficeToolApproval,
  type OfficeToolCall,
  type OfficeToolRuled,
  type OfficeToolRuling,
  type OfficeToolSubject,
} from "../../engine/index.js";
import {
  ASK_ME,
  authorityRow,
  heldToCap,
  isAuthorityGroup,
  RoleCards,
  type AuthorityGroup,
  type HardSwitchValue,
} from "../../people/index.js";
import { isExperimentThread, type Thread } from "../domain/thread.js";
import {
  officeToolCallWords,
  ownWorkValue,
  strictestValue,
  toolRuling,
  valueInPlaces,
  valueOnSubject,
  type WritePlace,
} from "../domain/office-tool-ruling.js";
import {
  isAllowedInToolThread,
  isAlwaysAskedInToolThread,
  offLimitsInCall,
  offLimitsToToolsWords,
  startsTasks,
} from "../domain/tool-thread-limits.js";
import { ProposalRefused } from "../domain/proposal-refused.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { ApprovalHolds } from "./approval-holds.js";
import { HeldCalls } from "./held-calls.js";
import { ProposalService } from "./proposal-service.js";
import { ToolDayLimit } from "./tool-day-limit.js";
import { WorkRecords } from "./work-records.js";

/**
 * The ruling every Office tool call passes in a session (spec 5.4.1 › One ruling step), which the
 * registry asks before it runs a tool: Allowed runs it, Consult a person and Ask me hold it as a
 * held call, Proposal drafts it as a Proposal the user applies (the Agent goes on at once), and
 * Never refuses it as an unknown tool. The setting is the person's Authority as it is at
 * the call, on the call's subject, own work or others'. A call the tool's own check refuses is
 * refused before it runs, is held or is drafted, and a held call's card lists the tool's approval
 * lines. A call its record's own permissions hold (`approvalOf`) waits on the user even at Allowed.
 * In a Thread a Shelf tool started, what is off limits to every tool is refused before all that
 * (spec 2.19.1 › Off limits to every tool).
 */
@Injectable()
export class OfficeToolRulings implements OfficeToolRuling, OnModuleInit {
  constructor(
    private readonly threads: ThreadRepository,
    private readonly roleCards: RoleCards,
    private readonly heldCalls: HeldCalls,
    private readonly work: WorkRecords,
    private readonly approvalHolds: ApprovalHolds,
    private readonly registry: OfficeToolRegistry,
    private readonly proposals: ProposalService,
    private readonly toolDayLimit: ToolDayLimit,
  ) {}

  onModuleInit(): void {
    this.approvalHolds.ruleWith(this);
  }

  async rule(
    call: OfficeToolCall,
    tool: Parameters<OfficeToolRuling["rule"]>[1],
    input: unknown,
  ): Promise<OfficeToolRuled> {
    const thread = await this.threads.findBySession(call.sessionId);
    const ruled = await this.ruleIn(thread, call, tool, input);
    if (ruled.kind !== "run" || !thread?.startedByTool) return ruled;
    const { toolId, questionId, name, version } = thread.startedByTool;
    return { ...ruled, startedByTool: { toolId, questionId, name, version } };
  }

  private async ruleIn(
    thread: Thread | undefined,
    call: OfficeToolCall,
    tool: Parameters<OfficeToolRuling["rule"]>[1],
    input: unknown,
  ): Promise<OfficeToolRuled> {
    const { name, authority } = tool;
    const { sessionId } = call;
    // Refused before the person's own setting is read, so no card allows it and none is drafted.
    if (thread?.startedByTool) {
      const refusal = await this.refusalInToolThread(thread.startedByTool.toolId, tool, input);
      if (refusal !== undefined) return hold(refusal);
    }
    // A tool that isn't an Office action has no setting of its own: it keeps its own checks.
    if (authority === undefined) return { kind: "run" };
    if (!thread) return hold("The Office doesn't know this session's Thread.");
    const session = await this.roleCards.find(thread.roleKey);
    if (!session) return hold("Nobody fills your Role now.");
    // A tool ruled by the record it acts on names the group and subject of this call itself.
    const ruledAs = await authority.ruledAs?.(input);
    const ruledGroup = ruledAs?.group ?? authority.group;
    if (!isAuthorityGroup(ruledGroup)) {
      throw new Error(
        `${name} names the Authority group ${ruledGroup}, which isn't in the catalog.`,
      );
    }
    const subjects = [
      ruledAs?.subject ?? authority.subject(input),
      ...(authority.otherSubjects?.(input) ?? []),
    ];
    // A Stage works on its own Task only: its Authority over other work is for its other Threads.
    if (
      thread.stageThread &&
      subjects.some(({ kind, id }) => kind === "task" && id !== taskOf(thread))
    ) {
      if (isExperimentThread(thread)) {
        return hold(`${name} acts on a Task, and an Experiment's tries change none.`);
      }
      return hold(
        `${name} acts on this Stage's own Task only. Ask the user to do it from another Thread.`,
      );
    }
    const setting = session.authority[ruledGroup];
    const ownWorkGroup = authority.onOwnWork;
    if (ownWorkGroup !== undefined && !isAuthorityGroup(ownWorkGroup)) {
      throw new Error(
        `${name} names the Authority group ${ownWorkGroup}, which isn't in the catalog.`,
      );
    }
    // A tool with a row of its own on own work reads that row there, held to its cap.
    const ownWork =
      (ownWorkGroup !== undefined || setting.kind === "own-and-others") &&
      (await this.isAllOwnWork(thread.roleKey, subjects));
    // Write files is ruled by the places the call writes, never by own work (spec 6 › The Files
    // space by Agents).
    const value =
      setting.kind === "places-and-elsewhere"
        ? heldToCap(
            thread.roleKey,
            ruledGroup,
            valueInPlaces(setting, await writePlaces(thread, authority, input, call)),
          )
        : ownWork && ownWorkGroup !== undefined
          ? ownWorkValue(thread.roleKey, ownWorkGroup, session.authority[ownWorkGroup])
          : heldToCap(thread.roleKey, ruledGroup, valueOnSubject(setting, ownWork));
    const touched = await this.touchedGroups(name, ruledGroup, authority.groupsOf, input);
    const touchedValues = touched.map(({ group }) => ({
      group,
      value:
        group === ruledGroup
          ? value
          : heldToCap(thread.roleKey, group, valueOnSubject(session.authority[group], ownWork)),
    }));
    // A call is ruled by the strictest group of the sections it touches; one at Never is refused up
    // front, naming it, unless it is the tool's own group, which makes the tool unoffered.
    const neverGroup = touchedValues.find(({ value: each }) => each.kind === "never");
    if (neverGroup && neverGroup.group !== ruledGroup) {
      return hold(
        `${authorityRow(neverGroup.group).label} is Never on your Role card, and this call touches it: leave that section out, or ask the user to change it.`,
      );
    }
    const strictest = strictestValue(touchedValues.map(({ value: each }) => each));
    const ruling = toolRuling(strictest);
    if (ruling.kind === "never") {
      return authority.whenNever ? hold(await authority.whenNever(input, call)) : { kind: "never" };
    }
    // Asked at every outcome but Never, so a repeat after Allow once meets the state of its own time.
    const refused = await authority.check?.(input, call);
    if (refused !== undefined) return hold(refused);
    const approval = await authority.approvalOf?.(input, call);
    // The record's own permissions ask the user, whatever the card says; one approval covers both.
    if (approval?.usersAlone) {
      return this.holdForApproval(call, tool, authority, input, ASK_ME, approval);
    }
    if (thread.startedByTool && isAlwaysAskedInToolThread(name)) {
      return this.holdForApproval(call, tool, authority, input, ASK_ME, approval, true);
    }
    if (ruling.kind === "run") {
      return { kind: "run", ...(approval && { ruledOn: approval.boundTo }) };
    }
    if (ruling.kind === "propose") {
      const proposed = await this.propose(sessionId, authority.title, name, input);
      // A tool with no draft can't be proposed: it is held as Ask me.
      return proposed ?? this.holdForApproval(call, tool, authority, input, ASK_ME, approval);
    }
    return this.holdForApproval(call, tool, authority, input, ruling.setting, approval);
  }

  /** Why a call isn't made in a Thread the Shelf tool started, whatever the person's card says. */
  private async refusalInToolThread(
    toolId: string,
    { name, authority }: Parameters<OfficeToolRuling["rule"]>[1],
    input: unknown,
  ): Promise<string | undefined> {
    if (!isAllowedInToolThread(name, authority)) {
      return offLimitsToToolsWords(authority?.title ?? name);
    }
    const offLimits = offLimitsInCall(name, input);
    if (offLimits !== undefined) return offLimitsToToolsWords(offLimits);
    return startsTasks(name) ? this.toolDayLimit.refusalOfStart(toolId) : undefined;
  }

  /** Whether every subject the call changes is the person's own work. */
  private async isAllOwnWork(
    roleKey: string,
    subjects: readonly OfficeToolSubject[],
  ): Promise<boolean> {
    const own = await Promise.all(subjects.map((subject) => this.work.isOwnWork(roleKey, subject)));
    return own.every(Boolean);
  }

  /** The groups a call touches: its tool's own, and those its tool says its input touches too. */
  private async touchedGroups(
    name: string,
    own: string,
    groupsOf: ((input: unknown) => Promise<readonly string[]>) | undefined,
    input: unknown,
  ): Promise<{ group: AuthorityGroup }[]> {
    const keys = new Set([own, ...((await groupsOf?.(input)) ?? [])]);
    return [...keys].map((group) => {
      if (!isAuthorityGroup(group)) {
        throw new Error(`${name} names the Authority group ${group}, which isn't in the catalog.`);
      }
      return { group };
    });
  }

  /** Drafts the call as a Proposal and answers it at once; undefined for a tool that has no draft. */
  private async propose(
    sessionId: string,
    title: string,
    name: string,
    input: unknown,
  ): Promise<OfficeToolRuled | undefined> {
    const drafted = await this.registry.draft(name, input);
    if (!drafted) return undefined;
    try {
      await this.proposals.draft(sessionId, {
        kind: "office-action",
        action: name,
        title,
        input: input as Record<string, unknown>,
        ...drafted,
        outOfDate: false,
      });
    } catch (error) {
      if (error instanceof ProposalRefused) return { kind: "answered", words: error.message };
      throw error;
    }
    return {
      kind: "answered",
      words: `Drafted a Proposal: ${title}. The user applies it; go on.`,
    };
  }

  private async holdForApproval(
    call: OfficeToolCall,
    { name, description }: Pick<OfficeTool, "name" | "description">,
    authority: NonNullable<Parameters<OfficeToolRuling["rule"]>[1]["authority"]>,
    input: unknown,
    setting: HardSwitchValue,
    approval: OfficeToolApproval | undefined,
    usersAlone = approval?.usersAlone,
  ): Promise<OfficeToolRuled> {
    const { sessionId } = call;
    const drafted = await this.registry.draft(name, input).catch(() => undefined);
    const lines = (await authority.approvalLines?.(input, call)) ?? [];
    const redacted = await this.registry.redact(name, input);
    const words = officeToolCallWords(name, input, redacted.hasSecret ? redacted : undefined);
    const subject = approval?.subject ?? drafted?.subject;
    const ruled = await this.heldCalls.holdToolCall(sessionId, name, setting, {
      sessionId,
      // An approval of what the call was ruled on then is none of what it is ruled on now.
      call: approval ? `${words}\n${approval.boundTo}` : words,
      context: approval?.why ?? approvalContext(name, lines),
      why: `${name} needs approval for each call.`,
      ...(drafted && { fields: drafted.fields }),
      card: {
        action: approval?.action ?? authority.title,
        description,
        ...(subject && { subject }),
        input: redacted.shown,
        callAsSent: { action: name, input: redacted.shown },
        ...(usersAlone !== undefined && { usersAlone }),
        ...(approval && { facts: approval.facts }),
        ...(approval?.warning !== undefined && { warning: approval.warning }),
      },
    });
    return ruled.kind === "run" && approval ? { ...ruled, ruledOn: approval.boundTo } : ruled;
  }
}

/** The approval card's words: what the tool says the call changes, one line each, where it says. */
function approvalContext(name: string, lines: readonly string[]): string {
  const asks = `Your Role card asks for approval of each call of ${name}.`;
  if (lines.length === 0) return asks;
  return `${asks} This call changes:\n${lines.map((line) => `- ${line}`).join("\n")}`;
}

/**
 * Where a Write files call writes, as its tool says: a Thread on no work, a chat's or an
 * Experiment's, writes elsewhere only, whatever the tool answers (spec §2.17 › The work's places). A tool that doesn't
 * say is ruled as elsewhere.
 */
async function writePlaces(
  thread: Thread,
  authority: NonNullable<Parameters<OfficeToolRuling["rule"]>[1]["authority"]>,
  input: unknown,
  call: OfficeToolCall,
): Promise<readonly WritePlace[]> {
  const onNoWork = thread.home.kind === "chat" || isExperimentThread(thread);
  if (onNoWork || authority.placesOf === undefined) return ["elsewhere"];
  return authority.placesOf(input, call);
}

function taskOf({ home }: Thread): string | undefined {
  return home.kind === "task" ? home.taskId : undefined;
}

function hold(words: string): OfficeToolRuled {
  return { kind: "hold", words };
}
