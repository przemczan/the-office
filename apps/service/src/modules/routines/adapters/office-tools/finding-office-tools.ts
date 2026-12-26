import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { SessionThreads } from "../../../conversations/index.js";
import { CORE_AREA, OfficeToolRegistry } from "../../../engine/index.js";
import { RoutineFindings } from "../../application/routine-findings.js";
import { MOST_OPENED_BY_A_RUN, type RunFinding } from "../../domain/routine-finding.js";
import { RoutineRefused } from "../../domain/routine-refused.js";
import { answered } from "../office-actions/routine-tool-answers.js";

/**
 * The Office tool an Agent in a Stage of a Routine's Task opens a finding with (spec §2.20,
 * "Findings"), on its own run alone. Pipelines gives it to those Stages in place of
 * `propose_bug_task`, and to no other session.
 */
@Injectable()
export class FindingOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly sessions: SessionThreads,
    private readonly findings: RoutineFindings,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: "open_finding",
      area: CORE_AREA,
      description: `Opens a finding of this Routine's run: something you found that isn't a change to publish here, such as a review finding or a flaky test you can't fix. It becomes a Task in this Project's Backlog at once, asking nobody, and you go on with the Stage. The same finding isn't opened twice: when an earlier run found it, by its key, the answer says what came of it. One run opens at most ${MOST_OPENED_BY_A_RUN}: with more to open, put the rest into the last one.`,
      input: z.object({
        key: z
          .string()
          .min(1)
          .max(200)
          .describe(
            "The finding key: a few words that name what it is about and stay the same from run to run, such as the test's name, or the file and the rule. Use an earlier finding's key, as your Brief lists them, for the same thing.",
          ),
        title: z.string().describe("The Task's title: what is wrong or to be done, in a line."),
        description: z
          .string()
          .describe(
            "The Task's Description in Markdown: what you found, where, and what whoever works on it needs to know.",
          ),
        kind: z
          .enum(["bug", "feature", "chore"])
          .default("bug")
          .describe("The Task's Kind; bug when left out."),
      }),
      run: (input, { sessionId }) =>
        answered(async () => {
          const taskId = await this.sessions.taskInSession(sessionId);
          if (taskId === undefined) {
            throw new RoutineRefused(["Only a Stage of a Routine's Task opens a finding."]);
          }
          return openedWords(await this.findings.open(taskId, input));
        }),
    });
  }
}

function openedWords({ how, task }: RunFinding): string {
  const named = `"${task.title}" (id ${task.id})`;
  switch (how) {
    case "new":
      return `Opened the Task ${named} in Backlog.`;
    case "came-back":
      return `It came back: its earlier Task is Done, so the Task ${named} was opened in Backlog, linked to it.`;
    case "found-again":
      return `Opened none: its Task ${named} from an earlier run is still open, and now says this run found it again.`;
    case "dropped-before":
      return `Opened none: its Task ${named} was Dropped, so the user said no to it. The run lists it as dropped before.`;
  }
}
