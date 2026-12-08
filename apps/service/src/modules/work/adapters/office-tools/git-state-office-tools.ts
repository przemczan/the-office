import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { CORE_AREA, OfficeToolRegistry } from "../../../engine/index.js";
import { GitStateReading } from "../../application/git-state-reading.js";
import {
  initiativeGitStateWords,
  projectGitStateWords,
  taskGitStateWords,
} from "./git-state-words.js";
import { ATTACHMENT_ANSWER_BUDGET } from "./work-office-tools.js";
import { answered, WorkToolRefused } from "./work-tool-answers.js";

export const READ_GIT_STATE = "read_git_state";

/** What `read_git_state` takes: exactly one id, and whether to fetch first. */
export interface GitStateToolInput {
  readonly taskId?: string | undefined;
  readonly initiativeId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly fetch?: boolean | undefined;
}

/** The one record a call names, or WorkToolRefused when it names none or more than one. */
export function gitStateSubjectOf(input: GitStateToolInput): {
  readonly kind: "task" | "initiative" | "project";
  readonly id: string;
} {
  const given = (
    [
      ["task", input.taskId],
      ["initiative", input.initiativeId],
      ["project", input.projectId],
    ] as const
  ).flatMap(([kind, id]) => (id === undefined ? [] : [{ kind, id }]));
  const [subject] = given;
  if (given.length !== 1 || subject === undefined) {
    throw new WorkToolRefused("Give exactly one of taskId, initiativeId or projectId.");
  }
  return subject;
}

/**
 * `read_git_state` (spec §5.5, "Git state by Office tools"): every session reads a Task's, an
 * Initiative's or a Project's git state, with the full commits and exact paths a git-state
 * operation takes as the state it expects.
 */
@Injectable()
export class GitStateOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly reading: GitStateReading,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: READ_GIT_STATE,
      area: CORE_AREA,
      description:
        "Reads the git state of a Task, an Initiative or a Project, with full commit ids and exact paths. For a Task: its state, whether a Stage run is running, its branch's local and remote commits, ahead and behind its remote copy and its Target branch, where it is checked out, its worktree's path, HEAD and uncommitted paths, and the refs The Office kept for it. For an Initiative: per Project, its branch and each of its Tasks' worktree in one line. For a Project: its base branch, its own checkout and every other worktree of the repository, each named by what it is. Each says whether the repository's lock is held now. It changes nothing; fetch first fetches the base branch's remote, updating only remote-tracking refs.",
      input: z.object({
        taskId: z.string().optional().describe("A Task's id, as list_tasks gives it."),
        initiativeId: z.string().optional().describe("An Initiative's id."),
        projectId: z.string().optional().describe("A Project's id, as list_projects gives it."),
        fetch: z
          .boolean()
          .optional()
          .describe(
            "Fetch the base branch's remote first, changing only remote-tracking refs; false when left out.",
          ),
      }),
      run: (input) => answered(() => this.read(input)),
    });
  }

  private async read(input: GitStateToolInput): Promise<string> {
    const { kind, id } = gitStateSubjectOf(input);
    const options = { fetch: input.fetch ?? false };
    switch (kind) {
      case "task":
        return taskGitStateWords(await this.reading.ofTask(id, options), ATTACHMENT_ANSWER_BUDGET);
      case "initiative":
        return initiativeGitStateWords(
          await this.reading.ofInitiative(id, options),
          ATTACHMENT_ANSWER_BUDGET,
        );
      case "project":
        return projectGitStateWords(
          await this.reading.ofProject(id, options),
          ATTACHMENT_ANSWER_BUDGET,
        );
    }
  }
}
