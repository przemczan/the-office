import { Injectable } from "@nestjs/common";
import { onceByKey } from "../../../../platform/database/fan-out.js";
import { EngineCascade, RoleCards } from "../../../people/index.js";
import { EngineUses } from "../../../work/index.js";
import type { ExperimentStaffing } from "../../domain/experiment-problems.js";
import {
  ExperimentPeople,
  type ChosenStaff,
  type StaffingReader,
} from "../../ports/experiment-people.js";

/** People's Role cards and engine cascade, and Work's use of the engine. */
@Injectable()
export class PeopleExperimentPeople extends ExperimentPeople {
  constructor(
    private readonly roleCards: RoleCards,
    private readonly cascade: EngineCascade,
    private readonly engineUses: EngineUses,
  ) {
    super();
  }

  implementer(): Promise<string | undefined> {
    return this.roleCards.holderOf("implements");
  }

  staffing(projectId: string, chosen: ChosenStaff): Promise<ExperimentStaffing> {
    return this.staffingForEach()(projectId, chosen);
  }

  staffingForEach(): StaffingReader {
    const engineUse = onceByKey(async (engineId: string) => {
      const [use] = await this.engineUses.of([engineId]);
      return use;
    });
    return (projectId, chosen) => this.read(projectId, chosen, engineUse);
  }

  private async read(
    projectId: string,
    chosen: ChosenStaff,
    engineUse: (engineId: string) => Promise<ExperimentStaffing["engine"]>,
  ): Promise<ExperimentStaffing> {
    const { roleKey } = chosen;
    const role = roleKey === null ? undefined : await this.roleCards.find(roleKey);
    const engineId =
      chosen.engineId ??
      (role && (await this.cascade.engineFor(role.roleKey, { projectId }))?.engineId);
    const engine = engineId === undefined ? undefined : await engineUse(engineId);
    return {
      person: role && { name: role.card.name, editsFiles: role.card.permissionProfile.edit },
      engine,
    };
  }
}
