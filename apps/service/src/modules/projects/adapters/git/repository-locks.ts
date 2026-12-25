import { Injectable, Optional } from "@nestjs/common";
import { KeyedLocks } from "../../../../platform/locks/keyed-locks.js";
import { Telemetry } from "../../../../platform/telemetry/telemetry.js";

/** The span of a wait for the lock, beside the git command's own, never counted in its time. */
const WAIT_SPAN = "wait for repository";

/**
 * Worktrees of one repository share its refs and worktree records, so two git commands writing
 * them at once fail on git's lock files (two fetches updating `refs/remotes/origin/main`, say).
 * Work on one repository runs one at a time, in arrival order, within this process. Work run
 * inside work that holds the repository's lock runs at once, so a sequence such as Publish's
 * fetch, check and push holds it throughout.
 */
@Injectable()
export class RepositoryLocks {
  private readonly locks = new KeyedLocks();

  /** An app without telemetry's module, such as some tests', traces no wait. */
  constructor(@Optional() private readonly telemetry?: Telemetry) {}

  /** Runs `work` once everything queued before it for `repository` has finished. */
  run<Result>(repository: string, work: () => Promise<Result>): Promise<Result> {
    return this.locks.run(repository, work, () => this.telemetry?.startWait(WAIT_SPAN) ?? noSpan);
  }

  /** Whether work on `repository` runs or waits now; which work it is isn't known. */
  isHeld(repository: string): boolean {
    return this.locks.isHeld(repository);
  }
}

function noSpan(): void {}
