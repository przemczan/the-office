import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import {
  REPOSITORY_ANSWER_KEPT_MS,
  REPOSITORY_READS_AN_HOUR,
  type RepositoryAnswer,
  type RepositoryRead,
} from "../domain/repository-read.js";
import { isInRow, type RowProjects } from "../domain/row-projects.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import { OfficeProjects } from "../ports/office-records.js";
import { OfficeRepositories } from "../ports/office-repositories.js";

const HOUR_MS = 60 * 60_000;
/** Of every tool together, so files of the largest size take 50 MB at most. */
const ANSWERS_KEPT = 50;

interface KeptAnswer {
  readonly at: number;
  readonly content: Promise<object>;
}

/**
 * What tools read of the Projects' repositories (spec §2.19.1, "Repository"), each held to its reads
 * an hour, counted in memory from a start of The Office. An answer still kept asks GitHub nothing, so
 * it isn't counted, and is the same for every tool that may read that Project.
 */
@Injectable()
export class RepositoryReads {
  private readonly readAt = new Map<string, readonly number[]>();
  /** The oldest first. */
  private readonly kept = new Map<string, KeptAnswer>();

  constructor(
    private readonly projects: OfficeProjects,
    private readonly repositories: OfficeRepositories,
    private readonly schedule: Schedule,
  ) {}

  /** Answers for a tool whose row has `picked`; a Project outside it is as one that isn't there. */
  async answer(
    toolId: string,
    asked: RepositoryRead,
    picked: RowProjects,
  ): Promise<RepositoryAnswer> {
    const project = isInRow(picked, [asked.project])
      ? (await this.projects.list()).find(({ id }) => id === asked.project)
      : undefined;
    if (!project) {
      throw new ToolCallRefused(
        "not-available",
        "This Project isn't among those this tool may read.",
      );
    }
    const { repositoryUrl } = project;
    const repository = repositoryUrl === null ? undefined : this.repositories.nameOf(repositoryUrl);
    if (repositoryUrl === null || repository === undefined) {
      throw new ToolCallRefused("not-available", "This Project's repository isn't on GitHub.");
    }
    const content = await this.content(toolId, repository, asked, () =>
      this.repositories.read(repositoryUrl, asked),
    );
    return { repository, content };
  }

  private content(
    toolId: string,
    repository: string,
    { project: _project, ...asked }: RepositoryRead,
    read: () => Promise<object>,
  ): Promise<object> {
    const now = this.schedule.now().getTime();
    this.forgetOld(now);
    const key = JSON.stringify([repository, Object.entries(asked).toSorted()]);
    const kept = this.kept.get(key);
    if (kept) return kept.content;

    this.count(toolId, now);
    const answer: KeptAnswer = { at: now, content: read() };
    this.kept.set(key, answer);
    this.forgetPastTheMost();
    // A refusal isn't kept: a user may have put right what it was for.
    answer.content.catch(() => {
      if (this.kept.get(key) === answer) this.kept.delete(key);
    });
    return answer.content;
  }

  private count(toolId: string, now: number): void {
    const lastHour = (this.readAt.get(toolId) ?? []).filter((at) => at > now - HOUR_MS);
    if (lastHour.length >= REPOSITORY_READS_AN_HOUR) {
      throw new ToolCallRefused(
        "limit",
        `A tool reads repositories at most ${REPOSITORY_READS_AN_HOUR} times an hour.`,
      );
    }
    this.readAt.set(toolId, [...lastHour, now]);
  }

  private forgetOld(now: number): void {
    for (const [key, { at }] of this.kept) {
      if (at <= now - REPOSITORY_ANSWER_KEPT_MS) this.kept.delete(key);
    }
  }

  private forgetPastTheMost(): void {
    for (const key of this.kept.keys()) {
      if (this.kept.size <= ANSWERS_KEPT) return;
      this.kept.delete(key);
    }
  }
}
