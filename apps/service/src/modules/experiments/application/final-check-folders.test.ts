import { describe, expect, it } from "vitest";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { ExperimentChanged } from "../domain/experiment-events.js";
import { NO_FINAL_CHECK_RUN, type FinalCheckRecord } from "../domain/final-check-run.js";
import { FinalCheckRepository } from "../ports/final-check-repository.js";
import { WorkstationFolders } from "../ports/workstation-folders.js";
import { FinalCheckFolders } from "./final-check-folders.js";

const DATA_FOLDER = "/srv/held-back";

/** Its reads answer what was kept as they began; `slow` holds back the next one. */
class RepositoryStandIn extends FinalCheckRepository {
  kept: readonly string[] = [];
  slow: Promise<void> | undefined;

  async dataFolders(): Promise<readonly string[]> {
    const { kept, slow } = this;
    this.slow = undefined;
    await slow;
    return kept;
  }

  find(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  save(): Promise<void> {
    return Promise.resolve();
  }

  remove(): Promise<void> {
    return Promise.resolve();
  }

  record(): Promise<FinalCheckRecord> {
    return Promise.resolve(NO_FINAL_CHECK_RUN);
  }

  saveRecord(): Promise<void> {
    return Promise.resolve();
  }

  asked(): Promise<readonly string[]> {
    return Promise.resolve([]);
  }

  removeOutputsOfEnded(): Promise<void> {
    return Promise.resolve();
  }

  dropUnfinished(): Promise<void> {
    return Promise.resolve();
  }
}

class WorkstationStandIn extends WorkstationFolders {
  resolved(folder: string): Promise<string> {
    return Promise.resolve(folder);
  }
}

describe("FinalCheckFolders", () => {
  it("keeps a saved folder hidden when a read begun before the save ends after it", async () => {
    const repository = new RepositoryStandIn();
    const events = new EventBus();
    const folders = new FinalCheckFolders(
      repository,
      new WorkstationStandIn(),
      events,
      new OfficeDataDirectory("/office"),
    );
    await folders.onModuleInit();

    let release!: () => void;
    repository.slow = new Promise((resolve) => (release = resolve));
    const earlierRead = events.publish(new ExperimentChanged("app", "another"));
    const saving = folders.hiding(DATA_FOLDER, () => {
      repository.kept = [DATA_FOLDER];
      return Promise.resolve();
    });
    // Time for the save's own read to end first, were it not to wait its turn.
    await new Promise((resolve) => setImmediate(resolve));
    release();
    await Promise.all([earlierRead, saving]);

    expect(folders.folders()).toEqual(["/office/final-checks", DATA_FOLDER]);
  });
});
