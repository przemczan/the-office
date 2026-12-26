import { Injectable, type OnModuleInit } from "@nestjs/common";
import { NEW_EXPERIMENT_SUBJECT_ID } from "@the-office/contracts";
import { WorkRecords } from "../../../conversations/index.js";
import { ExperimentRepository } from "../../ports/experiment-repository.js";

/** An Experiment a person set up is their own work, and so is setting a new one up (spec 6). */
@Injectable()
export class OwnExperimentsRegistration implements OnModuleInit {
  constructor(
    private readonly records: WorkRecords,
    private readonly repository: ExperimentRepository,
  ) {}

  onModuleInit(): void {
    this.records.provideOwnWork("experiment", async (roleKey, id) => {
      if (id === NEW_EXPERIMENT_SUBJECT_ID) return true;
      const by = (await this.repository.find(id))?.experiment.setUpBy;
      return by?.kind === "person" && by.roleKey === roleKey;
    });
  }
}
